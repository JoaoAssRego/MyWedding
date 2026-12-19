import { useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink, Send, Trash2, UserMinus, X } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Checkbox, Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, Card, CardHeader, PageHeader, QueryState } from "@/components/ui/layout";
import { useToast } from "@/components/ui/toast";
import { api, fieldError } from "@/lib/api";
import { formatDate } from "@/lib/dates";
import { useApiMutation, useApiQuery, useCopy, useCurrentSession } from "@/lib/hooks";
import { formatPercent, ROLES } from "@/lib/labels";
import { formatCents } from "@/lib/money";
import { SESSION_KEY } from "@/lib/queryClient";
import type { CdiInfo, Invitation, Member, Role, SessionData, User, Wedding } from "@/lib/types";

const ROLE_VALUES = Object.keys(ROLES) as Role[];
const OWNER_ONLY = "Só quem administra o casamento pode alterar estes dados.";

/** Optional text fields travel as null when left empty. */
function orNull(text: string): string | null {
  return text.trim() || null;
}

/** 1450 bps -> "14,5" */
function bpsToPercentInput(bps: number | null): string {
  if (bps === null) return "";
  return (bps / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2, useGrouping: false });
}

/** "14,5" -> 1450 bps; "" -> null (no manual rate); undefined when it is not a rate from 0 to 100. */
function parsePercentBps(text: string): number | null | undefined {
  const trimmed = text.replace("%", "").trim();
  if (trimmed === "") return null;
  if (!/^\d{1,3}([.,]\d{1,2})?$/.test(trimmed)) return undefined;
  const bps = Math.round(Number(trimmed.replace(",", ".")) * 100);
  return bps <= 10_000 ? bps : undefined;
}

// ceremony_at is an instant; <input type="datetime-local"> edits wall-clock
// time with no zone. Both conversions go through the browser's local time, so
// what the couple types is what the clock at the ceremony will show for them.

/** "2027-10-09T19:00:00.000Z" -> "2027-10-09T16:00" (in São Paulo) */
function instantToLocalInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** "2027-10-09T16:00" -> "2027-10-09T19:00:00.000Z"; "" -> null */
function localInputToInstant(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  // Built from parts: the parsing of zone-less strings by Date has varied between engines.
  const date = new Date(year ?? 0, (month ?? 1) - 1, day ?? 1, hour ?? 0, minute ?? 0);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function FormFooter({ note, children }: { note?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
      <p className="text-sm text-muted">{note}</p>
      {children}
    </div>
  );
}

// --- Casamento ---------------------------------------------------------------

const CDI_SOURCES: Record<CdiInfo["source"], (cdi: CdiInfo) => string> = {
  bcb: (cdi) => `Vem do Banco Central, com dados até ${formatDate(cdi.as_of)}.`,
  manual: () => "É a taxa manual de vocês: a do Banco Central está indisponível ou desatualizada.",
  stale: (cdi) => `É o último dado do Banco Central (${formatDate(cdi.as_of)}), já desatualizado. Informem uma taxa manual para corrigir.`,
  none: () => "Nenhuma taxa disponível: as contas atreladas ao CDI são projetadas sem rendimento. Informem uma taxa manual.",
};

function CurrentCdi() {
  const cdi = useApiQuery<CdiInfo>(["cdi"], "/cdi");
  return (
    <div className="rounded-lg bg-sunken px-4 py-3 text-sm">
      <p className="text-xs font-medium tracking-wide text-muted uppercase">CDI em uso na projeção</p>
      {cdi.data ? (
        <>
          <p className="tabular mt-1 font-display text-xl">{cdi.data.source === "none" ? "—" : `${formatPercent(cdi.data.annual_rate_percent)} a.a.`}</p>
          <p className="mt-0.5 text-xs text-ink-soft">{CDI_SOURCES[cdi.data.source](cdi.data)}</p>
        </>
      ) : (
        <p className="mt-1 text-xs text-ink-soft">{cdi.isError ? "Não foi possível consultar a taxa agora." : "Consultando…"}</p>
      )}
    </div>
  );
}

function WeddingSection({ wedding, isOwner }: { wedding: Wedding; isOwner: boolean }) {
  const [name, setName] = useState(wedding.name);
  const [date, setDate] = useState(wedding.wedding_date ?? "");
  const [alertDays, setAlertDays] = useState(String(wedding.alert_days_ahead));
  const [cdiText, setCdiText] = useState(bpsToPercentInput(wedding.manual_cdi_annual_bps));
  const cdiBps = parsePercentBps(cdiText);

  const save = useApiMutation(
    () =>
      api.patch<Wedding>("/wedding", {
        name,
        wedding_date: date || null,
        alert_days_ahead: Number(alertDays),
        manual_cdi_annual_bps: cdiBps ?? null,
      }),
    { toastError: false, success: "Casamento atualizado." },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    if (cdiBps !== undefined) save.mutate();
  }

  return (
    <Card>
      <CardHeader title="Casamento" description="O nome, a data e as regras dos avisos e da projeção." />
      <form onSubmit={submit} className="px-5 py-5">
        <fieldset disabled={!isOwner} className="min-w-0 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome do casamento" error={fieldError(save.error, "name")}>
              <Input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
            </Field>
            <Field label="Data do casamento" optional error={fieldError(save.error, "wedding_date")}>
              <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Avisar com quantos dias de antecedência"
              hint="De 1 a 60 dias antes do vencimento de cada parcela."
              error={fieldError(save.error, "alert_days_ahead")}
            >
              <Input
                type="number"
                required
                min={1}
                max={60}
                step={1}
                inputMode="numeric"
                value={alertDays}
                onChange={(event) => setAlertDays(event.target.value)}
              />
            </Field>
            <Field
              label="CDI manual (% ao ano)"
              optional
              hint="Usada quando a taxa do Banco Central não está disponível. Em branco, nenhuma taxa manual."
              error={cdiBps === undefined ? "Digitem uma taxa entre 0 e 100, como 14,5." : fieldError(save.error, "manual_cdi_annual_bps")}
            >
              <Input
                inputMode="decimal"
                autoComplete="off"
                placeholder="14,5"
                aria-invalid={cdiBps === undefined}
                value={cdiText}
                onChange={(event) => setCdiText(event.target.value)}
              />
            </Field>
          </div>
          <CurrentCdi />
          <FormError error={save.error} />
          <FormFooter note={isOwner ? undefined : OWNER_ONLY}>
            {isOwner && (
              <Button type="submit" disabled={save.isPending || cdiBps === undefined}>
                Salvar
              </Button>
            )}
          </FormFooter>
        </fieldset>
      </form>
    </Card>
  );
}

// --- Página pública ----------------------------------------------------------

function PublicPageSection({ wedding, isOwner }: { wedding: Wedding; isOwner: boolean }) {
  const copy = useCopy();
  const [enabled, setEnabled] = useState(wedding.public_enabled);
  const [slug, setSlug] = useState(wedding.slug);
  const [headline, setHeadline] = useState(wedding.public_headline ?? "");
  const [message, setMessage] = useState(wedding.public_message ?? "");
  const [venueName, setVenueName] = useState(wedding.venue_name ?? "");
  const [venueAddress, setVenueAddress] = useState(wedding.venue_address ?? "");
  const [ceremony, setCeremony] = useState(instantToLocalInput(wedding.ceremony_at));

  const save = useApiMutation(
    () =>
      api.patch<Wedding>("/wedding", {
        public_enabled: enabled,
        slug,
        public_headline: orNull(headline),
        public_message: orNull(message),
        venue_name: orNull(venueName),
        venue_address: orNull(venueAddress),
        ceremony_at: localInputToInstant(ceremony),
      }),
    { toastError: false, success: "Página pública atualizada." },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  // The address shown is the saved one: a slug still being typed leads nowhere.
  const address = `${window.location.origin}/w/${wedding.slug}`;

  return (
    <Card>
      <CardHeader
        title="Página pública"
        description="O endereço que vocês mandam aos convidados: mostra a data e o local, e recebe as confirmações de presença."
      />
      <div className="px-5 py-5">
        {wedding.public_enabled ? (
          <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg bg-sunken px-4 py-3">
            <div className="min-w-0 flex-1 basis-56">
              <p className="text-xs font-medium tracking-wide text-muted uppercase">Endereço da página</p>
              <p className="mt-0.5 font-mono text-[13px] break-all">{address}</p>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => copy(address, "Endereço copiado.")}>
                <Copy /> Copiar
              </Button>
              <Button asChild variant="secondary" size="sm">
                <a href={address} target="_blank" rel="noreferrer">
                  <ExternalLink /> Abrir
                </a>
              </Button>
            </div>
          </div>
        ) : (
          <p className="mb-5 rounded-lg bg-sunken px-4 py-3 text-sm text-ink-soft">
            A página está desligada: quem abrir o endereço vê “Página não encontrada”, e os convidados não conseguem responder.
          </p>
        )}

        <form onSubmit={submit}>
          <fieldset disabled={!isOwner} className="min-w-0 space-y-4">
            <Checkbox
              label="Página pública ligada"
              hint="Qualquer pessoa com o endereço vê a página; para responder, é preciso o código do convite."
              checked={enabled}
              onChange={(event) => setEnabled(event.target.checked)}
            />
            <Field
              label="Endereço (o trecho depois de /w/)"
              hint="Letras minúsculas, números e hífens, como ana-e-bruno. Mudar o endereço quebra os links já enviados."
              error={fieldError(save.error, "slug")}
            >
              <Input
                required
                maxLength={80}
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                title="Letras minúsculas, números e hífens; sem hífen no começo, no fim ou repetido."
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                className="font-mono text-sm"
                value={slug}
                onChange={(event) => setSlug(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
              />
            </Field>
            <Field label="Chamada" optional hint="Uma linha curta acima dos nomes." error={fieldError(save.error, "public_headline")}>
              <Input maxLength={200} placeholder="Vamos nos casar!" value={headline} onChange={(event) => setHeadline(event.target.value)} />
            </Field>
            <Field label="Mensagem aos convidados" optional error={fieldError(save.error, "public_message")}>
              <Textarea
                rows={4}
                maxLength={2000}
                placeholder="Com muita alegria, convidamos vocês para celebrar com a gente…"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome do local" optional error={fieldError(save.error, "venue_name")}>
                <Input maxLength={200} placeholder="Espaço Jardim das Acácias" value={venueName} onChange={(event) => setVenueName(event.target.value)} />
              </Field>
              <Field
                label="Dia e hora da cerimônia"
                optional
                hint="No horário de onde vocês estão agora."
                error={fieldError(save.error, "ceremony_at")}
              >
                <Input type="datetime-local" value={ceremony} onChange={(event) => setCeremony(event.target.value)} />
              </Field>
            </div>
            <Field label="Endereço do local" optional error={fieldError(save.error, "venue_address")}>
              <Textarea maxLength={2000} placeholder={"Rua das Flores, 120\nCampinas, SP"} value={venueAddress} onChange={(event) => setVenueAddress(event.target.value)} />
            </Field>
            <FormError error={save.error} />
            <FormFooter note={isOwner ? undefined : OWNER_ONLY}>
              {isOwner && (
                <Button type="submit" disabled={save.isPending}>
                  Salvar
                </Button>
              )}
            </FormFooter>
          </fieldset>
        </form>
      </div>
    </Card>
  );
}

// --- Pessoas -----------------------------------------------------------------

function RoleSelect({ label, value, onChange, disabled }: { label: string; value: Role; onChange: (role: Role) => void; disabled?: boolean }) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <Select className="w-40" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value as Role)}>
        {ROLE_VALUES.map((role) => (
          <option key={role} value={role}>
            {ROLES[role]}
          </option>
        ))}
      </Select>
    </label>
  );
}

function InviteForm() {
  const copy = useCopy();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  // The link comes back once, in the answer to the POST; it lives only here.
  const [sent, setSent] = useState<{ email: string; link: string } | null>(null);

  const invite = useApiMutation(() => api.post<Invitation>("/invitations", { email, role }), {
    toastError: false,
    success: "Convite criado.",
    onSuccess: (invitation) => {
      setSent(invitation.accept_path ? { email: invitation.email, link: window.location.origin + invitation.accept_path } : null);
      setEmail("");
      setRole("member");
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    invite.mutate();
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,1fr)_11rem_auto]">
          <Field label="E-mail de quem vocês querem convidar" error={fieldError(invite.error, "email")}>
            <Input type="email" required maxLength={254} placeholder="pessoa@exemplo.com" value={email} onChange={(event) => setEmail(event.target.value)} />
          </Field>
          <Field label="Papel" error={fieldError(invite.error, "role")}>
            <Select value={role} onChange={(event) => setRole(event.target.value as Role)}>
              {ROLE_VALUES.map((value) => (
                <option key={value} value={value}>
                  {ROLES[value]}
                </option>
              ))}
            </Select>
          </Field>
          {/* Lines the button up with the controls, below their labels. */}
          <Button type="submit" className="sm:mt-[1.625rem]" disabled={invite.isPending}>
            <Send /> Convidar
          </Button>
        </div>
        <FormError error={invite.error} />
      </form>

      {sent && (
        <div role="status" className="rounded-lg border border-accent/30 bg-accent-soft px-4 py-3.5">
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm font-medium text-accent-strong">Link do convite para {sent.email}</p>
            <Button variant="ghost" size="icon" className="-mt-1 -mr-1.5" aria-label="Fechar o aviso do link" onClick={() => setSent(null)}>
              <X />
            </Button>
          </div>
          <p className="mt-2 rounded-md bg-surface px-3 py-2 font-mono text-[13px] break-all">{sent.link}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button size="sm" onClick={() => copy(sent.link, "Link copiado.")}>
              <Copy /> Copiar link
            </Button>
            <p className="min-w-0 flex-1 basis-56 text-xs text-ink-soft">
              O link também foi enviado por e-mail. Ele <strong className="font-medium text-ink">não será mostrado de novo</strong>:
              copiem agora se quiserem mandar por outro caminho.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function PeopleSection({ user, isOwner }: { user: User; isOwner: boolean }) {
  const members = useApiQuery<Member[]>(["members"], "/members");
  // The API answers 403 to a member, so the request is only made for an owner.
  const invitations = useApiQuery<Invitation[]>(["invitations"], "/invitations", undefined, { enabled: isOwner });
  const [confirming, setConfirming] = useState<{ path: string; title: string; text: string; label: string; done: string } | null>(null);

  const notify = useApiMutation(({ id, value }: { id: number; value: boolean }) => api.patch<Member>(`/members/${id}`, { notify_due_digest: value }), {
    success: "Preferência salva.",
  });
  const changeRole = useApiMutation(({ id, role }: { id: number; role: Role }) => api.patch<Member>(`/members/${id}`, { role }), {
    success: "Papel atualizado.",
  });
  const toast = useToast();
  // One mutation for both removals; each says its own words when done.
  const remove = useApiMutation((target: { path: string; done: string }) => api.delete(target.path), {
    onSuccess: (_data, target) => {
      toast.success(target.done);
      setConfirming(null);
    },
  });

  return (
    <Card>
      <CardHeader
        title="Pessoas"
        description={`Quem planeja junto. “${ROLES.owner}” pode mudar os dados do casamento, convidar e remover pessoas, e informa o próprio salário; “${ROLES.member}” registra e consulta todo o resto.`}
      />
      <QueryState query={members}>
        {(list) => (
          <ul>
            {list.map((member) => {
              const isSelf = member.user.id === user.id;
              const canManage = isOwner && !isSelf;
              return (
                <li key={member.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-line px-5 py-4 last:border-b-0">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      <span className="min-w-0 truncate">{member.user.name}</span>
                      {isSelf && <Badge tone="accent">Você</Badge>}
                    </p>
                    <p className="truncate text-sm text-ink-soft">{member.user.email}</p>
                    {/* The API sends the salaries to the owners only, and only an owner has one. */}
                    {isOwner && member.role === "owner" && (
                      <p className="text-sm text-ink-soft">
                        Salário: {member.monthly_salary_cents == null ? "não informado" : <span className="tabular text-ink">{formatCents(member.monthly_salary_cents)}</span>}
                        {isSelf && (
                          <>
                            {" · "}
                            <Link to="/mensal" className="text-accent hover:underline">
                              alterar no controle mensal
                            </Link>
                          </>
                        )}
                      </p>
                    )}
                    {isSelf && (
                      <Checkbox
                        className="mt-3"
                        label="Receber o resumo de vencimentos por e-mail"
                        hint="Um e-mail com as parcelas que estão para vencer e as atrasadas."
                        checked={member.notify_due_digest}
                        disabled={notify.isPending}
                        onChange={(event) => notify.mutate({ id: member.id, value: event.target.checked })}
                      />
                    )}
                  </div>
                  {canManage ? (
                    <div className="flex items-center gap-2">
                      <RoleSelect
                        label={`Papel de ${member.user.name}`}
                        value={member.role}
                        disabled={changeRole.isPending}
                        onChange={(role) => changeRole.mutate({ id: member.id, role })}
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remover ${member.user.name}`}
                        onClick={() =>
                          setConfirming({
                            path: `/members/${member.id}`,
                            title: `Remover ${member.user.name}?`,
                            text: "A pessoa perde o acesso a este casamento na hora. O que ela registrou continua aqui.",
                            label: "Remover",
                            done: "Pessoa removida.",
                          })
                        }
                      >
                        <UserMinus />
                      </Button>
                    </div>
                  ) : (
                    <Badge>{ROLES[member.role]}</Badge>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </QueryState>

      {isOwner ? (
        <div className="space-y-4 border-t border-line px-5 py-5">
          <h3 className="text-base">Convites pendentes</h3>
          <QueryState query={invitations}>
            {(list) =>
              list.length === 0 ? (
                <p className="text-sm text-ink-soft">Nenhum convite esperando resposta.</p>
              ) : (
                <ul className="rounded-lg border border-line">
                  {list.map((invitation) => (
                    <li key={invitation.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3 last:border-b-0">
                      <div className="min-w-0 flex-1 basis-56">
                        <p className="truncate font-medium">{invitation.email}</p>
                        <p className="text-xs text-ink-soft">
                          Convidado por {invitation.invited_by} · vale até {new Date(invitation.expires_at).toLocaleDateString("pt-BR")}
                        </p>
                      </div>
                      <Badge>{ROLES[invitation.role]}</Badge>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setConfirming({
                            path: `/invitations/${invitation.id}`,
                            title: "Revogar este convite?",
                            text: `O link enviado para ${invitation.email} deixa de funcionar.`,
                            label: "Revogar",
                            done: "Convite revogado.",
                          })
                        }
                      >
                        <Trash2 /> Revogar
                      </Button>
                    </li>
                  ))}
                </ul>
              )
            }
          </QueryState>
          <InviteForm />
        </div>
      ) : (
        <p className="border-t border-line px-5 py-4 text-sm text-muted">Só quem administra o casamento pode convidar, remover pessoas e mudar papéis.</p>
      )}

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={() => setConfirming(null)}
        title={confirming?.title ?? ""}
        description={confirming?.text}
        confirmLabel={confirming?.label}
        pending={remove.isPending}
        onConfirm={() => confirming && remove.mutate(confirming)}
      />
    </Card>
  );
}

// --- Minha conta -------------------------------------------------------------

function AccountSection({ user }: { user: User }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [mismatch, setMismatch] = useState(false);

  const saveProfile = useApiMutation(() => api.patch<SessionData>("/profile", { name, email }), {
    toastError: false,
    success: "Conta atualizada.",
    onSuccess: (session) => queryClient.setQueryData(SESSION_KEY, session),
  });
  const savePassword = useApiMutation(() => api.patch<SessionData>("/profile", { current_password: currentPassword, password }), {
    toastError: false,
    success: "Senha alterada. Os outros dispositivos foram desconectados.",
    onSuccess: (session) => {
      queryClient.setQueryData(SESSION_KEY, session);
      setCurrentPassword("");
      setPassword("");
      setConfirmation("");
    },
  });

  function submitProfile(event: FormEvent) {
    event.preventDefault();
    saveProfile.mutate();
  }

  function submitPassword(event: FormEvent) {
    event.preventDefault();
    // Checked here: the API takes one password and cannot know it was mistyped.
    if (password !== confirmation) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    savePassword.mutate();
  }

  return (
    <Card>
      <CardHeader title="Minha conta" description="Seus dados de acesso. Valem para todos os casamentos de que você participa." />
      <form onSubmit={submitProfile} className="space-y-4 px-5 py-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Seu nome" error={fieldError(saveProfile.error, "name")}>
            <Input required maxLength={120} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="E-mail" error={fieldError(saveProfile.error, "email")}>
            <Input type="email" required maxLength={254} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </Field>
        </div>
        <FormError error={saveProfile.error} />
        <FormFooter>
          <Button type="submit" disabled={saveProfile.isPending}>
            Salvar
          </Button>
        </FormFooter>
      </form>

      <form onSubmit={submitPassword} className="space-y-4 border-t border-line px-5 py-5">
        <div>
          <h3 className="text-base">Trocar a senha</h3>
          <p className="mt-0.5 text-sm text-ink-soft">Trocar a senha desconecta os outros aparelhos em que você entrou. Este continua conectado.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Senha atual" error={fieldError(savePassword.error, "current_password")}>
            <Input type="password" required autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
          </Field>
          <Field label="Nova senha" hint="Pelo menos 8 caracteres." error={fieldError(savePassword.error, "password")}>
            <Input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </Field>
          <Field label="Repita a nova senha" error={mismatch ? "As duas senhas não são iguais." : undefined}>
            <Input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              aria-invalid={mismatch}
              value={confirmation}
              onChange={(event) => {
                setConfirmation(event.target.value);
                setMismatch(false);
              }}
            />
          </Field>
        </div>
        <FormError error={savePassword.error} />
        <FormFooter>
          <Button type="submit" variant="secondary" disabled={savePassword.isPending}>
            Trocar a senha
          </Button>
        </FormFooter>
      </form>
    </Card>
  );
}

// --- Outro casamento ---------------------------------------------------------

function NewWeddingSection() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [date, setDate] = useState("");

  const create = useApiMutation(() => api.post<SessionData>("/weddings", { name, wedding_date: date || null }), {
    toastError: false,
    success: "Casamento criado.",
    onSuccess: (session) => {
      // The API already switched the session to the new wedding.
      queryClient.setQueryData(SESSION_KEY, session);
      navigate("/");
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    create.mutate();
  }

  return (
    <Card>
      <CardHeader
        title="Outro casamento"
        description="Para planejar mais de um casamento com a mesma conta. Ao criar, vocês passam a ver o novo; para voltar a este, troquem no menu."
      />
      <form onSubmit={submit} className="space-y-4 px-5 py-5">
        <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <Field label="Nome do casamento" error={fieldError(create.error, "name")}>
            <Input required maxLength={120} placeholder="Ana & Bruno" value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="Data" optional error={fieldError(create.error, "wedding_date")}>
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
        </div>
        <FormError error={create.error} />
        <FormFooter>
          <Button type="submit" variant="secondary" disabled={create.isPending}>
            Criar casamento
          </Button>
        </FormFooter>
      </form>
    </Card>
  );
}

export function SettingsPage() {
  const { user, wedding, role } = useCurrentSession();
  // The app shell only renders pages for a session that has a wedding.
  if (!wedding) return null;
  const isOwner = role === "owner";

  return (
    <>
      <PageHeader title="Configurações" description="Os dados do casamento, a página dos convidados, quem planeja com vocês e a sua conta." />
      {/* Keyed by wedding: switching weddings must not leave the other one's values in the forms. */}
      <div key={wedding.id} className="max-w-3xl space-y-6">
        <WeddingSection wedding={wedding} isOwner={isOwner} />
        <PublicPageSection wedding={wedding} isOwner={isOwner} />
        <PeopleSection user={user} isOwner={isOwner} />
        <AccountSection user={user} />
        <NewWeddingSection />
      </div>
    </>
  );
}
