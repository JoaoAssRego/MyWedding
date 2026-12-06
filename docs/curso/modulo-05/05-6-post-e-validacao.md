---
tipo: aula
modulo: 5
aula: "5.6"
status: concluida
conceitos:
  - post
  - request-body
  - params-wrapper
  - strong-parameters
  - activerecord-validations
  - http-201-422
tags:
  - curso/aula
  - curso/modulo-05
---

# Aula 5.6 — `POST`: corpo, *strong parameters*, validação e `201`/`422`

**Status:** concluída em 06/12/2026, na terceira conferência.

## Contexto

Até a [5.5](05-5-migration-e-activerecord.md), a API só lia. Os contratos entram pelo seed, e o
`POST /contracts` responde `405`. O [módulo 3](../modulo-03/README.md) deixou de fora três
peças: o corpo do `POST`, a validação e os erros como resposta HTTP. As três entram nesta aula.

Duas coisas da 5.5 voltam aqui:

- o `CHECK` do banco vira `ActiveRecord::CheckViolation`, e sem tratamento isso é um `500`;
- o ActiveRecord trunca `49.9` para `49` quando grava a coluna.

O roteiro foi testado no container em 28/11/2026, numa cópia descartável do `apps/api`, já
apagada. Tudo o que a teoria afirma sobre o comportamento do Rails saiu desse teste.

## Teoria

Os exemplos usam o `books` da 5.4 e da 5.5 (`title`, `price_cents`, `pages`), não os contratos.

### O corpo da requisição

No módulo 3, o corpo era lido à mão: `req.on("data")` juntava os pedaços, e um `JSON.parse` no
fim transformava o texto em objeto. Na 5.1, em Rack, o corpo vinha em `env["rack.input"]`, e
também era você quem lia e interpretava.

No Rails, um *middleware* faz isso antes do *controller*. Se a requisição chega com
`Content-Type: application/json`, o corpo é interpretado e entra em `params`, junto com o que
veio da rota (`:id`) e da *query string*. O *controller* não lê o corpo direto.

### O *params wrapper*

Uma aplicação `--api` vem com o `wrap_parameters format: [:json]` ligado. Num `BooksController`,
um corpo JSON assim:

```json
{ "title": "Dom Casmurro", "price_cents": 4990, "pages": 256 }
```

chega também embrulhado, como `params[:book]`, com as chaves que são colunas da tabela `books`.
Mandar `{ "book": { … } }` dá o mesmo resultado. O embrulho só acontece com JSON: o mesmo
pedido como formulário (`application/x-www-form-urlencoded`) não ganha a chave `book`.

### *Strong parameters*

```ruby
def create
  book = Book.new(params.expect(book: [ :title, :price_cents, :pages ]))
  # …
end
```

`params` não é um `Hash` comum. É um `ActionController::Parameters`, e o ActiveRecord se recusa a
criar um registro com ele direto (`ActiveModel::ForbiddenAttributesError`). O `expect` faz duas
coisas:

- **exige** a chave `book`. Sem ela, ou com ela vazia, sai `ActionController::ParameterMissing`,
  e o Rails responde `400` sozinho;
- **deixa passar só** as chaves listadas. Um `"id": 999` no corpo é descartado em silêncio, e
  o log mostra `Unpermitted parameter: :id`. É isso que impede o cliente de escolher o `id`, ou
  qualquer coluna que você não listou.

O `expect` é do Rails 8. Em código mais antigo aparece `params.require(:book).permit(:title, …)`,
que faz quase a mesma coisa.

### Validação no *model*

```ruby
class Book < ApplicationRecord
  validates :title, presence: true
  validates :price_cents, numericality: { only_integer: true, greater_than_or_equal_to: 0 }
  validate :price_covers_pages

  private

  def price_covers_pages
    return if price_cents.nil? || pages.nil?

    errors.add(:price_cents, "must cover pages") if price_cents < pages
  end
end
```

- `validates` usa as validações prontas. `validate` (no singular) chama um método seu, que
  registra o problema com `errors.add`.
- `save` roda as validações. Se alguma falhar, ele **não** manda nada para o banco e devolve
  `false`, e o motivo fica em `book.errors`. O `save!` e o `create!` lançam
  `ActiveRecord::RecordInvalid` no lugar de devolver `false`.
- `numericality` olha o valor **como chegou**, antes da conversão para a coluna. Por isso
  `49.9` dá `must be an integer` em vez de virar `49`, e `"abc"` dá `is not a number`. É a
  resposta para o truncamento da 5.5.
- O método do `validate` precisa da guarda contra `nil`. Sem ela, um corpo sem `pages` explode
  com `NoMethodError` (`<` em `nil`), em vez de virar um erro de `presence`/`numericality`.

### Validação **e** `CHECK`

Os dois dizem a mesma coisa, e os dois ficam:

| | Validação (Ruby) | `CHECK` (Postgres) |
|---|---|---|
| Quando roda | no `save`, antes do `INSERT` | no `INSERT`/`UPDATE`, sempre |
| Quem pula | `update_column`, `insert_all`, SQL escrito à mão, outro sistema | ninguém |
| O que devolve | `errors`, com uma mensagem por campo | uma exceção, que sem tratamento vira `500` |

A validação existe para dar ao cliente uma resposta útil (`422`, com o que corrigir). O `CHECK`
existe para garantir o dado, mesmo quando a validação é pulada ou tem um bug. Se as duas
discordarem, o banco ganha, e o cliente recebe um `500`.

### `201` e `422`

```ruby
def create
  book = Book.new(params.expect(book: [ :title, :price_cents, :pages ]))

  if book.save
    render json: { id: book.id }, status: :created, location: book_specific_url(book)
  else
    render json: { errors: book.errors }, status: :unprocessable_content
  end
end
```

- `201 Created`, com o cabeçalho `Location` apontando para o recurso novo. No módulo 3, isso
  seria um `res.writeHead(201, { Location: … })`.
- `422`, com `errors` virando JSON por campo:
  `{"errors":{"title":["can't be blank"],"price_cents":["must be an integer"]}}`.
- `:unprocessable_content` é o nome atual do `422` no Rack 3.1. O `:unprocessable_entity`, que
  aparece em muito tutorial, ainda funciona, mas é o nome antigo.

> [!warning] `location: book` precisa de uma rota chamada `book`
> O atalho `location: book` chama `book_url(book)`, um *helper* que só existe se alguma rota se
> chamar `book` (`as: :book`). Se a sua rota de detalhe tem outro nome, o `create` grava o
> registro e **depois** explode com `NoMethodError: undefined method 'book_url'`. O cliente
> recebe `500`, e o registro já está no banco. Use o *helper* com o nome que a rota tem, ou mude
> o nome da rota. O `bin/rails routes` lista os nomes.

### A ordem das rotas

O roteador usa a **primeira** rota que casa. Um `match "books", via: :all` acima do
`post "books"` engole o `POST`, e ele nunca chega no `create`. A rota específica vem antes do
*catch-all*.

O `Allow` do `405` também muda: em `/books` passa a ser `GET, POST`, e em `/books/:id` continua
`GET`. Uma forma de resolver, sem duplicar a *action*, é passar o valor pela rota:

```ruby
match "books", via: :all, to: "books#method_not_allowed", defaults: { allow: "GET, POST" }
```

Com isso, o valor chega em `params[:allow]`.

### No ar, pelo PowerShell

O PowerShell 5.1 come as aspas duplas de dentro de um argumento passado a um programa externo.
O JSON precisa ir com `\"`. O `--json` do `curl.exe` já põe o `Content-Type` e o método `POST`:

```powershell
curl.exe -i --json '{\"title\":\"Dom Casmurro\",\"price_cents\":4990,\"pages\":256}' http://localhost:3000/books
```

Mandar o JSON pelo *pipe* (`'…' | curl.exe --data-binary "@-"`) parece mais limpo, mas não
serve: no teste, o PowerShell pôs 3 bytes antes do `{`.

## Tarefa

1. **Rota:** `POST /contracts` → `contracts#create`, acima dos `match … via: :all`. O `Allow` do
   `405` passa a ser `GET, POST` em `/contracts` e continua `GET` em `/contracts/:id`.

2. **Validações no `Contract`**, uma para cada regra do banco, mais o `vendor`:
   - `vendor` presente;
   - `total_cents` inteiro e `>= 0`;
   - `installment_count` inteiro e `>= 1`;
   - `total_cents >= installment_count`, com `validate` e a guarda contra `nil`.

3. **`create`:** `params.expect` com as três colunas. Se salvar, `201`, um `Location` com a URL
   do contrato novo e, no corpo, o mesmo JSON do `GET /contracts/:id` (com as parcelas). Se não
   salvar, `422` com `{ "errors": … }`.

4. **Testes do *model*** (`test/models/contract_test.rb`): a *fixture* é válida, e cada regra
   do item 2 tem um teste com `valid?` falso e o erro na chave certa (`errors[:vendor]`, …),
   incluindo `49.9` e `"abc"`.

5. **Testes de integração:**
   - `201`: `assert_difference "Contract.count", 1`, o `Location` aponta para um caminho que
     responde `200`, e o corpo traz o contrato com as parcelas;
   - `422`: `assert_no_difference "Contract.count"`, e o `errors` tem as chaves esperadas;
   - um `"id"` no corpo é ignorado: o contrato criado não fica com ele;
   - corpo vazio (`{}`) → `400`;
   - o teste que hoje espera `405` para `POST /contracts` passa a usar outro método (`DELETE`),
     e confere o `Allow`. O `/contracts/:id` também tem um teste de `405` com `Allow: GET`.

6. **No ar:** `curl.exe -i --json` com um contrato válido (`201` e `Location`) e com um
   inválido (`422`). Depois, `GET` no `Location` que voltou.

7. **Prova de estragar:** comente o `validate` do total cobrindo as parcelas e rode os testes.
   Qual cai, e com `F` ou `E`? O que o cliente receberia no ar? Desfaça.

8. **Commit:** `feat:`, com o `bin/rails test` passando antes.

## Verificação

```bash
docker compose run --rm api sh -c 'bin/rails zeitwerk:check && bin/rails test && bin/rubocop'
```

`All is good!`, `0 failures, 0 errors` e `no offenses detected`.

## Para a revisão oral do módulo

No [README do módulo](README.md#revisão-oral-de-fechamento): por que o corpo JSON sem a chave
`contract` chegou em `params[:contract]`, e o mesmo corpo como formulário deu `400`; o que o
`expect` impede que um `Contract.new(params[:contract])` deixaria passar; se a validação e o
`CHECK` dizem a mesma coisa, por que manter os dois.

## O que aconteceu

### Conferência 1 — 04/12/2026: nada pronto para commit

Docker parado nesta sessão: a conferência foi por leitura do `git diff`, sem rodar a suíte.

Entregue até aqui: a rota `POST /contracts` (já no `5aed25a`), as validações do `Contract` e o
`create` (os dois na árvore de trabalho, sem commit).

- **Validações (tarefa 2): corretas.** As quatro regras estão lá, e o `validate` tem a guarda
  contra `nil`.

O que segura:

- **O `HEAD` já está vermelho.** O `5aed25a` mandou o `POST /contracts` para `contracts#create`,
  que ainda não existia. O teste `requisition contracts nonexistent method` espera `405` e passa
  a receber outra coisa. É o padrão do commit sem rodar a verificação, de novo.
- **`param.expect`** no `create`: o nome é `params`. Todo `POST` válido daria `NameError` → `500`.
  O `zeitwerk:check` não pega, porque o erro só aparece quando a *action* roda.
- **O `Allow` do `/contracts/:id` virou `GET, POST`.** A tarefa 1 pede `GET` ali. A teoria mostra
  o `defaults: { allow: … }` na rota.
- **Faltam os testes (tarefas 4 e 5).** Sem eles, os dois problemas acima passariam calados.

Pendências, sem bloquear:

- o RuboCop omakase deve reclamar de `:total_cents,:installment_count` (espaço depois da vírgula),
  de `[:vendor` (espaço dentro dos colchetes) e de `{errors:` (espaço dentro das chaves);
- o corpo do `201` repete o JSON do `contract`: um método privado servia aos dois.

Decisão do João, no mesmo dia: commitar hoje sem os testes e escrevê-los amanhã. O *model* e o
*controller* foram em commits separados, com o código como estava. O `param.expect` e o `Allow`
seguem abertos e ficam anotados na mensagem do commit do *controller*. A suíte continua
vermelha até os testes e as duas correções entrarem.

> [!warning] Correção do registro acima
> O João corrigiu o `param.expect` entre a conferência e o commit, e o `9bf0736` já saiu com
> `params.expect`. A mensagem desse commit, já enviada com push, ainda lista o `param.expect`
> como problema aberto, e isso está errado. O que estava aberto no `9bf0736` era só o `Allow`:
> `GET` nas duas rotas, sem o `POST` em `/contracts`.

### Conferência 2 — 05/12/2026: verde, tarefas 4 e 5 commitadas

Conferido no container sobre a árvore de trabalho:

- `bin/rails zeitwerk:check` → `All is good!`.
- `bin/rails test` → `60 runs, 126 assertions, 0 failures, 0 errors`.
- `bin/rubocop` → `8 offenses`, todas de espaço: a linha do `params.expect` e a do
  `{errors:contract.errors}` no *controller*, e um espaço no fim da linha em `config/routes.rb`.

Entregue:

- **`Allow` por rota (tarefa 1):** `defaults: { allow: … }` nos dois `match`, e
  `params[:allow] || "GET"` no `method_not_allowed`.
- **Testes do *model* (tarefa 4):** a *fixture* é válida, cada regra tem o próprio teste
  conferindo a mensagem na chave certa (incluindo `49.9`, `"abc"`, `1.5` e `nil` no total sem
  estourar), e o limite: total igual ao número de parcelas é válido.
- **Testes de integração (tarefa 5):** `201` com `assert_difference`, `GET` no `Location` → `200`
  com o mesmo corpo; `422` com `assert_no_difference` e as três chaves de `errors`; `id` no
  corpo ignorado; `{}` → `400`; `DELETE` → `405` com `Allow` nas duas rotas.

Pendências, sem bloquear:

- **O `CHECK` do total ficou sem teste.** O `rejects 5 cents split into 10 installments` passou
  a esperar `RecordInvalid`, e o `create!` agora para na validação, antes do `INSERT`. Se a
  restrição sair da *migration*, nenhum teste cai. Falta um teste que grave sem passar pela
  validação (a linha "Quem pula" da tabela da teoria) e espere `CheckViolation`;
- as 8 infrações do RuboCop (7 se corrigem com `bin/rubocop -a`);
- o `require "uri"` no teste do *controller* sobra, porque o Rails já carrega o `URI`;
- o teste do `id` ignorado confere só o corpo. Um `assert_not Contract.exists?(999)` diria o
  mesmo pelo banco.

Faltam as tarefas 6 (no ar, com `curl.exe`) e 7 (prova de estragar).

### Conferência 3 — 06/12/2026: tarefas 6 e 7, aula fechada

A árvore estava limpa no `f964c0d`, que é o mesmo código verificado na conferência 2.

**No ar (tarefa 6):**

- `POST /contracts` com Gauss, `390000`, 20 parcelas → `201 Created`,
  `location: http://localhost:3000/contracts/3` e o contrato com as 20 parcelas de `19500` no
  corpo.
- `GET` no `Location` → `200`, com o mesmo corpo e o mesmo `etag`.
- O caso inválido (`422`) não foi feito no ar. O comportamento está coberto pelo teste
  `invalid contract returns errors without creating a record` e não segura a aula.

**Prova de estragar (tarefa 7)**, relatada pelo João com o `validate` do total cobrindo as
parcelas comentado:

- `F` em `test_rejects_a_total_smaller_than_the_installment_count`: sem a validação, o `valid?`
  devolve `true`;
- `E` em `test_rejects_5_cents_split_into_10_installments`: o `create!` chega ao banco, e sai
  `ActiveRecord::CheckViolation` no lugar do `RecordInvalid` que o teste esperava;
- no ar, o cliente receberia `500` em vez de `422`: o `CHECK` lança a exceção, e o *controller*
  não trata.

As três respostas estão certas. O `E` confirma a pendência da conferência 2: o `CHECK` continua
funcionando, mas só aparece num teste quando a validação some. Com o código inteiro, nenhum
teste exercita o `CHECK`.

Pendências que seguem abertas: o teste do `CHECK` do total, as 8 infrações de espaço do
RuboCop, o `require "uri"` e o `422` no ar.
