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

const floorHour = (ms) => Math.floor(ms / HOUR_MS) * HOUR_MS;

/** Acumula, sin redondear, llegadas/salidas/pasajeros por hora programada y presión por hora desplazada. */
function accumulate(flights, startMs, count, ctx) {
  const { config } = ctx;
  const acc = Array.from({ length: count }, () => ({
    llegadas: 0, salidas: 0, pasajeros: 0, presion: 0, presionLlegadas: 0, presionSalidas: 0,
  }));
  const slotOf = (ms) => Math.floor((ms - startMs) / HOUR_MS);
  for (const f of flights) {
    const isArr = f.direction === 'arr';
    const pax = passengers(f, ctx);
    const scheduled = acc[slotOf(f.timeMs)];
    if (scheduled) {
      scheduled[isArr ? 'llegadas' : 'salidas'] += f.weight ?? 1;
      scheduled.pasajeros += pax;
    }
    const shiftMin = isArr ? config.arrivalShiftMin : config.departureShiftMin;
    const road = acc[slotOf(f.timeMs + shiftMin * 60e3)];
    if (road) {
      road.presion += pax;
      road[isArr ? 'presionLlegadas' : 'presionSalidas'] += pax;
    }
  }
  return acc;
}

/** Interpolación lineal sobre los valores ordenados, en i = p·(n−1). */
export function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  const i = p * (sorted.length - 1);
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

export function levelFor(presion, thresholds) {
  if (presion < thresholds.ambar) return 'verde';
  if (presion < thresholds.rojo) return 'ambar';
  return 'rojo';
}

/** Franjas de 1 h desde startMs. Sin ctx.thresholds el nivel es 'verde'. */
export function buildSlots(flights, startMs, count, ctx) {
  return accumulate(flights, startMs, count, ctx).map((a, i) => {
    const inicioMs = startMs + i * HOUR_MS;
    return {
      inicio: new Date(inicioMs).toISOString(),
      hora: localParts(inicioMs, ctx.config.timeZone).label,
      llegadas: Math.round(a.llegadas),
      salidas: Math.round(a.salidas),
      pasajeros: Math.round(a.pasajeros),
      presion: Math.round(a.presion),
      presionLlegadas: Math.round(a.presionLlegadas),
      presionSalidas: Math.round(a.presionSalidas),
      nivel: ctx.thresholds ? levelFor(a.presion, ctx.thresholds) : 'verde',
    };
  });
}

/** Presión horaria (sin redondear) de todo un año del perfil: [{ startMs, presion }]. */
function yearSeries(profile, year, ctx) {
  const { config } = ctx;
  // El 1 de enero, Madrid siempre está en UTC+1.
  const startMs = Date.parse(`${year}-01-01T00:00:00+01:00`);
  const endMs = Date.parse(`${year + 1}-01-01T00:00:00+01:00`);
  const flights = profileToFlights(profile, startMs - 3 * HOUR_MS, endMs + 3 * HOUR_MS, config.timeZone);
  return accumulate(flights, startMs, (endMs - startMs) / HOUR_MS, ctx)
    .map((a, i) => ({ startMs: startMs + i * HOUR_MS, presion: a.presion }));
}

/** Umbrales ámbar/rojo: percentiles de la presión horaria de todo un año del perfil. */
export function computeThresholds(profile, year, ctx) {
  const { config } = ctx;
  const presiones = yearSeries(profile, year, ctx).map((x) => x.presion);
  return {
    ambar: percentile(presiones, config.thresholds.ambar),
    rojo: percentile(presiones, config.thresholds.rojo),
  };
}

const AVISO_TRANQUILO = 'Próximas 24 h sin oleadas importantes: tráfico normal hacia el aeropuerto.';
const sameLocalDay = (a, b) => a.year === b.year && a.month === b.month && a.day === b.day;

/** Aviso en texto a partir del primer grupo de franjas rojas (o, si no hay, ámbar). */
export function buildAviso(slots, nowMs, timeZone) {
  let first = slots.findIndex((s) => s.nivel === 'rojo');
  if (first === -1) first = slots.findIndex((s) => s.nivel === 'ambar');
  if (first === -1) return AVISO_TRANQUILO;

  const nivel = slots[first].nivel;
  let last = first;
  while (last + 1 < slots.length && slots[last + 1].nivel === nivel) last++;
  const group = slots.slice(first, last + 1);
  const total = (key) => group.reduce((s, x) => s + x[key], 0);

  const startParts = localParts(Date.parse(slots[first].inicio), timeZone);
  const endHour = (localParts(Date.parse(slots[last].inicio), timeZone).hour + 1) % 24;
  const dia = sameLocalDay(startParts, localParts(nowMs, timeZone)) ? 'Hoy' : 'Mañana';
  const pax = (Math.round(total('pasajeros') / 100) * 100).toLocaleString('es-ES', { useGrouping: 'always' });
  const carga = nivel === 'rojo' ? 'muy cargados' : 'cargados';
  return `${dia} ${startParts.hour}–${endHour} h: ${total('llegadas')} llegadas y ${total('salidas')} salidas, ` +
    `~${pax} pasajeros → acceso al aeropuerto, Ma-19 y Vía de Cintura ${carga}.`;
}

/** Respuesta de /api/hoy: 24 franjas desde la hora actual, aviso y fuente de los datos. */
export function buildToday({ nowMs, liveFlights, profile, ctx }) {
  const { config } = ctx;
  const startMs = floorHour(nowMs);
  const flights = liveFlights ?? profileToFlights(profile, startMs - 3 * HOUR_MS, startMs + 27 * HOUR_MS, config.timeZone);
  const slots = buildSlots(flights, startMs, config.slotCount, ctx);
  return {
    generado: new Date(nowMs).toISOString(),
    fuente: liveFlights ? 'vuelos programados' : profile.source,
    slots,
    aviso: buildAviso(slots, nowMs, config.timeZone),
  };
}

/** Respuesta de /api/zonas: cada zona con el nivel de la franja que contiene horaMs. */
export function buildZonas({ horaMs, profile, zones, ctx }) {
  const startMs = floorHour(horaMs);
  const flights = profileToFlights(profile, startMs - 3 * HOUR_MS, startMs + 4 * HOUR_MS, ctx.config.timeZone);
  const [slot] = buildSlots(flights, startMs, 1, ctx);
  return zones.map((z) => ({ ...z, nivel: slot.nivel }));
}

/** Media de la presión por mes y hora local de un año del perfil (para el mapa de calor). */
export function buildAnual(profile, year, ctx) {
  const { config, thresholds } = ctx;
  const sums = Array.from({ length: 12 }, () => Array.from({ length: 24 }, () => ({ total: 0, n: 0 })));
  for (const { startMs, presion } of yearSeries(profile, year, ctx)) {
    const { month, hour } = localParts(startMs, config.timeZone);
    const cell = sums[month - 1][hour];
    cell.total += presion;
    cell.n += 1;
  }
  return {
    meses: sums.map((horas, i) => ({
      month: i + 1,
      horas: horas.map(({ total, n }, hour) => {
        const media = n ? total / n : 0;
        return {
          hora: `${String(hour).padStart(2, '0')}:00`,
          presion: Math.round(media),
          nivel: levelFor(media, thresholds),
        };
      }),
    })),
  };
}
