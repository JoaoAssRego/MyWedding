import { CalendarDays, Paperclip, Pencil, Plus, Trash2, Undo2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Attachments } from "@/components/Attachments";
import { DueDateDialog } from "@/components/DueDateDialog";
import { Money } from "@/components/domain";
import { PaymentDialog } from "@/components/PaymentDialog";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Modal } from "@/components/ui/dialog";
import { Badge, Card } from "@/components/ui/layout";
import { api } from "@/lib/api";
import { entryState, type Entry } from "@/lib/calendar";
import { cn } from "@/lib/cn";
import { formatDate, formatDayTitle } from "@/lib/dates";
import { useApiMutation } from "@/lib/hooks";
import { PAYMENT_METHODS } from "@/lib/labels";
import { formatCents } from "@/lib/money";
import type { Account, BillItem, Installment, Payment } from "@/lib/types";
import { AdjustBillDialog, occurrencePath, PayBillDialog } from "./bills";
import { BankLines } from "./BankLines";
import { Mark, StateBadge } from "./marks";
import { daySummary } from "./MonthCalendar";

type OpenDialog =
  | { mode: "pay-bill" | "adjust-bill" | "undo-bill"; bill: BillItem }
  | { mode: "pay-installment" | "move-installment"; installment: Installment }
  | { mode: "edit-payment" | "attachments" | "delete-payment"; payment: Payment };

/** What is worth saying under the name: where it comes from, and what the day alone does not tell. */
function Detail({ entry }: { entry: Entry }) {
  if (entry.kind === "bill") {
    const { bill } = entry;
    return (
      <>
        Casa · {entry.detail}
        {bill.paid_on && bill.paid_on !== bill.due_on && <> · vencia em {formatDate(bill.due_on)}</>}
        {bill.account_name && <> · {bill.account_name}</>}
        {bill.amount_cents !== bill.expected_cents && <> · de costume {formatCents(bill.expected_cents)}</>}
      </>
    );
  }
  if (entry.kind === "installment") {
    const { installment } = entry;
    return (
      <>
        Casamento ·{" "}
        <Link to={`/contratos/${installment.contract_id}`} className="hover:text-accent hover:underline">
          {entry.detail}
        </Link>
        {installment.paid_cents > 0 && (
          <>
            {" "}
            · já pagos {formatCents(installment.paid_cents)} de {formatCents(installment.amount_cents)}
          </>
        )}
      </>
    );
  }
  if (entry.kind === "payment") {
    return (
      <>
        Casamento · {entry.detail} · {entry.payment.account_name}, {PAYMENT_METHODS[entry.payment.payment_method]}
      </>
    );
  }
  return null;
}

function Row({ entry, today, children }: { entry: Entry; today: string; children: ReactNode }) {
  return (
    <li className="space-y-1.5 border-t border-line px-5 py-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex min-w-0 items-baseline gap-2 font-medium">
          <Mark entry={entry} today={today} />
          <span className={cn("[overflow-wrap:anywhere]", entryState(entry, today) === "skipped" && "text-ink-soft line-through")}>{entry.title}</span>
        </span>
        <Money cents={entry.cents} className="font-medium" />
      </div>
      <p className="text-[13px] text-ink-soft">
        <Detail entry={entry} />
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex flex-wrap gap-1">
          <StateBadge entry={entry} today={today} />
          {entry.kind === "payment" && entry.payment.reconciled && <Badge>Conciliado</Badge>}
        </span>
        <span className="ml-auto flex items-center gap-1">{children}</span>
      </div>
    </li>
  );
}

function IconAction({ label, icon, onClick }: { label: string; icon: ReactNode; onClick: () => void }) {
  return (
    <Button variant="ghost" size="icon" aria-label={label} title={label} onClick={onClick}>
      {icon}
    </Button>
  );
}

function Actions({ entry, today, onOpen }: { entry: Entry; today: string; onOpen: (dialog: OpenDialog) => void }) {
  if (entry.kind === "bill") {
    const { bill } = entry;
    const state = entryState(entry, today);
    if (state === "paid") {
      return <IconAction label={`Desfazer o pagamento de ${entry.title}`} icon={<Undo2 />} onClick={() => onOpen({ mode: "undo-bill", bill })} />;
    }
    return (
      <>
        <IconAction label={`Ajustar o valor de ${entry.title} neste mês`} icon={<Pencil />} onClick={() => onOpen({ mode: "adjust-bill", bill })} />
        {state !== "skipped" && (
          <Button size="sm" variant="secondary" aria-label={`Pagar ${entry.title}`} onClick={() => onOpen({ mode: "pay-bill", bill })}>
            Pagar
          </Button>
        )}
      </>
    );
  }
  if (entry.kind === "installment") {
    const { installment } = entry;
    return (
      <>
        <IconAction
          label={`Mudar o vencimento de ${entry.title}`}
          icon={<CalendarDays />}
          onClick={() => onOpen({ mode: "move-installment", installment })}
        />
        <Button size="sm" variant="secondary" aria-label={`Pagar ${entry.title}`} onClick={() => onOpen({ mode: "pay-installment", installment })}>
          Pagar
        </Button>
      </>
    );
  }
  if (entry.kind === "payment") {
    const { payment } = entry;
    return (
      <>
        <IconAction label={`Anexos do pagamento de ${entry.title}`} icon={<Paperclip />} onClick={() => onOpen({ mode: "attachments", payment })} />
        <IconAction label={`Editar o pagamento de ${entry.title}`} icon={<Pencil />} onClick={() => onOpen({ mode: "edit-payment", payment })} />
        <IconAction label={`Excluir o pagamento de ${entry.title}`} icon={<Trash2 />} onClick={() => onOpen({ mode: "delete-payment", payment })} />
      </>
    );
  }
  return null;
}

/** Everything on the chosen day, with what can be done about each thing. */
export function DayPanel({
  day,
  today,
  entries,
  accounts,
  onAddPayment,
  onAddBill,
}: {
  day: string;
  today: string;
  entries: Entry[];
  accounts: Account[];
  onAddPayment: () => void;
  onAddBill: () => void;
}) {
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const close = () => setDialog(null);

  const undoBill = useApiMutation((bill: BillItem) => api.delete(occurrencePath(bill)), { success: "Pagamento desfeito.", onSuccess: close });
  const removePayment = useApiMutation((payment: Payment) => api.delete(`/payments/${payment.id}`), {
    success: "Pagamento excluído.",
    onSuccess: close,
  });

  const money = entries.filter((entry) => entry.kind !== "line");
  const lines = entries.flatMap((entry) => (entry.kind === "line" ? [entry.line] : []));

  return (
    <Card className="min-w-0">
      <section aria-label="Dia selecionado">
        <div className="px-5 pt-4 pb-3" aria-live="polite">
          <h2 className="text-lg leading-snug first-letter:uppercase">{formatDayTitle(day)}</h2>
          <p className="mt-0.5 text-sm text-ink-soft">{daySummary(entries, today)}</p>
        </div>
        <ul>
          {money.map((entry) => (
            <Row key={entry.key} entry={entry} today={today}>
              <Actions entry={entry} today={today} onOpen={setDialog} />
            </Row>
          ))}
        </ul>
        <BankLines key={day} day={day} pending={lines} accounts={accounts} />
        <div className="flex flex-wrap gap-2 border-t border-line px-5 py-3">
          <Button size="sm" variant="ghost" className="-ml-2 px-2" onClick={onAddPayment}>
            <Plus /> Pagamento
          </Button>
          <Button size="sm" variant="ghost" className="px-2" onClick={onAddBill}>
            <Plus /> Despesa da casa
          </Button>
        </div>
      </section>

      {dialog?.mode === "pay-bill" && <PayBillDialog item={dialog.bill} accounts={accounts} onClose={close} />}
      {dialog?.mode === "adjust-bill" && <AdjustBillDialog item={dialog.bill} onClose={close} />}
      {dialog?.mode === "undo-bill" && (
        <ConfirmDialog
          open
          onOpenChange={close}
          title={`Desfazer o pagamento de ${dialog.bill.description}?`}
          confirmLabel="Desfazer"
          description={
            <>
              A despesa volta a ficar em aberto no dia {formatDate(dialog.bill.due_on)}, com o valor de costume (
              {formatCents(dialog.bill.expected_cents)}).
              {dialog.bill.account_name && ` A retirada lançada em ${dialog.bill.account_name} é excluída junto.`}
            </>
          }
          pending={undoBill.isPending}
          onConfirm={() => undoBill.mutate(dialog.bill)}
        />
      )}
      {dialog?.mode === "pay-installment" && <PaymentDialog preselectedId={dialog.installment.id} onClose={close} />}
      {dialog?.mode === "move-installment" && <DueDateDialog installment={dialog.installment} onClose={close} />}
      {dialog?.mode === "edit-payment" && <PaymentDialog payment={dialog.payment} onClose={close} />}
      {dialog?.mode === "attachments" && (
        <Modal open onOpenChange={close} title="Anexos do pagamento" description="Comprovante, boleto, nota fiscal.">
          <Attachments paymentId={dialog.payment.id} />
        </Modal>
      )}
      {dialog?.mode === "delete-payment" && (
        <ConfirmDialog
          open
          onOpenChange={close}
          title="Excluir este pagamento?"
          description={
            <>
              O pagamento de <strong className="font-medium text-ink">{formatCents(dialog.payment.amount_cents)}</strong> é excluído e as parcelas que ele
              quitava voltam a ficar em aberto.
            </>
          }
          pending={removePayment.isPending}
          onConfirm={() => removePayment.mutate(dialog.payment)}
        />
      )}
    </Card>
  );
}
