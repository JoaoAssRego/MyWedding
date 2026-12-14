import type { ReactNode } from "react";

/** The frame of the pages outside the app: login, signup, invitation. */
export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <svg viewBox="0 0 32 32" className="size-11" aria-hidden="true">
            <rect width="32" height="32" rx="8" className="fill-accent" />
            <circle cx="12.5" cy="16" r="6" fill="none" stroke="#faf7f2" strokeWidth="2" />
            <circle cx="19.5" cy="16" r="6" fill="none" stroke="#f0cdbf" strokeWidth="2" />
          </svg>
          <h1 className="mt-5 text-3xl">{title}</h1>
          {subtitle && <p className="mt-2 text-sm text-ink-soft">{subtitle}</p>}
        </div>
        <div className="rounded-xl border border-line bg-surface p-6 shadow-card sm:p-8">{children}</div>
        {footer && <p className="mt-6 text-center text-sm text-ink-soft">{footer}</p>}
      </div>
    </div>
  );
}
