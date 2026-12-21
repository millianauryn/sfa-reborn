import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

// Self-service password change, opened from the header account control or
// the drawer profile card.
export default function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const firstInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setCurrent('');
    setNext('');
    setConfirm('');
    setError(null);
    setDone(false);
    firstInput.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (next.length < 8) return setError('Password baru minimal 8 karakter.');
    if (next !== confirm) return setError('Konfirmasi password tidak sama.');
    setSaving(true);
    try {
      await api.post('/api/auth/change-password', { currentPassword: current, newPassword: next });
      setDone(true);
    } catch (err: any) {
      setError(err?.message ?? 'Password gagal diubah.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="presentation">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-[rgba(15,23,42,0.32)]" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-password-title"
        className="relative w-full max-w-sm bg-pure-white border border-light-outline-variant rounded-md p-4 flex flex-col gap-3 shadow-[0_12px_32px_rgba(15,23,42,0.32)]"
      >
        <header className="flex items-center justify-between gap-2">
          <h2 id="change-password-title" className="font-headline text-headline-md text-light-on-surface">Ubah Password</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-7 h-7 rounded-DEFAULT flex items-center justify-center text-light-on-surface-variant hover:bg-map-ground"
          >
            ✕
          </button>
        </header>

        {done ? (
          <div className="flex flex-col gap-3">
            <p role="status" className="font-body text-body-sm text-signal-green">Password berhasil diubah. Gunakan password baru saat login berikutnya.</p>
            <button
              type="button"
              onClick={onClose}
              className="self-start px-4 py-1.5 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover"
            >
              Selesai
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-3">
            {[
              { id: 'current-password', label: 'Password lama', value: current, set: setCurrent, ref: firstInput },
              { id: 'new-password', label: 'Password baru (min. 8)', value: next, set: setNext },
              { id: 'confirm-password', label: 'Konfirmasi password baru', value: confirm, set: setConfirm },
            ].map((f) => (
              <label key={f.id} htmlFor={f.id} className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">{f.label}</span>
                <input
                  id={f.id}
                  ref={f.ref}
                  type="password"
                  autoComplete={f.id === 'current-password' ? 'current-password' : 'new-password'}
                  value={f.value}
                  onChange={(e) => f.set(e.target.value)}
                  className="h-8 rounded-DEFAULT border border-light-outline-variant bg-pure-white px-2.5 font-body text-body-md text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-obsidian-charcoal"
                />
              </label>
            ))}

            {error && <p role="alert" className="font-body text-body-sm text-crimson-red">{error}</p>}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 px-4 py-1.5 rounded-full border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-map-ground"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 px-4 py-1.5 rounded-full bg-obsidian-charcoal text-on-obsidian-charcoal font-label text-label-lg hover:bg-sidebar-hover disabled:opacity-50"
              >
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
