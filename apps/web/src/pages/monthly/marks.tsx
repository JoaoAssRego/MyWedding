import { Circle, CircleAlert, CircleCheck, CircleMinus, Landmark, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { entryState, type Entry, type EntryState } from "@/lib/calendar";
import { Badge, type Tone } from "@/components/ui/layout";

const SQUARE = {
  wedding: { full: "border-series-wedding bg-series-wedding", outline: "border-series-wedding" },
  home: { full: "border-series-bills bg-series-bills", outline: "border-series-bills" },
};

/** Whose money it is, by colour; whether it already left, by filled or outlined. */
export function Mark({ entry, today, className }: { entry: Entry; today: string; className?: string }) {
  const look =
    entry.scope === null
      ? "border-warning bg-warning-soft"
      : SQUARE[entry.scope][entryState(entry, today) === "paid" ? "full" : "outline"];
  return <span aria-hidden="true" className={cn("inline-block size-2.5 shrink-0 rounded-[3px] border-2", look, className)} />;
}

const STATES: Record<EntryState, { label: string; tone: Tone; icon: LucideIcon }> = {
  paid: { label: "Paga", tone: "positive", icon: CircleCheck },
  due: { label: "A vencer", tone: "neutral", icon: Circle },
  today: { label: "Vence hoje", tone: "warning", icon: Circle },
  late: { label: "Atrasada", tone: "danger", icon: CircleAlert },
  skipped: { label: "Não teve", tone: "neutral", icon: CircleMinus },
  line: { label: "A conciliar", tone: "warning", icon: Landmark },
};

/** The situation in words, for the badge and for a screen reader. */
export function stateLabel(entry: Entry, today: string): string {
  const { label } = STATES[entryState(entry, today)];
  if (entry.kind === "payment") return "Pago";
  return entry.kind === "installment" && entry.installment.paid_cents > 0 ? `${label}, paga em parte` : label;
}

export function StateBadge({ entry, today }: { entry: Entry; today: string }) {
  const { tone, icon: Icon } = STATES[entryState(entry, today)];
  return (
    <Badge tone={tone}>
      <Icon className="size-3.5" aria-hidden="true" /> {stateLabel(entry, today)}
    </Badge>
  );
}

export function Legend() {
  const items: [string, string][] = [
    ["border-series-wedding bg-series-wedding", "Casamento"],
    ["border-series-bills bg-series-bills", "Casa"],
    ["border-ink-soft bg-ink-soft", "Cheio: já pago"],
    ["border-ink-soft", "Contorno: a pagar"],
    ["border-warning bg-warning-soft", "Linha do banco a conciliar"],
  ];
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-ink-soft">
      {items.map(([look, label]) => (
        <li key={label} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={cn("size-2.5 rounded-[3px] border-2", look)} />
          {label}
        </li>
      ))}
    </ul>
  );
}
