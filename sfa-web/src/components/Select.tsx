import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

// Select-only combobox (ARIA APG pattern): a button trigger plus a listbox
// popover rendered in a portal, so no modal or scroll container can clip it.
// The popover has its own search field, so every dropdown in the project is
// filterable. Keyboard: Enter/Space/Arrow opens, arrows move, Enter picks,
// Esc closes, and typing in the search filters.

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
}

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  ariaLabel: string;
  className?: string;
  align?: 'left' | 'right';
  placeholder?: string;
  /** Colored trigger for status values (permission matrix): full / read / none. */
  tone?: 'full' | 'read' | 'none';
  /** Notified whenever the internal search text changes (server-backed options). */
  onSearchChange?: (query: string) => void;
}

interface ListPosition {
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
  minWidth: number;
  maxWidth: number;
}

export default function Select({
  value, onChange, options, ariaLabel, className = '', align = 'left', placeholder = 'Pilih...', tone, onSearchChange,
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState<ListPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId().replace(/:/g, '');
  const optionId = (i: number) => `${listId}-opt-${i}`;
  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) =>
      `${o.label} ${o.hint ?? ''}`.toLowerCase().includes(q));
  }, [options, search]);

  const positionList = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    // Flip above the trigger when there is more room above than below.
    const below = window.innerHeight - rect.bottom;
    const openUp = below < 280 && rect.top > below;
    // Clamp width to the viewport so the list never runs off-screen.
    const available = align === 'right' ? rect.right - 8 : window.innerWidth - rect.left - 8;
    setPosition({
      ...(align === 'right' ? { right: window.innerWidth - rect.right } : { left: rect.left }),
      ...(openUp ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
      minWidth: Math.min(rect.width, 320),
      maxWidth: Math.min(320, Math.max(available, 120)),
    });
  };

  const openList = (dir: 1 | -1) => {
    positionList();
    setSearch('');
    setActive(selectedIndex >= 0 ? selectedIndex : dir === 1 ? 0 : Math.max(options.length - 1, 0));
    setOpen(true);
  };

  const choose = (option?: SelectOption) => {
    if (!option) return;
    onChange(option.value);
    setOpen(false);
  };

  // Focus the search field as soon as the popover opens.
  useEffect(() => {
    if (open) searchRef.current?.focus();
  }, [open]);

  // Server-backed option lists: report search text upward as it changes.
  useEffect(() => {
    if (open) onSearchChange?.(search);
  }, [search, open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the active index inside the filtered list.
  useEffect(() => {
    setActive((i) => Math.min(i, Math.max(filtered.length - 1, 0)));
  }, [filtered.length]);

  // Click outside (trigger or portaled popover) closes.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!triggerRef.current?.contains(target) && !listRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  // The popover is fixed-positioned: follow the trigger when the page scrolls.
  useEffect(() => {
    if (!open) return;
    const update = () => positionList();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the active option visible while navigating.
  useEffect(() => {
    if (!open) return;
    document.getElementById(optionId(active))?.scrollIntoView({ block: 'nearest' });
  }, [active, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const move = (delta: number) => {
    setActive((i) => Math.min(Math.max(i + delta, 0), Math.max(filtered.length - 1, 0)));
  };

  const onTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (open) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openList(e.key === 'ArrowUp' ? -1 : 1);
    }
  };

  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      move(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      move(-1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActive(Math.max(filtered.length - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(filtered[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? optionId(active) : undefined}
        aria-label={ariaLabel}
        onClick={() => (open ? setOpen(false) : openList(1))}
        onKeyDown={onTriggerKeyDown}
        className={`w-full h-8 inline-flex items-center justify-between gap-2 rounded-DEFAULT border px-2.5 font-body text-body-sm transition-colors duration-state-change ease-state-change ${
          tone === 'full'
            ? 'border-gps-verified bg-gps-verified-soft text-on-gps-verified hover:bg-gps-verified-soft'
            : tone === 'read'
              ? 'border-enterprise-blue bg-enterprise-blue/10 text-enterprise-blue hover:bg-enterprise-blue/10'
              : tone === 'none'
                ? 'border-crimson-red bg-crimson-red-soft text-crimson-red-deep hover:bg-crimson-red-soft'
                : `bg-cool-alabaster text-light-on-surface ${
                    open
                      ? 'border-obsidian-charcoal bg-pure-white'
                      : 'border-light-outline-variant hover:bg-pure-white hover:border-obsidian-charcoal'
                  }`
        }`}
      >
        <span className={`truncate text-left ${selected ? '' : 'text-light-on-surface-variant'}`}>
          {selected?.label ?? placeholder}
        </span>
        <Icon
          name="expand_more"
          size={16}
          className={`text-light-on-surface-variant shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && position && createPortal(
        <div
          ref={listRef}
          style={position}
          className="fixed z-[1200] w-max rounded-md border border-light-outline-variant bg-pure-white hud-shadow flex flex-col overflow-hidden"
        >
          {/* Search inside every dropdown */}
          <div className="p-1.5 pb-1 border-b border-light-outline-variant">
            <div className="relative flex items-center">
              <Icon name="search" size={14} className="absolute left-2 text-light-on-surface-variant pointer-events-none" />
              <input
                ref={searchRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={onSearchKeyDown}
                placeholder="Cari..."
                aria-label={`Cari ${ariaLabel}`}
                className="w-full h-7 pl-7 pr-2 rounded-DEFAULT border border-light-outline-variant bg-cool-alabaster font-body text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
              />
            </div>
          </div>

          <ul
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            className="max-h-52 overflow-y-auto py-1"
          >
            {filtered.map((option, i) => (
              <li
                key={option.value}
                id={optionId(i)}
                role="option"
                aria-selected={option.value === value}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => choose(option)}
                onMouseEnter={() => setActive(i)}
                className={`mx-1 px-2.5 py-1.5 rounded-DEFAULT flex items-center gap-2 cursor-pointer ${
                  i === active ? 'bg-map-ground' : ''
                }`}
              >
                <span className="flex flex-col min-w-0 flex-1">
                  <span className={`font-body text-body-sm text-light-on-surface truncate ${option.value === value ? 'font-semibold' : ''}`}>
                    {option.label}
                  </span>
                  {option.hint && (
                    <span className="font-label text-label-sm text-light-on-surface-variant truncate">{option.hint}</span>
                  )}
                </span>
                {option.value === value && <Icon name="check" size={14} className="text-gps-verified shrink-0" />}
              </li>
            ))}
            {filtered.length === 0 && (
              <li className="px-2.5 py-2 font-body text-body-sm text-light-on-surface-variant">Tidak ada opsi.</li>
            )}
          </ul>
        </div>,
        document.body,
      )}
    </div>
  );
}
