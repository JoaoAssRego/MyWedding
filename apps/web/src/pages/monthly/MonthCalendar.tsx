import { CircleAlert } from "lucide-react";
import { entryState, gridDays, sumEntries, type Entry, type EntryState } from "@/lib/calendar";
import { cn } from "@/lib/cn";
import { formatDayTitle, monthKey } from "@/lib/dates";
import { centsToInput, formatCents } from "@/lib/money";
import { Mark, stateLabel } from "./marks";

const WEEK = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
// A day with more than this shows how many are hidden; the panel lists them all.
const CHIPS = 3;
const DOTS = 4;

function chipLook(entry: Entry, state: EntryState): string {
  if (state === "line") return "border-warning/60 bg-warning-soft";
  if (state === "late") return "border-danger bg-danger-soft text-danger";
  if (state === "skipped") return "border-line bg-sunken text-ink-soft";
  if (entry.scope === "wedding") return state === "paid" ? "border-transparent bg-series-wedding-soft" : "border-series-wedding bg-surface";
  return state === "paid" ? "border-transparent bg-series-bills-soft" : "border-series-bills bg-surface";
}

/** An entry inside a day: name and amount. The amount is never cut; the name may be. */
function Chip({ entry, today }: { entry: Entry; today: string }) {
  const state = entryState(entry, today);
  return (
    <span className={cn("block rounded-md border px-1.5 py-0.5 text-xs leading-snug", chipLook(entry, state))}>
      <span className="flex items-center gap-1 font-medium">
        {state === "late" ? <CircleAlert className="size-3 shrink-0" /> : <Mark entry={entry} today={today} className="size-2" />}
        <span className={cn("truncate", state === "skipped" && "line-through")}>{entry.title}</span>
      </span>
      <span className="tabular block">{centsToInput(Math.abs(entry.cents))}</span>
    </span>
  );
}

function describe(day: string, entries: Entry[], today: string): string {
  const title = day === today ? `${formatDayTitle(day)}, hoje` : formatDayTitle(day);
  if (entries.length === 0) return `${title}: nada`;
  return `${title}: ${entries.map((entry) => `${entry.title}, ${formatCents(Math.abs(entry.cents))}, ${stateLabel(entry, today).toLowerCase()}`).join("; ")}`;
}

/**
 * The month as a grid of days. Each day is a button that opens it in the
 * panel. With room, a day shows names and amounts; on a phone, only marks,
 * and the panel below has the rest.
 */
export function MonthCalendar({
  month,
  days,
  today,
  selected,
  onSelect,
}: {
  month: string;
  days: Map<string, Entry[]>;
  today: string;
  selected: string;
  onSelect: (day: string) => void;
}) {
  return (
    <div className="@container overflow-hidden rounded-xl border border-line bg-line shadow-card">
      <div className="grid grid-cols-7 gap-px">
        {WEEK.map((name) => (
          <div key={name} aria-hidden="true" className="bg-sunken py-1.5 text-center text-xs font-medium text-ink-soft @xl:px-2 @xl:text-left">
            {name}
          </div>
        ))}
        {gridDays(month).map((day) => {
          const number = Number(day.slice(8));
          if (monthKey(day) !== month) {
            // The neighbours complete the week; their money belongs to another month.
            return (
              <div key={day} aria-hidden="true" className="bg-paper px-1.5 py-1.5 text-center text-[13px] text-muted @xl:text-left">
                <span className="inline-block min-w-6 px-1 text-center leading-6">{number}</span>
              </div>
            );
          }
          const entries = days.get(day) ?? [];
          const late = entries.some((entry) => entryState(entry, today) === "late");
          return (
            <button
              key={day}
              type="button"
              aria-label={describe(day, entries, today)}
              aria-pressed={day === selected}
              aria-current={day === today ? "date" : undefined}
              onClick={() => onSelect(day)}
              className={cn(
                "flex min-h-13 min-w-0 flex-col items-center gap-1 bg-surface px-0.5 py-1.5 text-left transition-colors hover:bg-paper",
                "focus-visible:relative focus-visible:z-10 @xl:min-h-28 @xl:items-stretch @xl:px-1.5",
                day === selected && "bg-accent-soft inset-ring-2 inset-ring-accent hover:bg-accent-soft",
              )}
            >
              <span
                className={cn(
                  "min-w-6 self-center rounded-full px-1 text-center text-[13px] leading-6 @xl:self-start",
                  day === today ? "bg-accent font-semibold text-white" : late ? "font-semibold text-danger" : "font-medium",
                )}
              >
                {number}
              </span>
              <span className="flex flex-wrap justify-center gap-0.5 @xl:hidden">
                {entries.slice(0, DOTS).map((entry) => (
                  <Mark key={entry.key} entry={entry} today={today} className="size-2" />
                ))}
              </span>
              <span className="hidden min-w-0 flex-col gap-1 @xl:flex">
                {entries.slice(0, entries.length > CHIPS ? CHIPS - 1 : CHIPS).map((entry) => (
                  <Chip key={entry.key} entry={entry} today={today} />
                ))}
                {entries.length > CHIPS && <span className="px-1 text-xs font-medium text-ink-soft">+ {entries.length - CHIPS + 1} outros</span>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** "R$ 129,90 pago · R$ 1.750,00 a pagar" */
export function daySummary(entries: Entry[], today: string): string {
  const { paid, open } = sumEntries(entries, today);
  const words = [paid > 0 && `${formatCents(paid)} pago`, open > 0 && `${formatCents(open)} a pagar`].filter(Boolean);
  return words.join(" · ") || "Nada sai neste dia";
}
