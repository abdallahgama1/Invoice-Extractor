import * as XLSX from 'xlsx';
import {
  normalizeArabicNumerals,
  normalizeArabicText,
  normalizeLocalBarcode,
  findExactOrCanonical,
} from './masterSearchService.js';
import { computeItemsSum, resolveBestPrintedTotal } from './aiService.js';

const SUMMARY_KEYWORDS = [
  'الاجمالي',
  'الاجمالى',
  'المجموع',
  'صافي',
  'صافى',
  'الضريبه',
  'ضريبه',
  'خصم',
  'فقط',
  'grand total',
  'subtotal',
  'sub total',
  'net total',
  'total amount',
  'total:',
  'vat',
  'tax',
];

const formatRawCellForPreview = (val) => {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number') {
    // Preserve integer barcodes cleanly without scientific notation
    if (Number.isInteger(val) && Math.abs(val) >= 1e7) {
      return Math.trunc(val).toString();
    }
    return String(val);
  }
  return normalizeArabicNumerals(String(val)).replace(/\r?\n/g, ' ').trim();
};

const parseNumericCell = (val) => {
  if (val === null || val === undefined || val === '') return NaN;
  if (typeof val === 'number') return val;
  const cleaned = normalizeArabicNumerals(String(val))
    .replace(/,/g, '')
    .replace(/[^\d.-]/g, '');
  return cleaned ? parseFloat(cleaned) : NaN;
};

const parseBarcodeCell = (val) => {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number') {
    return Math.trunc(val).toString();
  }
  return normalizeArabicNumerals(String(val))
    .replace(/^(كود|باركود|رقم|code|barcode|sku)[\s:_-]*/i, '')
    .replace(/[\s\r\n]+/g, '')
    .trim();
};

const isSummaryRow = (row) => {
  const joined = normalizeArabicText(row.map(formatRawCellForPreview).join(' '));
  if (!joined) return true;
  for (const kw of SUMMARY_KEYWORDS) {
    if (joined.includes(kw)) {
      // Avoid skipping a real product row that happens to have "خصم" in its long product name if it also has a valid 8+ digit barcode
      const hasEan = /\b\d{8,14}\b/.test(joined);
      if (!hasEan) return true;
    }
  }
  return false;
};

/**
 * Deterministic spreadsheet extraction:
 * 1. Parses the Excel/CSV workbook cleanly with SheetJS (`raw: true`).
 * 2. Sends only a compact preview (first 20 + last 5 non-empty rows) to the AI to detect column indices.
 * 3. Parses ALL rows locally in JavaScript with 100% precision and zero dropped rows.
 *
 * Returns null if the spreadsheet layout is non-tabular so caller can fall back to full AI extraction.
 */
export const extractSpreadsheetDeterministic = async (
  buffer,
  requestedModel,
  promptNotes,
  detectColumnsFn
) => {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return null;

  const worksheet = workbook.Sheets[firstSheetName];
  const allRows = XLSX.utils.sheet_to_json(worksheet, {
    header: 1,
    raw: true,
    defval: '',
  });

  if (!Array.isArray(allRows) || allRows.length < 2) {
    return null;
  }

  // Build preview of first 20 non-empty rows + last 5 non-empty rows (for footer grand total)
  const nonEmptyEntries = [];
  for (let r = 0; r < allRows.length; r++) {
    const formatted = allRows[r].map(formatRawCellForPreview);
    if (formatted.some(c => c.length > 0)) {
      nonEmptyEntries.push({ rowIndex: r, cells: formatted });
    }
  }

  if (nonEmptyEntries.length < 2) return null;

  const headPreview = nonEmptyEntries.slice(0, 20);
  const tailPreview = nonEmptyEntries.length > 20 ? nonEmptyEntries.slice(-5) : [];

  const formatRowLine = ({ rowIndex, cells }) => {
    const indexed = cells
      .map((c, colIdx) => (c ? `[Col ${colIdx}: ${c}]` : null))
      .filter(Boolean)
      .join(' | ');
    return `Row ${rowIndex}: ${indexed}`;
  };

  let previewText = `Total rows in sheet: ${allRows.length}\n\n--- TOP ROWS ---\n`;
  previewText += headPreview.map(formatRowLine).join('\n');
  if (tailPreview.length > 0) {
    previewText += `\n\n--- BOTTOM / FOOTER ROWS ---\n`;
    previewText += tailPreview.map(formatRowLine).join('\n');
  }

  // Ask AI to detect column indices from the compact preview
  const mapping = await detectColumnsFn(previewText, requestedModel, promptNotes);
  if (!mapping || mapping.canParseDeterministically === false) {
    return null;
  }

  const dataStartRow = Number.isInteger(mapping.dataStartRow) ? mapping.dataStartRow : 1;
  const dataEndRow =
    Number.isInteger(mapping.dataEndRow) && mapping.dataEndRow >= dataStartRow
      ? Math.min(mapping.dataEndRow, allRows.length - 1)
      : allRows.length - 1;

  const barcodeCol = Number.isInteger(mapping.barcodeCol) && mapping.barcodeCol >= 0 ? mapping.barcodeCol : -1;
  const fallbackBarcodeCol =
    Number.isInteger(mapping.fallbackBarcodeCol) && mapping.fallbackBarcodeCol >= 0
      ? mapping.fallbackBarcodeCol
      : -1;
  const nameCol = Number.isInteger(mapping.productNameCol) && mapping.productNameCol >= 0 ? mapping.productNameCol : -1;
  const qtyCol = Number.isInteger(mapping.quantityCol) && mapping.quantityCol >= 0 ? mapping.quantityCol : -1;
  const unitPriceCol = Number.isInteger(mapping.unitPriceCol) && mapping.unitPriceCol >= 0 ? mapping.unitPriceCol : -1;
  const totalCol = Number.isInteger(mapping.totalCol) && mapping.totalCol >= 0 ? mapping.totalCol : -1;

  // Must have at least barcode or product name, AND at least one numeric column (qty, unitPrice, or total)
  if (
    (barcodeCol === -1 && fallbackBarcodeCol === -1 && nameCol === -1) ||
    (qtyCol === -1 && unitPriceCol === -1 && totalCol === -1)
  ) {
    return null;
  }

  const cleanedNotes = typeof promptNotes === 'string' ? promptNotes.trim() : '';
  const items = [];

  for (let r = dataStartRow; r <= dataEndRow; r++) {
    const row = allRows[r];
    if (!Array.isArray(row)) continue;

    const primaryBarcode = barcodeCol >= 0 ? parseBarcodeCell(row[barcodeCol]) : '';
    const fallbackBarcode = fallbackBarcodeCol >= 0 ? parseBarcodeCell(row[fallbackBarcodeCol]) : '';
    let barcode = primaryBarcode || fallbackBarcode;
    let productName = nameCol >= 0 ? formatRawCellForPreview(row[nameCol]) : '';

    // Skip empty rows and summary/footer rows
    if (!barcode && !productName) continue;
    if (isSummaryRow(row) && !barcode) continue;

    const rawQty = qtyCol >= 0 ? parseNumericCell(row[qtyCol]) : NaN;
    const rawTotal = totalCol >= 0 ? parseNumericCell(row[totalCol]) : NaN;
    const rawUnitPrice = unitPriceCol >= 0 ? parseNumericCell(row[unitPriceCol]) : NaN;

    // Skip non-data header/footer lines where all numeric columns are NaN
    if (isNaN(rawQty) && isNaN(rawTotal) && isNaN(rawUnitPrice)) continue;

    const qty = !isNaN(rawQty) && rawQty > 0 ? rawQty : 1;
    const total = !isNaN(rawTotal) ? rawTotal : 0;
    const extractedUnit = !isNaN(rawUnitPrice) ? rawUnitPrice : 0;

    let unitPrice = 0;
    if (total > 0 && extractedUnit > 0 && qty > 1) {
      const expectedTotal = extractedUnit * qty;
      const totalMatchesUnit = Math.abs(total - extractedUnit) / extractedUnit < 0.02;
      const totalFarFromExpected = Math.abs(total - expectedTotal) / expectedTotal > 0.2;
      unitPrice =
        totalMatchesUnit && totalFarFromExpected
          ? Number(extractedUnit.toFixed(4))
          : Number((total / qty).toFixed(4));
    } else if (total > 0) {
      unitPrice = Number((total / qty).toFixed(4));
    } else if (extractedUnit > 0) {
      unitPrice = Number(extractedUnit.toFixed(4));
    }

    // Normalize barcode canonically against master catalog
    barcode = normalizeLocalBarcode(barcode);
    const resolved = barcode ? findExactOrCanonical(barcode) : null;
    if (resolved) {
      barcode = resolved.barcode;
    } else if (!cleanedNotes || !barcode) {
      // Check if product name begins with an 8-14 digit EAN barcode
      const leadMatch = productName.match(/^(\d{8,14})\b\s*(.*)/);
      if (leadMatch) {
        const cand = leadMatch[1];
        const candResolved = findExactOrCanonical(cand);
        if (candResolved || !barcode) {
          barcode = candResolved ? candResolved.barcode : cand;
          if (leadMatch[2]?.trim()) productName = leadMatch[2].trim();
        }
      }
    }

    items.push({
      barcode,
      quantity: qty,
      product_name: productName,
      price: unitPrice,
    });
  }

  if (items.length === 0) {
    return null;
  }

  const grandTotalNum = parseNumericCell(mapping.invoiceGrandTotal);
  const subtotalNum = parseNumericCell(mapping.invoiceSubtotal);
  const resolvedTotal = resolveBestPrintedTotal(computeItemsSum(items), grandTotalNum, subtotalNum);

  console.log(
    `[Spreadsheet Service] Deterministic extraction parsed ${items.length} items from ${allRows.length} rows.`
  );

  return {
    invoiceDate: mapping.invoiceDate ? normalizeArabicNumerals(mapping.invoiceDate) : null,
    invoiceNumber: mapping.invoiceNumber ? normalizeArabicNumerals(mapping.invoiceNumber) : null,
    invoiceGrandTotal: resolvedTotal,
    items,
  };
};
