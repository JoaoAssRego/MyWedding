import { CircleAlert, CircleCheck, FileSpreadsheet, Landmark, Target, TriangleAlert, Users } from "lucide-react";
import { Link } from "react-router";
import { CashFlowChart } from "@/components/CashFlowChart";
import { InstallmentStatusBadge, Money } from "@/components/domain";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, EmptyState, PageHeader, ProgressBar, QueryState, Stat, Table, Td, Th, Tr } from "@/components/ui/layout";
import { daysBetween, formatLongDate, formatLongMonth, formatShortDate } from "@/lib/dates";
import { useApiQuery } from "@/lib/hooks";
import { formatPercent } from "@/lib/labels";
import { formatCents, percentOf } from "@/lib/money";
import type { BudgetReport, CashFlow, CdiInfo, Dashboard, Installment } from "@/lib/types";

const CDI_SOURCE: Record<CdiInfo["source"], string> = {
  bcb: "Banco Central",
  manual: "taxa informada nas configurações",
  stale: "Banco Central, desatualizada",
  none: "sem taxa: rendimento pelo CDI contado como zero",
};

/** The answer the whole product exists for: will the money be there when each bill is due? */
function Verdict({ flow }: { flow: CashFlow }) {
  const covered = flow.covered;
  return (
    <Card className={covered ? "border-positive/30" : "border-danger/40"}>
      <div className="flex flex-wrap items-start gap-4 px-5 py-5">
        <span
          className={
            "flex size-11 shrink-0 items-center justify-center rounded-full " +
            (covered ? "bg-positive-soft text-positive" : "bg-danger-soft text-danger")
          }
        >
          {covered ? <CircleCheck className="size-5" /> : <TriangleAlert className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl">
            {covered
              ? "O dinheiro cobre todas as parcelas até o casamento"
              : `Vai faltar caixa em ${flow.first_shortfall_month ? formatLongMonth(flow.first_shortfall_month) : "algum mês"}`}
          </h2>
          <p className="mt-1 text-sm text-ink-soft">
            {covered ? (
              <>
                No mês mais apertado ainda sobram <Money cents={flow.lowest_balance_cents} className="font-medium text-ink" />.
              </>
            ) : (
              <>
                O saldo projetado chega a <Money cents={flow.lowest_balance_cents} className="font-medium text-danger" />. Aumentar o aporte
                mensal ou renegociar um vencimento resolve antes de virar atraso.
              </>
            )}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 border-t border-line px-5 py-5 lg:grid-cols-5">
        <Stat label="Saldo hoje" value={formatCents(flow.opening_balance_cents)} />
        <Stat label="A pagar até o casamento" value={formatCents(flow.total_due_cents)} />
        <Stat label="Aportes previstos" value={formatCents(flow.total_contributions_cents)} />
        <Stat
          label="Rendimento previsto"
          value={formatCents(flow.total_yield_cents)}
          hint={`CDI ${formatPercent(flow.cdi.annual_rate_percent)} a.a.`}
        />
        <Stat
          label="Sobra no fim"
          value={formatCents(flow.final_balance_cents)}
          tone={flow.final_balance_cents < 0 ? "danger" : "positive"}
          className="col-span-2 lg:col-span-1"
        />
      </div>
    </Card>
  );
}

function ThreeNumbers({ budget }: { budget: BudgetReport }) {
  const { planned_cents: planned, committed_cents: committed, paid_cents: paid, variance_cents: variance } = budget.totals;
  return (
    <Card>
      <CardHeader
        title="Orçado × contratado × pago"
        description="Três números diferentes: o que vocês pretendem gastar, o que já está comprometido e o que já saiu da conta."
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link to="/orcamento">Ver por categoria</Link>
          </Button>
        }
      />
      <div className="grid gap-6 px-5 py-5 sm:grid-cols-3">
        <Stat label="Orçado" value={formatCents(planned)} hint="Soma das linhas do orçamento" />
        <div>
          <Stat
            label="Comprometido"
            value={formatCents(committed)}
            hint={
              planned === 0
                ? "Contratos e gastos avulsos"
                : variance < 0
                  ? `${formatCents(-variance)} acima do orçado`
                  : `${formatCents(variance)} ainda livres`
            }
            tone={variance < 0 ? "danger" : undefined}
          />
          <ProgressBar className="mt-3" percent={percentOf(committed, planned)} tone={variance < 0 ? "danger" : "accent"} />
        </div>
        <div>
          <Stat label="Pago" value={formatCents(paid)} hint={`${Math.round(percentOf(paid, committed))}% do comprometido`} />
          <ProgressBar className="mt-3" percent={percentOf(paid, committed)} tone="positive" />
        </div>
      </div>
    </Card>
  );
}

/** The current month in four figures; the monthly page has the bills behind them. */
function ThisMonth({ month }: { month: Dashboard["month"] }) {
  const leftover = month.leftover_cents;
  return (
    <Card>
      <CardHeader
        title={`Gastos de ${formatLongMonth(month.month)}`}
        description="As despesas do mês e as parcelas do casamento que vencem nele, contra a renda."
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link to="/mensal">Abrir o controle mensal</Link>
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 px-5 py-5 lg:grid-cols-4">
        <Stat
          label="Gasto esperado"
          value={formatCents(month.expected_cents)}
          hint={`${formatCents(month.bills_cents)} de despesas + ${formatCents(month.wedding_cents)} do casamento`}
        />
        <div>
          <Stat label="Já pago" value={formatCents(month.paid_cents)} hint={`${Math.round(percentOf(month.paid_cents, month.expected_cents))}% do esperado`} />
          <ProgressBar className="mt-3" percent={percentOf(month.paid_cents, month.expected_cents)} tone="positive" />
        </div>
        <Stat label="Falta pagar" value={formatCents(month.remaining_cents)} />
        {leftover === null ? (
          <Stat label="Sobra da renda" value={<span className="text-ink-soft">—</span>} hint="Informem a renda no controle mensal" />
        ) : (
          <Stat
            label="Sobra da renda"
            value={formatCents(leftover)}
            tone={leftover < 0 ? "danger" : "positive"}
            hint={`Renda de ${formatCents(month.income_cents ?? 0)}`}
          />
        )}
      </div>
    </Card>
  );
}

function dueLabel(installment: Installment, today: string): string {
  const days = daysBetween(today, installment.due_on);
  if (days < -1) return `venceu há ${-days} dias`;
  if (days === -1) return "venceu ontem";
  if (days === 0) return "vence hoje";
  if (days === 1) return "vence amanhã";
  return `vence em ${days} dias`;
}

function Alerts({ data }: { data: Dashboard }) {
  return (
    <Card>
      <CardHeader
        title="Vencimentos"
        description={
          data.overdue_count > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-danger">
              <CircleAlert className="size-4" />
              {data.overdue_count} {data.overdue_count === 1 ? "parcela atrasada" : "parcelas atrasadas"}, {formatCents(data.overdue_cents)}
            </span>
          ) : (
            "Parcelas atrasadas e as que vencem nos próximos dias."
          )
        }
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link to="/parcelas">Todas as parcelas</Link>
          </Button>
        }
      />
      {data.alerts.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-ink-soft">Nada vencendo por agora.</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Parcela</Th>
              <Th>Vencimento</Th>
              <Th className="hidden sm:table-cell">Situação</Th>
              <Th numeric>Falta pagar</Th>
            </tr>
          </thead>
          <tbody>
            {data.alerts.map((installment) => (
              <Tr key={installment.id}>
                <Td>
                  <Link to={`/contratos/${installment.contract_id}`} className="font-medium hover:text-accent hover:underline">
                    {installment.contract?.vendor_name}
                  </Link>
                  <span className="block text-xs text-ink-soft">
                    {installment.contract?.description} · parcela {installment.number}
                  </span>
                </Td>
                <Td className="whitespace-nowrap">
                  {formatShortDate(installment.due_on, data.today)}
                  <span className="block text-xs text-ink-soft">{dueLabel(installment, data.today)}</span>
                </Td>
                {/* On a phone the line under the date ("venceu há 5 dias") already says it. */}
                <Td className="hidden sm:table-cell">
                  <InstallmentStatusBadge status={installment.status} />
                </Td>
                <Td numeric className="font-medium">
                  {formatCents(installment.remaining_cents)}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

function SideCards({ data }: { data: Dashboard }) {
  const { guests } = data;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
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
          {guests.confirmed_people} <span className="text-base text-muted">de {guests.invited_people} pessoas confirmadas</span>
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
          <Link to="/extratos" className="text-sm text-accent hover:underline">
            Abrir
          </Link>
        </div>
        <p className="tabular mt-2 font-display text-2xl">
          {data.pending_statement_lines}{" "}
          <span className="text-base text-muted">{data.pending_statement_lines === 1 ? "linha a conciliar" : "linhas a conciliar"}</span>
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
              description={
                data.wedding_date
                  ? `Casamento em ${formatLongDate(data.wedding_date)}${
                      data.days_until_wedding !== null && data.days_until_wedding > 0 ? ` · faltam ${data.days_until_wedding} dias` : ""
                    }`
                  : "Definam a data do casamento nas configurações para a projeção ir até o dia certo."
              }
            />
            <div className="space-y-6">
              {empty ? <GettingStarted /> : <Verdict flow={flow} />}
              <ThisMonth month={data.month} />
              <ThreeNumbers budget={data.budget} />
              <Card>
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
              <Alerts data={data} />
              <SideCards data={data} />
            </div>
          </>
        );
      }}
    </QueryState>
  );
}
