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

export const normalizeArabicText = (text) => {
  if (!text) return '';
  return normalizeArabicNumerals(text)
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .toLowerCase()
    .trim();
};

/**
 * Normalizes local barcodes whose letters were displaced by Right-to-Left (RTL) Arabic layout.
 * Example: "bt-1-7" or "BT-1-7" -> "7-BT-1", "EL-18-6" -> "6-EL-18"
 */
export const normalizeLocalBarcode = (code) => {
  if (!code || typeof code !== 'string') return code;
  const trimmed = code.trim();

  // Case 1: <Letters>-<NumberA>-<NumberB> (e.g. "BT-1-7", "EL-18-6")
  const rtlLettersNumNum = trimmed.match(/^([A-Za-z]+)-(\d+)-(\d+)$/);
  if (rtlLettersNumNum) {
    const letters = rtlLettersNumNum[1].toUpperCase();
    const numA = rtlLettersNumNum[2];
    const numB = rtlLettersNumNum[3];
    return `${numB}-${letters}-${numA}`;
  }

  // Case 2: <NumberA>-<NumberB>-<Letters> (e.g. "1-7-BT")
  const rtlNumNumLetters = trimmed.match(/^(\d+)-(\d+)-([A-Za-z]+)$/);
  if (rtlNumNumLetters) {
    const numA = rtlNumNumLetters[1];
    const numB = rtlNumNumLetters[2];
    const letters = rtlNumNumLetters[3].toUpperCase();
    return `${numB}-${letters}-${numA}`;
  }

  return trimmed;
};

const tokenizeName = (name) => {
  const norm = normalizeArabicText(name);
  if (!norm) return [];
  // Split Arabic words, English words, and numeric tokens (even when glued, e.g. "فت مي102" -> "فت", "مي", "102")
  const matches = norm.match(/[\u0621-\u064A]+|[a-z]+|\d+/g) || [];
  const seen = new Set();
  const tokens = [];
  for (const t of matches) {
    if (t.length < 2 && !/^\d+$/.test(t)) continue;
    if (!seen.has(t)) {
      seen.add(t);
      tokens.push(t);
    }
  }
  return tokens;
};

// Fast bounded Levenshtein distance (returns > maxDist early for O(len) speed)
const boundedLevenshtein = (a, b, maxDist = 2) => {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  let prev = new Array(lenB + 1);
  let curr = new Array(lenB + 1);
  for (let j = 0; j <= lenB; j++) prev[j] = j;

  for (let i = 1; i <= lenA; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const charA = a.charCodeAt(i - 1);
    for (let j = 1; j <= lenB; j++) {
      const cost = charA === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lenB];
};

// Singleton in-memory indices
let isLoaded = false;
let allRows = [];
let exactMap = new Map();
let strippedZeroMap = new Map();
let noHyphenMap = new Map();
let prefixBuckets = new Map();
let suffixBuckets = new Map();
let nameTokenIndex = new Map();

const addToBucket = (map, key, idx) => {
  let list = map.get(key);
  if (!list) {
    list = [];
    map.set(key, list);
  }
  list.push(idx);
};

export const reloadMasterIndex = () => {
  const start = Date.now();
  allRows = [];
  exactMap = new Map();
  strippedZeroMap = new Map();
  noHyphenMap = new Map();
  prefixBuckets = new Map();
  suffixBuckets = new Map();
  nameTokenIndex = new Map();

  try {
    const rows = db.prepare('SELECT * FROM products_master').all();
    allRows = rows;

    for (let idx = 0; idx < rows.length; idx++) {
      const row = rows[idx];
      const code = String(row.barcode || '').trim();
      if (!code) continue;

      const upper = code.toUpperCase();
      exactMap.set(code, row);
      exactMap.set(upper, row);

      // Numeric EAN/UPC indexing (8-14 digits)
      if (/^\d{8,14}$/.test(code)) {
        const stripped = code.replace(/^0+/, '');
        if (stripped.length >= 7 && !strippedZeroMap.has(stripped)) {
          strippedZeroMap.set(stripped, row);
        }
        // Pigeonhole half-barcode buckets (6-char prefix & suffix guarantee 1-edit recall)
        const k = Math.min(6, Math.floor(code.length / 2));
        addToBucket(prefixBuckets, code.slice(0, k), idx);
        addToBucket(suffixBuckets, code.slice(-k), idx);
      } else if (/[A-Za-z]/.test(code)) {
        // Hyphen-stripped alphanumeric key (e.g. "1-EL-82" <-> "1EL82")
        const compact = upper.replace(/[-\s]/g, '');
        if (compact.length >= 4 && !noHyphenMap.has(compact)) {
          noHyphenMap.set(compact, row);
        }
      }

      // Arabic/English product name token inverted index
      const tokens = tokenizeName(row.item_name);
      row._tokens = tokens;
      for (const tok of tokens) {
        addToBucket(nameTokenIndex, tok, idx);
      }
    }

    isLoaded = true;
    console.log(`[MasterIndex] Loaded ${rows.length} products in ${Date.now() - start}ms.`);
    return rows.length;
  } catch (err) {
    console.warn('[MasterIndex] Failed to load index:', err.message);
    return 0;
  }
};

export const ensureMasterIndexLoaded = () => {
  if (!isLoaded) {
    reloadMasterIndex();
  }
};

export const getMasterCount = () => {
  ensureMasterIndexLoaded();
  return allRows.length;
};

/**
 * Incrementally inserts or updates a single product in the live 46k+ in-memory index (< 0.5ms)
 * without triggering a full SQLite reload.
 */
export const upsertMasterIndexRow = (row) => {
  ensureMasterIndexLoaded();
  const code = String(row?.barcode || '').trim();
  if (!code) return null;

  const upper = code.toUpperCase();
  const existing = exactMap.get(code) || exactMap.get(upper);
  const tokens = tokenizeName(row.item_name);

  if (existing) {
    existing.item_name = row.item_name || existing.item_name || '';
    existing.category = row.category ?? existing.category ?? '';
    existing.sub_category = row.sub_category ?? existing.sub_category ?? '';
    existing.packing_unit = row.packing_unit ?? existing.packing_unit ?? '';
    existing.cost_price = Number(row.cost_price) || 0;
    existing.selling_price = Number(row.selling_price) || 0;
    existing._tokens = tokens;
    existing._normName = normalizeArabicText(existing.item_name || '');
    const idx = allRows.indexOf(existing);
    if (idx >= 0) {
      for (const tok of tokens) addToBucket(nameTokenIndex, tok, idx);
    }
    return existing;
  }

  const record = {
    barcode: code,
    item_name: row.item_name || '',
    category: row.category || '',
    sub_category: row.sub_category || '',
    packing_unit: row.packing_unit || '',
    cost_price: Number(row.cost_price) || 0,
    selling_price: Number(row.selling_price) || 0,
    _tokens: tokens,
    _normName: normalizeArabicText(row.item_name || ''),
  };

  const idx = allRows.push(record) - 1;
  exactMap.set(code, record);
  exactMap.set(upper, record);

  if (/^\d{8,14}$/.test(code)) {
    const stripped = code.replace(/^0+/, '');
    if (stripped.length >= 7 && !strippedZeroMap.has(stripped)) {
      strippedZeroMap.set(stripped, record);
    }
    const k = Math.min(6, Math.floor(code.length / 2));
    addToBucket(prefixBuckets, code.slice(0, k), idx);
    addToBucket(suffixBuckets, code.slice(-k), idx);
  } else if (/[A-Za-z]/.test(code)) {
    const compact = upper.replace(/[-\s]/g, '');
    if (compact.length >= 4 && !noHyphenMap.has(compact)) {
      noHyphenMap.set(compact, record);
    }
  }

  for (const tok of tokens) {
    addToBucket(nameTokenIndex, tok, idx);
  }
  return record;
};

/**
 * Finds an exact or deterministically canonical barcode match in products_master.
 * Returns { match, barcode } or null.
 */
export const findExactOrCanonical = (rawCode) => {
  ensureMasterIndexLoaded();
  if (!rawCode) return null;

  const raw = String(rawCode).trim();
  if (!raw) return null;

  // 1. Direct & normalized exact lookup
  const normalized = normalizeArabicNumerals(raw);
  const direct =
    exactMap.get(raw) ||
    exactMap.get(normalized) ||
    exactMap.get(normalized.toUpperCase());
  if (direct) {
    return { match: direct, barcode: direct.barcode };
  }

  // 2. RTL letter-displacement normalization (e.g. "BT-1-7" -> "7-BT-1")
  const inverted = normalizeLocalBarcode(normalized);
  if (inverted !== normalized) {
    const invMatch = exactMap.get(inverted) || exactMap.get(inverted.toUpperCase());
    if (invMatch) {
      return { match: invMatch, barcode: invMatch.barcode };
    }
  }

  // 3. RTL number-swap normalization (e.g. "6-BR-8" -> "8-BR-6")
  const swappedMatchGroups = normalized.match(/^(\d+)-([A-Za-z]+)-(\d+)$/);
  if (swappedMatchGroups) {
    const swapped = `${swappedMatchGroups[3]}-${swappedMatchGroups[2].toUpperCase()}-${swappedMatchGroups[1]}`;
    const swappedRow = exactMap.get(swapped);
    if (swappedRow) {
      return { match: swappedRow, barcode: swappedRow.barcode };
    }
  }

  // 4. Leading-zero EAN-12 <-> EAN-13 variant
  if (/^\d{8,14}$/.test(normalized)) {
    const stripped = normalized.replace(/^0+/, '');
    const zeroRow = strippedZeroMap.get(stripped);
    if (zeroRow && Math.abs(String(zeroRow.barcode).length - normalized.length) <= 2) {
      return { match: zeroRow, barcode: zeroRow.barcode };
    }
  }

  // 5. Hyphen-stripped alphanumeric local code (e.g. "1EL82" <-> "1-EL-82")
  if (/[A-Za-z]/.test(normalized)) {
    const compact = normalized.toUpperCase().replace(/[-\s]/g, '');
    if (compact.length >= 4) {
      const compactRow = noHyphenMap.get(compact);
      if (compactRow) {
        return { match: compactRow, barcode: compactRow.barcode };
      }
    }
  }

  return null;
};

/**
 * Returns up to `limit` fuzzy "Did you mean?" suggestions for a Missing item.
 * Combines <1ms half-barcode 1-2 digit OCR typo search + Arabic/English product name token matching.
 */
export const findFuzzySuggestions = (rawBarcode, productName = '', limit = 3) => {
  ensureMasterIndexLoaded();
  const normCode = normalizeArabicNumerals(rawBarcode || '').replace(/\s+/g, '');
  const queryTokens = tokenizeName(productName);
  const queryTokenSet = new Set(queryTokens);

  const candidates = new Map(); // rowIdx -> { row, score, reason }

  const upsertCandidate = (idx, scoreDelta, reason, priorityReason = false) => {
    const row = allRows[idx];
    if (!row) return;
    const existing = candidates.get(idx);
    if (!existing) {
      candidates.set(idx, { row, score: scoreDelta, reason });
    } else {
      existing.score += scoreDelta;
      if (priorityReason) existing.reason = reason;
    }
  };

  // Strategy A: 1-2 digit OCR typo search via pigeonhole prefix/suffix buckets
  if (/^\d{7,14}$/.test(normCode)) {
    const k = Math.min(6, Math.floor(normCode.length / 2));
    const bucketIndices = new Set();

    const pList = prefixBuckets.get(normCode.slice(0, k));
    if (pList) for (const idx of pList) bucketIndices.add(idx);

    const sList = suffixBuckets.get(normCode.slice(-k));
    if (sList) for (const idx of sList) bucketIndices.add(idx);

    // Also try shifting by 1 char on left/right to catch missing/extra first/last digit
    if (normCode.length >= 8) {
      const pShift = prefixBuckets.get(normCode.slice(1, 1 + k));
      if (pShift) for (const idx of pShift) bucketIndices.add(idx);
      const sShift = suffixBuckets.get(normCode.slice(-(k + 1), -1));
      if (sShift) for (const idx of sShift) bucketIndices.add(idx);
    }

    for (const idx of bucketIndices) {
      const row = allRows[idx];
      const candCode = String(row.barcode || '').trim();
      const dist = boundedLevenshtein(normCode, candCode, 2);
      if (dist === 1) {
        let nameBoost = 0;
        if (queryTokenSet.size > 0 && row._tokens) {
          for (const t of row._tokens) {
            if (queryTokenSet.has(t)) nameBoost += 12;
          }
        }
        upsertCandidate(idx, 160 + nameBoost, '1-digit typo', true);
      } else if (dist === 2) {
        let nameBoost = 0;
        if (queryTokenSet.size > 0 && row._tokens) {
          for (const t of row._tokens) {
            if (queryTokenSet.has(t)) nameBoost += 10;
          }
        }
        upsertCandidate(idx, 75 + nameBoost, '2-digit typo', true);
      }
    }
  }

  // Strategy B: Arabic/English product name token inverted index search
  if (queryTokens.length > 0) {
    // Pick up to 6 rarest tokens that exist in the index
    const rankedTokens = queryTokens
      .map(tok => ({ tok, postings: nameTokenIndex.get(tok) }))
      .filter(entry => entry.postings && entry.postings.length > 0 && entry.postings.length <= 3500)
      .sort((a, b) => a.postings.length - b.postings.length)
      .slice(0, 6);

    const tokenHitCounts = new Map(); // rowIdx -> { hits, weightedScore }
    for (const { tok, postings } of rankedTokens) {
      const isNumericVariant = /^\d+$/.test(tok);
      // Rarer tokens & shade/variant numbers get higher weight
      const weight = (isNumericVariant ? 28 : 16) + (postings.length < 50 ? 12 : postings.length < 300 ? 6 : 0);
      for (const idx of postings) {
        let entry = tokenHitCounts.get(idx);
        if (!entry) {
          entry = { hits: 0, score: 0 };
          tokenHitCounts.set(idx, entry);
        }
        entry.hits += 1;
        entry.score += weight;
      }
    }

    const minHitsRequired = rankedTokens.length >= 2 ? 2 : 1;
    for (const [idx, info] of tokenHitCounts.entries()) {
      if (info.hits < minHitsRequired) continue;
      const row = allRows[idx];
      const denom = Math.max(queryTokens.length, (row._tokens?.length || 1));
      const overlapRatio = info.hits / denom;
      if (info.hits >= 2 || overlapRatio >= 0.45) {
        const finalScore = info.score + Math.round(overlapRatio * 30);
        if (finalScore >= 42) {
          upsertCandidate(idx, finalScore, 'Name match', false);
        }
      }
    }
  }

  return Array.from(candidates.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ row, reason }) => ({
      barcode: row.barcode,
      item_name: row.item_name || '',
      cost_price: row.cost_price ?? 0,
      reason,
    }));
};

/**
 * Full-catalog instant search across all 46k+ master products by barcode or Arabic/English name.
 * Runs completely in memory (< 5ms typical).
 */
export const searchMasterProducts = (query, limit = 25) => {
  ensureMasterIndexLoaded();
  const raw = String(query || '').trim();
  if (!raw) return [];

  const maxResults = Math.min(Math.max(Number(limit) || 25, 1), 60);
  const normCode = normalizeArabicNumerals(raw).replace(/\s+/g, '');
  const normUpper = normCode.toUpperCase();
  const normText = normalizeArabicText(raw);
  const queryTokens = tokenizeName(raw);

  const scored = new Map(); // rowIdx -> { row, score }
  const addScore = (idx, delta) => {
    const row = allRows[idx];
    if (!row) return;
    const prev = scored.get(idx);
    if (!prev) scored.set(idx, { row, score: delta });
    else prev.score += delta;
  };

  // 1. Exact barcode match
  const exact = findExactOrCanonical(normCode);
  if (exact) {
    const idx = allRows.indexOf(exact.match);
    if (idx >= 0) addScore(idx, 1000);
  }

  // 2. Token inverted-index match for multi-word Arabic/English queries
  if (queryTokens.length > 0) {
    const tokenHits = new Map();
    for (const tok of queryTokens.slice(0, 6)) {
      const postings = nameTokenIndex.get(tok);
      if (!postings) continue;
      for (const idx of postings) {
        tokenHits.set(idx, (tokenHits.get(idx) || 0) + 1);
      }
    }
    for (const [idx, hits] of tokenHits.entries()) {
      const allMatched = hits === queryTokens.length;
      const base = allMatched ? 300 + hits * 40 : hits * 35;
      addScore(idx, base);
    }
  }

  // 3. Barcode prefix/substring & partial-word name substring scan (covers live typing like "697893" or "فوند")
  const looksLikeBarcode = /^[A-Za-z0-9-]+$/.test(normCode) && normCode.length >= 3;
  const needSubstringScan = looksLikeBarcode || scored.size < maxResults;

  if (needSubstringScan && normText.length >= 2) {
    let subMatches = 0;
    for (let idx = 0; idx < allRows.length; idx++) {
      const row = allRows[idx];
      const codeUpper = String(row.barcode || '').toUpperCase();
      let matched = false;

      if (looksLikeBarcode && codeUpper.includes(normUpper)) {
        addScore(idx, codeUpper.startsWith(normUpper) ? 650 : 420);
        matched = true;
      }

      if (!matched && scored.size < maxResults * 4) {
        if (!row._normName) {
          row._normName = normalizeArabicText(row.item_name || '');
        }
        if (row._normName.includes(normText)) {
          addScore(idx, 240);
          matched = true;
        }
      }

      if (matched) {
        subMatches++;
        if (subMatches >= 200 && !looksLikeBarcode) break;
      }
    }
  }

  return Array.from(scored.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults)
    .map(({ row }) => ({
      barcode: row.barcode,
      item_name: row.item_name || '',
      category: row.category || '',
      cost_price: row.cost_price ?? 0,
      selling_price: row.selling_price ?? 0,
    }));
};

// Initialize cache slightly after startup to ensure DB tables exist
setTimeout(() => {
  if (!isLoaded) reloadMasterIndex();
}, 1000);
