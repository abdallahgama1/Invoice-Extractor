import express from 'express';
import multer from 'multer';
import fs from 'fs/promises';
import path from 'path';
import {
  extractInvoiceData,
  extractInvoiceDataBatched,
  detectSpreadsheetColumns,
} from '../services/aiService.js';
import { analyzePdfBuffer } from '../services/pdfService.js';
import { extractSpreadsheetDeterministic } from '../services/spreadsheetService.js';
import { generateExcelFile } from '../services/excelService.js';
import { matchPartnerFromText, getPartner } from '../services/partnerStoreService.js';
import db from '../database/db.js';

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

/**
 * Smart multi-format extraction router:
 * - Zero-AI Local Header Detection (< 1ms) on Digital PDFs & Spreadsheets to auto-detect partner + apply saved AI rule
 * - Single Spreadsheet -> Deterministic column-mapped Node parsing (fast + 100% accurate), falls back to AI CSV
 * - PDFs -> Hybrid digital vector text (parallel 4-page batches) OR pdf-lib split vision chunks
 * - Multiple Images -> Parallel batches of 4 images per batch
 */
const runSmartExtraction = async (
  fileEntries,
  requestedModel,
  promptNotes,
  { billType = 'OrderBills', initialPartnerId = null } = {}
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
        return {
          extractedData: detResult,
          resolvedPartnerId,
          detectedPartner,
          effectivePromptNotes,
        };
      }
    } catch (err) {
      console.warn('[API] Deterministic spreadsheet path failed, falling back to full AI CSV:', err.message);
    }
  }

  // Build optimal extraction batches across PDFs, images, and spreadsheets
  const batches = [];
  let pendingImageBatch = [];

  const flushPendingImages = () => {
    if (pendingImageBatch.length > 0) {
      batches.push(pendingImageBatch);
      pendingImageBatch = [];
    }
  };

  for (const entry of fileEntries) {
    if (isSpreadsheetFile(entry.mimetype, entry.originalname)) {
      flushPendingImages();
      batches.push([convertSpreadsheetToCsvPayload(XLSX, entry.buffer)]);
    } else if (isPdfFile(entry.mimetype, entry.originalname)) {
      flushPendingImages();
      const pdfInfo = await analyzePdfBuffer(entry.buffer, 4);
      if (pdfInfo.mode === 'digital_text') {
        // Zero-AI local partner detection on page 1 header lines before calling the LLM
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
      pendingImageBatch.push({
        base64: entry.buffer.toString('base64'),
        mimeType: entry.mimetype || 'image/jpeg',
      });
      if (pendingImageBatch.length >= 4) {
        flushPendingImages();
      }
    }
  }
  flushPendingImages();

  const extractedData =
    batches.length === 1
      ? await extractInvoiceData(batches[0], 'image/jpeg', requestedModel, effectivePromptNotes)
      : await extractInvoiceDataBatched(batches, requestedModel, effectivePromptNotes, 2);

  return {
    extractedData,
    resolvedPartnerId,
    detectedPartner,
    effectivePromptNotes,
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
    } = await runSmartExtraction(fileEntries, requestedModel, promptNotes, {
      billType: initialBillType,
      initialPartnerId,
    });

    const finalPartnerId = resolvedPartnerId ? Number(resolvedPartnerId) : initialPartnerId;

    const existingHistoryId = req.body?.historyId ? Number(req.body.historyId) : null;
    let historyId = existingHistoryId;

    if (historyId) {
      const existing = db.prepare('SELECT id FROM invoice_history WHERE id = ?').get(historyId);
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
              invoice_grand_total = ?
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
          historyId
        );
      } else {
        historyId = null;
      }
    }

    if (!historyId) {
      // Insert into DB with actual billType
      const insertStmt = db.prepare(`
        INSERT INTO invoice_history (invoice_number, invoice_date, bill_type, partner_id, agent_id, status, line_items, prompt_notes, invoice_grand_total)
        VALUES (?, ?, ?, ?, ?, 'extracted', ?, ?, ?)
      `);
      
      const info = insertStmt.run(
        extractedData.invoiceNumber || '', 
        extractedData.invoiceDate || '', 
        initialBillType,
        finalPartnerId,
        initialAgentId,
        JSON.stringify(extractedData.items || []),
        effectivePromptNotes,
        extractedData.invoiceGrandTotal ?? null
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

    const { extractedData, effectivePromptNotes } = await runSmartExtraction(
      fileEntries,
      requestedModel,
      promptNotes,
      {
        billType: record.bill_type || 'OrderBills',
        initialPartnerId: record.partner_id || null,
      }
    );

    const updateStmt = db.prepare(`
      UPDATE invoice_history
      SET invoice_number = COALESCE(NULLIF(?, ''), invoice_number),
          invoice_date = COALESCE(NULLIF(?, ''), invoice_date),
          status = 'extracted',
          line_items = ?,
          prompt_notes = ?,
          invoice_grand_total = ?
      WHERE id = ?
    `);
    updateStmt.run(
      extractedData.invoiceNumber || '',
      extractedData.invoiceDate || '',
      JSON.stringify(extractedData.items || []),
      effectivePromptNotes,
      extractedData.invoiceGrandTotal ?? null,
      historyId
    );

    res.json({
      historyId,
      imagePaths: storedPaths,
      imagePath: storedPaths[0],
      promptNotes: effectivePromptNotes,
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

      const updateStmt = db.prepare(`
        UPDATE invoice_history 
        SET status = 'generated', 
            bill_type = ?, 
            partner_id = ?, 
            agent_id = ?,
            store_id = ?, 
            invoice_number = COALESCE(NULLIF(?, ''), invoice_number),
            invoice_date = COALESCE(NULLIF(?, ''), invoice_date),
            line_items = ?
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

export default router;
