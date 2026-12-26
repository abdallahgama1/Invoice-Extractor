import 'dotenv/config';
import { GoogleGenAI, MediaResolution, Type } from '@google/genai';
import {
  normalizeArabicNumerals,
  normalizeLocalBarcode,
  findExactOrCanonical,
} from './masterSearchService.js';

export { normalizeArabicNumerals, normalizeLocalBarcode };

const OPENROUTER_DEFAULT_FREE_MODEL = 'nvidia/nemotron-3.5-super-vl:free';

const getAiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing. Please set your GEMINI_API_KEY in Backend/.env');
  }
  return new GoogleGenAI({ apiKey });
};

const INVOICE_EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    invoiceDate: { type: Type.STRING, nullable: true },
    invoiceNumber: { type: Type.STRING, nullable: true },
    invoiceGrandTotal: { type: Type.NUMBER, nullable: true },
    invoiceSubtotal: { type: Type.NUMBER, nullable: true },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          barcode: { type: Type.STRING },
          quantity: { type: Type.NUMBER },
          product_name: { type: Type.STRING },
          unit_price: { type: Type.NUMBER, nullable: true },
          total: { type: Type.NUMBER },
        },
        required: ['barcode', 'quantity', 'product_name', 'total'],
      },
    },
  },
  required: ['items'],
};

const SPREADSHEET_MAPPING_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    canParseDeterministically: { type: Type.BOOLEAN },
    dataStartRow: { type: Type.INTEGER },
    dataEndRow: { type: Type.INTEGER, nullable: true },
    barcodeCol: { type: Type.INTEGER },
    fallbackBarcodeCol: { type: Type.INTEGER, nullable: true },
    productNameCol: { type: Type.INTEGER },
    quantityCol: { type: Type.INTEGER },
    unitPriceCol: { type: Type.INTEGER },
    totalCol: { type: Type.INTEGER },
    invoiceNumber: { type: Type.STRING, nullable: true },
    invoiceDate: { type: Type.STRING, nullable: true },
    invoiceGrandTotal: { type: Type.NUMBER, nullable: true },
    invoiceSubtotal: { type: Type.NUMBER, nullable: true },
  },
  required: [
    'canParseDeterministically',
    'dataStartRow',
    'barcodeCol',
    'productNameCol',
    'quantityCol',
    'unitPriceCol',
    'totalCol',
  ],
};

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const parseErrorMessage = (errMessage) => {
  try {
    const match = String(errMessage || '').match(/(\{.*\})/s);
    if (match) {
      const parsed = JSON.parse(match[1]);
      if (parsed.error && parsed.error.message) {
        return parsed.error.message;
      }
    }
  } catch (e) {}
  return String(errMessage || 'Unknown AI error');
};

const parseSafeNumber = (val) => {
  if (typeof val === 'number') return isNaN(val) ? NaN : val;
  const cleaned = normalizeArabicNumerals(val)
    .replace(/(?<=\d)[،,](?=\d{3}(?:\D|$))/g, '')
    .replace(/[^\d.-]/g, '');
  return parseFloat(cleaned);
};

const cleanJsonText = (content) => {
  if (!content) return '';
  let text = String(content).trim();
  if (text.startsWith('```json')) text = text.replace(/^```json\s*/i, '').replace(/\s*```$/, '');
  else if (text.startsWith('```')) text = text.replace(/^```\s*/, '').replace(/\s*```$/, '');
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return text.slice(firstBrace, lastBrace + 1).trim();
  }
  return (firstBrace !== -1 ? text.slice(firstBrace) : text).trim();
};

const parseJsonWithRecovery = (rawText) => {
  try {
    return JSON.parse(rawText);
  } catch (firstErr) {
    // Attempt graceful recovery if a free-tier model truncated the closing ]} after the last item
    const text = String(rawText || '').trim();
    if (text.startsWith('{') && text.includes('"items"')) {
      const lastItemClose = text.lastIndexOf('}');
      if (lastItemClose > 0) {
        const candidate = text.slice(0, lastItemClose + 1).replace(/,\s*$/, '') + ']}';
        try {
          const recovered = JSON.parse(candidate);
          console.warn('[AI Service] Recovered truncated JSON response cleanly.');
          return recovered;
        } catch (_) {}
      }
    }
    throw firstErr;
  }
};

/**
 * Low-level provider caller supporting Google Gemini, Gemma 4, OpenRouter, and Z.AI.
 */
const invokeModel = async ({
  model,
  images = [],
  systemInstruction,
  userPrompt,
  responseSchema = null,
  retries = 1,
}) => {
  let activeModel = model;
  if (
    activeModel === 'glm-4v-plus' ||
    activeModel === 'glm-4v' ||
    activeModel === 'glm-4-plus' ||
    activeModel === 'glm-4-flash'
  ) {
    activeModel = 'glm-5.3-flash';
  }
  if (activeModel === 'dots-studio/dots-3-note-preview:free') {
    activeModel = OPENROUTER_DEFAULT_FREE_MODEL;
  }

  const client = activeModel.startsWith('glm-') || activeModel.includes('/') || activeModel.startsWith('openrouter')
    ? null
    : getAiClient();

  for (let i = 0; i <= retries; i++) {
    try {
      console.log(`[AI Service] Calling model: ${activeModel} (Attempt ${i + 1}/${retries + 1})`);

      if (activeModel.startsWith('glm-')) {
        const apiKey = process.env.Z_AI;
        if (!apiKey) throw new Error('Z_AI API key missing in Backend/.env');

        const messages = [{ role: 'system', content: systemInstruction }];
        const contentParts = [];
        let hasImage = false;

        images.forEach(img => {
          if (img.mimeType === 'text/csv' || img.mimeType === 'text/plain') {
            const textStr = Buffer.from(img.data, 'base64').toString('utf-8');
            contentParts.push({ type: 'text', text: 'Document Data:\n' + textStr });
          } else {
            hasImage = true;
            contentParts.push({
              type: 'image_url',
              image_url: { url: `data:${img.mimeType};base64,${img.data}` },
            });
          }
        });

        const isVisionModel = activeModel.includes('flash');
        if (hasImage && !isVisionModel) {
          const err = new Error(
            `The selected model "${activeModel}" is text-only and cannot process images or PDFs. Please switch to "Z.AI (GLM-5.3 Flash)" or upload an Excel/CSV file.`
          );
          err.noRetry = true;
          throw err;
        }

        contentParts.push({ type: 'text', text: userPrompt });
        messages.push({ role: 'user', content: contentParts });

        const res = await fetch('https://api.z.ai/api/paas/v4/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: activeModel,
            messages,
            temperature: 0,
          }),
        });

        const data = await res.json();
        if (!res.ok || data.error) {
          const errorMsg = data.error?.message || `Z.AI request failed (${res.status})`;
          if (data.error?.code === '1113' || errorMsg.includes('Insufficient balance') || errorMsg.includes('recharge')) {
            const balanceErr = new Error(
              'Insufficient balance or no resource package in your Z.AI account. Please recharge at z.ai.'
            );
            balanceErr.noRetry = true;
            throw balanceErr;
          }
          throw new Error(errorMsg);
        }

        const content = data.choices?.[0]?.message?.content;
        if (!content) throw new Error('Empty response received from Z.AI');
        return { text: cleanJsonText(content) };
      }

      if (activeModel.includes('/') || activeModel.startsWith('openrouter')) {
        const apiKey = process.env.OPEN_ROUTER_API_KEY;
        if (!apiKey) throw new Error('OPEN_ROUTER_API_KEY is missing in Backend/.env');

        const messages = [{ role: 'system', content: systemInstruction }];
        const contentParts = [];
        images.forEach(img => {
          if (img.mimeType === 'text/csv' || img.mimeType === 'text/plain') {
            const textStr = Buffer.from(img.data, 'base64').toString('utf-8');
            contentParts.push({ type: 'text', text: 'Document Data:\n' + textStr });
          } else {
            contentParts.push({
              type: 'image_url',
              image_url: { url: `data:${img.mimeType};base64,${img.data}` },
            });
          }
        });

        contentParts.push({ type: 'text', text: userPrompt });
        messages.push({ role: 'user', content: contentParts });

        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'http://localhost:11440',
            'X-Title': 'Invoice Extractor',
          },
          body: JSON.stringify({
            model: activeModel,
            messages,
            temperature: 0,
          }),
        });

        const data = await res.json();
        if (!res.ok || data.error) {
          const errObj = data.error;
          const errorMsg =
            (typeof errObj === 'object'
              ? errObj.metadata?.raw || errObj.message || JSON.stringify(errObj)
              : errObj) || `OpenRouter request failed (${res.status})`;
          throw new Error(errorMsg);
        }

        const content = data.choices?.[0]?.message?.content;
        if (!content) throw new Error('Empty response received from OpenRouter');
        return { text: cleanJsonText(content) };
      }

      // Google Gemini / Gemma Logic
      const isGemma = activeModel.startsWith('gemma-');
      const parts = [];
      let hasBinaryMedia = false;

      for (const img of images) {
        if (img.mimeType === 'text/plain' || img.mimeType === 'text/csv') {
          const textStr = Buffer.from(img.data, 'base64').toString('utf-8');
          parts.push({ text: `Document Content:\n${textStr}` });
        } else {
          hasBinaryMedia = true;
          parts.push({ inlineData: { data: img.data, mimeType: img.mimeType } });
        }
      }

      if (isGemma) {
        // Gemma models on Google AI Studio may not support systemInstruction / responseSchema in config
        parts.push({ text: `${systemInstruction}\n\n${userPrompt}\n\nReturn ONLY raw JSON with no markdown.` });
        const result = await client.models.generateContent({
          model: activeModel,
          contents: [{ role: 'user', parts }],
          config: {
            temperature: 0,
            maxOutputTokens: 32768,
          },
        });
        return { text: cleanJsonText(result.text) };
      }

      parts.push({ text: userPrompt });
      const config = {
        systemInstruction,
        responseMimeType: 'application/json',
        temperature: 0,
        maxOutputTokens: 65536,
      };
      if (responseSchema) {
        config.responseSchema = responseSchema;
      }
      if (hasBinaryMedia) {
        config.mediaResolution = MediaResolution.MEDIA_RESOLUTION_HIGH;
      }

      const result = await client.models.generateContent({
        model: activeModel,
        contents: [{ role: 'user', parts }],
        config,
      });
      return { text: cleanJsonText(result.text) };
    } catch (err) {
      if (err.noRetry) throw err;
      const isRateLimit =
        err.message &&
        (err.message.includes('429') ||
          err.message.includes('503') ||
          err.message.includes('rate-limited') ||
          err.message.includes('ResourceExhausted'));
      if (i < retries && isRateLimit) {
        console.warn('[AI Service] High demand or rate limit. Waiting 4 seconds before retry...');
        await delay(4000);
      } else {
        throw err;
      }
    }
  }
};

const invokeWithFallback = async (params) => {
  const modelName = params.model || process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
  try {
    return await invokeModel({ ...params, model: modelName, retries: 1 });
  } catch (err) {
    if (modelName.startsWith('glm-')) {
      console.warn(`[AI Service] Z.AI model "${modelName}" failed:`, err.message);
      if (modelName === 'glm-5.3-flash' && !err.noRetry) {
        console.warn('[AI Service] Retrying with Z.AI fallback "glm-5.3-flashx"...');
        try {
          return await invokeModel({ ...params, model: 'glm-5.3-flashx', retries: 1 });
        } catch (zFallbackErr) {
          throw new Error(`Z.AI Error: ${zFallbackErr.message}`);
        }
      }
      throw new Error(`Z.AI Error: ${err.message}`);
    }

    if (modelName.includes('/') || modelName.startsWith('openrouter')) {
      console.warn(`[AI Service] OpenRouter model "${modelName}" failed:`, err.message);
      if (modelName !== OPENROUTER_DEFAULT_FREE_MODEL) {
        console.warn(`[AI Service] Attempting fallback to "${OPENROUTER_DEFAULT_FREE_MODEL}"...`);
        try {
          return await invokeModel({ ...params, model: OPENROUTER_DEFAULT_FREE_MODEL, retries: 1 });
        } catch {
          throw new Error(`OpenRouter Error: ${err.message}`);
        }
      }
      throw new Error(`OpenRouter Error: ${err.message}`);
    }

    // Google Gemini / Gemma fallback chain
    const fallbackModel =
      modelName === 'gemini-flash-lite-latest' ? 'gemini-4-helium' : 'gemini-flash-lite-latest';
    console.warn(`[AI Service] Model "${modelName}" failed. Retrying with fallback "${fallbackModel}"...`);
    try {
      return await invokeModel({ ...params, model: fallbackModel, retries: 1 });
    } catch (fallbackErr) {
      const cleanFallback = parseErrorMessage(fallbackErr.message);
      console.error('[AI Service] Both Gemini models failed.');
      throw new Error(`Google AI API Error: ${cleanFallback}. Please wait a few seconds and try again.`);
    }
  }
};

/**
 * Lightweight AI call used by spreadsheetService.js:
 * Inspects only the first 20 + last 5 non-empty rows to identify column indices so Node parses all rows deterministically.
 */
export const detectSpreadsheetColumns = async (previewText, requestedModel = null, promptNotes = '') => {
  const cleanedNotes = typeof promptNotes === 'string' ? promptNotes.trim() : '';
  const userNotesBlock = cleanedNotes
    ? `\nADDITIONAL USER INSTRUCTIONS (HIGHEST PRIORITY — override default column choices if conflicting):\n"""\n${cleanedNotes}\n"""\n`
    : '';

  const systemInstruction = `
    You are a precision tabular column detector for invoice spreadsheets and X-aligned digital PDFs.
    Given a preview of row indices and cell values [Col N: value], identify the 0-based column index for each field:
    - dataStartRow: 0-based row index where the first product line item begins (strictly after header rows; 0 if Row 0 is already a product item).
    - dataEndRow: 0-based row index of the last product line item (before footer summary/total rows), or null if items continue to the end.
    - barcodeCol: 0-based column index for the primary barcode/SKU (-1 if absent). If there are two code columns (a short internal supplier code and a 12-14 digit EAN barcode), choose the 12-14 digit EAN column as barcodeCol UNLESS user instructions specify otherwise.
    - fallbackBarcodeCol: 0-based column index for a secondary/internal code column to use ONLY when barcodeCol is empty on a row (e.g. tester or display-stand rows that lack an EAN barcode), or -1 if none.
    - productNameCol: 0-based column index for product name/description (-1 if absent).
    - quantityCol: 0-based column index for quantity (-1 if absent).
    - unitPriceCol: 0-based column index for single-unit invoice price (-1 if absent). Verify quantity × unitPrice ≈ total (ignore separate retail/consumer price columns).
    - totalCol: 0-based column index for multiplied line total where total ≈ quantity × unitPrice (-1 if absent).
    - invoiceNumber: short numeric/alphanumeric invoice serial ONLY from header lines (e.g. "7300007" or "INV-123" — NEVER concatenate customer/branch/supplier names), or null.
    - invoiceDate: invoice date in YYYY-MM-DD format if found, or null.
    - invoiceGrandTotal: the FINAL payable grand total printed in the footer (e.g. "Total", "Grand Total", "الإجمالي النهائي", "الصافي شامل الضريبة" — after VAT/tax/discount), or null.
    - invoiceSubtotal: the pre-VAT / pre-discount subtotal printed in the footer (e.g. "Sales subtotal amount", "Net amount", "الإجمالي قبل الضريبة") if a separate subtotal line appears alongside the final total, or null.
    - canParseDeterministically: set true if this is a clean columnar table where every product fits on one row and qty × unitPrice ≈ total; set false if the layout is irregular, multi-table, has wrapped multi-line descriptions, or applies complex per-line discount/VAT formulas.
    ${userNotesBlock}
  `;

  const userPrompt = `Analyze this spreadsheet preview and return the column mapping JSON:\n\n${previewText}`;

  try {
    const response = await invokeWithFallback({
      model: requestedModel,
      images: [],
      systemInstruction,
      userPrompt,
      responseSchema: SPREADSHEET_MAPPING_SCHEMA,
    });
    return JSON.parse(response.text);
  } catch (err) {
    console.warn('[AI Service] Spreadsheet column detection failed, falling back to full AI:', err.message);
    return null;
  }
};

/**
 * Extracts structured JSON data from one or more invoice images, PDF pages, or text batches.
 */
export const extractInvoiceData = async (
  imagesOrBase64,
  defaultMimeType = 'image/jpeg',
  requestedModel = null,
  promptNotes = ''
) => {
  let images = [];
  if (Array.isArray(imagesOrBase64)) {
    images = imagesOrBase64.map(img => ({
      data: img.base64 || img.base64Image || img.data,
      mimeType: img.mimeType || 'image/jpeg',
    }));
  } else if (typeof imagesOrBase64 === 'string') {
    images = [{ data: imagesOrBase64, mimeType: defaultMimeType }];
  } else if (imagesOrBase64 && typeof imagesOrBase64 === 'object') {
    images = [
      {
        data: imagesOrBase64.base64 || imagesOrBase64.base64Image || imagesOrBase64.data,
        mimeType: imagesOrBase64.mimeType || 'image/jpeg',
      },
    ];
  }

  const cleanedNotes = typeof promptNotes === 'string' ? promptNotes.trim() : '';
  const userNotesBlock = cleanedNotes
    ? `
    ADDITIONAL USER INSTRUCTIONS (HIGHEST PRIORITY — follow these strictly, overriding default column/barcode rules if there is any conflict):
    """
    ${cleanedNotes}
    """
`
    : '';

  const systemInstruction = `
    You are a precision data extraction assistant. Your task is to process table data holistically across all provided pages of the invoice document or spreadsheet.
    - Extract EVERY discovered line item sequence into a single flat JSON list without skipping any rows.
    - Look beyond initial table boundaries and ignore layout summary artifacts.
    - If multiple pages, images, or spreadsheet files are provided, aggregate all line items across all of them in sequential order into the single flat items list.
    - Skip summary layout text blocks as line items, BUT capture the printed footer totals accurately:
      * Put the FINAL payable grand total (e.g. "Total", "Grand Total", "الإجمالي النهائي", "الصافي شامل الضريبة" — after any VAT/tax/discount) into "invoiceGrandTotal".
      * If the footer ALSO prints a separate pre-VAT / pre-discount subtotal line (e.g. "Sales subtotal amount", "Net amount", "Subtotal", "الإجمالي قبل الضريبة"), put that number into "invoiceSubtotal" (otherwise null).
      * Do NOT swap them — always put the final total in "invoiceGrandTotal" and the pre-VAT subtotal in "invoiceSubtotal".
    - Extract the master invoice date (YYYY-MM-DD) and a concise invoice serial number (digits/code ONLY, e.g. "7300007" or "INV-2026-01" — NEVER concatenate customer names, branch names, dates, or payment methods into invoiceNumber).
    - For each line item, strictly extract:
      * quantity (numeric only, no text suffixes)
      * barcode/SKU (parcodunit)
      * product_name
      * unit_price (single-unit invoice price, if shown)
      * total (the multiplied FINAL LINE TOTAL for that row, where Line Total ≈ Quantity × Unit Price)
    - PRICE & LINE TOTAL ARITHMETIC CHECK (CRITICAL FOR MULTI-COLUMN / HEADERLESS INVOICES):
      * Invoices frequently have multiple numeric columns per row (e.g., Unit Price, Line Total, and Retail/Consumer Price), sometimes with no column headers.
      * ALWAYS verify the math on every row: find the two columns where \`Quantity × Unit Price ≈ Line Total\` (for example, Quantity = 12, Unit Price = 350.18, Line Total = 4202.16; ignore a separate Retail/Consumer Price column like 499.0).
      * Put the multiplied line total (e.g. 4202.16) into \`total\`, and the single-unit price (e.g. 350.18) into \`unit_price\`. NEVER put the single-unit price into \`total\` when a multiplied line total column exists.

    CRITICAL RULES FOR NUMBERS & ARABIC INVOICES:
    - ALL numbers (quantities, prices, totals, invoice numbers, dates, and barcodes) MUST strictly be output using standard Western digits (0, 1, 2, 3, 4, 5, 6, 7, 8, 9).
    - NEVER output Eastern Arabic numerals (٠, ١, ٢, ٣, ٤, ٥, ٦, ٧, ٨, ٩) or Persian numerals (۰, ۱, ۲, ۳, ۴, ۵, ۶, ۷, ۸, ۹) in any field. If the document has Arabic numbers, convert them directly to 0-9 digits.
    - BARCODES / SKUs:
      * The barcode must strictly be a standard numeric or alphanumeric string of digits (0-9). Never output Arabic words, labels, or letters as the barcode.
      * If a barcode is written in Arabic digits (e.g. ٦٣٠١١٦١٠٢ or ٦٢٢...), convert every digit to standard English digits (630116102 or 622...).
      * If a row has TWO code columns (e.g. a short internal supplier item code like 730101001 AND a 12-14 digit international EAN/UPC barcode like 6978931640531), extract the 12-14 digit EAN/UPC barcode as "barcode" (unless the user's additional instructions below say otherwise). If a row only has one code (e.g. tester rows), extract that single code.
      * If the product name or description column contains an 8 to 14 digit commercial barcode (such as an EAN-13, EAN-8, or UPC number, e.g. "٣٦٠٠٥٣١٣٦٩٣٦١ فوندشين فت مى"), extract that 8-14 digit number as the "barcode" (converted to 0-9 digits) and clean the "product_name" by removing the leading barcode number from it.
      * LOCAL ACCESSORY BARCODES (<Number>-<Letters>-<Number>):
        - Local barcodes follow the canonical structure <Number>-<Letters>-<Number> (e.g. "8-BR-6", "7-BT-1", "6-EL-18", "2-PIN-7", "4-SG-12", "1-ANK-10").
        - Preserve the EXACT printed order of the two numbers around the letters! For example, if the invoice shows "8-BR-6", output "8-BR-6" — NEVER swap the two numbers into "6-BR-8".
        - Only if Arabic Right-to-Left (RTL) rendering puts the letters at the start or end (such as "BT-1-7" or "1-7-BT"), reorder it to <Number>-<Letters>-<Number> ("7-BT-1").${userNotesBlock}
  `;

  const extractionPrompt = `
    Extract all line items and details across all provided pages/images/spreadsheets of this invoice.
    CRITICAL: Convert ALL Eastern Arabic numerals (٠١٢٣٤٥٦٧٨٩) to standard ASCII English digits (0123456789) for all barcodes, quantities, totals, and invoice numbers.
    CRITICAL: Verify \`total ≈ quantity × unit_price\` on every row so \`total\` is always the multiplied line total, not the single-unit price.
    CRITICAL: If the final page prints a footer total, return the FINAL payable total in \`invoiceGrandTotal\` (and if a separate pre-VAT/pre-discount subtotal line is also printed, return it in \`invoiceSubtotal\`).${userNotesBlock}
    Return a raw JSON object with the following schema:
    {
      "invoiceDate": "YYYY-MM-DD",
      "invoiceNumber": "string (short invoice serial/code only, e.g. 7300007 — no customer/branch names)",
      "invoiceGrandTotal": number,
      "invoiceSubtotal": number,
      "items": [
        {
          "barcode": "string (numeric/alphanumeric digits 0-9, never Eastern Arabic text)",
          "quantity": number,
          "product_name": "string",
          "unit_price": number,
          "total": number
        }
      ]
    }
  `;

  const response = await invokeWithFallback({
    model: requestedModel,
    images,
    systemInstruction,
    userPrompt: extractionPrompt,
    responseSchema: INVOICE_EXTRACTION_SCHEMA,
  });

  try {
    const parsedData = parseJsonWithRecovery(response.text);

    if (parsedData && Array.isArray(parsedData.items)) {
      parsedData.items = parsedData.items.map(item => {
        let rawBarcode = normalizeArabicNumerals(item.barcode)
          .replace(/^(كود|باركود|رقم|code|barcode|sku)[\s:_-]*/i, '')
          .replace(/[\s\r\n]+/g, '')
          .trim();
        let rawName = normalizeArabicNumerals(item.product_name).trim();
        const qty = parseSafeNumber(item.quantity) || 1;
        const total = parseSafeNumber(item.total) || 0;
        const extractedUnitPrice = parseSafeNumber(item.unit_price) || 0;

        let unitPrice;
        if (total > 0 && extractedUnitPrice > 0 && qty > 1) {
          const expectedTotal = extractedUnitPrice * qty;
          const totalMatchesUnitPrice = Math.abs(total - extractedUnitPrice) / extractedUnitPrice < 0.02;
          const totalFarFromExpected = Math.abs(total - expectedTotal) / expectedTotal > 0.2;
          unitPrice =
            totalMatchesUnitPrice && totalFarFromExpected
              ? Number(extractedUnitPrice.toFixed(4))
              : Number((total / qty).toFixed(4));
        } else if (total > 0) {
          unitPrice = Number((total / qty).toFixed(4));
        } else {
          unitPrice = Number(extractedUnitPrice.toFixed(4));
        }

        // Fast in-memory canonical barcode resolution against products_master
        try {
          rawBarcode = normalizeLocalBarcode(rawBarcode);
          let resolved = rawBarcode ? findExactOrCanonical(rawBarcode) : null;

          if (resolved) {
            rawBarcode = resolved.barcode;
          }

          // When custom user notes were provided and AI returned a non-empty barcode,
          // respect the user's explicit column selection instead of overwriting from product_name.
          const allowProductNameBarcodeOverride = !cleanedNotes || !rawBarcode;

          const nameLeadingBarcodeMatch = allowProductNameBarcodeOverride
            ? rawName.match(/^(\d{8,14})\b\s*(.*)/)
            : null;
          if (nameLeadingBarcodeMatch) {
            const candidate = nameLeadingBarcodeMatch[1];
            const remainderName = nameLeadingBarcodeMatch[2].trim();
            const candidateResolved = findExactOrCanonical(candidate);

            if (candidateResolved || !resolved) {
              rawBarcode = candidateResolved ? candidateResolved.barcode : candidate;
              resolved = candidateResolved;
              if (remainderName) {
                rawName = remainderName;
              }
            }
          } else if (!resolved && allowProductNameBarcodeOverride) {
            const localCodeInName = rawName.match(/\b(\d+-[A-Za-z]+-\d+)\b/i);
            if (localCodeInName) {
              const candResolved = findExactOrCanonical(localCodeInName[1]);
              if (candResolved) {
                rawBarcode = candResolved.barcode;
              }
            } else {
              const anyEanMatch = rawName.match(/\b(\d{12,14})\b/);
              if (anyEanMatch) {
                const candResolved = findExactOrCanonical(anyEanMatch[1]);
                if (candResolved) {
                  rawBarcode = candResolved.barcode;
                  rawName = rawName
                    .replace(anyEanMatch[1], '')
                    .replace(/[-–—()[\]]/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim();
                }
              }
            }
          }
        } catch (e) {
          console.warn('[AI Service] Master barcode resolution warning:', e.message);
        }

        return {
          barcode: rawBarcode,
          quantity: qty,
          product_name: rawName,
          price: unitPrice,
        };
      });
    }

    if (parsedData.invoiceNumber) {
      parsedData.invoiceNumber = normalizeArabicNumerals(parsedData.invoiceNumber);
    }
    if (parsedData.invoiceDate) {
      parsedData.invoiceDate = normalizeArabicNumerals(parsedData.invoiceDate);
    }
    const rawGrand = parseSafeNumber(parsedData.invoiceGrandTotal);
    const rawSub = parseSafeNumber(parsedData.invoiceSubtotal);
    const validGrand = !isNaN(rawGrand) && rawGrand > 0 ? Number(rawGrand.toFixed(2)) : null;
    const validSub = !isNaN(rawSub) && rawSub > 0 ? Number(rawSub.toFixed(2)) : null;
    parsedData.invoiceRawGrandTotal = validGrand;
    parsedData.invoiceSubtotal = validSub;
    parsedData.invoiceGrandTotal = resolveBestPrintedTotal(
      computeItemsSum(parsedData.items || []),
      validGrand,
      validSub
    );

    return parsedData;
  } catch (err) {
    console.error('Failed to parse AI response as JSON:', response.text);
    throw new Error('Invalid extraction format returned by AI.');
  }
};

/**
 * Runs multiple extraction batches in parallel with bounded concurrency (default 2)
 * and merges items sequentially while preserving header metadata and footer grand total.
 */
export const extractInvoiceDataBatched = async (
  batches,
  requestedModel = null,
  promptNotes = '',
  concurrency = 2
) => {
  if (!Array.isArray(batches) || batches.length === 0) {
    return { invoiceDate: null, invoiceNumber: null, invoiceGrandTotal: null, items: [] };
  }
  if (batches.length === 1) {
    return extractInvoiceData(batches[0], 'image/jpeg', requestedModel, promptNotes);
  }

  console.log(
    `[AI Service] Running ${batches.length} parallel batch(es) (concurrency=${concurrency})...`
  );

  const results = new Array(batches.length);
  let nextIdx = 0;

  const worker = async () => {
    while (nextIdx < batches.length) {
      const current = nextIdx++;
      results[current] = await extractInvoiceData(
        batches[current],
        'image/jpeg',
        requestedModel,
        promptNotes
      );
    }
  };

  const workers = [];
  for (let w = 0; w < Math.min(concurrency, batches.length); w++) {
    workers.push(
      (async () => {
        if (w > 0) await delay(w * 350);
        await worker();
      })()
    );
  }
  await Promise.all(workers);

  const mergedItems = [];
  let invoiceDate = null;
  let invoiceNumber = null;
  let rawGrandTotal = null;
  let rawSubtotal = null;

  for (const res of results) {
    if (!res) continue;
    if (!invoiceDate && res.invoiceDate) invoiceDate = res.invoiceDate;
    if (!invoiceNumber && res.invoiceNumber) invoiceNumber = res.invoiceNumber;
    const candidateGrand = res.invoiceRawGrandTotal ?? res.invoiceGrandTotal;
    if (candidateGrand !== null && candidateGrand !== undefined) {
      rawGrandTotal = candidateGrand; // Prefer final page footer total
    }
    if (res.invoiceSubtotal !== null && res.invoiceSubtotal !== undefined) {
      rawSubtotal = res.invoiceSubtotal; // Prefer final page footer subtotal
    }
    if (Array.isArray(res.items)) {
      mergedItems.push(...res.items);
    }
  }

  // Resolve against the FULL merged items sum across all pages (handles both ex-VAT and VAT-inclusive lines)
  const invoiceGrandTotal = resolveBestPrintedTotal(
    computeItemsSum(mergedItems),
    rawGrandTotal,
    rawSubtotal
  );

  return {
    invoiceDate,
    invoiceNumber,
    invoiceGrandTotal,
    invoiceSubtotal: rawSubtotal,
    items: mergedItems,
  };
};

// ---------------------------------------------------------------------------
// Grand Total Mismatch Auto-Escalation Self-Check (with VAT & Monotonic Guards)
// ---------------------------------------------------------------------------

export const computeItemsSum = (items = []) =>
  items.reduce((sum, it) => sum + (Number(it.quantity) || 0) * (Number(it.price) || 0), 0);

/**
 * Deterministically picks whichever printed footer total (final Grand Total vs pre-VAT Subtotal)
 * matches the invoice's line-item basis (VAT-inclusive lines match Grand Total; ex-VAT lines match Subtotal).
 */
export const resolveBestPrintedTotal = (sumLines, invoiceGrandTotal, invoiceSubtotal) => {
  const grand = Number(invoiceGrandTotal);
  const sub = Number(invoiceSubtotal);
  const hasGrand = !isNaN(grand) && grand > 0;
  const hasSub = !isNaN(sub) && sub > 0;

  if (hasGrand && hasSub && Number(sumLines) > 0) {
    const diffGrand = Math.abs(sumLines - grand);
    const diffSub = Math.abs(sumLines - sub);
    return Number((diffSub < diffGrand ? sub : grand).toFixed(2));
  }
  if (hasGrand) return Number(grand.toFixed(2));
  if (hasSub) return Number(sub.toFixed(2));
  return null;
};

/**
 * Determines whether an AI extraction warrants a single targeted verification/escalation pass.
 * Skips within-tolerance rounding (<= 1.0 or <= 0.5%) and Egyptian 14% VAT totals.
 */
export const shouldTriggerGrandTotalAudit = (result) => {
  const items = Array.isArray(result?.items) ? result.items : [];
  const grandTotal = Number(result?.invoiceGrandTotal);
  const sumLines = computeItemsSum(items);

  if (items.length === 0 || !grandTotal || isNaN(grandTotal) || grandTotal <= 0) {
    return { shouldVerify: false, reason: 'no_grand_total', sumLines, grandTotal: null, diff: 0 };
  }

  const diff = Math.abs(sumLines - grandTotal);
  const diffRatio = diff / grandTotal;

  if (diff <= 1.0 || diffRatio <= 0.005) {
    return { shouldVerify: false, reason: 'within_tolerance', sumLines, grandTotal, diff };
  }

  // Egyptian 14% VAT guard (checks both ex-VAT lines vs post-VAT footer and vice versa)
  const vatOnSum = sumLines * 1.14;
  const vatOnGrand = grandTotal * 1.14;
  if (
    Math.abs(vatOnSum - grandTotal) / grandTotal < 0.015 ||
    (sumLines > 0 && Math.abs(vatOnGrand - sumLines) / sumLines < 0.015)
  ) {
    return { shouldVerify: false, reason: 'likely_vat_14pct', sumLines, grandTotal, diff };
  }

  return { shouldVerify: true, reason: 'mismatch', sumLines, grandTotal, diff };
};

/**
 * Monotonic Safety Guard: adopts candidate ONLY if it strictly reduces the discrepancy
 * vs invoiceGrandTotal without dropping more than 20% of extracted rows.
 */
export const pickBetterExtraction = (previousResult, candidateResult) => {
  const prevItems = Array.isArray(previousResult?.items) ? previousResult.items : [];
  const candItems = Array.isArray(candidateResult?.items) ? candidateResult.items : [];
  const prevGrand = Number(previousResult?.invoiceGrandTotal) || 0;
  const candGrand = Number(candidateResult?.invoiceGrandTotal) || prevGrand;

  const prevSum = computeItemsSum(prevItems);
  const candSum = computeItemsSum(candItems);
  const beforeDiff = prevGrand > 0 ? Math.abs(prevSum - prevGrand) : Infinity;
  const afterDiff = candGrand > 0 ? Math.abs(candSum - candGrand) : Infinity;

  const rowCountSane = candItems.length >= Math.max(1, Math.floor(prevItems.length * 0.8));
  const improved = rowCountSane && afterDiff < beforeDiff - 0.01;

  return {
    improved,
    beforeDiff: Number(beforeDiff.toFixed(2)),
    afterDiff: Number(afterDiff.toFixed(2)),
    winner: improved
      ? {
          ...candidateResult,
          invoiceGrandTotal: candidateResult.invoiceGrandTotal ?? previousResult.invoiceGrandTotal,
          invoiceNumber: candidateResult.invoiceNumber || previousResult.invoiceNumber,
          invoiceDate: candidateResult.invoiceDate || previousResult.invoiceDate,
        }
      : previousResult,
  };
};

/**
 * Runs a single targeted escalation pass when an AI extraction's sum mismatches invoiceGrandTotal.
 * Escalates Gemini Flash-Lite -> Gemini 4 Helium; never replaces a result unless the total match improves.
 */
export const verifyAndCorrectExtraction = async ({
  batches,
  previousResult,
  requestedModel = null,
  promptNotes = '',
}) => {
  const audit = shouldTriggerGrandTotalAudit(previousResult);
  if (!audit.shouldVerify) {
    return {
      result: previousResult,
      auditCorrection: {
        triggered: false,
        improved: false,
        reason: audit.reason,
      },
    };
  }

  // Escalate lightweight Gemini Flash-Lite -> Gemini 4 Helium; otherwise re-verify with requested model
  const activeModel = requestedModel || process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
  const verifyModel =
    activeModel === 'gemini-flash-lite-latest' ? 'gemini-4-helium' : activeModel;

  const signedDiff = (audit.sumLines - audit.grandTotal).toFixed(2);
  const auditPromptBlock = [
    promptNotes ? promptNotes.trim() : '',
    `GRAND TOTAL SELF-CHECK AUDIT: An initial pass extracted ${previousResult.items.length} items summing to ${audit.sumLines.toFixed(2)}, while the invoice prints a grand total of ${audit.grandTotal.toFixed(2)} (difference: ${signedDiff}). Carefully inspect EVERY row across the invoice to catch any skipped line item, misread quantity, or misread line total, and output the complete corrected list.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  console.log(
    `[AI Service] Grand Total mismatch detected (sum=${audit.sumLines.toFixed(2)} vs printed=${audit.grandTotal.toFixed(2)}, diff=${audit.diff.toFixed(2)}). Running 1-shot verification with "${verifyModel}"...`
  );

  try {
    const candidate =
      batches.length === 1
        ? await extractInvoiceData(batches[0], 'image/jpeg', verifyModel, auditPromptBlock)
        : await extractInvoiceDataBatched(batches, verifyModel, auditPromptBlock, 2);

    const { improved, beforeDiff, afterDiff, winner } = pickBetterExtraction(
      previousResult,
      candidate
    );

    console.log(
      `[AI Service] Audit verification ${improved ? 'IMPROVED' : 'KEPT ORIGINAL'} (beforeDiff=${beforeDiff}, afterDiff=${afterDiff}).`
    );

    return {
      result: winner,
      auditCorrection: {
        triggered: true,
        improved,
        modelUsed: verifyModel,
        beforeDiff,
        afterDiff,
      },
    };
  } catch (err) {
    console.warn('[AI Service] Audit verification pass failed (keeping original):', err.message);
    return {
      result: previousResult,
      auditCorrection: {
        triggered: true,
        improved: false,
        modelUsed: verifyModel,
        error: err.message,
      },
    };
  }
};
