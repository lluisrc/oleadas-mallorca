// Construye un perfil horario sintético ("perfil de ejemplo") a partir de los
// pasajeros mensuales de AENA y una forma diaria típica de llegadas y salidas.

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

export function buildSampleProfile(aenaMonthly, shape, config) {
  const meanFactor = sum(shape.weekdayFactors) / shape.weekdayFactors.length;
  const factors = shape.weekdayFactors.map((f) => f / meanFactor);
  const arrTotal = sum(shape.arrivals);
  const depTotal = sum(shape.departures);
  const paxPerFlight = config.defaultSeats * config.loadFactor;

  const months = {};
  for (const { year, month, pasajeros } of aenaMonthly) {
    const flightsPerDay = pasajeros / daysInMonth(year, month) / paxPerFlight;
    const half = flightsPerDay / 2;
    months[String(month)] = {
      weekdays: factors.map((f) => ({
        arrivals: shape.arrivals.map((w) => (half * f * w) / arrTotal),
        departures: shape.departures.map((w) => (half * f * w) / depTotal),
      })),
    };
  }
  return { source: 'perfil de ejemplo', months };
}
