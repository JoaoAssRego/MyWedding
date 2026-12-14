import { formatCents } from "@/lib/money";
import type { InstallmentStatus, RsvpStatus } from "@/lib/types";
import { RSVP_STATUSES } from "@/lib/labels";
import { cn } from "@/lib/cn";
import { Badge, type Tone } from "./ui/layout";

const INSTALLMENT: Record<InstallmentStatus, { label: string; tone: Tone }> = {
  pending: { label: "A vencer", tone: "neutral" },
  partial: { label: "Paga em parte", tone: "info" },
  paid: { label: "Paga", tone: "positive" },
  overdue: { label: "Atrasada", tone: "danger" },
};

/** The status of an installment. It is derived by the API from payments and today's date. */
export function InstallmentStatusBadge({ status }: { status: InstallmentStatus }) {
  const { label, tone } = INSTALLMENT[status];
  return <Badge tone={tone}>{label}</Badge>;
}

const RSVP_TONE: Record<RsvpStatus, Tone> = { pending: "neutral", confirmed: "positive", declined: "warning" };

export function RsvpBadge({ status }: { status: RsvpStatus }) {
  return <Badge tone={RSVP_TONE[status]}>{RSVP_STATUSES[status]}</Badge>;
}

/** An amount in reais, in tabular figures. `signed` colors it and shows + or −. */
export function Money({ cents, signed, className }: { cents: number; signed?: boolean; className?: string }) {
  if (!signed) return <span className={cn("tabular whitespace-nowrap", className)}>{formatCents(cents)}</span>;
  return (
    <span className={cn("tabular whitespace-nowrap", cents < 0 ? "text-danger" : cents > 0 ? "text-positive" : undefined, className)}>
      {cents > 0 ? "+" : cents < 0 ? "−" : ""}
      {formatCents(Math.abs(cents))}
    </span>
  );
}
