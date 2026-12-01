# Dados e API da demonstração

O protótipo usa exclusivamente casos e papéis sintéticos. A importação representa uma fila de atividades de laboratório. Um operador acompanha a oferta de apoio e registra o retorno na própria demonstração.

## Entrada CSV

```csv
id,days,missed,barrier
CASO-001,45,3,transporte
CASO-002,14,1,horario
CASO-003,0,0,nenhuma
```

| Campo | Valores aceitos |
| --- | --- |
| `id` | `CASO-` seguido de três dígitos |
| `days` | Inteiro de 0 a 365, em dias de atraso |
| `missed` | Inteiro de 0 a 20, em atividades de laboratório pendentes |
| `barrier` | `nenhuma`, `transporte` ou `horario` |

O importador aceita de 1 a 200 linhas de dados por arquivo. A API aceita corpos de até 32 KiB. O identificador deve ser único dentro de cada arquivo. Reenviar um caso com os mesmos campos preserva seu estado. Uma linha inválida ou um conflito com um caso existente cancela a importação inteira.

## Prioridade e apoio sugerido

O atraso adiciona um ponto a partir de 14 dias e dois pontos a partir de 30 dias. Cada atividade pendente acrescenta um ponto, até dois pontos. Uma barreira declarada acrescenta um ponto. Cada caso contém os valores usados e o detalhamento do cálculo em `reasons`. A faixa baixa vai de 0 a 1 ponto, a média de 2 a 3 e a alta de 4 a 5.

| Condição | `suggestedOffer` |
| --- | --- |
| Barreira de transporte | `transporte` |
| Barreira de horário | `reagendamento` |
| Outras situações com sinal | `orientacao` |
| Sem atraso, sem pendências e sem barreira | `null` |

O registro sem sinal fica visível com o estado `sem_sinal`. Os demais entram em `triagem`. O revisor decide se o caso segue para atendimento, e o operador registra a oferta efetivamente escolhida.

## Operações HTTP

Execute `npm start` e abra a demonstração em `http://127.0.0.1:3000`. Em outro terminal, `npm run example:http` exercita a importação, a decisão, a atribuição, a oferta, o retorno e o encerramento sobre HTTP. A variável `PORT` define a porta dos dois processos. O servidor mantém os dados na memória do processo.

| Método e rota | Entrada | Resposta |
| --- | --- | --- |
| `GET /api/state` | — | Objeto com os vetores `cases` e `audit` |
| `POST /api/import` | Corpo `text/csv` | Estado após importação |
| `POST /api/events` | Objeto `application/json` | Estado após evento |
| `GET /api/audit` | — | Vetor de eventos em ordem de registro |

Exemplo de decisão humana registrada no protótipo.

```json
{"id":"EVT-001","caseId":"CASO-001","type":"approve","actor":"REVISOR-01"}
```

| Evento | Responsável sintético | Valor de `value` | Próxima etapa |
| --- | --- | --- | --- |
| `approve` | `REVISOR-01` ou `REVISOR-02` | Omitir | `aprovado` |
| `refuse` | `REVISOR-01` ou `REVISOR-02` | Omitir | `recusado`, terminal |
| `assign` | `OPERADOR-nn` | `EQUIPE-nn` | `atribuido` |
| `offer` | `OPERADOR-nn` | `orientacao`, `transporte` ou `reagendamento` | `ofertado` |
| `return` | `OPERADOR-nn` | `aceito`, `recusado` ou `sem_resposta` | `retorno` |
| `close` | `OPERADOR-nn` | Omitir | `encerrado`, terminal |

`nn` representa dois dígitos. Nas ações operacionais o ator padrão é `OPERADOR-01`. A decisão exige um revisor explícito. Um evento aceita `id` no formato `EVT-` seguido de três a nove dígitos. Repetir o evento com o mesmo identificador e o mesmo conteúdo preserva o histórico. Reutilizar o identificador com outro conteúdo gera erro.

## Origem e auditoria

Todo caso guarda `source=csv-sintetico`. Após a decisão, `reviewer` identifica o papel de revisão. Depois da atribuição, `assignee` identifica a equipe responsável pelo acompanhamento.

Cada item da trilha registra a posição `sequence`, o identificador `id`, o caso `caseId`, o evento `type`, o valor `value`, os estados `from` e `to`, a origem `source`, o responsável `actor` e o instante UTC `at`. A importação registra `csv-sintetico` e `IMPORTADOR-01`. As ações originadas no fluxo registram `operacao-local`. Os identificadores de papel são demonstrativos. A trilha local pode ser consultada e exportada durante a demonstração.

Execute `npm test` para validar o domínio e a integração HTTP local. O comando `npm run example` percorre o mesmo ciclo diretamente no módulo JavaScript.
