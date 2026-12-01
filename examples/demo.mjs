import { applyEvent, createStore, exportAudit, importCsv } from '../src/domain.mjs';

let state = importCsv(createStore(), 'id,days,missed,barrier\nCASO-001,45,3,transporte');
const steps = [
  ['approve'], ['assign', 'EQUIPE-01'], ['offer', 'transporte'], ['return', 'aceito'], ['close']
];
for (const [index, [type, value]] of steps.entries()) {
  state = applyEvent(state, { id: 'EVT-' + String(index + 1).padStart(3, '0'), caseId: 'CASO-001', type, value, actor: type === 'approve' ? 'REVISOR-01' : 'OPERADOR-01' });
}
console.log(JSON.stringify(state.cases[0], null, 2));
console.log(exportAudit(state));
