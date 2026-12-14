import express from 'express';
import multer from 'multer';
import ExcelJS from 'exceljs';
import db from '../database/db.js';
import { normalizeArabicNumerals, normalizeLocalBarcode } from '../services/aiService.js';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });

// In-memory cache for ultra-fast validation
let productCache = new Map();

// Helper to rebuild cache from DB
const reloadCache = () => {
  productCache.clear();
  const rows = db.prepare('SELECT * FROM products_master').all();
  rows.forEach(row => {
    const code = String(row.barcode).trim();
    productCache.set(code, row);
    productCache.set(code.toUpperCase(), row);
  });
  console.log(`Cache reloaded with ${rows.length} products.`);
};

// Initialize cache on startup
setTimeout(reloadCache, 1000); // slight delay to ensure DB init

// POST /api/products/upload
// Accepts an Excel file to replace the products_master table
router.post('/upload', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  try {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(req.file.buffer);
    const worksheet = workbook.worksheets[0];

    // Begin transaction
    const transaction = db.transaction((rows) => {
      // Clear existing
      db.prepare('DELETE FROM products_master').run();
      
      const insert = db.prepare(`
        INSERT INTO products_master (
          barcode, item_name, category, sub_category, packing_unit, cost_price, selling_price
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      for (const row of rows) {
        insert.run(
          row.barcode,
          row.itemName,
          row.category,
          row.subCategory,
          row.packingUnit,
          row.costPrice,
          row.sellingPrice
        );
      }
    });

    const parsedRows = [];
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return; // Skip headers
      
      const costPrice = row.getCell(1).value;
      const sellingPrice = row.getCell(2).value;
      const packingUnit = row.getCell(3).value;
      const subCategory = row.getCell(4).value;
      const category = row.getCell(5).value;
      const itemName = row.getCell(6).value;
      const barcode = row.getCell(7).value;

      if (barcode) {
        parsedRows.push({
          barcode: String(barcode).trim(),
          itemName: itemName ? String(itemName) : '',
          category: category ? String(category) : '',
          subCategory: subCategory ? String(subCategory) : '',
          packingUnit: packingUnit ? String(packingUnit) : '',
          costPrice: Number(costPrice) || 0,
          sellingPrice: Number(sellingPrice) || 0
        });
      }
    });

    transaction(parsedRows);
    reloadCache();

    res.json({ success: true, count: parsedRows.length });
  } catch (error) {
    console.error('Error uploading product master:', error);
    res.status(500).json({ error: 'Failed to process Excel file' });
  }
});

// POST /api/products/validate
// Expects { barcodes: ["123", "456"] }
router.post('/validate', (req, res) => {
  const { barcodes } = req.body;
  if (!Array.isArray(barcodes)) {
    return res.status(400).json({ error: 'barcodes array is required' });
  }

  // Return mapped data for each barcode, or null if not found
  const result = {};
  barcodes.forEach(bc => {
    const raw = String(bc).trim();
    const normalized = normalizeArabicNumerals(raw);
    const inverted = normalizeLocalBarcode(normalized);

    const found = 
      productCache.get(raw) || 
      productCache.get(normalized) || 
      productCache.get(normalized.toUpperCase()) || 
      productCache.get(inverted) || 
      productCache.get(inverted.toUpperCase()) || 
      null;

    result[raw] = found;
    if (normalized !== raw) {
      result[normalized] = found;
    }
    if (inverted !== raw) {
      result[inverted] = found;
    }
  });

  res.json(result);
});

export default router;
