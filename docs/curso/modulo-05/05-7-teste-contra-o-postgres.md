---
tipo: aula
modulo: 5
aula: "5.7"
status: em-andamento
conceitos:
  - test-database
  - parallel-testing
  - fixtures
  - transactional-tests
  - check-constraint-test
tags:
  - curso/aula
  - curso/modulo-05
---

# Aula 5.7 — Teste contra o Postgres: os casos da 3.3 e o que o banco faz no teste

**Status:** em andamento — tarefa passada em 06/12/2026.

## Contexto

O plano dizia: "os casos da 3.3 em Rails". Boa parte já foi portada sem que ninguém chamasse
assim. Os testes de integração da 5.3 à 5.6 cobrem `/health`, o `405` com `Allow`, a lista, o
detalhe, o `01`, as rotas que não existem e a soma das parcelas. O que falta é **conferir** o
port, caso a caso, em vez de supor.

A outra metade da aula é o que a 3.3 não tinha: um banco. O teste do `node:http` subia o
servidor na porta `0` e falava com um array em memória. O teste do Rails fala com um Postgres
de verdade, e isso explica três coisas que já apareceram no módulo sem explicação:

- o `GET /contracts/2` da 5.5, que deu `404` porque as *fixtures* não têm `id` 2;
- o teste do `201`, que insere um contrato sem que o da lista deixe de ver 2;
- o teste do `CHECK` do total, que se perdeu na 5.6. Com a validação no *model*, o `create!`
  para antes do `INSERT`, e nenhum teste exercita mais o `CHECK`
  ([conferência 2 da 5.6](05-6-post-e-validacao.md#conferência-2--05122026-verde-tarefas-4-e-5-commitadas)).

Tudo o que a teoria afirma foi medido no container em 06/12/2026, numa cópia descartável do
`apps/api`, já apagada.

## Teoria

### O banco de teste

O `bin/rails test` não usa o `my_wedding_development`. Usa o `my_wedding_test`, que o Rails
recria a partir do `db/schema.rb` sempre que o arquivo muda. Por isso o `schema.rb` vai para o
Git: é dele, e não das *migrations*, que o banco de teste nasce.

Com 50 testes ou mais, o Rails roda em paralelo, um processo por núcleo, e **cada processo
ganha o próprio banco**: `my_wedding_test_0`, `my_wedding_test_1` … No container, com os 60
testes, o último processo usou o `my_wedding_test_7`. Com menos de 50, ou com
`PARALLEL_WORKERS=1`, roda tudo num processo só, no `my_wedding_test`.

No módulo 3, a porta `0` dava a cada execução uma porta livre, para que dois testes não
brigassem pela mesma. Aqui é o mesmo problema um nível abaixo: um banco por processo, para que
dois processos não briguem pelas mesmas linhas.

### *Fixtures*: o `id` vem do nome

O Rails grava as *fixtures* com um `id` calculado a partir do nome. No container:

- `contracts(:photographer).id` → `372472447`;
- `contracts(:salon).id` → `845739034`;
- um `Contract.create!` dentro do teste → `845739035`, o maior `id` mais um.

Foi por isso que o `/contracts/2` da 5.5 deu `404`, e é por isso que o teste lê o `id` da
*fixture* em vez de escrever um número.

### Cada teste roda dentro de uma transação

Antes de cada teste, o Rails abre uma transação (`open_transactions` → `1` dentro do teste).
Depois do teste, ele faz `ROLLBACK`. O contrato que o teste do `201` insere existe só dentro
dele, e o teste da lista, rode antes ou depois, encontra as duas *fixtures*.

O experimento, com `self.use_transactional_tests = false` numa classe de dois testes em ordem
fixa: dentro do primeiro, depois do `create!`, o `Contract.count` deu `3`; no segundo, deu `2`
de novo. Sem a transação, o Rails apaga e regrava as *fixtures* antes de cada teste. Isso limpa
a tabela `contracts`, mas é mais lento e não limpa uma tabela que não tenha *fixture*. A
transação resolve os dois.

### Testar o `CHECK`: pular a validação

Para o `CHECK` aparecer, o registro precisa chegar ao `INSERT` sem passar pela validação. O
exemplo usa o `books` (`price_cents`, `pages`) e uma restrição `price_covers_pages`:

```ruby
test "database rejects a price below the page count" do
  book = Book.new(title: "Dom Casmurro", price_cents: 10, pages: 256)

  error = assert_raises(ActiveRecord::CheckViolation) do
    book.save(validate: false)
  end
  assert_match "price_covers_pages", error.message
end
```

As formas de pular a validação, medidas no container:

| Como | O que sai | O teste continua usando o banco? |
|---|---|---|
| `save(validate: false)` | `ActiveRecord::CheckViolation` | sim |
| `insert` / `insert_all` | `ActiveRecord::CheckViolation` | **não** |
| `update_column` | `ActiveRecord::CheckViolation` | **não** |

A diferença está na transação. O `save` abre um *savepoint*, e o erro desfaz só até ele. O
`insert` e o `update_column` mandam o SQL direto, e o erro do Postgres derruba a transação do
teste inteira: a consulta seguinte, no mesmo teste, sai como `ActiveRecord::StatementInvalid`,
com `PG::InFailedSqlTransaction: current transaction is aborted`. Use o `save(validate: false)`.

### Qual `CHECK` disparou

A mensagem do erro traz o nome da restrição:

```
PG::CheckViolation: ERROR:  new row for relation "contracts" violates check constraint "total_cents_covers_installment_count"
```

O `assert_match` no nome é o que diz que o teste guarda **aquele** `CHECK`, e não qualquer um.
É a mesma ideia do `errors[:campo]` da 5.6. Um valor pode quebrar mais de uma restrição, e o
Postgres nomeia só uma. Por isso, como no teste do *model*, escolha valores que quebrem uma só.

### A prova de estragar no banco

Para estragar um `CHECK`, não é preciso *migration*. Apague a linha dele no `db/schema.rb` e
rode os testes: o Rails percebe que o arquivo mudou e recria o banco de teste sem a restrição.
No container, sem `total_cents_covers_installment_count`, o teste dele caiu com
`ActiveRecord::CheckViolation expected but nothing was raised.` Depois,
`git restore db/schema.rb`, e a próxima execução recria o banco com a restrição de volta.

## Tarefa

1. **O mapa da 3.3.** Abra o `sandbox/modulo-03/test/servidor.ts` e, para cada uma das 10
   verificações, diga qual teste do `apps/api` cobre. Em cada par, o teste Rails confere
   **o mesmo** que o da 3.3? Onde conferir menos, complete o teste Rails. Se faltar algum caso,
   escreva-o. Mande a tabela no chat.

2. **Um teste por `CHECK`**, em `test/models/contract_test.rb`, com `save(validate: false)`,
   `assert_raises(ActiveRecord::CheckViolation)` e `assert_match` no nome da restrição. Os
   nomes estão no `db/schema.rb`. O `rejects 5 cents split into 10 installments` pode virar o
   teste do `total_cents_covers_installment_count`.

3. **`NOT NULL`:** um teste para uma coluna `null: false` com `nil`, pulando a validação. Qual
   exceção sai? Descubra rodando o teste.

4. **Um `CHECK` que não se isola.** Tente escrever, para o `contract_total_cents_check`, um
   teste em que só ele seja violado. Se não conseguir, explique por quê no chat e deixe o teste
   com os valores que derem.

5. **Prova de estragar no banco:** apague no `db/schema.rb` a linha do
   `total_cents_covers_installment_count`, rode os testes e anote qual cai e com `F` ou `E`.
   Depois, `git restore db/schema.rb` e rode de novo, verde.

6. **Higiene da 5.6:** `bin/rubocop -a` para as infrações de espaço, e tire o `require "uri"` do
   teste do *controller*.

7. **Commit:** `test:` ou `feat:`, conforme o que mudou, com a verificação passando antes.

## Verificação

```bash
docker compose run --rm api sh -c 'bin/rails zeitwerk:check && bin/rails test && bin/rubocop'
```

`All is good!`, `0 failures, 0 errors` e `no offenses detected`.

## Depois da aula: revisão oral do módulo

Com a 5.7 fechada, o módulo 5 termina na
[revisão oral](README.md#revisão-oral-de-fechamento), sem olhar o código. As perguntas desta
aula estão lá, de 18 a 21.
