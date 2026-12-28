import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Bell, BellRing, LockKeyhole, LogOut } from 'lucide-react';
import { useAuthStore } from '../stores/auth';
import { getWebPushSubscription, subscribeWebPush, unsubscribeWebPush, webPushSupported } from '../utils/webPush';

const roleLabel: Record<string, string> = {
  superadmin: 'Super Admin',
  admin: 'Admin',
  supervisor: 'Supervisor',
  direksi: 'Direksi',
  sales: 'Sales',
  officer: 'Officer',
  observer: 'Observer',
};

// Account popover (profile card + password + logout) shared by the rail
// avatar and the top header control.
export default function AccountMenu({
  trigger, triggerLabel, className = '', placement = 'bottom-right',
  onPassword, onLogout,
}: {
  trigger: ReactNode;
  triggerLabel: string;
  className?: string;
  placement?: 'right' | 'bottom-right';
  onPassword: () => void;
  onLogout: () => void;
}) {
  const user = useAuthStore((s) => s.user);
  const [open, setOpen] = useState(false);
  const [pushSupported] = useState(() => webPushSupported());
  const [pushSubscribed, setPushSubscribed] = useState<boolean | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const firstItemRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    firstItemRef.current?.focus();
    if (pushSupported) {
      getWebPushSubscription()
        .then((s) => setPushSubscribed(!!s))
        .catch(() => setPushSubscribed(null));
    }
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // ARIA menu keyboard pattern: arrows cycle, Home/End jump, Tab leaves.
  const togglePush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    setPushError(null);
    try {
      if (pushSubscribed) {
        await unsubscribeWebPush();
        setPushSubscribed(false);
      } else {
        await subscribeWebPush();
        setPushSubscribed(true);
      }
    } catch (e: any) {
      setPushError(e?.message ?? 'Gagal mengubah notifikasi.');
    } finally {
      setPushBusy(false);
    }
  };
  const onMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role=menuitem]') ?? []);
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={triggerLabel}
        onClick={() => setOpen((o) => !o)}
        className={className}
      >
        {trigger}
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Menu akun"
          onKeyDown={onMenuKeyDown}
          className={`absolute z-[1300] w-60 rounded-md border border-light-outline-variant bg-pure-white hud-shadow overflow-hidden ${
            placement === 'right' ? 'left-full bottom-0 ml-2' : 'right-0 top-full mt-1.5'
          }`}
        >
          <div className="px-3 py-2.5 border-b border-light-outline-variant flex items-center gap-2">
            <span className="w-8 h-8 rounded-full bg-signal-green text-white flex items-center justify-center font-headline font-bold text-body-sm shrink-0">
              {(user?.username ?? 'S').charAt(0).toUpperCase()}
            </span>
            <span className="flex flex-col min-w-0">
              <span className="font-label text-label-lg text-light-on-surface truncate">{user?.username}</span>
              <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant truncate">
                {roleLabel[user?.role ?? ''] ?? user?.role}
              </span>
            </span>
          </div>

          <div className="py-1">
            <button
              ref={firstItemRef}
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); onPassword(); }}
              className="w-[calc(100%-8px)] mx-1 h-9 px-2.5 rounded-DEFAULT flex items-center gap-2.5 font-label text-label-lg text-light-on-surface hover:bg-map-ground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal text-left"
            >
              <LockKeyhole size={15} aria-hidden="true" />
              Ganti password
            </button>
            {pushSupported && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  disabled={pushBusy}
                  onClick={() => { void togglePush(); }}
                  className="w-[calc(100%-8px)] mx-1 h-9 px-2.5 rounded-DEFAULT flex items-center gap-2.5 font-label text-label-lg text-light-on-surface hover:bg-map-ground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal text-left disabled:opacity-60"
                >
                  {pushSubscribed ? <BellRing size={15} aria-hidden="true" /> : <Bell size={15} aria-hidden="true" />}
                  {pushBusy ? 'Memproses…' : pushSubscribed ? 'Notifikasi aktif' : 'Aktifkan notifikasi'}
                </button>
                {pushError && (
                  <div className="px-3 pb-1.5 font-label text-label-sm text-crimson-red">{pushError}</div>
                )}
              </>
            )}
            <div className="border-t border-light-outline-variant my-1" />
            <button
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); onLogout(); }}
              className="w-[calc(100%-8px)] mx-1 h-9 px-2.5 rounded-DEFAULT flex items-center gap-2.5 font-label text-label-lg text-crimson-red hover:bg-crimson-red-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-crimson-red text-left"
            >
              <LogOut size={15} aria-hidden="true" />
              Keluar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
