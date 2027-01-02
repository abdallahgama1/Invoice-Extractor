import React, { useRef, useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { Loader2, Layers } from 'lucide-react';
import { useWorkspace, INVOICE_HISTORY_UPDATED_EVENT } from '@/hooks/useWorkspace';
import { useBatchQueue } from '@/hooks/useBatchQueue';
import { IncircleSidebar, type NavView } from '@/components/layout/IncircleSidebar';
import { IncircleHeader } from '@/components/layout/IncircleHeader';
import { IncircleDashboard } from '@/components/dashboard/IncircleDashboard';
import type { UploadPresetContext } from '@/components/dashboard/BatchUploadDialog';
import { ControlPanel } from '@/components/workspace/ControlPanel';
import { DataGridPanel } from '@/components/workspace/DataGridPanel';
import { ImagePanel } from '@/components/workspace/ImagePanel';
import { getPartners, initPartnersFromServer, PARTNERS_UPDATED_EVENT, type Partner } from '@/services/partnerService';
import { setLastBillType } from '@/services/billTypeService';
import { LoadingOverlay } from '@/components/Shared/LoadingOverlay';
import { Button } from '@/components/ui/button';
import { ThemeProvider } from '@/components/theme-provider';
import * as api from '@/services/api';

const BatchUploadDialog = lazy(() =>
  import('@/components/dashboard/BatchUploadDialog').then((m) => ({ default: m.BatchUploadDialog }))
);
const PartnersPage = lazy(() =>
  import('@/components/partners/PartnersPage').then((m) => ({ default: m.PartnersPage }))
);
const ReportsPage = lazy(() =>
  import('@/components/reports/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const DefaultsPage = lazy(() =>
  import('@/components/settings/DefaultsPage').then((m) => ({ default: m.DefaultsPage }))
);

const LazyViewFallback = () => (
  <div className="flex items-center justify-center py-20 gap-2 text-xs text-muted-foreground">
    <Loader2 className="h-4 w-4 animate-spin text-primary" />
    <span>Loading view...</span>
  </div>
);

const SPLIT_VIEW_KEY = 'incircle_workspace_split_view';
const SPLIT_WIDTH_KEY = 'incircle_workspace_split_pct';

function AppContent() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const [currentView, setCurrentView] = useState<NavView>('dashboard');

  // Independent per-view search states so searching invoices never leaks into line items, partners, or reports
  const [dashboardSearch, setDashboardSearch] = useState<string>('');
  const [workspaceSearch, setWorkspaceSearch] = useState<string>('');
  const [partnerSearch, setPartnerSearch] = useState<string>('');
  const [reportSearch, setReportSearch] = useState<string>('');

  const [historyInvoices, setHistoryInvoices] = useState<any[]>([]);
  const [reviewQueueIds, setReviewQueueIds] = useState<number[]>([]);
  const [partnerCount, setPartnerCount] = useState<number>(() => getPartners().length);
  const [isBatchDialogOpen, setIsBatchDialogOpen] = useState<boolean>(false);
  const [uploadPreset, setUploadPreset] = useState<UploadPresetContext | null>(null);

  // Side-by-side Split View state (persisted in localStorage)
  const [isSplitView, setIsSplitView] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SPLIT_VIEW_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [splitRightPct, setSplitRightPct] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(SPLIT_WIDTH_KEY));
      return saved >= 26 && saved <= 58 ? saved : 40;
    } catch {
      return 40;
    }
  });
  const [isResizingSplit, setIsResizingSplit] = useState<boolean>(false);
  const [openDocModalSignal, setOpenDocModalSignal] = useState<number>(0);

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
    canUndo,
    canRedo,
    undoLineItems,
    redoLineItems,
    flushPendingSave,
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

  const toggleSplitView = useCallback(() => {
    setIsSplitView(prev => {
      const next = !prev;
      try {
        localStorage.setItem(SPLIT_VIEW_KEY, String(next));
      } catch {}
      return next;
    });
  }, []);

  // Drag-resize handler for the Split View divider
  const handleStartSplitResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizingSplit(true);

    const onMouseMove = (moveEvent: MouseEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rightPx = rect.right - moveEvent.clientX;
      const pct = Math.min(58, Math.max(26, Math.round((rightPx / rect.width) * 100)));
      setSplitRightPct(pct);
    };

    const onMouseUp = () => {
      setIsResizingSplit(false);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      setSplitRightPct(current => {
        try {
          localStorage.setItem(SPLIT_WIDTH_KEY, String(current));
        } catch {}
        return current;
      });
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }, []);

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
    setWorkspaceSearch('');
    createNewInvoice();
    setCurrentView('workspace');
  }, [createNewInvoice]);

  const handleBackToDashboard = useCallback(() => {
    refreshHistory();
    setCurrentView('dashboard');
  }, [refreshHistory]);

  const handleClearAndBack = useCallback(() => {
    setWorkspaceSearch('');
    createNewInvoice();
    refreshHistory();
    setCurrentView('dashboard');
  }, [createNewInvoice, refreshHistory]);

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setWorkspaceSearch('');
      handleFileUpload(Array.from(e.target.files)).then(() => {
        refreshHistory();
      });
      setCurrentView('workspace');
      e.target.value = '';
    }
  };

  const handleSelectInvoice = useCallback(async (id: number, orderedQueueIds?: number[]) => {
    await flushPendingSave();
    setWorkspaceSearch('');
    if (Array.isArray(orderedQueueIds) && orderedQueueIds.length > 0) {
      setReviewQueueIds(orderedQueueIds);
    }
    loadHistoryItem(id);
    setCurrentView('workspace');
  }, [flushPendingSave, loadHistoryItem]);

  const handleNavigateQueueInvoice = useCallback(async (targetId: number) => {
    await flushPendingSave();
    setWorkspaceSearch('');
    loadHistoryItem(targetId);
  }, [flushPendingSave, loadHistoryItem]);

  const handleBulkExportInvoices = useCallback(async (ids: number[]) => {
    try {
      const zipBlob = await api.exportBulkInvoices(ids);
      const today = new Date().toISOString().split('T')[0];
      const url = window.URL.createObjectURL(new Blob([zipBlob], { type: 'application/zip' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Invoices_Export_${today}.zip`);
      document.body.appendChild(link);
      link.click();
      link.parentNode?.removeChild(link);
      window.URL.revokeObjectURL(url);
      await refreshHistory();
    } catch (err) {
      console.error('Failed to bulk export invoices:', err);
      alert('Failed to export selected invoices. Please try again.');
    }
  }, [refreshHistory]);

  // Compute Prev/Next IDs from active Dashboard review queue (falling back to full history list)
  const activeQueue = reviewQueueIds.length > 0
    ? reviewQueueIds
    : historyInvoices.map((inv: any) => inv.id);
  const currentQueueIdx = historyId ? activeQueue.indexOf(historyId) : -1;
  const prevInvoiceId = currentQueueIdx > 0 ? activeQueue[currentQueueIdx - 1] : null;
  const nextInvoiceId =
    currentQueueIdx >= 0 && currentQueueIdx < activeQueue.length - 1
      ? activeQueue[currentQueueIdx + 1]
      : null;
  const queuePositionLabel =
    currentQueueIdx >= 0 && activeQueue.length > 1
      ? `${currentQueueIdx + 1} / ${activeQueue.length}`
      : null;

  // Global Alt+Left / Alt+Right shortcuts inside Workspace to step cleanly through invoices
  useEffect(() => {
    if (currentView !== 'workspace' || uiStatus !== 'idle') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowLeft' && prevInvoiceId !== null) {
        e.preventDefault();
        handleNavigateQueueInvoice(prevInvoiceId);
      } else if (e.key === 'ArrowRight' && nextInvoiceId !== null) {
        e.preventDefault();
        handleNavigateQueueInvoice(nextInvoiceId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentView, uiStatus, prevInvoiceId, nextInvoiceId, handleNavigateQueueInvoice]);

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
    setWorkspaceSearch('');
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

  const activeHeaderSearch =
    currentView === 'workspace'
      ? workspaceSearch
      : currentView === 'partners'
      ? partnerSearch
      : currentView === 'reports'
      ? reportSearch
      : dashboardSearch;

  const handleHeaderSearchChange = useCallback(
    (val: string) => {
      if (currentView === 'workspace') setWorkspaceSearch(val);
      else if (currentView === 'partners') setPartnerSearch(val);
      else if (currentView === 'reports') setReportSearch(val);
      else if (currentView === 'dashboard') setDashboardSearch(val);
    },
    [currentView]
  );

  const hasSourceDocs = sourceImageUrls.length > 0 || Boolean(sourceImageUrl);
  const showEmbeddedSplit = isSplitView && hasSourceDocs;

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

      {/* Unified Upload Invoices Dialog (Lazy-loaded on first open) */}
      {isBatchDialogOpen && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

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
        {/* Slim 56px Context-Aware Top Header */}
        <IncircleHeader
          currentView={currentView}
          searchQuery={activeHeaderSearch}
          onSearchChange={handleHeaderSearchChange}
        />

        {/* Viewport Container: flex-fixed in Workspace so ControlPanel collapse auto-expands the grid with zero double scroll */}
        <main
          className={`flex-1 bg-background p-4 sm:p-5 ${
            currentView === 'workspace' ? 'overflow-hidden flex flex-col min-h-0' : 'overflow-y-auto'
          }`}
        >
          {currentView === 'dashboard' ? (
            <IncircleDashboard
              onSelectInvoice={handleSelectInvoice}
              onDeleteInvoice={handleDeleteInvoice}
              onBulkDeleteInvoices={handleBulkDeleteInvoices}
              onBulkExportInvoices={handleBulkExportInvoices}
              onRefreshHistory={refreshHistory}
              historyInvoices={historyInvoices}
              onUploadClick={handleOpenDefaultUpload}
              onBatchUploadClick={handleOpenDefaultUpload}
              onCreateBlankClick={handleCreateBlankInvoice}
              batchRunningCount={batchQueue.stats.queued + batchQueue.stats.extracting}
              searchQuery={dashboardSearch}
            />
          ) : currentView === 'partners' ? (
            <Suspense fallback={<LazyViewFallback />}>
              <PartnersPage
                searchQuery={partnerSearch}
                onSearchChange={setPartnerSearch}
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
                    setWorkspaceSearch('');
                    createNewInvoice();
                    setMetadata(prev => ({ ...prev, orderAgentId: partner.code, salesAgentId: partner.code }));
                    setCurrentView('workspace');
                  }
                }}
                onOpenInvoiceStudio={() => openUploadDialog(null)}
              />
            </Suspense>
          ) : currentView === 'reports' ? (
            <Suspense fallback={<LazyViewFallback />}>
              <ReportsPage
                searchQuery={reportSearch}
                onSelectInvoice={(id) => handleSelectInvoice(id)}
              />
            </Suspense>
          ) : currentView === 'defaults' ? (
            <Suspense fallback={<LazyViewFallback />}>
              <DefaultsPage />
            </Suspense>
          ) : (
            /* Invoice Editor Workspace with Responsive Collapsible Header & Optional Side-by-Side Split View */
            <div className="flex flex-col flex-1 min-h-0 gap-3.5 w-full">
              <ControlPanel
                metadata={metadata}
                setMetadata={setMetadata}
                uiStatus={uiStatus}
                saveStatus={saveStatus}
                historyId={historyId}
                onBackToDashboard={handleBackToDashboard}
                onClearWorkspace={handleClearAndBack}
                hasLineItems={lineItems.length > 0}
                prevInvoiceId={prevInvoiceId}
                nextInvoiceId={nextInvoiceId}
                queuePositionLabel={queuePositionLabel}
                onNavigateInvoice={handleNavigateQueueInvoice}
              />

              <div
                ref={splitContainerRef}
                className={`flex-1 flex min-h-0 overflow-hidden ${isResizingSplit ? 'select-none cursor-col-resize' : ''}`}
              >
                {/* Left / Main Pane: Virtualized Line Items Grid */}
                <div className="flex-1 min-w-0 flex flex-col min-h-0 overflow-hidden">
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
                    canReExtract={Boolean(historyId && hasSourceDocs)}
                    onRevalidateMaster={validateAllPrices}
                    searchQuery={workspaceSearch}
                    onClearSearch={() => setWorkspaceSearch('')}
                    isSplitView={showEmbeddedSplit}
                    onToggleSplitView={toggleSplitView}
                    openDocModalSignal={openDocModalSignal}
                    canUndo={canUndo}
                    canRedo={canRedo}
                    onUndo={undoLineItems}
                    onRedo={redoLineItems}
                    historyId={historyId}
                    onOpenInvoice={handleNavigateQueueInvoice}
                  />
                </div>

                {/* Desktop Side-by-Side Resizable Source Document Viewer */}
                {showEmbeddedSplit && (
                  <>
                    <div
                      role="separator"
                      aria-orientation="vertical"
                      onMouseDown={handleStartSplitResize}
                      title="Drag to resize Split View"
                      className="hidden lg:flex w-3 shrink-0 items-center justify-center cursor-col-resize group"
                    >
                      <div className="w-1 h-12 rounded-full bg-border group-hover:bg-primary/70 transition-colors" />
                    </div>
                    <div
                      style={{ width: `${splitRightPct}%` }}
                      className="hidden lg:flex shrink-0 flex-col min-h-0 overflow-hidden"
                    >
                      <ImagePanel
                        compact
                        sourceImageUrl={sourceImageUrl}
                        sourceImageUrls={sourceImageUrls}
                        activeImageIndex={activeImageIndex}
                        onSelectImageIndex={setActiveImageIndex}
                        uiStatus={uiStatus}
                        onFileSelect={(files) => handleFileUpload(files)}
                        onExpandModal={() => setOpenDocModalSignal(n => n + 1)}
                        onCloseSplit={toggleSplitView}
                      />
                    </div>
                  </>
                )}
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
