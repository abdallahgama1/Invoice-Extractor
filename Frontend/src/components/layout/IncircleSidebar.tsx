import React, { useState } from 'react';
import {
  LayoutDashboard,
  FilePlus,
  Users,
  Settings,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export type NavView = 'dashboard' | 'new-invoice' | 'partners' | 'defaults';

interface IncircleSidebarProps {
  currentView: NavView;
  onSelectView: (view: NavView) => void;
  invoiceCount?: number;
  partnerCount?: number;
  className?: string;
}

export const IncircleSidebar: React.FC<IncircleSidebarProps> = ({
  currentView,
  onSelectView,
  invoiceCount = 0,
  partnerCount = 0,
  className = '',
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);

  return (
    <aside
      className={`${isCollapsed ? 'w-20' : 'w-64'} bg-card border-r border-border flex flex-col justify-between p-5 select-none shrink-0 h-full overflow-y-auto transition-all duration-300 ${className}`}
    >
      <div className="flex flex-col gap-6">
        {/* Brand Logo & Name */}
        <div 
          className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-3 px-1'} cursor-pointer`}
          onClick={() => onSelectView('dashboard')}
        >
          <div className="relative flex items-center justify-center">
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
            <div className="flex flex-col">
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
            variant={currentView === 'dashboard' ? 'secondary' : 'ghost'}
            onClick={() => onSelectView('dashboard')}
            className={`w-full ${isCollapsed ? 'justify-center px-0' : 'justify-between px-3.5'} gap-3 h-10 rounded-xl font-semibold text-xs ${
              currentView === 'dashboard'
                ? 'bg-secondary text-secondary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            title="Dashboard"
          >
            <div className={`flex items-center ${isCollapsed ? '' : 'gap-3'}`}>
              <LayoutDashboard className={`w-4 h-4 ${currentView === 'dashboard' ? 'text-primary' : 'text-muted-foreground'}`} />
              {!isCollapsed && <span>Dashboard</span>}
            </div>
            {!isCollapsed && invoiceCount > 0 && (
              <Badge variant="secondary" className="px-2 py-0 text-[10px] font-mono">
                {invoiceCount}
              </Badge>
            )}
          </Button>

          {/* New Invoice */}
          <Button
            variant={currentView === 'new-invoice' ? 'secondary' : 'ghost'}
            onClick={() => onSelectView('new-invoice')}
            className={`w-full ${isCollapsed ? 'justify-center px-0' : 'justify-start px-3.5'} gap-3 h-10 rounded-xl font-semibold text-xs ${
              currentView === 'new-invoice'
                ? 'bg-secondary text-secondary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            title="New Invoice"
          >
            <FilePlus className={`w-4 h-4 ${currentView === 'new-invoice' ? 'text-primary' : 'text-muted-foreground'}`} />
            {!isCollapsed && <span>New Invoice</span>}
          </Button>

          {/* Suppliers & Customers Directory */}
          <Button
            variant={currentView === 'partners' ? 'secondary' : 'ghost'}
            onClick={() => onSelectView('partners')}
            className={`w-full ${isCollapsed ? 'justify-center px-0' : 'justify-between px-3.5'} gap-3 h-10 rounded-xl font-semibold text-xs ${
              currentView === 'partners'
                ? 'bg-secondary text-secondary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            title="Suppliers & Customers"
          >
            <div className={`flex items-center ${isCollapsed ? '' : 'gap-3'}`}>
              <Users className={`w-4 h-4 ${currentView === 'partners' ? 'text-primary' : 'text-muted-foreground'}`} />
              {!isCollapsed && <span>Suppliers & Customers</span>}
            </div>
            {!isCollapsed && partnerCount > 0 && (
              <Badge variant="outline" className="px-2 py-0 text-[10px] font-mono">
                {partnerCount}
              </Badge>
            )}
          </Button>

          {/* Default Values / Settings */}
          <Button
            variant={currentView === 'defaults' ? 'secondary' : 'ghost'}
            onClick={() => onSelectView('defaults')}
            className={`w-full ${isCollapsed ? 'justify-center px-0' : 'justify-start px-3.5'} gap-3 h-10 rounded-xl font-semibold text-xs ${
              currentView === 'defaults'
                ? 'bg-secondary text-secondary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            title="Default Values"
          >
            <Settings className={`w-4 h-4 ${currentView === 'defaults' ? 'text-primary' : 'text-muted-foreground'}`} />
            {!isCollapsed && <span>Default Values</span>}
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
};
