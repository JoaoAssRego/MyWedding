import { Sparkles, Trash2, Upload } from "lucide-react";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Modal } from "@/components/ui/dialog";
import { Field, FormError, Input, Select } from "@/components/ui/form";
import { Badge, QueryState } from "@/components/ui/layout";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/dates";
import { useApiMutation, useApiQuery } from "@/lib/hooks";
import { formatBytes } from "@/lib/labels";
import { formatCents } from "@/lib/money";
import type { Account, StatementImport, StatementLine } from "@/lib/types";

// The same limit the API enforces; checking here saves the upload.
const MAX_FILE_BYTES = 5 * 1024 * 1024;

function importSummary(result: StatementImport): string {
  const lines = result.lines_count;
  const duplicates = result.duplicates_count;
  let text = lines === 1 ? "1 linha importada" : `${lines} linhas importadas`;
  if (duplicates > 0) {
    text += duplicates === 1 ? "; 1 que já tinha sido importada ficou de fora" : `; ${duplicates} que já tinham sido importadas ficaram de fora`;
  }
  text += ".";
  if (result.snapshot_created) text += " O saldo informado pelo banco foi registrado como saldo conferido da conta.";
  return text;
}

/** The day of the first line of this file still waiting for a decision. */
async function firstPendingDay(statement: StatementImport): Promise<string | null> {
  const [line] = await api.get<StatementLine[]>("/statement_lines", { statement_import_id: statement.id, state: "pending", per: 1 });
  return line?.posted_on ?? null;
}

function ImportForm({ accounts, onDay }: { accounts: Account[]; onDay: (day: string) => void }) {
  const toast = useToast();
  const [accountId, setAccountId] = useState(String(accounts[0]?.id ?? ""));
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string>();

  const upload = useApiMutation(
    async (selected: File) => {
      const form = new FormData();
      form.set("account_id", accountId);
      form.set("file", selected);
      const result = await api.upload<StatementImport>("/statement_imports", form);
      return { result, day: await firstPendingDay(result) };
    },
    {
      toastError: false,
      onSuccess: ({ result, day }) => {
        toast.success(importSummary(result));
        if (day) onDay(day);
      },
    },
  );

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    upload.reset();
    if (selected && selected.size > MAX_FILE_BYTES) {
      // Clearing the input keeps what it shows in step with what will be sent.
      event.target.value = "";
      setFile(null);
      setFileError(`Este arquivo tem ${formatBytes(selected.size)} e o limite é 5 MB. Exportem um período menor no banco e tentem de novo.`);
      return;
    }
    setFile(selected);
    setFileError(undefined);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (file) upload.mutate(file);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Conta" hint="A conta do banco de onde este extrato saiu.">
          <Select required value={accountId} onChange={(event) => setAccountId(event.target.value)}>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.institution ? `${account.name} (${account.institution})` : account.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Arquivo do extrato" hint="OFX ou CSV, com até 5 MB." error={fileError}>
          <Input
            type="file"
            required
            accept=".ofx,.csv"
            aria-invalid={fileError ? true : undefined}
            className="h-auto py-1.5 file:mr-3 file:rounded-md file:border-0 file:bg-sunken file:px-3 file:py-1 file:text-sm file:font-medium file:text-ink"
            onChange={chooseFile}
          />
        </Field>
      </div>
      <FormError error={upload.error} />
      <div className="flex justify-end">
        <Button type="submit" disabled={file === null || upload.isPending}>
          <Upload /> {upload.isPending ? "Importando…" : "Importar extrato"}
        </Button>
      </div>
    </form>
  );
}

function PendingBadge({ count }: { count: number | null }) {
  if (count === null) return <>—</>;
  if (count === 0) return <Badge tone="positive">Tudo conciliado</Badge>;
  return <Badge tone="warning">{count === 1 ? "1 pendente" : `${count} pendentes`}</Badge>;
}

function period(statement: StatementImport): string {
  if (!statement.period_start && !statement.period_end) return "—";
  if (statement.period_start === statement.period_end) return formatDate(statement.period_start);
  return `${formatDate(statement.period_start)} a ${formatDate(statement.period_end)}`;
}

function ImportedStatement({
  statement,
  onDay,
  onDelete,
}: {
  statement: StatementImport;
  onDay: (day: string) => void;
  onDelete: () => void;
}) {
  const toast = useToast();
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
  const open = useApiMutation(() => firstPendingDay(statement), { onSuccess: (day) => day && onDay(day) });
  const pending = (statement.pending_count ?? 0) > 0;

  return (
    <li className="space-y-1.5 border-t border-line py-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium break-all">{statement.filename}</p>
          <p className="text-[13px] text-ink-soft">
            {statement.account_name} · {period(statement)} · {statement.lines_count === 1 ? "1 linha" : `${statement.lines_count} linhas`}
            {statement.duplicates_count > 0 && ` · ${statement.duplicates_count} já tinham vindo em outro extrato`}
          </p>
          <p className="text-[13px] text-ink-soft">
            Importado em {formatDateTime(statement.created_at)}
            {statement.ledger_balance_cents !== null &&
              ` · saldo no banco ${formatCents(statement.ledger_balance_cents)}${statement.ledger_balance_on ? ` em ${formatDate(statement.ledger_balance_on)}` : ""}`}
          </p>
        </div>
        <Button variant="ghost" size="icon" aria-label={`Excluir o extrato ${statement.filename}`} onClick={onDelete}>
          <Trash2 />
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <PendingBadge count={statement.pending_count} />
        {pending && (
          <>
            <Button variant="secondary" size="sm" className="ml-auto" disabled={autoMatch.isPending} onClick={() => autoMatch.mutate()}>
              <Sparkles /> Conciliar automaticamente
            </Button>
            <Button variant="secondary" size="sm" disabled={open.isPending} onClick={() => open.mutate()}>
              Ver no calendário
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

/** The bank's files: send one, see the ones that came before, reconcile in bulk or take one back. */
export function StatementsDialog({ onDay, onClose }: { onDay: (day: string) => void; onClose: () => void }) {
  const accounts = useApiQuery<Account[]>(["accounts"], "/accounts");
  const imports = useApiQuery<StatementImport[]>(["statement_imports"], "/statement_imports");
  const [deleting, setDeleting] = useState<StatementImport | null>(null);
  const remove = useApiMutation((id: number) => api.delete(`/statement_imports/${id}`), {
    success: "Extrato excluído.",
    onSuccess: () => setDeleting(null),
  });

  return (
    <Modal
      open
      onOpenChange={onClose}
      title="Extratos do banco"
      description="Cada linha do extrato aparece no dia dela, para conferir com o que vocês registraram. Linhas que já vieram em outro extrato da mesma conta não entram de novo."
    >
      <QueryState query={accounts}>
        {(data) => {
          const active = data.filter((account) => !account.archived);
          return active.length === 0 ? (
            <p className="text-sm text-ink-soft">
              Vocês ainda não têm uma conta cadastrada, e todo extrato pertence a uma conta.{" "}
              <Link to="/contas" className="font-medium text-accent hover:underline">
                Cadastrar uma conta
              </Link>
            </p>
          ) : (
            <ImportForm accounts={active} onDay={onDay} />
          );
        }}
      </QueryState>

      <h3 className="mt-6 mb-2 text-lg">Extratos importados</h3>
      <QueryState query={imports}>
        {(data) =>
          data.length === 0 ? (
            <p className="border-t border-line py-4 text-sm text-ink-soft">
              Nenhum ainda. Baixem o extrato no site ou no aplicativo do banco, em OFX ou CSV, e enviem acima.
            </p>
          ) : (
            <>
              <ul>
                {data.map((statement) => (
                  <ImportedStatement key={statement.id} statement={statement} onDay={onDay} onDelete={() => setDeleting(statement)} />
                ))}
              </ul>
              <p className="border-t border-line pt-3 text-xs text-ink-soft">
                A conciliação automática liga cada linha pendente ao pagamento ou à movimentação de mesmo valor registrado até 3 dias antes ou
                depois, quando existe um só. Com dois candidatos, a escolha é de vocês.
              </p>
            </>
          )
        }
      </QueryState>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={() => setDeleting(null)}
        title="Excluir este extrato?"
        description={
          <>
            As linhas de <span className="font-medium text-ink">{deleting?.filename}</span> saem do sistema. Os pagamentos e as movimentações que
            vocês já conciliaram com elas continuam registrados; só deixam de aparecer como conciliados.
          </>
        }
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </Modal>
  );
}
