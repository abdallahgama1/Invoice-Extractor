import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument } from 'pdf-lib';
import {
  normalizeArabicNumerals,
  normalizeArabicText,
  normalizeLocalBarcode,
  findExactOrCanonical,
} from './masterSearchService.js';
import { computeItemsSum, resolveBestPrintedTotal } from './aiService.js';

const PAGES_PER_BATCH = 4;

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

const parseNumericCell = (val) => {
  if (val === null || val === undefined || val === '') return NaN;
  if (typeof val === 'number') return val;
  const cleaned = normalizeArabicNumerals(String(val))
    .replace(/(?<=\d)[،,](?=\d{3}(?:\D|$))/g, '')
    .replace(/,/g, '')
    .replace(/[^\d.-]/g, '');
  return cleaned ? parseFloat(cleaned) : NaN;
};

const parseBarcodeCell = (val) => {
  if (val === null || val === undefined || val === '') return '';
  const str = normalizeArabicNumerals(String(val))
    .replace(/^(كود|باركود|رقم|code|barcode|sku)[\s:_-]*/i, '')
    .trim();
  // Never treat Arabic product descriptions as a barcode
  if (/[\u0600-\u06FF]/.test(str)) {
    const leadEan = str.match(/^(\d{8,14})\b/);
    return leadEan ? leadEan[1] : '';
  }
  return str.replace(/[\s\r\n]+/g, '').trim();
};

const isSummaryCells = (cells) => {
  const joined = normalizeArabicText(cells.join(' '));
  if (!joined) return true;
  for (const kw of SUMMARY_KEYWORDS) {
    if (joined.includes(kw)) {
      const hasEan = /\b\d{8,14}\b/.test(joined);
      if (!hasEan) return true;
    }
  }
  return false;
};

/**
 * Groups pdfjs text items on a single page into horizontal rows separated by columns,
 * preserving exact (x, y, width) item geometry for deterministic X-band column alignment.
 */
const extractPageLayoutText = async (page, pageNum, totalPages) => {
  const viewport = page.getViewport({ scale: 1 });
  const pageWidth = viewport?.width || 612;
  const tc = await page.getTextContent();
  const rawItems = (tc.items || [])
    .filter(it => typeof it.str === 'string' && it.str.trim().length > 0)
    .map(it => {
      const normalized = it.str.normalize('NFKC').trim();
      const cleaned = normalizeArabicNumerals(normalized).replace(
        /(?<=\d)[،,](?=\d{3}(?:\D|$))/g,
        ''
      );
      return {
        str: normalized,
        cleaned,
        x: it.transform ? it.transform[4] : 0,
        y: it.transform ? it.transform[5] : 0,
        width: Math.max(it.width || 0, 2),
      };
    });

  if (rawItems.length === 0) {
    return {
      pageNum,
      pageWidth,
      text: '',
      rawRows: [],
      charCount: 0,
      digitCount: 0,
      printableRatio: 0,
      singleCharRatio: 1,
      isRtl: false,
    };
  }

  let arabicChars = 0;
  let latinChars = 0;
  let printableChars = 0;
  let totalChars = 0;
  let digitChars = 0;
  let singleCharItems = 0;

  for (const it of rawItems) {
    if (it.str.length === 1) singleCharItems++;
    const asciiNum = normalizeArabicNumerals(it.str);
    for (const ch of asciiNum) {
      totalChars++;
      if (/[\u0600-\u06FF]/.test(ch)) {
        arabicChars++;
        printableChars++;
      } else if (/[A-Za-z]/.test(ch)) {
        latinChars++;
        printableChars++;
      } else if (/[0-9]/.test(ch)) {
        digitChars++;
        printableChars++;
      } else if (/[\s.,:\-_/()&%+*#$@!?"'،؛]/.test(ch)) {
        printableChars++;
      }
    }
  }

  const isRtl = arabicChars > latinChars;
  const printableRatio = totalChars > 0 ? printableChars / totalChars : 0;
  const singleCharRatio = rawItems.length > 0 ? singleCharItems / rawItems.length : 1;

  // Group items into horizontal rows (within 3.5pt Y tolerance)
  const rows = [];
  const sortedByY = [...rawItems].sort((a, b) => b.y - a.y);

  for (const item of sortedByY) {
    let targetRow = null;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (Math.abs(rows[i].y - item.y) <= 3.5) {
        targetRow = rows[i];
        break;
      }
      if (rows[i].y - item.y > 10) break;
    }
    if (!targetRow) {
      targetRow = { y: item.y, items: [] };
      rows.push(targetRow);
    }
    targetRow.items.push(item);
  }

  // Format each row into pipe-delimited columns in reading order (for text-batch fallback)
  const formattedLines = rows.map(row => {
    const ordered = [...row.items].sort((a, b) => (isRtl ? b.x - a.x : a.x - b.x));
    const cells = [];
    for (const item of ordered) {
      const cleaned = item.cleaned;
      if (cells.length === 0) {
        cells.push({ text: cleaned, x: item.x, width: item.width });
      } else {
        const prev = cells[cells.length - 1];
        const gap = isRtl
          ? prev.x - (item.x + item.width)
          : item.x - (prev.x + prev.width);
        if (gap < 6 && gap > -10) {
          prev.text = `${prev.text} ${cleaned}`.replace(/\s+/g, ' ').trim();
          prev.x = isRtl ? Math.min(prev.x, item.x) : prev.x;
          prev.width = Math.max(prev.width, Math.abs(prev.x - item.x) + item.width);
        } else {
          cells.push({ text: cleaned, x: item.x, width: item.width });
        }
      }
    }
    return cells.map(c => c.text).join(' | ');
  });

  const directionNote = isRtl
    ? 'Columns are separated by " | " and ordered RIGHT-TO-LEFT (Col 1 from right | Col 2 from right | ...)'
    : 'Columns are separated by " | " and ordered LEFT-TO-RIGHT (Col 1 from left | Col 2 from left | ...)';

  const pageHeader = `=== PDF PAGE ${pageNum} of ${totalPages} (${directionNote}) ===`;
  return {
    pageNum,
    pageWidth,
    text: `${pageHeader}\n${formattedLines.join('\n')}`,
    rawRows: rows.map(r => ({
      y: r.y,
      items: r.items.map(it => ({
        text: it.cleaned,
        x: it.x,
        width: it.width,
      })),
    })),
    charCount: totalChars,
    digitCount: digitChars,
    printableRatio,
    singleCharRatio,
    isRtl,
  };
};

/**
 * Projects all multi-item rows across every PDF page onto a true 1D X-occupancy histogram
 * to discover exact column bands — fixing split-description fragments (e.g. invoice_56)
 * and preserving empty column slots on sparse tester/summary rows (e.g. invoice_325 p.13-14).
 */
export const buildAlignedPdfTable = (pageResults) => {
  if (!Array.isArray(pageResults) || pageResults.length === 0) return null;

  const rtlPages = pageResults.filter(p => p.isRtl).length;
  const isRtl = rtlPages >= pageResults.length / 2;
  const maxWidth = Math.max(...pageResults.map(p => p.pageWidth || 612), 612);
  const binCount = Math.ceil(maxWidth) + 24;
  const occ = new Uint32Array(binCount);

  let qualifyingRows = 0;
  for (const page of pageResults) {
    for (const row of page.rawRows || []) {
      if (row.items.length < 3) continue;
      qualifyingRows++;
      for (const it of row.items) {
        // Ignore ultra-wide banner/wording spans (> 38% of page width) so they don't merge columns
        if (it.width > maxWidth * 0.38) continue;
        const start = Math.max(0, Math.floor(it.x));
        const end = Math.min(binCount - 1, Math.ceil(it.x + Math.max(it.width, 3)));
        for (let b = start; b <= end; b++) {
          occ[b]++;
        }
      }
    }
  }

  if (qualifyingRows < 2) return null;

  // Minimum frequency to form a column band (25% support prevents minority sparse/tester rows from bridging adjacent columns)
  const minSupport = Math.max(2, Math.floor(qualifyingRows * 0.25));
  const rawBands = [];
  let inBand = false;
  let bandStart = 0;

  for (let b = 0; b < binCount; b++) {
    if (occ[b] >= minSupport) {
      if (!inBand) {
        inBand = true;
        bandStart = b;
      }
    } else if (inBand) {
      rawBands.push({ start: bandStart, end: b - 1 });
      inBand = false;
    }
  }
  if (inBand) {
    rawBands.push({ start: bandStart, end: binCount - 1 });
  }

  // Merge tiny <= 2pt gaps inside the same column
  const bands = [];
  for (const band of rawBands) {
    if (bands.length === 0) {
      bands.push({ ...band });
    } else {
      const prev = bands[bands.length - 1];
      if (band.start - prev.end <= 2) {
        prev.end = band.end;
      } else {
        bands.push({ ...band });
      }
    }
  }

  if (bands.length < 4 || bands.length > 14) {
    return null;
  }

  // Order bands in reading direction (RTL: Col 0 = rightmost; LTR: Col 0 = leftmost)
  bands.sort((a, b) => (isRtl ? b.start - a.start : a.start - b.start));

  // Profile each band's dominant content type (pure code/number vs Arabic/multi-word text)
  // so wide sparse-row descriptions overlapping a code column route cleanly to the text column.
  const bandCodeCount = new Array(bands.length).fill(0);
  const bandTextCount = new Array(bands.length).fill(0);
  const isPureCodeOrNum = (s) => /^[\dA-Za-z\-_.,/%]+$/.test(String(s || '').trim());

  const getOverlappingBands = (item) => {
    const itemStart = item.x;
    const itemEnd = item.x + Math.max(item.width, 2);
    const hits = [];
    for (let i = 0; i < bands.length; i++) {
      const overlap = Math.min(itemEnd, bands[i].end + 2) - Math.max(itemStart, bands[i].start - 2);
      if (overlap > 0) hits.push({ idx: i, overlap });
    }
    return hits;
  };

  for (const page of pageResults) {
    for (const row of page.rawRows || []) {
      if (row.items.length < 3) continue;
      for (const it of row.items) {
        const hits = getOverlappingBands(it);
        if (hits.length === 1) {
          if (isPureCodeOrNum(it.text)) bandCodeCount[hits[0].idx]++;
          else bandTextCount[hits[0].idx]++;
        }
      }
    }
  }

  const bandIsCodeDominant = bands.map((_, i) => {
    const total = bandCodeCount[i] + bandTextCount[i];
    return total >= 3 && bandCodeCount[i] / total >= 0.75;
  });

  const findBandIndex = (item) => {
    const itemStart = item.x;
    const itemEnd = item.x + Math.max(item.width, 2);
    const itemMid = (itemStart + itemEnd) / 2;
    const hits = getOverlappingBands(item);

    if (hits.length === 1) return hits[0].idx;
    if (hits.length > 1) {
      const itemIsText = !isPureCodeOrNum(item.text);
      // If a descriptive text span overlaps both a code column and a text column, pick the text column
      if (itemIsText) {
        const textHits = hits.filter(h => !bandIsCodeDominant[h.idx]);
        if (textHits.length > 0) {
          textHits.sort((a, b) => b.overlap - a.overlap);
          return textHits[0].idx;
        }
      }
      hits.sort((a, b) => b.overlap - a.overlap);
      return hits[0].idx;
    }

    // Nearest band within 22pt tolerance
    let nearestIdx = -1;
    let nearestDist = 22;
    for (let i = 0; i < bands.length; i++) {
      const dist =
        itemMid < bands[i].start
          ? bands[i].start - itemMid
          : itemMid > bands[i].end
            ? itemMid - bands[i].end
            : 0;
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestIdx = i;
      }
    }
    return nearestIdx;
  };

  const alignedRows = [];
  const headerLines = [];
  const footerLines = [];
  let sparseNonTableLines = 0;

  for (let pIdx = 0; pIdx < pageResults.length; pIdx++) {
    const page = pageResults[pIdx];
    const isFirstPage = pIdx === 0;
    const isLastPage = pIdx === pageResults.length - 1;
    let seenTableOnPage = false;

    for (const row of page.rawRows || []) {
      const ordered = [...row.items].sort((a, b) => (isRtl ? b.x - a.x : a.x - b.x));
      const joinedLine = ordered.map(it => it.text).join(' | ');

      if (row.items.length < 3) {
        if (isFirstPage && !seenTableOnPage) {
          headerLines.push(joinedLine);
        } else if (isLastPage && seenTableOnPage) {
          footerLines.push(joinedLine);
        } else if (seenTableOnPage) {
          // Track single-line wrapped continuation rows inside the table body
          sparseNonTableLines++;
        }
        continue;
      }

      // Project row onto discovered X-column bands
      const cells = new Array(bands.length).fill('');
      let placedCount = 0;
      for (const item of ordered) {
        const bIdx = findBandIndex(item);
        if (bIdx >= 0) {
          cells[bIdx] = cells[bIdx] ? `${cells[bIdx]} ${item.text}` : item.text;
          placedCount++;
        }
      }

      if (placedCount >= 3) {
        seenTableOnPage = true;
        alignedRows.push({ pageNum: page.pageNum, cells });
      } else if (isFirstPage && !seenTableOnPage) {
        headerLines.push(joinedLine);
      } else if (isLastPage && seenTableOnPage) {
        footerLines.push(joinedLine);
      }
    }
  }

  return {
    isRtl,
    columnCount: bands.length,
    bands,
    alignedRows,
    headerLines,
    footerLines,
    sparseNonTableLines,
    pageCount: pageResults.length,
  };
};

/**
 * Deterministic Digital PDF extraction:
 * Sends ONLY the first 20 + last 15 X-aligned rows (plus header/footer lines) to AI once (~1.5s)
 * to identify column indices, then parses ALL pages/rows in Node (~5ms) with strict sanity gates.
 * Returns null on irregular/wrapped layouts so caller seamlessly falls back to batched AI extraction.
 */
export const extractPdfDeterministic = async (
  pdfInfo,
  requestedModel,
  promptNotes,
  detectColumnsFn
) => {
  if (!pdfInfo || pdfInfo.mode !== 'digital_text' || !pdfInfo.alignedTable) {
    return null;
  }

  const table = pdfInfo.alignedTable;
  const { alignedRows, headerLines, footerLines, columnCount, isRtl, sparseNonTableLines } = table;

  if (!Array.isArray(alignedRows) || alignedRows.length < 3) {
    return null;
  }

  // If there are many mid-table wrapped single-item continuation lines (like Bubblzz multi-line descriptions),
  // avoid losing wrapped text by deferring to full batched digital-text AI.
  if (alignedRows.length >= 4 && sparseNonTableLines > alignedRows.length * 0.35) {
    console.log(
      `[PDF Service] Detected wrapped multi-line rows (${sparseNonTableLines} continuation lines vs ${alignedRows.length} rows) -> using batched AI.`
    );
    return null;
  }

  const headPreview = alignedRows.slice(0, 20);
  const tailPreview = alignedRows.length > 20 ? alignedRows.slice(-15) : [];

  const formatRow = (entry, idx) => {
    const indexed = entry.cells
      .map((c, colIdx) => (c ? `[Col ${colIdx}: ${c}]` : null))
      .filter(Boolean)
      .join(' | ');
    return `Row ${idx} (p.${entry.pageNum}): ${indexed}`;
  };

  const dirNote = isRtl
    ? 'Columns are ordered RIGHT-TO-LEFT: Col 0 is rightmost (1st from right), Col 1 is 2nd from right, Col 2 is 3rd from right, etc.'
    : 'Columns are ordered LEFT-TO-RIGHT: Col 0 is leftmost (1st from left), Col 1 is 2nd from left, etc.';

  let previewText = `Digital PDF X-Aligned Table (${pdfInfo.pageCount} pages, ${alignedRows.length} candidate table rows, ${columnCount} columns)\n${dirNote}\n`;

  if (headerLines.length > 0) {
    previewText += `\n--- PAGE 1 HEADER LINES (invoice #, date, supplier/branch) ---\n`;
    previewText += headerLines.slice(0, 15).join('\n');
  }

  previewText += `\n\n--- TOP TABLE ROWS ---\n`;
  previewText += headPreview.map((r, i) => formatRow(r, i)).join('\n');

  if (tailPreview.length > 0) {
    const tailOffset = alignedRows.length - tailPreview.length;
    previewText += `\n\n--- BOTTOM TABLE ROWS (check if last pages omit EAN column for testers -> set fallbackBarcodeCol) ---\n`;
    previewText += tailPreview.map((r, i) => formatRow(r, tailOffset + i)).join('\n');
  }

  if (footerLines.length > 0) {
    previewText += `\n\n--- FINAL PAGE FOOTER LINES (subtotals / grand total) ---\n`;
    previewText += footerLines.slice(-15).join('\n');
  }

  const mapping = await detectColumnsFn(previewText, requestedModel, promptNotes);
  if (!mapping || mapping.canParseDeterministically === false) {
    return null;
  }

  const barcodeCol = Number.isInteger(mapping.barcodeCol) && mapping.barcodeCol >= 0 ? mapping.barcodeCol : -1;
  const fallbackBarcodeCol =
    Number.isInteger(mapping.fallbackBarcodeCol) && mapping.fallbackBarcodeCol >= 0
      ? mapping.fallbackBarcodeCol
      : -1;
  const nameCol =
    Number.isInteger(mapping.productNameCol) && mapping.productNameCol >= 0
      ? mapping.productNameCol
      : -1;
  const qtyCol = Number.isInteger(mapping.quantityCol) && mapping.quantityCol >= 0 ? mapping.quantityCol : -1;
  const unitPriceCol =
    Number.isInteger(mapping.unitPriceCol) && mapping.unitPriceCol >= 0 ? mapping.unitPriceCol : -1;
  const totalCol = Number.isInteger(mapping.totalCol) && mapping.totalCol >= 0 ? mapping.totalCol : -1;

  if (
    (barcodeCol === -1 && fallbackBarcodeCol === -1 && nameCol === -1) ||
    (qtyCol === -1 && unitPriceCol === -1 && totalCol === -1)
  ) {
    return null;
  }

  const cleanedNotes = typeof promptNotes === 'string' ? promptNotes.trim() : '';
  const items = [];
  let mathChecked = 0;
  let mathConsistent = 0;
  let numericCandidateRows = 0;

  for (let i = 0; i < alignedRows.length; i++) {
    const cells = alignedRows[i].cells;
    const rawQty = qtyCol >= 0 ? parseNumericCell(cells[qtyCol]) : NaN;
    const rawUnit = unitPriceCol >= 0 ? parseNumericCell(cells[unitPriceCol]) : NaN;
    const rawTotal = totalCol >= 0 ? parseNumericCell(cells[totalCol]) : NaN;

    // Skip repeated column-header rows or text-only header lines where numeric columns are NaN
    if (isNaN(rawQty) && isNaN(rawUnit) && isNaN(rawTotal)) continue;
    // Require at least qty or total to be a valid positive/zero number
    if (qtyCol >= 0 && isNaN(rawQty) && totalCol >= 0 && isNaN(rawTotal)) continue;

    const rawPrimaryCell = barcodeCol >= 0 ? String(cells[barcodeCol] || '').trim() : '';
    let primaryBarcode = parseBarcodeCell(rawPrimaryCell);
    const fallbackBarcode = fallbackBarcodeCol >= 0 ? parseBarcodeCell(cells[fallbackBarcodeCol]) : '';
    let barcode = primaryBarcode || fallbackBarcode;
    let productName = nameCol >= 0 ? String(cells[nameCol] || '').trim() : '';
    // If a sparse-row Arabic description spilled into the empty primary barcode cell, preserve it as productName
    if (!productName && !primaryBarcode && /[\u0600-\u06FF]/.test(rawPrimaryCell)) {
      productName = rawPrimaryCell;
    }
    // If barcode and product description shared the same X-column band, strip the redundant leading barcode from productName
    if (barcode && productName && (barcodeCol === nameCol || barcode.length >= 8) && productName.startsWith(barcode)) {
      const stripped = productName.slice(barcode.length).replace(/^[\s\-–—|:]+/, '').trim();
      if (stripped) productName = stripped;
    }

    if (!barcode && !productName) continue;
    if (isSummaryCells(cells) && !barcode) continue;

    numericCandidateRows++;

    const qty = !isNaN(rawQty) && rawQty > 0 ? rawQty : 1;
    const total = !isNaN(rawTotal) ? rawTotal : 0;
    const extractedUnit = !isNaN(rawUnit) ? rawUnit : 0;

    if (qty > 0 && extractedUnit > 0 && total > 0) {
      mathChecked++;
      const expected = qty * extractedUnit;
      if (Math.abs(total - expected) / Math.max(expected, 0.01) <= 0.03) {
        mathConsistent++;
      }
    }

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

    // Canonical master-catalog barcode normalization
    barcode = normalizeLocalBarcode(barcode);
    const resolved = barcode ? findExactOrCanonical(barcode) : null;
    if (resolved) {
      barcode = resolved.barcode;
    } else if (!cleanedNotes || !barcode) {
      const leadMatch = productName.match(/^[\[(]?(\d{8,14})[\])]?\b\s*(.*)/);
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

  // Sanity Gate 1: must parse meaningful items
  if (items.length === 0) return null;

  // Sanity Gate 2: if both unitPrice and total were mapped on >= 5 rows, require >= 80% arithmetic consistency
  // (catches complex per-line discount/VAT layouts like Bubblzz where qty * unitPrice != net amount)
  if (mathChecked >= 5 && mathConsistent / mathChecked < 0.8) {
    console.log(
      `[PDF Service] Deterministic math check failed (${mathConsistent}/${mathChecked} consistent) -> falling back to batched AI.`
    );
    return null;
  }

  // Sanity Gate 3: if PDF has many multi-column rows, make sure we didn't drop > 50% of numeric rows
  if (numericCandidateRows >= 6 && items.length < Math.floor(numericCandidateRows * 0.7)) {
    console.log(
      `[PDF Service] Deterministic coverage too low (${items.length}/${numericCandidateRows}) -> falling back to batched AI.`
    );
    return null;
  }

  const grandTotalNum = parseNumericCell(mapping.invoiceGrandTotal);
  const subtotalNum = parseNumericCell(mapping.invoiceSubtotal);
  const resolvedTotal = resolveBestPrintedTotal(computeItemsSum(items), grandTotalNum, subtotalNum);

  console.log(
    `[PDF Service] Deterministic X-column extraction parsed ${items.length} items across ${pdfInfo.pageCount} page(s) (cols=${columnCount}, math=${mathConsistent}/${mathChecked}).`
  );

  return {
    invoiceDate: mapping.invoiceDate ? normalizeArabicNumerals(mapping.invoiceDate) : null,
    invoiceNumber: mapping.invoiceNumber ? normalizeArabicNumerals(mapping.invoiceNumber) : null,
    invoiceGrandTotal: resolvedTotal,
    items,
    extractionMode: 'deterministic_pdf',
  };
};

/**
 * Splits a PDF buffer into multi-page chunks using pdf-lib (e.g. 4 pages per chunk)
 * so large scanned/custom-font PDFs can be extracted in parallel with Vision.
 */
export const splitPdfIntoChunks = async (buffer, pagesPerBatch = PAGES_PER_BATCH) => {
  const srcDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const totalPages = srcDoc.getPageCount();

  if (totalPages <= pagesPerBatch) {
    return [buffer];
  }

  const chunks = [];
  for (let start = 0; start < totalPages; start += pagesPerBatch) {
    const end = Math.min(start + pagesPerBatch, totalPages);
    const chunkDoc = await PDFDocument.create();
    const indices = [];
    for (let p = start; p < end; p++) indices.push(p);
    const copiedPages = await chunkDoc.copyPages(srcDoc, indices);
    copiedPages.forEach(page => chunkDoc.addPage(page));
    const chunkBytes = await chunkDoc.save();
    chunks.push(Buffer.from(chunkBytes));
  }
  return chunks;
};

/**
 * Analyzes an uploaded PDF buffer and selects the optimal extraction mode:
 * - 'digital_text': Clean vector text PDF -> returns both X-aligned table (for deterministic fast path) and 4-page text batches
 * - 'vision_chunks': Scanned or custom-font fragmented PDF -> returns split PDF buffers (4 pages/batch)
 */
export const analyzePdfBuffer = async (buffer, pagesPerBatch = PAGES_PER_BATCH) => {
  try {
    const uint8 = new Uint8Array(buffer);
    const loadingTask = pdfjsLib.getDocument({
      data: uint8,
      useSystemFonts: true,
      disableFontFace: true,
      verbosity: 0,
    });
    const pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages;

    const pageResults = [];
    let cleanPages = 0;

    for (let p = 1; p <= totalPages; p++) {
      const page = await pdfDoc.getPage(p);
      const info = await extractPageLayoutText(page, p, totalPages);
      pageResults.push(info);

      // Quality Gate: reject scanned pages, garbled custom fonts, and per-character fragmented Arabic PDFs
      const isPageClean =
        info.charCount >= 40 &&
        info.digitCount >= 8 &&
        info.printableRatio >= 0.85 &&
        info.singleCharRatio < 0.45;

      if (isPageClean) cleanPages++;
    }

    if (typeof pdfDoc.cleanup === 'function') {
      await pdfDoc.cleanup();
    }
    if (typeof loadingTask.destroy === 'function') {
      await loadingTask.destroy();
    }

    const cleanRatio = totalPages > 0 ? cleanPages / totalPages : 0;

    if (cleanRatio >= 0.7) {
      const textBatches = [];
      for (let i = 0; i < pageResults.length; i += pagesPerBatch) {
        const slice = pageResults.slice(i, i + pagesPerBatch).map(r => r.text);
        textBatches.push(slice.join('\n\n'));
      }
      const alignedTable = buildAlignedPdfTable(pageResults);
      console.log(
        `[PDF Service] Clean digital PDF detected (${totalPages} pages, ${cleanPages}/${totalPages} clean, ${alignedTable ? `${alignedTable.columnCount} X-cols / ${alignedTable.alignedRows.length} rows` : 'non-grid'}) -> ${textBatches.length} text batch(es).`
      );
      return {
        mode: 'digital_text',
        pageCount: totalPages,
        textBatches,
        alignedTable,
      };
    }

    const pdfChunks = await splitPdfIntoChunks(buffer, pagesPerBatch);
    console.log(
      `[PDF Service] Scanned/complex PDF detected (${totalPages} pages, ${cleanPages}/${totalPages} clean) -> ${pdfChunks.length} vision chunk(s).`
    );
    return {
      mode: 'vision_chunks',
      pageCount: totalPages,
      pdfChunks,
    };
  } catch (err) {
    console.warn('[PDF Service] Analysis failed, falling back to raw Vision PDF:', err.message);
    return {
      mode: 'vision_chunks',
      pageCount: 1,
      pdfChunks: [buffer],
    };
  }
};
