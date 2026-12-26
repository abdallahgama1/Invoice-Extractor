import express from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import db from '../database/db.js';
import {
  normalizeArabicNumerals,
  reloadMasterIndex,
  getMasterCount,
  findExactOrCanonical,
  findFuzzySuggestions,
  searchMasterProducts,
} from '../services/masterSearchService.js';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });

// GET /api/products/stats
router.get('/stats', (req, res) => {
  try {
    const row = db.prepare('SELECT COUNT(*) as count FROM products_master').get();
    res.json({ count: row?.count ?? getMasterCount() });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load product master stats' });
  }
});

// GET /api/products/search?q=...&limit=25
router.get('/search', (req, res) => {
  try {
    const q = String(req.query?.q || '').trim();
    const limit = Number(req.query?.limit) || 25;
    if (!q) return res.json([]);
    res.json(searchMasterProducts(q, limit));
  } catch (error) {
    console.error('Error searching master products:', error);
    res.status(500).json({ error: 'Failed to search master catalog' });
  }
});

// POST /api/products/upload
// Accepts an Excel (.xlsx / .xls) or CSV file to replace the products_master table
router.post('/upload', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  try {
    // SheetJS supports both .xlsx and legacy .xls cleanly and preserves exact 13-digit numbers with raw: true
    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
    const firstSheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[firstSheetName];
    const sheetRows = XLSX.utils.sheet_to_json(worksheet, { header: 1, raw: true, defval: '' });

    // Begin transaction
    const transaction = db.transaction((rows) => {
      // Clear existing
      db.prepare('DELETE FROM products_master').run();
      
      const insert = db.prepare(`
        INSERT OR REPLACE INTO products_master (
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
    for (let i = 1; i < sheetRows.length; i++) {
      const row = sheetRows[i];
      if (!Array.isArray(row) || row.length === 0) continue;

      const costPrice = row[0];
      const sellingPrice = row[1];
      const packingUnit = row[2];
      const subCategory = row[3];
      const category = row[4];
      const itemName = row[5];
      const rawBarcode = row[6];

      if (rawBarcode !== null && rawBarcode !== undefined && String(rawBarcode).trim() !== '') {
        // Handle numeric barcodes without scientific notation
        const barcodeStr = typeof rawBarcode === 'number'
          ? Math.trunc(rawBarcode).toString()
          : normalizeArabicNumerals(String(rawBarcode));

        if (barcodeStr) {
          parsedRows.push({
            barcode: barcodeStr,
            itemName: itemName ? String(itemName).trim() : '',
            category: category ? String(category).trim() : '',
            subCategory: subCategory ? String(subCategory).trim() : '',
            packingUnit: packingUnit ? String(packingUnit).trim() : '',
            costPrice: Number(normalizeArabicNumerals(costPrice)) || 0,
            sellingPrice: Number(normalizeArabicNumerals(sellingPrice)) || 0
          });
        }
      }
    }

    if (parsedRows.length === 0) {
      return res.status(400).json({ error: 'No valid product rows found in the uploaded file.' });
    }

    transaction(parsedRows);
    const totalCount = reloadMasterIndex();

    res.json({ success: true, count: totalCount });
  } catch (error) {
    console.error('Error uploading product master:', error);
    res.status(500).json({ error: error.message || 'Failed to process Excel file' });
  }
});

// POST /api/products/validate
// Supports { barcodes: ["123", ...] } and optional { items: [{ barcode, product_name }] }
// Returns { [barcode]: masterRow | null, __suggestions: { [barcode]: MasterSuggestion[] } }
router.post('/validate', (req, res) => {
  const { barcodes, items } = req.body || {};

  const queryItems = Array.isArray(items) && items.length > 0
    ? items
    : Array.isArray(barcodes)
      ? barcodes.map(bc => ({ barcode: bc, product_name: '' }))
      : null;

  if (!queryItems) {
    return res.status(400).json({ error: 'barcodes or items array is required' });
  }

  const result = {};
  const suggestions = {};

  for (const entry of queryItems) {
    const raw = String(entry?.barcode ?? '').trim();
    const productName = String(entry?.product_name ?? '').trim();

    if (!raw && !productName) continue;

    const resolved = raw ? findExactOrCanonical(raw) : null;
    if (resolved) {
      result[raw] = resolved.match;
      if (resolved.barcode !== raw) {
        result[resolved.barcode] = resolved.match;
      }
    } else {
      if (raw) result[raw] = null;
      const key = raw || `__name__:${productName}`;
      if (!suggestions[key]) {
        const fuzzy = findFuzzySuggestions(raw, productName, 3);
        if (fuzzy.length > 0) {
          suggestions[key] = fuzzy;
        }
      }
    }
  }

  result.__suggestions = suggestions;
  res.json(result);
});

export default router;
