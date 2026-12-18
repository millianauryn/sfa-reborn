import type { ReactNode } from 'react';

// Compact, consistent page title block used across all data pages.
export default function PageHeader({ title, description, actions }: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-col gap-0.5 min-w-0">
        <h1 className="font-headline text-headline-lg text-light-on-surface truncate">{title}</h1>
        {description && (
          <p className="font-body text-body-sm text-light-on-surface-variant">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </header>
  );
}
