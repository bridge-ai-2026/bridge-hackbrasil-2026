import { createStore, importCsv, applyEvent, exportAudit } from './src/domain.mjs';

const byId = id => document.getElementById(id);
const cacheKey = 'bridge-hackbrasil-demo-v2';
const states = {
  sem_sinal: 'Sem sinal', triagem: 'Em triagem', aprovado: 'Aprovado', atribuido: 'Equipe atribuída',
  ofertado: 'Oferta registrada', retorno: 'Retorno registrado', encerrado: 'Encerrado', recusado: 'Recusado'
};
const priorities = { alta: 'Alta', media: 'Média', baixa: 'Baixa' };
const barriers = { nenhuma: 'Nenhuma', transporte: 'Transporte', horario: 'Horário' };
const choices = {
  orientacao: 'Orientação acadêmica', transporte: 'Apoio a transporte', reagendamento: 'Reagendamento de laboratório',
  aceito: 'Aceito', recusado: 'Recusado', sem_resposta: 'Sem resposta', 'EQUIPE-01': 'Equipe de permanência · EQUIPE-01'
};
const events = {
  import: 'Caso importado', approve: 'Acompanhamento aprovado', refuse: 'Acompanhamento recusado',
  assign: 'Equipe atribuída', offer: 'Oferta registrada', return: 'Retorno registrado', close: 'Caso encerrado'
};
const terminal = status => status === 'encerrado' || status === 'recusado';
const order = { alta: 0, media: 1, baixa: 2 };
const stages = {
  triagem: { title: 'Decisão da coordenação', text: 'Revise os sinais e decida se o caso deve receber acompanhamento.', type: 'approve', button: 'Aprovar acompanhamento' },
  aprovado: { title: 'Definir responsável', text: 'Selecione a equipe que acompanhará o caso.', type: 'assign', label: 'Responsável', options: ['EQUIPE-01'], button: 'Atribuir equipe' },
  atribuido: { title: 'Registrar oferta de apoio', text: 'Escolha o apoio proposto pela equipe responsável.', type: 'offer', label: 'Oferta', options: ['orientacao', 'transporte', 'reagendamento'], button: 'Registrar oferta' },
  ofertado: { title: 'Registrar retorno do estudante', text: 'Informe a resposta à oferta de apoio.', type: 'return', label: 'Retorno', options: ['aceito', 'recusado', 'sem_resposta'], button: 'Registrar retorno' },
  retorno: { title: 'Encerrar acompanhamento', text: 'Confira o retorno registrado antes de encerrar o caso.', type: 'close', button: 'Encerrar caso' }
};

let store = createStore();
let journal = [];
let selected = null;
let tab = 'detail';

function replay(state, entry) {
  const metadata = { at: entry.at };
  if (entry.kind === 'csv') return importCsv(state, entry.text, metadata);
  if (entry.kind === 'event') return applyEvent(state, entry.event, metadata);
  throw new Error('Registro inválido.');
}

function announce(message, bad = false) {
  byId('feedback').textContent = message;
  byId('feedback').classList.toggle('bad', bad);
}

function save(entry) {
  entry = { ...entry, at: new Date().toISOString() };
  const next = replay(store, entry);
  if (next === store) return { changed: false, saved: true };
  store = next;
  journal.push(entry);
  let saved = true;
  try { sessionStorage.setItem(cacheKey, JSON.stringify(journal)); } catch { saved = false; }
  return { changed: true, saved };
}

try {
  const stored = JSON.parse(sessionStorage.getItem(cacheKey) || '[]');
  if (Array.isArray(stored)) {
    const restored = stored.reduce(replay, createStore());
    store = restored;
    journal = stored;
  }
} catch {
  announce('O histórico anterior desta aba não pôde ser recuperado.', true);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function priorityBadge(c) {
  if (c.status === 'sem_sinal') return '<span class="badge state-badge">Sem sinal</span>';
  return '<span class="badge ' + c.priority + '">Prioridade ' + priorities[c.priority].toLowerCase() + '</span>';
}

function matches(c, filter) {
  if (filter === 'sem_sinal') return c.status === 'sem_sinal';
  if (c.status === 'sem_sinal') return false;
  if (filter === 'all') return true;
  if (filter === 'finished') return terminal(c.status);
  if (filter === 'progress') return c.status !== 'triagem' && !terminal(c.status);
  return c.status === filter;
}

function casesForQueue() {
  return store.cases.filter(c => matches(c, byId('filter').value))
    .sort((a, b) => order[a.priority] - order[b.priority] || b.score - a.score || a.id.localeCompare(b.id));
}

function renderQueue(cases) {
  byId('queue-count').textContent = cases.length;
  byId('case-list').innerHTML = cases.length ? cases.map(c =>
    '<button type="button" data-case="' + c.id + '" class="case-row' + (c.id === selected ? ' active' : '') + '" aria-pressed="' + (c.id === selected) + '">' +
    '<span class="row-top"><strong>' + c.id + '</strong>' + priorityBadge(c) + '</span>' +
    '<span class="row-bottom"><span>' + states[c.status] + '</span><span class="mini-arrow" aria-hidden="true">›</span></span></button>'
  ).join('') : '<p class="empty-list">' + (store.cases.length ? 'Nenhum caso neste filtro.' : 'A fila será ordenada por prioridade após a importação.') + '</p>';
}

function facts(c) {
  return '<dl class="facts"><div><dt>Atraso</dt><dd>' + c.days + (c.days === 1 ? ' dia' : ' dias') + '</dd></div>' +
    '<div><dt>Atividades pendentes</dt><dd>' + c.missed + '</dd></div><div><dt>Barreira declarada</dt><dd>' + barriers[c.barrier] + '</dd></div></dl>';
}

function decisionBox(c) {
  const step = stages[c.status];
  if (c.status === 'sem_sinal') {
    return '<section class="action"><h3>Registro sem sinal</h3><p>As regras da turma não indicaram necessidade de revisão. O registro de origem está disponível no histórico.</p></section>';
  }
  if (!step) {
    const text = c.status === 'encerrado' ? 'Retorno da oferta: ' + choices[c.outcome] + '.' : 'A coordenação recusou o acompanhamento deste caso.';
    return '<section class="action"><h3>' + (c.status === 'encerrado' ? 'Acompanhamento encerrado' : 'Acompanhamento recusado') + '</h3><p>' + text + ' A decisão está disponível no histórico.</p></section>';
  }
  const reviewer = c.status === 'triagem' ? '<div class="reviewer"><label for="reviewer">Revisor responsável</label> <select class="action-select" id="reviewer"><option>REVISOR-01</option><option>REVISOR-02</option></select></div>' : '';
  const select = step.options ? '<label for="action-value">' + step.label + '</label><select id="action-value" class="action-select">' +
    step.options.map(value => '<option value="' + value + '"' + (step.type === 'offer' && value === c.suggestedOffer ? ' selected' : '') + '>' + choices[value] + '</option>').join('') + '</select>' : '';
  return '<section class="action"><h3>' + step.title + '</h3><p>' + step.text + '</p>' + reviewer + '<div class="action-controls">' + select +
    '<button id="case-action" type="button" data-action="' + step.type + '" class="btn primary">' + step.button + '</button>' +
    (c.status === 'triagem' ? '<button type="button" data-action="refuse" class="btn danger">Recusar acompanhamento</button>' : '') + '</div></section>';
}

function detail(c) {
  const modelReasons = c.reasons.map(escapeHtml).join(' ');
  const suggestion = c.suggestedOffer ? '<div class="suggestion"><span class="suggestion-symbol" aria-hidden="true">↳</span><div><span>Sugestão de apoio</span><strong>' + choices[c.suggestedOffer] + '</strong></div></div>' : '';
  let assignments = '';
  if (c.assignee) {
    const values = [['Equipe', c.assignee], ['Oferta', choices[c.offer]], ['Retorno', choices[c.outcome]]].filter(([,v]) => v);
    assignments = '<p class="note">' + values.map(([label, value]) => '<b>' + label + '</b> ' + value).join(' · ') + '</p>';
  }
  return facts(c) + '<h3>Por que esta prioridade?</h3><p class="note">' + modelReasons + ' <strong>Total de ' + c.score +
    (c.score === 1 ? ' ponto.' : ' pontos.') + '</strong></p>' + suggestion + assignments + decisionBox(c);
}

function auditDate(at) {
  if (!at || Number.isNaN(Date.parse(at))) return '';
  return new Intl.DateTimeFormat('pt-BR', {dateStyle: 'short', timeStyle: 'medium', timeZone: 'America/Sao_Paulo'}).format(new Date(at)) + ' BRT';
}

function history(c) {
  const records = store.audit.filter(e => e.caseId === c.id);
  return '<ol class="timeline">' + records.map((e, i) => '<li><span class="number">' + (i + 1) + '</span><div><strong>' + events[e.type] +
    '</strong><small>' + escapeHtml(e.id) + (e.value ? ' · ' + escapeHtml(choices[e.value] || e.value) : '') +
    ' · ' + states[e.to] + '</small><small>' + [e.actor, e.source, auditDate(e.at)].filter(Boolean).map(escapeHtml).join(' · ') + '</small></div></li>').join('') + '</ol>';
}

function render() {
  const cases = casesForQueue();
  if (!cases.some(c => c.id === selected)) selected = cases[0]?.id || null;
  renderQueue(cases);
  byId('n-all').textContent = store.cases.filter(c => c.status !== 'sem_sinal').length;
  byId('n-queue').textContent = store.cases.filter(c => c.status === 'triagem').length;
  byId('n-done').textContent = store.cases.filter(c => c.status === 'encerrado').length;
  byId('source-note').textContent = store.cases.length ? store.cases.length + ' registros sintéticos disponíveis nesta sessão.' : 'Amostra CSV com seis registros fictícios.';
  const c = cases.find(item => item.id === selected);
  if (!c) {
    byId('case-panel').innerHTML = '<div class="blank"><div class="blank-symbol" aria-hidden="true">≡</div><h2>' +
      (store.cases.length ? 'Nenhum caso neste filtro' : 'Aguardando a primeira turma') + '</h2><p>' +
      (store.cases.length ? 'Altere o filtro da fila para consultar outro caso.' : 'Importe a turma sintética para revisar a prioridade de cada caso e registrar as decisões da coordenação.') + '</p></div>';
    return;
  }
  const count = store.audit.filter(e => e.caseId === c.id).length;
  byId('case-panel').innerHTML = '<div class="case-head"><div class="eyebrow">Ficha de acompanhamento</div><div class="case-head-main"><h2>' +
    c.id + '</h2>' + priorityBadge(c) + '</div><div class="case-meta"><span class="badge state-badge">' + states[c.status] +
    '</span><span>Laboratório · Instituto Horizonte</span><span>Origem: CSV sintético</span></div></div><div class="case-tabs" aria-label="Visualização do caso">' +
    '<button type="button" class="tab ' + (tab === 'detail' ? 'current' : '') + '" aria-pressed="' + (tab === 'detail') + '" data-tab="detail">Caso</button>' +
    '<button type="button" class="tab ' + (tab === 'history' ? 'current' : '') + '" aria-pressed="' + (tab === 'history') + '" data-tab="history">Histórico <span aria-hidden="true">(' + count + ')</span></button>' +
    '<button type="button" class="export" id="export" title="Baixar o JSON de auditoria de toda a turma"><span aria-hidden="true">↓ </span>Exportar auditoria</button>' +
    '</div><div class="case-body">' + (tab === 'history' ? history(c) : detail(c)) + '</div>';
}

function importText(text) {
  const count = store.cases.length;
  const result = save({kind: 'csv', text});
  byId('filter').value = 'all';
  tab = 'detail';
  render();
  const added = store.cases.length - count;
  const message = added ? added + (added === 1 ? ' registro importado.' : ' registros importados.') + ' Fila ordenada por prioridade.' : 'Todos os casos deste CSV já foram importados.';
  announce(message + (result.saved ? '' : ' Armazenamento da aba indisponível.'));
}

byId('import-sample').addEventListener('click', async event => {
  event.currentTarget.disabled = true;
  try {
    const response = await fetch('./sample.csv');
    if (!response.ok) throw new Error('Não foi possível abrir a amostra CSV.');
    importText(await response.text());
  } catch (error) { announce(error.message, true); }
  finally { byId('import-sample').disabled = false; }
});

byId('open-csv').addEventListener('click', () => {
  byId('csv-error').textContent = '';
  byId('csv-dialog').showModal();
  byId('csv-content').focus();
});
byId('cancel-csv').addEventListener('click', () => byId('csv-dialog').close());
byId('csv-form').addEventListener('submit', e => {
  e.preventDefault();
  try { importText(byId('csv-content').value); byId('csv-dialog').close(); }
  catch (error) { byId('csv-error').textContent = error.message; }
});

byId('filter').addEventListener('change', () => { tab = 'detail'; render(); });
byId('case-list').addEventListener('click', event => {
  const item = event.target.closest('[data-case]');
  if (!item) return;
  selected = item.dataset.case;
  tab = 'detail';
  render();
  if (window.matchMedia('(max-width:690px)').matches) byId('case-panel').scrollIntoView({block: 'start'});
  else byId('case-list').querySelector('[aria-pressed="true"]')?.focus({preventScroll: true});
});

function download() {
  const blob = new Blob([exportAudit(store)], {type: 'application/json;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'bridge-auditoria-sintetica.json';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  announce('Arquivo JSON de auditoria preparado para download.');
}

byId('case-panel').addEventListener('click', event => {
  const btn = event.target.closest('button');
  if (!btn) return;
  if (btn.id === 'export') { download(); return; }
  if (btn.dataset.tab) {
    tab = btn.dataset.tab;
    render();
    byId('case-panel').querySelector('[data-tab="' + tab + '"]')?.focus({preventScroll: true});
    return;
  }
  if (!btn.dataset.action || !selected) return;
  const type = btn.dataset.action;
  const suffix = 101 + store.audit.filter(entry => entry.type !== 'import').length;
  const actor = type === 'approve' || type === 'refuse' ? byId('reviewer').value : 'OPERADOR-01';
  const action = { id: 'EVT-' + suffix, caseId: selected, type, actor };
  const value = byId('action-value')?.value;
  if (value) action.value = value;
  try {
    const result = save({kind: 'event', event: action});
    render();
    announce(events[type] + ' para ' + action.caseId + '.' + (result.saved ? '' : ' Armazenamento da aba indisponível.'));
    (byId('case-action') || byId('case-panel').querySelector('[data-tab="history"]'))?.focus({preventScroll: true});
  } catch (error) { announce(error.message, true); }
});
render();
