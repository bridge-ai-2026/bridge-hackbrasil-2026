// Execute npm start em outro terminal antes deste exemplo.
const base = 'http://127.0.0.1:' + (process.env.PORT || 3000);
async function post(path, type, body) {
  const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': type }, body });
  if (!res.ok) throw new Error(await res.text());
}
await post('/api/import', 'text/csv', 'id,days,missed,barrier\nCASO-900,45,3,transporte');
const steps = [['approve'], ['assign', 'EQUIPE-01'], ['offer', 'transporte'], ['return', 'aceito'], ['close']];
for (const [index, [type, value]] of steps.entries()) {
  const actor = type === 'approve' ? 'REVISOR-01' : 'OPERADOR-01';
  await post('/api/events', 'application/json', JSON.stringify({ id: 'EVT-90000' + index, caseId: 'CASO-900', type, value, actor }));
}
const response = await fetch(base + '/api/audit');
if (!response.ok) throw new Error(await response.text());
console.log(JSON.stringify((await response.json()).filter(entry => entry.caseId === 'CASO-900'), null, 2));
