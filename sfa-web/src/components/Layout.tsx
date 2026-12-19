import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Icon } from './Icon';
import CommandPalette from './CommandPalette';
import { api } from '../api';
import { useAuthStore } from '../stores/auth';

interface NavItem { to: string; label: string; icon: string }
interface NavGroup { label: string; items: NavItem[] }

const roleLabel: Record<string, string> = {
  superadmin: 'Super Admin',
  admin: 'Admin',
  supervisor: 'Supervisor',
  direksi: 'Direksi',
  sales: 'Sales',
  officer: 'Officer',
  observer: 'Observer',
};

// 15 items per the Stitch design. The four pending-domain pages render an
// honest "modul menyusul" placeholder until their backend exists.
const NAV: NavGroup[] = [
  {
    label: 'Overview',
    items: [{ to: '/dashboard', label: 'Dashboard', icon: 'space_dashboard' }],
  },
  {
    label: 'Field Operations',
    items: [
      { to: '/live-map', label: 'Live Tracking Map', icon: 'location_searching' },
      { to: '/orders', label: 'Orders', icon: 'receipt_long' },
      { to: '/payments', label: 'Payments & AR', icon: 'payments' },
      { to: '/approvals', label: 'Approval Center', icon: 'approval' },
      { to: '/returns', label: 'Returns', icon: 'assignment_return' },
      { to: '/outlet-stocks', label: 'Stock Outlet', icon: 'inventory' },
      { to: '/location-stocks', label: 'Stock Gudang & Van', icon: 'warehouse' },
      { to: '/visits', label: 'Visits', icon: 'where_to_vote' },
      { to: '/call-plan', label: 'Call Plan', icon: 'event_note' },
    ],
  },
  {
    label: 'Master Data',
    items: [
      { to: '/outlets', label: 'Outlets', icon: 'storefront' },
      { to: '/sales', label: 'Sales', icon: 'badge' },
      { to: '/products', label: 'Products', icon: 'inventory_2' },
      { to: '/principals', label: 'Principals', icon: 'factory' },
      { to: '/territories', label: 'Territories', icon: 'map' },
    ],
  },
  {
    label: 'Analytics',
    items: [
      { to: '/sales-reports', label: 'Sales Reports', icon: 'bar_chart' },
      { to: '/reports-p1', label: 'Reports P1', icon: 'query_stats' },
      { to: '/territory-reports', label: 'Territory Reports', icon: 'analytics' },
      { to: '/export-center', label: 'Export Center', icon: 'ios_share' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { to: '/users-rbac', label: 'Users & RBAC', icon: 'admin_panel_settings' },
      { to: '/audit-logs', label: 'Audit Logs', icon: 'policy' },
    ],
  },
];

const SIDEBAR_KEY = 'sfa-sidebar-collapsed';

export default function Layout() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(SIDEBAR_KEY) === '1');
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 1023px)').matches);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // Below lg the sidebar becomes an icon rail automatically; the user's own
  // collapse preference is kept for wide screens and persisted separately.
  const rail = collapsed || narrow;

  useEffect(() => {
    localStorage.setItem(SIDEBAR_KEY, collapsed ? '1' : '0');
  }, [collapsed]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const apply = () => setNarrow(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  // Global shortcut: Ctrl+K (Windows/Linux) or Cmd+K (macOS).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const { data: sync } = useQuery<{ pending: number }>({
    queryKey: ['sync-queue'],
    queryFn: () => api.get('/api/sync/queue'),
    staleTime: 60_000,
    retry: false,
  });

  const handleLogout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Session cleanup is server-best-effort; always sign out locally.
    }
    logout();
    navigate('/login', { replace: true });
  };

  const pending = sync?.pending ?? 0;

  return (
    <div className="h-screen w-full flex overflow-hidden bg-cool-alabaster text-light-on-surface font-body antialiased">
      {/* Sidebar */}
      <aside
        data-collapsed={rail}
        id="app-sidebar"
        className={`relative shrink-0 h-full overflow-y-auto bg-obsidian-charcoal text-on-obsidian-charcoal flex flex-col justify-between py-3 px-2.5 select-none transition-[width,padding] duration-200 ease-out ${
          rail ? 'w-16 px-2' : 'w-sidebar-width'
        }`}
      >
        {!narrow && (
          <button
            type="button"
            aria-label="Toggle sidebar"
            aria-expanded={!rail}
            onClick={() => setCollapsed((c) => !c)}
            className="absolute -right-3 top-4 z-30 w-6 h-6 rounded-DEFAULT bg-sidebar-hover border border-sidebar-hover text-sidebar-muted hover:text-on-obsidian-charcoal flex items-center justify-center shadow-md transition-colors duration-state-change ease-state-change"
          >
            <Icon name={rail ? 'chevron_right' : 'chevron_left'} size={16} />
          </button>
        )}

        <div className="flex flex-col gap-3">
          {/* Collapsed brand monogram */}
          <div className={`${rail ? 'flex' : 'hidden'} items-center justify-center pt-1 pb-1`}>
            <div className="w-9 h-9 rounded-DEFAULT bg-electric-lime text-on-electric-lime flex items-center justify-center font-headline font-bold text-headline-md tracking-tight shrink-0">
              SR
            </div>
          </div>

          {/* Brand header */}
          <div className={`${rail ? 'hidden' : 'flex'} items-center gap-2.5 px-1.5 pt-1 pb-1`}>
            <div className="w-8 h-8 rounded-DEFAULT bg-electric-lime text-on-electric-lime flex items-center justify-center shrink-0">
              <Icon name="deployed_code" size={18} fill />
            </div>
            <div className="flex flex-col items-start gap-1 min-w-0">
              <span className="font-title text-title-md text-on-obsidian-charcoal leading-none whitespace-nowrap">
                SFA Return
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-sidebar-hover text-electric-lime font-label text-label-sm whitespace-nowrap">
                {roleLabel[user?.role ?? ''] ?? user?.role}
              </span>
            </div>
          </div>

          {/* Navigation */}
          <nav aria-label="Primary Sidebar Navigation" className="flex flex-col gap-2.5">
            {NAV.map((group) => (
              <div key={group.label} className="flex flex-col gap-0.5">
                <span
                  className={`${rail ? 'h-px bg-sidebar-hover mx-2 my-1 p-0 text-transparent overflow-hidden' : 'px-2 pb-0.5'} font-label text-label-sm uppercase tracking-wider text-sidebar-muted`}
                >
                  {group.label}
                </span>
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    title={item.label}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-2 py-1 rounded-DEFAULT transition-colors duration-state-change ease-state-change ${
                        rail ? 'w-10 h-10 mx-auto justify-center' : 'justify-between'
                      } ${
                        isActive
                          ? 'bg-sidebar-hover text-on-obsidian-charcoal'
                          : 'text-sidebar-muted hover:bg-sidebar-hover hover:text-on-obsidian-charcoal'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon name={item.icon} size={17} className={isActive ? 'text-electric-lime' : ''} fill={isActive} />
                          <span className={`${rail ? 'hidden' : 'font-body text-body-sm truncate'}`}>{item.label}</span>
                        </span>
                        {isActive && !rail && (
                          <span className="w-1.5 h-1.5 rounded-full bg-electric-lime lime-glow shrink-0" />
                        )}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
        </div>

        {/* Footer */}
        <div className={`${rail ? 'flex justify-center' : 'flex justify-between px-2'} pt-2.5 border-t border-sidebar-hover items-center`}>
          <span className={`${rail ? 'hidden' : 'font-mono text-mono-sm text-sidebar-muted'}`}>v4.12 • KSL-BJM</span>
          <span className="font-label text-label-sm text-electric-lime">LIVE</span>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Top header */}
        <header className="h-header-height shrink-0 bg-pure-white border-b border-light-outline-variant px-4 flex items-center justify-between gap-3 z-20">
          <div className="flex items-center gap-2 min-w-0">
            <div className="inline-flex items-center gap-2 px-2 py-1 rounded-full bg-map-ground border border-light-outline-variant">
              <span className={`w-2 h-2 rounded-full shrink-0 ${pending > 0 ? 'bg-warm-amber' : 'bg-electric-lime lime-glow'}`} />
              <span className="font-label text-label-md text-light-on-surface whitespace-nowrap hidden sm:inline">
                {pending > 0 ? `${pending} Batches Pending` : 'All Batches Synced'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Buka pencarian cepat (Ctrl+K)"
              className="relative flex items-center gap-2 w-9 sm:w-52 xl:w-64 pl-0 sm:pl-8 pr-0 sm:pr-2 py-1 rounded-DEFAULT bg-map-ground border border-light-outline-variant text-left justify-center sm:justify-start hover:bg-pure-white hover:border-obsidian-charcoal transition-colors duration-state-change ease-state-change"
            >
              <Icon name="search" size={16} className="text-light-on-surface-variant sm:absolute sm:left-2.5 pointer-events-none" />
              <span className="font-body text-body-sm text-light-on-surface-variant truncate hidden sm:inline">Cari halaman, outlet, sales...</span>
              <kbd className="ml-auto font-mono text-mono-sm text-light-on-surface-variant bg-pure-white border border-light-outline-variant rounded-sm px-1.5 py-0.5 shrink-0 hidden lg:inline">Ctrl K</kbd>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-2 pl-2.5 border-l border-light-outline-variant group"
              aria-label="Keluar"
            >
              <div className="w-7 h-7 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal flex items-center justify-center font-headline font-bold text-body-sm">
                {(user?.username ?? 'S').charAt(0).toUpperCase()}
              </div>
              <div className="hidden md:flex flex-col text-left">
                <span className="font-label text-label-md text-light-on-surface leading-tight whitespace-nowrap">
                  {user?.username}
                </span>
                <span className="font-label text-label-sm text-light-on-surface-variant leading-tight group-hover:text-crimson-red whitespace-nowrap">
                  Keluar
                </span>
              </div>
            </button>
          </div>
        </header>

        {/* Scrollable content only: sidebar + top header stay fixed */}
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
          <Outlet />
        </div>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
