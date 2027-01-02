import React, { useState, useEffect, useMemo } from 'react';
import { Settings, RotateCcw, Save, Check, UserCheck, Store, Layers, UploadCloud, Loader2, TrendingUp, ShieldCheck, Sparkles, Trash2, Search, Database, Download, HardDrive } from 'lucide-react';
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
import {
  uploadMasterFile,
  getMasterProductStats,
  fetchBarcodeAliases,
  deleteBarcodeAlias,
  fetchBackups,
  createManualBackup,
  deleteBackupSnapshot,
  getBackupDownloadUrl,
  fetchManualMasterProducts,
  deleteManualMasterProduct,
  getManualProductsExportUrl,
  type BarcodeAliasRecord,
  type BackupsInfoResponse,
  type ManualMasterProduct,
} from '@/services/api';
import { formatMoney } from '@/lib/utils';

const formatBytes = (bytes: number) => {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export const DefaultsPage: React.FC = () => {
  const [defaults, setDefaults] = useState<InvoiceDefaults>(() => getDefaults());
  const [saved, setSaved] = useState(false);
  const [masterCount, setMasterCount] = useState<number | null>(null);
  const [manualProducts, setManualProducts] = useState<ManualMasterProduct[]>([]);
  const [uploadingMaster, setUploadingMaster] = useState(false);
  const [aliases, setAliases] = useState<BarcodeAliasRecord[]>([]);
  const [aliasSearch, setAliasSearch] = useState('');
  const [backupsInfo, setBackupsInfo] = useState<BackupsInfoResponse | null>(null);
  const [creatingBackup, setCreatingBackup] = useState(false);

  useEffect(() => {
    getMasterProductStats()
      .then((res) => setMasterCount(res?.count ?? null))
      .catch(() => {});
    fetchManualMasterProducts()
      .then((rows) => setManualProducts(rows || []))
      .catch(() => {});
    fetchBarcodeAliases()
      .then((list) => setAliases(list || []))
      .catch(() => {});
    fetchBackups()
      .then((info) => setBackupsInfo(info))
      .catch(() => {});
  }, []);

  const handleDeleteManualProduct = async (barcode: string) => {
    try {
      const res = await deleteManualMasterProduct(barcode);
      setManualProducts((prev) => prev.filter((p) => p.barcode !== barcode));
      if (res?.totalCount !== undefined) setMasterCount(res.totalCount);
    } catch (err) {
      console.error('Failed to delete manual SKU:', err);
    }
  };

  const handleCreateBackup = async () => {
    try {
      setCreatingBackup(true);
      const res = await createManualBackup();
      setBackupsInfo({
        dbSizeBytes: res.dbSizeBytes,
        maxRetained: res.maxRetained,
        backups: res.backups,
      });
    } catch (err) {
      console.error('Failed to create manual backup:', err);
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleDeleteBackup = async (filename: string) => {
    try {
      const res = await deleteBackupSnapshot(filename);
      setBackupsInfo(res);
    } catch (err) {
      console.error('Failed to delete backup:', err);
    }
  };

  const filteredAliases = useMemo(() => {
    const q = aliasSearch.trim().toLowerCase();
    if (!q) return aliases;
    return aliases.filter(
      (a) =>
        a.sourceBarcode.toLowerCase().includes(q) ||
        a.targetBarcode.toLowerCase().includes(q) ||
        a.partnerName.toLowerCase().includes(q) ||
        a.masterItemName.toLowerCase().includes(q)
    );
  }, [aliases, aliasSearch]);

  const handleDeleteAlias = async (id: number) => {
    try {
      await deleteBarcodeAlias(id);
      setAliases((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      console.error('Failed to delete alias:', err);
    }
  };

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

      {/* Default Store ID & Price Variance Alert Threshold */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

        <Card className="p-5 rounded-2xl border-border space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <TrendingUp className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">Price Variance Alert</h3>
              <p className="text-[11px] text-muted-foreground">Highlight invoice prices differing from Master Cost</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
              Alert Threshold (%)
              <span className="text-[9px] font-mono text-muted-foreground/60 font-normal">±% vs Cost</span>
            </Label>
            <Input
              type="number"
              min="0"
              max="100"
              step="1"
              value={defaults.priceVarianceThresholdPct ?? 5}
              onChange={(e) => {
                const n = Number(e.target.value);
                setDefaults(prev => ({
                  ...prev,
                  priceVarianceThresholdPct: isNaN(n) ? 5 : Math.max(0, Math.min(100, n)),
                }));
              }}
              placeholder="5"
              className="h-10 font-mono font-semibold rounded-xl text-xs"
            />
          </div>
        </Card>
      </div>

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
          <Badge variant="outline" className="text-[11px] py-1 px-2.5 gap-1.5 font-medium">
            <TrendingUp className="h-3 w-3 text-amber-500" />
            Price Alert: ±{defaults.priceVarianceThresholdPct ?? 5}%
          </Badge>
          <Badge variant="outline" className="text-[11px] py-1 px-2.5 gap-1.5 font-medium">
            <ShieldCheck className="h-3 w-3 text-emerald-500" />
            Auto-Verify Total: {defaults.autoVerifyGrandTotal !== false ? 'On' : 'Off'}
          </Badge>
        </div>
      </Card>

      {/* Auto-Escalation Grand Total Self-Check */}
      <Card className="p-5 rounded-2xl border-border">
        <label className="flex items-center justify-between gap-4 cursor-pointer select-none">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Grand Total Auto-Verification Self-Check
              </h3>
              <p className="text-[11px] text-muted-foreground">
                If an AI-extracted bill&apos;s line sum mismatches the printed footer total (ignoring 14% VAT), automatically run 1 escalated verification pass and keep it only if it improves accuracy.
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            checked={defaults.autoVerifyGrandTotal !== false}
            onChange={(e) =>
              setDefaults((prev) => ({
                ...prev,
                autoVerifyGrandTotal: e.target.checked,
              }))
            }
            className="erp-checkbox"
          />
        </label>
      </Card>
      {/* Master Inventory Upload */}
      <Card className="p-5 rounded-2xl border-border space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
              <UploadCloud className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-foreground">Inventory Master Data</h3>
                {masterCount !== null && (
                  <Badge variant="secondary" className="text-[10px] font-mono">
                    {masterCount.toLocaleString()} products
                  </Badge>
                )}
                {manualProducts.length > 0 && (
                  <Badge variant="outline" className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/10">
                    {manualProducts.length} quick-added
                  </Badge>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Upload product_master.xlsx or .xls to update cost prices &amp; validation. Quick-added SKUs are automatically preserved until included in your ERP sheet.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {manualProducts.length > 0 && (
              <a
                href={getManualProductsExportUrl()}
                download
                title="Export quick-added SKUs in 7-column ERP Master Sheet format"
                className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export New SKUs</span>
              </a>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={uploadingMaster}
              onClick={() => document.getElementById('master-upload')?.click()}
              className="gap-1.5 h-8 text-xs rounded-xl"
            >
              {uploadingMaster && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {uploadingMaster ? 'Uploading...' : 'Upload Excel'}
            </Button>
            <input 
              id="master-upload"
              type="file"
              accept=".xlsx, .xls, .csv"
              className="hidden"
              onChange={async (e) => {
                if (e.target.files && e.target.files.length > 0) {
                  setUploadingMaster(true);
                  try {
                    const result = await uploadMasterFile(e.target.files[0]);
                    if (result?.count !== undefined) {
                      setMasterCount(result.count);
                    }
                    const refreshedManual = await fetchManualMasterProducts().catch(() => []);
                    setManualProducts(refreshedManual || []);
                    const preservedNote = result?.preservedManualCount
                      ? ` (${result.preservedManualCount} quick-added SKUs preserved)`
                      : '';
                    alert(`Master inventory updated successfully! (${(result?.count ?? 0).toLocaleString()} products loaded${preservedNote})`);
                  } catch (err: any) {
                    const msg = err?.response?.data?.error || err?.message || 'Failed to upload master file.';
                    alert(`Failed to upload master file: ${msg}`);
                    console.error(err);
                  } finally {
                    setUploadingMaster(false);
                  }
                  e.target.value = '';
                }
              }}
            />
          </div>
        </div>

        {manualProducts.length > 0 && (
          <div className="rounded-xl border border-border divide-y divide-border max-h-48 overflow-y-auto">
            {manualProducts.map((mp) => (
              <div
                key={mp.barcode}
                className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs hover:bg-muted/30 transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-semibold text-foreground">{mp.barcode}</span>
                    {mp.category && (
                      <Badge variant="outline" className="text-[10px] py-0 px-1.5" dir="auto">
                        {mp.category}
                      </Badge>
                    )}
                    <span className="text-[11px] font-mono text-muted-foreground">
                      Cost: {formatMoney(mp.cost_price)}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground truncate" dir="auto">
                    {mp.item_name || 'Unnamed product'}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleDeleteManualProduct(mp.barcode)}
                  title="Remove quick-added SKU"
                  className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Learned Barcode Aliases Manager */}
      <Card className="p-5 rounded-2xl border-border space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-foreground">Learned Supplier Barcode Aliases</h3>
                <Badge variant="secondary" className="text-[10px] font-mono">
                  {aliases.length} saved
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Automatically remembered when you fix a missing code via Fix? or Master Search — auto-applied on future invoices.
              </p>
            </div>
          </div>
          {aliases.length > 0 && (
            <div className="relative w-full sm:w-56">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={aliasSearch}
                onChange={(e) => setAliasSearch(e.target.value)}
                placeholder="Filter aliases..."
                className="h-8 pl-8 text-xs rounded-xl"
              />
            </div>
          )}
        </div>

        {aliases.length === 0 ? (
          <div className="p-4 rounded-xl bg-muted/30 border border-dashed border-border text-center text-xs text-muted-foreground">
            No learned aliases yet. Fix any red <strong>Missing</strong> barcode using <strong>Fix?</strong> or <strong>Search</strong> and the app will remember it automatically for next time.
          </div>
        ) : (
          <div className="rounded-xl border border-border divide-y divide-border max-h-64 overflow-y-auto">
            {filteredAliases.map((alias) => (
              <div
                key={alias.id}
                className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-muted/30 transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-semibold text-rose-600 dark:text-rose-400">
                      {alias.sourceBarcode}
                    </span>
                    <span className="text-muted-foreground">→</span>
                    <span className="font-mono font-semibold text-foreground">
                      {alias.targetBarcode}
                    </span>
                    <Badge variant="outline" className="text-[10px] py-0 px-1.5" dir="auto">
                      {alias.partnerName}
                    </Badge>
                    <span className="text-[10px] font-mono text-muted-foreground">
                      ×{alias.usageCount}
                    </span>
                  </div>
                  {alias.masterItemName && (
                    <p className="text-[11px] text-muted-foreground truncate" dir="auto">
                      {alias.masterItemName}
                    </p>
                  )}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleDeleteAlias(alias.id)}
                  title="Delete learned alias"
                  className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Database Backups & Data Safety */}
      <Card className="p-5 rounded-2xl border-border space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-emerald-500/12 text-emerald-500 flex items-center justify-center shrink-0">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-foreground">Database Backups &amp; Data Safety</h3>
                {backupsInfo && (
                  <Badge variant="secondary" className="text-[10px] font-mono">
                    Live DB: {formatBytes(backupsInfo.dbSizeBytes)}
                  </Badge>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Crash-safe online SQLite backups run automatically once per day (keeps latest {backupsInfo?.maxRetained ?? 14} snapshots in Backend/backups/).
              </p>
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={handleCreateBackup}
            disabled={creatingBackup}
            className="gap-1.5 h-8 px-3 text-xs font-semibold rounded-xl shrink-0"
          >
            {creatingBackup ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <HardDrive className="h-3.5 w-3.5" />
            )}
            <span>{creatingBackup ? 'Backing up...' : 'Backup Now'}</span>
          </Button>
        </div>

        {!backupsInfo || backupsInfo.backups.length === 0 ? (
          <div className="p-4 rounded-xl bg-muted/30 border border-dashed border-border text-center text-xs text-muted-foreground">
            No backups recorded yet. Click <strong>Backup Now</strong> to create an immediate snapshot of your invoices, partners, and master catalog.
          </div>
        ) : (
          <div className="rounded-xl border border-border divide-y divide-border max-h-60 overflow-y-auto">
            {backupsInfo.backups.map((snap) => (
              <div
                key={snap.filename}
                className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-muted/30 transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-semibold text-foreground truncate">
                      {snap.filename}
                    </span>
                    <Badge
                      variant="outline"
                      className={`text-[10px] py-0 px-1.5 ${
                        snap.kind === 'auto'
                          ? 'text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
                          : 'text-primary border-primary/30 bg-primary/10'
                      }`}
                    >
                      {snap.kind === 'auto' ? 'Auto' : 'Manual'}
                    </Badge>
                    <span className="text-[11px] font-mono text-muted-foreground">
                      {formatBytes(snap.sizeBytes)}
                    </span>
                  </div>
                  <p className="text-[10px] font-mono text-muted-foreground">
                    {new Date(snap.createdAt).toLocaleString()}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <a
                    href={getBackupDownloadUrl(snap.filename)}
                    download={snap.filename}
                    title="Download SQLite snapshot"
                    className="h-7 w-7 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </a>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleDeleteBackup(snap.filename)}
                    title="Delete backup snapshot"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
