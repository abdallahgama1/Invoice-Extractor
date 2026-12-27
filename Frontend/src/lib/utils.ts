import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const MONEY_FORMATTER = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const PRICE_FORMATTERS: Record<number, Intl.NumberFormat> = {
  2: new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  3: new Intl.NumberFormat('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 }),
  4: new Intl.NumberFormat('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 }),
};

export function formatMoney(value: number | string | null | undefined): string {
  const num = Number(value);
  if (isNaN(num)) return '0.00';
  return MONEY_FORMATTER.format(num);
}

export function formatUnitPrice(value: number | string | null | undefined, decimals = 2): string {
  const num = Number(value);
  if (isNaN(num)) return (0).toFixed(Math.min(4, Math.max(2, decimals)));
  const d = Math.min(4, Math.max(2, decimals));
  return (PRICE_FORMATTERS[d] || PRICE_FORMATTERS[2]).format(num);
}

export function normalizeArabicNumerals(val: any): string {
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
}

/**
 * Normalizes local accessory barcodes that might be inverted due to Right-to-Left (RTL) Arabic layout.
 * Example: "bt-1-7" or "BT-1-7" -> "7-BT-1", "EL-18-6" -> "6-EL-18"
 */
export function normalizeLocalBarcode(code: string): string {
  if (!code || typeof code !== 'string') return code;
  const trimmed = code.trim();
  
  // Pattern <Letters>-<NumberA>-<NumberB> (e.g. "BT-1-7", "EL-18-6", "bt-1-7")
  const rtlLettersNumNum = trimmed.match(/^([A-Za-z]+)-(\d+)-(\d+)$/);
  if (rtlLettersNumNum) {
    const letters = rtlLettersNumNum[1].toUpperCase();
    const numA = rtlLettersNumNum[2];
    const numB = rtlLettersNumNum[3];
    return `${numB}-${letters}-${numA}`;
  }

  // Pattern <NumberA>-<NumberB>-<Letters> (e.g. "1-7-BT")
  const rtlNumNumLetters = trimmed.match(/^(\d+)-(\d+)-([A-Za-z]+)$/);
  if (rtlNumNumLetters) {
    const numA = rtlNumNumLetters[1];
    const numB = rtlNumNumLetters[2];
    const letters = rtlNumNumLetters[3].toUpperCase();
    return `${numB}-${letters}-${numA}`;
  }

  return trimmed;
}
