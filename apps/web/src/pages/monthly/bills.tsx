import { Pencil, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, Input, MoneyInput, Select, Textarea, useMoneyField } from "@/components/ui/form";
import { Card, CardHeader, Table, Td, Th, Tr } from "@/components/ui/layout";
import { api, fieldError } from "@/lib/api";
import { formatDate, formatLongMonth, formatMonth, monthKey, todayISO } from "@/lib/dates";
import { useApiMutation } from "@/lib/hooks";
import { BILL_CATEGORIES, BILL_RECURRENCES } from "@/lib/labels";
import { formatCents } from "@/lib/money";
import type { Account, Bill, BillCategory, BillItem, BillRecurrence } from "@/lib/types";

/** An optional text field left empty is sent as null, never as "". */
function orNull(text: string): string | null {
  return text.trim() === "" ? null : text.trim();
}

/** "Todo mês, dia 10", "Todo ano, desde 15/03/2027", "Uma vez, em 20/01/2027". */
function scheduleLabel(bill: Bill): string {
  const day = Number(bill.first_due_on.slice(8, 10));
  const rule =
    bill.recurrence === "monthly"
      ? `Todo mês, dia ${day}`
      : bill.recurrence === "yearly"
        ? `Todo ano, desde ${formatDate(bill.first_due_on)}`
        : `Uma vez, em ${formatDate(bill.first_due_on)}`;
  return bill.ends_on && bill.recurrence !== "once" ? `${rule}, até ${formatMonth(bill.ends_on)}` : rule;
}

export function occurrencePath(item: BillItem): string {
  return `/bills/${item.bill_id}/occurrences/${monthKey(item.month)}`;
}

// --- the bill itself (the rule) -------------------------------------------------------

/** `day` is where a new bill starts: the day chosen on the calendar. */
export function BillDialog({ record, day, onClose }: { record?: Bill; day: string; onClose: () => void }) {
  const [description, setDescription] = useState(record?.description ?? "");
  const [category, setCategory] = useState<BillCategory>(record?.category ?? "housing");
  const amount = useMoneyField(record?.amount_cents);
  const [recurrence, setRecurrence] = useState<BillRecurrence>(record?.recurrence ?? "monthly");
  const [firstDueOn, setFirstDueOn] = useState(record?.first_due_on ?? day);
  const [endsOn, setEndsOn] = useState(record?.ends_on ?? "");
  const [notes, setNotes] = useState(record?.notes ?? "");

  const save = useApiMutation(
    () => {
      const body = {
        description,
        category,
        amount_cents: amount.cents,
        recurrence,
        first_due_on: firstDueOn,
        ends_on: recurrence === "once" ? null : endsOn || null,
        notes: orNull(notes),
      };
      return record ? api.patch<Bill>(`/bills/${record.id}`, body) : api.post<Bill>("/bills", body);
    },
    { toastError: false, success: record ? "Despesa atualizada." : "Despesa cadastrada.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal
      open
      onOpenChange={onClose}
      title={record ? "Editar despesa" : "Nova despesa"}
      description="Uma conta que vocês pagam fora do casamento: aluguel, luz, fatura do cartão, mensalidade. Cadastrem uma vez e ela aparece em todo mês em que vence."
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Descrição" className="sm:col-span-2" error={fieldError(save.error, "description")}>
            <Input required autoFocus maxLength={120} placeholder="Aluguel" value={description} onChange={(event) => setDescription(event.target.value)} />
          </Field>
          <Field label="Categoria" error={fieldError(save.error, "category")}>
            <Select required value={category} onChange={(event) => setCategory(event.target.value as BillCategory)}>
              {Object.entries(BILL_CATEGORIES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Valor esperado"
            hint="O valor de costume. Num mês em que vier diferente, dá para ajustar só aquele mês."
            error={fieldError(save.error, "amount_cents")}
          >
            <MoneyInput required value={amount.text} onChange={amount.setText} />
          </Field>
          <Field label="Repete" error={fieldError(save.error, "recurrence")}>
            <Select required value={recurrence} onChange={(event) => setRecurrence(event.target.value as BillRecurrence)}>
              {Object.entries(BILL_RECURRENCES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={recurrence === "once" ? "Vencimento" : "Primeiro vencimento"}
            hint={recurrence === "monthly" ? "Nos meses seguintes vence no mesmo dia." : undefined}
            error={fieldError(save.error, "first_due_on")}
          >
            <Input type="date" required value={firstDueOn} onChange={(event) => setFirstDueOn(event.target.value)} />
          </Field>
          {recurrence !== "once" && (
            <Field
              label="Termina em"
              optional
              hint="O último dia em que ela ainda vence. Vazio: sem data para acabar."
              error={fieldError(save.error, "ends_on")}
            >
              <Input type="date" min={firstDueOn} value={endsOn} onChange={(event) => setEndsOn(event.target.value)} />
            </Field>
          )}
        </div>
        <Field label="Observações" optional error={fieldError(save.error, "notes")}>
          <Textarea maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending || amount.cents === null || amount.cents <= 0}>
            Salvar
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

// --- one bill in one month ---------------------------------------------------------------

export function PayBillDialog({ item, accounts, onClose }: { item: BillItem; accounts: Account[]; onClose: () => void }) {
  const today = todayISO();
  const amount = useMoneyField(item.amount_cents);
  const [paidOn, setPaidOn] = useState(today);
  const [accountId, setAccountId] = useState("");
  const account = accounts.find((candidate) => String(candidate.id) === accountId);

  const save = useApiMutation(
    () => api.put(occurrencePath(item), { amount_cents: amount.cents, paid_on: paidOn, account_id: account?.id ?? null }),
    { toastError: false, success: `${item.description}: paga em ${formatDate(paidOn)}.`, onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  // A checked balance already counts what moved up to its own day.
  const coveredBySnapshot = account !== undefined && account.snapshot_on !== null && paidOn <= account.snapshot_on;

  return (
    <Modal
      open
      onOpenChange={onClose}
      title={`Pagar ${item.description}`}
      description={`Vencimento em ${formatDate(item.due_on)}.`}
      size="sm"
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Valor pago" hint="Se veio diferente do esperado, corrijam aqui: vale só para este mês." error={fieldError(save.error, "amount_cents")}>
          <MoneyInput required autoFocus value={amount.text} onChange={amount.setText} />
        </Field>
        <Field label="Dia do pagamento" error={fieldError(save.error, "paid_on")}>
          <Input type="date" required max={today} value={paidOn} onChange={(event) => setPaidOn(event.target.value)} />
        </Field>
        <Field
          label="Saiu de qual conta"
          optional
          hint="Escolhendo uma conta, o pagamento vira uma retirada nela e o saldo acompanha."
          error={fieldError(save.error, "account_id")}
        >
          <Select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
            <option value="">Só marcar como paga</option>
            {accounts
              .filter((candidate) => !candidate.archived)
              .map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.name}
                </option>
              ))}
          </Select>
        </Field>
        {coveredBySnapshot && (
          <p className="rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">
            {account.name} tem saldo conferido em {formatDate(account.snapshot_on)}, que já conta o que saiu até esse dia. O saldo da conta só
            muda com este pagamento se a data for depois dele.
          </p>
        )}
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending || amount.cents === null || amount.cents <= 0}>
            Marcar como paga
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

export function AdjustBillDialog({ item, onClose }: { item: BillItem; onClose: () => void }) {
  const amount = useMoneyField(item.amount_cents);

  const save = useApiMutation(() => api.put(occurrencePath(item), { amount_cents: amount.cents, paid_on: null, account_id: null }), {
    toastError: false,
    success: "Valor do mês ajustado.",
    onSuccess: onClose,
  });
  const reset = useApiMutation(() => api.delete(occurrencePath(item)), {
    toastError: false,
    success: "O mês voltou ao valor de costume.",
    onSuccess: onClose,
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  const busy = save.isPending || reset.isPending;

  return (
    <Modal
      open
      onOpenChange={onClose}
      title={`${item.description} em ${formatLongMonth(item.month)}`}
      description={`Só este mês muda. Nos outros continua valendo o valor de costume, ${formatCents(item.expected_cents)}.`}
      size="sm"
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Valor neste mês" hint="Zero quer dizer que neste mês a despesa não teve." error={fieldError(save.error, "amount_cents")}>
          <MoneyInput required autoFocus value={amount.text} onChange={amount.setText} />
        </Field>
        <FormError error={save.error ?? reset.error} />
        <ModalActions>
          {item.amount_cents !== item.expected_cents && (
            <Button variant="ghost" className="mr-auto" disabled={busy} onClick={() => reset.mutate()}>
              Voltar ao valor de costume
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={busy || amount.cents === null || amount.cents < 0}>
            Salvar
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

// --- every bill on file ---------------------------------------------------------------------

/** Every bill on file, whatever month is on screen: this is where a rule is changed. */
export function RegisteredBills({ bills, onEdit }: { bills: Bill[]; onEdit: (bill: Bill) => void }) {
  const [deleting, setDeleting] = useState<Bill | null>(null);
  const remove = useApiMutation((bill: Bill) => api.delete(`/bills/${bill.id}`), {
    success: "Despesa excluída.",
    onSuccess: () => setDeleting(null),
  });

  if (bills.length === 0) return null;
  return (
    <Card>
      <CardHeader
        title="Despesas cadastradas"
        description="A regra de cada despesa: quanto custa, quando vence e até quando. Mudar aqui vale para todos os meses que ainda não foram pagos."
      />
      <Table>
        <thead>
          <tr>
            <Th>Despesa</Th>
            <Th className="hidden sm:table-cell">Quando vence</Th>
            <Th numeric>Valor</Th>
            <Th>
              <span className="sr-only">Ações</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {bills.map((bill) => (
            <Tr key={bill.id}>
              <Td>
                <span className="font-medium">{bill.description}</span>
                <span className="block text-xs text-ink-soft">
                  {BILL_CATEGORIES[bill.category]}
                  <span className="sm:hidden"> · {scheduleLabel(bill)}</span>
                </span>
              </Td>
              <Td className="hidden sm:table-cell">{scheduleLabel(bill)}</Td>
              <Td numeric className="font-medium">
                {formatCents(bill.amount_cents)}
              </Td>
              <Td>
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="icon" aria-label={`Editar ${bill.description}`} onClick={() => onEdit(bill)}>
                    <Pencil />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Excluir ${bill.description}`} onClick={() => setDeleting(bill)}>
                    <Trash2 />
                  </Button>
                </div>
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={() => setDeleting(null)}
        title={`Excluir ${deleting?.description ?? "despesa"}?`}
        description="Ela some de todos os meses, inclusive dos que já foram pagos; as retiradas lançadas nas contas continuam. Para parar uma despesa sem perder o histórico, editem e preencham “Termina em”."
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </Card>
  );
}
