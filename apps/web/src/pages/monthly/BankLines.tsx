import { ArrowLeftRight, EyeOff, Link2, Receipt, ReceiptText, Undo2 } from "lucide-react";
import { useState } from "react";
import { Money } from "@/components/domain";
import { CreateEntryDialog, CreatePaymentDialog, PayBillFromLineDialog } from "@/components/StatementLineDialogs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/layout";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/dates";
import { useApiMutation, useApiQuery } from "@/lib/hooks";
import { ENTRY_KINDS } from "@/lib/labels";
import type { Account, StatementLine } from "@/lib/types";

type MatchTarget = { payment_id: number } | { account_entry_id: number };

function Suggestion({ label, busy, onMatch }: { label: string; busy: boolean; onMatch: () => void }) {
  return (
    <li className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface px-3 py-2">
      <span className="min-w-0 text-[13px] break-words">{label}</span>
      <Button variant="secondary" size="sm" disabled={busy} onClick={onMatch}>
        <Link2 /> Conciliar
      </Button>
    </li>
  );
}

/**
 * What the bank says happened on the day. Each pending line asks for a
 * decision: tie it to a record that exists, write down the one that was
 * missing, or ignore it. The ones already decided stay at hand, to undo.
 *
 * `pending` comes with the month; the suggestions are asked for one day at a
 * time, because finding them costs two queries per line.
 */
export function BankLines({ day, pending, accounts }: { day: string; pending: StatementLine[]; accounts: Account[] }) {
  const toast = useToast();
  const [creatingEntry, setCreatingEntry] = useState<StatementLine | null>(null);
  const [creatingPayment, setCreatingPayment] = useState<StatementLine | null>(null);
  const [payingBill, setPayingBill] = useState<StatementLine | null>(null);
  const query = useApiQuery<StatementLine[]>(["statement_lines"], "/statement_lines", { posted_on: day, per: 200 });

  const match = useApiMutation(
    ({ line, target }: { line: StatementLine; target: MatchTarget }) => api.post<StatementLine>(`/statement_lines/${line.id}/match`, target),
    { success: "Linha conciliada." },
  );
  const ignore = useApiMutation((line: StatementLine) => api.post<StatementLine>(`/statement_lines/${line.id}/ignore`), {
    success: "Linha ignorada.",
  });
  const unmatch = useApiMutation((line: StatementLine) => api.post<StatementLine>(`/statement_lines/${line.id}/unmatch`), {
    onSuccess: (_result, line) =>
      toast.success(
        line.state === "ignored"
          ? "A linha voltou para as pendentes."
          : "Conciliação desfeita. O registro continua no sistema, só não está mais ligado ao extrato.",
      ),
  });
  const busy = match.isPending || ignore.isPending || unmatch.isPending;

  const open = query.data?.filter((line) => line.state === "pending") ?? pending;
  const settled = query.data?.filter((line) => line.state !== "pending") ?? [];
  const accountName = (line: StatementLine) => accounts.find((account) => account.id === line.account_id)?.name ?? "do extrato";

  if (open.length + settled.length === 0) return null;
  return (
    <div className="border-t border-line bg-paper/60">
      <h3 className="px-5 pt-3 text-sm font-medium text-ink-soft">No extrato do banco</h3>
      <ul>
        {open.map((line) => {
          const payments = line.suggestions?.payments ?? [];
          const entries = line.suggestions?.account_entries ?? [];
          return (
            <li key={line.id} className="space-y-2 px-5 py-3 not-first:border-t not-first:border-line">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{line.description ?? "Sem descrição"}</span>
                <Money cents={line.amount_cents} signed className="font-medium" />
              </div>
              <p className="flex flex-wrap items-center gap-2 text-[13px] text-ink-soft">
                {accountName(line)} <Badge tone="warning">A conciliar</Badge>
              </p>
              {payments.length + entries.length > 0 && (
                <ul className="space-y-1.5" aria-label="Registros de mesmo valor">
                  {payments.map((payment) => (
                    <Suggestion
                      key={`payment-${payment.id}`}
                      busy={busy}
                      onMatch={() => match.mutate({ line, target: { payment_id: payment.id } })}
                      label={["Pagamento", formatDate(payment.paid_on), payment.vendor_name, payment.description].filter(Boolean).join(" · ")}
                    />
                  ))}
                  {entries.map((entry) => (
                    <Suggestion
                      key={`entry-${entry.id}`}
                      busy={busy}
                      onMatch={() => match.mutate({ line, target: { account_entry_id: entry.id } })}
                      label={[ENTRY_KINDS[entry.kind], formatDate(entry.occurred_on), entry.description].filter(Boolean).join(" · ")}
                    />
                  ))}
                </ul>
              )}
              {line.suggestions && payments.length + entries.length === 0 && (
                <p className="text-[13px] text-ink-soft">
                  Nada registrado com este valor nesta conta em até 3 dias desta data. Digam o que foi, ou ignorem a linha.
                </p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {line.amount_cents < 0 && (
                  <>
                    <Button variant="secondary" size="sm" disabled={busy} onClick={() => setPayingBill(line)}>
                      <ReceiptText /> Despesa da casa
                    </Button>
                    <Button variant="secondary" size="sm" disabled={busy} onClick={() => setCreatingPayment(line)}>
                      <Receipt /> Pagamento do casamento
                    </Button>
                  </>
                )}
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => setCreatingEntry(line)}>
                  <ArrowLeftRight /> Outra movimentação
                </Button>
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => ignore.mutate(line)}>
                  <EyeOff /> Ignorar
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {settled.length > 0 && (
        <details className="border-t border-line px-5 py-3 text-[13px]">
          <summary className="cursor-pointer text-ink-soft">
            {settled.length === 1 ? "1 linha já resolvida" : `${settled.length} linhas já resolvidas`}
          </summary>
          <ul className="mt-2 space-y-2">
            {settled.map((line) => (
              <li key={line.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block [overflow-wrap:anywhere]">{line.description ?? "Sem descrição"}</span>
                  <span className="text-ink-soft">
                    <Money cents={line.amount_cents} /> ·{" "}
                    {line.state === "ignored" ? "ignorada" : line.payment_id !== null ? "ligada a um pagamento" : "ligada a uma movimentação"}
                  </span>
                </span>
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => unmatch.mutate(line)}>
                  <Undo2 /> Desfazer
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {creatingEntry && <CreateEntryDialog line={creatingEntry} accountName={accountName(creatingEntry)} onClose={() => setCreatingEntry(null)} />}
      {payingBill && <PayBillFromLineDialog line={payingBill} accountName={accountName(payingBill)} onClose={() => setPayingBill(null)} />}
      {creatingPayment && (
        <CreatePaymentDialog line={creatingPayment} accountName={accountName(creatingPayment)} onClose={() => setCreatingPayment(null)} />
      )}
    </div>
  );
}
