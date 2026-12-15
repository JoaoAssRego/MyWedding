import { Archive, ArchiveRestore, Landmark, Pencil, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, Input, MoneyInput, Select, useMoneyField } from "@/components/ui/form";
import { Badge, Card, EmptyState, PageHeader, QueryState, Stat } from "@/components/ui/layout";
import { useToast } from "@/components/ui/toast";
import { api, fieldError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { useApiMutation, useApiQuery } from "@/lib/hooks";
import { ACCOUNT_KINDS } from "@/lib/labels";
import { formatCents } from "@/lib/money";
import type { Account, AccountKind, Investment } from "@/lib/types";

// A dialog is either closed (null), creating, or editing one record.
type Editing<T> = { record?: T } | null;

function AccountDialog({ editing, onClose }: { editing: { record?: Account }; onClose: () => void }) {
  const record = editing.record;
  const [name, setName] = useState(record?.name ?? "");
  const [kind, setKind] = useState<AccountKind>(record?.kind ?? "checking");
  const [institution, setInstitution] = useState(record?.institution ?? "");
  const opening = useMoneyField();

  const openingInvalid = opening.text.trim() !== "" && opening.cents === null;

  const save = useApiMutation(
    () => {
      const body = {
        name,
        kind,
        institution: institution.trim() === "" ? null : institution.trim(),
      };
      return record
        ? api.patch<Account>(`/accounts/${record.id}`, body)
        : api.post<Account>("/accounts", { ...body, opening_balance_cents: opening.cents });
    },
    { toastError: false, success: record ? "Conta atualizada." : "Conta criada.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal open onOpenChange={onClose} title={record ? "Editar conta" : "Nova conta"}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nome" error={fieldError(save.error, "name")}>
          <Input required autoFocus maxLength={80} placeholder="Nubank, Conta do casal…" value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tipo" error={fieldError(save.error, "kind")}>
            <Select required value={kind} onChange={(event) => setKind(event.target.value as AccountKind)}>
              {Object.entries(ACCOUNT_KINDS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Banco ou corretora" optional error={fieldError(save.error, "institution")}>
            <Input maxLength={80} placeholder="Nubank, Itaú, XP…" value={institution} onChange={(event) => setInstitution(event.target.value)} />
          </Field>
        </div>
        {!record && (
          <Field
            label="Saldo em conta hoje"
            optional
            hint="Só o dinheiro parado na conta. O que está investido entra depois, como um investimento dentro dela."
            error={fieldError(save.error, "opening_balance_cents", "balance_cents") ?? (openingInvalid ? "Digitem um valor, como 15.000,00." : undefined)}
          >
            <MoneyInput value={opening.text} onChange={opening.setText} />
          </Field>
        )}
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending || openingInvalid}>
            Salvar
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

function AccountCard({
  account,
  investments,
  busy,
  onEdit,
  onArchive,
  onDelete,
}: {
  account: Account;
  /** The account's active investments. */
  investments: Investment[];
  busy: boolean;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const detail = `/contas/${account.id}`;

  return (
    <Card className={cn("flex flex-col", account.archived && "bg-paper shadow-none")}>
      <div className="flex items-start justify-between gap-3 px-5 pt-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="min-w-0 text-lg break-words">
              <Link to={detail} className="hover:text-accent hover:underline">
                {account.name}
              </Link>
            </h2>
            {account.archived && <Badge>Arquivada</Badge>}
          </div>
          <p className="mt-0.5 text-sm text-ink-soft">
            {ACCOUNT_KINDS[account.kind]}
            {account.institution ? ` · ${account.institution}` : ""}
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button variant="ghost" size="icon" aria-label={`Editar ${account.name}`} onClick={onEdit}>
            <Pencil />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={account.archived ? `Reativar ${account.name}` : `Arquivar ${account.name}`}
            title={account.archived ? "Reativar" : "Arquivar"}
            disabled={busy}
            onClick={onArchive}
          >
            {account.archived ? <ArchiveRestore /> : <Archive />}
          </Button>
          <Button variant="ghost" size="icon" aria-label={`Excluir ${account.name}`} onClick={onDelete}>
            <Trash2 />
          </Button>
        </div>
      </div>

      <div className="flex-1 px-5 py-4">
        {account.balance_cents === null ? (
          <>
            <p className="text-xs font-medium tracking-wide text-muted uppercase">Saldo em conta</p>
            <p className="mt-1 font-display text-xl text-ink-soft">Sem saldo informado</p>
            <p className="mt-0.5 text-xs text-ink-soft">
              Informem quanto há na conta na{" "}
              <Link to={detail} className="text-accent hover:underline">
                página da conta
              </Link>
              .
            </p>
          </>
        ) : (
          <Stat
            label="Saldo em conta"
            value={formatCents(account.balance_cents)}
            tone={account.balance_cents < 0 ? "danger" : undefined}
            hint={
              account.snapshot_on ? (
                `saldo calculado a partir do saldo conferido em ${formatDate(account.snapshot_on)}`
              ) : (
                // Without a snapshot the API counts from zero, so the figure is only the movements.
                <>
                  Sem saldo informado: a conta está sendo contada a partir de zero. Informem o saldo na{" "}
                  <Link to={detail} className="text-accent hover:underline">
                    página da conta
                  </Link>
                  .
                </>
              )
            }
          />
        )}
      </div>

      <dl className="grid grid-cols-2 gap-4 border-t border-line px-5 py-3 text-sm">
        <div>
          <dt className="text-xs text-muted">Investido</dt>
          <dd className="tabular mt-0.5">
            {investments.length > 0 ? formatCents(account.invested_cents) : <span className="text-muted">Nada</span>}
          </dd>
          {investments.length > 0 && (
            <dd className="mt-0.5 text-xs text-ink-soft">
              {investments.length === 1 ? investments[0]!.name : `${investments.length} investimentos`}
            </dd>
          )}
        </div>
        <div>
          <dt className="text-xs text-muted">Total nesta conta</dt>
          <dd className="tabular mt-0.5 font-medium">{formatCents((account.balance_cents ?? 0) + account.invested_cents)}</dd>
        </div>
      </dl>

      <div className="border-t border-line px-5 py-3">
        <Link to={detail} className="text-sm text-accent hover:underline">
          Investimentos, movimentações e saldos conferidos
        </Link>
      </div>
    </Card>
  );
}

export function AccountsPage() {
  const accounts = useApiQuery<Account[]>(["accounts"], "/accounts");
  // Only for the names and the monthly contributions; the totals come with each account.
  const investments = useApiQuery<Investment[]>(["investments"], "/investments");
  const held = (investments.data ?? []).filter((investment) => !investment.archived);
  const toast = useToast();

  const [dialog, setDialog] = useState<Editing<Account>>(null);
  const [deleting, setDeleting] = useState<Account | null>(null);

  const archive = useApiMutation(
    (input: { account: Account; archived: boolean }) => api.patch<Account>(`/accounts/${input.account.id}`, { archived: input.archived }),
    { onSuccess: (_data, input) => toast.success(input.archived ? "Conta arquivada." : "Conta reativada.") },
  );
  const remove = useApiMutation((account: Account) => api.delete(`/accounts/${account.id}`), {
    success: "Conta excluída.",
    onSuccess: () => setDeleting(null),
  });

  function cards(list: Account[]) {
    return (
      <div className="grid gap-4 md:grid-cols-2">
        {list.map((account) => (
          <AccountCard
            key={account.id}
            account={account}
            investments={held.filter((investment) => investment.account_id === account.id)}
            busy={archive.isPending}
            onEdit={() => setDialog({ record: account })}
            onArchive={() => archive.mutate({ account, archived: !account.archived })}
            onDelete={() => setDeleting(account)}
          />
        ))}
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Contas"
        description="Onde está o dinheiro do casamento: o saldo de cada conta e, dentro dela, o que está investido."
        actions={
          <Button onClick={() => setDialog({})}>
            <Plus /> Conta
          </Button>
        }
      />

      <QueryState query={accounts}>
        {(data) => {
          if (data.length === 0) {
            return (
              <Card>
                <EmptyState
                  icon={Landmark}
                  title="Nenhuma conta ainda"
                  description="Cadastrem a conta e o saldo que há nela hoje. Os investimentos (CDB, caixinha, Tesouro) entram depois, dentro da conta. É daí que sai a projeção de caixa."
                  action={
                    <Button onClick={() => setDialog({})}>
                      <Plus /> Cadastrar a primeira conta
                    </Button>
                  }
                />
              </Card>
            );
          }

          const active = data.filter((account) => !account.archived);
          const archived = data.filter((account) => account.archived);
          const cash = active.reduce((sum, account) => sum + (account.balance_cents ?? 0), 0);
          const invested = active.reduce((sum, account) => sum + account.invested_cents, 0);
          const activeIds = new Set(active.map((account) => account.id));
          const monthly = held
            .filter((investment) => activeIds.has(investment.account_id))
            .reduce((sum, investment) => sum + investment.monthly_contribution_cents, 0);

          return (
            <div className="space-y-5">
              <Card className="grid grid-cols-2 gap-x-6 gap-y-5 px-5 py-5 lg:grid-cols-4">
                <Stat
                  label="Saldo em conta"
                  value={formatCents(cash)}
                  tone={cash < 0 ? "danger" : undefined}
                  hint={active.length === 1 ? "1 conta ativa" : `Soma de ${active.length} contas ativas`}
                />
                <Stat label="Investido" value={formatCents(invested)} hint="O que está aplicado dentro das contas" />
                <Stat label="Total" value={formatCents(cash + invested)} tone={cash + invested < 0 ? "danger" : undefined} hint="Saldo em conta mais investido" />
                <Stat label="Guardado por mês" value={formatCents(monthly)} hint="Soma dos aportes mensais dos investimentos" />
              </Card>

              {active.length === 0 ? (
                <p className="text-sm text-ink-soft">Nenhuma conta ativa. Reativem uma conta arquivada ou criem outra.</p>
              ) : (
                cards(active)
              )}

              {archived.length > 0 && (
                <section className="space-y-3 pt-2">
                  <div>
                    <h2 className="text-lg text-ink-soft">Arquivadas</h2>
                    <p className="text-sm text-ink-soft">Ficam fora do saldo total e da projeção de caixa.</p>
                  </div>
                  {cards(archived)}
                </section>
              )}
            </div>
          );
        }}
      </QueryState>

      {dialog && <AccountDialog editing={dialog} onClose={() => setDialog(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={() => setDeleting(null)}
        title={`Excluir ${deleting?.name ?? "conta"}?`}
        description="Os saldos conferidos da conta são excluídos junto. Uma conta com investimentos, movimentações, pagamentos ou extratos não pode ser excluída: nesse caso, arquivem."
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </>
  );
}
