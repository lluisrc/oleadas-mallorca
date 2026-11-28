import { test, before, after } from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/app.js'; import { config } from '../src/config.js';
const j = p => JSON.parse(readFileSync(new URL(`../data/${p}`, import.meta.url)));
let server, base;
before(async () => {
  const app = createApp({ profile: j('hourly-profile.json'), seats: j('aircraft-seats.json'), zones: j('zones.json'),
    config, thresholds: { ambar: 1000, rojo: 3000 }, now: () => Date.parse('2026-08-15T08:00:00Z') });
  server = app.listen(0); base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

test('GET /api/hoy', async () => {
  const r = await fetch(`${base}/api/hoy`); const b = await r.json();
  assert.equal(r.status, 200); assert.equal(b.slots.length, 24);
  assert.equal(b.fuente, 'perfil de ejemplo'); assert.equal(typeof b.aviso, 'string');
});
test('GET /api/zonas con hora válida', async () => {
  const b = await (await fetch(`${base}/api/zonas?hora=2026-08-15T10:00:00Z`)).json();
  assert.ok(b.length >= 3); assert.ok(b.every(z => z.tipo === 'A' && ['verde','ambar','rojo'].includes(z.nivel)));
});
for (const q of ['', '?hora=', '?hora=mañana', '?hora=1', '?hora=2026', '?hora=hola%203', '?hora=%2B275760-09-13T00:00:00Z', '?hora=-271821-04-20T00:00:00Z']) test(`GET /api/zonas${q} → 400`, async () => {
  const r = await fetch(`${base}/api/zonas${q}`); assert.equal(r.status, 400); assert.ok((await r.json()).error);
});
test('librerías servidas en local', async () => {
  assert.equal((await fetch(`${base}/vendor/leaflet/leaflet.js`)).status, 200);
  assert.equal((await fetch(`${base}/vendor/chart.js/chart.umd.js`)).status, 200);
});
