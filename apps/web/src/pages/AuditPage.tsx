import { History } from "lucide-react";
import { useMemo, useState } from "react";
import { Field, Select } from "@/components/ui/form";
import { Badge, Card, EmptyState, PageHeader, Pager, QueryState, type Tone } from "@/components/ui/layout";
import { formatDate, formatDateTime } from "@/lib/dates";
import { useApiPage, useApiQuery } from "@/lib/hooks";
import {
  ACCOUNT_KINDS,
  BILL_CATEGORIES,
  BILL_RECURRENCES,
  ENTRY_KINDS,
  formatBytes,
  formatPercent,
  INVESTMENT_ENTRY_KINDS,
  INVESTMENT_KINDS,
  PAYMENT_METHODS,
  RSVP_STATUSES,
  YIELD_KINDS,
} from "@/lib/labels";
import { formatCents } from "@/lib/money";
import type { Account, AuditEvent, Bill, Category, Investment, Vendor } from "@/lib/types";

// Every model that includes Auditable in the API.
const TYPES: Record<string, string> = {
  Account: "Conta",
  AccountEntry: "Movimentação da conta",
  Attachment: "Anexo",
  BalanceSnapshot: "Saldo conferido",
  Bill: "Despesa do mês",
  BillOccurrence: "Mês de uma despesa",
  BudgetLine: "Linha do orçamento",
  Category: "Categoria",
  Contract: "Contrato",
  Guest: "Convidado",
  Installment: "Parcela",
  Investment: "Investimento",
  InvestmentEntry: "Movimentação do investimento",
  Payment: "Pagamento",
  StatementImport: "Extrato importado",
  Vendor: "Fornecedor",
};

const TYPE_OPTIONS = Object.entries(TYPES).sort(([, a], [, b]) => a.localeCompare(b, "pt-BR"));

const ACTIONS: Record<string, { verb: string; tone: Tone; details: string }> = {
  create: { verb: "Criou", tone: "positive", details: "Ver os dados registrados" },
  update: { verb: "Alterou", tone: "info", details: "Ver o que mudou" },
  destroy: { verb: "Excluiu", tone: "danger", details: "Ver os dados que foram excluídos" },
};

// The changeset carries column names; these are the words for them.
const FIELDS: Record<string, string> = {
  account_entry_id: "Movimentação na conta",
  account_id: "Conta",
  amount_cents: "Valor",
  archived_at: "Arquivada em",
  balance_cents: "Saldo",
  bill_id: "Despesa",
  byte_size: "Tamanho",
  category: "Categoria",
  category_id: "Categoria",
  confirmed_count: "Pessoas confirmadas",
  contact_name: "Contato",
  content_type: "Tipo do arquivo",
  contract_id: "Contrato",
  description: "Descrição",
  document: "CPF ou CNPJ",
  due_on: "Vencimento",
  duplicates_count: "Linhas repetidas",
  email: "E-mail",
  ends_on: "Termina em",
  file_format: "Formato",
  filename: "Arquivo",
  first_due_on: "Primeiro vencimento",
  group_name: "Grupo",
  imported_by_id: "Importado por (usuário)",
  institution: "Instituição",
  investment_id: "Investimento",
  invite_code: "Código do convite",
  kind: "Tipo",
  ledger_balance_cents: "Saldo informado pelo banco",
  ledger_balance_on: "Data do saldo do banco",
  lines_count: "Linhas importadas",
  message: "Mensagem",
  month: "Mês",
  monthly_contribution_cents: "Aporte mensal",
  name: "Nome",
  note: "Observação",
  notes: "Observações",
  number: "Número da parcela",
  observed_on: "Data do saldo",
  occurred_on: "Data",
  paid_on: "Pago em",
  party_size: "Pessoas no convite",
  payment_id: "Pagamento",
  payment_method: "Forma de pagamento",
  period_end: "Fim do período",
  period_start: "Início do período",
  phone: "Telefone",
  planned_cents: "Valor orçado",
  quoted_cents: "Valor cotado",
  recurrence: "Repete",
  responded_at: "Respondeu em",
  rsvp_status: "Resposta",
  signed_on: "Assinado em",
  status: "Situação",
  storage_key: "Chave do arquivo no armazenamento",
  total_cents: "Valor total",
  uploaded_by_id: "Enviado por (usuário)",
  vendor_id: "Fornecedor",
  yield_kind: "Rendimento",
  yield_rate_bps: "Taxa de rendimento",
};

// Columns that hold one of a fixed set of identifiers. "kind" and "status"
// mean different things in different models, so those are keyed by model too.
const ENUMS: Record<string, Record<string, string>> = {
  "Account.kind": ACCOUNT_KINDS,
  "AccountEntry.kind": ENTRY_KINDS,
  "Attachment.status": { pending: "Aguardando o envio", uploaded: "Enviado" },
  "Bill.category": BILL_CATEGORIES,
  "Investment.kind": INVESTMENT_KINDS,
  "InvestmentEntry.kind": INVESTMENT_ENTRY_KINDS,
  file_format: { ofx: "OFX", csv: "CSV" },
  payment_method: PAYMENT_METHODS,
  recurrence: BILL_RECURRENCES,
  rsvp_status: RSVP_STATUSES,
  yield_kind: YIELD_KINDS,
};

/** Names of the records a changeset points at by id, keyed by column. */
type Names = Record<string, Map<number, string>>;

const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function nameMap(records: { id: number; name: string }[] | undefined): Map<number, string> {
  return new Map((records ?? []).map((record) => [record.id, record.name]));
}

function formatValue(type: string, key: string, value: unknown, names: Names): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Sim" : "Não";

  if (typeof value === "number") {
    if (key.endsWith("_cents")) return formatCents(value);
    // Basis points: 11000 is 110%.
    if (key.endsWith("_bps")) return formatPercent(value / 100);
    if (key === "byte_size") return formatBytes(value);
    // A record that was deleted since has no name left to show.
    if (key.endsWith("_id")) return names[key]?.get(value) ?? `nº ${value}`;
    return value.toLocaleString("pt-BR");
  }

  if (typeof value === "string") {
    const label = (ENUMS[`${type}.${key}`] ?? ENUMS[key])?.[value];
    if (label) return label;
    if (CALENDAR_DAY.test(value)) return formatDate(value);
    if (INSTANT.test(value)) return formatDateTime(value);
    return value;
  }

  return JSON.stringify(value);
}

function fieldLabel(key: string): string {
  return FIELDS[key] ?? key.replaceAll("_", " ");
}

function Changes({ event, names }: { event: AuditEvent; names: Names }) {
  const entries = Object.entries(event.changeset ?? {});
  if (entries.length === 0) return null;

  const format = (key: string, value: unknown) => formatValue(event.auditable_type, key, value, names);

  return (
    <details className="mt-2">
      <summary className="w-fit cursor-pointer text-sm text-accent hover:underline">
        {ACTIONS[event.action]?.details ?? "Ver detalhes"}
      </summary>
      <dl className="mt-2 space-y-1.5 rounded-md bg-paper px-3 py-2.5 text-sm">
        {entries.map(([key, value]) => {
          // An update stores [before, after] for each column; create and destroy store the value itself.
          const change = event.action === "update" && Array.isArray(value) && value.length === 2 ? (value as [unknown, unknown]) : null;
          return (
            <div key={key} className="flex flex-wrap gap-x-2">
              <dt className="text-ink-soft">{fieldLabel(key)}:</dt>
              <dd className="min-w-0 break-words">
                {change ? (
                  <>
                    <span className="text-ink-soft">{format(key, change[0])}</span> <span aria-hidden="true">→</span>
                    <span className="sr-only">passou a ser</span> <span className="font-medium">{format(key, change[1])}</span>
                  </>
                ) : (
                  format(key, value)
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </details>
  );
}

function EventItem({ event, names }: { event: AuditEvent; names: Names }) {
  const action = ACTIONS[event.action];
  return (
    <li className="border-b border-line px-5 py-3.5 last:border-b-0">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <Badge tone={action?.tone ?? "neutral"}>{action?.verb ?? event.action}</Badge>
        <span className="text-sm text-ink-soft">{TYPES[event.auditable_type] ?? event.auditable_type}</span>
        <span className="min-w-0 font-medium break-words">{event.summary ?? `nº ${event.auditable_id}`}</span>
      </div>
      <p className="mt-1 text-sm text-ink-soft">
        {event.user_name ?? "Sistema"} · <span className="tabular">{formatDateTime(event.created_at)}</span>
      </p>
      <Changes event={event} names={names} />
    </li>
  );
}

export function AuditPage() {
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);

  const events = useApiPage<AuditEvent>(["audit_events"], "/audit_events", { auditable_type: type, page });

  // Only to show "Buffet" instead of "nº 3" where a change points at another record.
  const categories = useApiQuery<Category[]>(["categories"], "/categories");
  const vendors = useApiQuery<Vendor[]>(["vendors"], "/vendors");
  const accounts = useApiQuery<Account[]>(["accounts"], "/accounts");
  const investments = useApiQuery<Investment[]>(["investments"], "/investments");
  const bills = useApiQuery<Bill[]>(["bills"], "/bills");
  const names = useMemo<Names>(
    () => ({
      category_id: nameMap(categories.data),
      vendor_id: nameMap(vendors.data),
      account_id: nameMap(accounts.data),
      investment_id: nameMap(investments.data),
      bill_id: nameMap(bills.data?.map((bill) => ({ id: bill.id, name: bill.description }))),
    }),
    [categories.data, vendors.data, accounts.data, investments.data, bills.data],
  );

  return (
    <>
      <PageHeader
        title="Histórico"
        description="Quem mudou o quê e quando, em tudo o que envolve o dinheiro e os convidados do casamento. Este registro não pode ser editado nem apagado."
      />

      <Card>
        <div className="border-b border-line px-5 py-4">
          <Field label="Tipo de registro" className="max-w-xs">
            <Select
              value={type}
              onChange={(event) => {
                setType(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Todos</option>
              {TYPE_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <QueryState query={events}>
          {(result) =>
            result.data.length === 0 ? (
              <EmptyState
                icon={History}
                title={type === "" ? "Nada registrado ainda" : "Nenhuma alteração neste tipo de registro"}
                description="Cada criação, alteração e exclusão feita por vocês aparece aqui, com a data e o autor."
              />
            ) : (
              <>
                <ul>
                  {result.data.map((event) => (
                    <EventItem key={event.id} event={event} names={names} />
                  ))}
                </ul>
                {result.meta && <Pager page={result.meta.page} per={result.meta.per} total={result.meta.total} onPage={setPage} />}
              </>
            )
          }
        </QueryState>
      </Card>
    </>
  );
}
