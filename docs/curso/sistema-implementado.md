---
tipo: referencia
atualizado: 2026-12-18
aliases:
  - Sistema implementado
  - Mapa do código
tags:
  - curso
---

# O sistema implementado: mapa para as aulas

Em 12/12/2026 o Claude implementou o roadmap inteiro do [README](../../README.md#roadmap), a
pedido do João ([mudança de rota](00-plano-de-estudos.md#mudança-de-rota-12122026)). Esta nota
é a ponte entre o código e o curso: para cada módulo, **onde está o exemplo** que a aula vai
ler, estragar e estender. As decisões e os motivos estão nos [ADRs](../adr/), de 0002 a 0015.

Em 14/12/2026 entraram duas coisas pedidas pelo João: **investimento separado da conta** e o
**controle mensal** de gastos. Estão na seção [Contas, investimentos e controle mensal](#contas-investimentos-e-controle-mensal).
Em 18/12/2026 a renda do controle mensal passou a ser **o salário de cada noivo mais as outras
rendas** ([ADR 0013](../adr/0013-income-from-member-salaries.md)), na mesma seção.
Em 29/12/2026 Contratos e Fornecedores viraram **uma página só, com o contrato no centro**, e o
fornecedor ganhou um valor cotado ([ADR 0015](../adr/0015-one-page-for-budget-vendors-and-contracts.md)).
Em 29/12/2026 o Controle mensal virou um **calendário** e absorveu as telas de Parcelas, Pagamentos
e Extratos ([ADR 0014](../adr/0014-the-month-counts-money-by-day.md)), na seção
[Calendário financeiro](#calendário-financeiro).

> [!tip] Como subir
> `docker compose up -d`, depois `pnpm --dir apps/web dev`. O passo a passo, os comandos de
> verificação e a produção estão no [README](../../README.md#running-it).

## Mapa por módulo

Caminhos a partir de `apps/api/`, salvo quando dito.

### Módulo 5 — Rails API e Postgres

| Conceito | Onde ler |
|---|---|
| Rota e namespace | `config/routes.rb` (`namespace :api { namespace :v1 }`) |
| Controller enxuto | `app/controllers/api/v1/categories_controller.rb` (o menor CRUD completo) |
| O que todo controller herda | `app/controllers/api/v1/base_controller.rb`: autenticação, tenant, `render_data`, `rescue_from` |
| Erro vira resposta HTTP | os `render_*` do `base_controller.rb`: `404`, `409`, `422` com `{ error: { code, message, fields } }` |
| JSON de saída num lugar só | `app/serializers/serialize.rb` |
| Migration × SQL | `db/migrate/20261212101000_create_core_finance.rb` contra `db/structure.sql` |
| Teste contra o Postgres | `test/models/database_constraints_test.rb` ([aula 5.7](modulo-05/05-7-teste-contra-o-postgres.md)) |
| Teste de integração | `test/api/finance_api_test.rb`, com os ajudantes de `test/support/api_helpers.rb` |

### Módulo 6 — Modelagem financeira no ActiveRecord

| Conceito | Onde ler |
|---|---|
| `Money` e a divisão sem perder centavo | `app/domain/money.rb`, `app/domain/installment_plan.rb` (o `Money` é o que o João escreveu) |
| `Money` no model | `app/models/concerns/has_money.rb` |
| Restrição no banco × validação | `app/models/contract.rb` contra os `CHECK` do `db/structure.sql` |
| Regra que nenhum `CHECK` expressa | `app/services/contracts/schedule.rb`: a soma das parcelas é o total |
| Transação e trava de linha | `app/services/payments/record.rb` |
| A mesma regra no banco | o trigger `enforce_allocation_limits()` em `db/structure.sql` |
| Status derivado, nunca gravado | `app/domain/installment_status.rb` e o filtro em SQL do `installments_controller.rb` |
| Muitos-para-muitos com dado no meio | `app/models/payment_allocation.rb` |
| Evitar N+1 | `Installment.with_paid` em `app/models/installment.rb`, usado pelo `contracts_controller.rb` |

### Módulo 7 — Autenticação e multi-tenant

| Conceito | Onde ler |
|---|---|
| Senha | `has_secure_password` em `app/models/user.rb`; `authenticate_by` no `sessions_controller.rb` |
| Sessão no servidor, cookie httpOnly | `app/models/session.rb`; `start_session` no `base_controller.rb` |
| Conferência de `Origin` no lugar de token CSRF | `verify_origin` no `base_controller.rb` |
| Camada 2: escopo na aplicação | `app/models/concerns/tenant_scoped.rb`, `app/models/current.rb` |
| Camada 3: RLS | `app/tenancy/tenant.rb`; `db/migrate/support/tenant_tables.rb`; as `POLICY` do `db/structure.sql` |
| Por que a aplicação não é superusuário | `docker/postgres/init/01-app-role.sql` (raiz); `Tenant.assert_enforceable!` |
| A prova de que um casamento não lê o outro | `test/tenancy/tenant_isolation_test.rb`, `test/api/tenant_isolation_api_test.rb` |
| Convite com token | `app/models/invitation.rb`, `invitation_acceptances_controller.rb` |

A prova de estragar deste módulo já foi feita uma vez e vale repetir em aula: sem o
`FORCE ROW LEVEL SECURITY` de `categories` caem 6 testes de isolamento; sem o `default_scope`,
os 23.

### Módulo 8 — React e Vite

Caminhos a partir de `apps/web/src/`.

| Conceito | Onde ler |
|---|---|
| Componente, props, estado | `pages/BudgetPage.tsx` (lista, diálogo de criar/editar, confirmação de excluir) |
| Página que junta várias leituras | `pages/ContractsPage.tsx`: cinco consultas, e a tela espera todas; lista que falhou aparece como erro, nunca como vazia |
| Regra pura fora do componente | `lib/contracts.ts` (próxima parcela, atraso, ordem) e `lib/vendors.ts` (o que não tem contrato, cotação × orçado), com testes; `components/ContractCard.tsx` só desenha |
| O único lugar que chama `fetch` | `lib/api.ts` |
| Os tipos da API, escritos à mão | `lib/types.ts`, contra o `serialize.rb` |
| TanStack Query: leitura e escrita | `lib/hooks.ts` (`useApiQuery`, `useApiMutation`, `useSession`) |
| Roteamento e rota protegida | `App.tsx` (`RequireSession`, `GuestOnly`, páginas carregadas sob demanda) |
| Formulário com dinheiro | `components/ui/form.tsx` (`MoneyInput`) e `lib/money.ts`, com teste em `lib/money.test.ts` |
| A mesma regra em duas linguagens | `lib/schedule.ts` espelha `Money#split` e `Date#>>` do Ruby |
| Funcionalidade nova sem mudar o banco | A entrada do contrato (`scheduleWithDownPayment` em `lib/schedule.ts`, campos em `components/ScheduleEditor.tsx`): a web monta a lista de parcelas e manda pelo caminho que a API já tinha (`installments`); a API continua conferindo a soma |
| Formulário difícil | `components/PaymentDialog.tsx`: um pagamento alocado em várias parcelas |
| Data sem fuso | `lib/dates.ts`: por que nunca `new Date("2027-01-10")` |

### Módulo 9 — Relatórios e dashboard

| Conceito | Onde ler |
|---|---|
| SQL analítico com CTE | `app/queries/reports/budget.rb`: orçado × contratado × pago |
| Saldo calculado | `app/queries/reports/account_balances.rb` |
| Regra pura, sem banco | `app/domain/cash_flow_projection.rb`, `yield_rate.rb`, `business_calendar.rb` |
| A projeção montada | `app/queries/reports/cash_flow.rb`, `dashboard.rb` |
| Gráfico | `apps/web/src/components/CashFlowChart.tsx` (dois pontos da linha com rótulo: `balanceLabels`) |
| Painel em grade, do celular ao monitor largo | `apps/web/src/pages/DashboardPage.tsx`: `grid` com `xl:col-span-2`, e a faixa do resumo (`Summary`) com *container query* (`@container`, `@2xl:grid-cols-5`) |
| Largura por rota | `apps/web/src/components/AppShell.tsx`: o `main` é largo só no Painel e no Controle mensal (`WIDE`) |
| Relatório montado em Ruby, não em SQL | `app/queries/reports/monthly.rb`: junta regra (`Bill`), exceção (`BillOccurrence`), pagamentos e parcelas em aberto, pelo dia em que o dinheiro se move |
| Gráfico de barras empilhadas | `apps/web/src/components/MonthlyOutlookChart.tsx` |

### Módulo 10 — Testes, CI e deploy

| Conceito | Onde ler |
|---|---|
| A suíte por camada | `test/domain`, `test/models`, `test/services`, `test/queries`, `test/api`, `test/tenancy` |
| Construtores de dados de teste | `test/support/builders.rb` |
| CI | `.github/workflows/ci.yml` (raiz) |
| Imagem de produção | `apps/api/Dockerfile.vercel`; `docker/web.Dockerfile`, `docker/Caddyfile` (raiz) |
| Tudo numa máquina | `compose.production.yaml`, `deploy/env.example` (raiz) |
| Vercel + Supabase | `apps/api/Dockerfile.vercel`, `apps/api/vercel.json`, `apps/web/vercel.json`, `app/tenancy/app_role.rb`, `app/controllers/api/cron_controller.rb`, `config/initializers/prepare_database.rb`, [o guia](deploy-vercel-supabase.md) |
| Teste no navegador | `apps/web/e2e/smoke.mjs`, serviços `web` e `e2e` do `compose.yaml` |

### Depois da v1

| Item do roadmap | Onde ler |
|---|---|
| Anexos com URL pré-assinada | `app/storage/`, `attachments_controller.rb`, `apps/web/src/components/Attachments.tsx` |
| Alertas de vencimento | `app/jobs/due_digest_job.rb`, `app/mailers/due_digest_mailer.rb`, `config/recurring.yml` |
| CDI do Banco Central | `app/clients/bcb/sgs_client.rb`, `app/jobs/cdi_sync_job.rb`, `app/queries/reports/cdi.rb` |
| Log de auditoria | `app/models/concerns/auditable.rb` e o trigger de `audit_events` |
| Extrato e conciliação | `app/domain/statements/`, `app/services/statements/` |
| Área pública | `app/controllers/api/v1/public/weddings_controller.rb`, `apps/web/src/pages/public/` |

### Contas, investimentos e controle mensal

Entrou em 14/12/2026 ([ADR 0011](../adr/0011-investments-inside-accounts.md),
[ADR 0012](../adr/0012-monthly-bills-as-rules.md)). Serve de exemplo para os módulos 6, 8 e 9.

| Conceito | Onde ler |
|---|---|
| Conta × investimento: dois saldos que nunca se misturam | `app/models/account.rb`, `app/models/investment.rb`; `invested_cents` no `accounts_controller.rb` |
| Razão (ledger) no lugar de saldo gravado | `app/models/investment_entry.rb`, `app/queries/reports/investment_balances.rb` |
| Duas escritas na mesma transação | `app/services/investments/ledger.rb`: o aporte e a retirada na conta nascem e morrem juntos |
| Registro que só muda por onde nasceu | `standalone_entry` no `account_entries_controller.rb` (`409 managed_entry`) |
| `before_destroy` que recusa | `refuse_when_it_moved_cash` em `app/models/investment.rb` |
| Migration que move dados sob RLS | `db/migrate/20261214100000_split_investments_from_accounts.rb` (`each_wedding`) |
| Regra pura de calendário | `app/domain/bill_schedule.rb`, com `test/domain/bill_schedule_test.rb` |
| Linha só quando foge da regra | `app/models/bill_occurrence.rb`, `app/services/bills/occurrences.rb` |
| Recurso endereçado por um valor, não por id | `PUT /bills/:bill_id/occurrences/:month` em `config/routes.rb` e `bill_occurrences_controller.rb` |
| Projeção sobre "posses" | `CashFlowProjection::Holding` em `app/domain/cash_flow_projection.rb`; montagem em `app/queries/reports/cash_flow.rb` |
| Tela com muitos diálogos sobre a mesma lista | `apps/web/src/components/InvestmentsSection.tsx` |
| Estado na URL | `?dia=2027-01-15` em `apps/web/src/pages/monthly/MonthlyPage.tsx` (`useSearchParams`): trocar de mês entra no histórico, trocar de dia não |
| Trocar de parâmetro sem piscar a tela | `keepPrevious` em `apps/web/src/lib/hooks.ts` |
| Valor derivado no lugar de coluna | `Wedding#monthly_income_cents` em `app/models/wedding.rb`: soma os salários e as outras rendas; o relatório mensal nem percebeu a troca |
| A mesma resposta, conforme quem pergunta | `Serialize.membership(membership, viewer:)` em `app/serializers/serialize.rb`: o salário só sai para quem administra |
| Permissão por dono do registro, não só por papel | `monthly_salary_cents` no `members_controller.rb`: só a própria associação, e só de quem administra |
| Regra entre duas colunas no banco | `memberships_salary_only_for_owners` em `db/structure.sql` (`role = 'owner' OR monthly_salary_cents IS NULL`) |
| Renomear coluna com dado dentro | `db/migrate/20261218100000_add_salaries_to_memberships.rb`: tira o `CHECK`, renomeia, põe o `CHECK` novo |

### Calendário financeiro

Entrou em 29/12/2026 ([ADR 0014](../adr/0014-the-month-counts-money-by-day.md)). Serve de exemplo
para os módulos 6, 7, 8 e 9.

| Conceito | Onde ler |
|---|---|
| Mudar uma regra num lugar só | `app/queries/reports/monthly.rb`: totais, categorias, doze meses e Painel saem de `items_in`, das parcelas em aberto e dos pagamentos |
| Não contar duas vezes | A parcela vale o que falta (`remaining_cents`); o pagamento, o que saiu. Teste: "an installment settled early leaves its due month" |
| A API manda os fatos, a tela arruma | `Serialize.monthly` devolve listas; `apps/web/src/lib/calendar.ts` põe cada uma no seu dia |
| União discriminada em TypeScript | `Entry` em `lib/calendar.ts`: o `kind` diz quais campos existem |
| Lógica de tela testada sem tela | `lib/calendar.test.ts` |
| Três escritas, uma transação | `Statements::Reconcile.pay_bill!`: cadastra a despesa, marca o mês como pago e concilia, ou não faz nada |
| Evitar N+1 pedindo menos | As sugestões do extrato só vêm para um dia (`GET /statement_lines?posted_on=`) |
| `scope` com `includes` reaproveitado | `Payment.with_details` em `app/models/payment.rb` |
| Um componente, dois tamanhos | `pages/monthly/MonthCalendar.tsx`: *container query* (`@xl:`) troca marcas por nome e valor |
| Cor nunca sozinha | `pages/monthly/marks.tsx`: cor diz de quem é, cheio ou contorno diz se saiu, texto diz a situação |
| Apagar tela sem quebrar link antigo | Redirecionamentos em `App.tsx` (`OldPaymentsLink`) |

## Erros da implementação

A regra do curso vale também para o código que o Claude escreveu: **erro entra no registro.**
Cada um destes é uma aula pronta.

- **Coluna com nome de método.** `payments.method` e `statement_imports.format` colidem com
  `Object#method` e `Kernel#format`. Viraram `payment_method` e `file_format` antes do primeiro
  uso.
- **Savepoint.** Um erro do banco capturado dentro de `Tenant.with` deixava a transação
  abortada, e toda consulta seguinte falhava. Os serviços passaram a abrir
  `transaction(requires_new: true)`; nos testes, o ajudante `assert_violates` faz o mesmo.
- **Postgres 18 e `ON DELETE RESTRICT`.** O erro vem como `PG::RestrictViolation`, que o Rails
  não traduz para `InvalidForeignKey`. As chaves viraram `NO ACTION` e o `base_controller`
  trata o caso.
- **`render_data(url: ...)`.** O hash era engolido como argumentos nomeados do método. Chaves
  explícitas, `render_data({ url: ... })`, resolvem.
- **Assinatura sem o tamanho.** O SDK da AWS não assina o `Content-Length` por padrão; sem
  `whitelist_headers`, a URL aceitaria um arquivo de qualquer tamanho. Foi um teste contra o
  MinIO de verdade que mostrou, não o teste com o adaptador em memória.
- **Rails 8 e `db:migrate` em banco vazio.** Ele carrega o `structure.sql` em vez de rodar as
  migrations. Editou migration em desenvolvimento, apague o arquivo antes.
- **Namespace que faz sombra.** Um `Api::V1::Reports` esconderia o `Reports` das consultas.
  Ficou um `ReportsController` só, chamando `::Reports`.
- **Variável de ambiente vazia é verdadeira.** `ENV["X"] || ENV["Y"]` não cai para `Y` quando
  `X=""`, que é o que um `.env` com a linha em branco produz. Entrou `.presence`.
- **`account_id` no `permit`.** O Brakeman 8.1.1 passou a acusar. Não havia vazamento (a chave
  composta e a RLS recusavam), mas a resposta era um erro de banco. Agora o controller faz
  `Account.find`, que passa pelo escopo do casamento e responde `404`.
- **Ruby com falha de segurança.** O mesmo Brakeman acusou o Ruby 4.0.7; a causa confere e a
  imagem foi para a 4.0.10 ([convenção](convencoes.md#a-versão-do-ruby-acompanha-as-correções-de-segurança)).
- **`typescript-eslint` e TypeScript 7.** Não são compatíveis ainda; o `apps/web` fixa o
  TypeScript 6.
- **`localhost` no Windows.** O Vite escutava só em `::1` (IPv6). O `vite.config.ts` passou a
  fixar `127.0.0.1`, para o servidor e para o destino do proxy.
- **Um teste meu estava errado, não o código.** Esperava que um pagamento com data anterior ao
  saldo conferido alterasse o saldo. Não altera: o saldo conferido já o inclui.
- **O mesmo erro, de novo, no teste de navegador.** Conta criada com saldo de hoje, pagamento
  de hoje, e o teste esperando o saldo cair. A regra é a mesma: o saldo conferido de um dia já
  inclui o que saiu naquele dia. Errar duas vezes no mesmo ponto diz que a regra não é óbvia;
  está nas pendências de [onde-estou](onde-estou.md#pendências-abertas) para o João decidir.
- **Teste verde, tela errada.** As 25 verificações do navegador passaram com "R$ 32.570,…"
  no painel do celular: o componente `Stat` cortava o valor com reticências. Dinheiro cortado
  é dado errado na tela. O `Stat` agora ajusta o tamanho da letra à coluna
  (`components/ui/layout.tsx`), e o teste confere que nenhum valor fica cortado.
- **Banco de teste que não existe num worktree novo.** Em 15/12/2026 o `bin/rails test`
  parou em `database "my_wedding_test" does not exist`: cada worktree tem o seu volume do
  Postgres, e o `db:prepare` da subida só cria o banco de desenvolvimento. Resolvido com
  `docker compose run --rm -e RAILS_ENV=test api bin/rails db:prepare`. Esse comando também
  roda o seed no banco de teste; os 275 testes passam assim mesmo, e o `db:test:prepare`,
  que limparia, falhou no `db:test:purge`. Fica como está.
- **Teste de navegador logo depois de reiniciar a API.** Rodado no mesmo comando que
  recriou o container da API, o e2e falhou no cadastro com `Unexpected end of JSON input`: o
  Puma ainda não respondia. O serviço `e2e` espera o `web` ficar saudável, não a API.
- **Teste verde, código velho.** Em 14/12/2026, no layout novo do Painel, duas rodadas do
  teste de navegador passaram e as capturas mostravam a versão anterior da tela. O serviço
  `web` lê o código por uma pasta montada do Windows, e uma edição feita no Windows não gera
  evento de arquivo dentro do container: o Vite continuou servindo o módulo que tinha
  compilado antes. Só apareceu porque as capturas foram olhadas. Correção: o `compose.yaml`
  liga `VITE_WATCH_POLLING` no serviço `web` e o `vite.config.ts` passa a consultar os
  arquivos de tempos em tempos. Conferido pedindo o módulo ao Vite depois de uma edição, sem
  reiniciar o container.
- **`/dev/null` no Git Bash.** `docker compose exec api curl -o /dev/null ...`, digitado no
  Git Bash, criou um arquivo chamado `nul` em `apps/api`: o Git Bash troca `/dev/null` por
  `nul` nos argumentos de um programa do Windows (o `docker.exe`), e quem recebeu o nome foi
  o `curl` do Linux. Dentro de `sh -c '...'` o caminho não é trocado.
- **Script sem bit de executável.** A primeira CI no GitHub parou no RuboCop com código 126
  ("encontrado, mas sem permissão para executar"). Arquivo novo criado no Windows entra no git
  como `100644`; no Linux, `bin/rubocop` não roda. Localmente nunca apareceu, porque o Docker
  no Windows monta tudo como executável. Correção: `git update-index --chmod=+x`. Vale para
  qualquer script novo em `bin/`.
- **Constante avaliada antes do fork.** Os testes do `AppRole` criam um papel no Postgres, e
  papel é do servidor inteiro, não de um banco: rodando em paralelo, um processo apagava o
  papel do outro. A primeira correção pôs o PID numa constante (`ROLE = "..._#{Process.pid}"`)
  e não adiantou: a classe é carregada **antes** de os processos serem criados, então todos
  herdavam o mesmo valor. Virou um método. Sozinho, o arquivo de teste passava; só a suíte
  inteira mostrou.
- **Administrador que não é superusuário.** A primeira versão do `AppRole` rodava sempre
  `ALTER ROLE ... NOSUPERUSER NOBYPASSRLS`, e só tinha sido testada contra o superusuário do
  Postgres local. No Supabase o administrador não é superusuário, e o Postgres recusa o
  comando só por ele mencionar o atributo: `Only roles with the SUPERUSER attribute may change
  the SUPERUSER attribute`. Agora o comando só nomeia o que precisa mudar, e os testes rodam
  também com um administrador limitado.
- **Escolha de hospedagem refeita duas vezes no mesmo dia.** Railway (pago, não deu para
  assinar), depois Neon, depois Supabase. Na comparação eu tinha descartado o Supabase pela
  pausa por inatividade sem notar que o job diário do próprio sistema a evita; foi a pergunta
  do João que fez rever. Ficou a lição de conferir o motivo do descarte contra o que o sistema
  já faz.
- **Cookie `Secure` em teste por HTTP.** Na simulação, as chamadas autenticadas voltaram `401`
  porque o `curl` não guarda nem reenvia cookie `Secure` numa conexão sem TLS. O sistema estava
  certo; o teste é que precisava mandar o cookie à mão.
- **O Rails de desenvolvimento recusa nomes de host desconhecidos.** Dentro da rede do Docker
  o navegador chamava `http://web:5173` e a API respondia `403`: em desenvolvimento ela só
  atende `localhost`, `*.localhost`, `*.test` e IPs. O serviço `web` do Compose ganhou o
  apelido `web.test`.
- **Migration que só quebra com dado antigo** (14/12/2026). A migration que separa
  investimento de conta passava no banco vazio e na suíte. Com três contas no formato antigo,
  caiu: `PG::CheckViolation` em `accounts_kind_check`. O `UPDATE` trocava `investment` por
  `brokerage` **antes** de o `CHECK` antigo ser removido, e o `CHECK` antigo não conhecia
  `brokerage`. A ordem certa é tirar a restrição, mexer nos dados, pôr a restrição nova.
  Migration que move dados se testa contra dados no formato de antes, e na ida e na volta.
- **A RLS esconde as linhas da própria migration.** Sem casamento na sessão, `SELECT` em
  `accounts` devolve zero linhas e a migration "passa" sem migrar nada. Ela percorre os
  casamentos e define `app.current_wedding_id` para cada um.
- **`SUM` de expressão volta `BigDecimal`.** `sum("CASE ... END")` não é uma coluna inteira
  para o Rails; o resultado ia para `amount_cents` e a validação recusava ("não é um número
  inteiro"). Entrou `.to_i` em `Investments::Ledger.balance`. Foi o `db:seed` que mostrou.
- **`db:create` pula o banco de teste quando há `DATABASE_URL`.** Depois de um `db:drop`, a
  suíte não achava o banco. O comando é `RAILS_ENV=test bin/rails db:create`. Para só refazer
  os dados de demonstração, `bin/rails db:seed:replant` resolve sem derrubar nada.
- **De novo, o teste errado apontou a regra que faltava.** Escrevi um teste esperando `409` ao
  excluir um investimento que tinha tirado dinheiro da conta. Caiu: o model deixava excluir, e
  a retirada ficaria órfã na conta. Desta vez o teste estava certo e o código não; entrou o
  `before_destroy`.
- **O mesmo código velho, em outra sessão, no mesmo dia.** No branch dos investimentos corrigi
  a tela mensal e o teste de navegador acusou o mesmo erro: era o "Teste verde, código velho"
  aí de cima, que a sessão do layout do Painel já tinha achado e corrigido na `main` com o
  `VITE_WATCH_POLLING`. Aqui o branch ainda não tinha essa correção, e eu reiniciei o serviço
  `web` à mão. Duas sessões tropeçando na mesma pedra em paralelo: antes de começar um
  trabalho longo num branch, trazer a `main`.
- **Elemento invisível alargando a página.** A tela mensal ficava 59px mais larga que o
  celular. Era o título "Ações" da última coluna, escondido com `sr-only`: ele é
  `position: absolute` e escapava do `overflow-x-auto` da tabela, que não era o seu bloco de
  referência. O `Table` de `components/ui/layout.tsx` ganhou `relative`. Valia para toda
  tabela larga do sistema; só apareceu porque o teste de celular passou a abrir mais uma tela.
- **`capitalize` do CSS em português.** "Dezembro De 2026": a propriedade põe maiúscula em
  toda palavra. Trocado por `first-letter:uppercase`.
- **"Nenhuma gem mudou" não dispensa o `bundler-audit`** (18 e 29/12/2026). A CI da `main` caiu
  nele sem o `Gemfile.lock` ter mudado: o que a auditoria confere é o lock **contra um banco de
  avisos que muda todo dia**. Ela roda sempre, junto dos testes.
