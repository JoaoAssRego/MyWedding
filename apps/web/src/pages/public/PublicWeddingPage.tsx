import { CalendarHeart, Check, Clock, Heart, MapPin, type LucideIcon } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useParams, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Spinner } from "@/components/ui/layout";
import { api, ApiError, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatLongDate } from "@/lib/dates";
import { useApiMutation, useApiQuery } from "@/lib/hooks";
import type { PublicGuest, PublicWedding } from "@/lib/types";

const MESSAGE_LIMIT = 1000;

/** Invite codes are capital letters and digits; anything else typed is noise. */
function cleanCode(text: string): string {
  return text.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** "sábado, 9 de outubro de 2027 às 16:00", in the reader's own time zone. */
function formatCeremony(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function people(count: number): string {
  return count === 1 ? "1 pessoa" : `${count} pessoas`;
}

/** The frame of the page: one calm, centered column on the paper background. */
function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pt-14 pb-16 sm:px-8 sm:pt-24">{children}</main>
      <footer className="pb-8 text-center text-xs text-muted">Feito com MyWedding</footer>
    </div>
  );
}

function Rings({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 32" className={className} aria-hidden="true">
      <circle cx="18" cy="16" r="11" fill="none" className="stroke-accent" strokeWidth="1.5" />
      <circle cx="30" cy="16" r="11" fill="none" className="stroke-line-strong" strokeWidth="1.5" />
    </svg>
  );
}

/** A hairline with a small diamond: the only ornament between sections. */
function Divider({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center justify-center gap-4", className)} aria-hidden="true">
      <span className="h-px w-16 bg-line-strong" />
      <span className="size-1.5 rotate-45 bg-accent" />
      <span className="h-px w-16 bg-line-strong" />
    </div>
  );
}

function NotFound() {
  return (
    <Frame>
      <div className="flex flex-col items-center pt-10 text-center">
        <Rings className="h-10" />
        <h1 className="mt-8 text-3xl sm:text-4xl">Página não encontrada</h1>
        <p className="mt-4 max-w-sm text-ink-soft">
          Este endereço não existe ou a página foi desativada. Confira o endereço que está no seu convite ou fale com os noivos.
        </p>
      </div>
    </Frame>
  );
}

function Detail({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-2 text-center">
      <Icon className="size-5 text-accent" aria-hidden="true" />
      <h2 className="mt-3 font-sans text-xs font-medium tracking-[0.18em] text-muted uppercase">{label}</h2>
      <div className="mt-2 text-ink">{children}</div>
    </div>
  );
}

/** One of the two big answers. A real radio underneath, so keyboard and screen readers work. */
function Choice({
  checked,
  onSelect,
  title,
  description,
}: {
  checked: boolean;
  onSelect: () => void;
  title: string;
  description: string;
}) {
  return (
    <label
      className={cn(
        "relative flex cursor-pointer items-start gap-3 rounded-lg border px-4 py-3.5 transition-colors",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
        checked ? "border-accent bg-accent-soft" : "border-line-strong bg-surface hover:bg-paper",
      )}
    >
      <input type="radio" name="rsvp-answer" className="sr-only" checked={checked} onChange={onSelect} />
      {/* The mark is drawn, not only colored: the choice must read without color. */}
      <span
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border",
          checked ? "border-accent bg-accent text-white" : "border-line-strong bg-surface",
        )}
        aria-hidden="true"
      >
        {checked && <Check className="size-3.5" strokeWidth={3} />}
      </span>
      <span>
        <span className="block font-medium text-ink">{title}</span>
        <span className="block text-sm text-ink-soft">{description}</span>
      </span>
    </label>
  );
}

function InlineError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
      {children}
    </p>
  );
}

function lookupMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) return "Não encontramos este código. Confira o convite.";
  // 429 and everything else: the API already says it in words a guest can read.
  return errorMessage(error);
}

/** Step 1: the code printed on the invitation. */
function CodeForm({ slug, initialCode, onFound }: { slug: string; initialCode: string; onFound: (code: string, guest: PublicGuest) => void }) {
  const [code, setCode] = useState(initialCode);

  const lookup = useApiMutation(
    (value: string) => api.get<PublicGuest>(`/public/weddings/${encodeURIComponent(slug)}/guests/${encodeURIComponent(value)}`),
    { toastError: false, onSuccess: (guest, value) => onFound(value, guest) },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    if (code) lookup.mutate(code);
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-sm space-y-4">
      <Field label="Código do convite" hint="São as letras e números impressos no seu convite.">
        <Input
          required
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          maxLength={12}
          placeholder="ABC234"
          className="h-12 text-center font-mono text-lg tracking-[0.3em] placeholder:tracking-[0.3em]"
          value={code}
          onChange={(event) => setCode(cleanCode(event.target.value))}
        />
      </Field>
      {lookup.isError && <InlineError>{lookupMessage(lookup.error)}</InlineError>}
      <Button type="submit" className="h-11 w-full" disabled={lookup.isPending || code === ""}>
        {lookup.isPending ? "Procurando…" : "Continuar"}
      </Button>
    </form>
  );
}

/** Step 2: the answer. Prefilled with what the guest said before, if anything. */
function AnswerForm({
  slug,
  code,
  guest,
  onAnswered,
  onOtherCode,
}: {
  slug: string;
  code: string;
  guest: PublicGuest;
  onAnswered: (guest: PublicGuest) => void;
  onOtherCode: () => void;
}) {
  const [going, setGoing] = useState<boolean | null>(guest.rsvp_status === "pending" ? null : guest.rsvp_status === "confirmed");
  const [count, setCount] = useState(
    String(guest.rsvp_status === "confirmed" && guest.confirmed_count ? Math.min(guest.confirmed_count, guest.party_size) : guest.party_size),
  );
  const [message, setMessage] = useState(guest.message ?? "");

  const answer = useApiMutation(
    () =>
      api.post<PublicGuest>(`/public/weddings/${encodeURIComponent(slug)}/rsvp`, {
        code,
        status: going ? "confirmed" : "declined",
        confirmed_count: going ? Number(count) : 0,
        message: message.trim(),
      }),
    { toastError: false, onSuccess: onAnswered },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    if (going !== null) answer.mutate();
  }

  const options = Array.from({ length: guest.party_size }, (_, index) => index + 1);

  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="text-center">
        <p className="font-display text-2xl">Olá, {guest.name}!</p>
        <p className="mt-1 text-sm text-ink-soft">
          {guest.rsvp_status === "pending"
            ? `Seu convite vale para ${people(guest.party_size)}. Você vem?`
            : "Você já respondeu. Esta é a sua resposta, e dá para mudar se for preciso."}
        </p>
      </div>

      <fieldset>
        <legend className="sr-only">Sua resposta</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Choice checked={going === true} onSelect={() => setGoing(true)} title="Vou" description="Contem comigo." />
          <Choice checked={going === false} onSelect={() => setGoing(false)} title="Não vou poder ir" description="Infelizmente, desta vez não." />
        </div>
      </fieldset>

      {going && guest.party_size > 1 && (
        <Field label="Quantas pessoas vêm?" hint={`Seu convite vale para até ${people(guest.party_size)}, contando com você.`}>
          <Select value={count} onChange={(event) => setCount(event.target.value)}>
            {options.map((value) => (
              <option key={value} value={value}>
                {people(value)}
              </option>
            ))}
          </Select>
        </Field>
      )}

      <Field label="Recado para os noivos" optional hint={`${message.length} de ${MESSAGE_LIMIT} caracteres`}>
        <Textarea
          rows={4}
          maxLength={MESSAGE_LIMIT}
          placeholder="Uma palavra de carinho, um aviso, o que quiser dizer."
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
      </Field>

      {answer.isError && <InlineError>{errorMessage(answer.error)}</InlineError>}

      <div className="flex flex-col items-center gap-3">
        <Button type="submit" className="h-11 w-full sm:w-auto sm:min-w-56" disabled={answer.isPending || going === null}>
          {answer.isPending ? "Enviando…" : "Enviar resposta"}
        </Button>
        <Button variant="link" className="text-sm" onClick={onOtherCode}>
          Não é você? Usar outro código
        </Button>
      </div>
    </form>
  );
}

/** Step 3: thank you. The answer stays open to change until the couple closes the page. */
function ThankYou({ guest, onChange }: { guest: PublicGuest; onChange: () => void }) {
  const confirmed = guest.rsvp_status === "confirmed";
  const count = guest.confirmed_count ?? guest.party_size;
  return (
    <div className="flex flex-col items-center text-center" role="status">
      <span className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent">
        <Heart className="size-5" aria-hidden="true" />
      </span>
      <p className="mt-5 font-display text-2xl">{confirmed ? `Que alegria, ${guest.name}!` : `Agradecemos o aviso, ${guest.name}.`}</p>
      <p className="mt-2 max-w-sm text-ink-soft">
        {confirmed
          ? `Sua presença está confirmada${guest.party_size > 1 ? ` para ${people(count)}` : ""}. Vai ser muito bom ter você com a gente.`
          : "Vamos sentir a sua falta. Sua resposta foi registrada, e os noivos agradecem o carinho."}
      </p>
      {guest.message && (
        <blockquote className="mt-5 max-w-sm border-l-2 border-accent/40 pl-4 text-left text-sm whitespace-pre-line text-ink-soft">
          {guest.message}
        </blockquote>
      )}
      <Button variant="secondary" className="mt-7" onClick={onChange}>
        Mudar minha resposta
      </Button>
      <p className="mt-3 text-xs text-muted">Se os planos mudarem, é só voltar aqui com o mesmo código.</p>
    </div>
  );
}

type Rsvp = { step: "code" } | { step: "answer"; code: string; guest: PublicGuest } | { step: "done"; code: string; guest: PublicGuest };

function RsvpSection({ slug }: { slug: string }) {
  const [searchParams] = useSearchParams();
  const [rsvp, setRsvp] = useState<Rsvp>({ step: "code" });
  // The couple may send links that already carry the code (?codigo=ABC234).
  const [prefill, setPrefill] = useState(() => cleanCode(searchParams.get("codigo") ?? "").slice(0, 12));

  return (
    <section aria-labelledby="rsvp-title" className="mt-16 rounded-2xl border border-line bg-surface px-5 py-9 shadow-card sm:mt-20 sm:px-10 sm:py-12">
      <div className="mb-8 flex flex-col items-center text-center">
        <CalendarHeart className="size-6 text-accent" aria-hidden="true" />
        <h2 id="rsvp-title" className="mt-3 text-3xl">
          Confirmar presença
        </h2>
        {rsvp.step === "code" && <p className="mt-2 max-w-sm text-sm text-ink-soft">Digite o código do seu convite para responder. Leva menos de um minuto.</p>}
      </div>

      {rsvp.step === "code" && (
        <CodeForm slug={slug} initialCode={prefill} onFound={(code, guest) => setRsvp({ step: "answer", code, guest })} />
      )}
      {rsvp.step === "answer" && (
        <AnswerForm
          slug={slug}
          code={rsvp.code}
          guest={rsvp.guest}
          onAnswered={(guest) => setRsvp({ step: "done", code: rsvp.code, guest })}
          onOtherCode={() => {
            setPrefill("");
            setRsvp({ step: "code" });
          }}
        />
      )}
      {rsvp.step === "done" && <ThankYou guest={rsvp.guest} onChange={() => setRsvp({ step: "answer", code: rsvp.code, guest: rsvp.guest })} />}
    </section>
  );
}

function Invitation({ wedding }: { wedding: PublicWedding }) {
  // The tab should carry the couple's names, not the app's.
  useEffect(() => {
    const previous = document.title;
    document.title = wedding.name;
    return () => {
      document.title = previous;
    };
  }, [wedding.name]);

  const hasVenue = Boolean(wedding.venue_name || wedding.venue_address);
  const hasDetails = Boolean(wedding.ceremony_at) || hasVenue;

  return (
    <Frame>
      <header className="flex flex-col items-center text-center">
        <Rings className="h-9" />
        {wedding.headline && <p className="mt-8 text-xs font-medium tracking-[0.22em] text-accent uppercase">{wedding.headline}</p>}
        <h1 className={cn("text-[2.75rem] leading-[1.05] text-balance break-words sm:text-7xl", wedding.headline ? "mt-5" : "mt-8")}>{wedding.name}</h1>
        {wedding.wedding_date && (
          <>
            <Divider className="mt-8" />
            <p className="mt-7 font-display text-xl sm:text-2xl">{formatLongDate(wedding.wedding_date)}</p>
          </>
        )}
      </header>

      {wedding.message && (
        <p className="mx-auto mt-10 max-w-xl text-center text-[17px] leading-relaxed whitespace-pre-line text-ink-soft sm:mt-12">{wedding.message}</p>
      )}

      {hasDetails && (
        <section aria-label="Cerimônia" className={cn("mt-14 grid gap-10 border-y border-line py-10 sm:mt-16", wedding.ceremony_at && hasVenue && "sm:grid-cols-2")}>
          {wedding.ceremony_at && (
            <Detail icon={Clock} label="Cerimônia">
              <time dateTime={wedding.ceremony_at} className="block first-letter:uppercase">
                {formatCeremony(wedding.ceremony_at)}
              </time>
            </Detail>
          )}
          {hasVenue && (
            <Detail icon={MapPin} label="Local">
              {wedding.venue_name && <p className="font-display text-lg">{wedding.venue_name}</p>}
              {wedding.venue_address && <p className="mt-1 text-sm whitespace-pre-line text-ink-soft">{wedding.venue_address}</p>}
            </Detail>
          )}
        </section>
      )}

      <RsvpSection slug={wedding.slug} />
    </Frame>
  );
}

/**
 * /w/:slug — the one page guests see. No login and no app shell: the wedding
 * comes from the slug, and a guest is known only by the code on the invitation.
 */
export function PublicWeddingPage() {
  const { slug = "" } = useParams();
  const wedding = useApiQuery<PublicWedding>(["public-wedding", slug], `/public/weddings/${encodeURIComponent(slug)}`);

  if (wedding.data) return <Invitation wedding={wedding.data} />;

  if (wedding.isError) {
    if (wedding.error instanceof ApiError && wedding.error.status === 404) return <NotFound />;
    return (
      <Frame>
        <div className="flex flex-col items-center pt-10 text-center">
          <Rings className="h-10" />
          <p className="mt-8 max-w-sm text-ink-soft">{errorMessage(wedding.error)}</p>
          <Button variant="secondary" className="mt-6" onClick={() => void wedding.refetch()}>
            Tentar de novo
          </Button>
        </div>
      </Frame>
    );
  }

  return (
    <div className="flex min-h-dvh items-center justify-center">
      <Spinner className="size-6" />
    </div>
  );
}
