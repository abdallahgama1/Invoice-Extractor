import React, { useState, useMemo, useEffect, useDeferredValue } from 'react';
import {
  Calendar,
  Trash2,
  FileSpreadsheet,
  Upload,
  ArrowRight,
  CheckCircle2,
  Building2,
  FileEdit,
  Sparkles,
  Plus,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { getPartners, PARTNERS_UPDATED_EVENT } from '@/services/partnerService';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export interface InvoiceRecord {
  id: number;
  invoice_number?: string;
  invoice_date?: string;
  bill_type?: string;
  partner_id?: number | string | null;
  store_id?: number;
  agent_id?: number | string | null;
  status?: string;
  created_at: string;
}

interface IncircleDashboardProps {
  onSelectInvoice: (id: number) => void;
  onDeleteInvoice?: (id: number) => void;
  onBulkDeleteInvoices?: (ids: number[]) => void;
  onRefreshHistory?: () => void;
  historyInvoices: InvoiceRecord[];
  onUploadClick?: () => void;
  onBatchUploadClick?: () => void;
  onCreateBlankClick?: () => void;
  batchRunningCount?: number;
  searchQuery?: string;
}

const DASHBOARD_PAGE_SIZE = 40;

export const IncircleDashboard: React.FC<IncircleDashboardProps> = React.memo(({
  onSelectInvoice,
  onDeleteInvoice,
  onBulkDeleteInvoices,
  historyInvoices = [],
  onUploadClick,
  onBatchUploadClick,
  onCreateBlankClick,
  batchRunningCount = 0,
  searchQuery = '',
}) => {
  const [filterType, setFilterType] = useState<'ALL' | 'OrderBills' | 'SalesBills'>('ALL');
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<Set<number>>(new Set());
  const [partnerVersion, setPartnerVersion] = useState(0);
  const [page, setPage] = useState(1);
  const deferredSearch = useDeferredValue(searchQuery);

  useEffect(() => {
    const onUpdated = () => setPartnerVersion(v => v + 1);
    window.addEventListener(PARTNERS_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(PARTNERS_UPDATED_EVENT, onUpdated);
  }, []);

  // Partner lookup map for resolving type+code -> company name
  const partnerMap = useMemo(() => {
    const map = new Map<string, string>();
    getPartners().forEach(p => map.set(`${p.type}-${p.code}`, p.name));
    return map;
  }, [partnerVersion]);

  // 1. Calculate Real Dynamic Statistics from history
  const totalInvoices = historyInvoices.length;
  const orderBillsCount = useMemo(() => {
    return historyInvoices.filter(i => (i.bill_type || 'OrderBills') === 'OrderBills').length;
  }, [historyInvoices]);

  const salesBillsCount = useMemo(() => {
    return historyInvoices.filter(i => i.bill_type === 'SalesBills').length;
  }, [historyInvoices]);

  // 2. Filter Real Invoice Records
  const filteredInvoices = useMemo(() => {
    return historyInvoices.filter(item => {
      // Type Filter
      if (filterType !== 'ALL') {
        const itemType = item.bill_type || 'OrderBills';
        if (itemType !== filterType) return false;
      }

      // Search query (deferred so header typing stays 60fps)
      const q = (deferredSearch || '').trim().toLowerCase();
      if (!q) return true;

      const num = (item.invoice_number || '').toLowerCase();
      const date = (item.invoice_date || '').toLowerCase();
      const pId = String(item.partner_id || '').toLowerCase();
      const expectedType = (item.bill_type || 'OrderBills') === 'OrderBills' ? 'supplier' : 'customer';
      const pName = (partnerMap.get(`${expectedType}-${pId}`) || '').toLowerCase();
      const type = (item.bill_type || 'orderbills').toLowerCase();

      return (
        num.includes(q) ||
        date.includes(q) ||
        pId.includes(q) ||
        pName.includes(q) ||
        type.includes(q)
      );
    });
  }, [historyInvoices, filterType, deferredSearch, partnerMap]);

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / DASHBOARD_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [filterType, deferredSearch]);

  const paginatedInvoices = useMemo(() => {
    const start = (safePage - 1) * DASHBOARD_PAGE_SIZE;
    return filteredInvoices.slice(start, start + DASHBOARD_PAGE_SIZE);
  }, [filteredInvoices, safePage]);

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedInvoiceIds(new Set(paginatedInvoices.map(inv => inv.id)));
    } else {
      setSelectedInvoiceIds(new Set());
    }
  };

  const handleSelectInvoiceCheckbox = (id: number, checked: boolean) => {
    setSelectedInvoiceIds(prev => {
      const newSet = new Set(prev);
      if (checked) newSet.add(id);
      else newSet.delete(id);
      return newSet;
    });
  };

  const handleDeleteSelected = () => {
    if (selectedInvoiceIds.size > 0 && onBulkDeleteInvoices) {
      onBulkDeleteInvoices(Array.from(selectedInvoiceIds));
      setSelectedInvoiceIds(new Set());
    }
  };

  return (
    <div className="space-y-4 w-full pb-12 animate-in fade-in duration-150">
      {/* 1. Clean Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-foreground tracking-tight">
              Extracted Invoices
            </h1>
            <Badge variant="secondary" className="font-mono text-xs">
              {totalInvoices} Invoices
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Review extracted invoices, manage ERP destination types, and export to Excel
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selectedInvoiceIds.size > 0 && onBulkDeleteInvoices && (
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDeleteSelected}
              className="gap-1.5 rounded-xl font-semibold text-xs shadow-xs animate-in fade-in zoom-in duration-200"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete {selectedInvoiceIds.size}</span>
            </Button>
          )}
          {onCreateBlankClick && (
            <Button
              variant="outline"
              size="sm"
              onClick={onCreateBlankClick}
              className="gap-1.5 rounded-xl font-semibold text-xs shadow-xs"
              title="Create a blank manual invoice without uploading a file"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Blank</span>
            </Button>
          )}
          {onBatchUploadClick && (
            <Button
              size="sm"
              onClick={onBatchUploadClick}
              className="gap-1.5 rounded-xl font-semibold text-xs shadow-xs"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Invoices</span>
              {batchRunningCount > 0 && (
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-mono">
                  {batchRunningCount}
                </Badge>
              )}
            </Button>
          )}
        </div>
      </div>

      {/* 2. Unified Directory Table Container with Integrated Toolbar */}
      <Card className="overflow-hidden border-border bg-card shadow-sm rounded-2xl">
        {/* Integrated Toolbar: Shadcn Tabs on Left + Search on Right */}
        <div className="p-3 sm:p-4 border-b border-border flex flex-col md:flex-row md:items-center justify-between gap-3 bg-muted/30">
          {/* Segmented Filter Tabs with live counts */}
          <Tabs
            value={filterType}
            onValueChange={(val) => setFilterType(val as any)}
            className="w-auto"
          >
            <TabsList className="bg-muted/60 p-1 rounded-xl">
              <TabsTrigger value="ALL" className="gap-1.5 text-xs">
                <span>All</span>
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-mono">
                  {totalInvoices}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="OrderBills" className="gap-1.5 text-xs">
                <span>OrderBills (Purchase)</span>
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-mono">
                  {orderBillsCount}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="SalesBills" className="gap-1.5 text-xs">
                <span>SalesBills (Sales)</span>
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-mono">
                  {salesBillsCount}
                </Badge>
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {/* Real Table Content */}
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-muted/20">
              <TableRow className="border-b border-border">
                <TableHead className="w-12 text-center p-0 align-middle">
                  <input
                    type="checkbox"
                    checked={paginatedInvoices.length > 0 && paginatedInvoices.every(inv => selectedInvoiceIds.has(inv.id))}
                    onChange={(e) => handleSelectAll(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-border text-primary focus:ring-primary accent-primary cursor-pointer translate-y-[2px]"
                    title="Select All on Page"
                  />
                </TableHead>
                <TableHead className="w-14 font-semibold text-xs">#</TableHead>
                <TableHead className="font-semibold text-xs">Invoice / Batch</TableHead>
                <TableHead className="font-semibold text-xs">Issue Date</TableHead>
                <TableHead className="font-semibold text-xs">ERP Target Type</TableHead>
                <TableHead className="font-semibold text-xs">Partner (Supplier / Customer)</TableHead>
                <TableHead className="font-semibold text-xs">Status</TableHead>
                <TableHead className="font-semibold text-xs text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-border">
              {filteredInvoices.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-16 text-center text-muted-foreground">
                    <div className="flex flex-col items-center justify-center gap-3">
                      <div className="h-12 w-12 rounded-2xl bg-muted flex items-center justify-center text-muted-foreground">
                        <FileSpreadsheet className="h-6 w-6" />
                      </div>
                      <span className="font-semibold text-foreground text-sm">
                        {totalInvoices === 0 ? 'No invoices in database' : 'No invoices match your filter'}
                      </span>
                      <p className="text-xs text-muted-foreground max-w-sm">
                        {totalInvoices === 0 
                          ? 'Upload an invoice image, PDF, or Excel spreadsheet to extract metadata and line items automatically.'
                          : 'Try changing your search term or filter selection above.'}
                      </p>
                      {onUploadClick && totalInvoices === 0 && (
                        <Button
                          size="sm"
                          onClick={onUploadClick}
                          className="mt-2 gap-2 rounded-xl"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Upload Invoice Document</span>
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                paginatedInvoices.map((inv, idx) => {
                  const globalIdx = (safePage - 1) * DASHBOARD_PAGE_SIZE + idx;
                  const actualBillType = (inv.bill_type === 'SalesBills' ? 'SalesBills' : 'OrderBills') as 'OrderBills' | 'SalesBills';
                  const isOrder = actualBillType === 'OrderBills';
                  const displayDate = inv.invoice_date || (inv.created_at ? inv.created_at.split(' ')[0] : '—');
                  const partnerCode = inv.partner_id !== null && inv.partner_id !== undefined && String(inv.partner_id).trim() !== '' ? String(inv.partner_id) : '';
                  const expectedType = isOrder ? 'supplier' : 'customer';
                  const partnerCompany = partnerCode ? partnerMap.get(`${expectedType}-${partnerCode}`) : null;
                  const invoiceTitle = inv.invoice_number ? `${partnerCompany || 'Unknown'}_${inv.invoice_number}` : `Batch #${inv.id}`;

                  return (
                    <TableRow key={inv.id} className={`transition-colors group ${selectedInvoiceIds.has(inv.id) ? 'bg-primary/5' : 'hover:bg-muted/40'}`}>
                      <TableCell className="text-center">
                        <input
                          type="checkbox"
                          checked={selectedInvoiceIds.has(inv.id)}
                          onChange={(e) => handleSelectInvoiceCheckbox(inv.id, e.target.checked)}
                          className="w-3.5 h-3.5 rounded border-border text-primary focus:ring-primary accent-primary cursor-pointer translate-y-[2px]"
                        />
                      </TableCell>
                      <TableCell className="text-muted-foreground font-mono text-xs">
                        {String(globalIdx + 1).padStart(2, '0')}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <button
                            type="button"
                            onClick={() => onSelectInvoice(inv.id)}
                            className="font-bold text-foreground text-left group-hover:text-primary transition-colors hover:underline cursor-pointer"
                          >
                            {invoiceTitle}
                          </button>
                          <span className="text-[11px] text-muted-foreground font-mono">
                            Record ID: #{inv.id}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground font-medium">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                          <span>{displayDate}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        {/* Static ERP Type Badge */}
                        <Badge
                          variant={isOrder ? 'info' : 'success'}
                          className="font-bold text-[11px]"
                        >
                          {isOrder ? 'OrderBills' : 'SalesBills'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {/* Real Partner (Zero Mock Data) */}
                        {partnerCode ? (
                          <div className="flex items-center gap-1.5">
                            <Badge variant="outline" className="font-mono font-bold text-xs shrink-0">
                              {partnerCode}
                            </Badge>
                            <span className="font-semibold text-foreground text-xs truncate max-w-[200px]" title={partnerCompany || `Code ${partnerCode}`}>
                              {partnerCompany || `Partner #${partnerCode}`}
                            </span>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground bg-muted/40 border border-border px-2 py-0.5 rounded-md">
                            <Building2 className="w-3 h-3 text-muted-foreground" />
                            <span>Unassigned</span>
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        {inv.status === 'generated' ? (
                          <Badge
                            variant="success"
                            className="gap-1 font-semibold text-[11px]"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Exported</span>
                          </Badge>
                        ) : inv.status === 'draft' ? (
                          <Badge
                            variant="outline"
                            className="gap-1 font-medium text-[11px] text-muted-foreground bg-muted/40"
                          >
                            <FileEdit className="w-3 h-3 text-amber-500" />
                            <span>Draft</span>
                          </Badge>
                        ) : (
                          <Badge
                            variant="info"
                            className="gap-1 font-semibold text-[11px]"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Extracted</span>
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => onSelectInvoice(inv.id)}
                            className="gap-1 rounded-xl text-xs font-semibold h-8"
                          >
                            <span>Open Invoice</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Button>
                          {onDeleteInvoice && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => onDeleteInvoice(inv.id)}
                              className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg"
                              title="Delete Record"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination Footer */}
        {filteredInvoices.length > DASHBOARD_PAGE_SIZE && (
          <div className="px-4 py-3 border-t border-border bg-muted/20 flex items-center justify-between text-xs">
            <span className="text-muted-foreground">
              Showing{' '}
              <strong className="text-foreground font-mono">
                {(safePage - 1) * DASHBOARD_PAGE_SIZE + 1}–{Math.min(safePage * DASHBOARD_PAGE_SIZE, filteredInvoices.length)}
              </strong>{' '}
              of <strong className="text-foreground font-mono">{filteredInvoices.length}</strong> invoices
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                disabled={safePage <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="h-7 px-2.5 rounded-lg text-xs gap-1"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </Button>
              <Badge variant="secondary" className="font-mono text-[11px] px-2.5 py-1">
                {safePage} / {totalPages}
              </Badge>
              <Button
                variant="outline"
                size="sm"
                disabled={safePage >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                className="h-7 px-2.5 rounded-lg text-xs gap-1"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
});
IncircleDashboard.displayName = 'IncircleDashboard';
