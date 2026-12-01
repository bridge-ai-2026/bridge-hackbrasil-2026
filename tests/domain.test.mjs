import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEvent, createStore, exportAudit, importCsv } from '../src/domain.mjs';

const header = 'id,days,missed,barrier';
const csv = header + '\nCASO-001,45,3,transporte\nCASO-002,14,1,nenhuma\nCASO-003,0,0,nenhuma';
const action = (id, type, value) => ({ id, caseId: 'CASO-001', type, value, actor: ['approve', 'refuse'].includes(type) ? 'REVISOR-01' : 'OPERADOR-01' });

test('classificação explicável com três prioridades e limites inclusivos', () => {
  const { cases } = importCsv(createStore(), '\uFEFF' + csv.replaceAll('\n', '\r\n'));
  assert.deepEqual(cases.map(c => [c.score, c.priority]), [[5, 'alta'], [2, 'media'], [0, 'baixa']]);
  assert.equal(cases[0].reasons.length, 3);
  assert.equal(cases[2].status, 'sem_sinal');
  const boundary = importCsv(createStore(), header + '\nCASO-100,30,1,transporte\nCASO-101,13,1,nenhuma');
  assert.deepEqual(boundary.cases.map(c => c.score), [4, 1]);
});

test('importação é atômica, repetível e aceita apenas o esquema sintético', () => {
  const initial = createStore();
  const state = importCsv(initial, csv);
  assert.equal(initial.cases.length, 0);
  assert.equal(importCsv(state, csv), state);
  for (const invalid of [
    'nome,cpf\nPessoa,000', header, header + '\nCASO-001,0,0,livre',
    header + '\nCASO-005,10,2,horario\nPessoa,1,2,nenhuma', header + '\nCASO-002,8,0,horario',
    header + '\nCASO-004,366,0,horario', header + '\nCASO-004,1,21,horario',
    header + '\nCASO-010,0,0,nenhuma\nCASO-010,0,0,nenhuma'
  ]) assert.throws(() => importCsv(state, invalid));
  assert.equal(state.cases.length, 3);
  assert.equal(state.audit.length, 3);
});

test('decisão humana precede atribuição e todas as etapas geram evidência ordenada', () => {
  const first = importCsv(createStore(), csv);
  assert.throws(() => applyEvent(first, action('EVT-001', 'assign', 'EQUIPE-01')));
  let state = first;
  const events = [
    action('EVT-001', 'approve'),
    action('EVT-002', 'assign', 'EQUIPE-01'),
    action('EVT-003', 'offer', 'transporte'),
    action('EVT-004', 'return', 'aceito'),
    action('EVT-005', 'close')
  ];
  for (const event of events) state = applyEvent(state, event);
  const completed = state.cases[0];
  assert.deepEqual([completed.status, completed.assignee, completed.offer, completed.outcome],
    ['encerrado', 'EQUIPE-01', 'transporte', 'aceito']);
  assert.deepEqual(JSON.parse(exportAudit(state)).map(e => e.sequence), [1,2,3,4,5,6,7,8]);
  assert.equal(state.audit.at(-1).from, 'retorno');
  assert.equal(completed.source, 'csv-sintetico');
  assert.equal(completed.reviewer, 'REVISOR-01');
  assert.equal(state.audit[3].source, 'operacao-local');
  assert.equal(state.audit[3].actor, 'REVISOR-01');
  assert.equal(applyEvent(state, events[0]), state);
  assert.throws(() => applyEvent(state, action('EVT-001', 'refuse')));
  assert.throws(() => applyEvent(state, { ...events[0], actor: 'REVISOR-02' }));
  assert.equal(first.cases[0].status, 'triagem');
  assert.throws(() => { completed.reasons[0] = 'alterado'; });
  assert.throws(() => { state.audit[0].type = 'alterado'; });
});

test('recusa é terminal e o histórico exclui campos arbitrários', () => {
  let state = importCsv(createStore(), csv);
  assert.throws(() => applyEvent(state, { ...action('EVT-001', 'approve'), nome: 'pessoa' }));
  assert.throws(() => applyEvent(state, action('EVT-001', '__proto__')));
  assert.throws(() => applyEvent(state, { id: 'EVT-004', caseId: 'CASO-001', type: 'approve' }));
  assert.throws(() => applyEvent(state, { ...action('EVT-001', 'approve'), caseId: 'CASO-003' }));
  state = applyEvent(state, action('EVT-001', 'refuse'));
  assert.equal(state.cases[0].status, 'recusado');
  assert.throws(() => applyEvent(state, action('EVT-002', 'approve')));
});

test('registro cronológico preserva origem e ator sintéticos inclusive em replay', () => {
  const at = '2026-11-30T04:00:00.000Z';
  const before = '2026-11-29T04:00:00.000Z';
  const state = importCsv(createStore(), csv, { at });
  assert.equal(state.audit[0].at, at);
  assert.equal(state.audit[0].actor, 'IMPORTADOR-01');
  assert.equal(state.audit[0].source, 'csv-sintetico');
  const event = action('EVT-001', 'approve');
  const approved = applyEvent(state, event, { at: before });
  assert.equal(approved.audit.at(-1).at, at);
  assert.deepEqual(approved.audit, applyEvent(importCsv(createStore(), csv, { at }), event, { at: before }).audit);
  assert.throws(() => importCsv(createStore(), csv, { at: '2026-02-31T04:00:00.000Z' }));
});

test('barreira recomenda apoio antes da decisão e admite escolha operacional diferente', () => {
  const rows = header + '\nCASO-001,30,2,transporte\nCASO-002,0,1,horario\nCASO-003,0,1,nenhuma\nCASO-004,0,0,nenhuma';
  let state = importCsv(createStore(), rows);
  assert.deepEqual(state.cases.map(c => c.suggestedOffer), ['transporte', 'reagendamento', 'orientacao', null]);
  assert.equal(state.cases[0].offer, null);
  state = applyEvent(state, action('EVT-001', 'approve'));
  state = applyEvent(state, action('EVT-002', 'assign', 'EQUIPE-01'));
  state = applyEvent(state, action('EVT-003', 'offer', 'orientacao'));
  assert.equal(state.cases[0].offer, 'orientacao');
  assert.equal(state.cases[0].suggestedOffer, 'transporte');
});
