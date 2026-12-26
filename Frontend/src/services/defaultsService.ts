import type { BillType } from './billTypeService';

export interface InvoiceDefaults {
  orderAgentId: string;
  salesAgentId: string;
  storeId: string;
  defaultBillType: BillType;
  priceVarianceThresholdPct: number;
  autoVerifyGrandTotal: boolean;
}

const DEFAULTS_STORAGE_KEY = 'invoice_extractor_defaults_v1';
export const DEFAULTS_UPDATED_EVENT = 'invoice_extractor_defaults_updated';

const FACTORY_DEFAULTS: InvoiceDefaults = {
  orderAgentId: '302',
  salesAgentId: '302',
  storeId: '1',
  defaultBillType: 'OrderBills',
  priceVarianceThresholdPct: 5,
  autoVerifyGrandTotal: true,
};

export const getDefaults = (): InvoiceDefaults => {
  try {
    const saved = localStorage.getItem(DEFAULTS_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      return { ...FACTORY_DEFAULTS, ...parsed };
    }
  } catch (e) {
    console.error('Failed to read defaults from localStorage:', e);
  }
  return { ...FACTORY_DEFAULTS };
};

export const saveDefaults = (defaults: InvoiceDefaults): void => {
  try {
    localStorage.setItem(DEFAULTS_STORAGE_KEY, JSON.stringify(defaults));
    window.dispatchEvent(new CustomEvent(DEFAULTS_UPDATED_EVENT, { detail: defaults }));
  } catch (e) {
    console.error('Failed to save defaults to localStorage:', e);
  }
};

export const resetDefaults = (): InvoiceDefaults => {
  const defaults = { ...FACTORY_DEFAULTS };
  saveDefaults(defaults);
  return defaults;
};

/**
 * Check if a metadata field value is just the default (not user-entered data).
 */
export const isDefaultAgentId = (value: string): boolean => {
  const defaults = getDefaults();
  return value === defaults.orderAgentId || value === defaults.salesAgentId || value === '';
};
