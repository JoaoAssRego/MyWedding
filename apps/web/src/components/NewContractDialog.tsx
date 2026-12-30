import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { initialSchedule, ScheduleEditor, schedulePayload, scheduleProblem } from "@/components/ScheduleEditor";
import { Button } from "@/components/ui/button";
import { Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, Input, MoneyInput, Select, Textarea, useMoneyField } from "@/components/ui/form";
import { api, fieldError } from "@/lib/api";
import { todayISO } from "@/lib/dates";
import { useApiMutation } from "@/lib/hooks";
import type { Category, Contract, Vendor } from "@/lib/types";

/** What the form opens with, when it is opened from a vendor. */
export interface ContractStart {
  vendorId?: number;
  categoryId?: number;
  totalCents?: number | null;
}

export function NewContractDialog({
  start,
  vendors,
  categories,
  onClose,
}: {
  start: ContractStart;
  vendors: Vendor[];
  categories: Category[];
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const firstVendor = vendors.find((vendor) => vendor.id === start.vendorId) ?? vendors[0];
  const [vendor, setVendor] = useState(String(firstVendor?.id ?? ""));
  const [category, setCategory] = useState(String(start.categoryId ?? firstVendor?.category_id ?? categories[0]?.id ?? ""));
  const [description, setDescription] = useState("");
  const [signedOn, setSignedOn] = useState(todayISO());
  const [notes, setNotes] = useState("");
  const total = useMoneyField(start.totalCents);
  const [schedule, setSchedule] = useState(() => initialSchedule(todayISO()));

  const create = useApiMutation(
    () =>
      api.post<Contract>("/contracts", {
        vendor_id: Number(vendor),
        category_id: Number(category),
        description,
        total_cents: total.cents,
        signed_on: signedOn || null,
        notes: notes || null,
        schedule: schedulePayload(schedule, total.cents),
      }),
    { toastError: false, success: "Contrato criado.", onSuccess: (contract) => navigate(`/contratos/${contract.id}`) },
  );

  function chooseVendor(id: string) {
    setVendor(id);
    // A vendor usually belongs to one category: suggest it.
    const chosen = vendors.find((item) => String(item.id) === id);
    if (chosen?.category_id) setCategory(String(chosen.category_id));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    create.mutate();
  }

  const problem = scheduleProblem(schedule, total.cents);

  return (
    <Modal open onOpenChange={onClose} title="Novo contrato" description="O que foi fechado com um fornecedor, e como será pago." size="lg">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Fornecedor" error={fieldError(create.error, "vendor", "vendor_id")}>
            <Select required value={vendor} onChange={(event) => chooseVendor(event.target.value)}>
              {vendors.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Categoria" error={fieldError(create.error, "category", "category_id")}>
            <Select required value={category} onChange={(event) => setCategory(event.target.value)}>
              {categories.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="O que foi contratado" error={fieldError(create.error, "description")}>
          <Input required maxLength={200} placeholder="Jantar para 120 convidados" value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Valor total" error={fieldError(create.error, "total_cents")}>
            <MoneyInput required value={total.text} onChange={total.setText} />
          </Field>
          <Field label="Assinado em" optional>
            <Input type="date" value={signedOn} onChange={(event) => setSignedOn(event.target.value)} />
          </Field>
        </div>
        <ScheduleEditor state={schedule} onChange={setSchedule} totalCents={total.cents} />
        <Field label="Observações" optional>
          <Textarea maxLength={5000} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        <FormError error={create.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={create.isPending || problem !== null}>
            Criar contrato
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
