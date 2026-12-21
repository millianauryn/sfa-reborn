import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LockKeyhole, LogOut } from 'lucide-react';
import { useAuthStore } from '../stores/auth';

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
  const wrapRef = useRef<HTMLDivElement>(null);
  const firstItemRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    firstItemRef.current?.focus();
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <button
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
          role="menu"
          aria-label="Menu akun"
          className={`absolute z-[1300] w-56 rounded-md border border-light-outline-variant bg-pure-white hud-shadow overflow-hidden ${
            placement === 'right' ? 'left-full bottom-0 ml-2' : 'right-0 top-full mt-1.5'
          }`}
        >
          <div className="px-3 py-2 border-b border-light-outline-variant">
            <p className="font-label text-label-lg text-light-on-surface truncate">{user?.username}</p>
            <p className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
              {roleLabel[user?.role ?? ''] ?? user?.role}
            </p>
          </div>

          <div className="py-1">
            <button
              ref={firstItemRef}
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); onPassword(); }}
              className="w-full px-3 py-2 flex items-center gap-2.5 font-label text-label-lg text-light-on-surface hover:bg-map-ground text-left"
            >
              <LockKeyhole size={15} aria-hidden="true" />
              Ganti password
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); onLogout(); }}
              className="w-full px-3 py-2 flex items-center gap-2.5 font-label text-label-lg text-crimson-red hover:bg-crimson-red-soft text-left"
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
