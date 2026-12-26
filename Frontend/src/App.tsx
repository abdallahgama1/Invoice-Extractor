import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Loader2, Layers } from 'lucide-react';
import { useWorkspace, INVOICE_HISTORY_UPDATED_EVENT } from '@/hooks/useWorkspace';
import { useBatchQueue } from '@/hooks/useBatchQueue';
import { IncircleSidebar, type NavView } from '@/components/layout/IncircleSidebar';
import { IncircleHeader } from '@/components/layout/IncircleHeader';
import { IncircleDashboard } from '@/components/dashboard/IncircleDashboard';
import { BatchUploadDialog, type UploadPresetContext } from '@/components/dashboard/BatchUploadDialog';
import { ControlPanel } from '@/components/workspace/ControlPanel';
import { DataGridPanel } from '@/components/workspace/DataGridPanel';
import { PartnersPage } from '@/components/partners/PartnersPage';
import { DefaultsPage } from '@/components/settings/DefaultsPage';
import { getPartners, initPartnersFromServer, PARTNERS_UPDATED_EVENT, type Partner } from '@/services/partnerService';
import { setLastBillType } from '@/services/billTypeService';
import { LoadingOverlay } from '@/components/Shared/LoadingOverlay';
import { Button } from '@/components/ui/button';
import { ThemeProvider } from '@/components/theme-provider';
import * as api from '@/services/api';

function AppContent() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [currentView, setCurrentView] = useState<NavView>('dashboard');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [historyInvoices, setHistoryInvoices] = useState<any[]>([]);
  const [partnerCount, setPartnerCount] = useState<number>(() => getPartners().length);
  const [isBatchDialogOpen, setIsBatchDialogOpen] = useState<boolean>(false);
  const [uploadPreset, setUploadPreset] = useState<UploadPresetContext | null>(null);

  const batchQueue = useBatchQueue();

  useEffect(() => {
    initPartnersFromServer().then((list) => setPartnerCount(list.length));
    const updateCount = () => setPartnerCount(getPartners().length);
    window.addEventListener(PARTNERS_UPDATED_EVENT, updateCount);
    return () => window.removeEventListener(PARTNERS_UPDATED_EVENT, updateCount);
  }, []);

  const {
    historyId,
    metadata,
    setMetadata,
    lineItems,
    setLineItems,
    invoiceGrandTotal,
    activePartner,
    savePartnerRule,
    sourceImageUrl,
    sourceImageUrls,
    activeImageIndex,
    setActiveImageIndex,
    promptNotes,
    uiStatus,
    saveStatus,
    errorMessage,
    auditNotice,
    clearAuditNotice,
    handleFileUpload,
    handleReExtract,
    loadHistoryItem,
    createNewInvoice,
    clearWorkspace,
    exportToExcel,
    setUiStatus,
    validateAllPrices,
  } = useWorkspace();

  // Load real history records from SQLite database
  const refreshHistory = useCallback(async () => {
    try {
      const data = await api.fetchHistoryList();
      setHistoryInvoices(data || []);
    } catch (err) {
      console.error('Failed to load history list:', err);
    }
  }, []);

  useEffect(() => {
    refreshHistory();
    const handleHistoryUpdated = () => refreshHistory();
    window.addEventListener(INVOICE_HISTORY_UPDATED_EVENT, handleHistoryUpdated);
    return () => window.removeEventListener(INVOICE_HISTORY_UPDATED_EVENT, handleHistoryUpdated);
  }, [refreshHistory]);

  const handleSelectView = useCallback((view: NavView) => {
    if (view === 'dashboard') {
      refreshHistory();
    }
    setCurrentView(view);
  }, [refreshHistory]);

  const openUploadDialog = useCallback((preset: UploadPresetContext | null = null) => {
    setUploadPreset(preset);
    setIsBatchDialogOpen(true);
  }, []);

  const handleOpenDefaultUpload = useCallback(() => openUploadDialog(null), [openUploadDialog]);

  const handleCreateBlankInvoice = useCallback(() => {
    createNewInvoice();
    setCurrentView('workspace');
  }, [createNewInvoice]);

  const handleBackToDashboard = useCallback(() => {
    refreshHistory();
    setCurrentView('dashboard');
  }, [refreshHistory]);

  const handleClearAndBack = useCallback(() => {
    createNewInvoice();
    refreshHistory();
    setCurrentView('dashboard');
  }, [createNewInvoice, refreshHistory]);

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFileUpload(Array.from(e.target.files)).then(() => {
        refreshHistory();
      });
      setCurrentView('workspace');
      e.target.value = '';
    }
  };

  const handleSelectInvoice = useCallback((id: number) => {
    loadHistoryItem(id);
    setCurrentView('workspace');
  }, [loadHistoryItem]);

  const handleDeleteInvoice = useCallback(async (id: number) => {
    if (!confirm('Are you sure you want to delete this invoice record?')) return;
    try {
      await api.deleteHistoryItem(id);
      await refreshHistory();
      if (historyId === id) {
        clearWorkspace();
      }
    } catch (err) {
      console.error('Failed to delete invoice record:', err);
    }
  }, [historyId, clearWorkspace, refreshHistory]);

  const handleBulkDeleteInvoices = useCallback(async (ids: number[]) => {
    if (!confirm(`Are you sure you want to delete ${ids.length} invoice records?`)) return;
    try {
      for (const id of ids) {
        await api.deleteHistoryItem(id);
        if (historyId === id) {
          clearWorkspace();
        }
      }
      await refreshHistory();
    } catch (err) {
      console.error('Failed to delete invoice records:', err);
    }
  }, [historyId, clearWorkspace, refreshHistory]);

  const handleCombineUpload = useCallback((files: File[], opts: { billType: 'OrderBills' | 'SalesBills'; partnerId?: string; promptNotes?: string }) => {
    createNewInvoice();
    handleFileUpload(files, opts.promptNotes, {
      billType: opts.billType,
      partnerId: opts.partnerId,
      forceNew: true,
    });
    setCurrentView('workspace');
  }, [createNewInvoice, handleFileUpload]);

  const getOverlayMessage = () => {
    if (uiStatus === 'extracting') return 'Analyzing invoice structure and extracting line items with Gemini Vision...';
    if (uiStatus === 'compiling') return 'Formatting data schema and compiling Excel spreadsheet...';
    return undefined;
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground antialiased font-sans transition-colors duration-200">
      {/* Hidden File Input accessible globally */}
      <input 
        id="main-file-input"
        type="file" 
        multiple
        ref={fileInputRef} 
        onChange={onFileChange} 
        accept="image/*,application/pdf,.xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        className="hidden" 
      />

      {/* Non-blocking AI Loading Toast */}
      {(uiStatus === 'extracting' || uiStatus === 'compiling') && (
        <LoadingOverlay 
          message={getOverlayMessage()} 
          onCancel={() => setUiStatus('idle')}
        />
      )}

      {/* Audit / Learned Alias Extraction Notice */}
      {auditNotice && (
        <div className="fixed top-4 right-4 z-50 px-4 py-3 bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 rounded-2xl shadow-xl flex items-center justify-between gap-3 max-w-lg animate-in slide-in-from-top-2">
          <span className="text-xs font-semibold">{auditNotice}</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={clearAuditNotice}
            className="text-xs text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15 rounded-lg h-6 px-2"
          >
            OK
          </Button>
        </div>
      )}

      {/* Error Notification Toast */}
      {errorMessage && (
        <div className="fixed top-4 right-4 z-50 p-4 bg-destructive/10 border border-destructive/20 text-destructive rounded-2xl shadow-xl flex items-center justify-between gap-4 max-w-md animate-in slide-in-from-top-2">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-destructive animate-ping shrink-0" />
            <span className="text-xs font-semibold">{errorMessage}</span>
          </div>
          <Button 
            variant="ghost" 
            size="sm" 
            onClick={() => window.location.reload()} 
            className="text-xs text-destructive hover:bg-destructive/10 rounded-lg h-7 px-2"
          >
            Dismiss
          </Button>
        </div>
      )}

      {/* Unified Upload Invoices Dialog (Separate Batch or Combine into 1 Invoice) */}
      <BatchUploadDialog
        open={isBatchDialogOpen}
        onOpenChange={setIsBatchDialogOpen}
        preset={uploadPreset}
        jobs={batchQueue.jobs}
        stats={batchQueue.stats}
        onEnqueueFiles={batchQueue.enqueueFiles}
        onCombineUpload={handleCombineUpload}
        onRetryJob={batchQueue.retryJob}
        onRemoveJob={batchQueue.removeJob}
        onClearFinished={batchQueue.clearFinished}
        onOpenInvoice={handleSelectInvoice}
      />

      {/* Non-blocking Floating Batch Progress Pill when dialog is closed */}
      {!isBatchDialogOpen && batchQueue.stats.isRunning && (
        <button
          type="button"
          onClick={() => setIsBatchDialogOpen(true)}
          className="fixed bottom-5 right-5 z-40 flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-card border border-primary/30 shadow-xl hover:border-primary/60 transition-all cursor-pointer animate-in slide-in-from-bottom-2"
        >
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <div className="flex flex-col text-left">
            <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-primary" />
              Batch Extracting: {batchQueue.stats.done + batchQueue.stats.error} / {batchQueue.stats.total}
            </span>
            <span className="text-[10px] text-muted-foreground">
              Click to view progress or open finished invoices
            </span>
          </div>
        </button>
      )}

      {/* 1. Incircle Left Navigation Sidebar */}
      <IncircleSidebar
        currentView={currentView}
        onSelectView={handleSelectView}
        invoiceCount={historyInvoices.length}
        partnerCount={partnerCount}
      />

      {/* 2. Main Viewport */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-background">
        {/* Top Header */}
        <IncircleHeader
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        {/* Scrollable Viewport — pure Obsidian Black / Soft Paper canvas so elevated cards lift cleanly */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-5 bg-background">
          {currentView === 'dashboard' ? (
            /* Real Invoices Dashboard with Full Table */
            <IncircleDashboard
              onSelectInvoice={handleSelectInvoice}
              onDeleteInvoice={handleDeleteInvoice}
              onBulkDeleteInvoices={handleBulkDeleteInvoices}
              onRefreshHistory={refreshHistory}
              historyInvoices={historyInvoices}
              onUploadClick={handleOpenDefaultUpload}
              onBatchUploadClick={handleOpenDefaultUpload}
              onCreateBlankClick={handleCreateBlankInvoice}
              batchRunningCount={batchQueue.stats.queued + batchQueue.stats.extracting}
              searchQuery={searchQuery}
            />
          ) : currentView === 'partners' ? (
            /* Dedicated Partners (Suppliers & Customers) Directory */
            <PartnersPage
              onSelectPartnerForStudio={(partner: Partner) => {
                if (partner.type === 'supplier') {
                  setLastBillType('OrderBills');
                  openUploadDialog({
                    billType: 'OrderBills',
                    partnerId: partner.code,
                    promptNotes: partner.aiPromptNotes || '',
                  });
                } else if (partner.type === 'customer') {
                  setLastBillType('SalesBills');
                  openUploadDialog({
                    billType: 'SalesBills',
                    partnerId: partner.code,
                    promptNotes: partner.aiPromptNotes || '',
                  });
                } else {
                  createNewInvoice();
                  setMetadata(prev => ({ ...prev, orderAgentId: partner.code, salesAgentId: partner.code }));
                  setCurrentView('workspace');
                }
              }}
              onOpenInvoiceStudio={() => openUploadDialog(null)}
            />
          ) : currentView === 'defaults' ? (
            /* Default Values Settings Page */
            <DefaultsPage />
          ) : (
            /* Invoice Editor Workspace */
            <div className="flex flex-col h-full gap-4 w-full">
              {/* Full Width Enhanced ERP Destination Metadata Banner */}
              <ControlPanel
                metadata={metadata}
                setMetadata={setMetadata}
                uiStatus={uiStatus}
                saveStatus={saveStatus}
                historyId={historyId}
                onBackToDashboard={handleBackToDashboard}
                onClearWorkspace={handleClearAndBack}
                hasLineItems={lineItems.length > 0}
              />

              {/* Line Items Data Grid Panel - Full Width */}
              <div className="flex-1 flex flex-col h-[calc(100vh-13.5rem)] min-h-[480px] overflow-hidden">
                <DataGridPanel
                  lineItems={lineItems}
                  setLineItems={setLineItems}
                  uiStatus={uiStatus}
                  billType={metadata.billType}
                  invoiceGrandTotal={invoiceGrandTotal}
                  activePartner={activePartner}
                  onSavePartnerRule={savePartnerRule}
                  sourceImageUrl={sourceImageUrl}
                  sourceImageUrls={sourceImageUrls}
                  activeImageIndex={activeImageIndex}
                  onSelectImageIndex={setActiveImageIndex}
                  onFileUpload={(files) => handleFileUpload(files)}
                  onExportClick={exportToExcel}
                  promptNotes={promptNotes}
                  onReExtract={handleReExtract}
                  canReExtract={Boolean(historyId && (sourceImageUrls.length > 0 || sourceImageUrl))}
                  onRevalidateMaster={validateAllPrices}
                />
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function App() {
  return (
    <ThemeProvider defaultTheme="system" storageKey="invoice_extractor_theme">
      <AppContent />
    </ThemeProvider>
  );
}

export default App;
