import { useState, useEffect, useRef } from 'react';
import * as api from '../services/api';
import { getSelectedAiModel } from '../services/aiModelService';
import { normalizeArabicNumerals, normalizeLocalBarcode } from '../lib/utils';
import { 
  getLastBillType, 
  setLastBillType, 
  BILL_TYPE_CHANGED_EVENT, 
  type BillType 
} from '../services/billTypeService';
import { getDefaults, isDefaultAgentId } from '../services/defaultsService';

export const INVOICE_HISTORY_UPDATED_EVENT = 'invoice_history_updated';

export type UiStatus = 'idle' | 'extracting' | 'compiling' | 'error';

export interface LineItem {
  id?: string;
  barcode: string;
  product_name: string;
  quantity: number;
  price: number;
  costPrice?: number;
  difference?: number;
  masterFound?: boolean;
}

export interface Metadata {
  billType: 'OrderBills' | 'SalesBills';
  fDate: string; // Insertion Date (F_Date)
  
  // OrderBills fields:
  suppId: string; // Supplier ID (SuppID)
  orderAgentId: string; // Client ID (OrderAgentID)
  purInvOriginal: string; // Invoice ID (F_Pur_inv_orginal)
  fDateSupp: string; // Invoice Date (F_Date_Supp)
  
  // SalesBills fields:
  custId: string; // Customer ID (CustID)
  salesAgentId: string; // Client ID (SalesAgentID)
  
  // Legacy / fallbacks:
  partnerId?: string;
  storeId?: string;
  agentId?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
}

const SAMPLE_ITEMS: LineItem[] = [
  { barcode: '6221155010214', product_name: 'Premium Arabica Coffee Beans 250g', quantity: 12, price: 8.50 },
  { barcode: '6223000456789', product_name: 'Organic Raw Honey 500g Glass Jar', quantity: 6, price: 14.25 },
  { barcode: '6224001928374', product_name: 'Artisan Sourdough Crackers with Sea Salt', quantity: 24, price: 3.75 },
  { barcode: '6225008765432', product_name: 'Cold-Pressed Extra Virgin Olive Oil 750ml', quantity: 8, price: 18.00 },
];

export const useWorkspace = () => {
  const [historyId, setHistoryId] = useState<number | null>(null);
  const [metadata, setMetadata] = useState<Metadata>(() => {
    const defaults = getDefaults();
    return {
      billType: getLastBillType(),
      fDate: new Date().toISOString().split('T')[0],
      suppId: '',
      orderAgentId: defaults.orderAgentId,
      purInvOriginal: '',
      fDateSupp: new Date().toISOString().split('T')[0],
      custId: '',
      salesAgentId: defaults.salesAgentId,
    };
  });
  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const [sourceImageUrl, setSourceImageUrl] = useState<string | null>(null);
  const [sourceImageUrls, setSourceImageUrls] = useState<string[]>([]);
  const [activeImageIndex, setActiveImageIndex] = useState<number>(0);
  const [uiStatus, setUiStatus] = useState<UiStatus>('idle');
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Track if metadata was just loaded from history to avoid unnecessary initial sync
  const isLoadedRef = useRef<boolean>(false);

  // Automatically remember and persist last selected invoice bill type
  useEffect(() => {
    setLastBillType(metadata.billType);
  }, [metadata.billType]);

  // Listen to external bill type changes (e.g., from Header or Dashboard) to keep Studio in sync
  useEffect(() => {
    const handleExternalBillType = (e: CustomEvent<BillType>) => {
      if (e.detail && e.detail !== metadata.billType) {
        setMetadata(prev => ({ ...prev, billType: e.detail }));
      }
    };
    window.addEventListener(BILL_TYPE_CHANGED_EVENT, handleExternalBillType as EventListener);
    return () => window.removeEventListener(BILL_TYPE_CHANGED_EVENT, handleExternalBillType as EventListener);
  }, [metadata.billType]);

  // Auto-sync / auto-initiate invoice in database when user edits metadata or line items
  useEffect(() => {
    if (isLoadedRef.current) {
      isLoadedRef.current = false;
      return;
    }

    // Only initiate in database once user has actually provided meaningful data
    const hasUserData = (
      lineItems.length > 0 ||
      Boolean(metadata.purInvOriginal?.trim()) ||
      Boolean(metadata.suppId) ||
      Boolean(metadata.custId) ||
      (Boolean(metadata.orderAgentId) && !isDefaultAgentId(metadata.orderAgentId)) ||
      (Boolean(metadata.salesAgentId) && !isDefaultAgentId(metadata.salesAgentId))
    );

    if (!historyId && !hasUserData) {
      return;
    }

    setSaveStatus('saving');

    const timer = setTimeout(async () => {
      try {
        const partnerId = metadata.billType === 'SalesBills' ? metadata.custId : metadata.suppId;
        const agentId = metadata.billType === 'SalesBills' ? metadata.salesAgentId : metadata.orderAgentId;
        const formattedItems = lineItems.map(item => ({
          barcode: item.barcode,
          parcodunit: item.barcode,
          product_name: item.product_name,
          quantity: item.quantity,
          price: item.price,
        }));

        if (!historyId) {
          // User started typing or adding items -> initiate draft in database
          const created = await api.createHistoryItem({
            bill_type: metadata.billType,
            partner_id: partnerId ? Number(partnerId) : null,
            agent_id: agentId ? Number(agentId) : null,
            invoice_number: metadata.purInvOriginal,
            invoice_date: metadata.fDateSupp,
            f_date: metadata.fDate,
            status: 'draft',
            line_items: formattedItems,
          });

          isLoadedRef.current = true;
          setHistoryId(created.id);
          setSaveStatus('saved');

          window.dispatchEvent(new CustomEvent(INVOICE_HISTORY_UPDATED_EVENT, {
            detail: { id: created.id, bill_type: metadata.billType }
          }));
        } else {
          // Update existing invoice
          await api.updateHistoryItem(historyId, {
            bill_type: metadata.billType,
            partner_id: partnerId ? Number(partnerId) : null,
            agent_id: agentId ? Number(agentId) : null,
            invoice_number: metadata.purInvOriginal,
            invoice_date: metadata.fDateSupp,
            f_date: metadata.fDate,
            line_items: formattedItems,
          });

          setSaveStatus('saved');

          window.dispatchEvent(new CustomEvent(INVOICE_HISTORY_UPDATED_EVENT, {
            detail: { id: historyId, bill_type: metadata.billType }
          }));
        }
      } catch (err) {
        console.error('Failed to auto-sync invoice changes:', err);
        setSaveStatus('idle');
      }
    }, 1000);

    return () => clearTimeout(timer);
  }, [
    historyId,
    metadata.billType,
    metadata.suppId,
    metadata.custId,
    metadata.orderAgentId,
    metadata.salesAgentId,
    metadata.purInvOriginal,
    metadata.fDateSupp,
    metadata.fDate,
    lineItems,
  ]);

  // Reset workspace to clean "Create New Invoice" view without touching the database
  const createNewInvoice = () => {
    const defaults = getDefaults();
    isLoadedRef.current = true;
    setHistoryId(null);
    setLineItems([]);
    setSourceImageUrl(null);
    setSourceImageUrls([]);
    setActiveImageIndex(0);
    setMetadata({
      billType: getLastBillType(),
      fDate: new Date().toISOString().split('T')[0],
      suppId: '',
      custId: '',
      orderAgentId: defaults.orderAgentId,
      salesAgentId: defaults.salesAgentId,
      purInvOriginal: '',
      fDateSupp: new Date().toISOString().split('T')[0],
    });
    setSaveStatus('idle');
    setUiStatus('idle');
    setErrorMessage(null);
  };

  const handleFileUpload = async (files: File | File[]) => {
    const fileList = Array.isArray(files) ? files : [files];
    if (fileList.length === 0) return;

    try {
      setUiStatus('extracting');
      setErrorMessage(null);

      // Create local object URLs for immediate preview of all pages
      const objectUrls = fileList.map(f => URL.createObjectURL(f));
      setSourceImageUrls(objectUrls);
      setActiveImageIndex(0);
      setSourceImageUrl(objectUrls[0]);

      const model = getSelectedAiModel();
      const currentPartnerId = metadata.billType === 'SalesBills' ? metadata.custId : metadata.suppId;
      const data = await api.extractInvoice(fileList, model, metadata.billType, currentPartnerId, historyId);

      const newHistoryId = data.historyId || data.id || null;
      isLoadedRef.current = true;
      setHistoryId(newHistoryId);

      // Extract items from Gemini response (supports both formats)
      const rawItems = data.items || data.lineItems || [];
      let formattedItems: LineItem[] = rawItems.map((item: any, idx: number) => ({
        id: item.id || `item-${Date.now()}-${idx}`,
        barcode: normalizeLocalBarcode(normalizeArabicNumerals(item.barcode || item.parcodunit || '')),
        product_name: String(item.product_name || item.name || ''),
        quantity: Number(normalizeArabicNumerals(item.quantity || item.qty || 1)) || 1,
        price: Number(normalizeArabicNumerals(item.price || 0)) || 0,
      }));

      // Fetch Master Prices for newly extracted barcodes
      try {
        const barcodesToValidate = formattedItems.map(item => item.barcode).filter(Boolean);
        const validationResult = barcodesToValidate.length > 0 ? await api.validateProducts(barcodesToValidate) : {};
        formattedItems = formattedItems.map(item => {
          const code = item.barcode?.trim();
          const masterData = code ? validationResult[code] : null;
          if (masterData && masterData.cost_price !== undefined) {
            const cost = masterData.cost_price;
            return {
              ...item,
              masterFound: true,
              costPrice: cost,
              difference: item.price - cost,
            };
          }
          return {
            ...item,
            masterFound: false,
            costPrice: undefined,
            difference: undefined,
          };
        });
      } catch (err) {
        console.warn('Failed to validate prices against master data', err);
      }

      setLineItems(formattedItems);

      // Populate metadata if returned by model
      setMetadata(prev => ({
        ...prev,
        purInvOriginal: data.invoiceNumber || prev.purInvOriginal,
        fDateSupp: data.invoiceDate || prev.fDateSupp,
        invoiceNumber: data.invoiceNumber || prev.invoiceNumber,
        invoiceDate: data.invoiceDate || prev.invoiceDate,
      }));

      setSaveStatus('saved');

      // Notify history list
      window.dispatchEvent(new CustomEvent(INVOICE_HISTORY_UPDATED_EVENT));

      setUiStatus('idle');
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.response?.data?.error || err.message || 'Failed to extract invoice');
      setUiStatus('error');
    }
  };

  const loadHistoryItem = async (id: number) => {
    try {
      setUiStatus('extracting');
      setErrorMessage(null);

      const data = await api.fetchHistoryDetail(id);

      setHistoryId(data.id);
      const itemBillType = (data.bill_type === 'SalesBills' ? 'SalesBills' : 'OrderBills') as 'OrderBills' | 'SalesBills';
      setLastBillType(itemBillType);
      const partnerStr = data.partner_id !== null && data.partner_id !== undefined ? String(data.partner_id) : '';
      const agentStr = data.agent_id !== null && data.agent_id !== undefined ? String(data.agent_id) : '';

      if (data.metadata) {
        setMetadata(prev => ({
          ...prev,
          ...data.metadata,
          billType: itemBillType,
        }));
      } else {
        setMetadata(prev => ({
          ...prev,
          billType: itemBillType,
          fDate: data.f_date || (data.created_at ? data.created_at.split(' ')[0] : prev.fDate),
          suppId: itemBillType === 'OrderBills' ? partnerStr : '',
          custId: itemBillType === 'SalesBills' ? partnerStr : '',
          orderAgentId: itemBillType === 'OrderBills' ? agentStr : '',
          salesAgentId: itemBillType === 'SalesBills' ? agentStr : '',
          purInvOriginal: data.invoice_number || '',
          fDateSupp: data.invoice_date || prev.fDateSupp,
        }));
      }

      const rawItems = data.items || data.lineItems || data.line_items || [];
      let loadedItems: LineItem[] = rawItems.map((item: any, idx: number) => ({
        id: item.id || `item-${idx}`,
        barcode: normalizeLocalBarcode(normalizeArabicNumerals(item.barcode || item.parcodunit || '')),
        product_name: item.product_name || '',
        quantity: Number(normalizeArabicNumerals(item.quantity)) || 1,
        price: Number(normalizeArabicNumerals(item.price)) || 0,
      }));

      try {
        const barcodesToValidate = loadedItems.map(item => item.barcode).filter(Boolean);
        const validationResult = barcodesToValidate.length > 0 ? await api.validateProducts(barcodesToValidate) : {};
        loadedItems = loadedItems.map(item => {
          const code = item.barcode?.trim();
          const masterData = code ? validationResult[code] : null;
          if (masterData && masterData.cost_price !== undefined) {
            const cost = masterData.cost_price;
            return {
              ...item,
              masterFound: true,
              costPrice: cost,
              difference: item.price - cost,
            };
          }
          return {
            ...item,
            masterFound: false,
            costPrice: undefined,
            difference: undefined,
          };
        });
      } catch (err) {
        console.warn('Failed to validate history items against master data', err);
      }

      setLineItems(loadedItems);

      if (data.image_paths && Array.isArray(data.image_paths) && data.image_paths.length > 0) {
        const fullUrls = data.image_paths.map((p: string) => `http://localhost:11440/${p}`);
        setSourceImageUrls(fullUrls);
        setActiveImageIndex(0);
        setSourceImageUrl(fullUrls[0]);
      } else if (data.image_path) {
        const fullUrl = `http://localhost:11440/${data.image_path}`;
        setSourceImageUrls([fullUrl]);
        setActiveImageIndex(0);
        setSourceImageUrl(fullUrl);
      } else {
        const fallbackUrl = `http://localhost:11440/storage/invoice_${id}/source_invoice.jpg`;
        setSourceImageUrls([fallbackUrl]);
        setActiveImageIndex(0);
        setSourceImageUrl(fallbackUrl);
      }

      isLoadedRef.current = true;
      setSaveStatus('saved');
      setUiStatus('idle');
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.response?.data?.error || err.message || 'Failed to load history item');
      setUiStatus('error');
    }
  };

  const loadDemoData = () => {
    const defaults = getDefaults();
    setLineItems(SAMPLE_ITEMS.map((item, idx) => ({ ...item, id: `demo-${idx}` })));
    setMetadata({
      billType: getLastBillType(),
      fDate: new Date().toISOString().split('T')[0],
      suppId: '',
      orderAgentId: defaults.orderAgentId,
      purInvOriginal: '',
      fDateSupp: new Date().toISOString().split('T')[0],
      custId: '',
      salesAgentId: defaults.salesAgentId,
    });
    // Create an elegant SVG placeholder preview for demo
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800">
        <rect width="600" height="800" fill="#0f172a" />
        <rect x="40" y="40" width="520" height="720" rx="12" fill="#1e293b" stroke="#334155" stroke-width="2" />
        <text x="70" y="100" fill="#38bdf8" font-family="sans-serif" font-size="24" font-weight="bold">DEMO TAX INVOICE</text>
        <text x="70" y="130" fill="#94a3b8" font-family="sans-serif" font-size="14">Invoice #: INV-2026-0891 | Date: ${new Date().toISOString().split('T')[0]}</text>
        <line x1="70" y1="160" x2="530" y2="160" stroke="#475569" stroke-width="1" />
        <text x="70" y="210" fill="#e2e8f0" font-family="sans-serif" font-size="16">1. Premium Arabica Coffee Beans (12x @ $8.50)</text>
        <text x="70" y="250" fill="#e2e8f0" font-family="sans-serif" font-size="16">2. Organic Raw Honey 500g (6x @ $14.25)</text>
        <text x="70" y="290" fill="#e2e8f0" font-family="sans-serif" font-size="16">3. Artisan Sourdough Crackers (24x @ $3.75)</text>
        <text x="70" y="330" fill="#e2e8f0" font-family="sans-serif" font-size="16">4. Cold-Pressed Extra Virgin Olive Oil (8x @ $18.00)</text>
        <line x1="70" y1="380" x2="530" y2="380" stroke="#475569" stroke-width="1" />
        <text x="70" y="420" fill="#10b981" font-family="sans-serif" font-size="18" font-weight="bold">Total Estimated: $421.50</text>
      </svg>
    `;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const previewUrl = URL.createObjectURL(blob);
    setSourceImageUrls([previewUrl]);
    setActiveImageIndex(0);
    setSourceImageUrl(previewUrl);
  };

  const clearWorkspace = () => {
    const defaults = getDefaults();
    setLineItems([]);
    setSourceImageUrl(null);
    setSourceImageUrls([]);
    setActiveImageIndex(0);
    setHistoryId(null);
    setErrorMessage(null);
    const currentType = getLastBillType();
    setMetadata(prev => ({
      ...prev,
      billType: currentType,
      purInvOriginal: '',
      suppId: '',
      custId: '',
      orderAgentId: defaults.orderAgentId,
      salesAgentId: defaults.salesAgentId,
    }));
  };

  const exportToExcel = async () => {
    if (lineItems.length === 0) {
      setErrorMessage('No line items to export. Please extract an invoice or add items first.');
      return;
    }

    try {
      setUiStatus('compiling');
      setErrorMessage(null);

      const targetType = metadata.billType === 'SalesBills' ? 'SalesBills' : 'OrderBills';
      const partnerId = targetType === 'SalesBills' ? metadata.custId : metadata.suppId;
      const agentId = targetType === 'SalesBills' ? metadata.salesAgentId : metadata.orderAgentId;

      const invoiceData = {
        fDate: metadata.fDate,
        suppId: metadata.suppId,
        orderAgentId: metadata.orderAgentId,
        purInvOriginal: metadata.purInvOriginal,
        fDateSupp: metadata.fDateSupp,
        custId: metadata.custId,
        salesAgentId: metadata.salesAgentId,
        partnerId: partnerId || null,
        agentId: agentId || null,
        storeId: 1,
        invoiceNumber: metadata.purInvOriginal,
        invoiceDate: metadata.fDateSupp,
        items: lineItems.map(item => ({
          barcode: item.barcode,
          parcodunit: item.barcode,
          product_name: item.product_name,
          quantity: item.quantity,
          price: item.price,
        })),
      };

      const blob = await api.generateExcel(historyId, targetType, invoiceData);

      const fileName = `${targetType}.xlsx`;

      // Trigger instant browser download
      const url = window.URL.createObjectURL(new Blob([blob]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      link.remove();

      // Notify history list of generated status
      setSaveStatus('saved');
      window.dispatchEvent(new CustomEvent(INVOICE_HISTORY_UPDATED_EVENT));

      setUiStatus('idle');
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.response?.data?.error || err.message || 'Failed to generate Excel file');
      setUiStatus('error');
    }
  };

  const validateAllPrices = async () => {
    try {
      const barcodesToValidate = lineItems.map(item => item.barcode).filter(Boolean);
      const validationResult = barcodesToValidate.length > 0 ? await api.validateProducts(barcodesToValidate) : {};
      setLineItems(prev => {
        let changed = false;
        const next = prev.map(item => {
          const code = item.barcode?.trim();
          const masterData = code ? validationResult[code] : null;
          const isFound = Boolean(masterData && masterData.cost_price !== undefined);
          const cost = isFound ? masterData.cost_price : undefined;
          const diff = isFound && cost !== undefined ? item.price - cost : undefined;

          if (item.masterFound !== isFound || item.costPrice !== cost) {
            changed = true;
            return {
              ...item,
              masterFound: isFound,
              costPrice: cost,
              difference: diff,
            };
          }
          return item;
        });
        return changed ? next : prev;
      });
    } catch (err) {
      console.warn('Manual validation failed', err);
    }
  };

  // Auto-validate barcodes live whenever barcodes are edited or rows are added
  const barcodeSignature = lineItems.map(item => item.barcode?.trim() || '').join('|');
  useEffect(() => {
    if (lineItems.length === 0) return;
    const timer = setTimeout(() => {
      validateAllPrices();
    }, 350);
    return () => clearTimeout(timer);
  }, [barcodeSignature]);

  return {
    historyId,
    metadata,
    setMetadata,
    lineItems,
    setLineItems,
    sourceImageUrl: sourceImageUrls[activeImageIndex] || sourceImageUrl,
    sourceImageUrls,
    activeImageIndex,
    setActiveImageIndex,
    uiStatus,
    saveStatus,
    errorMessage,
    handleFileUpload,
    loadHistoryItem,
    loadDemoData,
    createNewInvoice,
    clearWorkspace,
    exportToExcel,
    setUiStatus,
    validateAllPrices,
  };
};
