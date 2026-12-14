import { ArrowLeft, ArrowLeftRight, CircleCheck, EyeOff, Link2, Receipt, Sparkles, Undo2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { Money } from "@/components/domain";
import { Button } from "@/components/ui/button";
import { Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, Input, Select } from "@/components/ui/form";
import { Badge, Card, EmptyState, PageHeader, Pager, QueryState, Stat, type Tone } from "@/components/ui/layout";
import { useToast } from "@/components/ui/toast";
import { api, fieldError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/dates";
import { useApiMutation, useApiPage, useApiQuery } from "@/lib/hooks";
import { ENTRY_KINDS, PAYMENT_METHODS } from "@/lib/labels";
import { formatCents } from "@/lib/money";
import type { Category, Installment, PaymentMethod, StatementImport, StatementLine, StatementLineState, Vendor } from "@/lib/types";

type Filter = StatementLineState | "all";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "pending", label: "Pendentes" },
  { value: "matched", label: "Conciliadas" },
  { value: "ignored", label: "Ignoradas" },
  { value: "all", label: "Todas" },
];

const STATES: Record<StatementLineState, { label: string; tone: Tone }> = {
  pending: { label: "Pendente", tone: "warning" },
  matched: { label: "Conciliada", tone: "positive" },
  ignored: { label: "Ignorada", tone: "neutral" },
};

const EMPTY: Record<Filter, { title: string; description: string }> = {
  pending: { title: "Nenhuma linha pendente", description: "Tudo o que veio neste extrato já foi conciliado ou ignorado." },
  matched: { title: "Nenhuma linha conciliada ainda", description: "As linhas aparecem aqui depois de ligadas a um pagamento ou a uma movimentação." },
  ignored: { title: "Nenhuma linha ignorada", description: "Ignorem as linhas que não têm relação com o casamento." },
  all: { title: "Este extrato não tem linhas", description: "Nenhum lançamento deste arquivo foi guardado." },
};

// The description columns of payments and account entries hold 200 characters.
const DESCRIPTION_MAX = 200;

type MatchTarget = { payment_id: number } | { account_entry_id: number };

function CreateEntryDialog({ line, accountName, onClose }: { line: StatementLine; accountName: string; onClose: () => void }) {
  const [description, setDescription] = useState((line.description ?? "").slice(0, DESCRIPTION_MAX));
  const debit = line.amount_cents < 0;

  const save = useApiMutation(() => api.post<StatementLine>(`/statement_lines/${line.id}/create_entry`, { description }), {
    toastError: false,
    success: "Movimentação criada e conciliada.",
    onSuccess: onClose,
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal open onOpenChange={onClose} title="Criar movimentação" size="sm">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-ink-soft">
          Registra {debit ? "uma retirada" : "um depósito"} de{" "}
          <span className="font-medium text-ink">{formatCents(Math.abs(line.amount_cents))}</span> em {formatDate(line.posted_on)} na conta{" "}
          {accountName}, já conciliada com esta linha.
          {debit && " Se o dinheiro foi para um fornecedor, criem um pagamento: só o pagamento entra nos gastos do casamento."}
        </p>
        <Field label="Descrição" optional hint="Em branco, fica a descrição que veio do banco." error={fieldError(save.error, "description")}>
          <Input autoFocus maxLength={DESCRIPTION_MAX} value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending}>
            Criar movimentação
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

function installmentLabel(installment: Installment): string {
  const contract = installment.contract;
  const origin = contract ? `${contract.vendor_name} — ${contract.description}` : "Contrato";
  return `${origin} · parcela ${installment.number} · ${formatDate(installment.due_on)} · faltam ${formatCents(installment.remaining_cents)}`;
}

function CreatePaymentDialog({ line, accountName, onClose }: { line: StatementLine; accountName: string; onClose: () => void }) {
  const vendors = useApiQuery<Vendor[]>(["vendors"], "/vendors");
  const categories = useApiQuery<Category[]>(["categories"], "/categories");
  const installments = useApiQuery<Installment[]>(["installments", "open"], "/installments", { status: "open" });

  const [vendorId, setVendorId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("pix");
  const [description, setDescription] = useState((line.description ?? "").slice(0, DESCRIPTION_MAX));
  const [installmentId, setInstallmentId] = useState("");

  const amount = Math.abs(line.amount_cents);
  const open = installments.data ?? [];
  // With a vendor chosen, only that vendor's installments make sense.
  const choices = vendorId === "" ? open : open.filter((item) => String(item.contract?.vendor_id) === vendorId);
  const installment = open.find((item) => String(item.id) === installmentId);
  // The bank's amount is the payment; an installment never takes more than it still owes.
  const allocated = installment ? Math.min(installment.remaining_cents, amount) : 0;

  function chooseVendor(value: string) {
    setVendorId(value);
    if (installment && value !== "" && String(installment.contract?.vendor_id) !== value) setInstallmentId("");
    const vendor = (vendors.data ?? []).find((item) => String(item.id) === value);
    if (categoryId === "" && vendor?.category_id) setCategoryId(String(vendor.category_id));
  }

  function chooseInstallment(value: string) {
    setInstallmentId(value);
    const chosen = open.find((item) => String(item.id) === value);
    if (vendorId === "" && chosen?.contract) setVendorId(String(chosen.contract.vendor_id));
  }

  const save = useApiMutation(
    () =>
      api.post<StatementLine>(`/statement_lines/${line.id}/create_payment`, {
        vendor_id: vendorId === "" ? null : Number(vendorId),
        category_id: categoryId === "" ? null : Number(categoryId),
        payment_method: method,
        description,
        // No key at all for a direct expense: the API reads a missing list as "no allocations".
        ...(installment ? { allocations: [{ installment_id: installment.id, amount_cents: allocated }] } : {}),
      }),
    { toastError: false, success: "Pagamento criado e conciliado.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal open onOpenChange={onClose} title="Criar pagamento">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-ink-soft">
          Registra um pagamento de <span className="font-medium text-ink">{formatCents(amount)}</span> em {formatDate(line.posted_on)}, saindo da
          conta {accountName}, já conciliado com esta linha. A data e o valor são os do banco.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Fornecedor" optional error={fieldError(save.error, "vendor", "vendor_id")}>
            <Select value={vendorId} onChange={(event) => chooseVendor(event.target.value)}>
              <option value="">Nenhum</option>
              {(vendors.data ?? []).map((vendor) => (
                <option key={vendor.id} value={vendor.id}>
                  {vendor.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Categoria" optional error={fieldError(save.error, "category", "category_id")}>
            <Select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              <option value="">Nenhuma</option>
              {(categories.data ?? []).map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Forma de pagamento" error={fieldError(save.error, "payment_method")}>
          <Select required value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
            {Object.entries(PAYMENT_METHODS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Descrição" optional hint="Em branco, fica a descrição que veio do banco." error={fieldError(save.error, "description")}>
          <Input maxLength={DESCRIPTION_MAX} value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <Field
          label="Parcela que este pagamento quita"
          optional
          error={fieldError(save.error, "allocations")}
          hint={
            installment ? (
              <>
                {formatCents(allocated)} vão para esta parcela.
                {allocated < amount && ` Os ${formatCents(amount - allocated)} restantes ficam como gasto avulso, na categoria escolhida.`}
              </>
            ) : installments.isPending ? (
              "Carregando as parcelas em aberto…"
            ) : choices.length === 0 ? (
              "Nenhuma parcela em aberto. O pagamento fica inteiro como gasto avulso."
            ) : (
              "Sem parcela, o pagamento fica inteiro como gasto avulso."
            )
          }
        >
          <Select value={installmentId} onChange={(event) => chooseInstallment(event.target.value)}>
            <option value="">Nenhuma: é um gasto avulso</option>
            {choices.map((item) => (
              <option key={item.id} value={item.id}>
                {installmentLabel(item)}
              </option>
            ))}
          </Select>
        </Field>
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending}>
            Criar pagamento
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

function Suggestion({ label, busy, onMatch }: { label: string; busy: boolean; onMatch: () => void }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-md border border-line bg-paper px-3 py-2">
      <span className="min-w-0 text-sm break-words">{label}</span>
      <Button variant="secondary" size="sm" disabled={busy} onClick={onMatch}>
        <Link2 /> Conciliar
      </Button>
    </li>
  );
}

function LineItem({
  line,
  busy,
  onMatch,
  onCreateEntry,
  onCreatePayment,
  onIgnore,
  onUnmatch,
}: {
  line: StatementLine;
  busy: boolean;
  onMatch: (target: MatchTarget) => void;
  onCreateEntry: () => void;
  onCreatePayment: () => void;
  onIgnore: () => void;
  onUnmatch: () => void;
}) {
  const state = STATES[line.state];
  const payments = line.suggestions?.payments ?? [];
  const entries = line.suggestions?.account_entries ?? [];

  return (
    <li className="border-b border-line px-5 py-4 last:border-b-0">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5">
        <div className="min-w-0">
          <p className="tabular text-sm text-ink-soft">{formatDate(line.posted_on)}</p>
          <p className="font-medium break-words">{line.description ?? "Sem descrição"}</p>
        </div>
        <div className="flex items-center gap-2">
          <Money cents={line.amount_cents} signed className="font-medium" />
          <Badge tone={state.tone}>{state.label}</Badge>
        </div>
      </div>

      {line.state === "pending" ? (
        <>
          {payments.length + entries.length > 0 ? (
            <div className="mt-3">
              <p className="text-xs font-medium tracking-wide text-muted uppercase">Registros de mesmo valor</p>
              <ul className="mt-1.5 space-y-1.5">
                {payments.map((payment) => (
                  <Suggestion
                    key={`payment-${payment.id}`}
                    busy={busy}
                    onMatch={() => onMatch({ payment_id: payment.id })}
                    label={["Pagamento", formatDate(payment.paid_on), payment.vendor_name, payment.description].filter(Boolean).join(" · ")}
                  />
                ))}
                {entries.map((entry) => (
                  <Suggestion
                    key={`entry-${entry.id}`}
                    busy={busy}
                    onMatch={() => onMatch({ account_entry_id: entry.id })}
                    label={[ENTRY_KINDS[entry.kind], formatDate(entry.occurred_on), entry.description].filter(Boolean).join(" · ")}
                  />
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-3 text-sm text-ink-soft">
              Nada registrado com este valor nesta conta em até 3 dias desta data. Criem o registro que falta ou ignorem a linha.
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" disabled={busy} onClick={onCreateEntry}>
              <ArrowLeftRight /> Criar movimentação
            </Button>
            {line.amount_cents < 0 && (
              <Button variant="secondary" size="sm" disabled={busy} onClick={onCreatePayment}>
                <Receipt /> Criar pagamento
              </Button>
            )}
            <Button variant="ghost" size="sm" disabled={busy} onClick={onIgnore}>
              <EyeOff /> Ignorar
            </Button>
          </div>
        </>
      ) : (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="text-sm text-ink-soft">
            {line.state === "ignored"
              ? "Vocês marcaram que esta linha não tem relação com o casamento."
              : line.payment_id !== null
                ? "Ligada a um pagamento registrado."
                : "Ligada a uma movimentação da conta."}
          </p>
          <Button variant="ghost" size="sm" disabled={busy} onClick={onUnmatch}>
            <Undo2 /> Desfazer
          </Button>
        </div>
      )}
    </li>
  );
}

function Lines({ statement }: { statement: StatementImport }) {
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>("pending");
  const [page, setPage] = useState(1);
  const [creatingEntry, setCreatingEntry] = useState<StatementLine | null>(null);
  const [creatingPayment, setCreatingPayment] = useState<StatementLine | null>(null);

  // "Todas" sends no state at all: the API refuses values it does not know.
  const lines = useApiPage<StatementLine>(["statement_lines"], "/statement_lines", {
    statement_import_id: statement.id,
    state: filter === "all" ? undefined : filter,
    page,
  });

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

  // Resolving the last line of the last page leaves that page empty: step back to the one that exists.
  const meta = lines.data?.meta;
  if (meta && !lines.isPlaceholderData && !lines.isFetching && page > 1 && (page - 1) * meta.per >= meta.total) {
    setPage(Math.max(1, Math.ceil(meta.total / meta.per)));
  }

  function changeFilter(value: Filter) {
    setFilter(value);
    setPage(1);
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-lg leading-snug">Linhas do extrato</h2>
          <p className="mt-0.5 max-w-xl text-sm text-ink-soft">
            Cada linha pendente pede uma decisão: ligar a um registro que já existe, criar o registro que faltou ou ignorar.
          </p>
        </div>
        <div role="group" aria-label="Filtrar linhas por situação" className="flex flex-wrap gap-1.5">
          {FILTERS.map((option) => (
            <Button
              key={option.value}
              size="sm"
              variant={filter === option.value ? "primary" : "secondary"}
              aria-pressed={filter === option.value}
              onClick={() => changeFilter(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </div>

      <QueryState query={lines}>
        {(result) =>
          result.data.length === 0 ? (
            <EmptyState icon={CircleCheck} title={EMPTY[filter].title} description={EMPTY[filter].description} />
          ) : (
            <>
              <ul>
                {result.data.map((line) => (
                  <LineItem
                    key={line.id}
                    line={line}
                    busy={busy}
                    onMatch={(target) => match.mutate({ line, target })}
                    onCreateEntry={() => setCreatingEntry(line)}
                    onCreatePayment={() => setCreatingPayment(line)}
                    onIgnore={() => ignore.mutate(line)}
                    onUnmatch={() => unmatch.mutate(line)}
                  />
                ))}
              </ul>
              {result.meta && <Pager page={result.meta.page} per={result.meta.per} total={result.meta.total} onPage={setPage} />}
            </>
          )
        }
      </QueryState>

      {creatingEntry && <CreateEntryDialog line={creatingEntry} accountName={statement.account_name} onClose={() => setCreatingEntry(null)} />}
      {creatingPayment && (
        <CreatePaymentDialog line={creatingPayment} accountName={statement.account_name} onClose={() => setCreatingPayment(null)} />
      )}
    </Card>
  );
}

function Statement({ statement }: { statement: StatementImport }) {
  const toast = useToast();
  const pending = statement.pending_count ?? 0;

  const autoMatch = useApiMutation(() => api.post<StatementImport>(`/statement_imports/${statement.id}/auto_match`), {
    onSuccess: (result) => {
      const matched = result.matched_count ?? 0;
      toast.success(
        matched === 0
          ? "Nenhuma linha tinha um único registro de mesmo valor. As que restam precisam da escolha de vocês."
          : matched === 1
            ? "1 linha conciliada automaticamente."
            : `${matched} linhas conciliadas automaticamente.`,
      );
    },
  });

  const period =
    statement.period_start && statement.period_end
      ? `, com lançamentos de ${formatDate(statement.period_start)} a ${formatDate(statement.period_end)}`
      : "";

  return (
    <>
      <PageHeader
        title="Conciliar extrato"
        description={
          <>
            <span className="font-medium break-all text-ink">{statement.filename}</span>, da conta {statement.account_name}
            {period}. Importado em {formatDateTime(statement.created_at)}.
          </>
        }
        actions={
          <Button disabled={pending === 0 || autoMatch.isPending} onClick={() => autoMatch.mutate()}>
            <Sparkles /> Conciliar automaticamente
          </Button>
        }
      />

      <div className="space-y-5">
        <Card>
          <div className="grid grid-cols-2 gap-x-6 gap-y-5 px-5 py-5 lg:grid-cols-4">
            <Stat label="Linhas importadas" value={statement.lines_count} />
            <Stat
              label="Pendentes"
              value={pending}
              tone={pending > 0 ? "warning" : "positive"}
              hint={pending === 0 ? "Tudo conciliado" : "Ainda sem decisão"}
            />
            <Stat label="Repetidas" value={statement.duplicates_count} hint="Já tinham vindo em outro extrato" />
            <Stat
              label="Saldo informado pelo banco"
              value={statement.ledger_balance_cents === null ? "—" : formatCents(statement.ledger_balance_cents)}
              hint={statement.ledger_balance_on ? `em ${formatDate(statement.ledger_balance_on)}` : "O arquivo não traz o saldo"}
            />
          </div>
          <p className="border-t border-line px-5 py-3 text-xs text-ink-soft">
            A conciliação automática liga cada linha pendente ao pagamento ou à movimentação de mesmo valor registrado até 3 dias antes ou
            depois, quando existe um só. Com dois candidatos, a escolha é de vocês.
          </p>
        </Card>

        <Lines statement={statement} />
      </div>
    </>
  );
}

export function StatementDetailPage() {
  const { id } = useParams();
  const statement = useApiQuery<StatementImport>(["statement_imports", id], `/statement_imports/${id}`);

  return (
    <>
      <Link to="/extratos" className="mb-4 inline-flex items-center gap-1.5 text-sm text-accent hover:underline">
        <ArrowLeft className="size-4" /> Todos os extratos
      </Link>
      <QueryState query={statement}>{(data) => <Statement key={data.id} statement={data} />}</QueryState>
    </>
  );
}
