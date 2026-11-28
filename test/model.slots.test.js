import { test } from 'node:test'; import assert from 'node:assert/strict';
import { buildSlots, percentile, levelFor, buildAviso, buildToday, buildZonas, computeThresholds, buildAnual } from '../src/model.js';
import { config } from '../src/config.js';
const seats = {}; const ctx = { seats, config, thresholds: { ambar: 1000, rojo: 3000 } };
const H = 3600e3; const s0 = Date.parse('2026-08-15T08:00:00Z'); // 10:00 local

test('llegada a las 10:05 → +45 min = 10:50 → presión en la franja 10, no en la 9', () => {
  const sl = buildSlots([{ timeMs: s0 + 5*60e3, direction:'arr' }], s0 - H, 3, ctx);
  assert.equal(sl[1].llegadas, 1); assert.equal(sl[1].presion, 153);
  assert.equal(sl[0].presion, 0);
});
test('salida a las 12:30 → presión a las 10:30 (2 h antes)', () => {
  const sl = buildSlots([{ timeMs: s0 + 2.5*H, direction:'dep' }], s0, 3, ctx);
  assert.equal(sl[0].presion, 153); assert.equal(sl[2].salidas, 1);
});
test('noche sin vuelos y pesos fraccionarios: enteros, sin NaN, verde', () => {
  const sl = buildSlots([{ timeMs: s0, direction:'arr', weight: 0.3 }], s0, 24, ctx);
  for (const s of sl) { assert.ok(Number.isInteger(s.presion) && Number.isInteger(s.llegadas)); assert.equal(s.nivel, 'verde'); }
});
test('percentile y levelFor', () => {
  assert.equal(percentile([1,2,3,4,5], 0.5), 3);
  assert.equal(percentile([0,10], 0.85), 8.5);
  assert.equal(levelFor(999, ctx.thresholds), 'verde');
  assert.equal(levelFor(1000, ctx.thresholds), 'ambar');
  assert.equal(levelFor(3000, ctx.thresholds), 'rojo');
});
test('aviso: agrupa franjas rojas consecutivas, con su texto exacto', () => {
  const mk = (hora, nivel, ll, sa, px) => ({ inicio:'', hora, nivel, llegadas:ll, salidas:sa, pasajeros:px, presion:0 });
  const slots = [mk('10:00','ambar',5,5,1500), mk('11:00','rojo',20,10,4620), mk('12:00','rojo',18,12,4590), mk('13:00','ambar',4,4,1000)];
  slots.forEach((s,i) => s.inicio = new Date(s0 + (i)*H).toISOString());
  assert.equal(buildAviso(slots, s0, 'Europe/Madrid'),
    'Hoy 11–13 h: 38 llegadas y 22 salidas, ~9.200 pasajeros → acceso al aeropuerto, Ma-19 y Vía de Cintura muy cargados.');
});
test('aviso tranquilo', () => {
  const slots = [{ inicio:new Date(s0).toISOString(), hora:'10:00', nivel:'verde', llegadas:0, salidas:0, pasajeros:0, presion:0 }];
  assert.equal(buildAviso(slots, s0, 'Europe/Madrid'), 'Próximas 24 h sin oleadas importantes: tráfico normal hacia el aeropuerto.');
});
const flat = { source:'perfil de ejemplo', months: Object.fromEntries(Array.from({length:12},(_,i)=>[String(i+1), { weekdays: Array.from({length:7}, () => ({ arrivals:Array(24).fill(2), departures:Array(24).fill(2) })) }])) };
test('buildToday: 24 franjas consecutivas también en el cambio de hora, y fuente del perfil', () => {
  const t = buildToday({ nowMs: Date.parse('2026-10-24T22:17:00Z'), liveFlights: null, profile: flat, ctx });
  assert.equal(t.slots.length, 24); assert.equal(t.fuente, 'perfil de ejemplo');
  for (let i = 1; i < 24; i++) assert.equal(Date.parse(t.slots[i].inicio) - Date.parse(t.slots[i-1].inicio), H);
});
test('buildToday con vuelos en directo → "vuelos programados"', () => {
  assert.equal(buildToday({ nowMs: s0, liveFlights: [], profile: flat, ctx }).fuente, 'vuelos programados');
});
test('computeThresholds con un perfil plano → ambar == rojo y sin NaN', () => {
  const th = computeThresholds(flat, 2026, { seats, config });
  assert.ok(Number.isFinite(th.ambar)); assert.equal(th.ambar, th.rojo);
});
test('buildZonas: las zonas A comparten el nivel de la franja', () => {
  const zones = [{ id:'pmi', nombre:'Aeropuerto', tipo:'A', etiqueta:'estimación basada en vuelos', geometry:null }];
  const z = buildZonas({ horaMs: s0, profile: flat, zones, ctx: { ...ctx, thresholds:{ ambar:0, rojo:1e9 } } });
  assert.equal(z[0].nivel, 'ambar'); assert.equal(z[0].etiqueta, 'estimación basada en vuelos');
});

test('presión separada por sentido', () => {
  const sl = buildSlots([{ timeMs: s0 + 5*60e3, direction:'arr' }, { timeMs: s0 + 2.5*H, direction:'dep' }], s0, 1, ctx);
  assert.equal(sl[0].presionLlegadas, 153); assert.equal(sl[0].presionSalidas, 153); assert.equal(sl[0].presion, 306);
});
test('la suma por sentido difiere como mucho en 1 de la presión total', () => {
  const sl = buildSlots([{ timeMs: s0, direction:'arr', weight:0.3 }, { timeMs: s0 + 2.5*H, direction:'dep', weight:0.3 }], s0 - H, 3, ctx);
  for (const s of sl) assert.ok(Math.abs(s.presionLlegadas + s.presionSalidas - s.presion) <= 1);
});
test('buildAnual: 12 meses × 24 horas, sin NaN, incluido el cambio de hora', () => {
  const a = buildAnual(flat, 2026, { seats, config, thresholds: { ambar: 0, rojo: 1e9 } });
  assert.equal(a.meses.length, 12);
  for (const m of a.meses) { assert.equal(m.horas.length, 24); for (const c of m.horas) { assert.ok(Number.isFinite(c.presion)); assert.equal(c.nivel, 'ambar'); } }
  assert.equal(a.meses[2].horas[2].hora, '02:00');
});
