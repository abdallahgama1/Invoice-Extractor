export type BillType = 'OrderBills' | 'SalesBills';

const BILL_TYPE_STORAGE_KEY = 'invoice_extractor_last_bill_type';
export const BILL_TYPE_CHANGED_EVENT = 'invoice_extractor_bill_type_changed';

/**
 * Get the last selected/saved invoice bill type from localStorage.
 * Defaults to 'OrderBills' if none is stored.
 */
export const getLastBillType = (): BillType => {
  try {
    const saved = localStorage.getItem(BILL_TYPE_STORAGE_KEY);
    if (saved === 'SalesBills' || saved === 'OrderBills') {
      return saved;
    }
  } catch (e) {
    console.error('Failed to read last bill type from localStorage:', e);
  }
  return 'OrderBills';
};

/**
 * Save the last selected invoice bill type to localStorage
 * and broadcast a custom event so all active views and components sync immediately.
 */
export const setLastBillType = (type: BillType): void => {
  try {
    localStorage.setItem(BILL_TYPE_STORAGE_KEY, type);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(BILL_TYPE_CHANGED_EVENT, { detail: type }));
    }
  } catch (e) {
    console.error('Failed to save last bill type to localStorage:', e);
  }
};

/**
 * Get human-readable label for a bill type.
 */
export const getBillTypeLabel = (type: BillType): string => {
  return type === 'SalesBills' ? 'SalesBills (Sales)' : 'OrderBills (Purchase)';
};
