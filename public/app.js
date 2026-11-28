// Vista Hoy: aviso, gráfico de presión por hora y mapa del núcleo A.
(function () {
  'use strict';

  const COLORES = { verde: '#2e9e5b', ambar: '#e0a100', rojo: '#d64541' };
  const NIVEL_TEXTO = { verde: 'tráfico normal', ambar: 'cargado', rojo: 'muy cargado' };
  const sinMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt = new Intl.NumberFormat('es-ES', { useGrouping: 'always' });
  const horaLocal = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' });

  const $ = (id) => document.getElementById(id);
  let grafico = null;
  let capaZonas = null;
  let seleccion = 0;
  let mapa = null;
  let encuadrado = false;

  async function getJson(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} respondió ${res.status}`);
    return res.json();
  }

  function mostrarError(mensaje) {
    $('aviso').textContent = mensaje;
    $('aviso').parentElement.classList.add('error');
  }

  // ---------- Mapa ----------
  // Vista satélite (Esri World Imagery) con las carreteras y los nombres encima.
  const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
  function capasSatelite(m) {
    const satelite = L.tileLayer(`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, {
      maxZoom: 18, attribution: 'Imágenes © Esri, Maxar, Earthstar Geographics',
    }).addTo(m);
    L.tileLayer(`${ESRI}/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 18, opacity: 0.7 }).addTo(m);
    L.tileLayer(`${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 18 }).addTo(m);
    return satelite;
  }

  function crearMapa(contorno) {
    mapa = L.map('mapa', { scrollWheelZoom: false, attributionControl: true }).setView([39.6, 2.9], 9);
    // El contorno simplificado de la isla solo hace falta sin conexión: se quita con la
    // primera tesela que carga bien ('tileload'). Ojo: 'load' también salta si todas fallan.
    const capaContorno = L.geoJSON(contorno, {
      style: { color: '#7f97a8', weight: 1.5, fillColor: '#f6f1e4', fillOpacity: 1 },
      interactive: false,
    }).addTo(mapa);
    capasSatelite(mapa).once('tileload', () => capaContorno.remove());
  }

  function pintarZonas(zonas) {
    if (capaZonas) capaZonas.remove();
    capaZonas = L.geoJSON(
      { type: 'FeatureCollection', features: zonas.map((z) => ({ type: 'Feature', properties: z, geometry: z.geometry })) },
      {
        style: (f) => {
          const color = COLORES[f.properties.nivel];
          return f.geometry.type === 'LineString'
            ? { color, weight: 7, opacity: 0.95, lineCap: 'round' }
            : { color, weight: 2, fillColor: color, fillOpacity: 0.55 };
        },
        onEachFeature: (f, capa) => {
          const z = f.properties;
          capa.bindTooltip(`<strong>${z.nombre}</strong><br>${NIVEL_TEXTO[z.nivel]}<br><em>${z.etiqueta}</em>`);
        },
      },
    ).addTo(mapa);
    if (!encuadrado) {
      mapa.fitBounds(capaZonas.getBounds(), { padding: [24, 24] });
      encuadrado = true;
    }
  }

  async function mostrarHora(slot) {
    $('hora-mapa').textContent = slot.hora;
    try {
      pintarZonas(await getJson(`/api/zonas?hora=${encodeURIComponent(slot.inicio)}`));
    } catch (err) {
      console.error(err);
    }
  }

  // ---------- Gráfico de Hoy: barras apiladas por sentido + tira de nivel ----------
  const SENTIDOS = {
    salidas: { label: 'Van al aeropuerto (salidas)', color: '#1f4e9c' },
    llegadas: { label: 'Salen del aeropuerto (llegadas)', color: '#2a9d8f' },
  };
  const ALTO_TIRA = 6;

  // Dibuja bajo el eje x una tira con el color del nivel de cada franja.
  const tiraNivel = (slots) => ({
    id: 'tiraNivel',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea } = chart;
      const barras = chart.getDatasetMeta(0).data;
      ctx.save();
      barras.forEach((barra, i) => {
        ctx.fillStyle = COLORES[slots[i].nivel];
        ctx.fillRect(barra.x - barra.width / 2, chartArea.bottom + 3, barra.width, ALTO_TIRA);
      });
      ctx.restore();
    },
  });

  function datasetSentido(slots, clave, campo, conBorde) {
    return {
      label: SENTIDOS[clave].label,
      data: slots.map((s) => s[campo]),
      backgroundColor: (c) => (c.dataIndex === seleccion ? SENTIDOS[clave].color : SENTIDOS[clave].color + 'c0'),
      borderColor: (c) => (conBorde && c.dataIndex === seleccion ? '#1b2430' : 'transparent'),
      borderWidth: conBorde ? 2 : 0,
      borderSkipped: false,
    };
  }

  function crearGrafico(slots) {
    grafico = new Chart($('grafico'), {
      type: 'bar',
      data: {
        labels: slots.map((s) => s.hora.slice(0, 2)),
        datasets: [
          datasetSentido(slots, 'salidas', 'presionSalidas', false),
          datasetSentido(slots, 'llegadas', 'presionLlegadas', true),
        ],
      },
      plugins: [tiraNivel(slots)],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: sinMovimiento ? false : { duration: 500 },
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => `${slots[items[0].dataIndex].hora} · ${NIVEL_TEXTO[slots[items[0].dataIndex].nivel]}`,
              label: (item) => `${item.dataset.label}: ${fmt.format(item.raw)}`,
              footer: (items) => {
                const s = slots[items[0].dataIndex];
                return [
                  `Total en la carretera: ${fmt.format(s.presion)} pasajeros`,
                  `${s.llegadas} llegadas y ${s.salidas} salidas programadas a esta hora`,
                ];
              },
            },
          },
        },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { padding: ALTO_TIRA + 6 }, title: { display: true, text: 'Hora' } },
          y: { stacked: true, beginAtZero: true, ticks: { callback: (v) => fmt.format(v) }, title: { display: true, text: 'Pasajeros en la carretera' } },
        },
        onClick: (_evt, elementos) => {
          if (!elementos.length) return;
          seleccion = elementos[0].index;
          grafico.update('none');
          mostrarHora(slots[seleccion]);
        },
      },
    });
  }

  // ---------- Arranque ----------
  async function iniciar() {
    let hoy;
    try {
      hoy = await getJson('/api/hoy');
    } catch (err) {
      console.error(err);
      mostrarError('No se pudo cargar la previsión. Comprueba que el servidor está en marcha y recarga la página.');
      return;
    }

    $('aviso').textContent = hoy.aviso;
    $('fuente').textContent = `Fuente: ${hoy.fuente} · actualizado ${horaLocal.format(new Date(hoy.generado))}`;
    $('nota-datos').hidden = hoy.fuente !== 'perfil de ejemplo';

    crearGrafico(hoy.slots);

    try {
      crearMapa(await getJson('/data/mallorca.geojson'));
      await mostrarHora(hoy.slots[0]);
    } catch (err) {
      console.error(err);
      $('mapa').textContent = 'No se pudo cargar el mapa.';
    }
  }

  // ================= Pestaña Año =================
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const AZUL = '#1f4e9c';
  const millones = (n, dec = 2) => (n / 1e6).toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const porcentaje = (p) => (p > 0 ? '+' : p < 0 ? '−' : '') +
    Math.abs(p).toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %';
  let anoCargado = false;

  function pintarDestacados(r) {
    const { record, caidaPandemia: caida, ultimos12VsReferencia: u12 } = r;
    $('destacados').innerHTML = [
      `<li><strong>${millones(record.pasajeros)} millones</strong>de pasajeros en ${MESES_LARGOS[record.month - 1]} de ${record.year}: el mes con más tráfico de la serie</li>`,
      `<li class="pandemia"><strong>${porcentaje(caida.pct)}</strong>en ${MESES_LARGOS[caida.month - 1]} de ${caida.year} frente al mismo mes de ${u12.referenciaYear}, con la pandemia</li>`,
      `<li class="crecimiento"><strong>${porcentaje(u12.pct)}</strong>en los últimos 12 meses (${MESES[u12.desde.month - 1]} ${u12.desde.year}–${MESES[u12.hasta.month - 1]} ${u12.hasta.year}) respecto a ${u12.referenciaYear}</li>`,
    ].join('');
  }

  // Marca en el gráfico el récord y el mínimo de la pandemia.
  const marcasEvolucion = (meses, iRecord, iMin) => ({
    id: 'marcasEvolucion',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea } = chart;
      const puntos = chart.getDatasetMeta(0).data;
      const marcar = (i, texto, color, alinear) => {
        const p = puntos[i];
        if (!p) return;
        ctx.save();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '600 12px Overpass, system-ui, sans-serif';
        ctx.textAlign = alinear;
        const y = Math.max(chartArea.top + 12, p.y - 12);
        ctx.fillText(texto, p.x + (alinear === 'right' ? -8 : 8), y);
        ctx.restore();
      };
      marcar(iRecord, `Récord: ${millones(meses[iRecord].pasajeros)} M`, AZUL, 'right');
      marcar(iMin, `${MESES_LARGOS[meses[iMin].month - 1]} ${meses[iMin].year}: ${fmt.format(meses[iMin].pasajeros)}`, '#d64541', 'left');
    },
  });

  function crearEvolucion(meses) {
    const valores = meses.map((m) => m.pasajeros);
    const iRecord = valores.indexOf(Math.max(...valores));
    const iMin = valores.indexOf(Math.min(...valores));
    new Chart($('grafico-evolucion'), {
      type: 'line',
      data: {
        labels: meses.map((m) => `${MESES[m.month - 1]} ${m.year}`),
        datasets: [{
          label: 'Pasajeros al mes',
          data: valores,
          borderColor: AZUL,
          backgroundColor: 'rgba(31, 78, 156, 0.14)',
          fill: 'origin',
          borderWidth: 2.5,
          pointRadius: 0,
          pointHoverRadius: 5,
          cubicInterpolationMode: 'monotone',
          segment: { borderDash: (c) => (meses[c.p1DataIndex].estado === 'provisional' ? [6, 4] : undefined) },
        }],
      },
      plugins: [marcasEvolucion(meses, iRecord, iMin)],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: sinMovimiento ? false : { duration: 900 },
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 18 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => { const m = meses[items[0].dataIndex]; return `${MESES_LARGOS[m.month - 1]} ${m.year}`; },
              label: (item) => {
                const m = meses[item.dataIndex];
                return `${fmt.format(m.pasajeros)} pasajeros${m.estado === 'provisional' ? ' (provisional)' : ''}`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { autoSkip: false, maxRotation: 0, callback: (_v, i) => (meses[i].month === 1 ? String(meses[i].year) : '') },
          },
          y: { beginAtZero: true, ticks: { stepSize: 1e6, callback: (v) => `${millones(v, 0)} M` } },
        },
      },
    });
  }

  function estiloAno(year, ultimo) {
    const azules = { 2022: '#a9bfe0', 2023: '#7d9fd0', 2024: '#4f7dbd', 2025: AZUL };
    if (year === ultimo) return { borderColor: '#d64541', borderWidth: 3.5, pointRadius: 2.5 };
    if (year === 2020 || year === 2021) return { borderColor: '#b8c4cc', borderWidth: 1.5 };
    if (year === 2019) return { borderColor: '#4d5b6b', borderWidth: 2, borderDash: [5, 4] };
    return { borderColor: azules[year] || AZUL, borderWidth: 2 };
  }

  function crearTemporadas(meses) {
    const years = [...new Set(meses.map((m) => m.year))];
    const ultimo = years.at(-1);
    new Chart($('grafico-temporadas'), {
      type: 'line',
      data: {
        labels: MESES,
        datasets: years.map((year) => {
          const data = Array(12).fill(null);
          meses.filter((m) => m.year === year).forEach((m) => { data[m.month - 1] = m.pasajeros; });
          const estilo = estiloAno(year, ultimo);
          return {
            label: year === ultimo ? `${year} (provisional)` : String(year),
            data,
            pointRadius: 0,
            cubicInterpolationMode: 'monotone',
            spanGaps: false,
            backgroundColor: estilo.borderColor,
            ...estilo,
          };
        }),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: sinMovimiento ? false : { duration: 700 },
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 14, boxHeight: 3, font: { size: 11 } } },
          tooltip: {
            filter: (item) => item.raw != null,
            callbacks: { label: (item) => `${item.dataset.label}: ${millones(item.raw)} M` },
          },
        },
        scales: {
          x: { grid: { display: false } },
          y: { beginAtZero: true, ticks: { stepSize: 1e6, callback: (v) => `${millones(v, 0)} M` } },
        },
      },
    });
  }

  // Color entre el fondo claro y el azul de autopista según la intensidad (0–1).
  function colorCalor(t) {
    const a = [238, 243, 246];
    const b = [31, 78, 156];
    return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(',')})`;
  }

  function pintarCalor(anual) {
    const max = Math.max(...anual.meses.flatMap((m) => m.horas.map((h) => h.presion)));
    const partes = ['<span></span>'];
    for (let h = 0; h < 24; h++) partes.push(`<span class="etq-hora">${h % 3 === 0 ? h : ''}</span>`);
    for (const m of anual.meses) {
      partes.push(`<span class="etq-mes">${MESES[m.month - 1]}</span>`);
      for (const h of m.horas) {
        const titulo = `${MESES_LARGOS[m.month - 1]} ${h.hora} · ~${fmt.format(h.presion)} pasajeros en la carretera · ${NIVEL_TEXTO[h.nivel]}`;
        partes.push(`<span class="celda" data-mes="${m.month}" data-hora="${Number(h.hora.slice(0, 2))}" style="background:${colorCalor(max ? h.presion / max : 0)}" title="${titulo}"></span>`);
      }
    }
    $('calor').innerHTML = partes.join('');
    $('calor-max').textContent = `~${fmt.format(max)} pasajeros/hora`;
  }

  async function cargarAno() {
    if (anoCargado) return;
    anoCargado = true;
    try {
      const [historico, anual] = await Promise.all([getJson('/api/historico'), getJson('/api/anual')]);
      pintarDestacados(historico.resumen);
      crearEvolucion(historico.meses);
      crearTemporadas(historico.meses);
      pintarCalor(anual);
      await crearMapaCalor(anual);
    } catch (err) {
      console.error(err);
      anoCargado = false;
      $('destacados').innerHTML = '<li>No se pudo cargar el histórico. Comprueba que el servidor está en marcha y recarga la página.</li>';
    }
  }

  // ================= Mapa de calor sobre satélite (pestaña Año) =================
  const GRADIENTE_CALOR = { 0.15: '#2c7bb6', 0.35: '#00a6ca', 0.55: '#ffffbf', 0.75: '#fdae61', 1: '#d7191c' };
  const PASO_LINEA = 0.0012; // grados entre puntos muestreados a lo largo de una vía
  const PASO_AREA = 0.006;   // grados entre puntos dentro de una zona (aeropuerto)
  let mapaCalor = null;
  let capaCalor = null;
  let datosAnual = null;
  let zonasCalor = [];
  let maxAnual = 1;
  const seleccionCalor = { month: 8, hour: 10 };
  let reproduccion = null;

  // Puntos (lat, lng) repartidos por la geometría de una zona.
  function muestrearZona(geometry) {
    if (geometry.type === 'LineString') {
      const puntos = [];
      const c = geometry.coordinates;
      for (let i = 0; i < c.length - 1; i++) {
        const [x1, y1] = c[i];
        const [x2, y2] = c[i + 1];
        const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / PASO_LINEA));
        for (let k = 0; k < n; k++) puntos.push([y1 + ((y2 - y1) * k) / n, x1 + ((x2 - x1) * k) / n]);
      }
      const [xf, yf] = c.at(-1);
      puntos.push([yf, xf]);
      return puntos;
    }
    if (geometry.type === 'Polygon') {
      const anillo = geometry.coordinates[0];
      const xs = anillo.map((p) => p[0]);
      const ys = anillo.map((p) => p[1]);
      const puntos = [];
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += PASO_AREA) {
        for (let y = Math.min(...ys); y <= Math.max(...ys); y += PASO_AREA) puntos.push([y, x]);
      }
      return puntos;
    }
    return [];
  }

  function celdaAnual(month, hour) {
    return datosAnual.meses[month - 1].horas[hour];
  }

  function actualizarCalor() {
    const { month, hour } = seleccionCalor;
    const celda = celdaAnual(month, hour);
    const t = celda.presion / maxAnual;
    // Las intensidades de puntos cercanos se suman en leaflet.heat: se escalan para no saturar.
    const puntos = zonasCalor.flatMap((z) => z.puntos.map(([lat, lng]) => [lat, lng, z.peso * t * 0.45]));
    capaCalor.setLatLngs(puntos);

    const nombre = `${MESES_LARGOS[month - 1]}, ${celda.hora}`;
    $('calor-seleccion').textContent = nombre;
    $('calor-mes').value = String(month);
    $('calor-hora').value = String(hour);
    $('calor-hora-txt').textContent = celda.hora;
    $('calor-lectura').innerHTML =
      `<span class="punto ${celda.nivel}"></span>${nombre}: ~${fmt.format(celda.presion)} pasajeros/hora en la carretera del aeropuerto · ${NIVEL_TEXTO[celda.nivel]}`;

    document.querySelectorAll('#calor .celda.sel').forEach((c) => c.classList.remove('sel'));
    document.querySelector(`#calor .celda[data-mes="${month}"][data-hora="${hour}"]`)?.classList.add('sel');
  }

  function seleccionar(month, hour) {
    seleccionCalor.month = month;
    seleccionCalor.hour = hour;
    actualizarCalor();
  }

  function pararReproduccion() {
    if (!reproduccion) return;
    clearInterval(reproduccion);
    reproduccion = null;
    $('calor-play').textContent = '▶ Reproducir el día';
    $('calor-play').setAttribute('aria-pressed', 'false');
  }

  function alternarReproduccion() {
    if (reproduccion) return pararReproduccion();
    if (seleccionCalor.hour === 23) seleccionar(seleccionCalor.month, 0);
    $('calor-play').textContent = '⏸ Pausa';
    $('calor-play').setAttribute('aria-pressed', 'true');
    reproduccion = setInterval(() => {
      if (seleccionCalor.hour >= 23) return pararReproduccion();
      seleccionar(seleccionCalor.month, seleccionCalor.hour + 1);
    }, 650);
  }

  async function crearMapaCalor(anual) {
    datosAnual = anual;
    maxAnual = Math.max(...anual.meses.flatMap((m) => m.horas.map((h) => h.presion))) || 1;

    // Arranca en la hora más cargada del año: es lo que más interesa enseñar.
    anual.meses.forEach((m) => m.horas.forEach((h, hour) => {
      if (h.presion === maxAnual) { seleccionCalor.month = m.month; seleccionCalor.hour = hour; }
    }));

    $('calor-mes').innerHTML = MESES_LARGOS.map((n, i) => `<option value="${i + 1}">${n}</option>`).join('');
    $('calor-mes').addEventListener('change', (e) => { pararReproduccion(); seleccionar(Number(e.target.value), seleccionCalor.hour); });
    $('calor-hora').addEventListener('input', (e) => { pararReproduccion(); seleccionar(seleccionCalor.month, Number(e.target.value)); });
    $('calor-play').addEventListener('click', alternarReproduccion);
    $('calor').addEventListener('click', (e) => {
      const celda = e.target.closest('.celda');
      if (!celda) return;
      pararReproduccion();
      seleccionar(Number(celda.dataset.mes), Number(celda.dataset.hora));
      $('mapa-calor').scrollIntoView({ behavior: sinMovimiento ? 'auto' : 'smooth', block: 'center' });
    });

    const zonas = await getJson(`/api/zonas?hora=${encodeURIComponent(new Date().toISOString())}`);
    zonasCalor = zonas.map((z) => ({ peso: z.peso, puntos: muestrearZona(z.geometry) }));

    mapaCalor = L.map('mapa-calor', { scrollWheelZoom: false });
    capasSatelite(mapaCalor);
    const limites = L.geoJSON({ type: 'FeatureCollection', features: zonas.map((z) => ({ type: 'Feature', geometry: z.geometry })) }).getBounds();
    mapaCalor.fitBounds(limites, { padding: [30, 30] });
    capaCalor = L.heatLayer([], { radius: 24, blur: 20, maxZoom: 14, max: 1, minOpacity: 0.2, gradient: GRADIENTE_CALOR }).addTo(mapaCalor);
    actualizarCalor();
  }

  // ================= Pestañas =================
  function mostrarVista(vista) {
    document.querySelectorAll('.pestana').forEach((b) => {
      const activa = b.dataset.vista === vista;
      b.classList.toggle('activa', activa);
      b.setAttribute('aria-selected', String(activa));
    });
    $('vista-hoy').hidden = vista !== 'hoy';
    $('vista-ano').hidden = vista !== 'ano';
    history.replaceState(null, '', vista === 'ano' ? '#ano' : location.pathname);
    if (vista === 'ano') { cargarAno(); mapaCalor?.invalidateSize(); } else { pararReproduccion(); }
    if (vista === 'hoy' && mapa) {
      // Si el mapa se creó estando oculto, hay que recalcular su tamaño y su encuadre.
      mapa.invalidateSize();
      if (capaZonas) mapa.fitBounds(capaZonas.getBounds(), { padding: [24, 24] });
    }
  }

  document.querySelectorAll('.pestana').forEach((b) => b.addEventListener('click', () => mostrarVista(b.dataset.vista)));
  mostrarVista(location.hash === '#ano' ? 'ano' : 'hoy');

  iniciar();
})();
