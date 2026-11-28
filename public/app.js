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
  function crearMapa(contorno) {
    mapa = L.map('mapa', { scrollWheelZoom: false, attributionControl: true }).setView([39.6, 2.9], 9);
    // El contorno simplificado de la isla solo hace falta sin conexión: se quita con la
    // primera tesela que carga bien ('tileload'). Ojo: 'load' también salta si todas fallan.
    const capaContorno = L.geoJSON(contorno, {
      style: { color: '#7f97a8', weight: 1.5, fillColor: '#f6f1e4', fillOpacity: 1 },
      interactive: false,
    }).addTo(mapa);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18, opacity: 0.6, attribution: '© OpenStreetMap',
    }).once('tileload', () => capaContorno.remove()).addTo(mapa);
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
        partes.push(`<span class="celda" style="background:${colorCalor(max ? h.presion / max : 0)}" title="${titulo}"></span>`);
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
    } catch (err) {
      console.error(err);
      anoCargado = false;
      $('destacados').innerHTML = '<li>No se pudo cargar el histórico. Comprueba que el servidor está en marcha y recarga la página.</li>';
    }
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
    if (vista === 'ano') cargarAno();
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
