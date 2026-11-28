// Resumen del histórico mensual de pasajeros de AENA para PMI.

const pct1 = (actual, referencia) => Math.round((actual / referencia - 1) * 1000) / 10;
const sum = (meses) => meses.reduce((s, m) => s + m.pasajeros, 0);
const ymd = ({ year, month }) => ({ year, month });

/** Cifras destacadas: récord, caída de la pandemia, últimos 12 meses frente a referencia y totales por año. */
export function summarizeHistory(meses, referenciaYear = 2019) {
  const record = meses.reduce((best, m) => (m.pasajeros > best.pasajeros ? m : best));
  const of = (year, month) => meses.find((m) => m.year === year && m.month === month);

  let caidaPandemia = null;
  for (const m of meses.filter((x) => x.year === referenciaYear + 1)) {
    const ref = of(referenciaYear, m.month);
    if (!ref) continue;
    const pct = pct1(m.pasajeros, ref.pasajeros);
    if (!caidaPandemia || pct < caidaPandemia.pct) caidaPandemia = { year: m.year, month: m.month, pct };
  }

  const ultimos12 = meses.slice(-12);
  const referencia = meses.filter((m) => m.year === referenciaYear);

  const years = [...new Set(meses.map((m) => m.year))];
  const totalesAnuales = years.map((year) => {
    const delAno = meses.filter((m) => m.year === year);
    return { year, pasajeros: sum(delAno), completo: delAno.length === 12 };
  });

  return {
    record: { year: record.year, month: record.month, pasajeros: record.pasajeros },
    caidaPandemia,
    ultimos12VsReferencia: {
      pct: pct1(sum(ultimos12), sum(referencia)),
      desde: ymd(ultimos12[0]),
      hasta: ymd(ultimos12.at(-1)),
      referenciaYear,
    },
    totalesAnuales,
  };
}

/** El dato más reciente de cada mes del calendario, en el formato de buildSampleProfile. */
export function latestPerMonth(meses) {
  const porMes = new Map();
  for (const m of meses) {
    const prev = porMes.get(m.month);
    if (!prev || m.year > prev.year) porMes.set(m.month, m);
  }
  return [...porMes.values()]
    .sort((a, b) => a.month - b.month)
    .map(({ year, month, pasajeros }) => ({ year, month, pasajeros }));
}
