import { FileText, Plus, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { initialSchedule, ScheduleEditor, schedulePayload, scheduleProblem } from "@/components/ScheduleEditor";
import { Button } from "@/components/ui/button";
import { Modal, ModalActions } from "@/components/ui/dialog";
import { Field, FormError, Input, MoneyInput, Select, Textarea, useMoneyField } from "@/components/ui/form";
import { Badge, Card, EmptyState, PageHeader, ProgressBar, QueryState, Stat, Table, Td, Th, Tr } from "@/components/ui/layout";
import { api, fieldError } from "@/lib/api";
import { formatShortDate, todayISO } from "@/lib/dates";
import { useApiMutation, useApiQuery } from "@/lib/hooks";
import { formatCents, percentOf } from "@/lib/money";
import type { Category, Contract, Vendor } from "@/lib/types";

function NewContractDialog({ vendors, categories, vendorId, onClose }: { vendors: Vendor[]; categories: Category[]; vendorId?: number; onClose: () => void }) {
  const navigate = useNavigate();
  const firstVendor = vendors.find((vendor) => vendor.id === vendorId) ?? vendors[0];
  const [vendor, setVendor] = useState(String(firstVendor?.id ?? ""));
  const [category, setCategory] = useState(String(firstVendor?.category_id ?? categories[0]?.id ?? ""));
  const [description, setDescription] = useState("");
  const [signedOn, setSignedOn] = useState(todayISO());
  const [notes, setNotes] = useState("");
  const total = useMoneyField();
  const [schedule, setSchedule] = useState(() => initialSchedule(todayISO()));

  const create = useApiMutation(
    () =>
      api.post<Contract>("/contracts", {
        vendor_id: Number(vendor),
        category_id: Number(category),
        description,
        total_cents: total.cents,
        signed_on: signedOn || null,
        notes: notes || null,
        schedule: schedulePayload(schedule, total.cents),
      }),
    { toastError: false, success: "Contrato criado.", onSuccess: (contract) => navigate(`/contratos/${contract.id}`) },
  );

  function chooseVendor(id: string) {
    setVendor(id);
    // A vendor usually belongs to one category: suggest it.
    const chosen = vendors.find((item) => String(item.id) === id);
    if (chosen?.category_id) setCategory(String(chosen.category_id));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    create.mutate();
  }

  const problem = scheduleProblem(schedule, total.cents);

  return (
    <Modal open onOpenChange={onClose} title="Novo contrato" description="O que foi fechado com um fornecedor, e como será pago." size="lg">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Fornecedor" error={fieldError(create.error, "vendor", "vendor_id")}>
            <Select required value={vendor} onChange={(event) => chooseVendor(event.target.value)}>
              {vendors.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Categoria" error={fieldError(create.error, "category", "category_id")}>
            <Select required value={category} onChange={(event) => setCategory(event.target.value)}>
              {categories.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="O que foi contratado" error={fieldError(create.error, "description")}>
          <Input required maxLength={200} placeholder="Jantar para 120 convidados" value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Valor total" error={fieldError(create.error, "total_cents")}>
            <MoneyInput required value={total.text} onChange={total.setText} />
          </Field>
          <Field label="Assinado em" optional>
            <Input type="date" value={signedOn} onChange={(event) => setSignedOn(event.target.value)} />
          </Field>
        </div>
        <ScheduleEditor state={schedule} onChange={setSchedule} totalCents={total.cents} />
        <Field label="Observações" optional>
          <Textarea maxLength={5000} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        <FormError error={create.error} />
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={create.isPending || problem !== null}>
            Criar contrato
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

export function ContractsPage() {
  const [search, setSearch] = useSearchParams();
  const vendorId = search.get("vendor_id") ? Number(search.get("vendor_id")) : undefined;

  const contracts = useApiQuery<Contract[]>(["contracts"], "/contracts", { vendor_id: vendorId });
  const vendors = useApiQuery<Vendor[]>(["vendors"], "/vendors");
  const categories = useApiQuery<Category[]>(["categories"], "/categories");
  const [creating, setCreating] = useState(false);

  const vendorList = vendors.data ?? [];
  const categoryList = categories.data ?? [];
  const canCreate = vendorList.length > 0 && categoryList.length > 0;
  const filteredVendor = vendorList.find((vendor) => vendor.id === vendorId);

  return (
    <>
      <PageHeader
        title="Contratos"
        description="Cada contrato tem um total e um plano de parcelas. O que já foi pago vem dos pagamentos alocados às parcelas."
        actions={
          <Button disabled={!canCreate} onClick={() => setCreating(true)}>
            <Plus /> Novo contrato
          </Button>
        }
      />

      {vendors.data && categories.data && !canCreate && (
        <Card className="mb-5 px-5 py-4 text-sm text-ink-soft">
          Um contrato precisa de um fornecedor e de uma categoria. Cadastrem primeiro{" "}
          {categoryList.length === 0 && (
            <Link to="/orcamento" className="font-medium text-accent hover:underline">
              uma categoria no orçamento
            </Link>
          )}
          {categoryList.length === 0 && vendorList.length === 0 && " e "}
          {vendorList.length === 0 && (
            <Link to="/fornecedores" className="font-medium text-accent hover:underline">
              um fornecedor
            </Link>
          )}
          .
        </Card>
      )}

      {filteredVendor && (
        <p className="mb-4 flex items-center gap-2 text-sm text-ink-soft">
          Mostrando só os contratos de <Badge tone="accent">{filteredVendor.name}</Badge>
          <Button variant="ghost" size="sm" onClick={() => setSearch({})}>
            <X /> Limpar filtro
          </Button>
        </p>
      )}

      <QueryState query={contracts}>
        {(list) => {
          if (list.length === 0) {
            return (
              <Card>
                <EmptyState
                  icon={FileText}
                  title="Nenhum contrato ainda"
                  description="Lancem aqui o que já foi fechado: buffet, fotógrafo, espaço. As parcelas entram na projeção de caixa do painel."
                  action={
                    canCreate && (
                      <Button onClick={() => setCreating(true)}>
                        <Plus /> Lançar o primeiro contrato
                      </Button>
                    )
                  }
                />
              </Card>
            );
          }
          const total = list.reduce((sum, contract) => sum + contract.total_cents, 0);
          const paid = list.reduce((sum, contract) => sum + contract.paid_cents, 0);
          return (
            <div className="space-y-5">
              <Card className="grid grid-cols-1 gap-5 px-5 py-5 sm:grid-cols-3">
                <Stat label="Contratado" value={formatCents(total)} hint={`${list.length} ${list.length === 1 ? "contrato" : "contratos"}`} />
                <Stat label="Pago" value={formatCents(paid)} hint={`${Math.round(percentOf(paid, total))}% do contratado`} />
                <Stat label="Falta pagar" value={formatCents(total - paid)} />
              </Card>
              <Card>
                <Table>
                  <thead>
                    <tr>
                      <Th>Contrato</Th>
                      <Th>Categoria</Th>
                      <Th numeric>Total</Th>
                      <Th className="min-w-40">Pago</Th>
                      <Th numeric>Falta</Th>
                      <Th>Próximo vencimento</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((contract) => (
                      <Tr key={contract.id}>
                        <Td>
                          <Link to={`/contratos/${contract.id}`} className="font-medium hover:text-accent hover:underline">
                            {contract.vendor_name}
                          </Link>
                          <span className="block text-xs text-ink-soft">{contract.description}</span>
                        </Td>
                        <Td>{contract.category_name}</Td>
                        <Td numeric>{formatCents(contract.total_cents)}</Td>
                        <Td>
                          <span className="tabular text-xs text-ink-soft">{formatCents(contract.paid_cents)}</span>
                          <ProgressBar className="mt-1" percent={percentOf(contract.paid_cents, contract.total_cents)} tone="positive" />
                        </Td>
                        <Td numeric className="font-medium">
                          {formatCents(contract.outstanding_cents)}
                        </Td>
                        <Td className="whitespace-nowrap">
                          {contract.next_due_on ? formatShortDate(contract.next_due_on) : <Badge tone="positive">Quitado</Badge>}
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </Card>
            </div>
          );
        }}
      </QueryState>

      {creating && <NewContractDialog vendors={vendorList} categories={categoryList} vendorId={vendorId} onClose={() => setCreating(false)} />}
    </>
  );
}
