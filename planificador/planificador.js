(() => {
  "use strict";

  const REGION_BASE_PATH = "planificador/regiones/rdp-montevideo";

  const CAPAS_DEFAULT = {
    batimetria: true,
    isobatas: true,
    sondas: true,
    calidad_fondo: true,
    boyas_laterales: true,
    boyas_especiales: true,
    faros: true,
    bancos: true,
    refulados: true,
    pecios: true,
    canales: true,
    cables_fondeaderos: true,
    corrientes_carta: true,
    viento_carta: false,
    grilla: false,
    rosa_dm: true,
    etiquetas_carta: true,
    encuadre_cartas: false,
    linea_directa: true,
    isocronas: false
  };

  const COLUMNAS_DEFAULT = {
    rumbos: true,
    velocidades: true,
    viento: true,
    corriente: true,
    profundidad: true,
    peligros: true,
    cartas: false
  };

  const state = {
    inicializado: false,
    cargandoRegion: false,
    region: null,
    senales: [],
    mareasData: null,
    map: null,
    baseCarta: "shn", // "shn" | "osm" | "sat"
    baseLayerActiva: null,
    pantallaCompleta: false,
    modo: "simular", // "simular" | "manual" | "ficticio" | "regata"
    subtab: "tabla", // "tabla" | "seguridad" | "viajes"
    modoNoche: false,
    reglaActiva: false,
    reglaPuntos: [],
    curvaMareaAbierta: false,
    veleroActivo: null,
    velerosUsuario: [],
    viajesGuardados: [],
    aportes: [],
    reportes: [],
    waypoints: [],
    piernas: [],
    isocronas: [],
    piernaSeleccionadaIdx: 0,
    fechaZarpada: null,
    ajusteMareaMeteoM: 0,
    meteogramaAbierto: false,
    modeloMeteo: "consenso", // "consenso" | "conservador" | "ecmwf" | "gfs" | "icon" | "gem" | "metno"
    liveInaSugerencia: null,
    pronosticoCache: null,
    pronosticoAviso: "",
    serieMeteoActual: [],
    alertasMeteoActual: [],
    ficticio: {
      vientoDir: 135,
      vientoKt: 14,
      borneoDegH: 0,
      deltaKtH: 0,
      corrienteDir: 140,
      corrienteKt: 1.0,
      mareaM: 0.95,
      dm: -11.0
    },
    capasVisibles: { ...CAPAS_DEFAULT },
    columnasVisibles: { ...COLUMNAS_DEFAULT },
    gruposMapa: {},
    routeLayerGroup: null,
    compareLayer: null,
    compareOverlay: null,
    compareResultados: [],
    compareOptimoRefinado: null,
    compareRango: "dia_2h",
    hoverTrackLayer: null,
    directLineLayer: null,
    isocronasLayer: null,
    boatNightLayer: null,
    rulerLayer: null,
    reportesLayer: null,
    regataLayer: null,
    laylinesLayer: null,
    escenarioClickPendiente: false,
    regata: {
      idSeleccionada: "ba_colonia_clasica",
      filtroTexto: "",
      nombre: "Regata Buenos Aires – Colonia (Clásica)",
      notas: "",
      modoClick: "marca", // "marca" | "largada" | "llegada"
      largada: null,
      llegada: null,
      marcas: [],
      tactica: null,
      borneoActivoDeg: 0,
      comparativaBorneo: null
    }
  };

  let rootEl = null;

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function nombrePublicoSeguro(nombre, fallback = "Navegante") {
    const limpio = String(nombre || "").trim();
    if (!limpio || limpio.includes("@")) return fallback;
    return limpio;
  }

  function numAttr(val, def = 0) {
    const n = Number(val);
    return Number.isFinite(n) ? String(n) : String(def);
  }

  function mostrarToast(msg) {
    let el = document.getElementById("plan-toast-live");
    if (!el) {
      el = document.createElement("div");
      el.id = "plan-toast-live";
      el.className = "plan-toast";
      el.setAttribute("role", "status");
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.hidden = false;
    window.clearTimeout(el._timer);
    el._timer = window.setTimeout(() => {
      el.hidden = true;
    }, 3400);
  }

  function fechaLocalParaInput(date) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function fechaPorDefectoZarpada() {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    if (d.getHours() < 7) {
      d.setHours(8);
    } else if (d.getHours() > 18) {
      d.setDate(d.getDate() + 1);
      d.setHours(8);
    } else {
      d.setHours(d.getHours() + 1);
    }
    return d;
  }

  // ---- Pronóstico real horario multi-zona y multi-modelo (5 fuentes) vía HorizonteMeteo ----
  async function cargarSugerenciaInaEnVivo() {
    const C = window.HorizonteMeteoCore;
    if (!C || typeof C.fetchEstacionesEnVivo !== "function") return;
    try {
      const refPt = state.waypoints[0] || { lat: -34.48, lon: -58.44 };
      const live = await C.fetchEstacionesEnVivo(refPt.lat, refPt.lon, false);
      const ina = (live?.estacionesIna || []).filter((e) => e.disponible && e.actual && e.desvioMeteo_m !== null);
      if (!ina.length) return;
      const st = ina[0];
      const clamped = Number(Math.max(-1.2, Math.min(1.8, st.desvioMeteo_m)).toFixed(1));
      state.liveInaSugerencia = {
        estacion: st.nombre,
        alturaReal_m: st.actual.altura_m,
        mareaAstro_m: st.mareaAstro_m,
        desvioReal_m: st.desvioMeteo_m,
        ajusteSlider_m: clamped,
        tendencia: st.actual.tendencia,
        ms: st.actual.ms
      };
      if (state.curvaMareaAbierta) actualizarPillYCurvaMareas();
      if (state.meteogramaAbierto) actualizarPillYMeteograma();
    } catch {
      // silencioso si no hay conexión a estaciones en vivo
    }
  }

  async function obtenerPronosticoReal() {
    const now = Date.now();
    if (!state.liveInaSugerencia) {
      cargarSugerenciaInaEnVivo();
    }
    if (state.pronosticoCache && state.pronosticoCache.zonas?.length && now - state.pronosticoCache.fetchedAt < 20 * 60000) {
      return state.pronosticoCache;
    }
    if (!window.HorizonteMeteo) return null;
    const res = await window.HorizonteMeteo.fetchPronostico3Zonas();
    state.pronosticoCache = res;
    state.pronosticoAviso = res.aviso || "";
    return res;
  }

  function consultarVientoEnHora(lat, lon, fecha) {
    if (window.HorizonteMeteo) {
      const m = window.HorizonteMeteo.consultarMeteo(
        state.pronosticoCache,
        lat,
        lon,
        fecha,
        state.modo,
        state.ficticio,
        state.fechaZarpada,
        state.modeloMeteo
      );
      if (m.fueraRango && state.modo !== "ficticio") {
        state.pronosticoAviso = "La fecha elegida supera los 14 días del pronóstico horario real. Usá una fecha dentro de los próximos 14 días o pasá a Escenario ficticio.";
      } else if (state.pronosticoCache?.zonas?.length) {
        state.pronosticoAviso = "";
      }
      return m;
    }
    return { dir: 135, cardinal: "SE", kt: 12.0, gusts: 15.0, pressure: 1014, ola_m: 0.4, climaIcono: "⛅", climaTexto: "Variable", fuente: "Referencia" };
  }

  function consultarMareaEnHora(lat, lon, fecha) {
    const E = window.HorizonteEstima;
    if (state.modo === "ficticio") {
      return {
        estacion_id: "ficticio",
        estacion_nombre: "Escenario ficticio",
        altura_astronomica_m: Number(state.ficticio.mareaM),
        altura_m: Number(state.ficticio.mareaM),
        tendencia: "estoa",
        tasa_m_h: 0,
        fase_norm: 0
      };
    }
    return E.calcularMareaEnInstante(state.mareasData, lat, lon, fecha, state.ajusteMareaMeteoM);
  }

  function consultarCorrienteEnHora(lat, lon, fecha) {
    const E = window.HorizonteEstima;
    if (state.modo === "ficticio") {
      return {
        dir: Number(state.ficticio.corrienteDir || 140),
        kt: Number(state.ficticio.corrienteKt || 0),
        estado: "ficticio",
        zona: "Escenario ficticio"
      };
    }
    return E.calcularCorrientePorCarta(state.region, state.mareasData, lat, lon, fecha, state.ajusteMareaMeteoM);
  }

  // ---- Estructura HTML principal de la 6ta solapa ----
  function renderEstructuraBase() {
    rootEl.innerHTML = `
      <div class="container plan-container">
        <div class="plan-topbar">
          <div class="plan-topbar-left">
            <button id="plan-btn-volver" type="button" class="btn-volver-inicio">&larr; Volver al inicio</button>
            <div class="plan-title-wrap">
              <h2>Planificá tu Viaje · Carta y Estima</h2>
              <p id="plan-region-sub">Río de la Plata (Delta / Buenos Aires hasta Montevideo) · Navegación a vela + motor auxiliar</p>
            </div>
          </div>
          <div class="plan-topbar-actions">
            <button id="plan-btn-guardar-viaje" type="button" class="plan-btn plan-btn-outline">Guardar viaje</button>
            <button id="plan-btn-export-png" type="button" class="plan-btn plan-btn-outline">Carta PNG HD</button>
            <button id="plan-btn-export-gpx" type="button" class="plan-btn plan-btn-outline">Descargar .GPX</button>
            <button id="plan-btn-export-pdf" type="button" class="plan-btn plan-btn-navy">Imprimir Derrotero PDF</button>
          </div>
        </div>

        <!-- Barra de Modos + Selector de Velero -->
        <div class="plan-mode-bar">
          <div class="plan-modes-group" role="tablist" aria-label="Modos del planificador">
            <button type="button" class="plan-mode-btn is-active" data-plan-modo="simular" role="tab" aria-selected="true">Simular viaje</button>
            <button type="button" class="plan-mode-btn" data-plan-modo="manual" role="tab" aria-selected="false">Creá tu viaje</button>
            <button type="button" class="plan-mode-btn" data-plan-modo="ficticio" role="tab" aria-selected="false">Escenario ficticio</button>
            <button type="button" class="plan-mode-btn" data-plan-modo="regata" role="tab" aria-selected="false">&#127942; Regatas</button>
          </div>

          <div class="plan-boat-bar">
            <select id="plan-boat-select" class="plan-boat-select" aria-label="Seleccionar velero"></select>
            <span id="plan-boat-specs" class="plan-boat-specs-pill"></span>
            <button id="plan-btn-edit-boat" type="button" class="plan-btn plan-btn-outline plan-btn-sm">Configurar velero</button>
          </div>
        </div>

        <!-- Barra de parámetros según modo -->
        <div id="plan-controls-strip" class="plan-controls-strip"></div>

        <!-- Barra de estado / pronóstico -->
        <div id="plan-status-bar" class="plan-status-bar">
          <span id="plan-status-text">Elegí origen, destino y fecha para simular o hacé clic en la carta para armar tus viradas.</span>
          <div class="plan-status-pills">
            <button id="plan-btn-report-sim" type="button" class="plan-btn plan-btn-danger plan-btn-sm" hidden>Reportar error en simulación</button>
          </div>
        </div>

        <!-- MAPA GPS / CHARTPLOTTER -->
        <div id="plan-map-shell" class="plan-map-shell zoom-low">
          <svg width="0" height="0" style="position:absolute;pointer-events:none;" aria-hidden="true">
            <defs>
              <pattern id="shn-ref-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="8" height="8" fill="rgba(190, 24, 93, 0.14)"></rect>
                <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(157, 23, 77, 0.72)" stroke-width="2"></line>
              </pattern>
            </defs>
          </svg>
          <div id="plan-map" aria-label="Carta náutica interactiva tipo GPS"></div>
          <button id="plan-fs-exit-pill" type="button" class="plan-fs-exit-pill" hidden>&times; Salir de pantalla completa (Esc)</button>

          <!-- HUD de Viento y Corriente -->
          <div class="plan-hud-wind">
            <div class="plan-hud-card" title="Dirección de donde viene el viento y su intensidad en nudos">
              <div class="plan-hud-arrow-box">
                <svg id="plan-hud-wind-arrow" class="plan-hud-arrow-svg" viewBox="0 0 24 24" fill="none" stroke="#0369a1" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                  <line x1="12" y1="3" x2="12" y2="21"></line>
                  <polyline points="7 16 12 21 17 16"></polyline>
                </svg>
              </div>
              <div class="plan-hud-meta">
                <span class="plan-hud-label">Viento</span>
                <span id="plan-hud-wind-val" class="plan-hud-value">—</span>
                <span id="plan-hud-wind-sub" class="plan-hud-sub">Rachas —</span>
              </div>
            </div>

            <div class="plan-hud-card" title="Sentido hacia donde corre la corriente e intensidad en nudos">
              <div class="plan-hud-arrow-box is-current">
                <svg id="plan-hud-curr-arrow" class="plan-hud-arrow-svg" viewBox="0 0 24 24" fill="none" stroke="#c2410c" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                  <line x1="12" y1="21" x2="12" y2="3"></line>
                  <polyline points="7 8 12 3 17 8"></polyline>
                </svg>
              </div>
              <div class="plan-hud-meta">
                <span class="plan-hud-label">Corriente</span>
                <span id="plan-hud-curr-val" class="plan-hud-value">—</span>
                <span id="plan-hud-curr-sub" class="plan-hud-sub">Hacia —</span>
              </div>
            </div>
          </div>

          <!-- Herramientas GPS izquierda -->
          <div class="plan-map-tools">
            <button id="plan-tool-layers" type="button" class="plan-tool-btn" title="Capas de la carta y estilo base (SHN H-118 / OSM / Satélite)">&#9776;</button>
            <button id="plan-tool-fullscreen" type="button" class="plan-tool-btn" title="Ver carta en pantalla completa (F)">&#9974;</button>
            <button id="plan-tool-night" type="button" class="plan-tool-btn" title="Modo Noche ECDIS (luces titilantes IALA, boyas ciegas atenuadas y luces del barco)">&#9790;</button>
            <button id="plan-tool-ruler" type="button" class="plan-tool-btn" title="Regla / Marcación (medir MN, Rv y Rm entre dos puntos)">&#128207;</button>
            <button id="plan-tool-center" type="button" class="plan-tool-btn" title="Centrar en la derrota / región">&#8982;</button>
          </div>

          <!-- Panel desplegable de Capas (estilo plotter, todo desactivable) -->
          <div id="plan-layers-panel" class="plan-layers-panel" hidden>
            <div class="plan-layers-header">
              <h4>Carta y Capas (SHN H-118)</h4>
              <button id="plan-layers-close" type="button" class="btn-icon-close" aria-label="Cerrar capas">&times;</button>
            </div>
            <div class="plan-basemap-switch" role="group" aria-label="Estilo base de carta">
              <button type="button" class="plan-basemap-btn is-active" data-basemap="shn">SHN H-118</button>
              <button type="button" class="plan-basemap-btn" data-basemap="osm">Híbrido OSM</button>
              <button type="button" class="plan-basemap-btn" data-basemap="sat">Satélite</button>
            </div>
            <div class="plan-layers-quick">
              <button id="plan-layers-all" type="button" class="plan-btn plan-btn-outline plan-btn-sm">Activar todo</button>
              <button id="plan-layers-clean" type="button" class="plan-btn plan-btn-outline plan-btn-sm">Carta limpia</button>
            </div>
            <div id="plan-layers-list"></div>
          </div>

          <!-- Panel lateral de Ficha Náutica (clic en borde, boya, refulado o banco) -->
          <aside id="plan-inspector-drawer" class="plan-inspector-drawer" aria-label="Ficha náutica detallada" hidden>
            <div class="plan-inspector-head">
              <div>
                <h4 id="plan-inspector-title">Ficha Náutica</h4>
                <div id="plan-inspector-sub" class="plan-inspector-sub"></div>
              </div>
              <button id="plan-inspector-close" type="button" class="plan-inspector-close" aria-label="Cerrar ficha">&times;</button>
            </div>
            <div id="plan-inspector-body" class="plan-inspector-body"></div>
          </aside>

          <!-- Banner de Regla / Marcación -->
          <div id="plan-ruler-banner" class="plan-ruler-banner" hidden>
            <span id="plan-ruler-text">Hacé clic en el punto A y luego en el punto B para medir MN, Rv y Rm.</span>
            <button id="plan-ruler-clear" type="button" class="plan-btn plan-btn-primary plan-btn-sm">Salir</button>
          </div>

          <!-- Banner de Superposición de 2 Horarios en Carta -->
          <div id="plan-compare-banner" class="plan-compare-banner" hidden>
            <span id="plan-compare-banner-text">Comparando 2 horarios en carta</span>
            <button id="plan-compare-swap" type="button" class="plan-btn plan-btn-primary plan-btn-sm">Aplicar azul</button>
            <button id="plan-compare-clear" type="button" class="plan-btn plan-btn-outline plan-btn-sm">&times; Quitar</button>
          </div>

          <!-- Pie izquierdo: Coordenadas del cursor + Pill de Marea + Pill Meteo + Leyenda batimétrica SHN -->
          <div class="plan-map-bottom-left">
            <span id="plan-coords-pill" class="plan-coords-pill">34° 36.000' S · 058° 00.000' W</span>
            <button id="plan-tide-pill" type="button" class="plan-tide-pill" title="Abrir/cerrar curva de mareas de 24 h">
              <span id="plan-tide-pill-text">Marea: —</span>
              <span>&#9662;</span>
            </button>
            <button id="plan-meteo-pill" type="button" class="plan-meteo-pill" title="Abrir/cerrar meteograma náutico (rotación de viento, ráfagas, presión y alertas Pampero/Sudestada)">
              <span id="plan-meteo-pill-text">Meteo: —</span>
              <span>&#9662;</span>
            </button>
            <div class="plan-bathy-legend" title="Colores batimétricos estilo SHN H-118 (metros al PRS)">
              <span><i class="plan-bathy-swatch" style="background:#b6d69c"></i>Vela</span>
              <span><i class="plan-bathy-swatch" style="background:#87c4e8"></i>&lt;1.8m</span>
              <span><i class="plan-bathy-swatch" style="background:#b4dcf4"></i>3m</span>
              <span><i class="plan-bathy-swatch" style="background:#daeffa"></i>5m</span>
              <span><i class="plan-bathy-swatch" style="background:#fff"></i>&gt;5m</span>
              <span><i class="plan-bathy-swatch" style="background:repeating-linear-gradient(135deg,#9d174d 0 2px,#fce7f3 2px 5px)"></i>Refulado</span>
            </div>
          </div>

          <!-- Pie derecho: Escala cartográfica discreta y clickable -->
          <div class="plan-map-bottom-right">
            <div id="plan-scale-popover" class="plan-scale-popover" hidden>
              <input id="plan-scale-search" type="text" class="plan-scale-search" placeholder="Buscar carta (ej. H118, SOHMA 50) o escala (50000)..." />
              <label class="plan-scale-center-opt">
                <input id="plan-scale-center-chk" type="checkbox" checked />
                <span>Centrar mapa en la carta seleccionada</span>
              </label>
              <div id="plan-chart-list" class="plan-chart-list"></div>
            </div>
            <button id="plan-scale-btn" type="button" class="plan-scale-btn" title="Escala actual — Clic para elegir carta SHN/SOHMA o escala">
              1 : 250.000
            </button>
          </div>
        </div>

        <!-- Cajón colapsable de Curva de Mareas (debajo del mapa) -->
        <div id="plan-tide-drawer" class="plan-tide-drawer" hidden>
          <div class="plan-tide-drawer-head">
            <div>
              <strong id="plan-tide-title">Curva de Mareas 24 h — Buenos Aires</strong>
              <span id="plan-tide-subtitle" style="font-size:0.78rem;color:#4b5d75;margin-left:8px;"></span>
            </div>
            <div class="plan-tide-controls">
              <label>
                Hora zarpada:
                <input id="plan-tide-hour-slider" type="range" min="0" max="23.5" step="0.5" value="8" />
                <span id="plan-tide-hour-val">08:00</span>
              </label>
              <label>
                Efecto viento (± m):
                <input id="plan-tide-meteo-slider" type="range" min="-1.2" max="1.8" step="0.1" value="0" />
                <span id="plan-tide-meteo-val">0.0 m</span>
              </label>
              <button id="plan-tide-close" type="button" class="plan-btn plan-btn-outline plan-btn-sm">Ocultar</button>
            </div>
          </div>
          <div id="plan-tide-ina-banner" class="plan-tide-ina-banner" hidden></div>
          <div id="plan-tide-svg-wrap" class="plan-tide-svg-wrap"></div>
          <div id="plan-tide-extremos" class="plan-tide-extremos"></div>
        </div>

        <!-- Cajón colapsable de Meteograma Náutico (Evolución de viento, rachas, presión, alertas) -->
        <div id="plan-meteo-drawer" class="plan-tide-drawer" hidden>
          <div class="plan-tide-drawer-head">
            <div>
              <strong id="plan-meteo-title">Meteograma Náutico · Cross-Check 5 Modelos</strong>
              <span id="plan-meteo-subtitle" style="font-size:0.77rem;color:#4b5d75;margin-left:8px;"></span>
            </div>
            <div class="plan-tide-controls">
              <label style="font-size:0.76rem;">
                Escenario:
                <select id="plan-meteo-model-select" class="plan-meteo-model-select">
                  <option value="consenso">Consenso (5 modelos)</option>
                  <option value="conservador">Conservador (Peor modelo)</option>
                  <option value="ecmwf">ECMWF IFS (Windy)</option>
                  <option value="gfs">NOAA GFS (Windguru)</option>
                  <option value="icon">DWD ICON</option>
                  <option value="gem">CMC GEM</option>
                  <option value="metno">MET Norway</option>
                </select>
              </label>
              <button id="plan-meteo-close" type="button" class="plan-btn plan-btn-outline plan-btn-sm">Ocultar</button>
            </div>
          </div>
          <div id="plan-meteo-alerts" class="plan-meteo-alerts"></div>
          <div class="plan-meteo-legend">
            <span style="color:#0284c7;font-weight:700;">&#9473; Viento (kt)</span>
            <span style="color:#0369a1;">&#9644; Banda = rango 5 modelos</span>
            <span style="color:#ea580c;font-weight:700;">&#9477; Ráfagas (kt)</span>
            <span style="color:#7c3aed;font-weight:700;">&#9473; Presión MSL (hPa)</span>
            <span style="color:#9a3412;">&#9632; Naranja = travesía</span>
          </div>
          <div id="plan-meteo-svg-wrap" class="plan-tide-svg-wrap"></div>
          <div id="plan-meteo-wg-wrap"></div>
        </div>

        <!-- Panel inferior: Resumen + Subtabs (Tabla / Seguridad & VHF / Viajes guardados) -->
        <div class="plan-results-card">
          <div id="plan-summary-grid" class="plan-summary-grid"></div>

          <div class="plan-subtabs-bar">
            <div class="plan-subtabs" role="tablist">
              <button type="button" class="plan-subtab-btn is-active" data-plan-subtab="tabla">Tabla de Derrota y Estima</button>
              <button type="button" class="plan-subtab-btn" data-plan-subtab="seguridad">Seguridad, VHF y Puertos de Abrigo</button>
              <button type="button" class="plan-subtab-btn" data-plan-subtab="viajes">Mis Viajes y Aportes</button>
            </div>

            <div class="plan-col-toggle-wrap" id="plan-col-toggle-wrap">
              <button id="plan-btn-cols" type="button" class="plan-btn plan-btn-outline plan-btn-sm">Columnas &#9662;</button>
              <div id="plan-col-popover" class="plan-col-popover" hidden></div>
            </div>
          </div>

          <!-- Subvista 1: Tabla + Triángulo de Velocidades -->
          <div id="plan-subview-tabla">
            <div class="plan-table-scroll">
              <table class="plan-table" id="plan-legs-table"></table>
            </div>
            <div id="plan-triangulo-container"></div>
          </div>

          <!-- Subvista 2: Seguridad & VHF -->
          <div id="plan-subview-seguridad" hidden></div>

          <!-- Subvista 3: Mis Viajes & Aportes -->
          <div id="plan-subview-viajes" hidden></div>
        </div>
      </div>

      <!-- Modal 1: Configurar Velero (Presets + Polar + Abatimiento + Motor) -->
      <div id="plan-modal-boat" class="plan-modal-backdrop" role="dialog" aria-modal="true" hidden>
        <div class="plan-modal-card">
          <div class="plan-modal-head">
            <h3>Configurar Velero (Polares, Ceñida, Abatimiento y Motor)</h3>
            <button type="button" class="btn-icon-close" data-close-modal="plan-modal-boat">&times;</button>
          </div>
          <div id="plan-modal-boat-body"></div>
        </div>
      </div>

      <!-- Modal 2: Antes de exportar PDF (Comentarios / Recomendaciones de navegantes) -->
      <div id="plan-modal-pdf" class="plan-modal-backdrop" role="dialog" aria-modal="true" hidden>
        <div class="plan-modal-card plan-modal-card-sm">
          <div class="plan-modal-head">
            <h3>Antes de imprimir el Derrotero PDF</h3>
            <button type="button" class="btn-icon-close" data-close-modal="plan-modal-pdf">&times;</button>
          </div>
          <p style="font-size:0.85rem;color:#4b5d75;margin-bottom:0.75rem;">
            ¿Tenés algún comentario, experiencia o recomendación útil sobre esta zona? Se incluirá directamente en tu PDF y, si querés, quedará guardado para enriquecer futuras simulaciones y derroteros.
          </p>
          <div class="plan-form-grid">
            <div class="plan-field">
              <label for="plan-pdf-zona">Zona / Tramo</label>
              <input id="plan-pdf-zona" type="text" placeholder="Ej. Cruce Mitre Km 25,2 / Colonia Norte" />
            </div>
            <div class="plan-field">
              <label for="plan-pdf-cat">Tipo de aporte</label>
              <select id="plan-pdf-cat">
                <option value="recomendacion">Recomendación práctica</option>
                <option value="peligro">Peligro / Obstrucción</option>
                <option value="boyado">Cambio de boyado</option>
                <option value="profundidad">Profundidad / Calado</option>
                <option value="amarre">Amarre / Puerto</option>
              </select>
            </div>
            <div class="plan-field">
              <label for="plan-pdf-trip">Tripulantes (para guión VHF)</label>
              <input id="plan-pdf-trip" type="number" min="1" max="20" value="3" />
            </div>
          </div>
          <div class="plan-field" style="margin-bottom:0.65rem;">
            <label for="plan-pdf-nota">Comentario o recomendación (opcional)</label>
            <textarea id="plan-pdf-nota" class="plan-textarea" placeholder="Ej. En el Ex Canal Costanero mantenerse bien pegado al eje entre Km 20,2 y 19,3 en bajante..."></textarea>
          </div>
          <label class="plan-layer-check" style="margin-bottom:0.5rem;">
            <input id="plan-pdf-compartir" type="checkbox" checked />
            <span>Guardar este aporte para mejorar futuras simulaciones y derroteros</span>
          </label>
          <div class="plan-modal-footer">
            <button type="button" class="plan-btn plan-btn-outline" data-close-modal="plan-modal-pdf">Cancelar</button>
            <button id="plan-btn-pdf-sin-nota" type="button" class="plan-btn plan-btn-outline">Exportar sin comentario</button>
            <button id="plan-btn-pdf-confirmar" type="button" class="plan-btn plan-btn-primary">Guardar y abrir PDF</button>
          </div>
        </div>
      </div>

      <!-- Modal 3: Reportar error en simulación -->
      <div id="plan-modal-report" class="plan-modal-backdrop" role="dialog" aria-modal="true" hidden>
        <div class="plan-modal-card plan-modal-card-sm">
          <div class="plan-modal-head">
            <h3>Reportar error o mejora en la simulación</h3>
            <button type="button" class="btn-icon-close" data-close-modal="plan-modal-report">&times;</button>
          </div>
          <p style="font-size:0.84rem;color:#4b5d75;margin-bottom:0.75rem;">
            Contanos qué debería haber hecho mejor el simulador. Guardamos el contexto completo (viento, corriente, barco y tramo) y podés marcar una zona a evitar para tu próxima simulación.
          </p>
          <div class="plan-form-grid">
            <div class="plan-field">
              <label for="plan-rep-tipo">Tipo de problema</label>
              <select id="plan-rep-tipo">
                <option value="peligro_cercano">Pasó muy cerca de un peligro / banco</option>
                <option value="virada_irreal">Virada poco realista / bordejo raro</option>
                <option value="profundidad">Profundidad / calado incorrecto</option>
                <option value="corriente_viento">Cálculo de corriente o viento</option>
                <option value="boya_desactualizada">Boya o señal desactualizada</option>
                <option value="otro">Otro</option>
              </select>
            </div>
            <div class="plan-field">
              <label for="plan-rep-tramo">Borde / punto afectado</label>
              <select id="plan-rep-tramo"></select>
            </div>
          </div>
          <div class="plan-field" style="margin-bottom:0.65rem;">
            <label for="plan-rep-desc">Descripción detallada</label>
            <textarea id="plan-rep-desc" class="plan-textarea" placeholder="Ej. En este tramo conviene abrirse más hacia el Sur para no acercarse al refulado del Mitre..."></textarea>
          </div>
          <div class="plan-form-grid">
            <label class="plan-layer-check">
              <input id="plan-rep-evitar" type="checkbox" checked />
              <span>Evitar este punto en próximas simulaciones</span>
            </label>
            <div class="plan-field plan-field-compact">
              <label for="plan-rep-radio">Radio a evitar (MN)</label>
              <input id="plan-rep-radio" type="number" min="0.1" max="3" step="0.05" value="0.40" />
            </div>
          </div>
          <div class="plan-modal-footer">
            <button type="button" class="plan-btn plan-btn-outline" data-close-modal="plan-modal-report">Cancelar</button>
            <button id="plan-btn-rep-enviar" type="button" class="plan-btn plan-btn-danger">Enviar reporte y recalcular</button>
          </div>
        </div>
      </div>

      <!-- Modal 4: Comparativa de Horarios (Ventana Óptima de Zarpada) -->
      <div id="plan-modal-compare" class="plan-modal-backdrop" role="dialog" aria-modal="true" hidden>
        <div class="plan-modal-card plan-modal-card-wide">
          <div class="plan-modal-head">
            <div>
              <h3>&#9201; Comparativa de Horarios · Ventana Óptima de Zarpada</h3>
              <p id="plan-cmp-subtitle" style="font-size:0.8rem;color:#64748b;margin:2px 0 0;">Evaluando mareas, corrientes, viento y seguridad de calado hora por hora.</p>
            </div>
            <button type="button" class="btn-icon-close" data-close-modal="plan-modal-compare">&times;</button>
          </div>
          <div class="plan-cmp-toolbar">
            <div class="plan-field" style="min-width:220px;">
              <label for="plan-cmp-rango">Ventanas a evaluar</label>
              <select id="plan-cmp-rango">
                <option value="dia_2h">Día elegido cada 2 h (06:00 a 20:00)</option>
                <option value="dia_1h">Día elegido cada 1 h (06:00 a 20:00)</option>
                <option value="48h_3h">Día elegido + día siguiente cada 3 h</option>
              </select>
            </div>
            <div class="plan-field" style="min-width:205px;">
              <label for="plan-cmp-modelo">Criterio meteorológico</label>
              <select id="plan-cmp-modelo">
                <option value="consenso">Consenso (5 modelos)</option>
                <option value="conservador">Conservador (Peor modelo)</option>
                <option value="ecmwf">ECMWF IFS (Windy)</option>
                <option value="gfs">NOAA GFS (Windguru)</option>
                <option value="icon">DWD ICON</option>
                <option value="gem">CMC GEM</option>
                <option value="metno">MET Norway</option>
              </select>
            </div>
            <div class="plan-controls-cta">
              <button id="plan-cmp-recalc" type="button" class="plan-btn plan-btn-primary plan-btn-sm">Buscar horario óptimo</button>
              <button id="plan-cmp-clear-overlay" type="button" class="plan-btn plan-btn-outline plan-btn-sm" hidden>Quitar superposición azul</button>
            </div>
          </div>
          <div id="plan-cmp-best-banner" class="plan-cmp-best-banner" hidden></div>
          <div id="plan-cmp-table-wrap" class="plan-cmp-table-wrap"></div>
          <div class="plan-modal-footer">
            <span style="font-size:0.75rem;color:#64748b;margin-right:auto;">Tip: tocá <strong>Superponer</strong> para ver una segunda ventana en azul punteado sobre la carta junto a tu derrota naranja.</span>
            <button type="button" class="plan-btn plan-btn-outline" data-close-modal="plan-modal-compare">Cerrar</button>
          </div>
        </div>
      </div>
    `;
  }

  // ---- Controles dinámicos según Modo ----
  function renderControlesModo() {
    actualizarBotonesModo();
    const strip = document.getElementById("plan-controls-strip");
    if (!strip || !state.region) return;
    const puertosOpts = (state.region.puertos || [])
      .map((p) => `<option value="${esc(p.id)}">${esc(p.nombre)} (${esc(p.pais)})</option>`)
      .join("");
    const fechaVal = fechaLocalParaInput(state.fechaZarpada);

    if (state.modo === "simular") {
      strip.innerHTML = `
        <div class="plan-field">
          <label for="plan-sel-origen">Origen (Punto A)</label>
          <select id="plan-sel-origen">${puertosOpts}</select>
        </div>
        <div class="plan-field">
          <label for="plan-sel-destino">Destino (Punto B)</label>
          <select id="plan-sel-destino">${puertosOpts}</select>
        </div>
        <div class="plan-field">
          <label for="plan-inp-fecha">Fecha y hora de zarpada</label>
          <input id="plan-inp-fecha" type="datetime-local" value="${fechaVal}" />
        </div>
        <div class="plan-controls-cta">
          <button id="plan-btn-simular" type="button" class="plan-btn plan-btn-primary">Simular derrota óptima</button>
          <button id="plan-btn-comparar" type="button" class="plan-btn plan-btn-navy">&#9201; Comparar horarios</button>
          <button id="plan-btn-limpiar" type="button" class="plan-btn plan-btn-outline">Limpiar</button>
        </div>
      `;
      document.getElementById("plan-sel-origen").value = "san_isidro";
      document.getElementById("plan-sel-destino").value = "colonia";
      document.getElementById("plan-inp-fecha").addEventListener("change", async (e) => {
        const dt = new Date(e.target.value);
        if (!Number.isNaN(dt.getTime())) {
          state.fechaZarpada = dt;
          await refrescarPronosticoYRecalcular();
        }
      });
      document.getElementById("plan-btn-simular").addEventListener("click", ejecutarSimulacionOptima);
      document.getElementById("plan-btn-comparar").addEventListener("click", abrirModalComparativa);
      document.getElementById("plan-btn-limpiar").addEventListener("click", limpiarDerrota);
    } else if (state.modo === "manual") {
      strip.innerHTML = `
        <div class="plan-field">
          <label for="plan-sel-inicio-manual">Partir desde puerto (opcional)</label>
          <select id="plan-sel-inicio-manual"><option value="">Clic libre en el mapa...</option>${puertosOpts}</select>
        </div>
        <div class="plan-field">
          <label for="plan-inp-fecha">Fecha y hora de zarpada (pronóstico real)</label>
          <input id="plan-inp-fecha" type="datetime-local" value="${fechaVal}" />
        </div>
        <div class="plan-controls-cta">
          <button id="plan-btn-deshacer" type="button" class="plan-btn plan-btn-outline">Deshacer punto</button>
          <button id="plan-btn-limpiar" type="button" class="plan-btn plan-btn-outline">Limpiar</button>
        </div>
      `;
      document.getElementById("plan-sel-inicio-manual").addEventListener("change", (e) => {
        const p = state.region.puertos.find((x) => x.id === e.target.value);
        if (p) {
          state.waypoints = [{ lat: p.lat, lon: p.lon, nombre: p.nombre }];
          state.isocronas = [];
          recalcularDerrota();
          state.map.setView([p.lat, p.lon], 11);
          mostrarToast(`Inicio fijado en ${p.nombre}. Hacé clic en la carta para marcar viradas.`);
        }
      });
      document.getElementById("plan-inp-fecha").addEventListener("change", async (e) => {
        const dt = new Date(e.target.value);
        if (!Number.isNaN(dt.getTime())) {
          state.fechaZarpada = dt;
          await refrescarPronosticoYRecalcular();
        }
      });
      document.getElementById("plan-btn-deshacer").addEventListener("click", () => {
        if (state.waypoints.length) {
          state.waypoints.pop();
          recalcularDerrota();
        }
      });
      document.getElementById("plan-btn-limpiar").addEventListener("click", limpiarDerrota);
    } else if (state.modo === "ficticio") {
      // Escenario ficticio
      strip.innerHTML = `
        <div class="plan-field plan-field-compact">
          <label for="plan-fic-vdir">Viento desde (°)</label>
          <input id="plan-fic-vdir" type="number" min="0" max="359" value="${state.ficticio.vientoDir}" />
        </div>
        <div class="plan-field plan-field-compact">
          <label for="plan-fic-vkt">Viento (kt)</label>
          <input id="plan-fic-vkt" type="number" min="0" max="60" step="0.5" value="${state.ficticio.vientoKt}" />
        </div>
        <div class="plan-field plan-field-compact" title="Rotación progresiva del viento por hora (+ derecha / - izquierda)">
          <label for="plan-fic-borneo">Borneo (°/h)</label>
          <input id="plan-fic-borneo" type="number" min="-45" max="45" step="1" value="${state.ficticio.borneoDegH || 0}" />
        </div>
        <div class="plan-field plan-field-compact" title="Variación de intensidad del viento por hora">
          <label for="plan-fic-dkt">Δ Viento (kt/h)</label>
          <input id="plan-fic-dkt" type="number" min="-10" max="10" step="0.5" value="${state.ficticio.deltaKtH || 0}" />
        </div>
        <div class="plan-field plan-field-compact">
          <label for="plan-fic-cdir">Corriente hacia (°)</label>
          <input id="plan-fic-cdir" type="number" min="0" max="359" value="${state.ficticio.corrienteDir}" />
        </div>
        <div class="plan-field plan-field-compact">
          <label for="plan-fic-ckt">Corriente (kt)</label>
          <input id="plan-fic-ckt" type="number" min="0" max="6" step="0.1" value="${state.ficticio.corrienteKt}" />
        </div>
        <div class="plan-field plan-field-compact">
          <label for="plan-fic-marea">Marea (m)</label>
          <input id="plan-fic-marea" type="number" min="-1.5" max="3.5" step="0.1" value="${state.ficticio.mareaM}" />
        </div>
        <div class="plan-field plan-field-compact">
          <label for="plan-fic-dm">Decl. Mag. (°)</label>
          <input id="plan-fic-dm" type="number" min="-30" max="30" step="0.5" value="${state.ficticio.dm}" />
        </div>
        <div class="plan-controls-cta">
          <button id="plan-btn-sim-ficticio" type="button" class="plan-btn plan-btn-primary">Simular entre A y B</button>
          <button id="plan-btn-deshacer" type="button" class="plan-btn plan-btn-outline">Deshacer</button>
          <button id="plan-btn-limpiar" type="button" class="plan-btn plan-btn-outline">Limpiar</button>
        </div>
      `;
      const onChangeFic = () => {
        state.ficticio.vientoDir = Number(document.getElementById("plan-fic-vdir").value) || 0;
        state.ficticio.vientoKt = Number(document.getElementById("plan-fic-vkt").value) || 0;
        state.ficticio.borneoDegH = Number(document.getElementById("plan-fic-borneo").value) || 0;
        state.ficticio.deltaKtH = Number(document.getElementById("plan-fic-dkt").value) || 0;
        state.ficticio.corrienteDir = Number(document.getElementById("plan-fic-cdir").value) || 0;
        state.ficticio.corrienteKt = Number(document.getElementById("plan-fic-ckt").value) || 0;
        state.ficticio.mareaM = Number(document.getElementById("plan-fic-marea").value) || 0;
        state.ficticio.dm = Number(document.getElementById("plan-fic-dm").value);
        recalcularDerrota();
        dibujarCapasEstaticasDinamicas();
      };
      ["plan-fic-vdir", "plan-fic-vkt", "plan-fic-borneo", "plan-fic-dkt", "plan-fic-cdir", "plan-fic-ckt", "plan-fic-marea", "plan-fic-dm"].forEach((id) => {
        document.getElementById(id).addEventListener("input", onChangeFic);
      });
      document.getElementById("plan-btn-sim-ficticio").addEventListener("click", () => {
        if (state.waypoints.length < 2) {
          mostrarToast("Marcá al menos un punto A y un punto B en el mapa para simular en este escenario.");
          return;
        }
        ejecutarSimulacionEntrePuntos(state.waypoints[0], state.waypoints[state.waypoints.length - 1]);
      });
      document.getElementById("plan-btn-deshacer").addEventListener("click", () => {
        if (state.waypoints.length) {
          state.waypoints.pop();
          recalcularDerrota();
        }
      });
      document.getElementById("plan-btn-limpiar").addEventListener("click", limpiarDerrota);
    } else if (state.modo === "regata") {
      // Modo 4: Planificador de Regatas (Regatas conocidas + Boyas personalizadas + Simulación táctica)
      const regatas = state.region?.regatas_conocidas || [];
      const q = (state.regata.filtroTexto || "").trim().toLowerCase();
      const filtradas = regatas.filter((r) => {
        if (!q) return true;
        return `${r.nombre} ${r.club} ${r.categoria} ${r.descripcion}`.toLowerCase().includes(q);
      });
      const optsReg = filtradas
        .map(
          (r) => `<option value="${esc(r.id)}" ${r.id === state.regata.idSeleccionada ? "selected" : ""}>${esc(r.nombre)} · ${esc(r.club)} (~${esc(r.distancia_aprox_mn)} MN)</option>`
        )
        .join("");

      const chipsMarcas = state.regata.marcas
        .map(
          (m, idx) => `
          <span class="regata-mark-chip">
            <span>B${idx + 1}: ${esc(m.nombre)}</span>
            <button type="button" class="side-btn ${m.dejar_por === "estribor" ? "is-estribor" : "is-babor"}" data-reg-toggle-side="${idx}" title="Cambiar sentido de virada (Babor / Estribor)">
              ${m.dejar_por === "estribor" ? "EST 🟢" : "BAB 🔴"}
            </button>
            <button type="button" class="del-btn" data-reg-del-mark="${idx}" title="Quitar boya">&times;</button>
          </span>`
        )
        .join("");

      const tact = state.regata.tactica;
      const tactBanner = tact
        ? `<div class="regata-tactic-banner">
            <span class="regata-tactic-badge">&#127942; Táctica de Regata${state.regata.borneoActivoDeg ? ` (Borneo ${state.regata.borneoActivoDeg > 0 ? "+" : ""}${state.regata.borneoActivoDeg}°)` : ""}</span>
            <span><strong>Largada:</strong> ${esc(tact.extremoFavorecido)} (${tact.ventajaDeg}° · ~${tact.ventajaM} m ventaja)</span>
            <span><strong>Viradas (av./red.):</strong> ${tact.viradas}</span>
            <span><strong>VMG media:</strong> ${tact.vmgMedia} kt</span>
            ${tact.notas ? `<span style="color:#475569;">${esc(tact.notas)}</span>` : ""}
          </div>`
        : "";

      const cmpBorneo = state.regata.comparativaBorneo;
      const borneoPanel = Array.isArray(cmpBorneo) && cmpBorneo.length
        ? `<div class="regata-borneo-panel">
            <div class="regata-borneo-head">
              <strong>&#129517; Escenarios de Borneo en Regata (−15° Izq. · Base · +15° Der.)</strong>
              <button id="plan-btn-reg-borneo-close" type="button" class="btn-icon-close" aria-label="Cerrar comparativa de borneo">&times;</button>
            </div>
            <div class="regata-borneo-grid">
              ${cmpBorneo
                .map((sc, idx) => {
                  const activo = state.regata.borneoActivoDeg === sc.deltaDeg;
                  return `
                  <div class="regata-borneo-card ${sc.esMejor ? "is-best" : ""} ${activo ? "is-selected" : ""}">
                    <div class="regata-borneo-top">
                      <strong>${esc(sc.etiqueta)}</strong>
                      <span class="regata-borneo-wind">${esc(sc.vientoTxt)}</span>
                    </div>
                    <div class="regata-borneo-metrics">
                      <span><strong>Tiempo:</strong> ${esc(sc.durTxt)} (${sc.distTotal} MN)</span>
                      <span><strong>Largada:</strong> ${esc(sc.extremoFavorecido)} (~${sc.ventajaM} m)</span>
                      <span><strong>1ª amura:</strong> ${esc(sc.primeraAmura)} · ${sc.viradas} vir. · VMG ${sc.vmgMedia} kt</span>
                    </div>
                    <div class="regata-borneo-actions">
                      <button type="button" class="plan-btn ${activo ? "plan-btn-navy" : "plan-btn-outline"} plan-btn-sm" data-reg-apply-borneo="${idx}">
                        ${activo ? "Activo en carta ✓" : "Ver derrota y laylines"}
                      </button>
                    </div>
                  </div>`;
                })
                .join("")}
            </div>
          </div>`
        : "";

      strip.innerHTML = `
        <div class="plan-regata-controls">
          <div class="plan-regata-row">
            <div class="plan-field" style="min-width:165px;">
              <label for="plan-reg-search">Buscar regata conocida</label>
              <input id="plan-reg-search" type="text" placeholder="Ej: Colonia, Riachuelo, YCA, Barlovento..." value="${esc(state.regata.filtroTexto || "")}" />
            </div>
            <div class="plan-field" style="flex:1;min-width:230px;">
              <label for="plan-reg-select">Regata del Río de la Plata (${filtradas.length})</label>
              <select id="plan-reg-select">${optsReg || '<option value="">Sin coincidencias</option>'}</select>
            </div>
            <div class="plan-field">
              <label for="plan-inp-fecha">Fecha y hora de largada</label>
              <input id="plan-inp-fecha" type="datetime-local" value="${fechaVal}" />
            </div>
            <div class="plan-field" style="min-width:140px;">
              <label for="plan-reg-clickmode">Clic en carta coloca</label>
              <select id="plan-reg-clickmode">
                <option value="marca" ${state.regata.modoClick === "marca" ? "selected" : ""}>+ Boya de recorrido</option>
                <option value="largada" ${state.regata.modoClick === "largada" ? "selected" : ""}>Línea de Largada</option>
                <option value="llegada" ${state.regata.modoClick === "llegada" ? "selected" : ""}>Línea de Llegada</option>
              </select>
            </div>
            <div class="plan-controls-cta">
              <button id="plan-btn-reg-cargar" type="button" class="plan-btn plan-btn-outline">Cargar regata</button>
              <button id="plan-btn-reg-libre" type="button" class="plan-btn plan-btn-outline">Nueva libre</button>
              <button id="plan-btn-reg-simular" type="button" class="plan-btn plan-btn-primary">&#127942; Simular regata</button>
              <button id="plan-btn-reg-borneo" type="button" class="plan-btn plan-btn-outline" title="Comparar táctica de largada y laylines ante un borneo de -15° o +15°">&#129517; Borneo &plusmn;15&deg;</button>
              <button id="plan-btn-reg-comparar" type="button" class="plan-btn plan-btn-navy">&#9201; Comparar largadas</button>
            </div>
          </div>
          <div class="plan-regata-marks-strip">
            <span style="font-size:0.74rem;font-weight:700;color:#475569;">
              Largada: ${state.regata.largada ? esc(state.regata.largada.nombre) : "<em>clic para fijar</em>"} &rarr;
            </span>
            ${chipsMarcas || '<span style="font-size:0.74rem;color:#64748b;">Sin boyas intermedias (hacé clic en la carta para marcar boyas o cargá una regata conocida)</span>'}
            <span style="font-size:0.74rem;font-weight:700;color:#475569;">
              &rarr; Llegada: ${state.regata.llegada ? esc(state.regata.llegada.nombre) : "<em>clic para fijar</em>"}
            </span>
          </div>
          ${tactBanner}
          ${borneoPanel}
        </div>
      `;

      document.getElementById("plan-reg-search").addEventListener("input", (e) => {
        state.regata.filtroTexto = e.target.value;
        const pos = e.target.selectionStart;
        renderControlesModo();
        const inp = document.getElementById("plan-reg-search");
        if (inp) {
          inp.focus();
          inp.setSelectionRange(pos, pos);
        }
      });
      document.getElementById("plan-reg-select").addEventListener("change", (e) => {
        state.regata.idSeleccionada = e.target.value;
      });
      document.getElementById("plan-reg-clickmode").addEventListener("change", (e) => {
        state.regata.modoClick = e.target.value;
        actualizarBarraEstado();
      });
      document.getElementById("plan-inp-fecha").addEventListener("change", async (e) => {
        const dt = new Date(e.target.value);
        if (!Number.isNaN(dt.getTime())) {
          state.fechaZarpada = dt;
          await refrescarPronosticoYRecalcular();
        }
      });
      document.getElementById("plan-btn-reg-cargar").addEventListener("click", () => {
        const selId = document.getElementById("plan-reg-select").value || state.regata.idSeleccionada;
        cargarRegataConocida(selId);
      });
      document.getElementById("plan-btn-reg-libre").addEventListener("click", () => {
        state.regata.idSeleccionada = "";
        state.regata.nombre = "Regata personalizada";
        state.regata.notas = "";
        state.regata.largada = null;
        state.regata.llegada = null;
        state.regata.marcas = [];
        state.regata.tactica = null;
    state.regata.borneoActivoDeg = 0;
    state.regata.comparativaBorneo = null;
        state.regata.modoClick = "largada";
        state.waypoints = [];
        state.piernas = [];
        state.isocronas = [];
        renderControlesModo();
        dibujarCanchaRegata();
        recalcularDerrota();
        mostrarToast("Regata libre iniciada: hacé clic en la carta para fijar Largada, luego Boyas y Llegada.");
      });
      document.getElementById("plan-btn-reg-simular").addEventListener("click", () => simularRegata(0));
      document.getElementById("plan-btn-reg-borneo")?.addEventListener("click", compararBorneosRegata);
      document.getElementById("plan-btn-reg-comparar").addEventListener("click", abrirModalComparativa);
      document.getElementById("plan-btn-reg-borneo-close")?.addEventListener("click", () => {
        state.regata.comparativaBorneo = null;
        state.regata.borneoActivoDeg = 0;
        renderControlesModo();
        dibujarCanchaRegata();
      });
      strip.querySelectorAll("[data-reg-apply-borneo]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.regApplyBorneo);
          const sc = state.regata.comparativaBorneo?.[idx];
          if (sc) aplicarEscenarioBorneoRegata(sc);
        });
      });

      strip.querySelectorAll("[data-reg-toggle-side]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const i = Number(btn.dataset.regToggleSide);
          const m = state.regata.marcas[i];
          if (m) {
            m.dejar_por = m.dejar_por === "estribor" ? "babor" : "estribor";
            renderControlesModo();
            dibujarCanchaRegata();
          }
        });
      });
      strip.querySelectorAll("[data-reg-del-mark]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const i = Number(btn.dataset.regDelMark);
          state.regata.marcas.splice(i, 1);
          renderControlesModo();
          dibujarCanchaRegata();
        });
      });
    }

    actualizarBarraEstado();
  }

  // ---- Funciones del Planificador de Regatas ----
  function crearLineaPerpendicular(lat, lon, rumboEjeDeg, semiAnchoMN = 0.08) {
    const E = window.HorizonteEstima;
    const pCom = E.puntoDestino(lat, lon, E.normalizarAngulo(rumboEjeDeg + 90), semiAnchoMN);
    const pPin = E.puntoDestino(lat, lon, E.normalizarAngulo(rumboEjeDeg - 90), semiAnchoMN);
    return {
      comision: [Number(pCom.lat.toFixed(5)), Number(pCom.lon.toFixed(5))],
      pin: [Number(pPin.lat.toFixed(5)), Number(pPin.lon.toFixed(5))]
    };
  }

  function cargarRegataConocida(regataId) {
    const reg = (state.region?.regatas_conocidas || []).find((r) => r.id === regataId);
    if (!reg) {
      mostrarToast("Seleccioná una regata válida del listado.");
      return;
    }
    const E = window.HorizonteEstima;
    state.regata.idSeleccionada = reg.id;
    state.regata.nombre = reg.nombre;
    state.regata.notas = reg.notas_tacticas || "";
    state.regata.tactica = null;
    state.regata.borneoActivoDeg = 0;
    state.regata.comparativaBorneo = null;

    if (reg.tipo === "barlo_sota" || reg.tipo === "triangulo") {
      // Auto-orientar cancha contra el viento real/ficticio vigente
      const [cLat, cLon] = reg.centro_cancha || [-34.505, -58.415];
      const w = consultarVientoEnHora(cLat, cLon, state.fechaZarpada);
      const largo = Number(reg.largo_pierna_mn || 1.5);
      const pSota = E.puntoDestino(cLat, cLon, E.normalizarAngulo(w.dir + 180), largo * 0.52);
      const pBarlo = E.puntoDestino(cLat, cLon, w.dir, largo * 0.48);
      const lin = crearLineaPerpendicular(pSota.lat, pSota.lon, w.dir, 0.07);

      state.regata.largada = { nombre: "Línea Largada (Sotavento)", lat: pSota.lat, lon: pSota.lon, ...lin };
      state.regata.llegada = { nombre: "Línea Llegada", lat: pSota.lat, lon: pSota.lon, ...lin };

      if (reg.tipo === "barlo_sota") {
        const marcas = [];
        const vueltas = reg.vueltas || 2;
        for (let v = 1; v <= vueltas; v++) {
          marcas.push({ nombre: `Barlovento (${v}ª)`, lat: pBarlo.lat, lon: pBarlo.lon, dejar_por: "babor" });
          if (v < vueltas) {
            marcas.push({ nombre: `Sotavento (${v}ª)`, lat: pSota.lat, lon: pSota.lon, dejar_por: "babor" });
          }
        }
        state.regata.marcas = marcas;
      } else {
        // Triángulo Olímpico (Boya 2 a 120° a babor de la ceñida)
        const pAlcance = E.puntoDestino(pBarlo.lat, pBarlo.lon, E.normalizarAngulo(w.dir + 225), largo * 0.72);
        state.regata.marcas = [
          { nombre: "Boya 1 (Barlovento)", lat: pBarlo.lat, lon: pBarlo.lon, dejar_por: "babor" },
          { nombre: "Boya 2 (Alcance/Reach)", lat: pAlcance.lat, lon: pAlcance.lon, dejar_por: "babor" },
          { nombre: "Boya 3 (Sotavento)", lat: pSota.lat, lon: pSota.lon, dejar_por: "babor" },
          { nombre: "Boya 1 (2ª Ceñida)", lat: pBarlo.lat, lon: pBarlo.lon, dejar_por: "babor" }
        ];
      }
      mostrarToast(`${reg.nombre} orientada automáticamente al viento ${w.kt} kt del ${E.direccionCardinal(w.dir)} (${E.formatoGrados(w.dir)}).`);
    } else {
      state.regata.largada = reg.largada ? JSON.parse(JSON.stringify(reg.largada)) : null;
      state.regata.llegada = reg.llegada ? JSON.parse(JSON.stringify(reg.llegada)) : null;
      state.regata.marcas = (reg.marcas || []).map((m) => ({ ...m }));
      mostrarToast(`Regata cargada: ${reg.nombre}. Podés editar boyas o tocar «Simular regata».`);
    }

    renderControlesModo();
    dibujarCanchaRegata();

    // Encuadrar la cancha en el mapa
    const pts = [];
    if (state.regata.largada) pts.push([state.regata.largada.lat, state.regata.largada.lon]);
    state.regata.marcas.forEach((m) => pts.push([m.lat, m.lon]));
    if (state.regata.llegada) pts.push([state.regata.llegada.lat, state.regata.llegada.lon]);
    if (pts.length >= 2 && state.map) {
      state.map.fitBounds(window.L.latLngBounds(pts).pad(0.22));
    }
  }

  function calcularExtremoFavorecido(largada, vientoDir) {
    if (!largada?.comision || !largada?.pin) {
      return { extremoFavorecido: "Línea neutra", ventajaDeg: 0, ventajaM: 0 };
    }
    const E = window.HorizonteEstima;
    // Rumbo de Comisión -> Pin; la normal hacia barlovento es rumbo(Com->Pin) + 90°
    const brgComPin = E.rumboVerdadero(largada.comision[0], largada.comision[1], largada.pin[0], largada.pin[1]);
    const normalBarlo = E.normalizarAngulo(brgComPin + 90);
    let sesgo = E.diferenciaAngularConSigno(vientoDir, normalBarlo);
    if (Math.abs(sesgo) > 90) {
      sesgo = E.diferenciaAngularConSigno(vientoDir, E.normalizarAngulo(brgComPin - 90));
    }
    const largoLineaM = E.distanciaMN(largada.comision[0], largada.comision[1], largada.pin[0], largada.pin[1]) * 1852;
    const ventajaM = Math.round(Math.abs(Math.sin(sesgo * Math.PI / 180)) * largoLineaM);
    const absDeg = Math.round(Math.abs(sesgo));
    if (absDeg <= 2) {
      return { extremoFavorecido: "Línea cuadrada (neutra)", ventajaDeg: absDeg, ventajaM };
    }
    const extremo = sesgo > 0 ? "Comisión (Estribor)" : "Pin (Babor)";
    return { extremoFavorecido: `Favorecido: ${extremo}`, ventajaDeg: absDeg, ventajaM };
  }

  function simularEscenarioRegataConBorneo(deltaDeg = 0) {
    const E = window.HorizonteEstima;
    const R = window.HorizonteRuteo;
    const vientoShift = (lat, lon, fecha) => {
      const w = consultarVientoEnHora(lat, lon, fecha);
      if (!deltaDeg) return w;
      const nuevaDir = E.normalizarAngulo(w.dir + deltaDeg);
      return { ...w, dir: nuevaDir, cardinal: E.direccionCardinal(nuevaDir) };
    };

    const secuencia = [
      { nombre: state.regata.largada.nombre || "Largada", lat: state.regata.largada.lat, lon: state.regata.largada.lon },
      ...state.regata.marcas.map((m, i) => ({ nombre: `B${i + 1} ${m.nombre} (${m.dejar_por})`, lat: m.lat, lon: m.lon })),
      { nombre: state.regata.llegada.nombre || "Llegada", lat: state.regata.llegada.lat, lon: state.regata.llegada.lon }
    ];

    const todosWps = [secuencia[0]];
    let todasIso = [];
    let reloj = new Date(state.fechaZarpada.getTime());

    for (let i = 0; i < secuencia.length - 1; i++) {
      const pA = secuencia[i];
      const pB = secuencia[i + 1];
      const res = R.simularDerrotaOptima({
        origen: pA,
        destino: pB,
        horaZarpada: reloj,
        velero: state.veleroActivo,
        obtenerViento: vientoShift,
        obtenerMarea: consultarMareaEnHora,
        obtenerCorriente: consultarCorrienteEnHora,
        region: state.region,
        senales: state.senales,
        reportesEvitar: state.reportes
      });
      if (res?.waypoints?.length >= 2) {
        for (let k = 1; k < res.waypoints.length; k++) {
          const wp = res.waypoints[k];
          if (k === res.waypoints.length - 1) {
            wp.nombre = pB.nombre;
          }
          todosWps.push(wp);
        }
        if (res.isocronas?.length) todasIso = todasIso.concat(res.isocronas);
        const distTr = E.distanciaMN(pA.lat, pA.lon, pB.lat, pB.lon);
        reloj = new Date(reloj.getTime() + (distTr / 5.0) * 3600000);
      } else {
        todosWps.push(pB);
      }
    }

    // Evaluar piernas con el viento desplazado
    const piernas = [];
    let horaAct = new Date(state.fechaZarpada.getTime());
    for (let i = 0; i < todosWps.length - 1; i++) {
      const p = E.resolverPierna({
        indice: i,
        p1: todosWps[i],
        p2: todosWps[i + 1],
        horaSalida: horaAct,
        velero: state.veleroActivo,
        obtenerViento: vientoShift,
        obtenerMarea: consultarMareaEnHora,
        obtenerCorriente: consultarCorrienteEnHora,
        region: state.region,
        senales: state.senales,
        reportesEvitar: state.reportes
      });
      piernas.push(p);
      horaAct = p.eta;
    }

    const distTotal = Number(piernas.reduce((a, p) => a + p.distancia_mn, 0).toFixed(1));
    const durTotalH = Number(piernas.reduce((a, p) => a + p.duracion_h, 0).toFixed(2));
    let viradas = 0;
    for (let i = 1; i < piernas.length; i++) {
      if (piernas[i].amura.banda !== piernas[i - 1].amura.banda) viradas++;
    }
    let distDirectaCancha = 0;
    for (let i = 0; i < secuencia.length - 1; i++) {
      distDirectaCancha += E.distanciaMN(secuencia[i].lat, secuencia[i].lon, secuencia[i + 1].lat, secuencia[i + 1].lon);
    }
    const vmgMedia = durTotalH > 0 ? (distDirectaCancha / durTotalH).toFixed(2) : "—";
    const wLarg = vientoShift(state.regata.largada.lat, state.regata.largada.lon, state.fechaZarpada);
    const fav = calcularExtremoFavorecido(state.regata.largada, wLarg.dir);
    const primeraAmura = piernas[0]?.amura?.banda ? `Amura ${piernas[0].amura.banda}` : "—";

    return {
      deltaDeg,
      etiqueta: deltaDeg < 0 ? `Borneo ${deltaDeg}° (Izquierda)` : deltaDeg > 0 ? `Borneo +${deltaDeg}° (Derecha)` : "Viento base (0°)",
      vientoTxt: `${E.formatoGrados(wLarg.dir)} ${wLarg.cardinal} · ${wLarg.kt} kt`,
      distTotal,
      durTotalH,
      durTxt: E.formatoDuracion(durTotalH),
      viradas,
      vmgMedia,
      primeraAmura,
      ...fav,
      waypoints: todosWps,
      isocronas: todasIso,
      piernas
    };
  }

  function aplicarEscenarioBorneoRegata(sc) {
    if (!sc) return;
    const E = window.HorizonteEstima;
    state.regata.borneoActivoDeg = sc.deltaDeg;
    state.waypoints = sc.waypoints.map((w) => ({ ...w }));
    state.isocronas = sc.isocronas || [];
    state.piernas = sc.piernas || [];
    state.piernaSeleccionadaIdx = 0;
    state.regata.tactica = {
      extremoFavorecido: sc.extremoFavorecido,
      ventajaDeg: sc.ventajaDeg,
      ventajaM: sc.ventajaM,
      viradas: sc.viradas,
      vmgMedia: sc.vmgMedia,
      notas: state.regata.notas
    };
    dibujarDerrotaEnMapa();
    dibujarBarcoLucesEnMapa();
    renderResumenYTabla();
    renderControlesModo();
    dibujarCanchaRegata();
    if (state.waypoints.length >= 2 && state.map) {
      state.map.fitBounds(window.L.latLngBounds(state.waypoints.map((w) => [w.lat, w.lon])).pad(0.18));
    }
    mostrarToast(`${sc.etiqueta}: ${sc.distTotal} MN en ${E.formatoDuracion(sc.durTotalH)} · ${sc.extremoFavorecido}`);
  }

  async function compararBorneosRegata() {
    if (!state.regata.largada || !state.regata.llegada) {
      mostrarToast("Cargá una regata conocida o marcá al menos Largada y Llegada en la carta.");
      return;
    }
    const E = window.HorizonteEstima;
    if (
      state.regata.marcas.length === 0 &&
      E.distanciaMN(state.regata.largada.lat, state.regata.largada.lon, state.regata.llegada.lat, state.regata.llegada.lon) < 0.1
    ) {
      mostrarToast("La Largada y la Llegada coinciden: agregá al menos una Boya de recorrido antes de comparar.");
      return;
    }
    const btn = document.getElementById("plan-btn-reg-borneo");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Calculando ±15°...";
    }
    await new Promise((r) => window.setTimeout(r, 0));
    const escenarios = [];
    for (const d of [-15, 0, 15]) {
      escenarios.push(simularEscenarioRegataConBorneo(d));
      await new Promise((r) => window.setTimeout(r, 0));
    }
    let bestIdx = 0;
    for (let i = 1; i < escenarios.length; i++) {
      if (escenarios[i].durTotalH < escenarios[bestIdx].durTotalH) bestIdx = i;
    }
    escenarios.forEach((sc, i) => {
      sc.esMejor = i === bestIdx;
    });
    state.regata.comparativaBorneo = escenarios;
    aplicarEscenarioBorneoRegata(escenarios[1]); // Mostrar base por defecto con los 3 escenarios visibles
  }

  function simularRegata(deltaDeg = 0) {
    if (!state.regata.largada || !state.regata.llegada) {
      mostrarToast("Cargá una regata conocida o marcá al menos Largada y Llegada en la carta.");
      return;
    }
    const E = window.HorizonteEstima;
    if (
      state.regata.marcas.length === 0 &&
      E.distanciaMN(state.regata.largada.lat, state.regata.largada.lon, state.regata.llegada.lat, state.regata.llegada.lon) < 0.1
    ) {
      mostrarToast("La Largada y la Llegada coinciden: agregá al menos una Boya de recorrido antes de simular.");
      return;
    }
    const sc = simularEscenarioRegataConBorneo(typeof deltaDeg === "number" ? deltaDeg : 0);
    aplicarEscenarioBorneoRegata(sc);
  }

  function dibujarCanchaRegata() {
    if (!state.regataLayer || !state.laylinesLayer) return;
    const L = window.L;
    const E = window.HorizonteEstima;
    state.regataLayer.clearLayers();
    state.laylinesLayer.clearLayers();
    if (state.modo !== "regata") return;

    const reg = state.regata;
    const angCenida = Number(state.veleroActivo?.angulo_cenida_deg || 40);

    // 1. Línea de Largada (Comisión + Pin)
    if (reg.largada) {
      const lin = reg.largada.comision && reg.largada.pin
        ? [reg.largada.comision, reg.largada.pin]
        : [[reg.largada.lat, reg.largada.lon - 0.002], [reg.largada.lat, reg.largada.lon + 0.002]];
      const lLarg = L.polyline(lin, { color: "#16a34a", weight: 3.5, dashArray: "5 4" });
      vincularPanelInfo(lLarg, {
        preview: () => ({
          titulo: "Línea de Largada",
          subtitulo: reg.largada.nombre || "Regata",
          html: `<div>Comisión (Estribor) ↔ Pin (Babor)</div>`
        }),
        detalle: () => ({
          titulo: "Línea de Largada",
          subtitulo: reg.nombre || "Regata",
          html: `<div class="plan-insp-grid">
            <div class="plan-insp-kv"><span>Centro Lat</span><strong>${E.formatoCoordNautica(reg.largada.lat, true)}</strong></div>
            <div class="plan-insp-kv"><span>Centro Lon</span><strong>${E.formatoCoordNautica(reg.largada.lon, false)}</strong></div>
          </div>
          ${reg.tactica ? `<div class="plan-insp-ok"><strong>${esc(reg.tactica.extremoFavorecido)}</strong> (${reg.tactica.ventajaDeg}° · ~${reg.tactica.ventajaM} m)</div>` : ""}`
        })
      });
      lLarg.addTo(state.regataLayer);
      L.marker(lin[0], {
        icon: L.divIcon({ className: "", html: `<div class="regata-flag-marker">🚩 COMISIÓN</div>`, iconSize: [74, 18], iconAnchor: [37, 9] })
      }).addTo(state.regataLayer);
      L.marker(lin[1], {
        icon: L.divIcon({ className: "", html: `<div class="regata-flag-marker">🟠 PIN</div>`, iconSize: [44, 18], iconAnchor: [22, 9] })
      }).addTo(state.regataLayer);
    }

    // 2. Línea de Llegada
    if (reg.llegada) {
      const linF = reg.llegada.comision && reg.llegada.pin
        ? [reg.llegada.comision, reg.llegada.pin]
        : [[reg.llegada.lat, reg.llegada.lon - 0.002], [reg.llegada.lat, reg.llegada.lon + 0.002]];
      const lLleg = L.polyline(linF, { color: "#182a47", weight: 3.5, dashArray: "4 4" });
      vincularPanelInfo(lLleg, {
        preview: () => ({
          titulo: "Línea de Llegada",
          subtitulo: reg.llegada.nombre || "Regata",
          html: `<div>Meta de la regata</div>`
        }),
        detalle: () => ({
          titulo: "Línea de Llegada",
          subtitulo: reg.llegada.nombre || "Regata",
          html: `<div class="plan-insp-grid">
            <div class="plan-insp-kv"><span>Latitud</span><strong>${E.formatoCoordNautica(reg.llegada.lat, true)}</strong></div>
            <div class="plan-insp-kv"><span>Longitud</span><strong>${E.formatoCoordNautica(reg.llegada.lon, false)}</strong></div>
          </div>`
        })
      });
      lLleg.addTo(state.regataLayer);
      L.marker([reg.llegada.lat, reg.llegada.lon], {
        icon: L.divIcon({ className: "", html: `<div class="regata-flag-marker">🏁 LLEGADA</div>`, iconSize: [72, 18], iconAnchor: [36, -6] })
      }).addTo(state.regataLayer);
    }

    // 3. Boyas de recorrido (arrastrables!) + Laylines de aproximación
    (reg.marcas || []).forEach((m, idx) => {
      const clsSide = m.dejar_por === "estribor" ? "is-estribor" : "is-babor";
      const mkr = L.marker([m.lat, m.lon], {
        draggable: true,
        icon: L.divIcon({
          className: "",
          html: `<div class="regata-buoy-marker ${clsSide}" title="Arrastrar boya de regata">B${idx + 1}</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12]
        })
      });
      vincularPanelInfo(mkr, {
        preview: () => ({
          titulo: `Boya ${idx + 1}: ${m.nombre}`,
          subtitulo: "Marca de regata (arrastrable)",
          html: `<div><strong>Dejar por:</strong> ${m.dejar_por === "estribor" ? "Estribor 🟢" : "Babor 🔴"}</div>`
        }),
        detalle: () => ({
          titulo: `Boya ${idx + 1}: ${m.nombre}`,
          subtitulo: "Marca de recorrido de regata",
          html: `<div class="plan-insp-grid">
            <div class="plan-insp-kv"><span>Virada</span><strong>${m.dejar_por === "estribor" ? "Estribor 🟢" : "Babor 🔴"}</strong></div>
            <div class="plan-insp-kv"><span>Lat / Lon</span><strong>${E.formatoCoordNautica(m.lat, true)}</strong></div>
          </div>
          <div>Longitud: ${E.formatoCoordNautica(m.lon, false)} · Arrastrá la boya en el mapa para reubicarla.</div>`
        })
      });
      mkr.on("dragend", (ev) => {
        const ll = ev.target.getLatLng();
        m.lat = Number(ll.lat.toFixed(5));
        m.lon = Number(ll.lng.toFixed(5));
        dibujarCanchaRegata();
      });
      mkr.addTo(state.regataLayer);

      // Laylines de ceñida (babor y estribor) entrando a la marca (reflejan el borneo activo)
      const w = consultarVientoEnHora(m.lat, m.lon, state.fechaZarpada);
      const wDir = E.normalizarAngulo(w.dir + (reg.borneoActivoDeg || 0));
      const layLenMN = Math.min(2.2, Math.max(0.6, 1.2));
      const lay1 = E.puntoDestino(m.lat, m.lon, E.normalizarAngulo(wDir + 180 - angCenida), layLenMN);
      const lay2 = E.puntoDestino(m.lat, m.lon, E.normalizarAngulo(wDir + 180 + angCenida), layLenMN);
      L.polyline([[m.lat, m.lon], [lay1.lat, lay1.lon]], {
        color: "#0284c7", weight: 1.4, dashArray: "4 5", opacity: 0.72, interactive: false
      }).addTo(state.laylinesLayer);
      L.polyline([[m.lat, m.lon], [lay2.lat, lay2.lon]], {
        color: "#ea580c", weight: 1.4, dashArray: "4 5", opacity: 0.72, interactive: false
      }).addTo(state.laylinesLayer);
    });
  }

  function actualizarBarraEstado() {
    const bar = document.getElementById("plan-status-bar");
    const txt = document.getElementById("plan-status-text");
    const btnRep = document.getElementById("plan-btn-report-sim");
    if (!bar || !txt) return;

    if (state.pronosticoAviso && state.modo !== "ficticio") {
      bar.classList.add("is-warn");
      txt.textContent = state.pronosticoAviso;
    } else {
      bar.classList.remove("is-warn");
      if (state.modo === "simular") {
        txt.textContent =
          "Modo Simular: elegí Origen y Destino y tocá «Simular derrota óptima». Luego podés arrastrar cualquier círculo de virada para ajustarla.";
      } else if (state.modo === "manual") {
        txt.textContent =
          "Modo Creá tu viaje: hacé clic en el mapa para ir marcando puntos de virada usando pronóstico real, mareas SHN y corrientes de carta.";
      } else if (state.modo === "regata") {
        const accion = state.regata.modoClick === "largada" ? "fijar la Línea de Largada" : state.regata.modoClick === "llegada" ? "fijar la Línea de Llegada" : "agregar una Boya de recorrido";
        txt.textContent =
          `Modo Regatas: cargá una regata conocida del Río de la Plata o hacé clic en la carta para ${accion}. Luego tocá «Simular regata» para ver laylines y táctica.`;
      } else {
        txt.textContent =
          "Escenario ficticio: ajustá viento, corriente y marea arriba, y hacé clic en el mapa para armar tu derrota o probar una simulación.";
      }
    }
    if (btnRep) {
      btnRep.hidden = state.piernas.length === 0;
    }
  }

  // ---- Cambio de estilo base de carta (SHN H-118 / OSM / Satélite) ----
  function cambiarBaseCarta(tipo) {
    if (!state.map) return;
    state.baseCarta = tipo;
    if (state.baseLayerActiva) {
      state.map.removeLayer(state.baseLayerActiva);
      state.baseLayerActiva = null;
    }
    const shell = document.getElementById("plan-map-shell");
    if (shell) {
      shell.classList.toggle("is-osm-base", tipo === "osm");
    }

    if (tipo === "shn" && window.HorizonteCartaSHN) {
      state.baseLayerActiva = window.HorizonteCartaSHN.crearCapaCartaSHN(state.region, () => ({
        modoNoche: state.modoNoche,
        batimetria: state.capasVisibles.batimetria
      }));
    } else if (tipo === "sat") {
      state.baseLayerActiva = window.L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        {
          attribution: "Imagen Satelital Esri · Capas náuticas Horizonte Náutico",
          maxZoom: 17,
          keepBuffer: 4,
          updateWhenZooming: false
        }
      );
    } else {
      state.baseLayerActiva = window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap · Capas náuticas Horizonte Náutico",
        maxZoom: 18,
        keepBuffer: 4,
        updateWhenZooming: false
      });
    }
    state.baseLayerActiva.addTo(state.map);
    if (state.baseLayerActiva.bringToBack) state.baseLayerActiva.bringToBack();

    document.querySelectorAll("[data-basemap]").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.basemap === tipo);
    });
  }

  let lastZoomVisualKey = "";
  let isDraggingMap = false;
  let coordsRafId = null;
  let lastCursorLatLng = null;

  function actualizarClaseZoomMapa(forzar = false) {
    if (!state.map) return;
    const z = state.map.getZoom();
    const shell = document.getElementById("plan-map-shell");
    if (shell) {
      shell.classList.toggle("zoom-low", z < 10.2);
      shell.classList.toggle("zoom-mid", z >= 10.2 && z < 12.2);
      shell.classList.toggle("zoom-high", z >= 12.2);
    }
    const tierSondas = z >= 11.4 ? 3 : z >= 9.7 ? 2 : 1;
    const tierBoyas = z >= 11.4 ? 3 : z >= 10.2 ? 2 : 1;
    const tierEtiq = Math.floor(z * 2) / 2;
    const key = `${tierSondas}_${tierBoyas}_${tierEtiq}`;
    if (!forzar && key === lastZoomVisualKey) return;
    lastZoomVisualKey = key;
    renderSondasFondosYEtiquetasPorZoom();
    actualizarBoyasLateralesPorZoom();
  }

  // ---- Inicialización del Mapa Leaflet GPS ----
  function inicializarMapa() {
    if (!window.L) {
      mostrarToast("No se pudo cargar la librería de mapa (Leaflet). Revisá tu conexión.");
      return;
    }

    const centro = state.region?.centro || [-34.68, -57.35];
    const zoomInit = state.region?.zoom_inicial || 9.2;

    state.map = window.L.map("plan-map", {
      center: centro,
      zoom: zoomInit,
      minZoom: 7.5,
      maxZoom: 16.5,
      preferCanvas: true,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 55,
      wheelDebounceTime: 16,
      inertia: true,
      inertiaDeceleration: 2100,
      inertiaMaxSpeed: 1800,
      easeLinearity: 0.2,
      zoomAnimation: true,
      fadeAnimation: true,
      markerZoomAnimation: true,
      bounceAtZoomLimits: false
    });
    state.svgRenderer = window.L.svg({ padding: 0.5 });

    // Carta base estilo SHN H-118 por defecto (batimetría calibrada + costas pixel-perfect)
    cambiarBaseCarta("shn");

    // Barra de escala gráfica en millas náuticas
    window.L.control.scale({ imperial: false, metric: true, position: "bottomleft" }).addTo(state.map);

    // Crear grupos de capas independientes
    Object.keys(CAPAS_DEFAULT).forEach((k) => {
      state.gruposMapa[k] = window.L.layerGroup();
      if (state.capasVisibles[k]) {
        state.gruposMapa[k].addTo(state.map);
      }
    });

    state.laylinesLayer = window.L.layerGroup().addTo(state.map);
    state.regataLayer = window.L.layerGroup().addTo(state.map);
    state.compareLayer = window.L.layerGroup().addTo(state.map);
    state.routeLayerGroup = window.L.layerGroup().addTo(state.map);
    state.hoverTrackLayer = window.L.layerGroup().addTo(state.map);
    state.boatNightLayer = window.L.layerGroup().addTo(state.map);
    state.rulerLayer = window.L.layerGroup().addTo(state.map);
    state.reportesLayer = window.L.layerGroup().addTo(state.map);

    // Eventos del mapa: cursor Lat/Lon con throttle rAF (sin trabajo durante arrastre)
    state.map.on("dragstart zoomstart", () => {
      isDraggingMap = true;
    });
    state.map.on("dragend", () => {
      isDraggingMap = false;
    });

    state.map.on("mousemove", (ev) => {
      if (isDraggingMap) return;
      lastCursorLatLng = ev.latlng;
      if (coordsRafId) return;
      coordsRafId = window.requestAnimationFrame(() => {
        coordsRafId = null;
        if (!lastCursorLatLng || isDraggingMap) return;
        const E = window.HorizonteEstima;
        const el = document.getElementById("plan-coords-pill");
        if (el) {
          const prof = window.HorizonteCartaSHN ? window.HorizonteCartaSHN.profundidadEn(lastCursorLatLng.lat, lastCursorLatLng.lng) : null;
          const profTxt = Number.isFinite(prof) ? ` · ~${prof.toFixed(1)}m` : "";
          el.textContent = `${E.formatoCoordNautica(lastCursorLatLng.lat, true)} · ${E.formatoCoordNautica(lastCursorLatLng.lng, false)}${profTxt}`;
        }
      });
    });

    // Separar moveend de zoomend: el paneo jamás reconstruye marcadores ni capas DOM
    state.map.on("moveend", () => {
      isDraggingMap = false;
      actualizarIndicadorEscala();
      if (state.capasVisibles.grilla) dibujarGrillaLatLon();
    });

    state.map.on("zoomend", () => {
      isDraggingMap = false;
      actualizarIndicadorEscala();
      actualizarClaseZoomMapa(false);
      if (state.capasVisibles.grilla) dibujarGrillaLatLon();
    });

    state.map.on("click", (ev) => {
      if (state.reglaActiva) {
        manejarClicRegla(ev.latlng);
        return;
      }
      if (inspectorFijado && state.modo === "simular") {
        cerrarFichaLateral();
      }
      const lat = Number(ev.latlng.lat.toFixed(5));
      const lon = Number(ev.latlng.lng.toFixed(5));

      if (state.modo === "regata") {
        const w = consultarVientoEnHora(lat, lon, state.fechaZarpada);
        if (state.regata.modoClick === "largada") {
          const lin = crearLineaPerpendicular(lat, lon, w.dir, 0.08);
          state.regata.largada = { nombre: "Largada", lat, lon, ...lin };
          state.regata.modoClick = "marca";
          mostrarToast("Línea de Largada fijada. Ahora hacé clic para marcar las Boyas del recorrido.");
        } else if (state.regata.modoClick === "llegada") {
          const lin = crearLineaPerpendicular(lat, lon, w.dir, 0.08);
          state.regata.llegada = { nombre: "Llegada", lat, lon, ...lin };
          mostrarToast("Línea de Llegada fijada. Tocá «Simular regata» para calcular táctica y laylines.");
        } else {
          const num = state.regata.marcas.length + 1;
          state.regata.marcas.push({ nombre: `Boya ${num}`, lat, lon, dejar_por: "babor" });
          mostrarToast(`Boya ${num} agregada (dejar por Babor). Podés cambiar el lado o arrastrarla.`);
        }
        renderControlesModo();
        dibujarCanchaRegata();
        return;
      }

      // En modo manual o ficticio, el clic agrega un punto de virada
      if (state.modo === "manual" || state.modo === "ficticio") {
        const n = state.waypoints.length;
        const nombre = n === 0 ? "Salida" : `Virada ${n}`;
        state.waypoints.push({ lat, lon, nombre });
        state.isocronas = [];
        recalcularDerrota();
      }
    });

    poblarCapasMapa();
    actualizarClaseZoomMapa(true);
    actualizarIndicadorEscala();
    renderListaCartasEscala("");
  }

  // ---- Escala Cartográfica Discreta + Selector de Cartas ----
  function calcularEscalaActual() {
    if (!state.map) return 250000;
    const lat = state.map.getCenter().lat;
    const zoom = state.map.getZoom();
    const metrosPorPx = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);
    // 96 DPI estándar -> 0.0254 m / 96 px
    const escala = metrosPorPx / (0.0254 / 96);
    return Math.round(escala);
  }

  function zoomParaEscala(escalaObjetivo, lat) {
    const metrosPorPx = escalaObjetivo * (0.0254 / 96);
    const val = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / metrosPorPx;
    return Math.max(7.5, Math.min(16.5, Math.log2(val)));
  }

  function actualizarIndicadorEscala() {
    const btn = document.getElementById("plan-scale-btn");
    if (!btn) return;
    const esc = calcularEscalaActual();
    const redondeada = esc >= 10000 ? Math.round(esc / 1000) * 1000 : Math.round(esc / 500) * 500;
    btn.textContent = `1 : ${redondeada.toLocaleString("es-AR")}`;
  }

  function renderListaCartasEscala(filtro) {
    const listEl = document.getElementById("plan-chart-list");
    if (!listEl || !state.region) return;
    const q = String(filtro || "").trim().toLowerCase();
    const cartas = (state.region.cartas || []).filter((c) => {
      if (!q) return true;
      return `${c.organismo} ${c.codigo} ${c.titulo} ${c.escala}`.toLowerCase().includes(q);
    });

    let html = "";
    // Si escribió un número de escala (ej. 50000 o 1:80000)
    const numMatch = q.replace(/[^0-9]/g, "");
    if (numMatch.length >= 4) {
      const escNum = Number(numMatch);
      if (escNum >= 5000 && escNum <= 2000000) {
        html += `<button type="button" class="plan-chart-item" data-apply-scale="${escNum}">
          <span>Aplicar escala personalizada</span>
          <span class="plan-chart-scale-tag">1 : ${escNum.toLocaleString("es-AR")}</span>
        </button>`;
      }
    }

    html += cartas
      .map(
        (c) => `
      <button type="button" class="plan-chart-item" data-chart-code="${esc(c.codigo)}">
        <span><strong>${esc(c.organismo)} ${esc(c.codigo)}</strong> · ${esc(c.titulo)}</span>
        <span class="plan-chart-scale-tag">1 : ${Number(c.escala || 0).toLocaleString("es-AR")}</span>
      </button>`
      )
      .join("");

    listEl.innerHTML = html || `<p style="font-size:0.78rem;color:#64748b;padding:4px;">Sin cartas coincidentes.</p>`;

    listEl.querySelectorAll("[data-apply-scale]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const esc = Number(btn.dataset.applyScale);
        const lat = state.map.getCenter().lat;
        state.map.setZoom(zoomParaEscala(esc, lat));
        document.getElementById("plan-scale-popover").hidden = true;
      });
    });

    listEl.querySelectorAll("[data-chart-code]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const carta = state.region.cartas.find((x) => x.codigo === btn.dataset.chartCode);
        if (!carta) return;
        const centrar = document.getElementById("plan-scale-center-chk")?.checked;
        const targetLat = centrar && carta.centro ? carta.centro[0] : state.map.getCenter().lat;
        const z = zoomParaEscala(carta.escala, targetLat);
        if (centrar && carta.centro) {
          state.map.setView(carta.centro, z);
        } else {
          state.map.setZoom(z);
        }
        document.getElementById("plan-scale-popover").hidden = true;
        mostrarToast(`Escala ajustada a ${carta.organismo} ${carta.codigo} (1:${carta.escala.toLocaleString("es-AR")})`);
      });
    });
  }

  // ---- Capas Náuticas Vectoriales (100% Granulares + Hover en Boyas + Modo Noche IALA) ----
  function claseColorPin(sn) {
    if (sn.capa === "faros") return "c-faro";
    if (sn.capa === "pecios") return "c-wreck";
    if (sn.tipo.includes("isolated_danger")) return "c-danger";
    if (sn.tipo.includes("safe_water")) return "c-safe";
    if (sn.tipo.includes("cardinal")) return "c-cardinal";
    if (sn.tipo.includes("special")) return "c-yellow";
    if (sn.color.includes("red") && !sn.color.includes("green")) return "c-red";
    if (sn.color.includes("green")) return "c-green";
    return "c-yellow";
  }

  function claseAnimacionLuz(luz) {
    if (!luz) return { anim: "anim-fl1", dur: 5, halo: "halo-W" };
    const ch = String(luz.caracter || "Fl");
    const gr = String(luz.grupo || "");
    const col = String(luz.color || "W");
    const dur = Math.max(1.2, Number(luz.periodo || 5));
    const halo = `halo-${["W", "R", "G", "Y"].includes(col) ? col : "W"}`;

    if (ch.includes("Al")) return { anim: "anim-alwr", dur, halo };
    if (ch === "Iso") return { anim: "anim-iso", dur, halo };
    if (ch === "Mo") return { anim: "anim-moa", dur, halo };
    if (gr.includes("6")) return { anim: "anim-q6", dur, halo };
    if (gr === "4") return { anim: "anim-fl4", dur, halo };
    if (gr === "3") return { anim: "anim-fl3", dur, halo };
    if (gr === "2") return { anim: "anim-fl2", dur, halo };
    return { anim: "anim-fl1", dur, halo };
  }

  // ---- Panel Traslúcido Lateral (entre HUD Corriente y Escala) ----
  let inspectorFijado = false;
  let inspectorHideTimer = null;

  function mostrarPreviewLateral(titulo, subtitulo, bodyHtml) {
    if (inspectorFijado) return;
    window.clearTimeout(inspectorHideTimer);
    const drawer = document.getElementById("plan-inspector-drawer");
    const tEl = document.getElementById("plan-inspector-title");
    const sEl = document.getElementById("plan-inspector-sub");
    const bEl = document.getElementById("plan-inspector-body");
    if (!drawer || !tEl || !bEl) return;
    tEl.textContent = titulo || "Información Náutica";
    if (sEl) sEl.textContent = subtitulo || "";
    bEl.innerHTML = `${bodyHtml || ""}<div class="plan-insp-hint">Clic para fijar y ver más información</div>`;
    drawer.classList.add("is-preview");
    drawer.classList.remove("is-pinned");
    drawer.hidden = false;
  }

  function programarOcultarPreview() {
    if (inspectorFijado) return;
    window.clearTimeout(inspectorHideTimer);
    inspectorHideTimer = window.setTimeout(() => {
      if (!inspectorFijado) {
        const drawer = document.getElementById("plan-inspector-drawer");
        if (drawer) drawer.hidden = true;
      }
    }, 130);
  }

  function abrirFichaLateral(titulo, subtitulo, bodyHtml) {
    window.clearTimeout(inspectorHideTimer);
    inspectorFijado = true;
    const drawer = document.getElementById("plan-inspector-drawer");
    const tEl = document.getElementById("plan-inspector-title");
    const sEl = document.getElementById("plan-inspector-sub");
    const bEl = document.getElementById("plan-inspector-body");
    if (!drawer || !tEl || !bEl) return;
    tEl.textContent = titulo || "Ficha Náutica";
    if (sEl) sEl.textContent = subtitulo || "";
    bEl.innerHTML = bodyHtml || "";
    drawer.classList.remove("is-preview");
    drawer.classList.add("is-pinned");
    drawer.hidden = false;
  }

  function cerrarFichaLateral() {
    window.clearTimeout(inspectorHideTimer);
    inspectorFijado = false;
    const drawer = document.getElementById("plan-inspector-drawer");
    if (drawer) {
      drawer.classList.remove("is-pinned", "is-preview");
      drawer.hidden = true;
    }
  }

  function vincularPanelInfo(layer, { preview, detalle, onHover, onClick }) {
    if (!layer) return layer;
    layer.on("mouseover", () => {
      if (typeof onHover === "function") onHover();
      if (typeof preview === "function") {
        const p = preview();
        if (p) mostrarPreviewLateral(p.titulo, p.subtitulo, p.html);
      }
    });
    layer.on("mouseout", () => {
      programarOcultarPreview();
    });
    layer.on("click", (ev) => {
      if (window.L && ev) window.L.DomEvent.stopPropagation(ev);
      if (typeof detalle === "function") {
        const d = detalle();
        if (d) abrirFichaLateral(d.titulo, d.subtitulo, d.html);
      }
      if (typeof onClick === "function") onClick(ev);
    });
    return layer;
  }

  function datosPreviewSenal(sn) {
    const luzTxt = sn.ciega ? "Ciega (sin luz)" : (sn.luz?.texto || "Luminosa");
    return {
      titulo: sn.nombre,
      subtitulo: `${sn.tipo.replace(/_/g, " ")}${sn.categoria ? ` · ${sn.categoria}` : ""}`,
      html: `<div class="plan-insp-grid">
        <div class="plan-insp-kv"><span>Luz / Ritmo</span><strong>${esc(luzTxt)}</strong></div>
        <div class="plan-insp-kv"><span>Tipo IALA-B</span><strong>${esc(sn.capa)}</strong></div>
      </div>`
    };
  }

  function abrirFichaSenal(sn) {
    const E = window.HorizonteEstima;
    const luzTxt = sn.ciega ? "Ciega (sin luz nocturna)" : (sn.luz?.texto || "Luminosa");
    const body = `
      <div class="plan-insp-grid">
        <div class="plan-insp-kv"><span>Tipo IALA-B</span><strong>${esc(sn.tipo.replace(/_/g, " "))}</strong></div>
        <div class="plan-insp-kv"><span>Luz / Ritmo</span><strong>${esc(luzTxt)}</strong></div>
        <div class="plan-insp-kv"><span>Latitud</span><strong>${E.formatoCoordNautica(sn.lat, true)}</strong></div>
        <div class="plan-insp-kv"><span>Longitud</span><strong>${E.formatoCoordNautica(sn.lon, false)}</strong></div>
      </div>
      ${sn.topmark ? `<div class="plan-insp-sec"><h5>Marca de tope / Estructura</h5><div>${esc(sn.topmark)}</div></div>` : ""}
      <div class="plan-insp-sec"><h5>Interpretación náutica</h5><div>${esc(sn.ayuda)}</div></div>
    `;
    abrirFichaLateral(sn.nombre, sn.categoria ? `Señal ${sn.categoria}` : "Señalización IALA Región B", body);
  }

  function datosPreviewBorde(p) {
    const E = window.HorizonteEstima;
    const w1 = p.desde.nombre || `WP${p.indice + 1}`;
    const w2 = p.hasta.nombre || `WP${p.indice + 2}`;
    const aviso = p.alertas.length
      ? `<div class="plan-insp-warn">⚠ ${esc(p.alertas[0])}</div>`
      : p.peligros.length
        ? `<div class="plan-insp-warn">⚠ ${p.peligros.length} peligro(s): ${esc(p.peligros[0])}</div>`
        : `<div class="plan-insp-ok">✓ Margen limpio · ${esc(p.amura.texto)}</div>`;
    return {
      titulo: `Borde ${p.indice + 1}: ${w1} → ${w2}`,
      subtitulo: p.es_nocturno ? "Tramo nocturno 🌙" : "Resumen del borde",
      html: `
        <div class="plan-insp-grid">
          <div class="plan-insp-kv"><span>Rv / Rm</span><strong>${E.formatoGrados(p.rv)} / ${E.formatoGrados(p.rm)}</strong></div>
          <div class="plan-insp-kv"><span>SOG / Dist.</span><strong>${p.sog} kt · ${p.distancia_mn} MN</strong></div>
          <div class="plan-insp-kv"><span>Tiempo / ETA</span><strong>${E.formatoDuracion(p.duracion_h)} (${E.formatoHoraLocal(p.eta)})</strong></div>
          <div class="plan-insp-kv"><span>Calado det.</span><strong>${p.calado_determinante_m.toFixed(2)} m</strong></div>
        </div>
        ${aviso}`
    };
  }

  function abrirFichaBorde(p) {
    const E = window.HorizonteEstima;
    const w1 = p.desde.nombre || `WP${p.indice + 1}`;
    const w2 = p.hasta.nombre || `WP${p.indice + 2}`;
    const pelLista = p.peligros.length
      ? `<div class="plan-insp-warn"><strong>Peligros / Atención (${p.peligros.length}):</strong><ul style="margin:4px 0 0;padding-left:15px;">${p.peligros.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`
      : `<div class="plan-insp-ok">Sin peligros inmediatos dentro del margen de respeto (${state.veleroActivo.margen_respeto_mn} MN).</div>`;
    const alertHtml = p.alertas.length
      ? `<div class="plan-insp-warn"><strong>⚠ Alertas del borde:</strong> ${p.alertas.map(esc).join(" ")}</div>`
      : "";
    const senHtml = (p.senales_cercanas || []).length
      ? `<div class="plan-insp-sec"><h5>Señales cercanas al borde</h5><ul style="margin:2px 0 0;padding-left:15px;">${p.senales_cercanas.slice(0, 6).map((s) => `<li><strong>${esc(s.nombre)}</strong> (${s.dist_mn} MN · ${esc(s.banda)} · ${esc(s.luz)})</li>`).join("")}</ul></div>`
      : "";

    const body = `
      <div class="plan-insp-grid">
        <div class="plan-insp-kv"><span>Rv / Rm (Proa)</span><strong>${E.formatoGrados(p.rv)} / ${E.formatoGrados(p.rm)}</strong></div>
        <div class="plan-insp-kv"><span>COG (Fondo)</span><strong>${E.formatoGrados(p.cog)}</strong></div>
        <div class="plan-insp-kv"><span>Vel. Fondo (SOG)</span><strong>${p.sog} kt (Vp ${p.vp})</strong></div>
        <div class="plan-insp-kv"><span>Distancia</span><strong>${p.distancia_mn} MN</strong></div>
        <div class="plan-insp-kv"><span>Duración / ETA</span><strong>${E.formatoDuracion(p.duracion_h)} · ${E.formatoHoraLocal(p.eta)}</strong></div>
        <div class="plan-insp-kv"><span>Calado determ.</span><strong>${p.calado_determinante_m.toFixed(2)} m</strong></div>
      </div>
      <div class="plan-insp-sec">
        <h5>Viento, Corriente y Estima</h5>
        <div><strong>Propulsión:</strong> ${esc(p.amura.texto)} · Abatimiento ${p.abatimiento_deg}°</div>
        <div><strong>Viento real:</strong> ${p.viento.kt} kt${p.viento.gusts ? ` (ráfagas ${p.viento.gusts} kt)` : ""} del ${E.direccionCardinal(p.viento.dir)} (${E.formatoGrados(p.viento.dir)})${p.viento.ola_m ? ` · Ola est. ${p.viento.ola_m} m` : ""}</div>
        ${p.viento.pressure ? `<div><strong>Meteo:</strong> ${p.viento.climaIcono || ""} ${esc(p.viento.climaTexto || "")} · Presión ${p.viento.pressure} hPa</div>` : ""}
        <div><strong>Corriente:</strong> ${p.corriente.kt} kt hacia ${E.formatoGrados(p.corriente.dir)} (${esc(p.corriente.estado)})</div>
        <div><strong>Sonda mín. + Marea:</strong> ${p.sonda_min_prs_m.toFixed(1)} m + ${p.marea.altura_m >= 0 ? "+" : ""}${p.marea.altura_m.toFixed(2)} m</div>
      </div>
      <div class="plan-insp-sec">
        <h5>Fondo y Cartas Oficiales</h5>
        <div><strong>Calidad de fondo:</strong> ${esc(p.calidad_fondo)}</div>
        <div><strong>Cartas ref.:</strong> ${esc(p.cartas.join(", "))}</div>
      </div>
      ${pelLista}
      ${alertHtml}
      ${senHtml}
      <div class="plan-insp-actions">
        <button type="button" class="plan-btn plan-btn-navy plan-btn-sm" id="plan-insp-btn-triangulo">Ver Triángulo abajo</button>
        <button type="button" class="plan-btn plan-btn-danger plan-btn-sm" id="plan-insp-btn-report">Reportar error</button>
      </div>
    `;
    abrirFichaLateral(`Borde ${p.indice + 1}: ${w1} → ${w2}`, p.es_nocturno ? "Tramo nocturno 🌙 · Doble clic en línea inserta virada" : "Doble clic en la línea para insertar una virada", body);

    const btnTri = document.getElementById("plan-insp-btn-triangulo");
    if (btnTri) {
      btnTri.addEventListener("click", () => {
        const tri = document.getElementById("plan-triangulo-container");
        if (tri) tri.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
    const btnRep = document.getElementById("plan-insp-btn-report");
    if (btnRep) {
      btnRep.addEventListener("click", () => {
        state.piernaSeleccionadaIdx = p.indice;
        abrirModalReporte();
      });
    }
  }

  function renderSondasFondosYEtiquetasPorZoom() {
    if (!state.map || !state.region) return;
    const L = window.L;
    const z = state.map.getZoom();
    const maxTier = z >= 11.4 ? 3 : z >= 9.7 ? 2 : 1;

    // 4. Sondas puntuales estilo SHN (entero + decímetro subíndice, filtradas por zoom)
    const gSondas = state.gruposMapa.sondas;
    if (gSondas) {
      gSondas.clearLayers();
      const fmtSonda = window.HorizonteCartaSHN?.formatoSondaSHN;
      (state.region.sondas || []).forEach((s) => {
        if ((s.z || 1) > maxTier) return;
        const inner = fmtSonda ? fmtSonda(s.m) : s.m.toFixed(1);
        const icon = L.divIcon({
          className: "",
          html: `<div class="sonda-shn">${inner}</div>`,
          iconSize: [24, 14],
          iconAnchor: [12, 7]
        });
        L.marker([s.lat, s.lon], { icon, interactive: false }).addTo(gSondas);
      });
    }

    // 5. Calidad de fondo estilo SHN (itálica sepia/ámbar, filtrada por zoom + tooltip de tenedero)
    const gFondo = state.gruposMapa.calidad_fondo;
    if (gFondo) {
      gFondo.clearLayers();
      (state.region.calidad_fondos || []).forEach((f) => {
        if ((f.z || 1) > maxTier) return;
        const icon = L.divIcon({
          className: "",
          html: `<div class="fondo-shn">${esc(f.codigo_es)}</div>`,
          iconSize: [38, 14],
          iconAnchor: [19, 7]
        });
        const m = L.marker([f.lat, f.lon], { icon });
        vincularPanelInfo(m, {
          preview: () => ({
            titulo: `Calidad de Fondo · ${f.codigo_es}`,
            subtitulo: f.nombre,
            html: `<div><strong>Tenedero:</strong> ${esc(f.tenedero || "Consultar")}</div>`
          }),
          detalle: () => ({
            titulo: `Calidad de Fondo · ${f.codigo_es}`,
            subtitulo: f.nombre,
            html: `<div class="plan-insp-grid">
              <div class="plan-insp-kv"><span>Carta SHN (ES)</span><strong>${esc(f.codigo_es)}</strong></div>
              <div class="plan-insp-kv"><span>Carta INT-1 (EN)</span><strong>${esc(f.codigo_en)}</strong></div>
            </div>
            ${f.tenedero ? `<div class="plan-insp-sec"><h5>Calidad para fondeo (Tenedero)</h5><div>${esc(f.tenedero)}</div></div>` : ""}`
          })
        });
        m.addTo(gFondo);
      });
    }

    // Etiquetas náuticas limpias de la carta (reemplazan el ruido de calles OSM)
    const gEt = state.gruposMapa.etiquetas_carta;
    if (gEt) {
      gEt.clearLayers();
      (state.region.etiquetas_carta || []).forEach((et) => {
        if (z < (et.z_min || 8.0)) return;
        const tipoLimpio = String(et.tipo || "ciudad").replace(/[^a-z0-9_-]/gi, "");
        const icon = L.divIcon({
          className: "",
          html: `<div class="shn-chart-label t-${tipoLimpio}">${esc(et.texto)}</div>`,
          iconSize: [140, 16],
          iconAnchor: [70, 8]
        });
        L.marker([et.lat, et.lon], { icon, interactive: false }).addTo(gEt);
      });
    }
  }

  function actualizarBoyasLateralesPorZoom() {
    if (!state.map || !state.gruposMapa.boyas_laterales) return;
    const grupo = state.gruposMapa.boyas_laterales;
    const z = state.map.getZoom();
    (state.boyasLateralesPool || []).forEach((item) => {
      const debeVer = z >= item.minZoom;
      if (debeVer && !item.added) {
        grupo.addLayer(item.marker);
        item.added = true;
      } else if (!debeVer && item.added) {
        grupo.removeLayer(item.marker);
        item.added = false;
      }
    });
  }

  function poblarCapasMapa() {
    if (!state.map || !state.region) return;
    const L = window.L;
    const E = window.HorizonteEstima;
    const SHN = window.HorizonteCartaSHN;

    // 1. Bancos y bajos fondos (estilo contorno SHN, sutil porque la batimetría ya los tiñe)
    const gBancos = state.gruposMapa.bancos;
    gBancos.clearLayers();
    (state.region.bancos_peligros || []).forEach((b) => {
      const esMuyPlayo = b.sonda_prs_m <= 1.2;
      const poly = L.polygon(b.poligono, {
        color: esMuyPlayo ? "#b91c1c" : "#1d6fa5",
        weight: 1.25,
        dashArray: "4 3",
        fillColor: esMuyPlayo ? "#fca5a5" : "#7dd3fc",
        fillOpacity: esMuyPlayo ? 0.22 : 0.12
      });
      vincularPanelInfo(poly, {
        preview: () => ({
          titulo: b.nombre,
          subtitulo: "Banco / Bajo fondo · SHN",
          html: `<div class="plan-insp-grid">
            <div class="plan-insp-kv"><span>Sonda PRS</span><strong>${b.sonda_prs_m.toFixed(1)} m</strong></div>
            <div class="plan-insp-kv"><span>Fondo</span><strong>${esc(b.fondo)}</strong></div>
          </div>`
        }),
        detalle: () => ({
          titulo: b.nombre,
          subtitulo: "Banco / Bajo fondo · Carta SHN",
          html: `<div class="plan-insp-grid">
            <div class="plan-insp-kv"><span>Sonda ref. PRS</span><strong>${b.sonda_prs_m.toFixed(1)} m</strong></div>
            <div class="plan-insp-kv"><span>Calidad de fondo</span><strong>${esc(b.fondo)}</strong></div>
          </div>
          <div class="plan-insp-warn">${esc(b.descripcion)}</div>`
        })
      });
      poly.addTo(gBancos);
    });

    // 1b. REFULADOS DE LOS CANALES (Zonas de depósito de dragado — simbología SHN magenta/borgoña)
    const gRef = state.gruposMapa.refulados;
    if (gRef) {
      gRef.clearLayers();
      (state.region.refulados || []).forEach((r) => {
        const poly = L.polygon(r.poligono, {
          renderer: state.svgRenderer,
          color: "#9d174d",
          weight: 1.7,
          dashArray: "5 3",
          fillColor: "#be185d",
          fillOpacity: 0.28,
          className: "shn-refulado-poly"
        });
        vincularPanelInfo(poly, {
          preview: () => ({
            titulo: `⚠ ${r.nombre}`,
            subtitulo: r.canal_asociado || "Refulado / Depósito de dragado",
            html: `<div class="plan-insp-grid">
              <div class="plan-insp-kv"><span>Sonda PRS</span><strong>&lt; ${r.sonda_prs_m.toFixed(1)} m</strong></div>
              <div class="plan-insp-kv"><span>Sedimento</span><strong>${esc(r.fondo.split("(")[0].trim())}</strong></div>
            </div>`
          }),
          detalle: () => ({
            titulo: r.nombre,
            subtitulo: r.canal_asociado || "Zona de depósito de dragado SHN",
            html: `<div class="plan-insp-grid">
              <div class="plan-insp-kv"><span>Sonda máx. PRS</span><strong>&lt; ${r.sonda_prs_m.toFixed(1)} m</strong></div>
              <div class="plan-insp-kv"><span>Sedimento</span><strong>${esc(r.fondo)}</strong></div>
            </div>
            <div class="plan-insp-warn">${esc(r.aviso)}</div>`
          })
        });
        poly.addTo(gRef);

        // Etiqueta discreta "REFULADO" en el centroide del polígono
        if (r.poligono?.length) {
          const cLat = r.poligono.reduce((a, p) => a + p[0], 0) / r.poligono.length;
          const cLon = r.poligono.reduce((a, p) => a + p[1], 0) / r.poligono.length;
          L.marker([cLat, cLon], {
            interactive: false,
            icon: L.divIcon({
              className: "",
              html: `<div class="shn-refulado-label">REFULADO</div>`,
              iconSize: [58, 14],
              iconAnchor: [29, 7]
            })
          }).addTo(gRef);
        }
      });
    }

    // 2. Canales de navegación (corredor dragado blanco/lila + eje punteado estilo SHN)
    const gCanales = state.gruposMapa.canales;
    gCanales.clearLayers();
    (state.region.canales || []).forEach((c) => {
      // Halo claro simulando solera dragada + traza oficial
      if (c.trafico_comercial) {
        L.polyline(c.traza, {
          color: "#ffffff",
          weight: 7,
          opacity: 0.55,
          interactive: false
        }).addTo(gCanales);
      }
      const line = L.polyline(c.traza, {
        color: c.trafico_comercial ? "#7c3aed" : "#0284c7",
        weight: c.trafico_comercial ? 2.4 : 2.1,
        dashArray: c.trafico_comercial ? "7 5" : "4 4",
        opacity: 0.8
      });
      vincularPanelInfo(line, {
        preview: () => ({
          titulo: c.nombre,
          subtitulo: c.trafico_comercial ? "Canal comercial · Alta precaución" : "Canal / Paso deportivo",
          html: `<div class="plan-insp-grid">
            <div class="plan-insp-kv"><span>Prof. det. PRS</span><strong>${c.sonda_prs_m.toFixed(1)} m ${c.sonda_prs_m >= 9 ? "(" + Math.round(c.sonda_prs_m * 3.281) + " pies)" : ""}</strong></div>
            <div class="plan-insp-kv"><span>Tráfico</span><strong>${c.trafico_comercial ? "Mercante" : "Deportivo"}</strong></div>
          </div>`
        }),
        detalle: () => ({
          titulo: c.nombre,
          subtitulo: c.trafico_comercial ? "Canal dragado de tráfico comercial" : "Canal / Paso deportivo",
          html: `<div class="plan-insp-grid">
            <div class="plan-insp-kv"><span>Determinante PRS</span><strong>${c.sonda_prs_m.toFixed(1)} m ${c.sonda_prs_m >= 9 ? "(" + Math.round(c.sonda_prs_m * 3.281) + " pies)" : ""}</strong></div>
            <div class="plan-insp-kv"><span>Tráfico</span><strong>${c.trafico_comercial ? "Ultramar / Ferries" : "Deportivo"}</strong></div>
          </div>
          <div class="${c.trafico_comercial ? "plan-insp-warn" : "plan-insp-ok"}">${esc(c.nota)}</div>`
        })
      });
      line.addTo(gCanales);
    });

    // 2b. Cables submarinos, Emisarios y Fondeaderos oficiales
    const gCab = state.gruposMapa.cables_fondeaderos;
    if (gCab) {
      gCab.clearLayers();
      (state.region.cables_zonas || []).forEach((cb) => {
        const line = L.polyline(cb.coords, {
          color: cb.tipo === "cable" ? "#a21caf" : "#c026d3",
          weight: 2,
          dashArray: cb.tipo === "cable" ? "2 5" : "6 3 2 3",
          opacity: 0.78
        });
        vincularPanelInfo(line, {
          preview: () => ({
            titulo: cb.nombre,
            subtitulo: cb.tipo === "cable" ? "Cable Submarino" : "Emisario / Toma Subfluvial",
            html: `<div class="plan-insp-warn">Prohibido fondear en la franja</div>`
          }),
          detalle: () => ({
            titulo: cb.nombre,
            subtitulo: cb.tipo === "cable" ? "Cable Submarino · Carta SHN" : "Emisario / Toma Subfluvial · Carta SHN",
            html: `<div class="plan-insp-warn">${esc(cb.aviso)}</div>`
          })
        });
        line.addTo(gCab);
      });
      (state.region.fondeaderos || []).forEach((fd) => {
        const m = L.marker([fd.lat, fd.lon], {
          icon: L.divIcon({
            className: "",
            html: `<div class="shn-anchor-pin" title="${esc(fd.nombre)}">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="5" r="2"/>
                <line x1="12" y1="7" x2="12" y2="20"/>
                <line x1="8.5" y1="10" x2="15.5" y2="10"/>
                <path d="M5.5 14.5 C6.5 18.8 9.2 20.5 12 20.5 C14.8 20.5 17.5 18.8 18.5 14.5"/>
                <polyline points="4.5 16.5 5.5 14.2 7.8 15.2"/>
                <polyline points="19.5 16.5 18.5 14.2 16.2 15.2"/>
              </svg>
            </div>`,
            iconSize: [20, 20],
            iconAnchor: [10, 10]
          })
        });
        vincularPanelInfo(m, {
          preview: () => ({
            titulo: `⚓ ${fd.nombre}`,
            subtitulo: "Fondeadero oficial",
            html: `<div><strong>Fondo:</strong> ${esc(fd.fondo)}</div>`
          }),
          detalle: () => ({
            titulo: `⚓ ${fd.nombre}`,
            subtitulo: "Fondeadero · Carta SHN / SOHMA",
            html: `<div class="plan-insp-grid">
              <div class="plan-insp-kv"><span>Calidad de fondo</span><strong>${esc(fd.fondo)}</strong></div>
              <div class="plan-insp-kv"><span>Posición</span><strong>${E.formatoCoordNautica(fd.lat, true)}</strong></div>
            </div>
            <div class="plan-insp-ok">${esc(fd.nota)}</div>`
          })
        });
        m.addTo(gCab);
      });
    }

    // 3. Isobatas / Veriles vectoriales
    const gIso = state.gruposMapa.isobatas;
    gIso.clearLayers();
    const coloresIso = { 1: "#c2410c", 2: "#2563eb", 3: "#0284c7", 5: "#1d4ed8", 10: "#1e3a8a" };
    (state.region.isobatas || []).forEach((iso) => {
      const col = coloresIso[iso.profundidad_m] || "#2563eb";
      const line = L.polyline(iso.coords, {
        color: col,
        weight: 1.35,
        opacity: 0.62
      });
      vincularPanelInfo(line, {
        preview: () => ({
          titulo: `Veril / Isobata ${iso.profundidad_m} m`,
          subtitulo: "Profundidad referida al PRS",
          html: `<div>${esc(iso.nombre)}</div>`
        }),
        detalle: () => ({
          titulo: `Veril / Isobata ${iso.profundidad_m} m (PRS)`,
          subtitulo: iso.nombre,
          html: `<div>Curva de igual profundidad al Plano de Reducción de Sondajes (0 de carta). Sumale la altura de marea del día para obtener la profundidad real.</div>`
        })
      });
      line.addTo(gIso);
    });

    // 4 y 5. Sondas SHN, calidad de fondo y etiquetas (progresivas por zoom)
    renderSondasFondosYEtiquetasPorZoom();

    // 6. Señales vectoriales interactivas con simbología INT-1 / IALA-B y densidad progresiva limpia por zoom (sin burbujas)
    ["boyas_laterales", "boyas_especiales", "faros", "pecios"].forEach((k) => state.gruposMapa[k].clearLayers());
    state.boyasLateralesPool = [];

    const visiblesLowCoords = [];
    const visiblesMidCoords = [];

    (state.senales || []).forEach((sn) => {
      const grupo = state.gruposMapa[sn.capa];
      if (!grupo) return;
      const animInfo = claseAnimacionLuz(sn.luz);
      const html = SHN
        ? SHN.crearHtmlSenalINT1(sn, animInfo)
        : `<div class="seamark-pin ${claseColorPin(sn)} ${sn.ciega ? "is-blind" : "is-lit"}"></div>`;

      const szW = sn.capa === "faros" ? 25 : 22;
      const szH = sn.capa === "faros" ? 25 : 20;
      const anchorX = sn.capa === "faros" ? 14 : 11;
      const anchorY = sn.capa === "faros" ? 15 : 16;
      const icon = L.divIcon({
        className: "",
        html,
        iconSize: [szW, szH],
        iconAnchor: [anchorX, anchorY]
      });
      const marker = L.marker([sn.lat, sn.lon], { icon });
      vincularPanelInfo(marker, {
        preview: () => datosPreviewSenal(sn),
        onClick: () => abrirFichaSenal(sn)
      });

      if (sn.capa === "boyas_laterales") {
        // Densidad progresiva estilo ECDIS/Navionics; las boyas UNEN oficiales (Costanero/Olivos/Núñez) aparecen completas al acercar a Zona Norte
        if (sn.es_unen) {
          state.boyasLateralesPool.push({ marker, minZoom: 9.8, added: false });
        } else {
          const cercaLow = visiblesLowCoords.some((p) => E.distanciaMN(sn.lat, sn.lon, p.lat, p.lon) < 2.2);
          let minZoom = 8.0;
          if (!cercaLow) {
            visiblesLowCoords.push({ lat: sn.lat, lon: sn.lon });
            visiblesMidCoords.push({ lat: sn.lat, lon: sn.lon });
            minZoom = 8.0;
          } else {
            const cercaMid = visiblesMidCoords.some((p) => E.distanciaMN(sn.lat, sn.lon, p.lat, p.lon) < 0.85);
            if (!cercaMid) {
              visiblesMidCoords.push({ lat: sn.lat, lon: sn.lon });
              minZoom = 10.2;
            } else {
              minZoom = 11.2;
            }
          }
          state.boyasLateralesPool.push({ marker, minZoom, added: false });
        }
      } else {
        marker.addTo(grupo);
      }
    });

    actualizarBoyasLateralesPorZoom();

    // 7. Encuadre de cartas SHN / SOHMA
    const gCartas = state.gruposMapa.encuadre_cartas;
    gCartas.clearLayers();
    (state.region.cartas || []).forEach((c) => {
      if (!c.bounds) return;
      const rect = L.rectangle(c.bounds, {
        color: "#db2777",
        weight: 1.2,
        dashArray: "6 5",
        fillOpacity: 0.03
      });
      vincularPanelInfo(rect, {
        preview: () => ({
          titulo: `${c.organismo} ${c.codigo}`,
          subtitulo: `Escala 1 : ${c.escala.toLocaleString("es-AR")}`,
          html: `<div>${esc(c.titulo)}</div>`
        }),
        detalle: () => ({
          titulo: `Carta Oficial ${c.organismo} ${c.codigo}`,
          subtitulo: `Escala 1 : ${c.escala.toLocaleString("es-AR")}`,
          html: `<div>${esc(c.titulo)}</div><div class="plan-insp-sec"><h5>Encuadre cartográfico</h5><div>Usá el selector de escala (abajo a la derecha) para ajustar el zoom exactamente a esta carta.</div></div>`
        })
      });
      rect.addTo(gCartas);
    });

    // 8. Rosas de los Vientos SHN (magenta, con Norte verdadero + Norte magnético rotado por Dm)
    const gRosa = state.gruposMapa.rosa_dm;
    gRosa.clearLayers();
    const rosas = state.region.rosas_vientos || [{ nombre: "Carta H-118", lat: -34.415, lon: -58.145 }];
    rosas.forEach((rv) => {
      const dmVal = E.declinacionMagnetica(rv.lat, rv.lon, state.fechaZarpada);
      const rosaHtml = SHN
        ? SHN.crearHtmlRosaVientos(dmVal, state.fechaZarpada.getFullYear(), rv.nombre)
        : `<div style="color:#9b2c7c;font-weight:800;font-size:11px;">Dm ${Math.abs(dmVal).toFixed(1)}°W</div>`;
      const rosaIcon = L.divIcon({
        className: "",
        html: rosaHtml,
        iconSize: [114, 114],
        iconAnchor: [57, 57]
      });
      L.marker([rv.lat, rv.lon], { icon: rosaIcon, interactive: false }).addTo(gRosa);
    });

    dibujarCapasEstaticasDinamicas();
    if (state.capasVisibles.grilla) dibujarGrillaLatLon();
  }

  function dibujarCapasEstaticasDinamicas() {
    if (!state.map || !state.region) return;
    const L = window.L;
    const E = window.HorizonteEstima;

    // Flechas de corriente de carta (actualizadas a la hora de zarpada!)
    const gCorr = state.gruposMapa.corrientes_carta;
    gCorr.clearLayers();
    (state.region.corrientes_carta || []).forEach((z) => {
      const c = consultarCorrienteEnHora(z.lat, z.lon, state.fechaZarpada);
      const html = `
        <div class="chart-current-arrow">
          <svg width="30" height="30" viewBox="0 0 24 24" style="transform:rotate(${c.dir}deg)">
            <line x1="12" y1="21" x2="12" y2="3" stroke="#0f4c81" stroke-width="2.8" stroke-linecap="round"/>
            <polyline points="6.5 9 12 3 17.5 9" fill="none" stroke="#0f4c81" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          <span class="chart-current-badge">${c.kt.toFixed(1)}kt</span>
        </div>`;
      const icon = L.divIcon({ className: "", html, iconSize: [40, 40], iconAnchor: [20, 20] });
      const m = L.marker([z.lat, z.lon], { icon });
      vincularPanelInfo(m, {
        preview: () => ({
          titulo: `Corriente · ${z.nombre}`,
          subtitulo: `Hora ref. ${E.formatoHoraLocal(state.fechaZarpada)} (${c.estado})`,
          html: `<div class="plan-insp-grid">
            <div class="plan-insp-kv"><span>Hacia</span><strong>${E.formatoGrados(c.dir)} (${E.direccionCardinal(c.dir)})</strong></div>
            <div class="plan-insp-kv"><span>Intensidad</span><strong>${c.kt} kt</strong></div>
          </div>`
        }),
        detalle: () => ({
          titulo: `Corriente de Carta · ${z.nombre}`,
          subtitulo: `Estación patrón: ${z.puerto_patron || "Buenos Aires"}`,
          html: `<div class="plan-insp-grid">
            <div class="plan-insp-kv"><span>Ahora (${E.formatoHoraLocal(state.fechaZarpada)})</span><strong>${E.formatoGrados(c.dir)} · ${c.kt} kt</strong></div>
            <div class="plan-insp-kv"><span>Estado marea</span><strong>${esc(c.estado)}</strong></div>
            <div class="plan-insp-kv"><span>Creciente pico</span><strong>${E.formatoGrados(z.creciente.dir)} · ${z.creciente.kt} kt</strong></div>
            <div class="plan-insp-kv"><span>Bajante pico</span><strong>${E.formatoGrados(z.bajante.dir)} · ${z.bajante.kt} kt</strong></div>
          </div>
          <div class="plan-insp-sec"><h5>Descarga fluvial neta</h5><div>Hacia ${E.formatoGrados(z.descarga_neta?.dir || 135)} · ${z.descarga_neta?.kt || 0.2} kt (constante hacia el mar).</div></div>`
        })
      });
      m.addTo(gCorr);
    });

    // Flechas de viento distribuidas sobre la carta (si la capa está activa)
    const gViento = state.gruposMapa.viento_carta;
    gViento.clearLayers();
    const grillaViento = [
      [-34.45, -58.30], [-34.50, -57.95], [-34.62, -58.10],
      [-34.72, -57.55], [-34.80, -57.05], [-34.92, -56.45], [-34.94, -56.15]
    ];
    grillaViento.forEach(([lat, lon]) => {
      const w = consultarVientoEnHora(lat, lon, state.fechaZarpada);
      const rot = E.normalizarAngulo(w.dir + 180);
      const html = `<svg width="30" height="30" viewBox="0 0 24 24" style="transform:rotate(${rot}deg);opacity:0.86;">
        <line x1="12" y1="21" x2="12" y2="3" stroke="#0284c7" stroke-width="2.6" stroke-linecap="round"/>
        <polyline points="7 9 12 3 17 9" fill="none" stroke="#0284c7" stroke-width="2.6" stroke-linecap="round"/>
      </svg>`;
      const icon = L.divIcon({ className: "", html, iconSize: [30, 30], iconAnchor: [15, 15] });
      L.marker([lat, lon], { icon, interactive: false }).addTo(gViento);
    });

    dibujarReportesEnMapa();
  }

  function dibujarReportesEnMapa() {
    if (!state.reportesLayer) return;
    const L = window.L;
    state.reportesLayer.clearLayers();
    (state.reportes || []).forEach((r) => {
      const lat = Number(r.lat);
      const lon = Number(r.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      if (r.evitar_en_simulacion) {
        const radM = Number(r.radio_evitar_mn || 0.35) * 1852;
        const circle = L.circle([lat, lon], {
          radius: radM,
          color: "#b91c1c",
          weight: 1.5,
          dashArray: "4 4",
          fillColor: "#fecaca",
          fillOpacity: 0.25
        });
        vincularPanelInfo(circle, {
          preview: () => ({
            titulo: `Zona reportada`,
            subtitulo: r.tipo_error.replace(/_/g, " "),
            html: `<div class="plan-insp-warn">Radio evitado: ${Number(r.radio_evitar_mn || 0.35).toFixed(2)} MN</div>`
          }),
          detalle: () => ({
            titulo: `Zona reportada (${r.tipo_error.replace(/_/g, " ")})`,
            subtitulo: `Estado: ${r.estado}`,
            html: `<div class="plan-insp-warn">${esc(r.descripcion)}</div>
            <div style="margin-top:4px;">Evitada automáticamente en simulación con radio de ${Number(r.radio_evitar_mn || 0.35).toFixed(2)} MN.</div>`
          })
        });
        circle.addTo(state.reportesLayer);
      }
    });
  }

  function dibujarGrillaLatLon() {
    if (!state.map) return;
    const g = state.gruposMapa.grilla;
    g.clearLayers();
    const b = state.map.getBounds();
    const paso = state.map.getZoom() >= 11.5 ? 0.1 : 0.25;
    const latMin = Math.floor(b.getSouth() / paso) * paso;
    const latMax = Math.ceil(b.getNorth() / paso) * paso;
    const lonMin = Math.floor(b.getWest() / paso) * paso;
    const lonMax = Math.ceil(b.getEast() / paso) * paso;

    for (let lat = latMin; lat <= latMax; lat += paso) {
      window.L.polyline([[lat, lonMin], [lat, lonMax]], { color: "#64748b", weight: 0.7, opacity: 0.45, interactive: false }).addTo(g);
    }
    for (let lon = lonMin; lon <= lonMax; lon += paso) {
      window.L.polyline([[latMin, lon], [latMax, lon]], { color: "#64748b", weight: 0.7, opacity: 0.45, interactive: false }).addTo(g);
    }
  }

  // ---- Panel de Capas 100% Granular ----
  function renderPanelCapas() {
    const listEl = document.getElementById("plan-layers-list");
    if (!listEl) return;

    const grupos = [
      {
        titulo: "Batimetría y Fondo (H-118)",
        items: [
          ["batimetria", "Colores batimétricos y veriles SHN"],
          ["isobatas", "Líneas de isobatas interactivas (1–10 m)"],
          ["sondas", "Sondas puntuales SHN (metros PRS)"],
          ["calidad_fondo", "Calidad de fondo (F, A, T, R, AF...)"]
        ]
      },
      {
        titulo: "Señalización (INT-1 / IALA-B)",
        items: [
          ["boyas_laterales", "Boyas y balizas laterales"],
          ["boyas_especiales", "Cardinales, Peligro Aislado y Aguas Seguras"],
          ["faros", "Faros y balizas costeras"]
        ]
      },
      {
        titulo: "Zonas, Refulados y Peligros",
        items: [
          ["refulados", "Refulados de canales (depósitos dragado)"],
          ["bancos", "Bancos y bajos fondos"],
          ["pecios", "Cascos a pique y rocas"],
          ["canales", "Canales dragados y pasos"],
          ["cables_fondeaderos", "Cables submarinos, emisarios y fondeaderos"]
        ]
      },
      {
        titulo: "Corrientes, Viento y Derrota",
        items: [
          ["corrientes_carta", "Flechas de corriente de carta"],
          ["viento_carta", "Flechas de viento sobre la carta"],
          ["linea_directa", "Línea punteada teórica A → B"],
          ["isocronas", "Curvas isócronas (simulación)"]
        ]
      },
      {
        titulo: "Referencias Cartográficas",
        items: [
          ["etiquetas_carta", "Nombres geográficos de carta"],
          ["rosa_dm", "Rosas de los vientos / Dm SHN"],
          ["grilla", "Grilla de Latitud / Longitud"],
          ["encuadre_cartas", "Encuadre de cartas SHN / SOHMA"]
        ]
      }
    ];

    listEl.innerHTML = grupos
      .map(
        (g) => `
      <div class="plan-layers-group">
        <div class="plan-layers-group-title">${g.titulo}</div>
        ${g.items
          .map(
            ([key, label]) => `
          <label class="plan-layer-check">
            <input type="checkbox" data-layer-key="${key}" ${state.capasVisibles[key] ? "checked" : ""} />
            <span>${label}</span>
          </label>`
          )
          .join("")}
      </div>`
      )
      .join("");

    listEl.querySelectorAll("[data-layer-key]").forEach((chk) => {
      chk.addEventListener("change", () => {
        const key = chk.dataset.layerKey;
        toggleCapa(key, chk.checked);
      });
    });
  }

  function toggleCapa(key, visible) {
    state.capasVisibles[key] = visible;
    if (key === "batimetria") {
      if (state.baseLayerActiva && state.baseLayerActiva.redraw) {
        state.baseLayerActiva.redraw();
      }
      return;
    }
    const grupo = state.gruposMapa[key];
    if (!grupo || !state.map) return;
    if (visible) {
      grupo.addTo(state.map);
      if (key === "grilla") dibujarGrillaLatLon();
    } else {
      state.map.removeLayer(grupo);
    }
  }

  // ---- Recálculo de Derrota + Dibujo de Círculos, Bordes, Hover, Barco Nocturno ----
  function recalcularDerrota() {
    const E = window.HorizonteEstima;
    state.piernas = [];

    let horaActual = new Date(state.fechaZarpada.getTime());
    const dmOverride = state.modo === "ficticio" ? Number(state.ficticio.dm) : NaN;

    for (let i = 0; i < state.waypoints.length - 1; i++) {
      const p = E.resolverPierna({
        indice: i,
        p1: state.waypoints[i],
        p2: state.waypoints[i + 1],
        horaSalida: horaActual,
        velero: state.veleroActivo,
        obtenerViento: consultarVientoEnHora,
        obtenerMarea: consultarMareaEnHora,
        obtenerCorriente: consultarCorrienteEnHora,
        declinacionOverride: dmOverride,
        region: state.region,
        senales: state.senales,
        reportesEvitar: state.reportes
      });
      state.piernas.push(p);
      horaActual = p.eta;
    }

    if (state.piernaSeleccionadaIdx >= state.piernas.length) {
      state.piernaSeleccionadaIdx = Math.max(0, state.piernas.length - 1);
    }

    dibujarDerrotaEnMapa();
    actualizarHUDVientoYCorriente(state.piernas[state.piernaSeleccionadaIdx] || null);
    actualizarPillYCurvaMareas();
    actualizarPillYMeteograma();
    renderResumenYTabla();
    renderSeguridadVHF();
    actualizarBarraEstado();
  }

  // Proyección exacta del cursor sobre un borde: muestra posición, viento, rumbo y dirección de marea en ese instante
  function mostrarEstadoEnPuntoDerrota(p, latlng) {
    if (!p || !latlng) return;
    const E = window.HorizonteEstima;
    const L = window.L;
    const dLat = p.hasta.lat - p.desde.lat;
    const dLon = p.hasta.lon - p.desde.lon;
    const cosL = Math.cos(((p.desde.lat + p.hasta.lat) / 2) * Math.PI / 180);
    const dx = dLon * cosL;
    const dy = dLat;
    const lenSq = dx * dx + dy * dy;
    let f = 0;
    if (lenSq > 1e-12) {
      f = ((latlng.lng - p.desde.lon) * cosL * dx + (latlng.lat - p.desde.lat) * dy) / lenSq;
      f = Math.max(0, Math.min(1, f));
    }

    const latPt = p.desde.lat + dLat * f;
    const lonPt = p.desde.lon + dLon * f;
    const horaPt = new Date(p.hora_salida.getTime() + f * p.duracion_h * 3600000);
    const distPt = Number((f * p.distancia_mn).toFixed(1));

    const wPt = consultarVientoEnHora(latPt, lonPt, horaPt);
    const mPt = consultarMareaEnHora(latPt, lonPt, horaPt);
    const cPt = consultarCorrienteEnHora(latPt, lonPt, horaPt);
    const dmPt = state.modo === "ficticio"
      ? Number(state.ficticio.dm)
      : E.declinacionMagnetica(latPt, lonPt, horaPt);
    const inst = E.resolverTrianguloEnInstante({
      cog: p.cog,
      viento: wPt,
      corriente: cPt,
      dm: dmPt,
      desvio: Number(state.veleroActivo?.desvio_compas_deg || 0),
      velero: state.veleroActivo,
      motorPrevio: false
    });
    const envPt = E.evaluarSondaYEntorno(state.region, latPt, lonPt, true);
    const profPt = envPt ? (envPt.sonda_prs_m + mPt.altura_m).toFixed(2) : p.calado_determinante_m.toFixed(2);

    // Reutilizar un único marcador deslizante (sin clearLayers ni recrear DOM en cada pixel)
    if (state.hoverTrackLayer) {
      if (!state.hoverDotMarker) {
        state.hoverDotMarker = L.marker([latPt, lonPt], {
          interactive: false,
          icon: L.divIcon({
            className: "",
            html: `<div class="track-hover-dot"></div>`,
            iconSize: [14, 14],
            iconAnchor: [7, 7]
          })
        });
      } else {
        state.hoverDotMarker.setLatLng([latPt, lonPt]);
      }
      if (!state.hoverTrackLayer.hasLayer(state.hoverDotMarker)) {
        state.hoverTrackLayer.addLayer(state.hoverDotMarker);
      }
    }

    // Actualizar HUD superior derecho con el viento y corriente exactos de ese instante
    actualizarHUDVientoYCorriente(p, { viento: wPt, corriente: cPt, hora: horaPt });

    // Mostrar en el panel traslúcido lateral (si no está fijada una ficha por clic)
    const w1 = p.desde.nombre || `WP${p.indice + 1}`;
    const w2 = p.hasta.nombre || `WP${p.indice + 2}`;
    const flechaMarea = mPt.tendencia === "creciente" ? "▲ Creciente" : mPt.tendencia === "bajante" ? "▼ Bajante" : "● Estoa";
    const rachaTxt = wPt.gusts ? ` (R ${Math.round(wPt.gusts)})` : "";
    const html = `
      <div class="plan-insp-grid">
        <div class="plan-insp-kv"><span>Posición (${distPt}/${p.distancia_mn} MN)</span><strong style="font-size:0.74rem;font-family:monospace;">${E.formatoCoordNautica(latPt, true)}<br>${E.formatoCoordNautica(lonPt, false)}</strong></div>
        <div class="plan-insp-kv"><span>Rumbo instantáneo (Rv / Rm)</span><strong>${E.formatoGrados(inst.rv)} / ${E.formatoGrados(inst.rm)}</strong><span style="text-transform:none;font-weight:600;">COG ${E.formatoGrados(p.cog)} · ${inst.sog} kt (Vp ${inst.vp})</span></div>
        <div class="plan-insp-kv"><span>Viento a las ${E.formatoHoraLocal(horaPt)}</span><strong>${wPt.kt} kt${rachaTxt} · ${E.direccionCardinal(wPt.dir)}</strong><span style="text-transform:none;font-weight:600;">Desde ${E.formatoGrados(wPt.dir)}${wPt.ola_m ? ` · Ola ${wPt.ola_m}m` : ""}</span></div>
        <div class="plan-insp-kv"><span>Marea y Corriente</span><strong>→ ${E.formatoGrados(cPt.dir)} (${E.direccionCardinal(cPt.dir)}) · ${cPt.kt} kt</strong><span style="text-transform:none;font-weight:600;">${flechaMarea} (${mPt.altura_m >= 0 ? "+" : ""}${mPt.altura_m.toFixed(2)} m)</span></div>
      </div>
      <div style="font-size:0.71rem;color:#475569;">${wPt.climaIcono || ""} ${esc(wPt.climaTexto || "")}${wPt.pressure ? ` · ${wPt.pressure} hPa` : ""} · Prof. punto: <strong>${profPt} m</strong> (mín. borde ${p.calado_determinante_m.toFixed(2)} m)</div>
    `;
    mostrarPreviewLateral(`Borde ${p.indice + 1}: ${w1} → ${w2}`, `Instante ${E.formatoHoraLocal(horaPt)} hs · ${inst.amura.texto}`, html);
  }

  function dibujarDerrotaEnMapa() {
    if (!state.map || !state.routeLayerGroup) return;
    const L = window.L;
    state.routeLayerGroup.clearLayers();
    state.boatNightLayer.clearLayers();
    state.gruposMapa.linea_directa.clearLayers();
    state.gruposMapa.isocronas.clearLayers();

    // 1. Línea punteada teórica directa A -> B (desactivable desde panel de capas)
    if (state.waypoints.length >= 2) {
      const pA = state.waypoints[0];
      const pB = state.waypoints[state.waypoints.length - 1];
      const E = window.HorizonteEstima;
      const distLin = E.distanciaMN(pA.lat, pA.lon, pB.lat, pB.lon).toFixed(2);
      const rvLin = E.formatoGrados(E.rumboVerdadero(pA.lat, pA.lon, pB.lat, pB.lon));
      const linDir = L.polyline([[pA.lat, pA.lon], [pB.lat, pB.lon]], {
        color: "#64748b",
        weight: 2,
        dashArray: "6 7",
        opacity: 0.78
      });
      vincularPanelInfo(linDir, {
        preview: () => ({
          titulo: "Camino teórico lineal A → B",
          subtitulo: "Referencia ortodrómica directa",
          html: `<div class="plan-insp-grid">
            <div class="plan-insp-kv"><span>Dist. directa</span><strong>${distLin} MN</strong></div>
            <div class="plan-insp-kv"><span>Rv directo</span><strong>${rvLin}</strong></div>
          </div>`
        }),
        detalle: () => ({
          titulo: "Camino teórico lineal A → B",
          subtitulo: `${pA.nombre || "Origen"} → ${pB.nombre || "Destino"}`,
          html: `<div class="plan-insp-grid">
            <div class="plan-insp-kv"><span>Distancia directa</span><strong>${distLin} MN</strong></div>
            <div class="plan-insp-kv"><span>Rv directo</span><strong>${rvLin}</strong></div>
          </div>
          <div>Sirve para comparar el desvío real por bordejos, bancos y refulados respecto a la línea recta. Desactivable desde el panel de Capas.</div>`
        })
      });
      linDir.addTo(state.gruposMapa.linea_directa);
    }

    // 2. Curvas isócronas (si hubo simulación)
    (state.isocronas || []).forEach((iso) => {
      const lIso = L.polyline(iso.coords, {
        color: "#0ea5e9",
        weight: 1.2,
        dashArray: "3 4",
        opacity: 0.55
      });
      vincularPanelInfo(lIso, {
        preview: () => ({
          titulo: `Curva Isócrona +${iso.horas} h`,
          subtitulo: "Frente de avance de simulación",
          html: `<div>Posición máxima alcanzable a +${iso.horas} h desde la zarpada.</div>`
        })
      });
      lIso.addTo(state.gruposMapa.isocronas);
    });

    // 3. Líneas de cada borde con vista previa en panel traslúcido y clic para fijar ficha completa
    state.piernas.forEach((p, idx) => {
      let color = p.usa_motor ? "#0d9488" : "#ea7019";
      if (p.estado === "peligro") color = "#dc2626";
      else if (p.estado === "precaucion") color = "#d97706";

      const seleccionada = idx === state.piernaSeleccionadaIdx;
      const coords = [[p.desde.lat, p.desde.lon], [p.hasta.lat, p.hasta.lon]];

      // Trazo visible nítido de la derrota
      L.polyline(coords, {
        color,
        weight: seleccionada ? 5.5 : 4,
        dashArray: p.usa_motor ? "9 6" : null,
        opacity: 0.94,
        interactive: false
      }).addTo(state.routeLayerGroup);

      // Zona táctil/hover invisible más ancha (~12px de margen a cada lado) para capturar el mouse con comodidad
      const hitLine = L.polyline(coords, {
        color,
        weight: 24,
        opacity: 0.001
      });

      vincularPanelInfo(hitLine, {
        preview: () => datosPreviewBorde(p),
        onHover: () => actualizarHUDVientoYCorriente(p),
        onClick: () => {
          state.piernaSeleccionadaIdx = idx;
          renderResumenYTabla();
          dibujarBarcoLucesEnMapa();
          abrirFichaBorde(p);
        }
      });

      // Lectura dinámica punto a punto con throttle rAF (fluida a 60 fps)
      let hoverRaf = null;
      let pendingLatLng = null;
      hitLine.on("mousemove", (ev) => {
        if (isDraggingMap) return;
        pendingLatLng = ev.latlng;
        if (hoverRaf) return;
        hoverRaf = window.requestAnimationFrame(() => {
          hoverRaf = null;
          if (pendingLatLng && !isDraggingMap) {
            mostrarEstadoEnPuntoDerrota(p, pendingLatLng);
          }
        });
      });
      hitLine.on("mouseout", () => {
        pendingLatLng = null;
        if (state.hoverTrackLayer && state.hoverDotMarker) {
          state.hoverTrackLayer.removeLayer(state.hoverDotMarker);
        }
      });

      // Doble clic sobre un borde inserta una nueva virada arrastrable en ese punto
      hitLine.on("dblclick", (ev) => {
        L.DomEvent.stopPropagation(ev);
        state.waypoints.splice(idx + 1, 0, {
          lat: Number(ev.latlng.lat.toFixed(5)),
          lon: Number(ev.latlng.lng.toFixed(5)),
          nombre: `Virada ${idx + 1}`
        });
        recalcularDerrota();
        mostrarToast("Se insertó una nueva virada. Arrastrala para ajustar la derrota.");
      });

      hitLine.addTo(state.routeLayerGroup);
    });

    // 4. Círculos arrastrables en cada virada (WP)
    state.waypoints.forEach((wp, idx) => {
      const esOrigen = idx === 0;
      const esDestino = idx === state.waypoints.length - 1 && state.waypoints.length > 1;
      const cls = esOrigen ? "is-origin" : esDestino ? "is-dest" : "";
      const label = esOrigen ? "A" : esDestino ? "B" : String(idx);
      const icon = L.divIcon({
        className: "",
        html: `<div class="wp-circle-marker ${cls}" title="Arrastrar para mover virada">${label}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });

      const marker = L.marker([wp.lat, wp.lon], { icon, draggable: true });
      const E = window.HorizonteEstima;
      marker.bindPopup(`
        <div style="font-size:12px;min-width:170px;">
          <strong>${esc(wp.nombre || `WP ${idx + 1}`)}</strong><br>
          <span style="font-family:monospace;font-size:11px;">${esc(E.formatoCoordNautica(wp.lat, true))}<br>${esc(E.formatoCoordNautica(wp.lon, false))}</span>
          <div style="margin-top:6px;display:flex;gap:6px;">
            <button type="button" class="plan-btn plan-btn-danger plan-btn-sm" data-del-wp="${idx}">Eliminar punto</button>
          </div>
        </div>
      `);

      marker.on("popupopen", (e) => {
        const btn = e.popup.getElement()?.querySelector(`[data-del-wp="${idx}"]`);
        if (btn) {
          btn.addEventListener("click", () => {
            state.waypoints.splice(idx, 1);
            recalcularDerrota();
          });
        }
      });

      marker.on("dragend", (ev) => {
        const ll = ev.target.getLatLng();
        state.waypoints[idx].lat = Number(ll.lat.toFixed(5));
        state.waypoints[idx].lon = Number(ll.lng.toFixed(5));
        recalcularDerrota();
      });

      marker.addTo(state.routeLayerGroup);
    });

    dibujarBarcoLucesEnMapa();
  }

  // Luces reglamentarias RIPA del propio barco en la carta (especialmente visibles en Modo Noche)
  function dibujarBarcoLucesEnMapa() {
    if (!state.boatNightLayer) return;
    state.boatNightLayer.clearLayers();
    const p = state.piernas[state.piernaSeleccionadaIdx] || state.piernas[0];
    if (!p) return;

    const midLat = (p.desde.lat + p.hasta.lat) / 2;
    const midLon = (p.desde.lon + p.hasta.lon) / 2;
    const rot = p.rv;
    const motorOn = p.usa_motor;
    const esNoche = state.modoNoche || p.es_nocturno;

    // SVG con silueta del barco + sectores de luces RIPA (Estribor Verde, Babor Rojo, Alcance Blanco, Tope Blanco si motor)
    const svg = `
      <svg width="68" height="68" viewBox="-34 -34 68 68" style="transform:rotate(${rot}deg);overflow:visible;">
        ${esNoche ? `
          <!-- Sector Estribor Verde (112.5°) -->
          <path d="M 0 0 L 0 -28 A 28 28 0 0 1 25.8 10.7 Z" fill="rgba(34,197,94,0.34)" stroke="rgba(74,222,128,0.8)" stroke-width="0.9"/>
          <!-- Sector Babor Rojo (112.5°) -->
          <path d="M 0 0 L 0 -28 A 28 28 0 0 0 -25.8 10.7 Z" fill="rgba(239,68,68,0.34)" stroke="rgba(248,113,113,0.8)" stroke-width="0.9"/>
          <!-- Sector Alcance Blanco popa (135°) -->
          <path d="M 0 0 L 20 8.3 A 22 22 0 0 1 -20 8.3 Z" fill="rgba(255,252,220,0.28)" stroke="rgba(254,249,195,0.75)" stroke-width="0.8"/>
          ${motorOn ? `<circle cx="0" cy="-7" r="4.2" fill="#fffbeb" stroke="#fde047" stroke-width="1.4" />` : ""}
        ` : ""}
        <!-- Casco del velero -->
        <path d="M 0 -13 C 5.5 -4 5.5 7 3.8 12 L -3.8 12 C -5.5 7 -5.5 -4 0 -13 Z" fill="${esNoche ? "#f8fafc" : "#182a47"}" stroke="#ea7019" stroke-width="1.6"/>
        <!-- Puntos de luces de costado y alcance -->
        <circle cx="4" cy="-3" r="2.2" fill="#22c55e"/>
        <circle cx="-4" cy="-3" r="2.2" fill="#ef4444"/>
        <circle cx="0" cy="11.5" r="2.1" fill="#fef9c3"/>
      </svg>`;

    const icon = window.L.divIcon({ className: "", html: svg, iconSize: [68, 68], iconAnchor: [34, 34] });
    const m = window.L.marker([midLat, midLon], { icon });
    vincularPanelInfo(m, {
      preview: () => ({
        titulo: `${state.veleroActivo.nombre} · Luces RIPA`,
        subtitulo: motorOn ? "Navegación a motor auxiliar" : "Navegación a vela",
        html: `<div><strong>Proa (Rv):</strong> ${window.HorizonteEstima.formatoGrados(p.rv)}</div>`
      }),
      detalle: () => ({
        titulo: `${state.veleroActivo.nombre} · Luces Reglamentarias RIPA`,
        subtitulo: `Proa Rv ${window.HorizonteEstima.formatoGrados(p.rv)} · Borde ${p.indice + 1}`,
        html: `<div class="plan-insp-ok">${motorOn ? "A motor: Costados Verde (Estribor 112,5°) / Rojo (Babor 112,5°) + Alcance Blanco (135°) + <strong>Tope Blanco (225°)</strong>." : "A vela: Costados Verde (Estribor 112,5°) / Rojo (Babor 112,5°) + Alcance Blanco (135°). Sin luz de tope."}</div>`
      })
    });
    m.addTo(state.boatNightLayer);
  }

  function actualizarHUDVientoYCorriente(pierna, puntoOverride = null) {
    const E = window.HorizonteEstima;
    const lat = pierna ? (pierna.desde.lat + pierna.hasta.lat) / 2 : -34.55;
    const lon = pierna ? (pierna.desde.lon + pierna.hasta.lon) / 2 : -58.10;
    const fecha = puntoOverride?.hora || (pierna ? pierna.hora_salida : state.fechaZarpada);

    const w = puntoOverride?.viento || (pierna ? pierna.viento : consultarVientoEnHora(lat, lon, fecha));
    const c = puntoOverride?.corriente || (pierna ? pierna.corriente : consultarCorrienteEnHora(lat, lon, fecha));

    const windArrow = document.getElementById("plan-hud-wind-arrow");
    const windVal = document.getElementById("plan-hud-wind-val");
    const windSub = document.getElementById("plan-hud-wind-sub");
    const currArrow = document.getElementById("plan-hud-curr-arrow");
    const currVal = document.getElementById("plan-hud-curr-val");
    const currSub = document.getElementById("plan-hud-curr-sub");

    const rachaVal = Number.isFinite(Number(w.gusts)) ? Math.round(Math.max(w.kt, Number(w.gusts))) : Math.round(w.kt);
    const sufContexto = puntoOverride?.hora
      ? ` · ${E.formatoHoraLocal(puntoOverride.hora)}h`
      : pierna
        ? ` · B${pierna.indice + 1}`
        : "";

    if (windArrow) windArrow.style.transform = `rotate(${E.normalizarAngulo(w.dir)}deg)`;
    if (windVal) windVal.textContent = `${w.kt.toFixed(1)} kt · ${E.direccionCardinal(w.dir)}`;
    if (windSub) {
      windSub.textContent = `Rachas ${rachaVal} kt${sufContexto}`;
      windSub.title = `Viento desde ${E.formatoGrados(w.dir)} (${E.direccionCardinal(w.dir)})`;
    }

    const estadoCorrCap = c.estado ? `${c.estado.charAt(0).toUpperCase()}${c.estado.slice(1)}` : "Estoa";
    if (currArrow) currArrow.style.transform = `rotate(${E.normalizarAngulo(c.dir)}deg)`;
    if (currVal) currVal.textContent = `${c.kt.toFixed(2)} kt · ${E.direccionCardinal(c.dir)}`;
    if (currSub) {
      currSub.textContent = estadoCorrCap;
      currSub.title = `Corriente hacia ${E.formatoGrados(c.dir)} (${c.estado})`;
    }
  }

  // ---- Pill y Cajón de Meteograma Náutico (Evolución horaria + Alertas Rioplatenses + 5 Modelos) ----
  function aplicarAjusteMareaMeteo(val, motivo = "ajuste meteorológico") {
    const clamped = Number(Math.max(-1.2, Math.min(1.8, Number(val) || 0)).toFixed(1));
    state.ajusteMareaMeteoM = clamped;
    const sl = document.getElementById("plan-tide-meteo-slider");
    const vl = document.getElementById("plan-tide-meteo-val");
    if (sl) sl.value = String(clamped);
    if (vl) vl.textContent = `${clamped >= 0 ? "+" : ""}${clamped.toFixed(1)} m`;
    recalcularDerrota();
    mostrarToast(`Ajuste de marea aplicado (${clamped >= 0 ? "+" : ""}${clamped.toFixed(1)} m · ${motivo}).`);
  }

  function actualizarPillYMeteograma() {
    const M = window.HorizonteMeteo;
    if (!M) return;

    const serie = M.generarSerieMeteograma({
      cache: state.pronosticoCache,
      waypoints: state.waypoints,
      piernas: state.piernas,
      fechaZarpada: state.fechaZarpada,
      modo: state.modo,
      ficticio: state.ficticio,
      modeloModo: state.modeloMeteo
    });
    const alertas = M.analizarAlertasMeteo(serie);
    state.serieMeteoActual = serie;
    state.alertasMeteoActual = alertas;

    const pillBtn = document.getElementById("plan-meteo-pill");
    const pillTxt = document.getElementById("plan-meteo-pill-text");
    const pt0 = serie.find((x) => x.horasRel >= 0) || serie[0];
    const tieneAlertaGrave = alertas.some((a) => a.nivel === "peligro" || a.nivel === "precaucion");

    if (pillBtn) pillBtn.classList.toggle("has-alert", tieneAlertaGrave);
    if (pillTxt && pt0) {
      const badgeAl = tieneAlertaGrave ? " ⚠" : "";
      const modTag = state.modeloMeteo === "conservador" ? " [Peor mod.]" : state.modeloMeteo !== "consenso" ? ` [${state.modeloMeteo.toUpperCase()}]` : "";
      pillTxt.textContent = `${pt0.climaIcono} ${pt0.kt} kt (R${Math.round(pt0.gusts)}) · ${Math.round(pt0.pressure)} hPa${modTag}${badgeAl}`;
    }

    if (!state.meteogramaAbierto) return;
    renderMeteogramaDrawer(serie, alertas);
  }

  function renderMeteogramaDrawer(serie, alertas) {
    const M = window.HorizonteMeteo;
    if (!M) return;
    const subEl = document.getElementById("plan-meteo-subtitle");
    const alEl = document.getElementById("plan-meteo-alerts");
    const svgEl = document.getElementById("plan-meteo-svg-wrap");
    const wgEl = document.getElementById("plan-meteo-wg-wrap");
    const modSel = document.getElementById("plan-meteo-model-select");
    if (modSel) modSel.value = state.modeloMeteo || "consenso";

    const fuente = serie[0]?.fuente || "Multi-Modelo";
    if (subEl) {
      subEl.textContent = `Fuente: ${fuente} · Ventana ${serie[0]?.hora || ""} a ${serie[serie.length - 1]?.hora || ""} hs (interpolado a lo largo de tu derrota)`;
    }

    if (alEl) {
      const ina = state.liveInaSugerencia;
      let inaHtml = "";
      if (ina && state.modo !== "ficticio" && Math.abs(ina.desvioReal_m) >= 0.25) {
        const esBaj = ina.desvioReal_m < 0;
        const niv = esBaj && ina.desvioReal_m <= -0.4 ? "peligro" : "precaucion";
        const signo = ina.desvioReal_m >= 0 ? "+" : "";
        const signoSl = ina.ajusteSlider_m >= 0 ? "+" : "";
        inaHtml = `
          <div class="plan-meteo-alert is-${niv}">
            <div>
              <strong>📡 Nivel real INA (${esc(ina.estacion)}):</strong>
              ${ina.alturaReal_m.toFixed(2)} m medidos vs. ${ina.mareaAstro_m.toFixed(2)} m astron. (<strong>${signo}${ina.desvioReal_m.toFixed(2)} m</strong> · ${esBaj ? "bajante real, ojo calado" : "crecida real en curso"}).
            </div>
            <button type="button" class="plan-btn plan-btn-primary plan-btn-sm" data-apply-ina-tide="${ina.ajusteSlider_m}">Aplicar ${signoSl}${ina.ajusteSlider_m.toFixed(1)} m real</button>
          </div>`;
      }

      if (alertas.length || inaHtml) {
        alEl.innerHTML =
          inaHtml +
          alertas
            .map((a) => {
              const niv = String(a.nivel || "info").replace(/[^a-z0-9_-]/gi, "");
              const sug = Number(a.sugerirMareaMeteo);
              const sugBtn = Number.isFinite(sug) && sug > 0
                ? `<button type="button" class="plan-btn plan-btn-primary plan-btn-sm" data-apply-sudestada="${sug}">Aplicar +${sug} m marea</button>`
                : "";
              return `
            <div class="plan-meteo-alert is-${niv}">
              <div><strong>${esc(a.titulo)}:</strong> ${esc(a.texto)}</div>
              ${sugBtn}
            </div>`;
            })
            .join("");
        alEl.querySelectorAll("[data-apply-sudestada]").forEach((btn) => {
          btn.addEventListener("click", () => {
            aplicarAjusteMareaMeteo(Number(btn.dataset.applySudestada) || 0.7, "Sudestada");
          });
        });
        alEl.querySelectorAll("[data-apply-ina-tide]").forEach((btn) => {
          btn.addEventListener("click", () => {
            aplicarAjusteMareaMeteo(Number(btn.dataset.applyInaTide) || 0, `lectura real INA ${ina?.estacion || ""}`);
          });
        });
      } else {
        alEl.innerHTML = `<div class="plan-meteo-alert is-info"><div>✓ Sin alertas severas de Pampero, Sudestada, divergencia entre modelos ni tormentas en la ventana planificada.</div></div>`;
      }
    }

    if (svgEl) svgEl.innerHTML = M.renderMeteogramaSVG(serie);
    if (wgEl) wgEl.innerHTML = M.renderTablaWindguruHTML(serie);
  }

  // ---- Curva de Mareas 24 h colapsable debajo del mapa ----
  function actualizarPillYCurvaMareas() {
    const E = window.HorizonteEstima;
    const refPt = state.waypoints[0] || { lat: -34.56, lon: -58.39 };
    const mActual = consultarMareaEnHora(refPt.lat, refPt.lon, state.fechaZarpada);

    const pillTxt = document.getElementById("plan-tide-pill-text");
    if (pillTxt) {
      const icono = mActual.tendencia === "creciente" ? "▲" : mActual.tendencia === "bajante" ? "▼" : "●";
      pillTxt.textContent = `Marea (${mActual.estacion_nombre.split(" ")[0]}): ${mActual.altura_m >= 0 ? "+" : ""}${mActual.altura_m.toFixed(2)} m ${icono}`;
    }

    if (!state.curvaMareaAbierta) return;
    renderCurvaMareasDrawer(refPt);
  }

  function renderCurvaMareasDrawer(refPt) {
    const E = window.HorizonteEstima;
    const curva = E.generarCurvaMarea24h(state.mareasData, refPt.lat, refPt.lon, state.fechaZarpada, state.ajusteMareaMeteoM);
    const titleEl = document.getElementById("plan-tide-title");
    const subEl = document.getElementById("plan-tide-subtitle");
    const svgWrap = document.getElementById("plan-tide-svg-wrap");
    const extWrap = document.getElementById("plan-tide-extremos");

    if (titleEl) titleEl.textContent = `Curva de Mareas 24 h · ${curva.estacion_nombre}`;

    // Calcular altura de marea mínima requerida para pasar el punto más playo de la derrota
    let sondaMin = 1.2;
    if (state.piernas.length) {
      sondaMin = Math.min(...state.piernas.map((p) => p.sonda_min_prs_m));
    }
    const caladoReq = Number(state.veleroActivo.calado_m) + Number(state.veleroActivo.resguardo_quilla_m || 0.35);
    const mareaMinRequerida = Number((caladoReq - sondaMin).toFixed(2));
    if (subEl) {
      subEl.textContent = `Marea mín. para paso crítico (sonda ${sondaMin.toFixed(1)} m, calado+resg. ${caladoReq.toFixed(2)} m): ${mareaMinRequerida >= 0 ? "+" : ""}${mareaMinRequerida.toFixed(2)} m`;
    }

    const W = 760;
    const H = 165;
    const padL = 44;
    const padR = 16;
    const padT = 16;
    const padB = 26;
    const vals = curva.puntos.map((p) => p.altura_m);
    const yMin = Math.min(-0.4, Math.min(...vals) - 0.25, mareaMinRequerida - 0.15);
    const yMax = Math.max(2.0, Math.max(...vals) + 0.3, mareaMinRequerida + 0.25);

    const xOf = (h) => padL + (h / 24) * (W - padL - padR);
    const yOf = (m) => padT + ((yMax - m) / (yMax - yMin)) * (H - padT - padB);

    const pathD = curva.puntos
      .map((pt, i) => `${i === 0 ? "M" : "L"} ${xOf(pt.horas).toFixed(1)} ${yOf(pt.altura_m).toFixed(1)}`)
      .join(" ");
    const areaD = `${pathD} L ${xOf(24).toFixed(1)} ${(H - padB).toFixed(1)} L ${xOf(0).toFixed(1)} ${(H - padB).toFixed(1)} Z`;

    const yReq = yOf(mareaMinRequerida);
    const hZarp = state.fechaZarpada.getHours() + state.fechaZarpada.getMinutes() / 60;
    const xZarp = xOf(hZarp);

    const wpDots = state.piernas
      .map((p) => {
        const hEta = p.eta.getHours() + p.eta.getMinutes() / 60;
        if (p.eta.getDate() !== state.fechaZarpada.getDate()) return "";
        const mEta = E.calcularMareaEnInstante(state.mareasData, refPt.lat, refPt.lon, p.eta, state.ajusteMareaMeteoM, curva.estacion_id);
        return `<circle cx="${xOf(hEta).toFixed(1)}" cy="${yOf(mEta.altura_m).toFixed(1)}" r="4" fill="#ea7019" stroke="#fff" stroke-width="1.5">
          <title>WP${p.indice + 2} · ${E.formatoHoraLocal(p.eta)} · ${mEta.altura_m.toFixed(2)} m</title>
        </circle>`;
      })
      .join("");

    let gridHours = "";
    for (let h = 0; h <= 24; h += 3) {
      const x = xOf(h);
      gridHours += `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${H - padB}" stroke="#e2e8f0" />
        <text x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#64748b">${String(h).padStart(2, "0")}h</text>`;
    }

    if (svgWrap) {
      svgWrap.innerHTML = `
        <svg viewBox="0 0 ${W} ${H}" class="plan-tide-svg">
          ${gridHours}
          <line x1="${padL}" y1="${yOf(0).toFixed(1)}" x2="${W - padR}" y2="${yOf(0).toFixed(1)}" stroke="#94a3b8" stroke-dasharray="3 3" />
          <text x="${padL - 5}" y="${(yOf(0) + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#64748b">0.0m</text>
          <text x="${padL - 5}" y="${(yOf(1) + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#64748b">1.0m</text>
          <path d="${areaD}" fill="rgba(37,99,235,0.14)" />
          <path d="${pathD}" fill="none" stroke="#1d4ed8" stroke-width="2.5" />
          <line x1="${padL}" y1="${yReq.toFixed(1)}" x2="${W - padR}" y2="${yReq.toFixed(1)}" stroke="#dc2626" stroke-width="1.6" stroke-dasharray="5 4" />
          <text x="${W - padR - 4}" y="${(yReq - 4).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="700" fill="#dc2626">Mín. calado (${mareaMinRequerida >= 0 ? "+" : ""}${mareaMinRequerida}m)</text>
          <line x1="${xZarp.toFixed(1)}" y1="${padT}" x2="${xZarp.toFixed(1)}" y2="${H - padB}" stroke="#ea7019" stroke-width="2" />
          <text x="${Math.min(W - 45, Math.max(padL + 28, xZarp)).toFixed(1)}" y="${padT + 10}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#ea7019">Zarpada ${E.formatoHoraLocal(state.fechaZarpada)}</text>
          ${wpDots}
        </svg>`;
    }

    if (extWrap) {
      extWrap.innerHTML = (curva.extremos || [])
        .map((ex) => `<span class="plan-tide-chip">${esc(ex.tipo)}: ${esc(ex.hora)} hs (${ex.altura_m >= 0 ? "+" : ""}${Number(ex.altura_m).toFixed(2)} m)</span>`)
        .join("");
    }

    const inaBanner = document.getElementById("plan-tide-ina-banner");
    const ina = state.liveInaSugerencia;
    if (inaBanner) {
      if (ina && state.modo !== "ficticio") {
        const signo = ina.desvioReal_m >= 0 ? "+" : "";
        const signoSl = ina.ajusteSlider_m >= 0 ? "+" : "";
        const tipoTxt = ina.desvioReal_m >= 0.3 ? "Crecida" : ina.desvioReal_m <= -0.3 ? "Bajante" : "Normal";
        inaBanner.innerHTML = `
          <span>📡 <strong>${esc(ina.estacion)} en vivo:</strong> ${ina.alturaReal_m.toFixed(2)} m (astron. ${ina.mareaAstro_m.toFixed(2)} m → desvío <strong>${signo}${ina.desvioReal_m.toFixed(2)} m · ${tipoTxt}</strong>)</span>
          <button id="plan-btn-apply-ina-banner" type="button" class="plan-btn plan-btn-primary plan-btn-sm">Aplicar ${signoSl}${ina.ajusteSlider_m.toFixed(1)} m al slider</button>
        `;
        inaBanner.hidden = false;
        const b = document.getElementById("plan-btn-apply-ina-banner");
        if (b) b.addEventListener("click", () => aplicarAjusteMareaMeteo(ina.ajusteSlider_m, `INA ${ina.estacion}`));
      } else {
        inaBanner.hidden = true;
      }
    }
  }

  // ---- Herramienta Regla / Marcación ----
  function manejarClicRegla(latlng) {
    const L = window.L;
    const E = window.HorizonteEstima;
    if (state.reglaPuntos.length >= 2) {
      state.reglaPuntos = [];
      state.rulerLayer.clearLayers();
    }
    state.reglaPuntos.push(latlng);
    L.circleMarker(latlng, { radius: 5, color: "#0284c7", fillColor: "#fff", fillOpacity: 1, weight: 2.5 }).addTo(state.rulerLayer);

    if (state.reglaPuntos.length === 2) {
      const [a, b] = state.reglaPuntos;
      const dist = E.distanciaMN(a.lat, a.lng, b.lat, b.lng);
      const rv = E.rumboVerdadero(a.lat, a.lng, b.lat, b.lng);
      const dm = E.declinacionMagnetica((a.lat + b.lat) / 2, (a.lng + b.lng) / 2, state.fechaZarpada);
      const rm = E.normalizarAngulo(rv - dm);
      const rec = E.normalizarAngulo(rv + 180);

      L.polyline([a, b], { color: "#0284c7", weight: 2.5, dashArray: "5 5" }).addTo(state.rulerLayer);
      const txt = `Medición: ${dist.toFixed(2)} MN · Rv ${E.formatoGrados(rv)} (Recíproco ${E.formatoGrados(rec)}) · Rm ${E.formatoGrados(rm)}`;
      document.getElementById("plan-ruler-text").textContent = txt;
    } else {
      document.getElementById("plan-ruler-text").textContent = "Punto A marcado. Hacé clic en el punto B para medir MN, Rv y Rm.";
    }
  }

  // ---- Ejecución de Simulación Óptima ----
  async function ejecutarSimulacionOptima() {
    const origId = document.getElementById("plan-sel-origen")?.value;
    const destId = document.getElementById("plan-sel-destino")?.value;
    const pA = state.region.puertos.find((p) => p.id === origId);
    const pB = state.region.puertos.find((p) => p.id === destId);
    if (!pA || !pB) return;
    if (pA.id === pB.id) {
      mostrarToast("Elegí un destino distinto al origen.");
      return;
    }
    await obtenerPronosticoReal((pA.lat + pB.lat) / 2, (pA.lon + pB.lon) / 2);
    ejecutarSimulacionEntrePuntos(pA, pB);
  }

  function ejecutarSimulacionEntrePuntos(pA, pB) {
    const res = window.HorizonteRuteo.simularDerrotaOptima({
      origen: pA,
      destino: pB,
      horaZarpada: state.fechaZarpada,
      velero: state.veleroActivo,
      obtenerViento: consultarVientoEnHora,
      obtenerMarea: consultarMareaEnHora,
      obtenerCorriente: consultarCorrienteEnHora,
      region: state.region,
      senales: state.senales,
      reportesEvitar: state.reportes
    });

    state.waypoints = res.waypoints;
    state.isocronas = res.isocronas || [];
    state.piernaSeleccionadaIdx = 0;
    recalcularDerrota();

    if (state.waypoints.length >= 2 && state.map) {
      const bounds = window.L.latLngBounds(state.waypoints.map((w) => [w.lat, w.lon]));
      state.map.fitBounds(bounds.pad(0.18));
    }
    mostrarToast(`Derrota simulada en ${res.tiempo_calc_ms} ms (${state.piernas.length} bordes). Podés arrastrar las viradas.`);
  }

  function limpiarDerrota() {
    state.waypoints = [];
    state.piernas = [];
    state.isocronas = [];
    quitarSuperposicionComparativa();
    cerrarFichaLateral();
    recalcularDerrota();
  }

  // ---- Comparativa de Horarios (Ventana Óptima de Zarpada) + Superposición en Carta ----
  function dibujarRutaComparativaEnMapa() {
    if (!state.compareLayer) return;
    state.compareLayer.clearLayers();
    const banner = document.getElementById("plan-compare-banner");
    const bannerTxt = document.getElementById("plan-compare-banner-text");
    const clearBtnModal = document.getElementById("plan-cmp-clear-overlay");

    const ov = state.compareOverlay;
    if (!ov || !ov.waypoints || ov.waypoints.length < 2) {
      if (banner) banner.hidden = true;
      if (clearBtnModal) clearBtnModal.hidden = true;
      return;
    }

    const L = window.L;
    const E = window.HorizonteEstima;
    const coords = ov.waypoints.map((w) => [w.lat, w.lon]);
    const poly = L.polyline(coords, {
      color: "#2563eb",
      weight: 3.6,
      dashArray: "8 6",
      opacity: 0.9
    }).addTo(state.compareLayer);

    vincularPanelInfo(poly, {
      preview: () => ({
        titulo: `Ruta comparada (azul): ${ov.label}`,
        subtitulo: `Duración ${E.formatoDuracion(ov.durTotalH)} · ${ov.distTotal} MN · Calado mín. ${ov.caladoMin.toFixed(2)} m`,
        html: `<div class="plan-insp-grid">
          <div class="plan-insp-kv"><span>Zarpada → ETA</span><strong>${E.formatoHoraLocal(ov.fecha)} → ${E.formatoHoraLocal(ov.eta)}</strong></div>
          <div class="plan-insp-kv"><span>Viento</span><strong>${ov.vientoIniKt}→${ov.vientoMaxKt} kt</strong></div>
          <div class="plan-insp-kv"><span>Corriente</span><strong>${esc(ov.corrTexto)}</strong></div>
          <div class="plan-insp-kv"><span>Motor / Viradas</span><strong>${ov.pctMotor}% · ${ov.viradas} vir.</strong></div>
        </div>`
      })
    });

    ov.waypoints.forEach((wp, idx) => {
      if (idx === 0 || idx === ov.waypoints.length - 1) return;
      L.circleMarker([wp.lat, wp.lon], {
        radius: 4.5,
        color: "#1d4ed8",
        fillColor: "#dbeafe",
        fillOpacity: 1,
        weight: 2
      }).addTo(state.compareLayer);
    });

    const primTxt = state.fechaZarpada ? E.formatoFechaHoraCorta(state.fechaZarpada) : "Principal";
    if (banner && bannerTxt) {
      bannerTxt.innerHTML = `<span class="cmp-dot-orange"></span>Principal (${esc(primTxt)}) vs <span class="cmp-dot-blue"></span>Comparada (${esc(ov.label)} · ${E.formatoDuracion(ov.durTotalH)})`;
      banner.hidden = false;
    }
    if (clearBtnModal) clearBtnModal.hidden = false;
  }

  function quitarSuperposicionComparativa() {
    state.compareOverlay = null;
    dibujarRutaComparativaEnMapa();
  }

  function construirContextoComparativa() {
    if (state.modo === "regata") {
      if (!state.regata.largada || !state.regata.llegada) {
        mostrarToast("Cargá una regata o marcá Largada y Llegada antes de comparar horarios.");
        return null;
      }
      const secuencia = [
        { nombre: state.regata.largada.nombre || "Largada", lat: state.regata.largada.lat, lon: state.regata.largada.lon },
        ...state.regata.marcas.map((m, i) => ({ nombre: `B${i + 1} ${m.nombre} (${m.dejar_por})`, lat: m.lat, lon: m.lon })),
        { nombre: state.regata.llegada.nombre || "Llegada", lat: state.regata.llegada.lat, lon: state.regata.llegada.lon }
      ];
      return {
        tipo: "regata",
        titulo: state.regata.nombre || "Regata",
        secuencia
      };
    }

    const origId = document.getElementById("plan-sel-origen")?.value;
    const destId = document.getElementById("plan-sel-destino")?.value;
    let pA = state.region?.puertos?.find((p) => p.id === origId);
    let pB = state.region?.puertos?.find((p) => p.id === destId);
    if ((!pA || !pB) && state.waypoints.length >= 2) {
      pA = state.waypoints[0];
      pB = state.waypoints[state.waypoints.length - 1];
    }
    if (!pA || !pB || (pA.lat === pB.lat && pA.lon === pB.lon)) {
      mostrarToast("Elegí un origen y destino distintos para comparar ventanas de zarpada.");
      return null;
    }
    return {
      tipo: "travesia",
      titulo: `${pA.nombre} → ${pB.nombre}`,
      secuencia: [pA, pB]
    };
  }

  function generarHorariosCandidatos(fechaBase, rango) {
    const lista = [];
    const base = new Date(fechaBase.getTime());
    base.setMinutes(0, 0, 0);

    if (rango === "dia_1h") {
      for (let h = 6; h <= 20; h += 1) {
        const d = new Date(base.getTime());
        d.setHours(h, 0, 0, 0);
        lista.push(d);
      }
    } else if (rango === "48h_3h") {
      const inicio = new Date(base.getTime());
      inicio.setHours(6, 0, 0, 0);
      for (let step = 0; step <= 11; step++) {
        lista.push(new Date(inicio.getTime() + step * 3 * 3600000));
      }
    } else {
      // dia_2h por defecto (06 a 20 cada 2 h)
      for (let h = 6; h <= 20; h += 2) {
        const d = new Date(base.getTime());
        d.setHours(h, 0, 0, 0);
        lista.push(d);
      }
    }
    return lista;
  }

  function evaluarVentanaZarpada(fechaCand, ctx) {
    const E = window.HorizonteEstima;
    const R = window.HorizonteRuteo;
    const M = window.HorizonteMeteo;

    const vientoCand = (lat, lon, f) => {
      if (M) {
        return M.consultarMeteo(
          state.pronosticoCache,
          lat,
          lon,
          f,
          state.modo,
          state.ficticio,
          fechaCand,
          state.modeloMeteo
        );
      }
      return consultarVientoEnHora(lat, lon, f);
    };

    const todosWps = [ctx.secuencia[0]];
    let todasIso = [];
    let reloj = new Date(fechaCand.getTime());

    for (let i = 0; i < ctx.secuencia.length - 1; i++) {
      const pA = ctx.secuencia[i];
      const pB = ctx.secuencia[i + 1];
      const res = R.simularDerrotaOptima({
        origen: pA,
        destino: pB,
        horaZarpada: reloj,
        velero: state.veleroActivo,
        obtenerViento: vientoCand,
        obtenerMarea: consultarMareaEnHora,
        obtenerCorriente: consultarCorrienteEnHora,
        region: state.region,
        senales: state.senales,
        reportesEvitar: state.reportes
      });
      if (res?.waypoints?.length >= 2) {
        for (let k = 1; k < res.waypoints.length; k++) {
          const wp = { ...res.waypoints[k] };
          if (k === res.waypoints.length - 1) wp.nombre = pB.nombre;
          todosWps.push(wp);
        }
        if (res.isocronas?.length) todasIso = todasIso.concat(res.isocronas);
        const distTr = E.distanciaMN(pA.lat, pA.lon, pB.lat, pB.lon);
        reloj = new Date(reloj.getTime() + (distTr / 5.2) * 3600000);
      } else {
        todosWps.push(pB);
      }
    }

    const piernas = [];
    let horaAct = new Date(fechaCand.getTime());
    const dmOverride = state.modo === "ficticio" ? Number(state.ficticio.dm) : NaN;
    for (let i = 0; i < todosWps.length - 1; i++) {
      const p = E.resolverPierna({
        indice: i,
        p1: todosWps[i],
        p2: todosWps[i + 1],
        horaSalida: horaAct,
        velero: state.veleroActivo,
        obtenerViento: vientoCand,
        obtenerMarea: consultarMareaEnHora,
        obtenerCorriente: consultarCorrienteEnHora,
        declinacionOverride: dmOverride,
        region: state.region,
        senales: state.senales,
        reportesEvitar: state.reportes
      });
      piernas.push(p);
      horaAct = p.eta;
    }

    const distTotal = Number(piernas.reduce((a, p) => a + p.distancia_mn, 0).toFixed(1));
    const durTotalH = Number(piernas.reduce((a, p) => a + p.duracion_h, 0).toFixed(2));
    const eta = piernas.length ? piernas[piernas.length - 1].eta : fechaCand;
    const caladoMin = piernas.length ? Math.min(...piernas.map((p) => p.calado_determinante_m)) : 0;
    const caladoBarco = Number(state.veleroActivo.calado_m || 1.2);
    const caladoReq = caladoBarco + Number(state.veleroActivo.resguardo_quilla_m || 0.35);
    const caladoEstado = caladoMin < caladoBarco ? "peligro" : caladoMin < caladoReq ? "precaucion" : "ok";

    let viradas = 0;
    let horasMotor = 0;
    let corrParaPond = 0;
    let vientoMaxKt = 0;
    let vientoMaxDir = 0;
    piernas.forEach((p, idx) => {
      if (idx > 0 && p.amura.banda !== piernas[idx - 1].amura.banda && p.amura.banda !== "Motor" && piernas[idx - 1].amura.banda !== "Motor") {
        viradas++;
      }
      horasMotor += p.duracion_h * ((p.pct_motor ?? (p.usa_motor ? 100 : 0)) / 100);
      const cPara = (p.corriente?.kt || 0) * Math.cos(((p.corriente?.dir || 0) - p.cog) * Math.PI / 180);
      corrParaPond += cPara * p.duracion_h;
      const wPk = Math.max(p.viento?.kt || 0, p.viento_max_kt || 0);
      if (wPk > vientoMaxKt) {
        vientoMaxKt = wPk;
        vientoMaxDir = p.viento?.dir || 0;
      }
    });
    const pctMotor = durTotalH > 0 ? Math.round((horasMotor / durTotalH) * 100) : 0;
    const corrMedia = durTotalH > 0 ? corrParaPond / durTotalH : 0;
    const corrClase = corrMedia >= 0.12 ? "favor" : corrMedia <= -0.12 ? "contra" : "cruzada";
    const corrTexto = corrClase === "favor"
      ? `▲ A favor (+${corrMedia.toFixed(2)} kt)`
      : corrClase === "contra"
        ? `▼ En contra (${corrMedia.toFixed(2)} kt)`
        : `⇄ Cruzada (${corrMedia >= 0 ? "+" : ""}${corrMedia.toFixed(2)} kt)`;

    const vientoIniKt = Number((piernas[0]?.viento?.kt || 0).toFixed(1));
    const vientoIniDir = piernas[0]?.viento?.dir || 0;
    const tramosNoche = piernas.filter((p) => p.es_nocturno).length;
    const llegaDeDia = piernas.length ? !piernas[piernas.length - 1].es_nocturno : true;

    let alertasMeteo = [];
    let acuerdoMedio = 85;
    let hayDivergencia = false;
    let peorRachaModelos = Math.round(vientoMaxKt * 1.25);
    let modelosCount = 1;

    if (M) {
      const serie = M.generarSerieMeteograma({
        cache: state.pronosticoCache,
        waypoints: todosWps,
        piernas,
        fechaZarpada: fechaCand,
        modo: state.modo,
        ficticio: state.ficticio,
        modeloModo: state.modeloMeteo
      });
      const serieViaje = serie.filter((pt) => pt.horasRel >= -1 && pt.horasRel <= durTotalH + 2);
      const muestra = serieViaje.length >= 2 ? serieViaje : serie;
      alertasMeteo = M.analizarAlertasMeteo(muestra);
      if (muestra.length) {
        acuerdoMedio = Math.round(muestra.reduce((a, b) => a + (b.acuerdoScore ?? 80), 0) / muestra.length);
        hayDivergencia = muestra.some((x) => x.acuerdo === "divergencia" && (x.modelosCount || 1) >= 2);
        peorRachaModelos = Number(Math.max(...muestra.map((x) => x.gustWorst ?? x.gusts ?? x.kt)).toFixed(1));
        modelosCount = Math.max(...muestra.map((x) => x.modelosCount || 1));
      }
    }

    const cantPelMeteo = alertasMeteo.filter((a) => a.nivel === "peligro").length;
    const cantPrecMeteo = alertasMeteo.filter((a) => a.nivel === "precaucion").length;

    // Puntaje compuesto multi-modelo (menor = mejor ventana)
    let score = durTotalH * 10;
    if (caladoEstado === "peligro") score += 1000;
    else if (caladoEstado === "precaucion") score += 120;
    score += cantPelMeteo * 500 + cantPrecMeteo * 90;
    if (vientoMaxKt >= 26) score += 160;
    if (peorRachaModelos >= 29) score += 75;
    if (hayDivergencia) score += 45;
    score += Math.max(0, 100 - acuerdoMedio) * 0.45;
    score += (pctMotor / 100) * 14;
    score += viradas * 1.6;
    if (!llegaDeDia) score += 10;
    if (tramosNoche > 0) score += tramosNoche * 3;

    // Razones claras para explicar por qué es una buena o mala ventana
    const motivos = [];
    const advertencias = [];
    if (caladoEstado === "ok") motivos.push(`Calado holgado (${caladoMin.toFixed(2)} m)`);
    if (corrClase === "favor") motivos.push(`Corriente a favor (+${corrMedia.toFixed(2)} kt)`);
    if (acuerdoMedio >= 80 && modelosCount >= 2) motivos.push(`Alto acuerdo entre ${modelosCount} modelos (${acuerdoMedio}%)`);
    else if (hayDivergencia) advertencias.push(`Modelos divergen (peor racha ${peorRachaModelos} kt)`);
    if (tramosNoche === 0) motivos.push("100% luz diurna");
    else if (llegaDeDia) motivos.push("Llegada con luz de día");
    if (cantPelMeteo === 0 && cantPrecMeteo === 0) motivos.push("Sin alertas meteorológicas");
    if (pctMotor <= 15) motivos.push("Navegación mayormente a vela");

    return {
      fecha: fechaCand,
      label: E.formatoFechaHoraCorta(fechaCand),
      eta,
      distTotal,
      durTotalH,
      caladoMin: Number(caladoMin.toFixed(2)),
      caladoEstado,
      vientoIniKt,
      vientoIniDir,
      vientoMaxKt: Number(vientoMaxKt.toFixed(1)),
      vientoMaxDir,
      acuerdoMedio,
      hayDivergencia,
      peorRachaModelos,
      modelosCount,
      alertasMeteo,
      motivos,
      advertencias,
      corrMedia,
      corrClase,
      corrTexto,
      viradas,
      pctMotor,
      tramosNoche,
      llegaDeDia,
      waypoints: todosWps,
      isocronas: todasIso,
      score
    };
  }

  function aplicarVentanaComparada(res) {
    if (!res) return;
    state.fechaZarpada = new Date(res.fecha.getTime());
    const inp = document.getElementById("plan-inp-fecha");
    if (inp) inp.value = fechaLocalParaInput(state.fechaZarpada);

    state.waypoints = res.waypoints.map((w) => ({ ...w }));
    state.isocronas = res.isocronas || [];
    state.piernaSeleccionadaIdx = 0;

    // Si la azul era la misma que acabamos de aplicar, quitar superposición redundante
    if (state.compareOverlay && state.compareOverlay.fecha.getTime() === res.fecha.getTime()) {
      quitarSuperposicionComparativa();
    } else {
      dibujarRutaComparativaEnMapa();
    }

    recalcularDerrota();
    if (state.waypoints.length >= 2 && state.map) {
      state.map.fitBounds(window.L.latLngBounds(state.waypoints.map((w) => [w.lat, w.lon])).pad(0.18));
    }
    const modal = document.getElementById("plan-modal-compare");
    if (modal) modal.hidden = true;
    mostrarToast(`Zarpada aplicada: ${res.label} (${window.HorizonteEstima.formatoDuracion(res.durTotalH)} · ${res.distTotal} MN).`);
  }

  async function abrirModalComparativa() {
    const ctx = construirContextoComparativa();
    if (!ctx) return;

    const modal = document.getElementById("plan-modal-compare");
    const sub = document.getElementById("plan-cmp-subtitle");
    const sel = document.getElementById("plan-cmp-rango");
    const wrap = document.getElementById("plan-cmp-table-wrap");
    const best = document.getElementById("plan-cmp-best-banner");
    if (!modal || !wrap) return;

    if (sel) sel.value = state.compareRango || "dia_2h";
    const selMod = document.getElementById("plan-cmp-modelo");
    if (selMod) selMod.value = state.modeloMeteo || "consenso";
    if (sub) {
      sub.textContent = `${ctx.titulo} · Velero: ${state.veleroActivo.nombre} (calado ${Number(state.veleroActivo.calado_m).toFixed(2)} m + ${Number(state.veleroActivo.resguardo_quilla_m || 0.35).toFixed(2)} m resguardo)`;
    }
    if (best) best.hidden = true;
    wrap.innerHTML = `<div class="plan-cmp-loading">Simulando ventanas de zarpada con mareas, corrientes y pronóstico multi-modelo (5 fuentes)...</div>`;
    modal.hidden = false;

    if (state.modo !== "ficticio") {
      await obtenerPronosticoReal();
    }
    window.setTimeout(() => {
      ejecutarComparativaHorarios(sel ? sel.value : "dia_2h");
    }, 30);
  }

  let compareRunToken = 0;

  async function ejecutarComparativaHorarios(rango) {
    const ctx = construirContextoComparativa();
    const wrap = document.getElementById("plan-cmp-table-wrap");
    const best = document.getElementById("plan-cmp-best-banner");
    const modal = document.getElementById("plan-modal-compare");
    if (!ctx || !wrap) return;

    const myToken = ++compareRunToken;
    state.compareRango = rango || "dia_2h";
    state.compareOptimoRefinado = null;
    const candidatos = generarHorariosCandidatos(state.fechaZarpada, state.compareRango);
    const E = window.HorizonteEstima;
    const resultados = [];

    if (best) best.hidden = true;

    for (let i = 0; i < candidatos.length; i++) {
      if (myToken !== compareRunToken || (modal && modal.hidden)) return;
      const f = candidatos[i];
      const pct = Math.round(((i + 1) / (candidatos.length + 4)) * 100);
      wrap.innerHTML = `
        <div class="plan-cmp-loading">
          <div>Evaluando ventana ${i + 1} de ${candidatos.length} (${esc(E.formatoFechaHoraCorta(f))})...</div>
          <div class="plan-cmp-progress"><span style="width:${pct}%"></span></div>
        </div>
      `;
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      if (myToken !== compareRunToken || (modal && modal.hidden)) return;
      resultados.push(evaluarVentanaZarpada(f, ctx));
    }

    if (myToken !== compareRunToken) return;

    // Refinamiento fino automático (±60 min en pasos de 30 min alrededor del mejor candidato)
    // para estimar el Horario Óptimo de Salida exacto
    let mejorGrid = resultados[0];
    for (let i = 1; i < resultados.length; i++) {
      if (resultados[i].score < mejorGrid.score) mejorGrid = resultados[i];
    }

    let optimo = mejorGrid;
    if (mejorGrid) {
      const yaEval = new Set(resultados.map((r) => Math.round(r.fecha.getTime() / 60000)));
      const offsetsMin = [-60, -30, 30, 60];
      for (let k = 0; k < offsetsMin.length; k++) {
        if (myToken !== compareRunToken || (modal && modal.hidden)) return;
        const candMs = mejorGrid.fecha.getTime() + offsetsMin[k] * 60000;
        const keyMin = Math.round(candMs / 60000);
        if (yaEval.has(keyMin)) continue;
        yaEval.add(keyMin);
        const fRef = new Date(candMs);
        wrap.innerHTML = `
          <div class="plan-cmp-loading">
            <div>Refinando horario óptimo estimado (${esc(E.formatoFechaHoraCorta(fRef))})...</div>
            <div class="plan-cmp-progress"><span style="width:${Math.min(99, Math.round(((candidatos.length + k + 1) / (candidatos.length + 4)) * 100))}%"></span></div>
          </div>
        `;
        await new Promise((resolve) => window.setTimeout(resolve, 0));
        if (myToken !== compareRunToken || (modal && modal.hidden)) return;
        const ev = evaluarVentanaZarpada(fRef, ctx);
        if (ev.score < optimo.score) optimo = ev;
      }
    }

    if (myToken !== compareRunToken) return;
    state.compareResultados = resultados;
    state.compareOptimoRefinado = optimo;
    renderTablaComparativa();
  }

  function renderTablaComparativa() {
    const wrap = document.getElementById("plan-cmp-table-wrap");
    const bestEl = document.getElementById("plan-cmp-best-banner");
    const resultados = state.compareResultados || [];
    if (!wrap) return;
    const E = window.HorizonteEstima;

    if (!resultados.length) {
      wrap.innerHTML = `<div class="plan-cmp-loading">No se pudieron evaluar ventanas para esta ruta.</div>`;
      return;
    }

    let mejorIdx = 0;
    for (let i = 1; i < resultados.length; i++) {
      if (resultados[i].score < resultados[mejorIdx].score) mejorIdx = i;
    }
    const bestGrid = resultados[mejorIdx];
    const optimo = state.compareOptimoRefinado || bestGrid;
    const top3 = resultados.slice().sort((a, b) => a.score - b.score).slice(0, 3);

    if (bestEl && optimo) {
      const calTxt = optimo.caladoEstado === "ok"
        ? `Calado OK (${optimo.caladoMin} m)`
        : optimo.caladoEstado === "precaucion"
          ? `Resguardo justo (${optimo.caladoMin} m)`
          : `Atención calado (${optimo.caladoMin} m)`;
      const acTxt = optimo.modelosCount >= 2
        ? (optimo.hayDivergencia ? `⚠ Modelos divergen (${optimo.acuerdoMedio}%)` : `Acuerdo ${optimo.modelosCount} mod.: ${optimo.acuerdoMedio}%`)
        : "Pronóstico activo";
      const motivosHtml = [
        ...(optimo.motivos || []).slice(0, 4).map((m) => `<span class="cmp-reason-chip">✓ ${esc(m)}</span>`),
        ...(optimo.advertencias || []).slice(0, 2).map((a) => `<span class="cmp-reason-chip is-warn">⚠ ${esc(a)}</span>`)
      ].join("");

      const top3Html = top3
        .map(
          (t, i) =>
            `<button type="button" class="cmp-top-pill" data-cmp-pick-top="${i}" title="Aplicar ${esc(t.label)}">#${i + 1} ${esc(t.label)} (${E.formatoDuracion(t.durTotalH)})</button>`
        )
        .join("");

      bestEl.innerHTML = `
        <div class="cmp-optimo-box">
          <div class="cmp-optimo-top">
            <div>
              <span class="cmp-best-pill">&#127919; Horario óptimo de salida estimado</span>
              <strong class="cmp-optimo-hora">${esc(optimo.label)} &rarr; ETA ${E.formatoHoraLocal(optimo.eta)}</strong>
            </div>
            <div class="cmp-optimo-actions">
              <button id="plan-cmp-apply-best" type="button" class="plan-btn plan-btn-primary plan-btn-sm">Aplicar horario óptimo (${E.formatoHoraLocal(optimo.fecha)})</button>
            </div>
          </div>
          <div class="cmp-optimo-stats">
            <span>⏱ <strong>${E.formatoDuracion(optimo.durTotalH)}</strong> (${optimo.distTotal} MN)</span>
            <span>💨 <strong>${optimo.vientoIniKt}→${optimo.vientoMaxKt} kt</strong> (peor racha ${optimo.peorRachaModelos} kt)</span>
            <span>🌊 ${esc(optimo.corrTexto)}</span>
            <span>⚓ ${calTxt}</span>
            <span>⚖️ ${esc(acTxt)}</span>
          </div>
          ${motivosHtml ? `<div class="cmp-reasons-row">${motivosHtml}</div>` : ""}
          <div class="cmp-top3-row">
            <span class="cmp-sub">Alternativas destacadas:</span>
            ${top3Html}
          </div>
        </div>
      `;
      bestEl.hidden = false;
      const btnBest = document.getElementById("plan-cmp-apply-best");
      if (btnBest) btnBest.addEventListener("click", () => aplicarVentanaComparada(optimo));
      bestEl.querySelectorAll("[data-cmp-pick-top]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const item = top3[Number(btn.dataset.cmpPickTop)];
          if (item) aplicarVentanaComparada(item);
        });
      });
    }

    const actualMs = state.fechaZarpada ? state.fechaZarpada.getTime() : 0;
    const rowsHtml = resultados
      .map((r, idx) => {
        const esBest = idx === mejorIdx;
        const esActual = Math.abs(r.fecha.getTime() - actualMs) < 35 * 60000;
        const esAzul = state.compareOverlay && state.compareOverlay.fecha.getTime() === r.fecha.getTime();
        const calIcon = r.caladoEstado === "ok" ? "✓ OK" : r.caladoEstado === "precaucion" ? "⚠ Justo" : "✕ Varada";
        const meteoBadges = r.alertasMeteo
          .slice(0, 2)
          .map((a) => `<span class="cmp-alert-chip is-${a.nivel}">${esc(a.titulo)}</span>`)
          .join("");
        const diaIcon = r.tramosNoche === 0 ? "☀ Día" : r.llegaDeDia ? "🌗 Mixta" : "🌙 Noct.";
        const acCls = r.hayDivergencia ? "peligro" : r.acuerdoMedio >= 80 ? "ok" : "precaucion";
        const acLbl = r.hayDivergencia ? `⚠ Div. (${r.acuerdoMedio}%)` : r.acuerdoMedio >= 80 ? `✓ Alto (${r.acuerdoMedio}%)` : `~ Med (${r.acuerdoMedio}%)`;

        return `
          <tr class="${esBest ? "is-best-row" : ""} ${esAzul ? "is-overlay-row" : ""}">
            <td>
              <div class="cmp-time-main">
                <strong>${esc(r.label)}</strong>
                ${esBest ? '<span class="cmp-badge-star">&#11088; Mejor franja</span>' : ""}
                ${esActual ? '<span class="cmp-badge-now">Actual</span>' : ""}
              </div>
              <div class="cmp-sub">ETA ${E.formatoHoraLocal(r.eta)} · <strong>${E.formatoDuracion(r.durTotalH)}</strong></div>
            </td>
            <td>
              <span class="cmp-pill is-${r.caladoEstado}">${calIcon}</span>
              <div class="cmp-sub">Mín. ${r.caladoMin.toFixed(2)} m</div>
            </td>
            <td>
              <div><strong>${r.vientoIniKt}→${r.vientoMaxKt} kt</strong> <span class="cmp-sub">${E.direccionCardinal(r.vientoIniDir)}→${E.direccionCardinal(r.vientoMaxDir)}</span></div>
              <div class="cmp-alerts-row">${meteoBadges || '<span class="cmp-sub">Sin alertas</span>'}</div>
            </td>
            <td>
              <span class="cmp-pill is-${acCls}">${acLbl}</span>
              <div class="cmp-sub">Peor R: ${r.peorRachaModelos} kt</div>
            </td>
            <td>
              <span class="cmp-corr is-${r.corrClase}">${esc(r.corrTexto)}</span>
            </td>
            <td>
              <div><strong>${r.distTotal} MN</strong> · ${r.viradas} vir.</div>
              <div class="cmp-sub">${r.pctMotor}% motor · ${diaIcon}</div>
            </td>
            <td>
              <div class="cmp-actions">
                <button type="button" class="plan-btn plan-btn-primary plan-btn-sm" data-cmp-apply="${idx}">Aplicar</button>
                <button type="button" class="plan-btn ${esAzul ? "plan-btn-navy" : "plan-btn-outline"} plan-btn-sm" data-cmp-overlay="${idx}" title="Superponer en azul punteado sobre la carta">${esAzul ? "Azul ✓" : "Superponer"}</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    wrap.innerHTML = `
      <table class="plan-cmp-table">
        <thead>
          <tr>
            <th>Zarpada &rarr; ETA</th>
            <th>Calado / Agua</th>
            <th>Viento y Meteo</th>
            <th>Certeza (5 mod.)</th>
            <th>Corriente</th>
            <th>Derrota</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;

    wrap.querySelectorAll("[data-cmp-apply]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.cmpApply);
        aplicarVentanaComparada(state.compareResultados[idx]);
      });
    });

    wrap.querySelectorAll("[data-cmp-overlay]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.cmpOverlay);
        const elegido = state.compareResultados[idx];
        if (!elegido) return;
        if (state.compareOverlay && state.compareOverlay.fecha.getTime() === elegido.fecha.getTime()) {
          quitarSuperposicionComparativa();
        } else {
          state.compareOverlay = elegido;
          dibujarRutaComparativaEnMapa();
          mostrarToast(`Superpuesta en azul: zarpada ${elegido.label} (${E.formatoDuracion(elegido.durTotalH)}).`);
        }
        renderTablaComparativa();
      });
    });
  }

  // ---- Resumen, Tabla de Piernas con Columnas Desactivables y Triángulo SVG ----
  function calcularResumenDerrota() {
    const E = window.HorizonteEstima;
    if (!state.piernas.length) {
      return {
        distancia_total_mn: 0,
        distancia_directa_mn: 0,
        duracion_total_h: 0,
        sog_media: 0,
        calado_min_m: 0,
        cartas: [],
        tramos_nocturnos: 0,
        tramos_motor: 0,
        alertas_totales: 0
      };
    }
    const distTotal = state.piernas.reduce((a, p) => a + p.distancia_mn, 0);
    const durTotal = state.piernas.reduce((a, p) => a + p.duracion_h, 0);
    const sogMedia = durTotal > 0 ? distTotal / durTotal : 0;
    const caladoMin = Math.min(...state.piernas.map((p) => p.calado_determinante_m));
    const cartas = Array.from(new Set(state.piernas.flatMap((p) => p.cartas)));
    const pA = state.waypoints[0];
    const pB = state.waypoints[state.waypoints.length - 1];
    const distDir = pA && pB ? E.distanciaMN(pA.lat, pA.lon, pB.lat, pB.lon) : distTotal;

    return {
      distancia_total_mn: Number(distTotal.toFixed(2)),
      distancia_directa_mn: Number(distDir.toFixed(2)),
      duracion_total_h: Number(durTotal.toFixed(2)),
      sog_media: Number(sogMedia.toFixed(2)),
      calado_min_m: Number(caladoMin.toFixed(2)),
      cartas,
      tramos_nocturnos: state.piernas.filter((p) => p.es_nocturno).length,
      tramos_motor: state.piernas.filter((p) => p.usa_motor).length,
      alertas_totales: state.piernas.reduce((a, p) => a + p.alertas.length, 0)
    };
  }

  function renderSelectorColumnas() {
    const pop = document.getElementById("plan-col-popover");
    if (!pop) return;
    const cols = [
      ["rumbos", "Rumbos (COG, Rv, Rm, Rc)"],
      ["velocidades", "Velocidades (Vp y SOG)"],
      ["viento", "Viento, Amura / Motor"],
      ["corriente", "Corriente y Abatimiento"],
      ["profundidad", "Calado determ. y Fondo"],
      ["peligros", "Peligros cercanos"],
      ["cartas", "Carta oficial de ref."]
    ];
    pop.innerHTML = cols
      .map(
        ([k, label]) => `
      <label class="plan-layer-check">
        <input type="checkbox" data-col-key="${k}" ${state.columnasVisibles[k] ? "checked" : ""} />
        <span>${label}</span>
      </label>`
      )
      .join("");
    pop.querySelectorAll("[data-col-key]").forEach((chk) => {
      chk.addEventListener("change", () => {
        state.columnasVisibles[chk.dataset.colKey] = chk.checked;
        renderResumenYTabla();
      });
    });
  }

  function renderResumenYTabla() {
    const E = window.HorizonteEstima;
    const res = calcularResumenDerrota();
    const sumEl = document.getElementById("plan-summary-grid");
    const tableEl = document.getElementById("plan-legs-table");
    const triEl = document.getElementById("plan-triangulo-container");
    if (!sumEl || !tableEl) return;

    const caladoReq = Number(state.veleroActivo.calado_m) + Number(state.veleroActivo.resguardo_quilla_m || 0.35);
    const kpiCaladoCls = !state.piernas.length
      ? ""
      : res.calado_min_m < state.veleroActivo.calado_m
        ? "is-danger"
        : res.calado_min_m < caladoReq
          ? "is-warn"
          : "";

    sumEl.innerHTML = `
      <div class="plan-kpi">
        <div class="plan-kpi-label">Distancia navegada</div>
        <div class="plan-kpi-value">${res.distancia_total_mn} MN</div>
        <div class="plan-kpi-sub">Lineal A→B: ${res.distancia_directa_mn} MN</div>
      </div>
      <div class="plan-kpi">
        <div class="plan-kpi-label">Tiempo total / ETA</div>
        <div class="plan-kpi-value">${E.formatoDuracion(res.duracion_total_h)}</div>
        <div class="plan-kpi-sub">${state.piernas.length ? `Llegada ${E.formatoFechaHoraCorta(state.piernas[state.piernas.length - 1].eta)}` : "Sin derrota"}</div>
      </div>
      <div class="plan-kpi">
        <div class="plan-kpi-label">Velocidad media (SOG)</div>
        <div class="plan-kpi-value">${res.sog_media} kt</div>
        <div class="plan-kpi-sub">${res.tramos_motor ? `${res.tramos_motor} tramo(s) a motor` : "100% a vela"}${res.tramos_nocturnos ? ` · 🌙 ${res.tramos_nocturnos}` : ""}</div>
      </div>
      <div class="plan-kpi ${kpiCaladoCls}">
        <div class="plan-kpi-label">Calado determinante mín.</div>
        <div class="plan-kpi-value">${state.piernas.length ? `${res.calado_min_m.toFixed(2)} m` : "—"}</div>
        <div class="plan-kpi-sub">Barco: ${Number(state.veleroActivo.calado_m).toFixed(2)} m (+${Number(state.veleroActivo.resguardo_quilla_m || 0.35).toFixed(2)} m)</div>
      </div>
      <div class="plan-kpi">
        <div class="plan-kpi-label">Cartas oficiales</div>
        <div class="plan-kpi-value" style="font-size:0.86rem;">${res.cartas.length ? esc(res.cartas.join(", ")) : "SHN H-118 / H-116"}</div>
        <div class="plan-kpi-sub">${res.alertas_totales ? `${res.alertas_totales} alerta(s) en bordes` : "Sin alertas críticas"}</div>
      </div>
    `;

    if (!state.piernas.length) {
      tableEl.innerHTML = `<tbody><tr><td style="text-align:center;padding:1.25rem;color:#64748b;">
        Todavía no hay bordes trazados. Tocá <strong>«Simular derrota óptima»</strong> o hacé clic en el mapa para marcar tus puntos de virada.
      </td></tr></tbody>`;
      if (triEl) triEl.innerHTML = "";
      return;
    }

    const c = state.columnasVisibles;
    tableEl.innerHTML = `
      <thead>
        <tr>
          <th>Borde</th>
          <th>Dist. / ETA</th>
          ${c.rumbos ? "<th>COG / Rv / Rm</th>" : ""}
          ${c.velocidades ? "<th>Vp / SOG</th>" : ""}
          ${c.viento ? "<th>Viento y Amura</th>" : ""}
          ${c.corriente ? "<th>Corriente / Abat.</th>" : ""}
          ${c.profundidad ? "<th>Calado det. / Fondo</th>" : ""}
          ${c.peligros ? "<th>Peligros cercanos</th>" : ""}
          ${c.cartas ? "<th>Carta</th>" : ""}
        </tr>
      </thead>
      <tbody>
        ${state.piernas
          .map((p, idx) => {
            const sel = idx === state.piernaSeleccionadaIdx ? "is-selected" : "";
            const rowSt = p.estado === "peligro" ? "row-peligro" : p.estado === "precaucion" ? "row-precaucion" : "";
            const hayDivPierna = p.viento?.acuerdo === "divergencia" && (p.viento?.modelosCount || 1) >= 2;
            const badges = [
              p.usa_motor ? `<span class="plan-badge plan-badge-motor">Motor</span>` : "",
              p.es_nocturno ? `<span class="plan-badge plan-badge-night">🌙 Noche</span>` : "",
              hayDivPierna ? `<span class="plan-badge plan-badge-warn" title="Los 5 modelos discrepan en este tramo (${p.viento.ktMin}–${p.viento.ktMax} kt)">⚖️ Modelos divergen</span>` : "",
              p.estado === "peligro" ? `<span class="plan-badge plan-badge-danger">Alerta</span>` : p.estado === "precaucion" ? `<span class="plan-badge plan-badge-warn">Atención</span>` : ""
            ].filter(Boolean).join(" ");

            return `
              <tr class="${sel} ${rowSt}" data-leg-idx="${idx}">
                <td>
                  <strong>#${idx + 1}</strong> ${esc(p.desde.nombre || `WP${idx + 1}`)} &rarr; ${esc(p.hasta.nombre || `WP${idx + 2}`)}<br>
                  ${badges}
                </td>
                <td><strong>${p.distancia_mn} MN</strong><br><small>${esc(E.formatoDuracion(p.duracion_h))} · ETA ${esc(E.formatoHoraLocal(p.eta))}</small></td>
                ${c.rumbos ? `<td>COG ${E.formatoGrados(p.cog)}<br><strong>Rv ${E.formatoGrados(p.rv)}</strong> · Rm ${E.formatoGrados(p.rm)}${p.desvio ? `<br><small>Rc ${E.formatoGrados(p.rc)}</small>` : ""}</td>` : ""}
                ${c.velocidades ? `<td>Vp ${p.vp} kt<br><strong>SOG ${p.sog} kt</strong></td>` : ""}
                ${c.viento ? `<td>${p.viento.kt} kt (${esc(E.direccionCardinal(p.viento.dir))})${p.viento.modelosCount > 1 && p.viento.ktSpread >= 2 ? ` <small style="color:#475569;">(${Math.round(p.viento.ktMin)}–${Math.round(p.viento.ktMax)})</small>` : ""}<br><small>${esc(p.amura.texto)}</small></td>` : ""}
                ${c.corriente ? `<td>${E.formatoGrados(p.corriente.dir)} · ${p.corriente.kt} kt<br><small>Abat. ${p.abatimiento_deg}° (${esc(p.corriente.estado)})</small></td>` : ""}
                ${c.profundidad ? `<td><strong>${p.calado_determinante_m.toFixed(2)} m</strong> <small>(PRS ${p.sonda_min_prs_m.toFixed(1)}m)</small><br><small>${esc(p.calidad_fondo)}</small></td>` : ""}
                ${c.peligros ? `<td style="max-width:210px;"><small>${p.peligros.length ? p.peligros.slice(0, 2).map(esc).join(" · ") : "Libre en margen"}</small></td>` : ""}
                ${c.cartas ? `<td><small>${esc(p.cartas.join(", "))}</small></td>` : ""}
              </tr>`;
          })
          .join("")}
      </tbody>
    `;

    tableEl.querySelectorAll("[data-leg-idx]").forEach((tr) => {
      tr.addEventListener("click", () => {
        state.piernaSeleccionadaIdx = Number(tr.dataset.legIdx);
        renderResumenYTabla();
        dibujarDerrotaEnMapa();
        actualizarHUDVientoYCorriente(state.piernas[state.piernaSeleccionadaIdx]);
      });
    });

    // Triángulo de velocidades de la pierna seleccionada
    const pSel = state.piernas[state.piernaSeleccionadaIdx];
    if (triEl && pSel) {
      const dmSigno = pSel.dm < 0 ? `${Math.abs(pSel.dm).toFixed(1)}° W (-)` : `${pSel.dm.toFixed(1)}° E (+)`;
      triEl.innerHTML = `
        <div class="plan-triangulo-box">
          <div>${E.renderTrianguloVelocidadesSVG(pSel)}</div>
          <div class="plan-triangulo-formulas">
            <h4>Triángulo de Velocidades y Resolución de Estima — Borde #${pSel.indice + 1}</h4>
            <div class="plan-formula-row c-green">
              <strong>Derrota deseada sobre el fondo (Verde):</strong> COG = ${E.formatoGrados(pSel.cog)} · SOG = ${pSel.sog} kt · Dist = ${pSel.distancia_mn} MN
            </div>
            <div class="plan-formula-row c-orange">
              <strong>Vector Corriente (Naranja):</strong> hacia ${E.formatoGrados(pSel.corriente.dir)} (${esc(E.direccionCardinal(pSel.corriente.dir))}) · Ic = ${pSel.corriente.kt} kt (${esc(pSel.corriente.estado)})
            </div>
            <div class="plan-formula-row c-blue">
              <strong>Vector Superficie / Proa (Azul):</strong> Vp = ${pSel.vp} kt · Rs = ${E.formatoGrados(pSel.rs)} · Abatimiento = ${pSel.abatimiento_deg}° &rarr; <strong>Rv = ${E.formatoGrados(pSel.rv)}</strong>
            </div>
            <div class="plan-formula-row">
              <strong>Conversión Magnética (Patrón):</strong> Rm = Rv − Dm = ${E.formatoGrados(pSel.rv)} − (${dmSigno}) = <strong>${E.formatoGrados(pSel.rm)}</strong>
              ${pSel.desvio ? ` &nbsp;|&nbsp; Rc = Rm − Δ (${pSel.desvio}°) = <strong>${E.formatoGrados(pSel.rc)}</strong>` : ""}
            </div>
            ${pSel.alertas.length ? `<div class="box-warn" style="margin:0;"><strong>Alertas del borde:</strong> ${pSel.alertas.map(esc).join(" ")}</div>` : ""}
          </div>
        </div>
      `;
    }
  }

  // ---- Subvista 2: Seguridad, VHF y Puertos de Abrigo ----
  function renderSeguridadVHF() {
    const wrap = document.getElementById("plan-subview-seguridad");
    if (!wrap || !state.region) return;
    const Exp = window.HorizonteExportador;
    const estaciones = Exp.obtenerEstacionesVhfDeRuta(state.region, state.waypoints);
    const puertos = Exp.obtenerPuertosAbrigoDeRuta(state.region, state.waypoints);

    wrap.innerHTML = `
      <div class="plan-safety-grid">
        <div class="plan-safety-card">
          <h4>Estaciones Costeras VHF en tu Derrota</h4>
          <ul class="plan-safety-list">
            <li><strong>Canal 16:</strong> Llamada, seguridad y emergencia (escucha obligatoria).</li>
            <li><strong>Canales 6 / 8:</strong> Barco a barco · <strong>Canal 15:</strong> Meteo · <strong>Canal 71:</strong> Mitre / YPC / YCU · <strong>Canal 74:</strong> CNSI.</li>
            ${estaciones
              .map(
                (e) =>
                  `<li><strong>${esc(e.nombre)} (${esc(e.pais)}):</strong> ${esc(e.indicativo)} · VHF <strong>${esc(e.canales)}</strong></li>`
              )
              .join("")}
          </ul>
        </div>
        <div class="plan-safety-card">
          <h4>Puertos de Abrigo / Alternativos Cercanos</h4>
          <ul class="plan-safety-list">
            ${puertos
              .map(
                (p) =>
                  `<li><strong>${esc(p.nombre)} (${esc(p.pais)})</strong> ${p.dist_min_mn !== undefined ? `— a ${esc(p.dist_min_mn)} MN` : ""} · Calado acceso ${esc(p.calado_acceso_m)} m · VHF ${esc(p.vhf)}</li>`
              )
              .join("")}
          </ul>
        </div>
        <div class="plan-safety-card">
          <h4>Checklist Pre-Zarpada y Despacho</h4>
          <ul class="plan-safety-list">
            <li><strong>Rol Online PNA (cruces a ROU):</strong> <code>dnau.prefecturanaval.gob.ar</code> (2–3 días antes; imprimir entrada y salida).</li>
            <li>Verificar aceite de motor, gasoil, esclusas, salvavidas, bengalas, VHF en Canal 16 y tabla de mareas.</li>
            <li>En cruces de canales comerciales (Mitre, Acceso, Farallón, Montevideo): motor listo y vigilancia de buques/ferries.</li>
            <li>Izar pabellón nacional y bandera de cortesía uruguaya en obenque de estribor al ingresar a aguas ROU.</li>
          </ul>
        </div>
      </div>
    `;
  }

  // ---- Subvista 3: Mis Viajes Guardados y Aportes ----
  function renderViajesYAportes() {
    const wrap = document.getElementById("plan-subview-viajes");
    if (!wrap) return;
    const E = window.HorizonteEstima;

    const viajesHtml = state.viajesGuardados.length
      ? state.viajesGuardados
          .map(
            (v) => `
          <div class="plan-saved-item">
            <div>
              <strong>${esc(v.nombre)}</strong>
              <div style="font-size:0.78rem;color:#4b5d75;">
                ${esc(v.origen_nombre || "Origen")} &rarr; ${esc(v.destino_nombre || "Destino")} ·
                Modo ${esc(v.modo)}${v.resumen_json?.distancia_total_mn ? ` · ${esc(v.resumen_json.distancia_total_mn)} MN` : ""} ·
                ${v.fecha_zarpada ? esc(E.formatoFechaHoraCorta(new Date(v.fecha_zarpada))) : ""}
              </div>
            </div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="plan-btn plan-btn-navy plan-btn-sm" data-load-trip="${esc(v.id)}">Cargar</button>
              <button type="button" class="plan-btn plan-btn-danger plan-btn-sm" data-del-trip="${esc(v.id)}">Borrar</button>
            </div>
          </div>`
          )
          .join("")
      : `<p style="font-size:0.84rem;color:#64748b;">Todavía no guardaste ninguna derrota. Usá el botón «Guardar viaje» arriba.</p>`;

    const aportesHtml = state.aportes.length
      ? state.aportes
          .slice(0, 12)
          .map(
            (a) =>
              `<li><strong>[${esc(a.zona_tramo)} · ${esc(a.categoria)}]</strong> ${esc(a.comentario)} <span style="color:#64748b;">(${esc(nombrePublicoSeguro(a.autor_nombre, "Patrón"))} · ${esc(a.estado)})</span></li>`
          )
          .join("")
      : `<li style="color:#64748b;">Aún no hay recomendaciones cargadas. Podés sumar una antes de exportar el PDF de Derrotero.</li>`;

    const reportesHtml = state.reportes.length
      ? state.reportes
          .slice(0, 10)
          .map(
            (r) =>
              `<li><strong>[${esc(String(r.tipo_error || "").replace(/_/g, " "))}]</strong> ${esc(r.descripcion)} <span style="color:#64748b;">(${r.evitar_en_simulacion ? `evita ${esc(r.radio_evitar_mn)} MN` : "informativo"} · ${esc(r.estado)})</span></li>`
          )
          .join("")
      : `<li style="color:#64748b;">Sin reportes de simulación registrados.</li>`;

    wrap.innerHTML = `
      <div class="plan-safety-grid">
        <div class="plan-safety-card">
          <h4>Mis Derrotas Guardadas</h4>
          <div class="plan-saved-list">${viajesHtml}</div>
        </div>
        <div class="plan-safety-card">
          <h4>Recomendaciones de Navegantes (incluidas en PDF)</h4>
          <ul class="plan-safety-list">${aportesHtml}</ul>
          <h4 style="margin-top:0.85rem;">Reportes de Simulación Activos</h4>
          <ul class="plan-safety-list">${reportesHtml}</ul>
        </div>
      </div>
    `;

    wrap.querySelectorAll("[data-load-trip]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const tripId = String(btn.dataset.loadTrip);
        let v = state.viajesGuardados.find((x) => String(x.id) === tripId);
        if (!v) return;

        // Cargar detalle pesado (waypoints, velero_snapshot, escenario_json) bajo demanda al abrir el viaje
        if (!Array.isArray(v.waypoints_json) && typeof window.HorizontePlanStorage?.cargarViajeDetalle === "function") {
          btn.disabled = true;
          const prevTxt = btn.textContent;
          btn.textContent = "Cargando...";
          try {
            const { item } = await window.HorizontePlanStorage.cargarViajeDetalle(v.id);
            if (item) {
              v = item;
              const idx = state.viajesGuardados.findIndex((x) => String(x.id) === tripId);
              if (idx >= 0) state.viajesGuardados[idx] = item;
            }
          } finally {
            btn.disabled = false;
            btn.textContent = prevTxt;
          }
        }

        state.modo = v.modo || "manual";
        if (v.fecha_zarpada) state.fechaZarpada = new Date(v.fecha_zarpada);
        if (v.velero_snapshot && v.velero_snapshot.eslora_ft) {
          state.veleroActivo = window.HorizonteEstima.clonarVelero(v.velero_snapshot);
        }
        if (v.escenario_json && v.escenario_json.vientoKt !== undefined) {
          state.ficticio = { ...state.ficticio, ...v.escenario_json };
        }
        state.waypoints = Array.isArray(v.waypoints_json) ? v.waypoints_json.map((w) => ({ ...w })) : [];
        actualizarSelectorVeleros();
        actualizarBotonesModo();
        renderControlesModo();
        dibujarCanchaRegata();
        recalcularDerrota();
        if (state.waypoints.length >= 2) {
          state.map.fitBounds(window.L.latLngBounds(state.waypoints.map((w) => [w.lat, w.lon])).pad(0.18));
        }
        mostrarToast(`Viaje «${v.nombre}» cargado.`);
      });
    });

    wrap.querySelectorAll("[data-del-trip]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.delTrip;
        await window.HorizontePlanStorage.eliminarViaje(id);
        state.viajesGuardados = state.viajesGuardados.filter((x) => String(x.id) !== String(id));
        renderViajesYAportes();
        mostrarToast("Viaje eliminado.");
      });
    });
  }

  // ---- Gestión de Veleros (3 Presets + Modal de Edición Completa) ----
  function actualizarSelectorVeleros() {
    const sel = document.getElementById("plan-boat-select");
    const pill = document.getElementById("plan-boat-specs");
    if (!sel) return;
    const presets = Object.values(window.HorizonteEstima.VELERO_PRESETS);

    let html = `<optgroup label="Presets Río de la Plata">`;
    presets.forEach((p) => {
      html += `<option value="preset:${esc(p.id)}">${esc(p.nombre)} (${numAttr(p.eslora_ft, 28)} ft)</option>`;
    });
    html += `</optgroup>`;

    if (state.velerosUsuario.length) {
      html += `<optgroup label="Mis veleros guardados">`;
      state.velerosUsuario.forEach((v) => {
        html += `<option value="user:${esc(v.id)}">${esc(v.nombre)} (${numAttr(v.eslora_ft, 28)} ft)</option>`;
      });
      html += `</optgroup>`;
    }

    sel.innerHTML = html;
    const valActual = state.velerosUsuario.some((v) => String(v.id) === String(state.veleroActivo?.id))
      ? `user:${state.veleroActivo.id}`
      : `preset:${state.veleroActivo?.preset_base || state.veleroActivo?.id || "rio_de_la_plata"}`;
    sel.value = valActual;

    if (pill && state.veleroActivo) {
      const v = state.veleroActivo;
      pill.textContent = `${v.eslora_ft} ft · Calado ${Number(v.calado_m).toFixed(2)} m · Ceñida ${v.angulo_cenida_deg}°${v.usar_motor_bajo_viento ? ` · Motor si racha <${v.umbral_motor_kt}kt (${v.velocidad_motor_kt}kt)` : ""}`;
    }
  }

  function abrirModalVelero() {
    const modal = document.getElementById("plan-modal-boat");
    const body = document.getElementById("plan-modal-boat-body");
    if (!modal || !body) return;
    const v = state.veleroActivo;
    const polar = v.polar_json || window.HorizonteEstima.VELERO_PRESETS.rio_de_la_plata.polar_json;
    const ab = v.abatimiento_json || window.HorizonteEstima.VELERO_PRESETS.rio_de_la_plata.abatimiento_json;

    const filasPolar = (polar.tws || [6, 10, 15, 20, 25])
      .map((tws, r) => {
        const celdas = (polar.twa || [45, 60, 90, 135, 180])
          .map((_, c) => `<td><input type="number" step="0.1" min="0.5" max="20" data-polar-r="${r}" data-polar-c="${c}" value="${numAttr(polar.vel?.[r]?.[c], 4)}" /></td>`)
          .join("");
        return `<tr><th>${numAttr(tws, 10)} kt</th>${celdas}</tr>`;
      })
      .join("");

    const celdasAb = [45, 60, 90, 135, 180]
      .map((ang) => `<td><input type="number" step="0.5" min="0" max="20" data-ab-ang="${ang}" value="${numAttr(ab[String(ang)] ?? 0, 0)}" /></td>`)
      .join("");

    body.innerHTML = `
      <div class="plan-form-grid">
        <div class="plan-field"><label>Nombre del velero</label><input id="vb-nombre" type="text" maxlength="80" value="${esc(v.nombre)}" /></div>
        <div class="plan-field"><label>Matrícula / REY (opcional)</label><input id="vb-mat" type="text" maxlength="40" value="${esc(v.matricula || "")}" placeholder="Ej. REY 025438" /></div>
        <div class="plan-field"><label>Eslora (pies · ft)</label><input id="vb-eslora" type="number" step="0.5" min="14" max="120" value="${numAttr(v.eslora_ft, 28)}" /></div>
        <div class="plan-field"><label>Calado (metros · m)</label><input id="vb-calado" type="number" step="0.05" min="0.3" max="6" value="${numAttr(v.calado_m, 1.3)}" /></div>
        <div class="plan-field"><label>Resguardo quilla (m)</label><input id="vb-resg" type="number" step="0.05" min="0" max="2" value="${numAttr(v.resguardo_quilla_m ?? 0.4, 0.4)}" /></div>
        <div class="plan-field"><label>Ángulo mín. ceñida (°)</label><input id="vb-cenida" type="number" min="25" max="65" value="${numAttr(v.angulo_cenida_deg, 42)}" /></div>
        <div class="plan-field"><label>Margen respeto peligros (MN)</label><input id="vb-margen" type="number" step="0.05" min="0.05" max="2" value="${numAttr(v.margen_respeto_mn ?? 0.15, 0.15)}" /></div>
        <div class="plan-field"><label>Desvío compás Δ (°)</label><input id="vb-desvio" type="number" step="0.5" min="-15" max="15" value="${numAttr(v.desvio_compas_deg ?? 0, 0)}" /></div>
      </div>

      <div style="background:#f0f9ff;border:1px solid #bae6fd;border-radius:8px;padding:0.65rem 0.85rem;margin-bottom:0.85rem;">
        <label class="plan-layer-check" style="font-weight:700;margin-bottom:0.45rem;">
          <input id="vb-motor-on" type="checkbox" ${v.usar_motor_bajo_viento ? "checked" : ""} />
          <span>Prender motor auxiliar si las rachas caen por debajo del umbral (apunta directo corrigiendo corriente)</span>
        </label>
        <div class="plan-form-grid" style="margin-bottom:0;">
          <div class="plan-field"><label>Umbral de racha para motor (kt)</label><input id="vb-motor-umbral" type="number" step="0.5" min="0" max="15" value="${numAttr(v.umbral_motor_kt ?? 5, 5)}" /></div>
          <div class="plan-field"><label>Velocidad promedio a motor (kt)</label><input id="vb-motor-vel" type="number" step="0.5" min="1" max="20" value="${numAttr(v.velocidad_motor_kt ?? 5.5, 5.5)}" /></div>
        </div>
      </div>

      <h4 style="font-size:0.88rem;color:#182a47;margin-bottom:0.25rem;">Tabla Polar — Velocidad promedio propulsora Vp (nudos)</h4>
      <table class="plan-polar-table">
        <thead><tr><th>Viento \\ Ángulo</th><th>Ceñida 45°</th><th>Descuart. 60°</th><th>Través 90°</th><th>Aleta 135°</th><th>Popa 180°</th></tr></thead>
        <tbody>${filasPolar}</tbody>
      </table>

      <h4 style="font-size:0.88rem;color:#182a47;margin-bottom:0.25rem;">Tabla de Abatimiento según ángulo del viento (grados °)</h4>
      <table class="plan-polar-table">
        <thead><tr><th>Ceñida 45°</th><th>Descuart. 60°</th><th>Través 90°</th><th>Aleta 135°</th><th>Popa 180°</th></tr></thead>
        <tbody><tr>${celdasAb}</tr></tbody>
      </table>

      <div class="plan-modal-footer">
        <button type="button" class="plan-btn plan-btn-outline" data-close-modal="plan-modal-boat">Cancelar</button>
        <button id="vb-aplicar-sesion" type="button" class="plan-btn plan-btn-navy">Aplicar sin guardar</button>
        <button id="vb-guardar-nube" type="button" class="plan-btn plan-btn-primary">Guardar mi velero</button>
      </div>
    `;

    const leerVeleroDelForm = () => {
      const nuevo = window.HorizonteEstima.clonarVelero(state.veleroActivo);
      nuevo.nombre = document.getElementById("vb-nombre").value.trim() || "Mi Velero";
      nuevo.matricula = document.getElementById("vb-mat").value.trim();
      nuevo.eslora_ft = Number(document.getElementById("vb-eslora").value) || 28;
      nuevo.calado_m = Number(document.getElementById("vb-calado").value) || 1.3;
      nuevo.resguardo_quilla_m = Number(document.getElementById("vb-resg").value) || 0;
      nuevo.angulo_cenida_deg = Number(document.getElementById("vb-cenida").value) || 40;
      nuevo.margen_respeto_mn = Number(document.getElementById("vb-margen").value) || 0.15;
      nuevo.desvio_compas_deg = Number(document.getElementById("vb-desvio").value) || 0;
      nuevo.usar_motor_bajo_viento = document.getElementById("vb-motor-on").checked;
      nuevo.umbral_motor_kt = Number(document.getElementById("vb-motor-umbral").value) || 5;
      nuevo.velocidad_motor_kt = Number(document.getElementById("vb-motor-vel").value) || 5.5;

      body.querySelectorAll("[data-polar-r]").forEach((inp) => {
        const r = Number(inp.dataset.polarR);
        const c = Number(inp.dataset.polarC);
        nuevo.polar_json.vel[r][c] = Number(inp.value) || 3;
      });
      body.querySelectorAll("[data-ab-ang]").forEach((inp) => {
        nuevo.abatimiento_json[inp.dataset.abAng] = Number(inp.value) || 0;
      });
      return nuevo;
    };

    body.querySelector('[data-close-modal="plan-modal-boat"]').addEventListener("click", () => {
      modal.hidden = true;
    });
    document.getElementById("vb-aplicar-sesion").addEventListener("click", () => {
      state.veleroActivo = leerVeleroDelForm();
      actualizarSelectorVeleros();
      recalcularDerrota();
      modal.hidden = true;
      mostrarToast(`Velero «${state.veleroActivo.nombre}» aplicado.`);
    });
    document.getElementById("vb-guardar-nube").addEventListener("click", async () => {
      const editado = leerVeleroDelForm();
      if (Object.prototype.hasOwnProperty.call(window.HorizonteEstima.VELERO_PRESETS, editado.id)) {
        delete editado.id;
      }
      const { item, fuente } = await window.HorizontePlanStorage.guardarVelero(editado);
      state.veleroActivo = item;
      const sinPrev = state.velerosUsuario.filter((x) => String(x.id) !== String(item.id));
      sinPrev.unshift(item);
      state.velerosUsuario = sinPrev;
      actualizarSelectorVeleros();
      recalcularDerrota();
      modal.hidden = true;
      mostrarToast(`Velero guardado (${fuente === "supabase" ? "en la nube" : "en respaldo local"}).`);
    });

    modal.hidden = false;
  }

  // ---- Modales de Exportar PDF y Reportar Error ----
  function abrirModalPdf() {
    if (!state.piernas.length) {
      mostrarToast("Armá o simulá primero una derrota para imprimir el derrotero.");
      return;
    }
    const modal = document.getElementById("plan-modal-pdf");
    const orig = state.waypoints[0]?.nombre || "Origen";
    const dest = state.waypoints[state.waypoints.length - 1]?.nombre || "Destino";
    document.getElementById("plan-pdf-zona").value = `${orig} → ${dest}`;
    document.getElementById("plan-pdf-nota").value = "";
    modal.hidden = false;
  }

  async function confirmarExportarPdf(guardarNota) {
    const modal = document.getElementById("plan-modal-pdf");
    const nota = guardarNota ? document.getElementById("plan-pdf-nota").value.trim() : "";
    const zona = document.getElementById("plan-pdf-zona").value.trim() || "General";
    const categoria = document.getElementById("plan-pdf-cat").value;
    const compartir = document.getElementById("plan-pdf-compartir").checked;
    const tripulantes = document.getElementById("plan-pdf-trip").value || "3";

    if (guardarNota && nota) {
      const mid = state.waypoints[Math.floor(state.waypoints.length / 2)] || state.waypoints[0];
      const { item } = await window.HorizontePlanStorage.guardarAporte({
        region_id: state.region.id,
        zona_tramo: zona,
        categoria,
        comentario: nota,
        lat: mid?.lat,
        lon: mid?.lon,
        compartir_comunidad: compartir
      });
      if (item) {
        state.aportes.unshift(item);
        renderViajesYAportes();
      }
    }

    modal.hidden = true;
    const E = window.HorizonteEstima;
    const refPt = state.waypoints[0] || { lat: -34.56, lon: -58.39 };
    const curva = E.generarCurvaMarea24h(state.mareasData, refPt.lat, refPt.lon, state.fechaZarpada, state.ajusteMareaMeteoM);
    const nombreRuta =
      state.modo === "regata" && state.regata?.nombre
        ? state.regata.nombre
        : `${state.waypoints[0]?.nombre || "Origen"} a ${state.waypoints[state.waypoints.length - 1]?.nombre || "Destino"}`;

    window.HorizonteExportador.abrirDerroteroImprimible({
      nombreRuta,
      modo: state.modo,
      waypoints: state.waypoints,
      piernas: state.piernas,
      resumen: calcularResumenDerrota(),
      velero: state.veleroActivo,
      fechaZarpada: state.fechaZarpada,
      curvaMarea: curva,
      serieMeteo: state.serieMeteoActual,
      alertasMeteo: state.alertasMeteoActual,
      region: state.region,
      senales: state.senales,
      regataInfo: state.modo === "regata" ? state.regata : null,
      aportesAplicables: state.aportes.slice(0, 12),
      notaPatronActual: nota,
      tripulantes
    });
  }

  function abrirModalReporte() {
    if (!state.piernas.length) return;
    const modal = document.getElementById("plan-modal-report");
    const selTramo = document.getElementById("plan-rep-tramo");
    selTramo.innerHTML = state.piernas
      .map((p, i) => `<option value="${i}">Borde #${i + 1}: ${esc(p.desde.nombre || `WP${i + 1}`)} → ${esc(p.hasta.nombre || `WP${i + 2}`)}</option>`)
      .join("");
    selTramo.value = String(state.piernaSeleccionadaIdx);
    document.getElementById("plan-rep-desc").value = "";
    modal.hidden = false;
  }

  async function enviarReporteSimulacion() {
    const idx = Number(document.getElementById("plan-rep-tramo").value) || 0;
    const p = state.piernas[idx] || state.piernas[0];
    const desc = document.getElementById("plan-rep-desc").value.trim();
    if (!desc) {
      mostrarToast("Describí brevemente el error o mejora para que el simulador lo registre.");
      return;
    }
    const evitar = document.getElementById("plan-rep-evitar").checked;
    const radio = Number(document.getElementById("plan-rep-radio").value) || 0.4;
    const tipo = document.getElementById("plan-rep-tipo").value;

    const midLat = p ? Number(((p.desde.lat + p.hasta.lat) / 2).toFixed(5)) : null;
    const midLon = p ? Number(((p.desde.lon + p.hasta.lon) / 2).toFixed(5)) : null;

    const { item, fuente } = await window.HorizontePlanStorage.guardarReporte({
      region_id: state.region.id,
      tipo_error: tipo,
      descripcion: desc,
      lat: midLat,
      lon: midLon,
      evitar_en_simulacion: evitar,
      radio_evitar_mn: radio,
      contexto_json: {
        modo: state.modo,
        velero: state.veleroActivo.nombre,
        borde: idx + 1,
        viento: p?.viento,
        corriente: p?.corriente,
        rv: p?.rv,
        calado_det: p?.calado_determinante_m
      }
    });

    if (item) {
      state.reportes.unshift(item);
      dibujarReportesEnMapa();
      renderViajesYAportes();
    }

    document.getElementById("plan-modal-report").hidden = true;
    mostrarToast(`Reporte guardado (${fuente === "supabase" ? "en Supabase" : "en local"}). Recalculando...`);

    if (evitar && state.modo === "simular" && state.waypoints.length >= 2) {
      ejecutarSimulacionEntrePuntos(state.waypoints[0], state.waypoints[state.waypoints.length - 1]);
    } else {
      recalcularDerrota();
    }
  }

  // ---- Eventos globales del Planificador ----
  function actualizarBotonesModo() {
    rootEl.querySelectorAll("[data-plan-modo]").forEach((btn) => {
      const activo = btn.dataset.planModo === state.modo;
      btn.classList.toggle("is-active", activo);
      btn.setAttribute("aria-selected", String(activo));
    });
  }

  async function refrescarPronosticoYRecalcular() {
    if (state.modo !== "ficticio") {
      const ref = state.waypoints[0] || { lat: -34.56, lon: -58.15 };
      await obtenerPronosticoReal(ref.lat, ref.lon);
    }
    dibujarCapasEstaticasDinamicas();
    recalcularDerrota();
  }

  function registrarEventosUI() {
    document.getElementById("plan-btn-volver").addEventListener("click", () => {
      window.location.hash = "#inicio";
    });

    rootEl.querySelectorAll("[data-plan-modo]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        state.modo = btn.dataset.planModo;
        actualizarBotonesModo();
        if (state.modo === "regata" && !state.regata.largada && state.region?.regatas_conocidas?.length) {
          cargarRegataConocida(state.regata.idSeleccionada || state.region.regatas_conocidas[0].id);
        } else {
          renderControlesModo();
          dibujarCanchaRegata();
        }
        await refrescarPronosticoYRecalcular();
      });
    });

    document.getElementById("plan-boat-select").addEventListener("change", (e) => {
      const val = e.target.value;
      if (val.startsWith("preset:")) {
        const id = val.slice(7);
        state.veleroActivo = window.HorizonteEstima.clonarVelero(window.HorizonteEstima.VELERO_PRESETS[id]);
      } else if (val.startsWith("user:")) {
        const id = val.slice(5);
        const found = state.velerosUsuario.find((v) => String(v.id) === id);
        if (found) state.veleroActivo = window.HorizonteEstima.clonarVelero(found);
      }
      actualizarSelectorVeleros();
      recalcularDerrota();
    });

    document.getElementById("plan-btn-edit-boat").addEventListener("click", abrirModalVelero);

    // Herramientas GPS
    const layersPanel = document.getElementById("plan-layers-panel");
    document.getElementById("plan-tool-layers").addEventListener("click", () => {
      layersPanel.hidden = !layersPanel.hidden;
      document.getElementById("plan-tool-layers").classList.toggle("is-active", !layersPanel.hidden);
    });
    document.getElementById("plan-layers-close").addEventListener("click", () => {
      layersPanel.hidden = true;
      document.getElementById("plan-tool-layers").classList.remove("is-active");
    });
    document.getElementById("plan-inspector-close").addEventListener("click", cerrarFichaLateral);
    document.getElementById("plan-layers-all").addEventListener("click", () => {
      Object.keys(CAPAS_DEFAULT).forEach((k) => toggleCapa(k, true));
      renderPanelCapas();
    });
    document.getElementById("plan-layers-clean").addEventListener("click", () => {
      Object.keys(CAPAS_DEFAULT).forEach((k) => toggleCapa(k, false));
      renderPanelCapas();
    });

    // Selector de estilo base de carta (SHN H-118 / OSM / Satélite)
    rootEl.querySelectorAll("[data-basemap]").forEach((btn) => {
      btn.addEventListener("click", () => {
        cambiarBaseCarta(btn.dataset.basemap);
        mostrarToast(`Carta base cambiada a ${btn.textContent.trim()}.`);
      });
    });

    // Pantalla completa (Fullscreen API + fallback CSS fixed)
    const shellEl = document.getElementById("plan-map-shell");
    const btnFs = document.getElementById("plan-tool-fullscreen");
    const pillExitFs = document.getElementById("plan-fs-exit-pill");
    const aplicarEstadoFullscreen = (activo) => {
      state.pantallaCompleta = activo;
      shellEl.classList.toggle("is-fullscreen", activo);
      btnFs.classList.toggle("is-active", activo);
      if (pillExitFs) pillExitFs.hidden = !activo;
      document.body.classList.toggle("modal-open", activo);
      window.setTimeout(() => {
        if (state.map) state.map.invalidateSize();
      }, 120);
    };
    const togglePantallaCompleta = () => {
      if (!state.pantallaCompleta) {
        aplicarEstadoFullscreen(true);
        if (shellEl.requestFullscreen) {
          shellEl.requestFullscreen().catch(() => {});
        }
      } else {
        aplicarEstadoFullscreen(false);
        if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      }
    };
    btnFs.addEventListener("click", togglePantallaCompleta);
    if (pillExitFs) pillExitFs.addEventListener("click", togglePantallaCompleta);
    document.addEventListener("fullscreenchange", () => {
      if (!document.fullscreenElement && state.pantallaCompleta) {
        aplicarEstadoFullscreen(false);
      }
    });

    // Modo Noche (ECDIS nativo en carta SHN + luces IALA titilantes)
    document.getElementById("plan-tool-night").addEventListener("click", (e) => {
      state.modoNoche = !state.modoNoche;
      shellEl.classList.toggle("is-night", state.modoNoche);
      e.currentTarget.classList.toggle("is-active", state.modoNoche);
      if (state.baseLayerActiva && state.baseLayerActiva.redraw) {
        state.baseLayerActiva.redraw();
      }
      dibujarBarcoLucesEnMapa();
      mostrarToast(state.modoNoche ? "Modo Noche ECDIS activo: carta nocturna, luces IALA titilando, boyas ciegas atenuadas y luces del barco encendidas." : "Modo Día SHN restaurado.");
    });

    // Regla / Marcación
    const btnRuler = document.getElementById("plan-tool-ruler");
    const rulerBanner = document.getElementById("plan-ruler-banner");
    const cerrarRegla = () => {
      state.reglaActiva = false;
      state.reglaPuntos = [];
      state.rulerLayer.clearLayers();
      btnRuler.classList.remove("is-active");
      rulerBanner.hidden = true;
    };
    btnRuler.addEventListener("click", () => {
      if (state.reglaActiva) {
        cerrarRegla();
      } else {
        state.reglaActiva = true;
        state.reglaPuntos = [];
        btnRuler.classList.add("is-active");
        rulerBanner.hidden = false;
        document.getElementById("plan-ruler-text").textContent = "Hacé clic en el punto A y luego en el punto B para medir MN, Rv y Rm.";
      }
    });
    document.getElementById("plan-ruler-clear").addEventListener("click", cerrarRegla);

    // Centrar mapa
    document.getElementById("plan-tool-center").addEventListener("click", () => {
      if (state.waypoints.length >= 2) {
        state.map.fitBounds(window.L.latLngBounds(state.waypoints.map((w) => [w.lat, w.lon])).pad(0.18));
      } else if (state.region) {
        state.map.setView(state.region.centro, state.region.zoom_inicial);
      }
    });

    // Escala cartográfica clickable
    const scalePop = document.getElementById("plan-scale-popover");
    document.getElementById("plan-scale-btn").addEventListener("click", () => {
      scalePop.hidden = !scalePop.hidden;
      if (!scalePop.hidden) {
        const inp = document.getElementById("plan-scale-search");
        inp.value = "";
        renderListaCartasEscala("");
        inp.focus();
      }
    });
    document.getElementById("plan-scale-search").addEventListener("input", (e) => {
      renderListaCartasEscala(e.target.value);
    });

    // Cajón colapsable de Curva de Mareas
    const tideDrawer = document.getElementById("plan-tide-drawer");
    const toggleTide = () => {
      state.curvaMareaAbierta = !state.curvaMareaAbierta;
      tideDrawer.hidden = !state.curvaMareaAbierta;
      if (state.curvaMareaAbierta) {
        const h = state.fechaZarpada.getHours() + (state.fechaZarpada.getMinutes() >= 30 ? 0.5 : 0);
        document.getElementById("plan-tide-hour-slider").value = String(h);
        document.getElementById("plan-tide-hour-val").textContent = window.HorizonteEstima.formatoHoraLocal(state.fechaZarpada);
        actualizarPillYCurvaMareas();
      }
    };
    document.getElementById("plan-tide-pill").addEventListener("click", toggleTide);
    document.getElementById("plan-tide-close").addEventListener("click", toggleTide);

    // Cajón colapsable de Meteograma Náutico
    const meteoDrawer = document.getElementById("plan-meteo-drawer");
    const toggleMeteo = () => {
      state.meteogramaAbierto = !state.meteogramaAbierto;
      meteoDrawer.hidden = !state.meteogramaAbierto;
      if (state.meteogramaAbierto) {
        actualizarPillYMeteograma();
      }
    };
    document.getElementById("plan-meteo-pill").addEventListener("click", toggleMeteo);
    document.getElementById("plan-meteo-close").addEventListener("click", toggleMeteo);

    const meteoModelSel = document.getElementById("plan-meteo-model-select");
    if (meteoModelSel) {
      meteoModelSel.addEventListener("change", (e) => {
        state.modeloMeteo = e.target.value || "consenso";
        const cmpMod = document.getElementById("plan-cmp-modelo");
        if (cmpMod) cmpMod.value = state.modeloMeteo;
        recalcularDerrota();
        mostrarToast(`Escenario meteorológico: ${meteoModelSel.options[meteoModelSel.selectedIndex]?.text || state.modeloMeteo}.`);
      });
    }

    document.getElementById("plan-tide-hour-slider").addEventListener("input", (e) => {
      const hFloat = Number(e.target.value);
      const hh = Math.floor(hFloat);
      const mm = Math.round((hFloat - hh) * 60);
      state.fechaZarpada = new Date(
        state.fechaZarpada.getFullYear(),
        state.fechaZarpada.getMonth(),
        state.fechaZarpada.getDate(),
        hh,
        mm
      );
      document.getElementById("plan-tide-hour-val").textContent = window.HorizonteEstima.formatoHoraLocal(state.fechaZarpada);
      const inpFecha = document.getElementById("plan-inp-fecha");
      if (inpFecha) inpFecha.value = fechaLocalParaInput(state.fechaZarpada);
      dibujarCapasEstaticasDinamicas();
      recalcularDerrota();
    });

    document.getElementById("plan-tide-meteo-slider").addEventListener("input", (e) => {
      state.ajusteMareaMeteoM = Number(e.target.value);
      document.getElementById("plan-tide-meteo-val").textContent = `${state.ajusteMareaMeteoM >= 0 ? "+" : ""}${state.ajusteMareaMeteoM.toFixed(1)} m`;
      recalcularDerrota();
    });

    // Subtabs inferiores
    rootEl.querySelectorAll("[data-plan-subtab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.subtab = btn.dataset.planSubtab;
        rootEl.querySelectorAll("[data-plan-subtab]").forEach((b) => b.classList.toggle("is-active", b === btn));
        document.getElementById("plan-subview-tabla").hidden = state.subtab !== "tabla";
        document.getElementById("plan-subview-seguridad").hidden = state.subtab !== "seguridad";
        document.getElementById("plan-subview-viajes").hidden = state.subtab !== "viajes";
        document.getElementById("plan-col-toggle-wrap").hidden = state.subtab !== "tabla";
        if (state.subtab === "viajes") renderViajesYAportes();
      });
    });

    // Columnas desactivables de la tabla
    const colPop = document.getElementById("plan-col-popover");
    document.getElementById("plan-btn-cols").addEventListener("click", () => {
      colPop.hidden = !colPop.hidden;
    });

    // Exportar GPX / PDF / Guardar Viaje / Reportar Error
    document.getElementById("plan-btn-export-gpx").addEventListener("click", () => {
      if (!state.waypoints.length) {
        mostrarToast("Armá o simulá primero una derrota para descargar el .GPX.");
        return;
      }
      const nombreRuta =
      state.modo === "regata" && state.regata?.nombre
        ? state.regata.nombre
        : `${state.waypoints[0]?.nombre || "Origen"} a ${state.waypoints[state.waypoints.length - 1]?.nombre || "Destino"}`;
      window.HorizonteExportador.descargarGPX({
        nombreRuta,
        waypoints: state.waypoints,
        piernas: state.piernas,
        velero: state.veleroActivo,
        fechaZarpada: state.fechaZarpada
      });
      mostrarToast("Archivo .GPX descargado (incluye waypoints y peligros cercanos).");
    });

    document.getElementById("plan-btn-export-png")?.addEventListener("click", () => {
      if (!state.waypoints || state.waypoints.length < 2) {
        mostrarToast("Armá o simulá primero una derrota o regata para descargar la carta en PNG HD.");
        return;
      }
      const nombreRuta =
        state.modo === "regata" && state.regata?.nombre
          ? state.regata.nombre
          : `${state.waypoints[0]?.nombre || "Origen"} a ${state.waypoints[state.waypoints.length - 1]?.nombre || "Destino"}`;
      const regataInfo = state.modo === "regata" ? state.regata : null;
      const ok = window.HorizonteExportador.descargarCartaPNG({
        nombreRuta,
        region: state.region,
        senales: state.senales,
        waypoints: state.waypoints,
        piernas: state.piernas,
        regataInfo
      });
      if (ok) mostrarToast("Carta náutica descargada en PNG Ultra-HD (2200×1150 px).");
    });

    document.getElementById("plan-btn-export-pdf").addEventListener("click", abrirModalPdf);
    document.getElementById("plan-btn-pdf-sin-nota").addEventListener("click", () => confirmarExportarPdf(false));
    document.getElementById("plan-btn-pdf-confirmar").addEventListener("click", () => confirmarExportarPdf(true));

    document.getElementById("plan-btn-guardar-viaje").addEventListener("click", async () => {
      if (!state.waypoints.length) {
        mostrarToast("Trazá o simulá primero una derrota para guardarla.");
        return;
      }
      const orig = state.waypoints[0]?.nombre || "Origen";
      const dest = state.waypoints[state.waypoints.length - 1]?.nombre || "Destino";
      const { item, fuente } = await window.HorizontePlanStorage.guardarViaje({
        region_id: state.region.id,
        nombre: `${orig} → ${dest}`,
        modo: state.modo,
        origen_nombre: orig,
        destino_nombre: dest,
        fecha_zarpada: state.fechaZarpada.toISOString(),
        velero_snapshot: state.veleroActivo,
        escenario_json: state.ficticio,
        waypoints_json: state.waypoints,
        resumen_json: calcularResumenDerrota()
      });
      if (item) {
        state.viajesGuardados.unshift(item);
        renderViajesYAportes();
        mostrarToast(`Viaje guardado (${fuente === "supabase" ? "en tu cuenta Supabase" : "en respaldo local"}).`);
      }
    });

    document.getElementById("plan-btn-report-sim").addEventListener("click", abrirModalReporte);
    document.getElementById("plan-btn-rep-enviar").addEventListener("click", enviarReporteSimulacion);

    // Eventos de Comparativa de Horarios y Superposición Visual
    const cmpRango = document.getElementById("plan-cmp-rango");
    const cmpModelo = document.getElementById("plan-cmp-modelo");
    const cmpRecalc = document.getElementById("plan-cmp-recalc");
    const cmpClearOv = document.getElementById("plan-cmp-clear-overlay");
    const cmpBannerClear = document.getElementById("plan-compare-clear");
    const cmpBannerSwap = document.getElementById("plan-compare-swap");

    if (cmpRango) {
      cmpRango.addEventListener("change", () => ejecutarComparativaHorarios(cmpRango.value));
    }
    if (cmpModelo) {
      cmpModelo.addEventListener("change", (e) => {
        state.modeloMeteo = e.target.value || "consenso";
        const drMod = document.getElementById("plan-meteo-model-select");
        if (drMod) drMod.value = state.modeloMeteo;
        recalcularDerrota();
        ejecutarComparativaHorarios(cmpRango ? cmpRango.value : state.compareRango);
      });
    }
    if (cmpRecalc) {
      cmpRecalc.addEventListener("click", () => ejecutarComparativaHorarios(cmpRango ? cmpRango.value : state.compareRango));
    }
    if (cmpClearOv) {
      cmpClearOv.addEventListener("click", () => {
        quitarSuperposicionComparativa();
        renderTablaComparativa();
      });
    }
    if (cmpBannerClear) {
      cmpBannerClear.addEventListener("click", quitarSuperposicionComparativa);
    }
    if (cmpBannerSwap) {
      cmpBannerSwap.addEventListener("click", () => {
        if (state.compareOverlay) aplicarVentanaComparada(state.compareOverlay);
      });
    }

    // Cerrar modales y popovers con botón, backdrop o tecla Escape
    rootEl.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = document.getElementById(btn.dataset.closeModal);
        if (m) m.hidden = true;
      });
    });

    ["plan-modal-boat", "plan-modal-pdf", "plan-modal-report", "plan-modal-compare"].forEach((id) => {
      const m = document.getElementById(id);
      if (m) {
        m.addEventListener("click", (ev) => {
          if (ev.target === m) m.hidden = true;
        });
      }
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") return;
      if (state.pantallaCompleta) {
        state.pantallaCompleta = false;
        const sh = document.getElementById("plan-map-shell");
        if (sh) sh.classList.remove("is-fullscreen");
        const bf = document.getElementById("plan-tool-fullscreen");
        if (bf) bf.classList.remove("is-active");
        const pe = document.getElementById("plan-fs-exit-pill");
        if (pe) pe.hidden = true;
        document.body.classList.remove("modal-open");
        if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
        window.setTimeout(() => state.map && state.map.invalidateSize(), 100);
      }
      ["plan-modal-boat", "plan-modal-pdf", "plan-modal-report", "plan-modal-compare"].forEach((id) => {
        const m = document.getElementById(id);
        if (m && !m.hidden) m.hidden = true;
      });
      if (scalePop && !scalePop.hidden) scalePop.hidden = true;
      if (colPop && !colPop.hidden) colPop.hidden = true;
      cerrarFichaLateral();
    });

    document.addEventListener("click", (ev) => {
      const scaleWrap = document.querySelector(".plan-map-bottom-right");
      if (scalePop && !scalePop.hidden && scaleWrap && !scaleWrap.contains(ev.target)) {
        scalePop.hidden = true;
      }
      const colWrap = document.getElementById("plan-col-toggle-wrap");
      if (colPop && !colPop.hidden && colWrap && !colWrap.contains(ev.target)) {
        colPop.hidden = true;
      }
    });
  }

  let ultimoUsuarioCargado = null;

  async function recargarDatosUsuario() {
    if (!state.region) return;
    const uidActual = window.HorizonteAuth?.getUser?.()?.id || "anon";
    const [velRes, viajesRes, apRes, repRes] = await Promise.all([
      window.HorizontePlanStorage.cargarVeleros(),
      window.HorizontePlanStorage.cargarViajes(state.region.id),
      window.HorizontePlanStorage.cargarAportes(state.region.id),
      window.HorizontePlanStorage.cargarReportes(state.region.id)
    ]);
    state.velerosUsuario = velRes.items || [];
    state.viajesGuardados = viajesRes.items || [];
    state.aportes = apRes.items || [];
    state.reportes = repRes.items || [];
    ultimoUsuarioCargado = uidActual;
  }

  function limpiarEstadoUsuario(prevUserId) {
    if (window.HorizontePlanStorage && typeof window.HorizontePlanStorage.limpiarCacheLocal === "function") {
      window.HorizontePlanStorage.limpiarCacheLocal(prevUserId);
    }
    ultimoUsuarioCargado = null;
    state.velerosUsuario = [];
    state.viajesGuardados = [];
    state.aportes = [];
    state.reportes = [];
    state.waypoints = [];
    state.piernas = [];
    if (window.HorizonteEstima?.VELERO_PRESETS?.rio_de_la_plata) {
      state.veleroActivo = window.HorizonteEstima.clonarVelero(window.HorizonteEstima.VELERO_PRESETS.rio_de_la_plata);
    }
    if (state.inicializado) {
      actualizarSelectorVeleros();
      renderViajesYAportes();
      dibujarCapasEstaticasDinamicas();
      recalcularDerrota();
    }
  }

  if (window.HorizonteAuth && typeof window.HorizonteAuth.onSignOut === "function") {
    window.HorizonteAuth.onSignOut((prevUserId) => {
      limpiarEstadoUsuario(prevUserId);
    });
  }

  // ---- Punto de entrada público ----
  async function abrir() {
    rootEl = document.getElementById("planificador-panel");
    if (!rootEl) return;

    if (!state.inicializado) {
      if (state.cargandoRegion) return;
      state.cargandoRegion = true;

      state.fechaZarpada = fechaPorDefectoZarpada();
      state.veleroActivo = window.HorizonteEstima.clonarVelero(window.HorizonteEstima.VELERO_PRESETS.rio_de_la_plata);

      renderEstructuraBase();

      try {
        const [regResp, senResp, marResp] = await Promise.all([
          fetch(`${REGION_BASE_PATH}/region.json?v=6`),
          fetch(`${REGION_BASE_PATH}/senales.json?v=3`),
          fetch(`${REGION_BASE_PATH}/mareas-2026.json?v=2`)
        ]);
        state.region = await regResp.json();
        const senJson = await senResp.json();
        state.senales = Array.isArray(senJson?.senales) ? senJson.senales : [];
        state.mareasData = await marResp.json();

        // Cargar datos persistidos del usuario (Supabase o respaldo local)
        await recargarDatosUsuario();

        actualizarSelectorVeleros();
        renderControlesModo();
        renderPanelCapas();
        renderSelectorColumnas();
        registrarEventosUI();
        inicializarMapa();

        // Descargar pronóstico real multi-zona inicial en segundo plano
        obtenerPronosticoReal().then(() => {
          dibujarCapasEstaticasDinamicas();
          actualizarHUDVientoYCorriente(state.piernas[state.piernaSeleccionadaIdx] || null);
          actualizarPillYMeteograma();
          actualizarBarraEstado();
        });

        recalcularDerrota();
        state.inicializado = true;
      } catch (err) {
        console.error("Error iniciando Planificá tu Viaje:", err);
        mostrarToast(`Error al cargar datos del planificador: ${err.message}`);
      } finally {
        state.cargandoRegion = false;
      }
    } else {
      const uidActual = window.HorizonteAuth?.getUser?.()?.id || "anon";
      if (ultimoUsuarioCargado !== uidActual) {
        try {
          await recargarDatosUsuario();
          actualizarSelectorVeleros();
          renderViajesYAportes();
          dibujarCapasEstaticasDinamicas();
          recalcularDerrota();
        } catch (err) {
          console.warn("Error recargando datos de usuario en Planificador:", err);
        }
      }
    }

    if (state.map) {
      window.setTimeout(() => {
        state.map.invalidateSize();
      }, 120);
    }
  }

  window.HorizontePlanificador = {
    abrir,
    limpiarEstadoUsuario
  };
})();
