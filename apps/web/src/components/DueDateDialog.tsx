import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, Input } from "@/components/ui/form";
import { api, fieldError } from "@/lib/api";
import { formatDate } from "@/lib/dates";
import { useApiMutation } from "@/lib/hooks";
import { formatCents } from "@/lib/money";
import type { Installment } from "@/lib/types";

export function DueDateDialog({ installment, onClose }: { installment: Installment; onClose: () => void }) {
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
