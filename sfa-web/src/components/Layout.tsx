import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity, BadgePercent, BarChart3, Box, CalendarCheck, ChartLine, CheckCircle2,
  ClipboardList, Database, Download, Factory, History, LayoutDashboard, Map, MapPin,
  Package, Pin, PinOff, ReceiptText, ScrollText,
  Search, ShieldCheck, Star, Store, Tag, Undo2, UserRound, Users, Wallet, Warehouse, X,
  KeyRound, LogOut,
  type LucideIcon,
} from 'lucide-react';
import CommandPalette from './CommandPalette';
import ChangePasswordModal from './ChangePasswordModal';
import { api } from '../api';
import { useAuthStore } from '../stores/auth';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  badge?: 'live' | 'draft' | 'approval';
}
interface NavGroup { key: string; label: string; icon: LucideIcon; items: NavItem[] }

const GROUPS: NavGroup[] = [
  {
    key: 'overview', label: 'Overview', icon: LayoutDashboard,
    items: [{ to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    key: 'field', label: 'Field Operations', icon: MapPin,
    items: [
      { to: '/live-map', label: 'Live Tracking Map', icon: MapPin, badge: 'live' },
      { to: '/orders', label: 'Orders', icon: ReceiptText, badge: 'draft' },
      { to: '/visits', label: 'Visits & Time Audit', icon: ClipboardList },
      { to: '/visit-history', label: 'History of Visit', icon: History },
      { to: '/activity-progress', label: 'Activity Progress', icon: Activity },
      { to: '/call-plan', label: 'Call Plan', icon: CalendarCheck },
      { to: '/payments', label: 'Payments & AR', icon: Wallet },
      { to: '/approvals', label: 'Approval Center', icon: CheckCircle2, badge: 'approval' },
      { to: '/returns', label: 'Returns', icon: Undo2 },
      { to: '/outlet-stocks', label: 'Stock Outlet', icon: Package },
      { to: '/location-stocks', label: 'Stock Gudang & Van', icon: Warehouse },
    ],
  },
  {
    key: 'master', label: 'Master Data', icon: Database,
    items: [
      { to: '/outlets', label: 'Outlets', icon: Store },
      { to: '/sales', label: 'Sales', icon: UserRound },
      { to: '/products', label: 'Products', icon: Box },
      { to: '/principals', label: 'Principals', icon: Factory },
      { to: '/territories', label: 'Territories', icon: Map },
    ],
  },
  {
    key: 'trade', label: 'Trade & Promo', icon: Tag,
    items: [{ to: '/trade-promo', label: 'Trade Promo & Bonus', icon: BadgePercent }],
  },
  {
    key: 'analytics', label: 'Analytics & Reports', icon: BarChart3,
    items: [
      { to: '/sales-reports', label: 'Sales Reports', icon: BarChart3 },
      { to: '/reports-p1', label: 'Reports P1', icon: ChartLine },
      { to: '/territory-reports', label: 'Territory Reports', icon: ChartLine },
      { to: '/export-center', label: 'Export Center', icon: Download },
    ],
  },
  {
    key: 'admin', label: 'Administration', icon: ShieldCheck,
    items: [
      { to: '/users-rbac', label: 'Users & RBAC', icon: Users },
      { to: '/audit-logs', label: 'Audit Logs', icon: ScrollText },
    ],
  },
];

const roleLabel: Record<string, string> = {
  superadmin: 'Super Admin',
  admin: 'Admin',
  supervisor: 'Supervisor',
  direksi: 'Direksi',
  sales: 'Sales',
  officer: 'Officer',
  observer: 'Observer',
};

const ALL_ITEMS = GROUPS.flatMap((g) => g.items.map((i) => ({ ...i, group: g })));
const PINNED_KEY = 'sfa-pinned';
const DOCKED_KEY = 'sfa-drawer-docked';
const OPEN_KEY = 'sfa-drawer-open';
const DEFAULT_PINNED = ['/live-map', '/visits', '/orders'];

export default function Layout() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();

  const [drawerOpen, setDrawerOpen] = useState(() => {
    // Narrow screens always start closed (overlay default).
    if (window.matchMedia('(max-width: 1279px)').matches) return false;
    const saved = localStorage.getItem(OPEN_KEY);
    if (saved != null) return saved === '1';
    return true;
  });
  const [docked, setDocked] = useState(() => localStorage.getItem(DOCKED_KEY) === '1');
  const [pinned, setPinned] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(PINNED_KEY);
      return raw ? (JSON.parse(raw) as string[]) : DEFAULT_PINNED;
    } catch { return DEFAULT_PINNED; }
  });
  const [selectedGroup, setSelectedGroup] = useState<string>('field');
  const [filter, setFilter] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [isNarrow, setIsNarrow] = useState(() => window.matchMedia('(max-width: 1023px)').matches);
  // Dock only makes sense when there is room next to the rail.
  const dockedActive = docked && !isNarrow && !window.matchMedia('(max-width: 1023px)').matches;

  const current = useMemo(
    () => ALL_ITEMS.find((i) => i.to === location.pathname),
    [location.pathname],
  );
  // The drawer follows the clicked category; the breadcrumb follows the page.
  const activeGroup = GROUPS.find((g) => g.key === selectedGroup) ?? GROUPS[0];
  const currentGroup = current?.group ?? activeGroup;

  useEffect(() => {
    if (current) setSelectedGroup(current.group.key);
  }, [current]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const apply = () => setIsNarrow(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  // Narrow screens always start the drawer closed (overlay default).
  useEffect(() => { if (isNarrow) setDrawerOpen(false); }, [isNarrow]);

  useEffect(() => { localStorage.setItem(OPEN_KEY, drawerOpen ? '1' : '0'); }, [drawerOpen]);
  useEffect(() => { localStorage.setItem(DOCKED_KEY, docked ? '1' : '0'); }, [docked]);
  useEffect(() => { localStorage.setItem(PINNED_KEY, JSON.stringify(pinned)); }, [pinned]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
      if (e.key === 'Escape' && drawerOpen) setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const { data: sync } = useQuery<{ pending: number }>({
    queryKey: ['sync-queue'],
    queryFn: () => api.get('/api/sync/queue'),
    staleTime: 60_000,
    retry: false,
  });
  const { data: docsData } = useQuery<{ documents: Array<{ status: string }> }>({
    queryKey: ['documents'],
    queryFn: () => api.get('/api/documents?limit=500'),
    staleTime: 60_000,
    retry: false,
  });
  const { data: approvalsData } = useQuery<{ pending: number }>({
    queryKey: ['approvals-pending-count'],
    queryFn: () => api.get('/api/approvals?status=pending&limit=1'),
    staleTime: 60_000,
    retry: false,
  });

  const pendingBatches = sync?.pending ?? 0;
  const draftCount = (docsData?.documents ?? []).filter((d) => d.status === 'Draft').length;
  const pendingApprovals = approvalsData?.pending ?? 0;

  const togglePin = (to: string) => {
    setPinned((list) => (list.includes(to) ? list.filter((x) => x !== to) : [...list, to]));
  };

  const handleLogout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch { /* best effort */ }
    logout();
    navigate('/login', { replace: true });
  };

  const openGroup = (key: string) => {
    // Clicking the active parent again closes the drawer.
    if (drawerOpen && key !== '__pinned' && activeGroup.key === key) {
      setDrawerOpen(false);
      return;
    }
    if (drawerOpen && key === '__pinned' && showPinnedView) {
      setDrawerOpen(false);
      return;
    }
    setSelectedGroup(key);
    setDrawerOpen(true);
  };

  const badgeFor = (item: NavItem) => {
    if (item.badge === 'live') {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-gps-verified-soft text-light-on-surface font-label text-label-sm whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-signal-green" />LIVE
        </span>
      );
    }
    if (item.badge === 'draft' && draftCount > 0) {
      return <span className="px-1.5 py-0.5 rounded-full bg-warm-amber-soft text-on-warm-amber font-label text-label-sm tabular-nums whitespace-nowrap">{draftCount} Draft</span>;
    }
    if (item.badge === 'approval' && pendingApprovals > 0) {
      return <span className="px-1.5 py-0.5 rounded-full bg-warm-amber-soft text-on-warm-amber font-label text-label-sm tabular-nums whitespace-nowrap">{pendingApprovals}</span>;
    }
    return null;
  };

  const pinnedItems = pinned
    .map((to) => ALL_ITEMS.find((i) => i.to === to))
    .filter(Boolean) as Array<NavItem & { group: NavGroup }>;

  const filteredGroups = GROUPS
    .map((g) => ({
      ...g,
      items: g.items.filter((i) => i.label.toLowerCase().includes(filter.trim().toLowerCase())),
    }))
    .filter((g) => g.items.length > 0);

  const showPinnedView = selectedGroup === '__pinned';
  // The drawer shows only the selected parent's children; a search looks
  // across every group, and the pinned view shows pinned pages.
  const visibleGroups = filter.trim()
    ? filteredGroups
    : showPinnedView ? [] : [activeGroup];

  const drawerTitle = showPinnedView
    ? 'Pinned Favorites'
    : filter.trim() ? 'Search Results' : activeGroup.label;
  const drawerCount = showPinnedView
    ? pinnedItems.length
    : filter.trim()
      ? filteredGroups.reduce((s, g) => s + g.items.length, 0)
      : activeGroup.items.length;

  return (
    <div className="h-screen w-full flex overflow-hidden bg-cool-alabaster text-light-on-surface font-body antialiased">
      {/* 72px primary icon rail */}
      <aside
        aria-label="Primary navigation rail"
        className="relative z-50 w-[72px] shrink-0 h-full bg-obsidian-charcoal text-on-obsidian-charcoal flex flex-col items-center py-3 gap-2 select-none"
      >
        <div className="w-10 h-10 rounded-[10px] bg-electric-lime text-on-electric-lime flex items-center justify-center font-headline font-bold text-headline-md tracking-tight">
          SR
        </div>

        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          aria-label="Pencarian cepat (Ctrl+K)"
          title="Search (Ctrl + K)"
          className="w-11 h-11 rounded-[10px] flex items-center justify-center text-sidebar-muted hover:bg-sidebar-hover hover:text-on-obsidian-charcoal transition-colors duration-state-change ease-state-change"
        >
          <Search size={19} aria-hidden="true" />
        </button>

        <nav aria-label="Module categories" className="flex flex-col items-center gap-1">
          {GROUPS.map((group) => {
            const GroupIcon = group.icon;
            const active = drawerOpen && activeGroup.key === group.key && !showPinnedView;
            return (
              <button
                key={group.key}
                type="button"
                onClick={() => openGroup(group.key)}
                aria-label={group.label}
                aria-current={active ? 'true' : undefined}
                title={group.label}
                className={`relative w-11 h-11 rounded-[10px] flex items-center justify-center transition-colors duration-state-change ease-state-change ${
                  active ? 'bg-sidebar-hover text-electric-lime' : 'text-sidebar-muted hover:bg-sidebar-hover hover:text-on-obsidian-charcoal'
                }`}
              >
                {active && <span aria-hidden="true" className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-6 rounded-r-full bg-electric-lime" />}
                <GroupIcon size={19} aria-hidden="true" />
                {group.key === 'field' && <span aria-hidden="true" className="absolute right-1.5 top-1.5 w-1.5 h-1.5 rounded-full bg-signal-green lime-glow" />}
              </button>
            );
          })}
          <span aria-hidden="true" className="w-7 h-px bg-rail-divider my-1" />
          <button
            type="button"
            onClick={() => openGroup('__pinned')}
            aria-label="Pinned Favorites"
            title="Pinned Favorites"
            className={`w-11 h-11 rounded-[10px] flex items-center justify-center transition-colors duration-state-change ease-state-change ${
              showPinnedView && drawerOpen ? 'bg-sidebar-hover text-electric-lime' : 'text-sidebar-muted hover:bg-sidebar-hover hover:text-on-obsidian-charcoal'
            }`}
          >
            <Star size={19} aria-hidden="true" />
          </button>
        </nav>

        <div className="mt-auto flex flex-col items-center gap-2">
          <span
            title={pendingBatches > 0 ? `${pendingBatches} batches pending` : 'All batches synced'}
            className={`w-2 h-2 rounded-full ${pendingBatches > 0 ? 'bg-warm-amber' : 'bg-signal-green'}`}
          />
          <div
            title={`${user?.username ?? 'Admin'} (${roleLabel[user?.role ?? ''] ?? user?.role})`}
            className="w-8 h-8 rounded-full bg-electric-lime text-on-electric-lime flex items-center justify-center font-headline font-bold text-body-sm"
          >
            {(user?.username ?? 'SA').slice(0, 2).toUpperCase()}
          </div>
        </div>
      </aside>

      {/* 280px slide-over drawer */}
      {drawerOpen && !dockedActive && (
        <div
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
          className="fixed inset-0 z-30 bg-[rgba(15,23,42,0.22)]"
        />
      )}
      {drawerOpen && (
        <aside
          aria-label="Module drawer"
          className={`w-[280px] h-full bg-pure-white text-light-on-surface flex flex-col ${
            dockedActive ? 'relative z-20 shrink-0 border-r border-light-outline-variant' : 'fixed left-[72px] top-0 z-40 border-r border-light-outline-variant shadow-[0_12px_32px_rgba(15,23,42,0.32)]'
          }`}
        >
          {/* Drawer header */}
          <div className="h-[56px] shrink-0 px-3 flex items-center justify-between gap-2 border-b border-light-outline-variant">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="font-headline font-bold text-title-md text-light-on-surface truncate">{drawerTitle}</h2>
              <span className="px-1.5 py-0.5 rounded-full bg-map-ground text-light-on-surface-variant font-label text-label-sm tabular-nums whitespace-nowrap">
                {drawerCount} {drawerCount === 1 ? 'Page' : 'Pages'}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {!isNarrow && (
                <button
                  type="button"
                  onClick={() => setDocked((d) => !d)}
                  aria-label={dockedActive ? 'Lepas dock (mode overlay)' : 'Dock drawer'}
                  aria-pressed={dockedActive}
                  title={dockedActive ? 'Overlay mode' : 'Dock / pin mode'}
                  className={`w-[30px] h-[30px] rounded-DEFAULT flex items-center justify-center transition-colors duration-state-change ease-state-change ${
                    dockedActive ? 'bg-electric-lime text-on-electric-lime' : 'text-light-on-surface-variant hover:bg-map-ground hover:text-light-on-surface'
                  }`}
                >
                  {dockedActive ? <Pin size={15} aria-hidden="true" /> : <PinOff size={15} aria-hidden="true" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Tutup drawer"
                className="w-[30px] h-[30px] rounded-DEFAULT flex items-center justify-center text-light-on-surface-variant hover:bg-map-ground hover:text-light-on-surface transition-colors duration-state-change ease-state-change"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Inline drawer search */}
          <div className="px-3 pt-3 shrink-0">
            <div className="relative flex items-center">
              <Search size={14} aria-hidden="true" className="absolute left-2.5 text-light-on-surface-variant pointer-events-none" />
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter menu..."
                aria-label="Filter menu"
                className="w-full h-8 pl-8 pr-14 rounded-DEFAULT bg-map-ground text-light-on-surface placeholder:text-light-on-surface-variant font-body text-body-sm outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
              />
              <kbd className="absolute right-2 font-mono text-mono-sm text-light-on-surface-variant bg-pure-white border border-light-outline-variant rounded-sm px-1 py-0.5">Ctrl K</kbd>
            </div>
          </div>

          {/* Scrollable module list */}
          <nav aria-label="Modules" className="flex-1 min-h-0 overflow-y-auto px-2 py-3 flex flex-col gap-3">
            {(showPinnedView ? [] : visibleGroups).map((group) => (
              <div key={group.key} className="flex flex-col gap-0.5">
                <p className="px-2 pb-1 font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                  {group.label}
                </p>
                {group.items.map((item) => {
                  const active = location.pathname === item.to;
                  const ItemIcon = item.icon;
                  const isPinned = pinned.includes(item.to);
                  return (
                    <div
                      key={item.to}
                      className={`group relative flex items-center h-[38px] rounded-DEFAULT transition-colors duration-state-change ease-state-change ${
                        active ? 'bg-map-ground' : 'hover:bg-map-ground'
                      }`}
                    >
                      {active && <span aria-hidden="true" className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-electric-lime" />}
                      <NavLink
                        to={item.to}
                        onClick={() => setDrawerOpen(false)}
                        className={`flex-1 min-w-0 h-full flex items-center gap-2.5 pl-3 pr-1 font-label font-semibold text-label-lg ${
                          active ? 'text-light-on-surface' : 'text-light-on-surface-variant group-hover:text-light-on-surface'
                        }`}
                      >
                        <ItemIcon size={15} aria-hidden="true" className={active ? 'text-obsidian-charcoal' : ''} />
                        <span className="truncate">{item.label}</span>
                        {active && <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-electric-lime shrink-0" />}
                        <span className="ml-auto flex items-center gap-1 shrink-0">{badgeFor(item)}</span>
                      </NavLink>
                      <button
                        type="button"
                        onClick={() => togglePin(item.to)}
                        aria-label={isPinned ? `Lepas pin ${item.label}` : `Pin ${item.label}`}
                        className={`w-7 h-7 mr-1 rounded-DEFAULT flex items-center justify-center shrink-0 transition-opacity duration-state-change ease-state-change ${
                          isPinned ? 'text-obsidian-charcoal' : 'text-light-on-surface-variant opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-obsidian-charcoal'
                        }`}
                      >
                        <Star size={12} fill={isPinned ? 'currentColor' : 'none'} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}

            {showPinnedView && pinnedItems.map((item) => {
              const PinnedIcon = item.icon;
              return (
                <div key={item.to} className="flex items-center h-[38px] rounded-DEFAULT hover:bg-map-ground">
                  <NavLink to={item.to} onClick={() => setDrawerOpen(false)} className="flex-1 h-full flex items-center gap-2.5 px-3 font-label font-semibold text-label-lg text-light-on-surface-variant hover:text-light-on-surface">
                    <PinnedIcon size={15} aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                  <button type="button" onClick={() => togglePin(item.to)} aria-label={`Lepas pin ${item.label}`} className="w-7 h-7 mr-1 text-obsidian-charcoal flex items-center justify-center">
                    <Star size={12} fill="currentColor" aria-hidden="true" />
                  </button>
                </div>
              );
            })}

            {!showPinnedView && visibleGroups.length === 0 && (
              <p className="px-2 py-4 font-body text-body-sm text-light-on-surface-variant">Tidak ada menu yang cocok.</p>
            )}
          </nav>

          {/* Sticky drawer footer: profile card + sync telemetry */}
          <div className="shrink-0 px-3 py-2 border-t border-light-outline-variant flex flex-col gap-2">
            <div className="flex items-center gap-2 rounded-DEFAULT bg-map-ground border border-light-outline-variant px-2 py-1.5">
              <span className="w-8 h-8 rounded-full bg-signal-green text-white flex items-center justify-center shrink-0">
                <UserRound size={15} aria-hidden="true" />
              </span>
              <span className="flex-1 min-w-0 flex flex-col">
                <span className="font-label text-label-md text-light-on-surface truncate">
                  {roleLabel[user?.role ?? ''] ?? user?.role ?? 'Admin'}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                  Operasional • {user?.username}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setPasswordOpen(true)}
                aria-label="Ubah password"
                title="Ubah password"
                className="w-7 h-7 rounded-full flex items-center justify-center text-light-on-surface-variant hover:bg-pure-white hover:text-light-on-surface transition-colors duration-state-change ease-state-change"
              >
                <KeyRound size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Keluar"
                title="Keluar"
                className="w-7 h-7 rounded-full flex items-center justify-center text-light-on-surface-variant hover:bg-pure-white hover:text-crimson-red transition-colors duration-state-change ease-state-change"
              >
                <LogOut size={14} aria-hidden="true" />
              </button>
            </div>

            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span className={`w-2 h-2 rounded-full shrink-0 ${pendingBatches > 0 ? 'bg-warm-amber' : 'bg-signal-green'}`} />
              <span className="font-mono text-mono-sm text-light-on-surface-variant truncate">
                {pendingBatches > 0 ? `${pendingBatches} Batches Pending` : 'All Batches Synced'} • 10/batch
              </span>
            </span>
          </div>
        </aside>
      )}

      {/* Main column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <header className="h-header-height shrink-0 bg-pure-white border-b border-light-outline-variant px-4 flex items-center justify-between gap-3 z-20">
          <div className="flex items-center gap-2.5 min-w-0">
            <p className="font-body text-body-sm text-light-on-surface-variant truncate">
              <span className="text-light-on-surface font-label text-label-md">{currentGroup.label}</span>
              {current && <><span className="mx-1.5">/</span><span className="font-label text-label-md text-light-on-surface">{current.label}</span></>}
            </p>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-map-ground border border-light-outline-variant shrink-0">
              <span className={`w-1.5 h-1.5 rounded-full ${pendingBatches > 0 ? 'bg-warm-amber' : 'bg-signal-green'}`} />
              <span className="font-label text-label-sm text-light-on-surface whitespace-nowrap">
                {pendingBatches > 0 ? `${pendingBatches} Pending` : 'All Batches Synced'}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Buka pencarian (Ctrl+K)"
              className="relative flex items-center gap-2 w-9 sm:w-56 lg:w-64 pl-0 sm:pl-8 pr-0 sm:pr-2 py-1 rounded-DEFAULT bg-map-ground border border-light-outline-variant text-left justify-center sm:justify-start hover:bg-pure-white hover:border-obsidian-charcoal transition-colors duration-state-change ease-state-change"
            >
              <Search size={15} aria-hidden="true" className="text-light-on-surface-variant sm:absolute sm:left-2.5 pointer-events-none" />
              <span className="font-body text-body-sm text-light-on-surface-variant truncate hidden sm:inline">Cari halaman, outlet...</span>
              <kbd className="ml-auto font-mono text-mono-sm text-light-on-surface-variant bg-pure-white border border-light-outline-variant rounded-sm px-1.5 py-0.5 shrink-0 hidden lg:inline">Ctrl K</kbd>
            </button>

            <div className="flex items-center gap-2 pl-2.5 border-l border-light-outline-variant">
              <button
                type="button"
                onClick={() => setPasswordOpen(true)}
                aria-label="Ubah password"
                title="Ubah password"
                className="w-7 h-7 rounded-full border border-light-outline-variant text-light-on-surface-variant hover:bg-map-ground hover:text-light-on-surface flex items-center justify-center transition-colors duration-state-change ease-state-change"
              >
                <KeyRound size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-2 group"
                aria-label="Keluar"
              >
                <div className="w-7 h-7 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal flex items-center justify-center font-headline font-bold text-body-sm">
                  {(user?.username ?? 'S').charAt(0).toUpperCase()}
                </div>
                <div className="hidden md:flex flex-col text-left">
                  <span className="font-label text-label-md text-light-on-surface leading-tight whitespace-nowrap">{user?.username}</span>
                  <span className="font-label text-label-sm text-light-on-surface-variant leading-tight group-hover:text-crimson-red whitespace-nowrap">Keluar</span>
                </div>
              </button>
            </div>
          </div>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
          <Outlet />
        </div>
      </div>

      <ChangePasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
