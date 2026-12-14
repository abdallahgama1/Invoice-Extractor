import express from 'express';
import multer from 'multer';
import fs from 'fs/promises';
import path from 'path';
import { extractInvoiceData } from '../services/aiService.js';
import { generateExcelFile } from '../services/excelService.js';
import db from '../database/db.js';

const router = express.Router();

// Configure multer for memory storage with 20MB limit
const storage = multer.memoryStorage();
const upload = multer({ 
  storage: storage,
  limits: { fileSize: 20 * 1024 * 1024 } 
});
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

    // Convert file buffers to base64 images (and convert Excel/CSV to CSV)
    const XLSX = await import('xlsx');
    const images = [];

    for (const file of rawFiles) {
      const isSpreadsheet = 
        file.mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' || 
        file.mimetype === 'application/vnd.ms-excel' ||
        file.mimetype === 'text/csv' ||
        file.originalname.endsWith('.xlsx') ||
        file.originalname.endsWith('.xls') ||
        file.originalname.endsWith('.csv');

      if (isSpreadsheet) {
        // Use SheetJS (xlsx) to safely parse .xls, .xlsx, .csv into a unified CSV buffer
        const workbook = XLSX.read(file.buffer, { type: 'buffer' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        
        // Convert to CSV string, then to base64
        const csvString = XLSX.utils.sheet_to_csv(worksheet);
        
        images.push({
          base64: Buffer.from(csvString).toString('base64'),
          mimeType: 'text/csv'
        });
      } else {
        images.push({
          base64: file.buffer.toString('base64'),
          mimeType: file.mimetype
        });
      }
    }

    const requestedModel = req.body?.model || req.query?.model || null;
    const extractedData = await extractInvoiceData(images, 'image/jpeg', requestedModel);
    
    const initialBillType = req.body?.billType || req.query?.billType || 'OrderBills';
    const initialPartnerId = req.body?.partnerId ? Number(req.body.partnerId) : null;
    const initialAgentId = req.body?.agentId ? Number(req.body.agentId) : null;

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
              line_items = ?
          WHERE id = ?
        `);
        updateStmt.run(
          extractedData.invoiceNumber || '', 
          extractedData.invoiceDate || '', 
          initialBillType,
          initialPartnerId,
          initialAgentId,
          JSON.stringify(extractedData.items || []),
          historyId
        );
      } else {
        historyId = null;
      }
    }

    if (!historyId) {
      // Insert into DB with actual billType
      const insertStmt = db.prepare(`
        INSERT INTO invoice_history (invoice_number, invoice_date, bill_type, partner_id, agent_id, status, line_items)
        VALUES (?, ?, ?, ?, ?, 'extracted', ?)
      `);
      
      const info = insertStmt.run(
        extractedData.invoiceNumber || '', 
        extractedData.invoiceDate || '', 
        initialBillType,
        initialPartnerId,
        initialAgentId,
        JSON.stringify(extractedData.items || [])
      );
      
      historyId = info.lastInsertRowid;
    }
    
    // Create directory and save uploaded images
    const invoiceDir = path.join(process.cwd(), 'storage', `invoice_${historyId}`);
    await fs.mkdir(invoiceDir, { recursive: true });
    
    const savedPaths = [];
    for (let i = 0; i < rawFiles.length; i++) {
      const file = rawFiles[i];
      const ext = file.mimetype.includes('png') ? '.png' : (file.mimetype.includes('pdf') ? '.pdf' : '.jpg');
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
