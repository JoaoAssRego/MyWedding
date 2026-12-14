import { Plus, Trash2 } from "lucide-react";
import { formatDate } from "@/lib/dates";
import { centsToInput, formatCents, parseCents } from "@/lib/money";
import { evenSchedule, MAX_INSTALLMENTS } from "@/lib/schedule";
import type { Installment } from "@/lib/types";
import { Button } from "./ui/button";
import { Field, Input, MoneyInput, Select } from "./ui/form";

export interface ScheduleState {
  mode: "even" | "custom";
  count: string;
  firstDueOn: string;
  interval: string;
  rows: { amount: string; dueOn: string }[];
}

export function initialSchedule(firstDueOn: string, installments?: Installment[]): ScheduleState {
  return {
    mode: installments && installments.length > 0 ? "custom" : "even",
    count: "1",
    firstDueOn,
    interval: "1",
    rows: installments?.length
      ? installments.map((installment) => ({ amount: centsToInput(installment.amount_cents), dueOn: installment.due_on }))
      : [{ amount: "", dueOn: firstDueOn }],
  };
}

/** What POST /contracts and PUT /contracts/:id/installments expect as `schedule`. */
export function schedulePayload(state: ScheduleState) {
  if (state.mode === "even") {
    return { installment_count: Number(state.count), first_due_on: state.firstDueOn, interval_months: Number(state.interval) };
  }
  return { installments: state.rows.map((row) => ({ amount_cents: parseCents(row.amount), due_on: row.dueOn })) };
}

/** null when the schedule can be sent; otherwise what is missing, in words. */
export function scheduleProblem(state: ScheduleState, totalCents: number | null): string | null {
  if (totalCents === null || totalCents <= 0) return "Informem o valor total do contrato.";
  if (state.mode === "even") {
    const count = Number(state.count);
    if (!Number.isInteger(count) || count < 1 || count > MAX_INSTALLMENTS) return `A quantidade de parcelas vai de 1 a ${MAX_INSTALLMENTS}.`;
    if (!state.firstDueOn) return "Informem o primeiro vencimento.";
    if (totalCents < count) return "O total precisa ter pelo menos um centavo por parcela.";
    return null;
  }
  let sum = 0;
  for (const row of state.rows) {
    const cents = parseCents(row.amount);
    if (cents === null || cents <= 0 || !row.dueOn) return "Preencham o valor e o vencimento de todas as parcelas.";
    sum += cents;
  }
  if (sum !== totalCents) {
    const difference = totalCents - sum;
    return difference > 0
      ? `Faltam ${formatCents(difference)} para as parcelas somarem o total.`
      : `As parcelas passam do total em ${formatCents(-difference)}.`;
  }
  return null;
}

/**
 * How a contract is paid: equal parts generated from a first date, or a list
 * typed by hand (a down payment plus parts, uneven dates). Either way the sum
 * has to equal the total; the API refuses anything else.
 */
export function ScheduleEditor({
  state,
  onChange,
  totalCents,
}: {
  state: ScheduleState;
  onChange: (state: ScheduleState) => void;
  totalCents: number | null;
}) {
  const set = (patch: Partial<ScheduleState>) => onChange({ ...state, ...patch });
  const setRow = (index: number, patch: Partial<ScheduleState["rows"][number]>) =>
    set({ rows: state.rows.map((row, position) => (position === index ? { ...row, ...patch } : row)) });

  const count = Number(state.count);
  const preview =
    state.mode === "even" && totalCents !== null && scheduleProblem(state, totalCents) === null
      ? evenSchedule(totalCents, count, state.firstDueOn, Number(state.interval))
      : [];
  const problem = scheduleProblem(state, totalCents);

  return (
    <fieldset className="rounded-lg border border-line p-4">
      <legend className="px-1 text-sm font-medium text-ink-soft">Parcelas</legend>

      <div className="mb-4 inline-flex rounded-md border border-line-strong p-0.5 text-sm" role="group" aria-label="Como parcelar">
        {(
          [
            ["even", "Parcelas iguais"],
            ["custom", "Valores e datas à mão"],
          ] as const
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            aria-pressed={state.mode === mode}
            className={"rounded px-3 py-1.5 " + (state.mode === mode ? "bg-accent-soft font-medium text-accent-strong" : "text-ink-soft hover:text-ink")}
            onClick={() => set({ mode })}
          >
            {label}
          </button>
        ))}
      </div>

      {state.mode === "even" ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Quantidade">
              <Input type="number" min={1} max={MAX_INSTALLMENTS} required value={state.count} onChange={(event) => set({ count: event.target.value })} />
            </Field>
            <Field label="Primeiro vencimento">
              <Input type="date" required value={state.firstDueOn} onChange={(event) => set({ firstDueOn: event.target.value })} />
            </Field>
            <Field label="Intervalo">
              <Select value={state.interval} onChange={(event) => set({ interval: event.target.value })}>
                <option value="1">Mensal</option>
                <option value="2">A cada 2 meses</option>
                <option value="3">A cada 3 meses</option>
                <option value="6">A cada 6 meses</option>
                <option value="12">Anual</option>
              </Select>
            </Field>
          </div>
          {preview.length > 0 && (
            <p className="mt-3 text-sm text-ink-soft">
              {preview.length === 1 ? (
                <>
                  Uma parcela de <strong className="tabular font-medium text-ink">{formatCents(preview[0]!.amount_cents)}</strong> em{" "}
                  {formatDate(preview[0]!.due_on)}.
                </>
              ) : (
                <>
                  {preview.length} parcelas de <strong className="tabular font-medium text-ink">{formatCents(preview.at(-1)!.amount_cents)}</strong>
                  {preview[0]!.amount_cents !== preview.at(-1)!.amount_cents && (
                    <> (as primeiras com um centavo a mais, para a soma fechar no total)</>
                  )}
                  , de {formatDate(preview[0]!.due_on)} a {formatDate(preview.at(-1)!.due_on)}.
                </>
              )}
            </p>
          )}
        </>
      ) : (
        <>
          <ul className="space-y-2">
            {state.rows.map((row, index) => (
              <li key={index} className="grid grid-cols-[1.5rem_1fr_1fr_auto] items-center gap-2">
                <span className="tabular text-sm text-muted">{index + 1}</span>
                <MoneyInput aria-label={`Valor da parcela ${index + 1}`} value={row.amount} onChange={(amount) => setRow(index, { amount })} />
                <Input type="date" aria-label={`Vencimento da parcela ${index + 1}`} value={row.dueOn} onChange={(event) => setRow(index, { dueOn: event.target.value })} />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remover parcela ${index + 1}`}
                  disabled={state.rows.length === 1}
                  onClick={() => set({ rows: state.rows.filter((_, position) => position !== index) })}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
          <Button
            variant="ghost"
            size="sm"
            className="mt-2"
            disabled={state.rows.length >= MAX_INSTALLMENTS}
            onClick={() => set({ rows: [...state.rows, { amount: "", dueOn: state.rows.at(-1)?.dueOn ?? state.firstDueOn }] })}
          >
            <Plus /> Adicionar parcela
          </Button>
        </>
      )}

      {problem && totalCents !== null && totalCents > 0 && <p className="mt-3 text-sm text-warning">{problem}</p>}
    </fieldset>
  );
}
