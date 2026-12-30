import type { UseQueryResult } from "@tanstack/react-query";
import { FileText, Plus, Target } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { ContractCard } from "@/components/ContractCard";
import { NewContractDialog, type ContractStart } from "@/components/NewContractDialog";
import { PaymentDialog } from "@/components/PaymentDialog";
import { Uncontracted } from "@/components/Uncontracted";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Card, EmptyState, PageHeader, QueryState } from "@/components/ui/layout";
import { VendorDialog } from "@/components/VendorDialog";
import { api } from "@/lib/api";
import { byNextDue } from "@/lib/contracts";
import { useApiMutation, useApiQuery } from "@/lib/hooks";
import { formatCents } from "@/lib/money";
import type { BudgetLine, BudgetReport, Category, Contract, Vendor } from "@/lib/types";
import { uncontracted } from "@/lib/vendors";

function summary(contracts: Contract[]): string {
  const total = contracts.reduce((sum, contract) => sum + contract.total_cents, 0);
  const left = contracts.reduce((sum, contract) => sum + contract.outstanding_cents, 0);
  const count = `${contracts.length} ${contracts.length === 1 ? "contrato" : "contratos"}`;
  return `${count}, ${formatCents(total)} no total. ${left > 0 ? `Faltam pagar ${formatCents(left)}.` : "Tudo pago."}`;
}

export function ContractsPage() {
  const contracts = useApiQuery<Contract[]>(["contracts"], "/contracts");
  const vendors = useApiQuery<Vendor[]>(["vendors"], "/vendors");
  const categories = useApiQuery<Category[]>(["categories"], "/categories");
  const lines = useApiQuery<BudgetLine[]>(["budget_lines"], "/budget_lines");
  const report = useApiQuery<BudgetReport>(["reports", "budget"], "/reports/budget");

  const [contractDialog, setContractDialog] = useState<ContractStart | null>(null);
  const [vendorDialog, setVendorDialog] = useState<{ record?: Vendor } | null>(null);
  const [payingId, setPayingId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<Vendor | null>(null);
  const remove = useApiMutation((vendor: Vendor) => api.delete(`/vendors/${vendor.id}`), {
    success: "Fornecedor excluído.",
    onSuccess: () => setDeleting(null),
  });

  // The page is one picture made of five reads. Until all of them are in, show
  // the one that failed or is loading: a missing list must not look like an empty one.
  const queries: UseQueryResult<unknown>[] = [contracts, vendors, categories, lines, report];
  const missing = queries.filter((query) => query.data === undefined);
  const blocking = missing.find((query) => query.isError) ?? missing[0];

  const contractList = contracts.data ?? [];
  const vendorList = vendors.data ?? [];
  const categoryList = categories.data ?? [];
  const rows = report.data?.categories ?? [];
  const canCreateContract = categoryList.length > 0 && vendorList.length > 0;
  const groups = uncontracted(rows, vendorList, contractList);

  function emptyState() {
    if (categoryList.length === 0) {
      return {
        description: "Um contrato pertence a uma categoria do orçamento, como Buffet ou Fotografia. Comecem criando a primeira.",
        action: (
          <Button asChild>
            <Link to="/orcamento">Montar o orçamento</Link>
          </Button>
        ),
      };
    }
    if (vendorList.length === 0) {
      return {
        description: "Quando fecharem com alguém, cadastrem o fornecedor e lancem o contrato com as parcelas.",
        action: (
          <Button onClick={() => setVendorDialog({})}>
            <Plus /> Cadastrar fornecedor
          </Button>
        ),
      };
    }
    return {
      description: "Quando fecharem com um fornecedor, lancem aqui o valor, as parcelas e os vencimentos.",
      action: (
        <Button onClick={() => setContractDialog({})}>
          <Plus /> Lançar o primeiro contrato
        </Button>
      ),
    };
  }

  return (
    <>
      <PageHeader
        title="Contratos"
        description={blocking || contractList.length === 0 ? "O que foi fechado com cada fornecedor, e quanto falta pagar." : summary(contractList)}
        actions={
          <>
            <Button asChild variant="secondary">
              <Link to="/orcamento">
                <Target /> Editar orçamento
              </Link>
            </Button>
            <Button variant="secondary" disabled={categories.data === undefined} onClick={() => setVendorDialog({})}>
              <Plus /> Fornecedor
            </Button>
            <Button disabled={!canCreateContract} onClick={() => setContractDialog({})}>
              <Plus /> Novo contrato
            </Button>
          </>
        }
      />

      {blocking ? (
        <QueryState query={blocking}>{() => null}</QueryState>
      ) : (
        <div className="space-y-6">
          {contractList.length === 0 ? (
            <Card>
              <EmptyState icon={FileText} title="Nenhum contrato ainda" {...emptyState()} />
            </Card>
          ) : (
            <div className="grid gap-5 lg:grid-cols-2">
              {byNextDue(contractList).map((contract) => (
                <ContractCard
                  key={contract.id}
                  contract={contract}
                  vendor={vendorList.find((vendor) => vendor.id === contract.vendor_id)}
                  row={rows.find((row) => row.category_id === contract.category_id)}
                  onPay={(installment) => setPayingId(installment.id)}
                  onEditVendor={(vendor) => setVendorDialog({ record: vendor })}
                />
              ))}
            </div>
          )}
          {groups.length > 0 && (
            <Uncontracted
              groups={groups}
              lines={lines.data ?? []}
              canSign={canCreateContract}
              onSign={(vendor, categoryId) => setContractDialog({ vendorId: vendor.id, categoryId, totalCents: vendor.quoted_cents })}
              onEdit={(vendor) => setVendorDialog({ record: vendor })}
              onDelete={setDeleting}
            />
          )}
        </div>
      )}

      {payingId !== null && <PaymentDialog preselectedId={payingId} onClose={() => setPayingId(null)} />}
      {vendorDialog && <VendorDialog editing={vendorDialog} categories={categoryList} onClose={() => setVendorDialog(null)} />}
      {contractDialog && (
        <NewContractDialog start={contractDialog} vendors={vendorList} categories={categoryList} onClose={() => setContractDialog(null)} />
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={() => setDeleting(null)}
        title={`Excluir ${deleting?.name ?? ""}?`}
        description="Pagamentos avulsos feitos a este fornecedor continuam registrados, sem o nome dele."
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </>
  );
}
