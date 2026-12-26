import React, { useState, useEffect } from 'react';
import { Settings2, Building2, Layers, Calendar, Store, Hash, Trash2, UserCheck, Check, Loader2, ArrowLeft } from 'lucide-react';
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
import type { Metadata } from '@/hooks/useWorkspace';
import { getPartners, PARTNERS_UPDATED_EVENT } from '@/services/partnerService';

interface ControlPanelProps {
  metadata: Metadata;
  setMetadata: React.Dispatch<React.SetStateAction<Metadata>>;
  uiStatus: string;
  saveStatus?: 'idle' | 'saving' | 'saved';
  onBackToDashboard?: () => void;
  historyId?: number | null;
  onClearWorkspace?: () => void;
  hasLineItems?: boolean;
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
}) => {
  const disabled = uiStatus !== 'idle';
  const isOrderBill = metadata.billType === 'OrderBills';
  const [, setPartnerTick] = useState(0);

  useEffect(() => {
    const onUpdated = () => setPartnerTick(t => t + 1);
    window.addEventListener(PARTNERS_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(PARTNERS_UPDATED_EVENT, onUpdated);
  }, []);

  const partnerCode = isOrderBill ? metadata.suppId : metadata.custId;
  const expectedType = isOrderBill ? 'supplier' : 'customer';
  const partner = getPartners().find(p => p.code === partnerCode && p.type === expectedType);
  const partnerName = partner ? partner.name : 'Unknown';
  const displayTitle = metadata.purInvOriginal ? `${partnerName}_${metadata.purInvOriginal}` : (historyId ? 'Draft Invoice' : 'Create New Invoice');

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setMetadata(prev => ({ ...prev, [name]: value }));
  };

  const handlePartnerChange = (field: keyof Metadata, code: string) => {
    setMetadata(prev => ({ ...prev, [field]: code }));
  };

  return (
    <Card className="p-5 border-border bg-card shadow-sm shrink-0 w-full transition-all rounded-2xl">
      {/* Banner Header: Navigation, Title & Quick Badges */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 pb-4 mb-4 border-b border-border">
        <div className="flex items-center gap-3">
          {onBackToDashboard && (
            <Button
              variant="outline"
              size="sm"
              onClick={onBackToDashboard}
              className="h-8 px-2.5 rounded-xl text-xs font-semibold gap-1.5 text-muted-foreground hover:text-foreground"
              title="Back to Extracted Invoices"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Invoices</span>
            </Button>
          )}
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Settings2 className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-foreground tracking-tight">
                  {displayTitle}
                </h3>
                {historyId && (
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    Record #{historyId}
                  </Badge>
                )}
                {/* Real-Time Auto-Save Indicator */}
                {saveStatus === 'saving' && (
                  <Badge variant="outline" className="text-muted-foreground gap-1 text-[10px] font-normal animate-pulse">
                    <Loader2 className="w-3 h-3 animate-spin text-primary" />
                    <span>Saving...</span>
                  </Badge>
                )}
                {saveStatus === 'saved' && (
                  <Badge variant="outline" className="text-emerald-500 border-emerald-500/20 bg-emerald-500/10 gap-1 text-[10px] font-medium">
                    <Check className="w-3 h-3" />
                    <span>Saved</span>
                  </Badge>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right Badges & Actions */}
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-[11px] font-medium py-1 px-2.5 gap-1.5 bg-muted/40">
            <Store className="h-3.5 w-3.5 text-primary" />
            F_Store_ID: 1 (Fixed)
          </Badge>

          <Badge
            variant={isOrderBill ? 'info' : 'success'}
            className="text-[11px] font-bold py-1 px-2.5"
          >
            {isOrderBill ? 'Order Bill (Purchase)' : 'Selling Bill (Sales)'}
          </Badge>

          {onClearWorkspace && hasLineItems && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onClearWorkspace}
              className="h-7 text-xs font-semibold text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </Button>
          )}
        </div>
      </div>
      
      {/* Dynamic Grid Form Spanning Full Width (6 columns) */}
      {isOrderBill ? (
        /* Order Bill Fields: billType, fDate, suppId, orderAgentId, purInvOriginal, fDateSupp */
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {/* Target Type */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1 uppercase tracking-wider">
              <Layers className="h-3 w-3 text-primary" />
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

          {/* Insertion Date (F_Date) */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1 uppercase tracking-wider" title="F_Date: Current system insertion date">
              <Calendar className="h-3 w-3 text-primary" />
              Insertion Date
              <span className="text-[9px] font-mono text-muted-foreground/60 font-normal">F_Date</span>
            </Label>
            <Input 
              type="date"
              name="fDate"
              value={metadata.fDate || ''} 
              onChange={handleChange} 
              disabled={disabled}
              className="h-9 font-medium"
            />
          </div>

          {/* Supplier Searchable Combobox (SuppID) */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1 uppercase tracking-wider" title="SuppID: Vendor/Supplier ID and Name">
              <Building2 className="h-3 w-3 text-primary" />
              Supplier
              <span className="text-[9px] font-mono text-muted-foreground/60 font-normal">SuppID</span>
            </Label>
            <PartnerCombobox
              type="supplier"
              value={metadata.suppId || ''}
              onChange={(code) => handlePartnerChange('suppId', code)}
              disabled={disabled}
              placeholder="Search supplier..."
            />
          </div>

          {/* Client / Agent Searchable Combobox (OrderAgentID) */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1 uppercase tracking-wider" title="OrderAgentID: Client/Agent ID">
              <UserCheck className="h-3 w-3 text-primary" />
              Client / Agent
              <span className="text-[9px] font-mono text-muted-foreground/60 font-normal">OrderAgentID</span>
            </Label>
            <PartnerCombobox
              type="agent"
              value={metadata.orderAgentId || ''}
              onChange={(code) => handlePartnerChange('orderAgentId', code)}
              disabled={disabled}
              placeholder="Search agent..."
            />
          </div>

          {/* Invoice ID (F_Pur_inv_orginal) */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1 uppercase tracking-wider" title="F_Pur_inv_orginal: Original invoice number">
              <Hash className="h-3 w-3 text-primary" />
              Invoice ID
              <span className="text-[9px] font-mono text-muted-foreground/60 font-normal">F_Pur_inv_orginal</span>
            </Label>
            <Input 
              name="purInvOriginal"
              value={metadata.purInvOriginal || ''} 
              onChange={handleChange} 
              disabled={disabled}
              placeholder="e.g. INV-9821"
              className="h-9 font-medium"
            />
          </div>

          {/* Invoice Date (F_Date_Supp) */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1 uppercase tracking-wider" title="F_Date_Supp: Supplier invoice issue date">
              <Calendar className="h-3 w-3 text-primary" />
              Invoice Date
              <span className="text-[9px] font-mono text-muted-foreground/60 font-normal">F_Date_Supp</span>
            </Label>
            <Input 
              type="date"
              name="fDateSupp"
              value={metadata.fDateSupp || ''} 
              onChange={handleChange} 
              disabled={disabled}
              className="h-9 font-medium"
            />
          </div>
        </div>
      ) : (
        /* Sales Bill Fields: billType, fDate, custId, salesAgentId, purInvOriginal, fDateSupp */
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {/* Target Type */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1 uppercase tracking-wider">
              <Layers className="h-3 w-3 text-primary" />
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

          {/* Insertion Date (F_Date) */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1 uppercase tracking-wider" title="F_Date: Current system insertion date">
              <Calendar className="h-3 w-3 text-primary" />
              Insertion Date
              <span className="text-[9px] font-mono text-muted-foreground/60 font-normal">F_Date</span>
            </Label>
            <Input 
              type="date"
              name="fDate"
              value={metadata.fDate || ''} 
              onChange={handleChange} 
              disabled={disabled}
              className="h-9 font-medium"
            />
          </div>

          {/* Customer Searchable Combobox (CustID) */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1 uppercase tracking-wider" title="CustID: Customer ID and Company Name">
              <Building2 className="h-3 w-3 text-primary" />
              Customer
              <span className="text-[9px] font-mono text-muted-foreground/60 font-normal">CustID</span>
            </Label>
            <PartnerCombobox
              type="customer"
              value={metadata.custId || ''}
              onChange={(code) => handlePartnerChange('custId', code)}
              disabled={disabled}
              placeholder="Search customer..."
            />
          </div>

          {/* Client / Sales Agent Searchable Combobox (SalesAgentID) */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1 uppercase tracking-wider" title="SalesAgentID: Client/Sales Agent ID">
              <UserCheck className="h-3 w-3 text-primary" />
              Client / Agent
              <span className="text-[9px] font-mono text-muted-foreground/60 font-normal">SalesAgentID</span>
            </Label>
            <PartnerCombobox
              type="agent"
              value={metadata.salesAgentId || ''}
              onChange={(code) => handlePartnerChange('salesAgentId', code)}
              disabled={disabled}
              placeholder="Search agent..."
            />
          </div>

          {/* Invoice ID (F_Pur_inv_orginal) */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1 uppercase tracking-wider" title="F_Pur_inv_orginal: Original invoice number">
              <Hash className="h-3 w-3 text-primary" />
              Invoice ID
              <span className="text-[9px] font-mono text-muted-foreground/60 font-normal">F_Pur_inv_orginal</span>
            </Label>
            <Input 
              name="purInvOriginal"
              value={metadata.purInvOriginal || ''} 
              onChange={handleChange} 
              disabled={disabled}
              placeholder="e.g. INV-9821"
              className="h-9 font-medium"
            />
          </div>

          {/* Invoice Date (F_Date_Supp) */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1 uppercase tracking-wider" title="F_Date_Supp: Customer invoice issue date">
              <Calendar className="h-3 w-3 text-primary" />
              Invoice Date
              <span className="text-[9px] font-mono text-muted-foreground/60 font-normal">F_Date_Supp</span>
            </Label>
            <Input 
              type="date"
              name="fDateSupp"
              value={metadata.fDateSupp || ''} 
              onChange={handleChange} 
              disabled={disabled}
              className="h-9 font-medium"
            />
          </div>
        </div>
      )}
    </Card>
  );
});
ControlPanel.displayName = 'ControlPanel';
