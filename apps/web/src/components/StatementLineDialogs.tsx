import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, Input, Select } from "@/components/ui/form";
import { api, fieldError } from "@/lib/api";
import { formatDate } from "@/lib/dates";
import { useApiMutation, useApiQuery } from "@/lib/hooks";
import { PAYMENT_METHODS } from "@/lib/labels";
import { formatCents } from "@/lib/money";
import type { Category, Installment, PaymentMethod, StatementLine, Vendor } from "@/lib/types";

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
    <Modal open onOpenChange={onClose} title="Criar movimentação" size="sm">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-ink-soft">
          Registra {debit ? "uma retirada" : "um depósito"} de{" "}
          <span className="font-medium text-ink">{formatCents(Math.abs(line.amount_cents))}</span> em {formatDate(line.posted_on)} na conta{" "}
          {accountName}, já conciliada com esta linha.
          {debit && " Se o dinheiro foi para um fornecedor, criem um pagamento: só o pagamento entra nos gastos do casamento."}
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
    <Modal open onOpenChange={onClose} title="Criar pagamento">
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
