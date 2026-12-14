import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { QueryState } from "@/components/ui/layout";
import { api, fieldError } from "@/lib/api";
import { useApiMutation, useApiQuery, useSession } from "@/lib/hooks";
import { SESSION_KEY } from "@/lib/queryClient";
import type { InvitationPreview, SessionData } from "@/lib/types";
import { AuthLayout } from "./AuthLayout";

/**
 * /convite/:token — the link sent by e-mail. Three cases, decided by the API:
 * already logged in as the invited e-mail (one click), an account with that
 * e-mail exists (ask the password), or a new account (ask name and password).
 */
export function AcceptInvitePage() {
  const { token = "" } = useParams();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const session = useSession();
  const invitation = useApiQuery<InvitationPreview>(["invitation", token], `/invitations/by_token/${encodeURIComponent(token)}`);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");

  const accept = useApiMutation(
    () => api.post<SessionData>(`/invitations/by_token/${encodeURIComponent(token)}/accept`, { name, password }),
    {
      toastError: false,
      onSuccess: (data) => {
        queryClient.setQueryData(SESSION_KEY, data);
        navigate("/", { replace: true });
      },
    },
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    accept.mutate();
  }

  if (invitation.isError) {
    return (
      <AuthLayout title="Convite não encontrado" subtitle="Este link é inválido, já foi usado ou expirou. Peça um novo convite a quem administra o casamento.">
        <Button asChild variant="secondary" className="w-full">
          <Link to="/entrar">Ir para o login</Link>
        </Button>
      </AuthLayout>
    );
  }

  return (
    <QueryState query={invitation}>
      {(invite) => {
        const loggedInAsInvited = session.data?.user.email === invite.email;
        return (
          <AuthLayout
            title={invite.wedding_name}
            subtitle={
              <>
                {invite.invited_by} convidou <strong className="font-medium text-ink">{invite.email}</strong> para planejar junto.
              </>
            }
          >
            <form onSubmit={submit} className="space-y-4">
              {loggedInAsInvited ? null : invite.account_exists ? (
                <Field label="Sua senha" hint={`Já existe uma conta com ${invite.email}.`}>
                  <Input type="password" autoComplete="current-password" required autoFocus value={password} onChange={(event) => setPassword(event.target.value)} />
                </Field>
              ) : (
                <>
                  <Field label="Seu nome" error={fieldError(accept.error, "name")}>
                    <Input autoComplete="name" required autoFocus value={name} onChange={(event) => setName(event.target.value)} />
                  </Field>
                  <Field label="Crie uma senha" hint="Pelo menos 8 caracteres." error={fieldError(accept.error, "password")}>
                    <Input type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} />
                  </Field>
                </>
              )}
              <FormError error={accept.error} />
              <Button type="submit" className="w-full" disabled={accept.isPending}>
                Aceitar convite
              </Button>
            </form>
          </AuthLayout>
        );
      }}
    </QueryState>
  );
}
