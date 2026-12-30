---
tipo: progresso
atualizado: 2026-12-29
modulo_atual: 5
aula_atual: "5.7"
aliases:
  - Onde estou
tags:
  - curso
---

# Onde estou

Nota viva: diz em que ponto da trilha o João está **agora**. É a primeira coisa que o Claude lê
antes de uma aula, e é reescrita ao final de cada sessão — o histórico fica nas aulas, não aqui.

> [!abstract] Agora
> **Em 12/12/2026 o sistema foi implementado inteiro pelo Claude**, a pedido do João: o roadmap
> completo do README, API e web. O curso continua, agora lendo, estragando e estendendo esse
> código ([mudança de rota](00-plano-de-estudos.md#mudança-de-rota-12122026),
> [método novo](como-ensinar.md#papéis)).
>
> **Em 14/12/2026 entraram duas coisas pedidas pelo João:** investimento separado da conta
> ([ADR 0011](../adr/0011-investments-inside-accounts.md)) e o **controle mensal** de gastos
> ([ADR 0012](../adr/0012-monthly-bills-as-rules.md)). Estão na **`main` desde 15/12/2026**, a pedido
> dele ([Estado](#estado)).
>
> **Em 18/12/2026 o João pediu o salário de cada noivo** no controle mensal: a renda do mês
> passou a ser o salário de cada um de quem administra mais as "outras rendas"
> ([ADR 0013](../adr/0013-income-from-member-salaries.md)). Foi do branch
> `claude/couple-salaries` para a **`main` em 18/12/2026**, a pedido dele ([Estado](#sessão-de-18122026-salário-de-cada-noivo)).
>
> **Em 29/12/2026 o João pediu para juntar Orçamento, Fornecedores e Contratos.** Ficou a página
> **Contratos**, com uma ficha por contrato, e um botão "Editar orçamento"
> ([ADR 0015](../adr/0015-one-page-for-budget-vendors-and-contracts.md)). Foi do branch
> `claude/budget-suppliers-integration-9535fc` para a **`main` em 29/12/2026**, a pedido dele,
> **sem teste no navegador** ([Estado](#sessão-de-29122026-contratos-no-centro)).
>
> **Em 29/12/2026 o João pediu para juntar pagamentos, extratos e parcelas no controle mensal**,
> em forma de calendário. Escolheu o exemplo A (mês na grade), e ele foi do branch
> `claude/unified-payments-calendar-c46bab` para a **`main` em 29/12/2026**, a pedido dele, **sem o
> teste do navegador** ([Estado](#sessão-de-29122026-calendário-financeiro),
> [ADR 0014](../adr/0014-the-month-counts-money-by-day.md)).
>
> No **aprendizado**, o João segue no **módulo 5 — Rails API e Postgres**: aulas 5.1 a 5.6
> fechadas (a 5.6 em 06/12), e a [5.7 — teste contra o Postgres](modulo-05/05-7-teste-contra-o-postgres.md)
> em andamento, [reapontada](modulo-05/05-7-teste-contra-o-postgres.md#reapontada-em-12122026)
> para os testes que agora existem. Depois dela, a
> [revisão oral](modulo-05/README.md#revisão-oral-de-fechamento) do módulo.

## Estado

### Sessão de 29/12/2026: contratos no centro

O pedido começou como "juntar Orçamento + Fornecedores", e Contratos entrou no meio. A primeira
versão, tudo por categoria, chegou a ser implementada. O João pediu então três designs, não
gostou de nenhum ("faça o foco principal dessa página ser o contrato") e, na segunda rodada,
escolheu o **D, fichas de contrato** ([canvas](https://claude.ai/artifact/HJi8EX78VD4ctFk8fKmWqP)).

O que ele decidiu:

- cada fornecedor tem um **valor cotado** opcional;
- a página tem o **contrato no centro**, e o orçamento fica atrás de um botão;
- **coisas podem ser orçadas e nunca virar contrato**: isso não é pendência, e a tela não cobra.

Como ficou:

- **`/contratos`**: uma ficha por contrato, a que vence primeiro na frente, com contato, total,
  barra dividida em parcelas, próximo pagamento com "Pagar" e a situação da categoria. Embaixo,
  "Sem contrato": categorias orçadas sem contrato e fornecedores só cotados.
- **`/orcamento`**: a tela de antes (categorias e linhas), fora do menu, aberta por "Editar
  orçamento". `/fornecedores` leva a `/contratos`.
- **API**: `vendors.quoted_cents` (migration que só acrescenta a coluna, com `CHECK`). A cotação
  não entra em comprometido nem em relatório.
- **Corrigido de passagem:** o aviso de excluir categoria dizia que fornecedores e pagamentos
  impediam a exclusão; só contratos impedem.

> [!note] Limite conhecido
> A linha do orçamento não é ligada a um contrato, só a categoria é. Numa categoria que já tem
> contrato, uma linha que nunca vai ter um (o bolo, dentro de Buffet) não aparece em "Sem
> contrato": só no valor "livre" da ficha.

Verificado em 29/12/2026:

- **API**, numa pilha separada (`COMPOSE_PROJECT_NAME=budget-vendors`), sem mudança depois disso:
  `bin/rails test` → `354 runs, 1286 assertions, 0 failures`; RuboCop (177 arquivos) e Brakeman
  limpos; migration de ida e volta com `structure.sql` idêntico;
- **Web**, já com as fichas: `pnpm typecheck`, `lint`, `test` (46 testes) e `build` passando.

> [!warning] Não verificado: a tela nova no navegador
> O João pediu para não fazer o teste no navegador. A única rodada feita com as fichas parou no
> cadastro (30 s sem achar o campo), **antes** de chegar em `/contratos`, com o `build` rodando ao
> mesmo tempo. Logo depois, a máquina estava lenta (`/api/v1/session` levou 17 s), o que aponta
> para lentidão, mas isso não foi confirmado com uma segunda rodada. O `e2e/smoke.mjs` foi atualizado para a
> página nova, mas essas verificações **nunca rodaram**, e não há capturas das fichas.

**Merge com o calendário financeiro.** A `main` andou no meio da entrega: a outra sessão do dia
(logo abaixo) apagou a tela de Pagamentos, para onde o "Pagar" da ficha levava. Agora ele abre o
formulário na própria página, como no detalhe do contrato. As duas sessões tinham criado um ADR
0014; o desta virou 0015. Com tudo junto, e com as gems atualizadas pela outra sessão: `bin/rails test` → `361 runs, 1326 assertions,
0 failures`; RuboCop e Brakeman limpos; `pnpm typecheck`, `lint`, `test` (59) e `build` passando.

### Sessão de 29/12/2026: calendário financeiro

O João quer um lugar só para o dinheiro: o que foi pago no mês anterior, o que há para pagar
agora e o que vem depois, com cada pagamento no seu dia. Antes de programar, pediu três exemplos
para comparar. Estão no canvas <https://claude.ai/artifact/RW2crkWhCeKvDny5XTSdfv> (privado, da
conta do João), cada um para computador e celular, clicáveis:

- **A, mês na grade:** calendário clássico, com nome e valor em cada dia e um painel do dia ao lado;
- **B, três meses:** mês anterior, atual e próximo lado a lado, com a lista do mês embaixo;
- **C, semanas contínuas:** as semanas correm sem quebra entre os meses, com a faixa "hoje" e o
  total de cada semana.

O João decidiu: casa **e** casamento no calendário, com filtro; cada linha pendente do extrato
aparece no dia dela e é conciliada ali; computador e celular.

Escolheu o **A**, mandou **apagar** as telas de Parcelas, Pagamentos e Extratos (os endereços
antigos levam ao calendário) e manter "Para onde vai o mês", "Próximos doze meses" e "Despesas
cadastradas" abaixo dele.

**A regra que mudou** ([ADR 0014](../adr/0014-the-month-counts-money-by-day.md)): o mês conta o
dinheiro no dia em que ele se move. O que foi pago fica no dia do pagamento; o que está em aberto,
no vencimento. O aluguel de dezembro pago em janeiro conta em janeiro. Gasto avulso passa a contar;
parcela paga em parte vale só o que falta. O resumo do mês no Painel usa a mesma conta.

O que mudou e onde ([mapa](sistema-implementado.md#calendário-financeiro)): `Reports::Monthly`
reescrito, sem migration; filtro `posted_on` em `GET /statement_lines`; o e-mail de vencimentos
aponta para `/mensal`; na web, `lib/calendar.ts` (regras puras) e a pasta `pages/monthly/`; os
formulários de pagamento, vencimento e conciliação viraram componentes. Pagar uma parcela na
página do contrato agora abre o formulário ali mesmo.

> [!warning] O que foi e o que não foi verificado
> - **API, passou:** `bin/rails test` (357 testes, 0 falhas), `bin/rubocop` e `bin/brakeman`
>   (0 avisos).
> - **Prova de estragar:** com a despesa contada no mês do vencimento, com os pagamentos fora da
>   conta e com a parcela contada inteira, os testes do relatório caem; restaurada a regra, passam.
> - **Web, passou:** `pnpm typecheck`, `pnpm lint`, `pnpm test` (45) e `pnpm build`.
> - **Ninguém viu a tela:** o `e2e/smoke.mjs` foi reescrito para o calendário e não rodou,
>   porque o João pediu para deixar o teste do navegador de fora.
>
> Os containers da pilha `unified-calendar` ficaram parados, com os volumes.

**Na `main` desde 29/12/2026**, a pedido do João ("Faça o commit e merge com a main"), por avanço
direto: a `main` não tinha andado desde a criação do branch. Não há migration nesta entrega.
Depois do envio (commit `ca091b9`), os dois deploys da Vercel concluíram e a API responde.

**CI da API vermelha, e a correção.** A `main` falha na etapa "Gem audit" desde 18/12/2026: saem
avisos de segurança novos para gems que não mudaram. Como a etapa vem antes dos testes, a CI nem
chegava a rodá-los. O `Gemfile.lock` foi atualizado só nas cinco gems com aviso: `nokogiri`
1.20.0, `action_text-trix` 2.1.21, `bootsnap` 1.27.1, `rdoc` 8.2.0 e `crass` 1.0.10. Com elas,
`bin/bundler-audit` limpo, 357 testes sem falha, RuboCop e Brakeman limpos. O branch
`claude/crass-security-update` corrigia só a `crass` e deixa de ser necessário.

**Pagar despesa da casa pela linha do banco.** O João importou o extrato do Inter e a linha
"Pagto cartão crédito" (a fatura) ficou sem saída: só dava para criar pagamento do casamento ou
movimentação avulsa. Agora a linha tem **"Despesa da casa"**: escolhe uma despesa já cadastrada
(do mês, do anterior ou do seguinte) ou cadastra uma nova; ela fica paga com a data, o valor e a
conta do banco, já conciliada (`pay_bill!` em `app/services/statements/reconcile.rb`,
`PayBillFromLineDialog` em `components/StatementLineDialogs.tsx`). Os outros botões viraram
"Pagamento do casamento" e "Outra movimentação". Verificado: 367 testes da API, RuboCop, Brakeman
e auditoria limpos; `typecheck`, `lint`, `test` (59) e `build`. Na `main` desde 29/12/2026,
com o ok do João. **Não visto no navegador.**

> [!warning] A fatura pode contar duas vezes
> Se um gasto do casamento foi pago no cartão e registrado como pagamento, ele já conta no mês. A
> fatura inteira, paga depois, conta de novo a mesma compra.

### Sessão de 18/12/2026: salário de cada noivo

O João e a Yanis administram o casamento (papel `owner`, "Administra") e cada um quer registrar
o próprio salário. Antes de escrever, o João escolheu (todas as opções recomendadas):

- **renda do mês = salários de quem administra + outras rendas**; o número único de antes
  virou "outras rendas", com o valor preservado;
- **só quem administra** tem salário, e **cada um altera só o seu**;
- **os noivos veem os dois salários**; um membro convidado vê só a renda total;
- **só o valor atual**, sem histórico.

Decisões que eu tomei sem perguntar, para o João confirmar ou mudar:

- o salário é o **líquido** (o formulário diz "já sem os descontos");
- quem deixa de administrar tem o salário **apagado** na troca de papel;
- sem nenhum salário e sem outras rendas, a renda continua vazia (o controle não calcula sobra);
- o salário só se altera no **Controle mensal** ("Renda do mês" → "Alterar"); em Configurações
  → Pessoas ele aparece, só para leitura, com um link para lá.

O que mudou e onde ([mapa](sistema-implementado.md#contas-investimentos-e-controle-mensal)):
`memberships.monthly_salary_cents` com dois `CHECK`; `weddings.monthly_income_cents` renomeada
para `other_income_cents`; `Wedding#monthly_income_cents` virou método (soma); `PATCH /members/:id`
aceita o salário da própria associação; `Serialize.membership(viewer:)` esconde salários de
membro; na web, o diálogo "Renda do mês" tem "Seu salário", o salário do outro (só leitura) e
"Outras rendas", e o card mostra a composição ("Ana R$ 8.200,00 · Bruno R$ 6.900,00 · outras
R$ 700,00"). Os dados de demonstração agora têm o Bruno como `owner`, com salário.

> [!warning] Levar para a `main` renomeia uma coluna em produção
> A migration renomeia a coluna da renda no Supabase. O valor fica (vira "outras rendas"), mas
> entre o deploy da API e o da web o formulário antigo manda um campo que a API ignora. A volta
> (`down`) devolve a coluna com o valor, e perde os salários.

Verificado em 18/12/2026, no container (numa pilha separada, `COMPOSE_PROJECT_NAME=couple-salaries`;
ver [pendências](#pendências-abertas)) e no `apps/web`:

- `bin/rails test` → `349 runs, 1262 assertions, 0 failures, 0 errors`;
- `bin/rubocop` → 176 arquivos, sem infrações; `bin/brakeman` → nenhum aviso;
- migration de ida e volta contra dois casamentos no formato antigo (um com renda de
  R$ 15.800, outro sem): o valor foi para `other_income_cents`, com um salário de R$ 5.000 a
  renda virou R$ 20.800; no `db:rollback` a coluna antiga voltou com R$ 15.800; `structure.sql`
  idêntico depois de migrar de novo;
- `db:seed`: renda de demonstração R$ 15.800 (8.200 + 6.900 + 700), igual à de antes;
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (30 testes) e `pnpm build`, todos passando;
- **no navegador:** `docker compose --profile e2e run --rm e2e`, com `E2E_DEMO_EMAIL` e
  `E2E_DEMO_PASSWORD` do seed → 31 verificações, todas passando, incluindo a nova: o casal
  novo informa salário e outras rendas pelo diálogo e a renda do mês vira a soma. As capturas
  de `/mensal` (1280 px e celular) e `/configuracoes` foram olhadas. As duas primeiras
  rodadas pararam em "web is unhealthy": volume novo e internet lenta (46 KiB/s), o
  `pnpm install` passou dos 3 minutos do healthcheck — a pendência do `start_period`;
- **prova de estragar:** sem o `own &&` no `members_controller.rb`, cai exatamente o teste
  "each one in the couple records their own salary, never the other's".

**Na `main` desde 18/12/2026**, a pedido do João ("pode commitar e dar merge com a main"),
por avanço direto, como em 15/12. Antes, a `main` do GitHub tinha andado (a entrada no
contrato, de outra sessão); ela foi mesclada no branch sem conflito e tudo rodou de novo:
`bin/rails test` → `350 runs, 1264 assertions, 0 failures`; RuboCop e Brakeman limpos;
`pnpm typecheck`, `lint`, `test` (32) e `build` passando; e2e com as 31 verificações passando.

### Sessão de 14/12/2026: investimentos e controle mensal

O João pediu duas coisas, e as duas estão prontas no branch
`claude/investment-account-financial-dashboard-4ad420` (worktree em `.claude/worktrees/`),
commitadas em `ee99a80` a pedido dele. O branch trouxe a `main` de 14/12 (o Painel em grade),
mesclada em `3a90a58`: o resumo do mês virou uma faixa no layout novo.

**Na `main` desde 15/12/2026.** O João pediu a mescla ("pode dar merge com a main"). Não houve
pull request: nesta máquina não há `gh`, e nenhum dos navegadores do Claude estava com sessão
no GitHub. A `main` do GitHub foi avançada direto até a ponta do branch, que já continha tudo
o que estava nela.

> [!warning] A mescla publica e migra o banco de produção
> Todo commit na `main` vira deploy na Vercel, e a API migra o banco ao subir
> (`config/initializers/prepare_database.rb`). Esta mescla leva duas migrations ao Supabase,
> e a primeira **mexe em dados**: tira da conta o rendimento e o aporte mensal e os leva para
> um investimento vazio. Ela foi testada ida e volta só no Postgres local, com o mesmo papel
> sem superusuário da produção. A volta (`down`) devolve as colunas, mas não os valores.

O que deu para conferir de fora, no commit `a39e876`:

- a CI do GitHub passou nos dois jobs (API e web);
- os dois projetos da Vercel (`my-wedding`, a API, e `mywedding`, a web) marcaram o deploy
  como concluído;
- a API subiu depois do deploy, o que só acontece se as migrations rodaram: `/up` 200,
  `/api/v1/session` sem cookie 401;
- o código novo está servindo: `/api/v1/investments`, `/api/v1/bills` e
  `/api/v1/reports/monthly` respondem 401 sem cookie, e uma rota inexistente responde 404.

**Não foi conferido:** os dados de produção depois da migration (ninguém entrou no sistema)
e as telas novas no endereço público da web.

- **Conta é onde o dinheiro está; investimento é uma posição dentro dela.** A conta tem só o
  saldo em dinheiro. Cada investimento tem nome, tipo, rendimento, aporte mensal e um
  histórico próprio (aporte, resgate, rendimento); o valor dele é a soma do histórico.
  Aportar e resgatar podem passar pela conta, e aí a retirada ou o depósito na conta nasce
  junto. "Atualizar valor" grava a diferença como rendimento. Tela: a página de cada conta
  (`/contas/:id`) ganhou a seção Investimentos; `/contas` mostra saldo em conta, investido e
  total.
- **Controle mensal** (`/mensal`, no menu em Visão geral): renda do mês, gasto esperado, já
  pago, falta pagar e sobra; gráfico dos próximos doze meses contra a renda; as despesas do
  mês para marcar como pagas (podendo sair de uma conta), ajustar o valor só daquele mês ou
  dizer que não teve; as parcelas do casamento que vencem no mês; a divisão por categoria; e
  o cadastro das despesas (uma vez, todo mês, todo ano). O Painel ganhou o resumo do mês.
- **O que mudou no que já existia:** o tipo de conta "Investimento" virou "Corretora"; taxa de
  rendimento e aporte mensal saíram da conta e foram para o investimento. Conta antiga que
  tinha rendimento ou aporte ganha, na migration, um investimento **vazio** com essas
  configurações: o saldo continua na conta, como dinheiro, até o João aportar. Em produção
  isso roda no próximo deploy.

Decisões que eu tomei sem perguntar, para o João confirmar ou mudar:

- a renda é **um número só** por casamento, igual para todo mês, e só o dono altera;
- as despesas do mês **não entram** na projeção de caixa do casamento (ela parte do que já
  está guardado e dos aportes, que são o que sobra depois das contas; somar de novo contaria
  duas vezes);
- pagar uma despesa **sem escolher conta** é o padrão do formulário; escolhendo, vira retirada;
- excluir uma despesa apaga também os meses pagos dela; para parar sem perder o histórico,
  usa-se "Termina em".

Verificado em 14/12/2026, no container e no `apps/web`:

- `bin/rails test` → `338 runs, 1223 assertions, 0 failures, 0 errors`;
- `bin/rubocop` → 175 arquivos, sem infrações; `bin/brakeman` → nenhum aviso;
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (29 testes) e `pnpm build`, todos passando;
- migration de ida e volta contra três contas no formato antigo, com o `structure.sql`
  idêntico depois de `db:rollback STEP=2` e `db:migrate`;
- **no navegador:** `docker compose --profile e2e run --rm e2e`, agora com a imagem oficial
  do Playwright e os serviços `web` e `e2e` como escritos → 31 verificações, todas passando.
  O casal novo cria um investimento pelo formulário, aporta (o saldo da conta cai, o investido
  sobe), cadastra uma despesa e paga pela conta na tela mensal; depois 15 telas abrem com os
  dados de demonstração, e o Painel e o Controle mensal cabem num celular. As capturas de
  `apps/web/e2e/output` foram olhadas, e foi assim que apareceram três defeitos de tela, já
  corrigidos ([erros da implementação](sistema-implementado.md#erros-da-implementação)).

> [!warning] O que não foi verificado nesta sessão
> - **`bin/bundler-audit`** não foi rodado de novo (nenhuma gem mudou).
> - **No navegador, só o caminho feliz** dos formulários novos: criar investimento, aportar,
>   cadastrar despesa, pagar. Resgatar, atualizar valor, histórico, ajustar o valor do mês,
>   desfazer pagamento, editar e excluir despesa e alterar a renda estão cobertos pelos testes
>   da API, não pelo clique.
> - **A migration em produção** (Supabase). Rodou só no Postgres local.
> - **Modo escuro** não existe no sistema; as cores do gráfico novo foram validadas só para o
>   fundo claro.

### Antes disso

Situação em 13/12/2026. **O sistema está na `main`:** a pedido do João, o trabalho foi
commitado em cinco partes (API, web, CI e deploy, documentação, e uma correção), enviado ao
GitHub e levado à `main` por avanço direto (fast-forward), sem commit de merge. O código das
aulas até a 5.6 continua no histórico, em `73dc6c5`. O checkout local da `main` precisa de um
`git pull`.

O que existe (o mapa completo está em [sistema-implementado.md](sistema-implementado.md)):

- **API Rails** em `/api/v1`: contas de usuário, sessão por cookie, convites; categorias,
  orçamento, fornecedores, contratos, parcelas, pagamentos com alocação, contas, movimentações,
  saldos conferidos; relatórios (orçado × contratado × pago, projeção de caixa, painel,
  alertas, CDI); anexos com URL pré-assinada; auditoria; importação e conciliação de extrato;
  convidados e a área pública.
- **Isolamento entre casamentos em três camadas**, a última no Postgres (RLS), com a aplicação
  conectando como um papel que não é superusuário.
- **Web React** em `apps/web`: 15 telas em português, contando entrada, convite e página pública (em 29/12, Fornecedores entrou
  em Contratos, e Parcelas, Pagamentos e Extratos entraram no Controle mensal).
- **CI** (`.github/workflows/ci.yml`), **imagens de produção** (`apps/api/Dockerfile.vercel`, `docker/`) e
  `compose.production.yaml`.
- **Documentação:** README reescrito, ADRs 0002 a 0012, e as notas deste vault.

Do que o João escreveu, ficaram: `Money` (`app/domain/money.rb`, que ganhou `Money.zero`), o
`HealthController` e os testes dos dois. O `ContractsController`, o `Contract` e o
`Installment` das aulas 5.3 a 5.6 foram substituídos; continuam na `main`.

Verificado em 13/12/2026, no container:

- `bin/rails test` → `274 runs, 944 assertions, 0 failures, 0 errors`;
- `bin/rubocop` → 154 arquivos, sem infrações;
- `bin/bundler-audit` → nenhuma vulnerabilidade (base de 10/12/2026);
- `apps/web`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (24 testes) e `pnpm build`, todos
  passando;
- prova de estragar do isolamento: sem `FORCE ROW LEVEL SECURITY` caem 6 testes; sem o
  `default_scope`, 23;
- `bin/brakeman` (8.1.1) → nenhum aviso;
- pilha de desenvolvimento no ar (`db`, `minio`, `mailpit`, `api`): login, painel, convite por
  e-mail chegando no Mailpit, upload e download de anexo no MinIO;
- CDI de verdade: `CdiSyncJob` trouxe 41 taxas diárias do Banco Central (até 10/12/2026) e a
  projeção passou a usar a fonte `bcb`. Mais cedo no mesmo dia a API do Banco Central respondia
  `503`, e a projeção caiu para a taxa manual, como previsto;
- **no navegador** (Chromium, dentro da rede do Docker, contra a imagem de produção da web):
  `apps/web/e2e/smoke.mjs` → 26 verificações, todas passando. Um casal novo cria a conta, um
  contrato de 3 parcelas pelo formulário, paga a primeira, importa um extrato e concilia,
  anexa um arquivo e vê o painel; um convidado confirma presença pelo celular; depois 13 telas
  abrem com os dados de demonstração, sem erro no console. As capturas foram olhadas uma a
  uma, e foi assim que apareceram dois defeitos de celular, já corrigidos
  ([erros da implementação](sistema-implementado.md#erros-da-implementação));
- **pilha de produção** (`compose.production.yaml`, com segredos descartáveis, removida em
  seguida): imagens construídas, banco criado com o papel da aplicação, migrations, Puma e
  Solid Queue no ar; cadastro `201`, gravação `201`, origem estranha `403`, sem cookie `401`;
  a API roda como usuário comum e o papel do banco não é superusuário.

Verificado em 14/12/2026, com o [layout novo do Painel](#pendências-abertas) (commits
`b074f4e` a `6748222`, na `main` desde o mesmo dia):

- `apps/web`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (25 testes) e `pnpm build`, todos
  passando;
- `docker compose --profile e2e run --rm e2e`, **com os serviços `web` e `e2e` como escritos**
  e a imagem oficial do Playwright: 26 verificações, todas passando. As capturas do Painel
  (vazio, com os dados de demonstração a 1280 px e no celular a 375 px) foram olhadas;
- a pilha subiu neste worktree com um arquivo extra de Compose que tira as portas do host,
  porque a pilha de outro worktree já ocupava 9000, 9001 e 8025;
- duas rodadas do e2e passaram contra **código velho** antes de eu perceber, pelas capturas:
  o Vite no container não via as edições feitas no Windows. Corrigido com
  `VITE_WATCH_POLLING` ([erros da implementação](sistema-implementado.md#erros-da-implementação)).

Não foi verificado neste dia: o Painel em monitor largo (acima de 1280 px), o caso "vai
faltar caixa" na faixa do veredito, e a API (`bin/rails test`, `rubocop`, `brakeman` não
rodaram, porque nada em `apps/api` mudou).

**Em produção desde 14/12/2026.** A pedido do João, os quatro commits foram para a `main` do
GitHub por avanço direto. O que deu para conferir de fora:

- a CI do GitHub passou no commit `6748222`, nos dois jobs (API e web);
- os dois projetos da Vercel ligados ao repositório (`my-wedding`, a API, e `mywedding`, a
  web) marcaram o deploy desse commit como concluído;
- a API respondeu depois do deploy: `/up` 200 e `/api/v1/session` sem cookie 401.

**O Painel novo não foi aberto no endereço de produção.** O endereço público da web não está
anotado em lugar nenhum do repositório, o endereço padrão do projeto pede login da Vercel, e
a CLI da Vercel nesta máquina está com o token vencido.

> [!warning] O que não foi verificado
> - **`localhost` nesta máquina.** Das ferramentas do Claude, nada responde em `localhost`:
>   nem a API na porta 3000, nem o Vite na 5173, nem um servidor de teste falando consigo
>   mesmo. Por isso o navegador rodou dentro do Docker. Não deu para saber se o bloqueio é só
>   do ambiente do Claude ou da máquina (antivírus, VPN, firewall). **Primeiro teste do João:**
>   abrir <http://localhost:3000/up> e, com `pnpm --dir apps/web dev`, <http://localhost:5173>.
> - **Formulários que o teste de navegador só abriu, sem enviar**: orçamento, fornecedores,
>   contas e movimentações, convidados, configurações, aceitar convite. A API por trás deles
>   está coberta pelos testes do Rails; o clique na tela, não.
> - **Deploy de verdade**: HTTPS com domínio, bucket S3 e SMTP reais.

A **CI no GitHub** rodou pela primeira vez em 13/12/2026. A primeira execução falhou no
RuboCop com código 126: os scripts de `apps/api/bin/` tinham sido commitados no Windows sem o
bit de executável ([erros da implementação](sistema-implementado.md#erros-da-implementação)).
Corrigido em `f438bca`; a execução seguinte passou inteira, API e web.

## Próximos passos

- **Contratos no centro** (29/12, na `main`): o João abre `/contratos` e `/orcamento` em
  produção, no computador e no celular, e diz se é isso. O e2e atualizado ainda precisa rodar
  ([o que falta](#sessão-de-29122026-contratos-no-centro)).
- **Conferir o calendário financeiro em produção** (29/12, na `main`): abrir o Controle mensal no
  computador e no celular. O e2e ainda não rodou.

0. **Salário de cada noivo** (18/12, na `main`): o João e a Yanis informam cada um o seu em
   Controle mensal → Renda do mês → Alterar, e confirmam as
   [quatro decisões minhas](#sessão-de-18122026-salário-de-cada-noivo). Conferir em produção
   que a renda antiga apareceu como "outras rendas".
1. **Olhar o que entrou em 14/12** (contas com investimento, controle mensal), confirmar as
   [quatro decisões](#sessão-de-14122026-investimentos-e-controle-mensal) e **abrir as
   contas em produção** para conferir que rendimento e aporte mensal foram para o
   investimento certo depois da migration.
   Para ver: `docker compose up -d`, `docker compose run --rm api bin/rails db:seed`, e
   `pnpm --dir apps/web dev`; ou as capturas em `apps/web/e2e/output`.
2. **Colocar no ar: Vercel + Supabase, sem custo** (decisão do João em 13/12/2026, depois de
   não conseguir assinar a Railway; [ADR 0010](../adr/0010-hosting-on-vercel-and-supabase.md)).
   O repositório está pronto e a imagem foi testada localmente como a Vercel a rodaria. Falta
   a parte que só o João faz: criar as contas e seguir o
   [passo a passo](deploy-vercel-supabase.md). No meio dele, o endereço do projeto da API
   entra em `apps/web/vercel.json`.
3. **Usar de verdade:** criar a conta do casamento, lançar contas, orçamento e contratos reais.
   É o uso que mostra o que falta.
4. Para anexos, um bucket S3 compatível; para convites e o resumo por e-mail, um servidor
   SMTP. Os dois podem vir depois do primeiro acesso.
5. **Aula:** entregar a [5.7 reapontada](modulo-05/05-7-teste-contra-o-postgres.md#reapontada-em-12122026)
   (ler, estragar, estender) e fazer a
   [revisão oral do módulo 5](modulo-05/README.md#revisão-oral-de-fechamento). O `422` não
   testado no ar segue aberto na
   [5.6](modulo-05/05-6-post-e-validacao.md#conferência-3--06122026-tarefas-6-e-7-aula-fechada).
6. Replanejar os módulos 6 a 10 no formato novo, um de cada vez, quando o anterior fechar.

## Pendências abertas

Do sistema (12/12/2026):

- [x] **CI da API vermelha na `main` desde 18/12/2026**: a correção das gems foi para a `main`
  em 29/12/2026 (`5c8eadc`), e a execução no GitHub ficou verde.
- [ ] **Calendário financeiro: rodar o e2e e olhar a tela**
  ([Estado](#sessão-de-29122026-calendário-financeiro)). API e web sobem em deploys
  separados: o formato de `overdue` mudou, e a tela antiga aberta no navegador precisa ser recarregada.
- [ ] **Calendário financeiro, o que ficou de fora:** depósitos e retiradas
  lançados à mão não aparecem no calendário; não há mais lista única de parcelas ou de
  pagamentos, nem filtro por conta.
- [ ] **Deploy na Vercel e no Supabase**: seguir o [passo a passo](deploy-vercel-supabase.md).
  Em andamento desde 14/12/2026. Feito: projeto no Supabase (`us-east-2`) e projeto da API na
  Vercel (`https://my-wedding-phi-lyart.vercel.app`), cujo endereço já está em
  `apps/web/vercel.json`. O container sobe e alcança o pooler; a primeira subida caiu porque
  o Supabase recusou a senha do administrador em `DATABASE_ADMIN_URL`
  ([registro](deploy-vercel-supabase.md#registro-do-primeiro-deploy)). Corrigida a
  senha, a API passou a responder (`/up` 200, `/api/v1/session` 401, cron sem segredo 401).
  O projeto da web (`mywedding`) já existe na Vercel e publicou o commit `6748222` em
  14/12/2026. Falta: **anotar aqui o endereço público da web** e confirmar que os dois estão
  ligados (`WEB_ORIGIN` na API). O Cron da Vercel e o envio de anexos seguem sem teste.
- [ ] **Layout novo do Painel: no ar, falta o João olhar em produção.** Em 14/12/2026 o João
  achou o Painel feio ("cards grandes jogados na tela"), aprovou o desenho num canvas
  (<https://claude.ai/artifact/EdXXuErWtzM1qg9UifKEj2>), pediu a implementação e depois o
  deploy. Está na `main` (commits `b074f4e` a `6748222`), verificado localmente e publicado
  (ver [Estado](#estado)); o que falta é abrir o Painel no endereço de produção. O que mudou
  e onde:
  - `pages/DashboardPage.tsx`: faixa do veredito com os cinco números; da largura `xl` para
    cima, duas colunas que se empilham sozinhas (à esquerda a projeção de caixa e, embaixo,
    orçado × contratado × pago e o bloco novo "Por categoria"; à direita vencimentos,
    convidados e extratos). No celular os vencimentos vêm antes do gráfico.
  - `components/AppShell.tsx`: o `main` é largo (`92.5rem`) só no Painel.
  - `components/CashFlowChart.tsx`: o mês mais apertado e o saldo final têm o valor escrito
    no gráfico; todos os meses aparecem no eixo.
  - `index.css`: `--color-muted` foi de `#8a7f76` (3,9:1 sobre branco) para `#766b62`
    (5,2:1). **Vale para todas as telas**: se o João não gostar, é uma linha.
  - Duas diferenças para o canvas, vistas com os dados de verdade: convidados e extratos
    subiram para baixo dos vencimentos (com 3 parcelas na lista sobrava um buraco no card), e
    a legenda "mês mais apertado" saiu do gráfico (caía em cima das colunas; o veredito já diz
    o mês). O canvas não foi atualizado.
- [ ] **Entrada no contrato: no ar, falta o João usar em produção.** Em 15/12/2026 o
  João, lançando um contrato de verdade (27 parcelas), pediu um campo para a entrada e
  depois a publicação (commits `6f4cfe3` e `65ffbc9`, na `main` desde o mesmo dia). No
  modo "Parcelas iguais" o formulário ganhou **Valor da entrada** (opcional) e **Data da
  entrada**; com entrada, a quantidade passa a ser "Parcelas depois da entrada" e o resumo
  diz "Entrada de R$ X em …, mais N parcelas de R$ Y". Vale também em "Refazer parcelas".
  - Sem mudança no banco: a entrada é gravada como a **parcela 1**, com valor e data
    próprios. Não existe a palavra "entrada" nas telas de parcelas; se fizer falta, é uma
    coluna nova em `installments` (migration em produção).
  - Na API, só a ordenação das parcelas enviadas em lista: datas iguais mantêm a ordem de
    envio, para a entrada continuar sendo a 1 quando vence no dia da primeira parcela.
  - Antes de enviar, a `main` tinha recebido o trabalho de investimentos e controle mensal
    (outra sessão). Os commits da entrada foram postos em cima dela (rebase, sem conflito) e
    tudo rodou de novo no código junto: `bin/rails test` (339), `rubocop`, `brakeman`;
    `pnpm typecheck`, `lint`, `test` (32), `build`; e2e com 30 verificações, criando o
    contrato com entrada pelo formulário. As capturas do formulário e do contrato foram
    olhadas na rodada anterior ao rebase.
  - Em produção: os dois projetos da Vercel concluíram o deploy do commit `6e10079`, a CI
    passou e a API respondeu (`/up` 200, sessão sem cookie 401).
  - Não verificado: o formulário aberto no endereço de produção, o formulário no celular e
    a entrada em "Refazer parcelas" na tela.
- [ ] O healthcheck do serviço `web` do `compose.yaml` espera 3 minutos; num volume novo o
  `pnpm install` levou 3min28 e a primeira execução do e2e parou em "web is unhealthy". A
  segunda passa. Falta um `start_period`.
- [ ] Depois do primeiro acesso: apagar `DATABASE_ADMIN_URL`, `ALLOW_SIGNUP=false`, conferir
  os grants no SQL Editor, e mais tarde anexos (Supabase Storage), SMTP e backup do banco.
- [ ] Antes de mandar a página de convidados para a lista: o limite de tentativas fica fraco
  neste arranjo ([ADR 0010](../adr/0010-hosting-on-vercel-and-supabase.md)).
- [ ] Conferir `localhost` no navegador do João (ver o aviso em [Estado](#estado)).
- [x] ~~Rodar uma vez `docker compose --profile e2e run --rm e2e`, com internet boa.~~ Feito
  em 14/12/2026, com a imagem oficial do Playwright: 26 verificações na `main`, e 31 no branch
  dos investimentos e do controle mensal, todas passando.
- [ ] Na subida a frio do e2e, uma verificação pode cair com `502` em `/api/v1/session`: o
  serviço `web` fica "saudável" antes de a API terminar de subir. Na segunda execução passa.
  Falta um `healthcheck` na `api` para o `web` esperar por ela.
- [ ] **Controle mensal, o que ficou de fora:** as despesas do mês não entram no resumo por
  e-mail dos vencimentos; o salário de cada um é um valor só, sem histórico (um aumento
  reescreve a sobra dos meses passados), e não há 13º nem mês diferente; não há
  importação de fatura de cartão, a fatura é uma despesa com o valor total.
- [ ] **Investimentos, o que ficou de fora:** não têm vencimento nem carência; a projeção
  supõe que qualquer um pode ser resgatado no mês em que o caixa acaba. Imposto de renda
  sobre o rendimento não é calculado.
- [ ] **Decidir a regra do mesmo dia no saldo.** Ficou mais visível em 14/12/2026: um aporte
  em investimento ou uma despesa paga pela conta, com data igual ou anterior ao saldo
  conferido, não mexe no saldo da conta. Os dois formulários avisam, mas a regra segue a
  mesma. Hoje, saldo conferido em um dia já inclui o
  que foi pago naquele dia. Quem cria a conta com "o saldo de agora" e registra em seguida um
  pagamento de hoje não vê o saldo cair até o próximo saldo conferido. A alternativa (contar o
  que foi registrado *depois* do saldo) erra no caso inverso. É decisão de produto
  ([ADR 0004](../adr/0004-money-installments-and-allocations.md),
  `app/queries/reports/account_balances.rb`).
- [ ] **A pilha de desenvolvimento da pasta principal não sobe.** O volume `mywedding_pgdata`
  é de antes de 12/12/2026: os bancos `my_wedding_*` pertencem ao `postgres`, e a API, que
  conecta como `my_wedding`, não consegue usá-los (o papel foi criado em 18/12 com o script de
  `docker/postgres/init`, mas não basta). O volume de gems também estava vazio (`bundle install`
  resolveu). Em 18/12 a verificação rodou numa pilha separada (`COMPOSE_PROJECT_NAME=couple-salaries`).
  Para a principal: `docker compose down -v` (apaga os dados de desenvolvimento e o `sql_lab`
  das aulas) ou apagar só os bancos `my_wedding_*`. **Decisão do João**, porque apaga dados.
- [ ] O banco de desenvolvimento fica com casamentos "Casamento de teste" criados pelo
  teste de navegador (o do worktree de 14/12 tem 5). `docker compose down -v` seguido de
  `db:seed` limpa tudo; `bin/rails db:seed:replant` refaz só os dados.
- [ ] O "eu escrevo a tarefa de aula" do [método novo](como-ensinar.md#papéis) é leitura do
  Claude; confirmar com o João.
- [ ] O parágrafo "About this project" do README agora diz que o sistema foi escrito com o
  Claude Code. É texto público em nome do João: revisar.
- [ ] Uploads iniciados e não concluídos deixam linhas `pending` em `attachments`; falta um
  job de limpeza ([ADR 0006](../adr/0006-attachments-through-presigned-urls.md)).
- [ ] Feriados nacionais não entram no cálculo de dias úteis do rendimento
  ([ADR 0005](../adr/0005-background-jobs-and-the-cdi-rate.md)).

Das aulas, cada uma apontando para onde nasceu:

- [ ] `listaContratosApi: Contrato[]` tipa como `Contrato` o que vem do `json()` — [aula 3.3](modulo-03/03-3-async-e-teste-do-servidor.md#pendências)
- [ ] `catch` do caso do valor avisa em vez de reprovar — [aula 3.3](modulo-03/03-3-async-e-teste-do-servidor.md#pendências)
- [ ] `exclude` do build lista as pastas de teste uma a uma — [aula 3.3](modulo-03/03-3-async-e-teste-do-servidor.md#pendências)
- [x] ~~**`Money` pode ser negativo?**~~ Decidido na implementação: `Money` continua sem
  negativo, com `CHECK` nas colunas; saldos e projeções, que podem ser negativos, são inteiros
  de centavos — [ADR 0004](../adr/0004-money-installments-and-allocations.md). Nasceu na
  [aula 2.6](modulo-02/02-6-money-value-object.md).
- [ ] Containers órfãos do `docker compose run` (o aviso `Found orphan containers`)
- [ ] `noEmit` deveria morar no `tsconfig.json`, não só no script (sandbox TS) — [módulo 2](modulo-02/README.md#terceira-tentativa--04102026-fecha)
- [ ] `"jsx"` e `"**/*.spec.ts"` sobrando na configuração (sandbox TS) — [aula 2.7](modulo-02/02-7-build.md)

As pendências já fechadas (RuboCop de 24/10, as do port para Ruby) saíram desta nota; estão nas
aulas em que nasceram.

## O que já domina

O que foi entregue **e** verificado — não o que foi só lido.

- **JavaScript:** variáveis, funções, arrays, objetos, erros, módulos; divisão de parcelas sem
  perder centavo (módulo 1).
- **TypeScript (módulo 2, fechado com revisão oral):** `tsconfig` rigoroso; tipagem estrutural
  e por que o apelido não protege; tipos marcados e construtor inteligente; compilação ×
  runtime; `Money` como value object imutável com `#campo` e fábrica; testes de tipo com
  `@ts-expect-error` e o ritual de conferência; build com dois `tsconfig`, e leitura do
  JavaScript gerado.
- **Node e HTTP (módulo 3, fechado com revisão oral):** processo e porta, event
  loop, `node:http`, roteamento à mão, status code, `405` com `Allow`, serialização com
  `toJSON` e o caminho de volta com `deJSON`; `Promise`, `async`/`await` e `fetch`; separar
  criar × ligar o servidor; teste de integração na porta `0`, com o teste escrito antes do
  conserto.
- **Depuração:** achou o bug do `&&` a partir da saída dos testes e corrigiu a causa.
- **Ferramentas:** Git e Conventional Commits, pnpm, scripts `typecheck`, `build` e `clean`.
- **Ruby (módulo 4, aula 4.1):** Ruby em Docker — imagem × container, tag fixada até a base,
  `compose.yaml` com bind mount, `irb`; fim de linha com `.gitattributes` (`add` × `checkout`);
  divisão inteira, *floor* com negativos, `Integer` sem limite, `Float` IEEE igual ao JS; e,
  depois de duas revisões, a armadilha completa: `Float` não serve para centavo, e a divisão
  inteira perde o resto em silêncio.
- **Ruby (aula 4.2):** tudo é objeto, operador é método, sem conversão implícita; só `false` e
  `nil` são falsos; `nil`, `fetch` × `[]`, `&.`; símbolo × string; `?` e `!`; `def` sem
  `return`, `raise` e `rescue`, guarda com `if` no fim da linha.
- **Ruby (módulo 4, fechado com revisão oral, aulas 4.3 a 4.6):** `Enumerable` sem `for`
  (`map`, `sum`, `count`, `divmod`, `with_index`), bloco e `yield`; classe com `initialize`,
  `attr_reader`, fábrica e `new` privado; operador como método; `Comparable` com `<=>`; `eql?`
  e `hash`; `freeze` raso; `Data.define`; validação na criação; Bundler com *bundled gems*,
  Minitest (`assert_raises` conferindo a mensagem, `F` × `E`) e Rake; RuboCop; prova de
  estragar como prova de que o teste protege.

## Padrão a vigiar

Três vezes no módulo 2 uma mudança foi feita **copiando** em vez de **mover**, e nas três a
cópia antiga apodreceu. Na 3.3 voltou (o teste carregava uma cópia do servidor) e foi corrigido
na própria aula: o teste passou a importar o `server.ts`, e o `verificar` foi **movido** para
`test/`, não copiado.

Segundo padrão, aparecido no módulo 4: **commit sem rodar a verificação.** Na 4.1 o
`01-divisao.rb` foi commitado com o experimento do `Float`; na 4.2, os dois scripts quebrados
(`NameError` numa renomeação pela metade, e o experimento do `nil` no lugar da entrega), e
depois um "fix" do `NameError` que trouxe outro `NameError`. Voltou na 4.4 (`Integer?`, classe sem `initialize`), no `02` (`NameError` escondido num commit de rename) e na 4.6 (`validade_initialize`, que impediu a suíte inteira de carregar). Nas três, o RuboCop passou limpo. A
verificação de cada aula é um comando: roda antes do `git commit`, sempre.

No port para Ruby o risco muda de forma: é **traduzir linha a linha** o TypeScript em vez de
escrever Ruby. Getter vira `def get_id`, `for` vira `for`, e o resultado é TypeScript com
sintaxe de Ruby. A pergunta de revisão é sempre: *como alguém que escreve Ruby escreveria
isso?*

Terceiro risco, novo em 12/12/2026: **código pronto dá a sensação de aprendido.** Com o
sistema implementado, é possível usar, ler por cima e achar que entendeu. O antídoto é o
formato das aulas: explicar em voz alta sem olhar, prever qual teste cai antes de estragar, e
escrever a extensão com as próprias mãos.

## Ver também

- [Plano de estudos](00-plano-de-estudos.md) — o mapa completo e o checklist de módulos
- [Sistema implementado](sistema-implementado.md) — onde cada conceito do curso aparece no código
- [Como eu ensino](como-ensinar.md) — o método das aulas
- [Aulas](aulas.base) — todas as aulas com status
