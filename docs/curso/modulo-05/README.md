---
tipo: modulo
modulo: 5
status: em-andamento
tags:
  - curso/modulo
  - curso/modulo-05
---

# Módulo 5 — Rails API e Postgres

**Entregável:** a API do [módulo 3](../modulo-03/README.md) reescrita em Rails e persistida no
Postgres, com os mesmos casos de teste da [aula 3.3](../modulo-03/03-3-async-e-teste-do-servidor.md).
**Onde vive o código:** `sandbox/modulo-05/` na aula 5.1 e, a partir da 5.2, `apps/api/`, a
aplicação Rails de verdade.
**Status:** em andamento — [aula 5.6](05-6-post-e-validacao.md) concluída em 06/12/2026; [aula 5.7](05-7-teste-contra-o-postgres.md) passada em 06/12/2026.

> [!important] 12/12/2026 — o alvo da aula 5.7 mudou
> O sistema foi implementado inteiro pelo Claude ([mudança de rota](../00-plano-de-estudos.md#mudança-de-rota-12122026)).
> Na branch da implementação, o `ContractsController` das aulas 5.3 a 5.6 deu lugar à API
> completa em `/api/v1`, e o `db/schema.rb` ao `db/structure.sql`. O código que o João escreveu
> até a 5.6 continua na `main`. A [aula 5.7](05-7-teste-contra-o-postgres.md) foi reapontada
> para os testes que agora existem; a revisão oral do módulo segue valendo.

## Por que começar pelo Rack

O módulo 3 fez à mão o que um framework faz: abrir a porta, ler a URL, escolher a função,
transformar objeto em JSON, devolver o status. O [README do módulo 3](../modulo-03/README.md#por-que-sem-framework)
prometeu a ponte: **por baixo do Rails existe o Rack**, e uma aplicação Rack é um objeto que
recebe a requisição e devolve status, cabeçalhos e corpo, o mesmo formato do handler do
`createServer`.

A 5.1 escreve a API do módulo 3 em Rack puro, sem Rails. A 5.2 gera a aplicação Rails e mostra
que ela também é só um objeto Rack, muito maior. A partir daí, cada peça do Rails é comparada
com o que o módulo 3 fez à mão.

| Já fez no módulo 3 (`node:http`) | Vai ver no Rails |
|---|---|
| `createServer((req, res) => …)` | um app Rack: `call(env)` → `[status, headers, body]` |
| `url.pathname.split("/")` e `if` por rota | `config/routes.rb` |
| a função que trata a rota | uma *action* de *controller* |
| `JSON.stringify` + `toJSON` | `render json:` |
| `405` com `Allow` montado à mão | o roteador responde sozinho; saber **o que** ele responde |
| `contratos` num array em memória | uma tabela no Postgres, lida pelo ActiveRecord |
| `servidor.listen(0)` + `fetch` no teste | teste de integração do Rails |

## Aulas

Cada arquivo nasce quando a aula é passada. A lista é o plano e pode mudar com o que as aulas
mostrarem.

| # | Aula | Status |
|---|---|---|
| 5.1 | [Rack: a API do módulo 3 sem framework, em Ruby](05-1-rack.md) | concluída |
| 5.2 | [`rails new --api`: a aplicação Rails no container, com Postgres](05-2-rails-new.md) | concluída |
| 5.3 | [Rotas, controllers e JSON: a API da 5.1 dentro do Rails](05-3-rotas-e-controllers.md) | concluída |
| 5.4 | [SQL à mão: a tabela `contracts` no Postgres](05-4-sql-a-mao.md) | concluída |
| 5.5 | [Migration × SQL, e o ActiveRecord lendo os contratos](05-5-migration-e-activerecord.md) | concluída |
| 5.6 | [`POST`: corpo, *strong parameters*, validação e `201`/`422`](05-6-post-e-validacao.md) | concluída |
| 5.7 | [Teste contra o Postgres: os casos da 3.3 e o que o banco faz no teste](05-7-teste-contra-o-postgres.md) | em andamento |

As três peças que o módulo 3 cortou (corpo de `POST`, validação, erros como resposta HTTP)
voltam na 5.6.

## Ambiente

Tudo continua no container ([convenção](../convencoes.md#ruby-roda-no-container)). Duas coisas
novas aparecem neste módulo:

- **Porta publicada.** Um servidor dentro do container só é alcançável do Windows se a porta
  for publicada (`-p 9292:9292` no `docker compose run`, ou `ports:` no `compose.yaml`) **e** se
  o servidor escutar em `0.0.0.0`, não em `localhost`. O `localhost` de dentro do container não
  é o do Windows.
- **Um segundo serviço.** Na 5.2 o `compose.yaml` ganha o Postgres (antecipado da 5.4: sem banco, o Rails em desenvolvimento responde `500` até no `/up`), e o container do Ruby passa
  a falar com ele pelo nome do serviço, não por `localhost`.

## Pendências herdadas

- **`Money` pode ser negativo?** Vence no módulo 6, com o `CHECK` da coluna. A 5.4 cria a
  primeira coluna de centavos e é o lugar de ver o `CHECK` pela primeira vez.
- Do módulo 3 ([aula 3.3](../modulo-03/03-3-async-e-teste-do-servidor.md#pendências)):
  `Contrato[]` tipando o que vem do `json()` e o `catch` que avisa em vez de reprovar. As duas
  morrem com o sandbox TypeScript; o equivalente em Ruby é o teste de integração da 5.7, que
  reprova de verdade.

## Revisão oral de fechamento

No ritmo combinado em 05/11/2026, as perguntas em voz alta ficam todas para cá. Respondidas
**sem olhar o código**, ao fim da 5.7. A lista cresce a cada aula.

Da [5.1](05-1-rack.md):

1. O que é uma aplicação Rack? Compare o `call(env)` com o `(req, res) => …` do `createServer`:
   o que um recebe e devolve que o outro não?
2. Por que o teste do módulo 3 precisava de porta e o da 5.1 não precisa?
3. O que o `-o 0.0.0.0` resolve, e por que o problema não existia no módulo 3, rodando o Node
   direto no Windows?
4. `JSON.parse(body)[:id]` dá `nil`. Por quê, e em que aula isso já apareceu?

Da [5.2](05-2-rails-new.md):

5. O `/up` respondeu `200` com o `db` parado, mas `500` quando a `api` subiu sem banco. Por quê?
6. Por que o `api` encontra o Postgres em `db` e não em `localhost`?
7. Na lista do `bin/rails middleware`, onde está o equivalente da sua `ContractsApi` da 5.1? E
   o do `Rack::Lint`?

Da [5.3](05-3-rotas-e-controllers.md):

8. Por que o Zeitwerk exige que `app/domain/sample_contracts.rb` defina `SampleContracts`? O que
   ele ganha com essa regra?
9. A 5.1 respondia `405` para `POST /contracts`, e o Rails responde `404`. O que o roteador do
   Rails procura que a sua guarda não procurava?

Da [5.4](05-4-sql-a-mao.md):

10. O que um `CHECK` no banco garante que a validação do `Money` no Ruby não garante?
11. Por que o `INSERT` com total `1750000.4` entrou sem erro numa coluna `bigint`?

Da [5.5](05-5-migration-e-activerecord.md):

12. Por que o contrato saiu de `app/domain` e virou *model*, e o `Money` ficou?
13. O que é o `db/schema.rb`, e por que ele vai para o Git?
14. Sem a guarda que você pôs no *controller*, por que `GET /contracts/01` encontraria o
    contrato de `id` 1?

Da [5.6](05-6-post-e-validacao.md):

15. Por que o corpo JSON sem a chave `contract` chegou em `params[:contract]`? E por que o
    mesmo corpo, mandado como formulário, deu `400`?
16. O que o `params.expect` impede que um `Contract.new(params[:contract])` deixaria passar?
17. A validação e o `CHECK` dizem a mesma coisa. Por que manter os dois?

Da [5.7](05-7-teste-contra-o-postgres.md):

18. Por que `contracts(:photographer).id` não é `1`? E de onde veio o `id` do contrato criado
    dentro do teste?
19. O teste do `201` insere um contrato, e o da lista espera 2. Por que um nunca atrapalha o
    outro, em qualquer ordem e em paralelo?
20. Qual `CHECK` nenhum teste consegue violar sozinho? O que isso diz sobre ele?
21. Depois de um `update_column` que viola um `CHECK`, a próxima consulta no mesmo teste dá
    erro, e depois de um `save(validate: false)` não dá. Por quê?
