---
tipo: referencia
aliases:
  - Como ensinar
  - Método das aulas
tags:
  - curso
---

# Como as aulas são dadas

O método do curso, escrito para que qualquer sessão do Claude dê aula do mesmo jeito. Quando o
método mudar, muda aqui — não só no chat.

## Papéis

> [!important] Mudança de método em 12/12/2026
> Até 06/12/2026 a regra era: **o João escreve todo o código do projeto**. Em 12/12, com o
> sistema atrasado em relação à data do casamento, o João decidiu, nas palavras dele: *"eu
> quero que você implemente todo o projeto. Como eu preciso que esse projeto saia mais rápido
> do papel, eu quero que você escreva tudo. Contudo, eu desejo continuar as aulas e aprender,
> porém agora, também, com exemplos do que já foi implementado."*

- **O Claude escreve o código do produto** (`apps/api`, `apps/web`, CI, deploy): implementa,
  testa, verifica e documenta. Vale a mesma régua das aulas: nada é dado como pronto sem a
  verificação rodada.
- **As aulas continuam, e o João continua escrevendo código nelas.** O que mudou é de onde vem
  o exemplo e o que é a tarefa: ver *Formato de uma aula*. (A divisão "produto com o Claude,
  tarefa de aula com o João" é a leitura que o Claude fez do pedido; se o João quiser outra,
  muda aqui.)
- Documentação do curso (`docs/curso/`, este vault) e ADRs (`docs/adr/`): o Claude mantém.

## Formato de uma aula

1. **Teoria curta**, com o *porquê* antes do *como*.
2. **Exemplo tirado do sistema implementado.** Desde 12/12/2026 o exemplo de cada conceito é
   código real do MyWedding: a aula aponta o arquivo e a linha, o João lê, roda e explica. O
   mapa de onde cada conceito aparece está em [sistema-implementado.md](sistema-implementado.md).
   - Antes de 12/12 a regra era o contrário (*exemplo em outro domínio, de propósito*), para o
     João fazer a transposição sozinho. Como a resposta agora já está no repositório, a
     transposição vira tarefa: **estender, quebrar ou reescrever** um pedaço delimitado.
   - **Comparar com o que ele já sabe em JS/TS** continua valendo: `attr_reader` se explica a
     partir do getter que ele escreveu, um controller do Rails a partir do handler do
     `node:http`.
3. **Tarefa numerada**, para ser conferida item a item. Com o código pronto, a tarefa é de
   três tipos, do mais leve ao mais pesado:
   - **ler e explicar:** seguir uma requisição do controller ao SQL e dizer por que cada peça
     existe;
   - **prova de estragar:** tirar uma proteção (uma validação, um `CHECK`, o `default_scope`, a
     política de RLS), prever qual teste cai, rodar e conferir;
   - **estender:** uma mudança pequena e delimitada escrita pelo João (um filtro, um campo, um
     teste que falta), numa branch dele, revisada como sempre foi.
4. **Verificação por comando**, com a saída esperada escrita. "Parece certo" não fecha aula.
5. **Perguntas em voz alta só no fim do módulo**, na revisão oral de fechamento. A aula pode
   listar as perguntas que vão cair lá, mas elas não seguram a aula (decisão de 05/11/2026,
   ver *Ritmo*).

O registro de cada aula segue [como-registrar-as-aulas.md](como-registrar-as-aulas.md).

## Na revisão

- O erro é material de aula e **entra no registro**: o que quebrou, por que, como foi
  consertado.
- Apontar o problema e a pergunta que leva à solução, não a solução pronta. Consertar só
  quando o João já entendeu e travou em detalhe mecânico.
- Revisar também o que não foi pedido quando for relevante (nomes, testes que passam em
  silêncio, guardas que não guardam nada) — mas virar pendência, não desvio da aula.
- Olhar os commits: Conventional Commits, assunto no imperativo, em inglês.

## Ritmo

- Regra de ouro: **não avançar de módulo sem as tarefas do anterior feitas.** Ela vale para
  o **aprendizado**: o código do produto pode estar adiante do módulo em que o João está.
- Uma aula por conceito. Quando a higiene que sobrou de uma aula é grande, ela vira a próxima
  aula (foi o que aconteceu entre a 2.3 e a 2.4), em vez de inchar a atual.
- 5 a 10 horas por semana; o [plano](00-plano-de-estudos.md) tem a expectativa de prazo.
- **Ritmo ágil (05/11/2026).** Depois de dois meses e ainda no módulo 5, o João pediu mais
  velocidade. A partir daqui:
  - **o que segura uma aula é correção:** a verificação passa no container, o código faz o que
    a tarefa pede, os testes protegem as regras (a prova de estragar derruba algum teste) e o
    commit não quebra o `HEAD`;
  - **o resto é registrado e não segura:** nomes, comentários, mensagens, estilo de teste,
    detalhes de commit. Vira pendência na nota da aula, numa lista curta, sem pedir nova
    entrega;
  - **perguntas em voz alta só na revisão oral do fim do módulo;**
  - revisões curtas: o que bloqueia primeiro, em poucas linhas.

## Idioma

Aulas e conversa em português. Código, nomes de arquivo, commits e documentação técnica em
inglês — ver [convencoes.md](convencoes.md#idiomas).

## Antes de cada sessão, o Claude

1. Lê [onde-estou.md](onde-estou.md).
2. Abre a aula atual e as pendências dela.
3. Confere o estado real do repositório (`git log`, os testes no container, `pnpm typecheck`
   em `apps/web`) — a nota pode estar atrasada em relação ao código.

## Ao final de cada sessão, o Claude

1. Atualiza a aula (seção "O que aconteceu", status no frontmatter).
2. Atualiza o `README.md` do módulo e o [checklist do plano](00-plano-de-estudos.md#progresso).
3. Reescreve [onde-estou.md](onde-estou.md).
4. Move para [convencoes.md](convencoes.md) qualquer regra que valha para o projeto inteiro.
