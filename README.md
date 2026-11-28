# Oleadas Mallorca

Avisa a los residentes de Mallorca de cuándo llegan y salen las oleadas de turistas por el aeropuerto de Palma (PMI), y de qué vías se cargan por ello: el acceso al aeropuerto, la Ma-19 y la Vía de Cintura (Ma-20).

Para cada una de las próximas 24 horas, la app estima cuántos pasajeros estarán en la carretera:

- los que acaban de aterrizar (unos 45 minutos después de que el avión toque tierra);
- los que van a coger un vuelo (unas 2 horas antes del despegue).

Compara esa cifra con el resto del año y la clasifica como verde, ámbar o rojo.

> **Atención:** por ahora la app funciona con un **perfil de ejemplo**. Es un perfil horario sintético, escalado con los pasajeros mensuales reales que publica AENA. Los vuelos hora a hora **no son datos reales**, y la web lo indica en el pie de página.

## Uso

Necesitas Node.js 22 o superior.

```powershell
npm install
```

```powershell
npm start
```

Abre http://localhost:3000.

```powershell
npm test
```

Para regenerar `data/hourly-profile.json` después de cambiar `data/aena-monthly.json` o `data/daily-shape.json`:

```powershell
npm run build:profile
```

No hace falta ninguna clave. Las variables de `.env.example` quedan reservadas para conectar más adelante AeroDataBox y OpenSky.

## Estructura

| Ruta | Qué contiene |
|---|---|
| `server.js` | Arranque: carga los datos, calcula los umbrales y sirve la app |
| `src/model.js` | Cálculo: vuelos → pasajeros → presión → nivel y aviso |
| `src/app.js` | API (`/api/hoy`, `/api/zonas?hora=`) y archivos estáticos |
| `src/sampleProfile.js` | Construcción del perfil de ejemplo |
| `data/` | Pasajeros de AENA, plazas por avión, zonas y contorno de la isla |
| `public/` | La web (HTML, JS y CSS, sin framework) |

Diseño completo: `docs/superpowers/specs/2026-11-28-oleadas-turistas-mallorca-design.md`.
