import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

// Lightweight calendar popup (no dependency): Indonesian month names, no-UI
// beyond what the date filter needs. Dates are 'YYYY-MM-DD'.

const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const DAY_NAMES = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const pad = (n: number) => String(n).padStart(2, '0');
export const todayISO = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const parseISO = (iso: string): Date | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};
const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const displayDate = (iso: string) => {
  const d = parseISO(iso);
  return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : iso;
};

interface Props {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  /** Earliest selectable date, inclusive (YYYY-MM-DD). */
  min?: string;
  /** Latest selectable date, inclusive (YYYY-MM-DD). */
  max?: string;
  id?: string;
}

export function DatePicker({ label, value, onChange, min, max, id }: Props) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<{ year: number; month: number }>(() => {
    const d = parseISO(value) ?? parseISO(todayISO())!;
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [position, setPosition] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const autoId = useId();
  const fieldId = id ?? autoId.replace(/:/g, '');

  const positionPop = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const below = window.innerHeight - rect.bottom;
    const openUp = below < 320 && rect.top > below;
    setPosition({
      left: Math.min(rect.left, window.innerWidth - 300),
      ...(openUp ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
    });
  };

  const openCalendar = () => {
    positionPop();
    const d = parseISO(value) ?? parseISO(todayISO())!;
    setView({ year: d.getFullYear(), month: d.getMonth() });
    setOpen(true);
  };

  const isDisabled = (iso: string) =>
    (min != null && iso < min) || (max != null && iso > max);

  const pick = (iso: string) => {
    onChange(iso);
    setOpen(false);
    triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); triggerRef.current?.focus(); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const cur = parseISO(value);
        if (cur && !isDisabled(toISO(new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + delta)))) {
          pick(toISO(new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + delta)));
        }
      }
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!triggerRef.current?.contains(target) && !popRef.current?.contains(target)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    const update = () => positionPop();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, value, min, max]);

  // Build the month grid (Sunday-first weeks).
  const first = new Date(view.year, view.month, 1);
  const grid: Array<{ iso: string; day: number; inMonth: boolean }> = [];
  for (let i = 0; i < first.getDay(); i++) {
    const d = new Date(view.year, view.month, i - first.getDay() + 1);
    grid.push({ iso: toISO(d), day: d.getDate(), inMonth: false });
  }
  for (let day = 1; ; day++) {
    const d = new Date(view.year, view.month, day);
    if (d.getMonth() !== view.month) break;
    grid.push({ iso: toISO(d), day, inMonth: true });
  }
  while (grid.length % 7 !== 0) {
    const d = new Date(view.year, view.month, grid.length - first.getDay() + 1);
    grid.push({ iso: toISO(d), day: d.getDate(), inMonth: false });
  }
  const today = todayISO();
  const monthPrev = new Date(view.year, view.month - 1, 1);
  const monthNext = new Date(view.year, view.month + 1, 1);

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={fieldId} className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">{label}</label>
      <button
        ref={triggerRef}
        id={fieldId}
        type="button"
        onClick={() => (open ? setOpen(false) : openCalendar())}
        className="w-full h-8 inline-flex items-center justify-between gap-2 rounded-DEFAULT border border-light-outline-variant bg-cool-alabaster px-2.5 font-body text-body-sm text-light-on-surface hover:bg-pure-white hover:border-obsidian-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal cursor-pointer"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}, pilih tanggal`}
      >
        <span className="tabular-nums">{displayDate(value)}</span>
        <Icon name="calendar_today" size={14} className="text-light-on-surface-variant shrink-0" />
      </button>

      {open && position && createPortal(
        <div
          ref={popRef}
          role="dialog"
          aria-modal="false"
          aria-label={`Kalender ${label}`}
          style={position}
          className="fixed z-[1200] w-72 rounded-md border border-light-outline-variant bg-pure-white hud-shadow p-2 flex flex-col gap-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Bulan sebelumnya"
              onClick={() => setView({ year: monthPrev.getFullYear(), month: monthPrev.getMonth() })}
              className="w-8 h-8 rounded-DEFAULT border border-light-outline-variant flex items-center justify-center text-light-on-surface-variant hover:bg-map-ground cursor-pointer"
            >
              <Icon name="chevron_left" size={16} />
            </button>
            <span className="font-label text-label-md text-light-on-surface">
              {MONTHS_ID[view.month]} {view.year}
            </span>
            <button
              type="button"
              aria-label="Bulan berikutnya"
              onClick={() => setView({ year: monthNext.getFullYear(), month: monthNext.getMonth() })}
              className="w-8 h-8 rounded-DEFAULT border border-light-outline-variant flex items-center justify-center text-light-on-surface-variant hover:bg-map-ground cursor-pointer"
            >
              <Icon name="chevron_right" size={16} />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {DAY_NAMES.map((n) => (
              <span key={n} className="text-center font-label text-label-sm text-light-on-surface-variant py-0.5">{n}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {grid.map(({ iso, day, inMonth }) => {
              const disabled = isDisabled(iso);
              const isToday = iso === today;
              const isValue = iso === value;
              return (
                <button
                  key={iso}
                  type="button"
                  disabled={disabled}
                  onClick={() => pick(iso)}
                  aria-label={iso}
                  aria-current={isValue ? 'date' : undefined}
                  className={`h-8 rounded-DEFAULT font-mono text-mono-sm tabular-nums cursor-pointer ${
                    isValue
                      ? 'bg-obsidian-charcoal text-on-obsidian-charcoal font-bold'
                      : disabled
                        ? 'text-light-on-surface-variant/50 cursor-not-allowed'
                        : inMonth
                          ? 'text-light-on-surface hover:bg-map-ground'
                          : 'text-light-on-surface-variant/70 hover:bg-map-ground'
                  } ${isToday && !isValue ? 'ring-1 ring-obsidian-charcoal/60' : ''}`}
                >
                  {day}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between border-t border-light-outline-variant pt-1.5">
            <button
              type="button"
              disabled={isDisabled(today)}
              onClick={() => pick(today)}
              className="px-2 h-7 rounded-DEFAULT font-label text-label-sm text-light-on-surface hover:bg-map-ground disabled:text-light-on-surface-variant/50 cursor-pointer disabled:cursor-not-allowed"
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => { setOpen(false); triggerRef.current?.focus(); }}
              className="px-2 h-7 rounded-DEFAULT font-label text-label-sm text-light-on-surface hover:bg-map-ground cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

export default DatePicker;
