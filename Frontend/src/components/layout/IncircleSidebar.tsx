import React, { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  BarChart3,
  Settings,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export type NavView = 'dashboard' | 'workspace' | 'partners' | 'reports' | 'defaults';

interface IncircleSidebarProps {
  currentView: NavView;
  onSelectView: (view: NavView) => void;
  invoiceCount?: number;
  partnerCount?: number;
  className?: string;
}

export const IncircleSidebar: React.FC<IncircleSidebarProps> = React.memo(({
  currentView,
  onSelectView,
  invoiceCount = 0,
  partnerCount = 0,
  className = '',
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);

  return (
    <aside
      className={`${isCollapsed ? 'w-20' : 'w-64'} bg-card border-r border-border flex flex-col justify-between p-3.5 select-none shrink-0 h-full overflow-y-auto transition-all duration-300 ${className}`}
    >
      <div className="flex flex-col gap-6">
        {/* Brand Logo & Name */}
        <div 
          className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-3 px-1.5 pt-1'} cursor-pointer`}
          onClick={() => onSelectView('dashboard')}
        >
          <div className="relative flex items-center justify-center shrink-0">
            <svg className="w-8 h-8 text-primary" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path
                d="M16 2L28.1244 8.99999V23L16 30L3.87564 23V8.99999L16 2Z"
                stroke="currentColor"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="16" cy="16" r="4.5" fill="currentColor" />
            </svg>
          </div>
          {!isCollapsed && (
            <div className="flex flex-col min-w-0">
              <span className="text-xl font-bold tracking-tight text-foreground font-sans">
                Incircle
              </span>
              <span className="text-[10px] text-muted-foreground font-semibold tracking-wider uppercase">
                Invoice Extractor
              </span>
            </div>
          )}
        </div>

        {/* Navigation Menu */}
        <nav className="flex flex-col gap-1.5 text-sm font-medium">
          {/* Dashboard Overview */}
          <Button
            variant={currentView === 'dashboard' || currentView === 'workspace' ? 'secondary' : 'ghost'}
            onClick={() => onSelectView('dashboard')}
            className={`w-full ${isCollapsed ? 'justify-center px-0' : 'justify-between px-2.5'} gap-2 h-10 rounded-xl font-semibold text-xs ${
              currentView === 'dashboard' || currentView === 'workspace'
                ? 'bg-secondary text-secondary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            title="Dashboard"
          >
            <div className={`flex items-center min-w-0 ${isCollapsed ? '' : 'gap-2.5'}`}>
              <LayoutDashboard className={`w-4 h-4 shrink-0 ${currentView === 'dashboard' || currentView === 'workspace' ? 'text-primary' : 'text-muted-foreground'}`} />
              {!isCollapsed && <span className="truncate">Dashboard</span>}
            </div>
            {!isCollapsed && invoiceCount > 0 && (
              <Badge
                variant="outline"
                className={`shrink-0 px-1.5 py-0 text-[10px] font-mono tabular-nums ${
                  currentView === 'dashboard' || currentView === 'workspace'
                    ? 'bg-background/80 text-foreground border-border/80'
                    : 'bg-muted/60 text-muted-foreground border-border/60'
                }`}
              >
                {invoiceCount}
              </Badge>
            )}
          </Button>

          {/* Suppliers & Customers Directory */}
          <Button
            variant={currentView === 'partners' ? 'secondary' : 'ghost'}
            onClick={() => onSelectView('partners')}
            className={`w-full ${isCollapsed ? 'justify-center px-0' : 'justify-between px-2.5'} gap-2 h-10 rounded-xl font-semibold text-xs ${
              currentView === 'partners'
                ? 'bg-secondary text-secondary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            title="Suppliers & Customers"
          >
            <div className={`flex items-center min-w-0 ${isCollapsed ? '' : 'gap-2.5'}`}>
              <Users className={`w-4 h-4 shrink-0 ${currentView === 'partners' ? 'text-primary' : 'text-muted-foreground'}`} />
              {!isCollapsed && <span className="truncate">Suppliers & Customers</span>}
            </div>
            {!isCollapsed && partnerCount > 0 && (
              <Badge
                variant="outline"
                className={`shrink-0 px-1.5 py-0 text-[10px] font-mono tabular-nums ${
                  currentView === 'partners'
                    ? 'bg-background/80 text-foreground border-border/80'
                    : 'bg-muted/60 text-muted-foreground border-border/60'
                }`}
              >
                {partnerCount}
              </Badge>
            )}
          </Button>

          {/* Reports & Price-Hike Insights */}
          <Button
            variant={currentView === 'reports' ? 'secondary' : 'ghost'}
            onClick={() => onSelectView('reports')}
            className={`w-full ${isCollapsed ? 'justify-center px-0' : 'justify-start px-2.5'} gap-2.5 h-10 rounded-xl font-semibold text-xs ${
              currentView === 'reports'
                ? 'bg-secondary text-secondary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            title="Reports & Insights"
          >
            <BarChart3 className={`w-4 h-4 shrink-0 ${currentView === 'reports' ? 'text-primary' : 'text-muted-foreground'}`} />
            {!isCollapsed && <span className="truncate">Reports</span>}
          </Button>

          {/* Default Values / Settings */}
          <Button
            variant={currentView === 'defaults' ? 'secondary' : 'ghost'}
            onClick={() => onSelectView('defaults')}
            className={`w-full ${isCollapsed ? 'justify-center px-0' : 'justify-start px-2.5'} gap-2.5 h-10 rounded-xl font-semibold text-xs ${
              currentView === 'defaults'
                ? 'bg-secondary text-secondary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            title="Default Values"
          >
            <Settings className={`w-4 h-4 shrink-0 ${currentView === 'defaults' ? 'text-primary' : 'text-muted-foreground'}`} />
            {!isCollapsed && <span className="truncate">Default Values</span>}
          </Button>
        </nav>
      </div>

      {/* Bottom Control */}
      <div className="flex flex-col gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIsCollapsed(!isCollapsed)}
          className={`w-full ${isCollapsed ? 'justify-center' : 'justify-start'} gap-2 text-muted-foreground hover:text-foreground h-9 rounded-xl`}
          title={isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
        >
          {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          {!isCollapsed && <span className="text-xs font-semibold">Collapse</span>}
        </Button>
      </div>
    </aside>
  );
});
IncircleSidebar.displayName = 'IncircleSidebar';
