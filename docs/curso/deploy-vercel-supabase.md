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

# Colocar no ar: Vercel + Supabase, sem custo

A web (`apps/web`) e a API Rails (`apps/api`) ficam na **Vercel**, em dois projetos do plano
Hobby. O banco Postgres e, mais tarde, os anexos ficam no **Supabase**, no plano gratuito. O
porquê está no [ADR 0010](../adr/0010-hosting-on-vercel-and-supabase.md). Esta nota é o passo
a passo.

> [!warning] O que foi testado e o que não foi
> Testado em 13/12/2026, no Docker local: a imagem de `apps/api/Dockerfile.vercel` com o
> sistema de arquivos somente leitura e a porta definida de fora; um Postgres 18 cujo
> administrador tem os atributos do `postgres` do Supabase (não é superusuário); a criação do
> papel `my_wedding`; cadastro, gravação, painel e a recusa de origem estranha com os
> cabeçalhos que a Vercel envia; os três endpoints do cron, com e sem o segredo.
> **Não testado:** a Vercel e o Supabase de verdade, o pooler do Supabase, o Cron da Vercel e
> o envio de anexos. Os nomes de botões e campos abaixo vêm da documentação lida em
> 13/12/2026 e podem ter mudado. Se um passo não bater com a tela, parar e anotar o que
> aparece.

## O que o plano gratuito cobra em troca

- **Primeiro acesso lento.** Depois de 5 minutos sem ninguém usar, a Vercel desliga a API. A
  visita seguinte espera ela subir: entre 4 e 9 segundos nos testes locais.
- **4 horas de CPU por mês** na Vercel. Passou disso, o site fica pausado até alguém
  reativar; não vem cobrança. Para duas pessoas, deve sobrar muito.
- **O banco pausa depois de uma semana sem atividade.** Os jobs diários tocam o banco todo
  dia, então isso não deve acontecer; se acontecer, é um botão no painel do Supabase.
- **Sem backup automático.** Ver [o que fica para depois](#o-que-fica-para-depois).

## Antes de começar

- As mudanças precisam estar na `main` do GitHub.
- Quatro segredos, gerados na sua máquina (com `docker compose up -d` rodando). Guarde num
  gerenciador de senhas; não cole em conversa nem em arquivo do repositório. Todos saem só
  com letras e números, de propósito: símbolos quebrariam os endereços de conexão.

```powershell
docker compose exec api bin/rails secret
```

```powershell
docker compose exec api ruby -rsecurerandom -e "3.times { puts SecureRandom.hex(24) }"
```

O primeiro comando dá o `SECRET_KEY_BASE`. O segundo dá três valores: a **senha do
administrador** do banco, a **senha da aplicação** no banco e o **`CRON_SECRET`**.

## 1. Supabase: o banco

1. Criar a conta em <https://supabase.com> e um projeto novo, no plano **Free**.
   - **Database password:** a senha do administrador gerada acima.
   - **Region:** perto de onde a **API** roda, não de onde você está: cada tela faz várias
     consultas ao banco, e é a API que as faz. A Vercel roda no leste dos EUA por padrão,
     então `us-east-1` ou `us-east-2`. (O projeto do João foi criado em `us-east-2`.)
2. Conferir a **versão do Postgres** do projeto (nas configurações do banco). Tem de ser
   **17 ou mais nova**: o esquema usa um comando que não existe antes da 17.
3. Clicar em **Connect** e copiar os dados do **Session pooler** (não o "Direct connection",
   que no plano gratuito só funciona por IPv6, nem o "Transaction pooler"):
   - o **host**, parecido com `aws-0-sa-east-1.pooler.supabase.com`;
   - a **porta**, `5432`;
   - o **usuário**, no formato `postgres.CODIGO`. Esse `CODIGO` é a referência do projeto.
4. Desligar a **Data API** do projeto (nas configurações de API). O sistema não a usa: quem
   fala com o banco é só a API Rails.

Com isso dá para montar os dois endereços de conexão do passo seguinte:

| Variável | Valor |
|---|---|
| `DATABASE_ADMIN_URL` | `postgres://postgres.CODIGO:SENHA_DO_ADMINISTRADOR@HOST:5432/postgres?sslmode=require` |
| `DATABASE_URL` | `postgres://my_wedding.CODIGO:SENHA_DA_APLICACAO@HOST:5432/postgres?sslmode=require` |

O segundo usa um usuário que ainda não existe, `my_wedding`. É a própria API que o cria na
primeira subida, usando o primeiro endereço. A aplicação nunca conecta como `postgres`, porque
esse usuário ignora o isolamento entre casamentos.

## 2. Vercel: a API

1. Criar a conta em <https://vercel.com> entrando com o GitHub (plano **Hobby**).
2. **Add New → Project**, importar o repositório `MyWedding`.
   - **Project Name:** `mywedding-api` (ou outro; ele vira o endereço).
   - **Root Directory:** `apps/api`.
   - A Vercel deve reconhecer o projeto como **Container**, por causa do arquivo
     `Dockerfile.vercel`.
3. Em **Environment Variables**, criar as variáveis abaixo **marcando só o ambiente
   Production**. Sem isso, cada branch do GitHub subiria uma cópia da API ligada ao banco de
   verdade.

   | Variável | Valor |
   |---|---|
   | `PORT` | `3000` |
   | `SECRET_KEY_BASE` | o valor longo |
   | `DATABASE_ADMIN_URL` | o endereço do administrador |
   | `DATABASE_URL` | o endereço da aplicação |
   | `CRON_SECRET` | o terceiro valor gerado |
   | `ALLOW_SIGNUP` | `true` |
   | `WEB_ORIGIN` | por enquanto `https://example.com`; o endereço certo entra no passo 4 |

4. **Deploy**. Nos logs da aplicação deve aparecer `db:app_role: role my_wedding created.` e
   depois `Listening on`.
5. Anotar o endereço do projeto (algo como `mywedding-api.vercel.app`) e abrir
   `https://ENDERECO/up`. Uma página verde quer dizer que a API está no ar e falou com o banco.

## 3. Vercel: a web

1. No arquivo `apps/web/vercel.json`, trocar `REPLACE-WITH-THE-API-PROJECT.vercel.app` pelo
   endereço da API, commitar e enviar para a `main`. (Ou passar o endereço para o Claude, que
   faz a troca; o endereço não é segredo.)
2. **Add New → Project**, importar o **mesmo** repositório de novo.
   - **Project Name:** `mywedding` (ou outro).
   - **Root Directory:** `apps/web`.
3. Não há variável de ambiente para criar neste projeto.
4. **Deploy**. Anotar o endereço do site (algo como `mywedding.vercel.app`).

## 4. Ligar os dois

No projeto da **API**, em **Settings → Environment Variables**:

1. Trocar `WEB_ORIGIN` para `https://ENDERECO-DA-WEB` (com `https://`, sem barra no fim).
2. **Apagar `DATABASE_ADMIN_URL`.** Ela só servia para criar o usuário do banco; ficando lá,
   cada subida da API demora mais.
3. Fazer um **Redeploy**: na Vercel, variável nova só vale a partir do deploy seguinte.

## 5. Primeiro uso

1. Abrir o endereço da web e **criar a conta** do casamento.
2. Em **Configurações**, convidar a segunda pessoa. Sem servidor de e-mail configurado o
   convite não chega por e-mail, mas a tela mostra o **link do convite** para copiar e mandar.
3. Depois que os dois entraram, trocar `ALLOW_SIGNUP` para `false` no projeto da API e fazer
   um Redeploy, para ninguém mais conseguir criar conta.

## 6. Conferir

- **Cron.** No projeto da API, em **Settings → Cron Jobs**, devem aparecer três tarefas
  (`cleanup`, `cdi_sync`, `due_digest`). Dá para rodar uma na mão por ali. A do CDI responde
  `result: 0` quando o Banco Central está fora do ar; a do dia seguinte busca o que faltou.
- **Ninguém além da aplicação lê as tabelas.** No Supabase, em **SQL Editor**, rodar:

  ```sql
  select grantee, table_name, privilege_type
  from information_schema.role_table_grants
  where table_schema = 'public' and grantee in ('anon', 'authenticated');
  ```

  O resultado tem de vir **vazio**. Se vier alguma linha, avisar o Claude antes de lançar
  dados de verdade.

## O que fica para depois

- **Anexos** (contratos e comprovantes). No Supabase: criar um bucket **privado** em
  **Storage**, ligar a conexão S3 nas configurações de Storage e gerar um par de chaves. Na
  API, criar `S3_ENDPOINT` (`https://CODIGO.storage.supabase.co/storage/v1/s3`), `S3_REGION`
  (a que a tela do Supabase mostrar), `S3_BUCKET`, `S3_ACCESS_KEY_ID` e
  `S3_SECRET_ACCESS_KEY`. O arquivo vai do navegador direto para o Supabase, e esse caminho
  **não foi testado**: pode pedir ajuste. Sem isso, o resto funciona e só o envio de arquivo
  falha.
- **E-mail** (convite e resumo de vencimentos): variáveis `SMTP_*` e `MAIL_FROM`.
- **Backup do banco.** O plano gratuito não faz. Antes de lançar muita coisa, combinar uma
  cópia periódica (`pg_dump`).
- **Limite de tentativas** de login e de convite: fica fraco neste arranjo
  ([ADR 0010](../adr/0010-hosting-on-vercel-and-supabase.md)). Sem efeito para duas pessoas;
  precisa ser resolvido antes de mandar a página de convidados para a lista.

## Registro do primeiro deploy

- **14/12/2026: o build da web falhou com `ERR_PNPM_BROKEN_LOCKFILE`** ("expected a single
  document in the stream, but found more"). O pnpm 12 grava o `pnpm-lock.yaml` em dois
  documentos YAML, os dois com `lockfileVersion: '9.0'`; a Vercel escolhe o pnpm pela versão
  do lockfile, pegou o pnpm 9, e ele não lê esse formato. Reproduzido num container com o
  pnpm 9.15.9. O guia mandava criar a variável `ENABLE_EXPERIMENTAL_COREPACK` no painel, e
  um passo manual é fácil de faltar: agora o `apps/web/vercel.json` chama `corepack pnpm`,
  que usa a versão do campo `packageManager`, e não depende de nada no painel.
- **14/12/2026: a API caía em toda rota com `500 FUNCTION_INVOCATION_FAILED`,** em cerca de 3
  segundos. Os logs do projeto na Vercel (menu **Logs**) mostraram
  `password authentication failed for user "postgres"` vindo de `db:app_role`: a senha em
  `DATABASE_ADMIN_URL` não era a "Database password" do projeto no Supabase. O erro da Vercel
  é genérico; a causa só aparece nos logs, e o plano Hobby os guarda por uma hora.
- O mesmo registro confirmou o que não tinha sido testado: a Vercel roda o container de
  `Dockerfile.vercel`, entrega as variáveis de ambiente e alcança o pooler do Supabase por
  IPv4. O aviso `/root is not writable` nos logs é inofensivo.
- Cada visita com a senha errada vira uma tentativa de login recusada no banco. Enquanto o
  erro durar, não ficar recarregando a página.

## Quando algo der errado

| Sintoma | Onde olhar |
|---|---|
| A Vercel não reconhece a API como Container | Conferir se o **Root Directory** é `apps/api`. Se for, escolher o preset **Container** nas configurações de build do projeto. |
| A API não sobe e o log fala em porta | Falta a variável `PORT` = `3000`. |
| Toda rota responde `500 FUNCTION_INVOCATION_FAILED` | O container caiu ao iniciar. O motivo está em **Logs**, no projeto da API. |
| `password authentication failed` ou `Tenant or user not found` | Usuário, senha ou `CODIGO` errados num dos endereços. Logo depois de criar o usuário, o pooler pode levar um instante para conhecê-lo: abrir `/up` de novo. |
| A senha da aplicação mudou | Recolocar `DATABASE_ADMIN_URL` por um deploy: a subida acerta a senha do usuário. |
| Erro ao carregar o esquema, perto de `transaction_timeout` | O Postgres é anterior ao 17. |
| Toda chamada dá erro 500 e o log mostra `The database role bypasses row level security` | `DATABASE_URL` está usando o usuário `postgres`. Tem de ser `my_wedding.CODIGO`. |
| O site abre, mas entrar ou criar conta responde "Origem não permitida" | `WEB_ORIGIN` na API não é exatamente o endereço da web, ou faltou o Redeploy. |
| O site abre, mas toda chamada dá erro 404 ou 502 | O endereço da API no `apps/web/vercel.json` está errado, ou a API caiu (ver `/up`). |
| A Vercel falha ao instalar dependências da web com `ERR_PNPM_BROKEN_LOCKFILE` | Ela usou um pnpm antigo. O `installCommand` do `apps/web/vercel.json` tem de ser `corepack pnpm install --frozen-lockfile`. |
| O cron responde 404 | `CRON_SECRET` não está definido na API. Com 401, o valor mudou e faltou o Redeploy. |
| O site mostra `DEPLOYMENT_PAUSED` | Estourou o limite mensal do plano Hobby. |
| O banco parou de responder depois de dias sem uso | O Supabase pausou o projeto: reativar no painel dele. |
