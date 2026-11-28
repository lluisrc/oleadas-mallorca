// Modelo de estimación: vuelos → pasajeros → presión en carretera.
// Todas las funciones son puras: reciben datos y devuelven datos.

const HOUR_MS = 3600e3;
const WEEKDAY_INDEX = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
const partsFormatters = new Map();

function partsFormatter(timeZone) {
  if (!partsFormatters.has(timeZone)) {
    partsFormatters.set(timeZone, new Intl.DateTimeFormat('en-GB', {
      timeZone, year: 'numeric', month: 'numeric', day: 'numeric',
      weekday: 'short', hour: '2-digit', hourCycle: 'h23',
    }));
  }
  return partsFormatters.get(timeZone);
}

/** Fecha y hora local de un instante: { year, month, day, weekday (0=lunes), hour, label 'HH:00' }. */
export function localParts(ms, timeZone) {
  const p = Object.fromEntries(partsFormatter(timeZone).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const hour = Number(p.hour);
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    weekday: WEEKDAY_INDEX[p.weekday],
    hour,
    label: `${String(hour).padStart(2, '0')}:00`,
  };
}

/** Plazas de un tipo de avión (código ICAO); si no se conoce, las plazas por defecto. */
export function seatsFor(aircraft, seatsTable, defaultSeats) {
  const code = typeof aircraft === 'string' ? aircraft.trim().toUpperCase() : '';
  return Object.hasOwn(seatsTable, code) ? seatsTable[code] : defaultSeats;
}

/** Pasajeros estimados de un vuelo (o de `weight` vuelos medios del perfil). */
export function passengers(flight, ctx) {
  const { seats, config } = ctx;
  return (flight.weight ?? 1) * seatsFor(flight.aircraft, seats, config.defaultSeats) * config.loadFactor;
}

/**
 * Convierte el perfil horario en vuelos sintéticos entre fromMs y toMs.
 * Madrid solo tiene desfases de horas enteras, así que las horas UTC coinciden con las locales.
 */
export function profileToFlights(profile, fromMs, toMs, timeZone) {
  const flights = [];
  for (let start = Math.floor(fromMs / HOUR_MS) * HOUR_MS; start < toMs; start += HOUR_MS) {
    const { month, weekday, hour } = localParts(start, timeZone);
    const day = profile.months[String(month)]?.weekdays[weekday];
    if (!day) continue;
    const timeMs = start + HOUR_MS / 2;
    flights.push({ timeMs, direction: 'arr', weight: day.arrivals[hour] });
    flights.push({ timeMs, direction: 'dep', weight: day.departures[hour] });
  }
  return flights;
}
