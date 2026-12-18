import { Icon } from './Icon';

// Small shared states so every data page can be honest when a request fails
// or is still loading, without a full-page spinner flicker.
export function ErrorBanner({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-center gap-2.5 rounded-md border border-crimson-red bg-crimson-red-soft px-3 py-2">
      <Icon name="error" size={16} className="text-crimson-red shrink-0" />
      <span className="font-body text-body-sm text-light-on-surface flex-1">
        {message ?? 'Gagal memuat data.'}
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="font-label text-label-md text-crimson-red underline underline-offset-2 shrink-0"
        >
          Coba lagi
        </button>
      )}
    </div>
  );
}

export function LoadingRows({ label = 'Memuat data' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2.5 px-1 py-3 font-body text-body-sm text-light-on-surface-variant">
      <span className="w-3.5 h-3.5 rounded-full border-2 border-light-outline border-t-obsidian-charcoal animate-spin shrink-0" />
      {label}...
    </div>
  );
}
