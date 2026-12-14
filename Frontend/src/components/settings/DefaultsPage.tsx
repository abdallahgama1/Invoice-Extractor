import React, { useState } from 'react';
import { Settings, RotateCcw, Save, Check, UserCheck, Store, Layers, UploadCloud } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PartnerCombobox } from '@/components/workspace/PartnerCombobox';
import {
  getDefaults,
  saveDefaults,
  resetDefaults,
  type InvoiceDefaults,
} from '@/services/defaultsService';

export const DefaultsPage: React.FC = () => {
  const [defaults, setDefaults] = useState<InvoiceDefaults>(() => getDefaults());
  const [saved, setSaved] = useState(false);

  const handleSave = () => {
    saveDefaults(defaults);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleReset = () => {
    const factory = resetDefaults();
    setDefaults(factory);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
            <Settings className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-foreground tracking-tight">Default Values</h2>
            <p className="text-xs text-muted-foreground">
              Configure default values for new invoices. These are pre-filled when you create a new invoice.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleReset}
            className="gap-1.5 text-xs font-semibold rounded-xl h-9"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to Factory
          </Button>
          <Button
            size="sm"
            onClick={handleSave}
            className="gap-1.5 text-xs font-semibold rounded-xl h-9"
          >
            {saved ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            {saved ? 'Saved!' : 'Save Defaults'}
          </Button>
        </div>
      </div>

      <Separator />

      {/* Default Bill Type */}
      <Card className="p-5 rounded-2xl border-border space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
            <Layers className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-foreground">ERP Target Type</h3>
            <p className="text-[11px] text-muted-foreground">Default bill type for new invoices</p>
          </div>
        </div>

        <Select
          value={defaults.defaultBillType}
          onValueChange={(val) => setDefaults(prev => ({ ...prev, defaultBillType: val as 'OrderBills' | 'SalesBills' }))}
        >
          <SelectTrigger className="h-10 rounded-xl font-medium text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="OrderBills">OrderBills (Purchase)</SelectItem>
            <SelectItem value="SalesBills">SalesBills (Sales)</SelectItem>
          </SelectContent>
        </Select>
      </Card>

      {/* Default Agent IDs */}
      <Card className="p-5 rounded-2xl border-border space-y-5">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
            <UserCheck className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-foreground">Default Agent / Client</h3>
            <p className="text-[11px] text-muted-foreground">Pre-filled agent for new invoices. You can always change it per invoice.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* OrderBills Agent */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
              OrderBills Agent
              <span className="text-[9px] font-mono text-muted-foreground/60 font-normal">OrderAgentID</span>
            </Label>
            <PartnerCombobox
              type="agent"
              value={defaults.orderAgentId}
              onChange={(code) => setDefaults(prev => ({ ...prev, orderAgentId: code }))}
              placeholder="Select default agent..."
            />
          </div>

          {/* SalesBills Agent */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
              SalesBills Agent
              <span className="text-[9px] font-mono text-muted-foreground/60 font-normal">SalesAgentID</span>
            </Label>
            <PartnerCombobox
              type="agent"
              value={defaults.salesAgentId}
              onChange={(code) => setDefaults(prev => ({ ...prev, salesAgentId: code }))}
              placeholder="Select default agent..."
            />
          </div>
        </div>
      </Card>

      {/* Default Store ID */}
      <Card className="p-5 rounded-2xl border-border space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
            <Store className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-foreground">Default Store</h3>
            <p className="text-[11px] text-muted-foreground">Store ID used for ERP Excel generation</p>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
            Store ID
            <span className="text-[9px] font-mono text-muted-foreground/60 font-normal">F_Store_ID</span>
          </Label>
          <Input
            type="text"
            value={defaults.storeId}
            onChange={(e) => setDefaults(prev => ({ ...prev, storeId: e.target.value }))}
            placeholder="e.g. 1"
            className="h-10 font-medium rounded-xl text-xs"
          />
        </div>
      </Card>

      {/* Current Defaults Summary */}
      <Card className="p-4 rounded-2xl bg-muted/40 border-border">
        <p className="text-[11px] font-semibold text-muted-foreground mb-2 uppercase tracking-wider">Current Defaults Preview</p>
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline" className="text-[11px] py-1 px-2.5 gap-1.5 font-medium">
            <Layers className="h-3 w-3 text-primary" />
            {defaults.defaultBillType}
          </Badge>
          <Badge variant="outline" className="text-[11px] py-1 px-2.5 gap-1.5 font-medium">
            <UserCheck className="h-3 w-3 text-primary" />
            Order Agent: {defaults.orderAgentId || '—'}
          </Badge>
          <Badge variant="outline" className="text-[11px] py-1 px-2.5 gap-1.5 font-medium">
            <UserCheck className="h-3 w-3 text-primary" />
            Sales Agent: {defaults.salesAgentId || '—'}
          </Badge>
          <Badge variant="outline" className="text-[11px] py-1 px-2.5 gap-1.5 font-medium">
            <Store className="h-3 w-3 text-primary" />
            Store: {defaults.storeId || '—'}
          </Badge>
        </div>
      </Card>
      {/* Master Inventory Upload */}
      <Card className="p-5 rounded-2xl border-border space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
              <UploadCloud className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">Inventory Master Data</h3>
              <p className="text-[11px] text-muted-foreground">Upload product_master.xlsx to update cost prices for validation</p>
            </div>
          </div>
          <div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => document.getElementById('master-upload')?.click()}
              className="gap-1.5 h-8 text-xs rounded-xl"
            >
              Upload Excel
            </Button>
            <input 
              id="master-upload"
              type="file"
              accept=".xlsx, .xls"
              className="hidden"
              onChange={async (e) => {
                if (e.target.files && e.target.files.length > 0) {
                  try {
                    const { uploadMasterFile } = await import('@/services/api');
                    await uploadMasterFile(e.target.files[0]);
                    alert('Master inventory updated successfully!');
                  } catch (err) {
                    alert('Failed to upload master file.');
                    console.error(err);
                  }
                  e.target.value = '';
                }
              }}
            />
          </div>
        </div>
      </Card>
    </div>
  );
};
