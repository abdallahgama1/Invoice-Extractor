import axios from 'axios';

const api = axios.create({
  baseURL: 'http://localhost:11440/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

export const extractInvoice = async (
  files: File | File[], 
  model?: string, 
  billType?: string,
  partnerId?: string | number,
  historyId?: number | null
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

export const uploadMasterFile = async (file: File) => {
  const formData = new FormData();
  formData.append('file', file);
  const response = await api.post('/products/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  });
  return response.data;
};

export const validateProducts = async (barcodes: string[]) => {
  const response = await api.post('/products/validate', { barcodes });
  return response.data;
};

export default api;
