import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Icon } from './Icon';
import { api } from '../api';

// Quick search over pages and master data. Ctrl+K opens it from anywhere.
// Every entry navigates to a real page, so nothing here is a dead control.

type Group = 'Halaman' | 'Outlet' | 'Sales' | 'Dokumen';

interface PaletteItem {
  id: string;
  group: Group;
  icon: string;
  title: string;
  subtitle?: string;
  to: string;
}

interface OutletLite { id: number; name: string; city: string | null }
interface PositionLite { id: number; name: string; positionType: string }
interface DocLite { id: number; salesman: string | null; product: string | null; wilayah: string | null }

const PAGES: PaletteItem[] = [
  { id: 'p-dashboard', group: 'Halaman', icon: 'space_dashboard', title: 'Dashboard', to: '/dashboard' },
  { id: 'p-live', group: 'Halaman', icon: 'location_searching', title: 'Live Tracking Map', to: '/live-map' },
  { id: 'p-orders', group: 'Halaman', icon: 'receipt_long', title: 'Orders', to: '/orders' },
  { id: 'p-visits', group: 'Halaman', icon: 'where_to_vote', title: 'Visits', to: '/visits' },
  { id: 'p-callplan', group: 'Halaman', icon: 'event_note', title: 'Call Plan', to: '/call-plan' },
  { id: 'p-outlets', group: 'Halaman', icon: 'storefront', title: 'Outlets', to: '/outlets' },
  { id: 'p-sales', group: 'Halaman', icon: 'badge', title: 'Sales', to: '/sales' },
  { id: 'p-products', group: 'Halaman', icon: 'inventory_2', title: 'Products', to: '/products' },
  { id: 'p-principals', group: 'Halaman', icon: 'factory', title: 'Principals', to: '/principals' },
  { id: 'p-territories', group: 'Halaman', icon: 'map', title: 'Territories', to: '/territories' },
  { id: 'p-sales-reports', group: 'Halaman', icon: 'bar_chart', title: 'Sales Reports', to: '/sales-reports' },
  { id: 'p-territory-reports', group: 'Halaman', icon: 'analytics', title: 'Territory Reports', to: '/territory-reports' },
  { id: 'p-export', group: 'Halaman', icon: 'ios_share', title: 'Export Center', to: '/export-center' },
  { id: 'p-users', group: 'Halaman', icon: 'admin_panel_settings', title: 'Users & RBAC', to: '/users-rbac' },
  { id: 'p-audit', group: 'Halaman', icon: 'policy', title: 'Audit Logs', to: '/audit-logs' },
];

const MAX_PER_GROUP = 5;

export default function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Same query keys as the pages, so opening the palette reuses cached data.
  const { data: outletsData } = useQuery<{ outlets: OutletLite[] }>({
    queryKey: ['outlets'],
    queryFn: () => api.get('/api/outlets'),
    enabled: open,
    staleTime: 600_000,
  });
  const { data: positionsData } = useQuery<{ positions: PositionLite[] }>({
    queryKey: ['positions'],
    queryFn: () => api.get('/api/positions'),
    enabled: open,
    staleTime: 600_000,
  });
  const { data: docsData } = useQuery<{ documents: DocLite[] }>({
    queryKey: ['documents'],
    queryFn: () => api.get('/api/documents?limit=500'),
    enabled: open,
    staleTime: 60_000,
  });

  const allItems = useMemo<PaletteItem[]>(() => {
    const outlets: PaletteItem[] = (outletsData?.outlets ?? []).map((o) => ({
      id: `o-${o.id}`,
      group: 'Outlet',
      icon: 'storefront',
      title: o.name,
      subtitle: o.city ?? undefined,
      to: '/outlets',
    }));
    const sales: PaletteItem[] = (positionsData?.positions ?? [])
      .filter((p) => p.positionType === 'SALES')
      .map((p) => ({
        id: `s-${p.id}`,
        group: 'Sales',
        icon: 'badge',
        title: p.name,
        subtitle: 'Sales rep',
        to: '/sales',
      }));
    const docs: PaletteItem[] = (docsData?.documents ?? []).map((d) => ({
      id: `d-${d.id}`,
      group: 'Dokumen',
      icon: 'receipt_long',
      title: `DOC-${String(d.id).padStart(4, '0')}`,
      subtitle: [d.salesman, d.product, d.wilayah].filter(Boolean).join(' · ') || undefined,
      to: '/orders',
    }));
    return [...PAGES, ...outlets, ...sales, ...docs];
  }, [outletsData, positionsData, docsData]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (item: PaletteItem) =>
      !q
      || item.title.toLowerCase().includes(q)
      || (item.subtitle ?? '').toLowerCase().includes(q)
      || item.group.toLowerCase().includes(q);

    const perGroup = new Map<Group, PaletteItem[]>();
    for (const item of allItems) {
      if (!matches(item)) continue;
      const list = perGroup.get(item.group) ?? [];
      if (list.length >= (q ? MAX_PER_GROUP : 8)) continue;
      list.push(item);
      perGroup.set(item.group, list);
    }
    // Keep the declared group order: pages first, then master data.
    const order: Group[] = ['Halaman', 'Outlet', 'Sales', 'Dokumen'];
    return order.flatMap((g) => perGroup.get(g) ?? []);
  }, [allItems, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const el = results[active] ? document.getElementById(`cp-${results[active].id}`) : null;
    el?.scrollIntoView({ block: 'nearest' });
  }, [active, open, results]);

  if (!open) return null;

  const choose = (item: PaletteItem) => {
    navigate(item.to);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[1000] bg-obsidian-charcoal/50 flex items-start justify-center px-4 pt-[12vh]"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pencarian cepat"
        className="w-full max-w-xl bg-pure-white rounded-lg hud-shadow border border-light-outline-variant overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative flex items-center border-b border-light-outline-variant">
          <Icon name="search" size={18} className="text-light-on-surface-variant absolute left-3.5 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-results"
            aria-activedescendant={results[active] ? `cp-${results[active].id}` : undefined}
            aria-autocomplete="list"
            aria-label="Cari halaman, outlet, sales, atau dokumen"
            placeholder="Cari halaman, outlet, sales, dokumen..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((i) => Math.min(i + 1, results.length - 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((i) => Math.max(i - 1, 0));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                const item = results[active];
                if (item) choose(item);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            className="w-full pl-10 pr-3 py-3 bg-transparent text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none"
          />
          <button
            type="button"
            aria-label="Tutup pencarian"
            onClick={onClose}
            className="mr-2 w-7 h-7 rounded-DEFAULT flex items-center justify-center text-light-on-surface-variant hover:bg-map-ground shrink-0"
          >
            <Icon name="close" size={16} />
          </button>
        </div>

        <ul id="command-palette-results" role="listbox" aria-label="Hasil pencarian" className="max-h-[52vh] overflow-y-auto py-1">
          {results.map((item, i) => (
            <Fragment key={item.id}>
              {(i === 0 || results[i - 1].group !== item.group) && (
                <li role="presentation" className="px-3 pt-2 pb-1 font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                  {item.group}
                </li>
              )}
              <li
                id={`cp-${item.id}`}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(item)}
                className={`mx-1 px-2.5 py-1.5 rounded-DEFAULT flex items-center gap-2.5 ${
                  i === active ? 'bg-obsidian-charcoal text-on-obsidian-charcoal' : 'text-light-on-surface hover:bg-map-ground'
                }`}
              >
                <Icon name={item.icon} size={16} className={i === active ? 'text-electric-lime shrink-0' : 'text-light-on-surface-variant shrink-0'} />
                <span className="font-body text-body-sm truncate">{item.title}</span>
                {item.subtitle && (
                  <span className={`ml-auto font-mono text-mono-sm truncate max-w-[45%] ${i === active ? 'text-on-obsidian-charcoal/70' : 'text-light-on-surface-variant'}`}>
                    {item.subtitle}
                  </span>
                )}
              </li>
            </Fragment>
          ))}
          {results.length === 0 && (
            <li className="px-4 py-6 text-center font-body text-body-sm text-light-on-surface-variant">
              Tidak ada hasil untuk "{query}".
            </li>
          )}
        </ul>

        <div className="flex items-center gap-4 px-3.5 py-2 border-t border-light-outline-variant font-label text-label-sm text-light-on-surface-variant">
          <span className="inline-flex items-center gap-1"><Icon name="arrow_upward" size={12} /> <Icon name="arrow_downward" size={12} /> pilih</span>
          <span className="inline-flex items-center gap-1"><Icon name="keyboard_return" size={12} /> buka</span>
          <span className="inline-flex items-center gap-1"><Icon name="close" size={12} /> tutup</span>
          <span className="ml-auto font-mono text-mono-sm">{results.length} hasil</span>
        </div>
      </div>
    </div>
  );
}
