import { LoaderCircle, TriangleAlert, type LucideIcon } from "lucide-react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from "react";
import { errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { Button } from "./button";

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[28px] leading-tight">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-ink-soft">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-xl border border-line bg-surface shadow-card", className)} {...props} />;
}

export function CardHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
      <div>
        <h2 className="text-lg leading-snug">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-ink-soft">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** A figure with its label: the building block of the summary rows. */
export function Stat({
  label,
  value,
  hint,
  tone,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "positive" | "danger" | "warning";
  className?: string;
}) {
  return (
    // A container, so the figure can size itself to the column it is in: an
    // amount is never cut short, it gets smaller and, at worst, wraps.
    <div className={cn("@container min-w-0", className)}>
      <p className="text-xs font-medium tracking-wide text-muted uppercase">{label}</p>
      <p
        className={cn(
          "tabular mt-1 font-display text-[clamp(1.0625rem,12cqw,1.5rem)] leading-8 [overflow-wrap:anywhere]",
          tone === "positive" && "text-positive",
          tone === "danger" && "text-danger",
          tone === "warning" && "text-warning",
        )}
      >
        {value}
      </p>
      {hint && <p className="mt-0.5 text-xs text-ink-soft">{hint}</p>}
    </div>
  );
}

const tones = {
  neutral: "bg-sunken text-ink-soft",
  positive: "bg-positive-soft text-positive",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
  accent: "bg-accent-soft text-accent-strong",
};

export type Tone = keyof typeof tones;

export function Badge({ tone = "neutral", className, ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", tones[tone], className)}
      {...props}
    />
  );
}

/** A bar showing how much of a total is done. Decorative: the numbers are always written next to it. */
export function ProgressBar({
  percent,
  tone = "accent",
  className,
}: {
  percent: number;
  tone?: "accent" | "positive" | "danger" | "neutral";
  className?: string;
}) {
  const fill = { accent: "bg-accent", positive: "bg-positive", danger: "bg-danger", neutral: "bg-line-strong" }[tone];
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-sunken", className)} aria-hidden="true">
      <div className={cn("h-full rounded-full transition-[width]", fill)} style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={cn("size-5 animate-spin text-muted", className)} aria-label="Carregando" />;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent">
        <Icon className="size-5" />
      </span>
      <h3 className="mt-4 text-lg">{title}</h3>
      {description && <p className="mt-1 max-w-md text-sm text-ink-soft">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Renders a query: a spinner while loading, the error with a retry, or the data. */
export function QueryState<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) {
    return (
      <div className="flex flex-col items-center px-6 py-14 text-center">
        <TriangleAlert className="size-6 text-danger" />
        <p className="mt-3 text-sm text-ink-soft">{errorMessage(query.error)}</p>
        <Button variant="secondary" size="sm" className="mt-4" onClick={() => void query.refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }
  return (
    <div className="flex justify-center py-14">
      <Spinner />
    </div>
  );
}

// --- tables ---------------------------------------------------------------

export function Table({ className, children }: { className?: string; children: ReactNode }) {
  return (
    // "relative": a visually hidden header (sr-only is absolutely positioned) in a
    // column scrolled out of view would otherwise escape the clip and widen the page.
    <div className="relative overflow-x-auto">
      <table className={cn("w-full border-collapse text-sm", className)}>{children}</table>
    </div>
  );
}

export function Th({ className, numeric, ...props }: ThHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean }) {
  return (
    <th
      scope="col"
      className={cn(
        "border-b border-line px-4 py-2.5 text-left text-xs font-medium tracking-wide whitespace-nowrap text-muted uppercase",
        numeric && "text-right",
        className,
      )}
      {...props}
    />
  );
}

export function Td({ className, numeric, ...props }: TdHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean }) {
  return (
    <td
      className={cn("border-b border-line px-4 py-3 align-middle", numeric && "tabular text-right whitespace-nowrap", className)}
      {...props}
    />
  );
}

export function Tr({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn("last:[&>td]:border-b-0 hover:bg-paper/70", className)} {...props} />;
}

/** Previous / next for the lists the API paginates. */
export function Pager({ page, per, total, onPage }: { page: number; per: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / per));
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm text-ink-soft">
      <span>
        Página {page} de {pages} · {total} registros
      </span>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Anterior
        </Button>
        <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Próxima
        </Button>
      </div>
    </div>
  );
}
