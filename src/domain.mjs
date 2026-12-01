const CASE_ID = /^CASO-[0-9]{3}$/;
const EVENT_ID = /^EVT-[0-9]{3,9}$/;
const SUPPORT_BY_BARRIER = Object.freeze({ nenhuma: 'orientacao', transporte: 'transporte', horario: 'reagendamento' });
const HEADER = 'id,days,missed,barrier';

function fail(message) {
  throw new Error(message);
}

function snapshot(cases, audit) {
  return Object.freeze({ cases: Object.freeze(cases), audit: Object.freeze(audit) });
}

export function createStore() {
  return snapshot([], []);
}

function integer(raw, limit, field, line) {
  if (!/^(0|[1-9][0-9]*)$/.test(raw) || Number(raw) > limit) {
    fail(`Linha ${line}: ${field} deve ser inteiro entre 0 e ${limit}.`);
  }
  return Number(raw);
}

function prioritize(days, missed, barrier) {
  const wait = days >= 30 ? 2 : days >= 14 ? 1 : 0;
  const pending = Math.min(2, missed);
  const access = barrier === 'nenhuma' ? 0 : 1;
  const score = wait + pending + access;
  const reasons = Object.freeze([
    `Atraso de ${days} dia(s): +${wait}.`,
    `${missed} atividade(s) de laboratório pendente(s): +${pending}.`,
    `Barreira declarada (${barrier}): +${access}.`
  ]);
  return { score, reasons, priority: score >= 4 ? 'alta' : score >= 2 ? 'media' : 'baixa' };
}

function timestamp(store, options) {
  const at = options?.at ?? new Date().toISOString();
  if (typeof at !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(at) ||
      !Number.isFinite(Date.parse(at)) || new Date(at).toISOString() !== at) fail('Carimbo UTC inválido.');
  const previous = store.audit.at(-1)?.at;
  return previous && previous > at ? previous : at;
}

function record(audit, id, caseId, type, value, from, to, actor, at) {
  const source = type === 'import' ? 'csv-sintetico' : 'operacao-local';
  audit.push(Object.freeze({ sequence: audit.length + 1, id, caseId, type, value, from, to, actor, source, at }));
}

export function importCsv(store, text, options) {
  if (typeof text !== 'string' || text.length > 32768) fail('CSV ausente ou maior que 32 KiB.');
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trimEnd().split('\n');
  if (lines[0] !== HEADER) fail('Cabeçalho esperado: ' + HEADER);
  if (lines.length < 2 || lines.length > 201) fail('Informe entre 1 e 200 casos por arquivo.');

  const cases = [...store.cases];
  const audit = [...store.audit];
  const existing = new Map(cases.map(item => [item.id, item]));
  const seen = new Set();
  const at = timestamp(store, options);
  for (const [index, raw] of lines.slice(1).entries()) {
    const line = index + 2;
    const fields = raw.split(',').map(field => field.trim());
    const [id, daysRaw, missedRaw, barrier] = fields;
    if (fields.length !== 4 || !CASE_ID.test(id) || !Object.hasOwn(SUPPORT_BY_BARRIER, barrier)) {
      fail(`Linha ${line}: use CASO-000 a CASO-999 e barreira nenhuma, transporte ou horario.`);
    }
    if (seen.has(id)) fail(`Linha ${line}: identificador repetido no arquivo.`);
    seen.add(id);
    const days = integer(daysRaw, 365, 'days', line);
    const missed = integer(missedRaw, 20, 'missed', line);
    const previous = existing.get(id);
    if (previous) {
      if (previous.days !== days || previous.missed !== missed || previous.barrier !== barrier) {
        fail(`Linha ${line}: caso já importado com outros dados.`);
      }
      continue;
    }
    const status = days === 0 && missed === 0 && barrier === 'nenhuma' ? 'sem_sinal' : 'triagem';
    cases.push(Object.freeze({
      id, days, missed, barrier, ...prioritize(days, missed, barrier),
      suggestedOffer: status === 'sem_sinal' ? null : SUPPORT_BY_BARRIER[barrier],
      status, source: 'csv-sintetico', reviewer: null, assignee: null, offer: null, outcome: null
    }));
    record(audit, 'IMPORT-' + id, id, 'import', null, null, status, 'IMPORTADOR-01', at);
  }
  return audit.length === store.audit.length ? store : snapshot(cases, audit);
}

const actions = Object.freeze({
  approve: { from: 'triagem', to: 'aprovado' },
  refuse: { from: 'triagem', to: 'recusado' },
  assign: { from: 'aprovado', to: 'atribuido', field: 'assignee', valid: value => /^EQUIPE-[0-9]{2}$/.test(value) },
  offer: { from: 'atribuido', to: 'ofertado', field: 'offer', valid: value => ['orientacao', 'transporte', 'reagendamento'].includes(value) },
  return: { from: 'ofertado', to: 'retorno', field: 'outcome', valid: value => ['aceito', 'recusado', 'sem_resposta'].includes(value) },
  close: { from: 'retorno', to: 'encerrado' }
});

export function applyEvent(store, event, options) {
  if (!event || typeof event !== 'object' || Array.isArray(event) ||
      Object.keys(event).some(key => !['id', 'caseId', 'type', 'value', 'actor'].includes(key))) {
    fail('Evento com campos incompatíveis com o esquema sintético.');
  }
  const { id, caseId, type, value = null } = event;
  if (typeof id !== 'string' || !EVENT_ID.test(id) || typeof caseId !== 'string' || !CASE_ID.test(caseId) ||
      typeof type !== 'string' || !Object.hasOwn(actions, type)) fail('Identificador ou tipo de evento inválido.');
  const rule = actions[type];
  const review = type === 'approve' || type === 'refuse';
  const actor = event.actor === undefined && !review ? 'OPERADOR-01' : event.actor;
  if (typeof actor !== 'string' || !(review ? ['REVISOR-01', 'REVISOR-02'].includes(actor) : /^OPERADOR-[0-9]{2}$/.test(actor))) {
    fail('Informe o responsável sintético permitido para a ação.');
  }
  if (rule.valid ? typeof value !== 'string' || !rule.valid(value) : value !== null) {
    fail('Valor inválido para esta ação.');
  }
  const previous = store.audit.find(entry => entry.id === id);
  if (previous) {
    if (previous.caseId === caseId && previous.type === type && previous.value === value && previous.actor === actor) return store;
    fail('Identificador de evento já utilizado com outro conteúdo.');
  }
  const position = store.cases.findIndex(item => item.id === caseId);
  if (position === -1) fail('Caso inexistente.');
  const current = store.cases[position];
  if (current.status !== rule.from) fail('Ação incompatível com a etapa atual do caso.');
  const cases = [...store.cases];
  const patch = rule.field ? { [rule.field]: value } : review ? { reviewer: actor } : {};
  cases[position] = Object.freeze({ ...current, ...patch, status: rule.to });
  const audit = [...store.audit];
  record(audit, id, caseId, type, value, rule.from, rule.to, actor, timestamp(store, options));
  return snapshot(cases, audit);
}

export function exportAudit(store) {
  return JSON.stringify(store.audit, null, 2);
}
