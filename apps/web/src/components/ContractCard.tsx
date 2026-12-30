import { Pencil } from "lucide-react";
import { Link } from "react-router";
import { VendorContact } from "@/components/VendorContact";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/layout";
import { cn } from "@/lib/cn";
import { dueState, nextInstallment, type DueState } from "@/lib/contracts";
import { formatShortDate, todayISO } from "@/lib/dates";
import { formatCents, percentOf } from "@/lib/money";
import type { BudgetRow, Contract, Installment, Vendor } from "@/lib/types";

const SEGMENT: Record<DueState, string> = {
  paid: "border-positive",
  late: "border-danger bg-danger",
  today: "border-warning bg-warning-soft",
  upcoming: "border-line-strong bg-surface",
};

/**
 * The contract as a bar cut into its installments, each as wide as its share
 * and filled with what was paid of it. Decorative: the text under it says the same.
 */
function InstallmentStrip({ installments, today }: { installments: Installment[]; today: string }) {
  return (
    <div className="flex h-4 gap-0.5" aria-hidden="true">
      {installments.map((installment) => (
        <span
          key={installment.id}
          className={cn("min-w-0 overflow-hidden rounded-[3px] border", SEGMENT[dueState(installment, today)])}
          style={{ flex: `${installment.amount_cents} 1 0` }}
        >
          <span className="block h-full bg-positive" style={{ width: `${percentOf(installment.paid_cents, installment.amount_cents)}%` }} />
        </span>
      ))}
    </div>
  );
}

function NextPayment({ contract, today, onPay }: { contract: Contract; today: string; onPay: (installment: Installment) => void }) {
  const next = nextInstallment(contract);
  if (!next) {
    return contract.outstanding_cents > 0 ? <p className="text-sm text-ink-soft">Sem parcelas em aberto</p> : <Badge tone="positive">Quitado</Badge>;
  }
  const state = dueState(next, today);
  return (
    <>
      <div className="min-w-0">
        <p className="tabular font-medium">
          {formatCents(next.remaining_cents)} da {next.number}ª parcela
        </p>
        <p className={cn("text-sm text-ink-soft", state === "late" && "font-medium text-danger", state === "today" && "font-medium text-warning")}>
          {state === "late" ? `Venceu em ${formatShortDate(next.due_on)}` : state === "today" ? "Vence hoje" : `Vence em ${formatShortDate(next.due_on)}`}
        </p>
      </div>
      <Button
        variant={state === "upcoming" ? "secondary" : "primary"}
        aria-label={`Pagar a ${next.number}ª parcela de ${contract.vendor_name}`}
        onClick={() => onPay(next)}
      >
        Pagar
      </Button>
    </>
  );
}

/** How the category stands, all its contracts and direct expenses counted. */
function CategoryBudget({ row }: { row: BudgetRow }) {
  if (row.planned_cents === 0) return <span>Sem orçamento definido</span>;
  const over = row.variance_cents < 0;
  return <span className={cn("tabular", over ? "text-danger" : "text-positive")}>{over ? `${formatCents(-row.variance_cents)} acima` : `${formatCents(row.variance_cents)} livres`}</span>;
}

export function ContractCard({
  contract,
  vendor,
  row,
  onPay,
  onEditVendor,
}: {
  contract: Contract;
  vendor?: Vendor;
  row?: BudgetRow;
  onPay: (installment: Installment) => void;
  onEditVendor: (vendor: Vendor) => void;
}) {
  const today = todayISO();
  const count = contract.installments.length;
  const paid = contract.installments.filter((installment) => installment.remaining_cents <= 0).length;

  return (
    <Card className="flex min-w-0 flex-col overflow-hidden">
      <article className="flex flex-1 flex-col" aria-label={`${contract.vendor_name}: ${contract.description}`}>
        <div className="flex-1 space-y-4 px-5 pt-5 pb-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-xl leading-snug break-words">
                <Link to={`/contratos/${contract.id}`} className="hover:text-accent hover:underline">
                  {contract.vendor_name}
                </Link>
              </h2>
              <p className="text-sm break-words text-ink-soft">{contract.description}</p>
              {vendor && <VendorContact vendor={vendor} />}
            </div>
            {vendor && (
              <Button variant="ghost" size="icon" aria-label={`Editar ${vendor.name}`} onClick={() => onEditVendor(vendor)}>
                <Pencil />
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
            <p className="tabular font-display text-[28px] leading-tight">{formatCents(contract.total_cents)}</p>
            <p className="tabular text-sm text-ink-soft">{contract.paid_cents > 0 ? `${formatCents(contract.paid_cents)} pagos` : "nada pago"}</p>
          </div>
          <div className="space-y-1.5">
            <InstallmentStrip installments={contract.installments} today={today} />
            <p className="tabular flex flex-wrap justify-between gap-x-4 text-xs text-ink-soft">
              <span>
                {paid} de {count} {count === 1 ? "parcela paga" : "parcelas pagas"}
              </span>
              {contract.outstanding_cents > 0 && <span>faltam {formatCents(contract.outstanding_cents)}</span>}
            </p>
          </div>
        </div>
        <div className="flex min-h-[4.25rem] flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line px-5 py-3">
          <NextPayment contract={contract} today={today} onPay={onPay} />
        </div>
        <p className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 border-t border-line bg-paper px-5 py-2.5 text-xs text-ink-soft">
          <span className="tabular">
            {contract.category_name}
            {row && row.planned_cents > 0 && `, orçado ${formatCents(row.planned_cents)}`}
          </span>
          {row && <CategoryBudget row={row} />}
        </p>
      </article>
    </Card>
  );
}
