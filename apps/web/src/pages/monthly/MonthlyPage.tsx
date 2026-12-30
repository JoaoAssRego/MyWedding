import { ChevronLeft, ChevronRight, CircleAlert, FileSpreadsheet, Landmark, Plus, Receipt, ReceiptText } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { MonthlyOutlookChart } from "@/components/MonthlyOutlookChart";
import { PaymentDialog } from "@/components/PaymentDialog";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, EmptyState, PageHeader, QueryState, Stat } from "@/components/ui/layout";
import { ActionsButton } from "@/components/ui/popover-actions";
import { byDay, monthEntries, sumEntries, type ScopeFilter } from "@/lib/calendar";
import { cn } from "@/lib/cn";
import { addMonths, formatDate, formatLongMonth, isCalendarDay, monthKey, todayISO } from "@/lib/dates";
import { useApiQuery, useCurrentSession } from "@/lib/hooks";
import { formatCents, percentOf } from "@/lib/money";
import type { Account, Bill, Member, MonthlyReport } from "@/lib/types";
import { BillDialog, RegisteredBills } from "./bills";
import { Categories } from "./Categories";
import { DayPanel } from "./DayPanel";
import { IncomeDialog, incomeSources } from "./income";
import { Legend } from "./marks";
import { MonthCalendar } from "./MonthCalendar";
import { StatementsDialog } from "./StatementsDialog";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const FILTERS: { value: ScopeFilter; label: string }[] = [
  { value: "all", label: "Tudo" },
  { value: "wedding", label: "Casamento" },
  { value: "home", label: "Casa" },
];

/**
 * `onEditIncome` is null for a member, who only sees the total, and while the
 * owner's list of people is still loading.
 */
function Summary({
  report,
  filter,
  isOwner,
  sources,
  onEditIncome,
}: {
  report: MonthlyReport;
  filter: ScopeFilter;
  isOwner: boolean;
  sources: string[];
  onEditIncome: (() => void) | null;
}) {
  const { income_cents: income, today } = report;
  const { paid, open } = sumEntries(monthEntries(report, filter), today);
  const leftover = report.totals.leftover_cents;
  const what = { all: "", wedding: " do casamento", home: " da casa" }[filter];
  return (
    <Card className={leftover !== null && leftover < 0 ? "border-danger/40" : undefined}>
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 px-5 py-5 lg:grid-cols-4">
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
        <Stat label={`Já pago${what}`} value={formatCents(paid)} hint={`${Math.round(percentOf(paid, paid + open))}% de ${formatCents(paid + open)}`} />
        <Stat label={`Falta pagar${what}`} value={formatCents(open)} hint="Vence ou venceu neste mês" />
        <Stat
          label="Sobra prevista"
          value={leftover === null ? <span className="text-ink-soft">—</span> : formatCents(leftover)}
          tone={leftover === null ? undefined : leftover < 0 ? "danger" : "positive"}
          hint={
            leftover === null
              ? "Informem a renda para ver quanto sobra"
              : leftover < 0
                ? "O gasto passa da renda: o que faltar sai do que está guardado"
                : "Depois de casa e casamento"
          }
        />
      </div>
    </Card>
  );
}

function Notice({ tone, icon, children }: { tone: "danger" | "warning"; icon: ReactNode; children: ReactNode }) {
  return (
    <div
      className={cn(
        "flex flex-[1_1_22rem] items-start gap-2.5 rounded-lg px-4 py-2.5 text-sm",
        tone === "danger" ? "bg-danger-soft [&>svg]:text-danger" : "bg-warning-soft [&>svg]:text-warning",
        "[&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0",
      )}
    >
      {icon}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

const LATE_DAYS = 3;

/** What asks for attention, in any month, each with a shortcut to its day. */
function Notices({ report, onDay }: { report: MonthlyReport; onDay: (day: string) => void }) {
  const { overdue, pending_lines: lines } = report;
  const hidden = overdue.slice(LATE_DAYS);
  if (overdue.length === 0 && lines.count === 0) return null;
  return (
    <div className="flex flex-wrap gap-3">
      {overdue.length > 0 && (
        <Notice tone="danger" icon={<CircleAlert />}>
          <p className="font-medium text-danger">Em atraso</p>
          <ul>
            {overdue.slice(0, LATE_DAYS).map((late) => (
              <li key={late.due_on}>
                {late.names.join(", ")}, {formatCents(late.cents)}, venceu em {formatDate(late.due_on)}.{" "}
                <button type="button" className="font-medium text-accent hover:underline" onClick={() => onDay(late.due_on)}>
                  Ver no dia
                </button>
              </li>
            ))}
          </ul>
          {hidden.length > 0 && (
            <p>
              Mais {hidden.length === 1 ? "1 dia" : `${hidden.length} dias`} com atraso, {formatCents(hidden.reduce((sum, late) => sum + late.cents, 0))}.{" "}
              <button type="button" className="font-medium text-accent hover:underline" onClick={() => onDay(hidden[0]!.due_on)}>
                Ver o próximo
              </button>
            </p>
          )}
        </Notice>
      )}
      {lines.count > 0 && lines.first_on && (
        <Notice tone="warning" icon={<Landmark />}>
          <p className="font-medium text-warning">Extrato</p>
          <p>
            {lines.count === 1 ? "1 linha do banco a conciliar" : `${lines.count} linhas do banco a conciliar`}.{" "}
            <button type="button" className="font-medium text-accent hover:underline" onClick={() => onDay(lines.first_on!)}>
              {lines.count === 1 ? "Ver no dia" : "Ver a primeira"}
            </button>
          </p>
        </Notice>
      )}
    </div>
  );
}

type OpenDialog = { mode: "bill"; record?: Bill; day: string } | { mode: "payment"; day: string } | { mode: "income" } | { mode: "statements" };

/**
 * One place for the money: the month as a calendar, with what was paid on the
 * day it was paid and what is open on the day it falls due. The month and the
 * day live in the URL, so Back, reload and a bookmark land in the same place.
 */
export function MonthlyPage() {
  const session = useCurrentSession();
  const [params, setParams] = useSearchParams();
  const today = todayISO();
  const thisMonth = monthKey(today);
  const requestedDay = params.get("dia") ?? "";
  const requestedMonth = params.get("mes") ?? "";
  const month = isCalendarDay(requestedDay) ? monthKey(requestedDay) : MONTH.test(requestedMonth) ? requestedMonth : thisMonth;
  const day = isCalendarDay(requestedDay) ? requestedDay : month === thisMonth ? today : `${month}-01`;

  const [filter, setFilter] = useState<ScopeFilter>("all");
  const [dialog, setDialog] = useState<OpenDialog | null>(params.get("abrir") === "extratos" ? { mode: "statements" } : null);
  // Old links to a payment form arrive here with the installment to pay.
  const paying = Number(params.get("pagar")) || null;

  const report = useApiQuery<MonthlyReport>(["monthly"], "/reports/monthly", { month }, { keepPrevious: true });
  const bills = useApiQuery<Bill[]>(["bills"], "/bills");
  const accounts = useApiQuery<Account[]>(["accounts"], "/accounts");

  const isOwner = session.role === "owner";
  // The salaries are only sent to the owners; a member sees the total alone.
  const members = useApiQuery<Member[]>(["members"], "/members", undefined, { enabled: isOwner });
  const owners = (members.data ?? []).filter((member) => member.role === "owner");
  const self = owners.find((member) => member.user.id === session.user.id);
  const otherIncome = session.wedding?.other_income_cents ?? null;

  // Another month is a step in the history; another day of the same month is not.
  const setMonth = (next: string) => setParams(next === thisMonth ? {} : { mes: next });
  const setDay = (next: string) => setParams({ dia: next }, { replace: monthKey(next) === month });
  function openDay(next: string) {
    setFilter("all");
    setDialog(null);
    setDay(next);
  }

  function closeDialog() {
    setDialog(null);
    if (params.has("abrir") || params.has("pagar")) {
      const next = new URLSearchParams(params);
      next.delete("abrir");
      next.delete("pagar");
      setParams(next, { replace: true });
    }
  }

  // Money leaves today at the latest: a day to come is no date for a payment.
  const paymentDay = day > today ? today : day;
  const addPayment = () => setDialog({ mode: "payment", day: paymentDay });
  const addBill = () => setDialog({ mode: "bill", day });

  return (
    <>
      <PageHeader
        title="Controle mensal"
        description="O que já saiu e o que há para pagar, da casa e do casamento, cada coisa no seu dia."
        actions={
          <>
            <div role="group" aria-label="O que mostrar" className="flex gap-0.5 rounded-lg border border-line-strong bg-surface p-0.5">
              {FILTERS.map((option) => (
                <Button
                  key={option.value}
                  size="sm"
                  variant={filter === option.value ? "primary" : "ghost"}
                  aria-pressed={filter === option.value}
                  onClick={() => setFilter(option.value)}
                >
                  {option.label}
                </Button>
              ))}
            </div>
            <ActionsButton
              label="Adicionar"
              icon={Plus}
              actions={[
                { label: "Registrar pagamento", hint: "De uma parcela ou um gasto avulso do casamento", icon: Receipt, onSelect: addPayment },
                { label: "Nova despesa", hint: "Uma conta da casa: aluguel, luz, cartão", icon: ReceiptText, onSelect: addBill },
                {
                  label: "Extratos do banco",
                  hint: "Importar um arquivo ou ver os importados",
                  icon: FileSpreadsheet,
                  onSelect: () => setDialog({ mode: "statements" }),
                },
              ]}
            />
          </>
        }
      />

      <QueryState query={report}>
        {(data) => {
          // While another month loads the one on screen stays, dimmed, under its own name.
          const shown = monthKey(data.month);
          const days = byDay(monthEntries(data, filter));
          const shownDay = monthKey(day) === shown ? day : `${shown}-01`;
          return (
            <div className={cn("space-y-5 transition-opacity", report.isPlaceholderData && "opacity-60")}>
              <Summary
                report={data}
                filter={filter}
                isOwner={isOwner}
                sources={incomeSources(owners, otherIncome)}
                onEditIncome={self ? () => setDialog({ mode: "income" }) : null}
              />
              <Notices report={data} onDay={openDay} />

              <div className="@container">
                <div className="grid items-start gap-5 @4xl:grid-cols-[minmax(0,1fr)_20rem] @6xl:grid-cols-[minmax(0,1fr)_23rem]">
                  <section aria-label="Calendário" className="min-w-0 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-2xl first-letter:uppercase" aria-live="polite">
                        {formatLongMonth(data.month)}
                      </h2>
                      <div className="flex items-center gap-1.5">
                        <Button variant="secondary" size="icon" aria-label="Mês anterior" onClick={() => setMonth(addMonths(month, -1))}>
                          <ChevronLeft />
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => setMonth(thisMonth)}>
                          Hoje
                        </Button>
                        <Button variant="secondary" size="icon" aria-label="Próximo mês" onClick={() => setMonth(addMonths(month, 1))}>
                          <ChevronRight />
                        </Button>
                      </div>
                    </div>
                    <MonthCalendar month={shown} days={days} today={data.today} selected={shownDay} onSelect={setDay} />
                    <Legend />
                  </section>
                  <DayPanel
                    day={shownDay}
                    today={data.today}
                    entries={days.get(shownDay) ?? []}
                    accounts={accounts.data ?? []}
                    onAddPayment={addPayment}
                    onAddBill={addBill}
                  />
                </div>
              </div>

              {bills.data?.length === 0 && (
                <Card>
                  <EmptyState
                    icon={ReceiptText}
                    title="Falta a parte da casa"
                    description="Cadastrem o aluguel, as contas, a fatura do cartão, as assinaturas: tudo o que sai todo mês. Cada uma aparece no calendário no dia em que vence."
                    action={
                      <Button onClick={addBill}>
                        <Plus /> Cadastrar uma despesa
                      </Button>
                    }
                  />
                </Card>
              )}

              <Card>
                <CardHeader title="Próximos doze meses" description="O que sai em cada mês, a partir do atual. Cliquem em um mês para abri-lo no calendário." />
                <div className="px-5 py-5">
                  <MonthlyOutlookChart
                    months={data.outlook}
                    income={data.income_cents}
                    selected={data.month}
                    onSelect={(iso) => setMonth(monthKey(iso))}
                  />
                </div>
              </Card>
              <Categories report={data} />
              <RegisteredBills bills={bills.data ?? []} onEdit={(record) => setDialog({ mode: "bill", record, day })} />
            </div>
          );
        }}
      </QueryState>

      {dialog?.mode === "bill" && <BillDialog record={dialog.record} day={dialog.day} onClose={closeDialog} />}
      {dialog?.mode === "payment" && <PaymentDialog day={dialog.day} onClose={closeDialog} />}
      {dialog === null && paying && <PaymentDialog preselectedId={paying} onClose={closeDialog} />}
      {dialog?.mode === "statements" && <StatementsDialog onDay={openDay} onClose={closeDialog} />}
      {dialog?.mode === "income" && self && (
        <IncomeDialog self={self} others={owners.filter((member) => member.id !== self.id)} otherIncome={otherIncome} onClose={closeDialog} />
      )}
    </>
  );
}
