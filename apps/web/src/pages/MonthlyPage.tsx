import { ChevronLeft, ChevronRight, CircleAlert, Pencil, Plus, ReceiptText, Trash2, Undo2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { InstallmentStatusBadge, Money } from "@/components/domain";
import { MonthlyOutlookChart } from "@/components/MonthlyOutlookChart";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, Input, MoneyInput, Select, Textarea, useMoneyField } from "@/components/ui/form";
import { Badge, Card, CardHeader, EmptyState, PageHeader, ProgressBar, QueryState, Stat, Table, Td, Th, Tr, type Tone } from "@/components/ui/layout";
import { api, fieldError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { addMonths, formatDate, formatLongMonth, formatMonth, formatShortDate, monthKey, todayISO } from "@/lib/dates";
import { useApiMutation, useApiQuery, useCurrentSession } from "@/lib/hooks";
import { BILL_CATEGORIES, BILL_RECURRENCES } from "@/lib/labels";
import { formatCents, percentOf } from "@/lib/money";
import type { Account, Bill, BillCategory, BillItem, BillRecurrence, BillStatus, Member, MonthlyReport, Wedding } from "@/lib/types";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const BILLS_COLOR = "var(--color-series-bills)";
const WEDDING_COLOR = "var(--color-series-wedding)";

const STATUS: Record<BillStatus, { label: string; tone: Tone }> = {
  pending: { label: "A vencer", tone: "neutral" },
  overdue: { label: "Atrasada", tone: "danger" },
  paid: { label: "Paga", tone: "positive" },
  skipped: { label: "Não teve", tone: "neutral" },
};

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

function occurrencePath(item: BillItem): string {
  return `/bills/${item.bill_id}/occurrences/${monthKey(item.month)}`;
}

// --- the bill itself (the rule) -------------------------------------------------------

function BillDialog({ record, month, onClose }: { record?: Bill; month: string; onClose: () => void }) {
  const today = todayISO();
  const [description, setDescription] = useState(record?.description ?? "");
  const [category, setCategory] = useState<BillCategory>(record?.category ?? "housing");
  const amount = useMoneyField(record?.amount_cents);
  const [recurrence, setRecurrence] = useState<BillRecurrence>(record?.recurrence ?? "monthly");
  // A new bill starts in the month on screen: today when that is the current one.
  const [firstDueOn, setFirstDueOn] = useState(record?.first_due_on ?? (monthKey(today) === month ? today : `${month}-01`));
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

function PayDialog({ item, accounts, onClose }: { item: BillItem; accounts: Account[]; onClose: () => void }) {
  const today = todayISO();
  const amount = useMoneyField(item.amount_cents);
  const [paidOn, setPaidOn] = useState(today);
  const [accountId, setAccountId] = useState("");
  const account = accounts.find((candidate) => String(candidate.id) === accountId);

  const save = useApiMutation(
    () => api.put(occurrencePath(item), { amount_cents: amount.cents, paid_on: paidOn, account_id: account?.id ?? null }),
    { toastError: false, success: "Despesa marcada como paga.", onSuccess: onClose },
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

function AdjustDialog({ item, onClose }: { item: BillItem; onClose: () => void }) {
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

/** "Ana Souza" -> "Ana": enough to tell the two of them apart on a small card. */
function firstName(member: Member): string {
  return member.user.name.trim().split(/\s+/)[0] ?? member.user.name;
}

/** "Ana R$ 8.200,00 · Bruno R$ 6.900,00 · outras R$ 700,00": where the income comes from. */
function incomeSources(owners: Member[], otherIncome: number | null): string[] {
  const salaries = owners
    .filter((member) => member.monthly_salary_cents != null)
    .map((member) => `${firstName(member)} ${formatCents(member.monthly_salary_cents ?? 0)}`);
  return otherIncome === null ? salaries : [...salaries, `outras ${formatCents(otherIncome)}`];
}

/**
 * Each one in the couple says their own salary; the other income belongs to
 * the wedding. The salary of the other one shows, but only they change it.
 */
function IncomeDialog({ self, others, otherIncome, onClose }: { self: Member; others: Member[]; otherIncome: number | null; onClose: () => void }) {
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

// --- sections ---------------------------------------------------------------------------------

/**
 * `onEditIncome` is null for a member, who only sees the total, and while the
 * owner's list of people is still loading.
 */
function Summary({
  report,
  isOwner,
  sources,
  onEditIncome,
}: {
  report: MonthlyReport;
  isOwner: boolean;
  sources: string[];
  onEditIncome: (() => void) | null;
}) {
  const { totals, income_cents: income } = report;
  const leftover = totals.leftover_cents;
  return (
    <Card className={leftover !== null && leftover < 0 ? "border-danger/40" : undefined}>
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 px-5 py-5 lg:grid-cols-5">
        <Stat
          label="Renda do mês"
          value={income === null ? <span className="text-ink-soft">Não informada</span> : formatCents(income)}
          hint={
            !isOwner ? (
              "Quem administra o casamento informa a renda."
            ) : onEditIncome ? (
              <>
                {sources.length > 0 && <span className="block">{sources.join(" · ")}</span>}
                <button type="button" className="text-accent hover:underline" onClick={onEditIncome}>
                  {income === null ? "Informar a renda" : "Alterar"}
                </button>
              </>
            ) : undefined
          }
        />
        <Stat
          label="Gasto esperado"
          value={formatCents(totals.expected_cents)}
          hint={`${formatCents(totals.bills_cents)} de despesas + ${formatCents(totals.wedding_cents)} do casamento`}
        />
        <Stat label="Já pago" value={formatCents(totals.paid_cents)} hint={`${Math.round(percentOf(totals.paid_cents, totals.expected_cents))}% do esperado`} />
        <Stat label="Falta pagar" value={formatCents(totals.remaining_cents)} />
        <Stat
          label="Sobra prevista"
          value={leftover === null ? <span className="text-ink-soft">—</span> : formatCents(leftover)}
          tone={leftover === null ? undefined : leftover < 0 ? "danger" : "positive"}
          hint="Renda menos o gasto esperado"
          className="col-span-2 lg:col-span-1"
        />
      </div>
      <div className="border-t border-line px-5 py-4">
        <ProgressBar percent={percentOf(totals.paid_cents, totals.expected_cents)} tone="positive" />
        <p className="mt-2.5 text-sm text-ink-soft">
          {leftover === null ? (
            "Sem a renda do mês, dá para ver quanto sai, mas não quanto sobra."
          ) : leftover < 0 ? (
            <>
              O gasto esperado passa da renda em <Money cents={-leftover} className="font-medium text-danger" />. O que faltar sai do que
              está guardado.
            </>
          ) : (
            <>
              Pagando tudo o que está previsto, sobram <Money cents={leftover} className="font-medium text-ink" /> da renda neste mês.
            </>
          )}
        </p>
      </div>
    </Card>
  );
}

function OverdueBanner({ overdue, onMonth }: { overdue: MonthlyReport["overdue"]; onMonth: (month: string) => void }) {
  if (overdue.bills.length === 0 && overdue.installments.count === 0) return null;
  return (
    <Card className="border-danger/40">
      <div className="flex items-start gap-3 px-5 py-4">
        <CircleAlert className="mt-0.5 size-5 shrink-0 text-danger" />
        <div className="min-w-0 text-sm">
          <p className="font-medium">Ficou em aberto de meses anteriores</p>
          {overdue.bills.length > 0 && (
            <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-ink-soft">
              {overdue.bills.map((row) => (
                <li key={row.month}>
                  <button type="button" className="text-accent hover:underline" onClick={() => onMonth(monthKey(row.month))}>
                    {formatLongMonth(row.month)}
                  </button>
                  : {row.count} {row.count === 1 ? "despesa" : "despesas"}, {formatCents(row.cents)}
                </li>
              ))}
            </ul>
          )}
          {overdue.installments.count > 0 && (
            <p className="mt-1.5 text-ink-soft">
              {overdue.installments.count} {overdue.installments.count === 1 ? "parcela do casamento atrasada" : "parcelas do casamento atrasadas"},{" "}
              {formatCents(overdue.installments.cents)}.{" "}
              <Link to="/parcelas" className="text-accent hover:underline">
                Ver parcelas
              </Link>
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}

type ItemAction = { item: BillItem; mode: "pay" | "adjust" | "undo" };

function MonthBills({ report, accounts, onCreate }: { report: MonthlyReport; accounts: Account[]; onCreate: () => void }) {
  const [action, setAction] = useState<ItemAction | null>(null);
  const close = () => setAction(null);

  const undo = useApiMutation((item: BillItem) => api.delete(occurrencePath(item)), { success: "Pagamento desfeito.", onSuccess: close });

  return (
    <Card>
      <CardHeader
        title="Despesas do mês"
        description="As contas de fora do casamento que vencem neste mês. Marquem cada uma conforme forem pagando."
        actions={
          <Button size="sm" onClick={onCreate}>
            <Plus /> Despesa
          </Button>
        }
      />
      {report.bills.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="Nenhuma despesa neste mês"
          description="Cadastrem o aluguel, as contas da casa, a fatura do cartão, as assinaturas: tudo o que sai todo mês. O gasto esperado de cada mês nasce daí."
          action={
            <Button onClick={onCreate}>
              <Plus /> Cadastrar uma despesa
            </Button>
          }
        />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th className="hidden sm:table-cell">Vencimento</Th>
              <Th className="pr-2 sm:pr-4">Despesa</Th>
              <Th className="hidden sm:table-cell">Situação</Th>
              <Th numeric className="px-2 sm:px-4">
                Valor
              </Th>
              <Th className="pl-0 sm:pl-4">
                <span className="sr-only">Ações</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {report.bills.map((item) => {
              const open = item.status === "pending" || item.status === "overdue";
              return (
                <Tr key={item.bill_id}>
                  <Td className="hidden whitespace-nowrap sm:table-cell">{formatShortDate(item.due_on, report.today)}</Td>
                  {/* Tighter on a phone, so the amount and the buttons fit without scrolling sideways. */}
                  <Td className="pr-2 sm:pr-4">
                    <span className={cn("font-medium", item.status === "skipped" && "text-ink-soft line-through")}>{item.description}</span>
                    {/* A phone has room for three columns: the due date and the status come down to this line. */}
                    <span className={cn("block text-xs sm:hidden", item.status === "overdue" ? "text-danger" : "text-ink-soft")}>
                      {formatShortDate(item.due_on, report.today)} · {STATUS[item.status].label}
                    </span>
                    <span className="block text-xs text-ink-soft">
                      {BILL_CATEGORIES[item.category]}
                      {item.paid_on && <> · paga em {formatShortDate(item.paid_on, report.today)}</>}
                      {item.account_name && <> · {item.account_name}</>}
                    </span>
                  </Td>
                  <Td className="hidden sm:table-cell">
                    <Badge tone={STATUS[item.status].tone}>{STATUS[item.status].label}</Badge>
                  </Td>
                  <Td numeric className="px-2 font-medium sm:px-4">
                    {formatCents(item.amount_cents)}
                    {item.amount_cents !== item.expected_cents && (
                      <span className="block text-xs font-normal whitespace-normal text-ink-soft">
                        de costume <span className="whitespace-nowrap">{formatCents(item.expected_cents)}</span>
                      </span>
                    )}
                  </Td>
                  <Td className="pl-0 sm:pl-4">
                    <div className="flex items-center justify-end gap-1">
                      {open && (
                        <Button size="sm" variant="secondary" onClick={() => setAction({ item, mode: "pay" })}>
                          Pagar
                        </Button>
                      )}
                      {item.status === "paid" ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Desfazer o pagamento de ${item.description}`}
                          title="Desfazer o pagamento"
                          onClick={() => setAction({ item, mode: "undo" })}
                        >
                          <Undo2 />
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Ajustar o valor de ${item.description} neste mês`}
                          title="Ajustar o valor deste mês"
                          onClick={() => setAction({ item, mode: "adjust" })}
                        >
                          <Pencil />
                        </Button>
                      )}
                    </div>
                  </Td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      )}

      {action?.mode === "pay" && <PayDialog item={action.item} accounts={accounts} onClose={close} />}
      {action?.mode === "adjust" && <AdjustDialog item={action.item} onClose={close} />}
      <ConfirmDialog
        open={action?.mode === "undo"}
        onOpenChange={close}
        title={`Desfazer o pagamento de ${action?.item.description ?? "despesa"}?`}
        confirmLabel="Desfazer"
        description={
          action && (
            <>
              A despesa volta a ficar em aberto neste mês, com o valor de costume ({formatCents(action.item.expected_cents)}).
              {action.item.account_name && ` A retirada lançada em ${action.item.account_name} é excluída junto.`}
            </>
          )
        }
        pending={undo.isPending}
        onConfirm={() => action && undo.mutate(action.item)}
      />
    </Card>
  );
}

function MonthInstallments({ report }: { report: MonthlyReport }) {
  return (
    <Card>
      <CardHeader
        title="Parcelas do casamento neste mês"
        description="Vêm dos contratos. O pagamento delas é registrado em Parcelas."
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link to="/parcelas">Todas as parcelas</Link>
          </Button>
        }
      />
      {report.installments.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-ink-soft">Nenhuma parcela do casamento vence neste mês.</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Vencimento</Th>
              <Th>Parcela</Th>
              <Th className="hidden sm:table-cell">Situação</Th>
              <Th numeric>Valor</Th>
            </tr>
          </thead>
          <tbody>
            {report.installments.map((installment) => (
              <Tr key={installment.id}>
                <Td className="whitespace-nowrap">{formatShortDate(installment.due_on, report.today)}</Td>
                <Td>
                  <Link to={`/contratos/${installment.contract_id}`} className="font-medium hover:text-accent hover:underline">
                    {installment.contract?.vendor_name}
                  </Link>
                  <span className="block text-xs text-ink-soft">
                    {installment.contract?.description} · parcela {installment.number}
                  </span>
                </Td>
                <Td className="hidden sm:table-cell">
                  <InstallmentStatusBadge status={installment.status} />
                </Td>
                <Td numeric className="font-medium">
                  {formatCents(installment.amount_cents)}
                  {installment.paid_cents > 0 && installment.remaining_cents > 0 && (
                    <span className="block text-xs font-normal text-ink-soft">falta {formatCents(installment.remaining_cents)}</span>
                  )}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

/** Where the month goes: each category's share of what is expected to leave. */
function Categories({ report }: { report: MonthlyReport }) {
  const total = report.totals.expected_cents;
  return (
    <Card>
      <CardHeader title="Para onde vai o mês" description="A parte de cada categoria no gasto esperado. O casamento é uma delas." />
      {report.categories.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-ink-soft">Nada previsto para este mês.</p>
      ) : (
        <ul className="space-y-4 px-5 py-5">
          {report.categories.map((row) => {
            const wedding = row.category === "wedding";
            const share = percentOf(row.expected_cents, total);
            return (
              <li key={row.category}>
                <div className="flex items-baseline justify-between gap-4 text-sm">
                  <span className="font-medium">{row.category === "wedding" ? "Casamento" : BILL_CATEGORIES[row.category]}</span>
                  <span className="tabular whitespace-nowrap">
                    {formatCents(row.expected_cents)} <span className="text-muted">· {Math.round(share)}%</span>
                  </span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-sunken" aria-hidden="true">
                  <div className="h-full rounded-full" style={{ width: `${share}%`, background: wedding ? WEDDING_COLOR : BILLS_COLOR }} />
                </div>
                <p className="mt-1 text-xs text-ink-soft">
                  {row.paid_cents >= row.expected_cents ? "tudo pago" : `${formatCents(row.paid_cents)} já pago`}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/** Every bill on file, whatever month is on screen: this is where a rule is changed. */
function RegisteredBills({ bills, onEdit }: { bills: Bill[]; onEdit: (bill: Bill) => void }) {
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

// --- page -----------------------------------------------------------------------------------

export function MonthlyPage() {
  const session = useCurrentSession();
  const [params, setParams] = useSearchParams();
  const thisMonth = monthKey(todayISO());
  const requested = params.get("mes");
  const month = requested !== null && MONTH.test(requested) ? requested : thisMonth;
  const setMonth = (next: string) => setParams(next === thisMonth ? {} : { mes: next });

  const report = useApiQuery<MonthlyReport>(["monthly"], "/reports/monthly", { month }, { keepPrevious: true });
  const bills = useApiQuery<Bill[]>(["bills"], "/bills");
  const accounts = useApiQuery<Account[]>(["accounts"], "/accounts");

  const isOwner = session.role === "owner";
  // The salaries are only sent to the owners; a member sees the total alone.
  const members = useApiQuery<Member[]>(["members"], "/members", undefined, { enabled: isOwner });
  const owners = (members.data ?? []).filter((member) => member.role === "owner");
  const self = owners.find((member) => member.user.id === session.user.id);
  const otherIncome = session.wedding?.other_income_cents ?? null;

  const [billDialog, setBillDialog] = useState<{ record?: Bill } | null>(null);
  const [editingIncome, setEditingIncome] = useState(false);

  return (
    <>
      <PageHeader
        title="Controle mensal"
        description="O que vocês esperam gastar em cada mês, somando as despesas de casa e as parcelas do casamento, contra a renda."
        actions={
          <Button onClick={() => setBillDialog({})}>
            <Plus /> Nova despesa
          </Button>
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="icon" aria-label="Mês anterior" onClick={() => setMonth(addMonths(month, -1))}>
          <ChevronLeft />
        </Button>
        <h2 className="min-w-48 text-center text-xl first-letter:uppercase" aria-live="polite">
          {formatLongMonth(`${month}-01`)}
        </h2>
        <Button variant="secondary" size="icon" aria-label="Próximo mês" onClick={() => setMonth(addMonths(month, 1))}>
          <ChevronRight />
        </Button>
        {month !== thisMonth && (
          <Button variant="ghost" size="sm" onClick={() => setMonth(thisMonth)}>
            Voltar para o mês atual
          </Button>
        )}
      </div>

      <QueryState query={report}>
        {(data) => (
          // While another month loads, the one on screen stays, dimmed.
          <div className={cn("space-y-6 transition-opacity", report.isPlaceholderData && "opacity-60")}>
            <OverdueBanner overdue={data.overdue} onMonth={setMonth} />
            <Summary
              report={data}
              isOwner={isOwner}
              sources={incomeSources(owners, otherIncome)}
              onEditIncome={self ? () => setEditingIncome(true) : null}
            />
            <Card>
              <CardHeader
                title="Próximos doze meses"
                description="O gasto esperado de cada mês, a partir do atual. Cliquem em um mês para abri-lo."
              />
              <div className="px-5 py-5">
                <MonthlyOutlookChart months={data.outlook} income={data.income_cents} selected={data.month} onSelect={(iso) => setMonth(monthKey(iso))} />
              </div>
            </Card>
            <MonthBills report={data} accounts={accounts.data ?? []} onCreate={() => setBillDialog({})} />
            <MonthInstallments report={data} />
            <Categories report={data} />
            <RegisteredBills bills={bills.data ?? []} onEdit={(record) => setBillDialog({ record })} />
            {editingIncome && self && (
              <IncomeDialog
                self={self}
                others={owners.filter((member) => member.id !== self.id)}
                otherIncome={otherIncome}
                onClose={() => setEditingIncome(false)}
              />
            )}
          </div>
        )}
      </QueryState>

      {billDialog && <BillDialog record={billDialog.record} month={month} onClose={() => setBillDialog(null)} />}
    </>
  );
}
