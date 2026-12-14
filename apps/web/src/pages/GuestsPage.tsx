import { Copy, Globe, Pencil, Plus, Trash2, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { RsvpBadge } from "@/components/domain";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { Card, EmptyState, PageHeader, QueryState, Stat, Table, Td, Th, Tr } from "@/components/ui/layout";
import { api, fieldError } from "@/lib/api";
import { useApiMutation, useApiQuery, useCopy, useCurrentSession } from "@/lib/hooks";
import { RSVP_STATUSES } from "@/lib/labels";
import type { Guest, RsvpStatus } from "@/lib/types";

const STATUSES = Object.keys(RSVP_STATUSES) as RsvpStatus[];

/** Optional text fields travel as null when left empty. */
function orNull(text: string): string | null {
  return text.trim() || null;
}

function GuestDialog({ editing, onClose }: { editing: { record?: Guest }; onClose: () => void }) {
  const record = editing.record;
  const [name, setName] = useState(record?.name ?? "");
  const [email, setEmail] = useState(record?.email ?? "");
  const [phone, setPhone] = useState(record?.phone ?? "");
  const [groupName, setGroupName] = useState(record?.group_name ?? "");
  const [partySize, setPartySize] = useState(String(record?.party_size ?? 1));
  const [status, setStatus] = useState<RsvpStatus>(record?.rsvp_status ?? "pending");
  // null until someone types a number: the field then follows the party size.
  const [confirmedText, setConfirmedText] = useState<string | null>(
    record?.rsvp_status === "confirmed" && record.confirmed_count !== null ? String(record.confirmed_count) : null,
  );
  const [notes, setNotes] = useState(record?.notes ?? "");

  const confirmedValue = confirmedText ?? partySize;

  const save = useApiMutation(
    () => {
      const body = {
        name,
        email: orNull(email),
        phone: orNull(phone),
        group_name: orNull(groupName),
        party_size: Number(partySize),
        rsvp_status: status,
        // Nobody comes from an invitation that declined; without an answer there is no count yet.
        confirmed_count: status === "confirmed" ? Number(confirmedValue) : status === "declined" ? 0 : null,
        notes: orNull(notes),
      };
      return record ? api.patch<Guest>(`/guests/${record.id}`, body) : api.post<Guest>("/guests", body);
    },
    { toastError: false, success: record ? "Convidado atualizado." : "Convidado adicionado.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal
      open
      onOpenChange={onClose}
      title={record ? "Editar convidado" : "Novo convidado"}
      description="Cada convite vale para uma ou mais pessoas e tem um código próprio."
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nome no convite" error={fieldError(save.error, "name")}>
          <Input required autoFocus maxLength={120} placeholder="Família Souza" value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="E-mail" optional error={fieldError(save.error, "email")}>
            <Input type="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
          </Field>
          <Field label="Telefone" optional error={fieldError(save.error, "phone")}>
            <Input type="tel" maxLength={80} value={phone} onChange={(event) => setPhone(event.target.value)} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Grupo" optional hint="Família da noiva, amigos do trabalho…" error={fieldError(save.error, "group_name")}>
            <Input maxLength={80} value={groupName} onChange={(event) => setGroupName(event.target.value)} />
          </Field>
          <Field label="Pessoas no convite" hint="De 1 a 20." error={fieldError(save.error, "party_size")}>
            <Input
              type="number"
              required
              min={1}
              max={20}
              step={1}
              inputMode="numeric"
              value={partySize}
              onChange={(event) => setPartySize(event.target.value)}
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Resposta" error={fieldError(save.error, "rsvp_status")}>
            <Select value={status} onChange={(event) => setStatus(event.target.value as RsvpStatus)}>
              {STATUSES.map((value) => (
                <option key={value} value={value}>
                  {RSVP_STATUSES[value]}
                </option>
              ))}
            </Select>
          </Field>
          {status === "confirmed" && (
            <Field label="Pessoas confirmadas" hint="Quantas das pessoas do convite vêm." error={fieldError(save.error, "confirmed_count")}>
              <Input
                type="number"
                required
                min={1}
                max={Number(partySize) || 20}
                step={1}
                inputMode="numeric"
                value={confirmedValue}
                onChange={(event) => setConfirmedText(event.target.value)}
              />
            </Field>
          )}
        </div>
        <Field label="Anotações" optional hint="Só vocês veem." error={fieldError(save.error, "notes")}>
          <Textarea maxLength={2000} placeholder="Restrição alimentar, mesa, quem convidou…" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending}>
            Salvar
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

/** Where guests answer: the public page, when it is switched on. */
function PublicPageNotice({ onCopy }: { onCopy: (text: string, done: string) => void }) {
  const { wedding } = useCurrentSession();
  if (!wedding) return null;

  if (!wedding.public_enabled) {
    return (
      <Card className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
        <Globe className="size-5 shrink-0 text-muted" aria-hidden="true" />
        <p className="min-w-0 flex-1 basis-60 text-sm text-ink-soft">
          <strong className="font-medium text-ink">A página pública está desligada.</strong> Enquanto isso, os convidados não conseguem
          responder sozinhos: vocês anotam as respostas aqui.
        </p>
        <Button asChild variant="secondary" size="sm">
          <Link to="/configuracoes">Ligar nas configurações</Link>
        </Button>
      </Card>
    );
  }

  const address = `${window.location.origin}/w/${wedding.slug}`;
  return (
    <Card className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
      <Globe className="size-5 shrink-0 text-accent" aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-60 text-sm">
        <p className="text-ink-soft">
          Os convidados confirmam presença na página pública, digitando o código que está no convite de cada um.
        </p>
        <p className="mt-1 font-mono text-[13px] break-all text-ink">{address}</p>
      </div>
      <Button variant="secondary" size="sm" onClick={() => onCopy(address, "Endereço copiado.")}>
        <Copy /> Copiar endereço
      </Button>
    </Card>
  );
}

export function GuestsPage() {
  const guests = useApiQuery<Guest[]>(["guests"], "/guests");
  const copy = useCopy();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<RsvpStatus | "">("");
  const [dialog, setDialog] = useState<{ record?: Guest } | null>(null);
  const [deleting, setDeleting] = useState<Guest | null>(null);

  const remove = useApiMutation((guest: Guest) => api.delete(`/guests/${guest.id}`), {
    success: "Convidado excluído.",
    onSuccess: () => setDeleting(null),
  });

  return (
    <>
      <PageHeader
        title="Convidados"
        description="Quem vocês convidaram, quantas pessoas cada convite cobre e quem já respondeu."
        actions={
          <Button onClick={() => setDialog({})}>
            <Plus /> Convidado
          </Button>
        }
      />

      <PublicPageNotice onCopy={copy} />

      <QueryState query={guests}>
        {(list) => {
          if (list.length === 0) {
            return (
              <Card>
                <EmptyState
                  icon={Users}
                  title="Nenhum convidado ainda"
                  description="Adicionem um convite por família, casal ou pessoa. Cada um ganha um código para confirmar presença."
                  action={
                    <Button onClick={() => setDialog({})}>
                      <Plus /> Adicionar o primeiro convidado
                    </Button>
                  }
                />
              </Card>
            );
          }

          const invitedPeople = list.reduce((sum, guest) => sum + guest.party_size, 0);
          const confirmedPeople = list.reduce((sum, guest) => sum + (guest.rsvp_status === "confirmed" ? (guest.confirmed_count ?? 0) : 0), 0);
          const pending = list.filter((guest) => guest.rsvp_status === "pending").length;
          const declined = list.filter((guest) => guest.rsvp_status === "declined").length;

          const term = search.trim().toLocaleLowerCase("pt-BR");
          const visible = list.filter(
            (guest) =>
              (statusFilter === "" || guest.rsvp_status === statusFilter) &&
              (term === "" ||
                guest.name.toLocaleLowerCase("pt-BR").includes(term) ||
                (guest.group_name ?? "").toLocaleLowerCase("pt-BR").includes(term)),
          );

          return (
            <div className="space-y-5">
              <Card className="grid grid-cols-2 gap-x-6 gap-y-5 px-5 py-5 sm:grid-cols-3 lg:grid-cols-5">
                <Stat label="Convites" value={list.length} />
                <Stat label="Pessoas convidadas" value={invitedPeople} />
                <Stat label="Pessoas confirmadas" value={confirmedPeople} tone="positive" hint={`de ${invitedPeople} convidadas`} />
                <Stat label="Sem resposta" value={pending} hint={pending === 1 ? "convite" : "convites"} />
                <Stat label="Não vão" value={declined} hint={declined === 1 ? "convite" : "convites"} />
              </Card>

              <Card>
                <div className="grid gap-4 border-b border-line px-5 py-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
                  <Field label="Buscar">
                    <Input type="search" placeholder="Nome ou grupo" value={search} onChange={(event) => setSearch(event.target.value)} />
                  </Field>
                  <Field label="Resposta">
                    <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as RsvpStatus | "")}>
                      <option value="">Todas</option>
                      {STATUSES.map((value) => (
                        <option key={value} value={value}>
                          {RSVP_STATUSES[value]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                {visible.length === 0 ? (
                  <p className="px-5 py-10 text-center text-sm text-ink-soft">Nenhum convidado com esses filtros.</p>
                ) : (
                  <Table>
                    <thead>
                      <tr>
                        <Th>Convidado</Th>
                        <Th numeric>Pessoas</Th>
                        <Th>Resposta</Th>
                        <Th numeric>Confirmadas</Th>
                        <Th>Código</Th>
                        <Th>Recado</Th>
                        <Th>
                          <span className="sr-only">Ações</span>
                        </Th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((guest) => (
                        <Tr key={guest.id}>
                          <Td className="min-w-44">
                            <span className="font-medium">{guest.name}</span>
                            {guest.group_name && <span className="block text-xs text-muted">{guest.group_name}</span>}
                          </Td>
                          <Td numeric>{guest.party_size}</Td>
                          <Td>
                            <RsvpBadge status={guest.rsvp_status} />
                          </Td>
                          <Td numeric>{guest.rsvp_status === "confirmed" ? (guest.confirmed_count ?? "—") : "—"}</Td>
                          <Td>
                            <span className="flex items-center gap-1">
                              <span className="font-mono text-[13px] tracking-wider">{guest.invite_code}</span>
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Copiar o código de ${guest.name}`}
                                onClick={() => copy(guest.invite_code, "Código copiado.")}
                              >
                                <Copy />
                              </Button>
                            </span>
                          </Td>
                          <Td className="max-w-xs min-w-40 text-ink-soft">
                            {guest.message ? <span className="line-clamp-3 whitespace-pre-line" title={guest.message}>{guest.message}</span> : <span className="text-muted">—</span>}
                          </Td>
                          <Td>
                            <span className="flex justify-end gap-1">
                              <Button variant="ghost" size="icon" aria-label={`Editar ${guest.name}`} onClick={() => setDialog({ record: guest })}>
                                <Pencil />
                              </Button>
                              <Button variant="ghost" size="icon" aria-label={`Excluir ${guest.name}`} onClick={() => setDeleting(guest)}>
                                <Trash2 />
                              </Button>
                            </span>
                          </Td>
                        </Tr>
                      ))}
                    </tbody>
                  </Table>
                )}
              </Card>
            </div>
          );
        }}
      </QueryState>

      {dialog && <GuestDialog editing={dialog} onClose={() => setDialog(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={() => setDeleting(null)}
        title={deleting ? `Excluir ${deleting.name}?` : ""}
        description="O convite, o código e a resposta deste convidado são apagados. Não dá para desfazer."
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </>
  );
}
