import db from '../database/db.js';
import {
  normalizeArabicNumerals,
  normalizeLocalBarcode,
  findExactOrCanonical,
} from './masterSearchService.js';
import { getPartner } from './partnerStoreService.js';

let isLoaded = false;
let aliasMap = new Map(); // `${partnerId}::${billType}::${normSource}` -> { id, target_barcode, ... }

const normalizeKey = (raw) => {
  if (!raw) return '';
  return normalizeLocalBarcode(normalizeArabicNumerals(String(raw)))
    .replace(/[\s\r\n]+/g, '')
    .toUpperCase()
    .trim();
};

const makeMapKey = (partnerId, billType, normSource) =>
  `${String(partnerId || '*').trim() || '*'}::${billType || 'OrderBills'}::${normSource}`;

export const loadAliases = () => {
  aliasMap = new Map();
  try {
    const rows = db.prepare('SELECT * FROM barcode_aliases').all();
    for (const row of rows) {
      const normSrc = normalizeKey(row.source_barcode);
      if (!normSrc) continue;
      aliasMap.set(makeMapKey(row.partner_id, row.bill_type, normSrc), row);
    }
    isLoaded = true;
    return rows.length;
  } catch (err) {
    console.warn('[BarcodeAlias] Failed to load aliases:', err.message);
    return 0;
  }
};

const ensureLoaded = () => {
  if (!isLoaded) loadAliases();
};

/**
 * Resolves a supplier/printed barcode using learned SQLite aliases (< 0.1ms).
 * Checks partner-scoped alias first, then global ('*') alias.
 * Validates that target_barcode still exists in products_master before returning.
 */
export const resolveBarcodeAlias = (rawBarcode, partnerId = '*', billType = 'OrderBills') => {
  ensureLoaded();
  const normSrc = normalizeKey(rawBarcode);
  if (!normSrc || normSrc.length < 2) return null;

  const pId = partnerId !== null && partnerId !== undefined && String(partnerId).trim() !== ''
    ? String(partnerId).trim()
    : '*';
  const bType = billType === 'SalesBills' ? 'SalesBills' : 'OrderBills';

  const entry =
    (pId !== '*' ? aliasMap.get(makeMapKey(pId, bType, normSrc)) : null) ||
    aliasMap.get(makeMapKey('*', bType, normSrc)) ||
    null;

  if (!entry) return null;

  const resolvedMaster = findExactOrCanonical(entry.target_barcode);
  if (!resolvedMaster) {
    // Master product no longer exists — do not apply a stale alias
    return null;
  }

  try {
    db.prepare(
      'UPDATE barcode_aliases SET usage_count = usage_count + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
    ).run(entry.id);
    entry.usage_count = (entry.usage_count || 1) + 1;
  } catch {
    // Non-fatal counter bump
  }

  return {
    id: entry.id,
    barcode: resolvedMaster.barcode,
    match: resolvedMaster.match,
    partnerId: entry.partner_id,
  };
};

export const saveBarcodeAlias = ({
  partnerId = '*',
  billType = 'OrderBills',
  sourceBarcode,
  targetBarcode,
}) => {
  ensureLoaded();
  const normSrc = normalizeKey(sourceBarcode);
  const cleanTarget = normalizeLocalBarcode(normalizeArabicNumerals(String(targetBarcode || ''))).trim();
  const normTarget = normalizeKey(cleanTarget);

  if (!normSrc || normSrc.length < 2 || !cleanTarget) {
    throw new Error('Both sourceBarcode and targetBarcode are required.');
  }
  if (normSrc === normTarget) {
    return null;
  }

  const pId = partnerId !== null && partnerId !== undefined && String(partnerId).trim() !== ''
    ? String(partnerId).trim()
    : '*';
  const bType = billType === 'SalesBills' ? 'SalesBills' : 'OrderBills';

  db.prepare(`
    INSERT INTO barcode_aliases (partner_id, bill_type, source_barcode, target_barcode, usage_count, updated_at)
    VALUES (?, ?, ?, ?, 1, CURRENT_TIMESTAMP)
    ON CONFLICT(partner_id, bill_type, source_barcode) DO UPDATE SET
      target_barcode = excluded.target_barcode,
      usage_count = barcode_aliases.usage_count + 1,
      updated_at = CURRENT_TIMESTAMP
  `).run(pId, bType, normSrc, cleanTarget);

  const saved = db
    .prepare(
      'SELECT * FROM barcode_aliases WHERE partner_id = ? AND bill_type = ? AND source_barcode = ?'
    )
    .get(pId, bType, normSrc);

  if (saved) {
    aliasMap.set(makeMapKey(saved.partner_id, saved.bill_type, normSrc), saved);
  }
  return saved;
};

export const listBarcodeAliases = (partnerId = null) => {
  ensureLoaded();
  const rows = partnerId
    ? db
        .prepare('SELECT * FROM barcode_aliases WHERE partner_id = ? ORDER BY updated_at DESC, id DESC')
        .all(String(partnerId))
    : db
        .prepare('SELECT * FROM barcode_aliases ORDER BY updated_at DESC, id DESC')
        .all();

  return rows.map((row) => {
    const master = findExactOrCanonical(row.target_barcode);
    const pType = row.bill_type === 'SalesBills' ? 'customer' : 'supplier';
    const partner = row.partner_id && row.partner_id !== '*' ? getPartner(row.partner_id, pType) : null;
    return {
      id: row.id,
      partnerId: row.partner_id,
      partnerName: row.partner_id === '*' ? 'All Partners (Global)' : partner?.name || `Partner #${row.partner_id}`,
      billType: row.bill_type,
      sourceBarcode: row.source_barcode,
      targetBarcode: row.target_barcode,
      masterItemName: master?.match?.item_name || '',
      masterCostPrice: master?.match?.cost_price ?? 0,
      usageCount: row.usage_count ?? 1,
      updatedAt: row.updated_at,
    };
  });
};

export const deleteBarcodeAlias = (id) => {
  ensureLoaded();
  const numId = Number(id);
  if (!numId) return false;
  const existing = db.prepare('SELECT * FROM barcode_aliases WHERE id = ?').get(numId);
  if (!existing) return false;

  db.prepare('DELETE FROM barcode_aliases WHERE id = ?').run(numId);
  aliasMap.delete(makeMapKey(existing.partner_id, existing.bill_type, normalizeKey(existing.source_barcode)));
  return true;
};
