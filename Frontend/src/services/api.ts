import axios from 'axios';

const api = axios.create({
  baseURL: 'http://localhost:11440/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

export interface MasterSuggestion {
  barcode: string;
  item_name: string;
  cost_price: number;
  reason: string;
}

export interface MasterSearchResult {
  barcode: string;
  item_name: string;
  category: string;
  cost_price: number;
  selling_price: number;
}

export interface BarcodeAliasRecord {
  id: number;
  partnerId: string;
  partnerName: string;
  billType: 'OrderBills' | 'SalesBills';
  sourceBarcode: string;
  targetBarcode: string;
  masterItemName: string;
  masterCostPrice: number;
  usageCount: number;
  updatedAt?: string;
}

export interface ProductHistoryEntry {
  invoiceId: number;
  invoiceNumber: string;
  invoiceDate: string;
  billType: 'OrderBills' | 'SalesBills';
  partnerCode: string;
  partnerName: string;
  quantity: number;
  price: number;
}

export interface ProductPriceHistoryResponse {
  barcode: string;
  masterCost: number | null;
  masterItemName: string;
  summary: {
    count: number;
    minPrice: number | null;
    maxPrice: number | null;
    avgPrice: number | null;
    lastPrice: number | null;
  };
  entries: ProductHistoryEntry[];
}

export interface BackupSnapshot {
  filename: string;
  sizeBytes: number;
  createdAt: string;
  kind: 'auto' | 'manual';
}

export interface BackupsInfoResponse {
  dbSizeBytes: number;
  maxRetained: number;
  backups: BackupSnapshot[];
}

export const extractInvoice = async (
  files: File | File[], 
  model?: string, 
  billType?: string,
  partnerId?: string | number,
  historyId?: number | null,
  promptNotes?: string,
  autoVerifyGrandTotal?: boolean
) => {
  const fileList = Array.isArray(files) ? files : [files];
  const formData = new FormData();
  
  fileList.forEach(file => {
    formData.append('invoices', file);
  });

  if (model) {
    formData.append('model', model);
  }

  if (billType) {
    formData.append('billType', billType);
  }

  if (partnerId) {
    formData.append('partnerId', String(partnerId));
  }

  if (historyId) {
    formData.append('historyId', String(historyId));
  }

  if (promptNotes && promptNotes.trim()) {
    formData.append('promptNotes', promptNotes.trim());
  }

  if (autoVerifyGrandTotal !== undefined) {
    formData.append('autoVerifyGrandTotal', String(autoVerifyGrandTotal));
  }
  
  try {
    const response = await api.post('/extract-invoice', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  } catch (error: any) {
    if (error.response && error.response.data && error.response.data.error) {
      throw new Error(error.response.data.error);
    }
    throw error;
  }
};

export const reExtractInvoice = async (
  historyId: number,
  model?: string,
  promptNotes?: string,
  autoVerifyGrandTotal?: boolean
) => {
  try {
    const response = await api.post(`/re-extract/${historyId}`, {
      model: model || undefined,
      promptNotes: promptNotes ?? '',
      autoVerifyGrandTotal: autoVerifyGrandTotal !== undefined ? autoVerifyGrandTotal : true,
    });
    return response.data;
  } catch (error: any) {
    if (error.response && error.response.data && error.response.data.error) {
      throw new Error(error.response.data.error);
    }
    throw error;
  }
};

export const createHistoryItem = async (data?: {
  bill_type?: string;
  partner_id?: number | string | null;
  agent_id?: number | string | null;
  store_id?: number;
  invoice_number?: string;
  invoice_date?: string;
  f_date?: string;
  status?: string;
  line_items?: any[];
}) => {
  const response = await api.post('/history', data || {});
  return response.data;
};

export const updateHistoryItem = async (id: number, data: {
  bill_type?: string;
  partner_id?: number | string | null;
  agent_id?: number | string | null;
  store_id?: number;
  invoice_number?: string;
  invoice_date?: string;
  f_date?: string;
  status?: string;
  line_items?: any;
  prompt_notes?: string;
  invoice_grand_total?: number | null;
}) => {
  const response = await api.patch(`/history/${id}`, data);
  return response.data;
};

export const generateExcel = async (historyId: number | null, targetType: string, invoiceData: any) => {
  const response = await api.post('/generate-excel', {
    historyId: historyId || null,
    targetType: targetType || 'OrderBills',
    invoiceData,
  }, {
    responseType: 'blob'
  });
  
  return response.data;
};

export const exportBulkInvoices = async (ids: number[]) => {
  const response = await api.post(
    '/export-bulk',
    { ids },
    { responseType: 'blob' }
  );
  return response.data;
};

export const fetchHistoryList = async () => {
  const response = await api.get('/history');
  return response.data;
};

export const fetchHistoryDetail = async (id: number) => {
  const response = await api.get(`/history/${id}`);
  return response.data;
};

export const deleteHistoryItem = async (id: number) => {
  const response = await api.delete(`/history/${id}`);
  return response.data;
};

export const MASTER_PRODUCTS_UPDATED_EVENT = 'invoice_extractor_master_products_updated';

export const getMasterProductStats = async () => {
  const response = await api.get('/products/stats');
  return response.data;
};

export const uploadMasterFile = async (file: File) => {
  const formData = new FormData();
  formData.append('file', file);
  const response = await api.post('/products/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MASTER_PRODUCTS_UPDATED_EVENT, { detail: response.data }));
  }
  return response.data;
};

export const validateProducts = async (
  barcodes: string[],
  items?: Array<{ barcode: string; product_name?: string }>
) => {
  const response = await api.post('/products/validate', { barcodes, items });
  return response.data;
};

export const searchMasterProducts = async (
  query: string,
  limit = 25
): Promise<MasterSearchResult[]> => {
  const response = await api.get('/products/search', {
    params: { q: query, limit },
  });
  return response.data || [];
};

export const addMasterProduct = async (payload: {
  barcode: string;
  item_name: string;
  cost_price: number;
  selling_price?: number;
  category?: string;
  sub_category?: string;
  packing_unit?: string;
}) => {
  const response = await api.post('/products/add', payload);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MASTER_PRODUCTS_UPDATED_EVENT, { detail: response.data }));
  }
  return response.data;
};

export const fetchProductPriceHistory = async (
  barcode: string,
  excludeInvoiceId?: number | null,
  limit = 6
): Promise<ProductPriceHistoryResponse> => {
  const response = await api.get(`/products/${encodeURIComponent(barcode)}/history`, {
    params: {
      excludeInvoiceId: excludeInvoiceId || undefined,
      limit,
    },
  });
  return response.data;
};

// Database Backups API
export const fetchBackups = async (): Promise<BackupsInfoResponse> => {
  const response = await api.get('/backups');
  return response.data;
};

export const createManualBackup = async (): Promise<BackupsInfoResponse & { backup: BackupSnapshot }> => {
  const response = await api.post('/backups/create');
  return response.data;
};

export const deleteBackupSnapshot = async (filename: string): Promise<BackupsInfoResponse> => {
  const response = await api.delete(`/backups/${encodeURIComponent(filename)}`);
  return response.data;
};

export const getBackupDownloadUrl = (filename: string) =>
  `http://localhost:11440/api/backups/${encodeURIComponent(filename)}/download`;

// Partners SQLite API
export const fetchPartners = async (type?: string) => {
  const response = await api.get('/partners', {
    params: type ? { type } : undefined,
  });
  return response.data;
};

export const upsertPartnerApi = async (partner: any) => {
  const response = await api.post('/partners', partner);
  return response.data;
};

export const updatePartnerRuleApi = async (
  type: string,
  code: string,
  aiPromptNotes: string
) => {
  const response = await api.patch(
    `/partners/${encodeURIComponent(type)}/${encodeURIComponent(code)}/rule`,
    { aiPromptNotes }
  );
  return response.data;
};

export const deletePartnerApi = async (type: string, code: string) => {
  const response = await api.delete(
    `/partners/${encodeURIComponent(type)}/${encodeURIComponent(code)}`
  );
  return response.data;
};

export const bulkDeletePartnersApi = async (
  items: Array<{ code: string; type: string }>
) => {
  const response = await api.post('/partners/bulk-delete', { items });
  return response.data;
};

export const resetPartnersApi = async () => {
  const response = await api.post('/partners/reset');
  return response.data;
};

export const migrateLocalPartnersApi = async (partners: any[]) => {
  const response = await api.post('/partners/migrate-local', { partners });
  return response.data;
};

// Learned Barcode Aliases SQLite API
export const fetchBarcodeAliases = async (partnerId?: string): Promise<BarcodeAliasRecord[]> => {
  const response = await api.get('/aliases', {
    params: partnerId ? { partnerId } : undefined,
  });
  return response.data || [];
};

export const saveBarcodeAlias = async (payload: {
  partnerId?: string;
  billType?: 'OrderBills' | 'SalesBills';
  sourceBarcode: string;
  targetBarcode: string;
}) => {
  const response = await api.post('/aliases', payload);
  return response.data;
};

export const deleteBarcodeAlias = async (id: number) => {
  const response = await api.delete(`/aliases/${id}`);
  return response.data;
};

export default api;
