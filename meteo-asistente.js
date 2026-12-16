(() => {
  "use strict";

  // ============================================================================
  // Horizonte Náutico — Asistente Meteorológico 15 Días (Puente Náutico v3)
  // Arquitectura limpia en 4 pestañas + Hero de decisión en 5 segundos:
  // - Cabecera compacta + Decision Strip (Estado Hoy · METAR · Río INA · Mejor Ventana)
  // - Pestaña 1: Pronóstico 15d (Meteograma SVG interactivo + Tabla Windguru limpia
  //              + Comparador 5 modelos + Fenómenos cronológicos + Semáforo 15d)
  // - Pestaña 2: Mapa Windy / Windguru (iframe persistente, cero recargas innecesarias)
  // - Pestaña 3: Estaciones en Vivo 24 h (gráfico interactivo + calibración 5 modelos)
  // - Pestaña 4: Ventanas Go/No-Go (3 presets de barco + botón "Simular en Planificador")
  // ============================================================================

  const C = window.HorizonteMeteoCore;
  const LIMITES_KEY = "hn_meteo_limites_v1";

  const OVERLAYS_WINDY = [
    { id: "wind", label: "Viento" },
    { id: "gust", label: "Ráfagas" },
    { id: "pressure", label: "Presión" },
    { id: "waves", label: "Olas" },
    { id: "rain", label: "Lluvia / Tormenta" },
    { id: "clouds", label: "Nubes" }
  ];

  const PRESETS_VENTANA = [
    { id: "paseo", label: "🚤 Paseo tranquilo", desc: "≤14 kt · R19 · ola 0.7 m", vals: { maxKt: 14, minKt: 4, maxGust: 19, maxOla: 0.7, minHoras: 3, soloDia: true, sinLluvia: true } },
    { id: "crucero", label: "⛵ Crucero estándar", desc: "≤18 kt · R24 · ola 1.0 m", vals: { maxKt: 18, minKt: 5, maxGust: 24, maxOla: 1.0, minHoras: 3, soloDia: true, sinLluvia: true } },
    { id: "regata", label: "🏁 Regata / Fuerte", desc: "≤25 kt · R33 · ola 1.6 m", vals: { maxKt: 25, minKt: 7, maxGust: 33, maxOla: 1.6, minHoras: 3, soloDia: true, sinLluvia: false } }
  ];

  const HINTS_FILAS = {
    viento: "Viento sostenido a 10 m en nudos (kt). En Consenso muestra la mediana ponderada de los 5 modelos y el rango mín–máx.",
    rachas: "Ráfagas máximas previstas. Si superan >35% al viento sostenido indican atmósfera inestable (chubascos o frente cercano).",
    direccion: "La flecha apunta HACIA DONDE va el viento (igual que Windy). El texto indica el cuadrante DESDE donde sopla.",
    acuerdo: "Acuerdo entre ECMWF, GFS, ICON, GEM y MET.no. 'Div' indica fuerte desacuerdo en intensidad u horario del frente.",
    olas: "Altura significativa de ola (m) y período (s). En el Río de la Plata el SE/S levanta ola corta e incómoda.",
    nubesA: "Nubes Altas (Cirrus >6.000 m): su aumento suele anticipar un frente en 18–36 h.",
    nubesM: "Nubes Medias (2.000–6.000 m): al espesarse con presión bajando confirman acercamiento frontal.",
    nubesB: "Nubes Bajas (<2.000 m): asociadas a llovizna, niebla/baja visibilidad (Sudestada) o tormenta.",
    lluvia: "Precipitación (mm) en el intervalo. Más de 3–5 mm en 3 h implica lluvia moderada/fuerte y baja visibilidad.",
    presion: "Presión MSL (hPa) y tendencia en 3 h (↘ baja ≥1.4 hPa/3h). Caídas ≥2.5 hPa/3h avisan entrada frontal inminente.",
    temp: "Temperatura a 2 m (°C). Descenso brusco + rotación al SW/S confirma el pasaje del frente frío."
  };

  function cargarLimites() {
    try {
      const raw = window.localStorage.getItem(LIMITES_KEY);
      if (raw) return { maxKt: 18, minKt: 5, maxGust: 24, maxOla: 1.0, minHoras: 3, soloDia: true, sinLluvia: true, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    return { maxKt: 18, minKt: 5, maxGust: 24, maxOla: 1.0, minHoras: 3, soloDia: true, sinLluvia: true };
  }

  function guardarLimites(lim) {
    try {
      window.localStorage.setItem(LIMITES_KEY, JSON.stringify(lim));
    } catch {
      // ignore
    }
  }

  const state = {
    container: null,
    onAbrirTeoria: null,
    onAbrirPlanificador: null,
    zonaId: "rdp_interior",
    zonaCustomActiva: null,
    modeloModo: "consenso",
    tabPrincipal: "pronostico", // "pronostico" | "mapa" | "envivo" | "ventanas"
    subVistaPronostico: "tabla", // "tabla" | "comparar"
    tabVisual: "windy", // "windy" | "windguru"
    overlay: "wind",
    resolucion: "3h", // "3h" | "6h" | "diario"
    mostrarNubesDetalle: false,
    hintActivo: "viento",
    datos: null,
    cargando: false,
    error: "",
    liveData: null,
    liveCargando: false,
    liveError: "",
    estacionActivaId: null,
    busquedaResultados: [],
    busquedaAbierta: false,
    busquedaTexto: "",
    limites: cargarLimites(),
    // Cache de iframe para NO recargar Windy/Windguru al cambiar pestañas o tocar controles
    iframeCacheKey: "",
    iframeEl: null,
    // Series interactivas activas para hover/tap en gráficos SVG
    chartSeriesMap: new Map()
  };

  const esc = (s) => C.esc(s);
  const safeSlug = (s, fb) => C.safeSlug(s, fb);

  function obtenerZonasPredefinidas() {
    if (window.HorizonteAuth && Array.isArray(window.HorizonteAuth.NAV_ZONES)) {
      return window.HorizonteAuth.NAV_ZONES;
    }
    return [
      { id: "rdp_interior", nombre: "Río de la Plata Interior (San Isidro / Olivos)", nombreCorto: "RdP Interior", lat: -34.48, lon: -58.44, zoom: 10, esRioPlata: true }
    ];
  }

  function obtenerZonasDisponibles() {
    const base = obtenerZonasPredefinidas();
    const custom = C.cargarZonasPersonalizadas();
    const map = new Map();
    base.forEach((z) => map.set(z.id, z));
    custom.forEach((z) => {
      if (!map.has(z.id)) map.set(z.id, z);
    });
    if (state.zonaCustomActiva && !map.has(state.zonaCustomActiva.id)) {
      map.set(state.zonaCustomActiva.id, state.zonaCustomActiva);
    }
    return Array.from(map.values());
  }

  function obtenerZonaActual() {
    const zonas = obtenerZonasDisponibles();
    return zonas.find((z) => z.id === state.zonaId) || zonas[0];
  }

  function formatHaceMin(ms) {
    if (!Number.isFinite(ms)) return "—";
    const diffMin = Math.max(0, Math.round((Date.now() - ms) / 60000));
    if (diffMin < 2) return "recién";
    if (diffMin < 60) return `hace ${diffMin} min`;
    const h = Math.floor(diffMin / 60);
    const m = diffMin % 60;
    return `hace ${h}h ${m}m`;
  }

  function formatHoraCorta(ms) {
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function fmtDiaHoraEvento(ms) {
    const d = new Date(ms);
    const diasSem = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
    const pad = (n) => String(n).padStart(2, "0");
    return `${diasSem[d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)} ~${pad(d.getHours())}h`;
  }

  // Filtrar alertas SMN para mostrar solo las relevantes a la zona seleccionada
  function filtrarAlertasSmnParaZona(alertas, zona) {
    if (!Array.isArray(alertas) || !alertas.length) return [];
    const lat = Number(zona?.lat);
    const lon = Number(zona?.lon);
    let keywords = [];
    if (zona?.esRioPlata) {
      keywords = ["río de la plata", "rio de la plata", "ciudad autónoma", "capital federal", "buenos aires", "amba", "la plata", "conurbano", "tigre", "san isidro", "quilmes"];
    } else if (lat <= -37 && lat >= -40 && lon >= -63) {
      keywords = ["buenos aires", "mar del plata", "costa atlántica", "costa atlantica", "necochea", "bahía blanca", "bahia blanca"];
    } else if (lat <= -40) {
      keywords = ["río negro", "rio negro", "neuquén", "neuquen", "bariloche", "cordillera", "chubut", "patagonia"];
    }
    if (!keywords.length) return alertas.slice(0, 2);
    const matches = alertas.filter((a) => {
      const texto = `${a.titulo || ""} ${(a.zonas || []).join(" ")} ${a.descripcion || ""}`.toLowerCase();
      return keywords.some((kw) => texto.includes(kw));
    });
    return matches.slice(0, 3);
  }

  // ============================================================================
  // Gráficos SVG Interactivos (Hover/Tap Crosshair + Tooltip en Vivo)
  // ============================================================================
  function renderGraficoMetar24hSVG(estacion) {
    const hist = (estacion?.historial || []).filter((h) => h.kt !== null || h.pressure !== null);
    if (hist.length < 2) {
      return `<div class="meteo15-live-empty">Sin suficientes lecturas horarias en las últimas 24 h para graficar.</div>`;
    }

    const W = 820;
    const H = 196;
    const padL = 42;
    const padR = 48;
    const padT = 26;
    const padB = 34;

    const kts = hist.map((h) => h.kt ?? 0);
    const gusts = hist.map((h) => h.gusts ?? h.kt ?? 0);
    const presVals = hist.map((h) => h.pressure).filter((v) => v !== null);

    const maxW = Math.max(20, Math.ceil(Math.max(...gusts, ...kts) / 5) * 5 + 5);
    const minP = presVals.length ? Math.floor(Math.min(...presVals) - 2) : 1005;
    const maxP = presVals.length ? Math.ceil(Math.max(...presVals) + 2) : 1025;
    const spanP = Math.max(6, maxP - minP);

    const t0 = hist[0].ms;
    const t1 = Math.max(t0 + 3600000, hist[hist.length - 1].ms);
    const xOf = (ms) => padL + ((ms - t0) / (t1 - t0)) * (W - padL - padR);
    const yW = (kt) => padT + ((maxW - kt) / maxW) * (H - padT - padB);
    const yP = (p) => padT + ((maxP - p) / spanP) * (H - padT - padB);

    const pathKt = hist
      .filter((h) => h.kt !== null)
      .map((h, i) => `${i === 0 ? "M" : "L"} ${xOf(h.ms).toFixed(1)} ${yW(h.kt).toFixed(1)}`)
      .join(" ");
    const firstKt = hist.find((h) => h.kt !== null);
    const lastKt = [...hist].reverse().find((h) => h.kt !== null);
    const areaKt =
      pathKt && firstKt && lastKt
        ? `${pathKt} L ${xOf(lastKt.ms).toFixed(1)} ${(H - padB).toFixed(1)} L ${xOf(firstKt.ms).toFixed(1)} ${(H - padB).toFixed(1)} Z`
        : "";

    const gustDots = hist
      .filter((h) => h.gusts !== null && h.gusts > (h.kt ?? 0))
      .map((h) => `<circle cx="${xOf(h.ms).toFixed(1)}" cy="${yW(h.gusts).toFixed(1)}" r="3.2" fill="#d96b1f" stroke="#fff" stroke-width="1"/>`)
      .join("");

    const pathPres = hist
      .filter((h) => h.pressure !== null)
      .map((h, i) => `${i === 0 ? "M" : "L"} ${xOf(h.ms).toFixed(1)} ${yP(h.pressure).toFixed(1)}`)
      .join(" ");

    const step = Math.max(1, Math.ceil(hist.length / 10));
    const ticks = [];
    for (let i = 0; i < hist.length; i += step) {
      const h = hist[i];
      const x = xOf(h.ms);
      ticks.push(`<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${H - padB}" stroke="#e6eef3"/>`);
      ticks.push(`<text x="${x.toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="9.5" fill="#52697a" font-weight="600">${formatHoraCorta(h.ms)}</text>`);
      if (h.dir !== null) {
        const rot = Math.round(C.normAng(h.dir));
        ticks.push(
          `<g transform="translate(${x.toFixed(1)}, ${H - 22}) rotate(${rot})"><line x1="0" y1="-5" x2="0" y2="5" stroke="#0f2942" stroke-width="1.8" stroke-linecap="round"/><polyline points="-3,2 0,5 3,2" fill="none" stroke="#0f2942" stroke-width="1.8"/></g>`
        );
      }
    }

    const chartId = "metar24h";
    state.chartSeriesMap.set(chartId, {
      type: "metar",
      W, H, padL, padR, padT, padB,
      pts: hist.map((h) => ({
        x: xOf(h.ms),
        y: h.kt !== null ? yW(h.kt) : yW(0),
        hora: formatHoraCorta(h.ms),
        kt: h.kt,
        gusts: h.gusts,
        dir: h.dir,
        vrb: h.vrb,
        pressure: h.pressure,
        temp: h.temp
      }))
    });

    return `
      <div class="m15-chart-interactive" data-m15-chart="${chartId}">
        <div class="m15-chart-tooltip" hidden></div>
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución 24 horas en ${esc(estacion.nombre)}">
          <rect x="${padL}" y="${padT}" width="${W - padL - padR}" height="${H - padT - padB}" fill="#ffffff" rx="4"/>
          ${ticks.join("")}
          <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" font-size="9.5" font-weight="700" fill="#0f766e">${maxW}kt</text>
          <text x="${padL - 6}" y="${yW(maxW / 2).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#0f766e">${Math.round(maxW / 2)}kt</text>
          <text x="${padL - 6}" y="${H - padB}" text-anchor="end" font-size="9.5" fill="#0f766e">0kt</text>
          ${
            presVals.length
              ? `<text x="${W - padR + 6}" y="${padT + 4}" text-anchor="start" font-size="9.5" font-weight="700" fill="#6d28d9">${maxP}hPa</text>
                 <text x="${W - padR + 6}" y="${H - padB}" text-anchor="start" font-size="9.5" fill="#6d28d9">${minP}hPa</text>`
              : ""
          }
          ${areaKt ? `<path d="${areaKt}" fill="rgba(15, 118, 110, 0.14)"/>` : ""}
          ${pathKt ? `<path d="${pathKt}" fill="none" stroke="#0f766e" stroke-width="2.3"/>` : ""}
          ${gustDots}
          ${pathPres ? `<path d="${pathPres}" fill="none" stroke="#6d28d9" stroke-width="1.8" opacity="0.88"/>` : ""}
          <line class="m15-chart-cursor" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="#0f2942" stroke-width="1.2" stroke-dasharray="3 3" visibility="hidden"/>
          <circle class="m15-chart-dot" cx="0" cy="0" r="4.5" fill="#0f766e" stroke="#ffffff" stroke-width="2" visibility="hidden"/>
          <g font-size="9.5" font-weight="700">
            <line x1="${padL + 4}" y1="12" x2="${padL + 20}" y2="12" stroke="#0f766e" stroke-width="2.5"/>
            <text x="${padL + 24}" y="15" fill="#0f766e">Viento real (kt)</text>
            <circle cx="${padL + 132}" cy="12" r="3.2" fill="#d96b1f"/>
            <text x="${padL + 140}" y="15" fill="#d96b1f">Ráfagas</text>
            <line x1="${padL + 204}" y1="12" x2="${padL + 220}" y2="12" stroke="#6d28d9" stroke-width="2"/>
            <text x="${padL + 224}" y="15" fill="#6d28d9">Presión QNH</text>
            <text x="${W - padR}" y="15" text-anchor="end" fill="#52697a" font-weight="600">Pasá el mouse o tocá para inspeccionar</text>
          </g>
        </svg>
      </div>`;
  }

  function renderGraficoIna24hSVG(estacion) {
    const hist = (estacion?.historial || []).filter((h) => Number.isFinite(h.altura_m));
    if (hist.length < 2) {
      return `<div class="meteo15-live-empty">Sin lecturas de altura en las últimas 24 h para esta estación INA.</div>`;
    }

    const W = 820;
    const H = 186;
    const padL = 46;
    const padR = 24;
    const padT = 26;
    const padB = 28;

    const vals = hist.map((h) => h.altura_m);
    const astroVals = hist.map((h) => C.estimarMareaAstronomicaRdP(estacion.lat, estacion.lon, new Date(h.ms)) ?? 0.9);
    const yMin = Math.min(-0.2, Math.floor((Math.min(...vals, ...astroVals) - 0.2) * 5) / 5);
    const yMax = Math.max(2.0, Math.ceil((Math.max(...vals, ...astroVals) + 0.25) * 5) / 5);

    const t0 = hist[0].ms;
    const t1 = Math.max(t0 + 3600000, hist[hist.length - 1].ms);
    const xOf = (ms) => padL + ((ms - t0) / (t1 - t0)) * (W - padL - padR);
    const yOf = (m) => padT + ((yMax - m) / Math.max(0.5, yMax - yMin)) * (H - padT - padB);

    const pathReal = hist
      .map((h, i) => `${i === 0 ? "M" : "L"} ${xOf(h.ms).toFixed(1)} ${yOf(h.altura_m).toFixed(1)}`)
      .join(" ");
    const areaReal = `${pathReal} L ${xOf(hist[hist.length - 1].ms).toFixed(1)} ${(H - padB).toFixed(1)} L ${xOf(hist[0].ms).toFixed(1)} ${(H - padB).toFixed(1)} Z`;

    const stepAstro = Math.max(1, Math.floor(hist.length / 28));
    const pathAstro = hist
      .filter((_, i) => i % stepAstro === 0 || i === hist.length - 1)
      .map((h, i) => {
        const a = C.estimarMareaAstronomicaRdP(estacion.lat, estacion.lon, new Date(h.ms)) ?? 0.9;
        return `${i === 0 ? "M" : "L"} ${xOf(h.ms).toFixed(1)} ${yOf(a).toFixed(1)}`;
      })
      .join(" ");

    const ticks = [];
    const stepX = Math.max(1, Math.floor(hist.length / 8));
    for (let i = 0; i < hist.length; i += stepX) {
      const h = hist[i];
      const x = xOf(h.ms);
      ticks.push(`<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${H - padB}" stroke="#e6eef3"/>`);
      ticks.push(`<text x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="9.5" fill="#52697a" font-weight="600">${formatHoraCorta(h.ms)}</text>`);
    }

    const yZero = yOf(0);
    const yMid = yOf((yMin + yMax) / 2);

    const chartId = "ina24h";
    state.chartSeriesMap.set(chartId, {
      type: "ina",
      W, H, padL, padR, padT, padB,
      pts: hist.map((h, idx) => {
        const astro = astroVals[idx];
        return {
          x: xOf(h.ms),
          y: yOf(h.altura_m),
          hora: formatHoraCorta(h.ms),
          altura: h.altura_m,
          astro,
          desvio: Number((h.altura_m - astro).toFixed(2))
        };
      })
    });

    return `
      <div class="m15-chart-interactive" data-m15-chart="${chartId}">
        <div class="m15-chart-tooltip" hidden></div>
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución 24 horas de altura del río en ${esc(estacion.nombre)}">
          <rect x="${padL}" y="${padT}" width="${W - padL - padR}" height="${H - padT - padB}" fill="#ffffff" rx="4"/>
          ${ticks.join("")}
          ${yZero >= padT && yZero <= H - padB ? `<line x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" stroke="#94a3b8" stroke-dasharray="3 3"/>` : ""}
          <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" font-size="9.5" font-weight="700" fill="#1d4ed8">${yMax.toFixed(1)}m</text>
          <text x="${padL - 6}" y="${yMid.toFixed(1)}" text-anchor="end" font-size="9.5" fill="#1d4ed8">${((yMin + yMax) / 2).toFixed(1)}m</text>
          <text x="${padL - 6}" y="${H - padB}" text-anchor="end" font-size="9.5" fill="#1d4ed8">${yMin.toFixed(1)}m</text>
          <path d="${areaReal}" fill="rgba(29, 78, 216, 0.14)"/>
          <path d="${pathAstro}" fill="none" stroke="#64748b" stroke-width="1.5" stroke-dasharray="5 4"/>
          <path d="${pathReal}" fill="none" stroke="#1d4ed8" stroke-width="2.4"/>
          <line class="m15-chart-cursor" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="#0f2942" stroke-width="1.2" stroke-dasharray="3 3" visibility="hidden"/>
          <circle class="m15-chart-dot" cx="0" cy="0" r="4.5" fill="#1d4ed8" stroke="#ffffff" stroke-width="2" visibility="hidden"/>
          <g font-size="9.5" font-weight="700">
            <line x1="${padL + 4}" y1="12" x2="${padL + 20}" y2="12" stroke="#1d4ed8" stroke-width="2.5"/>
            <text x="${padL + 24}" y="15" fill="#1d4ed8">Altura real INA (m s/cero)</text>
            <line x1="${padL + 195}" y1="12" x2="${padL + 211}" y2="12" stroke="#64748b" stroke-width="2" stroke-dasharray="4 3"/>
            <text x="${padL + 215}" y="15" fill="#475569">Marea astronómica SHN</text>
            <text x="${W - padR}" y="15" text-anchor="end" fill="#52697a" font-weight="600">Pasá el mouse o tocá para inspeccionar</text>
          </g>
        </svg>
      </div>`;
  }

  // ============================================================================
  // Agrupación diaria, columnas de tabla y Meteograma SVG interactivo (7d o 15d)
  // ============================================================================
  function puntosEnModoActual(puntos) {
    return (puntos || []).map((p) => C.obtenerPuntoEnModo(p, state.modeloModo));
  }

  function agruparPorDias(puntosRaw) {
    const puntos = puntosEnModoActual(puntosRaw);
    const map = new Map();
    const diasSem = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
    const baseDia0 = puntos.length ? new Date(puntos[0].ms) : new Date();
    baseDia0.setHours(0, 0, 0, 0);

    puntos.forEach((p) => {
      const dt = new Date(p.ms);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      if (!map.has(key)) {
        const dMid = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
        const diaIdx = Math.max(0, Math.round((dMid - baseDia0) / 86400000));
        map.set(key, {
          key,
          diaIdx,
          etiqueta: `${diasSem[dt.getDay()]} ${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}`,
          etiquetaCorta: `${diasSem[dt.getDay()]} ${dt.getDate()}`,
          confianza: diaIdx < 3 ? "alta" : diaIdx < 7 ? "media" : "tendencia",
          items: []
        });
      }
      map.get(key).items.push(p);
    });

    return Array.from(map.values()).map((d) => {
      const its = d.items;
      const maxKt = Math.max(...its.map((x) => x.kt));
      const maxGust = Math.max(...its.map((x) => x.gusts));
      const avgKt = its.reduce((a, b) => a + b.kt, 0) / its.length;
      const sumPrecip = its.reduce((a, b) => a + b.precip, 0);
      const minPres = Math.min(...its.map((x) => x.pressure));
      const maxPres = Math.max(...its.map((x) => x.pressure));
      const avgPres = its.reduce((a, b) => a + b.pressure, 0) / its.length;
      const minTemp = Math.min(...its.map((x) => x.temp));
      const maxTemp = Math.max(...its.map((x) => x.temp));
      const maxOla = Math.max(...its.map((x) => x.olaM));
      const maxWmo = Math.max(...its.map((x) => x.wmo));
      const avgCloud = Math.round(its.reduce((a, b) => a + b.cloud, 0) / its.length);
      const maxSpread = Number(Math.max(...its.map((x) => x.ktSpread || 0)).toFixed(1));
      const avgAcuerdo = Math.round(its.reduce((a, b) => a + (b.acuerdoScore || 75), 0) / its.length);
      const maxWorstKt = Math.max(...its.map((x) => x.ktWorst ?? x.kt));
      const maxWorstGust = Math.max(...its.map((x) => x.gustWorst ?? x.gusts));
      const tieneDiverg = its.some((x) => x.acuerdo === "divergencia" && (x.ktWorst ?? x.kt) >= 15);
      const ktsSorted = its.map((x) => x.kt).sort((a, b) => a - b);
      const p25Kt = Number(ktsSorted[Math.floor(ktsSorted.length * 0.25)].toFixed(1));
      const p75Kt = Number(ktsSorted[Math.min(ktsSorted.length - 1, Math.floor(ktsSorted.length * 0.75))].toFixed(1));

      let sx = 0, sy = 0;
      its.forEach((x) => {
        const r = (x.dir * Math.PI) / 180;
        sx += Math.sin(r) * Math.max(1, x.kt);
        sy += Math.cos(r) * Math.max(1, x.kt);
      });
      const dirDom = Math.round(C.normAng((Math.atan2(sx, sy) * 180) / Math.PI));
      const sem =
        maxWmo >= 95 || maxGust >= 28 || maxKt >= 22
          ? "rojo"
          : maxGust >= 20 || maxKt >= 16 || sumPrecip >= 6 || (tieneDiverg && (maxWorstKt >= 18 || maxWorstGust >= 24))
            ? "amarillo"
            : "verde";
      return {
        ...d,
        maxKt: Number(maxKt.toFixed(1)),
        maxGust: Number(maxGust.toFixed(1)),
        avgKt: Number(avgKt.toFixed(1)),
        p25Kt,
        p75Kt,
        maxWorstKt: Number(maxWorstKt.toFixed(1)),
        sumPrecip: Number(sumPrecip.toFixed(1)),
        minPres: Number(minPres.toFixed(1)),
        maxPres: Number(maxPres.toFixed(1)),
        avgPres: Number(avgPres.toFixed(1)),
        minTemp: Math.round(minTemp),
        maxTemp: Math.round(maxTemp),
        maxOla: Number(maxOla.toFixed(1)),
        maxWmo,
        avgCloud,
        maxSpread,
        avgAcuerdo,
        tieneDiverg,
        dirDom,
        cardinalDom: C.cardinal(dirDom),
        bf: C.beaufort(maxKt),
        semaforo: sem
      };
    });
  }

  function construirColumnasTabla(puntosRaw, resolucion) {
    const dias = agruparPorDias(puntosRaw);
    if (resolucion === "diario") {
      return {
        diasHeader: dias.map((d) => ({ key: d.key, etiqueta: d.etiquetaCorta, confianza: d.confianza, colspan: 1 })),
        cols: dias.map((d) => {
          const mid = d.items[Math.floor(d.items.length / 2)] || d.items[0];
          return {
            dayKey: d.key,
            horaLbl: "Máx/Dom",
            diaLbl: d.etiqueta,
            kt: d.maxKt,
            gusts: d.maxGust,
            ktMin: Math.min(...d.items.map((x) => x.ktMin ?? x.kt)),
            ktMax: Math.max(...d.items.map((x) => x.ktMax ?? x.kt)),
            ktSpread: d.maxSpread,
            dirSpread: Math.max(...d.items.map((x) => x.dirSpread || 0)),
            acuerdo: d.tieneDiverg ? "divergencia" : d.avgAcuerdo >= 80 ? "alto" : "medio",
            acuerdoScore: d.avgAcuerdo,
            modelosCount: Math.max(...d.items.map((x) => x.modelosCount || 1)),
            dir: d.dirDom,
            cardinal: d.cardinalDom,
            olaM: d.maxOla,
            olaPer: mid?.olaPer || null,
            cloudH: Math.round(d.items.reduce((a, b) => a + b.cloudH, 0) / d.items.length),
            cloudM: Math.round(d.items.reduce((a, b) => a + b.cloudM, 0) / d.items.length),
            cloudL: Math.round(d.items.reduce((a, b) => a + b.cloudL, 0) / d.items.length),
            precip: d.sumPrecip,
            pressure: d.avgPres,
            tendPres: "estable",
            dp3h: 0,
            temp: d.maxTemp,
            wmo: d.maxWmo,
            esDia: true,
            modelos: mid?.modelos || {}
          };
        })
      };
    }

    const pasoH = resolucion === "3h" ? 3 : 6;
    const maxDias = resolucion === "3h" ? 7 : 15;
    const diasSel = dias.slice(0, maxDias);
    const cols = [];
    const diasHeader = [];

    diasSel.forEach((d) => {
      const filtrados = d.items.filter((p) => {
        const h = new Date(p.ms).getHours();
        return h % pasoH === 0;
      });
      const elegidos = filtrados.length ? filtrados : [d.items[0]];
      diasHeader.push({ key: d.key, etiqueta: d.etiqueta, confianza: d.confianza, colspan: elegidos.length });
      elegidos.forEach((p) => {
        const dt = new Date(p.ms);
        cols.push({
          ...p,
          dayKey: d.key,
          horaLbl: `${String(dt.getHours()).padStart(2, "0")}h`,
          diaLbl: d.etiqueta
        });
      });
    });

    return { diasHeader, cols };
  }

  function renderMeteogramaSVG(puntosRaw, solo7Dias = false, interactivo = true) {
    const puntosAll = puntosEnModoActual(puntosRaw);
    const cutoffMs = solo7Dias && puntosAll.length ? puntosAll[0].ms + 7 * 86400000 : Infinity;
    const filtrados = solo7Dias ? puntosAll.filter((p) => p.ms <= cutoffMs) : puntosAll;
    const paso = solo7Dias ? 2 : 3;
    // Conservar picos de racha dentro de cada bloque para no perder ráfagas cortas
    const muestra = [];
    for (let i = 0; i < filtrados.length; i += paso) {
      const slice = filtrados.slice(i, i + paso);
      const rep = slice[0];
      const maxGustSlice = Math.max(...slice.map((x) => x.gusts));
      const maxKtMaxSlice = Math.max(...slice.map((x) => x.ktMax ?? x.kt));
      muestra.push({ ...rep, gusts: Math.max(rep.gusts, maxGustSlice), ktMax: Math.max(rep.ktMax ?? rep.kt, maxKtMaxSlice) });
    }
    if (muestra.length < 3) return "";

    const W = 860;
    const H = 186;
    const padL = 42;
    const padR = 48;
    const padT = 24;
    const padB = 26;

    const maxW = Math.max(25, Math.ceil(Math.max(...muestra.map((s) => Math.max(s.gusts, s.ktMax || s.kt))) / 5) * 5 + 5);
    const presVals = muestra.map((s) => s.pressure);
    const minP = Math.floor(Math.min(...presVals) - 2);
    const maxP = Math.ceil(Math.max(...presVals) + 2);
    const spanP = Math.max(8, maxP - minP);

    const xOf = (i) => padL + (i / (muestra.length - 1)) * (W - padL - padR);
    const yW = (kt) => padT + ((maxW - kt) / maxW) * (H - padT - padB);
    const yP = (p) => padT + ((maxP - p) / spanP) * (H - padT - padB);

    const nightRects = [];
    for (let i = 0; i < muestra.length - 1; i++) {
      if (!muestra[i].esDia) {
        const x1 = xOf(i);
        const x2 = xOf(i + 1);
        nightRects.push(`<rect x="${x1.toFixed(1)}" y="${padT}" width="${(x2 - x1).toFixed(1)}" height="${H - padT - padB}" fill="rgba(15, 41, 66, 0.05)"/>`);
      }
    }

    const upperBand = muestra.map((s, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yW(s.ktMax ?? s.kt).toFixed(1)}`).join(" ");
    const lowerBand = muestra
      .slice()
      .reverse()
      .map((s, revI) => {
        const i = muestra.length - 1 - revI;
        return `L ${xOf(i).toFixed(1)} ${yW(s.ktMin ?? s.kt).toFixed(1)}`;
      })
      .join(" ");
    const spreadPoly = `${upperBand} ${lowerBand} Z`;

    const pathKt = muestra.map((s, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yW(s.kt).toFixed(1)}`).join(" ");
    const pathGust = muestra.map((s, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yW(s.gusts).toFixed(1)}`).join(" ");
    const pathPres = muestra.map((s, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yP(s.pressure).toFixed(1)}`).join(" ");

    const ticks = [];
    let lastDay = -1;
    let lastTickX = -999;
    const diasSem = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
    muestra.forEach((s, i) => {
      const dt = new Date(s.ms);
      if (dt.getDate() !== lastDay) {
        lastDay = dt.getDate();
        const xNum = xOf(i);
        const x = xNum.toFixed(1);
        ticks.push(`<line x1="${x}" y1="${padT}" x2="${x}" y2="${H - padB}" stroke="#dce7ee"/>`);
        if (xNum - lastTickX >= 48) {
          lastTickX = xNum;
          const lbl = solo7Dias ? `${diasSem[dt.getDay()]} ${dt.getDate()}` : `${dt.getDate()}/${dt.getMonth() + 1}`;
          ticks.push(`<text x="${x}" y="${H - 8}" text-anchor="middle" font-size="9" fill="#52697a" font-weight="600">${lbl}</text>`);
        }
      }
    });

    const svgInner = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Meteograma multi-modelo de viento, incertidumbre, ráfagas y presión">
        <rect x="${padL}" y="${padT}" width="${W - padL - padR}" height="${H - padT - padB}" fill="#ffffff" rx="4"/>
        ${nightRects.join("")}
        ${ticks.join("")}
        <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" font-size="9" font-weight="700" fill="#116268">${maxW}kt</text>
        <text x="${padL - 6}" y="${yW(maxW / 2).toFixed(1)}" text-anchor="end" font-size="9" fill="#116268">${Math.round(maxW / 2)}kt</text>
        <text x="${padL - 6}" y="${H - padB}" text-anchor="end" font-size="9" fill="#116268">0kt</text>
        <text x="${W - padR + 6}" y="${padT + 4}" text-anchor="start" font-size="9" font-weight="700" fill="#6d28d9">${maxP}hPa</text>
        <text x="${W - padR + 6}" y="${H - padB}" text-anchor="start" font-size="9" fill="#6d28d9">${minP}hPa</text>
        <path d="${spreadPoly}" fill="rgba(15, 118, 110, 0.20)"/>
        <path d="${pathKt}" fill="none" stroke="#0f766e" stroke-width="2.2"/>
        <path d="${pathGust}" fill="none" stroke="#d96b1f" stroke-width="1.5" stroke-dasharray="4 3"/>
        <path d="${pathPres}" fill="none" stroke="#6d28d9" stroke-width="1.7" opacity="0.88"/>
        ${interactivo ? `<line class="m15-chart-cursor" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="#0f2942" stroke-width="1.2" stroke-dasharray="3 3" visibility="hidden"/><circle class="m15-chart-dot" cx="0" cy="0" r="4.5" fill="#0f766e" stroke="#ffffff" stroke-width="2" visibility="hidden"/>` : ""}
        <g font-size="9.5" font-weight="700">
          <line x1="${padL + 6}" y1="12" x2="${padL + 22}" y2="12" stroke="#0f766e" stroke-width="2.5"/>
          <text x="${padL + 26}" y="15" fill="#0f766e">Viento (${esc(state.modeloModo)})</text>
          <rect x="${padL + 150}" y="6" width="14" height="10" rx="2" fill="rgba(15,118,110,0.22)"/>
          <text x="${padL + 168}" y="15" fill="#0f766e">Rango 5 mod.</text>
          <line x1="${padL + 258}" y1="12" x2="${padL + 274}" y2="12" stroke="#d96b1f" stroke-width="2" stroke-dasharray="4 2"/>
          <text x="${padL + 278}" y="15" fill="#d96b1f">Ráfagas</text>
          <line x1="${padL + 338}" y1="12" x2="${padL + 354}" y2="12" stroke="#6d28d9" stroke-width="2"/>
          <text x="${padL + 358}" y="15" fill="#6d28d9">Presión</text>
          <text x="${W - padR}" y="15" text-anchor="end" fill="#52697a" font-weight="600">${solo7Dias ? "Próximos 7 días" : "Horizonte 15 días"}${interactivo ? " · hover/tap" : ""}</text>
        </g>
      </svg>`;

    if (!interactivo) return svgInner;

    const chartId = "forecast";
    state.chartSeriesMap.set(chartId, {
      type: "forecast",
      W, H, padL, padR, padT, padB,
      pts: muestra.map((s, i) => ({
        x: xOf(i),
        y: yW(s.kt),
        etiqueta: fmtDiaHoraEvento(s.ms),
        kt: s.kt,
        gusts: s.gusts,
        ktMin: s.ktMin,
        ktMax: s.ktMax,
        cardinal: s.cardinal,
        dir: s.dir,
        pressure: s.pressure,
        precip: s.precip,
        olaM: s.olaM
      }))
    });

    return `<div class="m15-chart-interactive" data-m15-chart="${chartId}"><div class="m15-chart-tooltip" hidden></div>${svgInner}</div>`;
  }

  // ============================================================================
  // Análisis Sinóptico y Fenómenos (encadena puntosPasados + puntos: 0 horas ciegas)
  // ============================================================================
  function combinarPasadoYFuturo(puntosPasados, puntosFuturos) {
    const map = new Map();
    (puntosPasados || []).forEach((p) => map.set(p.ms, p));
    (puntosFuturos || []).forEach((p) => map.set(p.ms, p));
    return Array.from(map.values()).sort((a, b) => a.ms - b.ms);
  }

  function generarAnalisisCompleto(puntosRaw, dias, zona, puntosPasadosRaw = []) {
    const puntos = puntosEnModoActual(puntosRaw);
    const puntosConHistorial = puntosEnModoActual(combinarPasadoYFuturo(puntosPasadosRaw, puntosRaw));
    const ahoraMs = Date.now() - 2 * 3600000;

    const rangos = [
      { titulo: "Corto plazo · Días 1–3", slice: dias.slice(0, 3) },
      { titulo: "Mediano plazo · Días 4–7", slice: dias.slice(3, 7) },
      { titulo: "Semana 2 · Días 8–11", slice: dias.slice(7, 11) },
      { titulo: "Extendido · Días 12–15", slice: dias.slice(11, 15) }
    ].filter((r) => r.slice.length > 0);

    const tramos = rangos.map((r) => {
      const ds = r.slice;
      const itemsTramo = ds.flatMap((d) => d.items || []);
      const ktsSorted = itemsTramo.map((x) => x.kt).sort((a, b) => a - b);
      const tipLo = ktsSorted.length ? Math.round(ktsSorted[Math.floor(ktsSorted.length * 0.25)]) : 0;
      const tipHi = ktsSorted.length ? Math.round(ktsSorted[Math.min(ktsSorted.length - 1, Math.floor(ktsSorted.length * 0.75))]) : 0;
      const maxKt = Math.max(...ds.map((d) => d.maxKt));
      const maxGust = Math.max(...ds.map((d) => d.maxGust));
      const rainTot = ds.reduce((a, b) => a + b.sumPrecip, 0);
      const minP = Math.min(...ds.map((d) => d.minPres));
      const maxP = Math.max(...ds.map((d) => d.maxPres));
      const pIni = itemsTramo[0]?.pressure ?? minP;
      const pFin = itemsTramo[itemsTramo.length - 1]?.pressure ?? maxP;
      const dpTramo = Number((pFin - pIni).toFixed(1));
      const avgAc = Math.round(ds.reduce((a, b) => a + b.avgAcuerdo, 0) / ds.length);
      const dirs = Array.from(new Set(ds.map((d) => d.cardinalDom))).slice(0, 3).join(" / ");
      const bfTip = C.beaufort((tipLo + tipHi) / 2);
      const rangoFechas = `${ds[0].etiquetaCorta} a ${ds[ds.length - 1].etiquetaCorta}`;

      const climaTxt =
        rainTot >= 12 ? `lluvias (~${rainTot.toFixed(0)} mm)` : rainTot >= 2 ? `lluvias aisladas (~${rainTot.toFixed(1)} mm)` : "sin lluvia significativa";
      let presTxt;
      if (maxP - minP >= 10 && dpTramo <= -6) presTxt = `presión en descenso (${Math.round(pIni)}→${Math.round(pFin)} hPa)`;
      else if (maxP - minP >= 10 && dpTramo >= 6) presTxt = `presión en ascenso (${Math.round(pIni)}→${Math.round(pFin)} hPa)`;
      else if (minP >= 1017) presTxt = `alta presión estable (${Math.round(minP)}–${Math.round(maxP)} hPa)`;
      else presTxt = `presión ${Math.round(minP)}–${Math.round(maxP)} hPa`;

      const vientoTxt = tipHi === tipLo ? `~${tipHi} kt` : `${tipLo}–${tipHi} kt (F${bfTip.f})`;
      return {
        titulo: r.titulo,
        fechas: `${rangoFechas} · Acuerdo ${avgAc}%`,
        texto: `Sector ${dirs}, viento habitual ${vientoTxt} con picos de ${maxKt} kt (R${maxGust}), ${presTxt}, ${climaTxt}.`
      };
    });

    const fenomenos = [];

    // 1. Ventanas anticiclónicas estables
    let bloqueAntic = [];
    const flushAntic = () => {
      if (bloqueAntic.length >= 1) {
        const d0 = bloqueAntic[0];
        const dN = bloqueAntic[bloqueAntic.length - 1];
        const rango = bloqueAntic.length === 1 ? d0.etiquetaCorta : `${d0.etiquetaCorta} a ${dN.etiquetaCorta}`;
        const minP = Math.round(Math.min(...bloqueAntic.map((d) => d.minPres)));
        const maxP = Math.round(Math.max(...bloqueAntic.map((d) => d.maxPres)));
        fenomenos.push({
          msInicio: d0.items[0]?.ms || Date.now(),
          etiquetaTiempo: rango,
          nivel: "info",
          titulo: `☀️ Ventana anticiclónica estable`,
          explicacion: `Alta presión (${minP}–${maxP} hPa), viento moderado (${Math.round(Math.min(...bloqueAntic.map((d) => d.p25Kt)))}–${Math.round(Math.max(...bloqueAntic.map((d) => d.p75Kt)))} kt) sin lluvia. En tardes soleadas puede entrar brisa térmica del E/SE entre las 14 y 18 hs.`,
          teoriaSubId: "presion-tendencia-barometrica",
          teoriaLabel: "Centros Báricos"
        });
      }
      bloqueAntic = [];
    };
    dias.forEach((d) => {
      if (d.avgPres >= 1016.5 && d.maxKt <= 14 && d.sumPrecip < 1) bloqueAntic.push(d);
      else flushAntic();
    });
    flushAntic();

    // 2. Detección horaria de Frente Frío / Pampero usando historial previo (sin horas ciegas!)
    let ultimoFrenteMs = 0;
    let ultimoPreFrenteMs = 0;
    for (let i = 1; i < puntosConHistorial.length; i++) {
      const act = puntosConHistorial[i];
      if (act.ms < ahoraMs) continue;
      // Buscar referencia ~12h y ~24h atrás
      let prev12 = puntosConHistorial[Math.max(0, i - 12)];
      let prev24 = puntosConHistorial[Math.max(0, i - 24)];
      for (let j = i - 1; j >= 0; j--) {
        const dh = (act.ms - puntosConHistorial[j].ms) / 3600000;
        if (dh >= 11 && dh <= 13) prev12 = puntosConHistorial[j];
        if (dh >= 22 && dh <= 26) { prev24 = puntosConHistorial[j]; break; }
      }
      const dp24 = Number((act.pressure - prev24.pressure).toFixed(1));
      const esSectorSW = act.dir >= 180 && act.dir <= 265;
      const veniaNorteOEste = prev12.dir <= 115 || prev12.dir >= 295 || Math.abs(C.diffAng(act.dir, prev12.dir)) >= 55;

      if (esSectorSW && veniaNorteOEste && (act.kt >= 13 || act.gusts >= 19) && (dp24 <= -3.5 || Math.abs(C.diffAng(act.dir, prev12.dir)) >= 65)) {
        if (act.ms - ultimoFrenteMs >= 36 * 3600000) {
          ultimoFrenteMs = act.ms;
          const ventana = puntosConHistorial.slice(i, Math.min(puntosConHistorial.length, i + 12));
          const picoKt = Math.max(...ventana.map((x) => x.kt));
          const picoGust = Math.max(...ventana.map((x) => x.gusts));
          fenomenos.push({
            msInicio: act.ms,
            etiquetaTiempo: fmtDiaHoraEvento(act.ms),
            nivel: picoGust >= 25 || picoKt >= 20 ? "peligro" : "precaucion",
            titulo: `🌬️ Frente Frío${zona.esRioPlata ? " / Rotación tipo Pampero" : ""}`,
            explicacion: `Rotación desde ${C.cardinal(prev12.dir)} al ${act.cardinal} (${act.dir}°) con picos de ${picoKt} kt (R${picoGust})${dp24 <= -3 ? ` tras caída de ${dp24} hPa/24h` : ""}.${zona.esRioPlata ? " Provoca bajante marcada en el río: vigilar calado." : ""}`,
            teoriaSubId: zona.esRioPlata ? "vientos-locales-rio-plata" : "masas-frentes-escalas",
            teoriaLabel: zona.esRioPlata ? "Pampero" : "Frentes Fríos"
          });
        }
      } else if (dp24 <= -7.5 && (act.dir <= 105 || act.dir >= 300) && act.ms - ultimoPreFrenteMs >= 48 * 3600000) {
        ultimoPreFrenteMs = act.ms;
        fenomenos.push({
          msInicio: act.ms,
          etiquetaTiempo: fmtDiaHoraEvento(act.ms),
          nivel: "info",
          titulo: `📉 Descenso barométrico pre-frontal`,
          explicacion: `Baja ${Math.abs(dp24)} hPa en 24 h (hasta ${Math.round(act.pressure)} hPa) con viento aún del ${act.cardinal} (${act.kt} kt). Suele anteceder en 12–24 h a rotación al S/SW.`,
          teoriaSubId: "presion-tendencia-barometrica",
          teoriaLabel: "Presión"
        });
      }
    }

    // 3. Sudestada sostenida (>= 6 h continuas ESE–SSE >= 15 kt)
    if (zona.esRioPlata) {
      let rachaSE = [];
      let ultimaSudMs = 0;
      const flushSE = () => {
        if (rachaSE.length >= 6) {
          const ini = rachaSE[0];
          const fin = rachaSE[rachaSE.length - 1];
          const maxSE = Math.max(...rachaSE.map((x) => x.kt));
          const maxGustSE = Math.max(...rachaSE.map((x) => x.gusts));
          const maxOlaSE = Math.max(...rachaSE.map((x) => x.olaM));
          if (ini.ms - ultimaSudMs >= 36 * 3600000) {
            ultimaSudMs = ini.ms;
            fenomenos.push({
              msInicio: ini.ms,
              etiquetaTiempo: `${fmtDiaHoraEvento(ini.ms)} (${rachaSE.length}h)`,
              nivel: maxSE >= 22 || maxGustSE >= 28 ? "peligro" : "precaucion",
              titulo: `🌊 Sudestada sostenida (${rachaSE.length} h)`,
              explicacion: `SE persistente hasta ${fmtDiaHoraEvento(fin.ms)}, picos de ${maxSE} kt (R${maxGustSE}, ola est. ${maxOlaSE} m). Esperar crecida extraordinaria y ola corta/empinada.`,
              teoriaSubId: "vientos-locales-rio-plata",
              teoriaLabel: "Sudestada"
            });
          }
        }
        rachaSE = [];
      };
      puntos.forEach((p) => {
        if (p.dir >= 105 && p.dir <= 165 && p.kt >= 15) rachaSE.push(p);
        else flushSE();
      });
      flushSE();
    }

    // 4. Tormentas eléctricas
    const ptsTorm = puntos.filter((p) => p.wmo >= 95);
    if (ptsTorm.length) {
      let grupo = [ptsTorm[0]];
      const flushTorm = () => {
        const ini = grupo[0];
        const maxG = Math.max(...grupo.map((x) => x.gusts));
        fenomenos.push({
          msInicio: ini.ms,
          etiquetaTiempo: fmtDiaHoraEvento(ini.ms),
          nivel: "peligro",
          titulo: `⛈️ Tormenta eléctrica prevista`,
          explicacion: `Señal convectiva (Cumulonimbus) con ráfagas estimadas de hasta ${maxG} kt. Confirmar con Radar SMN y capa Lluvia/Tormenta de Windy.`,
          teoriaSubId: "nubes-fenomenos-peligrosos",
          teoriaLabel: "Cb y Turbonadas"
        });
      };
      for (let i = 1; i < ptsTorm.length; i++) {
        if (ptsTorm[i].ms - ptsTorm[i - 1].ms > 18 * 3600000) {
          flushTorm();
          grupo = [ptsTorm[i]];
        } else grupo.push(ptsTorm[i]);
      }
      flushTorm();
    }

    // 5. Lluvias relevantes (>= 8 mm sin tormenta)
    const diasLluvia = dias.filter((d) => d.sumPrecip >= 8 && d.maxWmo < 95);
    if (diasLluvia.length) {
      const d0 = diasLluvia[0];
      const totMax = Math.max(...diasLluvia.map((d) => d.sumPrecip));
      fenomenos.push({
        msInicio: d0.items.find((x) => x.precip >= 0.5)?.ms || d0.items[0]?.ms || Date.now(),
        etiquetaTiempo: diasLluvia.slice(0, 3).map((d) => d.etiquetaCorta).join(", "),
        nivel: totMax >= 20 ? "precaucion" : "info",
        titulo: `🌧️ Precipitaciones relevantes (~${totMax.toFixed(0)} mm)`,
        explicacion: `Acumulados estimados de hasta ${totMax.toFixed(0)} mm (${d0.etiqueta}). Prever reducción de visibilidad y chubascos.`,
        teoriaSubId: "nubes-fenomenos-peligrosos",
        teoriaLabel: "Precipitaciones"
      });
    }

    // 6. Ráfagas fuertes (>= 24 kt)
    const diasRachas = dias.filter((d) => d.maxGust >= 24);
    if (diasRachas.length) {
      const primero = diasRachas[0];
      const pico = diasRachas.reduce((a, b) => (b.maxGust > a.maxGust ? b : a), diasRachas[0]);
      const ptPico = primero.items.reduce((a, b) => (b.gusts > a.gusts ? b : a), primero.items[0]);
      fenomenos.push({
        msInicio: ptPico?.ms || primero.items[0]?.ms || Date.now(),
        etiquetaTiempo: diasRachas.slice(0, 3).map((d) => d.etiquetaCorta).join(", "),
        nivel: pico.maxGust >= 30 ? "peligro" : "precaucion",
        titulo: `💨 Ráfagas fuertes (pico ${pico.maxGust} kt el ${pico.etiquetaCorta})`,
        explicacion: `Viento máx. ${pico.maxKt} kt (F${pico.bf.f} · ${pico.bf.nombre}) con ráfagas de ${pico.maxGust} kt del ${pico.cardinalDom}. Prever rizos anticipados.`,
        teoriaSubId: "masas-frentes-escalas",
        teoriaLabel: "Beaufort"
      });
    }

    // 7. Divergencia entre modelos (próximos 7 días)
    const diasDiverg = dias.slice(0, 7).filter((d) => d.tieneDiverg);
    if (diasDiverg.length) {
      const d0 = diasDiverg[0];
      const ptDiv = d0.items.find((x) => x.acuerdo === "divergencia") || d0.items[0];
      const maxSp = Math.max(...diasDiverg.map((d) => d.maxSpread));
      fenomenos.push({
        msInicio: ptDiv?.ms || d0.items[0]?.ms || Date.now(),
        etiquetaTiempo: diasDiverg.slice(0, 3).map((d) => d.etiquetaCorta).join(", "),
        nivel: "precaucion",
        titulo: `⚖️ Modelos divergen (hasta Δ${maxSp} kt)`,
        explicacion: `ECMWF, GFS, ICON, GEM y MET.no discrepan en intensidad u horario del frente. Revisá «Comparar 5 Modelos» o activá «Conservador».`,
        teoriaSubId: "presion-tendencia-barometrica",
        teoriaLabel: "Tendencia"
      });
    }

    fenomenos.sort((a, b) => (a.msInicio || 0) - (b.msInicio || 0));

    if (!fenomenos.length) {
      fenomenos.push({
        msInicio: Date.now(),
        etiquetaTiempo: "Próximos días",
        nivel: "info",
        titulo: "🧭 Circulación sinóptica moderada sin alertas severas",
        explicacion: "Sin frentes fuertes, Sudestadas ni tormentas generalizadas previstas. Confirmá estaciones en vivo antes de zarpar.",
        teoriaSubId: "presion-tendencia-barometrica",
        teoriaLabel: "Presión"
      });
    }

    return { tramos, fenomenos };
  }

  // ============================================================================
  // Hero Decision Strip (5 segundos para decidir si hoy se navega)
  // ============================================================================
  function renderHeroStrip(zona, dias, ventanas) {
    const solHoy = C.calcularSolDia(zona.lat, zona.lon, new Date());
    const metarList = (state.liveData?.estacionesMetar || []).filter((e) => e.disponible);
    const inaList = (state.liveData?.estacionesIna || []).filter((e) => e.disponible);
    const metar0 = metarList[0] || null;
    const ina0 = inaList[0] || null;

    // 1. Próximas 12 h desde ahora
    const ahoraMs = Date.now();
    const prox12 = puntosEnModoActual(state.datos?.puntos || []).filter((p) => p.ms >= ahoraMs - 3600000 && p.ms <= ahoraMs + 12 * 3600000);
    let semCls = "sem-ok";
    let semTxt = "Apto para navegar";
    let proxMain = "Cargando...";
    let proxSub = `☀️ Sol ${solHoy.amanecerStr} – ${solHoy.atardecerStr}`;

    if (prox12.length) {
      const minKt = Math.round(Math.min(...prox12.map((x) => x.kt)));
      const maxKt = Math.round(Math.max(...prox12.map((x) => x.kt)));
      const maxG = Math.round(Math.max(...prox12.map((x) => x.gusts)));
      const maxOla = Math.max(...prox12.map((x) => x.olaM)).toFixed(1);
      const hayTorm = prox12.some((x) => x.wmo >= 95);
      const sumRain = prox12.reduce((a, b) => a + b.precip, 0);
      const dir0 = prox12[0].cardinal;
      const dirEnd = prox12[prox12.length - 1].cardinal;
      const dirTxt = dir0 === dirEnd ? dir0 : `${dir0} → ${dirEnd}`;

      if (hayTorm || maxG >= 28 || maxKt >= 22) {
        semCls = "sem-danger";
        semTxt = hayTorm ? "Tormenta · No zarpar" : "Viento fuerte · No zarpar";
      } else if (maxG >= 20 || maxKt >= 16 || sumRain >= 4) {
        semCls = "sem-warn";
        semTxt = "Precaución / Rizos";
      } else {
        semCls = "sem-ok";
        semTxt = "Apto · Buenas condiciones";
      }
      proxMain = `${minKt}–${maxKt} kt · ${dirTxt}`;
      proxSub = `Racha máx ${maxG} kt · Ola ${maxOla} m · ☀️ ${solHoy.atardecerStr}`;
    } else if (state.error) {
      semCls = "sem-warn";
      semTxt = "Sin conexión";
      proxMain = "Error al cargar";
    }

    // 2. Estación METAR en vivo más cercana
    let liveMetarHtml = `<div class="m15-hero-val">—</div><div class="m15-hero-sub">${state.liveCargando ? "Consultando METAR..." : "Sin lectura en vivo"}</div>`;
    if (metar0?.actual) {
      const a = metar0.actual;
      const fogRisk = a.temp !== null && a.dewp !== null && (a.temp - a.dewp) <= 2.2;
      const dpFl = metar0.dp3h === null ? "" : metar0.dp3h <= -1.4 ? `↘${metar0.dp3h}` : metar0.dp3h >= 1.4 ? `↗+${metar0.dp3h}` : "→";
      liveMetarHtml = `
        <div class="m15-hero-val">${a.kt !== null ? `${Math.round(a.kt)} kt` : "—"} ${a.gusts ? `<small>R${Math.round(a.gusts)}</small>` : ""} · ${a.vrb ? "VRB" : C.cardinal(a.dir)}</div>
        <div class="m15-hero-sub">${esc(metar0.nombre.split("(")[0].trim())} · ${a.pressure ? `${Math.round(a.pressure)} hPa ${dpFl}` : ""}${fogRisk ? ` · <strong style="color:#b45309;">🌫️ Niebla</strong>` : ""}</div>`;
    }

    // 3. Río de la Plata INA (o Temp/Sol si fuera del RdP)
    let card3Head = "🌊 Río de la Plata (INA)";
    let card3Body = `<div class="m15-hero-val">—</div><div class="m15-hero-sub">${state.liveCargando ? "Consultando mareógrafos..." : "Sin lectura INA"}</div>`;
    let card3Action = `data-m15-jump-station="${esc(ina0?.id || "")}"`;

    if (zona.esRioPlata && ina0?.actual) {
      const a = ina0.actual;
      const arrow = a.tendencia === "creciente" ? "▲" : a.tendencia === "bajante" ? "▼" : "●";
      const desv = ina0.desvioMeteo_m;
      const desvTxt = desv === null ? "" : desv >= 0.4 ? `+${desv.toFixed(2)}m Crecida` : desv <= -0.3 ? `${desv.toFixed(2)}m Bajante` : `${desv >= 0 ? "+" : ""}${desv.toFixed(2)}m normal`;
      card3Body = `
        <div class="m15-hero-val">${a.altura_m.toFixed(2)} m <small>${arrow}</small></div>
        <div class="m15-hero-sub">${esc(ina0.nombre.split("(")[0].trim())}${desvTxt ? ` · ${desvTxt}` : ""}</div>`;
    } else if (!zona.esRioPlata && prox12.length) {
      card3Head = "☀️ Sol y Temperatura";
      card3Action = `data-m15-go-tab="pronostico"`;
      const tMin = Math.round(Math.min(...prox12.map((x) => x.temp)));
      const tMax = Math.round(Math.max(...prox12.map((x) => x.temp)));
      card3Body = `
        <div class="m15-hero-val">${tMin}° / ${tMax}°C</div>
        <div class="m15-hero-sub">Amanecer ${solHoy.amanecerStr} · Puesta ${solHoy.atardecerStr}</div>`;
    }

    // 4. Mejor ventana Go/No-Go en los próximos 7 días
    const bestWin = ventanas?.[0] || null;
    const winBody = bestWin
      ? `<div class="m15-hero-val">${esc(bestWin.diaLabel)} <small>${esc(bestWin.horaIni.slice(0, 2))}–${esc(bestWin.horaFin.slice(0, 2))}h</small></div>
         <div class="m15-hero-sub">${bestWin.avgKt} kt ${esc(bestWin.cardinalDom)} · Ola ${bestWin.maxOla} m · <strong>${bestWin.score}/100</strong></div>`
      : `<div class="m15-hero-val">${state.cargando ? "Analizando..." : "Sin ventana"}</div>
         <div class="m15-hero-sub">Tocá para ajustar límites de tu barco</div>`;

    return `
      <div class="m15-hero-grid">
        <button type="button" class="m15-hero-card ${semCls}" data-m15-go-tab="pronostico">
          <div class="m15-hero-top">
            <span class="m15-hero-lbl">Próx. 12 h</span>
            <span class="m15-sem-pill ${semCls}">${esc(semTxt)}</span>
          </div>
          <div class="m15-hero-val">${esc(proxMain)}</div>
          <div class="m15-hero-sub">${esc(proxSub)}</div>
        </button>

        <button type="button" class="m15-hero-card" data-m15-jump-station="${esc(metar0?.id || "")}">
          <div class="m15-hero-top">
            <span class="m15-hero-lbl">📡 Viento en Vivo</span>
            <span class="m15-hero-tag">${metar0?.actual ? esc(formatHaceMin(metar0.actual.ms)) : "METAR"}</span>
          </div>
          ${liveMetarHtml}
        </button>

        <button type="button" class="m15-hero-card" ${card3Action}>
          <div class="m15-hero-top">
            <span class="m15-hero-lbl">${card3Head}</span>
            <span class="m15-hero-tag">${ina0?.actual && zona.esRioPlata ? esc(formatHaceMin(ina0.actual.ms)) : "Hoy"}</span>
          </div>
          ${card3Body}
        </button>

        <button type="button" class="m15-hero-card is-win-hero" data-m15-go-tab="ventanas">
          <div class="m15-hero-top">
            <span class="m15-hero-lbl">⭐ Mejor Ventana (7d)</span>
            <span class="m15-hero-tag">Ver todas →</span>
          </div>
          ${winBody}
        </button>
      </div>`;
  }

  // ============================================================================
  // Pestaña 1: Pronóstico 15d (Meteograma interactivo + Tabla + Comparador + Alertas)
  // ============================================================================
  function renderTablaComparador5Modelos(puntosRaw) {
    const res = state.resolucion === "diario" ? "6h" : state.resolucion;
    const { cols } = construirColumnasTabla(puntosRaw, res);
    const colsCmp = cols.slice(0, res === "3h" ? 56 : 28);
    if (!colsCmp.length) return "";

    const thHoras = colsCmp
      .map((c) => `<th class="wg-hour-head ${c.esDia ? "" : "is-night-col"}" data-day-key="${esc(c.dayKey)}">${esc(c.diaLbl.split(" ")[0])}<br>${esc(c.horaLbl)}</th>`)
      .join("");

    const filasModelos = C.MODELOS.map((mod) => {
      const tds = colsCmp
        .map((c) => {
          const m = c.modelos?.[mod.id];
          if (!m) return `<td class="cmp-cell-na">—</td>`;
          const rot = Math.round(C.normAng(m.dir));
          return `<td style="background:${C.colorVientoKt(m.kt)};color:#0a2030;" title="${esc(mod.nombre)} · ${m.kt} kt (R${m.gusts}) del ${C.cardinal(m.dir)} (${m.dir}°) · ${m.pressure ?? "—"} hPa">
            <div class="cmp-cell-val"><strong>${Math.round(m.kt)}</strong><small>/${Math.round(m.gusts)}</small></div>
            <div class="cmp-cell-dir"><svg width="11" height="11" viewBox="0 0 24 24" style="transform:rotate(${rot}deg)"><line x1="12" y1="3" x2="12" y2="20" stroke="#0a2030" stroke-width="2.8" stroke-linecap="round"/><polyline points="7 15 12 20 17 15" fill="none" stroke="#0a2030" stroke-width="2.8"/></svg><span>${C.cardinal(m.dir)}</span></div>
          </td>`;
        })
        .join("");
      return `<tr><th class="wg-sticky-col"><span class="mod-dot" style="background:${mod.color};"></span>${esc(mod.nombre)}<br><small style="font-weight:500;color:#4b6273;">${esc(mod.origen)}</small></th>${tds}</tr>`;
    }).join("");

    const tdSpread = colsCmp
      .map((c) => {
        const cls = c.acuerdo === "divergencia" ? "is-div" : c.acuerdo === "medio" ? "is-med" : "is-ok";
        return `<td class="cmp-spread-cell ${cls}" title="Rango: ${c.ktMin}–${c.ktMax} kt (Δ${c.ktSpread} kt) · Δdir ${c.dirSpread}° (${c.modelosCount} modelos)">
          <strong>${Math.round(c.ktMin)}–${Math.round(c.ktMax)}</strong><br><small>Δ${Math.round(c.dirSpread)}°</small>
        </td>`;
      })
      .join("");

    return `
      <div class="meteo15-wg-scroll">
        <table class="meteo15-wg-table">
          <thead>
            <tr>
              <th class="wg-sticky-col">Modelo (kt / racha)</th>
              ${thHoras}
            </tr>
          </thead>
          <tbody>
            ${filasModelos}
            <tr>
              <th class="wg-sticky-col" style="background:#eef4f8;">Rango / ΔDir<br><small style="font-weight:500;">Dispersión</small></th>
              ${tdSpread}
            </tr>
          </tbody>
        </table>
      </div>`;
  }

  function renderPanePronostico(zona, dias) {
    if (state.cargando) {
      return `<div class="m15-empty-card"><p>Consultando y cruzando 5 modelos (ECMWF, GFS, ICON, GEM y MET Norway) para <strong>${esc(zona.nombre)}</strong>...</p></div>`;
    }
    if (state.error) {
      return `<div class="m15-empty-card"><div class="auth-error" style="margin:0 0 0.8rem;">${esc(state.error)}</div><button id="m15-reintentar" type="button" class="btn btn-primary">Reintentar conexión</button></div>`;
    }
    if (!state.datos?.puntos?.length) return "";

    const { diasHeader, cols } = construirColumnasTabla(state.datos.puntos, state.resolucion);
    const { tramos, fenomenos } = generarAnalisisCompleto(state.datos.puntos, dias, zona, state.datos.puntosPasados);
    const solo7 = state.resolucion === "3h";
    const meteogramaHtml = renderMeteogramaSVG(state.datos.puntos, solo7, true);

    let tablaHtml = "";
    if (state.subVistaPronostico === "comparar") {
      tablaHtml = renderTablaComparador5Modelos(state.datos.puntos);
    } else {
      const thDias = diasHeader
        .map(
          (dh) =>
            `<th colspan="${Math.max(1, Math.round(Number(dh.colspan) || 1))}" class="wg-day-head conf-${safeSlug(dh.confianza, "media")}-col" data-day-col="${esc(dh.key)}">${esc(dh.etiqueta)}</th>`
        )
        .join("");
      const thHoras = cols
        .map((c) => `<th class="wg-hour-head ${c.esDia ? "" : "is-night-col"}" title="${c.esDia ? "Diurno" : "Nocturno"}">${esc(c.horaLbl)}${c.esDia ? "" : " 🌙"}</th>`)
        .join("");
      const tdKt = cols
        .map((c) => {
          const rango =
            state.modeloModo === "consenso" && c.modelosCount > 1 && c.ktSpread >= 2
              ? `<br><small class="wg-range">${Math.round(c.ktMin)}–${Math.round(c.ktMax)}</small>`
              : "";
          return `<td class="${c.esDia ? "" : "is-night-cell"}" style="background:${C.colorVientoKt(c.kt)};font-weight:800;color:#0a2030;" title="${c.kt} kt (rango ${c.ktMin}–${c.ktMax} kt en ${c.modelosCount} mod.)">${Math.round(Number(c.kt) || 0)}${rango}</td>`;
        })
        .join("");
      const tdGust = cols
        .map((c) => `<td class="${c.esDia ? "" : "is-night-cell"}" style="background:${C.colorVientoKt(c.gusts)};color:#12283a;">${Math.round(Number(c.gusts) || 0)}</td>`)
        .join("");
      const tdDir = cols
        .map((c) => {
          const rot = Math.round(C.normAng(c.dir));
          const card = esc(c.cardinal);
          return `<td class="${c.esDia ? "" : "is-night-cell"}" title="Del ${card} (${rot}°) · Δ${c.dirSpread || 0}°"><div style="display:flex;flex-direction:column;align-items:center;gap:1px;"><svg width="13" height="13" viewBox="0 0 24 24" style="transform:rotate(${rot}deg)"><line x1="12" y1="3" x2="12" y2="20" stroke="#0a2030" stroke-width="2.6" stroke-linecap="round"/><polyline points="7 15 12 20 17 15" fill="none" stroke="#0a2030" stroke-width="2.6"/></svg><span style="font-size:0.65rem;font-weight:700;color:#4b6273;">${card}</span></div></td>`;
        })
        .join("");
      const tdAcuerdo = cols
        .map((c) => {
          const mapLbl = { alto: "✓ Alto", medio: "~ Med", divergencia: "⚠ Div", unico: "1 mod" };
          const cls = `ac-${safeSlug(c.acuerdo, "medio")}`;
          return `<td class="wg-acuerdo-cell ${cls}" title="${c.modelosCount} modelos · ${c.ktMin}–${c.ktMax} kt · Δdir ${c.dirSpread || 0}° · ${c.acuerdoScore}%"><span>${mapLbl[c.acuerdo] || "—"}</span></td>`;
        })
        .join("");
      const tdOlas = cols
        .map((c) => {
          const olaM = Number(c.olaM) || 0;
          const olaPer = Number(c.olaPer);
          const perHtml = Number.isFinite(olaPer) && olaPer > 0 ? `<br><small style="color:#4b6273;">${Math.round(olaPer)}s</small>` : "";
          return `<td class="${c.esDia ? "" : "is-night-cell"}" title="${c.olaEsModelo ? "Marine API" : "Estimación fetch/viento"}">${olaM.toFixed(1)}${perHtml}</td>`;
        })
        .join("");
      const tdLluvia = cols
        .map((c) => {
          const w = C.wmoInfo(c.wmo);
          const prec = Number(c.precip) || 0;
          const precStr = Number(prec.toFixed(1));
          const bg = prec >= 4 ? "#bfdbfe" : prec >= 0.4 ? "#e0f2fe" : "transparent";
          return `<td style="background:${bg};" title="${esc(w.txt)} (${precStr} mm)">${prec >= 0.2 ? `<strong>${precStr}</strong>` : w.ic}</td>`;
        })
        .join("");
      const tdPres = cols
        .map((c) => {
          const fl = c.tendPres === "baja" ? "↘" : c.tendPres === "sube" ? "↗" : "→";
          const col = c.tendPres === "baja" ? "#b91c1c" : c.tendPres === "sube" ? "#137356" : "#4b6273";
          const dpTip = Number.isFinite(c.dp3h) ? ` (Δ3h: ${c.dp3h >= 0 ? "+" : ""}${c.dp3h} hPa)` : "";
          return `<td style="color:${col};font-weight:700;" title="Presión MSL: ${c.pressure} hPa${dpTip}">${Math.round(Number(c.pressure) || 1013)}<small>${fl}</small></td>`;
        })
        .join("");
      const tdTemp = cols.map((c) => `<td class="${c.esDia ? "" : "is-night-cell"}">${Math.round(Number(c.temp) || 0)}°</td>`).join("");

      let nubesRowsHtml = "";
      if (state.mostrarNubesDetalle) {
        const tdCloudH = cols.map((c) => { const v = Math.round(Number(c.cloudH) || 0); return `<td style="background:${C.colorNubePct(v)};">${v}</td>`; }).join("");
        const tdCloudM = cols.map((c) => { const v = Math.round(Number(c.cloudM) || 0); return `<td style="background:${C.colorNubePct(v)};">${v}</td>`; }).join("");
        const tdCloudL = cols.map((c) => { const v = Math.round(Number(c.cloudL) || 0); return `<td style="background:${C.colorNubePct(v)};">${v}</td>`; }).join("");
        nubesRowsHtml = `
          <tr><th class="wg-sticky-col" data-m15-hint="nubesA">Nubes Altas (%)</th>${tdCloudH}</tr>
          <tr><th class="wg-sticky-col" data-m15-hint="nubesM">Nubes Medias (%)</th>${tdCloudM}</tr>
          <tr><th class="wg-sticky-col" data-m15-hint="nubesB">Nubes Bajas (%)</th>${tdCloudL}</tr>`;
      }

      tablaHtml = `
        <div class="meteo15-wg-scroll" id="m15-wg-scroll">
          <table class="meteo15-wg-table">
            <thead>
              <tr>
                <th class="wg-sticky-col" rowspan="2">Variable</th>
                ${thDias}
              </tr>
              <tr>${thHoras}</tr>
            </thead>
            <tbody>
              <tr><th class="wg-sticky-col" data-m15-hint="viento">Viento (kt)</th>${tdKt}</tr>
              <tr><th class="wg-sticky-col" data-m15-hint="rachas">Rachas (kt)</th>${tdGust}</tr>
              <tr><th class="wg-sticky-col" data-m15-hint="direccion">Dirección</th>${tdDir}</tr>
              <tr><th class="wg-sticky-col" data-m15-hint="acuerdo">Acuerdo 5 mod.</th>${tdAcuerdo}</tr>
              <tr><th class="wg-sticky-col" data-m15-hint="olas">Olas (m / s)</th>${tdOlas}</tr>
              ${nubesRowsHtml}
              <tr><th class="wg-sticky-col" data-m15-hint="lluvia">Lluvia / Cielo</th>${tdLluvia}</tr>
              <tr><th class="wg-sticky-col" data-m15-hint="presion">Presión (hPa)</th>${tdPres}</tr>
              <tr><th class="wg-sticky-col" data-m15-hint="temp">Temp (°C)</th>${tdTemp}</tr>
            </tbody>
          </table>
        </div>
        <div id="m15-hint-box" class="m15-hint-inline">
          <strong>Tip:</strong> ${esc(HINTS_FILAS[state.hintActivo] || HINTS_FILAS.viento)}
        </div>`;
    }

    return `
      <div class="m15-panel-card">
        <div class="m15-subtoolbar">
          <div class="m15-seg-group" role="tablist" aria-label="Modo de grilla">
            <button type="button" class="m15-seg-btn ${state.subVistaPronostico === "tabla" ? "is-active" : ""}" data-m15-subvista="tabla">Grilla Multi-Modelo</button>
            <button type="button" class="m15-seg-btn ${state.subVistaPronostico === "comparar" ? "is-active" : ""}" data-m15-subvista="comparar">Comparar 5 Modelos</button>
          </div>
          <div class="m15-subtoolbar-right">
            <div class="m15-seg-group" role="group" aria-label="Resolución">
              <button type="button" class="m15-seg-btn ${state.resolucion === "3h" ? "is-active" : ""}" data-m15-res="3h">3h · 7d</button>
              <button type="button" class="m15-seg-btn ${state.resolucion === "6h" ? "is-active" : ""}" data-m15-res="6h">6h · 15d</button>
              ${state.subVistaPronostico === "tabla" ? `<button type="button" class="m15-seg-btn ${state.resolucion === "diario" ? "is-active" : ""}" data-m15-res="diario">Diario</button>` : ""}
            </div>
            ${
              state.subVistaPronostico === "tabla"
                ? `<label class="m15-inline-toggle" title="Mostrar capas de nubes Altas / Medias / Bajas">
                    <input type="checkbox" id="m15-toggle-nubes" ${state.mostrarNubesDetalle ? "checked" : ""}/>
                    <span>Nubes A/M/B</span>
                  </label>`
                : ""
            }
          </div>
        </div>

        <div class="meteo15-meteograma-wrap" style="margin-top:0;margin-bottom:0.75rem;">
          ${meteogramaHtml}
        </div>

        ${tablaHtml}
      </div>

      <!-- Strip compacto de Semáforo 15 días (clic salta a ese día en la tabla) -->
      <div class="m15-panel-card">
        <div class="m15-section-head">
          <h4>Semáforo 15 días <small>(clic en un día para ir en la tabla)</small></h4>
          <span class="m15-legend-dots">
            <i class="dot-v"></i>Apto
            <i class="dot-a"></i>Precaución
            <i class="dot-r"></i>Fuerte / Tormenta
          </span>
        </div>
        <div class="m15-days-strip">
          ${dias
            .map(
              (d) => `
              <button type="button" class="m15-day-chip sem-${safeSlug(d.semaforo, "amarillo")}" data-m15-scroll-day="${esc(d.key)}" title="${esc(d.etiqueta)} · Máx ${d.maxKt} kt (R${d.maxGust}) · ${d.minPres} hPa">
                <span class="dc-top"><strong>${esc(d.etiquetaCorta)}</strong><span>${C.wmoInfo(d.maxWmo).ic}</span></span>
                <span class="dc-wind">${Math.round(d.maxKt)} kt ${esc(d.cardinalDom)}</span>
                <span class="dc-sub">R${Math.round(d.maxGust)} · ${d.tieneDiverg ? "⚠ Div" : `${d.avgAcuerdo}%`}</span>
              </button>`
            )
            .join("")}
        </div>
      </div>

      <!-- Alertas y Fenómenos cronológicos compactos + Tramos colapsables -->
      <div class="m15-panel-card">
        <div class="m15-section-head">
          <h4>Fenómenos detectados <small>(orden cronológico)</small></h4>
        </div>
        <div class="m15-phenom-compact-list">
          ${fenomenos
            .map(
              (f) => `
              <div class="m15-phenom-row lvl-${safeSlug(f.nivel, "info")}">
                <div class="m15-phenom-row-head">
                  <span class="meteo15-phenom-time">📅 ${esc(f.etiquetaTiempo)}</span>
                  <strong>${esc(f.titulo)}</strong>
                  ${f.teoriaSubId ? `<button type="button" class="m15-teoria-mini" data-m15-teoria="${esc(f.teoriaSubId)}">${esc(f.teoriaLabel)} →</button>` : ""}
                </div>
                <p>${esc(f.explicacion)}</p>
              </div>`
            )
            .join("")}
        </div>

        <details class="m15-tramos-details">
          <summary>Ver resumen redactado por tramos (Días 1 a 15)</summary>
          <div class="meteo15-tramos-grid" style="margin-top:0.65rem;margin-bottom:0;">
            ${tramos
              .map(
                (t) => `
                <article class="meteo15-tramo-card">
                  <h5>${esc(t.titulo)}</h5>
                  <p style="font-size:0.74rem;color:var(--teal-700);font-weight:700;margin-bottom:0.25rem;">${esc(t.fechas)}</p>
                  <p>${esc(t.texto)}</p>
                </article>`
              )
              .join("")}
          </div>
        </details>
      </div>`;
  }

  // ============================================================================
  // Pestaña 2: Mapa Windy / Tabla Windguru (iframe persistente sin recargas)
  // ============================================================================
  function renderPaneMapa(zona) {
    const wgSpot = C.obtenerWindguruSpot(zona);
    return `
      <div class="m15-panel-card">
        <div class="m15-subtoolbar">
          <div class="m15-seg-group" role="tablist" aria-label="Visualizador externo">
            <button type="button" class="m15-seg-btn ${state.tabVisual === "windy" ? "is-active" : ""}" data-m15-visual="windy">🗺️ Mapa Windy (ECMWF)</button>
            <button type="button" class="m15-seg-btn ${state.tabVisual === "windguru" ? "is-active" : ""}" data-m15-visual="windguru">📊 Windguru Oficial</button>
          </div>
          ${
            state.tabVisual === "windy"
              ? `<div class="meteo15-overlay-bar" role="group" aria-label="Capas del mapa Windy">
                  ${OVERLAYS_WINDY.map(
                    (ov) => `<button type="button" class="meteo15-pill ${state.overlay === ov.id ? "is-active" : ""}" data-m15-overlay="${esc(ov.id)}">${esc(ov.label)}</button>`
                  ).join("")}
                </div>`
              : `<a href="https://www.windguru.cz/${wgSpot.spotId}" target="_blank" rel="noopener noreferrer" class="meteo15-official-link">Abrir ${esc(wgSpot.nombre)} en Windguru ↗</a>`
          }
        </div>

        <div id="m15-visual-slot" class="m15-visual-frame-wrap ${state.tabVisual === "windguru" ? "is-wg" : ""}"></div>

        <p class="m15-map-tip">
          ${
            state.tabVisual === "windy"
              ? `Isobaras blancas sobre <strong>${esc(zona.nombreCorto || zona.nombre)}</strong>. Hemisferio Sur: el viento gira horario en Bajas (B) y antihorario en Altas (A).`
              : `Spot oficial Windguru #${wgSpot.spotId} (${esc(wgSpot.nombre)}${wgSpot.exacto ? "" : ` · a ${wgSpot.distKm} km`}).`
          }
        </p>
      </div>`;
  }

  function montarIframePersistente(zona) {
    const slot = state.container?.querySelector("#m15-visual-slot");
    if (!slot) return;
    const wgSpot = C.obtenerWindguruSpot(zona);
    const targetUrl =
      state.tabVisual === "windguru"
        ? C.construirUrlWindguruIframe(wgSpot.spotId, "es")
        : `https://embed.windy.com/embed.html?type=map&location=coordinates&metricRain=mm&metricTemp=%C2%B0C&metricWind=kt` +
          `&zoom=${zona.zoom || 9}&overlay=${encodeURIComponent(state.overlay)}&product=ecmwf&level=surface` +
          `&lat=${zona.lat.toFixed(3)}&lon=${zona.lon.toFixed(3)}&pressure=true&detailLat=${zona.lat.toFixed(3)}&detailLon=${zona.lon.toFixed(3)}&marker=true`;

    const key = `${state.tabVisual}|${targetUrl}`;
    if (!state.iframeEl || state.iframeCacheKey !== key) {
      const iframe = document.createElement("iframe");
      iframe.className = "meteo15-windy-iframe";
      iframe.src = targetUrl;
      iframe.title = state.tabVisual === "windguru" ? `Windguru ${wgSpot.nombre}` : `Windy ${zona.nombre}`;
      iframe.loading = "lazy";
      iframe.referrerPolicy = "no-referrer-when-downgrade";
      state.iframeEl = iframe;
      state.iframeCacheKey = key;
    }
    slot.innerHTML = "";
    slot.appendChild(state.iframeEl);
  }

  // ============================================================================
  // Pestaña 3: Estaciones En Vivo (24 h) + Calibración 5 Modelos
  // ============================================================================
  function obtenerTodasEstacionesOrdenadas(zona) {
    if (!state.liveData) return [];
    const metar = (state.liveData.estacionesMetar || []).filter((e) => e.disponible);
    const ina = (state.liveData.estacionesIna || []).filter((e) => e.disponible);
    const todas = zona.esRioPlata ? [...ina, ...metar] : [...metar, ...ina];
    return todas.sort((a, b) => a.distKm - b.distKm);
  }

  function renderPaneEnVivo(zona) {
    if (state.liveCargando && !state.liveData) {
      return `<div class="m15-empty-card"><p>Consultando estaciones METAR (NOAA) y mareógrafos INA del Río de la Plata...</p></div>`;
    }
    if (state.liveError && !state.liveData) {
      return `<div class="m15-empty-card"><p style="margin-bottom:0.7rem;">No se pudieron cargar las estaciones en vivo (${esc(state.liveError)}).</p><button id="m15-live-retry" type="button" class="btn btn-primary">Reintentar</button></div>`;
    }

    const estaciones = obtenerTodasEstacionesOrdenadas(zona);
    if (!estaciones.length) {
      return `<div class="m15-empty-card"><p>Sin estaciones disponibles en este momento.</p></div>`;
    }

    let activa = estaciones.find((e) => e.id === state.estacionActivaId);
    if (!activa) {
      activa = estaciones.find((e) => e.tipo === "metar") || estaciones[0];
      state.estacionActivaId = activa.id;
    }

    const metarList = (state.liveData?.estacionesMetar || []).filter((e) => e.disponible);
    const inaList = (state.liveData?.estacionesIna || []).filter((e) => e.disponible);
    const metarCercanos = metarList.slice(0, 5);
    const metarResto = metarList.slice(5);
    const metarMasCercana = metarList[0] || null;
    const calibracion =
      metarMasCercana && state.datos?.puntosPasados?.length
        ? C.calibrarModelosContraEstacion(metarMasCercana, state.datos.puntosPasados)
        : null;

    const chipsIna = inaList
      .map((e) => {
        const arrow = e.actual?.tendencia === "creciente" ? "▲" : e.actual?.tendencia === "bajante" ? "▼" : "●";
        const corto = e.nombre.replace(/\s*\(.*?\)/g, "");
        return `<button type="button" class="meteo15-st-chip ${e.id === activa.id ? "is-active" : ""}" data-m15-station="${esc(e.id)}" title="${esc(e.nombre)} · a ${e.distKm} km">
          <span class="st-dot st-dot-tide"></span><span>${esc(corto)}</span><strong>${e.actual?.altura_m !== null ? `${e.actual.altura_m.toFixed(2)}m ${arrow}` : "—"}</strong>
        </button>`;
      })
      .join("");

    const chipsMetar = metarCercanos
      .map((e) => {
        const corto = e.nombre.replace(/\s*\(.*?\)/g, "");
        return `<button type="button" class="meteo15-st-chip ${e.id === activa.id ? "is-active" : ""}" data-m15-station="${esc(e.id)}" title="${esc(e.nombre)} (${e.id}) · a ${e.distKm} km">
          <span class="st-dot st-dot-wind"></span><span>${esc(corto)}</span><strong>${e.actual?.kt !== null ? `${Math.round(e.actual.kt)}kt ${C.cardinal(e.actual.dir)}` : "—"}</strong>
        </button>`;
      })
      .join("");

    const selectOtrasHtml = metarResto.length
      ? `<select id="m15-other-station" class="m15-mini-select" aria-label="Otras estaciones METAR">
          <option value="">Otras (${metarResto.length})...</option>
          ${metarResto.map((e) => `<option value="${esc(e.id)}" ${e.id === activa.id ? "selected" : ""}>${esc(e.nombre)} (${e.actual?.kt !== null ? `${Math.round(e.actual.kt)}kt` : "—"})</option>`).join("")}
        </select>`
      : "";

    let detalleHtml = "";
    if (activa.tipo === "metar" && activa.actual) {
      const a = activa.actual;
      const bf = C.beaufort(a.kt ?? 0);
      const dp = activa.dp3h;
      const dpTxt =
        dp === null ? "—" : dp <= -2.5 ? `${dp} hPa/3h (↘ caída rápida)` : dp <= -1.2 ? `${dp} hPa/3h (↘ baja)` : dp >= 1.5 ? `+${dp} hPa/3h (↗ sube)` : `${dp >= 0 ? "+" : ""}${dp} hPa/3h (estable)`;
      const fogRisk = a.temp !== null && a.dewp !== null && (a.temp - a.dewp) <= 2.2;

      detalleHtml = `
        <div class="meteo15-live-kpis">
          <div class="meteo15-live-kpi">
            <span class="kpi-lbl">Viento real</span>
            <strong class="kpi-val">${a.kt !== null ? `${a.kt} kt` : "—"} ${a.gusts ? `<small>(R ${a.gusts})</small>` : ""}</strong>
            <span class="kpi-sub">${a.vrb ? "Variable" : `${C.cardinal(a.dir)} (${a.dir ?? "—"}°)`} · F${bf.f} ${esc(bf.nombre)}</span>
          </div>
          <div class="meteo15-live-kpi ${dp !== null && dp <= -2 ? "is-warn" : ""}">
            <span class="kpi-lbl">Presión QNH</span>
            <strong class="kpi-val">${a.pressure !== null ? `${a.pressure} hPa` : "—"}</strong>
            <span class="kpi-sub">${esc(dpTxt)}</span>
          </div>
          <div class="meteo15-live-kpi ${fogRisk ? "is-warn" : ""}">
            <span class="kpi-lbl">Temp / Rocío</span>
            <strong class="kpi-val">${a.temp !== null ? `${a.temp}°C` : "—"}</strong>
            <span class="kpi-sub">Rocío ${a.dewp !== null ? `${a.dewp}°C` : "—"}${fogRisk ? " · 🌫️ Riesgo niebla" : ""}${a.wx ? ` · ${esc(a.wx)}` : ""}</span>
          </div>
          <div class="meteo15-live-kpi">
            <span class="kpi-lbl">Estación (${esc(activa.id)})</span>
            <strong class="kpi-val">${formatHoraCorta(a.ms)} hs</strong>
            <span class="kpi-sub">${formatHaceMin(a.ms)} · a ${activa.distKm} km${a.visib ? ` · Vis ${esc(a.visib)}` : ""}</span>
          </div>
        </div>
        <div class="meteo15-meteograma-wrap" style="margin-top:0.7rem;">
          ${renderGraficoMetar24hSVG(activa)}
        </div>
        ${
          activa.taf
            ? `<details class="meteo15-taf-box"><summary>Ver parte aeronáutico crudo (METAR / TAF · ${esc(activa.id)})</summary>
                <p><strong>METAR:</strong> <code>${esc(a.rawOb || "")}</code></p>
                <p><strong>TAF:</strong> <code>${esc(activa.taf)}</code></p>
              </details>`
            : ""
        }`;
    } else if (activa.tipo === "ina" && activa.actual) {
      const a = activa.actual;
      const desv = activa.desvioMeteo_m;
      const desvTxt =
        desv === null ? "—" : desv >= 0.45 ? `+${desv.toFixed(2)} m (Crecida / Sudestada)` : desv <= -0.35 ? `${desv.toFixed(2)} m (Bajante · ojo calado)` : `${desv >= 0 ? "+" : ""}${desv.toFixed(2)} m (Normal)`;
      const tendTxt =
        a.tendencia === "creciente" ? `▲ Creciendo (+${(a.delta1h ?? 0).toFixed(2)} m/h)` : a.tendencia === "bajante" ? `▼ Bajando (${(a.delta1h ?? 0).toFixed(2)} m/h)` : "● Estoa / estable";

      detalleHtml = `
        <div class="meteo15-live-kpis">
          <div class="meteo15-live-kpi">
            <span class="kpi-lbl">Altura real del río</span>
            <strong class="kpi-val">${a.altura_m.toFixed(2)} m</strong>
            <span class="kpi-sub">${esc(tendTxt)}</span>
          </div>
          <div class="meteo15-live-kpi">
            <span class="kpi-lbl">Marea astronómica</span>
            <strong class="kpi-val">${activa.mareaAstro_m !== null ? `${activa.mareaAstro_m.toFixed(2)} m` : "—"}</strong>
            <span class="kpi-sub">Referencia armónica SHN</span>
          </div>
          <div class="meteo15-live-kpi ${desv !== null && (desv >= 0.6 || desv <= -0.4) ? "is-warn" : ""}">
            <span class="kpi-lbl">Desvío meteorológico</span>
            <strong class="kpi-val">${desv !== null ? `${desv >= 0 ? "+" : ""}${desv.toFixed(2)} m` : "—"}</strong>
            <span class="kpi-sub">${esc(desvTxt)}</span>
          </div>
          <div class="meteo15-live-kpi">
            <span class="kpi-lbl">Estación INA</span>
            <strong class="kpi-val">${formatHoraCorta(a.ms)} hs</strong>
            <span class="kpi-sub">${formatHaceMin(a.ms)} · a ${activa.distKm} km</span>
          </div>
        </div>
        <div class="meteo15-meteograma-wrap" style="margin-top:0.7rem;">
          ${renderGraficoIna24hSVG(activa)}
        </div>`;
    }

    const calibHtml = calibracion
      ? `
        <div class="meteo15-calib-strip">
          <div class="meteo15-calib-head">
            <strong>🎯 Calibración en vivo (12 h vs. ${esc(calibracion.estacionNombre)}):</strong>
            <span>Más preciso hoy: <strong style="color:${calibracion.mejorModelo.color};">${esc(calibracion.mejorModelo.nombre)}</strong> (±${calibracion.mejorModelo.maeKt} kt${calibracion.mejorModelo.maeDir !== null ? `, ±${calibracion.mejorModelo.maeDir}°` : ""})</span>
          </div>
          <div class="meteo15-calib-list">
            ${calibracion.ranking
              .map(
                (r, idx) => `
                <button type="button" class="meteo15-calib-pill ${idx === 0 ? "is-winner" : ""} ${state.modeloModo === r.id ? "is-selected" : ""}" data-m15-model="${esc(r.id)}" title="Error medio ±${r.maeKt} kt · Sesgo ${r.biasKt >= 0 ? "+" : ""}${r.biasKt} kt. Clic para activar este modelo.">
                  <span>${idx === 0 ? "🏆 " : ""}${esc(r.corto)}</span>
                  <strong>±${r.maeKt} kt</strong>
                  <small>${r.biasKt >= 0.8 ? "alto" : r.biasKt <= -0.8 ? "bajo" : "ok"}</small>
                </button>`
              )
              .join("")}
          </div>
        </div>`
      : "";

    return `
      <div class="m15-panel-card">
        <div class="m15-section-head">
          <h4>${esc(activa.nombre)} <small>· Evolución últimas 24 h</small></h4>
          <button id="m15-live-refresh" type="button" class="meteo15-pill">↻ Actualizar lecturas</button>
        </div>

        <div class="m15-stations-compact">
          ${chipsIna ? `<div class="m15-st-row"><span class="m15-st-tag">Río INA</span>${chipsIna}</div>` : ""}
          ${chipsMetar ? `<div class="m15-st-row"><span class="m15-st-tag">Viento METAR</span>${chipsMetar}${selectOtrasHtml}</div>` : ""}
        </div>

        ${detalleHtml}
        ${calibHtml}
      </div>`;
  }

  // ============================================================================
  // Pestaña 4: Mejores Ventanas Go/No-Go (con 3 Presets + Simular en Planificador)
  // ============================================================================
  function presetActivo() {
    const l = state.limites;
    const hit = PRESETS_VENTANA.find(
      (p) => p.vals.maxKt === l.maxKt && p.vals.maxGust === l.maxGust && p.vals.maxOla === l.maxOla && p.vals.sinLluvia === l.sinLluvia
    );
    return hit ? hit.id : "custom";
  }

  function renderPaneVentanas(zona, ventanas) {
    if (state.cargando) {
      return `<div class="m15-empty-card"><p>Buscando las mejores ventanas navegables para los próximos 7 días...</p></div>`;
    }
    const lim = state.limites;
    const actPreset = presetActivo();

    return `
      <div class="m15-panel-card">
        <div class="m15-section-head">
          <h4>Mejores ventanas para navegar (próximos 7 días)</h4>
          <span style="font-size:0.78rem;color:var(--text-muted);">Evaluado en modo <strong>${esc(state.modeloModo)}</strong></span>
        </div>

        <div class="m15-presets-bar">
          ${PRESETS_VENTANA.map(
            (p) => `
            <button type="button" class="m15-preset-btn ${actPreset === p.id ? "is-active" : ""}" data-m15-preset="${esc(p.id)}">
              <strong>${esc(p.label)}</strong>
              <span>${esc(p.desc)}</span>
            </button>`
          ).join("")}
        </div>

        <details class="m15-limits-details" ${actPreset === "custom" ? "open" : ""}>
          <summary>Ajustar límites manuales (Viento ${lim.minKt}–${lim.maxKt} kt · Rachas ≤${lim.maxGust} kt · Ola ≤${lim.maxOla} m · Mín ${lim.minHoras} h)</summary>
          <div class="meteo15-win-controls" style="margin-top:0.55rem;margin-bottom:0;">
            <label>Viento máx (kt) <input type="number" id="m15-lim-maxkt" min="6" max="40" value="${lim.maxKt}"></label>
            <label>Viento mín (kt) <input type="number" id="m15-lim-minkt" min="0" max="20" value="${lim.minKt}"></label>
            <label>Rachas máx (kt) <input type="number" id="m15-lim-maxgust" min="10" max="50" value="${lim.maxGust}"></label>
            <label>Ola máx (m) <input type="number" id="m15-lim-maxola" min="0.2" max="4" step="0.1" value="${lim.maxOla}"></label>
            <label>Duración mín (h) <input type="number" id="m15-lim-minh" min="2" max="12" value="${lim.minHoras}"></label>
            <label class="meteo15-check-lbl"><input type="checkbox" id="m15-lim-dia" ${lim.soloDia ? "checked" : ""}> Solo luz diurna</label>
            <label class="meteo15-check-lbl"><input type="checkbox" id="m15-lim-lluvia" ${lim.sinLluvia ? "checked" : ""}> Sin lluvia</label>
          </div>
        </details>

        ${
          ventanas.length
            ? `<div class="meteo15-win-grid" style="margin-top:0.85rem;">
                ${ventanas
                  .map(
                    (v, idx) => `
                    <article class="meteo15-win-card ${idx === 0 ? "is-top-win" : ""}">
                      <div class="meteo15-win-top">
                        <div>
                          ${idx === 0 ? `<span class="win-top-badge">⭐ #1 Recomendada</span>` : ""}
                          <strong>${esc(v.diaLabel)} · ${esc(v.horaIni)} a ${esc(v.horaFin)}</strong>
                        </div>
                        <span class="win-score-pill">${v.score}/100</span>
                      </div>
                      <div class="meteo15-win-meta">
                        <span>⏱ ${v.duracionH} h</span>
                        <span>💨 ${v.avgKt} kt prom. (R${v.maxGust}) · ${esc(v.cardinalDom)}</span>
                        <span>🌊 Ola ${v.maxOla} m</span>
                        <span>⚖️ Acuerdo ${v.avgAcuerdo}%</span>
                      </div>
                      ${!v.cumpleMinViento ? `<p class="win-calm-note">Viento muy flojo (&lt;${lim.minKt} kt · probable motor).</p>` : ""}
                      ${
                        zona.esRioPlata && typeof state.onAbrirPlanificador === "function"
                          ? `<div class="m15-win-actions">
                              <button type="button" class="m15-win-sim-btn" data-m15-sim-ms="${v.msIni}">Simular zarpada en Planificador →</button>
                            </div>`
                          : ""
                      }
                    </article>`
                  )
                  .join("")}
              </div>`
            : `<div class="meteo15-live-empty" style="margin-top:0.85rem;">No hay ventanas en los próximos 7 días que cumplan todos esos límites. Probá otro preset o flexibilizá viento/rachas.</div>`
        }
      </div>`;
  }

  // ============================================================================
  // Interactividad Hover / Tap de Gráficos SVG (Crosshair + Tooltip flotante)
  // ============================================================================
  function bindInteractiveCharts() {
    if (!state.container) return;
    state.container.querySelectorAll("[data-m15-chart]").forEach((wrap) => {
      const id = wrap.dataset.m15Chart;
      const meta = state.chartSeriesMap.get(id);
      if (!meta || !meta.pts?.length) return;
      const svg = wrap.querySelector("svg");
      const cursor = wrap.querySelector(".m15-chart-cursor");
      const dot = wrap.querySelector(".m15-chart-dot");
      const tip = wrap.querySelector(".m15-chart-tooltip");
      if (!svg || !cursor || !dot || !tip) return;

      const updateAtClientX = (clientX) => {
        const rect = svg.getBoundingClientRect();
        if (!rect.width) return;
        const svgX = ((clientX - rect.left) / rect.width) * meta.W;
        let best = meta.pts[0];
        let bestD = Infinity;
        for (let i = 0; i < meta.pts.length; i++) {
          const d = Math.abs(meta.pts[i].x - svgX);
          if (d < bestD) {
            bestD = d;
            best = meta.pts[i];
          }
        }
        cursor.setAttribute("x1", best.x.toFixed(1));
        cursor.setAttribute("x2", best.x.toFixed(1));
        cursor.setAttribute("visibility", "visible");
        dot.setAttribute("cx", best.x.toFixed(1));
        dot.setAttribute("cy", best.y.toFixed(1));
        dot.setAttribute("visibility", "visible");

        let html = "";
        if (meta.type === "forecast") {
          html = `<strong>${esc(best.etiqueta)}</strong> · <b>${best.kt} kt</b> (R${best.gusts}) ${esc(best.cardinal)}` +
            `<br><span>Rango 5m: ${best.ktMin}–${best.ktMax} kt · ${Math.round(best.pressure)} hPa · Ola ${best.olaM}m${best.precip >= 0.2 ? ` · 🌧 ${best.precip}mm` : ""}</span>`;
        } else if (meta.type === "metar") {
          const dirStr = best.vrb ? "VRB" : best.dir !== null ? `${C.cardinal(best.dir)} (${best.dir}°)` : "—";
          html = `<strong>${esc(best.hora)} hs</strong> · <b>${best.kt ?? "—"} kt</b>${best.gusts ? ` (R${best.gusts})` : ""} ${esc(dirStr)}` +
            `<br><span>${best.pressure ? `${best.pressure} hPa` : ""}${best.temp !== null ? ` · ${best.temp}°C` : ""}</span>`;
        } else if (meta.type === "ina") {
          html = `<strong>${esc(best.hora)} hs</strong> · Real <b>${best.altura.toFixed(2)} m</b>` +
            `<br><span>Astro SHN: ${best.astro.toFixed(2)} m · Desvío: <b>${best.desvio >= 0 ? "+" : ""}${best.desvio.toFixed(2)} m</b></span>`;
        }
        tip.innerHTML = html;
        tip.hidden = false;

        const pctX = Math.max(12, Math.min(88, (best.x / meta.W) * 100));
        tip.style.left = `${pctX}%`;
      };

      const hide = () => {
        cursor.setAttribute("visibility", "hidden");
        dot.setAttribute("visibility", "hidden");
        tip.hidden = true;
      };

      svg.addEventListener("mousemove", (e) => updateAtClientX(e.clientX));
      svg.addEventListener("mouseleave", hide);
      svg.addEventListener("touchstart", (e) => {
        if (e.touches?.[0]) updateAtClientX(e.touches[0].clientX);
      }, { passive: true });
      svg.addEventListener("touchmove", (e) => {
        if (e.touches?.[0]) updateAtClientX(e.touches[0].clientX);
      }, { passive: true });
    });
  }

  // ============================================================================
  // Exportación Briefing PDF HD (intacta y actualizada)
  // ============================================================================
  function exportarBriefingPDF() {
    if (!state.datos?.puntos?.length) return;
    const zona = obtenerZonaActual();
    const dias = agruparPorDias(state.datos.puntos);
    const { tramos, fenomenos } = generarAnalisisCompleto(state.datos.puntos, dias, zona, state.datos.puntosPasados);
    const meteogramaSvg = renderMeteogramaSVG(state.datos.puntos, false, false);
    const fechaStr = new Date().toLocaleString("es-AR");
    const modoObj = C.MODOS_CALCULO.find((m) => m.id === state.modeloModo) || C.MODOS_CALCULO[0];

    const estaciones = obtenerTodasEstacionesOrdenadas(zona).slice(0, 4);
    const liveHtml = estaciones.length
      ? `<h3>Condiciones Reales en Estaciones Cercanas</h3>
         <table><thead><tr><th>Estación</th><th>Tipo</th><th>Medición actual</th><th>Tendencia / Desvío</th><th>Hora</th></tr></thead>
         <tbody>${estaciones
           .map((e) => {
             if (e.tipo === "metar" && e.actual) {
               return `<tr><td><strong>${esc(e.nombre)}</strong> (${esc(e.id)})</td><td>METAR</td><td>${e.actual.kt ?? "—"} kt ${e.actual.gusts ? `(R${e.actual.gusts})` : ""} · ${C.cardinal(e.actual.dir)} · ${e.actual.pressure ?? "—"} hPa</td><td>Δ3h: ${e.dp3h !== null ? `${e.dp3h >= 0 ? "+" : ""}${e.dp3h} hPa` : "—"}</td><td>${formatHoraCorta(e.actual.ms)}</td></tr>`;
             }
             if (e.tipo === "ina" && e.actual) {
               return `<tr><td><strong>${esc(e.nombre)}</strong></td><td>INA Río</td><td>${e.actual.altura_m.toFixed(2)} m</td><td>Desvío est.: ${e.desvioMeteo_m !== null ? `${e.desvioMeteo_m >= 0 ? "+" : ""}${e.desvioMeteo_m.toFixed(2)} m` : "—"}</td><td>${formatHoraCorta(e.actual.ms)}</td></tr>`;
             }
             return "";
           })
           .join("")}</tbody></table>`
      : "";

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Briefing Meteorológico Multi-Modelo — ${esc(zona.nombre)}</title>
  <style>
    @page { size: A4; margin: 13mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Arial, sans-serif; color: #12283a; font-size: 10.5px; line-height: 1.46; background: #fff; }
    .print-bar { position: sticky; top: 0; background: #0a2030; color: #fff; padding: 10px 18px; display: flex; justify-content: space-between; align-items: center; }
    .print-bar button { background: #167a80; color: #fff; border: 0; padding: 7px 14px; border-radius: 6px; font-weight: 700; cursor: pointer; }
    .wrap { max-width: 820px; margin: 0 auto; padding: 18px 22px 30px; }
    header { border-bottom: 3px solid #116268; padding-bottom: 10px; margin-bottom: 14px; }
    header h1 { margin: 2px 0; font-size: 19px; color: #0a2030; }
    header p { margin: 0; color: #4b6273; font-size: 11px; }
    h3 { font-size: 13px; color: #0c444a; border-left: 4px solid #167a80; padding-left: 8px; margin: 14px 0 8px; }
    .box { border: 1px solid #c5d6dc; border-radius: 7px; padding: 9px 11px; margin-bottom: 10px; break-inside: avoid; }
    table { width: 100%; border-collapse: collapse; font-size: 9.5px; margin-top: 6px; }
    th, td { border: 1px solid #cbd9e0; padding: 4.5px 6px; text-align: center; }
    th { background: #11354a; color: #fff; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .ph { border: 1px solid #d2e0e6; border-left: 4px solid #167a80; padding: 7px 10px; border-radius: 5px; margin-bottom: 6px; break-inside: avoid; }
    .ph.p-peligro { border-left-color: #dc2626; background: #fff8f8; }
    .ph.p-precaucion { border-left-color: #d96b1f; background: #fffaf5; }
    @media print { .print-bar { display: none !important; } .wrap { padding: 0; max-width: none; } }
  </style>
</head>
<body>
  <div class="print-bar">
    <span><strong>Horizonte Náutico</strong> · Briefing Multi-Modelo · ${esc(zona.nombre)}</span>
    <button id="btn-print-briefing" type="button">Guardar PDF / Imprimir</button>
  </div>
  <div class="wrap">
    <header>
      <div style="font-size:9.5px;font-weight:800;color:#116268;text-transform:uppercase;">&#9875; Horizonte Náutico · Briefing Meteorológico Multi-Modelo</div>
      <h1>Pronóstico y Cross-Check Sinóptico a 15 Días</h1>
      <p>Zona: <strong>${esc(zona.nombre)}</strong> (${zona.lat.toFixed(2)}°, ${zona.lon.toFixed(2)}°) · Modo: <strong>${esc(modoObj.label)}</strong> · Fuente: ${esc(state.datos.proveedor)} · Emitido: ${esc(fechaStr)}</p>
    </header>
    ${liveHtml}
    <h3>Meteograma 15 Días (Consenso, Rango de 5 Modelos, Ráfagas y Presión)</h3>
    <div class="box">${meteogramaSvg}</div>
    <h3>Resumen Diario</h3>
    <table>
      <thead><tr><th>Día</th><th>Acuerdo</th><th>Viento Máx</th><th>Rachas</th><th>Dir.</th><th>Beaufort</th><th>Presión</th><th>Lluvia</th><th>Ola est.</th><th>Temp.</th></tr></thead>
      <tbody>
        ${dias
          .map(
            (d) => `<tr>
              <td><strong>${esc(d.etiqueta)}</strong></td>
              <td>${d.tieneDiverg ? `⚠ Diverg. (${d.avgAcuerdo}%)` : `${d.avgAcuerdo}%`}</td>
              <td style="background:${C.colorVientoKt(d.maxKt)};font-weight:700;">${d.maxKt} kt</td>
              <td style="background:${C.colorVientoKt(d.maxGust)};">${d.maxGust} kt</td>
              <td>${d.cardinalDom} (${d.dirDom}°)</td>
              <td>F${d.bf.f} ${esc(d.bf.nombre)}</td>
              <td>${d.minPres}–${d.maxPres} hPa</td>
              <td>${d.sumPrecip} mm</td>
              <td>${d.maxOla} m</td>
              <td>${d.minTemp}° / ${d.maxTemp}°</td>
            </tr>`
          )
          .join("")}
      </tbody>
    </table>
    <h3>Evolución por Tramos</h3>
    <div class="grid2">
      ${tramos.map((t) => `<div class="box"><strong>${esc(t.titulo)}</strong> <small>(${esc(t.fechas)})</small><p style="margin:4px 0 0;">${esc(t.texto)}</p></div>`).join("")}
    </div>
    <h3>Fenómenos y Alertas Detectadas</h3>
    ${fenomenos.map((f) => `<div class="ph p-${safeSlug(f.nivel, "info")}"><strong>${esc(f.etiquetaTiempo)} — ${esc(f.titulo)}</strong><p style="margin:3px 0 0;">${esc(f.explicacion)}</p></div>`).join("")}
    <p style="margin-top:12px;font-size:9px;color:#4b6273;">Aviso náutico: Briefing de apoyo. Confirmar siempre partes oficiales del SMN, Prefectura Naval Argentina y Tabla de Mareas SHN antes de zarpar.</p>
  </div>
</body>
</html>`;

    const win = window.open("", "_blank");
    if (!win) {
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "Horizonte-Nautico-Briefing-Meteo.html";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    const btnPrint = win.document.getElementById("btn-print-briefing");
    if (btnPrint) btnPrint.addEventListener("click", () => win.print());
    try { win.opener = null; } catch { /* ignore */ }
  }

  // ============================================================================
  // Render Principal (Limpio, Compacto y sin recargar Windy innecesariamente)
  // ============================================================================
  function render() {
    if (!state.container) return;
    state.chartSeriesMap.clear();

    const zona = obtenerZonaActual();
    const zonas = obtenerZonasDisponibles();
    const zonaPerfil = window.HorizonteAuth?.getNavZone?.();
    const esPredeterminada = zonaPerfil && zonaPerfil.id === zona.id;
    const dias = state.datos?.puntos?.length ? agruparPorDias(state.datos.puntos) : [];
    const ventanas = state.datos?.puntos?.length
      ? C.encontrarMejoresVentanas(state.datos.puntos, state.limites, zona.lat, zona.lon, state.modeloModo)
      : [];

    const alertasSmnZona = filtrarAlertasSmnParaZona(state.liveData?.alertasSmn, zona);
    const smnBannerHtml = alertasSmnZona.length
      ? `<div class="meteo15-smn-banner">
          <strong>⚠️ Alerta SMN (${alertasSmnZona.length}):</strong>
          ${alertasSmnZona.map((a) => `<span>${esc(a.titulo)}</span>`).join(" · ")}
          <a href="https://www.smn.gob.ar/alertas" target="_blank" rel="noopener noreferrer">Ver SMN ↗</a>
        </div>`
      : "";

    const searchResHtml =
      state.busquedaAbierta && state.busquedaResultados.length
        ? `<div class="meteo15-search-dropdown">
            ${state.busquedaResultados
              .map(
                (r, idx) => `
                <button type="button" class="meteo15-search-item" data-m15-pick-geo="${idx}">
                  <strong>${esc(r.nombre)}</strong>
                  <span>${esc(r.detalle || "")} · ${r.lat.toFixed(2)}°, ${r.lon.toFixed(2)}°</span>
                </button>`
              )
              .join("")}
          </div>`
        : "";

    let paneHtml = "";
    if (state.tabPrincipal === "pronostico") paneHtml = renderPanePronostico(zona, dias);
    else if (state.tabPrincipal === "mapa") paneHtml = renderPaneMapa(zona);
    else if (state.tabPrincipal === "envivo") paneHtml = renderPaneEnVivo(zona);
    else if (state.tabPrincipal === "ventanas") paneHtml = renderPaneVentanas(zona, ventanas);

    // Preservar el iframe antes de reemplazar innerHTML para que el navegador no lo destruya
    if (state.iframeEl && state.iframeEl.parentNode) {
      state.iframeEl.parentNode.removeChild(state.iframeEl);
    }

    state.container.innerHTML = `
      <div class="m15-bridge">
        <!-- 1. Cabecera Compacta en 1 sola fila -->
        <div class="m15-topbar">
          <div class="m15-topbar-left">
            <select id="m15-zone-select" class="m15-select" aria-label="Zona meteorológica">
              ${zonas.map((z) => `<option value="${esc(z.id)}" ${z.id === zona.id ? "selected" : ""}>${esc(z.nombre)}${z.personalizada ? " ★" : ""}</option>`).join("")}
            </select>

            <div class="meteo15-search-wrap m15-search-compact">
              <input
                id="m15-search-input"
                type="search"
                class="meteo15-search-input"
                placeholder="Buscar puerto o lat, lon..."
                value="${esc(state.busquedaTexto)}"
                autocomplete="off"
              />
              ${searchResHtml}
            </div>

            ${
              zona.personalizada
                ? `<button id="m15-del-custom" type="button" class="m15-icon-btn" title="Quitar zona guardada">✕</button>`
                : `<button id="m15-set-default" type="button" class="m15-icon-btn ${esPredeterminada ? "is-starred" : ""}" title="${esPredeterminada ? "Zona predeterminada del perfil" : "Fijar como zona predeterminada"}">${esPredeterminada ? "★" : "☆"}</button>`
            }
          </div>

          <div class="m15-topbar-right">
            <select id="m15-model-select" class="m15-select m15-select-model" aria-label="Modelo de cálculo">
              ${C.MODOS_CALCULO.map((m) => `<option value="${esc(m.id)}" ${m.id === state.modeloModo ? "selected" : ""}>${esc(m.label)}</option>`).join("")}
            </select>

            <details class="m15-sources-menu">
              <summary class="m15-icon-btn" title="Fuentes oficiales (SMN, SHN, CARP)">Fuentes ↗</summary>
              <div class="m15-sources-popover">
                ${C.LINKS_OFICIALES.map(
                  (l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" title="${esc(l.title)}">${esc(l.label)} <span>↗</span></a>`
                ).join("")}
              </div>
            </details>

            <button id="m15-btn-export-briefing" type="button" class="m15-icon-btn" title="Exportar Briefing PDF HD" ${state.datos?.puntos?.length ? "" : "disabled"}>PDF</button>
            <button id="m15-refresh" type="button" class="m15-icon-btn" title="Actualizar pronóstico y estaciones">↻</button>
          </div>
        </div>

        ${smnBannerHtml}

        <!-- 2. Hero Decision Strip: 5 segundos para decidir si hoy se navega -->
        ${renderHeroStrip(zona, dias, ventanas)}

        <!-- 3. Navegación limpia en 4 pestañas -->
        <nav class="m15-tabs" role="tablist" aria-label="Vistas meteorológicas">
          <button type="button" role="tab" class="m15-tab ${state.tabPrincipal === "pronostico" ? "is-active" : ""}" data-m15-maintab="pronostico">📊 Pronóstico 15d</button>
          <button type="button" role="tab" class="m15-tab ${state.tabPrincipal === "mapa" ? "is-active" : ""}" data-m15-maintab="mapa">🗺️ Windy / Windguru</button>
          <button type="button" role="tab" class="m15-tab ${state.tabPrincipal === "envivo" ? "is-active" : ""}" data-m15-maintab="envivo">📡 En Vivo (24h)</button>
          <button type="button" role="tab" class="m15-tab ${state.tabPrincipal === "ventanas" ? "is-active" : ""}" data-m15-maintab="ventanas">⭐ Mejor Ventana${ventanas.length ? ` <span class="m15-tab-count">${ventanas.length}</span>` : ""}</button>
        </nav>

        <!-- 4. Contenido de la pestaña activa -->
        <div class="m15-pane">
          ${paneHtml}
        </div>

        <p class="m15-footnote">
          Motor: ${esc(state.datos?.proveedor || "Multi-Modelo (ECMWF + GFS + ICON + GEM + MET.no)")}. Confirmá siempre avisos del SMN, Prefectura Naval y tablas del SHN antes de zarpar.
        </p>
      </div>`;

    if (state.tabPrincipal === "mapa") {
      montarIframePersistente(zona);
    }

    bindEvents(zona);
    bindInteractiveCharts();
  }

  let searchTimer = null;

  function bindEvents(zona) {
    const sel = state.container.querySelector("#m15-zone-select");
    if (sel) {
      sel.addEventListener("change", (e) => {
        state.zonaId = e.target.value;
        state.estacionActivaId = null;
        cargarTodo(false);
      });
    }

    const modSel = state.container.querySelector("#m15-model-select");
    if (modSel) {
      modSel.addEventListener("change", (e) => {
        state.modeloModo = e.target.value || "consenso";
        render();
      });
    }

    const searchInp = state.container.querySelector("#m15-search-input");
    if (searchInp) {
      searchInp.addEventListener("input", (e) => {
        state.busquedaTexto = e.target.value;
        window.clearTimeout(searchTimer);
        const val = state.busquedaTexto.trim();
        if (val.length < 2) {
          state.busquedaResultados = [];
          state.busquedaAbierta = false;
          const dd = state.container.querySelector(".meteo15-search-dropdown");
          if (dd) dd.remove();
          return;
        }
        searchTimer = window.setTimeout(async () => {
          const res = await C.buscarUbicaciones(val);
          state.busquedaResultados = res;
          state.busquedaAbierta = res.length > 0;
          render();
          const inp2 = state.container.querySelector("#m15-search-input");
          if (inp2) {
            inp2.focus();
            inp2.setSelectionRange(inp2.value.length, inp2.value.length);
          }
        }, 320);
      });
    }

    state.container.querySelectorAll("[data-m15-pick-geo]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const picked = state.busquedaResultados[Number(btn.dataset.m15PickGeo)];
        if (!picked) return;
        const guardada = C.guardarZonaPersonalizada(picked);
        state.zonaCustomActiva = guardada;
        state.zonaId = guardada.id;
        state.busquedaTexto = "";
        state.busquedaResultados = [];
        state.busquedaAbierta = false;
        state.estacionActivaId = null;
        cargarTodo(false);
      });
    });

    const btnDelCustom = state.container.querySelector("#m15-del-custom");
    if (btnDelCustom) {
      btnDelCustom.addEventListener("click", () => {
        C.eliminarZonaPersonalizada(zona.id);
        state.zonaCustomActiva = null;
        state.zonaId = obtenerZonasPredefinidas()[0].id;
        state.estacionActivaId = null;
        cargarTodo(false);
      });
    }

    const btnDef = state.container.querySelector("#m15-set-default");
    if (btnDef) {
      btnDef.addEventListener("click", () => {
        if (window.HorizonteAuth?.setNavZone) {
          window.HorizonteAuth.setNavZone(state.zonaId);
          render();
        }
      });
    }

    const btnRef = state.container.querySelector("#m15-refresh");
    if (btnRef) btnRef.addEventListener("click", () => cargarTodo(true));

    const btnReint = state.container.querySelector("#m15-reintentar");
    if (btnReint) btnReint.addEventListener("click", () => cargarTodo(true));

    const btnLiveRef = state.container.querySelector("#m15-live-refresh");
    if (btnLiveRef) btnLiveRef.addEventListener("click", () => cargarEstacionesEnVivo(true));

    const btnLiveRetry = state.container.querySelector("#m15-live-retry");
    if (btnLiveRetry) btnLiveRetry.addEventListener("click", () => cargarEstacionesEnVivo(true));

    const btnBrief = state.container.querySelector("#m15-btn-export-briefing");
    if (btnBrief) btnBrief.addEventListener("click", exportarBriefingPDF);

    // 4 pestañas principales
    state.container.querySelectorAll("[data-m15-maintab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tabPrincipal = btn.dataset.m15Maintab || "pronostico";
        render();
      });
    });

    // Atajos desde el Hero Strip
    state.container.querySelectorAll("[data-m15-go-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tabPrincipal = btn.dataset.m15GoTab || "pronostico";
        render();
      });
    });
    state.container.querySelectorAll("[data-m15-jump-station]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const stId = btn.dataset.m15JumpStation;
        if (stId) state.estacionActivaId = stId;
        state.tabPrincipal = "envivo";
        render();
      });
    });

    // Sub-controles de Pronóstico
    state.container.querySelectorAll("[data-m15-subvista]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.subVistaPronostico = btn.dataset.m15Subvista || "tabla";
        render();
      });
    });
    state.container.querySelectorAll("[data-m15-res]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.resolucion = btn.dataset.m15Res || "3h";
        render();
      });
    });
    const chkNubes = state.container.querySelector("#m15-toggle-nubes");
    if (chkNubes) {
      chkNubes.addEventListener("change", () => {
        state.mostrarNubesDetalle = chkNubes.checked;
        render();
      });
    }

    // Saltar a un día en la tabla Windguru al tocar el semáforo 15d
    state.container.querySelectorAll("[data-m15-scroll-day]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const dayKey = btn.dataset.m15ScrollDay;
        const scroller = state.container.querySelector("#m15-wg-scroll");
        if (!dayKey || !scroller) return;
        let th = scroller.querySelector(`[data-day-col="${dayKey}"]`);
        if (!th && state.resolucion === "3h") {
          // Día más allá del día 7 -> cambiar automáticamente a 6h (15 días) y scrollear
          state.resolucion = "6h";
          render();
          const sc2 = state.container.querySelector("#m15-wg-scroll");
          th = sc2?.querySelector(`[data-day-col="${dayKey}"]`);
          if (th && sc2) sc2.scrollTo({ left: Math.max(0, th.offsetLeft - 145), behavior: "smooth" });
          return;
        }
        if (th) {
          scroller.scrollTo({ left: Math.max(0, th.offsetLeft - 145), behavior: "smooth" });
          scroller.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      });
    });

    // Mapa Windy / Windguru
    state.container.querySelectorAll("[data-m15-visual]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tabVisual = btn.dataset.m15Visual || "windy";
        render();
      });
    });
    state.container.querySelectorAll("[data-m15-overlay]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.overlay = btn.dataset.m15Overlay || "wind";
        render();
      });
    });

    // Estaciones en vivo
    state.container.querySelectorAll("[data-m15-station]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.estacionActivaId = btn.dataset.m15Station || null;
        render();
      });
    });
    const otherSel = state.container.querySelector("#m15-other-station");
    if (otherSel) {
      otherSel.addEventListener("change", () => {
        if (otherSel.value) {
          state.estacionActivaId = otherSel.value;
          render();
        }
      });
    }

    // Calibración -> clic en un modelo
    state.container.querySelectorAll("[data-m15-model]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = btn.dataset.m15Model;
        state.modeloModo = state.modeloModo === m ? "consenso" : m;
        render();
      });
    });

    // Hints interactivos de filas
    state.container.querySelectorAll("[data-m15-hint]").forEach((th) => {
      const activar = () => {
        const k = th.dataset.m15Hint;
        if (!k || !HINTS_FILAS[k]) return;
        state.hintActivo = k;
        const box = state.container.querySelector("#m15-hint-box");
        if (box) box.innerHTML = `<strong>Tip:</strong> ${esc(HINTS_FILAS[k])}`;
      };
      th.addEventListener("click", activar);
      th.addEventListener("mouseenter", activar);
    });

    // Teoría
    state.container.querySelectorAll("[data-m15-teoria]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const subId = btn.dataset.m15Teoria;
        if (subId && typeof state.onAbrirTeoria === "function") state.onAbrirTeoria(subId);
      });
    });

    // Presets y límites Go/No-Go
    state.container.querySelectorAll("[data-m15-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = PRESETS_VENTANA.find((x) => x.id === btn.dataset.m15Preset);
        if (!p) return;
        state.limites = { ...p.vals };
        guardarLimites(state.limites);
        render();
      });
    });

    state.container.querySelectorAll("[data-m15-sim-ms]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ms = Number(btn.dataset.m15SimMs);
        if (Number.isFinite(ms) && typeof state.onAbrirPlanificador === "function") {
          state.onAbrirPlanificador(ms, state.modeloModo);
        }
      });
    });

    const bindLim = (id, key, isBool = false) => {
      const el = state.container.querySelector(`#${id}`);
      if (!el) return;
      el.addEventListener("change", () => {
        state.limites[key] = isBool ? el.checked : Number(el.value);
        guardarLimites(state.limites);
        render();
      });
    };
    bindLim("m15-lim-maxkt", "maxKt");
    bindLim("m15-lim-minkt", "minKt");
    bindLim("m15-lim-maxgust", "maxGust");
    bindLim("m15-lim-maxola", "maxOla");
    bindLim("m15-lim-minh", "minHoras");
    bindLim("m15-lim-dia", "soloDia", true);
    bindLim("m15-lim-lluvia", "sinLluvia", true);
  }

  async function cargarEstacionesEnVivo(forzar = false) {
    const zona = obtenerZonaActual();
    state.liveCargando = true;
    state.liveError = "";
    render();
    try {
      state.liveData = await C.fetchEstacionesEnVivo(zona.lat, zona.lon, forzar);
    } catch (err) {
      state.liveError = err.message || "Sin conexión a estaciones en vivo";
    } finally {
      state.liveCargando = false;
      render();
    }
  }

  async function cargarTodo(forzar = false) {
    const zona = obtenerZonaActual();
    state.cargando = true;
    state.error = "";
    state.liveCargando = true;
    state.liveError = "";
    render();

    const pModels = C.fetchPronosticoMultiModelo(zona.lat, zona.lon, {
      forzar,
      esRioPlata: zona.esRioPlata,
      zonaId: zona.id,
      dias: 15
    })
      .then((res) => { state.datos = res; })
      .catch((err) => {
        state.datos = null;
        state.error = err.message || "Error al obtener pronóstico.";
      })
      .finally(() => {
        state.cargando = false;
        render();
      });

    const pLive = C.fetchEstacionesEnVivo(zona.lat, zona.lon, forzar)
      .then((res) => { state.liveData = res; })
      .catch((err) => { state.liveError = err.message || "No disponible"; })
      .finally(() => {
        state.liveCargando = false;
        render();
      });

    await Promise.allSettled([pModels, pLive]);
  }

  function montar(containerEl, { onAbrirTeoria, onAbrirPlanificador } = {}) {
    state.container = containerEl;
    state.onAbrirTeoria = onAbrirTeoria || null;
    state.onAbrirPlanificador = onAbrirPlanificador || null;
    const zonaPerfil = window.HorizonteAuth?.getNavZone?.();
    if (zonaPerfil && (!state.datos || state.datos.zonaId !== zonaPerfil.id) && !state.zonaCustomActiva) {
      state.zonaId = zonaPerfil.id;
    }
    if (!state.datos || state.datos.zonaId !== state.zonaId) {
      cargarTodo(false);
    } else {
      render();
      if (!state.liveData) cargarEstacionesEnVivo(false);
    }
  }

  function sincronizarZonaDesdePerfil(zona) {
    if (!zona) return;
    state.zonaCustomActiva = null;
    state.zonaId = zona.id;
    state.estacionActivaId = null;
    if (state.container && !state.container.hidden) {
      cargarTodo(false);
    }
  }

  window.HorizonteMeteoAsistente = {
    montar,
    sincronizarZonaDesdePerfil
  };
})();
