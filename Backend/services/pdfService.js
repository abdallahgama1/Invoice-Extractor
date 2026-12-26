import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument } from 'pdf-lib';
import { normalizeArabicNumerals } from './masterSearchService.js';

const PAGES_PER_BATCH = 4;

/**
 * Groups pdfjs text items on a single page into horizontal rows separated by columns.
 * Returns { text, charCount, digitCount, printableRatio, singleCharRatio, isRtl }.
 */
const extractPageLayoutText = async (page, pageNum, totalPages) => {
  const tc = await page.getTextContent();
  const rawItems = (tc.items || [])
    .filter(it => typeof it.str === 'string' && it.str.trim().length > 0)
    .map(it => {
      const normalized = it.str.normalize('NFKC').trim();
      return {
        str: normalized,
        x: it.transform ? it.transform[4] : 0,
        y: it.transform ? it.transform[5] : 0,
        width: it.width || 0,
      };
    });

  if (rawItems.length === 0) {
    return {
      text: '',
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

  // Format each row into pipe-delimited columns in reading order
  const formattedLines = rows.map(row => {
    // RTL Arabic invoices: sort descending X (Col 1 from right | Col 2 from right | ...)
    // LTR invoices: sort ascending X (Col 1 from left | Col 2 from left | ...)
    const ordered = row.items.sort((a, b) => (isRtl ? b.x - a.x : a.x - b.x));
    const cells = [];
    for (const item of ordered) {
      const cleaned = normalizeArabicNumerals(item.str).replace(/(?<=\d)[،,](?=\d{3}(?:\D|$))/g, '');
      if (cells.length === 0) {
        cells.push({ text: cleaned, x: item.x, width: item.width });
      } else {
        const prev = cells[cells.length - 1];
        // Merge closely adjacent fragments on the same column; separate distinct columns with " | "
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
    text: `${pageHeader}\n${formattedLines.join('\n')}`,
    charCount: totalChars,
    digitCount: digitChars,
    printableRatio,
    singleCharRatio,
    isRtl,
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
 * - 'digital_text': Clean vector text PDF -> returns row-aligned text batches (4 pages/batch)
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
      // Fast Path: Digital text PDF -> batch into groups of pagesPerBatch
      const textBatches = [];
      for (let i = 0; i < pageResults.length; i += pagesPerBatch) {
        const slice = pageResults.slice(i, i + pagesPerBatch).map(r => r.text);
        textBatches.push(slice.join('\n\n'));
      }
      console.log(
        `[PDF Service] Clean digital PDF detected (${totalPages} pages, ${cleanPages}/${totalPages} clean) -> ${textBatches.length} text batch(es).`
      );
      return {
        mode: 'digital_text',
        pageCount: totalPages,
        textBatches,
      };
    }

    // Fallback Path: Scanned or fragmented PDF -> split for parallel Vision extraction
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
