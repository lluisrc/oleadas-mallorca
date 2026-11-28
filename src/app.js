// Aplicación Express: API JSON + web estática + librerías servidas en local.
import express from 'express';
import { fileURLToPath } from 'node:url';
import { buildToday, buildZonas } from './model.js';

const root = (rel) => fileURLToPath(new URL(`../${rel}`, import.meta.url));
const HORA_INVALIDA = 'Parámetro "hora" inválido: usa una fecha ISO 8601';

export function createApp({ profile, seats, zones, config, thresholds, now = () => Date.now(), getLiveFlights = async () => null }) {
  const app = express();
  const ctx = { seats, config, thresholds };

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
    const horaMs = typeof hora === 'string' && hora !== '' ? Date.parse(hora) : NaN;
    if (Number.isNaN(horaMs)) return res.status(400).json({ error: HORA_INVALIDA });
    res.json(buildZonas({ horaMs, profile, zones, ctx }));
  });

  app.use('/vendor/leaflet', express.static(root('node_modules/leaflet/dist')));
  app.use('/vendor/chart.js', express.static(root('node_modules/chart.js/dist')));
  app.get('/data/mallorca.geojson', (_req, res) => res.sendFile(root('data/mallorca.geojson')));
  app.use(express.static(root('public')));
  return app;
}
