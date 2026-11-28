// Punto de entrada: carga los datos, calcula los umbrales y arranca el servidor.
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { createApp } from './src/app.js';
import { config } from './src/config.js';
import { computeThresholds } from './src/model.js';

const readJson = (name) => JSON.parse(readFileSync(new URL(`./data/${name}`, import.meta.url), 'utf8'));

const profile = readJson('hourly-profile.json');
const seats = readJson('aircraft-seats.json');
const zones = readJson('zones.json');
const history = readJson('aena-history.json');
const thresholds = computeThresholds(profile, new Date().getFullYear(), { seats, config });

const port = Number(process.env.PORT) || 3000;
createApp({ profile, seats, zones, history, config, thresholds }).listen(port, () => {
  console.log(`Oleadas: http://localhost:${port}`);
});
