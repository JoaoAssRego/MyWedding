---
tipo: referencia
atualizado: 2026-12-13
aliases:
  - Deploy
  - Colocar no ar
tags:
  - curso
  - deploy
---

# Colocar no ar: Vercel + Railway

A web (`apps/web`) fica na **Vercel**; a API Rails e o Postgres ficam na **Railway**. O porquê
está no [ADR 0009](../adr/0009-hosting-on-vercel-and-railway.md). Esta nota é o passo a passo.

> [!warning] O que foi testado e o que não foi
> Testado em 13/12/2026, no Docker local: a imagem de `apps/api/Dockerfile` subindo contra um
> Postgres que só tem superusuário (como o da Railway), com a porta definida pela plataforma;
> a criação do papel `my_wedding`; cadastro, gravação e a recusa de origem estranha com os
> cabeçalhos que a Vercel envia; e a segunda subida sem a credencial de administrador.
> **Não testado:** as plataformas de verdade. Os nomes de botões e campos abaixo vêm da
> documentação lida em 13/12/2026 e podem ter mudado.

## Antes de começar

- O repositório precisa estar no GitHub com estas mudanças na `main`.
- Duas senhas, geradas aqui na máquina (com `docker compose up -d` rodando). Guarde as duas
  num gerenciador de senhas; não cole em conversa nem em arquivo do repositório.

```powershell
docker compose exec api bin/rails secret
```

```powershell
docker compose exec api ruby -rsecurerandom -e "puts SecureRandom.hex(24)"
```

A primeira (longa) é o `SECRET_KEY_BASE`. A segunda é a senha do banco da aplicação.

## 1. Railway: banco e API

1. Criar a conta em <https://railway.com> entrando com o GitHub, e assinar o plano **Hobby**
   (US$ 5 por mês, que já incluem US$ 5 de uso). O plano gratuito põe o serviço para dormir, e
   os jobs diários não rodariam.
2. **New Project** e adicionar um banco **PostgreSQL**. Ele precisa ser **versão 17 ou 18**:
   o esquema usa um comando que não existe antes da 17.
3. No mesmo projeto, adicionar um serviço a partir do **repositório do GitHub** `MyWedding`.
4. No serviço, em **Settings**, definir **Root Directory** como `apps/api`. A Railway acha o
   `Dockerfile` dessa pasta sozinha.
5. Em **Variables**, criar:

   | Variável | Valor |
   |---|---|
   | `DATABASE_ADMIN_URL` | `${{Postgres.DATABASE_URL}}` |
   | `DATABASE_URL` | `postgres://my_wedding:SENHA_DO_BANCO@${{Postgres.PGHOST}}:${{Postgres.PGPORT}}` |
   | `SECRET_KEY_BASE` | a senha longa |
   | `SOLID_QUEUE_IN_PUMA` | `1` |
   | `ALLOW_SIGNUP` | `true` |
   | `WEB_ORIGIN` | por enquanto `https://example.com`; o endereço certo entra no passo 3 |

   `Postgres` é o nome do serviço do banco no projeto; se estiver com outro nome, usar esse.
   O `DATABASE_URL` **não tem nome de banco no fim**, de propósito: a aplicação cria o dela.
6. Ainda em **Settings**, definir o **Healthcheck Path** como `/up`.
7. Fazer o deploy e abrir os logs. Devem aparecer `db:app_role: role my_wedding created.`,
   `Created database 'my_wedding_production'` e `Listening on`.
8. Em **Settings → Networking → Public Networking**, clicar em **Generate Domain**. Anotar o
   endereço (algo como `xxxx.up.railway.app`). Abrir `https://ENDERECO/up`: uma página verde
   quer dizer que a API está no ar.

## 2. Vercel: a web

1. No arquivo `apps/web/vercel.json`, trocar `REPLACE-WITH-THE-API-DOMAIN.up.railway.app`
   pelo endereço anotado, commitar e enviar para a `main`. (Ou passar o endereço para o Claude,
   que faz a troca; o endereço não é segredo.)
2. Criar a conta em <https://vercel.com> entrando com o GitHub e **importar** o repositório.
3. Na tela de importação, em **Root Directory**, clicar em **Edit** e escolher `apps/web`.
4. Em **Environment Variables**, criar `ENABLE_EXPERIMENTAL_COREPACK` com o valor `1`. É o
   que faz a Vercel usar o pnpm 12 declarado no `package.json`.
5. **Deploy**. Anotar o endereço do site (algo como `mywedding-xxxx.vercel.app`).

## 3. Ligar os dois

1. Na Railway, trocar `WEB_ORIGIN` para `https://ENDERECO-DA-VERCEL` (com `https://`, sem
   barra no fim). É o endereço que vai nos links dos e-mails e o que a API aceita como origem.
2. Apagar a variável `DATABASE_ADMIN_URL`: ela só servia para criar o papel do banco.
3. A Railway refaz o deploy. Nos logs, agora aparece
   `db:app_role: DATABASE_ADMIN_URL is not set, nothing to do.`

## 4. Primeiro uso

1. Abrir o endereço da Vercel e **criar a conta** do casamento.
2. Em **Configurações**, convidar a segunda pessoa. Sem servidor de e-mail configurado o
   convite não chega por e-mail, mas a tela mostra o **link do convite** para copiar e mandar.
3. Depois que os dois entraram, trocar `ALLOW_SIGNUP` para `false` na Railway, para ninguém
   mais conseguir criar conta.

## O que fica para depois

- **Anexos** (contratos e comprovantes): precisam de um bucket S3 compatível e das variáveis
  `S3_*` de `deploy/env.example`. Sem isso, o resto funciona e só o envio de arquivo falha.
- **E-mail** (convite e resumo de vencimentos): variáveis `SMTP_*` e `MAIL_FROM`.
- **Backup do banco.** Os dados passam a morar na Railway. Antes de lançar muita coisa, ver o
  que o plano oferece de backup e combinar um `pg_dump` periódico.
- **Limite de tentativas compartilhado** entre visitantes, por causa do proxy da Vercel. Sem
  efeito para duas pessoas; precisa ser resolvido antes de mandar a página de convidados para
  a lista ([ADR 0009](../adr/0009-hosting-on-vercel-and-railway.md)).

## Quando algo der errado

| Sintoma | Onde olhar |
|---|---|
| A API sobe, mas toda chamada dá erro 500 e o log mostra `The database role bypasses row level security` | `DATABASE_URL` está usando o usuário `postgres`. Tem de ser `my_wedding`. |
| `password authentication failed for user "my_wedding"` | A senha mudou no `DATABASE_URL` depois da primeira subida. Recolocar o `DATABASE_ADMIN_URL` por um deploy: ele acerta a senha. |
| Erro de sintaxe ao carregar o esquema, perto de `transaction_timeout` | O Postgres é anterior ao 17. |
| O site abre, mas entrar ou criar conta responde "Origem não permitida" | `WEB_ORIGIN` na Railway não é exatamente o endereço da Vercel. |
| O site abre, mas toda chamada dá erro 404 ou 502 | O endereço da API no `apps/web/vercel.json` está errado, ou a API caiu (ver `/up`). |
| A Vercel falha ao instalar dependências | Falta `ENABLE_EXPERIMENTAL_COREPACK=1`. |
