import { Archive, ArchiveRestore, ArrowDownToLine, ArrowUpFromLine, History, Pencil, PiggyBank, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Money } from "@/components/domain";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Modal, ModalActions } from "@/components/ui/dialog";
import { Checkbox, Field, FormError, Input, MoneyInput, Select, useMoneyField } from "@/components/ui/form";
import { Badge, Card, CardHeader, EmptyState, Pager, QueryState, Table, Td, Th, Tr } from "@/components/ui/layout";
import { useToast } from "@/components/ui/toast";
import { api, fieldError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate, todayISO } from "@/lib/dates";
import { useApiMutation, useApiPage, useApiQuery } from "@/lib/hooks";
import { INVESTMENT_ENTRY_KINDS, INVESTMENT_KINDS, YIELD_KINDS, yieldLabel } from "@/lib/labels";
import { bpsToInput, formatCents, parseBps } from "@/lib/money";
import type { Account, Investment, InvestmentEntry, InvestmentKind, YieldKind } from "@/lib/types";

// --- create and edit ---------------------------------------------------------------

function InvestmentDialog({ record, account, onClose }: { record?: Investment; account: Account; onClose: () => void }) {
  const [name, setName] = useState(record?.name ?? "");
  const [kind, setKind] = useState<InvestmentKind>(record?.kind ?? "cdb");
  const [yieldKind, setYieldKind] = useState<YieldKind>(record?.yield_kind ?? "cdi_percent");
  const [rateText, setRateText] = useState(record && record.yield_kind !== "none" ? bpsToInput(record.yield_rate_bps) : "");
  const contribution = useMoneyField(record?.monthly_contribution_cents);
  const opening = useMoneyField();

  const rateBps = yieldKind === "none" ? 0 : parseBps(rateText);
  // An empty contribution means nothing is added to this investment every month.
  const contributionCents = contribution.text.trim() === "" ? 0 : contribution.cents;
  const openingInvalid = opening.text.trim() !== "" && opening.cents === null;

  const save = useApiMutation(
    () => {
      const body = { name, kind, yield_kind: yieldKind, yield_rate_bps: rateBps, monthly_contribution_cents: contributionCents };
      return record
        ? api.patch<Investment>(`/investments/${record.id}`, body)
        : api.post<Investment>("/investments", { ...body, account_id: account.id, opening_balance_cents: opening.cents });
    },
    { toastError: false, success: record ? "Investimento atualizado." : "Investimento criado.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal
      open
      onOpenChange={onClose}
      title={record ? "Editar investimento" : "Novo investimento"}
      description={`Fica dentro da conta ${account.name}, separado do saldo dela.`}
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome" error={fieldError(save.error, "name")}>
            <Input required autoFocus maxLength={80} placeholder="Caixinha do casamento" value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="Tipo" error={fieldError(save.error, "kind")}>
            <Select required value={kind} onChange={(event) => setKind(event.target.value as InvestmentKind)}>
              {Object.entries(INVESTMENT_KINDS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Rendimento" hint="Usado só para projetar o futuro." error={fieldError(save.error, "yield_kind")}>
            <Select required value={yieldKind} onChange={(event) => setYieldKind(event.target.value as YieldKind)}>
              {Object.entries(YIELD_KINDS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          {yieldKind !== "none" && (
            <Field
              label={yieldKind === "cdi_percent" ? "Percentual do CDI" : "Taxa ao ano"}
              hint={yieldKind === "cdi_percent" ? "Ex.: 110 para 110% do CDI." : "Ex.: 12,5 para 12,5% ao ano."}
              error={
                fieldError(save.error, "yield_rate_bps") ??
                (rateText.trim() !== "" && rateBps === null ? "Digitem um percentual, como 110 ou 12,5." : undefined)
              }
            >
              <div className="relative">
                <Input
                  required
                  inputMode="decimal"
                  autoComplete="off"
                  className="tabular pr-8 text-right"
                  aria-invalid={rateText.trim() !== "" && rateBps === null}
                  value={rateText}
                  onChange={(event) => setRateText(event.target.value)}
                />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted">%</span>
              </div>
            </Field>
          )}
        </div>
        <Field
          label="Quanto vocês aportam por mês"
          optional
          hint="Entra na projeção de caixa como aporte mensal."
          error={fieldError(save.error, "monthly_contribution_cents")}
        >
          <MoneyInput value={contribution.text} onChange={contribution.setText} />
        </Field>
        {!record && (
          <Field
            label="Valor investido hoje"
            optional
            hint="O que já está aplicado. Não sai do saldo da conta: esse dinheiro nunca esteve nele."
            error={fieldError(save.error, "opening_balance_cents", "amount_cents") ?? (openingInvalid ? "Digitem um valor, como 15.000,00." : undefined)}
          >
            <MoneyInput value={opening.text} onChange={opening.setText} />
          </Field>
        )}
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending || rateBps === null || contributionCents === null || openingInvalid}>
            Salvar
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

// --- deposit, withdrawal, value -----------------------------------------------------

function MoveDialog({
  investment,
  account,
  kind,
  onClose,
}: {
  investment: Investment;
  account: Account;
  kind: "deposit" | "withdrawal";
  onClose: () => void;
}) {
  const deposit = kind === "deposit";
  const amount = useMoneyField();
  const [occurredOn, setOccurredOn] = useState(todayISO());
  const [throughAccount, setThroughAccount] = useState(true);
  const [description, setDescription] = useState("");

  const save = useApiMutation(
    () =>
      api.post<InvestmentEntry>("/investment_entries", {
        investment_id: investment.id,
        kind,
        amount_cents: amount.cents,
        occurred_on: occurredOn,
        description: description.trim() === "" ? null : description.trim(),
        through_account: throughAccount,
      }),
    { toastError: false, success: deposit ? "Aporte registrado." : "Resgate registrado.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  // A checked balance already counts what moved up to its own day, so a
  // movement dated on or before it does not change the account's figure.
  const coveredBySnapshot = throughAccount && account.snapshot_on !== null && occurredOn <= account.snapshot_on;
  const overBalance = !deposit && amount.cents !== null && amount.cents > investment.balance_cents;

  return (
    <Modal
      open
      onOpenChange={onClose}
      title={deposit ? `Aportar em ${investment.name}` : `Resgatar de ${investment.name}`}
      description={`Hoje o investimento tem ${formatCents(investment.balance_cents)}.`}
      size="sm"
    >
      <form onSubmit={submit} className="space-y-4">
        <Field
          label="Valor"
          error={fieldError(save.error, "amount_cents") ?? (overBalance ? "Maior que o valor do investimento." : undefined)}
        >
          <MoneyInput required autoFocus value={amount.text} onChange={amount.setText} />
        </Field>
        <Field label="Data" error={fieldError(save.error, "occurred_on")}>
          <Input type="date" required value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} />
        </Field>
        <Checkbox
          label={deposit ? `O dinheiro sai do saldo de ${account.name}` : `O dinheiro volta para o saldo de ${account.name}`}
          hint={
            deposit
              ? "Lança também a retirada na conta. Desmarquem se o dinheiro veio de fora."
              : "Lança também o depósito na conta. Desmarquem se o dinheiro foi para outro lugar."
          }
          checked={throughAccount}
          onChange={(event) => setThroughAccount(event.target.checked)}
        />
        {coveredBySnapshot && (
          <p className="rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">
            A conta tem saldo conferido em {formatDate(account.snapshot_on)}, que já conta o que se moveu até esse dia. O saldo da conta só
            muda com esta movimentação se a data for depois dele.
          </p>
        )}
        <Field label="Descrição" optional error={fieldError(save.error, "description")}>
          <Input maxLength={200} placeholder={deposit ? "Aporte do mês" : "Para pagar o buffet"} value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending || amount.cents === null || amount.cents <= 0 || overBalance}>
            {deposit ? "Aportar" : "Resgatar"}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

function ValueDialog({ investment, onClose }: { investment: Investment; onClose: () => void }) {
  const today = todayISO();
  const value = useMoneyField(investment.balance_cents);
  const [observedOn, setObservedOn] = useState(today);

  const save = useApiMutation(
    () => api.post<Investment>(`/investments/${investment.id}/value`, { value_cents: value.cents, observed_on: observedOn }),
    { toastError: false, success: "Valor atualizado.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  const difference = value.cents === null || observedOn !== today ? null : value.cents - investment.balance_cents;

  return (
    <Modal
      open
      onOpenChange={onClose}
      title={`Atualizar o valor de ${investment.name}`}
      description="O valor que o banco ou a corretora mostra. A diferença para o que está registrado aqui vira rendimento."
      size="sm"
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Valor do investimento" error={fieldError(save.error, "value_cents")}>
          <MoneyInput required autoFocus value={value.text} onChange={value.setText} />
        </Field>
        <Field label="Dia em que vocês olharam" error={fieldError(save.error, "observed_on")}>
          <Input type="date" required max={today} value={observedOn} onChange={(event) => setObservedOn(event.target.value)} />
        </Field>
        {difference !== null && difference !== 0 && (
          <p className="text-sm text-ink-soft">
            {difference > 0 ? "Rendeu " : "Perdeu "}
            <Money cents={Math.abs(difference)} className={cn("font-medium", difference > 0 ? "text-positive" : "text-danger")} /> desde o
            último registro.
          </p>
        )}
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending || value.cents === null || value.cents < 0}>
            Salvar
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

// --- ledger ---------------------------------------------------------------------------

function LedgerDialog({ investment, onClose }: { investment: Investment; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const entries = useApiPage<InvestmentEntry>(["investment_entries"], "/investment_entries", { investment_id: investment.id, page });
  const rows = entries.data?.data ?? [];
  const [deleting, setDeleting] = useState<InvestmentEntry | null>(null);

  const remove = useApiMutation((entry: InvestmentEntry) => api.delete(`/investment_entries/${entry.id}`), {
    success: "Movimentação desfeita.",
    onSuccess: () => {
      // Deleting the only row of the last page would leave an empty page behind.
      if (rows.length === 1 && page > 1) setPage(page - 1);
      setDeleting(null);
    },
  });

  return (
    <Modal
      open
      onOpenChange={onClose}
      title={`Histórico de ${investment.name}`}
      description="O valor do investimento é a soma destas linhas: aportes, menos resgates, mais rendimento."
      size="lg"
    >
      <QueryState query={entries}>
        {(data) =>
          data.data.length === 0 ? (
            <p className="py-6 text-center text-sm text-ink-soft">Nenhuma movimentação ainda.</p>
          ) : (
            <div className="-mx-6 -my-5">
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
                      <Td className="whitespace-nowrap">{INVESTMENT_ENTRY_KINDS[entry.kind]}</Td>
                      <Td>
                        <span className="flex flex-wrap items-center gap-2">
                          {entry.description ?? <span className="text-muted">—</span>}
                          {entry.through_account && <Badge tone="info">Pela conta</Badge>}
                        </span>
                      </Td>
                      <Td numeric className="font-medium">
                        <Money signed cents={entry.signed_cents} />
                      </Td>
                      <Td>
                        <div className="flex justify-end">
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Desfazer ${INVESTMENT_ENTRY_KINDS[entry.kind].toLowerCase()} de ${formatDate(entry.occurred_on)}`}
                            onClick={() => setDeleting(entry)}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
              {data.meta && <Pager page={data.meta.page} per={data.meta.per} total={data.meta.total} onPage={setPage} />}
            </div>
          )
        }
      </QueryState>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={() => setDeleting(null)}
        title="Desfazer esta movimentação?"
        confirmLabel="Desfazer"
        description={
          deleting && (
            <>
              {INVESTMENT_ENTRY_KINDS[deleting.kind]} de {formatCents(deleting.amount_cents)} em {formatDate(deleting.occurred_on)}.
              {deleting.through_account && " A movimentação correspondente na conta é desfeita junto."}
            </>
          )
        }
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </Modal>
  );
}

// --- one investment -----------------------------------------------------------------------

type Action = { investment: Investment; mode: "edit" | "deposit" | "withdrawal" | "value" | "ledger" | "delete" };

function InvestmentRow({ investment, busy, onAction, onArchive }: { investment: Investment; busy: boolean; onAction: (mode: Action["mode"]) => void; onArchive: () => void }) {
  return (
    <li className={cn("border-b border-line px-5 py-4 last:border-b-0", investment.archived && "bg-paper")}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="min-w-0 text-base font-medium break-words">{investment.name}</h3>
            {investment.archived && <Badge>Arquivado</Badge>}
          </div>
          <p className="mt-0.5 text-sm text-ink-soft">
            {INVESTMENT_KINDS[investment.kind]} · {yieldLabel(investment.yield_kind, investment.yield_rate_bps)}
            {investment.monthly_contribution_cents > 0 && <> · aporte de {formatCents(investment.monthly_contribution_cents)} por mês</>}
          </p>
        </div>
        <div className="text-right">
          <p className="tabular font-display text-xl">{formatCents(investment.balance_cents)}</p>
          <p className="mt-0.5 text-xs text-ink-soft">
            {investment.earned_cents !== 0 && (
              <>
                {investment.earned_cents > 0 ? "rendeu " : "perdeu "}
                <Money cents={Math.abs(investment.earned_cents)} className={investment.earned_cents > 0 ? "text-positive" : "text-danger"} />
                {" · "}
              </>
            )}
            {investment.valued_on ? `valor conferido em ${formatDate(investment.valued_on)}` : "valor ainda não conferido"}
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!investment.archived && (
          <>
            <Button size="sm" variant="secondary" onClick={() => onAction("deposit")}>
              <ArrowDownToLine /> Aportar
            </Button>
            <Button size="sm" variant="secondary" disabled={investment.balance_cents <= 0} onClick={() => onAction("withdrawal")}>
              <ArrowUpFromLine /> Resgatar
            </Button>
            <Button size="sm" variant="secondary" onClick={() => onAction("value")}>
              <RefreshCw /> Atualizar valor
            </Button>
          </>
        )}
        <Button size="sm" variant="ghost" onClick={() => onAction("ledger")}>
          <History /> Histórico
        </Button>
        <span className="ml-auto flex gap-1">
          <Button variant="ghost" size="icon" aria-label={`Editar ${investment.name}`} onClick={() => onAction("edit")}>
            <Pencil />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={investment.archived ? `Reativar ${investment.name}` : `Arquivar ${investment.name}`}
            title={investment.archived ? "Reativar" : "Arquivar"}
            disabled={busy}
            onClick={onArchive}
          >
            {investment.archived ? <ArchiveRestore /> : <Archive />}
          </Button>
          <Button variant="ghost" size="icon" aria-label={`Excluir ${investment.name}`} onClick={() => onAction("delete")}>
            <Trash2 />
          </Button>
        </span>
      </div>
    </li>
  );
}

/** What is invested through one account: its own list, apart from the account's cash. */
export function InvestmentsSection({ account }: { account: Account }) {
  const investments = useApiQuery<Investment[]>(["investments"], "/investments", { account_id: account.id });
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const close = () => setAction(null);

  const archive = useApiMutation(
    (input: { investment: Investment; archived: boolean }) => api.patch<Investment>(`/investments/${input.investment.id}`, { archived: input.archived }),
    { onSuccess: (_data, input) => toast.success(input.archived ? "Investimento arquivado." : "Investimento reativado.") },
  );
  const remove = useApiMutation((investment: Investment) => api.delete(`/investments/${investment.id}`), {
    success: "Investimento excluído.",
    onSuccess: close,
  });

  // The dialogs show live figures: after a deposit, the row in the cache is the fresh one.
  const current = action && (investments.data?.find((investment) => investment.id === action.investment.id) ?? action.investment);

  return (
    <Card>
      <CardHeader
        title="Investimentos"
        description="O que está aplicado por esta conta. Fica separado do saldo dela: cada investimento tem o seu valor, o seu rendimento e o seu aporte mensal."
        actions={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus /> Investimento
          </Button>
        }
      />
      <QueryState query={investments}>
        {(data) =>
          data.length === 0 ? (
            <EmptyState
              icon={PiggyBank}
              title="Nenhum investimento nesta conta"
              description="CDB, caixinha, Tesouro, fundo: o que rende entra aqui, com a taxa e o aporte mensal. É o que a projeção de caixa faz render."
              action={
                <Button onClick={() => setCreating(true)}>
                  <Plus /> Cadastrar um investimento
                </Button>
              }
            />
          ) : (
            <ul>
              {data.map((investment) => (
                <InvestmentRow
                  key={investment.id}
                  investment={investment}
                  busy={archive.isPending}
                  onAction={(mode) => setAction({ investment, mode })}
                  onArchive={() => archive.mutate({ investment, archived: !investment.archived })}
                />
              ))}
            </ul>
          )
        }
      </QueryState>

      {creating && <InvestmentDialog account={account} onClose={() => setCreating(false)} />}
      {current && action?.mode === "edit" && <InvestmentDialog record={current} account={account} onClose={close} />}
      {current && (action?.mode === "deposit" || action?.mode === "withdrawal") && (
        <MoveDialog investment={current} account={account} kind={action.mode} onClose={close} />
      )}
      {current && action?.mode === "value" && <ValueDialog investment={current} onClose={close} />}
      {current && action?.mode === "ledger" && <LedgerDialog investment={current} onClose={close} />}
      <ConfirmDialog
        open={action?.mode === "delete"}
        onOpenChange={close}
        title={`Excluir ${action?.investment.name ?? "investimento"}?`}
        description="O histórico do investimento é excluído junto. Se algum aporte ou resgate passou pela conta, desfaçam essas movimentações antes, ou arquivem o investimento."
        pending={remove.isPending}
        onConfirm={() => action && remove.mutate(action.investment)}
      />
    </Card>
  );
}
