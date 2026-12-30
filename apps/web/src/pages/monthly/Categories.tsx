import { Card, CardHeader } from "@/components/ui/layout";
import { BILL_CATEGORIES } from "@/lib/labels";
import { formatCents, percentOf } from "@/lib/money";
import type { MonthlyReport } from "@/lib/types";

const BILLS_COLOR = "var(--color-series-bills)";
const WEDDING_COLOR = "var(--color-series-wedding)";

/** Where the month goes: each category's share of what is expected to leave. */
export function Categories({ report }: { report: MonthlyReport }) {
  const total = report.totals.expected_cents;
  return (
    <Card>
      <CardHeader title="Para onde vai o mês" description="A parte de cada categoria no gasto esperado. O casamento é uma delas." />
      {report.categories.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-ink-soft">Nada previsto para este mês.</p>
      ) : (
        <ul className="space-y-4 px-5 py-5">
          {report.categories.map((row) => {
            const wedding = row.category === "wedding";
            const share = percentOf(row.expected_cents, total);
            return (
              <li key={row.category}>
                <div className="flex items-baseline justify-between gap-4 text-sm">
                  <span className="font-medium">{row.category === "wedding" ? "Casamento" : BILL_CATEGORIES[row.category]}</span>
                  <span className="tabular whitespace-nowrap">
                    {formatCents(row.expected_cents)} <span className="text-muted">· {Math.round(share)}%</span>
                  </span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-sunken" aria-hidden="true">
                  <div className="h-full rounded-full" style={{ width: `${share}%`, background: wedding ? WEDDING_COLOR : BILLS_COLOR }} />
                </div>
                <p className="mt-1 text-xs text-ink-soft">
                  {row.paid_cents >= row.expected_cents ? "tudo pago" : `${formatCents(row.paid_cents)} já pago`}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
