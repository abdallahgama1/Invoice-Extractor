import express from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import db from '../database/db.js';
import {
  normalizeArabicNumerals,
  normalizeLocalBarcode,
  reloadMasterIndex,
  upsertMasterIndexRow,
  getMasterCount,
  findExactOrCanonical,
  findFuzzySuggestions,
  searchMasterProducts,
} from '../services/masterSearchService.js';
import { getPartner } from '../services/partnerStoreService.js';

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

// POST /api/products/add
// Quickly inserts/updates a single new SKU in SQLite products_master + live in-memory index (< 1ms)
router.post('/add', (req, res) => {
  try {
    const {
      barcode,
      item_name = '',
      category = '',
      sub_category = '',
      packing_unit = '',
      cost_price = 0,
      selling_price = 0,
    } = req.body || {};

    const cleanBarcode = normalizeLocalBarcode(normalizeArabicNumerals(barcode || '')).replace(/\s+/g, '').trim();
    if (!cleanBarcode) {
      return res.status(400).json({ error: 'A valid barcode is required.' });
    }

    const row = {
      barcode: cleanBarcode,
      item_name: String(item_name || '').trim(),
      category: String(category || '').trim(),
      sub_category: String(sub_category || '').trim(),
      packing_unit: String(packing_unit || '').trim(),
      cost_price: Number(normalizeArabicNumerals(cost_price)) || 0,
      selling_price: Number(normalizeArabicNumerals(selling_price)) || 0,
    };

    db.prepare(`
      INSERT OR REPLACE INTO products_master (
        barcode, item_name, category, sub_category, packing_unit, cost_price, selling_price
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      row.barcode,
      row.item_name,
      row.category,
      row.sub_category,
      row.packing_unit,
      row.cost_price,
      row.selling_price
    );

    upsertMasterIndexRow(row);
    res.status(201).json({ success: true, product: row, totalCount: getMasterCount() });
  } catch (error) {
    console.error('Error adding product to master:', error);
    res.status(500).json({ error: error.message || 'Failed to add product to Master Catalog' });
  }
});

// GET /api/products/:barcode/history?excludeInvoiceId=...&limit=6
// Returns recent historical prices for a SKU across all saved invoices in SQLite
router.get('/:barcode/history', (req, res) => {
  try {
    const rawBarcode = String(req.params.barcode || '').trim();
    const cleanBarcode = normalizeLocalBarcode(normalizeArabicNumerals(rawBarcode)).replace(/\s+/g, '').trim();
    if (!cleanBarcode) {
      return res.status(400).json({ error: 'Barcode is required.' });
    }

    const excludeId = req.query?.excludeInvoiceId ? Number(req.query.excludeInvoiceId) : null;
    const limit = Math.min(Math.max(Number(req.query?.limit) || 6, 1), 15);

    const upperTarget = cleanBarcode.toUpperCase();
    const strippedTarget = /^\d{8,14}$/.test(cleanBarcode) ? cleanBarcode.replace(/^0+/, '') : null;
    const searchNeedle = strippedTarget && strippedTarget.length >= 7 ? strippedTarget : cleanBarcode;

    const candidates = db.prepare(`
      SELECT id, invoice_number, invoice_date, bill_type, partner_id, status, line_items, created_at
      FROM invoice_history
      WHERE line_items LIKE ?
      ORDER BY COALESCE(NULLIF(invoice_date, ''), substr(created_at, 1, 10)) DESC, id DESC
      LIMIT 60
    `).all(`%${searchNeedle}%`);

    const entries = [];
    for (const inv of candidates) {
      if (excludeId && inv.id === excludeId) continue;
      let items = [];
      try {
        items = JSON.parse(inv.line_items || '[]');
      } catch {
        continue;
      }
      if (!Array.isArray(items)) continue;

      for (const it of items) {
        const itCode = normalizeLocalBarcode(normalizeArabicNumerals(it?.barcode || '')).replace(/\s+/g, '').trim();
        if (!itCode) continue;
        const itUpper = itCode.toUpperCase();
        const isMatch =
          itUpper === upperTarget ||
          (strippedTarget && /^\d{8,14}$/.test(itCode) && itCode.replace(/^0+/, '') === strippedTarget);

        if (isMatch) {
          const price = Number(it?.price ?? it?.unit_price) || 0;
          const quantity = Number(it?.quantity) || 0;
          const billType = inv.bill_type === 'SalesBills' ? 'SalesBills' : 'OrderBills';
          const partnerType = billType === 'OrderBills' ? 'supplier' : 'customer';
          const partnerCode = inv.partner_id !== null && inv.partner_id !== undefined ? String(inv.partner_id) : '';
          const partner = partnerCode ? getPartner(partnerCode, partnerType) : null;

          entries.push({
            invoiceId: inv.id,
            invoiceNumber: inv.invoice_number || `#${inv.id}`,
            invoiceDate: inv.invoice_date || (inv.created_at ? String(inv.created_at).slice(0, 10) : ''),
            billType,
            partnerCode,
            partnerName: partner?.name || (partnerCode ? `Partner #${partnerCode}` : 'Unassigned'),
            quantity,
            price,
          });
          break; // One representative entry per invoice
        }
      }

      if (entries.length >= limit) break;
    }

    const masterResolved = findExactOrCanonical(cleanBarcode);
    const masterCost =
      masterResolved?.match?.cost_price !== undefined && masterResolved?.match?.cost_price !== null
        ? Number(masterResolved.match.cost_price)
        : null;

    const validPrices = entries.map((e) => e.price).filter((p) => p > 0);
    const summary = validPrices.length > 0
      ? {
          count: entries.length,
          minPrice: Math.min(...validPrices),
          maxPrice: Math.max(...validPrices),
          avgPrice: Number((validPrices.reduce((a, b) => a + b, 0) / validPrices.length).toFixed(4)),
          lastPrice: validPrices[0],
        }
      : { count: 0, minPrice: null, maxPrice: null, avgPrice: null, lastPrice: null };

    res.json({
      barcode: cleanBarcode,
      masterCost,
      masterItemName: masterResolved?.match?.item_name || '',
      summary,
      entries,
    });
  } catch (error) {
    console.error('Error fetching SKU price history:', error);
    res.status(500).json({ error: 'Failed to load SKU price history' });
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
