import { test } from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { summarizeHistory, latestPerMonth } from '../src/history.js';
const h = JSON.parse(readFileSync(new URL('../data/aena-history.json', import.meta.url)));

test('histórico completo 2019-01..2026-10', () => {
  assert.equal(h.meses.length, 94);
  assert.deepEqual([h.meses[0].year, h.meses[0].month, h.meses.at(-1).year, h.meses.at(-1).month], [2019, 1, 2026, 10]);
});
test('resumen con datos reales', () => {
  const r = summarizeHistory(h.meses);
  assert.deepEqual(r.record, { year: 2026, month: 8, pasajeros: 4808295 });
  assert.deepEqual([r.caidaPandemia.year, r.caidaPandemia.month, r.caidaPandemia.pct], [2020, 4, -99.6]);
  assert.equal(r.ultimos12VsReferencia.pct, 16.0); // nov-2025..oct-2026 (34.477.049) vs 2019 (29.721.142)
  assert.deepEqual(r.totalesAnuales.find(t => t.year === 2019), { year: 2019, pasajeros: 29721142, completo: true });
  assert.equal(r.totalesAnuales.find(t => t.year === 2026).completo, false);
});
test('latestPerMonth toma el dato más reciente de cada mes', () => {
  const l = latestPerMonth(h.meses);
  assert.equal(l.length, 12);
  assert.deepEqual(l.find(m => m.month === 12), { year: 2025, month: 12, pasajeros: 1098615 });
  assert.deepEqual(l.find(m => m.month === 8), { year: 2026, month: 8, pasajeros: 4808295 });
});
