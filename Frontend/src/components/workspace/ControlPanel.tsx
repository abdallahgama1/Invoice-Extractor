import React, { useState, useEffect } from 'react';
import {
  Settings2,
  Building2,
  Layers,
  Calendar,
  Hash,
  Trash2,
  UserCheck,
  Check,
  Loader2,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PartnerCombobox } from '@/components/workspace/PartnerCombobox';
import { DatePicker } from '@/components/ui/date-picker';
import type { Metadata } from '@/hooks/useWorkspace';
import { getPartners, PARTNERS_UPDATED_EVENT } from '@/services/partnerService';

const COLLAPSE_STORAGE_KEY = 'incircle_control_panel_collapsed';

interface ControlPanelProps {
  metadata: Metadata;
  setMetadata: React.Dispatch<React.SetStateAction<Metadata>>;
  uiStatus: string;
  saveStatus?: 'idle' | 'saving' | 'saved';
  onBackToDashboard?: () => void;
  historyId?: number | null;
  onClearWorkspace?: () => void;
  hasLineItems?: boolean;
  prevInvoiceId?: number | null;
  nextInvoiceId?: number | null;
  queuePositionLabel?: string | null;
  onNavigateInvoice?: (id: number) => void;
}

export const ControlPanel: React.FC<ControlPanelProps> = React.memo(({
  metadata,
  setMetadata,
  uiStatus,
  saveStatus = 'idle',
  onBackToDashboard,
  historyId,
  onClearWorkspace,
  hasLineItems = false,
  prevInvoiceId = null,
  nextInvoiceId = null,
  queuePositionLabel = null,
  onNavigateInvoice,
}) => {
  const disabled = uiStatus !== 'idle';
  const isOrderBill = metadata.billType === 'OrderBills';
  const [, setPartnerTick] = useState(0);
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(COLLAPSE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const onUpdated = () => setPartnerTick(t => t + 1);
    window.addEventListener(PARTNERS_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(PARTNERS_UPDATED_EVENT, onUpdated);
  }, []);

  const toggleCollapsed = () => {
    setIsCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSE_STORAGE_KEY, String(next));
      } catch {}
      return next;
    });
  };

  const partnerCode = isOrderBill ? metadata.suppId : metadata.custId;
  const expectedType = isOrderBill ? 'supplier' : 'customer';
  const partner = getPartners().find(p => p.code === partnerCode && p.type === expectedType);
  const partnerName = partner ? partner.name : 'Unknown';
  const displayTitle = metadata.purInvOriginal
    ? `${partnerName}_${metadata.purInvOriginal}`
    : (historyId ? 'Draft Invoice' : 'Create New Invoice');

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setMetadata(prev => ({ ...prev, [name]: value }));
  };

  const handlePartnerChange = (field: keyof Metadata, code: string) => {
    setMetadata(prev => ({ ...prev, [field]: code }));
  };

  return (
    <Card className={`px-4 border-border/80 bg-card shadow-xs shrink-0 w-full rounded-2xl transition-all ${isCollapsed ? 'py-2.5' : 'py-3.5'}`}>
      {/* Slim Banner Header: Back Nav, Invoice Title, Quiet Record/Store Meta, Collapse Toggle & Save Indicator */}
      <div className={`flex flex-wrap items-center justify-between gap-2.5 ${isCollapsed ? '' : 'pb-3 mb-3 border-b border-border/70'}`}>
        <div className="flex items-center gap-2.5 min-w-0">
          {onBackToDashboard && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onBackToDashboard}
              className="h-7 px-2 rounded-lg text-xs font-semibold gap-1 text-muted-foreground hover:text-foreground shrink-0"
              title="Back to Extracted Invoices"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Invoices</span>
            </Button>
          )}
          {onNavigateInvoice && (prevInvoiceId !== null || nextInvoiceId !== null) && (
            <div className="inline-flex items-center gap-0.5 bg-muted/45 border border-border/70 rounded-lg px-0.5 py-0.5 shrink-0">
              <Button
                variant="ghost"
                size="icon"
                disabled={disabled || prevInvoiceId === null}
                onClick={() => prevInvoiceId !== null && onNavigateInvoice(prevInvoiceId)}
                className="h-6 w-6 rounded-md text-muted-foreground hover:text-foreground disabled:opacity-30"
                title="Previous Invoice (Alt + ←)"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              {queuePositionLabel && (
                <span className="text-[10px] font-mono tabular-nums text-muted-foreground px-1 select-none">
                  {queuePositionLabel}
                </span>
              )}
              <Button
                variant="ghost"
                size="icon"
                disabled={disabled || nextInvoiceId === null}
                onClick={() => nextInvoiceId !== null && onNavigateInvoice(nextInvoiceId)}
                className="h-6 w-6 rounded-md text-muted-foreground hover:text-foreground disabled:opacity-30"
                title="Next Invoice (Alt + →)"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
          <div className="h-4 w-px bg-border/80 hidden sm:block" />
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-7 w-7 rounded-lg bg-primary/12 text-primary flex items-center justify-center shrink-0">
              <Settings2 className="h-3.5 w-3.5" />
            </div>
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <h3 className="text-sm font-bold text-foreground tracking-tight truncate max-w-[260px] sm:max-w-md" dir="auto">
                {displayTitle}
              </h3>
              {historyId && (
                <span className="text-[11px] font-mono text-muted-foreground bg-muted/70 px-2 py-0.5 rounded-md">
                  #{historyId}
                </span>
              )}
              {isCollapsed && (
                <span className="hidden md:inline-flex items-center gap-2 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <span className={`h-1.5 w-1.5 rounded-full ${isOrderBill ? 'bg-primary' : 'bg-emerald-500'}`} />
                    {isOrderBill ? 'OrderBills' : 'SalesBills'}
                  </span>
                  {metadata.fDateSupp && (
                    <span className="font-mono text-muted-foreground/80">
                      • {metadata.fDateSupp}
                    </span>
                  )}
                </span>
              )}
              {!isCollapsed && (
                <span className="text-[11px] font-mono text-muted-foreground/75 hidden md:inline" title="F_Store_ID: 1 (Fixed)">
                  Store 1
                </span>
              )}
              {/* Real-Time Auto-Save Indicator */}
              {saveStatus === 'saving' && (
                <Badge variant="outline" className="text-muted-foreground gap-1 text-[10px] font-normal py-0">
                  <Loader2 className="w-2.5 h-2.5 animate-spin text-primary" />
                  <span>Saving...</span>
                </Badge>
              )}
              {saveStatus === 'saved' && (
                <Badge variant="outline" className="text-emerald-500 border-emerald-500/20 bg-emerald-500/10 gap-1 text-[10px] font-medium py-0">
                  <Check className="w-2.5 h-2.5" />
                  <span>Saved</span>
                </Badge>
              )}
            </div>
          </div>
        </div>

        {/* Right Actions: Details Collapse Toggle + Clear */}
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={toggleCollapsed}
            className="h-7 px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground rounded-lg gap-1"
            title={isCollapsed ? 'Expand invoice metadata fields' : 'Collapse metadata fields for more table space'}
          >
            <span>{isCollapsed ? 'Details' : 'Hide'}</span>
            {isCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </Button>

          {onClearWorkspace && hasLineItems && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onClearWorkspace}
              className="h-7 px-2 text-xs font-medium text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </Button>
          )}
        </div>
      </div>

      {/* Responsive Metadata Form: roomy 3x2 below 2xl (zero truncation on 1280-1440px), single 6-col row on 1536px+ */}
      {!isCollapsed && (
        isOrderBill ? (
          <div className="grid grid-cols-2 md:grid-cols-3 2xl:grid-cols-6 gap-3">
            {/* Target Type */}
            <div className="space-y-1.5 min-w-0">
              <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider whitespace-nowrap" title="ERP destination sheet: OrderBills or SalesBills">
                <Layers className="h-3 w-3 text-primary shrink-0" />
                Target Type
              </Label>
              <Select
                value={metadata.billType}
                onValueChange={(value: 'OrderBills' | 'SalesBills') => {
                  setMetadata(prev => ({ ...prev, billType: value }));
                }}
                disabled={disabled}
              >
                <SelectTrigger className="w-full h-9 rounded-xl bg-background border-input text-xs font-semibold">
                  <SelectValue placeholder="Target Type" />
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-popover">
                  <SelectItem value="OrderBills" className="text-xs font-semibold">Order Bill (Purchase)</SelectItem>
                  <SelectItem value="SalesBills" className="text-xs font-semibold">Selling Bill (Sales)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Insertion Date */}
            <div className="space-y-1.5 min-w-0">
              <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider whitespace-nowrap" title="ERP Column: F_Date (Current system insertion date)">
                <Calendar className="h-3 w-3 text-primary shrink-0" />
                Insertion Date
              </Label>
              <DatePicker
                value={metadata.fDate || ''}
                onChange={(val) => handlePartnerChange('fDate', val)}
                disabled={disabled}
              />
            </div>

            {/* Supplier */}
            <div className="space-y-1.5 min-w-0">
              <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider whitespace-nowrap" title="ERP Column: SuppID (Vendor / Supplier ID)">
                <Building2 className="h-3 w-3 text-primary shrink-0" />
                Supplier
              </Label>
              <PartnerCombobox
                type="supplier"
                value={metadata.suppId || ''}
                onChange={(code) => handlePartnerChange('suppId', code)}
                disabled={disabled}
                placeholder="Search supplier..."
              />
            </div>

            {/* Client / Agent */}
            <div className="space-y-1.5 min-w-0">
              <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider whitespace-nowrap" title="ERP Column: OrderAgentID (Client / Agent ID)">
                <UserCheck className="h-3 w-3 text-primary shrink-0" />
                Client / Agent
              </Label>
              <PartnerCombobox
                type="agent"
                value={metadata.orderAgentId || ''}
                onChange={(code) => handlePartnerChange('orderAgentId', code)}
                disabled={disabled}
                placeholder="Search agent..."
              />
            </div>

            {/* Invoice ID */}
            <div className="space-y-1.5 min-w-0">
              <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider whitespace-nowrap" title="ERP Column: F_Pur_inv_orginal (Original invoice number)">
                <Hash className="h-3 w-3 text-primary shrink-0" />
                Invoice ID
              </Label>
              <Input
                name="purInvOriginal"
                value={metadata.purInvOriginal || ''}
                onChange={handleChange}
                disabled={disabled}
                placeholder="e.g. INV-9821"
                className="h-9 font-mono font-medium"
              />
            </div>

            {/* Invoice Date */}
            <div className="space-y-1.5 min-w-0">
              <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider whitespace-nowrap" title="ERP Column: F_Date_Supp (Supplier invoice issue date)">
                <Calendar className="h-3 w-3 text-primary shrink-0" />
                Invoice Date
              </Label>
              <DatePicker
                value={metadata.fDateSupp || ''}
                onChange={(val) => handlePartnerChange('fDateSupp', val)}
                disabled={disabled}
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 2xl:grid-cols-6 gap-3">
            {/* Target Type */}
            <div className="space-y-1.5 min-w-0">
              <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider whitespace-nowrap" title="ERP destination sheet: SalesBills or OrderBills">
                <Layers className="h-3 w-3 text-primary shrink-0" />
                Target Type
              </Label>
              <Select
                value={metadata.billType}
                onValueChange={(value: 'OrderBills' | 'SalesBills') => {
                  setMetadata(prev => ({ ...prev, billType: value }));
                }}
                disabled={disabled}
              >
                <SelectTrigger className="w-full h-9 rounded-xl bg-background border-input text-xs font-semibold">
                  <SelectValue placeholder="Target Type" />
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-popover">
                  <SelectItem value="SalesBills" className="text-xs font-semibold">Selling Bill (Sales)</SelectItem>
                  <SelectItem value="OrderBills" className="text-xs font-semibold">Order Bill (Purchase)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Insertion Date */}
            <div className="space-y-1.5 min-w-0">
              <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider whitespace-nowrap" title="ERP Column: F_Date (Current system insertion date)">
                <Calendar className="h-3 w-3 text-primary shrink-0" />
                Insertion Date
              </Label>
              <DatePicker
                value={metadata.fDate || ''}
                onChange={(val) => handlePartnerChange('fDate', val)}
                disabled={disabled}
              />
            </div>

            {/* Customer */}
            <div className="space-y-1.5 min-w-0">
              <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider whitespace-nowrap" title="ERP Column: CustID (Customer ID and Company Name)">
                <Building2 className="h-3 w-3 text-primary shrink-0" />
                Customer
              </Label>
              <PartnerCombobox
                type="customer"
                value={metadata.custId || ''}
                onChange={(code) => handlePartnerChange('custId', code)}
                disabled={disabled}
                placeholder="Search customer..."
              />
            </div>

            {/* Client / Sales Agent */}
            <div className="space-y-1.5 min-w-0">
              <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider whitespace-nowrap" title="ERP Column: SalesAgentID (Sales Agent ID)">
                <UserCheck className="h-3 w-3 text-primary shrink-0" />
                Client / Agent
              </Label>
              <PartnerCombobox
                type="agent"
                value={metadata.salesAgentId || ''}
                onChange={(code) => handlePartnerChange('salesAgentId', code)}
                disabled={disabled}
                placeholder="Search agent..."
              />
            </div>

            {/* Invoice ID */}
            <div className="space-y-1.5 min-w-0">
              <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider whitespace-nowrap" title="ERP Column: F_Pur_inv_orginal (Original invoice number)">
                <Hash className="h-3 w-3 text-primary shrink-0" />
                Invoice ID
              </Label>
              <Input
                name="purInvOriginal"
                value={metadata.purInvOriginal || ''}
                onChange={handleChange}
                disabled={disabled}
                placeholder="e.g. INV-9821"
                className="h-9 font-mono font-medium"
              />
            </div>

            {/* Invoice Date */}
            <div className="space-y-1.5 min-w-0">
              <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider whitespace-nowrap" title="ERP Column: F_Date_Supp (Customer invoice issue date)">
                <Calendar className="h-3 w-3 text-primary shrink-0" />
                Invoice Date
              </Label>
              <DatePicker
                value={metadata.fDateSupp || ''}
                onChange={(val) => handlePartnerChange('fDateSupp', val)}
                disabled={disabled}
              />
            </div>
          </div>
        )
      )}
    </Card>
  );
});
ControlPanel.displayName = 'ControlPanel';
