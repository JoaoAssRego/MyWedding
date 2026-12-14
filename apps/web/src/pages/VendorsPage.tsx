import { Pencil, Plus, Store, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { Card, EmptyState, PageHeader, QueryState, Table, Td, Th, Tr } from "@/components/ui/layout";
import { api, fieldError } from "@/lib/api";
import { useApiMutation, useApiQuery } from "@/lib/hooks";
import type { Category, Vendor } from "@/lib/types";

// A dialog is either closed (null), creating, or editing one record.
type Editing<T> = { record?: T } | null;

/** An optional text field left empty is sent as null, never as "". */
function orNull(text: string): string | null {
  return text.trim() === "" ? null : text.trim();
}

function VendorDialog({ editing, categories, onClose }: { editing: { record?: Vendor }; categories: Category[]; onClose: () => void }) {
  const record = editing.record;
  const [name, setName] = useState(record?.name ?? "");
  const [categoryId, setCategoryId] = useState(record?.category_id ? String(record.category_id) : "");
  const [contactName, setContactName] = useState(record?.contact_name ?? "");
  const [phone, setPhone] = useState(record?.phone ?? "");
  const [email, setEmail] = useState(record?.email ?? "");
  const [taxId, setTaxId] = useState(record?.document ?? "");
  const [notes, setNotes] = useState(record?.notes ?? "");

  const save = useApiMutation(
    () => {
      const body = {
        name,
        category_id: categoryId === "" ? null : Number(categoryId),
        contact_name: orNull(contactName),
        phone: orNull(phone),
        email: orNull(email),
        document: orNull(taxId),
        notes: orNull(notes),
      };
      return record ? api.patch<Vendor>(`/vendors/${record.id}`, body) : api.post<Vendor>("/vendors", body);
    },
    { toastError: false, success: record ? "Fornecedor atualizado." : "Fornecedor cadastrado.", onSuccess: onClose },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal open onOpenChange={onClose} title={record ? "Editar fornecedor" : "Novo fornecedor"}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome" error={fieldError(save.error, "name")}>
            <Input required autoFocus maxLength={120} placeholder="Buffet Bela Mesa" value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="Categoria" optional error={fieldError(save.error, "category", "category_id")}>
            <Select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              <option value="">Sem categoria</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Pessoa de contato" optional error={fieldError(save.error, "contact_name")}>
            <Input maxLength={120} placeholder="Com quem vocês falam" value={contactName} onChange={(event) => setContactName(event.target.value)} />
          </Field>
          <Field label="Telefone" optional error={fieldError(save.error, "phone")}>
            <Input type="tel" maxLength={120} placeholder="(11) 99999-0000" value={phone} onChange={(event) => setPhone(event.target.value)} />
          </Field>
          <Field label="E-mail" optional error={fieldError(save.error, "email")}>
            <Input type="email" placeholder="contato@fornecedor.com.br" value={email} onChange={(event) => setEmail(event.target.value)} />
          </Field>
          <Field label="CPF ou CNPJ" optional error={fieldError(save.error, "document")}>
            <Input maxLength={120} placeholder="00.000.000/0001-00" value={taxId} onChange={(event) => setTaxId(event.target.value)} />
          </Field>
        </div>
        <Field label="Anotações" optional error={fieldError(save.error, "notes")}>
          <Textarea maxLength={5000} placeholder="O que foi combinado, indicações, impressões da visita…" value={notes} onChange={(event) => setNotes(event.target.value)} />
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

export function VendorsPage() {
  const vendors = useApiQuery<Vendor[]>(["vendors"], "/vendors");
  const categories = useApiQuery<Category[]>(["categories"], "/categories");

  const [dialog, setDialog] = useState<Editing<Vendor>>(null);
  const [deleting, setDeleting] = useState<Vendor | null>(null);

  // A vendor with contracts is refused with a 409; the default toast shows the API's message.
  const remove = useApiMutation((vendor: Vendor) => api.delete(`/vendors/${vendor.id}`), {
    success: "Fornecedor excluído.",
    onSuccess: () => setDeleting(null),
  });

  return (
    <>
      <PageHeader
        title="Fornecedores"
        description="Quem vocês contrataram ou estão cotando, com o contato de cada um à mão."
        actions={
          <Button onClick={() => setDialog({})}>
            <Plus /> Fornecedor
          </Button>
        }
      />

      <QueryState query={vendors}>
        {(data) => (
          <Card>
            {data.length === 0 ? (
              <EmptyState
                icon={Store}
                title="Nenhum fornecedor ainda"
                description="Cadastrem o buffet, o fotógrafo, a decoração… Depois, cada contrato fechado fica ligado ao seu fornecedor."
                action={
                  <Button onClick={() => setDialog({})}>
                    <Plus /> Cadastrar o primeiro fornecedor
                  </Button>
                }
              />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Nome</Th>
                    <Th>Categoria</Th>
                    <Th>Contato</Th>
                    <Th>Telefone / e-mail</Th>
                    <Th>
                      <span className="sr-only">Ações</span>
                    </Th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((vendor) => (
                    <Tr key={vendor.id}>
                      <Td>
                        <span className="font-medium">{vendor.name}</span>
                        {vendor.document && <span className="block text-xs text-ink-soft">{vendor.document}</span>}
                      </Td>
                      <Td className="whitespace-nowrap">{vendor.category_name ?? <span className="text-muted">Sem categoria</span>}</Td>
                      <Td>{vendor.contact_name ?? <span className="text-muted">—</span>}</Td>
                      <Td>
                        {vendor.phone && <span className="block whitespace-nowrap">{vendor.phone}</span>}
                        {vendor.email && (
                          <a href={`mailto:${vendor.email}`} className="block text-ink-soft hover:text-accent hover:underline">
                            {vendor.email}
                          </a>
                        )}
                        {!vendor.phone && !vendor.email && <span className="text-muted">—</span>}
                      </Td>
                      <Td>
                        <div className="flex items-center justify-end gap-1">
                          <Button asChild variant="ghost" size="sm">
                            <Link to={`/contratos?vendor_id=${vendor.id}`}>Contratos</Link>
                          </Button>
                          <Button variant="ghost" size="icon" aria-label={`Editar ${vendor.name}`} onClick={() => setDialog({ record: vendor })}>
                            <Pencil />
                          </Button>
                          <Button variant="ghost" size="icon" aria-label={`Excluir ${vendor.name}`} onClick={() => setDeleting(vendor)}>
                            <Trash2 />
                          </Button>
                        </div>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        )}
      </QueryState>

      {dialog && <VendorDialog editing={dialog} categories={categories.data ?? []} onClose={() => setDialog(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={() => setDeleting(null)}
        title={`Excluir ${deleting?.name ?? "fornecedor"}?`}
        description="Um fornecedor com contratos não pode ser excluído. Pagamentos avulsos feitos a ele continuam registrados, sem o fornecedor."
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </>
  );
}
