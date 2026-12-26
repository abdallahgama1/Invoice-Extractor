import React, { useState, useRef, useEffect } from 'react';
import {
  Layers,
  Upload,
  Loader2,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  ArrowRight,
  Trash2,
  Sparkles,
  FileSpreadsheet,
  FileText,
  FileImage,
  Files,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { PartnerCombobox } from '@/components/workspace/PartnerCombobox';
import { getLastBillType } from '@/services/billTypeService';
import { getPartnerByCode } from '@/services/partnerService';
import { formatMoney } from '@/lib/utils';
import type { BatchJob, BatchEnqueueOptions } from '@/hooks/useBatchQueue';

export interface UploadPresetContext {
  billType: 'OrderBills' | 'SalesBills';
  partnerId?: string;
  promptNotes?: string;
}

interface BatchUploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preset?: UploadPresetContext | null;
  jobs: BatchJob[];
  stats: {
    total: number;
    queued: number;
    extracting: number;
    done: number;
    error: number;
    isRunning: boolean;
  };
  onEnqueueFiles: (files: File[], options: BatchEnqueueOptions) => void;
  onCombineUpload: (files: File[], options: BatchEnqueueOptions) => void;
  onRetryJob: (jobId: string) => void;
  onRemoveJob: (jobId: string) => void;
  onClearFinished: () => void;
  onOpenInvoice: (historyId: number) => void;
}

const getFileIcon = (fileName: string) => {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    return <FileSpreadsheet className="h-4 w-4 text-emerald-600 shrink-0" />;
  }
  if (lower.endsWith('.pdf')) {
    return <FileText className="h-4 w-4 text-rose-500 shrink-0" />;
  }
  return <FileImage className="h-4 w-4 text-primary shrink-0" />;
};

const formatSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const BatchUploadDialog: React.FC<BatchUploadDialogProps> = React.memo(({
  open,
  onOpenChange,
  preset = null,
  jobs,
  stats,
  onEnqueueFiles,
  onCombineUpload,
  onRetryJob,
  onRemoveJob,
  onClearFinished,
  onOpenInvoice,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadMode, setUploadMode] = useState<'batch' | 'combine'>('batch');
  const [billType, setBillType] = useState<'OrderBills' | 'SalesBills'>(() => getLastBillType());
  const [partnerId, setPartnerId] = useState<string>('');
  const [promptNotes, setPromptNotes] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const lastAutoRuleRef = useRef<string>('');

  // Sync preset only when opening with a partner preset (avoids redundant state updates on normal open)
  useEffect(() => {
    if (!open) return;
    if (preset) {
      setBillType(preset.billType);
      setPartnerId(preset.partnerId || '');
      const note = preset.promptNotes || '';
      setPromptNotes(note);
      lastAutoRuleRef.current = note.trim();
    } else {
      const last = getLastBillType();
      setBillType(prev => (prev === last ? prev : last));
    }
  }, [open, preset]);

  // Auto-fill partner's saved AI rule when picking a partner in the dialog
  const handlePartnerChange = (newCode: string) => {
    setPartnerId(newCode);
    const pType = billType === 'SalesBills' ? 'customer' : 'supplier';
    const partner = newCode ? getPartnerByCode(newCode, pType) : undefined;
    const currentTrimmed = promptNotes.trim();
    if (partner?.aiPromptNotes) {
      if (!currentTrimmed || currentTrimmed === lastAutoRuleRef.current) {
        setPromptNotes(partner.aiPromptNotes);
        lastAutoRuleRef.current = partner.aiPromptNotes.trim();
      }
    } else if (currentTrimmed === lastAutoRuleRef.current) {
      setPromptNotes('');
      lastAutoRuleRef.current = '';
    }
  };

  const handleFilesAdded = (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;

    const options: BatchEnqueueOptions = {
      billType,
      partnerId: partnerId || undefined,
      promptNotes: promptNotes.trim() || undefined,
    };

    if (uploadMode === 'combine') {
      onCombineUpload(arr, options);
      onOpenChange(false);
      return;
    }

    onEnqueueFiles(arr, options);
  };

  const progressPct =
    stats.total > 0
      ? Math.round(((stats.done + stats.error) / stats.total) * 100)
      : 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl p-0 overflow-hidden flex flex-col max-h-[88vh] rounded-2xl border-border bg-card">
        <DialogHeader className="px-5 py-4 border-b border-border bg-muted/30">
          <div className="flex items-center justify-between pr-6">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <Upload className="h-4 w-4" />
              </div>
              <div>
                <DialogTitle className="text-sm font-bold text-foreground">
                  Upload Invoices
                </DialogTitle>
                <DialogDescription className="text-[11px] text-muted-foreground">
                  Upload PDFs, Excel sheets, or photos — batch separately in the background or combine multi-page photos into one bill
                </DialogDescription>
              </div>
            </div>
            {stats.total > 0 && (
              <Badge variant="secondary" className="font-mono text-[11px]">
                {stats.done} / {stats.total} Done
              </Badge>
            )}
          </div>
        </DialogHeader>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Upload Mode Switcher */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-muted/60 border border-border">
            <button
              type="button"
              onClick={() => setUploadMode('batch')}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                uploadMode === 'batch'
                  ? 'bg-background text-foreground shadow-xs border border-border/60'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Layers className="h-3.5 w-3.5 text-primary" />
              <span>Separate Invoices (Batch)</span>
            </button>
            <button
              type="button"
              onClick={() => setUploadMode('combine')}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                uploadMode === 'combine'
                  ? 'bg-background text-foreground shadow-xs border border-border/60'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Files className="h-3.5 w-3.5 text-emerald-600" />
              <span>Combine into 1 Invoice</span>
            </button>
          </div>

          {/* Shared Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Target ERP Type
              </Label>
              <div className="grid grid-cols-2 gap-1.5 h-9 p-1 rounded-xl bg-muted/60 border border-input">
                <button
                  type="button"
                  onClick={() => {
                    if (billType !== 'OrderBills') {
                      setBillType('OrderBills');
                      setPartnerId('');
                    }
                  }}
                  className={`rounded-lg text-xs font-semibold cursor-pointer ${
                    billType === 'OrderBills'
                      ? 'bg-background text-primary shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  OrderBills
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (billType !== 'SalesBills') {
                      setBillType('SalesBills');
                      setPartnerId('');
                    }
                  }}
                  className={`rounded-lg text-xs font-semibold cursor-pointer ${
                    billType === 'SalesBills'
                      ? 'bg-background text-emerald-600 dark:text-emerald-400 shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  SalesBills
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                {billType === 'SalesBills' ? 'Customer (Optional)' : 'Supplier (Optional)'}
              </Label>
              <PartnerCombobox
                type={billType === 'SalesBills' ? 'customer' : 'supplier'}
                value={partnerId}
                onChange={handlePartnerChange}
                placeholder="Auto-detect per PDF / Excel..."
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                AI Prompt Notes (Optional — leave empty to use each supplier&apos;s saved rule)
              </Label>
              {promptNotes.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setPromptNotes('');
                    lastAutoRuleRef.current = '';
                  }}
                  className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <textarea
              value={promptNotes}
              onChange={(e) => setPromptNotes(e.target.value)}
              rows={2}
              dir="auto"
              placeholder="e.g. Barcode is the 2nd column from the right, ignore bonus items with 0 total..."
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-ring/40 resize-none"
            />
          </div>

          {/* Multi-File Drop Zone */}
          <div
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                handleFilesAdded(e.dataTransfer.files);
              }
            }}
            className={`p-5 rounded-2xl border-2 border-dashed cursor-pointer transition-all flex flex-col items-center justify-center gap-2 text-center ${
              isDragging
                ? 'border-primary bg-primary/10'
                : uploadMode === 'combine'
                ? 'border-emerald-500/40 hover:border-emerald-500/70 hover:bg-emerald-500/5'
                : 'border-border hover:border-primary/50 hover:bg-muted/30'
            }`}
          >
            <div
              className={`h-10 w-10 rounded-2xl flex items-center justify-center ${
                uploadMode === 'combine'
                  ? 'bg-emerald-500/10 text-emerald-600'
                  : 'bg-primary/10 text-primary'
              }`}
            >
              {uploadMode === 'combine' ? (
                <Files className="h-5 w-5" />
              ) : (
                <Upload className="h-5 w-5" />
              )}
            </div>
            <div>
              <p className="text-xs font-bold text-foreground">
                {uploadMode === 'combine'
                  ? 'Drop all pages of ONE invoice here, or click to select'
                  : 'Drop one or more invoice files here, or click to select'}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {uploadMode === 'combine'
                  ? 'Combines all selected photos/pages into a single bill and opens straight in the Editor'
                  : 'Each file extracts as its own separate invoice in the background (safe to close while running)'}
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,application/pdf,.xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              onChange={(e) => {
                if (e.target.files?.length) {
                  handleFilesAdded(e.target.files);
                  e.target.value = '';
                }
              }}
              className="hidden"
            />
          </div>

          {/* Queue Progress Bar & Job List */}
          {jobs.length > 0 && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-foreground flex items-center gap-1.5">
                    {stats.isRunning ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                        <span>Processing queue ({stats.done + stats.error} of {stats.total})</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                        <span>Batch complete ({stats.done} succeeded{stats.error > 0 ? `, ${stats.error} failed` : ''})</span>
                      </>
                    )}
                  </span>
                  {(stats.done > 0 || stats.error > 0) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={onClearFinished}
                      className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground rounded-lg gap-1"
                    >
                      <Trash2 className="h-3 w-3" />
                      Clear finished
                    </Button>
                  )}
                </div>
                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-border divide-y divide-border overflow-hidden max-h-64 overflow-y-auto">
                {jobs.map((job) => (
                  <div
                    key={job.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-background/60 hover:bg-muted/30 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {getFileIcon(job.fileName)}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-foreground truncate" title={job.fileName}>
                            {job.fileName}
                          </span>
                          <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                            ({formatSize(job.fileSize)})
                          </span>
                        </div>

                        {job.status === 'done' && (
                          <div className="flex items-center gap-2 flex-wrap mt-0.5 text-[11px] text-muted-foreground">
                            <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                              {job.itemCount ?? 0} items
                            </span>
                            <span>•</span>
                            <span className="font-mono tabular-nums font-semibold text-foreground">
                              ${formatMoney(job.totalAmount ?? 0)}
                            </span>
                            {job.detectedPartnerName && (
                              <>
                                <span>•</span>
                                <span className="inline-flex items-center gap-1 text-primary font-semibold" dir="auto">
                                  <Sparkles className="h-2.5 w-2.5" />
                                  {job.detectedPartnerName}
                                </span>
                              </>
                            )}
                            {job.durationMs && (
                              <span className="text-[10px] font-mono text-muted-foreground/70">
                                ({(job.durationMs / 1000).toFixed(1)}s)
                              </span>
                            )}
                          </div>
                        )}

                        {job.status === 'error' && (
                          <p className="text-[11px] text-destructive truncate mt-0.5" title={job.error}>
                            {job.error || 'Failed to extract'}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {job.status === 'queued' && (
                        <>
                          <Badge variant="secondary" className="text-[10px] font-medium">
                            Queued
                          </Badge>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => onRemoveJob(job.id)}
                            className="h-6 w-6 text-muted-foreground hover:text-destructive"
                            title="Remove from queue"
                          >
                            <X className="h-3 w-3" />
                          </Button>
                        </>
                      )}

                      {job.status === 'extracting' && (
                        <Badge variant="info" className="text-[10px] gap-1 font-semibold">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Extracting...
                        </Badge>
                      )}

                      {job.status === 'done' && job.historyId && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            onOpenInvoice(job.historyId!);
                            onOpenChange(false);
                          }}
                          className="h-7 px-2.5 text-[11px] font-semibold rounded-lg gap-1"
                        >
                          <span>Open</span>
                          <ArrowRight className="h-3 w-3" />
                        </Button>
                      )}

                      {job.status === 'error' && (
                        <>
                          <Badge variant="destructive" className="text-[10px] gap-1">
                            <AlertCircle className="h-3 w-3" />
                            Failed
                          </Badge>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => onRetryJob(job.id)}
                            className="h-7 px-2 text-[11px] rounded-lg gap-1"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Retry
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
});
BatchUploadDialog.displayName = 'BatchUploadDialog';
