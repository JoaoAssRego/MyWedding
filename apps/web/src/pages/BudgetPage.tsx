import { ArrowLeft, Pencil, Plus, Target, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Money } from "@/components/domain";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, Input, MoneyInput, Select, useMoneyField } from "@/components/ui/form";
import { Badge, Card, EmptyState, PageHeader, ProgressBar, QueryState, Stat } from "@/components/ui/layout";
import { api, fieldError } from "@/lib/api";
import { useApiMutation, useApiQuery } from "@/lib/hooks";
import { formatCents, percentOf } from "@/lib/money";
import type { BudgetLine, BudgetReport, BudgetRow, Category } from "@/lib/types";

// A dialog is either closed (null), creating, or editing one record.
type Editing<T> = { record?: T } | null;

function CategoryDialog({ editing, onClose }: { editing: { record?: Category }; onClose: () => void }) {
  const record = editing.record;
  const [name, setName] = useState(record?.name ?? "");
  const save = useApiMutation(
    () => (record ? api.patch<Category>(`/categories/${record.id}`, { name }) : api.post<Category>("/categories", { name })),
    { toastError: false, success: record ? "Categoria atualizada." : "Categoria criada.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal open onOpenChange={onClose} title={record ? "Renomear categoria" : "Nova categoria"} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nome" error={fieldError(save.error, "name")}>
          <Input required autoFocus maxLength={80} placeholder="Buffet, Fotografia, Decoração…" value={name} onChange={(event) => setName(event.target.value)} />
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

function BudgetLineDialog({
  editing,
  categories,
  onClose,
}: {
  editing: { record?: BudgetLine; categoryId?: number };
  categories: Category[];
  onClose: () => void;
}) {
  const record = editing.record;
  const [categoryId, setCategoryId] = useState(String(record?.category_id ?? editing.categoryId ?? categories[0]?.id ?? ""));
  const [description, setDescription] = useState(record?.description ?? "");
  const planned = useMoneyField(record?.planned_cents);

  const save = useApiMutation(
    () => {
      const body = { category_id: Number(categoryId), description, planned_cents: planned.cents };
      return record ? api.patch<BudgetLine>(`/budget_lines/${record.id}`, body) : api.post<BudgetLine>("/budget_lines", body);
    },
    { toastError: false, success: record ? "Linha atualizada." : "Linha adicionada.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal open onOpenChange={onClose} title={record ? "Editar linha do orçamento" : "Nova linha do orçamento"} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Categoria" error={fieldError(save.error, "category", "category_id")}>
          <Select required value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Descrição" error={fieldError(save.error, "description")}>
          <Input required autoFocus maxLength={200} placeholder="Jantar para 120 pessoas" value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <Field label="Quanto pretendem gastar" error={fieldError(save.error, "planned_cents")}>
          <MoneyInput required value={planned.text} onChange={planned.setText} />
        </Field>
        <FormError error={save.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={save.isPending || planned.cents === null}>
            Salvar
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

function CategoryCard({
  row,
  lines,
  onRename,
  onDelete,
  onAddLine,
  onEditLine,
  onDeleteLine,
}: {
  row: BudgetRow;
  lines: BudgetLine[];
  onRename: () => void;
  onDelete: () => void;
  onAddLine: () => void;
  onEditLine: (line: BudgetLine) => void;
  onDeleteLine: (line: BudgetLine) => void;
}) {
  const over = row.variance_cents < 0;
  const uncategorized = row.category_id === null;

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg">{row.name}</h2>
          {over && row.planned_cents > 0 && <Badge tone="danger">{formatCents(-row.variance_cents)} acima do orçado</Badge>}
          {row.planned_cents === 0 && row.committed_cents > 0 && <Badge tone="warning">Sem orçamento definido</Badge>}
          {row.contracts_count > 0 && (
            <Badge>
              {row.contracts_count} {row.contracts_count === 1 ? "contrato" : "contratos"}
            </Badge>
          )}
        </div>
        {!uncategorized && (
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" onClick={onAddLine}>
              <Plus /> Linha
            </Button>
            <Button variant="ghost" size="icon" aria-label={`Renomear ${row.name}`} onClick={onRename}>
              <Pencil />
            </Button>
            <Button variant="ghost" size="icon" aria-label={`Excluir ${row.name}`} onClick={onDelete}>
              <Trash2 />
            </Button>
          </div>
        )}
      </div>

      <div className="grid gap-5 px-5 py-4 sm:grid-cols-3">
        <Stat label="Orçado" value={formatCents(row.planned_cents)} />
        <div>
          <Stat
            label="Comprometido"
            value={formatCents(row.committed_cents)}
            tone={over && row.planned_cents > 0 ? "danger" : undefined}
            hint={row.direct_cents > 0 ? `inclui ${formatCents(row.direct_cents)} de gastos avulsos` : undefined}
          />
          <ProgressBar className="mt-2" percent={percentOf(row.committed_cents, row.planned_cents)} tone={over ? "danger" : "accent"} />
        </div>
        <div>
          <Stat label="Pago" value={formatCents(row.paid_cents)} hint={row.outstanding_cents > 0 ? `faltam ${formatCents(row.outstanding_cents)} dos contratos` : undefined} />
          <ProgressBar className="mt-2" percent={percentOf(row.paid_cents, row.committed_cents)} tone="positive" />
        </div>
      </div>

      {lines.length > 0 && (
        <ul className="border-t border-line">
          {lines.map((line) => (
            <li key={line.id} className="flex items-center gap-3 border-b border-line px-5 py-2.5 text-sm last:border-b-0">
              <span className="min-w-0 flex-1 break-words">{line.description}</span>
              <Money cents={line.planned_cents} className="text-ink-soft" />
              <Button variant="ghost" size="icon" aria-label={`Editar ${line.description}`} onClick={() => onEditLine(line)}>
                <Pencil />
              </Button>
              <Button variant="ghost" size="icon" aria-label={`Excluir ${line.description}`} onClick={() => onDeleteLine(line)}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function BudgetPage() {
  const report = useApiQuery<BudgetReport>(["reports", "budget"], "/reports/budget");
  const categories = useApiQuery<Category[]>(["categories"], "/categories");
  const lines = useApiQuery<BudgetLine[]>(["budget_lines"], "/budget_lines");

  const [categoryDialog, setCategoryDialog] = useState<Editing<Category>>(null);
  const [lineDialog, setLineDialog] = useState<{ record?: BudgetLine; categoryId?: number } | null>(null);
  const [deleting, setDeleting] = useState<{ path: string; title: string; text: string } | null>(null);

  const remove = useApiMutation((path: string) => api.delete(path), { success: "Excluído.", onSuccess: () => setDeleting(null) });

  const categoryList = categories.data ?? [];
  const linesOf = (categoryId: number | null) => (lines.data ?? []).filter((line) => line.category_id === categoryId);

  return (
    <>
      <Link to="/contratos" className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-accent">
        <ArrowLeft className="size-4" /> Contratos
      </Link>
      <PageHeader
        title="Orçamento"
        description="O que vocês pretendem gastar em cada categoria, com ou sem contrato, ao lado do que já foi comprometido e pago."
        actions={
          <>
            <Button variant="secondary" onClick={() => setCategoryDialog({})}>
              <Plus /> Categoria
            </Button>
            <Button disabled={categoryList.length === 0} onClick={() => setLineDialog({})}>
              <Plus /> Linha do orçamento
            </Button>
          </>
        }
      />

      <QueryState query={report}>
        {(data) =>
          data.categories.length === 0 ? (
            <Card>
              <EmptyState
                icon={Target}
                title="Nenhuma categoria ainda"
                description="Criem categorias como Buffet, Fotografia e Decoração. Dentro de cada uma, as linhas dizem quanto vocês pretendem gastar."
                action={
                  <Button onClick={() => setCategoryDialog({})}>
                    <Plus /> Criar a primeira categoria
                  </Button>
                }
              />
            </Card>
          ) : (
            <div className="space-y-5">
              <Card className="grid grid-cols-2 gap-x-6 gap-y-5 px-5 py-5 lg:grid-cols-4">
                <Stat label="Orçado" value={formatCents(data.totals.planned_cents)} />
                <Stat label="Comprometido" value={formatCents(data.totals.committed_cents)} hint="Contratos e gastos avulsos" />
                <Stat label="Pago" value={formatCents(data.totals.paid_cents)} />
                <Stat
                  label={data.totals.variance_cents < 0 ? "Acima do orçado" : "Ainda livre"}
                  value={formatCents(Math.abs(data.totals.variance_cents))}
                  tone={data.totals.variance_cents < 0 ? "danger" : "positive"}
                />
              </Card>

              {data.categories.map((row) => {
                const category = categoryList.find((item) => item.id === row.category_id);
                return (
                  <CategoryCard
                    key={row.category_id ?? "none"}
                    row={row}
                    lines={row.category_id === null ? [] : linesOf(row.category_id)}
                    onRename={() => category && setCategoryDialog({ record: category })}
                    onAddLine={() => row.category_id !== null && setLineDialog({ categoryId: row.category_id })}
                    onEditLine={(line) => setLineDialog({ record: line })}
                    onDelete={() =>
                      setDeleting({
                        path: `/categories/${row.category_id}`,
                        title: `Excluir ${row.name}?`,
                        text: "As linhas do orçamento desta categoria são excluídas junto. Fornecedores e gastos avulsos ficam sem categoria. Uma categoria com contratos não pode ser excluída.",
                      })
                    }
                    onDeleteLine={(line) =>
                      setDeleting({ path: `/budget_lines/${line.id}`, title: "Excluir esta linha?", text: `"${line.description}" sai do orçamento.` })
                    }
                  />
                );
              })}
            </div>
          )
        }
      </QueryState>

      {categoryDialog && <CategoryDialog editing={categoryDialog} onClose={() => setCategoryDialog(null)} />}
      {lineDialog && <BudgetLineDialog editing={lineDialog} categories={categoryList} onClose={() => setLineDialog(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={() => setDeleting(null)}
        title={deleting?.title ?? ""}
        description={deleting?.text}
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.path)}
      />
    </>
  );
}
