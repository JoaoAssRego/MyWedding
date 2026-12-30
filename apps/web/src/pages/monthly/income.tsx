import type { FormEvent } from "react";
import { Money } from "@/components/domain";
import { Button } from "@/components/ui/button";
import { Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, MoneyInput, useMoneyField } from "@/components/ui/form";
import { api, fieldError } from "@/lib/api";
import { useApiMutation } from "@/lib/hooks";
import { formatCents } from "@/lib/money";
import type { Member, Wedding } from "@/lib/types";

/** "Ana Souza" -> "Ana": enough to tell the two of them apart on a small card. */
function firstName(member: Member): string {
  return member.user.name.trim().split(/\s+/)[0] ?? member.user.name;
}

/** "Ana R$ 8.200,00 · Bruno R$ 6.900,00 · outras R$ 700,00": where the income comes from. */
export function incomeSources(owners: Member[], otherIncome: number | null): string[] {
  const salaries = owners
    .filter((member) => member.monthly_salary_cents != null)
    .map((member) => `${firstName(member)} ${formatCents(member.monthly_salary_cents ?? 0)}`);
  return otherIncome === null ? salaries : [...salaries, `outras ${formatCents(otherIncome)}`];
}

/**
 * Each one in the couple says their own salary; the other income belongs to
 * the wedding. The salary of the other one shows, but only they change it.
 */
export function IncomeDialog({ self, others, otherIncome, onClose }: { self: Member; others: Member[]; otherIncome: number | null; onClose: () => void }) {
  const salary = useMoneyField(self.monthly_salary_cents);
  const other = useMoneyField(otherIncome);
  const salaryEmpty = salary.text.trim() === "";
  const otherEmpty = other.text.trim() === "";

  const save = useApiMutation(
    async () => {
      await api.patch<Member>(`/members/${self.id}`, { monthly_salary_cents: salaryEmpty ? null : salary.cents });
      await api.patch<Wedding>("/wedding", { other_income_cents: otherEmpty ? null : other.cents });
    },
    { toastError: false, success: "Renda atualizada.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal
      open
      onOpenChange={onClose}
      title="Renda do mês"
      description="O salário de cada um de vocês mais as outras rendas. É contra essa soma que o gasto de cada mês é comparado."
      size="sm"
    >
      <form onSubmit={submit} className="space-y-4">
        <Field
          label="Seu salário"
          optional
          hint="O que cai na conta num mês comum, já sem os descontos. Cada um informa o seu."
          error={fieldError(save.error, "monthly_salary_cents")}
        >
          <MoneyInput autoFocus value={salary.text} onChange={salary.setText} />
        </Field>
        {others.length > 0 && (
          <ul className="space-y-1 rounded-lg bg-sunken px-3 py-2.5 text-sm text-ink-soft">
            {others.map((member) => (
              <li key={member.id} className="flex flex-wrap justify-between gap-x-3">
                <span>Salário de {firstName(member)}</span>
                {member.monthly_salary_cents == null ? <span>não informado</span> : <Money cents={member.monthly_salary_cents} className="text-ink" />}
              </li>
            ))}
          </ul>
        )}
        <Field
          label="Outras rendas"
          optional
          hint="Aluguel, trabalhos por fora: o que entra todo mês além dos salários."
          error={fieldError(save.error, "other_income_cents")}
        >
          <MoneyInput value={other.text} onChange={other.setText} />
        </Field>
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending || (!salaryEmpty && salary.cents === null) || (!otherEmpty && other.cents === null)}>
            Salvar
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
