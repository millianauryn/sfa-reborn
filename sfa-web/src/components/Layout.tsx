import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Icon } from './Icon';
import { api } from '../api';
import { useAuthStore } from '../stores/auth';
import type { MasterData } from '../types';

interface NavItem { to: string; label: string; icon: string }
interface NavGroup { label: string; items: NavItem[] }

const roleLabel: Record<string, string> = {
  superadmin: 'Super Admin',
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

export default function Layout() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);

  const { data: master } = useQuery<MasterData>({
    queryKey: ['master-data'],
    queryFn: () => api.get('/api/master-data'),
    staleTime: 600_000,
  });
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

  const territories = ['All Territories', ...(master?.branches ?? []).map((b) => b.name)];

  return (
    <div className="h-screen w-full flex overflow-hidden bg-cool-alabaster text-light-on-surface font-body antialiased">
      {/* Sidebar */}
      <aside
        data-collapsed={collapsed}
        id="app-sidebar"
        className={`relative shrink-0 h-full overflow-y-auto bg-obsidian-charcoal text-on-obsidian-charcoal flex flex-col justify-between py-4 px-3 select-none transition-[width,padding] duration-200 ease-out ${
          collapsed ? 'w-[72px] px-2.5' : 'w-sidebar-width'
        }`}
      >
        <button
          type="button"
          aria-label="Toggle sidebar"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((c) => !c)}
          className="absolute -right-3 top-5 z-30 w-6 h-6 rounded-DEFAULT bg-sidebar-hover border border-sidebar-hover text-sidebar-muted hover:text-on-obsidian-charcoal flex items-center justify-center shadow-md transition-colors duration-state-change ease-state-change"
        >
          <Icon name={collapsed ? 'chevron_right' : 'chevron_left'} size={16} />
        </button>

        <div className="flex flex-col gap-4">
          {/* Collapsed brand monogram */}
          <div className={`${collapsed ? 'flex' : 'hidden'} items-center justify-center pt-1 pb-2`}>
            <div className="w-10 h-10 rounded-DEFAULT bg-electric-lime text-on-electric-lime flex items-center justify-center font-headline font-bold text-headline-md tracking-tight shrink-0">
              SR
            </div>
          </div>

          {/* Brand header */}
          <div className={`${collapsed ? 'hidden' : 'flex'} items-center gap-3 px-2 pt-1 pb-2`}>
            <div className="w-9 h-9 rounded-DEFAULT bg-electric-lime text-on-electric-lime flex items-center justify-center shrink-0">
              <Icon name="deployed_code" size={20} fill />
            </div>
            <div className="flex flex-col items-start gap-1">
              <span className="font-title text-title-md text-on-obsidian-charcoal leading-none whitespace-nowrap">
                SFA Return
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-sidebar-hover text-electric-lime font-label text-label-sm whitespace-nowrap">
                {roleLabel[user?.role ?? ''] ?? user?.role}
              </span>
            </div>
          </div>

          {/* Navigation */}
          <nav aria-label="Primary Sidebar Navigation" className="flex flex-col gap-3.5">
            {NAV.map((group) => (
              <div key={group.label} className="flex flex-col gap-0.5">
                <span
                  className={`${collapsed ? 'h-px bg-sidebar-hover mx-2 my-1 p-0 text-transparent overflow-hidden' : 'px-2.5 pb-1'} font-label text-label-sm uppercase tracking-wider text-sidebar-muted`}
                >
                  {group.label}
                </span>
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    title={item.label}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-2.5 py-1.5 rounded-DEFAULT transition-colors duration-state-change ease-state-change ${
                        collapsed ? 'w-11 h-11 mx-auto justify-center' : 'justify-between'
                      } ${
                        isActive
                          ? 'bg-sidebar-hover text-on-obsidian-charcoal'
                          : 'text-sidebar-muted hover:bg-sidebar-hover hover:text-on-obsidian-charcoal'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span className={`flex items-center gap-2.5 ${collapsed ? '' : ''}`}>
                          <Icon name={item.icon} size={18} className={isActive ? 'text-electric-lime' : ''} fill={isActive} />
                          <span className={`${collapsed ? 'hidden' : 'font-body text-body-sm'}`}>{item.label}</span>
                        </span>
                        {isActive && !collapsed && (
                          <span className="w-2 h-2 rounded-full bg-electric-lime lime-glow shrink-0" />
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
        <div className={`${collapsed ? 'flex justify-center' : 'flex justify-between px-2.5'} pt-3 border-t border-sidebar-hover items-center`}>
          <span className={`${collapsed ? 'hidden' : 'font-mono text-mono-sm text-sidebar-muted'}`}>v4.12 • KSL-BJM</span>
          <span className="font-label text-label-sm text-electric-lime">LIVE</span>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Top header */}
        <header className="h-header-height shrink-0 bg-pure-white border-b border-light-outline-variant px-6 flex items-center justify-between gap-4 z-20">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-DEFAULT bg-pure-white text-obsidian-charcoal border border-light-outline-variant hover:bg-map-ground transition-colors duration-state-change ease-state-change"
            >
              <Icon name="location_on" size={17} className="text-light-on-surface-variant" />
              <span className="font-label text-label-lg whitespace-nowrap">
                {territories[0]}{territories.length > 1 ? ` • ${territories[1]}` : ''}
              </span>
              <Icon name="expand_more" size={17} className="text-light-on-surface-variant" />
            </button>

            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-map-ground border border-light-outline-variant">
              <span className={`w-2 h-2 rounded-full shrink-0 ${(sync?.pending ?? 0) > 0 ? 'bg-warm-amber' : 'bg-electric-lime lime-glow'}`} />
              <span className="font-label text-label-md text-light-on-surface whitespace-nowrap">
                {(sync?.pending ?? 0) > 0 ? `${sync?.pending} Batches Pending` : 'All Batches Synced'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <form role="search" className="relative flex items-center w-72" onSubmit={(e) => e.preventDefault()}>
              <Icon name="search" size={18} className="text-light-on-surface-variant absolute left-3 pointer-events-none" />
              <input
                type="search"
                aria-label="Search outlets, reps, or orders"
                placeholder="Search outlets, reps, orders..."
                className="w-full pl-9 pr-3 py-1.5 rounded-DEFAULT bg-map-ground border border-light-outline-variant text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:bg-pure-white focus:border-obsidian-charcoal focus:ring-0 transition-colors duration-state-change ease-state-change"
              />
            </form>

            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-2.5 pl-2 border-l border-light-outline-variant group"
              aria-label="Keluar"
            >
              <div className="w-8 h-8 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal flex items-center justify-center font-headline font-bold text-body-sm">
                {(user?.username ?? 'S').charAt(0).toUpperCase()}
              </div>
              <div className="flex flex-col text-left">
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

        {/* Scrollable content only — sidebar + top header stay fixed */}
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
