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
import { ACCOUNT_KINDS, YIELD_KINDS, yieldLabel } from "@/lib/labels";
import { formatCents, parseCents } from "@/lib/money";
import type { Account, AccountKind, YieldKind } from "@/lib/types";

// A dialog is either closed (null), creating, or editing one record.
type Editing<T> = { record?: T } | null;

// The API accepts a rate up to 1000% (accounts.yield_rate_bps in 0..100_000).
const MAX_BPS = 100_000;

/**
 * "110" -> 11000, "12,5" -> 1250: a percentage typed by a person, in basis
 * points. Percent × 100 is the same arithmetic as reais × 100, so the parser
 * that reads the digits of an amount gives the exact integer with no parseFloat.
 */
function parseBps(text: string): number | null {
  const bps = parseCents(text);
  return bps !== null && bps >= 0 && bps <= MAX_BPS ? bps : null;
}

/** 11000 -> "110", 1250 -> "12,5", for the input. */
function bpsToInput(bps: number): string {
  const fraction = String(bps % 100).padStart(2, "0").replace(/0+$/, "");
  return `${Math.floor(bps / 100)}${fraction ? `,${fraction}` : ""}`;
}

function AccountDialog({ editing, onClose }: { editing: { record?: Account }; onClose: () => void }) {
  const record = editing.record;
  const [name, setName] = useState(record?.name ?? "");
  const [kind, setKind] = useState<AccountKind>(record?.kind ?? "checking");
  const [institution, setInstitution] = useState(record?.institution ?? "");
  const [yieldKind, setYieldKind] = useState<YieldKind>(record?.yield_kind ?? "none");
  const [rateText, setRateText] = useState(record && record.yield_kind !== "none" ? bpsToInput(record.yield_rate_bps) : "");
  const contribution = useMoneyField(record?.monthly_contribution_cents);
  const opening = useMoneyField();

  const rateBps = yieldKind === "none" ? 0 : parseBps(rateText);
  // An empty contribution means the couple saves nothing in this account.
  const contributionCents = contribution.text.trim() === "" ? 0 : contribution.cents;
  const openingInvalid = opening.text.trim() !== "" && opening.cents === null;

  const save = useApiMutation(
    () => {
      const body = {
        name,
        kind,
        institution: institution.trim() === "" ? null : institution.trim(),
        yield_kind: yieldKind,
        yield_rate_bps: rateBps,
        monthly_contribution_cents: contributionCents,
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
          <Input required autoFocus maxLength={80} placeholder="Reserva do casamento" value={name} onChange={(event) => setName(event.target.value)} />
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
          <Field label="Rendimento" error={fieldError(save.error, "yield_kind")}>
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
          label="Quanto vocês guardam nesta conta por mês"
          optional
          hint="Entra na projeção de caixa como aporte mensal."
          error={fieldError(save.error, "monthly_contribution_cents")}
        >
          <MoneyInput value={contribution.text} onChange={contribution.setText} />
        </Field>
        {!record && (
          <Field
            label="Saldo hoje"
            optional
            hint="Quanto há na conta agora. Vira o primeiro saldo conferido; dá para informar depois."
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
          <Button type="submit" disabled={save.isPending || rateBps === null || contributionCents === null || openingInvalid}>
            Salvar
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

function AccountCard({
  account,
  busy,
  onEdit,
  onArchive,
  onDelete,
}: {
  account: Account;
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
            <p className="text-xs font-medium tracking-wide text-muted uppercase">Saldo</p>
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
            label="Saldo"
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
          <dt className="text-xs text-muted">Rendimento</dt>
          <dd className="mt-0.5">{yieldLabel(account.yield_kind, account.yield_rate_bps)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Aporte mensal</dt>
          <dd className="tabular mt-0.5">
            {account.monthly_contribution_cents > 0 ? formatCents(account.monthly_contribution_cents) : <span className="text-muted">Nenhum</span>}
          </dd>
        </div>
      </dl>

      <div className="border-t border-line px-5 py-3">
        <Link to={detail} className="text-sm text-accent hover:underline">
          Movimentações e saldos conferidos
        </Link>
      </div>
    </Card>
  );
}

export function AccountsPage() {
  const accounts = useApiQuery<Account[]>(["accounts"], "/accounts");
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
        description="Onde está o dinheiro do casamento: quanto há em cada conta, quanto rende e quanto vocês guardam por mês."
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
                  description="Cadastrem a conta, a poupança ou o investimento onde o dinheiro do casamento está guardado. É daí que sai a projeção de caixa."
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
          const total = active.reduce((sum, account) => sum + (account.balance_cents ?? 0), 0);
          const monthly = active.reduce((sum, account) => sum + account.monthly_contribution_cents, 0);

          return (
            <div className="space-y-5">
              <Card className="grid grid-cols-1 gap-x-6 gap-y-5 px-5 py-5 sm:grid-cols-2">
                <Stat
                  label="Saldo total"
                  value={formatCents(total)}
                  tone={total < 0 ? "danger" : undefined}
                  hint={active.length === 1 ? "1 conta ativa" : `Soma de ${active.length} contas ativas`}
                />
                <Stat label="Guardado por mês" value={formatCents(monthly)} hint="Soma dos aportes mensais" />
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
        description="Os saldos conferidos da conta são excluídos junto. Uma conta com movimentações, pagamentos ou extratos não pode ser excluída: nesse caso, arquivem."
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </>
  );
}
