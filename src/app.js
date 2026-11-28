// Aplicación Express: API JSON + web estática + librerías servidas en local.
import express from 'express';
import { fileURLToPath } from 'node:url';
import { buildAnual, buildToday, buildZonas, localParts } from './model.js';
import { summarizeHistory } from './history.js';

const root = (rel) => fileURLToPath(new URL(`../${rel}`, import.meta.url));
const HORA_INVALIDA = 'Parámetro "hora" inválido: usa una fecha ISO 8601 con zona horaria, por ejemplo 2026-08-15T10:00:00Z';
// Año de 4 cifras y zona horaria explícita: evita fechas ambiguas o fuera del rango de Date.
const ISO_CON_ZONA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

export function createApp({ profile, seats, zones, history, config, thresholds, now = () => Date.now(), getLiveFlights = async () => null }) {
  const app = express();
  const ctx = { seats, config, thresholds };

  // Datos que no cambian mientras el servidor está en marcha: se calculan la primera vez que se piden.
  let historico = null;
  let anual = null;

  app.get('/api/historico', (_req, res) => {
    historico ??= { fuente: history.fuente, meses: history.meses, resumen: summarizeHistory(history.meses) };
    res.json(historico);
  });

  app.get('/api/anual', (_req, res) => {
    anual ??= { fuente: profile.source, ...buildAnual(profile, localParts(now(), config.timeZone).year, ctx) };
    res.json(anual);
  });

  app.get('/api/hoy', async (_req, res) => {
    let liveFlights = null;
    try {
      liveFlights = await getLiveFlights();
    } catch (err) {
      console.warn('Vuelos en directo no disponibles, uso el perfil:', err.message);
    }
    res.json(buildToday({ nowMs: now(), liveFlights, profile, ctx }));
  });

  app.get('/api/zonas', (req, res) => {
    const { hora } = req.query;
    const horaMs = typeof hora === 'string' && ISO_CON_ZONA.test(hora) ? Date.parse(hora) : NaN;
    if (Number.isNaN(horaMs)) return res.status(400).json({ error: HORA_INVALIDA });
    res.json(buildZonas({ horaMs, profile, zones, ctx }));
  });

  app.use('/vendor/leaflet', express.static(root('node_modules/leaflet/dist')));
  app.use('/vendor/chart.js', express.static(root('node_modules/chart.js/dist')));
  app.use('/vendor/leaflet.heat', express.static(root('node_modules/leaflet.heat/dist')));
  app.get('/data/mallorca.geojson', (_req, res) => res.sendFile(root('data/mallorca.geojson')));
  app.use(express.static(root('public')));
  return app;
}
