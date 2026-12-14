import { FileSpreadsheet, Trash2, Upload } from "lucide-react";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Field, FormError, Input, Select } from "@/components/ui/form";
import { Badge, Card, CardHeader, EmptyState, PageHeader, QueryState, Table, Td, Th, Tr } from "@/components/ui/layout";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/dates";
import { useApiMutation, useApiQuery } from "@/lib/hooks";
import { formatBytes } from "@/lib/labels";
import type { Account, StatementImport } from "@/lib/types";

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

function ImportForm({ accounts }: { accounts: Account[] }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [accountId, setAccountId] = useState(String(accounts[0]?.id ?? ""));
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string>();

  const upload = useApiMutation(
    (selected: File) => {
      const form = new FormData();
      form.set("account_id", accountId);
      form.set("file", selected);
      return api.upload<StatementImport>("/statement_imports", form);
    },
    {
      toastError: false,
      onSuccess: (result) => {
        toast.success(importSummary(result));
        void navigate(`/extratos/${result.id}`);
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
    <form onSubmit={submit} className="space-y-4 px-5 py-5">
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

export function StatementsPage() {
  const accounts = useApiQuery<Account[]>(["accounts"], "/accounts");
  const imports = useApiQuery<StatementImport[]>(["statement_imports"], "/statement_imports");

  const [deleting, setDeleting] = useState<StatementImport | null>(null);
  const remove = useApiMutation((id: number) => api.delete(`/statement_imports/${id}`), {
    success: "Extrato excluído.",
    onSuccess: () => setDeleting(null),
  });

  return (
    <>
      <PageHeader
        title="Extratos"
        description="Importem o extrato do banco (OFX ou CSV) e confiram cada linha com os pagamentos e as movimentações que vocês registraram aqui. É assim que se descobre o que faltou anotar e o que foi anotado com valor errado."
      />

      <div className="space-y-5">
        <Card>
          <CardHeader title="Importar extrato" description="Linhas que já vieram em um extrato anterior da mesma conta não entram de novo." />
          <QueryState query={accounts}>
            {(data) => {
              const active = data.filter((account) => !account.archived);
              if (active.length === 0) {
                return (
                  <p className="px-5 py-5 text-sm text-ink-soft">
                    Vocês ainda não têm uma conta cadastrada, e todo extrato pertence a uma conta.{" "}
                    <Link to="/contas" className="font-medium text-accent hover:underline">
                      Cadastrar uma conta
                    </Link>
                  </p>
                );
              }
              return <ImportForm accounts={active} />;
            }}
          </QueryState>
        </Card>

        <Card>
          <CardHeader title="Extratos importados" />
          <QueryState query={imports}>
            {(data) =>
              data.length === 0 ? (
                <EmptyState
                  icon={FileSpreadsheet}
                  title="Nenhum extrato importado"
                  description="Baixem o extrato no site ou no aplicativo do banco, em OFX ou CSV, e enviem pelo formulário acima."
                />
              ) : (
                <Table>
                  <thead>
                    <tr>
                      <Th>Arquivo</Th>
                      <Th>Conta</Th>
                      <Th>Período</Th>
                      <Th numeric>Linhas</Th>
                      <Th numeric>Repetidas</Th>
                      <Th>Situação</Th>
                      <Th>Importado em</Th>
                      <Th>
                        <span className="sr-only">Ações</span>
                      </Th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.map((statement) => (
                      <Tr key={statement.id}>
                        <Td>
                          <Link to={`/extratos/${statement.id}`} className="font-medium text-accent hover:underline">
                            {statement.filename}
                          </Link>
                        </Td>
                        <Td>{statement.account_name}</Td>
                        <Td className="whitespace-nowrap">{period(statement)}</Td>
                        <Td numeric>{statement.lines_count}</Td>
                        <Td numeric>{statement.duplicates_count}</Td>
                        <Td>
                          <PendingBadge count={statement.pending_count} />
                        </Td>
                        <Td className="whitespace-nowrap">{formatDateTime(statement.created_at)}</Td>
                        <Td className="text-right">
                          <Button variant="ghost" size="icon" aria-label={`Excluir o extrato ${statement.filename}`} onClick={() => setDeleting(statement)}>
                            <Trash2 />
                          </Button>
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              )
            }
          </QueryState>
        </Card>
      </div>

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
    </>
  );
}
