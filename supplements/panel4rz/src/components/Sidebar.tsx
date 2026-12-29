import React from 'react';
import type { TabType } from '../types';
import { Gift, 
  LayoutDashboard, 
  Boxes, 
  ShoppingBag, 
  Layers,
  ShoppingCart, 
  Clock, 
  Calculator,
  CreditCard,
  Receipt, 
  Users, 
  Settings,
  ChevronLeft,
  ChevronRight,
  LogOut,
  UserCheck,
  X,
  Globe,
  ExternalLink,
  Truck,
  Tag,
  Package,
  ChevronDown,
  ScrollText,
  StickyNote,
  Megaphone,
  Lock
} from 'lucide-react';

interface SidebarProps {
  activeTab: TabType;
  setActiveTab: (tab: TabType) => void;
  isCollapsed: boolean;
  setIsCollapsed: (collapsed: boolean) => void;
  adminEmail?: string;
  onLogout?: () => void;
  unpaidCount?: number;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  isCollapsed,
  setIsCollapsed,
  adminEmail,
  onLogout,
  unpaidCount = 0,
  isMobileOpen = false,
  onCloseMobile
}) => {
  const [collapsedCategories, setCollapsedCategories] = React.useState<Record<string, boolean>>({});

  const toggleCategoryCollapse = (title: string) => {
    setCollapsedCategories(prev => ({
      ...prev,
      [title]: !prev[title]
    }));
  };
  const menuGroups: Array<{
    title: string;
    items: Array<{ id: TabType; label: string; icon: React.ReactNode; badge?: number }>;
  }> = [
    {
      title: 'OVERVIEW',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> }
      ]
    },
    {
      title: 'CATALOG & OFFERS',
      items: [
        { id: 'inventory', label: 'Inventory (SKUs)', icon: <Boxes className="w-4 h-4" /> },
        { id: 'products', label: 'Products Catalog', icon: <ShoppingBag className="w-4 h-4" /> },
        { id: 'wholesale', label: 'Wholesale (Private)', icon: <Lock className="w-4 h-4 text-violet-400" /> },
        { id: 'categories', label: 'Categories', icon: <Layers className="w-4 h-4" /> },
        { id: 'gift', label: 'Free Gift', icon: <Gift className="w-4 h-4" /> },
        { id: 'promos', label: 'Promo Codes', icon: <Tag className="w-4 h-4 text-red-400" /> },
        { id: 'bundle', label: 'Featured Bundle', icon: <Package className="w-4 h-4 text-amber-400" /> },
        { id: 'popups', label: 'Popups', icon: <Megaphone className="w-4 h-4 text-sky-400" /> }
      ]
    },
    {
      title: 'SALES & LOGISTICS',
      items: [
        { id: 'orders', label: 'Orders Manager', icon: <ShoppingCart className="w-4 h-4" /> },
        { id: 'preorders', label: 'Pre-Orders', icon: <Clock className="w-4 h-4" /> },
        { id: 'pos', label: 'POS Terminal', icon: <Calculator className="w-4 h-4" /> },
        { id: 'delivery', label: 'Wilaya Delivery', icon: <Truck className="w-4 h-4 text-emerald-400" /> }
      ]
    },
    {
      title: 'FINANCE & CLIENTS',
      items: [
        { id: 'unpaid', label: 'Unpaid & Credit', icon: <CreditCard className="w-4 h-4 text-amber-400" />, badge: unpaidCount },
        { id: 'expenses', label: 'Expenses', icon: <Receipt className="w-4 h-4 text-purple-400" /> },
        { id: 'customers', label: 'Customers', icon: <Users className="w-4 h-4" /> }
      ]
    },
    {
      title: 'SYSTEM',
      items: [
        { id: 'notes', label: 'Notes', icon: <StickyNote className="w-4 h-4" /> },
        { id: 'logs', label: 'Audit Logs', icon: <ScrollText className="w-4 h-4" /> },
        { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> }
      ]
    }
  ];

  const handleTabClick = (tab: TabType) => {
    setActiveTab(tab);
    if (onCloseMobile) onCloseMobile();
  };

  const sidebarContent = (
    <div className="h-full flex flex-col bg-slate-950 text-slate-300 border-r border-slate-800/60">
      {/* Brand Header */}
      <div className="p-4 flex items-center justify-between border-b border-slate-800/60 shrink-0">
        {(!isCollapsed || isMobileOpen) && (
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 bg-red-700 rounded-lg flex items-center justify-center font-black text-xs shrink-0">B</span>
            <span className="font-extrabold text-sm tracking-wider uppercase truncate">BYBENS Panel</span>
          </div>
        )}

        {/* Mobile Close Button */}
        {isMobileOpen ? (
          <button
            onClick={onCloseMobile}
            className="p-2.5 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-xl transition-colors min-h-10 min-w-10 flex items-center justify-center"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-lg transition-colors mx-auto hidden md:flex"
            aria-label="Toggle sidebar collapse"
          >
            {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 p-2 space-y-3 overflow-y-auto thin-scrollbar">
        {menuGroups.map((group, groupIdx) => {
          const showCollapsed = isCollapsed && !isMobileOpen;
          const isCategoryCollapsed = !!collapsedCategories[group.title];

          return (
            <div key={group.title} className="space-y-1">
              {!showCollapsed ? (
                <button
                  type="button"
                  onClick={() => toggleCategoryCollapse(group.title)}
                  className="w-full flex items-center justify-between px-3 pt-2 pb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 hover:text-white transition-colors group/hdr cursor-pointer select-none min-h-9"
                >
                  <span>{group.title}</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-slate-500 group-hover/hdr:text-slate-300 transition-transform duration-200 ${
                    isCategoryCollapsed ? '-rotate-90 text-slate-600' : 'rotate-0'
                  }`} />
                </button>
              ) : (
                groupIdx > 0 && <div className="border-t border-slate-800 my-2 mx-2" />
              )}

              {(!isCategoryCollapsed || showCollapsed) && group.items.map(item => {
                const isActive = activeTab === item.id;

                return (
                  <button
                    key={item.id}
                    onClick={() => handleTabClick(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl font-bold text-[13px] sm:text-xs transition-all duration-200 active:scale-[0.98] min-h-[44px] ${
                      isActive
                        ? 'bg-red-600 text-white shadow-sm shadow-red-900/20'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                    } ${showCollapsed ? 'justify-center px-0' : ''}`}
                    title={showCollapsed ? item.label : undefined}
                  >
                    <span className="shrink-0 relative">
                      {item.icon}
                      {showCollapsed && !!item.badge && item.badge > 0 && (
                        <span className="absolute -top-1.5 -right-1.5 bg-amber-500 text-slate-950 font-black text-[9px] min-w-[14px] h-3.5 px-0.5 rounded-full flex items-center justify-center">
                          {item.badge}
                        </span>
                      )}
                    </span>
                    {!showCollapsed && <span className="flex-1 text-left leading-tight">{item.label}</span>}
                    {!showCollapsed && !!item.badge && item.badge > 0 && (
                      <span className="bg-amber-500 text-slate-950 font-black text-[10px] px-1.5 py-0.5 rounded-full">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Quick Link to Storefront */}
      <div className="px-3 py-2 border-t border-slate-800/60 shrink-0">
        <a
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="w-full flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 border border-slate-700/50 text-slate-300 hover:text-white py-2.5 px-3 rounded-xl font-bold text-[11px] transition-all shadow-sm group min-h-[42px]"
          title="Open live customer storefront website"
        >
          <Globe className="w-3.5 h-3.5 text-emerald-400 group-hover:rotate-12 transition-transform shrink-0" />
          {(!isCollapsed || isMobileOpen) && <span>Visit Storefront</span>}
          {(!isCollapsed || isMobileOpen) && <ExternalLink className="w-3 h-3 text-emerald-400/70 ml-auto shrink-0" />}
        </a>
      </div>

      {/* Footer User & Auth Controls */}
      <div className="p-3 border-t border-slate-800/60 text-xs shrink-0 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:pb-3">
        {(!isCollapsed || isMobileOpen) ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-hidden text-slate-300 font-medium min-w-0">
                <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate text-[11px] font-bold">{adminEmail || 'admin@bybens.com'}</span>
              </div>
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0 shadow-[0_0_8px_rgba(16,185,129,0.5)]" />
            </div>

            {onLogout && (
              <button
                onClick={() => { if (onLogout) onLogout(); if (onCloseMobile) onCloseMobile(); }}
                className="w-full flex items-center justify-center gap-1.5 bg-slate-900 hover:bg-rose-900/80 hover:text-white text-slate-400 py-2.5 px-3 rounded-xl font-bold text-[11px] transition-all border border-transparent hover:border-rose-800/50 min-h-[42px]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        ) : (
          onLogout && (
            <button
              onClick={onLogout}
              className="w-full p-2.5 bg-slate-900 hover:bg-rose-900/80 text-slate-400 hover:text-white rounded-xl flex justify-center transition-all border border-transparent hover:border-rose-800/50 min-h-[42px]"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className={`hidden md:flex flex-col h-[100dvh] sticky top-0 shrink-0 z-40 transition-all duration-300 ${
        isCollapsed ? 'w-16' : 'w-64'
      }`}>
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          {/* Backdrop */}
          <div 
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm transition-opacity"
            onClick={onCloseMobile}
          />

          {/* Sliding Drawer */}
          <div className="relative w-[min(20rem,86vw)] h-full max-h-[100dvh] shadow-2xl z-10 animate-in slide-in-from-left duration-200">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
