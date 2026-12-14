import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { api } from "@/lib/api";
import { useApiMutation } from "@/lib/hooks";
import { SESSION_KEY } from "@/lib/queryClient";
import type { SessionData } from "@/lib/types";
import { AuthLayout } from "./AuthLayout";

/** Shown to someone who is logged in but belongs to no wedding. */
export function CreateWeddingPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [date, setDate] = useState("");

  const create = useApiMutation(() => api.post<SessionData>("/weddings", { name, wedding_date: date || null }), {
    toastError: false,
    onSuccess: (session) => queryClient.setQueryData(SESSION_KEY, session),
  });
  const logout = useApiMutation(() => api.delete("/session"), {
    onSuccess: () => {
      queryClient.clear();
      queryClient.setQueryData(SESSION_KEY, null);
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    create.mutate();
  }

  return (
    <AuthLayout
      title="Qual é o casamento?"
      subtitle="Sua conta não está em nenhum casamento. Crie um, ou peça um convite para quem já criou."
      footer={
        <Button variant="link" onClick={() => logout.mutate()}>
          Sair
        </Button>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nome do casamento">
          <Input required autoFocus placeholder="Ana & Bruno" value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Data" optional>
          <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </Field>
        <FormError error={create.error} />
        <Button type="submit" className="w-full" disabled={create.isPending}>
          Criar casamento
        </Button>
      </form>
    </AuthLayout>
  );
}
