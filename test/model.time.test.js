import { test } from 'node:test'; import assert from 'node:assert/strict';
import { localParts, seatsFor, passengers, profileToFlights } from '../src/model.js';
import { config } from '../src/config.js';
const TZ = 'Europe/Madrid';
const seats = { A320:180, B738:189 };

test('localParts en verano: UTC+2', () => {
  const p = localParts(Date.parse('2026-08-15T08:00:00Z'), TZ);
  assert.deepEqual([p.month, p.hour, p.label, p.weekday], [8, 10, '10:00', 5]); // sábado
});
test('seatsFor: desconocido, vacío o en minúsculas', () => {
  assert.equal(seatsFor('b738', seats, 180), 189);
  assert.equal(seatsFor(' A320 ', seats, 180), 180);
  assert.equal(seatsFor('ZZZZ', seats, 180), 180);
  assert.equal(seatsFor(undefined, seats, 180), 180);
  assert.equal(seatsFor('', seats, 180), 180);
});
test('passengers usa weight y loadFactor', () => {
  const ctx = { seats, config };
  assert.equal(passengers({ timeMs:0, direction:'arr', aircraft:'B738' }, ctx), 189 * 0.85);
  assert.equal(passengers({ timeMs:0, direction:'arr', weight:2.5 }, ctx), 2.5 * 180 * 0.85);
});
test('profileToFlights: un Flight por hora y sentido, a la media hora, con el mes local correcto', () => {
  const mk = v => ({ weekdays: Array.from({length:7}, () => ({ arrivals:Array(24).fill(v), departures:Array(24).fill(v) })) });
  const profile = { source:'perfil de ejemplo', months: { '10': mk(1), '11': mk(3) } };
  const from = Date.parse('2026-10-31T22:00:00Z'); // 23:00 local del 31-10
  const fl = profileToFlights(profile, from, from + 2*3600e3, TZ);
  assert.equal(fl.length, 4);
  assert.equal(fl[0].timeMs, from + 30*60e3);
  assert.deepEqual(fl.map(f => f.weight), [1, 1, 3, 3]); // 23:00 es octubre; 00:00 es noviembre
});
test('profileToFlights cruza el cambio de hora sin huecos (25-10-2026)', () => {
  const mk = { weekdays: Array.from({length:7}, () => ({ arrivals:Array(24).fill(1), departures:Array(24).fill(0) })) };
  const from = Date.parse('2026-10-24T22:00:00Z');
  const fl = profileToFlights({ months:{ '10': mk } }, from, from + 24*3600e3, TZ).filter(f => f.direction === 'arr');
  assert.equal(fl.length, 24);
});
