import { useState } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type LabelProps,
} from "recharts";
import { formatLongMonth, formatMonth } from "@/lib/dates";
import { formatCents, formatWholeReais } from "@/lib/money";
import type { CashFlowMonth } from "@/lib/types";
import { Money } from "./domain";
import { Button } from "./ui/button";
import { Badge, Table, Td, Th, Tr } from "./ui/layout";

const BALANCE = "var(--color-series-balance)";
const DUE = "var(--color-series-due)";

/** 1250000 -> "12,5 mil": axis ticks are read at a glance, the exact value is in the tooltip. */
function compact(cents: number): string {
  const reais = cents / 100;
  const abs = Math.abs(reais);
  if (abs >= 1_000_000) return `${(reais / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (abs >= 1_000) return `${(reais / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return reais.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}

function Key({ color, line, children }: { color: string; line?: boolean; children: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span
        aria-hidden="true"
        className={line ? "h-0.5 w-4 rounded-full" : "size-2.5 rounded-[3px]"}
        style={{ background: color }}
      />
      {children}
    </span>
  );
}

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

/** A white outline under the text, so a label stays readable over a line or a column. */
const HALO = { paintOrder: "stroke", stroke: "var(--color-surface)", strokeWidth: 4, strokeLinejoin: "round" } as const;

/** Vertical room, in pixels, a label needs between a point and whatever is under it. */
const LABEL_ROOM = 26;

/**
 * Two points of the balance line carry their value on the chart itself: the
 * tightest month, which is the number the verdict is about, and where the
 * balance ends. Every other value is in the tooltip and in the table.
 */
function balanceLabels(months: CashFlowMonth[]) {
  const last = months.length - 1;
  const closings = months.map((month) => month.closing_cents);
  const lowest = closings.indexOf(Math.min(...closings));
  const lowestCents = closings[lowest] ?? 0;
  // The tallest column next to the tightest month: a label under the point
  // must not land on it.
  const columnCents = Math.max(0, ...months.slice(Math.max(0, lowest - 1), lowest + 2).map((month) => month.due_cents));
  const hasNegative = lowestCents < 0;
  const flatLine = Math.max(...closings) === lowestCents;

  return function BalanceLabel({ x, y, index, parentViewBox: plot }: LabelProps) {
    // A flat line (a wedding with no money in it yet) has no point worth naming.
    if (flatLine || index === undefined || (index !== lowest && index !== last)) return null;
    const px = Number(x);
    const py = Number(y);

    // The last point is labelled above. The tightest one is a valley, so its
    // label reads best underneath, when there is room: with the axis starting
    // at zero, the point's height gives the scale, and the scale gives the top
    // of the column.
    let below = false;
    if (index === lowest && !hasNegative && lowestCents > 0 && plot && "height" in plot && typeof plot.y === "number" && typeof plot.height === "number") {
      const axis = plot.y + plot.height;
      const columnTop = axis - (columnCents * (axis - py)) / lowestCents;
      below = columnTop - py >= LABEL_ROOM;
    }

    return (
      <text
        x={index === 0 ? px - 6 : index === last ? px + 14 : px}
        y={below ? py + 20 : py - 12}
        // At the edges the text grows inwards, so it is never cut by the frame.
        textAnchor={index === 0 ? "start" : index === last ? "end" : "middle"}
        fontSize={12}
        fontWeight={600}
        fill="var(--color-ink)"
        {...HALO}
      >
        {formatWholeReais(closings[index] ?? 0)}
      </text>
    );
  };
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
  const balanceLabel = balanceLabels(months);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-soft">
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          <Key color={BALANCE} line>
            Saldo no fim do mês
          </Key>
          <Key color={DUE}>Parcelas do mês</Key>
        </div>
        <Button variant="ghost" size="sm" aria-expanded={showTable} onClick={() => setShowTable((open) => !open)}>
          {showTable ? "Ocultar tabela" : "Ver tabela"}
        </Button>
      </div>

      <div className="h-72" role="img" aria-label="Gráfico da projeção de caixa mês a mês. Os mesmos números estão na tabela.">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="30%">
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--color-line-strong)" }} tick={{ fontSize: 12, fill: "var(--color-muted)" }} interval="equidistantPreserveStart" minTickGap={6} />
            <YAxis width={64} tickLine={false} axisLine={false} tickFormatter={compact} tick={{ fontSize: 12, fill: "var(--color-muted)" }} />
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
            >
              <LabelList dataKey="closing_cents" content={balanceLabel} />
            </Line>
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
