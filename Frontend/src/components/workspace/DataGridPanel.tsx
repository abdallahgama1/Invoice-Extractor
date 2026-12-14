import React, { useState, useMemo } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import type { LineItem } from '@/hooks/useWorkspace';
import { Plus, Trash2, DollarSign, Package, Layers, FileSpreadsheet, FileImage, UploadCloud, AlertTriangle } from 'lucide-react';
import { ImagePanel } from '@/components/workspace/ImagePanel';
import { normalizeArabicNumerals, normalizeLocalBarcode } from '@/lib/utils';

interface DataGridPanelProps {
  lineItems: LineItem[];
  setLineItems: React.Dispatch<React.SetStateAction<LineItem[]>>;
  uiStatus: string;
  sourceImageUrl?: string | null;
  sourceImageUrls?: string[];
  activeImageIndex?: number;
  onSelectImageIndex?: (index: number) => void;
  onFileUpload?: (files: File | File[]) => void;
  onExportClick?: () => void;
}

export const DataGridPanel: React.FC<DataGridPanelProps> = ({ 
  lineItems, 
  setLineItems, 
  uiStatus, 
  sourceImageUrl, 
  sourceImageUrls = [], 
  activeImageIndex = 0, 
  onSelectImageIndex,
  onFileUpload,
  onExportClick,
}) => {
  const disabled = uiStatus !== 'idle';

  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());

  const handleCellChange = (index: number, field: keyof LineItem, value: string) => {
    setLineItems(prev => {
      const newItems = [...prev];
      const item = { ...newItems[index] };
      
      if (field === 'price' || field === 'quantity') {
        const normalized = normalizeArabicNumerals(value);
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
  };

  const handleAddRow = () => {
    const newItem: LineItem = {
      id: `manual-${Date.now()}`,
      barcode: '',
      product_name: '',
      quantity: 1,
      price: 0,
    };
    setLineItems(prev => [...prev, newItem]);
  };

  const handleDeleteRow = (index: number) => {
    setLineItems(prev => prev.filter((_, idx) => idx !== index));
    setSelectedIndices(prev => {
      const newSet = new Set(prev);
      newSet.delete(index);
      return newSet;
    });
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIndices(new Set(lineItems.map((_, i) => i)));
    } else {
      setSelectedIndices(new Set());
    }
  };

  const handleSelectRow = (index: number, checked: boolean) => {
    setSelectedIndices(prev => {
      const newSet = new Set(prev);
      if (checked) newSet.add(index);
      else newSet.delete(index);
      return newSet;
    });
  };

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

  const images = sourceImageUrls && sourceImageUrls.length > 0 
    ? sourceImageUrls 
    : (sourceImageUrl ? [sourceImageUrl] : []);
  const hasImages = images.length > 0;

  // Calculate totals & missing master items
  const { totalQuantity, totalAmount, notFoundCount } = useMemo(() => {
    return lineItems.reduce(
      (acc, item) => {
        const qty = Number(item.quantity) || 0;
        const price = Number(item.price) || 0;
        acc.totalQuantity += qty;
        acc.totalAmount += qty * price;
        if (item.masterFound === false) {
          acc.notFoundCount += 1;
        }
        return acc;
      },
      { totalQuantity: 0, totalAmount: 0, notFoundCount: 0 }
    );
  }, [lineItems]);

  return (
    <Card className="flex flex-col h-full bg-card border-border rounded-2xl overflow-hidden shadow-sm flex-1 min-h-[360px] transition-all">
      {/* Header Bar */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-card shrink-0">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
            <FileSpreadsheet className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-foreground tracking-tight">Extracted Line Items</h3>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {selectedIndices.size > 0 && (
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDeleteSelected}
              disabled={disabled}
              className="gap-1.5 h-8 text-xs font-semibold rounded-xl animate-in fade-in zoom-in duration-200"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete {selectedIndices.size}
            </Button>
          )}

          {hasImages && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowDocModal(true)}
              className="gap-1.5 h-8 text-xs font-semibold rounded-xl"
              title="Preview original uploaded invoice document"
            >
              <FileImage className="h-3.5 w-3.5 text-primary" />
              <span>Source Document</span>
              <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-mono">
                {images.length} {images.length === 1 ? 'Page' : 'Pages'}
              </Badge>
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={handleAddRow}
            disabled={disabled}
            className="gap-1.5 h-8 text-xs font-semibold rounded-xl"
          >
            <Plus className="h-3.5 w-3.5 text-muted-foreground" />
            Add Row
          </Button>

          {onExportClick && (
            <Button
              variant="outline"
              size="sm"
              onClick={onExportClick}
              disabled={disabled || lineItems.length === 0}
              className="gap-1.5 h-8 text-xs font-semibold rounded-xl text-emerald-600 dark:text-emerald-400 border-emerald-500/20 bg-emerald-500/5 hover:bg-emerald-500/10"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Export Excel</span>
            </Button>
          )}

          {notFoundCount > 0 && (
            <Badge
              variant="destructive"
              className="text-xs font-bold px-2.5 py-1 gap-1.5 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 hover:bg-rose-500/20"
              title="Items highlighted in red were not found in the Master Product Sheet"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>{notFoundCount} Not Found</span>
            </Badge>
          )}

          <Badge variant="secondary" className="text-xs font-mono font-bold px-3 py-1">
            {lineItems.length} items
          </Badge>
        </div>
      </div>
      
      {/* Table Container */}
      <div className="flex-1 overflow-auto bg-card">
        <Table>
          <TableHeader className="bg-muted/30 sticky top-0 z-10 border-b border-border">
            <TableRow className="border-b-0 hover:bg-transparent">
              <TableHead className="w-[40px] text-center p-0 align-middle">
                <input
                  type="checkbox"
                  checked={lineItems.length > 0 && selectedIndices.size === lineItems.length}
                  onChange={(e) => handleSelectAll(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-border text-primary focus:ring-primary accent-primary cursor-pointer translate-y-[2px]"
                  title="Select All"
                />
              </TableHead>
              <TableHead className="w-[50px] text-center text-[11px] font-bold text-muted-foreground uppercase tracking-wider">#</TableHead>
              <TableHead className="w-[220px] text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Barcode / SKU</TableHead>
              <TableHead className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Product Description</TableHead>
              <TableHead className="w-[90px] text-right text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Qty</TableHead>
              <TableHead className="w-[110px] text-right text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Price ($)</TableHead>
              <TableHead className="w-[120px] text-right text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Total ($)</TableHead>
              <TableHead className="w-[48px]"></TableHead>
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
              lineItems.map((item, index) => {
                const lineTotal = (Number(item.quantity) || 0) * (Number(item.price) || 0);
                const isNotFound = item.masterFound === false;

                return (
                  <TableRow
                    key={item.id || index}
                    className={`transition-colors group ${
                      isNotFound
                        ? 'bg-rose-500/10 hover:bg-rose-500/15'
                        : selectedIndices.has(index)
                        ? 'bg-primary/5'
                        : 'hover:bg-muted/40'
                    }`}
                  >
                    <TableCell className="p-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={selectedIndices.has(index)}
                        onChange={(e) => handleSelectRow(index, e.target.checked)}
                        className="w-3.5 h-3.5 rounded border-border text-primary focus:ring-primary accent-primary cursor-pointer translate-y-[2px]"
                      />
                    </TableCell>
                    <TableCell className={`p-2.5 text-center text-xs font-mono ${isNotFound ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-muted-foreground'}`}>
                      {String(index + 1).padStart(2, '0')}
                    </TableCell>

                    <TableCell className="p-2">
                      <div className="flex items-center gap-1.5">
                        <Input 
                          value={item.barcode} 
                          onChange={(e) => handleCellChange(index, 'barcode', e.target.value)}
                          disabled={disabled}
                          placeholder="Barcode..."
                          className={`h-8 bg-transparent border-transparent hover:border-border focus:bg-background focus:border-ring transition-all text-xs font-mono font-medium placeholder:text-muted-foreground/40 rounded-lg shadow-none ${
                            isNotFound ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-primary'
                          }`}
                        />
                        {isNotFound && (
                          <span
                            title="Barcode not found in Master Product Sheet"
                            className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/25"
                          >
                            <AlertTriangle className="h-2.5 w-2.5" />
                            Missing
                          </span>
                        )}
                      </div>
                    </TableCell>

                    <TableCell className="p-2">
                      <Input 
                        value={item.product_name} 
                        onChange={(e) => handleCellChange(index, 'product_name', e.target.value)}
                        disabled={disabled}
                        placeholder="Item description..."
                        className={`h-8 bg-transparent border-transparent hover:border-border focus:bg-background focus:border-ring transition-all text-xs font-medium placeholder:text-muted-foreground/40 rounded-lg shadow-none ${
                          isNotFound ? 'text-rose-600 dark:text-rose-400' : 'text-foreground'
                        }`}
                      />
                    </TableCell>

                    <TableCell className="p-2">
                      <Input 
                        type="number"
                        min="1"
                        value={item.quantity} 
                        onChange={(e) => handleCellChange(index, 'quantity', e.target.value)}
                        disabled={disabled}
                        className={`h-8 text-right bg-transparent border-transparent hover:border-border focus:bg-background focus:border-ring transition-all text-xs font-semibold rounded-lg shadow-none ${
                          isNotFound ? 'text-rose-600 dark:text-rose-400' : 'text-foreground'
                        }`}
                      />
                    </TableCell>

                    <TableCell className="p-2">
                      <Input 
                        type="number"
                        step="0.01"
                        min="0"
                        value={item.price} 
                        onChange={(e) => handleCellChange(index, 'price', e.target.value)}
                        disabled={disabled}
                        className={`h-8 text-right bg-transparent border-transparent hover:border-border focus:bg-background focus:border-ring transition-all text-xs font-semibold rounded-lg shadow-none ${
                          isNotFound ? 'text-rose-600 dark:text-rose-400' : 'text-foreground'
                        }`}
                      />
                    </TableCell>

                    <TableCell className={`p-2 text-right pr-4 font-mono text-xs font-bold align-middle ${isNotFound ? 'text-rose-600 dark:text-rose-400' : 'text-foreground'}`}>
                      ${lineTotal.toFixed(2)}
                    </TableCell>

                    <TableCell className="p-2 text-center">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDeleteRow(index)}
                        disabled={disabled}
                        title="Delete line item"
                        className="opacity-0 group-hover:opacity-100 transition-opacity h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Footer Metrics Summary */}
      <div className="bg-muted/30 border-t border-border px-6 py-3.5 shrink-0 flex flex-col sm:flex-row justify-between items-center gap-3">
        <div className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          Extraction Summary
        </div>

        <div className="flex items-center gap-3 sm:gap-4">
          {/* Item Count */}
          <div className="flex items-center gap-2 bg-card px-3 py-1.5 rounded-xl border border-border shadow-xs">
            <Layers className="h-3.5 w-3.5 text-primary" />
            <span className="text-xs text-muted-foreground">Lines:</span>
            <span className="text-xs font-bold text-foreground">{lineItems.length}</span>
          </div>

          {/* Total Quantity */}
          <div className="flex items-center gap-2 bg-card px-3 py-1.5 rounded-xl border border-border shadow-xs">
            <Package className="h-3.5 w-3.5 text-primary" />
            <span className="text-xs text-muted-foreground">Total Qty:</span>
            <span className="text-xs font-bold text-foreground">{totalQuantity}</span>
          </div>

          {/* Grand Total */}
          <Badge variant="success" className="px-3.5 py-1.5 text-xs font-bold gap-1.5 rounded-xl">
            <DollarSign className="h-3.5 w-3.5" />
            <span>Grand Total:</span>
            <span className="text-sm font-extrabold tracking-tight">
              ${totalAmount.toFixed(2)}
            </span>
          </Badge>
        </div>
      </div>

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
    </Card>
  );
};
