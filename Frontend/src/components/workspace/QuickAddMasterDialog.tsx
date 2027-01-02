import React, { useState, useEffect } from 'react';
import { PackagePlus, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { addMasterProduct } from '@/services/api';
import { normalizeArabicNumerals, normalizeLocalBarcode } from '@/lib/utils';

export interface QuickAddMasterSeed {
  rowIndex: number;
  barcode: string;
  productName: string;
  price: number;
}

interface QuickAddMasterDialogProps {
  seed: QuickAddMasterSeed | null;
  onClose: () => void;
  onAdded: (product: { barcode: string; item_name: string; cost_price: number }, rowIndex: number) => void;
}

export const QuickAddMasterDialog: React.FC<QuickAddMasterDialogProps> = ({
  seed,
  onClose,
  onAdded,
}) => {
  const [barcode, setBarcode] = useState('');
  const [itemName, setItemName] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [category, setCategory] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (seed) {
      setBarcode(seed.barcode || '');
      setItemName(seed.productName || '');
      setCostPrice(seed.price > 0 ? String(seed.price) : '');
      setSellingPrice('');
      setCategory('');
      setError(null);
    }
  }, [seed]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!seed) return;

    const cleanBarcode = normalizeLocalBarcode(normalizeArabicNumerals(barcode)).replace(/\s+/g, '').trim();
    if (!cleanBarcode) {
      setError('Please enter a valid barcode / SKU.');
      return;
    }

    const parsedCost = parseFloat(normalizeArabicNumerals(costPrice).replace(/,/g, '')) || 0;
    const parsedSell = parseFloat(normalizeArabicNumerals(sellingPrice).replace(/,/g, '')) || 0;

    try {
      setSaving(true);
      setError(null);
      const res = await addMasterProduct({
        barcode: cleanBarcode,
        item_name: itemName.trim(),
        cost_price: parsedCost,
        selling_price: parsedSell,
        category: category.trim(),
      });
      onAdded(
        {
          barcode: res?.product?.barcode || cleanBarcode,
          item_name: res?.product?.item_name || itemName.trim(),
          cost_price: res?.product?.cost_price ?? parsedCost,
        },
        seed.rowIndex
      );
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || 'Failed to add product to Master Catalog.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={seed !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-md p-0 overflow-hidden rounded-2xl border-border bg-card">
        <DialogHeader className="px-5 py-4 border-b border-border bg-muted/30">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-emerald-500/12 text-emerald-500 flex items-center justify-center">
              <PackagePlus className="h-4 w-4" />
            </div>
            <div>
              <DialogTitle className="text-sm font-bold text-foreground">
                Add Product to Master Catalog
              </DialogTitle>
              <DialogDescription className="text-[11px] text-muted-foreground">
                Registers this new SKU in SQLite immediately without re-uploading the Master Sheet
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          {error && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-destructive/10 border border-destructive/25 text-destructive text-xs font-medium">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
              Barcode / SKU
            </Label>
            <Input
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="e.g. 6221105412107 or 8-BR-6"
              className="h-9 font-mono font-semibold text-xs"
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
              Product Name
            </Label>
            <Input
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              dir="auto"
              placeholder="Arabic or English product name..."
              className="h-9 text-xs font-medium"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Master Cost Price
              </Label>
              <Input
                type="text"
                inputMode="decimal"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="0.00"
                className="h-9 font-mono text-xs text-right"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Selling Price (Optional)
              </Label>
              <Input
                type="text"
                inputMode="decimal"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="0.00"
                className="h-9 font-mono text-xs text-right"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
              Category (Optional)
            </Label>
            <Input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              dir="auto"
              placeholder="e.g. Cosmetics, Skincare, Accessories..."
              className="h-9 text-xs"
            />
          </div>

          <DialogFooter className="pt-2 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="h-8 text-xs rounded-xl"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={saving}
              className="h-8 px-3.5 text-xs font-semibold rounded-xl gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              <span>{saving ? 'Saving...' : 'Save to Master'}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
