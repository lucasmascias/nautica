(() => {
  "use strict";

  // ============================================================================
  // Horizonte Náutico — Asistente Meteorológico Profesional (Multi-Modelo + En Vivo)
  // 1) Estaciones reales en vivo 24 h (Pilote Norden, Oyarvide, San Fernando, Aeroparque, Colonia, etc.)
  //    + gráfico SVG de evolución 24 h + desvío real del río + calibración de modelos en vivo
  // 2) Mapa interactivo Windy (ECMWF + Isobaras) + pestaña opcional Tabla Oficial Windguru
  // 3) Tabla Multi-Modelo 15 días (Consenso / Conservador / Modelo individual), Comparador 5 Modelos
  //    y Buscador de Mejor Ventana Go/No-Go personalizable
  // 4) Análisis sinóptico, alertas de divergencia entre modelos y Briefing PDF HD
  // ============================================================================

  const C = window.HorizonteMeteoCore;
  const LIMITES_KEY = "hn_meteo_limites_v1";

  const OVERLAYS_WINDY = [
    { id: "wind", label: "Viento + Isobaras" },
    { id: "gust", label: "Ráfagas" },
    { id: "pressure", label: "Presión" },
    { id: "waves", label: "Olas" },
    { id: "rain", label: "Lluvia / Tormenta" },
    { id: "clouds", label: "Nubes" }
  ];

  const HINTS_FILAS = {
    viento: "Viento sostenido a 10 m en nudos (kt). En modo Consenso muestra la mediana de los 5 modelos y debajo el rango mín–máx entre ellos.",
    rachas: "Ráfagas máximas previstas. Si superan en más de 35–40% al viento sostenido indican atmósfera inestable (chubascos o frente frío cercano).",
    direccion: "Flecha apunta HACIA DONDE va el viento (igual que las partículas en Windy). El texto muestra el cuadrante DESDE donde sopla (ej. SW = Pampero).",
    acuerdo: "Índice de acuerdo entre ECMWF, GFS, ICON, GEM y MET.no. 'Alto' = modelos alineados; 'Diverg.' = discrepan fuerte en intensidad u horario del frente (extrema prudencia).",
    olas: "Altura significativa de ola (m) y período (s). En el Río de la Plata el SE/S genera ola corta e incómoda por fetch y baja profundidad.",
    nubesA: "Nubes Altas (Cirrus >6.000 m): en aumento anticipan sistema frontal en 18–36 horas.",
    nubesM: "Nubes Medias (Altostratus 2.000–6.000 m): su espesamiento con presión en descenso confirma acercamiento frontal.",
    nubesB: "Nubes Bajas (<2.000 m): asociadas a llovizna, baja visibilidad (Sudestada) o tormentas convectivas.",
    lluvia: "Precipitación acumulada (mm) en el intervalo. Más de 3–5 mm en 3 h ya implica lluvia moderada/fuerte y baja visibilidad.",
    presion: "Presión MSL (hPa) y tendencia en 3 h (↘ baja ≥1.4 hPa/3h, ↗ sube ≥1.4 hPa/3h). Caídas ≥2.5 hPa/3h avisan entrada frontal inminente.",
    temp: "Temperatura del aire a 2 m (°C). Descenso brusco + rotación al SW/S confirma el pasaje del frente frío."
  };

  function cargarLimites() {
    try {
      const raw = window.localStorage.getItem(LIMITES_KEY);
      if (raw) return { maxKt: 18, minKt: 4, maxGust: 24, maxOla: 1.0, minHoras: 3, soloDia: true, sinLluvia: true, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    return { maxKt: 18, minKt: 4, maxGust: 24, maxOla: 1.0, minHoras: 3, soloDia: true, sinLluvia: true };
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
    zonaId: "rdp_interior",
    zonaCustomActiva: null,
    modeloModo: "consenso", // "consenso" | "conservador" | "ecmwf" | "gfs" | "icon" | "gem" | "metno"
    tabVisual: "windy", // "windy" | "windguru"
    tabTabla: "consenso", // "consenso" | "comparar" | "ventanas"
    overlay: "wind",
    resolucion: "6h", // "3h" | "6h" | "diario"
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
    limites: cargarLimites()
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

  // ============================================================================
  // Gráficos SVG de Evolución 24 h (Estaciones En Vivo: METAR viento/presión e INA altura)
  // ============================================================================
  function renderGraficoMetar24hSVG(estacion) {
    const hist = (estacion?.historial || []).filter((h) => h.kt !== null || h.pressure !== null);
    if (hist.length < 2) {
      return `<div class="meteo15-live-empty">Sin suficientes lecturas horarias en las últimas 24 h para graficar.</div>`;
    }

    const W = 780;
    const H = 186;
    const padL = 40;
    const padR = 46;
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

    const gustPts = hist.filter((h) => h.gusts !== null && h.gusts > (h.kt ?? 0));
    const gustDots = gustPts
      .map(
        (h) =>
          `<circle cx="${xOf(h.ms).toFixed(1)}" cy="${yW(h.gusts).toFixed(1)}" r="3.2" fill="#d96b1f" stroke="#fff" stroke-width="1"><title>${formatHoraCorta(h.ms)} · Racha ${h.gusts} kt</title></circle>`
      )
      .join("");

    const pathPres = hist
      .filter((h) => h.pressure !== null)
      .map((h, i) => `${i === 0 ? "M" : "L"} ${xOf(h.ms).toFixed(1)} ${yP(h.pressure).toFixed(1)}`)
      .join(" ");

    // Eje X + flechitas de dirección cada ~2-3h
    const step = Math.max(1, Math.ceil(hist.length / 10));
    const ticks = [];
    for (let i = 0; i < hist.length; i += step) {
      const h = hist[i];
      const x = xOf(h.ms);
      ticks.push(`<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${H - padB}" stroke="#e4edf2"/>`);
      ticks.push(`<text x="${x.toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="9" fill="#4b6273" font-weight="600">${formatHoraCorta(h.ms)}</text>`);
      if (h.dir !== null) {
        const rot = Math.round(C.normAng(h.dir));
        ticks.push(
          `<g transform="translate(${x.toFixed(1)}, ${H - 22}) rotate(${rot})"><line x1="0" y1="-5" x2="0" y2="5" stroke="#0f2942" stroke-width="1.8" stroke-linecap="round"/><polyline points="-3,2 0,5 3,2" fill="none" stroke="#0f2942" stroke-width="1.8"/></g>`
        );
      }
    }

    return `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución 24 horas en ${esc(estacion.nombre)}">
        <rect x="${padL}" y="${padT}" width="${W - padL - padR}" height="${H - padT - padB}" fill="#ffffff"/>
        ${ticks.join("")}
        <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" font-size="9" font-weight="700" fill="#0f766e">${maxW}kt</text>
        <text x="${padL - 6}" y="${yW(maxW / 2).toFixed(1)}" text-anchor="end" font-size="9" fill="#0f766e">${Math.round(maxW / 2)}kt</text>
        <text x="${padL - 6}" y="${H - padB}" text-anchor="end" font-size="9" fill="#0f766e">0kt</text>
        ${
          presVals.length
            ? `<text x="${W - padR + 6}" y="${padT + 4}" text-anchor="start" font-size="9" font-weight="700" fill="#6d28d9">${maxP}hPa</text>
               <text x="${W - padR + 6}" y="${H - padB}" text-anchor="start" font-size="9" fill="#6d28d9">${minP}hPa</text>`
            : ""
        }
        ${areaKt ? `<path d="${areaKt}" fill="rgba(15, 118, 110, 0.14)"/>` : ""}
        ${pathKt ? `<path d="${pathKt}" fill="none" stroke="#0f766e" stroke-width="2.2"/>` : ""}
        ${gustDots}
        ${pathPres ? `<path d="${pathPres}" fill="none" stroke="#6d28d9" stroke-width="1.8" opacity="0.9"/>` : ""}
        <g font-size="9.5" font-weight="700">
          <line x1="${padL + 4}" y1="12" x2="${padL + 20}" y2="12" stroke="#0f766e" stroke-width="2.5"/>
          <text x="${padL + 24}" y="15" fill="#0f766e">Viento real (kt)</text>
          <circle cx="${padL + 132}" cy="12" r="3.2" fill="#d96b1f"/>
          <text x="${padL + 140}" y="15" fill="#d96b1f">Ráfagas</text>
          <line x1="${padL + 206}" y1="12" x2="${padL + 222}" y2="12" stroke="#6d28d9" stroke-width="2"/>
          <text x="${padL + 226}" y="15" fill="#6d28d9">Presión QNH (hPa)</text>
          <text x="${W - padR}" y="15" text-anchor="end" fill="#4b6273" font-weight="600">Últimas 24 h · flechas = dirección</text>
        </g>
      </svg>`;
  }

  function renderGraficoIna24hSVG(estacion) {
    const hist = (estacion?.historial || []).filter((h) => Number.isFinite(h.altura_m));
    if (hist.length < 2) {
      return `<div class="meteo15-live-empty">Sin lecturas de altura en las últimas 24 h para esta estación INA.</div>`;
    }

    const W = 780;
    const H = 176;
    const padL = 44;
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
      ticks.push(`<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${H - padB}" stroke="#e4edf2"/>`);
      ticks.push(`<text x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="9" fill="#4b6273" font-weight="600">${formatHoraCorta(h.ms)}</text>`);
    }

    const yZero = yOf(0);
    const yMid = yOf((yMin + yMax) / 2);

    return `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución 24 horas de altura del río en ${esc(estacion.nombre)}">
        <rect x="${padL}" y="${padT}" width="${W - padL - padR}" height="${H - padT - padB}" fill="#ffffff"/>
        ${ticks.join("")}
        ${yZero >= padT && yZero <= H - padB ? `<line x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" stroke="#94a3b8" stroke-dasharray="3 3"/>` : ""}
        <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" font-size="9" font-weight="700" fill="#1d4ed8">${yMax.toFixed(1)}m</text>
        <text x="${padL - 6}" y="${yMid.toFixed(1)}" text-anchor="end" font-size="9" fill="#1d4ed8">${((yMin + yMax) / 2).toFixed(1)}m</text>
        <text x="${padL - 6}" y="${H - padB}" text-anchor="end" font-size="9" fill="#1d4ed8">${yMin.toFixed(1)}m</text>
        <path d="${areaReal}" fill="rgba(29, 78, 216, 0.14)"/>
        <path d="${pathAstro}" fill="none" stroke="#64748b" stroke-width="1.5" stroke-dasharray="5 4"/>
        <path d="${pathReal}" fill="none" stroke="#1d4ed8" stroke-width="2.4"/>
        <g font-size="9.5" font-weight="700">
          <line x1="${padL + 4}" y1="12" x2="${padL + 20}" y2="12" stroke="#1d4ed8" stroke-width="2.5"/>
          <text x="${padL + 24}" y="15" fill="#1d4ed8">Altura real medida INA (m s/cero)</text>
          <line x1="${padL + 225}" y1="12" x2="${padL + 241}" y2="12" stroke="#64748b" stroke-width="2" stroke-dasharray="4 3"/>
          <text x="${padL + 245}" y="15" fill="#475569">Marea astronómica est. (SHN)</text>
          <text x="${W - padR}" y="15" text-anchor="end" fill="#4b6273" font-weight="600">Últimas 24 h (${hist.length} lecturas)</text>
        </g>
      </svg>`;
  }

  // ============================================================================
  // Agrupación diaria, columnas de tabla y Meteograma SVG 15 días con banda de dispersión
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
        diasHeader: dias.map((d) => ({ etiqueta: d.etiquetaCorta, confianza: d.confianza, colspan: 1 })),
        cols: dias.map((d) => {
          const mid = d.items[Math.floor(d.items.length / 2)] || d.items[0];
          return {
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
      diasHeader.push({ etiqueta: d.etiqueta, confianza: d.confianza, colspan: elegidos.length });
      elegidos.forEach((p) => {
        const dt = new Date(p.ms);
        cols.push({
          ...p,
          horaLbl: `${String(dt.getHours()).padStart(2, "0")}h`,
          diaLbl: d.etiqueta
        });
      });
    });

    return { diasHeader, cols };
  }

  function renderMeteograma15SVG(puntosRaw) {
    const puntos = puntosEnModoActual(puntosRaw);
    const muestra = puntos.filter((_, i) => i % 3 === 0);
    if (muestra.length < 3) return "";
    const W = 860;
    const H = 186;
    const padL = 40;
    const padR = 46;
    const padT = 22;
    const padB = 26;

    const maxW = Math.max(25, Math.ceil(Math.max(...muestra.map((s) => Math.max(s.gusts, s.ktMax || s.kt))) / 5) * 5 + 5);
    const presVals = muestra.map((s) => s.pressure);
    const minP = Math.floor(Math.min(...presVals) - 2);
    const maxP = Math.ceil(Math.max(...presVals) + 2);
    const spanP = Math.max(8, maxP - minP);

    const xOf = (i) => padL + (i / (muestra.length - 1)) * (W - padL - padR);
    const yW = (kt) => padT + ((maxW - kt) / maxW) * (H - padT - padB);
    const yP = (p) => padT + ((maxP - p) / spanP) * (H - padT - padB);

    // Franjas nocturnas suaves
    const nightRects = [];
    for (let i = 0; i < muestra.length - 1; i++) {
      if (!muestra[i].esDia) {
        const x1 = xOf(i);
        const x2 = xOf(i + 1);
        nightRects.push(`<rect x="${x1.toFixed(1)}" y="${padT}" width="${(x2 - x1).toFixed(1)}" height="${H - padT - padB}" fill="rgba(15, 41, 66, 0.055)"/>`);
      }
    }

    // Banda de dispersión min–máx entre los 5 modelos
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
    muestra.forEach((s, i) => {
      const dt = new Date(s.ms);
      if (dt.getDate() !== lastDay) {
        lastDay = dt.getDate();
        const x = xOf(i).toFixed(1);
        ticks.push(`<line x1="${x}" y1="${padT}" x2="${x}" y2="${H - padB}" stroke="#dce7ee"/>`);
        ticks.push(`<text x="${x}" y="${H - 8}" text-anchor="middle" font-size="9" fill="#4b6273" font-weight="600">${dt.getDate()}/${dt.getMonth() + 1}</text>`);
      }
    });

    return `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Meteograma multi-modelo de viento, incertidumbre, ráfagas y presión">
        <rect x="${padL}" y="${padT}" width="${W - padL - padR}" height="${H - padT - padB}" fill="#ffffff"/>
        ${nightRects.join("")}
        ${ticks.join("")}
        <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" font-size="9" font-weight="700" fill="#116268">${maxW}kt</text>
        <text x="${padL - 6}" y="${yW(maxW / 2).toFixed(1)}" text-anchor="end" font-size="9" fill="#116268">${Math.round(maxW / 2)}kt</text>
        <text x="${padL - 6}" y="${H - padB}" text-anchor="end" font-size="9" fill="#116268">0kt</text>
        <text x="${W - padR + 6}" y="${padT + 4}" text-anchor="start" font-size="9" font-weight="700" fill="#6d28d9">${maxP}hPa</text>
        <text x="${W - padR + 6}" y="${H - padB}" text-anchor="start" font-size="9" fill="#6d28d9">${minP}hPa</text>
        <path d="${spreadPoly}" fill="rgba(15, 118, 110, 0.22)"/>
        <path d="${pathKt}" fill="none" stroke="#0f766e" stroke-width="2.2"/>
        <path d="${pathGust}" fill="none" stroke="#d96b1f" stroke-width="1.5" stroke-dasharray="4 3"/>
        <path d="${pathPres}" fill="none" stroke="#6d28d9" stroke-width="1.7" opacity="0.9"/>
        <g font-size="9.5" font-weight="700">
          <line x1="${padL + 6}" y1="12" x2="${padL + 22}" y2="12" stroke="#0f766e" stroke-width="2.5"/>
          <text x="${padL + 26}" y="15" fill="#0f766e">Viento (${esc(state.modeloModo)})</text>
          <rect x="${padL + 152}" y="6" width="14" height="10" rx="2" fill="rgba(15,118,110,0.25)"/>
          <text x="${padL + 170}" y="15" fill="#0f766e">Rango 5 modelos</text>
          <line x1="${padL + 276}" y1="12" x2="${padL + 292}" y2="12" stroke="#d96b1f" stroke-width="2" stroke-dasharray="4 2"/>
          <text x="${padL + 296}" y="15" fill="#d96b1f">Ráfagas</text>
          <line x1="${padL + 356}" y1="12" x2="${padL + 372}" y2="12" stroke="#6d28d9" stroke-width="2"/>
          <text x="${padL + 376}" y="15" fill="#6d28d9">Presión (hPa)</text>
          <rect x="${padL + 468}" y="6" width="12" height="10" rx="2" fill="rgba(15,41,66,0.12)"/>
          <text x="${padL + 484}" y="15" fill="#4b6273">Noche</text>
        </g>
      </svg>`;
  }

  // ============================================================================
  // Análisis Sinóptico y Fenómenos (detección horaria precisa + orden cronológico)
  // ============================================================================
  function fmtDiaHoraEvento(ms) {
    const d = new Date(ms);
    const diasSem = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
    const pad = (n) => String(n).padStart(2, "0");
    return `${diasSem[d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)} ~${pad(d.getHours())}h`;
  }

  function generarAnalisisCompleto(puntosRaw, dias, zona) {
    const puntos = puntosEnModoActual(puntosRaw);
    const rangos = [
      { titulo: "Corto plazo · Días 1 a 3 (Alta precisión)", slice: dias.slice(0, 3) },
      { titulo: "Mediano plazo · Días 4 a 7 (Confiable)", slice: dias.slice(3, 7) },
      { titulo: "Segunda semana · Días 8 a 11 (Tendencia)", slice: dias.slice(7, 11) },
      { titulo: "Horizonte extendido · Días 12 a 15 (Tendencia)", slice: dias.slice(11, 15) }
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
        rainTot >= 12
          ? `precipitaciones relevantes (~${rainTot.toFixed(0)} mm acumulados)`
          : rainTot >= 2
            ? `posibles lluvias aisladas (~${rainTot.toFixed(1)} mm)`
            : "escasa o nula probabilidad de lluvia";

      let presTxt;
      if (maxP - minP >= 10 && dpTramo <= -6) {
        presTxt = `presión en marcado descenso (${Math.round(pIni)} → ${Math.round(pFin)} hPa, retiro del anticiclón / previa frontal)`;
      } else if (maxP - minP >= 10 && dpTramo >= 6) {
        presTxt = `presión en marcado ascenso (${Math.round(pIni)} → ${Math.round(pFin)} hPa, ingreso de alta presión)`;
      } else if (maxP - minP >= 9) {
        presTxt = `amplia oscilación barométrica (${Math.round(minP)} a ${Math.round(maxP)} hPa)`;
      } else if (minP >= 1017) {
        presTxt = `dominio anticiclónico estable (${Math.round(minP)}–${Math.round(maxP)} hPa)`;
      } else {
        presTxt = `presión moderada (${Math.round(minP)}–${Math.round(maxP)} hPa)`;
      }

      const vientoTxt =
        tipHi === tipLo
          ? `viento habitual en torno a ${tipHi} kt`
          : `viento habitual de ${tipLo}–${tipHi} kt (F${bfTip.f} · ${bfTip.nombre})`;

      return {
        titulo: r.titulo,
        fechas: `${rangoFechas} · Acuerdo modelos ${avgAc}%`,
        texto: `Sector ${dirs}, ${vientoTxt} con picos puntuales de ${maxKt} kt (rachas hasta ${maxGust} kt), ${presTxt} y ${climaTxt}.`
      };
    });

    const fenomenos = [];

    // 1. Ventanas anticiclónicas estables (agrupadas en bloques continuos con fecha de inicio)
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
          titulo: `☀️ Ventana anticiclónica estable (${rango})`,
          explicacion: `Presión alta y pareja (${minP}–${maxP} hPa), viento suave/moderado (habitual ${Math.round(Math.min(...bloqueAntic.map((d) => d.p25Kt)))}–${Math.round(Math.max(...bloqueAntic.map((d) => d.p75Kt)))} kt) y sin lluvia. En tardes soleadas con poco gradiente sinóptico, esperá brisa térmica del E/SE (Virazón) entre las 14 y 18 hs.`,
          teoriaSubId: "presion-tendencia-barometrica",
          teoriaLabel: "Repasar Centros Báricos"
        });
      }
      bloqueAntic = [];
    };
    dias.forEach((d) => {
      if (d.avgPres >= 1016.5 && d.maxKt <= 14 && d.sumPrecip < 1) {
        bloqueAntic.push(d);
      } else {
        flushAntic();
      }
    });
    flushAntic();

    // 2. Detección horaria de Descenso barométrico pre-frontal vs Paso de Frente Frío / Pampero
    //    Evita marcar "Pampero" cuando solo cae la presión con viento N/NE sin rotación al S/SW
    let ultimoFrenteMs = 0;
    let ultimoPreFrenteMs = 0;
    for (let i = 12; i < puntos.length; i++) {
      const act = puntos[i];
      const prev12 = puntos[Math.max(0, i - 12)];
      const prev24 = puntos[Math.max(0, i - 24)];
      const dp24 = Number((act.pressure - prev24.pressure).toFixed(1));
      const esSectorSW = act.dir >= 180 && act.dir <= 265;
      const veniaNorteOEste = prev12.dir <= 115 || prev12.dir >= 295 || Math.abs(C.diffAng(act.dir, prev12.dir)) >= 55;

      // Frente Frío / Pampero real: rotación real hacia S/SW/WSW con intensidad navegable (>=13 kt o racha >=19 kt)
      if (esSectorSW && veniaNorteOEste && (act.kt >= 13 || act.gusts >= 19) && (dp24 <= -3.5 || Math.abs(C.diffAng(act.dir, prev12.dir)) >= 65)) {
        if (act.ms - ultimoFrenteMs >= 36 * 3600000) {
          ultimoFrenteMs = act.ms;
          const ventana = puntos.slice(i, Math.min(puntos.length, i + 12));
          const picoKt = Math.max(...ventana.map((x) => x.kt));
          const picoGust = Math.max(...ventana.map((x) => x.gusts));
          const notaRdP = zona.esRioPlata
            ? " En el Río de la Plata este patrón tipo Pampero empuja el agua hacia afuera y provoca bajante marcada (vigilar calado en bancos y canales someros)."
            : "";
          fenomenos.push({
            msInicio: act.ms,
            etiquetaTiempo: fmtDiaHoraEvento(act.ms),
            nivel: picoGust >= 25 || picoKt >= 20 ? "peligro" : "precaucion",
            titulo: `🌬️ Paso de Frente Frío${zona.esRioPlata ? " / Rotación tipo Pampero" : ""} (${fmtDiaHoraEvento(act.ms)})`,
            explicacion: `Rotación del viento desde el ${C.cardinal(prev12.dir)} hacia el ${act.cardinal} (${act.dir}°) con picos de ${picoKt} kt (rachas ${picoGust} kt)${dp24 <= -3 ? ` tras caída barométrica de ${dp24} hPa en 24 h` : ""}.${notaRdP}`,
            teoriaSubId: zona.esRioPlata ? "vientos-locales-rio-plata" : "masas-frentes-escalas",
            teoriaLabel: zona.esRioPlata ? "Repasar Pampero y Vientos Locales" : "Repasar Frentes Fríos"
          });
        }
      } else if (dp24 <= -7.5 && (act.dir <= 105 || act.dir >= 300) && act.ms - ultimoPreFrenteMs >= 48 * 3600000) {
        // Baja de presión pre-frontal con viento N/NE (sin rotación todavía)
        ultimoPreFrenteMs = act.ms;
        fenomenos.push({
          msInicio: act.ms,
          etiquetaTiempo: fmtDiaHoraEvento(act.ms),
          nivel: "info",
          titulo: `📉 Descenso barométrico pre-frontal (${fmtDiaHoraEvento(act.ms)})`,
          explicacion: `La presión cae ${Math.abs(dp24)} hPa en 24 h (hasta ${Math.round(act.pressure)} hPa) con viento aún del ${act.cardinal} (${act.kt} kt). En el Río de la Plata esta situación suele anteceder en 12–24 h a inestabilidad o rotación hacia el S/SW.`,
          teoriaSubId: "presion-tendencia-barometrica",
          teoriaLabel: "Repasar Tendencia Barométrica"
        });
      }
    }

    // 3. Sudestada real (RdP): exige PERSISTENCIA >= 6 horas continuas de ESE–SSE (105°–165°) con viento >= 15 kt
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
              titulo: `🌊 Patrón de Sudestada sostenida (${fmtDiaHoraEvento(ini.ms)} · ${rachaSE.length} h)`,
              explicacion: `Viento persistente del cuadrante SE durante ${rachaSE.length} h continuas hasta ${fmtDiaHoraEvento(fin.ms)}, con picos de ${maxSE} kt (rachas ${maxGustSE} kt, ola est. ${maxOlaSE} m). Esperar crecida extraordinaria del Río de la Plata y ola corta/empinada; seguir Pilote Norden y San Fernando (INA) arriba.`,
              teoriaSubId: "vientos-locales-rio-plata",
              teoriaLabel: "Repasar dinámica de Sudestada"
            });
          }
        }
        rachaSE = [];
      };
      puntos.forEach((p) => {
        if (p.dir >= 105 && p.dir <= 165 && p.kt >= 15) {
          rachaSE.push(p);
        } else {
          flushSE();
        }
      });
      flushSE();
    }

    // 4. Tormentas eléctricas (por bloque temporal, con hora de inicio real)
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
          titulo: `⛈️ Actividad convectiva / Tormentas eléctricas (${fmtDiaHoraEvento(ini.ms)})`,
          explicacion: `Señal de tormenta (Cumulonimbus) con ráfagas estimadas de hasta ${maxG} kt. Confirmar siempre con el Radar en vivo del SMN y Windy (capa Lluvia / Tormenta).`,
          teoriaSubId: "nubes-fenomenos-peligrosos",
          teoriaLabel: "Repasar Nubes Cb y Turbonadas"
        });
      };
      for (let i = 1; i < ptsTorm.length; i++) {
        if (ptsTorm[i].ms - ptsTorm[i - 1].ms > 18 * 3600000) {
          flushTorm();
          grupo = [ptsTorm[i]];
        } else {
          grupo.push(ptsTorm[i]);
        }
      }
      flushTorm();
    }

    // 5. Lluvias relevantes (días sin tormenta eléctrica pero con >= 8 mm)
    const diasLluvia = dias.filter((d) => d.sumPrecip >= 8 && d.maxWmo < 95);
    if (diasLluvia.length) {
      const d0 = diasLluvia[0];
      const totMax = Math.max(...diasLluvia.map((d) => d.sumPrecip));
      fenomenos.push({
        msInicio: d0.items.find((x) => x.precip >= 0.5)?.ms || d0.items[0]?.ms || Date.now(),
        etiquetaTiempo: diasLluvia.slice(0, 3).map((d) => d.etiquetaCorta).join(", "),
        nivel: totMax >= 20 ? "precaucion" : "info",
        titulo: `🌧️ Precipitaciones relevantes (${diasLluvia.slice(0, 3).map((d) => d.etiquetaCorta).join(", ")})`,
        explicacion: `Acumulados previstos de hasta ~${totMax.toFixed(0)} mm en el día (${d0.etiqueta}). Prever reducción de visibilidad, chubascos y ropa de agua.`,
        teoriaSubId: "nubes-fenomenos-peligrosos",
        teoriaLabel: "Repasar Nubes y Precipitaciones"
      });
    }

    // 6. Jornadas ventosas / ráfagas fuertes (>= 24 kt)
    const diasRachas = dias.filter((d) => d.maxGust >= 24);
    if (diasRachas.length) {
      const primero = diasRachas[0];
      const pico = diasRachas.reduce((a, b) => (b.maxGust > a.maxGust ? b : a), diasRachas[0]);
      const ptPico = primero.items.reduce((a, b) => (b.gusts > a.gusts ? b : a), primero.items[0]);
      fenomenos.push({
        msInicio: ptPico?.ms || primero.items[0]?.ms || Date.now(),
        etiquetaTiempo: diasRachas.slice(0, 3).map((d) => d.etiquetaCorta).join(", "),
        nivel: pico.maxGust >= 30 ? "peligro" : "precaucion",
        titulo: `💨 Viento fresco con ráfagas fuertes (pico ${pico.maxGust} kt el ${pico.etiquetaCorta})`,
        explicacion: `Viento máximo de ${pico.maxKt} kt (Beaufort F${pico.bf.f} · ${pico.bf.nombre}) con ráfagas de ${pico.maxGust} kt del ${pico.cardinalDom}. Prever rizos anticipados, arnés/línea de vida y margen bajo quilla.`,
        teoriaSubId: "masas-frentes-escalas",
        teoriaLabel: "Repasar Beaufort y Douglas"
      });
    }

    // 7. Divergencia relevante entre los 5 modelos (solo cuando un modelo supera >=15 kt y discrepan >=7.5 kt)
    const diasDiverg = dias.slice(0, 7).filter((d) => d.tieneDiverg);
    if (diasDiverg.length) {
      const d0 = diasDiverg[0];
      const ptDiv = d0.items.find((x) => x.acuerdo === "divergencia") || d0.items[0];
      const maxSp = Math.max(...diasDiverg.map((d) => d.maxSpread));
      fenomenos.push({
        msInicio: ptDiv?.ms || d0.items[0]?.ms || Date.now(),
        etiquetaTiempo: diasDiverg.slice(0, 3).map((d) => d.etiquetaCorta).join(", "),
        nivel: "precaucion",
        titulo: `⚖️ Divergencia entre modelos (${diasDiverg.slice(0, 3).map((d) => d.etiquetaCorta).join(", ")})`,
        explicacion: `ECMWF, GFS, ICON, GEM y MET.no difieren en hasta ${maxSp} kt (o en el horario del cambio de viento) en esas jornadas. Revisá «Comparar 5 Modelos» o activá el modo «Conservador» para evaluar el peor escenario.`,
        teoriaSubId: "presion-tendencia-barometrica",
        teoriaLabel: "Repasar Tendencia Barométrica"
      });
    }

    // Ordenar TODOS los fenómenos estrictamente por orden cronológico (primero lo más próximo)
    fenomenos.sort((a, b) => (a.msInicio || 0) - (b.msInicio || 0));

    if (!fenomenos.length) {
      fenomenos.push({
        msInicio: Date.now(),
        etiquetaTiempo: "Próximos días",
        nivel: "info",
        titulo: "🧭 Circulación sinóptica moderada sin eventos severos destacados",
        explicacion: "Sin frentes fuertes, Sudestadas ni tormentas generalizadas en los próximos días. Confirmá los borneos diarios y las estaciones en vivo antes de zarpar.",
        teoriaSubId: "presion-tendencia-barometrica",
        teoriaLabel: "Repasar Presión y Tendencia"
      });
    }

    return { tramos, fenomenos };
  }

  // ============================================================================
  // Render de Bloques Especializados
  // ============================================================================
  function obtenerTodasEstacionesOrdenadas(zona) {
    if (!state.liveData) return [];
    const metar = (state.liveData.estacionesMetar || []).filter((e) => e.disponible);
    const ina = (state.liveData.estacionesIna || []).filter((e) => e.disponible);
    // Si estamos en el RdP, poner primero las estaciones del RdP (Pilote Norden, Aeroparque, San Fernando, Oyarvide, Colonia...)
    const todas = zona.esRioPlata ? [...ina, ...metar] : [...metar, ...ina];
    return todas.sort((a, b) => a.distKm - b.distKm);
  }

  function renderBloqueEstacionesEnVivo(zona) {
    if (state.liveCargando && !state.liveData) {
      return `
        <div class="meteo15-card meteo15-live-card">
          <div class="meteo15-card-head">
            <div>
              <h4>📡 Estaciones Meteorológicas y Mareógrafos en Vivo (Últimas 24 h)</h4>
              <p class="meteo15-card-sub">Consultando METAR oficiales (NOAA) y mareógrafos del Río de la Plata (INA / Pilote Norden)...</p>
            </div>
          </div>
        </div>`;
    }

    if (state.liveError && !state.liveData) {
      return `
        <div class="meteo15-card meteo15-live-card">
          <div class="meteo15-card-head">
            <div>
              <h4>📡 Estaciones en Vivo (24 h)</h4>
              <p class="meteo15-card-sub">No se pudieron cargar las estaciones en vivo (${esc(state.liveError)}).</p>
            </div>
            <button id="m15-live-retry" type="button" class="meteo15-pill">Reintentar estaciones</button>
          </div>
        </div>`;
    }

    const estaciones = obtenerTodasEstacionesOrdenadas(zona);
    if (!estaciones.length) return "";

    // Estación seleccionada por defecto: Pilote Norden o la más cercana con datos
    let activa = estaciones.find((e) => e.id === state.estacionActivaId);
    if (!activa) {
      // Preferir el METAR más cercano para viento/calibración, o Pilote Norden si está en RdP
      const metarCercano = estaciones.find((e) => e.tipo === "metar");
      activa = metarCercano || estaciones[0];
      state.estacionActivaId = activa.id;
    }

    const metarList = (state.liveData?.estacionesMetar || []).filter((e) => e.disponible);
    const inaList = (state.liveData?.estacionesIna || []).filter((e) => e.disponible);
    const metarMasCercana = metarList[0] || null;
    const calibracion =
      metarMasCercana && state.datos?.puntosPasados?.length
        ? C.calibrarModelosContraEstacion(metarMasCercana, state.datos.puntosPasados)
        : null;

    // Resumen de estaciones con nombres reales (METAR + INA)
    const chipsMetar = metarList
      .map(
        (e) =>
          `<button type="button" class="meteo15-st-chip ${e.id === activa.id ? "is-active" : ""}" data-m15-station="${esc(e.id)}" title="${esc(e.nombre)} (${e.id}) · a ${e.distKm} km">
            <span class="st-dot st-dot-wind"></span>
            <span>${esc(e.nombre)}</span>
            <strong>${e.actual?.kt !== null ? `${Math.round(e.actual.kt)}kt ${C.cardinal(e.actual.dir)}` : "—"}</strong>
          </button>`
      )
      .join("");

    const chipsIna = inaList
      .map((e) => {
        const arrow = e.actual?.tendencia === "creciente" ? "▲" : e.actual?.tendencia === "bajante" ? "▼" : "●";
        return `<button type="button" class="meteo15-st-chip ${e.id === activa.id ? "is-active" : ""}" data-m15-station="${esc(e.id)}" title="${esc(e.nombre)} (INA) · a ${e.distKm} km">
            <span class="st-dot st-dot-tide"></span>
            <span>${esc(e.nombre)}</span>
            <strong>${e.actual?.altura_m !== null ? `${e.actual.altura_m.toFixed(2)}m ${arrow}` : "—"}</strong>
          </button>`;
      })
      .join("");

    let detalleHtml = "";
    if (activa.tipo === "metar" && activa.actual) {
      const a = activa.actual;
      const bf = C.beaufort(a.kt ?? 0);
      const dp = activa.dp3h;
      const dpTxt =
        dp === null
          ? "—"
          : dp <= -2.5
            ? `${dp} hPa/3h (↘ caída rápida · frente)`
            : dp <= -1.2
              ? `${dp} hPa/3h (↘ en baja)`
              : dp >= 1.5
                ? `+${dp} hPa/3h (↗ en alza)`
                : `${dp >= 0 ? "+" : ""}${dp} hPa/3h (estable)`;
      const dpCls = dp !== null && dp <= -2 ? "is-warn" : "";

      detalleHtml = `
        <div class="meteo15-live-kpis">
          <div class="meteo15-live-kpi">
            <span class="kpi-lbl">Viento real</span>
            <strong class="kpi-val">${a.kt !== null ? `${a.kt} kt` : "—"} ${a.gusts ? `<small>(R ${a.gusts})</small>` : ""}</strong>
            <span class="kpi-sub">${a.vrb ? "Variable" : `${C.cardinal(a.dir)} (${a.dir ?? "—"}°)`} · F${bf.f} ${esc(bf.nombre)}</span>
          </div>
          <div class="meteo15-live-kpi ${dpCls}">
            <span class="kpi-lbl">Presión QNH</span>
            <strong class="kpi-val">${a.pressure !== null ? `${a.pressure} hPa` : "—"}</strong>
            <span class="kpi-sub">${esc(dpTxt)}</span>
          </div>
          <div class="meteo15-live-kpi">
            <span class="kpi-lbl">Temp / Rocío</span>
            <strong class="kpi-val">${a.temp !== null ? `${a.temp}°C` : "—"}</strong>
            <span class="kpi-sub">Pto. rocío: ${a.dewp !== null ? `${a.dewp}°C` : "—"}${a.wx ? ` · ${esc(a.wx)}` : ""}</span>
          </div>
          <div class="meteo15-live-kpi">
            <span class="kpi-lbl">Actualización (${esc(activa.id)})</span>
            <strong class="kpi-val">${formatHoraCorta(a.ms)} hs</strong>
            <span class="kpi-sub">${formatHaceMin(a.ms)} · a ${activa.distKm} km${a.visib ? ` · Vis. ${esc(a.visib)}` : ""}</span>
          </div>
        </div>
        <div class="meteo15-meteograma-wrap" style="margin-top:0.65rem;">
          ${renderGraficoMetar24hSVG(activa)}
        </div>
        ${
          activa.taf
            ? `<details class="meteo15-taf-box"><summary>Ver parte aeronáutico oficial (METAR / TAF crudo de ${esc(activa.nombre)})</summary>
                <p><strong>METAR:</strong> <code>${esc(a.rawOb || "")}</code></p>
                <p><strong>TAF:</strong> <code>${esc(activa.taf)}</code></p>
              </details>`
            : ""
        }`;
    } else if (activa.tipo === "ina" && activa.actual) {
      const a = activa.actual;
      const desv = activa.desvioMeteo_m;
      const desvTxt =
        desv === null
          ? "—"
          : desv >= 0.45
            ? `+${desv.toFixed(2)} m (Crecida / Sudestada)`
            : desv <= -0.35
              ? `${desv.toFixed(2)} m (Bajante · ojo calado)`
              : `${desv >= 0 ? "+" : ""}${desv.toFixed(2)} m (Normal)`;
      const desvCls = desv !== null && (desv >= 0.6 || desv <= -0.4) ? "is-warn" : "";
      const tendTxt =
        a.tendencia === "creciente"
          ? `▲ Creciendo (+${(a.delta1h ?? 0).toFixed(2)} m/h)`
          : a.tendencia === "bajante"
            ? `▼ Bajando (${(a.delta1h ?? 0).toFixed(2)} m/h)`
            : "● Estoa / estable";

      detalleHtml = `
        <div class="meteo15-live-kpis">
          <div class="meteo15-live-kpi">
            <span class="kpi-lbl">Altura real del río</span>
            <strong class="kpi-val">${a.altura_m.toFixed(2)} m</strong>
            <span class="kpi-sub">${esc(tendTxt)}</span>
          </div>
          <div class="meteo15-live-kpi">
            <span class="kpi-lbl">Marea astronómica est.</span>
            <strong class="kpi-val">${activa.mareaAstro_m !== null ? `${activa.mareaAstro_m.toFixed(2)} m` : "—"}</strong>
            <span class="kpi-sub">Referencia armónica SHN</span>
          </div>
          <div class="meteo15-live-kpi ${desvCls}">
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
        <div class="meteo15-meteograma-wrap" style="margin-top:0.65rem;">
          ${renderGraficoIna24hSVG(activa)}
        </div>`;
    }

    // Calibración en vivo de los 5 modelos contra la estación METAR más cercana
    const calibHtml = calibracion
      ? `
        <div class="meteo15-calib-strip">
          <div class="meteo15-calib-head">
            <strong>🎯 Calibración en vivo (últimas 12 h vs. ${esc(calibracion.estacionNombre)}):</strong>
            <span>Modelo más preciso hoy: <strong style="color:${calibracion.mejorModelo.color};">${esc(calibracion.mejorModelo.nombre)}</strong> (±${calibracion.mejorModelo.maeKt} kt${calibracion.mejorModelo.maeDir !== null ? `, ±${calibracion.mejorModelo.maeDir}°` : ""})</span>
          </div>
          <div class="meteo15-calib-list">
            ${calibracion.ranking
              .map(
                (r, idx) => `
                <button type="button" class="meteo15-calib-pill ${idx === 0 ? "is-winner" : ""} ${state.modeloModo === r.id ? "is-selected" : ""}" data-m15-model="${esc(r.id)}" title="Error medio: ±${r.maeKt} kt · Sesgo: ${r.biasKt >= 0 ? "+" : ""}${r.biasKt} kt (${r.muestras} lecturas). Clic para ver solo este modelo.">
                  <span>${idx === 0 ? "🏆 " : ""}${esc(r.corto)}</span>
                  <strong>±${r.maeKt} kt</strong>
                  <small>${r.biasKt >= 0.8 ? "sobrestima" : r.biasKt <= -0.8 ? "subestima" : "calibrado"}</small>
                </button>`
              )
              .join("")}
          </div>
        </div>`
      : "";

    return `
      <div class="meteo15-card meteo15-live-card">
        <div class="meteo15-card-head">
          <div>
            <h4>📡 Estaciones en Vivo y Evolución 24 h · ${esc(activa.nombre)}</h4>
            <p class="meteo15-card-sub">Tocá cualquier estación para ver sus condiciones actuales y la curva de las últimas 24 horas</p>
          </div>
          <button id="m15-live-refresh" type="button" class="meteo15-pill">Actualizar en vivo</button>
        </div>

        ${
          chipsIna
            ? `<div class="meteo15-st-group"><span class="meteo15-st-label">Altura del Río de la Plata (INA):</span><div class="meteo15-st-bar">${chipsIna}</div></div>`
            : ""
        }
        ${
          chipsMetar
            ? `<div class="meteo15-st-group"><span class="meteo15-st-label">Viento y Presión en Vivo (METAR):</span><div class="meteo15-st-bar">${chipsMetar}</div></div>`
            : ""
        }

        ${detalleHtml}
        ${calibHtml}
      </div>`;
  }

  function renderTablaComparador5Modelos(puntosRaw) {
    const { diasHeader, cols } = construirColumnasTabla(puntosRaw, state.resolucion === "diario" ? "6h" : state.resolucion);
    // Limitar comparador a 7 días (donde conviven la mayoría de los 5 modelos)
    const colsCmp = cols.slice(0, state.resolucion === "3h" ? 56 : 28);
    if (!colsCmp.length) return "";

    const thHoras = colsCmp
      .map((c) => `<th class="wg-hour-head ${c.esDia ? "" : "is-night-col"}">${esc(c.diaLbl.split(" ")[0])}<br>${esc(c.horaLbl)}</th>`)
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
      <p class="meteo15-card-sub" style="margin-bottom:0.65rem;">
        Comparación directa hora por hora (<strong>viento / racha en kt</strong> + dirección) entre los 5 modelos independientes. Las celdas rojas abajo marcan divergencia fuerte.
      </p>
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

  function renderPanelMejoresVentanas(puntosRaw, zona) {
    const lim = state.limites;
    const ventanas = C.encontrarMejoresVentanas(puntosRaw, lim, zona.lat, zona.lon, state.modeloModo);

    return `
      <div class="meteo15-win-controls">
        <label>Viento máx (kt) <input type="number" id="m15-lim-maxkt" min="6" max="40" value="${lim.maxKt}"></label>
        <label>Viento mín (kt) <input type="number" id="m15-lim-minkt" min="0" max="20" value="${lim.minKt}"></label>
        <label>Rachas máx (kt) <input type="number" id="m15-lim-maxgust" min="10" max="50" value="${lim.maxGust}"></label>
        <label>Ola máx (m) <input type="number" id="m15-lim-maxola" min="0.2" max="4" step="0.1" value="${lim.maxOla}"></label>
        <label>Duración mín (h) <input type="number" id="m15-lim-minh" min="2" max="12" value="${lim.minHoras}"></label>
        <label class="meteo15-check-lbl"><input type="checkbox" id="m15-lim-dia" ${lim.soloDia ? "checked" : ""}> Solo luz diurna</label>
        <label class="meteo15-check-lbl"><input type="checkbox" id="m15-lim-lluvia" ${lim.sinLluvia ? "checked" : ""}> Sin lluvia</label>
      </div>
      ${
        ventanas.length
          ? `<div class="meteo15-win-grid">
              ${ventanas
                .map(
                  (v, idx) => `
                  <article class="meteo15-win-card ${idx === 0 ? "is-top-win" : ""}">
                    <div class="meteo15-win-top">
                      <div>
                        ${idx === 0 ? `<span class="win-top-badge">⭐ Mejor ventana</span>` : ""}
                        <strong>${esc(v.diaLabel)} · ${esc(v.horaIni)} a ${esc(v.horaFin)}</strong>
                      </div>
                      <span class="win-score-pill">${v.score}/100</span>
                    </div>
                    <div class="meteo15-win-meta">
                      <span>⏱ ${v.duracionH} h continuas</span>
                      <span>💨 ${v.avgKt} kt prom. (máx ${v.maxKt} / R${v.maxGust}) · ${esc(v.cardinalDom)}</span>
                      <span>🌊 Ola máx ${v.maxOla} m</span>
                      <span>⚖️ Acuerdo modelos: <strong>${esc(v.acuerdoLabel)} (${v.avgAcuerdo}%)</strong></span>
                    </div>
                    ${!v.cumpleMinViento ? `<p class="win-calm-note">Ventana muy calma (viento promedio por debajo de ${lim.minKt} kt · probable uso de motor).</p>` : ""}
                  </article>`
                )
                .join("")}
            </div>`
          : `<div class="meteo15-live-empty">No encontramos ventanas en los próximos 7 días que cumplan todos esos límites. Probá flexibilizar el viento máximo o las ráfagas.</div>`
      }`;
  }

  // ============================================================================
  // Exportación Briefing PDF HD (actualizado con Multi-Modelo y En Vivo)
  // ============================================================================
  function exportarBriefingPDF() {
    if (!state.datos?.puntos?.length) return;
    const zona = obtenerZonaActual();
    const dias = agruparPorDias(state.datos.puntos);
    const { tramos, fenomenos } = generarAnalisisCompleto(state.datos.puntos, dias, zona);
    const meteogramaSvg = renderMeteograma15SVG(state.datos.puntos);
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
    <h3>Resumen Diario (Escala Beaufort, Acuerdo entre Modelos y Presión)</h3>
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
    ${fenomenos.map((f) => `<div class="ph p-${safeSlug(f.nivel, "info")}"><strong>${esc(f.titulo)}</strong><p style="margin:3px 0 0;">${esc(f.explicacion)}</p></div>`).join("")}
    <p style="margin-top:12px;font-size:9px;color:#4b6273;">Aviso náutico: Briefing de apoyo a la planificación. Confirmar siempre los avisos oficiales del SMN, Prefectura Naval Argentina y Tabla de Mareas SHN antes de zarpar.</p>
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
    try {
      win.opener = null;
    } catch {
      // ignore
    }
  }

  // ============================================================================
  // Render Principal
  // ============================================================================
  function render() {
    if (!state.container) return;
    const zona = obtenerZonaActual();
    const zonas = obtenerZonasDisponibles();
    const zonaPerfil = window.HorizonteAuth?.getNavZone?.();
    const esPredeterminada = zonaPerfil && zonaPerfil.id === zona.id;
    const solHoy = C.calcularSolDia(zona.lat, zona.lon, new Date());
    const wgSpot = C.obtenerWindguruSpot(zona);

    const windyUrl =
      `https://embed.windy.com/embed.html?type=map&location=coordinates&metricRain=mm&metricTemp=%C2%B0C&metricWind=kt` +
      `&zoom=${zona.zoom || 9}&overlay=${encodeURIComponent(state.overlay)}&product=ecmwf&level=surface` +
      `&lat=${zona.lat.toFixed(3)}&lon=${zona.lon.toFixed(3)}&pressure=true&detailLat=${zona.lat.toFixed(3)}&detailLon=${zona.lon.toFixed(3)}&marker=true`;

    const windguruUrl = C.construirUrlWindguruIframe(wgSpot.spotId, "es");

    // Banner de alertas SMN (si hay alguna)
    const alertasSmn = state.liveData?.alertasSmn || [];
    const smnBannerHtml = alertasSmn.length
      ? `<div class="meteo15-smn-banner">
          <strong>⚠️ Alertas oficiales SMN vigentes (${alertasSmn.length}):</strong>
          ${alertasSmn.slice(0, 3).map((a) => `<span>${esc(a.titulo)}</span>`).join(" · ")}
          <a href="https://www.smn.gob.ar/alertas" target="_blank" rel="noopener noreferrer">Ver detalle en SMN &rarr;</a>
        </div>`
      : "";

    let contenidoDatosHtml = "";
    if (state.cargando) {
      contenidoDatosHtml = `<div class="meteo15-card"><p style="text-align:center;padding:1.6rem;color:var(--text-muted);font-weight:600;">Consultando y cruzando 5 modelos (ECMWF, GFS, ICON, GEM y MET Norway) para ${esc(zona.nombre)}...</p></div>`;
    } else if (state.error) {
      contenidoDatosHtml = `<div class="meteo15-card"><div class="auth-error" style="margin:0;">${esc(state.error)}</div><div style="margin-top:0.8rem;"><button id="m15-reintentar" type="button" class="btn btn-primary">Reintentar conexión</button></div></div>`;
    } else if (state.datos?.puntos?.length) {
      const dias = agruparPorDias(state.datos.puntos);
      const { diasHeader, cols } = construirColumnasTabla(state.datos.puntos, state.resolucion);
      const { tramos, fenomenos } = generarAnalisisCompleto(state.datos.puntos, dias, zona);
      const meteogramaSvg = renderMeteograma15SVG(state.datos.puntos);

      let cuerpoTablaHtml = "";
      if (state.tabTabla === "comparar") {
        cuerpoTablaHtml = renderTablaComparador5Modelos(state.datos.puntos);
      } else if (state.tabTabla === "ventanas") {
        cuerpoTablaHtml = renderPanelMejoresVentanas(state.datos.puntos, zona);
      } else {
        const thDias = diasHeader
          .map(
            (dh) =>
              `<th colspan="${Math.max(1, Math.round(Number(dh.colspan) || 1))}" class="wg-day-head conf-${safeSlug(dh.confianza, "media")}-col">${esc(dh.etiqueta)}</th>`
          )
          .join("");
        const thHoras = cols
          .map((c) => `<th class="wg-hour-head ${c.esDia ? "" : "is-night-col"}" title="${c.esDia ? "Horario diurno" : "Horario nocturno"}">${esc(c.horaLbl)}${c.esDia ? "" : " 🌙"}</th>`)
          .join("");
        const tdKt = cols
          .map((c) => {
            const rango =
              state.modeloModo === "consenso" && c.modelosCount > 1 && c.ktSpread >= 2
                ? `<br><small class="wg-range">${Math.round(c.ktMin)}–${Math.round(c.ktMax)}</small>`
                : "";
            return `<td class="${c.esDia ? "" : "is-night-cell"}" style="background:${C.colorVientoKt(c.kt)};font-weight:800;color:#0a2030;" title="Consenso: ${c.kt} kt (Rango ${c.ktMin}–${c.ktMax} kt en ${c.modelosCount} modelos)">${Math.round(Number(c.kt) || 0)}${rango}</td>`;
          })
          .join("");
        const tdGust = cols
          .map((c) => `<td class="${c.esDia ? "" : "is-night-cell"}" style="background:${C.colorVientoKt(c.gusts)};color:#12283a;">${Math.round(Number(c.gusts) || 0)}</td>`)
          .join("");
        const tdDir = cols
          .map((c) => {
            const rot = Math.round(C.normAng(c.dir));
            const card = esc(c.cardinal);
            return `<td class="${c.esDia ? "" : "is-night-cell"}" title="Viento del ${card} (${rot}°) · dispersión angular ${c.dirSpread || 0}°"><div style="display:flex;flex-direction:column;align-items:center;gap:1px;"><svg width="13" height="13" viewBox="0 0 24 24" style="transform:rotate(${rot}deg)"><line x1="12" y1="3" x2="12" y2="20" stroke="#0a2030" stroke-width="2.6" stroke-linecap="round"/><polyline points="7 15 12 20 17 15" fill="none" stroke="#0a2030" stroke-width="2.6"/></svg><span style="font-size:0.66rem;font-weight:700;color:#4b6273;">${card}</span></div></td>`;
          })
          .join("");
        const tdAcuerdo = cols
          .map((c) => {
            const mapLbl = { alto: "✓ Alto", medio: "~ Med", divergencia: "⚠ Div", unico: "1 mod" };
            const cls = `ac-${safeSlug(c.acuerdo, "medio")}`;
            return `<td class="wg-acuerdo-cell ${cls}" title="${c.modelosCount} modelos · rango ${c.ktMin}–${c.ktMax} kt · Δdir ${c.dirSpread || 0}° · acuerdo ${c.acuerdoScore}%"><span>${mapLbl[c.acuerdo] || "—"}</span></td>`;
          })
          .join("");
        const tdOlas = cols
          .map((c) => {
            const olaM = Number(c.olaM) || 0;
            const olaPer = Number(c.olaPer);
            const perHtml = Number.isFinite(olaPer) && olaPer > 0 ? `<br><small style="color:#4b6273;">${Math.round(olaPer)}s</small>` : "";
            return `<td class="${c.esDia ? "" : "is-night-cell"}" title="${c.olaEsModelo ? "Modelo Marine API" : "Estimación por viento/fetch"}">${olaM.toFixed(1)}${perHtml}</td>`;
          })
          .join("");
        const tdCloudH = cols.map((c) => { const v = Math.round(Number(c.cloudH) || 0); return `<td style="background:${C.colorNubePct(v)};">${v}</td>`; }).join("");
        const tdCloudM = cols.map((c) => { const v = Math.round(Number(c.cloudM) || 0); return `<td style="background:${C.colorNubePct(v)};">${v}</td>`; }).join("");
        const tdCloudL = cols.map((c) => { const v = Math.round(Number(c.cloudL) || 0); return `<td style="background:${C.colorNubePct(v)};">${v}</td>`; }).join("");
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

        cuerpoTablaHtml = `
          <div class="meteo15-confidence-legend">
            <span class="conf-badge conf-alta">● Días 1–3: Alta precisión</span>
            <span class="conf-badge conf-media">● Días 4–7: Tendencia confiable</span>
            <span class="conf-badge conf-tendencia">● Días 8–15: Tendencia orientativa</span>
            <span class="conf-badge conf-sol">☀️ Sol hoy: ${esc(solHoy.amanecerStr)} – ${esc(solHoy.atardecerStr)} hs</span>
          </div>

          <div class="meteo15-wg-scroll">
            <table class="meteo15-wg-table">
              <thead>
                <tr>
                  <th class="wg-sticky-col" rowspan="2">Variable (? clic)</th>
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
                <tr><th class="wg-sticky-col" data-m15-hint="nubesA">Nubes Altas (%)</th>${tdCloudH}</tr>
                <tr><th class="wg-sticky-col" data-m15-hint="nubesM">Nubes Medias (%)</th>${tdCloudM}</tr>
                <tr><th class="wg-sticky-col" data-m15-hint="nubesB">Nubes Bajas (%)</th>${tdCloudL}</tr>
                <tr><th class="wg-sticky-col" data-m15-hint="lluvia">Lluvia / Cielo</th>${tdLluvia}</tr>
                <tr><th class="wg-sticky-col" data-m15-hint="presion">Presión (hPa)</th>${tdPres}</tr>
                <tr><th class="wg-sticky-col" data-m15-hint="temp">Temp (°C)</th>${tdTemp}</tr>
              </tbody>
            </table>
          </div>

          <div id="m15-hint-box" class="wg-row-hint-box">
            <strong>Lectura rápida:</strong> ${esc(HINTS_FILAS[state.hintActivo] || HINTS_FILAS.viento)}
          </div>

          <div class="meteo15-meteograma-wrap">
            ${meteogramaSvg}
          </div>`;
      }

      contenidoDatosHtml = `
        <!-- Bloque 3: Pronóstico Multi-Modelo + Comparador + Mejor Ventana -->
        <div class="meteo15-card">
          <div class="meteo15-card-head">
            <div>
              <h4>Pronóstico Multi-Modelo (Cross-Check 5 Fuentes)</h4>
              <p class="meteo15-card-sub">Fuente: ${esc(state.datos.proveedor)} · Modo activo: <strong>${esc((C.MODOS_CALCULO.find((m) => m.id === state.modeloModo) || C.MODOS_CALCULO[0]).label)}</strong></p>
            </div>
            <div class="meteo15-overlay-bar" role="tablist" aria-label="Vistas de pronóstico">
              <button type="button" class="meteo15-pill ${state.tabTabla === "consenso" ? "is-active" : ""}" data-m15-tab="consenso">Tabla Multi-Modelo</button>
              <button type="button" class="meteo15-pill ${state.tabTabla === "comparar" ? "is-active" : ""}" data-m15-tab="comparar">Comparar 5 Modelos</button>
              <button type="button" class="meteo15-pill ${state.tabTabla === "ventanas" ? "is-active" : ""}" data-m15-tab="ventanas">⭐ Mejor Ventana (Go/No-Go)</button>
            </div>
          </div>

          ${
            state.tabTabla !== "ventanas"
              ? `<div class="meteo15-subbar">
                  <div class="meteo15-overlay-bar" role="group" aria-label="Resolución">
                    <button type="button" class="meteo15-pill ${state.resolucion === "3h" ? "is-active" : ""}" data-m15-res="3h">Detalle 3h (7 días)</button>
                    <button type="button" class="meteo15-pill ${state.resolucion === "6h" ? "is-active" : ""}" data-m15-res="6h">Completo 6h (15 días)</button>
                    ${state.tabTabla === "consenso" ? `<button type="button" class="meteo15-pill ${state.resolucion === "diario" ? "is-active" : ""}" data-m15-res="diario">Resumen Diario (15d)</button>` : ""}
                  </div>
                </div>`
              : ""
          }

          ${cuerpoTablaHtml}
        </div>

        <!-- Bloque 4: Análisis Sinóptico y Didáctico -->
        <div class="meteo15-card">
          <div class="meteo15-card-head">
            <div>
              <h4>Análisis sinóptico, alertas y ventanas diarias</h4>
              <p class="meteo15-card-sub">Lectura práctica del cruce multi-modelo para ${esc(zona.nombre)}</p>
            </div>
            <button id="m15-btn-export-briefing" type="button" class="btn-export-pdf">
              Exportar Briefing (PDF HD)
            </button>
          </div>

          <div class="meteo15-tramos-grid">
            ${tramos
              .map(
                (t) => `
                <article class="meteo15-tramo-card">
                  <h5>${esc(t.titulo)}</h5>
                  <p style="font-size:0.75rem;color:var(--teal-700);font-weight:700;margin-bottom:0.35rem;">${esc(t.fechas)}</p>
                  <p>${esc(t.texto)}</p>
                </article>`
              )
              .join("")}
          </div>

          <h5 style="font-size:0.94rem;color:var(--deep-lake);margin-bottom:0.55rem;">Fenómenos detectados y cómo identificarlos arriba (en orden cronológico)</h5>
          <div class="meteo15-phenom-list">
            ${fenomenos
              .map(
                (f) => `
                <div class="meteo15-phenom-card lvl-${safeSlug(f.nivel, "info")}">
                  <div class="meteo15-phenom-top">
                    <div class="meteo15-phenom-head-left">
                      ${f.etiquetaTiempo ? `<span class="meteo15-phenom-time">📅 ${esc(f.etiquetaTiempo)}</span>` : ""}
                      <strong>${esc(f.titulo)}</strong>
                    </div>
                    ${
                      f.teoriaSubId
                        ? `<button type="button" class="meteo15-teoria-link" data-m15-teoria="${esc(f.teoriaSubId)}">${esc(f.teoriaLabel)} &rarr;</button>`
                        : ""
                    }
                  </div>
                  <p>${esc(f.explicacion)}</p>
                </div>`
              )
              .join("")}
          </div>

          <h5 style="font-size:0.94rem;color:var(--deep-lake);margin-bottom:0.55rem;">Semáforo orientativo de ventanas diarias</h5>
          <div class="meteo15-ventanas-grid">
            ${dias
              .map(
                (d) => `
                <div class="meteo15-ventana-dia sem-${safeSlug(d.semaforo, "amarillo")}">
                  <div style="display:flex;justify-content:space-between;font-weight:800;color:var(--deep-lake);">
                    <span>${esc(d.etiquetaCorta)}</span>
                    <span>${C.wmoInfo(d.maxWmo).ic}</span>
                  </div>
                  <div style="font-weight:700;color:#0c444a;">${Number(d.maxKt) || 0} kt · ${esc(d.cardinalDom)}</div>
                  <div style="color:var(--text-muted);">Rachas ${Number(d.maxGust) || 0} kt · F${Number(d.bf?.f) || 0}</div>
                  <div style="color:var(--text-muted);">${d.tieneDiverg ? "⚠ Diverg." : `Acuerdo ${d.avgAcuerdo}%`} · ${Number(d.minPres) || 0} hPa</div>
                </div>`
              )
              .join("")}
          </div>

          <div class="meteo15-disclaimer">
            <strong>Criterio marinero y aviso oficial:</strong> El cross-check multi-modelo y las estaciones en vivo mejoran enormemente la confiabilidad, pero no reemplazan los partes oficiales del <strong>SMN</strong>, los avisos de <strong>Prefectura Naval Argentina</strong> ni las tablas del <strong>SHN</strong> antes de zarpar.
          </div>
        </div>
      `;
    }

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

    state.container.innerHTML = `
      <div class="meteo15-shell">
        <div class="meteo15-toolbar">
          <div class="meteo15-zone-controls">
            <label for="m15-zone-select" style="font-size:0.82rem;font-weight:800;color:var(--deep-lake);">Zona:</label>
            <select id="m15-zone-select" class="meteo15-zone-select">
              ${zonas.map((z) => `<option value="${esc(z.id)}" ${z.id === zona.id ? "selected" : ""}>${esc(z.nombre)}${z.personalizada ? " ★" : ""}</option>`).join("")}
            </select>

            <div class="meteo15-search-wrap">
              <input
                id="m15-search-input"
                type="search"
                class="meteo15-search-input"
                placeholder="Buscar puerto, ciudad o lat, lon..."
                value="${esc(state.busquedaTexto)}"
                autocomplete="off"
              />
              ${searchResHtml}
            </div>

            ${
              !esPredeterminada && !zona.personalizada
                ? `<button id="m15-set-default" type="button" class="meteo15-pill">Fijar predeterminada</button>`
                : esPredeterminada
                  ? `<span class="conf-badge conf-alta">✓ Zona del perfil</span>`
                  : `<button id="m15-del-custom" type="button" class="meteo15-pill" title="Quitar de guardadas">Quitar guardada</button>`
            }
          </div>

          <div class="meteo15-zone-controls">
            <label for="m15-model-select" style="font-size:0.8rem;font-weight:700;color:var(--text-muted);">Cálculo:</label>
            <select id="m15-model-select" class="meteo15-zone-select" style="font-size:0.82rem;">
              ${C.MODOS_CALCULO.map((m) => `<option value="${esc(m.id)}" ${m.id === state.modeloModo ? "selected" : ""}>${esc(m.label)}</option>`).join("")}
            </select>
            <button id="m15-refresh" type="button" class="btn btn-outline" style="padding:0.38rem 0.78rem;font-size:0.8rem;">Actualizar todo</button>
          </div>
        </div>

        <div class="meteo15-official-bar">
          <span class="meteo15-official-lbl">Fuentes oficiales (1 clic):</span>
          ${C.LINKS_OFICIALES.map(
            (l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" class="meteo15-official-link" title="${esc(l.title)}">${esc(l.label)} ↗</a>`
          ).join("")}
        </div>

        ${smnBannerHtml}

        <!-- Bloque 1: Estaciones En Vivo (24 h) + Altura del Río + Calibración -->
        ${renderBloqueEstacionesEnVivo(zona)}

        <!-- Bloque 2: Mapa Windy / Pestaña opcional Windguru Oficial -->
        <div class="meteo15-card">
          <div class="meteo15-card-head">
            <div>
              <h4>${state.tabVisual === "windguru" ? `Tabla Oficial Windguru · ${esc(wgSpot.nombre)}` : `Mapa meteorológico interactivo (Windy · ECMWF + Isobaras)`}</h4>
              <p class="meteo15-card-sub">
                ${
                  state.tabVisual === "windguru"
                    ? `Widget oficial de Windguru (Spot #${wgSpot.spotId}${wgSpot.exacto ? "" : ` · spot más cercano a ${wgSpot.distKm} km`}). <a href="https://www.windguru.cz/${wgSpot.spotId}" target="_blank" rel="noopener noreferrer" style="color:var(--teal-700);font-weight:700;">Abrir completo en Windguru ↗</a>`
                    : `Activá capas para ver circulación bárica, frentes y olas sobre ${esc(zona.nombreCorto || zona.nombre)}`
                }
              </p>
            </div>
            <div class="meteo15-overlay-bar" role="tablist" aria-label="Visualizador externo">
              <button type="button" class="meteo15-pill ${state.tabVisual === "windy" ? "is-active" : ""}" data-m15-visual="windy">🗺️ Mapa Windy</button>
              <button type="button" class="meteo15-pill ${state.tabVisual === "windguru" ? "is-active" : ""}" data-m15-visual="windguru">📊 Tabla Oficial Windguru</button>
            </div>
          </div>

          ${
            state.tabVisual === "windy"
              ? `
                <div class="meteo15-overlay-bar" role="group" aria-label="Capas del mapa Windy" style="margin-bottom:0.65rem;">
                  ${OVERLAYS_WINDY.map(
                    (ov) =>
                      `<button type="button" class="meteo15-pill ${state.overlay === ov.id ? "is-active" : ""}" data-m15-overlay="${esc(ov.id)}">${esc(ov.label)}</button>`
                  ).join("")}
                </div>
                <div class="meteo15-windy-frame-wrap">
                  <iframe
                    class="meteo15-windy-iframe"
                    src="${esc(windyUrl)}"
                    title="Mapa meteorológico Windy para ${esc(zona.nombre)}"
                    loading="lazy"
                    referrerpolicy="no-referrer-when-downgrade"
                  ></iframe>
                </div>
                <p style="margin-top:0.45rem;font-size:0.76rem;color:var(--text-muted);">
                  Tip: las líneas blancas son <strong>isobaras</strong>. En el Hemisferio Sur el viento gira horario alrededor de una Baja (B) y antihorario en una Alta (A).
                </p>`
              : `
                <div class="meteo15-windguru-frame-wrap">
                  <iframe
                    class="meteo15-windy-iframe"
                    src="${esc(windguruUrl)}"
                    title="Tabla oficial Windguru para ${esc(wgSpot.nombre)}"
                    loading="lazy"
                    referrerpolicy="no-referrer-when-downgrade"
                  ></iframe>
                </div>
                <p style="margin-top:0.45rem;font-size:0.76rem;color:var(--text-muted);">
                  Referencia visual directa de Windguru (modelo GFS público). Para ver el cruce entre ECMWF, GFS, ICON, GEM y MET Norway mirá la tabla multi-modelo de abajo.
                </p>`
          }
        </div>

        ${contenidoDatosHtml}
      </div>
    `;

    bindEvents(zona);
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
        const idx = Number(btn.dataset.m15PickGeo);
        const picked = state.busquedaResultados[idx];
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

    state.container.querySelectorAll("[data-m15-station]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.estacionActivaId = btn.dataset.m15Station || null;
        render();
      });
    });

    state.container.querySelectorAll("[data-m15-model]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = btn.dataset.m15Model;
        state.modeloModo = state.modeloModo === m ? "consenso" : m;
        render();
      });
    });

    state.container.querySelectorAll("[data-m15-visual]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tabVisual = btn.dataset.m15Visual || "windy";
        render();
      });
    });

    state.container.querySelectorAll("[data-m15-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tabTabla = btn.dataset.m15Tab || "consenso";
        render();
      });
    });

    state.container.querySelectorAll("[data-m15-overlay]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.overlay = btn.dataset.m15Overlay || "wind";
        render();
      });
    });

    state.container.querySelectorAll("[data-m15-res]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.resolucion = btn.dataset.m15Res || "6h";
        render();
      });
    });

    state.container.querySelectorAll("[data-m15-hint]").forEach((th) => {
      const activar = () => {
        const k = th.dataset.m15Hint;
        if (!k || !HINTS_FILAS[k]) return;
        state.hintActivo = k;
        const box = state.container.querySelector("#m15-hint-box");
        if (box) box.innerHTML = `<strong>Lectura rápida:</strong> ${esc(HINTS_FILAS[k])}`;
      };
      th.addEventListener("click", activar);
      th.addEventListener("mouseenter", activar);
    });

    state.container.querySelectorAll("[data-m15-teoria]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const subId = btn.dataset.m15Teoria;
        if (subId && typeof state.onAbrirTeoria === "function") {
          state.onAbrirTeoria(subId);
        }
      });
    });

    const btnBrief = state.container.querySelector("#m15-btn-export-briefing");
    if (btnBrief) btnBrief.addEventListener("click", exportarBriefingPDF);

    // Controles de Mejor Ventana Go/No-Go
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
      .then((res) => {
        state.datos = res;
      })
      .catch((err) => {
        state.datos = null;
        state.error = err.message || "Error al obtener pronóstico.";
      })
      .finally(() => {
        state.cargando = false;
        render();
      });

    const pLive = C.fetchEstacionesEnVivo(zona.lat, zona.lon, forzar)
      .then((res) => {
        state.liveData = res;
      })
      .catch((err) => {
        state.liveError = err.message || "No disponible";
      })
      .finally(() => {
        state.liveCargando = false;
        render();
      });

    await Promise.allSettled([pModels, pLive]);
  }

  function montar(containerEl, { onAbrirTeoria } = {}) {
    state.container = containerEl;
    state.onAbrirTeoria = onAbrirTeoria || null;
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
