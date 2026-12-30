import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, Input, Select } from "@/components/ui/form";
import { api, fieldError } from "@/lib/api";
import { addMonths, formatDate, monthKey } from "@/lib/dates";
import { useApiMutation, useApiQuery } from "@/lib/hooks";
import { BILL_CATEGORIES, BILL_RECURRENCES, PAYMENT_METHODS } from "@/lib/labels";
import { formatCents } from "@/lib/money";
import type { BillCategory, BillItem, BillRecurrence, Category, Installment, MonthlyReport, PaymentMethod, StatementLine, Vendor } from "@/lib/types";

// The description columns of payments and account entries hold 200 characters.
const DESCRIPTION_MAX = 200;

/** Records the deposit or withdrawal the bank shows and nobody wrote down. */
export function CreateEntryDialog({ line, accountName, onClose }: { line: StatementLine; accountName: string; onClose: () => void }) {
  const [description, setDescription] = useState((line.description ?? "").slice(0, DESCRIPTION_MAX));
  const debit = line.amount_cents < 0;

  const save = useApiMutation(() => api.post<StatementLine>(`/statement_lines/${line.id}/create_entry`, { description }), {
    toastError: false,
    success: "Movimentação criada e conciliada.",
    onSuccess: onClose,
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal open onOpenChange={onClose} title="Outra movimentação" size="sm">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-ink-soft">
          Registra {debit ? "uma retirada" : "um depósito"} de{" "}
          <span className="font-medium text-ink">{formatCents(Math.abs(line.amount_cents))}</span> em {formatDate(line.posted_on)} na conta{" "}
          {accountName}, já conciliada com esta linha.
          {debit && " Uma movimentação muda o saldo da conta, mas não entra nos gastos do mês. Se foi uma conta da casa ou um gasto do casamento, usem os outros botões."}
        </p>
        <Field label="Descrição" optional hint="Em branco, fica a descrição que veio do banco." error={fieldError(save.error, "description")}>
          <Input autoFocus maxLength={DESCRIPTION_MAX} value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending}>
            Criar movimentação
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

const NEW_BILL = "new";

/** How far a bill's due date is from the day the bank shows. */
function distance(item: BillItem, day: string): number {
  return Math.abs(Date.parse(item.due_on) - Date.parse(day));
}

/**
 * The line is a bill of the house being paid: a card invoice, the rent. The
 * bill may be due in the month before or after the one it was paid in, and may
 * not be registered yet.
 */
export function PayBillFromLineDialog({ line, accountName, onClose }: { line: StatementLine; accountName: string; onClose: () => void }) {
  const month = monthKey(line.posted_on);
  const before = useApiQuery<MonthlyReport>(["monthly"], "/reports/monthly", { month: addMonths(month, -1) });
  const during = useApiQuery<MonthlyReport>(["monthly"], "/reports/monthly", { month });
  const after = useApiQuery<MonthlyReport>(["monthly"], "/reports/monthly", { month: addMonths(month, 1) });
  const reports = [before, during, after];
  const loading = reports.some((report) => report.isPending);
  const failed = reports.find((report) => report.isError)?.error ?? null;
  // A bill paid from an account already has its own withdrawal to reconcile with.
  const choices = reports
    .flatMap((report) => report.data?.bills ?? [])
    .filter((item) => item.account_id === null)
    .sort((a, b) => distance(a, line.posted_on) - distance(b, line.posted_on));
  const keyOf = (item: BillItem) => `${item.bill_id}:${monthKey(item.month)}`;

  const [chosen, setChosen] = useState("");
  const [description, setDescription] = useState((line.description ?? "").slice(0, 120));
  const [category, setCategory] = useState<BillCategory | "">("");
  const [recurrence, setRecurrence] = useState<BillRecurrence>("monthly");
  const [firstDueOn, setFirstDueOn] = useState(line.posted_on);

  const amount = Math.abs(line.amount_cents);
  const item = choices.find((candidate) => keyOf(candidate) === chosen);
  const isNew = chosen === NEW_BILL || (!loading && !failed && choices.length === 0);

  const save = useApiMutation(
    () =>
      api.post<StatementLine>(
        `/statement_lines/${line.id}/pay_bill`,
        item
          ? { bill_id: item.bill_id, month: monthKey(item.month) }
          : { description, category, recurrence, first_due_on: firstDueOn },
      ),
    {
      toastError: false,
      success: `${item?.description ?? description}: paga em ${formatDate(line.posted_on)} e conciliada.`,
      onSuccess: onClose,
    },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal open onOpenChange={onClose} title="Pagar despesa da casa">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-ink-soft">
          Marca a despesa como paga: <span className="font-medium text-ink">{formatCents(amount)}</span> em {formatDate(line.posted_on)}, saindo da
          conta {accountName}, já conciliada com esta linha. A data e o valor são os do banco.
        </p>
        {(loading || choices.length > 0) && (
          <Field
            label="Qual despesa"
            hint={
              item && item.amount_cents !== amount
                ? `O esperado era ${formatCents(item.amount_cents)}. Só este mês fica com ${formatCents(amount)}.`
                : "As que vencem no mês desta linha, no anterior e no seguinte."
            }
          >
            <Select required disabled={loading} value={chosen} onChange={(event) => setChosen(event.target.value)}>
              <option value="">{loading ? "Carregando as despesas…" : "Escolham a despesa"}</option>
              {choices.map((candidate) => (
                <option key={keyOf(candidate)} value={keyOf(candidate)}>
                  {candidate.description} · vence em {formatDate(candidate.due_on)} · {formatCents(candidate.amount_cents)}
                  {candidate.paid_on !== null && " · já marcada como paga"}
                </option>
              ))}
              {!loading && <option value={NEW_BILL}>Cadastrar uma despesa nova</option>}
            </Select>
          </Field>
        )}
        {isNew && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Descrição" className="sm:col-span-2" error={fieldError(save.error, "description")}>
              <Input required maxLength={120} value={description} onChange={(event) => setDescription(event.target.value)} />
            </Field>
            <Field label="Categoria" error={fieldError(save.error, "category")}>
              <Select required value={category} onChange={(event) => setCategory(event.target.value as BillCategory | "")}>
                <option value="">Escolham a categoria</option>
                {Object.entries(BILL_CATEGORIES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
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
              label="Vencimento"
              className="sm:col-span-2"
              hint={
                recurrence === "once"
                  ? undefined
                  : `Nas próximas vezes ela aparece neste dia, com ${formatCents(amount)} como valor esperado. Dá para mudar em "Despesas cadastradas".`
              }
              error={fieldError(save.error, "first_due_on")}
            >
              <Input type="date" required value={firstDueOn} onChange={(event) => setFirstDueOn(event.target.value)} />
            </Field>
          </div>
        )}
        <FormError error={save.error ?? failed} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending || (!item && !isNew)}>
            Marcar como paga
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

function installmentLabel(installment: Installment): string {
  const contract = installment.contract;
  const origin = contract ? `${contract.vendor_name} — ${contract.description}` : "Contrato";
  return `${origin} · parcela ${installment.number} · ${formatDate(installment.due_on)} · faltam ${formatCents(installment.remaining_cents)}`;
}

/** Records the payment the bank shows and nobody wrote down. */
export function CreatePaymentDialog({ line, accountName, onClose }: { line: StatementLine; accountName: string; onClose: () => void }) {
  const vendors = useApiQuery<Vendor[]>(["vendors"], "/vendors");
  const categories = useApiQuery<Category[]>(["categories"], "/categories");
  const installments = useApiQuery<Installment[]>(["installments", "open"], "/installments", { status: "open" });

  const [vendorId, setVendorId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("pix");
  const [description, setDescription] = useState((line.description ?? "").slice(0, DESCRIPTION_MAX));
  const [installmentId, setInstallmentId] = useState("");

  const amount = Math.abs(line.amount_cents);
  const open = installments.data ?? [];
  // With a vendor chosen, only that vendor's installments make sense.
  const choices = vendorId === "" ? open : open.filter((item) => String(item.contract?.vendor_id) === vendorId);
  const installment = open.find((item) => String(item.id) === installmentId);
  // The bank's amount is the payment; an installment never takes more than it still owes.
  const allocated = installment ? Math.min(installment.remaining_cents, amount) : 0;

  function chooseVendor(value: string) {
    setVendorId(value);
    if (installment && value !== "" && String(installment.contract?.vendor_id) !== value) setInstallmentId("");
    const vendor = (vendors.data ?? []).find((item) => String(item.id) === value);
    if (categoryId === "" && vendor?.category_id) setCategoryId(String(vendor.category_id));
  }

  function chooseInstallment(value: string) {
    setInstallmentId(value);
    const chosen = open.find((item) => String(item.id) === value);
    if (vendorId === "" && chosen?.contract) setVendorId(String(chosen.contract.vendor_id));
  }

  const save = useApiMutation(
    () =>
      api.post<StatementLine>(`/statement_lines/${line.id}/create_payment`, {
        vendor_id: vendorId === "" ? null : Number(vendorId),
        category_id: categoryId === "" ? null : Number(categoryId),
        payment_method: method,
        description,
        // No key at all for a direct expense: the API reads a missing list as "no allocations".
        ...(installment ? { allocations: [{ installment_id: installment.id, amount_cents: allocated }] } : {}),
      }),
    { toastError: false, success: "Pagamento criado e conciliado.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal open onOpenChange={onClose} title="Pagamento do casamento">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-ink-soft">
          Registra um pagamento de <span className="font-medium text-ink">{formatCents(amount)}</span> em {formatDate(line.posted_on)}, saindo da
          conta {accountName}, já conciliado com esta linha. A data e o valor são os do banco.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Fornecedor" optional error={fieldError(save.error, "vendor", "vendor_id")}>
            <Select value={vendorId} onChange={(event) => chooseVendor(event.target.value)}>
              <option value="">Nenhum</option>
              {(vendors.data ?? []).map((vendor) => (
                <option key={vendor.id} value={vendor.id}>
                  {vendor.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Categoria" optional error={fieldError(save.error, "category", "category_id")}>
            <Select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              <option value="">Nenhuma</option>
              {(categories.data ?? []).map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Forma de pagamento" error={fieldError(save.error, "payment_method")}>
          <Select required value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
            {Object.entries(PAYMENT_METHODS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Descrição" optional hint="Em branco, fica a descrição que veio do banco." error={fieldError(save.error, "description")}>
          <Input maxLength={DESCRIPTION_MAX} value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <Field
          label="Parcela que este pagamento quita"
          optional
          error={fieldError(save.error, "allocations")}
          hint={
            installment ? (
              <>
                {formatCents(allocated)} vão para esta parcela.
                {allocated < amount && ` Os ${formatCents(amount - allocated)} restantes ficam como gasto avulso, na categoria escolhida.`}
              </>
            ) : installments.isPending ? (
              "Carregando as parcelas em aberto…"
            ) : choices.length === 0 ? (
              "Nenhuma parcela em aberto. O pagamento fica inteiro como gasto avulso."
            ) : (
              "Sem parcela, o pagamento fica inteiro como gasto avulso."
            )
          }
        >
          <Select value={installmentId} onChange={(event) => chooseInstallment(event.target.value)}>
            <option value="">Nenhuma: é um gasto avulso</option>
            {choices.map((item) => (
              <option key={item.id} value={item.id}>
                {installmentLabel(item)}
              </option>
            ))}
          </Select>
        </Field>
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending}>
            Criar pagamento
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
