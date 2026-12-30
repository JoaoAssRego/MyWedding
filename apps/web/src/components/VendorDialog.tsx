import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, Input, MoneyInput, Select, Textarea, useMoneyField } from "@/components/ui/form";
import { api, fieldError } from "@/lib/api";
import { useApiMutation } from "@/lib/hooks";
import type { Category, Vendor } from "@/lib/types";

/** An optional text field left empty is sent as null, never as "". */
function orNull(text: string): string | null {
  return text.trim() === "" ? null : text.trim();
}

export function VendorDialog({
  editing,
  categories,
  onClose,
}: {
  /** The vendor being edited, or the category a new one starts in. */
  editing: { record?: Vendor; categoryId?: number };
  categories: Category[];
  onClose: () => void;
}) {
  const record = editing.record;
  const [name, setName] = useState(record?.name ?? "");
  const [categoryId, setCategoryId] = useState(String((record ? record.category_id : editing.categoryId) ?? ""));
  const [contactName, setContactName] = useState(record?.contact_name ?? "");
  const [phone, setPhone] = useState(record?.phone ?? "");
  const [email, setEmail] = useState(record?.email ?? "");
  const [taxId, setTaxId] = useState(record?.document ?? "");
  const [notes, setNotes] = useState(record?.notes ?? "");
  const quoted = useMoneyField(record?.quoted_cents);
  // An unreadable amount would be sent as null and silently erase the quote.
  const quoteProblem = quoted.text.trim() !== "" && (quoted.cents === null || quoted.cents <= 0) ? "Informem um valor maior que zero, ou deixem em branco." : undefined;

  const save = useApiMutation(
    () => {
      const body = {
        name,
        category_id: categoryId === "" ? null : Number(categoryId),
        contact_name: orNull(contactName),
        phone: orNull(phone),
        email: orNull(email),
        document: orNull(taxId),
        notes: orNull(notes),
        quoted_cents: quoted.cents,
      };
      return record ? api.patch<Vendor>(`/vendors/${record.id}`, body) : api.post<Vendor>("/vendors", body);
    },
    { toastError: false, success: record ? "Fornecedor atualizado." : "Fornecedor cadastrado.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal open onOpenChange={onClose} title={record ? "Editar fornecedor" : "Novo fornecedor"}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome" error={fieldError(save.error, "name")}>
            <Input required autoFocus maxLength={120} placeholder="Buffet Bela Mesa" value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="Categoria" optional error={fieldError(save.error, "category", "category_id")}>
            <Select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              <option value="">Sem categoria</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Pessoa de contato" optional error={fieldError(save.error, "contact_name")}>
            <Input maxLength={120} placeholder="Com quem vocês falam" value={contactName} onChange={(event) => setContactName(event.target.value)} />
          </Field>
          <Field label="Telefone" optional error={fieldError(save.error, "phone")}>
            <Input type="tel" maxLength={120} placeholder="(11) 99999-0000" value={phone} onChange={(event) => setPhone(event.target.value)} />
          </Field>
          <Field label="E-mail" optional error={fieldError(save.error, "email")}>
            <Input type="email" placeholder="contato@fornecedor.com.br" value={email} onChange={(event) => setEmail(event.target.value)} />
          </Field>
          <Field label="CPF ou CNPJ" optional error={fieldError(save.error, "document")}>
            <Input maxLength={120} placeholder="00.000.000/0001-00" value={taxId} onChange={(event) => setTaxId(event.target.value)} />
          </Field>
        </div>
        <Field
          label="Valor cotado"
          optional
          hint="Quanto o fornecedor pediu, antes de fechar. Serve para comparar com o orçado e não entra no comprometido."
          error={quoteProblem ?? fieldError(save.error, "quoted_cents")}
        >
          <MoneyInput value={quoted.text} onChange={quoted.setText} />
        </Field>
        <Field label="Anotações" optional error={fieldError(save.error, "notes")}>
          <Textarea maxLength={5000} placeholder="O que foi combinado, indicações, impressões da visita…" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending || quoteProblem !== undefined}>
            Salvar
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
