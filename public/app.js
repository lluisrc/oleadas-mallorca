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

  iniciar();
})();
