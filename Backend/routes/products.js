import express from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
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
    const row = db.prepare(`
      SELECT
        COUNT(*) as count,
        SUM(CASE WHEN COALESCE(is_manual, 0) = 1 THEN 1 ELSE 0 END) as manualCount
      FROM products_master
    `).get();
    res.json({
      count: row?.count ?? getMasterCount(),
      manualCount: Number(row?.manualCount) || 0,
    });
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
        barcode, item_name, category, sub_category, packing_unit, cost_price, selling_price, is_manual, added_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP)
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
    const manualRow = db.prepare('SELECT COUNT(*) as c FROM products_master WHERE COALESCE(is_manual, 0) = 1').get();
    res.status(201).json({
      success: true,
      product: { ...row, is_manual: 1 },
      totalCount: getMasterCount(),
      manualCount: Number(manualRow?.c) || 0,
    });
  } catch (error) {
    console.error('Error adding product to master:', error);
    res.status(500).json({ error: error.message || 'Failed to add product to Master Catalog' });
  }
});

// GET /api/products/manual
// Lists all manually quick-added SKUs preserved across Master Sheet re-uploads
router.get('/manual', (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT barcode, item_name, category, sub_category, packing_unit, cost_price, selling_price, added_at
      FROM products_master
      WHERE COALESCE(is_manual, 0) = 1
      ORDER BY COALESCE(added_at, '') DESC, barcode ASC
    `).all();
    res.json(rows);
  } catch (error) {
    console.error('Error listing manual master products:', error);
    res.status(500).json({ error: 'Failed to load manually added SKUs' });
  }
});

// GET /api/products/manual/export
// Exports all quick-added SKUs in the exact 7-column layout of the ERP Master Sheet
router.get('/manual/export', async (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT barcode, item_name, category, sub_category, packing_unit, cost_price, selling_price
      FROM products_master
      WHERE COALESCE(is_manual, 0) = 1
      ORDER BY COALESCE(added_at, '') DESC, barcode ASC
    `).all();

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Invoice Extractor Pro';
    workbook.created = new Date();
    const sheet = workbook.addWorksheet('New_Master_SKUs');

    sheet.columns = [
      { header: 'Cost Price', key: 'cost_price', width: 15 },
      { header: 'Selling Price', key: 'selling_price', width: 15 },
      { header: 'Packing Unit', key: 'packing_unit', width: 16 },
      { header: 'Sub Category', key: 'sub_category', width: 18 },
      { header: 'Category', key: 'category', width: 20 },
      { header: 'Item Name', key: 'item_name', width: 38 },
      { header: 'Barcode', key: 'barcode', width: 22 },
    ];

    const headerRow = sheet.getRow(1);
    headerRow.height = 28;
    headerRow.eachCell((cell) => {
      cell.font = { name: 'Arial', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    for (const r of rows) {
      const added = sheet.addRow({
        cost_price: Number(r.cost_price) || 0,
        selling_price: Number(r.selling_price) || 0,
        packing_unit: r.packing_unit || '',
        sub_category: r.sub_category || '',
        category: r.category || '',
        item_name: r.item_name || '',
        barcode: String(r.barcode || ''),
      });
      added.height = 22;
      added.getCell('barcode').numFmt = '@';
    }

    const today = new Date().toISOString().slice(0, 10);
    const buffer = await workbook.xlsx.writeBuffer();
    res.setHeader('Content-Disposition', `attachment; filename="New_Master_SKUs_${today}.xlsx"`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(Buffer.from(buffer));
  } catch (error) {
    console.error('Error exporting manual master products:', error);
    res.status(500).json({ error: 'Failed to export newly added SKUs' });
  }
});

// DELETE /api/products/manual/:barcode
router.delete('/manual/:barcode', (req, res) => {
  try {
    const code = String(req.params.barcode || '').trim();
    if (!code) return res.status(400).json({ error: 'Barcode is required' });

    const info = db
      .prepare('DELETE FROM products_master WHERE barcode = ? AND COALESCE(is_manual, 0) = 1')
      .run(code);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Manual SKU not found' });
    }

    const totalCount = reloadMasterIndex();
    const manualRow = db.prepare('SELECT COUNT(*) as c FROM products_master WHERE COALESCE(is_manual, 0) = 1').get();
    res.json({
      success: true,
      deleted: code,
      totalCount,
      manualCount: Number(manualRow?.c) || 0,
    });
  } catch (error) {
    console.error('Error deleting manual master product:', error);
    res.status(500).json({ error: 'Failed to delete manual SKU' });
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

    // Begin transaction: replace official ERP rows while preserving quick-added manual SKUs not yet in the ERP sheet
    const transaction = db.transaction((rows) => {
      db.prepare('DELETE FROM products_master WHERE COALESCE(is_manual, 0) = 0').run();

      const insert = db.prepare(`
        INSERT OR REPLACE INTO products_master (
          barcode, item_name, category, sub_category, packing_unit, cost_price, selling_price, is_manual, added_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL)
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
    const manualRow = db.prepare('SELECT COUNT(*) as c FROM products_master WHERE COALESCE(is_manual, 0) = 1').get();
    const preservedManualCount = Number(manualRow?.c) || 0;

    res.json({ success: true, count: totalCount, preservedManualCount });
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
