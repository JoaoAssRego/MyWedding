import { CircleAlert, CircleCheck, FileSpreadsheet, Landmark, Target, TriangleAlert, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { CashFlowChart } from "@/components/CashFlowChart";
import { Money } from "@/components/domain";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, EmptyState, PageHeader, ProgressBar, QueryState, Stat, Table, Td, Th, Tr } from "@/components/ui/layout";
import { cn } from "@/lib/cn";
import { daysBetween, formatLongDate, formatLongMonth, formatShortDate } from "@/lib/dates";
import { useApiQuery } from "@/lib/hooks";
import { formatPercent } from "@/lib/labels";
import { formatCents, formatWholeReais, percentOf } from "@/lib/money";
import type { BudgetReport, BudgetRow, CashFlow, CashFlowMonth, CdiInfo, Dashboard, Installment } from "@/lib/types";

const CDI_SOURCE: Record<CdiInfo["source"], string> = {
  bcb: "Banco Central",
  manual: "taxa informada nas configurações",
  stale: "Banco Central, desatualizada",
  none: "sem taxa: rendimento pelo CDI contado como zero",
};

/** How many rows the two lists of the dashboard show before pointing to the full page. */
const ALERTS_SHOWN = 5;
const CATEGORIES_SHOWN = 6;

function tightestMonth(months: CashFlowMonth[]): CashFlowMonth | null {
  return months.reduce<CashFlowMonth | null>(
    (lowest, month) => (lowest === null || month.closing_cents < lowest.closing_cents ? month : lowest),
    null,
  );
}

/**
 * The answer the whole product exists for (will the money be there when each
 * bill is due?) and the five figures behind it, in one band. The hairlines are
 * the band's own background showing through 1px gaps, so they stay right
 * whether the two halves sit side by side or wrap.
 */
function Summary({ flow, hasWeddingDate }: { flow: CashFlow; hasWeddingDate: boolean }) {
  const covered = flow.covered;
  const tightest = tightestMonth(flow.months);
  const cell = "flex flex-col justify-center bg-surface px-4 py-4";

  return (
    <Card className={cn("flex flex-wrap gap-px overflow-hidden bg-line", covered ? "border-positive/30" : "border-danger/40")}>
      <div className={cn("flex flex-[1_1_20rem] flex-col justify-center gap-1.5 px-5 py-5", covered ? "bg-positive-soft" : "bg-danger-soft")}>
        <p className={cn("flex items-center gap-2 text-xs font-semibold tracking-wider uppercase", covered ? "text-positive" : "text-danger")}>
          {covered ? <CircleCheck className="size-4.5" /> : <TriangleAlert className="size-4.5" />}
          {covered ? "Caixa coberto" : "Falta caixa"}
        </p>
        <h2 className="text-xl leading-tight text-balance">
          {covered
            ? "O dinheiro cobre todas as parcelas até o casamento"
            : `Vai faltar caixa em ${flow.first_shortfall_month ? formatLongMonth(flow.first_shortfall_month) : "algum mês"}`}
        </h2>
        <p className="text-sm text-ink-soft">
          {covered ? (
            <>
              No mês mais apertado{tightest ? `, ${formatLongMonth(tightest.month)},` : ""} ainda sobram{" "}
              <Money cents={flow.lowest_balance_cents} className="font-semibold text-ink" />.
            </>
          ) : (
            <>
              O saldo projetado chega a <Money cents={flow.lowest_balance_cents} className="font-semibold text-danger" />. Aumentar o aporte
              mensal ou renegociar um vencimento resolve antes de virar atraso.
            </>
          )}
        </p>
      </div>
      {/* Five across when the row has room for them; otherwise two columns, the last figure on a line of its own. */}
      <div className="@container flex flex-[999_1_42rem]">
        <div className="grid flex-1 grid-cols-2 gap-px @2xl:grid-cols-5">
          <Stat className={cell} label="Saldo hoje" value={formatCents(flow.opening_balance_cents)} hint="todas as contas" />
          <Stat className={cell} label="A pagar" value={formatCents(flow.total_due_cents)} hint="até o casamento" />
          <Stat className={cell} label="Aportes" value={formatCents(flow.total_contributions_cents)} hint="previstos até lá" />
          <Stat
            className={cell}
            label="Rendimento"
            value={formatCents(flow.total_yield_cents)}
            hint={`CDI ${formatPercent(flow.cdi.annual_rate_percent)} a.a.`}
          />
          <Stat
            className={cn(cell, "col-span-2 @2xl:col-span-1")}
            label="Sobra no fim"
            value={formatCents(flow.final_balance_cents)}
            hint={hasWeddingDate ? "no dia do casamento" : "no fim da projeção"}
            tone={flow.final_balance_cents < 0 ? "danger" : "positive"}
          />
        </div>
      </div>
    </Card>
  );
}

/**
 * The current month in four figures, as a band like the one above it; the
 * monthly page has the bills behind them.
 */
function ThisMonth({ month }: { month: Dashboard["month"] }) {
  const leftover = month.leftover_cents;
  const cell = "flex flex-col justify-center bg-surface px-4 py-4";

  return (
    <Card className="flex flex-wrap gap-px overflow-hidden bg-line">
      <div className="flex flex-[1_1_20rem] flex-col justify-center gap-1.5 bg-surface px-5 py-5">
        <p className="text-xs font-semibold tracking-wider text-ink-soft uppercase">Este mês</p>
        <h2 className="text-xl leading-tight text-balance">Gastos de {formatLongMonth(month.month)}</h2>
        <p className="text-sm text-ink-soft">
          O que já saiu e o que ainda vence neste mês, da casa e do casamento, contra a renda.{" "}
          <Link to="/mensal" className="whitespace-nowrap text-accent hover:underline">
            Abrir o controle mensal
          </Link>
        </p>
      </div>
      <div className="@container flex flex-[999_1_42rem]">
        <div className="grid flex-1 grid-cols-2 gap-px @2xl:grid-cols-4">
          <Stat
            className={cell}
            label="Gasto esperado"
            value={formatCents(month.expected_cents)}
            hint={`${formatWholeReais(month.bills_cents)} da casa + ${formatWholeReais(month.wedding_cents)} do casamento`}
          />
          <Stat
            className={cell}
            label="Já pago"
            value={formatCents(month.paid_cents)}
            hint={`${Math.round(percentOf(month.paid_cents, month.expected_cents))}% do esperado`}
          />
          <Stat className={cell} label="Falta pagar" value={formatCents(month.remaining_cents)} hint="até o fim do mês" />
          {leftover === null ? (
            <Stat className={cell} label="Sobra da renda" value={<span className="text-ink-soft">—</span>} hint="informem a renda no controle mensal" />
          ) : (
            <Stat
              className={cell}
              label="Sobra da renda"
              value={formatCents(leftover)}
              hint={`renda de ${formatWholeReais(month.income_cents ?? 0)}`}
              tone={leftover < 0 ? "danger" : "positive"}
            />
          )}
        </div>
      </div>
    </Card>
  );
}

/** When an installment is due, said the way it matters: how late, or how soon. */
function dueText(installment: Installment, today: string): { text: string; className: string } {
  const days = daysBetween(today, installment.due_on);
  if (days < -1) return { text: `venceu há ${-days} dias`, className: "font-medium text-danger" };
  if (days === -1) return { text: "venceu ontem", className: "font-medium text-danger" };
  if (days === 0) return { text: "vence hoje", className: "font-medium text-warning" };
  if (days === 1) return { text: "vence amanhã", className: "text-ink-soft" };
  if (days <= 7) return { text: `vence em ${days} dias`, className: "text-ink-soft" };
  return { text: `${formatShortDate(installment.due_on, today)} · em ${days} dias`, className: "text-ink-soft" };
}

function Alerts({ data, className }: { data: Dashboard; className?: string }) {
  const shown = data.alerts.slice(0, ALERTS_SHOWN);
  const hidden = data.alerts.length - shown.length;

  return (
    <Card className={cn("flex min-w-0 flex-col", className)}>
      <CardHeader
        title="Vencimentos"
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link to="/mensal">Ver no calendário</Link>
          </Button>
        }
      />
      {data.overdue_count > 0 && (
        <p className="mx-5 mt-4 flex items-center gap-2 rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger">
          <CircleAlert className="size-4 shrink-0" />
          <span>
            {data.overdue_count} {data.overdue_count === 1 ? "parcela atrasada" : "parcelas atrasadas"} · {formatCents(data.overdue_cents)}
          </span>
        </p>
      )}
      {shown.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-ink-soft">Nada vencendo por agora.</p>
      ) : (
        <Table className="mt-1">
          <thead>
            <tr>
              <Th className="pl-5">Parcela</Th>
              <Th numeric className="pr-5">
                Falta pagar
              </Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((installment) => {
              const due = dueText(installment, data.today);
              return (
                <Tr key={installment.id}>
                  <Td className="pl-5">
                    <Link to={`/contratos/${installment.contract_id}`} className="font-medium hover:text-accent hover:underline">
                      {installment.contract?.vendor_name}
                    </Link>
                    <span className="block text-xs text-ink-soft">
                      {installment.contract?.description} · parcela {installment.number}
                      {installment.status === "partial" && " · paga em parte"}
                    </span>
                  </Td>
                  <Td numeric className="pr-5">
                    <span className="font-medium">{formatCents(installment.remaining_cents)}</span>
                    <span className={cn("block text-xs", due.className)}>{due.text}</span>
                  </Td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      )}
      {hidden > 0 && (
        <p className="mt-auto border-t border-line px-5 py-3 text-sm">
          <Link to="/mensal" className="text-accent hover:underline">
            {hidden === 1 ? "Mais 1 parcela" : `Mais ${hidden} parcelas`} no calendário
          </Link>
        </p>
      )}
    </Card>
  );
}

function BudgetLine({
  label,
  cents,
  percent,
  tone,
  hint,
}: {
  label: string;
  cents: number;
  percent: number;
  tone: "neutral" | "accent" | "positive" | "danger";
  hint: ReactNode;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-sm text-ink-soft">{label}</span>
        <Money cents={cents} className="font-display text-xl" />
      </div>
      <ProgressBar className="mt-1.5 h-2" percent={percent} tone={tone} />
      <p className="mt-1.5 text-xs text-ink-soft">{hint}</p>
    </div>
  );
}

/**
 * Three different numbers: what the couple means to spend, what is already
 * committed and what has left the account. The three bars share one scale (the
 * largest of them), so their lengths can be compared.
 */
function BudgetTotals({ budget }: { budget: BudgetReport }) {
  const { planned_cents: planned, committed_cents: committed, paid_cents: paid, variance_cents: variance } = budget.totals;
  const scale = Math.max(planned, committed);
  const over = variance < 0;

  return (
    <Card>
      <CardHeader title="Orçado × contratado × pago" />
      <div className="space-y-5 px-5 py-5">
        <BudgetLine label="Orçado" cents={planned} percent={percentOf(planned, scale)} tone="neutral" hint="Soma das linhas do orçamento" />
        <BudgetLine
          label="Comprometido"
          cents={committed}
          percent={percentOf(committed, scale)}
          tone={over ? "danger" : "accent"}
          hint={
            planned === 0
              ? "Contratos e gastos avulsos"
              : over
                ? `${formatCents(-variance)} acima do orçado`
                : `${formatCents(variance)} ainda livres · ${Math.round(percentOf(committed, planned))}% do orçado`
          }
        />
        <BudgetLine
          label="Pago"
          cents={paid}
          percent={percentOf(paid, scale)}
          tone="positive"
          hint={`${Math.round(percentOf(paid, committed))}% do comprometido`}
        />
      </div>
    </Card>
  );
}

function categoryFigures(row: BudgetRow): string {
  if (row.planned_cents === 0) return `${formatWholeReais(row.committed_cents)} sem orçamento`;
  if (row.committed_cents === 0) return `nada contratado de ${formatWholeReais(row.planned_cents)}`;
  return `${formatWholeReais(row.committed_cents)} de ${formatWholeReais(row.planned_cents)}`;
}

/** The categories where most of the money is committed, each against its own budget. */
function Categories({ budget }: { budget: BudgetReport }) {
  const rows = budget.categories
    .filter((row) => row.planned_cents > 0 || row.committed_cents > 0)
    .sort((a, b) => b.committed_cents - a.committed_cents || b.planned_cents - a.planned_cents);
  const shown = rows.slice(0, CATEGORIES_SHOWN);
  const hidden = rows.length - shown.length;

  return (
    <Card className="flex flex-col">
      <CardHeader
        title="Por categoria"
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link to="/orcamento">Orçamento</Link>
          </Button>
        }
      />
      {shown.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-ink-soft">Nenhuma categoria com orçamento ou contrato ainda.</p>
      ) : (
        <ul className="space-y-3.5 px-5 py-5">
          {shown.map((row) => {
            const over = row.planned_cents > 0 && row.variance_cents < 0;
            return (
              <li key={row.category_id ?? row.name}>
                {/* In a narrow column the figures drop to a line of their own instead of squeezing the name. */}
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
                  <span className="flex min-w-0 items-baseline gap-2">
                    <span className="font-medium">{row.name}</span>
                    {over && <Badge tone="danger">+{formatWholeReais(-row.variance_cents)}</Badge>}
                  </span>
                  <span className="tabular ml-auto text-ink-soft">{categoryFigures(row)}</span>
                </div>
                <ProgressBar
                  className="mt-1.5"
                  percent={percentOf(row.committed_cents, row.planned_cents)}
                  tone={over ? "danger" : row.planned_cents === 0 ? "neutral" : "accent"}
                />
              </li>
            );
          })}
        </ul>
      )}
      {hidden > 0 && (
        <p className="mt-auto border-t border-line px-5 py-3 text-sm">
          <Link to="/orcamento" className="text-accent hover:underline">
            {hidden === 1 ? "Mais 1 categoria" : `Mais ${hidden} categorias`} no orçamento
          </Link>
        </p>
      )}
    </Card>
  );
}

function SideCards({ data, className }: { data: Dashboard; className?: string }) {
  const { guests } = data;
  return (
    <div className={cn("grid gap-5", className)}>
      <Card className="px-5 py-4">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-2 text-sm font-medium text-ink-soft">
            <Users className="size-4" /> Convidados
          </p>
          <Link to="/convidados" className="text-sm text-accent hover:underline">
            Abrir
          </Link>
        </div>
        <p className="tabular mt-2 font-display text-2xl">
          {guests.confirmed_people} <span className="text-base text-ink-soft">de {guests.invited_people} pessoas confirmadas</span>
        </p>
        <ProgressBar className="mt-3" percent={percentOf(guests.confirmed_people, guests.invited_people)} tone="positive" />
        <p className="mt-2 text-xs text-ink-soft">
          {guests.invitations} convites · {guests.pending} sem resposta · {guests.declined} não vão
        </p>
      </Card>
      <Card className="px-5 py-4">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-2 text-sm font-medium text-ink-soft">
            <FileSpreadsheet className="size-4" /> Extratos
          </p>
          <Link to="/mensal?abrir=extratos" className="text-sm text-accent hover:underline">
            Abrir
          </Link>
        </div>
        <p className="tabular mt-2 font-display text-2xl">
          {data.pending_statement_lines}{" "}
          <span className="text-base text-ink-soft">{data.pending_statement_lines === 1 ? "linha a conciliar" : "linhas a conciliar"}</span>
        </p>
        <p className="mt-2 text-xs text-ink-soft">
          Conciliar confirma que cada pagamento registrado aqui saiu mesmo do banco.
        </p>
      </Card>
    </div>
  );
}

/** For a wedding with nothing in it yet: the order that makes the numbers appear. */
function GettingStarted() {
  const steps = [
    { to: "/contas", icon: Landmark, title: "Cadastrem as contas", text: "Onde está o dinheiro, o que está investido e quanto vocês aportam por mês." },
    { to: "/orcamento", icon: Target, title: "Montem o orçamento", text: "Categorias e quanto pretendem gastar em cada uma." },
    { to: "/contratos", icon: FileSpreadsheet, title: "Lancem os contratos", text: "Cada fornecedor fechado, com as parcelas e os vencimentos." },
  ];
  return (
    <Card>
      <CardHeader title="Por onde começar" description="Com estes três passos o painel já responde se o dinheiro vai dar." />
      <ol className="grid gap-4 px-5 py-5 sm:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.to}>
            <Link to={step.to} className="group block h-full rounded-lg border border-line p-4 transition-colors hover:border-accent hover:bg-accent-soft/40">
              <span className="flex items-center gap-2 text-xs font-medium text-muted">
                <step.icon className="size-4 text-accent" /> Passo {index + 1}
              </span>
              <span className="mt-2 block font-medium group-hover:text-accent-strong">{step.title}</span>
              <span className="mt-1 block text-sm text-ink-soft">{step.text}</span>
            </Link>
          </li>
        ))}
      </ol>
    </Card>
  );
}

export function DashboardPage() {
  const dashboard = useApiQuery<Dashboard>(["dashboard"], "/dashboard");

  return (
    <QueryState query={dashboard}>
      {(data) => {
        const flow = data.cash_flow;
        const empty = flow.opening_balance_cents === 0 && flow.total_due_cents === 0 && data.budget.totals.planned_cents === 0;
        return (
          <>
            <PageHeader
              title="Painel"
              description={data.wedding_date ? undefined : "Definam a data do casamento nas configurações para a projeção ir até o dia certo."}
              actions={
                data.wedding_date && (
                  <p className="text-sm text-ink-soft">
                    Casamento em <strong className="font-semibold text-ink">{formatLongDate(data.wedding_date)}</strong>
                    {data.days_until_wedding !== null && data.days_until_wedding > 0 && ` · faltam ${data.days_until_wedding} dias`}
                  </p>
                )
              }
            />
            {/*
              Panels instead of one long column. From xl up there are two
              columns that pack on their own: money on the left (two thirds),
              what needs attention on the right. Each column is as tall as its
              content, so a short list of installments leaves no hole in a row.

              Below xl the two wrappers are `contents`: their panels become
              items of the single-column grid, what is due comes first and the
              two small cards go to the end.
            */}
            <div className="space-y-5">
              {empty ? <GettingStarted /> : <Summary flow={flow} hasWeddingDate={data.wedding_date !== null} />}
              <ThisMonth month={data.month} />
              <div className="grid items-start gap-5 xl:grid-cols-3">
                <div className="contents xl:flex xl:flex-col xl:gap-5">
                  <Alerts data={data} />
                  <SideCards data={data} className="order-last sm:grid-cols-2 xl:order-none xl:grid-cols-1" />
                </div>
                <div className="contents xl:order-first xl:col-span-2 xl:flex xl:flex-col xl:gap-5">
                  <Card className="min-w-0">
                    <CardHeader
                      title="Projeção de caixa"
                      description={`Mês a mês até o casamento: rendimento, aportes e parcelas. CDI: ${CDI_SOURCE[flow.cdi.source]}.`}
                    />
                    <div className="px-5 py-5">
                      {flow.months.length === 0 ? (
                        <EmptyState icon={Target} title="Sem projeção ainda" description="A projeção aparece quando houver data do casamento, contas e parcelas." />
                      ) : (
                        <CashFlowChart months={flow.months} />
                      )}
                    </div>
                  </Card>
                  <div className="grid gap-5 md:grid-cols-2">
                    <BudgetTotals budget={data.budget} />
                    <Categories budget={data.budget} />
                  </div>
                </div>
              </div>
            </div>
          </>
        );
      }}
    </QueryState>
  );
}
