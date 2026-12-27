import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Search, ChevronDown, Check, Plus, X } from 'lucide-react';
import { getPartners, savePartner, normalizeArabic, PARTNERS_UPDATED_EVENT, type Partner } from '@/services/partnerService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface PartnerComboboxProps {
  type: 'supplier' | 'customer' | 'agent';
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

export const PartnerCombobox: React.FC<PartnerComboboxProps> = ({
  type,
  value,
  onChange,
  disabled = false,
  placeholder = 'Select or search...',
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [partnerList, setPartnerList] = useState<Partner[]>(() => getPartners(type));
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [newName, setNewName] = useState('');

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Sync when type changes or partners update
  const reloadPartners = React.useCallback(() => {
    setPartnerList(getPartners(type));
  }, [type]);

  const prevTypeRef = useRef(type);
  useEffect(() => {
    if (prevTypeRef.current !== type) {
      prevTypeRef.current = type;
      reloadPartners();
    }
    const handleUpdate = () => reloadPartners();
    window.addEventListener(PARTNERS_UPDATED_EVENT, handleUpdate);
    return () => window.removeEventListener(PARTNERS_UPDATED_EVENT, handleUpdate);
  }, [type, reloadPartners]);

  // Handle click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setIsAddingNew(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Focus search input on open
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
    } else {
      setSearch('');
      setIsAddingNew(false);
    }
  }, [isOpen]);

  // Find currently selected partner
  const selectedPartner = useMemo(() => {
    return partnerList.find(p => p.code === value) || null;
  }, [partnerList, value]);

  // Filtered partners based on search
  const filtered = useMemo(() => {
    if (!search.trim()) return partnerList;
    const qRaw = search.toLowerCase().trim();
    const qNorm = normalizeArabic(search);
    return partnerList.filter(p => {
      const codeMatch = p.code.toLowerCase().includes(qRaw);
      const nameRawMatch = p.name.toLowerCase().includes(qRaw);
      const nameNormMatch = normalizeArabic(p.name).includes(qNorm);
      return codeMatch || nameRawMatch || nameNormMatch;
    });
  }, [partnerList, search]);

  const handleSelect = (code: string) => {
    onChange(code);
    setIsOpen(false);
    setIsAddingNew(false);
  };

  const handleCreateNew = (e: React.FormEvent) => {
    e.preventDefault();
    const code = search.trim();
    if (!code) return;

    const partner: Partner = {
      code,
      name: newName.trim() || `${type === 'supplier' ? 'Supplier' : type === 'customer' ? 'Customer' : 'Agent'} #${code}`,
      type,
    };

    savePartner(partner);
    reloadPartners();
    handleSelect(code);
  };

  const labelType = type === 'supplier' ? 'Supplier' : type === 'customer' ? 'Customer' : 'Agent';
  const displayPartnerName = selectedPartner
    ? selectedPartner.name.replace(
        new RegExp(`\\s*\\(${selectedPartner.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)\\s*$`),
        ''
      )
    : `Custom Code: ${value}`;

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      {/* Trigger Button */}
      <div
        onClick={() => !disabled && setIsOpen(!isOpen)}
        className={`w-full h-9 px-2.5 rounded-xl bg-background border border-input text-xs font-medium text-foreground flex items-center justify-between gap-1.5 cursor-pointer transition-all shadow-xs ${
          disabled ? 'opacity-50 cursor-not-allowed bg-muted' : 'hover:border-ring/40'
        } ${isOpen ? 'ring-2 ring-ring/30 border-ring' : ''}`}
      >
        <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
          {value ? (
            <>
              <Badge variant="outline" className="font-mono font-bold text-primary bg-primary/10 px-1.5 py-0 text-[11px] shrink-0 border-primary/20">
                {value}
              </Badge>
              <span className="truncate text-foreground font-semibold" dir="auto" title={selectedPartner?.name || value}>
                {displayPartnerName}
              </span>
            </>
          ) : (
            <span className="text-muted-foreground truncate">{placeholder}</span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 text-muted-foreground">
          {value && !disabled && (
            <span
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              className="p-0.5 hover:text-foreground rounded cursor-pointer"
              title="Clear selection"
            >
              <X className="w-3 h-3" />
            </span>
          )}
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180 text-primary' : ''}`} />
        </div>
      </div>

      {/* Dropdown Popover */}
      {isOpen && (
        <div className="absolute left-0 top-full mt-1.5 w-72 sm:w-80 bg-popover text-popover-foreground rounded-2xl border border-border shadow-xl z-50 overflow-hidden select-none">
          {/* Search Header */}
          <div className="p-2.5 border-b border-border bg-muted/40">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${labelType} by code or name...`}
                className="w-full h-8 pl-8 pr-2.5 text-xs bg-background border-input"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* Quick List of Partners */}
          <div className="max-h-56 overflow-y-auto p-1.5 space-y-0.5">
            {filtered.length === 0 ? (
              <div className="py-4 px-3 text-center text-muted-foreground">
                <p className="text-xs font-semibold text-foreground">No matching {labelType} found</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Type any code above to assign or create a new partner.
                </p>
              </div>
            ) : (
              filtered.map((p) => {
                const isSelected = p.code === value;
                return (
                  <div
                    key={`${p.type}-${p.code}`}
                    onClick={() => handleSelect(p.code)}
                    className={`flex items-center justify-between p-2 rounded-xl cursor-pointer ${
                      isSelected
                        ? 'bg-accent text-accent-foreground font-semibold'
                        : 'hover:bg-accent/50 text-foreground'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 pr-2">
                      <Badge
                        variant={isSelected ? 'default' : 'secondary'}
                        className="font-mono font-bold text-[11px] py-0 shrink-0"
                      >
                        {p.code}
                      </Badge>
                      <span className="text-xs truncate" title={p.name}>
                        {p.name}
                      </span>
                    </div>

                    {isSelected && (
                      <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Use or Add Custom Code Action */}
          {search.trim() && (
            <div className="p-2 border-t border-border bg-muted/20">
              {!isAddingNew ? (
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelect(search.trim())}
                    className="flex-1 flex items-center gap-1.5 text-xs text-foreground hover:text-primary font-medium py-1 px-2 rounded-lg hover:bg-accent/40 transition-colors text-left truncate cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="truncate">Use code: <strong className="font-mono">{search.trim()}</strong></span>
                  </button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setIsAddingNew(true);
                      setNewName('');
                    }}
                    className="h-6 text-[11px] text-primary hover:text-primary gap-1 px-2"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Save Name</span>
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleCreateNew} className="flex flex-col gap-2 pt-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-foreground">
                    <span>Save new {labelType} (Code: <span className="font-mono text-primary">{search.trim()}</span>)</span>
                    <button
                      type="button"
                      onClick={() => setIsAddingNew(false)}
                      className="text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                  <Input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Enter company / partner name..."
                    className="h-8 text-xs"
                    autoFocus
                  />
                  <div className="flex justify-end gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setIsAddingNew(false)}
                      className="h-7 text-xs"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      className="h-7 text-xs font-semibold"
                    >
                      Save & Select
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
