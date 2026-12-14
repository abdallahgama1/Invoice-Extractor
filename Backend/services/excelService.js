import ExcelJS from 'exceljs';
import db from '../database/db.js';
import { normalizeArabicNumerals } from './aiService.js';

/**
 * Helper to get the current date in YYYY-MM-DD format.
 */
const getCurrentDate = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Extracts digits only from a string.
 * Example: "INV-2026-0891" -> 20260891
 * If no digits are found, returns 0.
 */
const extractNumbersOnly = (input) => {
  if (input === null || input === undefined) return 0;
  const normalized = normalizeArabicNumerals(input);
  const digits = String(normalized).replace(/\D/g, '');
  return digits.length > 0 ? Number(digits) : 0;
};

/**
 * Applies professional styling to an Excel worksheet:
 * - Auto-fit column widths with generous padding (no manual column resizing needed)
 * - Bold, prominent headers with curated theme background
 * - Bold, comfortable data rows with 24pt height
 * - Alternating subtle zebra striping for easy reading
 * - Thin clean grid borders
 * - Frozen header row and enabled gridlines
 */
const styleWorksheet = (worksheet, headerTheme = '1E3A8A') => {
  // Ensure gridlines are visible but do NOT freeze the header row
  worksheet.views = [
    { showGridLines: true }
  ];

  // 1. Style the Header Row
  const headerRow = worksheet.getRow(1);
  headerRow.height = 32; // Taller for font 13
  headerRow.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = {
      name: 'Arial',
      size: 13,
      bold: true,
      color: { argb: 'FFFFFFFF' }
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: `FF${headerTheme.replace('FF', '')}` }
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: 'center',
      wrapText: false
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF475569' } },
      left: { style: 'thin', color: { argb: 'FF475569' } },
      bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
      right: { style: 'thin', color: { argb: 'FF475569' } }
    };
  });

  // 2. Style Data Rows
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return; // Skip header

    row.height = 26; // Taller for font 13
    
    // According to reference, it seems data rows all have a solid FFF8FAFC background, but let's keep zebra if not specified
    // Actually the script showed row 2 as FFF8FAFC. 
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.font = {
        name: 'Arial',
        size: 13,
        bold: true,
        color: { argb: 'FF0F172A' }
      };

      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF8FAFC' }
      };

      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };

      // Format based on value
      const val = cell.value;
      if (typeof val === 'number') {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }
    });
  });

  // 3. Auto-fit column widths with padding so user never has to resize
  worksheet.columns.forEach((column) => {
    let maxLength = 0;
    column.eachCell({ includeEmpty: true }, (cell) => {
      let text = '';
      if (cell.value !== null && cell.value !== undefined) {
        text = String(cell.value);
      }
      if (text.length > maxLength) {
        maxLength = text.length;
      }
    });
    // Add comfortable padding of 5 characters, minimum width 16
    column.width = Math.max(maxLength + 5, 16);
  });
};

/**
 * Generates an Excel file buffer based on the target type and validated data.
 * 
 * @param {string} targetType - "OrderBills" or "SalesBills"
 * @param {Object} invoiceData - The JSON payload from the frontend
 * @returns {Promise<Buffer>} The generated Excel file buffer.
 */
export const generateExcelFile = async (targetType, invoiceData) => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Invoice Extractor Pro';
  workbook.created = new Date();
  
  const currentDate = getCurrentDate();
  
  const { 
    items = [], 
    // Explicit ERP Destination Metadata fields
    fDate,
    suppId,
    orderAgentId,
    purInvOriginal,
    fDateSupp,
    custId,
    salesAgentId,
    // Fallback/backward compatibility:
    invoiceDate = currentDate, 
    invoiceNumber = '', 
    partnerId = 0,
  } = invoiceData;

  // Requirement: In OrderBills, F_Pur_inv_orginal can only have numbers with no text
  const rawPurInv = purInvOriginal !== undefined && purInvOriginal !== '' ? purInvOriginal : invoiceNumber;
  const numericInvoiceNumber = extractNumbersOnly(rawPurInv);

  if (targetType === 'OrderBills') {
    // ----------------------------------------------------
    // Target A: Supplier Invoices (OrderBills)
    // ----------------------------------------------------
    const orderBillsSheet = workbook.addWorksheet('OrderBills');
    
    orderBillsSheet.columns = [
      { header: 'OrderBillID', key: 'OrderBillID' },
      { header: 'F_Date', key: 'F_Date' },
      { header: 'SuppID', key: 'SuppID' },
      { header: 'OrderAgentID', key: 'OrderAgentID' },
      { header: 'discount', key: 'discount' },
      { header: 'pay', key: 'pay' },
      { header: 'depay', key: 'depay' },
      { header: 'F_Pur_inv_orginal', key: 'F_Pur_inv_orginal' },
      { header: 'F_Store_ID', key: 'F_Store_ID' },
      { header: 'SalesBillID', key: 'SalesBillID' },
      { header: 'F_Date_Supp', key: 'F_Date_Supp' }
    ];

    const effectiveSuppID = suppId !== undefined && suppId !== '' 
      ? (isNaN(Number(suppId)) ? suppId : Number(suppId)) 
      : (Number(partnerId) || partnerId || 0);

    const effectiveOrderAgentID = orderAgentId !== undefined && orderAgentId !== ''
      ? (Number(orderAgentId) || 302)
      : 302;

    orderBillsSheet.addRow({
      OrderBillID: 0,
      F_Date: fDate || currentDate,
      SuppID: effectiveSuppID,
      OrderAgentID: effectiveOrderAgentID,
      discount: 0,
      pay: 0,
      depay: 0,
      F_Pur_inv_orginal: numericInvoiceNumber, // Numbers only, no text
      F_Store_ID: 1,                          // Always = 1
      SalesBillID: 0,
      F_Date_Supp: fDateSupp || invoiceDate || currentDate
    });

    styleWorksheet(orderBillsSheet, '1E3A8A'); // Classic Deep Indigo

    // ----------------------------------------------------
    // OrderDetails Sheet
    // ----------------------------------------------------
    const orderDetailsSheet = workbook.addWorksheet('OrderDetails');
    
    orderDetailsSheet.columns = [
      { header: 'F_RowNo', key: 'F_RowNo' },
      { header: 'Qnty', key: 'Qnty' },
      { header: 'parcodunit_Ex', key: 'parcodunit_Ex' }
    ];

    items.forEach((item, index) => {
      const row = orderDetailsSheet.addRow({
        F_RowNo: index + 1,
        Qnty: Number(normalizeArabicNumerals(item.quantity)) || 0,
        parcodunit_Ex: item.barcode ? normalizeArabicNumerals(item.barcode) : ''
      });
      
      // Ensure barcode cell is explicitly formatted as text to avoid scientific notation
      const barcodeCell = row.getCell('parcodunit_Ex');
      barcodeCell.numFmt = '@';
    });

    styleWorksheet(orderDetailsSheet, '1E3A8A');

  } else if (targetType === 'SalesBills') {
    // ----------------------------------------------------
    // Target B: Customer Invoices (SalesBills)
    // ----------------------------------------------------
    const salesBillsSheet = workbook.addWorksheet('SalesBills');
    
    salesBillsSheet.columns = [
      { header: 'F_Date', key: 'F_Date' },
      { header: 'F_DisCountRatCharge', key: 'F_DisCountRatCharge' },
      { header: 'F_DisCountRat', key: 'F_DisCountRat' },
      { header: 'CustID', key: 'CustID' },
      { header: 'SalesAgentID', key: 'SalesAgentID' },
      { header: 'Pay', key: 'Pay' },
      { header: 'F_Cash', key: 'F_Cash' },
      { header: 'F_N_Pay', key: 'F_N_Pay' },
      { header: 'F_Store_ID', key: 'F_Store_ID' }
    ];

    const effectiveCustID = custId !== undefined && custId !== ''
      ? (isNaN(Number(custId)) ? custId : Number(custId))
      : (Number(partnerId) || partnerId || 0);

    const effectiveSalesAgentID = salesAgentId !== undefined && salesAgentId !== ''
      ? (Number(salesAgentId) || 302)
      : 302;

    salesBillsSheet.addRow({
      F_Date: fDate || currentDate,
      F_DisCountRatCharge: 0,
      F_DisCountRat: 0,
      CustID: effectiveCustID,
      SalesAgentID: effectiveSalesAgentID,
      Pay: 0,
      F_Cash: 0,
      F_N_Pay: 1,
      F_Store_ID: 1 // Always = 1
    });

    styleWorksheet(salesBillsSheet, '065F46'); // Dark Emerald Teal

    // ----------------------------------------------------
    // SalesDetails Sheet
    // ----------------------------------------------------
    const salesDetailsSheet = workbook.addWorksheet('SalesDetails');
    
    salesDetailsSheet.columns = [
      { header: 'F_RowNo', key: 'F_RowNo' },
      { header: 'parcodunit_EX', key: 'parcodunit_EX' }, // Strict Uppercase Casing
      { header: 'Qnty', key: 'Qnty' },
      { header: 'F_Discount', key: 'F_Discount' }
    ];

    items.forEach((item, index) => {
      const row = salesDetailsSheet.addRow({
        F_RowNo: index + 1,
        parcodunit_EX: item.barcode ? normalizeArabicNumerals(item.barcode) : '',
        Qnty: Number(normalizeArabicNumerals(item.quantity)) || 0,
        F_Discount: 0
      });

      const barcodeCell = row.getCell('parcodunit_EX');
      barcodeCell.numFmt = '@';
    });

    styleWorksheet(salesDetailsSheet, '065F46');
  } else {
    throw new Error('Unknown targetType provided for Excel generation.');
  }

  // ----------------------------------------------------
  // Human-Friendly Audit Sheet: "extracted invoice"
  // ----------------------------------------------------
  const auditSheet = workbook.addWorksheet('extracted invoice');
  auditSheet.columns = [
    { header: 'Product Name', key: 'productName' },
    { header: 'Barcode / SKU', key: 'barcode' },
    { header: 'Quantity', key: 'quantity' },
    { header: 'Unit Price ($)', key: 'price' },
    { header: 'Line Total ($)', key: 'total' },
    { header: '', key: 'spacer' }, // Empty spacer column
    { header: 'Master Cost ($)', key: 'costPrice' },
    { header: 'Difference ($)', key: 'difference' }
  ];

  const getMasterCost = db.prepare('SELECT cost_price FROM products_master WHERE barcode = ?');

  items.forEach((item, index) => {
    const qty = Number(normalizeArabicNumerals(item.quantity)) || 0;
    const price = Number(normalizeArabicNumerals(item.price)) || 0;
    const barcodeStr = item.barcode ? normalizeArabicNumerals(item.barcode) : '';
    
    let costPrice = '';
    let difference = '';
    
    if (barcodeStr) {
      const masterRow = getMasterCost.get(barcodeStr);
      if (masterRow && masterRow.cost_price !== null) {
        costPrice = Number(masterRow.cost_price);
        difference = Number((price - costPrice).toFixed(2));
      }
    }

    const rowNum = index + 2;

    const row = auditSheet.addRow({
      productName: item.product_name ? String(item.product_name).trim() : '',
      barcode: barcodeStr,
      quantity: qty,
      price: price,
      total: Number((qty * price).toFixed(2)),
      spacer: '',
      costPrice: costPrice,
      difference: costPrice !== '' ? { formula: `D${rowNum}-G${rowNum}`, result: difference } : ''
    });

    const barcodeCell = row.getCell('barcode');
    barcodeCell.numFmt = '@';
  });

  styleWorksheet(auditSheet, '334155'); // Slate Gray

  auditSheet.eachRow((row, rowNumber) => {
    if (rowNumber > 1) {
      const nameCell = row.getCell('productName');
      nameCell.alignment = { vertical: 'middle', horizontal: 'left' };
      const costPriceCell = row.getCell('costPrice');
      const isNotFound = costPriceCell.value === '';

      if (isNotFound) {
        // Make the entire row red
        row.eachCell((cell) => {
          cell.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFE11D48' } };
        });
      } else {
        // Normal formatting
        const totalCell = row.getCell('total');
        totalCell.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF059669' } }; // Green total

        const diffCell = row.getCell('difference');
        if (diffCell.value) {
          diffCell.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFE11D48' } }; // Red difference
        }
      }
    }
  });

  // Generate buffer
  const buffer = await workbook.xlsx.writeBuffer();
  return buffer;
};
