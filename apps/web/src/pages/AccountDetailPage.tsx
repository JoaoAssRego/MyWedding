import { ArrowLeft, ArrowLeftRight, Pencil, Plus, Scale, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { Money } from "@/components/domain";
import { InvestmentsSection } from "@/components/InvestmentsSection";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, Input, MoneyInput, Select, useMoneyField } from "@/components/ui/form";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Pager, QueryState, Stat, Table, Td, Th, Tr } from "@/components/ui/layout";
import { api, fieldError } from "@/lib/api";
import { formatDate, todayISO } from "@/lib/dates";
import { useApiMutation, useApiPage, useApiQuery } from "@/lib/hooks";
import { ACCOUNT_KINDS, ENTRY_KINDS } from "@/lib/labels";
import { centsToInput, formatCents, parseCents } from "@/lib/money";
import type { Account, AccountEntry, BalanceSnapshot, EntryKind } from "@/lib/types";

// A dialog is either closed (null), creating, or editing one record.
type Editing<T> = { record?: T } | null;

/** An optional text field left empty is sent as null, never as "". */
function orNull(text: string): string | null {
  return text.trim() === "" ? null : text.trim();
}

// --- deposits and withdrawals -------------------------------------------------

function EntryDialog({ editing, account, onClose }: { editing: { record?: AccountEntry }; account: Account; onClose: () => void }) {
  const record = editing.record;
  const [kind, setKind] = useState<EntryKind>(record?.kind ?? "deposit");
  const amount = useMoneyField(record?.amount_cents);
  const [occurredOn, setOccurredOn] = useState(record?.occurred_on ?? todayISO());
  const [description, setDescription] = useState(record?.description ?? "");

  const save = useApiMutation(
    () => {
      const body = { kind, amount_cents: amount.cents, occurred_on: occurredOn, description: orNull(description) };
      return record
        ? api.patch<AccountEntry>(`/account_entries/${record.id}`, body)
        : api.post<AccountEntry>("/account_entries", { ...body, account_id: account.id });
    },
    { toastError: false, success: record ? "Movimentação atualizada." : "Movimentação lançada.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal
      open
      onOpenChange={onClose}
      title={record ? "Editar movimentação" : "Nova movimentação"}
      description="Dinheiro que entrou ou saiu da conta sem ser pagamento a fornecedor, aporte em investimento ou despesa do mês."
      size="sm"
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Tipo" error={fieldError(save.error, "kind")}>
          <Select required value={kind} onChange={(event) => setKind(event.target.value as EntryKind)}>
            {Object.entries(ENTRY_KINDS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Valor" error={fieldError(save.error, "amount_cents")}>
          <MoneyInput required autoFocus value={amount.text} onChange={amount.setText} />
        </Field>
        <Field label="Data" error={fieldError(save.error, "occurred_on")}>
          <Input type="date" required value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} />
        </Field>
        <Field label="Descrição" optional error={fieldError(save.error, "description")}>
          <Input maxLength={200} placeholder="Aporte do mês, presente dos padrinhos…" value={description} onChange={(event) => setDescription(event.target.value)} />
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

function EntriesSection({ account }: { account: Account }) {
  const [page, setPage] = useState(1);
  const entries = useApiPage<AccountEntry>(["account_entries"], "/account_entries", { account_id: account.id, page });
  const rows = entries.data?.data ?? [];

  const [dialog, setDialog] = useState<Editing<AccountEntry>>(null);
  const [deleting, setDeleting] = useState<AccountEntry | null>(null);

  const remove = useApiMutation((entry: AccountEntry) => api.delete(`/account_entries/${entry.id}`), {
    success: "Movimentação excluída.",
    onSuccess: () => {
      // Deleting the only row of the last page would leave an empty page behind.
      if (rows.length === 1 && page > 1) setPage(page - 1);
      setDeleting(null);
    },
  });

  return (
    <Card>
      <CardHeader
        title="Movimentações"
        description={
          <>
            Depósitos e retiradas, incluindo o que foi para os investimentos e as despesas do mês pagas por aqui. Os pagamentos a
            fornecedores também saem do saldo, mas ficam no{" "}
            <Link to="/mensal" className="text-accent hover:underline">
              Controle mensal
            </Link>
            .
          </>
        }
        actions={
          <Button size="sm" onClick={() => setDialog({})}>
            <Plus /> Movimentação
          </Button>
        }
      />
      <QueryState query={entries}>
        {(data) =>
          data.data.length === 0 ? (
            <EmptyState
              icon={ArrowLeftRight}
              title="Nenhuma movimentação"
              description="Lancem aqui cada depósito que vocês fazem para o casamento e cada retirada que não seja pagamento a fornecedor."
              action={
                <Button onClick={() => setDialog({})}>
                  <Plus /> Lançar a primeira movimentação
                </Button>
              }
            />
          ) : (
            <>
              <Table>
                <thead>
                  <tr>
                    <Th>Data</Th>
                    <Th>Tipo</Th>
                    <Th>Descrição</Th>
                    <Th numeric>Valor</Th>
                    <Th>
                      <span className="sr-only">Ações</span>
                    </Th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((entry) => (
                    <Tr key={entry.id}>
                      <Td className="whitespace-nowrap">{formatDate(entry.occurred_on)}</Td>
                      <Td className="whitespace-nowrap">{ENTRY_KINDS[entry.kind]}</Td>
                      <Td>
                        <span className="flex flex-wrap items-center gap-2">
                          {entry.description ?? <span className="text-muted">—</span>}
                          {entry.origin === "investment" && <Badge tone="info">Investimento</Badge>}
                          {entry.origin === "bill" && <Badge tone="info">Despesa do mês</Badge>}
                          {entry.reconciled && <Badge tone="positive">Conciliado</Badge>}
                        </span>
                      </Td>
                      <Td numeric className="font-medium">
                        {/* The sign says which way the money went; the color only repeats it. */}
                        <Money signed cents={entry.kind === "deposit" ? entry.amount_cents : -entry.amount_cents} />
                      </Td>
                      <Td>
                        {/* The cash side of an investment movement or of a bill payment is undone where it was made. */}
                        {entry.origin ? (
                          <span className="block text-right text-xs text-muted">
                            {entry.origin === "investment" ? "Alterem no investimento" : "Alterem no controle mensal"}
                          </span>
                        ) : (
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Editar ${ENTRY_KINDS[entry.kind].toLowerCase()} de ${formatDate(entry.occurred_on)}`}
                              onClick={() => setDialog({ record: entry })}
                            >
                              <Pencil />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Excluir ${ENTRY_KINDS[entry.kind].toLowerCase()} de ${formatDate(entry.occurred_on)}`}
                              onClick={() => setDeleting(entry)}
                            >
                              <Trash2 />
                            </Button>
                          </div>
                        )}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
              {data.meta && <Pager page={data.meta.page} per={data.meta.per} total={data.meta.total} onPage={setPage} />}
            </>
          )
        }
      </QueryState>

      {dialog && <EntryDialog editing={dialog} account={account} onClose={() => setDialog(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={() => setDeleting(null)}
        title="Excluir esta movimentação?"
        description={
          deleting &&
          `${ENTRY_KINDS[deleting.kind]} de ${formatCents(deleting.amount_cents)} em ${formatDate(deleting.occurred_on)}. O saldo da conta é recalculado sem ela.`
        }
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </Card>
  );
}

// --- checked balances -----------------------------------------------------------

function SnapshotDialog({ editing, account, onClose }: { editing: { record?: BalanceSnapshot }; account: Account; onClose: () => void }) {
  const record = editing.record;
  const today = todayISO();
  const [observedOn, setObservedOn] = useState(record?.observed_on ?? today);
  // Not useMoneyField: an overdrawn account has a negative balance, so the
  // text keeps its minus sign and is parsed here.
  const [balanceText, setBalanceText] = useState(() => centsToInput(record?.balance_cents));
  const [note, setNote] = useState(record?.note ?? "");
  const balanceCents = parseCents(balanceText);

  const save = useApiMutation(
    () => {
      const body = { observed_on: observedOn, balance_cents: balanceCents, note: orNull(note) };
      return record
        ? api.patch<BalanceSnapshot>(`/balance_snapshots/${record.id}`, body)
        : api.post<BalanceSnapshot>("/balance_snapshots", { ...body, account_id: account.id });
    },
    { toastError: false, success: record ? "Saldo conferido atualizado." : "Saldo conferido registrado.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal
      open
      onOpenChange={onClose}
      title={record ? "Editar saldo conferido" : "Informar saldo conferido"}
      description="O saldo que vocês viram no banco no fim do dia. A partir dele, a conta soma o que entrou e tira o que saiu."
      size="sm"
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Dia em que vocês olharam" hint="Só um saldo por dia em cada conta." error={fieldError(save.error, "observed_on")}>
          <Input type="date" required max={today} value={observedOn} onChange={(event) => setObservedOn(event.target.value)} />
        </Field>
        <Field
          label="Saldo"
          hint="Se a conta estava no negativo, comecem com o sinal de menos."
          error={fieldError(save.error, "balance_cents") ?? (balanceText.trim() !== "" && balanceCents === null ? "Digitem um valor, como 15.000,00." : undefined)}
        >
          {/* inputMode "text": the decimal keypad of a phone has no minus key. */}
          <MoneyInput
            required
            autoFocus
            inputMode="text"
            value={balanceText}
            // Phones and pasted text often bring a typographic minus; parseCents only knows "-".
            onChange={(value) => setBalanceText(value.replace(/[−–]/g, "-"))}
          />
        </Field>
        <Field label="Observação" optional error={fieldError(save.error, "note")}>
          <Input maxLength={200} placeholder="Extrato de janeiro" value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending || balanceCents === null}>
            Salvar
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

function SnapshotsSection({ account }: { account: Account }) {
  // The list endpoint returns every account's snapshots unless account_id is given.
  const snapshots = useApiQuery<BalanceSnapshot[]>(["balance_snapshots"], "/balance_snapshots", { account_id: account.id });

  const [dialog, setDialog] = useState<Editing<BalanceSnapshot>>(null);
  const [deleting, setDeleting] = useState<BalanceSnapshot | null>(null);

  const remove = useApiMutation((snapshot: BalanceSnapshot) => api.delete(`/balance_snapshots/${snapshot.id}`), {
    success: "Saldo conferido excluído.",
    onSuccess: () => setDeleting(null),
  });

  return (
    <Card>
      <CardHeader
        title="Saldos conferidos"
        description="O que vocês leram no banco, dia a dia. O saldo da conta sempre parte do mais recente, e é ele que traz o rendimento real para cá."
        actions={
          <Button size="sm" variant="secondary" onClick={() => setDialog({})}>
            <Plus /> Saldo conferido
          </Button>
        }
      />
      <QueryState query={snapshots}>
        {(data) =>
          data.length === 0 ? (
            <EmptyState
              icon={Scale}
              title="Nenhum saldo conferido"
              description="Sem ele, a conta é contada a partir de zero. Abram o aplicativo do banco e informem quanto há na conta hoje."
              action={
                <Button onClick={() => setDialog({})}>
                  <Plus /> Informar o saldo
                </Button>
              }
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Data</Th>
                  <Th numeric>Saldo</Th>
                  <Th>Observação</Th>
                  <Th>
                    <span className="sr-only">Ações</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {data.map((snapshot) => (
                  <Tr key={snapshot.id}>
                    <Td className="whitespace-nowrap">{formatDate(snapshot.observed_on)}</Td>
                    <Td numeric className="font-medium">
                      <Money cents={snapshot.balance_cents} className={snapshot.balance_cents < 0 ? "text-danger" : undefined} />
                    </Td>
                    <Td>{snapshot.note ?? <span className="text-muted">—</span>}</Td>
                    <Td>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Editar saldo de ${formatDate(snapshot.observed_on)}`}
                          onClick={() => setDialog({ record: snapshot })}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Excluir saldo de ${formatDate(snapshot.observed_on)}`}
                          onClick={() => setDeleting(snapshot)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )
        }
      </QueryState>

      {dialog && <SnapshotDialog editing={dialog} account={account} onClose={() => setDialog(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={() => setDeleting(null)}
        title="Excluir este saldo conferido?"
        description={
          deleting &&
          `Saldo de ${formatCents(deleting.balance_cents)} em ${formatDate(deleting.observed_on)}. O saldo da conta passa a ser contado a partir do saldo conferido anterior, ou de zero se não houver outro.`
        }
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </Card>
  );
}

// --- page -------------------------------------------------------------------------

export function AccountDetailPage() {
  const { id = "" } = useParams();
  const account = useApiQuery<Account>(["accounts", id], `/accounts/${encodeURIComponent(id)}`);

  return (
    <>
      <Link to="/contas" className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-accent">
        <ArrowLeft className="size-4" /> Contas
      </Link>

      <QueryState query={account}>
        {(data) => (
          <>
            <PageHeader title={data.name} description={[ACCOUNT_KINDS[data.kind], data.institution].filter(Boolean).join(" · ")} />
            <div className="space-y-6">
              <Card className="px-5 py-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="grid flex-1 grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-3">
                    {data.balance_cents === null ? (
                      <Stat label="Saldo em conta" value={<span className="text-ink-soft">Sem saldo informado</span>} />
                    ) : (
                      <Stat
                        label="Saldo em conta"
                        value={formatCents(data.balance_cents)}
                        tone={data.balance_cents < 0 ? "danger" : undefined}
                        hint={
                          data.snapshot_on
                            ? `calculado a partir do saldo conferido em ${formatDate(data.snapshot_on)}`
                            : "Sem saldo conferido: a conta está sendo contada a partir de zero."
                        }
                      />
                    )}
                    <Stat label="Investido" value={formatCents(data.invested_cents)} hint="Soma dos investimentos ativos desta conta" />
                    <Stat label="Total" value={formatCents((data.balance_cents ?? 0) + data.invested_cents)} hint="Saldo em conta mais investido" />
                  </div>
                  {data.archived && <Badge>Arquivada</Badge>}
                </div>
                <p className="mt-4 max-w-2xl border-t border-line pt-4 text-sm text-ink-soft">
                  O saldo em conta é o último saldo conferido, mais os depósitos, menos as retiradas e os pagamentos feitos depois dele. O
                  que está investido é contado à parte e nunca entra nesse saldo.
                </p>
              </Card>

              <InvestmentsSection key={`investments-${data.id}`} account={data} />
              <EntriesSection key={`entries-${data.id}`} account={data} />
              <SnapshotsSection key={`snapshots-${data.id}`} account={data} />
            </div>
          </>
        )}
      </QueryState>
    </>
  );
}
