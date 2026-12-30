import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader } from "@/components/ui/layout";
import { VendorContact } from "@/components/VendorContact";
import { formatCents } from "@/lib/money";
import type { BudgetLine, BudgetRow, Vendor } from "@/lib/types";
import { quoteOverBudget, type UncontractedGroup } from "@/lib/vendors";

/** What a vendor asked, next to what is left of the category's budget. */
function Quote({ vendor, row }: { vendor: Vendor; row: BudgetRow | null }) {
  if (!vendor.quoted_cents) return null;
  const over = row && quoteOverBudget(vendor.quoted_cents, row);
  return (
    <>
      <Badge tone="info">Cotado {formatCents(vendor.quoted_cents)}</Badge>
      {over === 0 && <Badge tone="positive">Cabe no que resta do orçado</Badge>}
      {over !== null && over > 0 && <Badge tone="warning">{formatCents(over)} acima do que resta</Badge>}
    </>
  );
}

function Figures({ row }: { row: BudgetRow }) {
  if (row.planned_cents === 0) return <>Sem orçamento definido</>;
  const parts = [`${formatCents(row.planned_cents)} orçados`];
  if (row.contracts_count === 0 && row.direct_cents > 0) parts.push(`${formatCents(row.direct_cents)} gastos sem contrato`);
  // Nothing committed: what is left is the whole budget, already said.
  if (row.committed_cents > 0) parts.push(row.variance_cents < 0 ? `${formatCents(-row.variance_cents)} acima` : `${formatCents(row.variance_cents)} livres`);
  return <>{parts.join(" · ")}</>;
}

/** What is in the budget or was quoted outside of any contract. Nothing here is asking to be done. */
export function Uncontracted({
  groups,
  lines,
  canSign,
  onSign,
  onEdit,
  onDelete,
}: {
  groups: UncontractedGroup[];
  lines: BudgetLine[];
  /** A contract needs a category to go in. */
  canSign: boolean;
  onSign: (vendor: Vendor, categoryId?: number) => void;
  onEdit: (vendor: Vendor) => void;
  onDelete: (vendor: Vendor) => void;
}) {
  return (
    <Card>
      <CardHeader title="Sem contrato" description="O que está no orçamento sem um contrato e os fornecedores que vocês só cotaram. Nem tudo precisa virar contrato." />
      <ul>
        {groups.map(({ row, vendors }) => {
          const planned = row && row.contracts_count === 0 ? lines.filter((line) => line.category_id === row.category_id) : [];
          return (
            <li key={row?.category_id ?? "none"} className="border-t border-line px-5 py-4 first:border-t-0">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                <h3 className="text-base">{row?.name ?? "Sem categoria"}</h3>
                {row && (
                  <p className="tabular text-sm text-ink-soft">
                    <Figures row={row} />
                  </p>
                )}
              </div>
              {planned.length > 0 && <p className="text-sm break-words text-ink-soft">{planned.map((line) => line.description).join(", ")}</p>}
              {vendors.length > 0 && (
                <ul className="mt-2 divide-y divide-line rounded-lg bg-paper px-3">
                  {vendors.map((vendor) => (
                    <li key={vendor.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="min-w-0 font-medium break-words">{vendor.name}</span>
                          <Quote vendor={vendor} row={row} />
                        </div>
                        <VendorContact vendor={vendor} />
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={!canSign}
                          aria-label={`Fechar contrato com ${vendor.name}`}
                          onClick={() => onSign(vendor, row?.category_id ?? undefined)}
                        >
                          Fechar contrato
                        </Button>
                        <Button variant="ghost" size="icon" aria-label={`Editar ${vendor.name}`} onClick={() => onEdit(vendor)}>
                          <Pencil />
                        </Button>
                        <Button variant="ghost" size="icon" aria-label={`Excluir ${vendor.name}`} onClick={() => onDelete(vendor)}>
                          <Trash2 />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
