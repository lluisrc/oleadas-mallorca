# Fase 1 — Vista Hoy + núcleo A: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Una app Node que, con un perfil de vuelos de ejemplo, muestra al residente las próximas 24 h de presión turística en el núcleo PMI–Palma (gráfico por hora, mapa y aviso en texto).

**Architecture:**
- Un único proceso Express sirve `public/` y dos endpoints JSON (`/api/hoy`, `/api/zonas`).
- Todo el cálculo vive en funciones puras de `src/model.js`, que parten de un perfil horario (`data/hourly-profile.json`). Ese perfil se genera con un script a partir de los pasajeros mensuales de AENA y de una forma diaria típica.
- Los vuelos en directo quedan como un *hook* (`getLiveFlights`) que en esta fase devuelve `null`.

**Tech Stack:**
- Node.js ≥ 22 con ESM.
- Express 4.21.2 y `node:test`.
- Leaflet 1.9.4 y Chart.js 4.4.7, instalados con npm y servidos en local.

**Spec:** `docs/superpowers/specs/2026-11-28-oleadas-turistas-mallorca-design.md`. Esta fase cubre el punto 1 del orden de entrega (7.2). Las vistas Año, la capa B y las APIs reales van en planes posteriores.

## Global Constraints

- Node.js 22 o superior, sin dependencias nativas. Las únicas dependencias de runtime son `express`, `dotenv`, `leaflet` y `chart.js`.
- Un solo proceso, que se arranca con `npm start`. Sin Docker ni base de datos.
- La app funciona sin internet para los datos de vuelos y sin `.env`. Leaflet y Chart.js se sirven en local, desde `/vendor`.
- Zona horaria de todos los cálculos y rótulos: `Europe/Madrid`.
- Parámetros (en `src/config.js`):
  - desfase de llegadas: +45 min;
  - desfase de salidas: −120 min;
  - ocupación: 0,85;
  - plazas por defecto: 180;
  - umbrales: ámbar en p50 y rojo en p85;
  - 24 franjas de 1 h.
- Interfaz en español.
- Etiquetas:
  - el núcleo A se rotula **"estimación basada en vuelos"**;
  - la fuente se muestra siempre;
  - con el perfil sintético, la fuente es **"perfil de ejemplo"**.
- Ninguna clave de API llega al navegador.

## Review Focus

1. **Cambio de hora** (29-03-2026, 25-10-2026). Se esperan 24 franjas consecutivas de 1 h sin errores. El rótulo puede repetir o saltar una hora, igual que el reloj.
2. **Ventana que cruza medianoche y fin de mes** (31-10 a las 23:00). Las franjas de noviembre deben usar el perfil de noviembre.
3. **Tipo de avión desconocido, vacío o en minúsculas.** Se usan 180 plazas y nunca sale `NaN`.
4. **Horas nocturnas con 0 vuelos y recuentos fraccionarios del perfil.** El nivel debe ser verde, sin `NaN`, con enteros en la salida y con el aviso tranquilo cuando nada supera el p50.
5. **`/api/zonas?hora=` ausente o mal formado.** Debe responder 400 con `{error}`. Una hora fuera de las próximas 24 h se calcula igualmente con el perfil.

---

### Task 1: Proyecto base, datos y perfil de ejemplo

**Files:**
- Create:
  - `package.json`, `.gitignore`, `.env.example`
  - `src/config.js`
  - `data/aircraft-seats.json`, `data/aena-monthly.json`, `data/daily-shape.json`, `data/zones.json`, `data/mallorca.geojson`
  - `src/sampleProfile.js`, `scripts/build-sample-profile.js`
  - `data/hourly-profile.json` (generado)
- Test: `test/sampleProfile.test.js`

**Interfaces:**
- Produces:
  - `config` (export nombrado de `src/config.js`):
    ```js
    {
      timeZone: 'Europe/Madrid',
      arrivalShiftMin: 45,
      departureShiftMin: -120,
      loadFactor: 0.85,
      defaultSeats: 180,
      thresholds: { ambar: 0.5, rojo: 0.85 },
      slotCount: 24,
    }
    ```
  - `buildSampleProfile(aenaMonthly, shape, config) -> Profile` (en `src/sampleProfile.js`).
  - Formatos de datos:
    - `Profile = { source: 'perfil de ejemplo', months: { '1'..'12': { weekdays: [ {arrivals:number[24], departures:number[24]} ×7 ] } } }`. El índice de `weekdays` va de 0 = lunes a 6 = domingo y los valores son vuelos medios (pueden ser fraccionarios).
    - `aena-monthly.json = [{ year, month, pasajeros }]`.
    - `daily-shape.json = { arrivals:number[24], departures:number[24], weekdayFactors:number[7] }`.
    - `zones.json = [{ id, nombre, tipo:'A', etiqueta, geometry: GeoJSON }]`.

- [ ] **Step 1: Inicializar el proyecto**

Ejecuta `git init`. En `package.json` pon:
- `"type": "module"`;
- `"engines": {"node": ">=22"}`;
- scripts: `"start": "node server.js"`, `"test": "node --test"`, `"build:profile": "node scripts/build-sample-profile.js"`.

Después ejecuta `npm install express@4.21.2 dotenv@16.4.7 leaflet@1.9.4 chart.js@4.4.7`.

`.gitignore` contiene `node_modules/`, `.env` y `cache/`. `.env.example` contiene `PORT=3000` y las claves futuras (`AERODATABOX_KEY=`, `OPENSKY_CLIENT_ID=`, `OPENSKY_CLIENT_SECRET=`) vacías.

- [ ] **Step 2: Crear los datos estáticos**

`data/aircraft-seats.json`:

```json
{"A319":150,"A320":180,"A20N":186,"A321":220,"A21N":220,"B737":149,"B738":189,"B38M":189,"B752":230,"E195":120,"AT72":70}
```

`data/daily-shape.json`:

```json
{"arrivals":[0.5,0.3,0.2,0.1,0.1,0.2,0.8,2,4,6,7,7,6.5,6,5.5,5.5,6,6.5,6.5,6,5.5,4.5,3,1.5],
 "departures":[0.5,0.2,0.1,0.1,0.3,1.5,5,7,7,6.5,6,6,6,6,6,6,6,6,5.5,5,4.5,3.5,2,1],
 "weekdayFactors":[0.95,0.9,0.95,1.0,1.05,1.1,1.05]}
```

`data/aena-monthly.json`: un registro por mes (los 12), con el dato más reciente de cada mes que publique AENA en sus notas de prensa (`https://www.aena.es/doc/detalleprensa/<id>-pmi-estadisticas-<mes>.pdf`). Valores ya confirmados de 2026:

| Mes | Pasajeros |
|---|---|
| Abril | 3089279 |
| Junio | 4297092 |
| Agosto | 4808295 |
| Septiembre | 4197396 |
| Octubre | 3562675 |

Los demás meses se transcriben de las notas de 2025 o 2026: `251212-…-noviembre`, `260212-…-enero`, `260312-…-febrero`, `260413-…-marzo` y `20260812-…-julio`. Mayo y diciembre se buscan en la sala de prensa de AENA. Si alguno no se encuentra, se usa el mismo mes de 2025 y se anota `"nota":"aproximado"`.

`data/zones.json`: tres zonas de tipo A (`pmi` "Aeropuerto y accesos", `ma19` "Ma-19 Palma–Aeropuerto–s'Arenal", `ma20` "Ma-20 Vía de Cintura"). Todas con `etiqueta: "estimación basada en vuelos"` y con una geometría aproximada: un punto o un polígono pequeño para PMI (39.5517, 2.7388) y líneas para las vías.

`data/mallorca.geojson`: un polígono simplificado del contorno de la isla (unos 20–40 vértices) para que el mapa se lea sin teselas.

- [ ] **Step 3: Escribir el test que falla**

```js
// test/sampleProfile.test.js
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
```

- [ ] **Step 4: Ejecutar `npm test` y comprobar que falla** (falla porque no se encuentra el módulo `src/sampleProfile.js`)

- [ ] **Step 5: Implementar `buildSampleProfile(aenaMonthly, shape, config)`**

Para cada mes que aparezca en `aenaMonthly`:

```
vuelosDia = pasajeros / díasDelMes(year, month) / (defaultSeats × loadFactor)
llegadas  = vuelosDia / 2
salidas   = vuelosDia / 2
```

Para cada día de la semana, `llegadas × factorNormalizado[wd] × shape.arrivals[h] / Σshape.arrivals` (y lo mismo con las salidas).

Después crea `src/config.js` y el script `scripts/build-sample-profile.js`, que lee los JSON y escribe `data/hourly-profile.json` con 2 espacios de indentación.

- [ ] **Step 6: Ejecutar `npm test` (debe pasar) y `npm run build:profile`** (debe aparecer `data/hourly-profile.json` con los 12 meses)

- [ ] **Step 7: Commit**: `git add -A && git commit -m "feat: proyecto base, datos y perfil de ejemplo"`

---

### Task 2: Modelo — tiempo local, pasajeros y vuelos del perfil

**Files:**
- Create: `src/model.js`
- Test: `test/model.time.test.js`

**Interfaces:**
- Consumes: `config` y `Profile` (Task 1).
- Produces (exports de `src/model.js`):
  - `Flight = { timeMs:number, direction:'arr'|'dep', aircraft?:string, weight?:number }`
  - `localParts(ms, timeZone) -> { year, month:1-12, day, weekday:0-6 (0=lunes), hour:0-23, label:'HH:00' }`
  - `seatsFor(aircraft, seatsTable, defaultSeats) -> number`
  - `passengers(flight, ctx) -> number`, con `ctx = { seats, config }` = `(weight ?? 1) × seatsFor × loadFactor`
  - `profileToFlights(profile, fromMs, toMs, timeZone) -> Flight[]`

- [ ] **Step 1: Escribir los tests que fallan**

```js
// test/model.time.test.js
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
```

- [ ] **Step 2: Ejecutar `npm test` y comprobar que falla** (falla porque `src/model.js` no existe)

- [ ] **Step 3: Implementar las cuatro funciones en `src/model.js`**

- `localParts`: usa `Intl.DateTimeFormat('en-GB', {timeZone, year, month, day, weekday:'short', hour:'2-digit', hourCycle:'h23'}).formatToParts`. El día de la semana se convierte con `{Mon:0,…,Sun:6}`.
- `seatsFor`: normaliza con `trim().toUpperCase()` y busca la clave exacta.
- `profileToFlights`: recorre horas UTC desde `floor(fromMs a la hora)` hasta `toMs` (Madrid solo tiene desfases de horas enteras, así que las horas UTC coinciden con las horas locales). Por cada hora toma `months[month].weekdays[weekday]`. Si el mes falta, no emite nada. Por cada sentido emite un `Flight` con `timeMs = inicio + 30 min` y `weight = valor`, también cuando el valor es 0. Dentro de cada hora va primero `arr` y después `dep`.

- [ ] **Step 4: Ejecutar `npm test` y comprobar que pasa**

- [ ] **Step 5: Commit**: `git commit -am "feat: modelo de tiempo local, plazas y vuelos del perfil"` (añade antes los archivos nuevos)

---

### Task 3: Modelo — franjas, umbrales, niveles, aviso y respuestas

**Files:**
- Modify: `src/model.js`
- Test: `test/model.slots.test.js`

**Interfaces:**
- Consumes: Task 2.
- Produces:
  - `Slot = { inicio:ISO, hora:'HH:00', llegadas:int, salidas:int, pasajeros:int, presion:int, nivel:'verde'|'ambar'|'rojo' }`
  - `buildSlots(flights, startMs, count, ctx) -> Slot[]`, con `ctx = { seats, config, thresholds? }`. Si no hay `thresholds`, el nivel vale `'verde'`.
  - `percentile(values:number[], p:number) -> number`: interpolación lineal en `i = p·(n−1)` sobre los valores ordenados.
  - `computeThresholds(profile, year, ctx) -> { ambar:number, rojo:number }`
  - `levelFor(presion, thresholds) -> nivel`
  - `buildAviso(slots, nowMs, timeZone) -> string`
  - `buildToday({ nowMs, liveFlights, profile, ctx }) -> { generado:ISO, fuente:string, slots:Slot[], aviso:string }`
  - `buildZonas({ horaMs, profile, zones, ctx }) -> [{ id, nombre, tipo, etiqueta, nivel, geometry }]`

**Reglas por franja `[s, s+1h)`:**
- `llegadas` y `salidas`: suma de `weight` (o 1) de los vuelos cuya **hora programada** cae en la franja, redondeada.
- `pasajeros`: suma de los pasajeros de esos vuelos, redondeada.
- `presion`: suma de los pasajeros de los vuelos cuya **hora desplazada** cae en la franja (`timeMs + arrivalShiftMin` en las llegadas y `timeMs + departureShiftMin` en las salidas), redondeada.
- `nivel`: se calcula a partir de la `presion` **sin redondear**:
  - verde si es menor que el umbral ámbar;
  - ámbar si es menor que el umbral rojo;
  - rojo en otro caso.
- `computeThresholds`: genera los vuelos del perfil de todo `year` (desde el 1 de enero a las 00:00 local hasta el 1 de enero siguiente, con 3 h de margen a cada lado), aplica `buildSlots` hora a hora y saca `percentile` de las presiones con `config.thresholds.ambar` y `config.thresholds.rojo`.
- `buildToday`:
  - `startMs` = `nowMs` redondeado a la hora hacia abajo;
  - `flights` = `liveFlights ?? profileToFlights(profile, startMs − 3h, startMs + 27h)`;
  - `fuente` = `'vuelos programados'` si hay `liveFlights`; si no, `profile.source`.
- `buildZonas`: calcula una sola franja (`buildSlots(…, floorHora(horaMs), 1, ctx)`) y devuelve cada zona con ese `nivel`.

**Texto exacto del aviso:**
- Se busca la primera franja roja. Si no hay ninguna, la primera ámbar. Desde esa franja se agrupan las siguientes **consecutivas** del mismo nivel.
- Formato: `"{Hoy|Mañana} {HH}–{HH+n} h: {Σllegadas} llegadas y {Σsalidas} salidas, ~{Σpasajeros redondeado a 100, formato es-ES} pasajeros → acceso al aeropuerto, Ma-19 y Vía de Cintura {muy cargados|cargados}."`
  - "Hoy" o "Mañana" se decide comparando la fecha local de la franja con la de `nowMs`.
  - "muy cargados" si el grupo es rojo y "cargados" si es ámbar.
  - La hora final va módulo 24.
- Si no hay franjas ámbar ni rojas: `"Próximas 24 h sin oleadas importantes: tráfico normal hacia el aeropuerto."`

- [ ] **Step 1: Escribir los tests que fallan**

```js
// test/model.slots.test.js
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { buildSlots, percentile, levelFor, buildAviso, buildToday, buildZonas, computeThresholds } from '../src/model.js';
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
```

- [ ] **Step 2: Ejecutar `npm test` y comprobar que falla** (faltan los exports)

- [ ] **Step 3: Implementar las funciones** siguiendo las reglas de arriba. El número se formatea con `Math.round(x/100)*100` y `toLocaleString('es-ES')`. Para que salga el punto de miles con 4 cifras, pasa `{ useGrouping: 'always' }`.

- [ ] **Step 4: Ejecutar `npm test` y comprobar que pasa**

- [ ] **Step 5: Commit**: `git commit -am "feat: franjas, niveles, aviso y respuestas del modelo"`

---

### Task 4: API Express

**Files:**
- Create: `src/app.js`, `server.js`
- Test: `test/app.test.js`

**Interfaces:**
- Consumes:
  - `buildToday`, `buildZonas` y `computeThresholds` (Task 3);
  - los datos de Task 1.
- Produces:
  - `createApp({ profile, seats, zones, config, thresholds, now = () => Date.now(), getLiveFlights = async () => null }) -> express.Application`
  - `GET /api/hoy` → resultado de `buildToday`.
  - `GET /api/zonas?hora=ISO` → resultado de `buildZonas`. Si `hora` falta o no se puede interpretar como fecha, responde 400 `{ error: 'Parámetro "hora" inválido: usa una fecha ISO 8601' }`.
  - `GET /vendor/leaflet/*` → `node_modules/leaflet/dist`.
  - `GET /vendor/chart.js/*` → `node_modules/chart.js/dist`.
  - `GET /data/mallorca.geojson` → el archivo de `data/`.
  - `GET /` → `public/index.html`.

- [ ] **Step 1: Escribir los tests que fallan**

```js
// test/app.test.js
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
for (const q of ['', '?hora=', '?hora=mañana']) test(`GET /api/zonas${q} → 400`, async () => {
  const r = await fetch(`${base}/api/zonas${q}`); assert.equal(r.status, 400); assert.ok((await r.json()).error);
});
test('librerías servidas en local', async () => {
  assert.equal((await fetch(`${base}/vendor/leaflet/leaflet.js`)).status, 200);
  assert.equal((await fetch(`${base}/vendor/chart.js/chart.umd.js`)).status, 200);
});
```

- [ ] **Step 2: Ejecutar `npm test` y comprobar que falla**

- [ ] **Step 3: Implementar `createApp` en `src/app.js`, y `server.js`**

- `/api/hoy` hace `await getLiveFlights()` y, si da error, sigue con `null`.
- `server.js`:
  - carga `dotenv/config` y los JSON;
  - calcula `thresholds = computeThresholds(profile, añoActual, { seats, config })`;
  - escucha en `process.env.PORT || 3000`;
  - muestra en consola `Oleadas: http://localhost:<puerto>`.

- [ ] **Step 4: Ejecutar `npm test` y comprobar que pasa.** Prueba de humo: sin `.env`, ejecuta `npm start` y después `curl http://localhost:3000/api/hoy`. Debe devolver un JSON con `"fuente":"perfil de ejemplo"`.

- [ ] **Step 5: Commit**: `git commit -am "feat: API Express /api/hoy y /api/zonas"`

---

### Task 5: Web — vista Hoy

**Files:**
- Create: `public/index.html`, `public/app.js`, `public/styles.css`, `README.md`

**Interfaces:**
- Consumes:
  - `GET /api/hoy`, `GET /api/zonas?hora=` y `/data/mallorca.geojson` (Task 4);
  - `/vendor/leaflet/leaflet.{js,css}` y `/vendor/chart.js/chart.umd.js`.

**Contenido (spec 6.4, solo la vista Hoy):**
- Cabecera con las pestañas **Hoy** y **Año**. La pestaña Año aparece desactivada con el rótulo "próximamente".
- El aviso en un recuadro destacado.
- Un gráfico de barras de presión por hora:
  - colores: verde `#2e9e5b`, ámbar `#e0a100`, rojo `#d64541`;
  - en el tooltip: llegadas, salidas y pasajeros.
- Un mapa Leaflet centrado en (39.6, 2.9) con zoom 9:
  - dibuja siempre `mallorca.geojson` y las zonas A con el color de su nivel;
  - las teselas de OpenStreetMap se cargan si hay conexión, con la atribución "© OpenStreetMap".
- La leyenda del mapa dice "Núcleo PMI–Palma · estimación basada en vuelos".
- Al hacer clic en una barra se consulta `/api/zonas?hora=<inicio>`, se recolorea el mapa y se resalta la barra.
- Por defecto, el mapa muestra la primera franja.
- Pie de página: `Fuente: {fuente} · actualizado {HH:MM}`. Debajo: "Datos de pasajeros: AENA. Perfil horario sintético." cuando `fuente === 'perfil de ejemplo'`.
- Si la API falla, se muestra un mensaje en lugar de dejar la página en blanco.
- Diseño adaptable: en pantallas de menos de 700 px, el gráfico va encima del mapa y los dos ocupan el 100 % del ancho.
- `README.md`: qué hace la app, `npm install`, `npm start`, `npm test`, `npm run build:profile`, y una advertencia de que con el perfil de ejemplo los datos no son reales.

- [ ] **Step 1: Implementar los tres archivos de `public/` y el README.**

- [ ] **Step 2: Comprobar en el navegador:**
  - Ejecuta `npm start` y abre `http://localhost:3000`.
  - Deben verse: el aviso, 24 barras de colores, el mapa con el contorno de la isla y las 3 zonas A, y el pie con "perfil de ejemplo".
  - Al hacer clic en una barra roja, las zonas cambian a rojo.
  - En ancho de móvil (375 px) no debe aparecer scroll horizontal.
  - La consola no debe mostrar errores.

- [ ] **Step 3: Ejecutar `npm test`** (todo en verde)

- [ ] **Step 4: Commit**: `git add -A && git commit -m "feat: web con vista Hoy y mapa del núcleo A"`
