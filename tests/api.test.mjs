import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoServer } from '../server.mjs';

test('HTTP em loopback importa CSV, executa o ciclo completo e exporta a trilha', async t => {
  const server = createDemoServer();
  await new Promise((done, reject) => server.once('error', reject).listen(0, '127.0.0.1', done));
  t.after(async () => {
    server.closeIdleConnections?.();
    await new Promise(done => server.close(done));
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (path, data, contentType, headers = {}) => fetch(base + path, {
    method: 'POST', headers: { 'Content-Type': contentType, ...headers }, body: data
  });
  const imported = await post('/api/import', 'id,days,missed,barrier\nCASO-001,45,3,transporte', 'text/csv');
  assert.equal(imported.status, 200);
  assert.equal((await imported.json()).cases[0].score, 5);

  const events = [['approve'], ['assign','EQUIPE-01'], ['offer','transporte'], ['return','recusado'], ['close']];
  let firstEvent;
  for (const [index, [type, value]] of events.entries()) {
    const serialized = JSON.stringify({ id: 'EVT-00' + index, caseId: 'CASO-001', type, value, actor: type === 'approve' ? 'REVISOR-01' : 'OPERADOR-01' });
    if (!index) firstEvent = serialized;
    assert.equal((await post('/api/events', serialized, 'application/json')).status, 200);
  }
  assert.equal((await post('/api/events', firstEvent, 'application/json')).status, 200);
  assert.equal((await (await fetch(base + '/api/audit')).json()).length, 6);
  assert.equal((await (await fetch(base + '/api/state')).json()).cases[0].status, 'encerrado');
  assert.equal((await post('/api/import', 'invalido', 'text/csv')).status, 400);
  assert.equal((await post('/api/events', '{', 'application/json')).status, 400);
  assert.equal((await post('/api/import', 'x'.repeat(65536), 'text/csv')).status, 413);
  assert.equal((await post('/api/events', firstEvent, 'text/plain')).status, 415);
  assert.equal((await post('/api/events', firstEvent, 'application/json', { Origin: 'https://outro.example' })).status, 403);
  assert.equal((await fetch(base + '/server.mjs')).status, 404);
  assert.match(await (await fetch(base + '/src/domain.mjs')).text(), /export function createStore/);
});
