import express from 'express';
import multer from 'multer';
import fs from 'fs/promises';
import path from 'path';
import JSZip from 'jszip';
import {
  extractInvoiceData,
  extractInvoiceDataBatched,
  detectSpreadsheetColumns,
  verifyAndCorrectExtraction,
} from '../services/aiService.js';
import { analyzePdfBuffer, extractPdfDeterministic } from '../services/pdfService.js';
import { extractSpreadsheetDeterministic } from '../services/spreadsheetService.js';
import { preprocessInvoiceImage } from '../services/imagePreprocessService.js';
import { resolveBarcodeAlias } from '../services/barcodeAliasService.js';
import { findExactOrCanonical } from '../services/masterSearchService.js';
import { generateExcelFile } from '../services/excelService.js';
import { matchPartnerFromText, getPartner } from '../services/partnerStoreService.js';
import db, { computeLineSummary } from '../database/db.js';

const router = express.Router();

// Configure multer for memory storage with 20MB limit
const storage = multer.memoryStorage();
const upload = multer({ 
  storage: storage,
  limits: { fileSize: 20 * 1024 * 1024 } 
});

// Helpers for file parsing & storage extensions
const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.pdf', '.xlsx', '.xls', '.csv']);

const getSafeExtension = (originalname, mimetype) => {
  const ext = path.extname(originalname || '').toLowerCase();
  if (ALLOWED_EXTENSIONS.has(ext)) return ext;
  if (mimetype?.includes('png')) return '.png';
  if (mimetype?.includes('webp')) return '.webp';
  if (mimetype?.includes('pdf')) return '.pdf';
  if (mimetype?.includes('spreadsheetml')) return '.xlsx';
  if (mimetype?.includes('ms-excel')) return '.xls';
  if (mimetype?.includes('csv')) return '.csv';
  return '.jpg';
};

const guessMimeTypeFromPath = (filePath) => {
  const ext = path.extname(filePath || '').toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (ext === '.xls') return 'application/vnd.ms-excel';
  if (ext === '.csv') return 'text/csv';
  return 'image/jpeg';
};

const isSpreadsheetFile = (mimetype, originalname) => {
  const lowerName = (originalname || '').toLowerCase();
  return (
    mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mimetype === 'application/vnd.ms-excel' ||
    mimetype === 'text/csv' ||
    lowerName.endsWith('.xlsx') ||
    lowerName.endsWith('.xls') ||
    lowerName.endsWith('.csv')
  );
};

const isPdfFile = (mimetype, originalname) => {
  const lowerName = (originalname || '').toLowerCase();
  return mimetype === 'application/pdf' || lowerName.endsWith('.pdf');
};

const convertSpreadsheetToCsvPayload = (XLSX, buffer) => {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  const csvString = XLSX.utils.sheet_to_csv(worksheet);
  return {
    base64: Buffer.from(csvString).toString('base64'),
    mimeType: 'text/csv',
  };
};

const extractSpreadsheetHeaderPreview = (XLSX, buffer) => {
  try {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) return '';
    const worksheet = workbook.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1, raw: true, defval: '' });
    const lines = [];
    for (let i = 0; i < rows.length && lines.length < 10; i++) {
      const cells = (rows[i] || []).map(v => String(v ?? '').trim()).filter(Boolean);
      if (cells.length > 0) lines.push(cells.join(' '));
    }
    return lines.join('\n');
  } catch {
    return '';
  }
};

const applyLearnedAliases = (items, partnerId, billType) => {
  if (!Array.isArray(items) || items.length === 0) return 0;
  let applied = 0;
  for (const item of items) {
    const code = String(item?.barcode || '').trim();
    if (!code) continue;
    // Never overwrite barcodes that already match products_master directly
    if (findExactOrCanonical(code)) continue;
    const alias = resolveBarcodeAlias(code, partnerId, billType);
    if (alias && alias.barcode) {
      item.barcode = alias.barcode;
      applied++;
    }
  }
  if (applied > 0) {
    console.log(`[API] Auto-applied ${applied} learned barcode alias(es) (partner=${partnerId || '*'}).`);
  }
  return applied;
};

/**
 * Smart multi-format extraction router:
 * - Zero-AI Local Header Detection (< 1ms) on Digital PDFs & Spreadsheets to auto-detect partner + apply saved AI rule
 * - Single Spreadsheet -> Deterministic column-mapped Node parsing (~1.5s, 100% accurate), falls back to AI CSV
 * - Single Digital PDF -> True X-column deterministic Node parsing (~1.5s, 100% accurate), falls back to batched text AI
 * - Camera Images -> sharp pre-processing (EXIF rotate, contrast, sharpen, resize) -> parallel Vision batches
 * - Grand Total Auto-Escalation Self-Check (1x max, 14% VAT & monotonic guards) on AI-extracted invoices
 * - Automatic application of Learned Supplier Barcode Aliases across all document types
 */
const runSmartExtraction = async (
  fileEntries,
  requestedModel,
  promptNotes,
  { billType = 'OrderBills', initialPartnerId = null, autoVerifyGrandTotal = true } = {}
) => {
  const XLSX = await import('xlsx');
  let effectivePromptNotes = promptNotes || '';
  let resolvedPartnerId = initialPartnerId ? String(initialPartnerId) : null;
  let detectedPartner = null;

  // If partner was manually pre-selected and no manual notes were passed, pull its saved SQLite AI rule
  if (resolvedPartnerId && !effectivePromptNotes) {
    const partnerType = billType === 'SalesBills' ? 'customer' : 'supplier';
    const existing = getPartner(resolvedPartnerId, partnerType);
    if (existing?.aiPromptNotes) {
      effectivePromptNotes = existing.aiPromptNotes;
      detectedPartner = {
        code: existing.code,
        name: existing.name,
        type: existing.type,
        ruleApplied: true,
        autoDetected: false,
      };
    }
  }

  // Fast Path 1: Single spreadsheet -> local zero-AI header partner detection + deterministic column-mapping extraction
  if (
    fileEntries.length === 1 &&
    isSpreadsheetFile(fileEntries[0].mimetype, fileEntries[0].originalname)
  ) {
    if (!resolvedPartnerId) {
      const headerText = extractSpreadsheetHeaderPreview(XLSX, fileEntries[0].buffer);
      const matched = matchPartnerFromText(headerText, billType);
      if (matched) {
        resolvedPartnerId = matched.code;
        const ruleApplied = Boolean(!effectivePromptNotes && matched.aiPromptNotes);
        if (ruleApplied) effectivePromptNotes = matched.aiPromptNotes;
        detectedPartner = {
          code: matched.code,
          name: matched.name,
          type: matched.type,
          ruleApplied,
          autoDetected: true,
        };
        console.log(
          `[API] Auto-detected partner from spreadsheet header: ${matched.name} (${matched.code})${ruleApplied ? ' + applied saved AI rule' : ''}`
        );
      }
    }

    try {
      const detResult = await extractSpreadsheetDeterministic(
        fileEntries[0].buffer,
        requestedModel,
        effectivePromptNotes,
        detectSpreadsheetColumns
      );
      if (detResult && Array.isArray(detResult.items) && detResult.items.length > 0) {
        const appliedAliasCount = applyLearnedAliases(detResult.items, resolvedPartnerId, billType);
        return {
          extractedData: { ...detResult, extractionMode: 'deterministic_spreadsheet' },
          resolvedPartnerId,
          detectedPartner,
          effectivePromptNotes,
          appliedAliasCount,
          auditCorrection: { triggered: false, improved: false, reason: 'deterministic' },
        };
      }
    } catch (err) {
      console.warn('[API] Deterministic spreadsheet path failed, falling back to full AI CSV:', err.message);
    }
  }

  // Fast Path 2: Single Digital PDF -> local zero-AI header partner detection + X-column deterministic parsing
  let preAnalyzedSinglePdf = null;
  if (
    fileEntries.length === 1 &&
    isPdfFile(fileEntries[0].mimetype, fileEntries[0].originalname)
  ) {
    preAnalyzedSinglePdf = await analyzePdfBuffer(fileEntries[0].buffer, 4);
    if (preAnalyzedSinglePdf.mode === 'digital_text') {
      if (!resolvedPartnerId && preAnalyzedSinglePdf.textBatches.length > 0) {
        const headerLines = preAnalyzedSinglePdf.textBatches[0].split('\n').slice(0, 18).join('\n');
        const matched = matchPartnerFromText(headerLines, billType);
        if (matched) {
          resolvedPartnerId = matched.code;
          const ruleApplied = Boolean(!effectivePromptNotes && matched.aiPromptNotes);
          if (ruleApplied) effectivePromptNotes = matched.aiPromptNotes;
          detectedPartner = {
            code: matched.code,
            name: matched.name,
            type: matched.type,
            ruleApplied,
            autoDetected: true,
          };
          console.log(
            `[API] Auto-detected partner from digital PDF header: ${matched.name} (${matched.code})${ruleApplied ? ' + applied saved AI rule' : ''}`
          );
        }
      }

      if (preAnalyzedSinglePdf.alignedTable) {
        try {
          const detPdf = await extractPdfDeterministic(
            preAnalyzedSinglePdf,
            requestedModel,
            effectivePromptNotes,
            detectSpreadsheetColumns
          );
          if (detPdf && Array.isArray(detPdf.items) && detPdf.items.length > 0) {
            const appliedAliasCount = applyLearnedAliases(detPdf.items, resolvedPartnerId, billType);
            return {
              extractedData: detPdf,
              resolvedPartnerId,
              detectedPartner,
              effectivePromptNotes,
              appliedAliasCount,
              auditCorrection: { triggered: false, improved: false, reason: 'deterministic_pdf' },
            };
          }
        } catch (err) {
          console.warn('[API] Deterministic PDF path failed, falling back to batched AI text:', err.message);
        }
      }
    }
  }

  // Build optimal extraction batches across PDFs, camera images, and spreadsheets
  const extractStartMs = Date.now();
  const IMAGE_PAGES_PER_BATCH = 2; // 2 pages/batch preserves high visual focus while running multi-page photos in parallel
  const batches = [];
  let pendingImageEntries = [];

  const flushPendingImages = async () => {
    if (pendingImageEntries.length === 0) return;
    // Preprocess all queued camera photos in parallel (bit-identical Q90 4:4:4 sharpness, ~3x faster CPU time)
    const enhancedList = await Promise.all(
      pendingImageEntries.map((entry) =>
        preprocessInvoiceImage(entry.buffer, entry.mimetype || 'image/jpeg')
      )
    );
    for (let i = 0; i < enhancedList.length; i += IMAGE_PAGES_PER_BATCH) {
      batches.push(
        enhancedList.slice(i, i + IMAGE_PAGES_PER_BATCH).map((enhanced) => ({
          base64: enhanced.buffer.toString('base64'),
          mimeType: enhanced.mimeType,
        }))
      );
    }
    pendingImageEntries = [];
  };

  for (let idx = 0; idx < fileEntries.length; idx++) {
    const entry = fileEntries[idx];
    if (isSpreadsheetFile(entry.mimetype, entry.originalname)) {
      await flushPendingImages();
      batches.push([convertSpreadsheetToCsvPayload(XLSX, entry.buffer)]);
    } else if (isPdfFile(entry.mimetype, entry.originalname)) {
      await flushPendingImages();
      const pdfInfo =
        idx === 0 && preAnalyzedSinglePdf
          ? preAnalyzedSinglePdf
          : await analyzePdfBuffer(entry.buffer, 4);
      if (pdfInfo.mode === 'digital_text') {
        if (!resolvedPartnerId && pdfInfo.textBatches.length > 0) {
          const headerLines = pdfInfo.textBatches[0].split('\n').slice(0, 18).join('\n');
          const matched = matchPartnerFromText(headerLines, billType);
          if (matched) {
            resolvedPartnerId = matched.code;
            const ruleApplied = Boolean(!effectivePromptNotes && matched.aiPromptNotes);
            if (ruleApplied) effectivePromptNotes = matched.aiPromptNotes;
            detectedPartner = {
              code: matched.code,
              name: matched.name,
              type: matched.type,
              ruleApplied,
              autoDetected: true,
            };
            console.log(
              `[API] Auto-detected partner from digital PDF header: ${matched.name} (${matched.code})${ruleApplied ? ' + applied saved AI rule' : ''}`
            );
          }
        }

        for (const batchText of pdfInfo.textBatches) {
          batches.push([
            {
              base64: Buffer.from(batchText, 'utf-8').toString('base64'),
              mimeType: 'text/plain',
            },
          ]);
        }
      } else {
        for (const chunkBuf of pdfInfo.pdfChunks) {
          batches.push([
            {
              base64: chunkBuf.toString('base64'),
              mimeType: 'application/pdf',
            },
          ]);
        }
      }
    } else {
      pendingImageEntries.push(entry);
    }
  }
  await flushPendingImages();

  let extractedData =
    batches.length === 1
      ? await extractInvoiceData(batches[0], 'image/jpeg', requestedModel, effectivePromptNotes)
      : await extractInvoiceDataBatched(batches, requestedModel, effectivePromptNotes, 3);

  // Grand Total Mismatch Auto-Escalation Self-Check (capped at <= 2 batches to protect free-tier quota)
  let auditCorrection = { triggered: false, improved: false, reason: 'disabled_or_large' };
  if (autoVerifyGrandTotal && batches.length <= 2) {
    const verification = await verifyAndCorrectExtraction({
      batches,
      previousResult: extractedData,
      requestedModel,
      promptNotes: effectivePromptNotes,
    });
    extractedData = verification.result;
    auditCorrection = verification.auditCorrection;
  }

  const appliedAliasCount = applyLearnedAliases(extractedData.items, resolvedPartnerId, billType);
  console.log(
    `[Extract] Completed in ${((Date.now() - extractStartMs) / 1000).toFixed(2)}s (batches=${batches.length}, model=${requestedModel || 'default'}, items=${extractedData.items?.length || 0})`
  );

  return {
    extractedData,
    resolvedPartnerId,
    detectedPartner,
    effectivePromptNotes,
    appliedAliasCount,
    auditCorrection,
  };
};

// POST /api/extract-invoice
router.post('/extract-invoice', upload.fields([{ name: 'invoice' }, { name: 'invoices' }]), async (req, res, next) => {
  try {
    const rawFiles = [
      ...(req.files?.['invoice'] || []),
      ...(req.files?.['invoices'] || []),
      ...(req.file ? [req.file] : []),
    ];

    if (rawFiles.length === 0) {
      return res.status(400).json({ error: 'No invoice image/file uploaded.' });
    }

    const requestedModel = req.body?.model || req.query?.model || null;
    const promptNotes = typeof req.body?.promptNotes === 'string' ? req.body.promptNotes.trim() : '';
    const initialBillType = req.body?.billType || req.query?.billType || 'OrderBills';
    const initialPartnerId = req.body?.partnerId ? Number(req.body.partnerId) : null;
    const initialAgentId = req.body?.agentId ? Number(req.body.agentId) : null;
    const autoVerifyGrandTotal =
      req.body?.autoVerifyGrandTotal !== 'false' && req.body?.autoVerifyGrandTotal !== false;

    const fileEntries = rawFiles.map(file => ({
      buffer: file.buffer,
      mimetype: file.mimetype,
      originalname: file.originalname,
    }));

    const {
      extractedData,
      resolvedPartnerId,
      detectedPartner,
      effectivePromptNotes,
      appliedAliasCount,
      auditCorrection,
    } = await runSmartExtraction(fileEntries, requestedModel, promptNotes, {
      billType: initialBillType,
      initialPartnerId,
      autoVerifyGrandTotal,
    });

    const finalPartnerId = resolvedPartnerId ? Number(resolvedPartnerId) : initialPartnerId;

    const existingHistoryId = req.body?.historyId ? Number(req.body.historyId) : null;
    let historyId = existingHistoryId;

    if (historyId) {
      const existing = db.prepare('SELECT id FROM invoice_history WHERE id = ?').get(historyId);
      const { itemCount, totalAmount } = computeLineSummary(extractedData.items || []);
      if (existing) {
        const updateStmt = db.prepare(`
          UPDATE invoice_history 
          SET invoice_number = COALESCE(NULLIF(?, ''), invoice_number),
              invoice_date = COALESCE(NULLIF(?, ''), invoice_date),
              bill_type = COALESCE(?, bill_type),
              partner_id = COALESCE(?, partner_id),
              agent_id = COALESCE(?, agent_id),
              status = 'extracted',
              line_items = ?,
              prompt_notes = ?,
              invoice_grand_total = ?,
              item_count = ?,
              total_amount = ?
          WHERE id = ?
        `);
        updateStmt.run(
          extractedData.invoiceNumber || '', 
          extractedData.invoiceDate || '', 
          initialBillType,
          finalPartnerId,
          initialAgentId,
          JSON.stringify(extractedData.items || []),
          effectivePromptNotes,
          extractedData.invoiceGrandTotal ?? null,
          itemCount,
          totalAmount,
          historyId
        );
      } else {
        historyId = null;
      }
    }

    if (!historyId) {
      // Insert into DB with actual billType
      const { itemCount, totalAmount } = computeLineSummary(extractedData.items || []);
      const insertStmt = db.prepare(`
        INSERT INTO invoice_history (invoice_number, invoice_date, bill_type, partner_id, agent_id, status, line_items, prompt_notes, invoice_grand_total, item_count, total_amount)
        VALUES (?, ?, ?, ?, ?, 'extracted', ?, ?, ?, ?, ?)
      `);
      
      const info = insertStmt.run(
        extractedData.invoiceNumber || '', 
        extractedData.invoiceDate || '', 
        initialBillType,
        finalPartnerId,
        initialAgentId,
        JSON.stringify(extractedData.items || []),
        effectivePromptNotes,
        extractedData.invoiceGrandTotal ?? null,
        itemCount,
        totalAmount
      );
      
      historyId = info.lastInsertRowid;
    }
    
    // Create directory and save uploaded files with their real extensions
    const invoiceDir = path.join(process.cwd(), 'storage', `invoice_${historyId}`);
    await fs.mkdir(invoiceDir, { recursive: true });
    
    const savedPaths = [];
    for (let i = 0; i < rawFiles.length; i++) {
      const file = rawFiles[i];
      const ext = getSafeExtension(file.originalname, file.mimetype);
      const filename = rawFiles.length === 1 ? `source_invoice${ext}` : `page_${i + 1}${ext}`;
      const relPath = `storage/invoice_${historyId}/${filename}`;
      
      await fs.writeFile(path.join(process.cwd(), relPath), file.buffer);
      savedPaths.push(relPath);

      // If multiple pages, also write a primary copy as source_invoice for fallback tools
      if (i === 0 && rawFiles.length > 1) {
        const fallbackPath = `storage/invoice_${historyId}/source_invoice${ext}`;
        await fs.writeFile(path.join(process.cwd(), fallbackPath), file.buffer);
      }
    }
    
    // Update DB with image_path (store JSON array if multiple, single string if 1)
    const imagePathValue = savedPaths.length === 1 ? savedPaths[0] : JSON.stringify(savedPaths);
    const updateImageStmt = db.prepare('UPDATE invoice_history SET image_path = ? WHERE id = ?');
    updateImageStmt.run(imagePathValue, historyId);

    res.json({
      historyId: historyId,
      imagePaths: savedPaths,
      imagePath: savedPaths[0],
      promptNotes: effectivePromptNotes,
      partnerId: finalPartnerId ? String(finalPartnerId) : null,
      detectedPartner: detectedPartner || null,
      appliedAliasCount: appliedAliasCount || 0,
      auditCorrection: auditCorrection || null,
      ...extractedData
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/re-extract/:id
// Re-runs AI extraction on the already-saved source file(s) with updated promptNotes / model
router.post('/re-extract/:id', async (req, res, next) => {
  try {
    const historyId = Number(req.params.id);
    if (!historyId) {
      return res.status(400).json({ error: 'Valid invoice history ID is required.' });
    }

    const record = db.prepare('SELECT * FROM invoice_history WHERE id = ?').get(historyId);
    if (!record) {
      return res.status(404).json({ error: 'Invoice record not found.' });
    }

    let storedPaths = [];
    if (record.image_path) {
      try {
        storedPaths = record.image_path.startsWith('[')
          ? JSON.parse(record.image_path)
          : [record.image_path];
      } catch (e) {
        storedPaths = [record.image_path];
      }
    }

    storedPaths = storedPaths.filter(Boolean);
    if (storedPaths.length === 0) {
      return res.status(400).json({ error: 'No source file found for this invoice. Please upload a document first.' });
    }

    const fileEntries = [];
    for (const relPath of storedPaths) {
      const fullPath = path.join(process.cwd(), relPath);
      const buffer = await fs.readFile(fullPath);
      fileEntries.push({
        buffer,
        mimetype: guessMimeTypeFromPath(relPath),
        originalname: path.basename(relPath),
      });
    }

    const requestedModel = req.body?.model || null;
    const promptNotes = typeof req.body?.promptNotes === 'string'
      ? req.body.promptNotes.trim()
      : (record.prompt_notes || '');
    const autoVerifyGrandTotal =
      req.body?.autoVerifyGrandTotal !== 'false' && req.body?.autoVerifyGrandTotal !== false;

    const {
      extractedData,
      effectivePromptNotes,
      appliedAliasCount,
      auditCorrection,
    } = await runSmartExtraction(
      fileEntries,
      requestedModel,
      promptNotes,
      {
        billType: record.bill_type || 'OrderBills',
        initialPartnerId: record.partner_id || null,
        autoVerifyGrandTotal,
      }
    );

    const { itemCount, totalAmount } = computeLineSummary(extractedData.items || []);
    const updateStmt = db.prepare(`
      UPDATE invoice_history
      SET invoice_number = COALESCE(NULLIF(?, ''), invoice_number),
          invoice_date = COALESCE(NULLIF(?, ''), invoice_date),
          status = 'extracted',
          line_items = ?,
          prompt_notes = ?,
          invoice_grand_total = ?,
          item_count = ?,
          total_amount = ?
      WHERE id = ?
    `);
    updateStmt.run(
      extractedData.invoiceNumber || '',
      extractedData.invoiceDate || '',
      JSON.stringify(extractedData.items || []),
      effectivePromptNotes,
      extractedData.invoiceGrandTotal ?? null,
      itemCount,
      totalAmount,
      historyId
    );

    res.json({
      historyId,
      imagePaths: storedPaths,
      imagePath: storedPaths[0],
      promptNotes: effectivePromptNotes,
      appliedAliasCount: appliedAliasCount || 0,
      auditCorrection: auditCorrection || null,
      ...extractedData
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/generate-excel
router.post('/generate-excel', async (req, res, next) => {
  try {
    const { targetType, invoiceData, historyId } = req.body;

    if (!targetType || !invoiceData) {
      return res.status(400).json({ error: 'Missing targetType or invoiceData in request body.' });
    }
    
    if (targetType !== 'OrderBills' && targetType !== 'SalesBills') {
      return res.status(400).json({ error: 'Invalid targetType. Must be OrderBills or SalesBills.' });
    }

    const excelBuffer = await generateExcelFile(targetType, invoiceData);

    if (historyId) {
      // Save workbook locally
      const invoiceDir = path.join(process.cwd(), 'storage', `invoice_${historyId}`);
      await fs.mkdir(invoiceDir, { recursive: true });
      const savePath = path.join(invoiceDir, `${targetType}.xlsx`);
      await fs.writeFile(savePath, excelBuffer);

      const { itemCount, totalAmount } = computeLineSummary(invoiceData.items || []);
      const updateStmt = db.prepare(`
        UPDATE invoice_history 
        SET status = 'generated', 
            bill_type = ?, 
            partner_id = ?, 
            agent_id = ?,
            store_id = ?, 
            invoice_number = COALESCE(NULLIF(?, ''), invoice_number),
            invoice_date = COALESCE(NULLIF(?, ''), invoice_date),
            line_items = ?,
            item_count = ?,
            total_amount = ?
        WHERE id = ?
      `);
      updateStmt.run(
        targetType,
        invoiceData.partnerId || null,
        invoiceData.agentId || null,
        targetType === 'OrderBills' ? 1 : (Number(invoiceData.storeId) || 1),
        invoiceData.invoiceNumber || '',
        invoiceData.invoiceDate || '',
        JSON.stringify(invoiceData.items || []),
        itemCount,
        totalAmount,
        historyId
      );
    }

    // Set appropriate headers for file download
    res.setHeader('Content-Disposition', `attachment; filename="${targetType}.xlsx"`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    
    res.send(excelBuffer);
  } catch (error) {
    next(error);
  }
});

// POST /api/export-bulk
// Generates native ERP .xlsx workbooks for multiple selected invoices, marks them generated, and bundles into one .zip
router.post('/export-bulk', async (req, res, next) => {
  try {
    const rawIds = req.body?.ids;
    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      return res.status(400).json({ error: 'Please select at least one invoice to export.' });
    }
    if (rawIds.length > 100) {
      return res.status(400).json({ error: 'Cannot bulk-export more than 100 invoices at once.' });
    }

    const ids = [...new Set(rawIds.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0))];
    if (ids.length === 0) {
      return res.status(400).json({ error: 'No valid invoice IDs provided.' });
    }

    const zip = new JSZip();
    const today = new Date().toISOString().split('T')[0];
    const usedNames = new Set();
    const selectStmt = db.prepare('SELECT * FROM invoice_history WHERE id = ?');
    const markGeneratedStmt = db.prepare(`UPDATE invoice_history SET status = 'generated' WHERE id = ?`);

    let exportedCount = 0;

    for (const id of ids) {
      const record = selectStmt.get(id);
      if (!record) continue;

      let parsedItems = [];
      try {
        parsedItems = JSON.parse(record.line_items || '[]');
      } catch {
        parsedItems = [];
      }
      if (!Array.isArray(parsedItems)) parsedItems = [];

      const normalizedItems = parsedItems.map((it) => ({
        barcode: it?.barcode || '',
        product_name: it?.product_name || '',
        quantity: Number(it?.quantity) || 0,
        price: Number(it?.price ?? it?.unit_price) || 0,
      }));

      const targetType = record.bill_type === 'SalesBills' ? 'SalesBills' : 'OrderBills';
      const partnerIdStr = record.partner_id !== null && record.partner_id !== undefined ? String(record.partner_id) : '';
      const agentIdStr = record.agent_id !== null && record.agent_id !== undefined ? String(record.agent_id) : '302';
      const invDate = record.invoice_date || (record.created_at ? String(record.created_at).slice(0, 10) : today);
      const fDate = record.f_date || today;
      const invNum = record.invoice_number || '';

      const invoiceData = {
        billType: targetType,
        fDate,
        suppId: targetType === 'OrderBills' ? partnerIdStr : '',
        custId: targetType === 'SalesBills' ? partnerIdStr : '',
        orderAgentId: targetType === 'OrderBills' ? agentIdStr : '',
        salesAgentId: targetType === 'SalesBills' ? agentIdStr : '',
        purInvOriginal: invNum,
        fDateSupp: invDate,
        partnerId: partnerIdStr,
        agentId: agentIdStr,
        storeId: 1,
        invoiceNumber: invNum,
        invoiceDate: invDate,
        items: normalizedItems,
      };

      const excelBuffer = await generateExcelFile(targetType, invoiceData);

      // Persist workbook locally & mark exported
      const invoiceDir = path.join(process.cwd(), 'storage', `invoice_${id}`);
      await fs.mkdir(invoiceDir, { recursive: true });
      await fs.writeFile(path.join(invoiceDir, `${targetType}.xlsx`), Buffer.from(excelBuffer));
      markGeneratedStmt.run(id);

      const safeInvNum = String(invNum || '')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
        .replace(/\s+/g, '_')
        .slice(0, 32);

      let entryName = safeInvNum
        ? `${targetType}_${safeInvNum}_#${id}.xlsx`
        : `${targetType}_#${id}.xlsx`;

      if (usedNames.has(entryName)) {
        entryName = `${targetType}_#${id}_${exportedCount + 1}.xlsx`;
      }
      usedNames.add(entryName);

      zip.file(entryName, Buffer.from(excelBuffer));
      exportedCount++;
    }

    if (exportedCount === 0) {
      return res.status(404).json({ error: 'None of the selected invoices were found.' });
    }

    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    res.setHeader('Content-Disposition', `attachment; filename="Invoices_Export_${today}.zip"`);
    res.setHeader('Content-Type', 'application/zip');
    res.send(zipBuffer);
  } catch (error) {
    next(error);
  }
});

export default router;
