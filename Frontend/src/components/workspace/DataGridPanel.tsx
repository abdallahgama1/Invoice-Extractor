import React, { useState, useMemo, useCallback, useEffect, useRef, useDeferredValue } from 'react';
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import type { LineItem, ActivePartnerInfo } from '@/hooks/useWorkspace';
import {
  saveBarcodeAlias,
  deleteBarcodeAlias,
  fetchProductPriceHistory,
  type MasterSuggestion,
  type MasterSearchResult,
  type ProductPriceHistoryResponse,
} from '@/services/api';
import { getDefaults, DEFAULTS_UPDATED_EVENT } from '@/services/defaultsService';
import { normalizeArabic } from '@/services/partnerService';
import {
  Plus,
  Trash2,
  ReceiptText,
  Package,
  Layers,
  FileSpreadsheet,
  FileImage,
  UploadCloud,
  AlertTriangle,
  RefreshCw,
  Sparkles,
  MessageSquareText,
  Wand2,
  CheckCircle2,
  Search,
  Filter,
  TrendingUp,
  X,
  PanelRight,
  Undo2,
  Redo2,
  PackagePlus,
  History,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { ImagePanel } from '@/components/workspace/ImagePanel';
import { MasterSearchDialog } from '@/components/workspace/MasterSearchDialog';
import { QuickAddMasterDialog, type QuickAddMasterSeed } from '@/components/workspace/QuickAddMasterDialog';
import { normalizeArabicNumerals, normalizeLocalBarcode, formatMoney, formatUnitPrice } from '@/lib/utils';

const ROW_HEIGHT = 50;
const VIRTUAL_OVERSCAN = 10;

const getPriceVariancePct = (item: LineItem): number | null => {
  if (item.masterFound !== true) return null;
  const cost = Number(item.costPrice);
  const price = Number(item.price);
  if (!cost || cost <= 0 || !price || price <= 0) return null;
  return ((price - cost) / cost) * 100;
};

interface FixMenuState {
  index: number;
  item: LineItem;
  top: number;
  left: number;
}

interface PriceHistoryMenuState {
  barcode: string;
  productName: string;
  currentPrice: number;
  top: number;
  left: number;
  loading: boolean;
  data: ProductPriceHistoryResponse | null;
  error: string | null;
}

type EditableGridCol = 'barcode' | 'product_name' | 'quantity' | 'price';

interface LineItemRowProps {
  item: LineItem;
  index: number;
  visibleIdx: number;
  isSelected: boolean;
  disabled: boolean;
  priceVarianceThresholdPct: number;
  priceDecimals: number;
  onSelectRow: (index: number, checked: boolean) => void;
  onCellChange: (index: number, field: keyof LineItem, value: string) => void;
  onGridKeyDown: (e: React.KeyboardEvent<HTMLInputElement>, visibleIdx: number, col: EditableGridCol) => void;
  onDeleteRow: (index: number) => void;
  onOpenFixMenu: (index: number, item: LineItem, anchorEl: HTMLElement) => void;
  onOpenMasterSearch: (index: number, item: LineItem) => void;
  onOpenQuickAddMaster: (index: number, item: LineItem) => void;
  onOpenPriceHistory: (item: LineItem, anchorEl: HTMLElement) => void;
}

const LineItemRow = React.memo<LineItemRowProps>(({
  item,
  index,
  visibleIdx,
  isSelected,
  disabled,
  priceVarianceThresholdPct,
  priceDecimals,
  onSelectRow,
  onCellChange,
  onGridKeyDown,
  onDeleteRow,
  onOpenFixMenu,
  onOpenMasterSearch,
  onOpenQuickAddMaster,
  onOpenPriceHistory,
}) => {
  const [isEditingPrice, setIsEditingPrice] = useState(false);
  const [draftPrice, setDraftPrice] = useState('');
  const lineTotal = (Number(item.quantity) || 0) * (Number(item.price) || 0);
  const isNotFound = item.masterFound === false;
  const suggestions = item.masterSuggestions;
  const hasSuggestions = isNotFound && Array.isArray(suggestions) && suggestions.length > 0;

  const pctDiff = getPriceVariancePct(item);
  const minThreshold = priceVarianceThresholdPct <= 0 ? 0.01 : priceVarianceThresholdPct;
  const hasPriceAlert = pctDiff !== null && Math.abs(pctDiff) >= minThreshold;
  const isPriceIncrease = hasPriceAlert && (pctDiff as number) > 0;
  const isSevereIncrease = hasPriceAlert && (pctDiff as number) >= 15;
  const costVal = Number(item.costPrice) || 0;
  const priceDiffVal = (Number(item.price) || 0) - costVal;

  return (
    <TableRow
      style={{ height: `${ROW_HEIGHT}px` }}
      className={`group border-b border-border/50 ${
        isNotFound
          ? 'shadow-[inset_3px_0_0_0_rgba(244,63,94,0.85)] bg-rose-500/[0.045] hover:bg-rose-500/[0.085]'
          : isSelected
          ? 'bg-primary/[0.08] hover:bg-primary/[0.11]'
          : 'even:bg-foreground/[0.014] hover:bg-muted/50'
      }`}
    >
      <TableCell className="p-2 text-center">
        <input
          type="checkbox"
          checked={isSelected}
          onChange={(e) => onSelectRow(index, e.target.checked)}
          className="erp-checkbox"
        />
      </TableCell>
      <TableCell className={`p-2 text-center text-xs font-mono tabular-nums ${isNotFound ? 'text-rose-400/90 font-semibold' : 'text-muted-foreground/80'}`}>
        {String(index + 1).padStart(2, '0')}
      </TableCell>

      <TableCell className="p-2">
        <div className="flex items-center gap-1.5">
          <Input
            data-grid-row={visibleIdx}
            data-grid-col="barcode"
            value={item.barcode}
            onChange={(e) => onCellChange(index, 'barcode', e.target.value)}
            onKeyDown={(e) => onGridKeyDown(e, visibleIdx, 'barcode')}
            disabled={disabled}
            placeholder="Barcode..."
            className={`h-8 px-2 bg-transparent border-transparent hover:border-border/80 focus:bg-background focus:border-ring text-[13px] font-mono tabular-nums font-medium placeholder:text-muted-foreground/40 rounded-lg shadow-none ${
              isNotFound ? 'text-rose-500 dark:text-rose-400 font-semibold' : 'text-foreground'
            }`}
          />
          {isNotFound && (
            <span
              title="Barcode not found in Master Product Sheet"
              className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-rose-500/12 text-rose-500 dark:text-rose-400 border border-rose-500/25"
            >
              <AlertTriangle className="h-2.5 w-2.5" />
              Missing
            </span>
          )}
          {hasSuggestions ? (
            <button
              type="button"
              disabled={disabled}
              onClick={(e) => onOpenFixMenu(index, item, e.currentTarget)}
              title="Suggested close matches in Master Product Sheet"
              className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-400/60 cursor-pointer"
            >
              <Wand2 className="h-2.5 w-2.5" />
              Fix?
            </button>
          ) : isNotFound ? (
            <>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onOpenMasterSearch(index, item)}
                title="Search full Master Product Catalog"
                className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-primary/12 text-primary border border-primary/25 hover:bg-primary/20 focus:outline-none focus-visible:ring-1 focus-visible:ring-primary/50 cursor-pointer"
              >
                <Search className="h-2.5 w-2.5" />
                Search
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onOpenQuickAddMaster(index, item)}
                title="Register this new SKU directly in Master Catalog"
                className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 hover:bg-emerald-500/20 focus:outline-none focus-visible:ring-1 focus-visible:ring-emerald-400/50 cursor-pointer"
              >
                <PackagePlus className="h-2.5 w-2.5" />
                Add
              </button>
            </>
          ) : null}
        </div>
      </TableCell>

      <TableCell className="p-2">
        <Input
          data-grid-row={visibleIdx}
          data-grid-col="product_name"
          value={item.product_name}
          onChange={(e) => onCellChange(index, 'product_name', e.target.value)}
          onKeyDown={(e) => onGridKeyDown(e, visibleIdx, 'product_name')}
          disabled={disabled}
          dir="auto"
          placeholder="Item description..."
          className="h-8 px-2 bg-transparent border-transparent hover:border-border/80 focus:bg-background focus:border-ring text-[13px] font-medium text-foreground placeholder:text-muted-foreground/40 rounded-lg shadow-none"
        />
      </TableCell>

      <TableCell className="p-2">
        <Input
          data-grid-row={visibleIdx}
          data-grid-col="quantity"
          type="number"
          min="1"
          value={item.quantity}
          onChange={(e) => onCellChange(index, 'quantity', e.target.value)}
          onKeyDown={(e) => onGridKeyDown(e, visibleIdx, 'quantity')}
          disabled={disabled}
          className="h-8 px-2 text-right no-spinner bg-transparent border-transparent hover:border-border/80 focus:bg-background focus:border-ring text-[13px] font-mono tabular-nums font-medium text-foreground rounded-lg shadow-none"
        />
      </TableCell>

      <TableCell className="p-2">
        <div className="flex items-center justify-end gap-1">
          {hasPriceAlert ? (
            <button
              type="button"
              onClick={(e) => onOpenPriceHistory(item, e.currentTarget)}
              title={`Master Cost: ${formatMoney(costVal)} • Invoice: ${formatMoney(item.price)} (${priceDiffVal > 0 ? '+' : '-'}${formatMoney(Math.abs(priceDiffVal))} / ${(pctDiff as number) > 0 ? '+' : ''}${(pctDiff as number).toFixed(1)}%) — Click for SKU price history`}
              className={`shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums font-semibold border cursor-pointer hover:opacity-85 transition-opacity ${
                isSevereIncrease
                  ? 'bg-rose-500/15 text-rose-500 dark:text-rose-400 border-rose-500/30'
                  : isPriceIncrease
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
              }`}
            >
              {isPriceIncrease ? '▲' : '▼'} {isPriceIncrease ? '+' : ''}
              {Math.round(pctDiff as number)}%
            </button>
          ) : item.barcode?.trim() ? (
            <button
              type="button"
              onClick={(e) => onOpenPriceHistory(item, e.currentTarget)}
              title="View past prices for this SKU across saved invoices"
              className="opacity-0 group-hover:opacity-100 h-6 w-6 rounded-md inline-flex items-center justify-center text-muted-foreground/70 hover:text-primary hover:bg-primary/10 transition-all cursor-pointer shrink-0"
            >
              <History className="h-3 w-3" />
            </button>
          ) : null}
          <Input
            data-grid-row={visibleIdx}
            data-grid-col="price"
            type="text"
            inputMode="decimal"
            value={isEditingPrice ? draftPrice : formatUnitPrice(item.price, priceDecimals)}
            onFocus={(e) => {
              const raw = Number(item.price);
              setDraftPrice(!isNaN(raw) && raw !== 0 ? String(raw) : '');
              setIsEditingPrice(true);
              const input = e.currentTarget;
              requestAnimationFrame(() => input.select());
            }}
            onChange={(e) => {
              const rawVal = e.target.value;
              setDraftPrice(rawVal);
              onCellChange(index, 'price', rawVal);
            }}
            onBlur={() => setIsEditingPrice(false)}
            onKeyDown={(e) => onGridKeyDown(e, visibleIdx, 'price')}
            disabled={disabled}
            className="h-8 w-28 px-2 text-right no-spinner bg-transparent border-transparent hover:border-border/80 focus:bg-background focus:border-ring text-[13px] font-mono tabular-nums font-medium text-foreground rounded-lg shadow-none"
          />
        </div>
      </TableCell>

      <TableCell className="p-2 text-right pr-4 font-mono tabular-nums text-[13px] font-semibold align-middle text-foreground">
        {formatMoney(lineTotal)}
      </TableCell>

      <TableCell className="p-2 text-center">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onDeleteRow(index)}
          disabled={disabled}
          title="Delete line item"
          className="opacity-0 group-hover:opacity-100 h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </TableCell>
    </TableRow>
  );
});
LineItemRow.displayName = 'LineItemRow';

interface DataGridPanelProps {
  lineItems: LineItem[];
  setLineItems: React.Dispatch<React.SetStateAction<LineItem[]>>;
  uiStatus: string;
  billType?: 'OrderBills' | 'SalesBills';
  invoiceGrandTotal?: number | null;
  activePartner?: ActivePartnerInfo | null;
  onSavePartnerRule?: (notes: string) => void;
  sourceImageUrl?: string | null;
  sourceImageUrls?: string[];
  activeImageIndex?: number;
  onSelectImageIndex?: (index: number) => void;
  onFileUpload?: (files: File | File[]) => void;
  onExportClick?: () => void;
  promptNotes?: string;
  onReExtract?: (notes: string) => void;
  canReExtract?: boolean;
  onRevalidateMaster?: () => void;
  searchQuery?: string;
  onClearSearch?: () => void;
  isSplitView?: boolean;
  onToggleSplitView?: () => void;
  openDocModalSignal?: number;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  historyId?: number | null;
  onOpenInvoice?: (id: number) => void;
}

export const DataGridPanel: React.FC<DataGridPanelProps> = React.memo(({
  lineItems,
  setLineItems,
  uiStatus,
  billType = 'OrderBills',
  invoiceGrandTotal = null,
  activePartner = null,
  onSavePartnerRule,
  sourceImageUrl,
  sourceImageUrls = [],
  activeImageIndex = 0,
  onSelectImageIndex,
  onFileUpload,
  onExportClick,
  promptNotes = '',
  onReExtract,
  canReExtract = false,
  onRevalidateMaster,
  searchQuery = '',
  onClearSearch,
  isSplitView = false,
  onToggleSplitView,
  openDocModalSignal = 0,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  historyId = null,
  onOpenInvoice,
}) => {
  const disabled = uiStatus !== 'idle';
  const lineItemsRef = useRef<LineItem[]>(lineItems);
  useEffect(() => {
    lineItemsRef.current = lineItems;
  }, [lineItems]);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const rafScrollRef = useRef<number | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(600);

  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [gridFilter, setGridFilter] = useState<'all' | 'missing' | 'price-alerts'>('all');
  const [priceVarianceThresholdPct, setPriceVarianceThresholdPct] = useState<number>(
    () => getDefaults().priceVarianceThresholdPct ?? 5
  );
  const [openFixMenu, setOpenFixMenu] = useState<FixMenuState | null>(null);
  const fixMenuRef = useRef<HTMLDivElement>(null);

  const [priceHistoryMenu, setPriceHistoryMenu] = useState<PriceHistoryMenuState | null>(null);
  const priceHistoryRef = useRef<HTMLDivElement>(null);
  const priceHistoryReqRef = useRef(0);

  const [quickAddSeed, setQuickAddSeed] = useState<QuickAddMasterSeed | null>(null);
  const [quickAddToast, setQuickAddToast] = useState<string | null>(null);

  const [masterSearchTarget, setMasterSearchTarget] = useState<{
    index: number;
    initialQuery: string;
    rowLabel: string;
  } | null>(null);
  const [learnedToast, setLearnedToast] = useState<{
    aliasId: number;
    source: string;
    target: string;
    scope: string;
  } | null>(null);

  useEffect(() => {
    if (!quickAddToast) return;
    const t = setTimeout(() => setQuickAddToast(null), 4500);
    return () => clearTimeout(t);
  }, [quickAddToast]);

  // Global Ctrl+Z / Ctrl+Y shortcut for grid Undo/Redo (defers to native text undo while actively typing inside an input/textarea)
  useEffect(() => {
    if (!onUndo && !onRedo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return;

      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey && canUndo && onUndo) {
        e.preventDefault();
        onUndo();
      } else if (((key === 'y') || (key === 'z' && e.shiftKey)) && canRedo && onRedo) {
        e.preventDefault();
        onRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canUndo, canRedo, onUndo, onRedo]);

  useEffect(() => {
    if (!learnedToast) return;
    const t = setTimeout(() => setLearnedToast(null), 7000);
    return () => clearTimeout(t);
  }, [learnedToast]);

  useEffect(() => {
    const handleDefaultsUpdated = () => {
      setPriceVarianceThresholdPct(getDefaults().priceVarianceThresholdPct ?? 5);
    };
    window.addEventListener(DEFAULTS_UPDATED_EVENT, handleDefaultsUpdated);
    return () => window.removeEventListener(DEFAULTS_UPDATED_EVENT, handleDefaultsUpdated);
  }, []);

  // Measure scroll viewport for lightweight virtual row windowing
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const updateHeight = () => {
      if (el.clientHeight > 0) setViewportHeight(el.clientHeight);
    };
    updateHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateHeight);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, []);

  // Close the single lazy Fix? or Price History popover on outside click or Escape
  useEffect(() => {
    if (!openFixMenu && !priceHistoryMenu) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (openFixMenu && fixMenuRef.current && !fixMenuRef.current.contains(target)) {
        setOpenFixMenu(null);
      }
      if (priceHistoryMenu && priceHistoryRef.current && !priceHistoryRef.current.contains(target)) {
        setPriceHistoryMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenFixMenu(null);
        setPriceHistoryMenu(null);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openFixMenu, priceHistoryMenu]);

  const handleTableScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const nextTop = e.currentTarget.scrollTop;
    if (openFixMenu) setOpenFixMenu(null);
    if (priceHistoryMenu) setPriceHistoryMenu(null);
    if (rafScrollRef.current !== null) return;
    rafScrollRef.current = window.requestAnimationFrame(() => {
      rafScrollRef.current = null;
      setScrollTop(nextTop);
    });
  }, [openFixMenu, priceHistoryMenu]);

  const handleGridKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>, visibleIdx: number, col: EditableGridCol) => {
      let delta = 0;
      if (e.key === 'ArrowDown' || (e.key === 'Enter' && !e.shiftKey)) {
        delta = 1;
      } else if (e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey)) {
        delta = -1;
      } else {
        return;
      }
      e.preventDefault();
      const targetIdx = visibleIdx + delta;
      const container = scrollContainerRef.current;
      if (!container || targetIdx < 0) return;
      const targetInput = container.querySelector<HTMLInputElement>(
        `input[data-grid-row="${targetIdx}"][data-grid-col="${col}"]`
      );
      if (targetInput) {
        targetInput.focus();
        targetInput.select();
        targetInput.scrollIntoView({ block: 'nearest' });
      }
    },
    []
  );

  const handleCellChange = useCallback((index: number, field: keyof LineItem, value: string) => {
    setLineItems(prev => {
      const newItems = [...prev];
      const item = { ...newItems[index] };

      if (field === 'price' || field === 'quantity') {
        const normalized = normalizeArabicNumerals(value).replace(/,/g, '');
        const num = parseFloat(normalized);
        (item as any)[field] = isNaN(num) ? 0 : num;
      } else if (field === 'barcode') {
        (item as any)[field] = normalizeLocalBarcode(normalizeArabicNumerals(value));
      } else {
        (item as any)[field] = value;
      }

      newItems[index] = item;
      return newItems;
    });
  }, [setLineItems]);

  const handleApplySuggestion = useCallback((index: number, suggestion: MasterSuggestion) => {
    const oldBarcode = (lineItemsRef.current[index]?.barcode || '').trim();
    setOpenFixMenu(null);
    setLineItems(prev => {
      const newItems = [...prev];
      const current = newItems[index];
      if (!current) return prev;
      const cost = Number(suggestion.cost_price);
      newItems[index] = {
        ...current,
        barcode: suggestion.barcode,
        masterFound: true,
        costPrice: isNaN(cost) ? undefined : cost,
        difference: isNaN(cost) ? undefined : current.price - cost,
        masterSuggestions: undefined,
      };
      return newItems;
    });

    // Automatically learn recurring supplier barcode alias for future invoices
    const cleanTarget = (suggestion.barcode || '').trim();
    if (
      oldBarcode.length >= 2 &&
      cleanTarget &&
      oldBarcode.toUpperCase() !== cleanTarget.toUpperCase()
    ) {
      const partnerCode = activePartner?.code || '*';
      const scopeLabel = activePartner ? activePartner.name : 'Global';
      saveBarcodeAlias({
        partnerId: partnerCode,
        billType,
        sourceBarcode: oldBarcode,
        targetBarcode: cleanTarget,
      })
        .then((res) => {
          if (res?.alias?.id) {
            setLearnedToast({
              aliasId: res.alias.id,
              source: oldBarcode,
              target: cleanTarget,
              scope: scopeLabel,
            });
          }
        })
        .catch((err) => console.warn('Failed to save learned barcode alias:', err));
    }
  }, [setLineItems, activePartner, billType]);

  const handleUndoLearnedAlias = async () => {
    if (!learnedToast) return;
    const id = learnedToast.aliasId;
    setLearnedToast(null);
    try {
      await deleteBarcodeAlias(id);
    } catch (err) {
      console.warn('Failed to undo learned alias:', err);
    }
  };

  const handleOpenFixMenu = useCallback((index: number, item: LineItem, anchorEl: HTMLElement) => {
    const rect = anchorEl.getBoundingClientRect();
    const menuWidth = 320;
    const menuEstHeight = 250;
    const left = Math.min(rect.left, Math.max(8, window.innerWidth - menuWidth - 12));
    const openUp = rect.bottom + menuEstHeight > window.innerHeight - 12;
    const top = openUp ? Math.max(12, rect.top - menuEstHeight) : rect.bottom + 6;
    setOpenFixMenu(prev => (prev && prev.index === index ? null : { index, item, top, left }));
  }, []);

  const handleOpenMasterSearch = useCallback((index: number, item: LineItem) => {
    setOpenFixMenu(null);
    const initialQuery = (item.product_name || item.barcode || '').trim();
    const rowLabel = `Row #${index + 1}${item.barcode ? ` (${item.barcode})` : ''}`;
    setMasterSearchTarget({ index, initialQuery, rowLabel });
  }, []);

  const handleOpenQuickAddMaster = useCallback((index: number, item: LineItem) => {
    setOpenFixMenu(null);
    setQuickAddSeed({
      rowIndex: index,
      barcode: (item.barcode || '').trim(),
      productName: (item.product_name || '').trim(),
      price: Number(item.price) || 0,
    });
  }, []);

  const handleMasterProductAdded = useCallback(
    (product: { barcode: string; item_name: string; cost_price: number }, rowIndex: number) => {
      const addedUpper = product.barcode.toUpperCase();
      setLineItems(prev =>
        prev.map((row, idx) => {
          const rowCode = (row.barcode || '').trim().toUpperCase();
          if (idx === rowIndex || (rowCode && rowCode === addedUpper)) {
            return {
              ...row,
              barcode: idx === rowIndex ? product.barcode : row.barcode,
              masterFound: true,
              costPrice: product.cost_price,
              difference: row.price - product.cost_price,
              masterSuggestions: undefined,
            };
          }
          return row;
        })
      );
      setQuickAddToast(`Added ${product.barcode} to Master Catalog`);
    },
    [setLineItems]
  );

  const handleOpenPriceHistory = useCallback(
    (item: LineItem, anchorEl: HTMLElement) => {
      const code = (item.barcode || '').trim();
      if (!code) return;
      setOpenFixMenu(null);

      const rect = anchorEl.getBoundingClientRect();
      const menuWidth = 340;
      const menuEstHeight = 290;
      const left = Math.min(Math.max(12, rect.right - menuWidth), Math.max(12, window.innerWidth - menuWidth - 12));
      const openUp = rect.bottom + menuEstHeight > window.innerHeight - 12;
      const top = openUp ? Math.max(12, rect.top - menuEstHeight) : rect.bottom + 6;

      const reqId = ++priceHistoryReqRef.current;
      setPriceHistoryMenu({
        barcode: code,
        productName: item.product_name || '',
        currentPrice: Number(item.price) || 0,
        top,
        left,
        loading: true,
        data: null,
        error: null,
      });

      fetchProductPriceHistory(code, historyId, 6)
        .then((data) => {
          if (priceHistoryReqRef.current !== reqId) return;
          setPriceHistoryMenu(prev => (prev ? { ...prev, loading: false, data } : null));
        })
        .catch((err) => {
          if (priceHistoryReqRef.current !== reqId) return;
          setPriceHistoryMenu(prev =>
            prev ? { ...prev, loading: false, error: err?.message || 'Failed to load price history' } : null
          );
        });
    },
    [historyId]
  );

  const handleSelectMasterProduct = useCallback((product: MasterSearchResult) => {
    if (!masterSearchTarget) return;
    handleApplySuggestion(masterSearchTarget.index, {
      barcode: product.barcode,
      item_name: product.item_name,
      cost_price: product.cost_price,
      reason: 'Manual search',
    });
    setMasterSearchTarget(null);
  }, [masterSearchTarget, handleApplySuggestion]);

  const handleAddRow = useCallback(() => {
    const newItem: LineItem = {
      id: `manual-${Date.now()}`,
      barcode: '',
      product_name: '',
      quantity: 1,
      price: 0,
    };
    setLineItems(prev => [...prev, newItem]);
  }, [setLineItems]);

  const handleDeleteRow = useCallback((index: number) => {
    setLineItems(prev => prev.filter((_, idx) => idx !== index));
    setSelectedIndices(prev => {
      const newSet = new Set(prev);
      newSet.delete(index);
      return newSet;
    });
  }, [setLineItems]);

  const handleSelectRow = useCallback((index: number, checked: boolean) => {
    setSelectedIndices(prev => {
      const newSet = new Set(prev);
      if (checked) newSet.add(index);
      else newSet.delete(index);
      return newSet;
    });
  }, []);

  const handleDeleteSelected = () => {
    if (selectedIndices.size === 0) return;
    const indicesToDelete = Array.from(selectedIndices).sort((a, b) => b - a);
    setLineItems(prev => {
      const newItems = [...prev];
      indicesToDelete.forEach(idx => newItems.splice(idx, 1));
      return newItems;
    });
    setSelectedIndices(new Set());
  };

  const [showDocModal, setShowDocModal] = useState<boolean>(false);
  const [showReExtractModal, setShowReExtractModal] = useState<boolean>(false);
  const [draftNotes, setDraftNotes] = useState<string>(promptNotes);
  const [saveAsPartnerRule, setSaveAsPartnerRule] = useState<boolean>(false);
  const deferredSearch = useDeferredValue((searchQuery || '').trim());

  useEffect(() => {
    if (openDocModalSignal > 0) {
      setShowDocModal(true);
    }
  }, [openDocModalSignal]);

  const openReExtractModal = () => {
    setDraftNotes(promptNotes || '');
    setSaveAsPartnerRule(false);
    setShowReExtractModal(true);
  };

  const handleConfirmReExtract = () => {
    setShowReExtractModal(false);
    const trimmed = draftNotes.trim();
    if (saveAsPartnerRule && activePartner && onSavePartnerRule) {
      onSavePartnerRule(trimmed);
    }
    if (onReExtract) {
      onReExtract(trimmed);
    }
  };

  const images = sourceImageUrls && sourceImageUrls.length > 0
    ? sourceImageUrls
    : (sourceImageUrl ? [sourceImageUrl] : []);
  const hasImages = images.length > 0;

  // Uniform decimal places per invoice (2 normally; 3 or 4 when invoice has higher-precision prices)
  const priceDecimals = useMemo(() => {
    let maxDec = 2;
    for (const item of lineItems) {
      const n = Number(item.price);
      if (!Number.isFinite(n)) continue;
      const fixed = n.toFixed(4).replace(/0+$/, '');
      const dotIdx = fixed.indexOf('.');
      if (dotIdx !== -1) {
        const decLen = fixed.length - dotIdx - 1;
        if (decLen > maxDec) maxDec = decLen;
        if (maxDec === 4) break;
      }
    }
    return maxDec;
  }, [lineItems]);

  // Calculate totals, missing master items, and supplier price alerts
  const { totalQuantity, totalAmount, notFoundCount, priceAlertCount } = useMemo(() => {
    const minThreshold = priceVarianceThresholdPct <= 0 ? 0.01 : priceVarianceThresholdPct;
    return lineItems.reduce(
      (acc, item) => {
        const qty = Number(item.quantity) || 0;
        const price = Number(item.price) || 0;
        acc.totalQuantity += qty;
        acc.totalAmount += qty * price;
        if (item.masterFound === false) {
          acc.notFoundCount += 1;
        } else {
          const pct = getPriceVariancePct(item);
          if (pct !== null && Math.abs(pct) >= minThreshold) {
            acc.priceAlertCount += 1;
          }
        }
        return acc;
      },
      { totalQuantity: 0, totalAmount: 0, notFoundCount: 0, priceAlertCount: 0 }
    );
  }, [lineItems, priceVarianceThresholdPct]);

  // Auto-reset active filter when its matching rows drop to 0
  useEffect(() => {
    if (gridFilter === 'missing' && notFoundCount === 0) {
      setGridFilter('all');
    } else if (gridFilter === 'price-alerts' && priceAlertCount === 0) {
      setGridFilter('all');
    }
  }, [gridFilter, notFoundCount, priceAlertCount]);

  // Reset scroll to top when filter or search changes
  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
      setScrollTop(0);
    }
  }, [gridFilter, deferredSearch]);

  // Preserve original array indices when filtered or searched so edits/deletes/fixes target the exact underlying row
  const visibleRows = useMemo(() => {
    const minThreshold = priceVarianceThresholdPct <= 0 ? 0.01 : priceVarianceThresholdPct;
    const qRaw = deferredSearch.toLowerCase();
    const qNorm = qRaw ? normalizeArabic(deferredSearch) : '';

    return lineItems
      .map((item, originalIndex) => ({ item, originalIndex }))
      .filter(({ item }) => {
        if (gridFilter === 'missing' && item.masterFound !== false) return false;
        if (gridFilter === 'price-alerts') {
          const pct = getPriceVariancePct(item);
          if (pct === null || Math.abs(pct) < minThreshold) return false;
        }
        if (qRaw) {
          const barcode = String(item.barcode || '').toLowerCase();
          const nameRaw = String(item.product_name || '').toLowerCase();
          const nameNorm = normalizeArabic(item.product_name || '');
          if (!barcode.includes(qRaw) && !nameRaw.includes(qRaw) && !nameNorm.includes(qNorm)) {
            return false;
          }
        }
        return true;
      });
  }, [lineItems, gridFilter, priceVarianceThresholdPct, deferredSearch]);

  const isFiltered = gridFilter !== 'all' || deferredSearch.length > 0;
  const barcodeColClass = notFoundCount > 0 ? 'w-[255px] min-w-[235px]' : 'w-[175px] min-w-[165px]';

  // Virtual windowing slice (renders only ~30 rows instead of 260+ DOM rows)
  const useVirtual = visibleRows.length > 45;
  const startIdx = useVirtual
    ? Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - VIRTUAL_OVERSCAN)
    : 0;
  const endIdx = useVirtual
    ? Math.min(
        visibleRows.length,
        Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + VIRTUAL_OVERSCAN
      )
    : visibleRows.length;
  const renderedRows = useVirtual ? visibleRows.slice(startIdx, endIdx) : visibleRows;
  const topSpacerHeight = useVirtual ? startIdx * ROW_HEIGHT : 0;
  const bottomSpacerHeight = useVirtual ? (visibleRows.length - endIdx) * ROW_HEIGHT : 0;

  const handleSelectAllVisible = (checked: boolean) => {
    if (checked) {
      setSelectedIndices(new Set(visibleRows.map(r => r.originalIndex)));
    } else {
      setSelectedIndices(new Set());
    }
  };

  return (
    <Card className="flex flex-col h-full bg-card border-border/80 rounded-2xl overflow-hidden shadow-xs flex-1 min-h-[360px]">
      {/* Re-balanced Header Bar: Context & Filters on Left, Clear Action Hierarchy on Right */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-border/70 bg-card shrink-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="h-7 w-7 rounded-lg bg-primary/12 text-primary flex items-center justify-center">
            <FileSpreadsheet className="h-3.5 w-3.5" />
          </div>
          <h3 className="text-sm font-bold text-foreground tracking-tight">Line Items</h3>
          <Badge variant="secondary" className="text-[11px] font-mono tabular-nums font-semibold px-2 py-0.5">
            {isFiltered ? `${visibleRows.length} / ${lineItems.length}` : lineItems.length}
          </Badge>

          {notFoundCount > 0 && (
            <div className="inline-flex items-center gap-1 ml-1">
              <button
                type="button"
                onClick={() => setGridFilter(prev => prev === 'missing' ? 'all' : 'missing')}
                title={`Click to ${gridFilter === 'missing' ? 'show all rows' : 'filter to Missing items only'}`}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                  gridFilter === 'missing'
                    ? 'bg-rose-600 text-white border-rose-700'
                    : 'bg-rose-500/12 text-rose-500 dark:text-rose-400 border-rose-500/25 hover:bg-rose-500/20'
                }`}
              >
                {gridFilter === 'missing' ? (
                  <Filter className="h-3 w-3" />
                ) : (
                  <AlertTriangle className="h-3 w-3" />
                )}
                <span>{notFoundCount} Not Found</span>
                {gridFilter === 'missing' && <X className="h-3 w-3 ml-0.5" />}
              </button>
              {onRevalidateMaster && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={onRevalidateMaster}
                  disabled={disabled}
                  title="Re-check all barcodes against Master Sheet"
                  className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground"
                >
                  <RefreshCw className="h-3 w-3" />
                </Button>
              )}
            </div>
          )}

          {priceAlertCount > 0 && (
            <button
              type="button"
              onClick={() => setGridFilter(prev => prev === 'price-alerts' ? 'all' : 'price-alerts')}
              title={`Click to ${gridFilter === 'price-alerts' ? 'show all rows' : `filter to ${priceAlertCount} items differing by ≥ ${priceVarianceThresholdPct}% from Master Cost`}`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                gridFilter === 'price-alerts'
                  ? 'bg-amber-600 text-white border-amber-700'
                  : 'bg-amber-500/12 text-amber-600 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/20'
              }`}
            >
              <TrendingUp className="h-3 w-3" />
              <span>{priceAlertCount} Price {priceAlertCount === 1 ? 'Alert' : 'Alerts'}</span>
              {gridFilter === 'price-alerts' && <X className="h-3 w-3 ml-0.5" />}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-end">
          {(onUndo || onRedo) && (
            <div className="inline-flex items-center gap-0.5 bg-muted/40 border border-border/70 rounded-xl p-0.5">
              <Button
                variant="ghost"
                size="icon"
                onClick={onUndo}
                disabled={disabled || !canUndo}
                title="Undo last line-item edit (Ctrl+Z)"
                className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground disabled:opacity-30"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={onRedo}
                disabled={disabled || !canRedo}
                title="Redo edit (Ctrl+Y)"
                className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground disabled:opacity-30"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}

          {selectedIndices.size > 0 && (
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDeleteSelected}
              disabled={disabled}
              className="gap-1.5 h-8 text-xs font-semibold rounded-xl"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete {selectedIndices.size}
            </Button>
          )}

          {hasImages && onToggleSplitView && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onToggleSplitView}
              className={`hidden lg:inline-flex gap-1.5 h-8 text-xs font-medium rounded-xl ${
                isSplitView
                  ? 'bg-primary/15 text-primary hover:bg-primary/20 border border-primary/30'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              title={isSplitView ? 'Hide side-by-side source viewer' : 'Show source document side-by-side while editing'}
            >
              <PanelRight className="h-3.5 w-3.5" />
              <span>Split</span>
            </Button>
          )}

          {hasImages && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowDocModal(true)}
              className="gap-1.5 h-8 text-xs font-medium text-muted-foreground hover:text-foreground rounded-xl"
              title="Open original uploaded invoice document in fullscreen modal"
            >
              <FileImage className="h-3.5 w-3.5 text-primary" />
              <span>Source</span>
              <span className="text-[10px] font-mono bg-muted px-1.5 py-0.5 rounded">
                {images.length}p
              </span>
            </Button>
          )}

          {canReExtract && onReExtract && (
            <Button
              variant="ghost"
              size="sm"
              onClick={openReExtractModal}
              disabled={disabled}
              className="gap-1.5 h-8 text-xs font-medium text-muted-foreground hover:text-foreground rounded-xl"
              title="Re-extract this document with custom AI prompt notes"
            >
              <RefreshCw className="h-3.5 w-3.5 text-primary" />
              <span>Re-extract</span>
              {promptNotes.trim().length > 0 && (
                <span className="h-1.5 w-1.5 rounded-full bg-primary" title="Custom notes attached" />
              )}
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={handleAddRow}
            disabled={disabled}
            className="gap-1.5 h-8 text-xs font-medium rounded-xl border-border/80"
          >
            <Plus className="h-3.5 w-3.5 text-muted-foreground" />
            Add Row
          </Button>

          {onExportClick && (
            <Button
              size="sm"
              onClick={onExportClick}
              disabled={disabled || lineItems.length === 0}
              className="gap-1.5 h-8 px-3.5 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </Button>
          )}
        </div>
      </div>

      {/* Active Filter / Search Banner */}
      {isFiltered && (
        <div className="px-5 py-2 bg-muted/40 border-b border-border flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 text-foreground font-medium">
            {deferredSearch ? (
              <Search className="h-3.5 w-3.5 text-primary" />
            ) : (
              <Filter className="h-3.5 w-3.5 text-primary" />
            )}
            <span>
              {deferredSearch && gridFilter === 'all'
                ? `Showing ${visibleRows.length} of ${lineItems.length} rows matching "${deferredSearch}"`
                : gridFilter === 'missing'
                ? `Filtering to ${visibleRows.length} Missing items${deferredSearch ? ` matching "${deferredSearch}"` : ' not found in Master Catalog'}`
                : `Filtering to ${visibleRows.length} items with ≥ ±${priceVarianceThresholdPct}% variance${deferredSearch ? ` matching "${deferredSearch}"` : ' vs Master Cost'}`}
            </span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setGridFilter('all');
              if (onClearSearch) onClearSearch();
            }}
            className="h-6 px-2 text-xs font-semibold text-primary hover:bg-primary/10 rounded-lg gap-1"
          >
            <X className="h-3 w-3" />
            Show All {lineItems.length} Rows
          </Button>
        </div>
      )}

      {/* Virtualized Table Scroll Container */}
      <div
        ref={scrollContainerRef}
        onScroll={handleTableScroll}
        className="flex-1 overflow-auto bg-card relative"
      >
        <table className="w-full min-w-[760px] caption-bottom text-sm">
          <TableHeader className="bg-card sticky top-0 z-10 border-b border-border shadow-[0_1px_0_0_hsl(var(--border))]">
            <TableRow className="border-b-0 hover:bg-transparent bg-muted/30">
              <TableHead className="w-[40px] text-center p-0 align-middle">
                <input
                  type="checkbox"
                  checked={visibleRows.length > 0 && visibleRows.every(r => selectedIndices.has(r.originalIndex))}
                  onChange={(e) => handleSelectAllVisible(e.target.checked)}
                  className="erp-checkbox"
                  title="Select All"
                />
              </TableHead>
              <TableHead className="w-[46px] text-center text-[11px] font-bold text-muted-foreground uppercase tracking-wider">#</TableHead>
              <TableHead className={`${barcodeColClass} pl-4 whitespace-nowrap text-[11px] font-bold text-muted-foreground uppercase tracking-wider`}>Barcode / SKU</TableHead>
              <TableHead className="min-w-[180px] pl-4 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Product Description</TableHead>
              <TableHead className="w-[82px] text-right pr-4 whitespace-nowrap text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Qty</TableHead>
              <TableHead className="w-[155px] text-right pr-4 whitespace-nowrap text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Price</TableHead>
              <TableHead className="w-[118px] text-right pr-4 whitespace-nowrap text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Total</TableHead>
              <TableHead className="w-[44px]"></TableHead>
            </TableRow>
          </TableHeader>

          <TableBody className="divide-y divide-border">
            {lineItems.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="h-56 text-center">
                  <div className="flex flex-col items-center justify-center gap-2.5 text-muted-foreground">
                    <div className="h-12 w-12 rounded-2xl bg-muted border border-border flex items-center justify-center text-muted-foreground">
                      <FileSpreadsheet className="h-6 w-6" />
                    </div>
                    <p className="text-sm font-semibold text-foreground">No line items yet</p>
                    <p className="text-xs text-muted-foreground max-w-sm">
                      Upload an invoice image, PDF, or Excel spreadsheet to extract items automatically with Gemini AI, or click &quot;Add Row&quot; to enter items manually.
                    </p>
                    <div className="flex items-center gap-2 mt-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => document.getElementById('main-file-input')?.click()}
                        className="gap-1.5 h-8 text-xs rounded-xl"
                      >
                        <UploadCloud className="h-3.5 w-3.5 text-primary" />
                        Upload Document
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleAddRow}
                        className="gap-1.5 h-8 text-xs rounded-xl"
                      >
                        <Plus className="h-3.5 w-3.5 text-muted-foreground" />
                        Add Row
                      </Button>
                    </div>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              <>
                {topSpacerHeight > 0 && (
                  <tr aria-hidden="true" className="border-0">
                    <td colSpan={8} style={{ height: `${topSpacerHeight}px`, padding: 0, border: 0 }} />
                  </tr>
                )}
                {renderedRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="h-40 text-center">
                      <div className="flex flex-col items-center justify-center gap-1.5 text-muted-foreground">
                        <Search className="h-5 w-5 text-muted-foreground/60" />
                        <p className="text-xs font-semibold text-foreground">No matching line items</p>
                        <p className="text-[11px] text-muted-foreground">
                          Try a different barcode or product name, or clear the active filter.
                        </p>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  renderedRows.map(({ item, originalIndex }, sliceIdx) => (
                    <LineItemRow
                      key={item.id || originalIndex}
                      item={item}
                      index={originalIndex}
                      visibleIdx={startIdx + sliceIdx}
                      isSelected={selectedIndices.has(originalIndex)}
                      disabled={disabled}
                      priceVarianceThresholdPct={priceVarianceThresholdPct}
                      priceDecimals={priceDecimals}
                      onSelectRow={handleSelectRow}
                      onCellChange={handleCellChange}
                      onGridKeyDown={handleGridKeyDown}
                      onDeleteRow={handleDeleteRow}
                      onOpenFixMenu={handleOpenFixMenu}
                      onOpenMasterSearch={handleOpenMasterSearch}
                      onOpenQuickAddMaster={handleOpenQuickAddMaster}
                      onOpenPriceHistory={handleOpenPriceHistory}
                    />
                  ))
                )}
                {bottomSpacerHeight > 0 && (
                  <tr aria-hidden="true" className="border-0">
                    <td colSpan={8} style={{ height: `${bottomSpacerHeight}px`, padding: 0, border: 0 }} />
                  </tr>
                )}
              </>
            )}
          </TableBody>
        </table>
      </div>

      {/* Footer Metrics Summary */}
      <div className="bg-muted/25 border-t border-border/70 px-5 py-3 shrink-0 flex flex-col sm:flex-row justify-between items-center gap-3">
        <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          Extraction Summary
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap justify-end">
          {/* Item Count */}
          <div className="flex items-center gap-2 bg-background/70 px-3 py-1.5 rounded-xl border border-border/70">
            <Layers className="h-3.5 w-3.5 text-primary" />
            <span className="text-xs text-muted-foreground">Lines:</span>
            <span className="text-xs font-mono tabular-nums font-bold text-foreground">{lineItems.length.toLocaleString()}</span>
          </div>

          {/* Total Quantity */}
          <div className="flex items-center gap-2 bg-background/70 px-3 py-1.5 rounded-xl border border-border/70">
            <Package className="h-3.5 w-3.5 text-primary" />
            <span className="text-xs text-muted-foreground">Qty:</span>
            <span className="text-xs font-mono tabular-nums font-bold text-foreground">{totalQuantity.toLocaleString()}</span>
          </div>

          {/* Grand Total */}
          <Badge variant="success" className="px-3.5 py-1.5 text-xs font-bold gap-1.5 rounded-xl">
            <ReceiptText className="h-3.5 w-3.5" />
            <span>Total:</span>
            <span className="text-[13px] font-mono tabular-nums font-extrabold tracking-tight">
              {formatMoney(totalAmount)}
            </span>
          </Badge>

          {/* Grand Total Audit vs Printed Invoice Footer */}
          {invoiceGrandTotal !== null && invoiceGrandTotal > 0 && (() => {
            const diff = totalAmount - invoiceGrandTotal;
            const isMatch = Math.abs(diff) <= 1.0;
            return isMatch ? (
              <Badge
                variant="outline"
                title={`Extracted line totals match the printed invoice total (${formatMoney(invoiceGrandTotal)})`}
                className="px-2.5 py-1.5 text-[11px] font-semibold gap-1.5 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 font-mono tabular-nums"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Matches Invoice ({formatMoney(invoiceGrandTotal)})</span>
              </Badge>
            ) : (
              <Badge
                variant="outline"
                title={`Printed invoice footer total is ${formatMoney(invoiceGrandTotal)} — difference of ${diff > 0 ? '+' : '-'}${formatMoney(Math.abs(diff))} (check for missed rows, discounts, or tax)`}
                className="px-2.5 py-1.5 text-[11px] font-semibold gap-1.5 rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-300 border-amber-500/30 font-mono tabular-nums"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>
                  Invoice: {formatMoney(invoiceGrandTotal)} (Diff: {diff > 0 ? '+' : '-'}{formatMoney(Math.abs(diff))})
                </span>
              </Badge>
            );
          })()}
        </div>
      </div>

      {/* Single Lazy-Mounted Fix? Suggestion Popover (replaces 100+ mounted Radix dropdown instances) */}
      {openFixMenu && (
        <div
          ref={fixMenuRef}
          style={{ top: `${openFixMenu.top}px`, left: `${openFixMenu.left}px` }}
          className="fixed z-50 w-80 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl"
        >
          <div className="px-2.5 py-1.5 text-[11px] font-bold text-primary flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              Did you mean? (Click to apply)
            </span>
            <button
              type="button"
              onClick={() => setOpenFixMenu(null)}
              className="text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="-mx-1 my-1 h-px bg-border" />
          <div className="space-y-0.5">
            {(openFixMenu.item.masterSuggestions || []).map((sugg) => (
              <button
                key={sugg.barcode}
                type="button"
                onClick={() => handleApplySuggestion(openFixMenu.index, sugg)}
                className="w-full flex flex-col items-start gap-1 py-2 px-2.5 rounded-lg text-left hover:bg-accent hover:text-accent-foreground cursor-pointer"
              >
                <div className="flex items-center justify-between w-full gap-2">
                  <span className="font-mono font-semibold text-xs text-foreground">
                    {sugg.barcode}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                      {sugg.reason}
                    </span>
                    {sugg.cost_price > 0 && (
                      <span className="font-mono tabular-nums text-[10px] text-muted-foreground">
                        {formatMoney(sugg.cost_price)}
                      </span>
                    )}
                  </div>
                </div>
                <span
                  dir="auto"
                  className="text-[11px] text-muted-foreground line-clamp-1 w-full text-left"
                >
                  {sugg.item_name || 'Unnamed item'}
                </span>
              </button>
            ))}
          </div>
          <div className="-mx-1 my-1 h-px bg-border" />
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => handleOpenMasterSearch(openFixMenu.index, openFixMenu.item)}
              className="w-full flex items-center gap-2 py-2 px-2.5 rounded-lg text-xs text-primary font-semibold hover:bg-accent cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Search all Master Products...</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenQuickAddMaster(openFixMenu.index, openFixMenu.item)}
              className="w-full flex items-center gap-2 py-2 px-2.5 rounded-lg text-xs text-emerald-600 dark:text-emerald-400 font-semibold hover:bg-accent cursor-pointer"
            >
              <PackagePlus className="h-3.5 w-3.5" />
              <span>Add new SKU to Master Catalog...</span>
            </button>
          </div>
        </div>
      )}

      {/* Single Lazy-Mounted SKU Price History Popover */}
      {priceHistoryMenu && (
        <div
          ref={priceHistoryRef}
          style={{ top: `${priceHistoryMenu.top}px`, left: `${priceHistoryMenu.left}px` }}
          className="fixed z-50 w-[340px] rounded-xl border border-border bg-popover p-2 text-popover-foreground shadow-xl"
        >
          <div className="px-2 py-1.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-foreground">
                <History className="h-3.5 w-3.5 text-primary shrink-0" />
                <span>SKU Price History</span>
                <span className="font-mono text-muted-foreground font-medium truncate">
                  {priceHistoryMenu.barcode}
                </span>
              </div>
              {priceHistoryMenu.productName && (
                <p className="text-[10px] text-muted-foreground truncate mt-0.5" dir="auto">
                  {priceHistoryMenu.productName}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setPriceHistoryMenu(null)}
              className="text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="-mx-2 my-1 h-px bg-border" />

          {priceHistoryMenu.loading ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <span>Loading invoice archive...</span>
            </div>
          ) : priceHistoryMenu.error ? (
            <div className="py-4 px-2 text-xs text-destructive text-center">
              {priceHistoryMenu.error}
            </div>
          ) : (
            <div className="space-y-2 pt-1">
              {/* Mini Summary Row */}
              <div className="grid grid-cols-3 gap-1.5 px-1">
                <div className="rounded-lg bg-muted/45 px-2 py-1.5 text-center">
                  <div className="text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">Current</div>
                  <div className="text-xs font-mono font-bold text-foreground">
                    {formatUnitPrice(priceHistoryMenu.currentPrice, priceDecimals)}
                  </div>
                </div>
                <div className="rounded-lg bg-muted/45 px-2 py-1.5 text-center">
                  <div className="text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">Master Cost</div>
                  <div className="text-xs font-mono font-bold text-foreground">
                    {priceHistoryMenu.data?.masterCost !== null && priceHistoryMenu.data?.masterCost !== undefined
                      ? formatMoney(priceHistoryMenu.data.masterCost)
                      : '—'}
                  </div>
                </div>
                <div className="rounded-lg bg-muted/45 px-2 py-1.5 text-center">
                  <div className="text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">Last Paid</div>
                  <div className="text-xs font-mono font-bold text-foreground">
                    {priceHistoryMenu.data?.summary.lastPrice !== null && priceHistoryMenu.data?.summary.lastPrice !== undefined
                      ? formatUnitPrice(priceHistoryMenu.data.summary.lastPrice, priceDecimals)
                      : '—'}
                  </div>
                </div>
              </div>

              {/* Historical Entries List */}
              {!priceHistoryMenu.data || priceHistoryMenu.data.entries.length === 0 ? (
                <div className="py-4 px-2 text-center text-[11px] text-muted-foreground">
                  No previous invoices found for this barcode in your archive.
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto divide-y divide-border/60 rounded-lg border border-border/70">
                  {priceHistoryMenu.data.entries.map((entry) => {
                    const delta = entry.price > 0
                      ? ((priceHistoryMenu.currentPrice - entry.price) / entry.price) * 100
                      : 0;
                    const showDelta = entry.price > 0 && Math.abs(delta) >= 0.5;
                    return (
                      <div
                        key={`${entry.invoiceId}-${entry.price}`}
                        className="px-2.5 py-2 flex items-center justify-between gap-2 text-[11px] hover:bg-muted/35 transition-colors"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${entry.billType === 'SalesBills' ? 'bg-emerald-500' : 'bg-primary'}`} />
                            <span className="font-semibold text-foreground truncate" dir="auto">
                              {entry.partnerName}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] font-mono text-muted-foreground mt-0.5">
                            <span>{entry.invoiceDate || '—'}</span>
                            <span>•</span>
                            <span>Qty {entry.quantity}</span>
                            {onOpenInvoice && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPriceHistoryMenu(null);
                                  onOpenInvoice(entry.invoiceId);
                                }}
                                title={`Open invoice #${entry.invoiceId}`}
                                className="inline-flex items-center gap-0.5 text-primary hover:underline cursor-pointer ml-0.5"
                              >
                                <span>#{entry.invoiceId}</span>
                                <ExternalLink className="h-2.5 w-2.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="font-mono font-bold text-foreground">
                            {formatUnitPrice(entry.price, priceDecimals)}
                          </div>
                          {showDelta && (
                            <div className={`text-[9px] font-mono font-semibold ${delta > 0 ? 'text-amber-500' : 'text-emerald-500'}`}>
                              now {delta > 0 ? '+' : ''}{delta.toFixed(1)}%
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {priceHistoryMenu.data && priceHistoryMenu.data.summary.count > 1 && (
                <div className="flex items-center justify-between px-1.5 pt-0.5 text-[10px] font-mono text-muted-foreground">
                  <span>Min: {formatMoney(priceHistoryMenu.data.summary.minPrice)}</span>
                  <span>Avg: {formatMoney(priceHistoryMenu.data.summary.avgPrice)}</span>
                  <span>Max: {formatMoney(priceHistoryMenu.data.summary.maxPrice)}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Lightbox Modal for Source Document Preview (Shadcn Dialog) */}
      <Dialog open={showDocModal && hasImages} onOpenChange={setShowDocModal}>
        <DialogContent className="max-w-4xl h-[85vh] max-h-[900px] p-0 overflow-hidden flex flex-col rounded-2xl border-border bg-card">
          <div className="px-5 py-3 border-b border-border flex items-center justify-between bg-muted/30">
            <div className="flex items-center gap-2">
              <FileImage className="h-4 w-4 text-primary" />
              <DialogTitle className="text-xs font-bold text-foreground">Source Document Viewer</DialogTitle>
              <Badge variant="secondary" className="text-[10px] font-mono py-0">
                {images.length} {images.length === 1 ? 'Page' : 'Pages'}
              </Badge>
            </div>
          </div>
          <DialogDescription className="sr-only">Original document preview</DialogDescription>
          <div className="flex-1 overflow-hidden p-2">
            <ImagePanel
              sourceImageUrl={sourceImageUrl || null}
              sourceImageUrls={sourceImageUrls}
              activeImageIndex={activeImageIndex}
              onSelectImageIndex={onSelectImageIndex}
              uiStatus={uiStatus}
              onFileSelect={onFileUpload}
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* Re-extract with AI Prompt Notes Dialog */}
      <Dialog open={showReExtractModal} onOpenChange={setShowReExtractModal}>
        <DialogContent className="max-w-lg p-0 overflow-hidden flex flex-col rounded-2xl border-border bg-card">
          <div className="px-5 py-4 border-b border-border bg-muted/30 flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <MessageSquareText className="h-4 w-4" />
            </div>
            <div>
              <DialogTitle className="text-sm font-bold text-foreground">
                Re-extract with AI Prompt Notes
              </DialogTitle>
              <DialogDescription className="text-[11px] text-muted-foreground">
                Add instructions to guide the AI on the already-uploaded file(s)
              </DialogDescription>
            </div>
          </div>

          <div className="p-5 space-y-3">
            <textarea
              value={draftNotes}
              onChange={(e) => setDraftNotes(e.target.value)}
              rows={4}
              autoFocus
              dir="auto"
              placeholder="e.g. There are two barcode columns — use the 13-digit EAN barcode column, NOT the internal code column. Ignore bonus items with 0 total."
              className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-ring/40 resize-y min-h-[96px]"
            />
            {activePartner && onSavePartnerRule && (
              <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-muted/40 border border-border/60 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={saveAsPartnerRule}
                  onChange={(e) => setSaveAsPartnerRule(e.target.checked)}
                  className="erp-checkbox"
                />
                <span className="text-xs text-foreground">
                  Save as default AI rule for{' '}
                  <strong className="font-bold text-primary" dir="auto">
                    {activePartner.name}
                  </strong>{' '}
                  <span className="text-muted-foreground font-mono">({activePartner.code})</span>
                </span>
              </label>
            )}
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Your note is sent with highest priority alongside the saved source file(s) using your currently selected AI model.
            </p>
          </div>

          <div className="px-5 py-3.5 border-t border-border bg-muted/20 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowReExtractModal(false)}
              className="h-8 text-xs rounded-xl"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleConfirmReExtract}
              disabled={disabled}
              className="h-8 text-xs font-semibold rounded-xl gap-1.5"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Re-extract with AI
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Non-intrusive Learned Barcode Alias Toast with 1-Click Undo */}
      {learnedToast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-card border border-primary/30 shadow-xl">
          <Sparkles className="h-4 w-4 text-primary shrink-0" />
          <div className="text-xs text-foreground">
            <span className="font-semibold">Learned alias</span>{' '}
            <span className="font-mono text-muted-foreground">{learnedToast.source}</span>
            <span className="mx-1.5 text-muted-foreground">→</span>
            <span className="font-mono font-semibold text-foreground">{learnedToast.target}</span>
            <span className="ml-1.5 text-[11px] text-muted-foreground" dir="auto">
              ({learnedToast.scope})
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleUndoLearnedAlias}
            className="h-6 px-2 text-[11px] font-semibold rounded-lg"
          >
            Undo
          </Button>
          <button
            type="button"
            onClick={() => setLearnedToast(null)}
            className="text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Quick-Add Master Product Confirmation Toast */}
      {quickAddToast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-card border border-emerald-500/35 shadow-xl text-xs font-semibold text-foreground">
          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
          <span>{quickAddToast}</span>
          <button
            type="button"
            onClick={() => setQuickAddToast(null)}
            className="text-muted-foreground hover:text-foreground cursor-pointer ml-1"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Quick-Add New SKU to Master Catalog Dialog */}
      <QuickAddMasterDialog
        seed={quickAddSeed}
        onClose={() => setQuickAddSeed(null)}
        onAdded={handleMasterProductAdded}
      />

      {/* Full Master Product Catalog Search Picker */}
      <MasterSearchDialog
        open={masterSearchTarget !== null}
        onOpenChange={(open) => {
          if (!open) setMasterSearchTarget(null);
        }}
        initialQuery={masterSearchTarget?.initialQuery || ''}
        rowLabel={masterSearchTarget?.rowLabel}
        onSelectProduct={handleSelectMasterProduct}
      />
    </Card>
  );
});
DataGridPanel.displayName = 'DataGridPanel';
