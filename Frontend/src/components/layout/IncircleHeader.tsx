import React, { useEffect, useRef } from 'react';
import { Search, X, SlidersHorizontal } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { AiModelSelector } from '@/components/layout/AiModelSelector';
import { ThemeToggle } from '@/components/theme-toggle';
import type { NavView } from '@/components/layout/IncircleSidebar';

interface IncircleHeaderProps {
  currentView: NavView;
  searchQuery?: string;
  onSearchChange?: (val: string) => void;
}

const SEARCH_PLACEHOLDERS: Record<Exclude<NavView, 'defaults'>, string> = {
  dashboard: 'Search invoices by number, date, or partner...',
  workspace: 'Filter line items by barcode or product name...',
  partners: 'Search partners by code, name, or phone...',
  reports: 'Filter suppliers, branches, or price-hike SKUs...',
};

export const IncircleHeader: React.FC<IncircleHeaderProps> = React.memo(({
  currentView,
  searchQuery = '',
  onSearchChange,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const showSearch = currentView !== 'defaults';

  // Global Ctrl+K shortcut to jump straight into the active view's search input
  useEffect(() => {
    if (!showSearch) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSearch]);

  return (
    <header className="h-14 bg-card border-b border-border px-5 flex items-center justify-between gap-4 shrink-0 sticky top-0 z-30 transition-colors duration-200">
      {/* Left: Context-Aware Search Bar (or Settings Heading on Defaults) */}
      {showSearch ? (
        <div className="relative flex items-center w-full max-w-md">
          <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 pointer-events-none" />
          <Input
            ref={inputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange && onSearchChange(e.target.value)}
            dir="auto"
            placeholder={SEARCH_PLACEHOLDERS[currentView]}
            className="w-full h-9 pl-9 pr-14 bg-background border-input rounded-xl text-xs text-foreground placeholder:text-muted-foreground focus-visible:ring-ring/30 transition-all"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => onSearchChange && onSearchChange('')}
              title="Clear search"
              className="absolute right-2.5 h-5 w-5 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground/70 bg-muted/60 border border-border/70 rounded-md absolute right-2.5 pointer-events-none select-none">
              Ctrl K
            </kbd>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
          <SlidersHorizontal className="w-3.5 h-3.5 text-primary" />
          <span>Default Values &amp; Automation</span>
        </div>
      )}

      {/* Right: AI Model Selector & Theme Toggle (no redundant branding) */}
      <div className="flex items-center gap-2 shrink-0">
        <AiModelSelector />
        <ThemeToggle />
      </div>
    </header>
  );
});
IncircleHeader.displayName = 'IncircleHeader';
