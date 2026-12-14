import 'dotenv/config';
import { GoogleGenAI, MediaResolution } from '@google/genai';
import db from '../database/db.js';

export const normalizeArabicNumerals = (val) => {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/[٠۰]/g, '0')
    .replace(/[١۱]/g, '1')
    .replace(/[٢۲]/g, '2')
    .replace(/[٣۳]/g, '3')
    .replace(/[٤۴]/g, '4')
    .replace(/[٥۵]/g, '5')
    .replace(/[٦۶]/g, '6')
    .replace(/[٧۷]/g, '7')
    .replace(/[٨۸]/g, '8')
    .replace(/[٩۹]/g, '9')
    .replace(/[\u066B]/g, '.')
    .replace(/[\u066C]/g, '')
    .trim();
};

/**
 * Normalizes local barcodes that might be inverted due to Right-to-Left (RTL) Arabic layout.
 * Example: "bt-1-7" or "BT-1-7" -> "7-BT-1", "EL-18-6" -> "6-EL-18"
 */
export const normalizeLocalBarcode = (code) => {
  if (!code || typeof code !== 'string') return code;
  let trimmed = code.trim();
  
  // Case 1: Pattern <Letters>-<NumberA>-<NumberB> (e.g. "BT-1-7", "EL-18-6", "bt-1-7")
  // Caused by Arabic RTL rendering of <NumberB>-<Letters>-<NumberA> (e.g. "7-BT-1", "6-EL-18")
  const rtlLettersNumNum = trimmed.match(/^([A-Za-z]+)-(\d+)-(\d+)$/);
  if (rtlLettersNumNum) {
    const letters = rtlLettersNumNum[1].toUpperCase();
    const numA = rtlLettersNumNum[2];
    const numB = rtlLettersNumNum[3];
    return `${numB}-${letters}-${numA}`;
  }

  // Case 2: Pattern <NumberA>-<NumberB>-<Letters> (e.g. "1-7-BT")
  const rtlNumNumLetters = trimmed.match(/^(\d+)-(\d+)-([A-Za-z]+)$/);
  if (rtlNumNumLetters) {
    const numA = rtlNumNumLetters[1];
    const numB = rtlNumNumLetters[2];
    const letters = rtlNumNumLetters[3].toUpperCase();
    return `${numB}-${letters}-${numA}`;
  }

  return trimmed;
};

const getAiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing. Please set your GEMINI_API_KEY in Backend/.env');
  }
  return new GoogleGenAI({ apiKey });
};

/**
 * Extracts structured JSON data from one or more invoice images/pages.
 * 
 * @param {string|Array<{base64: string, mimeType: string}>} imagesOrBase64 - Base64 string of single image OR array of image objects.
 * @param {string} [defaultMimeType] - Mime type if first argument is base64 string.
 * @returns {Promise<Object>} The extracted structured invoice data.
 */
export const extractInvoiceData = async (imagesOrBase64, defaultMimeType = 'image/jpeg', requestedModel = null) => {
  let images = [];
  if (Array.isArray(imagesOrBase64)) {
    images = imagesOrBase64.map(img => ({
      data: img.base64 || img.base64Image || img.data,
      mimeType: img.mimeType || 'image/jpeg'
    }));
  } else if (typeof imagesOrBase64 === 'string') {
    images = [{
      data: imagesOrBase64,
      mimeType: defaultMimeType
    }];
  } else if (imagesOrBase64 && typeof imagesOrBase64 === 'object') {
    images = [{
      data: imagesOrBase64.base64 || imagesOrBase64.base64Image || imagesOrBase64.data,
      mimeType: imagesOrBase64.mimeType || 'image/jpeg'
    }];
  }

  const systemInstruction = `
    You are a precision data extraction assistant. Your task is to process table data holistically across all provided pages of the invoice document or spreadsheet.
    - Extract every discovered line item sequence into a single flat JSON list.
    - Look beyond initial table boundaries and ignore layout summary artifacts.
    - If multiple pages, images, or spreadsheet files are provided, aggregate all line items across all of them in sequential order into the single flat items list.
    - Skip summary layout text blocks entirely.
    - Extract the master invoice date and the invoice serial number from the header or footer (typically found on the first or final page, or in the first few rows of a spreadsheet).
    - For each line item, strictly extract the quantity (numeric only, no text suffixes), the barcode/SKU (parcodunit), the product_name, and the final line total (total amount for that line). Do not extract the unit price.

    CRITICAL RULES FOR NUMBERS & ARABIC INVOICES:
    - ALL numbers (quantities, prices, totals, invoice numbers, dates, and barcodes) MUST strictly be output using standard Western digits (0, 1, 2, 3, 4, 5, 6, 7, 8, 9).
    - NEVER output Eastern Arabic numerals (٠, ١, ٢, ٣, ٤, ٥, ٦, ٧, ٨, ٩) or Persian numerals (۰, ۱, ۲, ۳, ۴, ۵, ۶, ۷, ۸, ۹) in any field. If the document has Arabic numbers, convert them directly to 0-9 digits.
    - BARCODES / SKUs:
      * The barcode must strictly be a standard numeric or alphanumeric string of digits (0-9). Never output Arabic words, labels, or letters as the barcode.
      * If a barcode is written in Arabic digits (e.g. ٦٣٠١١٦١٠٢ or ٦٢٢...), convert every digit to standard English digits (630116102 or 622...).
      * If the product name or description column contains an 8 to 14 digit commercial barcode (such as an EAN-13, EAN-8, or UPC number, e.g. "٣٦٠٠٥٣١٣٦٩٣٦١ فوندشين فت مى"), extract that 8-14 digit number as the "barcode" (converted to 0-9 digits) and clean the "product_name" by removing the leading barcode number from it.
      * LOCAL ACCESSORY BARCODES (<Number>-<Letters>-<Number>):
        - Local barcodes follow the canonical structure <Number>-<Letters>-<Number> (e.g. "8-BR-6", "7-BT-1", "6-EL-18", "2-PIN-7", "4-SG-12", "1-ANK-10").
        - Preserve the EXACT printed order of the two numbers around the letters! For example, if the invoice shows "8-BR-6", output "8-BR-6" — NEVER swap the two numbers into "6-BR-8".
        - Only if Arabic Right-to-Left (RTL) rendering puts the letters at the start or end (such as "BT-1-7" or "1-7-BT"), reorder it to <Number>-<Letters>-<Number> ("7-BT-1").
  `;

  // We enforce the JSON structure by defining the schema layout in the prompt and config
  const extractionPrompt = `
    Extract all line items and details across all provided pages/images/spreadsheets of this invoice.
    CRITICAL: Convert ALL Eastern Arabic numerals (٠١٢٣٤٥٦٧٨٩) to standard ASCII English digits (0123456789) for all barcodes, quantities, totals, and invoice numbers.
    Return a raw JSON object with the following schema:
    {
      "invoiceDate": "YYYY-MM-DD",
      "invoiceNumber": "string",
      "items": [
        {
          "barcode": "string (numeric/alphanumeric digits 0-9, never Eastern Arabic text)",
          "quantity": number,
          "product_name": "string",
          "total": number
        }
      ]
    }
  `;

  const client = getAiClient();
  const modelName = requestedModel || process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
  const parts = [
    ...images.map(img => ({ inlineData: { data: img.data, mimeType: img.mimeType } })),
    { text: extractionPrompt }
  ];

  const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  
  const parseErrorMessage = (errMessage) => {
    try {
      const match = errMessage.match(/(\{.*\})/s);
      if (match) {
        const parsed = JSON.parse(match[1]);
        if (parsed.error && parsed.error.message) {
          return parsed.error.message;
        }
      }
    } catch(e) { }
    return errMessage;
  };

  const attemptExtraction = async (model, retries = 2) => {
    // Map any legacy GLM model names to active GLM models
    let activeModel = model;
    if (activeModel === 'glm-4v-plus' || activeModel === 'glm-4v' || activeModel === 'glm-4-plus' || activeModel === 'glm-4-flash') {
      activeModel = 'glm-5.3-flash';
    }

    for (let i = 0; i <= retries; i++) {
      try {
        console.log(`[AI Service] Extracting invoice using model: ${activeModel} (Attempt ${i + 1}/${retries + 1})`);
        
        if (activeModel.startsWith('glm-')) {
          // Z.AI Logic
          const apiKey = process.env.Z_AI;
          if (!apiKey) throw new Error("Z_AI API key missing in Backend/.env");
          
          const messages = [
            { role: 'system', content: systemInstruction }
          ];
          
          const contentParts = [];
          let hasImage = false;
          
          images.forEach(img => {
            if (img.mimeType === 'text/csv' || img.mimeType === 'text/plain') {
              const textStr = Buffer.from(img.data, 'base64').toString('utf-8');
              contentParts.push({ type: 'text', text: "Data:\n" + textStr });
            } else {
              hasImage = true;
              contentParts.push({ type: 'image_url', image_url: { url: `data:${img.mimeType};base64,${img.data}` } });
            }
          });
          
          const isVisionModel = activeModel.includes('flash');
          if (hasImage && !isVisionModel) {
            const err = new Error(`The selected model "${activeModel}" is text-only and cannot process images or PDFs. Please switch to "Z.AI (GLM-5.3 Flash)" or upload an Excel/CSV file.`);
            err.noRetry = true;
            throw err;
          }

          contentParts.push({ type: 'text', text: extractionPrompt });
          messages.push({ role: 'user', content: contentParts });
          
          const res = await fetch('https://api.z.ai/api/paas/v4/chat/completions', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${apiKey}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              model: activeModel,
              messages: messages
            })
          });
          
          const data = await res.json();
          if (!res.ok || data.error) {
            const errorMsg = data.error?.message || `Z.AI request failed (${res.status})`;
            if (data.error?.code === '1113' || errorMsg.includes('Insufficient balance') || errorMsg.includes('recharge')) {
              const balanceErr = new Error(`Insufficient balance or no resource package in your Z.AI account. Please recharge at z.ai.`);
              balanceErr.noRetry = true;
              throw balanceErr;
            }
            throw new Error(errorMsg);
          }
          
          let content = data.choices?.[0]?.message?.content;
          if (!content) {
            throw new Error("Empty response received from Z.AI");
          }
          
          // Clean up markdown block if present
          if (content.startsWith('```json')) content = content.replace(/^```json\s*/, '').replace(/\s*```$/, '');
          else if (content.startsWith('```')) content = content.replace(/^```\s*/, '').replace(/\s*```$/, '');
          
          const jsonMatch = content.match(/\{[\s\S]*\}/);
          if (jsonMatch) content = jsonMatch[0];

          return { text: content.trim() };
        } else if (activeModel.includes('/') || activeModel.startsWith('openrouter')) {
          // OpenRouter Logic
          const apiKey = process.env.OPEN_ROUTER_API_KEY;
          if (!apiKey) throw new Error("OPEN_ROUTER_API_KEY is missing in Backend/.env");
          
          const messages = [
            { role: 'system', content: systemInstruction }
          ];
          
          const contentParts = [];
          images.forEach(img => {
            if (img.mimeType === 'text/csv' || img.mimeType === 'text/plain') {
              const textStr = Buffer.from(img.data, 'base64').toString('utf-8');
              contentParts.push({ type: 'text', text: "Data:\n" + textStr });
            } else {
              contentParts.push({ type: 'image_url', image_url: { url: `data:${img.mimeType};base64,${img.data}` } });
            }
          });

          contentParts.push({ type: 'text', text: extractionPrompt });
          messages.push({ role: 'user', content: contentParts });

          const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
              'HTTP-Referer': 'http://localhost:11440',
              'X-Title': 'Invoice Extractor'
            },
            body: JSON.stringify({
              model: activeModel,
              messages: messages,
              temperature: 0
            })
          });

          const data = await res.json();
          if (!res.ok || data.error) {
            const errObj = data.error;
            const errorMsg = (typeof errObj === 'object' ? (errObj.metadata?.raw || errObj.message || JSON.stringify(errObj)) : errObj) || `OpenRouter request failed (${res.status})`;
            throw new Error(errorMsg);
          }

          let content = data.choices?.[0]?.message?.content;
          if (!content) {
            throw new Error("Empty response received from OpenRouter");
          }

          if (content.startsWith('```json')) content = content.replace(/^```json\s*/, '').replace(/\s*```$/, '');
          else if (content.startsWith('```')) content = content.replace(/^```\s*/, '').replace(/\s*```$/, '');

          const jsonMatch = content.match(/\{[\s\S]*\}/);
          if (jsonMatch) content = jsonMatch[0];

          return { text: content.trim() };
        } else {
          // Gemini Logic
          return await client.models.generateContent({
            model: activeModel,
            contents: [{ role: 'user', parts: parts }],
            config: {
              systemInstruction: systemInstruction,
              responseMimeType: "application/json",
              temperature: 0,
              mediaResolution: MediaResolution.MEDIA_RESOLUTION_HIGH,
            }
          });
        }
      } catch (err) {
        if (err.noRetry) {
          throw err;
        }
        const isRateLimit = err.message && (err.message.includes('429') || err.message.includes('503') || err.message.includes('rate-limited') || err.message.includes('ResourceExhausted'));
        if (i < retries && isRateLimit) {
          console.warn(`[AI Service] High demand or rate limit. Waiting 5 seconds before retry...`);
          await delay(5000);
        } else {
          throw err;
        }
      }
    }
  };

  let response;
  try {
    response = await attemptExtraction(modelName, 1);
  } catch (err) {
    if (modelName.startsWith('glm-')) {
      // For Z.AI models, do not fall back to Google Gemini!
      console.warn(`[AI Service] Z.AI model "${modelName}" failed:`, err.message);
      if (modelName === 'glm-5.3-flash' && !err.noRetry) {
        console.warn(`[AI Service] Retrying with Z.AI fallback "glm-5.3-flashx"...`);
        try {
          response = await attemptExtraction('glm-5.3-flashx', 1);
        } catch (zFallbackErr) {
          throw new Error(`Z.AI Error: ${zFallbackErr.message}`);
        }
      } else {
        throw new Error(`Z.AI Error: ${err.message}`);
      }
    } else if (modelName.includes('/') || modelName.startsWith('openrouter')) {
      // For OpenRouter models: if selected model is rate-limited upstream, try dots-studio
      console.warn(`[AI Service] OpenRouter model "${modelName}" failed:`, err.message);
      if (modelName !== 'dots-studio/dots-3-note-preview:free') {
        console.warn(`[AI Service] Attempting fallback to active OpenRouter model "dots-studio/dots-3-note-preview:free"...`);
        try {
          response = await attemptExtraction('dots-studio/dots-3-note-preview:free', 1);
        } catch (orFallbackErr) {
          throw new Error(`OpenRouter Error: ${err.message}`);
        }
      } else {
        throw new Error(`OpenRouter Error: ${err.message}`);
      }
    } else {
      // For Gemini models, try fallback to flash-lite-latest or flash-latest
      const fallbackModel = modelName === 'gemini-flash-lite-latest' ? 'gemini-flash-latest' : 'gemini-flash-lite-latest';
      console.warn(`[AI Service] Model "${modelName}" failed. Retrying with fallback "${fallbackModel}"...`);
      try {
        response = await attemptExtraction(fallbackModel, 1);
      } catch (fallbackErr) {
        const cleanFallback = parseErrorMessage(fallbackErr.message);
        console.error(`[AI Service] Both Gemini models failed.`);
        throw new Error(`Google AI API Error: ${cleanFallback}. Please wait a few seconds and try again.`);
      }
    }
  }

  try {
    const textData = response.text;
    const parsedData = JSON.parse(textData);
    
    const checkMasterBarcode = db.prepare('SELECT barcode FROM products_master WHERE barcode = ?');
    const checkMasterBarcodeNocase = db.prepare('SELECT barcode FROM products_master WHERE barcode = ? COLLATE NOCASE');

    // Map total to unit price and enforce numeric/English digit normalization across all fields
    if (parsedData && Array.isArray(parsedData.items)) {
      parsedData.items = parsedData.items.map(item => {
        let rawBarcode = normalizeArabicNumerals(item.barcode)
          .replace(/^(كود|باركود|رقم|code|barcode|sku)[\s:_-]*/i, '')
          .replace(/[\s\r\n]+/g, '')
          .trim();
        let rawName = normalizeArabicNumerals(item.product_name).trim();
        const qtyStr = normalizeArabicNumerals(item.quantity);
        const qty = parseFloat(qtyStr) || 1;
        const totalStr = normalizeArabicNumerals(item.total);
        const total = parseFloat(totalStr) || 0;
        const unitPrice = Number((total / qty).toFixed(4));

        // Intelligent barcode resolution for Arabic invoices:
        // 1. Correct RTL inverted local accessory barcodes (e.g. "BT-1-7" -> "7-BT-1", "6-BR-8" -> "8-BR-6")
        // 2. Resolve embedded commercial barcodes (EAN-13, 8-14 digits) at the start of product descriptions
        try {
          // Normalize local barcode format if letters were displaced by RTL layout
          rawBarcode = normalizeLocalBarcode(rawBarcode);

          let directMatch = rawBarcode ? (checkMasterBarcode.get(rawBarcode) || checkMasterBarcodeNocase.get(rawBarcode)) : null;

          if (directMatch) {
            rawBarcode = directMatch.barcode;
          } else if (rawBarcode) {
            // Check if the two numbers around the letters were swapped by RTL OCR (e.g. "6-br-8" -> "8-BR-6")
            const swappedNumMatch = rawBarcode.match(/^(\d+)-([A-Za-z]+)-(\d+)$/);
            if (swappedNumMatch) {
              const swapped = `${swappedNumMatch[3]}-${swappedNumMatch[2].toUpperCase()}-${swappedNumMatch[1]}`;
              const swappedMatch = checkMasterBarcodeNocase.get(swapped);
              if (swappedMatch) {
                rawBarcode = swappedMatch.barcode;
                directMatch = swappedMatch;
              }
            }
          }

          // Check if product_name starts with an 8-14 digit commercial barcode
          const nameLeadingBarcodeMatch = rawName.match(/^(\d{8,14})\b\s*(.*)/);
          if (nameLeadingBarcodeMatch) {
            const candidate = nameLeadingBarcodeMatch[1];
            const remainderName = nameLeadingBarcodeMatch[2].trim();
            const candidateMatch = checkMasterBarcode.get(candidate);
            
            // Prefer candidate if candidate matches master, or if rawBarcode had no direct match
            if (candidateMatch || !directMatch) {
              rawBarcode = candidate;
              if (remainderName) {
                rawName = remainderName;
              }
            }
          } else if (!directMatch) {
            // Check anywhere in the name for a local barcode pattern (e.g. "6-EL-18" or "8-BR-6")
            const localCodeInName = rawName.match(/\b(\d+-[A-Za-z]+-\d+)\b/i);
            if (localCodeInName) {
              const candidate = localCodeInName[1].toUpperCase();
              let candidateMatch = checkMasterBarcodeNocase.get(candidate);
              if (!candidateMatch) {
                const m = candidate.match(/^(\d+)-([A-Za-z]+)-(\d+)$/);
                if (m) {
                  candidateMatch = checkMasterBarcodeNocase.get(`${m[3]}-${m[2]}-${m[1]}`);
                }
              }
              if (candidateMatch) {
                rawBarcode = candidateMatch.barcode;
              }
            } else {
              // Check anywhere in the name for a 12-14 digit EAN/UPC barcode
              const anyEanMatch = rawName.match(/\b(\d{12,14})\b/);
              if (anyEanMatch) {
                const candidate = anyEanMatch[1];
                const candidateMatch = checkMasterBarcode.get(candidate);
                if (candidateMatch) {
                  rawBarcode = candidate;
                  rawName = rawName.replace(candidate, '').replace(/[-–—()\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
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
          price: unitPrice
        };
      });
    }

    if (parsedData.invoiceNumber) {
      parsedData.invoiceNumber = normalizeArabicNumerals(parsedData.invoiceNumber);
    }
    if (parsedData.invoiceDate) {
      parsedData.invoiceDate = normalizeArabicNumerals(parsedData.invoiceDate);
    }

    return parsedData;
  } catch (err) {
    console.error("Failed to parse AI response as JSON:", response.text);
    throw new Error("Invalid extraction format returned by AI.");
  }
};
