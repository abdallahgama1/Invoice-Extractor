import React from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { AiModelSelector } from '@/components/layout/AiModelSelector';
import { ThemeToggle } from '@/components/theme-toggle';

interface IncircleHeaderProps {
  searchQuery?: string;
  onSearchChange?: (val: string) => void;
}

export const IncircleHeader: React.FC<IncircleHeaderProps> = React.memo(({
  searchQuery = '',
  onSearchChange,
}) => {
  return (
    <header className="h-[72px] bg-card border-b border-border px-6 flex items-center justify-between shrink-0 sticky top-0 z-30 transition-colors duration-200">
      {/* Search Bar */}
      <div className="relative flex items-center w-72 sm:w-80">
        <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 pointer-events-none" />
        <Input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange && onSearchChange(e.target.value)}
          placeholder="Search invoices by number, date, or partner..."
          className="w-full h-10 pl-10 pr-4 bg-background border-input rounded-xl text-xs text-foreground placeholder:text-muted-foreground focus-visible:ring-ring/30 transition-all"
        />
      </div>

      {/* Right Side Actions & Profile */}
      <div className="flex items-center gap-3">
        {/* Workspace Quick Action Buttons, Model Selector & Theme Toggle */}
        <div className="flex items-center gap-2">
          <AiModelSelector />

          <ThemeToggle />
        </div>

        <Separator orientation="vertical" className="h-6" />

        {/* System Status Indicator */}
        <div className="flex items-center gap-2.5 pl-1">
          <div className="w-8 h-8 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs shadow-xs">
            IE
          </div>
          <div className="hidden sm:flex flex-col">
            <span className="text-xs font-semibold text-foreground leading-tight">
              Invoice Extractor
            </span>
            <span className="text-[10px] text-muted-foreground">
              ERP Automation
            </span>
          </div>
        </div>
      </div>
    </header>
  );
});
IncircleHeader.displayName = 'IncircleHeader';
