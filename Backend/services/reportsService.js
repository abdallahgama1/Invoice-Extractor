import ExcelJS from 'exceljs';
import db from '../database/db.js';
import {
  normalizeArabicNumerals,
  normalizeLocalBarcode,
  findExactOrCanonical,
} from './masterSearchService.js';
import { getPartner } from './partnerStoreService.js';

const getEffectiveDateStr = (inv) => {
  const raw = String(inv?.invoice_date || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const created = String(inv?.created_at || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(created)) return created.slice(0, 10);
  return '';
};

const isInRange = (dateStr, range) => {
  if (!range || range === 'ALL') return true;
  if (!dateStr) return false;
  const d = new Date(`${dateStr}T00:00:00`);
  if (isNaN(d.getTime())) return false;

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (range === 'THIS_MONTH') {
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }
  if (range === 'THIS_YEAR') {
    return d.getFullYear() === now.getFullYear();
  }
  const days = range === '30D' ? 30 : range === '90D' ? 90 : 0;
  if (days > 0) {
    const cutoff = new Date(todayStart);
    cutoff.setDate(cutoff.getDate() - (days - 1));
    return d >= cutoff;
  }
  return true;
};

const canonicalSkuKey = (rawBarcode) => {
  const clean = normalizeLocalBarcode(normalizeArabicNumerals(rawBarcode || '')).replace(/\s+/g, '').trim();
  if (!clean) return '';
  if (/^\d{8,14}$/.test(clean)) {
    const stripped = clean.replace(/^0+/, '');
    if (stripped.length >= 7) return stripped;
  }
  return clean.toUpperCase();
};

/**
 * Computes fast (< 25ms) executive analytics & supplier price-hike alerts across invoice_history.
 */
export const buildReportsOverview = ({ range = 'ALL', minChangePct = 5 } = {}) => {
  const safeRange = ['ALL', 'THIS_MONTH', '30D', '90D', 'THIS_YEAR'].includes(range) ? range : 'ALL';
  const thresholdPct = Math.min(Math.max(Number(minChangePct) || 5, 1), 100);

  const allInvoices = db.prepare(`
    SELECT id, invoice_number, invoice_date, bill_type, partner_id, status,
           item_count, total_amount, line_items, created_at
    FROM invoice_history
    ORDER BY COALESCE(NULLIF(invoice_date, ''), substr(created_at, 1, 10)) ASC, id ASC
  `).all();

  let purchaseTotal = 0;
  let purchaseCount = 0;
  let purchaseUnits = 0;
  let salesTotal = 0;
  let salesCount = 0;
  let salesUnits = 0;

  const monthlyMap = new Map();
  const supplierMap = new Map();
  const customerMap = new Map();

  // Running historical purchase baseline per SKU (chronological)
  const prevPurchaseBySku = new Map();
  // Latest price-hike alert per SKU inside the active range
  const latestHikeBySku = new Map();

  for (const inv of allInvoices) {
    const dateStr = getEffectiveDateStr(inv);
    const billType = inv.bill_type === 'SalesBills' ? 'SalesBills' : 'OrderBills';
    const isOrder = billType === 'OrderBills';
    const inRange = isInRange(dateStr, safeRange);

    let items = [];
    try {
      items = JSON.parse(inv.line_items || '[]');
    } catch {
      items = [];
    }
    if (!Array.isArray(items)) items = [];

    const partnerCode =
      inv.partner_id !== null && inv.partner_id !== undefined && String(inv.partner_id).trim() !== ''
        ? String(inv.partner_id)
        : '';
    const partnerType = isOrder ? 'supplier' : 'customer';
    const partnerObj = partnerCode ? getPartner(partnerCode, partnerType) : null;
    const partnerName = partnerObj?.name || (partnerCode ? `Partner #${partnerCode}` : 'Unassigned');

    // Compute invoice totals & units
    let invUnits = 0;
    let computedTotal = 0;
    for (const it of items) {
      const qty = Number(it?.quantity) || 0;
      const price = Number(it?.price ?? it?.unit_price) || 0;
      invUnits += qty;
      computedTotal += qty * price;
    }
    const invTotal =
      inv.total_amount !== null && inv.total_amount !== undefined && Number(inv.total_amount) > 0
        ? Number(inv.total_amount)
        : Number(computedTotal.toFixed(2));
    const invItemCount = Number(inv.item_count) || items.length;

    if (inRange) {
      if (isOrder) {
        purchaseTotal += invTotal;
        purchaseCount++;
        purchaseUnits += invUnits;
      } else {
        salesTotal += invTotal;
        salesCount++;
        salesUnits += invUnits;
      }

      // Monthly series bucket
      if (dateStr.length >= 7) {
        const monthKey = dateStr.slice(0, 7);
        let bucket = monthlyMap.get(monthKey);
        if (!bucket) {
          bucket = { month: monthKey, purchases: 0, sales: 0, purchaseCount: 0, salesCount: 0 };
          monthlyMap.set(monthKey, bucket);
        }
        if (isOrder) {
          bucket.purchases += invTotal;
          bucket.purchaseCount++;
        } else {
          bucket.sales += invTotal;
          bucket.salesCount++;
        }
      }

      // Partner rankings
      const pKey = partnerCode || '__unassigned__';
      const targetMap = isOrder ? supplierMap : customerMap;
      let pEntry = targetMap.get(pKey);
      if (!pEntry) {
        pEntry = {
          code: partnerCode || '—',
          name: partnerName,
          invoiceCount: 0,
          itemCount: 0,
          totalAmount: 0,
        };
        targetMap.set(pKey, pEntry);
      }
      pEntry.invoiceCount++;
      pEntry.itemCount += invItemCount;
      pEntry.totalAmount += invTotal;
    }

    // Track chronological SKU purchase prices & detect hikes on OrderBills
    if (isOrder && items.length > 0) {
      // Collect per-invoice SKU prices first so duplicate lines in the same invoice don't compare against themselves
      const currentInvSkuPrices = new Map();

      for (const it of items) {
        const rawCode = normalizeLocalBarcode(normalizeArabicNumerals(it?.barcode || '')).replace(/\s+/g, '').trim();
        const skuKey = canonicalSkuKey(rawCode);
        const price = Number(it?.price ?? it?.unit_price) || 0;
        const qty = Number(it?.quantity) || 0;
        if (!skuKey || price <= 0) continue;

        if (inRange) {
          const prevRecord = prevPurchaseBySku.get(skuKey);
          let baselinePrice = null;
          let baselineSource = null;

          if (prevRecord && prevRecord.price > 0) {
            baselinePrice = prevRecord.price;
            baselineSource = 'prev_invoice';
          } else {
            const master = findExactOrCanonical(rawCode);
            const mCost = Number(master?.match?.cost_price) || 0;
            if (mCost > 0) {
              baselinePrice = mCost;
              baselineSource = 'master_cost';
            }
          }

          // Guard against pack-vs-unit or OCR-typo outliers (> 3.5x jump) and sub-0.1 noisy baselines
          if (baselinePrice && baselinePrice >= 0.1 && price / baselinePrice <= 3.5) {
            const deltaPct = ((price - baselinePrice) / baselinePrice) * 100;
            if (deltaPct >= thresholdPct) {
              const unitDiff = price - baselinePrice;
              const totalImpact = unitDiff * Math.max(qty, 1);
              latestHikeBySku.set(skuKey, {
                barcode: rawCode,
                productName: String(it?.product_name || '').trim(),
                supplierCode: partnerCode || '—',
                supplierName: partnerName,
                invoiceId: inv.id,
                invoiceNumber: inv.invoice_number || `#${inv.id}`,
                invoiceDate: dateStr,
                quantity: qty,
                baselinePrice: Number(baselinePrice.toFixed(4)),
                baselineSource,
                newPrice: Number(price.toFixed(4)),
                unitDiff: Number(unitDiff.toFixed(4)),
                deltaPct: Number(deltaPct.toFixed(1)),
                totalImpact: Number(totalImpact.toFixed(2)),
              });
            } else if (latestHikeBySku.has(skuKey)) {
              // Price dropped back within threshold on a newer invoice — clear stale hike alert
              latestHikeBySku.delete(skuKey);
            }
          }
        }

        currentInvSkuPrices.set(skuKey, { price, dateStr, invoiceId: inv.id });
      }

      for (const [skuKey, rec] of currentInvSkuPrices.entries()) {
        prevPurchaseBySku.set(skuKey, rec);
      }
    }
  }

  const formatRanking = (map, grandSum) =>
    Array.from(map.values())
      .sort((a, b) => b.totalAmount - a.totalAmount)
      .slice(0, 30)
      .map((entry) => ({
        ...entry,
        totalAmount: Number(entry.totalAmount.toFixed(2)),
        sharePct: grandSum > 0 ? Number(((entry.totalAmount / grandSum) * 100).toFixed(1)) : 0,
      }));

  const monthlySeries = Array.from(monthlyMap.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-12)
    .map((m) => ({
      ...m,
      purchases: Number(m.purchases.toFixed(2)),
      sales: Number(m.sales.toFixed(2)),
    }));

  const priceHikes = Array.from(latestHikeBySku.values())
    .sort((a, b) => b.totalImpact - a.totalImpact)
    .slice(0, 100);

  const totalHikeImpact = Number(
    priceHikes.reduce((sum, h) => sum + (Number(h.totalImpact) || 0), 0).toFixed(2)
  );

  return {
    range: safeRange,
    minChangePct: thresholdPct,
    kpis: {
      purchaseTotal: Number(purchaseTotal.toFixed(2)),
      purchaseCount,
      purchaseUnits,
      salesTotal: Number(salesTotal.toFixed(2)),
      salesCount,
      salesUnits,
      activeSuppliers: supplierMap.size,
      activeCustomers: customerMap.size,
      priceHikeCount: priceHikes.length,
      totalHikeImpact,
    },
    monthlySeries,
    topSuppliers: formatRanking(supplierMap, purchaseTotal),
    topCustomers: formatRanking(customerMap, salesTotal),
    priceHikes,
  };
};

const styleHeaderRow = (sheet, argbFill) => {
  const row = sheet.getRow(1);
  row.height = 28;
  row.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argbFill } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });
};

/**
 * Generates a formatted 4-sheet Management Summary Excel workbook for the active report range.
 */
export const generateReportsExcelBuffer = async ({ range = 'ALL', minChangePct = 5 } = {}) => {
  const report = buildReportsOverview({ range, minChangePct });
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Invoice Extractor Pro';
  wb.created = new Date();

  // Sheet 1: Overview
  const overview = wb.addWorksheet('Overview');
  overview.columns = [
    { header: 'Metric', key: 'metric', width: 32 },
    { header: 'Value', key: 'value', width: 24 },
  ];
  styleHeaderRow(overview, 'FF1E3A8A');
  overview.addRows([
    { metric: 'Report Period', value: report.range },
    { metric: 'Price-Hike Threshold (%)', value: report.minChangePct },
    { metric: 'Total Purchases (OrderBills)', value: report.kpis.purchaseTotal },
    { metric: 'Purchase Invoices Count', value: report.kpis.purchaseCount },
    { metric: 'Total Sales (SalesBills)', value: report.kpis.salesTotal },
    { metric: 'Sales Invoices Count', value: report.kpis.salesCount },
    { metric: 'Active Suppliers', value: report.kpis.activeSuppliers },
    { metric: 'Active Customers / Branches', value: report.kpis.activeCustomers },
    { metric: 'SKU Price-Hike Alerts', value: report.kpis.priceHikeCount },
    { metric: 'Estimated Total Hike Impact', value: report.kpis.totalHikeImpact },
  ]);

  // Sheet 2: Price Hikes
  const hikesSheet = wb.addWorksheet('Price Hikes');
  hikesSheet.columns = [
    { header: 'Barcode', key: 'barcode', width: 20 },
    { header: 'Product Name', key: 'productName', width: 36 },
    { header: 'Supplier', key: 'supplierName', width: 26 },
    { header: 'Invoice #', key: 'invoiceNumber', width: 16 },
    { header: 'Date', key: 'invoiceDate', width: 14 },
    { header: 'Baseline Source', key: 'baselineSource', width: 16 },
    { header: 'Previous / Master', key: 'baselinePrice', width: 18 },
    { header: 'New Price', key: 'newPrice', width: 15 },
    { header: 'Increase %', key: 'deltaPct', width: 14 },
    { header: 'Qty', key: 'quantity', width: 10 },
    { header: 'Total Impact', key: 'totalImpact', width: 16 },
  ];
  styleHeaderRow(hikesSheet, 'FFB45309');
  for (const h of report.priceHikes) {
    const r = hikesSheet.addRow({
      ...h,
      baselineSource: h.baselineSource === 'prev_invoice' ? 'Prev Invoice' : 'Master Cost',
    });
    r.getCell('barcode').numFmt = '@';
  }

  // Sheet 3: Suppliers Spend
  const suppSheet = wb.addWorksheet('Suppliers Spend');
  suppSheet.columns = [
    { header: 'Code', key: 'code', width: 12 },
    { header: 'Supplier Name', key: 'name', width: 32 },
    { header: 'Invoices', key: 'invoiceCount', width: 12 },
    { header: 'Line Items', key: 'itemCount', width: 14 },
    { header: 'Total Spend', key: 'totalAmount', width: 18 },
    { header: 'Share %', key: 'sharePct', width: 12 },
  ];
  styleHeaderRow(suppSheet, 'FF1E3A8A');
  suppSheet.addRows(report.topSuppliers);

  // Sheet 4: Customers Sales
  const custSheet = wb.addWorksheet('Customers Sales');
  custSheet.columns = [
    { header: 'Code', key: 'code', width: 12 },
    { header: 'Customer / Branch', key: 'name', width: 32 },
    { header: 'Invoices', key: 'invoiceCount', width: 12 },
    { header: 'Line Items', key: 'itemCount', width: 14 },
    { header: 'Total Sales', key: 'totalAmount', width: 18 },
    { header: 'Share %', key: 'sharePct', width: 12 },
  ];
  styleHeaderRow(custSheet, 'FF065F46');
  custSheet.addRows(report.topCustomers);

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
};
