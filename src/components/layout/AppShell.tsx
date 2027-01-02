import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Gem,
  TrendingUp,
  FileSpreadsheet,
  ReceiptIndianRupee,
  FileText,
  Wallet,
  Boxes,
  ShieldCheck,
  CreditCard,
  BarChart3,
  CalendarRange,
  History,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  Search,
  Bell,
  Sun,
  Moon,
  Plus,
  ChevronDown,
  UserCheck,
  KeyRound,
} from 'lucide-react';
import { useCrm } from '@/context/CrmContext';
import { useToast } from '@/context/ToastContext';
import type { AdminProfile, NavPage } from '@/types/models';
import { cn, todayISO } from '@/lib/utils';
import { getEffectiveDailyRates } from '@/lib/domain/dailyRates';
import { GlobalSearchOverlay } from '@/components/search/GlobalSearchModal';
import { Button, Field, Input, Modal } from '@/components/ui/Primitives';

interface NavItem {
  id: NavPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard (Overview)', icon: LayoutDashboard, group: 'Overview' },
  { id: 'customers', label: 'Customers (Contact Diary)', icon: Users, group: 'CRM & Catalogue' },
  { id: 'products', label: 'Products (Jewellery List)', icon: Gem, group: 'CRM & Catalogue' },
  { id: 'rates', label: 'Rates (Daily Gold/Silver)', icon: TrendingUp, group: 'CRM & Catalogue' },
  { id: 'estimates', label: 'Estimates (Quotations)', icon: FileSpreadsheet, group: 'Sales & Billing' },
  { id: 'billing', label: 'Sales & Billing (New Bill)', icon: ReceiptIndianRupee, group: 'Sales & Billing' },
  { id: 'invoices', label: 'Invoices (Tax Bills)', icon: FileText, group: 'Sales & Billing' },
  { id: 'receipts', label: 'Receipts (Money Received)', icon: Wallet, group: 'Sales & Billing' },
  { id: 'inventory', label: 'Inventory (Stock Ledger)', icon: Boxes, group: 'Operations' },
  { id: 'admins', label: 'Admins (Staff & Roles)', icon: ShieldCheck, group: 'Operations' },
  { id: 'expenses', label: 'Expenses (Shop Spending)', icon: CreditCard, group: 'Operations' },
  { id: 'reports', label: 'Reports (Sales & GST)', icon: BarChart3, group: 'Insights' },
  { id: 'yearly-audit', label: 'Yearly Audit (Financial Year)', icon: CalendarRange, group: 'Insights' },
  { id: 'audit', label: 'Audit Logs (Change History)', icon: History, group: 'Insights' },
  { id: 'settings', label: 'Settings (Shop & Backup)', icon: Settings, group: 'System' },
];

const PAGE_TITLES: Record<NavPage, string> = {
  dashboard: 'Dashboard',
  customers: 'Customers',
  'customer-detail': 'Customer Profile',
  products: 'Products & Jewellery',
  rates: 'Gold & Silver Rates',
  estimates: 'Estimates & Quotations',
  billing: 'Sales & Billing',
  invoices: 'Invoices',
  receipts: 'Receipts & Payments',
  inventory: 'Inventory Ledger',
  admins: 'Admin Management',
  expenses: 'Expenses',
  reports: 'Reports & Analytics',
  'yearly-audit': 'Yearly Audit',
  audit: 'Activity & Audit Logs',
  settings: 'Settings',
};

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    db,
    activeAdmin,
    switchAdmin,
    logout,
    changeOwnPassword,
    activePage,
    setActivePage,
    globalSearch,
    setGlobalSearch,
    theme,
    toggleTheme,
    hasPermission,
  } = useCrm();
  const toast = useToast();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwError, setPwError] = useState('');
  const [switchTarget, setSwitchTarget] = useState<AdminProfile | null>(null);
  const [switchPw, setSwitchPw] = useState('');
  const [switchError, setSwitchError] = useState('');

  const handleSwitchAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!switchTarget) return;
    const res = await switchAdmin(switchTarget.id, switchPw);
    if (!res.ok) {
      setSwitchError(res.error || 'Could not switch administrator.');
      return;
    }
    toast.success(`Now operating as ${switchTarget.displayName}.`);
    setSwitchTarget(null);
    setSwitchPw('');
    setSwitchError('');
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPw !== confirmPw) {
      setPwError('New password and confirmation do not match.');
      return;
    }
    const res = await changeOwnPassword(curPw, newPw);
    if (!res.ok) {
      setPwError(res.error || 'Could not change password.');
      return;
    }
    setPwError('');
    setCurPw('');
    setNewPw('');
    setConfirmPw('');
    setPwModalOpen(false);
    toast.success('Your password has been updated securely (SHA-256 hashed).');
  };

  const PAGE_PERMISSION: Partial<Record<NavPage, 'manage_admins' | 'manage_settings'>> = {
    admins: 'manage_admins',
    settings: 'manage_settings',
  };
  const canAccessPage = (id: NavPage) => {
    const perm = PAGE_PERMISSION[id];
    return !perm || hasPermission(perm);
  };

  useEffect(() => {
    if (!canAccessPage(activePage)) setActivePage('dashboard');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePage, activeAdmin, hasPermission, setActivePage]);

  const notifications = useMemo(() => {
    const items: { id: string; title: string; subtitle: string; page: NavPage }[] = [];
    const dailyRates = getEffectiveDailyRates(db.settings, todayISO());
    if (!dailyRates.hasRates) {
      items.push({
        id: 'rate-empty',
        title: dailyRates.expired ? 'Daily gold rates expired' : 'Daily gold rates not set',
        subtitle: 'Enter today’s Gold / Silver rates in Daily Rates.',
        page: 'rates',
      });
    }
    const pendingInvs = db.invoices.filter((i) => i.status === 'issued' && i.balanceDue > 0);
    if (pendingInvs.length > 0) {
      items.push({
        id: 'pending-inv',
        title: `${pendingInvs.length} invoice(s) with pending balance`,
        subtitle: 'Collect payment and issue a receipt.',
        page: 'receipts',
      });
    }
    const lowStock = db.products.filter((p) => p.stockStatus === 'low_stock' || p.stockStatus === 'out_of_stock');
    if (lowStock.length > 0) {
      items.push({
        id: 'low-stock',
        title: `${lowStock.length} product(s) low/out of stock`,
        subtitle: 'Review inventory movement ledger.',
        page: 'inventory',
      });
    }
    return items;
  }, [db.settings, db.invoices, db.products]);

  const currentDateLabel = new Date().toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const handleNav = (id: NavPage) => {
    setActivePage(id);
    setMobileOpen(false);
    setSearchOpen(false);
    setGlobalSearch('');
  };

  const renderNavLinks = (isMobile = false) => {
    const visibleItems = NAV_ITEMS.filter((i) => canAccessPage(i.id));
    const groups = Array.from(new Set(visibleItems.map((i) => i.group)));
    return (
      <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2.5 py-3 space-y-4">
        {groups.map((group) => (
          <div key={group}>
            {(!collapsed || isMobile) && (
              <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                {group}
              </div>
            )}
            <div className="space-y-0.5">
              {visibleItems.filter((i) => i.group === group).map((item) => {
                const Icon = item.icon;
                const active =
                  activePage === item.id || (activePage === 'customer-detail' && item.id === 'customers');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    title={collapsed && !isMobile ? item.label : undefined}
                    className={cn(
                      'w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors cursor-pointer',
                      active
                        ? 'bg-brand text-white shadow-xs'
                        : 'text-ink-secondary hover:bg-subtle hover:text-ink',
                      collapsed && !isMobile && 'justify-center px-0'
                    )}
                  >
                    <Icon className={cn('w-4 h-4 shrink-0', active ? 'text-gold-soft' : 'text-ink-muted')} />
                    {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    );
  };

  return (
    <div className="h-dvh w-full overflow-hidden flex bg-canvas text-ink">
      {/* Desktop Stationary Sidebar — occupies full viewport height; nav scrolls internally if needed */}
      <aside
        className={cn(
          'no-print hidden lg:flex flex-col shrink-0 border-r border-line bg-surface h-full min-h-0 transition-[width] duration-200',
          collapsed ? 'w-[68px]' : 'w-[248px]'
        )}
      >
        <div
          className={cn(
            'h-[60px] flex items-center border-b border-line px-3.5 gap-2.5 shrink-0',
            collapsed && 'justify-center px-2'
          )}
        >
          <div className="w-8 h-8 rounded-lg bg-brand text-white flex items-center justify-center shrink-0 border border-gold/40">
            <Gem className="w-4 h-4 text-gold-soft" />
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-bold tracking-tight text-ink truncate">
                {db.settings.shopName}
              </div>
              <div className="text-[10px] text-ink-muted truncate">R.JewelleryShopCRM</div>
            </div>
          )}
        </div>

        {renderNavLinks(false)}

        <div className="border-t border-line p-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className={cn(
              'w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-ink-secondary hover:bg-subtle hover:text-ink cursor-pointer',
              collapsed && 'justify-center px-0'
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <>
                <PanelLeftClose className="w-4 h-4" />
                <span>Collapse Sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[264px] max-w-[82vw] bg-surface border-r border-line flex flex-col h-full shadow-xl">
            <div className="h-[60px] flex items-center justify-between border-b border-line px-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-brand text-white flex items-center justify-center shrink-0">
                  <Gem className="w-4 h-4 text-gold-soft" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">{db.settings.shopName}</div>
                  <div className="text-[10px] text-ink-muted">R.JewelleryShopCRM</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-lg text-ink-muted hover:bg-subtle cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderNavLinks(true)}
          </aside>
        </div>
      )}

      {/* Main Application Area: fixed header + independently scrollable workspace */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        <header className="no-print shrink-0 z-30 h-[60px] bg-surface/95 backdrop-blur border-b border-line px-3 sm:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-ink-secondary hover:bg-subtle cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-ink truncate">
                {PAGE_TITLES[activePage]}
              </h2>
            </div>
          </div>

          {/* Search */}
          <div className="hidden md:flex items-center flex-1 max-w-md mx-2 relative">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 pointer-events-none" />
            <input
              type="search"
              value={globalSearch}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setGlobalSearch(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search ANY word: name, phone, father, mother, order #, HUID..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-line bg-subtle/60 text-xs sm:text-sm text-ink placeholder:text-ink-muted focus:bg-surface focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/15"
            />
          </div>

          {/* Right controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span className="hidden xl:inline-block text-xs text-ink-muted mr-1 tabular-nums">
              {currentDateLabel}
            </span>

            {/* Quick Create */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setQuickOpen((o) => !o);
                  setNotifOpen(false);
                  setAdminMenuOpen(false);
                }}
                className="inline-flex items-center gap-1.5 h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg bg-gold text-white text-xs font-medium hover:bg-gold-hover transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Quick Create</span>
              </button>
              {quickOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setQuickOpen(false)} />
                  <div className="absolute right-0 mt-1.5 w-48 z-20 rounded-xl border border-line bg-surface shadow-lg py-1.5">
                    {[
                      { label: 'New GST Invoice', page: 'billing' as NavPage },
                      { label: 'New Estimate', page: 'estimates' as NavPage },
                      { label: 'New Payment Receipt', page: 'receipts' as NavPage },
                      { label: 'Add Customer', page: 'customers' as NavPage },
                      { label: 'Add Product', page: 'products' as NavPage },
                      { label: 'Update Gold Rate', page: 'rates' as NavPage },
                    ].map((a) => (
                      <button
                        key={a.label}
                        type="button"
                        onClick={() => {
                          setActivePage(a.page);
                          setQuickOpen(false);
                        }}
                        className="w-full text-left px-3.5 py-2 text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setQuickOpen(false);
                  setAdminMenuOpen(false);
                }}
                className="relative h-9 w-9 flex items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary hover:bg-subtle cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-gold" />
                )}
              </button>
              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setNotifOpen(false)} />
                  <div className="absolute right-0 mt-1.5 w-72 z-20 rounded-xl border border-line bg-surface shadow-lg p-2">
                    <div className="px-2 py-1.5 text-xs font-semibold text-ink border-b border-line mb-1">
                      Alerts ({notifications.length})
                    </div>
                    {notifications.length === 0 ? (
                      <div className="px-2 py-4 text-xs text-ink-muted text-center">
                        All caught up. No pending alerts.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            setActivePage(n.page);
                            setNotifOpen(false);
                          }}
                          className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-subtle cursor-pointer"
                        >
                          <div className="text-xs font-medium text-ink">{n.title}</div>
                          <div className="text-[11px] text-ink-muted mt-0.5">{n.subtitle}</div>
                        </button>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Theme Switcher */}
            <button
              type="button"
              onClick={toggleTheme}
              className="h-9 w-9 flex items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary hover:bg-subtle cursor-pointer"
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            {/* Active Admin Profile Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setAdminMenuOpen((o) => !o);
                  setQuickOpen(false);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 h-9 pl-2 pr-2.5 rounded-lg border border-line bg-surface hover:bg-subtle cursor-pointer"
              >
                <div className="w-6 h-6 rounded-full bg-gold-soft text-gold flex items-center justify-center text-[11px] font-bold">
                  {activeAdmin.code.slice(-2)}
                </div>
                <div className="hidden sm:block text-left leading-tight">
                  <div className="text-[11px] font-semibold text-ink max-w-[100px] truncate">
                    {activeAdmin.displayName}
                  </div>
                  <div className="text-[10px] text-ink-muted capitalize">
                    {activeAdmin.role.replace('_', ' ')}
                  </div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-ink-muted hidden sm:block" />
              </button>
              {adminMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setAdminMenuOpen(false)} />
                  <div className="absolute right-0 mt-1.5 w-60 z-20 rounded-xl border border-line bg-surface shadow-lg p-1.5">
                    <div className="px-2.5 py-1.5 text-[10px] uppercase tracking-wider font-semibold text-ink-muted">
                      Active Operator (Created By)
                    </div>
                    {db.admins.map((adm) => (
                      <button
                        key={adm.id}
                        type="button"
                        onClick={() => {
                          setAdminMenuOpen(false);
                          if (adm.id === activeAdmin.id) return;
                          setSwitchPw('');
                          setSwitchError('');
                          setSwitchTarget(adm);
                        }}
                        className={cn(
                          'w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-subtle cursor-pointer',
                          adm.id === activeAdmin.id && 'bg-gold-soft text-ink'
                        )}
                      >
                        <div>
                          <div className="font-medium text-ink">{adm.displayName}</div>
                          <div className="text-[10px] text-ink-muted">
                            @{adm.username} · {adm.role.replace('_', ' ')}
                          </div>
                        </div>
                        {adm.id === activeAdmin.id && <UserCheck className="w-3.5 h-3.5 text-gold" />}
                      </button>
                    ))}
                    <div className="border-t border-line mt-1 pt-1 space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setAdminMenuOpen(false);
                          setPwError('');
                          setPwModalOpen(true);
                        }}
                        className="w-full flex items-center gap-2 text-left rounded-lg px-2.5 py-2 text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-gold" /> Change My Password
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAdminMenuOpen(false);
                          logout();
                        }}
                        className="w-full text-left rounded-lg px-2.5 py-2 text-xs font-medium text-danger hover:bg-danger-soft cursor-pointer"
                      >
                        Sign Out ({activeAdmin.displayName})
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {searchOpen && globalSearch.trim().length > 0 && (
          <GlobalSearchOverlay onClose={() => setSearchOpen(false)} />
        )}

        {/* Scrollable Page Workspace — the only vertical scroll container for page content */}
        <div
          id="app-main-scroll"
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain"
        >
          <main className="p-4 sm:p-6 lg:px-8 lg:pt-5 lg:pb-8 max-w-[1560px] w-full mx-auto min-w-0">
            {children}
          </main>
        </div>
      </div>

      <Modal
        open={Boolean(switchTarget)}
        onClose={() => {
          setSwitchTarget(null);
          setSwitchPw('');
          setSwitchError('');
        }}
        title={`Switch Operator — ${switchTarget?.displayName ?? ''}`}
        subtitle="Enter that administrator's password to continue. All actions will be attributed to them."
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleSwitchAdmin} className="space-y-3">
          <Field label={`Password for @${switchTarget?.username ?? ''}`} required>
            <Input
              required
              autoFocus
              type="password"
              value={switchPw}
              onChange={(e) => setSwitchPw(e.target.value)}
            />
          </Field>
          {switchError && <p className="text-xs text-danger">{switchError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => {
                setSwitchTarget(null);
                setSwitchPw('');
                setSwitchError('');
              }}
            >
              Cancel
            </Button>
            <Button variant="gold" type="submit">Switch Operator</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={pwModalOpen}
        onClose={() => {
          setPwModalOpen(false);
          setCurPw('');
          setNewPw('');
          setConfirmPw('');
          setPwError('');
        }}
        title={`Change Password — ${activeAdmin.displayName}`}
        subtitle="Passwords are hashed with SHA-256 and synced to Supabase."
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleChangeOwnPassword} className="space-y-3">
          <Field label="Current Password" required>
            <Input
              required
              type="password"
              value={curPw}
              onChange={(e) => setCurPw(e.target.value)}
            />
          </Field>
          <Field label="New Password (min 6 chars)" required>
            <Input
              required
              type="password"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
            />
          </Field>
          <Field label="Confirm New Password" required>
            <Input
              required
              type="password"
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
            />
          </Field>
          {pwError && <p className="text-xs text-danger">{pwError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setPwModalOpen(false)}>Cancel</Button>
            <Button variant="gold" type="submit">Update Password</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
