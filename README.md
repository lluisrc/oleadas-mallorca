# Oleadas Mallorca

**Qué es:** una web que avisa a los residentes de Mallorca de a qué horas los vuelos del aeropuerto de Palma van a llenar la Ma-19, la Vía de Cintura y el acceso al aeropuerto.

![Vista Hoy](docs/capturas/vista-hoy.jpg)

## 1. A quién ayudamos

A Marta, enfermera que vive en Llucmajor y trabaja en Son Espases. Cada día cruza la Ma-19 y la Vía de Cintura (Ma-20), justo por delante del aeropuerto de Palma.

## 2. Qué problema tiene

No sabe cuándo coinciden las oleadas de turistas que llegan y salen de PMI con su trayecto. Se mete en atascos que se podían prever.

## 3. Qué hemos construido y cómo se usa

Una app web (Node.js + Express, HTML y JS sin framework, Chart.js, Leaflet y Leaflet.heat, con imágenes de satélite de Esri):

- **Panel de aviso** (estilo cartel de autopista), por ejemplo: *"Hoy 12–15 h: 29 llegadas y 27 salidas, ~8.500 pasajeros → acceso al aeropuerto, Ma-19 y Vía de Cintura cargados."*
- **Gráfico de las próximas 24 horas** con los pasajeros que estarán en la carretera, separados en dos sentidos:
  - **van al aeropuerto (salidas):** el turista que vuelve a casa o el mallorquín que sale de viaje, que están en la carretera unas **2 h antes** del vuelo;
  - **salen del aeropuerto (llegadas):** en la carretera unos **45 min después** de aterrizar.

  Una tira de color bajo cada hora marca el nivel: verde (normal), ámbar (cargado) o rojo (muy cargado).
- **Mapa en vista satélite** del aeropuerto, la Ma-19 y la Vía de Cintura, que se colorea según la hora que toques en el gráfico.
- **Pestaña Año** con el **histórico real de AENA**: los pasajeros mensuales de PMI desde enero de 2019 hasta octubre de 2026 (94 meses, en `data/aena-history.json`). Tiene tres piezas:
  - **evolución 2019–2026**, con el récord (4,81 M en agosto de 2026), el desplome de la pandemia (−99,6 % en abril de 2020) y el crecimiento frente a 2019 (+16 %);
  - **temporadas comparadas**, una línea por año: abril y octubre crecen más del 20 % desde 2019, frente al 12 % de julio y agosto, así que el verano empieza antes y acaba más tarde;
  - **mapa de calor mes × hora**, que muestra cuándo se carga la carretera del aeropuerto a lo largo del año;
  - **el calor sobre el mapa:** una vista satélite donde la Ma-19, la Vía de Cintura y el aeropuerto se encienden, de azul a rojo, según los pasajeros en la carretera. Se elige el mes y la hora, o se pulsa **"Reproducir el día"** para ver pasar las 24 horas. Al tocar una casilla de la tabla mes × hora, el mapa salta a ese momento.

  Se abre directamente con `http://localhost:3000/#ano`.

Cómo calcula el nivel:

1. Plazas del avión × ocupación del 85 % = pasajeros de cada vuelo.
2. Esos pasajeros se colocan en la hora en que estarán en la carretera, con el desfase de salidas o de llegadas.
3. La cifra de cada hora se compara con todas las horas del año: hasta el percentil 50 es verde, del 50 al 85 es ámbar y por encima del 85 es rojo.

## 4. Qué mejora (con cifras)

- **Tiempo:** hoy (28 de noviembre), entre las 12 y las 13 h habrá unos **3.000 pasajeros** en la carretera del aeropuerto; a la 01 h, menos de 100. Si Marta adelanta o retrasa su salida unas horas, esquiva el pico. Lo ve en un vistazo, sin tener que consultar los vuelos.
- **Planificación en el año:** según AENA, PMI pasa de **0,88 M de pasajeros en enero** a **4,81 M en agosto de 2026** (5,5 veces más). Los 12 últimos meses suman **34,5 M**, un **16 % más que en 2019**. La presión sobre la carretera no es constante, y la app dice cuándo se concentra.

## 5. Qué es simulado o aún no funciona

- **Vuelos hora a hora:** son un **perfil de ejemplo sintético**, una forma diaria típica escalada con los pasajeros reales de cada mes de AENA. No son vuelos reales, y la web lo indica en el pie de página. El cliente para vuelos programados reales (AeroDataBox) y el histórico de OpenSky están previstos, pero sin conectar, porque necesitan claves.
- **Pasajeros mensuales:** son **reales** (AENA, informes mensuales oficiales). Los de 2019–2025 son definitivos y los de 2026, provisionales.
- **Desfases y ocupación** (45 min, 2 h y 85 %): son estimaciones. Todavía no se han contrastado con los aforos de tráfico del Consell.
- **Mapas de calor de la pestaña Año (tabla y satélite):** usan el perfil horario de ejemplo, escalado con los pasajeros reales de cada mes. El reparto entre vías también es una estimación: aeropuerto 100 %, Ma-19 90 % y Vía de Cintura 60 %. La gráfica de evolución y la de temporadas usan solo datos reales.
- **Capa del resto de la isla** (Alcúdia, Calvià…): no implementada.

## 6. Cómo probarlo

Necesitas Node.js 22 o superior.

```bash
npm install
npm start
```

Abre http://localhost:3000. No hace falta ninguna clave ni conexión a APIs de vuelos.

Para ejecutar las pruebas (38):

```bash
npm test
```

### Capturas

Vista Hoy (arriba del todo) y pestaña Año:

![Pestaña Año: evolución 2019–2026](docs/capturas/vista-ano-evolucion.jpg)

![Pestaña Año: temporadas y mapa de calor](docs/capturas/vista-ano-temporadas-calor.jpg)

![Pestaña Año: calor sobre la vista satélite, agosto a las 12:00](docs/capturas/vista-ano-mapa-calor-satelite.jpg)

## Estructura

| Ruta | Qué contiene |
|---|---|
| `server.js` | Arranque |
| `src/model.js` | Cálculo: vuelos → pasajeros → presión → nivel y aviso |
| `src/history.js` | Resumen del histórico de AENA |
| `src/app.js` | API (`/api/hoy`, `/api/zonas`, `/api/historico`, `/api/anual`) |
| `data/` | Histórico de AENA, plazas por avión, zonas y perfil de ejemplo |
| `public/` | La web |
| `docs/` | Diseño y planes |
