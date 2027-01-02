import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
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
import {
  getPartnerByCode,
  updatePartnerPromptNotes,
  PARTNERS_UPDATED_EVENT,
} from '../services/partnerService';

export const INVOICE_HISTORY_UPDATED_EVENT = 'invoice_history_updated';

export type UiStatus = 'idle' | 'loading' | 'extracting' | 'compiling' | 'error';

export interface LineItem {
  id?: string;
  barcode: string;
  product_name: string;
  quantity: number;
  price: number;
  costPrice?: number;
  difference?: number;
  masterFound?: boolean;
  masterSuggestions?: api.MasterSuggestion[];
}

export interface ActivePartnerInfo {
  code: string;
  name: string;
  type: 'supplier' | 'customer';
  aiPromptNotes?: string;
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

const buildValidationPayload = (items: LineItem[]) => {
  const itemsToValidate = items
    .filter(item => item.barcode?.trim() || item.product_name?.trim())
    .map(item => ({
      barcode: item.barcode?.trim() || '',
      product_name: item.product_name?.trim() || '',
    }));
  const barcodes = itemsToValidate.map(item => item.barcode).filter(Boolean);
  return { barcodes, itemsToValidate };
};

const suggestionsEqual = (
  a?: api.MasterSuggestion[],
  b?: api.MasterSuggestion[]
): boolean => {
  if (!a && !b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].barcode !== b[i].barcode || a[i].reason !== b[i].reason) return false;
  }
  return true;
};

const applyValidationToItems = (
  items: LineItem[],
  validationResult: any
): { items: LineItem[]; changed: boolean } => {
  const suggestionsMap: Record<string, api.MasterSuggestion[]> =
    validationResult?.__suggestions || {};
  let changed = false;

  const next = items.map(item => {
    const code = item.barcode?.trim() || '';
    const name = item.product_name?.trim() || '';
    const masterData = code ? validationResult?.[code] : null;

    if (masterData) {
      const cost =
        masterData.cost_price !== undefined && masterData.cost_price !== null
          ? Number(masterData.cost_price)
          : undefined;
      const diff = cost !== undefined ? item.price - cost : undefined;
      if (
        item.masterFound !== true ||
        item.costPrice !== cost ||
        (item.masterSuggestions && item.masterSuggestions.length > 0)
      ) {
        changed = true;
        return {
          ...item,
          masterFound: true,
          costPrice: cost,
          difference: diff,
          masterSuggestions: undefined,
        };
      }
      return item;
    }

    const suggKey = code || (name ? `__name__:${name}` : '');
    const rawSugg = suggKey ? suggestionsMap[suggKey] : undefined;
    const nextSuggestions =
      Array.isArray(rawSugg) && rawSugg.length > 0 ? rawSugg : undefined;

    if (
      item.masterFound !== false ||
      item.costPrice !== undefined ||
      !suggestionsEqual(item.masterSuggestions, nextSuggestions)
    ) {
      changed = true;
      return {
        ...item,
        masterFound: false,
        costPrice: undefined,
        difference: undefined,
        masterSuggestions: nextSuggestions,
      };
    }
    return item;
  });

  return { items: changed ? next : items, changed };
};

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
  const [lineItems, rawSetLineItems] = useState<LineItem[]>([]);
  const [invoiceGrandTotal, setInvoiceGrandTotal] = useState<number | null>(null);
  const [sourceImageUrl, setSourceImageUrl] = useState<string | null>(null);
  const [sourceImageUrls, setSourceImageUrls] = useState<string[]>([]);
  const [activeImageIndex, setActiveImageIndex] = useState<number>(0);
  const [promptNotes, setPromptNotes] = useState<string>('');
  const [uiStatus, setUiStatus] = useState<UiStatus>('idle');
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [auditNotice, setAuditNotice] = useState<string | null>(null);
  const [partnerVersion, setPartnerVersion] = useState<number>(0);

  // Bounded Undo/Redo history stack for grid edits (max 30 snapshots, coalesces rapid keystrokes)
  const MAX_UNDO_STEPS = 30;
  const undoStackRef = useRef<LineItem[][]>([]);
  const redoStackRef = useRef<LineItem[][]>([]);
  const lastUndoPushAtRef = useRef<number>(0);
  const [historyVersion, setHistoryVersion] = useState<number>(0);

  const clearUndoHistory = useCallback(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    lastUndoPushAtRef.current = 0;
    setHistoryVersion(v => v + 1);
  }, []);

  const setLineItems: React.Dispatch<React.SetStateAction<LineItem[]>> = useCallback((action) => {
    rawSetLineItems(prev => {
      const next = typeof action === 'function' ? action(prev) : action;
      if (next === prev) return prev;

      const now = Date.now();
      const lengthChanged = next.length !== prev.length;
      const shouldPush =
        undoStackRef.current.length === 0 ||
        lengthChanged ||
        now - lastUndoPushAtRef.current > 600;

      if (shouldPush) {
        undoStackRef.current.push(prev);
        if (undoStackRef.current.length > MAX_UNDO_STEPS) {
          undoStackRef.current.shift();
        }
      }
      lastUndoPushAtRef.current = now;
      redoStackRef.current = [];
      setHistoryVersion(v => v + 1);
      return next;
    });
  }, []);

  const undoLineItems = useCallback(() => {
    const previous = undoStackRef.current.pop();
    if (!previous) return;
    rawSetLineItems(curr => {
      redoStackRef.current.push(curr);
      return previous;
    });
    lastUndoPushAtRef.current = 0;
    setHistoryVersion(v => v + 1);
  }, []);

  const redoLineItems = useCallback(() => {
    const restored = redoStackRef.current.pop();
    if (!restored) return;
    rawSetLineItems(curr => {
      undoStackRef.current.push(curr);
      return restored;
    });
    lastUndoPushAtRef.current = 0;
    setHistoryVersion(v => v + 1);
  }, []);

  const canUndo = historyVersion >= 0 && undoStackRef.current.length > 0;
  const canRedo = historyVersion >= 0 && redoStackRef.current.length > 0;

  // Track if metadata was just loaded from history to avoid unnecessary initial sync
  const isLoadedRef = useRef<boolean>(false);
  const saveStatusRef = useRef<'idle' | 'saving' | 'saved'>('idle');
  const lastValidatedSigRef = useRef<string>('');
  const promptNotesRef = useRef<string>(promptNotes);
  const lastAutoFilledRuleRef = useRef<string>('');
  const pendingSaveFnRef = useRef<(() => Promise<void>) | null>(null);
  const pendingSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const updateSaveStatus = useCallback((next: 'idle' | 'saving' | 'saved') => {
    if (saveStatusRef.current !== next) {
      saveStatusRef.current = next;
      setSaveStatus(next);
    }
  }, []);

  useEffect(() => {
    promptNotesRef.current = promptNotes;
  }, [promptNotes]);

  useEffect(() => {
    const handlePartnersUpdated = () => setPartnerVersion(v => v + 1);
    window.addEventListener(PARTNERS_UPDATED_EVENT, handlePartnersUpdated);
    return () => window.removeEventListener(PARTNERS_UPDATED_EVENT, handlePartnersUpdated);
  }, []);

  const activePartner = useMemo<ActivePartnerInfo | null>(() => {
    const type: 'supplier' | 'customer' =
      metadata.billType === 'SalesBills' ? 'customer' : 'supplier';
    const code = metadata.billType === 'SalesBills' ? metadata.custId : metadata.suppId;
    if (!code) return null;
    const found = getPartnerByCode(code, type);
    if (!found) return null;
    return {
      code: found.code,
      name: found.name,
      type,
      aiPromptNotes: found.aiPromptNotes,
    };
  }, [metadata.billType, metadata.suppId, metadata.custId, partnerVersion]);

  // Auto-fill AI Prompt Notes from selected partner's saved rule when notes are empty
  useEffect(() => {
    if (!activePartner?.aiPromptNotes) return;
    const current = promptNotesRef.current.trim();
    if (!current || current === lastAutoFilledRuleRef.current) {
      setPromptNotes(activePartner.aiPromptNotes);
      lastAutoFilledRuleRef.current = activePartner.aiPromptNotes.trim();
    }
  }, [activePartner?.code, activePartner?.type, activePartner?.aiPromptNotes]);

  const savePartnerRule = useCallback(
    (notes: string) => {
      if (!activePartner) return;
      updatePartnerPromptNotes(activePartner.code, activePartner.type, notes);
      lastAutoFilledRuleRef.current = notes.trim();
    },
    [activePartner]
  );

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

  // Compute signatures of persisted fields ONLY (excludes UI-only masterFound, costPrice, difference, masterSuggestions)
  const metadataSignature = useMemo(
    () =>
      JSON.stringify([
        metadata.billType,
        metadata.suppId,
        metadata.custId,
        metadata.orderAgentId,
        metadata.salesAgentId,
        metadata.purInvOriginal,
        metadata.fDateSupp,
        metadata.fDate,
      ]),
    [
      metadata.billType,
      metadata.suppId,
      metadata.custId,
      metadata.orderAgentId,
      metadata.salesAgentId,
      metadata.purInvOriginal,
      metadata.fDateSupp,
      metadata.fDate,
    ]
  );

  const persistedItemsSignature = useMemo(
    () =>
      JSON.stringify(
        lineItems.map(item => [
          item.barcode,
          item.product_name,
          item.quantity,
          item.price,
        ])
      ),
    [lineItems]
  );

  const lastSyncedMetadataSigRef = useRef<string>(metadataSignature);

  // Auto-sync / auto-initiate invoice in database when user edits persisted metadata or line items
  useEffect(() => {
    if (isLoadedRef.current) {
      isLoadedRef.current = false;
      lastSyncedMetadataSigRef.current = metadataSignature;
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

    updateSaveStatus('saving');

    const executeSave = async () => {
      pendingSaveFnRef.current = null;
      if (pendingSaveTimerRef.current) {
        clearTimeout(pendingSaveTimerRef.current);
        pendingSaveTimerRef.current = null;
      }
      try {
        const partnerId = metadata.billType === 'SalesBills' ? metadata.custId : metadata.suppId;
        const agentId = metadata.billType === 'SalesBills' ? metadata.salesAgentId : metadata.orderAgentId;
        const formattedItems = lineItemsRef.current.map(item => ({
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
          lastSyncedMetadataSigRef.current = metadataSignature;
          setHistoryId(created.id);
          updateSaveStatus('saved');

          window.dispatchEvent(new CustomEvent(INVOICE_HISTORY_UPDATED_EVENT, {
            detail: { id: created.id, bill_type: metadata.billType }
          }));
        } else {
          // Update existing invoice
          const metadataChanged = metadataSignature !== lastSyncedMetadataSigRef.current;
          await api.updateHistoryItem(historyId, {
            bill_type: metadata.billType,
            partner_id: partnerId ? Number(partnerId) : null,
            agent_id: agentId ? Number(agentId) : null,
            invoice_number: metadata.purInvOriginal,
            invoice_date: metadata.fDateSupp,
            f_date: metadata.fDate,
            line_items: formattedItems,
          });

          lastSyncedMetadataSigRef.current = metadataSignature;
          updateSaveStatus('saved');

          // Only trigger a full Dashboard history list refetch when header metadata changed
          if (metadataChanged) {
            window.dispatchEvent(new CustomEvent(INVOICE_HISTORY_UPDATED_EVENT, {
              detail: { id: historyId, bill_type: metadata.billType }
            }));
          }
        }
      } catch (err) {
        console.error('Failed to auto-sync invoice changes:', err);
        updateSaveStatus('idle');
      }
    };

    pendingSaveFnRef.current = executeSave;
    const timer = setTimeout(executeSave, 1000);
    pendingSaveTimerRef.current = timer;

    return () => {
      clearTimeout(timer);
      if (pendingSaveTimerRef.current === timer) {
        pendingSaveTimerRef.current = null;
      }
    };
  }, [historyId, metadataSignature, persistedItemsSignature, updateSaveStatus]);

  const flushPendingSave = useCallback(async () => {
    if (pendingSaveFnRef.current) {
      await pendingSaveFnRef.current();
    }
  }, []);

  // Reset workspace to clean "Create New Invoice" view without touching the database
  const createNewInvoice = () => {
    const defaults = getDefaults();
    isLoadedRef.current = true;
    lastAutoFilledRuleRef.current = '';
    clearUndoHistory();
    setHistoryId(null);
    rawSetLineItems([]);
    setInvoiceGrandTotal(null);
    setSourceImageUrl(null);
    setSourceImageUrls([]);
    setActiveImageIndex(0);
    setPromptNotes('');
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
    setAuditNotice(null);
  };

  const handleFileUpload = async (
    files: File | File[],
    customNotes?: string,
    overrideOptions?: {
      billType?: 'OrderBills' | 'SalesBills';
      partnerId?: string;
      forceNew?: boolean;
    }
  ) => {
    const fileList = Array.isArray(files) ? files : [files];
    if (fileList.length === 0) return;

    const notesToSend = customNotes !== undefined ? customNotes : promptNotes;
    if (customNotes !== undefined) {
      setPromptNotes(customNotes);
    }

    const effectiveBillType = overrideOptions?.billType || metadata.billType;
    const effectivePartnerId =
      overrideOptions?.partnerId !== undefined
        ? overrideOptions.partnerId
        : (effectiveBillType === 'SalesBills' ? metadata.custId : metadata.suppId);
    const targetHistoryId = overrideOptions?.forceNew ? null : historyId;

    try {
      setUiStatus('extracting');
      setErrorMessage(null);

      // Create local object URLs for immediate preview of all pages
      const objectUrls = fileList.map(f => URL.createObjectURL(f));
      setSourceImageUrls(objectUrls);
      setActiveImageIndex(0);
      setSourceImageUrl(objectUrls[0]);

      const model = getSelectedAiModel();
      const autoVerify = getDefaults().autoVerifyGrandTotal !== false;
      const data = await api.extractInvoice(
        fileList,
        model,
        effectiveBillType,
        effectivePartnerId || undefined,
        targetHistoryId,
        notesToSend,
        autoVerify
      );

      const newHistoryId = data.historyId || data.id || null;

      // Extract items from Gemini response (supports both formats)
      const rawItems = data.items || data.lineItems || [];
      let formattedItems: LineItem[] = rawItems.map((item: any, idx: number) => ({
        id: item.id || `item-${Date.now()}-${idx}`,
        barcode: normalizeLocalBarcode(normalizeArabicNumerals(item.barcode || item.parcodunit || '')),
        product_name: String(item.product_name || item.name || ''),
        quantity: Number(normalizeArabicNumerals(item.quantity || item.qty || 1)) || 1,
        price: Number(normalizeArabicNumerals(item.price || 0)) || 0,
      }));

      // Fetch Master Prices & Fuzzy Suggestions for newly extracted barcodes
      try {
        const { barcodes, itemsToValidate } = buildValidationPayload(formattedItems);
        const validationResult =
          itemsToValidate.length > 0
            ? await api.validateProducts(barcodes, itemsToValidate)
            : {};
        formattedItems = applyValidationToItems(formattedItems, validationResult).items;
      } catch (err) {
        console.warn('Failed to validate prices against master data', err);
      }

      const extractedGrandTotal =
        data.invoiceGrandTotal !== null &&
        data.invoiceGrandTotal !== undefined &&
        !isNaN(Number(data.invoiceGrandTotal))
          ? Number(data.invoiceGrandTotal)
          : null;

      // Batch all hydrated state updates synchronously after awaits so auto-save skips this hydration render
      isLoadedRef.current = true;
      clearUndoHistory();
      lastValidatedSigRef.current = formattedItems
        .map(item => `${item.barcode?.trim() || ''}::${item.barcode?.trim() ? '' : (item.product_name?.trim() || '')}`)
        .join('|');
      setHistoryId(newHistoryId);
      setInvoiceGrandTotal(extractedGrandTotal);
      rawSetLineItems(formattedItems);
      if (typeof data.promptNotes === 'string' && data.promptNotes.trim() && !notesToSend.trim()) {
        setPromptNotes(data.promptNotes);
        lastAutoFilledRuleRef.current = data.promptNotes.trim();
      }

      const detectedCode = data.partnerId ? String(data.partnerId) : effectivePartnerId;

      // Populate metadata if returned by model or auto-detected locally from header
      setMetadata(prev => ({
        ...prev,
        billType: effectiveBillType,
        suppId: effectiveBillType === 'OrderBills' ? (detectedCode || prev.suppId) : (overrideOptions?.forceNew ? '' : prev.suppId),
        custId: effectiveBillType === 'SalesBills' ? (detectedCode || prev.custId) : (overrideOptions?.forceNew ? '' : prev.custId),
        purInvOriginal: data.invoiceNumber || (overrideOptions?.forceNew ? '' : prev.purInvOriginal),
        fDateSupp: data.invoiceDate || prev.fDateSupp,
        invoiceNumber: data.invoiceNumber || (overrideOptions?.forceNew ? '' : prev.invoiceNumber),
        invoiceDate: data.invoiceDate || prev.invoiceDate,
      }));

      updateSaveStatus('saved');

      // Surface concise intelligence feedback when auto-verification or learned aliases helped
      const notices: string[] = [];
      if (data.auditCorrection?.improved) {
        notices.push(
          `Auto-verified with ${data.auditCorrection.modelUsed} (diff reduced ${data.auditCorrection.beforeDiff} → ${data.auditCorrection.afterDiff})`
        );
      }
      if (Number(data.appliedAliasCount) > 0) {
        notices.push(
          `Auto-applied ${data.appliedAliasCount} learned barcode ${data.appliedAliasCount === 1 ? 'alias' : 'aliases'}`
        );
      }
      setAuditNotice(notices.length > 0 ? notices.join(' • ') : null);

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
      setUiStatus('loading');
      setErrorMessage(null);

      const data = await api.fetchHistoryDetail(id);

      const itemBillType = (data.bill_type === 'SalesBills' ? 'SalesBills' : 'OrderBills') as 'OrderBills' | 'SalesBills';
      setLastBillType(itemBillType);
      const partnerStr = data.partner_id !== null && data.partner_id !== undefined ? String(data.partner_id) : '';
      const agentStr = data.agent_id !== null && data.agent_id !== undefined ? String(data.agent_id) : '';

      const rawItems = data.items || data.lineItems || data.line_items || [];
      let loadedItems: LineItem[] = rawItems.map((item: any, idx: number) => ({
        id: item.id || `item-${idx}`,
        barcode: normalizeLocalBarcode(normalizeArabicNumerals(item.barcode || item.parcodunit || '')),
        product_name: item.product_name || '',
        quantity: Number(normalizeArabicNumerals(item.quantity)) || 1,
        price: Number(normalizeArabicNumerals(item.price)) || 0,
      }));

      try {
        const { barcodes, itemsToValidate } = buildValidationPayload(loadedItems);
        const validationResult =
          itemsToValidate.length > 0
            ? await api.validateProducts(barcodes, itemsToValidate)
            : {};
        loadedItems = applyValidationToItems(loadedItems, validationResult).items;
      } catch (err) {
        console.warn('Failed to validate history items against master data', err);
      }

      const savedGrandTotal =
        data.invoice_grand_total !== null &&
        data.invoice_grand_total !== undefined &&
        !isNaN(Number(data.invoice_grand_total))
          ? Number(data.invoice_grand_total)
          : null;

      // Batch all hydrated state updates synchronously after awaits so auto-save skips this hydration render
      isLoadedRef.current = true;
      clearUndoHistory();
      lastValidatedSigRef.current = loadedItems
        .map(item => `${item.barcode?.trim() || ''}::${item.barcode?.trim() ? '' : (item.product_name?.trim() || '')}`)
        .join('|');
      setHistoryId(data.id);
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
      setInvoiceGrandTotal(savedGrandTotal);
      rawSetLineItems(loadedItems);
      setPromptNotes(data.prompt_notes || '');
      lastAutoFilledRuleRef.current = '';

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
      updateSaveStatus('saved');
      setUiStatus('idle');
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.response?.data?.error || err.message || 'Failed to load history item');
      setUiStatus('error');
    }
  };

  const loadDemoData = () => {
    const defaults = getDefaults();
    clearUndoHistory();
    rawSetLineItems(SAMPLE_ITEMS.map((item, idx) => ({ ...item, id: `demo-${idx}` })));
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
    isLoadedRef.current = true;
    lastAutoFilledRuleRef.current = '';
    clearUndoHistory();
    rawSetLineItems([]);
    setInvoiceGrandTotal(null);
    setSourceImageUrl(null);
    setSourceImageUrls([]);
    setActiveImageIndex(0);
    setPromptNotes('');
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
      updateSaveStatus('saved');
      window.dispatchEvent(new CustomEvent(INVOICE_HISTORY_UPDATED_EVENT));

      setUiStatus('idle');
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.response?.data?.error || err.message || 'Failed to generate Excel file');
      setUiStatus('error');
    }
  };

  // Track latest lineItems in a ref so external events (e.g. master upload) always validate current rows
  const lineItemsRef = useRef<LineItem[]>(lineItems);
  useEffect(() => {
    lineItemsRef.current = lineItems;
  }, [lineItems]);

  const validateAllPrices = useCallback(async () => {
    try {
      const currentItems = lineItemsRef.current;
      const { barcodes, itemsToValidate } = buildValidationPayload(currentItems);
      const validationResult =
        itemsToValidate.length > 0
          ? await api.validateProducts(barcodes, itemsToValidate)
          : {};
      rawSetLineItems(prev => {
        const { items, changed } = applyValidationToItems(prev, validationResult);
        return changed ? items : prev;
      });
    } catch (err) {
      console.warn('Manual validation failed', err);
    }
  }, []);

  // Re-validate immediately whenever the user uploads an updated Master Inventory sheet
  useEffect(() => {
    const handleMasterUpdated = () => {
      if (lineItemsRef.current.length > 0) {
        validateAllPrices();
      }
    };
    window.addEventListener(api.MASTER_PRODUCTS_UPDATED_EVENT, handleMasterUpdated);
    return () => window.removeEventListener(api.MASTER_PRODUCTS_UPDATED_EVENT, handleMasterUpdated);
  }, [validateAllPrices]);

  // Auto-validate barcodes live whenever barcodes are edited or rows with missing barcodes change
  const validationSignature = useMemo(
    () =>
      lineItems
        .map(item => `${item.barcode?.trim() || ''}::${item.barcode?.trim() ? '' : (item.product_name?.trim() || '')}`)
        .join('|'),
    [lineItems]
  );
  useEffect(() => {
    if (lineItems.length === 0) return;
    if (validationSignature === lastValidatedSigRef.current) return;
    const timer = setTimeout(() => {
      lastValidatedSigRef.current = validationSignature;
      validateAllPrices();
    }, 350);
    return () => clearTimeout(timer);
  }, [validationSignature, validateAllPrices]);

  const handleReExtract = async (customNotes?: string) => {
    if (!historyId) return;

    const notesToSend = customNotes !== undefined ? customNotes : promptNotes;
    setPromptNotes(notesToSend);

    try {
      setUiStatus('extracting');
      setErrorMessage(null);

      const model = getSelectedAiModel();
      const autoVerify = getDefaults().autoVerifyGrandTotal !== false;
      const data = await api.reExtractInvoice(historyId, model, notesToSend, autoVerify);

      const rawItems = data.items || data.lineItems || [];
      let formattedItems: LineItem[] = rawItems.map((item: any, idx: number) => ({
        id: item.id || `item-${Date.now()}-${idx}`,
        barcode: normalizeLocalBarcode(normalizeArabicNumerals(item.barcode || item.parcodunit || '')),
        product_name: String(item.product_name || item.name || ''),
        quantity: Number(normalizeArabicNumerals(item.quantity || item.qty || 1)) || 1,
        price: Number(normalizeArabicNumerals(item.price || 0)) || 0,
      }));

      try {
        const { barcodes, itemsToValidate } = buildValidationPayload(formattedItems);
        const validationResult =
          itemsToValidate.length > 0
            ? await api.validateProducts(barcodes, itemsToValidate)
            : {};
        formattedItems = applyValidationToItems(formattedItems, validationResult).items;
      } catch (err) {
        console.warn('Failed to validate prices against master data after re-extract', err);
      }

      const extractedGrandTotal =
        data.invoiceGrandTotal !== null &&
        data.invoiceGrandTotal !== undefined &&
        !isNaN(Number(data.invoiceGrandTotal))
          ? Number(data.invoiceGrandTotal)
          : null;

      isLoadedRef.current = true;
      clearUndoHistory();
      lastValidatedSigRef.current = formattedItems
        .map(item => `${item.barcode?.trim() || ''}::${item.barcode?.trim() ? '' : (item.product_name?.trim() || '')}`)
        .join('|');
      setInvoiceGrandTotal(extractedGrandTotal);
      rawSetLineItems(formattedItems);

      setMetadata(prev => ({
        ...prev,
        purInvOriginal: data.invoiceNumber || prev.purInvOriginal,
        fDateSupp: data.invoiceDate || prev.fDateSupp,
        invoiceNumber: data.invoiceNumber || prev.invoiceNumber,
        invoiceDate: data.invoiceDate || prev.invoiceDate,
      }));

      updateSaveStatus('saved');
      window.dispatchEvent(new CustomEvent(INVOICE_HISTORY_UPDATED_EVENT));
      setUiStatus('idle');
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.response?.data?.error || err.message || 'Failed to re-extract invoice');
      setUiStatus('error');
    }
  };

  return {
    historyId,
    metadata,
    setMetadata,
    lineItems,
    setLineItems,
    canUndo,
    canRedo,
    undoLineItems,
    redoLineItems,
    flushPendingSave,
    invoiceGrandTotal,
    activePartner,
    savePartnerRule,
    sourceImageUrl: sourceImageUrls[activeImageIndex] || sourceImageUrl,
    sourceImageUrls,
    activeImageIndex,
    setActiveImageIndex,
    promptNotes,
    setPromptNotes,
    uiStatus,
    saveStatus,
    errorMessage,
    auditNotice,
    clearAuditNotice: () => setAuditNotice(null),
    handleFileUpload,
    handleReExtract,
    loadHistoryItem,
    loadDemoData,
    createNewInvoice,
    clearWorkspace,
    exportToExcel,
    setUiStatus,
    validateAllPrices,
  };
};
