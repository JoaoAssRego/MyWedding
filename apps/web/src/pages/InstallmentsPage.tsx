import { CalendarClock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { InstallmentStatusBadge, Money } from "@/components/domain";
import { Button } from "@/components/ui/button";
import { Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, Input, Select } from "@/components/ui/form";
import { Card, EmptyState, PageHeader, QueryState, Stat, Table, Td, Th, Tr } from "@/components/ui/layout";
import { api, fieldError } from "@/lib/api";
import { formatDate } from "@/lib/dates";
import { useApiMutation, useApiQuery } from "@/lib/hooks";
import { formatCents } from "@/lib/money";
import type { Installment } from "@/lib/types";

// "all" exists only in the URL: it means sending no status to the API. An
// absent param means "open", which is what the couple wants to see first.
const STATUS_OPTIONS = [
  { value: "all", label: "Todas" },
  { value: "open", label: "Em aberto" },
  { value: "pending", label: "A vencer" },
  { value: "partial", label: "Pagas em parte" },
  { value: "paid", label: "Pagas" },
  { value: "overdue", label: "Atrasadas" },
] as const;

type StatusFilter = (typeof STATUS_OPTIONS)[number]["value"];

const DEFAULT_STATUS: StatusFilter = "open";

// The URL can be edited by hand; anything unknown falls back instead of
// reaching the API, which answers 400 to an unknown status or a bad date.
function readStatus(value: string | null): StatusFilter {
  return STATUS_OPTIONS.find((option) => option.value === value)?.value ?? DEFAULT_STATUS;
}

function readDate(value: string | null): string {
  return value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
}

function DueDateDialog({ installment, onClose }: { installment: Installment; onClose: () => void }) {
  const [dueOn, setDueOn] = useState(installment.due_on);
  const save = useApiMutation(() => api.patch<Installment>(`/installments/${installment.id}`, { due_on: dueOn }), {
    toastError: false,
    success: "Vencimento alterado.",
    onSuccess: onClose,
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal
      open
      onOpenChange={onClose}
      title="Mudar vencimento"
      description={
        <>
          {installment.contract ? `${installment.contract.vendor_name} · ` : ""}parcela {installment.number} de {formatCents(installment.amount_cents)}, hoje
          com vencimento em {formatDate(installment.due_on)}.
        </>
      }
      size="sm"
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Novo vencimento" hint="Só a data muda aqui. Os valores das parcelas são ajustados no contrato." error={fieldError(save.error, "due_on")}>
          <Input type="date" required autoFocus value={dueOn} onChange={(event) => setDueOn(event.target.value)} />
        </Field>
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending || dueOn === ""}>
            Salvar
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

export function InstallmentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const status = readStatus(searchParams.get("status"));
  const dueFrom = readDate(searchParams.get("due_from"));
  const dueTo = readDate(searchParams.get("due_to"));
  const narrowed = dueFrom !== "" || dueTo !== "" || (status !== "all" && status !== DEFAULT_STATUS);

  const installments = useApiQuery<Installment[]>(["installments"], "/installments", {
    status: status === "all" ? undefined : status,
    due_from: dueFrom,
    due_to: dueTo,
  });

  const [rescheduling, setRescheduling] = useState<Installment | null>(null);

  // The filters live in the URL so a filtered list can be bookmarked and
  // survives going to a contract and back. `replace` keeps Back useful.
  function setFilter(name: "status" | "due_from" | "due_to", value: string) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value === "" || (name === "status" && value === DEFAULT_STATUS)) next.delete(name);
        else next.set(name, value);
        return next;
      },
      { replace: true },
    );
  }

  function resetFilters() {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const name of ["status", "due_from", "due_to"]) next.delete(name);
        return next;
      },
      { replace: true },
    );
  }

  return (
    <>
      <PageHeader title="Parcelas" description="As parcelas de todos os contratos, na ordem em que vencem." />

      <Card>
        <div className="border-b border-line px-5 py-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Situação">
              <Select value={status} onChange={(event) => setFilter("status", event.target.value)}>
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Vence a partir de">
              <Input type="date" max={dueTo || undefined} value={dueFrom} onChange={(event) => setFilter("due_from", event.target.value)} />
            </Field>
            <Field label="Vence até">
              <Input type="date" min={dueFrom || undefined} value={dueTo} onChange={(event) => setFilter("due_to", event.target.value)} />
            </Field>
          </div>
          {(narrowed || status === "all") && (
            <Button variant="link" size="sm" className="mt-3" onClick={resetFilters}>
              Voltar para as parcelas em aberto
            </Button>
          )}
        </div>

        <QueryState query={installments}>
          {(data) => {
            if (data.length === 0) {
              return narrowed ? (
                <EmptyState
                  icon={CalendarClock}
                  title="Nenhuma parcela com estes filtros"
                  description="Mudem a situação ou as datas para ver outras parcelas."
                  action={
                    <Button variant="secondary" onClick={resetFilters}>
                      Ver as parcelas em aberto
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={CalendarClock}
                  title={status === "all" ? "Nenhuma parcela ainda" : "Nenhuma parcela em aberto"}
                  description={
                    status === "all"
                      ? "As parcelas nascem dos contratos: lancem um contrato com as datas e os valores combinados com o fornecedor."
                      : "Ou está tudo pago, ou vocês ainda não lançaram contratos. As parcelas nascem dos contratos."
                  }
                  action={
                    <Button asChild>
                      <Link to="/contratos">Ir para os contratos</Link>
                    </Button>
                  }
                />
              );
            }

            const amount = data.reduce((sum, installment) => sum + installment.amount_cents, 0);
            const remaining = data.reduce((sum, installment) => sum + installment.remaining_cents, 0);

            return (
              <>
                <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-b border-line px-5 py-4 sm:grid-cols-3">
                  <Stat label={data.length === 1 ? "Parcela" : "Parcelas"} value={data.length} />
                  <Stat label="Valor das parcelas" value={formatCents(amount)} />
                  <Stat label="Falta pagar" value={formatCents(remaining)} className="col-span-2 sm:col-span-1" />
                </div>
                <Table>
                  <thead>
                    <tr>
                      <Th>Vencimento</Th>
                      <Th>Fornecedor e contrato</Th>
                      <Th numeric>Parcela</Th>
                      <Th numeric>Valor</Th>
                      <Th numeric>Pago</Th>
                      <Th numeric>Falta</Th>
                      <Th>Situação</Th>
                      <Th>
                        <span className="sr-only">Ações</span>
                      </Th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.map((installment) => (
                      <Tr key={installment.id}>
                        <Td className="whitespace-nowrap">{formatDate(installment.due_on)}</Td>
                        <Td>
                          <Link to={`/contratos/${installment.contract_id}`} className="font-medium hover:text-accent hover:underline">
                            {installment.contract?.vendor_name ?? "Ver contrato"}
                          </Link>
                          {installment.contract && <span className="block text-xs text-ink-soft">{installment.contract.description}</span>}
                        </Td>
                        <Td numeric>{installment.number}</Td>
                        <Td numeric>
                          <Money cents={installment.amount_cents} />
                        </Td>
                        <Td numeric className="text-ink-soft">
                          <Money cents={installment.paid_cents} />
                        </Td>
                        <Td numeric className="font-medium">
                          <Money cents={installment.remaining_cents} />
                        </Td>
                        <Td>
                          <InstallmentStatusBadge status={installment.status} />
                        </Td>
                        <Td>
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="ghost" size="sm" onClick={() => setRescheduling(installment)}>
                              Mudar vencimento
                            </Button>
                            {installment.remaining_cents > 0 && (
                              <Button asChild variant="secondary" size="sm">
                                <Link to={`/pagamentos?installment_id=${installment.id}`}>Registrar pagamento</Link>
                              </Button>
                            )}
                          </div>
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </>
            );
          }}
        </QueryState>
      </Card>

      {rescheduling && <DueDateDialog installment={rescheduling} onClose={() => setRescheduling(null)} />}
    </>
  );
}
