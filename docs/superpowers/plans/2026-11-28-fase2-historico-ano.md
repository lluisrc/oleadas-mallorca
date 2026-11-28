# Fase 2 — Histórico 2019–2026, llegadas/salidas y pestaña Año: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Añadir el histórico oficial de AENA (2019-01 a 2026-10), separar llegadas y salidas en la vista Hoy y crear la pestaña Año con tres gráficas para la presentación.

**Architecture:**
- Un módulo puro nuevo, `src/history.js`, resume el histórico.
- `src/model.js` gana dos cosas: presión separada por sentido y `buildAnual`, la media mes × hora de un año del perfil.
- `src/app.js` expone `/api/historico` y `/api/anual`, que se calculan una sola vez.
- La web añade la pestaña Año y cambia el gráfico de Hoy a barras apiladas.

**Tech Stack:** el mismo de la fase 1: Node 22 ESM, Express 4.22, `node:test`, Chart.js 4.4.7 y Leaflet 1.9.4, servidos en local.

**Spec:** `docs/superpowers/specs/2026-11-28-oleadas-turistas-mallorca-design.md`, sección 9 (más las restricciones globales de las secciones 2 y 3).

## Global Constraints

- Todo lo de la fase 1 sigue vigente:
  - un solo proceso, sin claves;
  - funciona sin conexión para los datos (Chart.js en local);
  - zona horaria `Europe/Madrid`;
  - interfaz en español;
  - colores de nivel verde `#2e9e5b`, ámbar `#e0a100` y rojo `#d64541`.
- Fuente del histórico: "AENA, informes mensuales de estadísticas (XLS)". 2019–2025 son `definitivo` y 2026 es `provisional`. La web debe distinguir el tramo provisional.
- El mapa de calor se rotula "perfil horario de ejemplo", porque el perfil es sintético.
- Textos de los sentidos:
  - "Van al aeropuerto (salidas)": `presionSalidas`;
  - "Salen del aeropuerto (llegadas)": `presionLlegadas`.

## Review Focus

1. **Año incompleto (2026: 10 meses).** `totalesAnuales` lo marca como `completo: false` y la gráfica de temporadas no inventa noviembre ni diciembre.
2. **`presionLlegadas + presionSalidas` y `presion`.** Las tres se redondean por separado, así que la suma puede diferir en ±1 de `presion`. Se acepta, y el test lo fija.
3. **Horas que no existen o se repiten por el cambio de hora** en el mapa de calor (02:00 de finales de marzo y de octubre). Ninguna celda puede ser `NaN`, y las 24 horas de los 12 meses deben tener valor.
4. **Pestañas.** Cambiar a Año y volver a Hoy no debe duplicar gráficos (Chart.js lanza "Canvas is already in use") ni romper el mapa (Leaflet necesita `invalidateSize` si estaba oculto).
5. **Móvil (375 px).** Las tres gráficas de Año caben sin scroll horizontal. El mapa de calor puede desplazarse en horizontal dentro de su caja, nunca la página entera.

---

### Task 1: Histórico de AENA y resumen

**Files:**
- Create: `data/aena-history.json`, `src/history.js`
- Modify: `scripts/build-sample-profile.js`
- Delete: `data/aena-monthly.json`
- Regenerate: `data/hourly-profile.json`
- Test: `test/history.test.js`

**Interfaces:**
- Produces:
  - `History = { fuente: string, meses: [{ year, month, pasajeros, estado: 'definitivo'|'provisional' }] }`, ordenados cronológicamente.
  - `summarizeHistory(meses, referenciaYear = 2019) -> { record: {year, month, pasajeros}, caidaPandemia: {year, month, pct}, ultimos12VsReferencia: {pct, desde:{year,month}, hasta:{year,month}, referenciaYear}, totalesAnuales: [{year, pasajeros, completo}] }`
    - `caidaPandemia`: el mes de `referenciaYear + 1` con la variación más negativa frente al mismo mes de `referenciaYear`.
    - `pct` en tanto por cien, con 1 decimal.
  - `latestPerMonth(meses) -> [{year, month, pasajeros}]`: el dato más reciente de cada mes del calendario (12 elementos). Es el formato que espera `buildSampleProfile`.

- [ ] **Step 1: Crear `data/aena-history.json`** a partir de `scratchpad/pmi-monthly-2019-2025.json` (todos los meses `definitivo`) y `scratchpad/pmi-monthly-2026.json` (todos `provisional`). Se descartan los campos `fuente` y `calidad` de cada mes y se pone `fuente` una sola vez arriba.
- [ ] **Step 2: Escribir los tests que fallan**

```js
// test/history.test.js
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
```

- [ ] **Step 3: Ejecutar `npm test` y comprobar que falla** (falla porque no existe el módulo `src/history.js`)
- [ ] **Step 4: Implementar `src/history.js`.** Después, `scripts/build-sample-profile.js` lee `aena-history.json` y pasa `latestPerMonth(meses)` a `buildSampleProfile`. Borra `data/aena-monthly.json` y ejecuta `npm run build:profile`.
- [ ] **Step 5: Ejecutar `npm test` y comprobar que pasa**
- [ ] **Step 6: Commit**: `feat: histórico AENA 2019-2026 y resumen`

---

### Task 2: Modelo — presión por sentido y media mes × hora

**Files:**
- Modify: `src/model.js`
- Test: `test/model.slots.test.js` (añadir)

**Interfaces:**
- Produces:
  - `Slot` añade `presionLlegadas:int` y `presionSalidas:int`.
  - `buildAnual(profile, year, ctx) -> { meses: [{ month, horas: [{ hora:'HH:00', presion:int, nivel }] ×24 }] ×12 }`, con `ctx = { seats, config, thresholds }`.
  - `buildAnual` se calcula sobre la presión horaria de todo `year` (la misma serie que `computeThresholds`), agrupada por mes y hora local de inicio de franja. Cada celda es la media. El nivel se calcula con `levelFor(media, thresholds)`.

- [ ] **Step 1: Escribir los tests que fallan**

```js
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
```

(Usa los `flat`, `seats`, `ctx`, `s0` y `H` del archivo, e importa `buildAnual`.)

- [ ] **Step 2: Ejecutar `npm test` y comprobar que falla**
- [ ] **Step 3: Implementar.**
  - `accumulate` acumula `presionLlegadas` y `presionSalidas` además de `presion`.
  - Se extrae `yearSeries(profile, year, ctx) -> [{ startMs, presion }]` y la usan tanto `computeThresholds` como `buildAnual`.
- [ ] **Step 4: Ejecutar `npm test` y comprobar que pasa**
- [ ] **Step 5: Commit**: `feat: presión por sentido y media mes por hora`

---

### Task 3: API `/api/historico` y `/api/anual`

**Files:**
- Modify: `src/app.js`, `server.js`
- Test: `test/app.test.js` (añadir)

**Interfaces:**
- Consumes: `summarizeHistory` (Task 1) y `buildAnual` (Task 2).
- Produces:
  - `createApp({ …, history })`, que añade el parámetro `history: History`.
  - `GET /api/historico` → `{ fuente, meses, resumen }`.
  - `GET /api/anual` → `{ fuente: profile.source, ...buildAnual(profile, añoLocal(now()), ctx) }`.
  - Las dos respuestas se calculan una sola vez, la primera vez que se piden.

- [ ] **Step 1: Escribir los tests que fallan.** En el `before`, pasa `history: j('aena-history.json')`. Después:

```js
test('GET /api/historico', async () => {
  const b = await (await fetch(`${base}/api/historico`)).json();
  assert.equal(b.meses.length, 94); assert.equal(b.resumen.record.month, 8); assert.ok(b.fuente.includes('AENA'));
});
test('GET /api/anual', async () => {
  const b = await (await fetch(`${base}/api/anual`)).json();
  assert.equal(b.meses.length, 12); assert.equal(b.meses[0].horas.length, 24); assert.equal(b.fuente, 'perfil de ejemplo');
});
```

- [ ] **Step 2: Ejecutar `npm test` y comprobar que falla**
- [ ] **Step 3: Implementar.** `server.js` carga `aena-history.json` y se lo pasa a `createApp`.
- [ ] **Step 4: Ejecutar `npm test` y comprobar que pasa**
- [ ] **Step 5: Commit**: `feat: API de histórico y media anual`

---

### Task 4: Vista Hoy con barras apiladas por sentido

**Files:**
- Modify: `public/app.js`, `public/index.html`, `public/styles.css`

- **Datasets:** dos, apilados (`stacked: true` en x e y):
  - "Van al aeropuerto (salidas)": azul autopista `#1f4e9c`, abajo;
  - "Salen del aeropuerto (llegadas)": turquesa `#2a9d8f`, arriba.
- **Tira de nivel:** un plugin propio de Chart.js dibuja bajo el eje x una tira de 6 px por franja con el color del nivel.
- **Selección:** la barra seleccionada se marca con un borde de 2 px `#1b2430`.
- **Leyenda HTML:** dos entradas de sentido y tres de nivel ("Tira de color: tráfico normal / cargado / muy cargado").
- **Tooltip:** igual que en la fase 1, más una línea por cada sentido.
- **Texto de ayuda:** "Cuentan las dos direcciones: quien sale en avión va hacia el aeropuerto unas 2 h antes del vuelo, y quien aterriza sale unos 45 min después."

- [ ] **Step 1: Implementar**
- [ ] **Step 2: Comprobar en el navegador.** Las barras deben salir apiladas en dos colores, con la tira de nivel bajo cada una. Al hacer clic en una barra, el mapa se recolorea. La consola no debe mostrar errores.
- [ ] **Step 3: Commit**: `feat: barras apiladas de llegadas y salidas en Hoy`

---

### Task 5: Pestaña Año

**Files:**
- Modify: `public/index.html`, `public/app.js`, `public/styles.css`, `README.md`

- **Pestañas:** Hoy y Año, ambas activas, con `aria-selected`.
  - Al entrar por primera vez en Año se piden `/api/historico` y `/api/anual` y se crean sus gráficos una sola vez.
  - Al volver a Hoy se llama a `mapa.invalidateSize()`.
  - La pestaña activa se guarda en `location.hash` (`#ano`), para poder abrir Año directamente en la demo.
- **Bloque 1, "Cómo ha crecido el aeropuerto de Palma, 2019–2026":**
  - Tres frases arriba, calculadas con `resumen` y con cifras en formato es-ES y millones con 2 decimales:
    - "Récord: 4,81 millones de pasajeros en agosto de 2026."
    - "La pandemia: −99,6 % en abril de 2020 frente a abril de 2019."
    - "Últimos 12 meses: +16,0 % respecto a 2019."
  - Debajo, un gráfico de línea con área (relleno azul autopista translúcido) de los 94 meses:
    - eje y en millones;
    - etiquetas del eje x solo en enero de cada año;
    - el tramo provisional en discontinuo con `segment.borderDash` cuando el punto final es `provisional`;
    - una nota "2026: datos provisionales de AENA".
- **Bloque 2, "Cada verano empieza antes y acaba más tarde":** un gráfico de líneas de enero a diciembre con una serie por año.
  - 2020 y 2021 en gris `#b8c4cc` y con línea fina.
  - 2019 en gris oscuro discontinuo, como referencia.
  - 2022–2025 en tonos de azul crecientes.
  - 2026 en rojo `#d64541`, más gruesa, y sin puntos en noviembre ni diciembre.
- **Bloque 3, "Cuándo se carga la carretera: mes × hora":** una rejilla CSS de 12 filas (ene–dic) × 24 columnas.
  - Color secuencial interpolado de `#eef3f6` a `#1f4e9c` según `presion / máx`.
  - Atributo `title`: "agosto 10:00 · ~X pasajeros en la carretera · muy cargado".
  - Escala en el pie y el rótulo "perfil horario de ejemplo".
  - Desplazamiento horizontal dentro de su caja en el móvil.
- **Accesibilidad:** si el usuario pide menos movimiento (`prefers-reduced-motion`), sin animaciones.
- **README:** añadir una línea sobre la pestaña Año y la fuente de AENA.

- [ ] **Step 1: Implementar**
- [ ] **Step 2: Comprobar en el navegador**, en escritorio y a 375 px. Las tres gráficas deben verse y el tramo de 2026 debe ir en discontinuo. Hay que pasar de Hoy a Año y volver tres veces sin errores en consola, y con el mapa entero. Abrir `/#ano` debe llevar directamente a Año.
- [ ] **Step 3: Ejecutar `npm test`**, que debe pasar entero.
- [ ] **Step 4: Commit**: `feat: pestaña Año con histórico, temporadas y mapa de calor`
