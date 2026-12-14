import { Paperclip, Pencil, Plus, Receipt, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { Attachments } from "@/components/Attachments";
import { Money } from "@/components/domain";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, Input, MoneyInput, Select, Textarea } from "@/components/ui/form";
import { Badge, Card, EmptyState, PageHeader, Pager, QueryState, Spinner, Table, Td, Th, Tr } from "@/components/ui/layout";
import { api, fieldError } from "@/lib/api";
import { formatDate, todayISO } from "@/lib/dates";
import { useApiMutation, useApiPage, useApiQuery } from "@/lib/hooks";
import { PAYMENT_METHODS } from "@/lib/labels";
import { centsToInput, formatCents, parseCents } from "@/lib/money";
import type { Account, Category, Installment, Payment, PaymentMethod, Vendor } from "@/lib/types";

/** An installment this payment may be allocated to, and how much of it is still free. */
interface Target {
  id: number;
  label: string;
  availableCents: number;
  vendorId?: number;
}

/**
 * Open installments, plus the ones the payment being edited already settles:
 * those may be fully paid (so not "open"), and what this payment put there
 * counts as available again while it is being edited.
 */
function buildTargets(open: Installment[], payment?: Payment): Target[] {
  const own = new Map(payment?.allocations.map((allocation) => [allocation.installment_id, allocation]));
  const targets: Target[] = open.map((installment) => ({
    id: installment.id,
    label: `${installment.contract?.vendor_name} — ${installment.contract?.description} · parcela ${installment.number} · vence ${formatDate(installment.due_on)}`,
    availableCents: installment.remaining_cents + (own.get(installment.id)?.amount_cents ?? 0),
    vendorId: installment.contract?.vendor_id,
  }));
  for (const allocation of own.values()) {
    if (targets.some((target) => target.id === allocation.installment_id)) continue;
    targets.push({
      id: allocation.installment_id,
      label: `${allocation.vendor_name} — ${allocation.contract_description} · parcela ${allocation.installment_number} · vence ${formatDate(allocation.installment_due_on)}`,
      availableCents: allocation.amount_cents,
    });
  }
  return targets;
}

interface Row {
  installmentId: string;
  amount: string;
}

interface FormProps {
  payment?: Payment;
  preselectedId?: number;
  accounts: Account[];
  vendors: Vendor[];
  categories: Category[];
  targets: Target[];
  onClose: () => void;
}

function PaymentForm({ payment, preselectedId, accounts, vendors, categories, targets, onClose }: FormProps) {
  const preselected = payment ? undefined : targets.find((target) => target.id === preselectedId);

  const [account, setAccount] = useState(String(payment?.account_id ?? accounts[0]?.id ?? ""));
  const [paidOn, setPaidOn] = useState(payment?.paid_on ?? todayISO());
  const [amount, setAmount] = useState(centsToInput(payment?.amount_cents ?? preselected?.availableCents));
  const [method, setMethod] = useState<PaymentMethod>(payment?.payment_method ?? "pix");
  const [vendor, setVendor] = useState(String(payment?.vendor_id ?? preselected?.vendorId ?? ""));
  const [category, setCategory] = useState(String(payment?.category_id ?? ""));
  const [description, setDescription] = useState(payment?.description ?? "");
  const [notes, setNotes] = useState(payment?.notes ?? "");
  const [rows, setRows] = useState<Row[]>(() => {
    if (payment) return payment.allocations.map((item) => ({ installmentId: String(item.installment_id), amount: centsToInput(item.amount_cents) }));
    if (preselected) return [{ installmentId: String(preselected.id), amount: centsToInput(preselected.availableCents) }];
    return [];
  });

  const amountCents = parseCents(amount);
  const filled = rows.filter((row) => row.installmentId !== "");
  const allocatedCents = filled.reduce((sum, row) => sum + (parseCents(row.amount) ?? 0), 0);
  const targetOf = (id: string) => targets.find((target) => String(target.id) === id);

  // The same limits the API and the database trigger enforce, said earlier and in words.
  function problem(): string | null {
    if (amountCents === null || amountCents <= 0) return "Informem o valor do pagamento.";
    const seen = new Set<string>();
    for (const row of filled) {
      const cents = parseCents(row.amount);
      const target = targetOf(row.installmentId);
      if (cents === null || cents <= 0) return "Informem quanto vai para cada parcela escolhida.";
      if (seen.has(row.installmentId)) return "A mesma parcela aparece duas vezes.";
      seen.add(row.installmentId);
      if (target && cents > target.availableCents) return `Uma parcela recebe mais do que falta pagar nela (${formatCents(target.availableCents)}).`;
    }
    if (allocatedCents > amountCents) return `As parcelas somam ${formatCents(allocatedCents)}, mais do que o valor do pagamento.`;
    return null;
  }
  const blocked = problem();

  function chooseInstallment(index: number, installmentId: string) {
    const target = targetOf(installmentId);
    const others = rows.reduce((sum, row, position) => (position === index ? sum : sum + (parseCents(row.amount) ?? 0)), 0);
    // Suggest what is left of the payment, capped by what the installment still owes.
    const left = amountCents === null ? null : Math.max(amountCents - others, 0);
    const suggestion = target ? (left === null || left === 0 ? target.availableCents : Math.min(left, target.availableCents)) : null;
    setRows(rows.map((row, position) => (position === index ? { installmentId, amount: suggestion === null ? row.amount : centsToInput(suggestion) } : row)));
    if (target && amountCents === null) setAmount(centsToInput(target.availableCents));
    if (target?.vendorId && vendor === "") setVendor(String(target.vendorId));
  }

  const save = useApiMutation(
    () => {
      const body = {
        account_id: Number(account),
        vendor_id: vendor ? Number(vendor) : null,
        category_id: category ? Number(category) : null,
        paid_on: paidOn,
        amount_cents: amountCents,
        payment_method: method,
        description: description || null,
        notes: notes || null,
        allocations: filled.map((row) => ({ installment_id: Number(row.installmentId), amount_cents: parseCents(row.amount) })),
      };
      return payment ? api.patch<Payment>(`/payments/${payment.id}`, body) : api.post<Payment>("/payments", body);
    },
    { toastError: false, success: payment ? "Pagamento atualizado." : "Pagamento registrado.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Valor" error={fieldError(save.error, "amount_cents")}>
          <MoneyInput required autoFocus={!payment && !preselected} value={amount} onChange={setAmount} />
        </Field>
        <Field label="Data" error={fieldError(save.error, "paid_on")}>
          <Input type="date" required value={paidOn} onChange={(event) => setPaidOn(event.target.value)} />
        </Field>
        <Field label="Forma">
          <Select value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
            {Object.entries(PAYMENT_METHODS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Saiu de qual conta" error={fieldError(save.error, "account", "account_id")}>
          <Select required value={account} onChange={(event) => setAccount(event.target.value)}>
            {accounts.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Fornecedor" optional>
          <Select value={vendor} onChange={(event) => setVendor(event.target.value)}>
            <option value="">—</option>
            {vendors.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <fieldset className="rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-medium text-ink-soft">Parcelas que este pagamento quita</legend>
        {targets.length === 0 ? (
          <p className="text-sm text-ink-soft">Não há parcelas em aberto. O pagamento entra como gasto avulso.</p>
        ) : (
          <>
            {rows.length === 0 && (
              <p className="mb-2 text-sm text-ink-soft">
                Nenhuma parcela escolhida: o pagamento entra como gasto avulso. Um pagamento pode quitar várias parcelas, e uma parcela pode receber
                vários pagamentos.
              </p>
            )}
            <ul className="space-y-2">
              {rows.map((row, index) => (
                <li key={index} className="grid grid-cols-[1fr_auto] items-center gap-2 sm:grid-cols-[1fr_10rem_auto]">
                  <Select aria-label={`Parcela ${index + 1}`} className="col-span-2 sm:col-span-1" value={row.installmentId} onChange={(event) => chooseInstallment(index, event.target.value)}>
                    <option value="">Escolham a parcela…</option>
                    {targets.map((target) => (
                      <option key={target.id} value={target.id}>
                        {target.label} · falta {formatCents(target.availableCents)}
                      </option>
                    ))}
                  </Select>
                  <MoneyInput
                    aria-label={`Valor para a parcela ${index + 1}`}
                    value={row.amount}
                    onChange={(value) => setRows(rows.map((item, position) => (position === index ? { ...item, amount: value } : item)))}
                  />
                  <Button variant="ghost" size="icon" aria-label={`Tirar a parcela ${index + 1}`} onClick={() => setRows(rows.filter((_, position) => position !== index))}>
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => setRows([...rows, { installmentId: "", amount: "" }])}>
              <Plus /> Adicionar parcela
            </Button>
          </>
        )}
        {amountCents !== null && amountCents > 0 && allocatedCents <= amountCents && (
          <p className="mt-3 text-sm text-ink-soft">
            {formatCents(allocatedCents)} em parcelas
            {amountCents - allocatedCents > 0 && (
              <>
                {" "}
                · <strong className="font-medium text-ink">{formatCents(amountCents - allocatedCents)}</strong> como gasto avulso (sem parcela)
              </>
            )}
            .
          </p>
        )}
        {blocked && amountCents !== null && amountCents > 0 && <p className="mt-2 text-sm text-warning">{blocked}</p>}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Descrição" optional error={fieldError(save.error, "description")}>
          <Input maxLength={200} placeholder="Sinal do buffet" value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <Field label="Categoria do gasto avulso" optional hint="Só para a parte que não vai para parcela; a das parcelas vem do contrato.">
          <Select value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">—</option>
            {categories.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Observações" optional>
        <Textarea maxLength={5000} value={notes} onChange={(event) => setNotes(event.target.value)} />
      </Field>

      <FormError error={save.error} />
      <ModalActions>
        <Button variant="secondary" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" disabled={save.isPending || blocked !== null}>
          {payment ? "Salvar" : "Registrar pagamento"}
        </Button>
      </ModalActions>
    </form>
  );
}

/** Loads what the form needs, then mounts it: the form's initial state depends on that data. */
function PaymentDialog({ payment, preselectedId, onClose }: { payment?: Payment; preselectedId?: number; onClose: () => void }) {
  const accounts = useApiQuery<Account[]>(["accounts"], "/accounts");
  const vendors = useApiQuery<Vendor[]>(["vendors"], "/vendors");
  const categories = useApiQuery<Category[]>(["categories"], "/categories");
  const open = useApiQuery<Installment[]>(["installments"], "/installments", { status: "open" });

  const ready = accounts.data && vendors.data && categories.data && open.data;
  // An archived account stays selectable only for the payment that already uses it.
  const usable = (accounts.data ?? []).filter((account) => !account.archived || account.id === payment?.account_id);

  return (
    <Modal
      open
      onOpenChange={onClose}
      title={payment ? "Editar pagamento" : "Registrar pagamento"}
      description="O dinheiro que saiu de uma conta, e a quais parcelas ele se refere."
      size="lg"
    >
      {!ready ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : usable.length === 0 ? (
        <p className="text-sm text-ink-soft">
          Um pagamento sai de uma conta.{" "}
          <Link to="/contas" className="font-medium text-accent hover:underline">
            Cadastrem uma conta
          </Link>{" "}
          primeiro.
        </p>
      ) : (
        <PaymentForm
          payment={payment}
          preselectedId={preselectedId}
          accounts={usable}
          vendors={vendors.data ?? []}
          categories={categories.data ?? []}
          targets={buildTargets(open.data ?? [], payment)}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

function PaymentTitle({ payment }: { payment: Payment }) {
  const title = payment.vendor_name ?? payment.allocations[0]?.vendor_name ?? payment.description ?? "Gasto avulso";
  const detail = title === payment.description ? null : payment.description;
  return (
    <>
      <span className="font-medium">{title}</span>
      {detail && <span className="block text-xs text-ink-soft">{detail}</span>}
    </>
  );
}

function AllocationSummary({ payment }: { payment: Payment }) {
  return (
    <ul className="space-y-0.5 text-xs text-ink-soft">
      {payment.allocations.map((allocation) => (
        <li key={allocation.id}>
          <Link to={`/contratos/${allocation.contract_id}`} className="hover:text-accent hover:underline">
            {allocation.contract_description} · parcela {allocation.installment_number}
          </Link>{" "}
          <span className="tabular">({formatCents(allocation.amount_cents)})</span>
        </li>
      ))}
      {payment.unallocated_cents > 0 && (
        <li>
          Gasto avulso{payment.category_name ? ` em ${payment.category_name}` : ""}{" "}
          {payment.allocations.length > 0 && <span className="tabular">({formatCents(payment.unallocated_cents)})</span>}
        </li>
      )}
    </ul>
  );
}

export function PaymentsPage() {
  const [search, setSearch] = useSearchParams();
  const preselectedId = search.get("installment_id") ? Number(search.get("installment_id")) : undefined;
  const [page, setPage] = useState(1);
  const [accountFilter, setAccountFilter] = useState("");

  const accounts = useApiQuery<Account[]>(["accounts"], "/accounts");
  const payments = useApiPage<Payment>(["payments"], "/payments", { page, account_id: accountFilter });

  // Arriving from "Pagar" on an installment opens the form with it chosen.
  const [dialog, setDialog] = useState<{ payment?: Payment; preselectedId?: number } | null>(preselectedId ? { preselectedId } : null);
  const [attachmentsOf, setAttachmentsOf] = useState<Payment | null>(null);
  const [deleting, setDeleting] = useState<Payment | null>(null);

  const remove = useApiMutation((payment: Payment) => api.delete(`/payments/${payment.id}`), {
    success: "Pagamento excluído.",
    onSuccess: () => setDeleting(null),
  });

  function closeDialog() {
    setDialog(null);
    if (preselectedId) setSearch({}, { replace: true });
  }

  return (
    <>
      <PageHeader
        title="Pagamentos"
        description="O que já saiu das contas. Cada pagamento pode quitar uma ou várias parcelas, ou ser um gasto avulso, sem contrato."
        actions={
          <Button onClick={() => setDialog({})}>
            <Plus /> Registrar pagamento
          </Button>
        }
      />

      {(accounts.data?.length ?? 0) > 1 && (
        <div className="mb-4 max-w-xs">
          <Field label="Conta">
            <Select
              value={accountFilter}
              onChange={(event) => {
                setAccountFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Todas as contas</option>
              {accounts.data?.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      )}

      <QueryState query={payments}>
        {({ data: list, meta }) =>
          list.length === 0 ? (
            <Card>
              <EmptyState
                icon={Receipt}
                title="Nenhum pagamento registrado"
                description="Ao pagar uma parcela, registrem aqui: a parcela muda de situação e o saldo da conta acompanha."
                action={
                  <Button onClick={() => setDialog({})}>
                    <Plus /> Registrar o primeiro pagamento
                  </Button>
                }
              />
            </Card>
          ) : (
            <Card>
              <Table>
                <thead>
                  <tr>
                    <Th>Data</Th>
                    <Th>Pagamento</Th>
                    <Th>Referente a</Th>
                    <Th>Conta</Th>
                    <Th numeric>Valor</Th>
                    <Th>
                      <span className="sr-only">Ações</span>
                    </Th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((payment) => (
                    <Tr key={payment.id}>
                      <Td className="whitespace-nowrap">{formatDate(payment.paid_on)}</Td>
                      <Td>
                        <PaymentTitle payment={payment} />
                      </Td>
                      <Td>
                        <AllocationSummary payment={payment} />
                      </Td>
                      <Td>
                        <span className="whitespace-nowrap">{payment.account_name}</span>
                        <span className="mt-0.5 flex flex-wrap gap-1">
                          <Badge>{PAYMENT_METHODS[payment.payment_method]}</Badge>
                          {payment.reconciled && <Badge tone="positive">Conciliado</Badge>}
                        </span>
                      </Td>
                      <Td numeric className="font-medium">
                        <Money cents={payment.amount_cents} />
                      </Td>
                      <Td>
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" aria-label="Anexos do pagamento" onClick={() => setAttachmentsOf(payment)}>
                            <Paperclip />
                          </Button>
                          <Button variant="ghost" size="icon" aria-label="Editar pagamento" onClick={() => setDialog({ payment })}>
                            <Pencil />
                          </Button>
                          <Button variant="ghost" size="icon" aria-label="Excluir pagamento" onClick={() => setDeleting(payment)}>
                            <Trash2 />
                          </Button>
                        </div>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
              {meta && <Pager page={meta.page} per={meta.per} total={meta.total} onPage={setPage} />}
            </Card>
          )
        }
      </QueryState>

      {dialog && <PaymentDialog payment={dialog.payment} preselectedId={dialog.preselectedId} onClose={closeDialog} />}

      {attachmentsOf && (
        <Modal open onOpenChange={() => setAttachmentsOf(null)} title="Anexos do pagamento" description="Comprovante, boleto, nota fiscal.">
          <Attachments paymentId={attachmentsOf.id} />
        </Modal>
      )}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={() => setDeleting(null)}
        title="Excluir este pagamento?"
        description={
          <>
            O pagamento de <strong className="font-medium text-ink">{deleting ? formatCents(deleting.amount_cents) : ""}</strong> é excluído e as parcelas
            que ele quitava voltam a ficar em aberto.
          </>
        }
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </>
  );
}
