import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Rectangle, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatLongMonth, formatMonth } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import type { MonthlyOutlookMonth } from "@/lib/types";
import { compactCents, SeriesKey } from "./chartParts";
import { Button } from "./ui/button";
import { Badge, Table, Td, Th, Tr } from "./ui/layout";

const BILLS = "var(--color-series-bills)";
const WEDDING = "var(--color-series-wedding)";
const INCOME = "var(--color-ink-soft)";
// The gap between the two segments of a column is the surface showing through.
const GAP = { stroke: "var(--color-surface)", strokeWidth: 2 };

function MonthTooltip({ month, income }: { month: MonthlyOutlookMonth; income: number | null }) {
  const rows: [string, number, string?][] = [
    ["Despesas do mês", month.bills_cents, BILLS],
    ["Parcelas do casamento", month.wedding_cents, WEDDING],
    ["Gasto esperado", month.total_cents],
  ];
  if (income !== null) rows.push(["Renda", income], ["Sobra", income - month.total_cents]);
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2.5 text-sm shadow-pop">
      <p className="mb-1.5 font-medium first-letter:uppercase">{formatLongMonth(month.month)}</p>
      <dl className="space-y-1">
        {rows.map(([label, cents, color]) => (
          <div key={label} className="flex items-center justify-between gap-6">
            <dt className="flex items-center gap-2 text-ink-soft">
              <span aria-hidden="true" className="size-2 rounded-[2px]" style={{ background: color ?? "transparent" }} />
              {label}
            </dt>
            <dd className="tabular font-medium">{formatCents(cents)}</dd>
          </div>
        ))}
      </dl>
      {income !== null && month.total_cents > income && <p className="mt-2 text-xs font-medium text-danger">Passa da renda do mês</p>}
    </div>
  );
}

/**
 * What is expected to leave in each of the next twelve months: the bills of
 * the month and, on top, the wedding installments. Both are reais on one
 * axis, and the income is a line across it. Clicking a column opens that
 * month. The table under the chart holds every number.
 */
export function MonthlyOutlookChart({
  months,
  income,
  selected,
  onSelect,
}: {
  months: MonthlyOutlookMonth[];
  income: number | null;
  /** The month on screen, as "YYYY-MM-01". */
  selected: string;
  onSelect: (month: string) => void;
}) {
  const [showTable, setShowTable] = useState(false);
  const data = months.map((month) => ({ ...month, label: formatMonth(month.month) }));
  const selectedLabel = formatMonth(selected);
  const top = Math.max(income ?? 0, ...months.map((month) => month.total_cents));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-soft">
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          <SeriesKey color={BILLS}>Despesas do mês</SeriesKey>
          <SeriesKey color={WEDDING}>Parcelas do casamento</SeriesKey>
          {income !== null && (
            <SeriesKey color={INCOME} dashed>
              Renda mensal
            </SeriesKey>
          )}
        </div>
        <Button variant="ghost" size="sm" aria-expanded={showTable} onClick={() => setShowTable((open) => !open)}>
          {showTable ? "Ocultar tabela" : "Ver tabela"}
        </Button>
      </div>

      <div className="h-72" role="img" aria-label="Gráfico do gasto esperado em cada um dos próximos doze meses. Os mesmos números estão na tabela.">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 20, right: 8, bottom: 0, left: 0 }} barCategoryGap="30%">
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={{ stroke: "var(--color-line-strong)" }}
              minTickGap={12}
              tick={({ x, y, payload }) => {
                const label = String((payload as { value: unknown }).value);
                const current = label === selectedLabel;
                return (
                  <text
                    x={x}
                    y={Number(y) + 12}
                    textAnchor="middle"
                    fontSize={12}
                    fontWeight={current ? 600 : 400}
                    fill={current ? "var(--color-ink)" : "var(--color-muted)"}
                  >
                    {label}
                  </text>
                );
              }}
            />
            <YAxis
              width={64}
              tickLine={false}
              axisLine={false}
              tickFormatter={compactCents}
              tick={{ fontSize: 12, fill: "var(--color-muted)" }}
              domain={[0, Math.ceil((top * 1.08) / 100_000) * 100_000 || 100_000]}
            />
            <Tooltip
              cursor={{ fill: "var(--color-sunken)", opacity: 0.6 }}
              content={({ active, payload }) => {
                const month = payload?.[0]?.payload as MonthlyOutlookMonth | undefined;
                return active && month ? <MonthTooltip month={month} income={income} /> : null;
              }}
            />
            <Bar
              dataKey="bills_cents"
              name="Despesas do mês"
              stackId="month"
              fill={BILLS}
              maxBarSize={24}
              isAnimationActive={false}
              cursor="pointer"
              onClick={(entry) => onSelect((entry as unknown as { payload: MonthlyOutlookMonth }).payload.month)}
              // The rounded end belongs to whichever segment is on top of the column.
              shape={(props: unknown) => {
                const bar = props as { payload?: MonthlyOutlookMonth };
                return <Rectangle {...(props as object)} {...GAP} radius={bar.payload?.wedding_cents ? 0 : [4, 4, 0, 0]} />;
              }}
            />
            <Bar
              dataKey="wedding_cents"
              name="Parcelas do casamento"
              stackId="month"
              fill={WEDDING}
              maxBarSize={24}
              isAnimationActive={false}
              cursor="pointer"
              onClick={(entry) => onSelect((entry as unknown as { payload: MonthlyOutlookMonth }).payload.month)}
              shape={(props: unknown) => <Rectangle {...(props as object)} {...GAP} radius={[4, 4, 0, 0]} />}
            />
            {income !== null && (
              <ReferenceLine
                y={income}
                stroke={INCOME}
                strokeWidth={1.5}
                strokeDasharray="6 4"
                label={{ value: `Renda ${formatCents(income)}`, position: "insideBottomRight", fontSize: 12, fill: "var(--color-ink-soft)" }}
              />
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>

      {showTable && (
        <div className="mt-4 rounded-lg border border-line">
          <Table>
            <thead>
              <tr>
                <Th>Mês</Th>
                <Th numeric>Despesas</Th>
                <Th numeric>Casamento</Th>
                <Th numeric>Gasto esperado</Th>
                {income !== null && <Th numeric>Sobra da renda</Th>}
              </tr>
            </thead>
            <tbody>
              {months.map((month) => (
                <Tr key={month.month}>
                  <Td className="whitespace-nowrap">
                    <button type="button" className="first-letter:uppercase hover:text-accent hover:underline" onClick={() => onSelect(month.month)}>
                      {formatLongMonth(month.month)}
                    </button>
                  </Td>
                  <Td numeric>{formatCents(month.bills_cents)}</Td>
                  <Td numeric>{formatCents(month.wedding_cents)}</Td>
                  <Td numeric className="font-medium">
                    {formatCents(month.total_cents)}
                  </Td>
                  {income !== null && (
                    <Td numeric>
                      <span className="inline-flex items-center gap-2">
                        {income < month.total_cents && <Badge tone="danger">Passa da renda</Badge>}
                        <span className={income < month.total_cents ? "font-medium text-danger" : undefined}>
                          {formatCents(income - month.total_cents)}
                        </span>
                      </span>
                    </Td>
                  )}
                </Tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </div>
  );
}
