# MyWedding — instruções para o Claude

Este repositório é um projeto de aprendizado e também um vault do Obsidian. O conhecimento
sobre o curso vive nas notas de `docs/curso/`; elas são a fonte, não a memória da conversa.

## Antes de responder qualquer coisa sobre o projeto

1. Ler `docs/curso/onde-estou.md` — módulo e aula atuais, próximos passos, pendências.
2. Ler `docs/curso/como-ensinar.md` — o método. Resumo, desde 12/12/2026: **o Claude escreve o
   código do produto** (decisão do João, para o sistema sair do papel a tempo do casamento);
   **as aulas continuam**, agora usando o código implementado como exemplo, e o João escreve o
   código das tarefas de aula.
3. Abrir a aula atual em `docs/curso/modulo-NN/` e conferir o estado real do repositório.
4. Para saber onde cada conceito do curso aparece no código, ler
   `docs/curso/sistema-implementado.md`.

## Documentar tudo no vault

Toda aula, decisão, erro e pendência vai para uma nota em `docs/curso/`, seguindo
`docs/curso/como-registrar-as-aulas.md` (frontmatter, links em Markdown relativo, callouts).
Ao final de cada sessão, reescrever `docs/curso/onde-estou.md`.

## Regras rápidas

- pnpm, nunca `npx` — ver `docs/curso/convencoes.md`.
- Ruby e Rails rodam no container (`docker compose run`), gems via `bundle exec`, nunca
  `gem install` para ferramenta de projeto — ver `docs/curso/convencoes.md`.
- O backend é Ruby on Rails (API) desde 10/10/2026; NestJS e Prisma saíram da trilha — ver
  `docs/curso/00-plano-de-estudos.md`.
- Decisão de arquitetura nova vira ADR em `docs/adr/` (em inglês), além da nota no vault.
- Antes de dizer que algo funciona, rodar a verificação: `bin/rails test`, `bin/rubocop` e
  `bin/brakeman` no container; `pnpm typecheck`, `lint`, `test` e `build` em `apps/web`.
  Tela nova ou mexida: `docker compose --profile e2e run --rm e2e` e olhar as capturas em
  `apps/web/e2e/output`.
- Conversa e aulas em português; código, commits e documentação técnica em inglês.
