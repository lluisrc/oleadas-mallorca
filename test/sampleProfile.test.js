import { test } from 'node:test'; import assert from 'node:assert/strict';
import { buildSampleProfile } from '../src/sampleProfile.js';
import { config } from '../src/config.js';
const aena = [{year:2026, month:8, pasajeros:4808295}];
const shape = { arrivals:Array(24).fill(1), departures:Array(24).fill(1), weekdayFactors:[1,1,1,1,1,1,1] };

test('agosto: los pasajeros del perfil cuadran con AENA', () => {
  const p = buildSampleProfile(aena, shape, config);
  const wd = p.months['8'].weekdays;
  const avgDailyFlights = wd.reduce((s,d)=> s + d.arrivals.reduce((a,b)=>a+b,0) + d.departures.reduce((a,b)=>a+b,0), 0) / 7;
  const pax = avgDailyFlights * 31 * config.defaultSeats * config.loadFactor;
  assert.ok(Math.abs(pax - 4808295) / 4808295 < 0.01);
});
test('estructura: 7 días × 24 horas, mitad llegadas y mitad salidas', () => {
  const p = buildSampleProfile(aena, shape, config);
  assert.equal(p.source, 'perfil de ejemplo');
  const d = p.months['8'].weekdays[0];
  assert.equal(p.months['8'].weekdays.length, 7);
  assert.equal(d.arrivals.length, 24);
  assert.ok(Math.abs(d.arrivals.reduce((a,b)=>a+b) - d.departures.reduce((a,b)=>a+b)) < 1e-9);
});
test('los weekdayFactors se normalizan a media 1', () => {
  const p = buildSampleProfile(aena, {...shape, weekdayFactors:[2,2,2,2,2,2,2]}, config);
  const q = buildSampleProfile(aena, shape, config);
  assert.deepEqual(p.months['8'].weekdays[3].arrivals, q.months['8'].weekdays[3].arrivals);
});
