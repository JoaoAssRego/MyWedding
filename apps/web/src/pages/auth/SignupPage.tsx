import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { api, fieldError } from "@/lib/api";
import { useApiMutation } from "@/lib/hooks";
import { SESSION_KEY } from "@/lib/queryClient";
import type { SessionData } from "@/lib/types";
import { AuthLayout } from "./AuthLayout";

export function SignupPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "", weddingName: "", weddingDate: "" });
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  const signup = useApiMutation(
    () =>
      api.post<SessionData>("/signup", {
        name: form.name,
        email: form.email,
        password: form.password,
        wedding: { name: form.weddingName, wedding_date: form.weddingDate || null },
      }),
    {
      toastError: false,
      onSuccess: (session) => {
        queryClient.setQueryData(SESSION_KEY, session);
        navigate("/", { replace: true });
      },
    },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    signup.mutate();
  }

  return (
    <AuthLayout
      title="Comecem por aqui"
      subtitle="Uma conta para você; depois é só convidar quem planeja junto."
      footer={
        <>
          Já têm conta?{" "}
          <Link to="/entrar" className="font-medium text-accent hover:underline">
            Entrar
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Seu nome" error={fieldError(signup.error, "name")}>
          <Input autoComplete="name" required autoFocus value={form.name} onChange={set("name")} />
        </Field>
        <Field label="E-mail" error={fieldError(signup.error, "email")}>
          <Input type="email" autoComplete="email" required value={form.email} onChange={set("email")} />
        </Field>
        <Field label="Senha" hint="Pelo menos 8 caracteres." error={fieldError(signup.error, "password")}>
          <Input type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={set("password")} />
        </Field>
        <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-[1fr_auto]">
          <Field label="Nome do casamento" optional>
            <Input placeholder="Ana & Bruno" value={form.weddingName} onChange={set("weddingName")} />
          </Field>
          <Field label="Data" optional>
            <Input type="date" value={form.weddingDate} onChange={set("weddingDate")} />
          </Field>
        </div>
        <FormError error={signup.error} />
        <Button type="submit" className="w-full" disabled={signup.isPending}>
          {signup.isPending ? "Criando…" : "Criar conta"}
        </Button>
      </form>
    </AuthLayout>
  );
}
