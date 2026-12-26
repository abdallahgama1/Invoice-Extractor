import React, { useState, useEffect, useMemo, useDeferredValue } from 'react';
import {
  Building2,
  Search,
  Plus,
  RotateCcw,
  Pencil,
  Trash2,
  Check,
  X,
  FileSpreadsheet,
  AlertCircle,
  Hash,
  Phone,
  FileText,
  Sparkles,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  getPartners,
  savePartner,
  deletePartner,
  deletePartners,
  resetPartnersToDefault,
  getNextSuggestedCode,
  normalizeArabic,
  PARTNERS_UPDATED_EVENT,
  type Partner,
} from '@/services/partnerService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';

interface PartnersPageProps {
  onSelectPartnerForStudio?: (partner: Partner) => void;
  onOpenInvoiceStudio?: () => void;
  searchQuery?: string;
  onSearchChange?: (val: string) => void;
}

type TabType = 'all' | 'supplier' | 'customer' | 'agent';

const PARTNERS_PAGE_SIZE = 50;

export const PartnersPage: React.FC<PartnersPageProps> = React.memo(({
  onSelectPartnerForStudio,
  searchQuery: externalSearchQuery,
  onSearchChange: onExternalSearchChange,
}) => {
  const [partners, setPartners] = useState<Partner[]>([]);
  const [activeTab, setActiveTab] = useState<TabType>('all');
  const [localSearchQuery, setLocalSearchQuery] = useState('');
  const searchQuery = externalSearchQuery !== undefined ? externalSearchQuery : localSearchQuery;
  const setSearchQuery = onExternalSearchChange || setLocalSearchQuery;
  const deferredSearch = useDeferredValue(searchQuery);
  const [page, setPage] = useState(1);
  
  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingPartner, setEditingPartner] = useState<Partner | null>(null);

  // Form states
  const [formType, setFormType] = useState<'supplier' | 'customer' | 'agent'>('supplier');
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formTaxNumber, setFormTaxNumber] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formAiPromptNotes, setFormAiPromptNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Bulk Selection State
  const [selectedPartnerIds, setSelectedPartnerIds] = useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<Partner | null>(null);
  // Reset confirmation state
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);

  // Load partners
  const reload = () => {
    setPartners(getPartners());
  };

  useEffect(() => {
    reload();
    const handleUpdate = () => reload();
    window.addEventListener(PARTNERS_UPDATED_EVENT, handleUpdate);
    return () => window.removeEventListener(PARTNERS_UPDATED_EVENT, handleUpdate);
  }, []);

  // Stats calculation
  const totalSuppliers = useMemo(() => partners.filter(p => p.type === 'supplier').length, [partners]);
  const totalCustomers = useMemo(() => partners.filter(p => p.type === 'customer').length, [partners]);
  const totalAgents = useMemo(() => partners.filter(p => p.type === 'agent').length, [partners]);

  // Filtered partners based on tab and search
  const filteredPartners = useMemo(() => {
    let list = partners;
    if (activeTab !== 'all') {
      list = list.filter(p => p.type === activeTab);
    }

    if (!deferredSearch.trim()) return list;

    const qRaw = deferredSearch.toLowerCase().trim();
    const qNorm = normalizeArabic(deferredSearch);

    return list.filter(p => {
      const matchCode = p.code.toLowerCase().includes(qRaw);
      const matchNameRaw = p.name.toLowerCase().includes(qRaw);
      const matchNameNorm = normalizeArabic(p.name).includes(qNorm);
      const matchPhone = p.phone?.toLowerCase().includes(qRaw);
      const matchNotes = p.notes && normalizeArabic(p.notes).includes(qNorm);
      const matchAiRule = p.aiPromptNotes && normalizeArabic(p.aiPromptNotes).includes(qNorm);
      return matchCode || matchNameRaw || matchNameNorm || matchPhone || matchNotes || matchAiRule;
    });
  }, [partners, activeTab, deferredSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredPartners.length / PARTNERS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [activeTab, deferredSearch]);

  const paginatedPartners = useMemo(() => {
    const start = (safePage - 1) * PARTNERS_PAGE_SIZE;
    return filteredPartners.slice(start, start + PARTNERS_PAGE_SIZE);
  }, [filteredPartners, safePage]);

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedPartnerIds(new Set(paginatedPartners.map(p => `${p.code}-${p.type}`)));
    } else {
      setSelectedPartnerIds(new Set());
    }
  };

  const handleSelectPartnerCheckbox = (code: string, type: string, checked: boolean) => {
    const id = `${code}-${type}`;
    setSelectedPartnerIds(prev => {
      const newSet = new Set(prev);
      if (checked) newSet.add(id);
      else newSet.delete(id);
      return newSet;
    });
  };

  const handleBulkDelete = () => {
    if (selectedPartnerIds.size === 0) return;
    if (!confirm(`Are you sure you want to delete ${selectedPartnerIds.size} partners?`)) return;

    const itemsToDelete = Array.from(selectedPartnerIds).map(id => {
      const [code, type] = id.split('-');
      return { code, type: type as 'supplier' | 'customer' | 'agent' };
    });
    deletePartners(itemsToDelete);
    setSelectedPartnerIds(new Set());
  };

  // Handle open create modal
  const handleOpenCreate = () => {
    setModalMode('create');
    setEditingPartner(null);
    const targetType = activeTab === 'all' ? 'supplier' : activeTab;
    setFormType(targetType);
    setFormCode(getNextSuggestedCode(targetType));
    setFormName('');
    setFormPhone('');
    setFormTaxNumber('');
    setFormNotes('');
    setFormAiPromptNotes('');
    setFormError(null);
    setIsModalOpen(true);
  };

  // Handle open edit modal
  const handleOpenEdit = (partner: Partner) => {
    setModalMode('edit');
    setEditingPartner(partner);
    setFormType(partner.type);
    setFormCode(partner.code);
    setFormName(partner.name);
    setFormPhone(partner.phone || '');
    setFormTaxNumber(partner.taxNumber || '');
    setFormNotes(partner.notes || '');
    setFormAiPromptNotes(partner.aiPromptNotes || '');
    setFormError(null);
    setIsModalOpen(true);
  };

  // When type changes in create mode, auto-suggest next code
  const handleTypeChange = (newType: 'supplier' | 'customer' | 'agent') => {
    setFormType(newType);
    if (modalMode === 'create') {
      setFormCode(getNextSuggestedCode(newType));
    }
  };

  // Form submit
  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = formCode.trim();
    const name = formName.trim();

    if (!code) {
      setFormError('Partner Code (ID) is required.');
      return;
    }
    if (!name) {
      setFormError('Partner Name is required.');
      return;
    }

    // Check for duplicate code in create mode
    if (modalMode === 'create') {
      const exists = partners.some(p => p.code === code && p.type === formType);
      if (exists) {
        setFormError(`A ${formType} with code ${code} already exists.`);
        return;
      }
    }

    const partner: Partner = {
      code,
      name,
      type: formType,
      phone: formPhone.trim() || undefined,
      taxNumber: formTaxNumber.trim() || undefined,
      notes: formNotes.trim() || undefined,
      aiPromptNotes: formAiPromptNotes.trim() || undefined,
      isCustom: true,
    };

    savePartner(partner);
    setIsModalOpen(false);
  };

  // Delete handler
  const confirmDelete = () => {
    if (!deleteTarget) return;
    deletePartner(deleteTarget.code, deleteTarget.type);
    setDeleteTarget(null);
  };

  // Reset to defaults
  const confirmReset = () => {
    resetPartnersToDefault();
    setIsResetConfirmOpen(false);
  };

  return (
    <div className="space-y-4 w-full pb-12 animate-in fade-in duration-150">
      {/* 1. Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-foreground tracking-tight">
              Suppliers & Customers Directory
            </h1>
            <Badge variant="secondary" className="font-mono text-xs">
              {partners.length} Total
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Manage vendors, clients, and branches mapped to ERP destination tables
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selectedPartnerIds.size > 0 && (
            <Button
              variant="destructive"
              size="sm"
              onClick={handleBulkDelete}
              className="gap-1.5 rounded-xl font-semibold text-xs shadow-xs animate-in fade-in zoom-in duration-200"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete {selectedPartnerIds.size}</span>
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsResetConfirmOpen(true)}
            className="gap-1.5 rounded-xl font-semibold text-xs text-muted-foreground hover:text-foreground"
            title="Reset directory back to initial ERP seed data"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Seed Data</span>
          </Button>

          <Button
            size="sm"
            onClick={handleOpenCreate}
            className="gap-1.5 rounded-xl font-semibold text-xs shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add New Partner</span>
          </Button>
        </div>
      </div>

      {/* 2. Unified Directory Table Container */}
      <Card className="overflow-hidden border-border bg-card shadow-sm rounded-2xl">
        {/* Integrated Toolbar: Shadcn Tabs on Left + Search on Right */}
        <div className="p-3 sm:p-4 border-b border-border flex flex-col md:flex-row md:items-center justify-between gap-3 bg-muted/30">
          {/* Segmented Filter Tabs with live counts */}
          <Tabs
            value={activeTab}
            onValueChange={(val) => setActiveTab(val as TabType)}
            className="w-auto"
          >
            <TabsList className="bg-muted/60 p-1 rounded-xl">
              <TabsTrigger value="all" className="gap-1.5 text-xs">
                <span>All Partners</span>
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-mono">
                  {partners.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="supplier" className="gap-1.5 text-xs">
                <span>Suppliers (موردين)</span>
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-mono">
                  {totalSuppliers}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="customer" className="gap-1.5 text-xs">
                <span>Customers (عملاء)</span>
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-mono">
                  {totalCustomers}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="agent" className="gap-1.5 text-xs">
                <span>Agents (وكلاء)</span>
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-mono">
                  {totalAgents}
                </Badge>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {/* Inline Search Box (hidden when controlled by global context-aware header) */}
          {externalSearchQuery === undefined && (
            <div className="relative w-full md:w-80">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by code, name, phone..."
                className="w-full h-9 pl-9 pr-8 text-xs bg-background border-input rounded-xl text-foreground placeholder:text-muted-foreground"
              />
              {searchQuery && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7 text-muted-foreground hover:text-foreground"
                >
                  <X className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Directory Table */}
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-muted/20">
              <TableRow className="border-b border-border">
                <TableHead className="w-12 text-center p-0 align-middle">
                  <input
                    type="checkbox"
                    checked={paginatedPartners.length > 0 && paginatedPartners.every(p => selectedPartnerIds.has(`${p.code}-${p.type}`))}
                    onChange={(e) => handleSelectAll(e.target.checked)}
                    className="erp-checkbox"
                    title="Select All on Page"
                  />
                </TableHead>
                <TableHead className="w-14 font-semibold text-xs">#</TableHead>
                <TableHead className="w-24 font-semibold text-xs">Code (ID)</TableHead>
                <TableHead className="font-semibold text-xs">Partner / Company Name</TableHead>
                <TableHead className="font-semibold text-xs">Category</TableHead>
                <TableHead className="font-semibold text-xs">Phone / Info</TableHead>
                <TableHead className="font-semibold text-xs text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-border">
              {filteredPartners.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-16 text-center text-muted-foreground">
                    <div className="flex flex-col items-center justify-center gap-3">
                      <div className="h-12 w-12 rounded-2xl bg-muted flex items-center justify-center text-muted-foreground">
                        <Building2 className="w-6 h-6" />
                      </div>
                      <span className="font-semibold text-foreground text-sm">
                        No partners match your criteria
                      </span>
                      <p className="text-xs text-muted-foreground max-w-sm">
                        Try searching by Arabic/English name, numeric code, or phone number, or click &quot;Add New Partner&quot; above.
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                paginatedPartners.map((partner, idx) => {
                  const globalIdx = (safePage - 1) * PARTNERS_PAGE_SIZE + idx;
                  const id = `${partner.code}-${partner.type}`;
                  return (
                    <TableRow key={id} className={`transition-colors group border-b border-border/50 ${selectedPartnerIds.has(id) ? 'bg-primary/[0.08]' : 'even:bg-foreground/[0.014] hover:bg-muted/50'}`}>
                      <TableCell className="text-center">
                        <input
                          type="checkbox"
                          checked={selectedPartnerIds.has(id)}
                          onChange={(e) => handleSelectPartnerCheckbox(partner.code, partner.type, e.target.checked)}
                          className="erp-checkbox"
                        />
                      </TableCell>
                      <TableCell className="text-muted-foreground font-mono tabular-nums text-xs">
                        {String(globalIdx + 1).padStart(2, '0')}
                      </TableCell>

                    <TableCell>
                      <Badge variant="outline" className="font-mono font-bold text-xs bg-background">
                        {partner.code}
                      </Badge>
                    </TableCell>

                    <TableCell>
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-foreground text-[13px]" dir="auto">
                            {partner.name}
                          </span>
                          {partner.aiPromptNotes && (
                            <Badge
                              variant="outline"
                              title={`Saved AI Rule: ${partner.aiPromptNotes}`}
                              className="px-1.5 py-0 text-[10px] font-semibold gap-1 bg-primary/10 text-primary border-primary/25"
                            >
                              <Sparkles className="w-2.5 h-2.5" />
                              AI Rule
                            </Badge>
                          )}
                        </div>
                        {partner.taxNumber && (
                          <span className="text-[11px] text-muted-foreground font-mono">
                            Tax Reg: {partner.taxNumber}
                          </span>
                        )}
                      </div>
                    </TableCell>

                    <TableCell>
                      <Badge
                        variant={
                          partner.type === 'supplier'
                            ? 'info'
                            : partner.type === 'customer'
                            ? 'success'
                            : 'secondary'
                        }
                        className="font-bold text-[11px]"
                      >
                        {partner.type === 'supplier'
                          ? 'Supplier (مورد)'
                          : partner.type === 'customer'
                          ? 'Customer (عميل)'
                          : 'Agent (وكيل)'}
                      </Badge>
                    </TableCell>

                    <TableCell>
                      {partner.phone || partner.notes ? (
                        <div className="flex flex-col text-xs">
                          {partner.phone && (
                            <span className="flex items-center gap-1 text-foreground">
                              <Phone className="w-3 h-3 text-muted-foreground" />
                              {partner.phone}
                            </span>
                          )}
                          {partner.notes && (
                            <span className="text-muted-foreground truncate max-w-[180px]" title={partner.notes}>
                              {partner.notes}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted-foreground/50 italic text-[11px]">-</span>
                      )}
                    </TableCell>

                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {onSelectPartnerForStudio && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => onSelectPartnerForStudio(partner)}
                            className="gap-1 h-7 px-2.5 text-[11px] rounded-lg font-semibold"
                            title="Use in New Invoice"
                          >
                            <FileSpreadsheet className="w-3 h-3 text-primary" />
                            <span>Select</span>
                          </Button>
                        )}

                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleOpenEdit(partner)}
                          className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground"
                          title="Edit Partner"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>

                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteTarget(partner)}
                          className="h-7 w-7 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          title="Delete Partner"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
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
        {filteredPartners.length > PARTNERS_PAGE_SIZE && (
          <div className="px-4 py-3 border-t border-border bg-muted/20 flex items-center justify-between text-xs">
            <span className="text-muted-foreground">
              Showing{' '}
              <strong className="text-foreground font-mono">
                {(safePage - 1) * PARTNERS_PAGE_SIZE + 1}–{Math.min(safePage * PARTNERS_PAGE_SIZE, filteredPartners.length)}
              </strong>{' '}
              of <strong className="text-foreground font-mono">{filteredPartners.length}</strong> partners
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

      {/* 3. Add / Edit Partner Dialog (Shadcn Dialog) */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-lg rounded-2xl">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <Building2 className="w-4 h-4" />
              </div>
              <DialogTitle className="text-sm font-bold">
                {modalMode === 'create' ? 'Add New ERP Partner' : `Edit Partner: ${editingPartner?.name}`}
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs">
              Configure partner category, unique ID code, and company contact metadata.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleFormSubmit} className="space-y-3.5 pt-2">
            {formError && (
              <div className="p-3 bg-destructive/10 border border-destructive/20 text-destructive text-xs rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Type Selector */}
            <div className="space-y-1.5">
              <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Partner Category
              </Label>
              <div className="grid grid-cols-3 gap-2">
                <Button
                  type="button"
                  variant={formType === 'supplier' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => handleTypeChange('supplier')}
                  className="rounded-xl text-xs font-semibold"
                >
                  Supplier (مورد)
                </Button>
                <Button
                  type="button"
                  variant={formType === 'customer' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => handleTypeChange('customer')}
                  className="rounded-xl text-xs font-semibold"
                >
                  Customer (عميل)
                </Button>
                <Button
                  type="button"
                  variant={formType === 'agent' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => handleTypeChange('agent')}
                  className="rounded-xl text-xs font-semibold"
                >
                  Agent (وكيل)
                </Button>
              </div>
            </div>

            {/* Code & Auto-Suggest */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                  <Hash className="w-3 h-3 text-primary" />
                  Partner Code (ID) *
                </Label>
                {modalMode === 'create' && (
                  <button
                    type="button"
                    onClick={() => setFormCode(getNextSuggestedCode(formType))}
                    className="text-[11px] text-primary font-semibold hover:underline cursor-pointer"
                  >
                    Auto-suggest next code
                  </button>
                )}
              </div>
              <Input
                type="text"
                value={formCode}
                onChange={(e) => setFormCode(e.target.value)}
                placeholder="e.g. 115"
                className="h-9 font-mono font-bold"
                required
              />
            </div>

            {/* Name */}
            <div className="space-y-1.5">
              <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Partner Name (Arabic or English) *
              </Label>
              <Input
                type="text"
                dir="auto"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. شركة الأمل للمستلزمات / Branch City"
                className="h-9 font-semibold"
                required
              />
            </div>

            {/* Contact Phone & Tax Number */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                  <Phone className="w-3 h-3 text-muted-foreground" />
                  Phone (Optional)
                </Label>
                <Input
                  type="text"
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  placeholder="e.g. 01000000000"
                  className="h-9"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                  <FileText className="w-3 h-3 text-muted-foreground" />
                  Tax Reg No. (Optional)
                </Label>
                <Input
                  type="text"
                  value={formTaxNumber}
                  onChange={(e) => setFormTaxNumber(e.target.value)}
                  placeholder="e.g. 100-200-300"
                  className="h-9"
                />
              </div>
            </div>

            {/* Notes */}
            <div className="space-y-1.5">
              <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Notes / Description (Optional)
              </Label>
              <Input
                type="text"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Additional delivery address or billing notes..."
                className="h-9"
              />
            </div>

            {/* AI Extraction Rule */}
            <div className="space-y-1.5">
              <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="w-3 h-3 text-primary" />
                AI Extraction Rule (Optional)
              </Label>
              <textarea
                value={formAiPromptNotes}
                onChange={(e) => setFormAiPromptNotes(e.target.value)}
                rows={3}
                dir="auto"
                placeholder="e.g. Notice that the barcode is the second column from the right. Ignore bonus items with 0 total."
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-ring/40 resize-y min-h-[72px]"
              />
              <p className="text-[10px] text-muted-foreground">
                Automatically pre-fills AI Prompt Notes whenever this partner is selected for invoice extraction.
              </p>
            </div>

            <DialogFooter className="pt-3 border-t border-border gap-2 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsModalOpen(false)}
                className="rounded-xl text-xs font-semibold"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="rounded-xl text-xs font-semibold gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{modalMode === 'create' ? 'Save Partner' : 'Update Partner'}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 4. Delete Confirmation Dialog (Shadcn Dialog) */}
      <Dialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-sm rounded-2xl text-center">
          <div className="h-10 w-10 rounded-2xl bg-destructive/10 text-destructive flex items-center justify-center mx-auto mb-1">
            <Trash2 className="w-5 h-5" />
          </div>
          <DialogHeader className="text-center sm:text-center space-y-1">
            <DialogTitle className="text-sm font-bold">Delete Partner?</DialogTitle>
            <DialogDescription className="text-xs">
              Are you sure you want to remove <strong className="text-foreground">{deleteTarget?.name}</strong> (Code: {deleteTarget?.code})?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:justify-center gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              className="rounded-xl text-xs font-semibold"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={confirmDelete}
              className="rounded-xl text-xs font-semibold"
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 5. Reset Confirmation Dialog (Shadcn Dialog) */}
      <Dialog open={isResetConfirmOpen} onOpenChange={setIsResetConfirmOpen}>
        <DialogContent className="max-w-sm rounded-2xl text-center">
          <div className="h-10 w-10 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto mb-1">
            <RotateCcw className="w-5 h-5" />
          </div>
          <DialogHeader className="text-center sm:text-center space-y-1">
            <DialogTitle className="text-sm font-bold">Reset to ERP Defaults?</DialogTitle>
            <DialogDescription className="text-xs">
              This will restore the original ERP seed partners. Any custom changes will be reverted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:justify-center gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsResetConfirmOpen(false)}
              className="rounded-xl text-xs font-semibold"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="default"
              onClick={confirmReset}
              className="rounded-xl text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white"
            >
              Reset All
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
});
PartnersPage.displayName = 'PartnersPage';
