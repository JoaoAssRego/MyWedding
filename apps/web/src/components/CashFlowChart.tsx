import { useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatLongMonth, formatMonth } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import type { CashFlowMonth } from "@/lib/types";
import { compactCents, SeriesKey } from "./chartParts";
import { Money } from "./domain";
import { Button } from "./ui/button";
import { Badge, Table, Td, Th, Tr } from "./ui/layout";

const BALANCE = "var(--color-series-balance)";
const DUE = "var(--color-series-due)";

function MonthTooltip({ month }: { month: CashFlowMonth }) {
  const rows: [string, number, string?][] = [
    ["Saldo no fim do mês", month.closing_cents, BALANCE],
    ["Parcelas do mês", month.due_cents, DUE],
    ["Aportes", month.contributions_cents],
    ["Rendimento", month.yield_cents],
  ];
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2.5 text-sm shadow-pop">
      <p className="mb-1.5 font-medium capitalize">{formatLongMonth(month.month)}</p>
      <dl className="space-y-1">
        {rows.map(([label, cents, color]) => (
          <div key={label} className="flex items-center justify-between gap-6">
            <dt className="flex items-center gap-2 text-ink-soft">
              <span aria-hidden="true" className="h-0.5 w-3 rounded-full" style={{ background: color ?? "transparent" }} />
              {label}
            </dt>
            <dd className="tabular font-medium">{formatCents(cents)}</dd>
          </div>
        ))}
      </dl>
      {month.closing_cents < 0 && <p className="mt-2 text-xs font-medium text-danger">Falta caixa neste mês</p>}
    </div>
  );
}

/**
 * The projection month by month: what is due (columns) against the balance
 * left after paying it (line). Both are reais on the same axis. The table
 * under the chart holds every number, so nothing depends on hovering.
 */
export function CashFlowChart({ months }: { months: CashFlowMonth[] }) {
  const [showTable, setShowTable] = useState(false);
  const data = months.map((month) => ({ ...month, label: formatMonth(month.month) }));
  const hasNegative = months.some((month) => month.closing_cents < 0);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-soft">
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          <SeriesKey color={BALANCE} line>
            Saldo no fim do mês
          </SeriesKey>
          <SeriesKey color={DUE}>Parcelas do mês</SeriesKey>
        </div>
        <Button variant="ghost" size="sm" aria-expanded={showTable} onClick={() => setShowTable((open) => !open)}>
          {showTable ? "Ocultar tabela" : "Ver tabela"}
        </Button>
      </div>

      <div className="h-72" role="img" aria-label="Gráfico da projeção de caixa mês a mês. Os mesmos números estão na tabela.">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="30%">
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--color-line-strong)" }} tick={{ fontSize: 12, fill: "var(--color-muted)" }} minTickGap={12} />
            <YAxis width={64} tickLine={false} axisLine={false} tickFormatter={compactCents} tick={{ fontSize: 12, fill: "var(--color-muted)" }} />
            {hasNegative && <ReferenceLine y={0} stroke="var(--color-ink-soft)" strokeWidth={1.5} strokeDasharray="6 4" />}
            <Tooltip
              cursor={{ fill: "var(--color-sunken)", opacity: 0.6 }}
              content={({ active, payload }) => {
                const month = payload?.[0]?.payload as CashFlowMonth | undefined;
                return active && month ? <MonthTooltip month={month} /> : null;
              }}
            />
            <Bar dataKey="due_cents" name="Parcelas do mês" fill={DUE} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            <Line
              dataKey="closing_cents"
              name="Saldo no fim do mês"
              type="monotone"
              stroke={BALANCE}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              dot={{ r: 4, fill: BALANCE, stroke: "var(--color-surface)", strokeWidth: 2 }}
              activeDot={{ r: 5, fill: BALANCE, stroke: "var(--color-surface)", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {showTable && (
        <div className="mt-4 rounded-lg border border-line">
          <Table>
            <thead>
              <tr>
                <Th>Mês</Th>
                <Th numeric>Saldo inicial</Th>
                <Th numeric>Rendimento</Th>
                <Th numeric>Aportes</Th>
                <Th numeric>Parcelas</Th>
                <Th numeric>Saldo final</Th>
              </tr>
            </thead>
            <tbody>
              {months.map((month) => (
                <Tr key={month.month}>
                  <Td className="whitespace-nowrap capitalize">{formatLongMonth(month.month)}</Td>
                  <Td numeric>{formatCents(month.opening_cents)}</Td>
                  <Td numeric>{formatCents(month.yield_cents)}</Td>
                  <Td numeric>{formatCents(month.contributions_cents)}</Td>
                  <Td numeric>{formatCents(month.due_cents)}</Td>
                  <Td numeric>
                    <span className="inline-flex items-center gap-2">
                      {month.closing_cents < 0 && <Badge tone="danger">Falta caixa</Badge>}
                      <Money cents={month.closing_cents} className={month.closing_cents < 0 ? "font-medium text-danger" : undefined} />
                    </span>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </div>
  );
}
