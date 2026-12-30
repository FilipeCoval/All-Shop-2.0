import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { izigoCall, izigoConfig, IzigoError } from '../src/server/izigo.js';

assert.equal(izigoConfig().mode, 'test', 'This script only supports the sandbox');
assert.ok(process.env.IZIGO_API_KEY?.startsWith('izg_test_'));
const run = `AS${randomBytes(5).toString('hex')}`;
const report: Array<{ test: string; passed: boolean; detail?: string }> = [];
const pass = (test: string, detail?: string) => { report.push({ test, passed: true, ...(detail ? { detail } : {}) }); console.log(`PASS ${test}${detail ? `: ${detail}` : ''}`); };
const request = (suffix: string, carrier = 'CTT') => ({ referencia: run + suffix, transportadora: carrier, recolha: carrier === 'CTT' ? 'depois' : 'agora', destinatario: { nome: 'All-Shop Teste API', morada: 'Avenida da Liberdade 100', codigo_postal: '1250-146', localidade: 'Lisboa', telefone: '912345678' }, peso_kg: 2.5 });
async function expectedError(path: string, body: unknown, status: number, code: string, pdf = false) {
  await assert.rejects(() => izigoCall(path, body, pdf), (error: unknown) => error instanceof IzigoError && error.status === status && error.code === code);
}
try {
  const ctt = await izigoCall('/criar-envio', request('A')) as any;
  assert.equal(ctt.estado, 'pendente'); assert.match(ctt.numero_envio, /^DEMO-/);
  pass('CTT create', ctt.id);
  const repeated = await izigoCall('/criar-envio', request('A')) as any;
  assert.equal(repeated.id, ctt.id); pass('Same reference and data returns same shipment');
  await expectedError('/criar-envio', { ...request('A'), peso_kg: 3 }, 409, 'referencia_usada'); pass('Changed weight returns referencia_usada');
  await expectedError('/criar-envio', { ...request('X'), destinatario: { ...request('X').destinatario, codigo_postal: 'invalid' } }, 400, 'campo_invalido'); pass('Invalid postal code rejected');
  const pdf = await izigoCall(`/etiqueta/${ctt.id}`, undefined, true) as Buffer;
  await mkdir('.tools', { recursive: true }); await writeFile('.tools/izigo-etiqueta-teste.pdf', pdf); pass('Download demonstration PDF');
  const ctt2 = await izigoCall('/criar-envio', request('B')) as any;
  const ctt3 = await izigoCall('/criar-envio', request('C')) as any;
  const dpd = await izigoCall('/criar-envio', request('D', 'DPD')) as any;
  assert.equal(dpd.estado, 'pendente'); pass('DPD create', dpd.id);
  const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const pickupBody = { envios: [ctt.id, ctt2.id], data_recolha: date };
  const pickup = await izigoCall('/marcar-recolha', pickupBody) as any;
  assert.ok(pickup.numero_recolha); pass('One pickup for two CTT shipments', pickup.numero_recolha);
  const samePickup = await izigoCall('/marcar-recolha', pickupBody) as any;
  assert.equal(samePickup.numero_recolha, pickup.numero_recolha); pass('Repeated pickup returns same collection');
  await expectedError('/marcar-recolha', { envios: [ctt3.id], data_recolha: date }, 409, 'recolha_no_mesmo_dia'); pass('Second same-day pickup blocked');
  const closed = await izigoCall('/fechar-envios', { envios: [dpd.id] }) as any;
  assert.ok(closed.envios.includes(dpd.id));
  const closedTwice = await izigoCall('/fechar-envios', { envios: [dpd.id] }) as any;
  assert.ok(closedTwice.ja_fechados.includes(dpd.id)); pass('Close DPD twice safely');
  const cancelled = await izigoCall(`/anular-envio/${ctt3.id}`) as any;
  assert.equal(cancelled.estado, 'anulado'); pass('Cancel pending CTT shipment');
  await expectedError(`/etiqueta/${ctt3.id}`, undefined, 410, 'envio_anulado', true); pass('Cancelled label returns 410');
} catch (error) {
  const detail = error instanceof IzigoError ? `${error.status} ${error.code}: ${error.message}` : error instanceof Error ? error.message : 'Unexpected failure';
  report.push({ test: 'Sandbox execution', passed: false, detail }); console.error(detail); process.exitCode = 1;
} finally {
  await mkdir('.tools', { recursive: true });
  await writeFile('.tools/izigo-smoke.json', JSON.stringify({ at: new Date().toISOString(), run, report }, null, 2));
}
