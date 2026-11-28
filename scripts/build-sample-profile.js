// Genera data/hourly-profile.json a partir de data/aena-monthly.json y data/daily-shape.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { buildSampleProfile } from '../src/sampleProfile.js';
import { config } from '../src/config.js';

const dataUrl = (name) => new URL(`../data/${name}`, import.meta.url);
const readJson = (name) => JSON.parse(readFileSync(dataUrl(name), 'utf8'));

const profile = buildSampleProfile(readJson('aena-monthly.json'), readJson('daily-shape.json'), config);
writeFileSync(dataUrl('hourly-profile.json'), JSON.stringify(profile, null, 2) + '\n');
console.log(`Perfil de ejemplo escrito con ${Object.keys(profile.months).length} meses.`);
