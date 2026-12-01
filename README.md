# Bridge — Inteligência de Permanência Acadêmica

**Hack Brasil 2026 · Acesso à educação.** Uma atividade de laboratório atrasou. Quem oferece apoio, quem acompanha e onde fica o retorno? Esta edição da Bridge permite à coordenação de uma turma fictícia percorrer esse processo até o desfecho.

## Experimentar

Acesse a [demonstração da competição](https://bridge-ai-2026.github.io/bridge-hackbrasil-2026/). Importe a turma sintética, abra um caso e leia o motivo de sua prioridade. Experimente os dois caminhos de revisão. A aprovação permite atribuir a tarefa, simular uma oferta de apoio, registrar o retorno e encerrar o caso. A recusa encerra a proposta e identifica o revisor no histórico. Confira a trilha e exporte os registros.

Assista ao [vídeo demonstrativo de 2 min 55 s](https://bridge-ai-2026.github.io/bridge-hackbrasil-2026/video.html), narrado e legendado em português.

## Executar localmente

Requer Node.js 22 ou posterior e um navegador moderno. O projeto usa os módulos nativos do Node.js e do navegador.

```sh
npm start
```

Abra o endereço de loopback impresso pelo servidor. Para rodar os testes de regras e de integração HTTP, execute `npm test`. Com o servidor em execução, `npm run example:http` demonstra a integração de uma fonte sintética com a API.

## Arquitetura

O navegador e a API local importam o mesmo módulo de domínio. Ele valida eventos, explica prioridades, verifica as mudanças permitidas no caso e registra a auditoria. A edição pública executa no próprio navegador. A API HTTP é executável localmente para avaliar a mesma regra a partir de outro sistema. Os ambientes têm estados separados.

| Recurso local | Uso |
| --- | --- |
| `POST /api/import` | Receber um CSV sintético em `text/csv`. |
| `GET /api/state` | Examinar os casos da sessão do servidor. |
| `POST /api/events` | Aplicar uma decisão ou etapa de acompanhamento suportada. |
| `GET /api/audit` | Consultar a trilha operacional em JSON. |

## Exemplo de ingestão por HTTP

Com `npm start` em execução, rode este trecho em um módulo JavaScript pelo Node.js.

```js
const dados = 'id,days,missed,barrier\nCASO-710,14,3,transporte';
const resposta = await fetch('http://127.0.0.1:3000/api/import', {
  method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: dados
});
if (!resposta.ok) throw new Error(await resposta.text());
const { cases } = await resposta.json();
console.log(cases.find(item => item.id === 'CASO-710').priority);
```

[Campos, limites, regras de prioridade e eventos de revisão](examples/README.md). A interface guarda a sessão na aba do navegador. A API local guarda seu estado em memória até o processo reiniciar.

Para repetir a prova responsiva opcional, disponibilize Playwright Core e Chromium em sua estação e execute `node tests/browser-smoke.mjs`. As variáveis opcionais `PLAYWRIGHT_CORE_PATH` e `CHROME_PATH` permitem usar instalações separadas das dependências da aplicação. Aceita também a URL pública da edição como argumento.

## Limites de avaliação

A classificação é explicável e determinística. A recomendação de apoio exige decisão humana. A instituição, a turma, as identidades e as ações são fictícias. O aplicativo não envia mensagens e não se conecta a sistemas acadêmicos. A sessão é destinada à avaliação com dados sintéticos; não há autenticação institucional nem validação de impacto na evasão. Não introduza dados pessoais.

A tese de permanência e a marca Bridge são trabalho anterior. O software desta edição foi criado durante o evento com assistência de Codex. O repositório contém a implementação independente da competição. [Origem, ferramentas e permissões de avaliação](docs/DIREITOS_E_PROVENIENCIA.md)
