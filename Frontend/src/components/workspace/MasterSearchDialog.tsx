import React, { useState, useEffect, useRef } from 'react';
import { Search, Loader2, PackageCheck, X, Tag } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { searchMasterProducts, type MasterSearchResult } from '@/services/api';
import { formatMoney } from '@/lib/utils';

interface MasterSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialQuery: string;
  rowLabel?: string;
  onSelectProduct: (product: MasterSearchResult) => void;
}

export const MasterSearchDialog: React.FC<MasterSearchDialogProps> = ({
  open,
  onOpenChange,
  initialQuery,
  rowLabel,
  onSelectProduct,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<MasterSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (open) {
      setQuery(initialQuery || '');
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 40);
    } else {
      setResults([]);
    }
  }, [open, initialQuery]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }

    const reqId = ++requestIdRef.current;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const data = await searchMasterProducts(trimmed, 30);
        if (requestIdRef.current === reqId) {
          setResults(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error('Master catalog search failed:', err);
        if (requestIdRef.current === reqId) {
          setResults([]);
        }
      } finally {
        if (requestIdRef.current === reqId) {
          setLoading(false);
        }
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [open, query]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl p-0 overflow-hidden flex flex-col max-h-[82vh] rounded-2xl border-border bg-card">
        <DialogHeader className="px-5 py-4 border-b border-border bg-muted/30">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Search className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-sm font-bold text-foreground">
                Search Master Product Catalog
              </DialogTitle>
              <DialogDescription className="text-[11px] text-muted-foreground truncate">
                {rowLabel
                  ? `Pick the matching master product for ${rowLabel}`
                  : 'Search all master products by Arabic/English name or barcode'}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Search Input Bar */}
        <div className="p-4 border-b border-border bg-background/60">
          <div className="relative">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              dir="auto"
              placeholder="Type barcode (e.g. 697893, 8-BR-6) or Arabic/English product name..."
              className="h-10 pl-9 pr-16 rounded-xl text-xs bg-background"
            />
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />}
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                  title="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between mt-2 text-[11px] text-muted-foreground">
            <span>Tip: Try 2–3 keywords (e.g. &quot;ميبلين فت مي 102&quot; or part of the barcode)</span>
            {query.trim() && !loading && (
              <Badge variant="secondary" className="text-[10px] font-mono py-0">
                {results.length} {results.length === 1 ? 'match' : 'matches'}
              </Badge>
            )}
          </div>
        </div>

        {/* Results List */}
        <div className="flex-1 overflow-y-auto divide-y divide-border min-h-[260px]">
          {!query.trim() ? (
            <div className="py-14 px-6 text-center text-muted-foreground text-xs">
              Start typing a product name or barcode above to search the entire Master Catalog.
            </div>
          ) : loading && results.length === 0 ? (
            <div className="py-14 px-6 flex flex-col items-center justify-center gap-2 text-muted-foreground text-xs">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              <span>Searching master catalog...</span>
            </div>
          ) : results.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-1">
              <p className="text-xs font-semibold text-foreground">No matching products found</p>
              <p className="text-[11px] text-muted-foreground">
                Try fewer words, check spelling, or search by partial barcode digits.
              </p>
            </div>
          ) : (
            results.map((product) => (
              <button
                key={product.barcode}
                type="button"
                onClick={() => {
                  onSelectProduct(product);
                  onOpenChange(false);
                }}
                className="w-full px-5 py-3 text-left hover:bg-accent/60 transition-colors flex items-center justify-between gap-4 cursor-pointer group"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-semibold text-xs text-foreground group-hover:underline">
                      {product.barcode}
                    </span>
                    {product.category && (
                      <Badge
                        variant="outline"
                        className="text-[10px] py-0 px-1.5 font-medium gap-1 text-muted-foreground"
                      >
                        <Tag className="h-2.5 w-2.5" />
                        <span dir="auto">{product.category}</span>
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs font-medium text-foreground truncate" dir="auto">
                    {product.item_name || 'Unnamed product'}
                  </p>
                </div>

                <div className="shrink-0 flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-[11px] font-mono tabular-nums font-bold text-foreground">
                      Cost: {formatMoney(product.cost_price || 0)}
                    </div>
                    {Number(product.selling_price) > 0 && (
                      <div className="text-[10px] font-mono tabular-nums text-muted-foreground">
                        Sell: {formatMoney(product.selling_price)}
                      </div>
                    )}
                  </div>
                  <div className="h-7 w-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center opacity-70 group-hover:opacity-100">
                    <PackageCheck className="h-3.5 w-3.5" />
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
