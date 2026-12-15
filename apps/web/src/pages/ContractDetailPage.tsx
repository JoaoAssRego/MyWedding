import { ArrowLeft, CalendarDays, Pencil, Receipt, RefreshCw, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Attachments } from "@/components/Attachments";
import { InstallmentStatusBadge } from "@/components/domain";
import { initialSchedule, ScheduleEditor, schedulePayload, scheduleProblem } from "@/components/ScheduleEditor";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, Input, MoneyInput, Select, Textarea, useMoneyField } from "@/components/ui/form";
import { Card, CardHeader, QueryState, Stat, Table, Td, Th, Tr } from "@/components/ui/layout";
import { api, fieldError } from "@/lib/api";
import { formatDate, todayISO } from "@/lib/dates";
import { useApiMutation, useApiQuery } from "@/lib/hooks";
import { formatCents } from "@/lib/money";
import type { Category, Contract, Installment, Vendor } from "@/lib/types";

function EditContractDialog({ contract, onClose }: { contract: Contract; onClose: () => void }) {
  const vendors = useApiQuery<Vendor[]>(["vendors"], "/vendors");
  const categories = useApiQuery<Category[]>(["categories"], "/categories");
  const [vendor, setVendor] = useState(String(contract.vendor_id));
  const [category, setCategory] = useState(String(contract.category_id));
  const [description, setDescription] = useState(contract.description);
  const [signedOn, setSignedOn] = useState(contract.signed_on ?? "");
  const [notes, setNotes] = useState(contract.notes ?? "");

  const save = useApiMutation(
    () =>
      api.patch<Contract>(`/contracts/${contract.id}`, {
        vendor_id: Number(vendor),
        category_id: Number(category),
        description,
        signed_on: signedOn || null,
        notes: notes || null,
      }),
    { toastError: false, success: "Contrato atualizado.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal open onOpenChange={onClose} title="Editar contrato" description="O valor total muda em “Refazer parcelas”, junto com o plano de pagamento.">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Fornecedor">
            <Select required value={vendor} onChange={(event) => setVendor(event.target.value)}>
              {(vendors.data ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Categoria">
            <Select required value={category} onChange={(event) => setCategory(event.target.value)}>
              {(categories.data ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="O que foi contratado" error={fieldError(save.error, "description")}>
          <Input required maxLength={200} value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <Field label="Assinado em" optional>
          <Input type="date" value={signedOn} onChange={(event) => setSignedOn(event.target.value)} />
        </Field>
        <Field label="Observações" optional>
          <Textarea maxLength={5000} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending}>
            Salvar
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

function RescheduleDialog({ contract, onClose }: { contract: Contract; onClose: () => void }) {
  const total = useMoneyField(contract.total_cents);
  const [schedule, setSchedule] = useState(() => initialSchedule(contract.installments[0]?.due_on ?? todayISO(), contract.installments));

  const save = useApiMutation(
    () => api.put<Contract>(`/contracts/${contract.id}/installments`, { total_cents: total.cents, schedule: schedulePayload(schedule, total.cents) }),
    { toastError: false, success: "Parcelas refeitas.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal
      open
      onOpenChange={onClose}
      title="Refazer parcelas"
      description="Troca o plano inteiro, e o total se ele mudou. Só é possível enquanto nenhuma parcela tiver pagamento."
      size="lg"
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Valor total" className="sm:max-w-xs" error={fieldError(save.error, "total_cents")}>
          <MoneyInput required value={total.text} onChange={total.setText} />
        </Field>
        <ScheduleEditor state={schedule} onChange={setSchedule} totalCents={total.cents} />
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending || scheduleProblem(schedule, total.cents) !== null}>
            Salvar parcelas
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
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
    <Modal open onOpenChange={onClose} title={`Vencimento da parcela ${installment.number}`} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Novo vencimento" error={fieldError(save.error, "due_on")}>
          <Input type="date" required autoFocus value={dueOn} onChange={(event) => setDueOn(event.target.value)} />
        </Field>
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending}>
            Salvar
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

export function ContractDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const contract = useApiQuery<Contract>(["contracts", id], `/contracts/${id}`);
  const [dialog, setDialog] = useState<"edit" | "reschedule" | "delete" | null>(null);
  const [movingDue, setMovingDue] = useState<Installment | null>(null);

  const remove = useApiMutation(() => api.delete(`/contracts/${id}`), {
    success: "Contrato excluído.",
    onSuccess: () => navigate("/contratos"),
  });

  return (
    <>
      <Link to="/contratos" className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-accent">
        <ArrowLeft className="size-4" /> Contratos
      </Link>

      <QueryState query={contract}>
        {(data) => {
          const hasPayments = data.paid_cents > 0;
          return (
            <div className="space-y-6">
              <header className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <h1 className="text-[28px] leading-tight">{data.vendor_name}</h1>
                  <p className="mt-1 text-ink-soft">{data.description}</p>
                  <p className="mt-1 text-sm text-muted">
                    {data.category_name}
                    {data.signed_on && ` · assinado em ${formatDate(data.signed_on)}`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => setDialog("edit")}>
                    <Pencil /> Editar
                  </Button>
                  <Button variant="secondary" disabled={hasPayments} title={hasPayments ? "Há pagamentos nas parcelas" : undefined} onClick={() => setDialog("reschedule")}>
                    <RefreshCw /> Refazer parcelas
                  </Button>
                  <Button variant="ghost" size="icon" className="size-10" aria-label="Excluir contrato" onClick={() => setDialog("delete")}>
                    <Trash2 />
                  </Button>
                </div>
              </header>

              <Card className="grid grid-cols-2 gap-x-6 gap-y-5 px-5 py-5 lg:grid-cols-4">
                <Stat label="Total" value={formatCents(data.total_cents)} />
                <Stat label="Pago" value={formatCents(data.paid_cents)} />
                <Stat label="Falta pagar" value={formatCents(data.outstanding_cents)} />
                <Stat label="Próximo vencimento" value={data.next_due_on ? formatDate(data.next_due_on) : "Quitado"} tone={data.next_due_on ? undefined : "positive"} />
              </Card>

              <Card>
                <CardHeader title="Parcelas" description="A situação de cada parcela é calculada a partir dos pagamentos e da data de hoje; ela nunca é gravada." />
                <Table>
                  <thead>
                    <tr>
                      <Th>Nº</Th>
                      <Th>Vencimento</Th>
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
                    {data.installments.map((installment) => (
                      <Tr key={installment.id}>
                        <Td className="tabular">{installment.number}</Td>
                        <Td className="whitespace-nowrap">{formatDate(installment.due_on)}</Td>
                        <Td numeric>{formatCents(installment.amount_cents)}</Td>
                        <Td numeric>{formatCents(installment.paid_cents)}</Td>
                        <Td numeric className="font-medium">
                          {formatCents(installment.remaining_cents)}
                        </Td>
                        <Td>
                          <InstallmentStatusBadge status={installment.status} />
                        </Td>
                        <Td>
                          <div className="flex justify-end gap-1">
                            {installment.remaining_cents > 0 && (
                              <Button asChild variant="ghost" size="sm">
                                <Link to={`/pagamentos?installment_id=${installment.id}`}>
                                  <Receipt /> Pagar
                                </Link>
                              </Button>
                            )}
                            <Button variant="ghost" size="icon" aria-label={`Mudar o vencimento da parcela ${installment.number}`} onClick={() => setMovingDue(installment)}>
                              <CalendarDays />
                            </Button>
                          </div>
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </Card>

              <Card>
                <CardHeader title="Anexos" description="O contrato assinado, aditivos, propostas." />
                <div className="px-5 py-4">
                  <Attachments contractId={data.id} />
                </div>
              </Card>

              {data.notes && (
                <Card>
                  <CardHeader title="Observações" />
                  <p className="px-5 py-4 text-sm whitespace-pre-wrap text-ink-soft">{data.notes}</p>
                </Card>
              )}

              {dialog === "edit" && <EditContractDialog contract={data} onClose={() => setDialog(null)} />}
              {dialog === "reschedule" && <RescheduleDialog contract={data} onClose={() => setDialog(null)} />}
              <ConfirmDialog
                open={dialog === "delete"}
                onOpenChange={() => setDialog(null)}
                title="Excluir este contrato?"
                description="O contrato e suas parcelas são excluídos. Um contrato que já tem pagamentos não pode ser excluído."
                pending={remove.isPending}
                onConfirm={() => remove.mutate()}
              />
            </div>
          );
        }}
      </QueryState>

      {movingDue && <DueDateDialog installment={movingDue} onClose={() => setMovingDue(null)} />}
    </>
  );
}
