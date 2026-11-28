# Oleadas turísticas en Mallorca — Diseño

Fecha: 2026-11-28 · Proyecto para el hackathon GDG Mallorca (reto: movilidad en Mallorca)

## 1. Intención y porqué

Los residentes de Mallorca sufren atascos que en gran parte se deben a la llegada y salida masiva de turistas por el aeropuerto de Palma (PMI): taxis, coches de alquiler, transfers y autobuses. Los vuelos se concentran en ciertas horas y en ciertas épocas del año, así que **los picos de tráfico se pueden anticipar mirando los vuelos**.

La aplicación sirve para que **un residente** vea de un vistazo:

- **Hoy y próximas horas**: cuándo llegan y salen las oleadas de turistas y qué zonas estarán cargadas, para decidir cuándo coger el coche o qué vía evitar.
- **A lo largo del año**: en qué semanas y en qué horas se concentra la presión turística.

Cada aviso explica su porqué (vuelos → pasajeros → carretera), para que el residente se fíe de él y no sea una caja negra.

## 2. Objetivos, no objetivos y anti-objetivos

**Objetivos**

- Vista **Hoy**: franjas de 1 h para las próximas 24 h con vuelos, pasajeros estimados y nivel de presión (verde / ámbar / rojo) en el núcleo PMI–Palma, más un aviso en texto.
- Vista **Año**: mapa de calor mes × hora (12 × 24) con la presión típica.
- Mapa con las **zonas**:
  - **Núcleo validado (A)**: acceso al aeropuerto, Ma-19 y Ma-20 (Vía de Cintura) en Palma.
  - **Capa aproximada (B)**: zonas turísticas de la isla, siempre marcadas como "estimación".
- Contar **llegadas y salidas**: las dos cargan las carreteras hacia y desde el aeropuerto, con desfases distintos.
- **Proyecto sencillo**: un único proceso Node que se arranca con `npm start`.

**No objetivos** (fuera de esta versión)

- Cuentas de usuario, notificaciones push o app móvil.
- Entrenar modelos de machine learning: el modelo es aritmético y explicable.
- Docker, bases de datos de servidor, colas o despliegue en la nube obligatorio.
- Datos de tráfico en tiempo real de carreteras, puertos o cruceros.

**Anti-objetivos** (aunque funcionara, sería un fracaso si…)

- …presentara estimaciones como si fueran medidas reales.
- …la demo dependiera de que una API externa responda: tiene que funcionar sin conexión y sin claves.
- …expusiera claves de API en el navegador.
- …usara Flightradar24 extrayendo datos de su web: sus condiciones no lo permiten.

## 3. Restricciones

- Solo fuentes de datos **gratuitas** y respetando sus condiciones de uso.
- **Node.js 22 o superior**, sin dependencias nativas que compilar. El equipo usa Windows.
- Cupo gratuito de AeroDataBox: unos cientos de "unidades" al mes, según fuentes secundarias. Hay que confirmarlo en su página de precios. Hay que cachear y limitar las llamadas.
- OpenSky: uso no comercial y educativo. Los endpoints de vuelos por aeropuerto exigen intervalos de 2 días como máximo y datos de días pasados. Requiere una cuenta registrada (gratuita).

## 4. Enfoques considerados

| Enfoque | Ventaja | Inconveniente |
|---|---|---|
| **1. Un servidor Node (Express) que sirve una web estática y una API JSON** *(elegido)* | Un solo proceso; la clave de la API se queda en el servidor; el "hoy" se refresca solo | Hay que tener un proceso en marcha |
| 2. Web 100 % estática con datos precalculados | Lo más simple de alojar | El "hoy" se queda congelado o la clave queda expuesta en el navegador |
| 3. Next.js u otro framework completo | Estructura "pro" | Pesado para lo que se necesita |

El usuario eligió el **enfoque 1**. El motivo: es el más simple que permite datos del día sin exponer claves.

## 5. Decisiones tomadas en la conversación

- Usuario objetivo: **residente**, que se informa para decidir sus desplazamientos.
- Zonas: **A como núcleo validado y B como capa aproximada**.
- Tecnología: **Node con una web sencilla**, sin infraestructura grande.
- Aviso del día generado con **plantilla de texto**. Gemini queda como mejora opcional posterior.

## 6. Diseño

### 6.1 Fuentes de datos

| Dato | Fuente | Uso | Cómo entra |
|---|---|---|---|
| Pasajeros mensuales de PMI (2024–2026) | Notas de prensa mensuales de AENA (PDF en aena.es) | Escala de cada mes y calibrado de la ocupación | Transcrito a mano en `data/aena-monthly.json` |
| Perfil horario de vuelos (hora × día de semana × mes) | OpenSky `/flights/arrival` y `/flights/departure` para LEPA | Forma del día típico por temporada | Script `scripts/fetch-history.js` → `data/hourly-profile.json` |
| Vuelos de hoy y mañana (programados) | AeroDataBox (FIDS de LEPA, vía RapidAPI o API.Market) | Vista Hoy con vuelos reales | El servidor lo consulta y cachea en `cache/` |
| Plazas por tipo de avión | Tabla estática (A320≈180, A321≈220, B738≈189, A319≈150, B752≈230, E195≈120, ATR72≈70; por defecto 180) | Vuelos → pasajeros | `data/aircraft-seats.json` |
| Zonas turísticas y su peso | Plazas turísticas por municipio (Govern/IBESTAT) + tiempo de traslado aproximado desde PMI | Reparto de la capa B | `data/zones.json` (a mano, unas 8 zonas) |
| Aforos de carretera (opcional) | Consell de Mallorca (estaciones de aforo; no se ha confirmado un dataset abierto) | Contrastar la forma del perfil del núcleo A | `data/road-reference.json` si se consigue; si no, se omite y se indica en la web |

**Datos de ejemplo incluidos.** El repositorio trae un `data/hourly-profile.json` ya generado. Así la app funciona sin cuenta de OpenSky, y `fetch-history.js` solo hace falta para regenerarlo.

**Muestreo de OpenSky.** Para no saturar la API, se descargan una o dos semanas por mes de los últimos 12 meses. Los intervalos van en trozos de un día o menos, con una pausa entre peticiones.

### 6.2 Modelo de estimación (`src/model.js`, funciones puras)

1. **Pasajeros por vuelo** = plazas(tipo de avión) × ocupación(mes).
   - La ocupación por defecto es 0,85.
   - Se calibra por mes para que la suma del perfil coincida con el total de AENA de ese mes.
2. **Presión en el núcleo A por hora `h`**:
   - Llegadas: los pasajeros salen a la carretera unos **45 min** después del aterrizaje, por las maletas.
   - Salidas: llegan al aeropuerto unas **2 h** antes del despegue.
   - `presión(h)` = pasajeros de llegada desplazados + pasajeros de salida desplazados, en franjas de 1 h.
   - Los desfases se definen en `src/config.js`.
3. **Nivel**: se compara la presión con los percentiles de todas las franjas horarias del año (perfil histórico).
   - Verde: por debajo de p50.
   - Ámbar: entre p50 y p85.
   - Rojo: por encima de p85.
4. **Capa B (zona `z`)**:
   - `presión_z(h)` = (pasajeros de llegada + pasajeros de salida) × peso_z, desplazados además por el tiempo de traslado de la zona (detalle en 7.1).
   - Se aplica la misma regla de niveles con sus propios percentiles.
   - Siempre lleva la etiqueta "estimación".
5. **Vista Año**: para cada mes y hora, el perfil medio del mes escalado por los pasajeros de AENA, y con el mismo cálculo de presión y nivel.
6. **Aviso en texto**: una plantilla a partir de la franja roja o ámbar más próxima. Ejemplo: "Mañana 10–12 h: 38 llegadas, ~6.500 pasajeros → Ma-19 y Vía de Cintura cargadas". Si no hay franjas cargadas, un mensaje tranquilo.

### 6.3 Servidor (`server.js`, Express)

- `GET /api/hoy`: franjas de las próximas 24 h, cada una con `{hora, llegadas, salidas, pasajeros, presion, nivel}`, más `aviso` y `fuente`.
  - `fuente` = `"vuelos programados"` si hay datos de AeroDataBox.
  - `fuente` = `"previsión por histórico"` si no los hay; entonces se usa el perfil del mes y del día de la semana.
- `GET /api/anual`: matriz de 12 × 24 con la presión y el nivel.
- `GET /api/zonas?hora=ISO`: nivel de cada zona (A y B) en esa hora, con la etiqueta `estimacion: true` en las zonas B.
- Sirve `public/` como estático.
- Refresco de AeroDataBox:
  - Cada 2 h entre las 06:00 y las 24:00 (hora de Madrid), con un temporizador dentro del propio proceso.
  - Al arrancar se usa la caché si tiene menos de 2 h.
  - Si la llamada falla o no hay clave, se pasa a la previsión por histórico sin romper nada.
- Configuración en `.env`: `AERODATABOX_KEY`, `OPENSKY_CLIENT_ID`, `OPENSKY_CLIENT_SECRET`, `PORT`. Se incluye `.env.example` y `.env` va en `.gitignore`.

### 6.4 Web (`public/`, HTML + JS sin framework)

- Dos pestañas, **Hoy** y **Año**, con interfaz en español.
- **Hoy**:
  - Arriba, el aviso en texto.
  - Debajo, un gráfico de barras (Chart.js) de presión por hora coloreado por nivel, con llegadas y salidas distinguidas.
  - Un mapa Leaflet (teselas de OpenStreetMap) con las zonas A y B coloreadas según la hora seleccionada. Las B, con borde discontinuo y la etiqueta "estimación".
  - Al tocar una hora del gráfico, el mapa se actualiza.
- **Año**: una rejilla CSS de 12 × 24 (mapa de calor) con un tooltip que muestra los pasajeros estimados.
- Pie de página con la fuente de los datos y la hora de la última actualización.
- Funciona en el móvil (diseño adaptable).

Boceto de la vista Hoy:

```
┌───────────────────────────────────────────────┐
│ [Hoy] [Año]                                   │
│ ⚠ 10–12 h: 38 llegadas, ~6.500 pax → Ma-19    │
│ ▁▂▃▆█▇▅▃▂▃▅▇█▆▃▂▁  (barras por hora, colores)  │
│ ┌─────────── mapa Mallorca ───────────┐       │
│ │  ● PMI/Ma-19 (rojo)  ◌ Calvià (ámbar)│       │
│ └─────────────────────────────────────┘       │
│ Fuente: vuelos programados · act. 09:00       │
└───────────────────────────────────────────────┘
```

### 6.5 Estructura

```
server.js
src/config.js            desfases, ocupación, umbrales
src/model.js             cálculo (puro, testeado)
src/sources/aerodatabox.js
src/sources/opensky.js
scripts/fetch-history.js
data/*.json              datos estáticos y perfil de ejemplo
cache/                   respuestas de la API (ignorado por git)
public/index.html, app.js, styles.css
test/model.test.js       node:test
```

Dependencias: `express`, `dotenv`. Leaflet y Chart.js se cargan desde un CDN con versión fija.

### 6.6 Pruebas

- Pruebas unitarias con `node:test` de `model.js`:
  - pasajeros por vuelo;
  - desfases;
  - niveles por percentil;
  - reparto por zonas;
  - aviso en texto.
- Prueba de humo: `npm start` sin `.env` → `/api/hoy` responde con `fuente: "previsión por histórico"`.

## 7. Decisiones del diseñador (revisables)

- Archivos JSON en lugar de SQLite: el volumen de datos es pequeño y así se evitan dependencias nativas en Windows.
- Franjas de 1 h, desfases de 45 min (llegadas) y 2 h (salidas), ocupación por defecto de 0,85 y umbrales en p50 y p85.
- Unas 8 zonas en la capa B: Platja de Palma, Calvià (Magaluf/Santa Ponça), Alcúdia/Pollença, Muro/Can Picafort, Cala Millor/Son Servera, Cala d'Or/Santanyí, Sóller y Cala Ratjada/Capdepera.
- Interfaz solo en español en esta versión.

### 7.1 Decisiones tras la revisión

- **"Sin conexión"** significa que no depende de las APIs de vuelos.
  - Leaflet y Chart.js se instalan con npm y se sirven desde `public/vendor`, no desde un CDN.
  - El mapa siempre dibuja un contorno de la isla en GeoJSON (`data/mallorca.geojson`). Las teselas de OpenStreetMap son un añadido: si no cargan, el mapa sigue leyéndose.
- **El núcleo A no se llama "validado"** salvo que haya aforos.
  - En la web, A se rotula "estimación basada en vuelos". Pasa a "contrastado con aforos" solo si existe `data/road-reference.json`.
  - B se rotula "estimación aproximada".
- **Plazas en el histórico.** OpenSky no da el tipo de avión, así que en el histórico se usan 180 plazas por vuelo y la ocupación calibrada contra AENA absorbe la diferencia.
  - En la vista Hoy se usan los tipos reales cuando AeroDataBox los da.
  - Los percentiles se calculan sobre el histórico calibrado, así que las dos vistas quedan en la misma escala de pasajeros.
- **Cupo de AeroDataBox.**
  - Una llamada de 12 h cada 3 h entre las 06:00 y las 24:00, que son unas 6 o 7 llamadas al día y unas 200 al mes.
  - Las horas que no cubre la ventana de 12 h se completan con el histórico, y cada franja indica su `fuente`.
  - Si se agota el cupo, todo pasa a previsión por histórico.
- **La capa B cuenta llegadas y salidas.**
  - Las salidas cargan la zona `traslado_z + 2 h` antes del despegue.
  - Las llegadas la cargan `45 min + traslado_z` después del aterrizaje.
- **Perfil horario sin OpenSky.** Si no hay cuenta de OpenSky, se incluye un perfil de ejemplo construido con los totales de AENA y una forma diaria típica.
  - En la web lleva la etiqueta "perfil de ejemplo" hasta que se regenere con datos reales.

### 7.2 Decisiones del usuario tras la revisión

- **Datos:** se usa el **perfil de ejemplo** (sin cuentas de OpenSky ni de AeroDataBox por ahora). Hay que dejar preparados `fetch-history.js` y el cliente de AeroDataBox para activarlos más adelante con claves.
- **Orden de entrega:**
  1. Vista **Hoy** + núcleo **A**: modelo, `/api/hoy`, `/api/zonas` (solo A), gráfico, mapa y aviso.
  2. Vista **Año**.
  3. Capa **B**.
  4. Conexión a las APIs reales y aforos, si da tiempo.

## 8. Lo que queda en manos de quien lo construya

- El endpoint concreto de AeroDataBox y el cálculo exacto del cupo, según su documentación vigente.
- Los polígonos o puntos de las zonas y los pesos exactos por municipio.
- Los detalles visuales (colores, tipografía) dentro de lo descrito.
- Si se consiguen aforos reales del Consell, cómo mostrar la comparación.

---

## 9. Fase 2 — Histórico 2019–2026 y llegadas/salidas visibles (añadido 2026-11-28)

### 9.1 Intención

El usuario lo va a **presentar** y quiere algo **visual y atractivo**:

- ver cómo evoluciona la llegada de pasajeros a la isla con **histórico real** (2019–2026);
- que se vea que cuentan **tanto las salidas como las llegadas**: el turista que vuelve a casa y el mallorquín que sale de viaje van hacia el aeropuerto unas 2 h antes del vuelo.

El modelo ya cuenta ambas (sección 6.2); lo que falta es que se **vea**.

### 9.2 Enfoques considerados

| Enfoque | Ventaja | Inconveniente |
|---|---|---|
| **1. Pestaña "Año" en la app actual** *(elegido por el usuario)* | Reutiliza el servidor y Chart.js; la app sigue viva en la demo | — |
| 2. Página aparte tipo "historia" con scroll | Muy vistosa | Más trabajo y duplica la app |
| 3. Diapositivas con gráficas exportadas | Rápido | Sin app viva en la demo |

### 9.3 Datos

- `data/aena-history.json` contiene `{ fuente, meses: [{ year, month, pasajeros, estado: 'definitivo'|'provisional' }] }`, de 2019-01 a 2026-10 (94 meses).
  - Fuente: AENA, informes mensuales de estadísticas (XLS), fila PALMA DE MALLORCA.
  - 2019–2025 son datos definitivos y cuadran con los informes anuales de AENA. Enero–octubre de 2026 son provisionales.
- Decisión del diseñador: `aena-monthly.json`, la base del perfil de ejemplo, pasa a generarse desde el histórico. Se toma el dato más reciente de cada mes, para que haya una sola fuente.

### 9.4 Vista Hoy: llegadas y salidas separadas

- Cada franja añade `presionSalidas` (gente que va al aeropuerto a coger un vuelo) y `presionLlegadas` (gente que sale del aeropuerto tras aterrizar). La suma es `presion`.
- El gráfico pasa a barras **apiladas** con dos colores por sentido:
  - "Van al aeropuerto (salidas)";
  - "Salen del aeropuerto (llegadas)".
- El nivel (verde, ámbar o rojo) se muestra como una tira de color bajo cada barra.

### 9.5 Pestaña Año (de arriba abajo)

1. **Evolución 2019–2026**:
   - Un gráfico de área con los 94 meses. El tramo provisional de 2026 va en línea discontinua.
   - Encima, tres datos en frases cortas, calculados por el servidor:
     - récord mensual (agosto de 2026: 4,81 M);
     - caída de la pandemia (abril de 2020 frente a abril de 2019: −99,6 %);
     - últimos 12 meses frente a 2019.
2. **Temporadas comparadas**:
   - Una línea por año, de enero a diciembre.
   - 2020 y 2021 van en gris atenuado, porque fueron los años de la pandemia.
   - El año en curso va resaltado.
3. **Mapa de calor mes × hora**:
   - La presión media en carretera (llegadas + salidas desplazadas) por mes y hora local, calculada con el perfil.
   - Escala de color secuencial y el nivel en el tooltip.
   - Rótulo: "perfil horario de ejemplo".

### 9.6 API

- `GET /api/historico` devuelve `{ fuente, meses, resumen: { record, caidaPandemia, ultimos12VsReferencia, totalesAnuales: [{ year, pasajeros, completo }] } }`.
- `GET /api/anual` devuelve `{ fuente, meses: [{ month, horas: [{ hora, presion, nivel }] ×24 }] }`. Es la media de cada mes y hora local de un año de referencia del perfil.

### 9.7 No objetivos de esta fase

- Histórico hora a hora real (requiere OpenSky).
- Separar turistas de residentes (AENA no lo da).
- La capa B.
