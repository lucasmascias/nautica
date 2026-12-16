(() => {
  "use strict";

  // ============================================================================
  // Horizonte Náutico — Motor Meteorológico Unificado Multi-Modelo (Core)
  // Compartido por el Asistente Meteorológico y el Planificador de Derrotas.
  // - 5 fuentes independientes: ECMWF IFS, NOAA GFS, DWD ICON, CMC GEM + MET Norway
  // - Open-Meteo Marine API (olas) + estimación empírica RdP por fetch/sector
  // - Consenso (mediana + media vectorial), Peor Caso (conservador) e Índice de Acuerdo
  // - Buscador libre de ubicaciones (Open-Meteo Geocoding + coordenadas)
  // - Estaciones reales en vivo 24 h vía Supabase Edge Function `meteo-live` (METAR + INA + SMN)
  // - Calibración en vivo de modelos vs. estación real más cercana
  // - Cálculo solar (amanecer / atardecer) y buscador de mejores ventanas Go/No-Go
  // ============================================================================

  const CACHE_MULTI_PREFIX = "hn_meteo_multi_v3_";
  const CACHE_MULTI_TTL_MS = 20 * 60 * 1000;
  const CACHE_LIVE_KEY = "hn_meteo_live_v2";
  const CACHE_LIVE_TTL_MS = 8 * 60 * 1000;
  const CUSTOM_ZONES_KEY = "hn_meteo_custom_zones_v1";
  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;

  const MODELOS = [
    { id: "ecmwf", omKey: "ecmwf_ifs025", nombre: "ECMWF IFS", corto: "ECMWF", origen: "Europa (base Windy)", color: "#0f766e", peso: 1.35 },
    { id: "gfs", omKey: "gfs_global", nombre: "NOAA GFS", corto: "GFS", origen: "EE.UU. (base Windguru)", color: "#2563eb", peso: 0.88 },
    { id: "icon", omKey: "icon_global", nombre: "DWD ICON", corto: "ICON", origen: "Alemania (frentes/rachas)", color: "#7c3aed", peso: 1.15 },
    { id: "gem", omKey: "gem_global", nombre: "CMC GEM", corto: "GEM", origen: "Canadá (independiente)", color: "#d97706", peso: 1.0 },
    { id: "metno", omKey: null, nombre: "MET Norway", corto: "MET.no", origen: "Noruega (ECMWF directo)", color: "#be185d", peso: 0.82 }
  ];
  const MODELO_PESO = Object.fromEntries(MODELOS.map((m) => [m.id, m.peso]));

  const MODOS_CALCULO = [
    { id: "consenso", label: "Consenso (5 modelos)", corto: "Consenso", desc: "Mediana de intensidad y dirección vectorial entre ECMWF, GFS, ICON, GEM y MET.no." },
    { id: "conservador", label: "Conservador (Peor modelo)", corto: "Conservador", desc: "Toma el viento, ráfagas y ola más exigentes previstos por cualquiera de los modelos." },
    { id: "ecmwf", label: "ECMWF IFS (Windy)", corto: "ECMWF", desc: "Modelo europeo de alta precisión sinóptica." },
    { id: "gfs", label: "NOAA GFS (Windguru)", corto: "GFS", desc: "Modelo global norteamericano (hasta 15 días)." },
    { id: "icon", label: "DWD ICON", corto: "ICON", desc: "Modelo alemán, muy sensible a frentes y ráfagas." },
    { id: "gem", label: "CMC GEM", corto: "GEM", desc: "Modelo canadiense independiente." },
    { id: "metno", label: "MET Norway", corto: "MET.no", desc: "Feed directo del Instituto Meteorológico de Noruega." }
  ];

  // Spot IDs oficiales verificados directamente contra el catálogo de Windguru (id_user=169)
  const WINDGURU_SPOTS = [
    { zoneId: "rdp_interior", spotId: 88345, nombre: "Perú Beach · San Isidro (RdP Interior)", lat: -34.48, lon: -58.44 },
    { zoneId: "delta_parana", spotId: 88345, nombre: "Perú Beach · San Isidro / Delta", lat: -34.41, lon: -58.57 },
    { zoneId: "rdp_medio", spotId: 54053, nombre: "Colonia del Sacramento (RdP Medio)", lat: -34.55, lon: -57.82 },
    { zoneId: "rdp_exterior", spotId: 1911, nombre: "Montevideo · Playa Malvín (RdP Exterior)", lat: -34.93, lon: -56.20 },
    { zoneId: "punta_del_este", spotId: 32723, nombre: "Punta del Este (Uruguay)", lat: -34.96, lon: -54.94 },
    { zoneId: "costa_atlantica", spotId: 3640, nombre: "Mar del Plata (Costa Atlántica)", lat: -38.04, lon: -57.53 },
    { zoneId: "lagos_sur", spotId: 64141, nombre: "Bariloche · Nahuel Huapi", lat: -41.12, lon: -71.30 },
    { zoneId: "buenos_aires", spotId: 261, nombre: "Buenos Aires (Costanera)", lat: -34.58, lon: -58.38 }
  ];

  const LINKS_OFICIALES = [
    { label: "SMN Alertas SAT", url: "https://www.smn.gob.ar/alertas", title: "Sistema de Alerta Temprana del Servicio Meteorológico Nacional" },
    { label: "SMN Radar", url: "https://www.smn.gob.ar/radar", title: "Radar meteorológico en vivo del SMN" },
    { label: "SMN Sinóptica", url: "https://www.smn.gob.ar/pronostico", title: "Pronóstico oficial del SMN" },
    { label: "SHN Mareas / Avisos", url: "https://www.hidro.gov.ar/oceanografia/Tmareas/Form_Tmareas.asp", title: "Tablas de Mareas y Avisos del Servicio de Hidrografía Naval" },
    { label: "CARP Pilote Norden", url: "https://www.comisionriodelaplata.org/", title: "Comisión Administradora del Río de la Plata" }
  ];

  // Constituyentes armónicos resumidos del RdP (idénticos a mareas-2026.json) para estimar desvío meteorológico de estaciones INA
  const RDP_HARMONICS = {
    san_fernando: { lat: -34.433, lon: -58.533, nm: 0.92, c: [[0.31, 28.984104, 195], [0.07, 30.0, 240], [0.06, 28.43973, 168], [0.14, 15.041069, 105], [0.17, 13.943036, 58]] },
    buenos_aires: { lat: -34.560, lon: -58.395, nm: 0.95, c: [[0.33, 28.984104, 175], [0.08, 30.0, 218], [0.065, 28.43973, 148], [0.14, 15.041069, 92], [0.18, 13.943036, 45]] },
    martin_garcia: { lat: -34.185, lon: -58.250, nm: 0.90, c: [[0.30, 28.984104, 202], [0.07, 30.0, 248], [0.055, 28.43973, 175], [0.13, 15.041069, 110], [0.16, 13.943036, 62]] },
    colonia: { lat: -34.470, lon: -57.850, nm: 0.88, c: [[0.31, 28.984104, 162], [0.075, 30.0, 205], [0.06, 28.43973, 135], [0.135, 15.041069, 82], [0.17, 13.943036, 36]] },
    la_plata: { lat: -34.800, lon: -57.860, nm: 0.98, c: [[0.35, 28.984104, 152], [0.085, 30.0, 194], [0.07, 28.43973, 125], [0.145, 15.041069, 76], [0.185, 13.943036, 30]] },
    oyarvide: { lat: -35.100, lon: -57.130, nm: 0.94, c: [[0.33, 28.984104, 128], [0.08, 30.0, 170], [0.065, 28.43973, 100], [0.14, 15.041069, 62], [0.175, 13.943036, 18]] }
  };

  const memMultiCache = new Map();
  let memLiveCache = null;

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeSlug(str, fallback = "") {
    return String(str || fallback).replace(/[^a-z0-9_-]/gi, "");
  }

  function normAng(a) {
    let v = Number(a) % 360;
    if (!Number.isFinite(v)) return 0;
    if (v < 0) v += 360;
    return v;
  }

  function diffAng(a, b) {
    let d = normAng(a) - normAng(b);
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    return d;
  }

  function lerpAng(a0, a1, t) {
    return normAng(a0 + diffAng(a1, a0) * t);
  }

  function cardinal(deg) {
    if (deg === null || deg === undefined || !Number.isFinite(Number(deg))) return "VRB";
    const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    return dirs[Math.round(normAng(deg) / 22.5) % 16];
  }

  function beaufort(kt) {
    const v = Number(kt) || 0;
    if (v < 1) return { f: 0, nombre: "Calma" };
    if (v < 4) return { f: 1, nombre: "Ventolina" };
    if (v < 7) return { f: 2, nombre: "Flojito" };
    if (v < 11) return { f: 3, nombre: "Flojo" };
    if (v < 17) return { f: 4, nombre: "Bonancible" };
    if (v < 22) return { f: 5, nombre: "Fresquito" };
    if (v < 28) return { f: 6, nombre: "Fresco" };
    if (v < 34) return { f: 7, nombre: "Frescachón" };
    if (v < 41) return { f: 8, nombre: "Temporal" };
    return { f: 9, nombre: "Temporal fuerte" };
  }

  function colorVientoKt(kt) {
    if (kt < 6) return "#e5f4fa";
    if (kt < 12) return "#bce6f5";
    if (kt < 17) return "#b7f0cf";
    if (kt < 22) return "#fde98a";
    if (kt < 28) return "#fdbd84";
    return "#fca5a5";
  }

  function colorNubePct(pct) {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    if (p < 15) return "transparent";
    if (p < 40) return "#edf3f7";
    if (p < 70) return "#d3e0e8";
    return "#b2c6d4";
  }

  function wmoInfo(code) {
    const c = Number(code);
    if (!Number.isFinite(c) || c === 0) return { ic: "☀️", txt: "Despejado", severidad: 0 };
    if (c <= 2) return { ic: "⛅", txt: "Algo nublado", severidad: 0 };
    if (c === 3) return { ic: "☁️", txt: "Cubierto", severidad: 0 };
    if (c === 45 || c === 48) return { ic: "🌫️", txt: "Niebla / bruma", severidad: 1 };
    if (c >= 51 && c <= 57) return { ic: "🌦️", txt: "Llovizna", severidad: 1 };
    if (c >= 61 && c <= 65) return { ic: "🌧️", txt: c >= 65 ? "Lluvia fuerte" : "Lluvia", severidad: c >= 65 ? 2 : 1 };
    if (c >= 80 && c <= 82) return { ic: "🌧️", txt: c === 82 ? "Chaparrones fuertes" : "Chaparrones", severidad: c === 82 ? 2 : 1 };
    if (c >= 95) return { ic: "⛈️", txt: "Tormenta eléctrica", severidad: 3 };
    return { ic: "🌤️", txt: "Variable", severidad: 0 };
  }

  function symbolMetNoAWMO(sym) {
    const s = String(sym || "").toLowerCase();
    if (s.includes("thunder")) return 95;
    if (s.includes("heavyrain")) return 65;
    if (s.includes("rainshowers")) return 80;
    if (s.includes("lightrain")) return 51;
    if (s.includes("rain") || s.includes("sleet")) return 61;
    if (s.includes("fog")) return 45;
    if (s.includes("cloudy") && !s.includes("partly")) return 3;
    if (s.includes("partlycloudy") || s.includes("fair")) return 2;
    return 0;
  }

  function distanciaKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * DEG2RAD;
    const dLon = (lon2 - lon1) * DEG2RAD;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function esCoordenadaRioPlata(lat, lon) {
    return lat >= -36.5 && lat <= -33.7 && lon >= -59.2 && lon <= -54.5;
  }

  function estimarOlaRdP(kt, dirDeg, lon) {
    const v = Math.max(0, Number(kt) || 0);
    if (v < 4) return 0.1;
    const d = normAng(dirDeg);
    const factorFetch =
      d >= 95 && d <= 175 ? 1.28 : d >= 175 && d <= 235 ? 1.12 : d >= 45 && d < 95 ? 1.05 : 0.78;
    const factorZona = lon > -57.2 ? 1.25 : lon > -57.95 ? 1.05 : 0.85;
    const h = 0.0042 * v * v * factorFetch * factorZona;
    return Number(Math.max(0.1, Math.min(3.5, h)).toFixed(1));
  }

  function estimarOlaLocal(kt, dirDeg, lat, lon, esRioPlata) {
    if (esRioPlata ?? esCoordenadaRioPlata(lat, lon)) {
      return estimarOlaRdP(kt, dirDeg, lon);
    }
    const v = Math.max(0, Number(kt) || 0);
    if (v < 4) return 0.1;
    return Number(Math.max(0.1, Math.min(4.2, 0.0046 * v * v)).toFixed(1));
  }

  function mediana(arr) {
    if (!arr.length) return 0;
    const s = arr.slice().sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  function medianaPonderada(items) {
    if (!items.length) return 0;
    if (items.length === 1) return items[0].v;
    const sorted = items.slice().sort((a, b) => a.v - b.v);
    const totalW = sorted.reduce((acc, x) => acc + x.w, 0);
    const half = totalW / 2;
    let cum = 0;
    for (let i = 0; i < sorted.length; i++) {
      cum += sorted[i].w;
      if (cum >= half) {
        if (Math.abs(cum - half) < 1e-6 && i + 1 < sorted.length) {
          return (sorted[i].v + sorted[i + 1].v) / 2;
        }
        return sorted[i].v;
      }
    }
    return sorted[sorted.length - 1].v;
  }

  function mediaVectorialDir(dirs, weights) {
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < dirs.length; i++) {
      const w = weights ? Math.max(0.5, Number(weights[i]) || 1) : 1;
      const r = normAng(dirs[i]) * DEG2RAD;
      sx += Math.sin(r) * w;
      sy += Math.cos(r) * w;
    }
    if (Math.hypot(sx, sy) < 1e-6) return normAng(dirs[0] || 0);
    return Math.round(normAng(Math.atan2(sx, sy) * RAD2DEG));
  }

  function dispersionAngular(dirs, refDir) {
    if (dirs.length <= 1) return 0;
    let maxD = 0;
    for (let i = 0; i < dirs.length; i++) {
      for (let j = i + 1; j < dirs.length; j++) {
        const d = Math.abs(diffAng(dirs[i], dirs[j]));
        if (d > maxD) maxD = d;
      }
    }
    if (refDir !== undefined && maxD === 0) return 0;
    return Math.round(maxD);
  }

  // Algoritmo solar NOAA aproximado -> amanecer/atardecer en hora local decimal
  function calcularSolDia(lat, lon, fecha) {
    const d = fecha instanceof Date ? fecha : new Date(fecha);
    const inicioAnio = new Date(d.getFullYear(), 0, 0);
    const diaDelAnio = Math.floor((d - inicioAnio) / 86400000);
    const tzOffsetH = -d.getTimezoneOffset() / 60;

    function calcEvento(esSalida) {
      const lngHora = lon / 15;
      const t = diaDelAnio + ((esSalida ? 6 : 18) - lngHora) / 24;
      const M = 0.9856 * t - 3.289;
      let L = M + 1.916 * Math.sin(M * DEG2RAD) + 0.02 * Math.sin(2 * M * DEG2RAD) + 282.634;
      L = normAng(L);
      let RA = Math.atan(0.91764 * Math.tan(L * DEG2RAD)) * RAD2DEG;
      RA = normAng(RA);
      const Lq = Math.floor(L / 90) * 90;
      const RAq = Math.floor(RA / 90) * 90;
      RA = (RA + (Lq - RAq)) / 15;
      const sinDec = 0.39782 * Math.sin(L * DEG2RAD);
      const cosDec = Math.cos(Math.asin(sinDec));
      const cosH = (Math.cos(90.833 * DEG2RAD) - sinDec * Math.sin(lat * DEG2RAD)) / (cosDec * Math.cos(lat * DEG2RAD));
      if (cosH > 1 || cosH < -1) return esSalida ? 6.5 : 19.5;
      let H = esSalida ? 360 - Math.acos(cosH) * RAD2DEG : Math.acos(cosH) * RAD2DEG;
      H = H / 15;
      const T = H + RA - 0.06571 * t - 6.622;
      let UT = (T - lngHora) % 24;
      if (UT < 0) UT += 24;
      let loc = (UT + tzOffsetH) % 24;
      if (loc < 0) loc += 24;
      return loc;
    }

    const amanecerH = calcEvento(true);
    const atardecerH = calcEvento(false);
    const fmt = (h) => {
      const hh = Math.floor(h);
      const mm = Math.round((h - hh) * 60);
      return `${String(mm === 60 ? (hh + 1) % 24 : hh).padStart(2, "0")}:${String(mm === 60 ? 0 : mm).padStart(2, "0")}`;
    };
    return { amanecerH, atardecerH, amanecerStr: fmt(amanecerH), atardecerStr: fmt(atardecerH) };
  }

  function esHoraDiurna(fecha, lat, lon) {
    const dt = fecha instanceof Date ? fecha : new Date(fecha);
    const sol = calcularSolDia(lat, lon, dt);
    const h = dt.getHours() + dt.getMinutes() / 60;
    return h >= sol.amanecerH - 0.25 && h <= sol.atardecerH + 0.25;
  }

  // Marea astronómica estimada para estaciones del RdP (para calcular desvío real de estaciones INA)
  function estimarMareaAstronomicaRdP(lat, lon, fecha) {
    if (!esCoordenadaRioPlata(lat, lon)) return null;
    let best = null;
    let bestD = Infinity;
    for (const est of Object.values(RDP_HARMONICS)) {
      const d = distanciaKm(lat, lon, est.lat, est.lon);
      if (d < bestD) {
        bestD = d;
        best = est;
      }
    }
    if (!best) return null;
    const dt = fecha instanceof Date ? fecha : new Date(fecha);
    const refMs = Date.UTC(2026, 0, 1, 3, 0, 0);
    const tHoras = (dt.getTime() - refMs) / 3600000;
    let h = best.nm;
    for (let i = 0; i < best.c.length; i++) {
      const [amp, vel, fase] = best.c[i];
      h += amp * Math.cos((vel * tHoras - fase) * DEG2RAD);
    }
    return Number(h.toFixed(2));
  }

  function obtenerWindguruSpot(zona) {
    if (!zona) return WINDGURU_SPOTS[0];
    const exact = WINDGURU_SPOTS.find((s) => s.zoneId === zona.id);
    if (exact) return { ...exact, exacto: true, distKm: 0 };
    let best = WINDGURU_SPOTS[0];
    let bestD = Infinity;
    for (const s of WINDGURU_SPOTS) {
      const d = distanciaKm(zona.lat, zona.lon, s.lat, s.lon);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return { ...best, exacto: bestD < 35, distKm: Math.round(bestD) };
  }

  function construirUrlWindguruIframe(spotId, lang = "es") {
    const id = Math.round(Number(spotId) || 88345);
    return (
      `https://www.windguru.cz/widget-fcst-iframe.php?s=${id}&m=100&wj=kts&tj=c&waj=m&odh=0&doh=24&fhours=240&hrsm=2&vt=forecasts` +
      `&lng=${encodeURIComponent(lang)}&idbs=1&p=WINDSPD,GUST,SMER,HTSGW,PERPW,DIRPW,TMP,CDC,APCP1s,RATING`
    );
  }

  // Zonas personalizadas guardadas por el usuario
  function cargarZonasPersonalizadas() {
    try {
      const raw = window.localStorage.getItem(CUSTOM_ZONES_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter((z) => z && z.id && Number.isFinite(z.lat) && Number.isFinite(z.lon)) : [];
    } catch {
      return [];
    }
  }

  function guardarZonaPersonalizada(zona) {
    if (!zona || !Number.isFinite(zona.lat) || !Number.isFinite(zona.lon)) return null;
    const list = cargarZonasPersonalizadas();
    const id = zona.id || `custom_${Math.round(zona.lat * 100)}_${Math.round(zona.lon * 100)}`;
    const item = {
      id,
      nombre: String(zona.nombre || `${zona.lat.toFixed(2)}°, ${zona.lon.toFixed(2)}°`),
      nombreCorto: String(zona.nombreCorto || zona.nombre || "Zona personalizada").slice(0, 32),
      lat: Number(Number(zona.lat).toFixed(4)),
      lon: Number(Number(zona.lon).toFixed(4)),
      zoom: Number(zona.zoom) || 10,
      esRioPlata: esCoordenadaRioPlata(zona.lat, zona.lon),
      personalizada: true
    };
    const filtered = list.filter((x) => x.id !== item.id);
    filtered.unshift(item);
    try {
      window.localStorage.setItem(CUSTOM_ZONES_KEY, JSON.stringify(filtered.slice(0, 10)));
    } catch {
      // ignore storage errors
    }
    return item;
  }

  function eliminarZonaPersonalizada(id) {
    const list = cargarZonasPersonalizadas().filter((x) => x.id !== id);
    try {
      window.localStorage.setItem(CUSTOM_ZONES_KEY, JSON.stringify(list));
    } catch {
      // ignore
    }
  }

  // Buscador libre: Open-Meteo Geocoding + parser directo de coordenadas ("-34.48, -58.44")
  async function buscarUbicaciones(queryRaw) {
    const q = String(queryRaw || "").trim();
    if (q.length < 2) return [];

    // 1. Detectar si el usuario ingresó coordenadas directas
    const coordMatch = q.match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
    if (coordMatch) {
      const lat = Number(coordMatch[1]);
      const lon = Number(coordMatch[2]);
      if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
        return [
          {
            id: `coord_${Math.round(lat * 100)}_${Math.round(lon * 100)}`,
            nombre: `Coordenadas (${lat.toFixed(3)}°, ${lon.toFixed(3)}°)`,
            nombreCorto: `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`,
            detalle: esCoordenadaRioPlata(lat, lon) ? "Río de la Plata" : "Ubicación por coordenadas",
            lat,
            lon,
            zoom: 10,
            esRioPlata: esCoordenadaRioPlata(lat, lon),
            personalizada: true
          }
        ];
      }
    }

    // 2. Open-Meteo Geocoding API (gratis, sin API key)
    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=7&language=es&format=json`;
      const resp = await fetch(url);
      if (!resp.ok) return [];
      const json = await resp.json();
      const results = Array.isArray(json?.results) ? json.results : [];
      return results.map((r) => {
        const partes = [r.name, r.admin1, r.country].filter(Boolean);
        const nombre = partes.slice(0, 2).join(", ") + (r.country_code ? ` (${r.country_code})` : "");
        return {
          id: `geo_${r.id || `${Math.round(r.latitude * 100)}_${Math.round(r.longitude * 100)}`}`,
          nombre,
          nombreCorto: r.name,
          detalle: [r.admin1, r.country].filter(Boolean).join(" · "),
          lat: Number(Number(r.latitude).toFixed(4)),
          lon: Number(Number(r.longitude).toFixed(4)),
          zoom: 10,
          esRioPlata: esCoordenadaRioPlata(r.latitude, r.longitude),
          personalizada: true
        };
      });
    } catch {
      return [];
    }
  }

  // ============================================================================
  // Consulta Multi-Modelo (ECMWF + GFS + ICON + GEM + MET Norway + Marine API)
  // ============================================================================
  async function fetchMetNorwayRaw(lat, lon) {
    const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`MET.no HTTP ${resp.status}`);
    const json = await resp.json();
    const ts = json?.properties?.timeseries || [];
    const MS_TO_KT = 1.943844;
    const out = [];
    for (let i = 0; i < ts.length; i++) {
      const e = ts[i];
      const d = e?.data?.instant?.details;
      if (!d) continue;
      const ms = new Date(e.time).getTime();
      if (!Number.isFinite(ms)) continue;
      const kt = Number((Number(d.wind_speed || 0) * MS_TO_KT).toFixed(1));
      const gRaw = Number(d.wind_speed_of_gust);
      const gusts = Number.isFinite(gRaw) ? Number((gRaw * MS_TO_KT).toFixed(1)) : Number((kt * (kt >= 14 ? 1.3 : 1.24)).toFixed(1));
      const dir = Math.round(normAng(d.wind_from_direction ?? 135));
      const n1 = e?.data?.next_1_hours;
      const n6 = e?.data?.next_6_hours;
      const precip = Number(n1?.details?.precipitation_amount ?? (n6?.details?.precipitation_amount ? n6.details.precipitation_amount / 6 : 0));
      const sym = n1?.summary?.symbol_code || n6?.summary?.symbol_code || "";
      const cloud = Math.round(Number(d.cloud_area_fraction ?? 25));
      out.push({
        ms,
        iso: e.time,
        kt,
        gusts: Math.max(kt, gusts),
        dir,
        pressure: Number(Number(d.air_pressure_at_sea_level ?? 1013.5).toFixed(1)),
        precip: Number(precip.toFixed(1)),
        cloud,
        cloudH: Math.round(cloud * 0.4),
        cloudM: Math.round(cloud * 0.5),
        cloudL: Math.round(cloud * 0.6),
        temp: Number(Number(d.air_temperature ?? 20).toFixed(1)),
        wmo: symbolMetNoAWMO(sym)
      });
    }
    return out;
  }

  function findClosestMetNo(metArr, targetMs, tolMs = 45 * 60000) {
    if (!metArr || !metArr.length) return null;
    let lo = 0;
    let hi = metArr.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (metArr[mid].ms < targetMs) lo = mid + 1;
      else hi = mid;
    }
    let best = metArr[lo];
    let bestD = Math.abs(best.ms - targetMs);
    if (lo > 0) {
      const dPrev = Math.abs(metArr[lo - 1].ms - targetMs);
      if (dPrev < bestD) {
        bestD = dPrev;
        best = metArr[lo - 1];
      }
    }
    return bestD <= tolMs ? best : null;
  }

  function sintetizarPuntoMultiModelo(ms, iso, modelosMap, mar, lat, lon, esRioPlata) {
    const keys = Object.keys(modelosMap);
    if (!keys.length) return null;

    const kts = [];
    const ktsWeighted = [];
    const gusts = [];
    const gustsWeighted = [];
    const dirs = [];
    const dirWeights = [];
    const press = [];
    const precips = [];
    const temps = [];
    const clouds = [];
    const cloudHs = [];
    const cloudMs = [];
    const cloudLs = [];
    const wmos = [];

    let worstKt = -1;
    let worstDir = 135;
    let worstGust = -1;
    let worstPrecip = 0;
    let worstWmo = 0;

    for (const k of keys) {
      const m = modelosMap[k];
      if (!m) continue;
      const peso = MODELO_PESO[k] || 1.0;
      if (Number.isFinite(m.kt)) {
        kts.push(m.kt);
        ktsWeighted.push({ v: m.kt, w: peso });
        if (m.kt > worstKt) {
          worstKt = m.kt;
          if (Number.isFinite(m.dir)) worstDir = m.dir;
        }
      }
      if (Number.isFinite(m.gusts)) {
        gusts.push(m.gusts);
        gustsWeighted.push({ v: m.gusts, w: peso });
        if (m.gusts > worstGust) worstGust = m.gusts;
      }
      if (Number.isFinite(m.dir)) {
        dirs.push(m.dir);
        dirWeights.push(peso * Math.max(1, m.kt || 1));
      }
      if (Number.isFinite(m.pressure)) press.push(m.pressure);
      if (Number.isFinite(m.precip)) {
        precips.push(m.precip);
        if (m.precip > worstPrecip) worstPrecip = m.precip;
      }
      if (Number.isFinite(m.temp)) temps.push(m.temp);
      if (Number.isFinite(m.cloud)) clouds.push(m.cloud);
      if (Number.isFinite(m.cloudH)) cloudHs.push(m.cloudH);
      if (Number.isFinite(m.cloudM)) cloudMs.push(m.cloudM);
      if (Number.isFinite(m.cloudL)) cloudLs.push(m.cloudL);
      if (Number.isFinite(m.wmo)) {
        wmos.push(m.wmo);
        if (m.wmo > worstWmo) worstWmo = m.wmo;
      }
    }

    if (!kts.length) return null;

    // Consenso ponderado (ECMWF/ICON pesan algo más que GFS/MET.no para evitar sesgo alto en costa y días 10–15)
    const kt = Number(medianaPonderada(ktsWeighted).toFixed(1));
    const gustMed = gustsWeighted.length ? Math.max(kt, Number(medianaPonderada(gustsWeighted).toFixed(1))) : Number((kt * 1.25).toFixed(1));
    const ktMin = Number(Math.min(...kts).toFixed(1));
    const ktMax = Number(Math.max(...kts).toFixed(1));
    const ktSpread = Number((ktMax - ktMin).toFixed(1));
    const dir = dirs.length ? mediaVectorialDir(dirs, dirWeights) : 135;
    const dirSpread = dispersionAngular(dirs, dir);
    const pressure = press.length ? Number(mediana(press).toFixed(1)) : 1013.5;
    const precip = precips.length ? Number(mediana(precips).toFixed(1)) : 0;
    const temp = temps.length ? Number(mediana(temps).toFixed(1)) : 20;
    const cloud = clouds.length ? Math.round(mediana(clouds)) : 25;
    const cloudH = cloudHs.length ? Math.round(mediana(cloudHs)) : Math.round(cloud * 0.4);
    const cloudM = cloudMs.length ? Math.round(mediana(cloudMs)) : Math.round(cloud * 0.5);
    const cloudL = cloudLs.length ? Math.round(mediana(cloudLs)) : Math.round(cloud * 0.6);

    // WMO consenso: si al menos 2 modelos ven tormenta o >50% ven lluvia, reflejarlo
    const cantTorm = wmos.filter((w) => w >= 95).length;
    const wmo = cantTorm >= 2 || (wmos.length <= 2 && cantTorm >= 1) ? 95 : Math.round(mediana(wmos));

    // Índice de acuerdo entre modelos
    // En vientos flojos (<8 kt) la dirección varía mucho sin representar riesgo ni divergencia real
    const dirSpreadRelevante = ktMax >= 8 ? dirSpread : Math.min(dirSpread, 25);
    let acuerdo = "alto";
    let acuerdoScore = 100;
    if (keys.length === 1) {
      acuerdo = "unico";
      acuerdoScore = 65;
    } else if ((ktSpread >= 7.5 && ktMax >= 13) || (dirSpreadRelevante >= 75 && ktMax >= 12)) {
      acuerdo = "divergencia";
      acuerdoScore = Math.max(25, Math.round(100 - ktSpread * 4.5 - dirSpreadRelevante * 0.4));
    } else if (ktSpread >= 4.5 || dirSpreadRelevante >= 45) {
      acuerdo = "medio";
      acuerdoScore = Math.max(58, Math.round(100 - ktSpread * 3.5 - dirSpreadRelevante * 0.3));
    } else {
      acuerdo = "alto";
      acuerdoScore = Math.max(82, Math.round(100 - ktSpread * 2.5 - dirSpreadRelevante * 0.2));
    }

    const olaM = mar ? mar.h : estimarOlaLocal(kt, dir, lat, lon, esRioPlata);
    const olaWorst = mar
      ? Math.max(mar.h, estimarOlaLocal(worstKt, worstDir, lat, lon, esRioPlata))
      : estimarOlaLocal(worstKt, worstDir, lat, lon, esRioPlata);

    return {
      iso,
      ms,
      kt,
      gusts: gustMed,
      dir,
      cardinal: cardinal(dir),
      ktMin,
      ktMax,
      ktSpread,
      dirSpread: dirSpreadRelevante,
      ktWorst: Number(Math.max(kt, worstKt).toFixed(1)),
      gustWorst: Number(Math.max(gustMed, worstGust).toFixed(1)),
      dirWorst: Math.round(normAng(worstDir)),
      precipWorst: Number(worstPrecip.toFixed(1)),
      wmoWorst: worstWmo,
      olaWorst: Number(olaWorst.toFixed(1)),
      pressure,
      cloud,
      cloudH,
      cloudM,
      cloudL,
      precip,
      wmo,
      temp,
      olaM,
      olaPer: mar ? mar.per : null,
      olaEsModelo: Boolean(mar),
      acuerdo,
      acuerdoScore,
      modelosCount: keys.length,
      modelos: modelosMap,
      lat,
      lon,
      esRioPlata: Boolean(esRioPlata),
      esDia: esHoraDiurna(new Date(ms), lat, lon),
      dp3h: 0
    };
  }

  function calcularTendenciasBarometricas(puntos) {
    for (let i = 0; i < puntos.length; i++) {
      const p = puntos[i];
      const targetMs = p.ms - 3 * 3600000;
      let ref = puntos[Math.max(0, i - 3)];
      let bestD = Infinity;
      for (let j = Math.max(0, i - 6); j < i; j++) {
        const d = Math.abs(puntos[j].ms - targetMs);
        if (d < bestD) {
          bestD = d;
          ref = puntos[j];
        }
      }
      const dp = ref ? Number((p.pressure - ref.pressure).toFixed(1)) : 0;
      p.dp3h = dp;
      p.tendPres = dp <= -1.4 ? "baja" : dp >= 1.4 ? "sube" : "estable";
    }
    return puntos;
  }

  function obtenerPuntoEnModo(p, modo = "consenso") {
    if (!p) return null;
    if (modo === "conservador") {
      return {
        ...p,
        kt: p.ktWorst ?? p.kt,
        gusts: p.gustWorst ?? p.gusts,
        dir: p.dirWorst ?? p.dir,
        cardinal: cardinal(p.dirWorst ?? p.dir),
        precip: p.precipWorst ?? p.precip,
        wmo: p.wmoWorst ?? p.wmo,
        olaM: p.olaWorst ?? p.olaM,
        modoAplicado: "conservador"
      };
    }
    if (modo && modo !== "consenso" && p.modelos && p.modelos[modo]) {
      const m = p.modelos[modo];
      return {
        ...p,
        kt: m.kt,
        gusts: m.gusts,
        dir: m.dir,
        cardinal: cardinal(m.dir),
        pressure: m.pressure ?? p.pressure,
        precip: m.precip ?? p.precip,
        cloud: m.cloud ?? p.cloud,
        cloudH: m.cloudH ?? p.cloudH,
        cloudM: m.cloudM ?? p.cloudM,
        cloudL: m.cloudL ?? p.cloudL,
        temp: m.temp ?? p.temp,
        wmo: m.wmo ?? p.wmo,
        olaM: p.olaEsModelo ? p.olaM : estimarOlaLocal(m.kt, m.dir, p.lat ?? -34.5, p.lon ?? -58.0, p.esRioPlata ?? true),
        modoAplicado: modo
      };
    }
    return { ...p, modoAplicado: "consenso" };
  }

  async function fetchPronosticoMultiModelo(lat, lon, opts = {}) {
    const { forzar = false, esRioPlata = esCoordenadaRioPlata(lat, lon), zonaId = null, dias = 14 } = opts;
    const coordKey = `${lat.toFixed(2)}_${lon.toFixed(2)}`;
    const cacheKey = `${CACHE_MULTI_PREFIX}${coordKey}`;

    if (!forzar) {
      const mem = memMultiCache.get(cacheKey);
      if (mem && Date.now() - mem.fetchedAt < CACHE_MULTI_TTL_MS) return mem;
      try {
        const raw = window.localStorage.getItem(cacheKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.puntos?.length && Date.now() - parsed.fetchedAt < CACHE_MULTI_TTL_MS) {
            memMultiCache.set(cacheKey, parsed);
            return parsed;
          }
        }
      } catch {
        // ignore storage errors
      }
    }

    const guardar = (obj) => {
      memMultiCache.set(cacheKey, obj);
      try {
        window.localStorage.setItem(cacheKey, JSON.stringify(obj));
      } catch {
        // ignore quota errors
      }
      return obj;
    };

    const omVars =
      "wind_speed_10m,wind_gusts_10m,wind_direction_10m,pressure_msl,cloud_cover,cloud_cover_high,cloud_cover_mid,cloud_cover_low,precipitation,weather_code,temperature_2m";
    const omModels = "ecmwf_ifs025,gfs_global,icon_global,gem_global";

    const omUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}` +
      `&hourly=${omVars}&models=${omModels}&wind_speed_unit=kn&timezone=auto&cell_selection=nearest&past_hours=12&forecast_days=${Math.min(15, dias)}`;
    const marineUrl =
      `https://marine-api.open-meteo.com/v1/marine?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}` +
      `&hourly=wave_height,wave_period,wave_direction&timezone=auto&forecast_days=8`;

    const [omRes, marRes, metRes] = await Promise.allSettled([
      fetch(omUrl).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`OM ${r.status}`)))),
      fetch(marineUrl).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Marine ${r.status}`)))),
      fetchMetNorwayRaw(lat, lon)
    ]);

    const marineMap = new Map();
    if (marRes.status === "fulfilled" && marRes.value?.hourly?.time?.length) {
      const mt = marRes.value.hourly.time;
      for (let i = 0; i < mt.length; i++) {
        const wh = Number(marRes.value.hourly.wave_height?.[i]);
        const wp = Number(marRes.value.hourly.wave_period?.[i]);
        if (Number.isFinite(wh)) {
          marineMap.set(mt[i], { h: Number(wh.toFixed(1)), per: Number.isFinite(wp) ? Math.round(wp) : null });
        }
      }
    }

    const metNoPts = metRes.status === "fulfilled" && Array.isArray(metRes.value) ? metRes.value : [];
    const modelosActivosSet = new Set();
    let todosPuntos = [];

    if (omRes.status === "fulfilled" && omRes.value?.hourly?.time?.length) {
      const h = omRes.value.hourly;
      const omModelDefs = MODELOS.filter((m) => m.omKey);

      for (let i = 0; i < h.time.length; i++) {
        const iso = h.time[i];
        const ms = new Date(iso).getTime();
        if (!Number.isFinite(ms)) continue;
        const modelosMap = {};

        for (const md of omModelDefs) {
          const suf = `_${md.omKey}`;
          const ktRaw = h[`wind_speed_10m${suf}`]?.[i];
          if (ktRaw === null || ktRaw === undefined || !Number.isFinite(Number(ktRaw))) continue;
          const kt = Number(Number(ktRaw).toFixed(1));
          const gRaw = h[`wind_gusts_10m${suf}`]?.[i];
          const gusts = gRaw !== null && gRaw !== undefined && Number.isFinite(Number(gRaw))
            ? Math.max(kt, Number(Number(gRaw).toFixed(1)))
            : Number((kt * 1.25).toFixed(1));
          const dRaw = h[`wind_direction_10m${suf}`]?.[i];
          const dir = dRaw !== null && dRaw !== undefined && Number.isFinite(Number(dRaw)) ? Math.round(normAng(dRaw)) : 135;
          const pRaw = h[`pressure_msl${suf}`]?.[i];
          const prRaw = h[`precipitation${suf}`]?.[i];
          const tRaw = h[`temperature_2m${suf}`]?.[i];
          const cRaw = h[`cloud_cover${suf}`]?.[i];
          const chRaw = h[`cloud_cover_high${suf}`]?.[i];
          const cmRaw = h[`cloud_cover_mid${suf}`]?.[i];
          const clRaw = h[`cloud_cover_low${suf}`]?.[i];
          const wRaw = h[`weather_code${suf}`]?.[i];

          modelosMap[md.id] = {
            kt,
            gusts,
            dir,
            pressure: pRaw !== null && pRaw !== undefined && Number.isFinite(Number(pRaw)) ? Number(Number(pRaw).toFixed(1)) : null,
            precip: prRaw !== null && prRaw !== undefined && Number.isFinite(Number(prRaw)) ? Number(Number(prRaw).toFixed(1)) : 0,
            temp: tRaw !== null && tRaw !== undefined && Number.isFinite(Number(tRaw)) ? Number(Number(tRaw).toFixed(1)) : null,
            cloud: cRaw !== null && cRaw !== undefined && Number.isFinite(Number(cRaw)) ? Math.round(Number(cRaw)) : null,
            cloudH: chRaw !== null && chRaw !== undefined && Number.isFinite(Number(chRaw)) ? Math.round(Number(chRaw)) : null,
            cloudM: cmRaw !== null && cmRaw !== undefined && Number.isFinite(Number(cmRaw)) ? Math.round(Number(cmRaw)) : null,
            cloudL: clRaw !== null && clRaw !== undefined && Number.isFinite(Number(clRaw)) ? Math.round(Number(clRaw)) : null,
            wmo: wRaw !== null && wRaw !== undefined && Number.isFinite(Number(wRaw)) ? Number(wRaw) : 0
          };
          modelosActivosSet.add(md.id);
        }

        // Sumar MET Norway como 5ta fuente independiente si existe dentro de ±45 min
        const mn = findClosestMetNo(metNoPts, ms);
        if (mn) {
          modelosMap.metno = {
            kt: mn.kt,
            gusts: mn.gusts,
            dir: mn.dir,
            pressure: mn.pressure,
            precip: mn.precip,
            temp: mn.temp,
            cloud: mn.cloud,
            cloudH: mn.cloudH,
            cloudM: mn.cloudM,
            cloudL: mn.cloudL,
            wmo: mn.wmo
          };
          modelosActivosSet.add("metno");
        }

        const pt = sintetizarPuntoMultiModelo(ms, iso, modelosMap, marineMap.get(iso), lat, lon, esRioPlata);
        if (pt) todosPuntos.push(pt);
      }
    } else if (metNoPts.length) {
      // Fallback total a MET Norway si Open-Meteo falla
      modelosActivosSet.add("metno");
      for (const mn of metNoPts) {
        const pt = sintetizarPuntoMultiModelo(mn.ms, mn.iso, { metno: mn }, null, lat, lon, esRioPlata);
        if (pt) todosPuntos.push(pt);
      }
    } else {
      throw new Error("No se pudo conectar con Open-Meteo ni con MET Norway. Verificá tu conexión y reintentá.");
    }

    calcularTendenciasBarometricas(todosPuntos);

    const ahoraMs = Date.now();
    const puntosPasados = todosPuntos.filter((p) => p.ms <= ahoraMs + 60 * 60000);
    const puntosFuturos = todosPuntos.filter((p) => p.ms >= ahoraMs - 2 * 3600000);
    const modelosActivos = MODELOS.filter((m) => modelosActivosSet.has(m.id)).map((m) => m.id);

    const nombresActivos = MODELOS.filter((m) => modelosActivosSet.has(m.id)).map((m) => m.corto);
    const proveedor =
      nombresActivos.length > 1
        ? `Multi-Modelo (${nombresActivos.join(" + ")})${marineMap.size ? " + Marine API" : ""}`
        : nombresActivos[0] || "Pronóstico";

    return guardar({
      fetchedAt: Date.now(),
      zonaId: zonaId || coordKey,
      lat,
      lon,
      esRioPlata,
      proveedor,
      modelosActivos,
      tieneMarine: marineMap.size > 0,
      puntosPasados,
      puntos: puntosFuturos.length ? puntosFuturos : todosPuntos
    });
  }

  // ============================================================================
  // Estaciones Reales En Vivo (24 h) vía Supabase Edge Function `meteo-live`
  // ============================================================================
  function getEdgeFunctionUrl() {
    const base = window.HORIZONTE_CONFIG?.supabaseUrl || "https://ggsaxjizbwfftkygwcpz.supabase.co";
    return `${base.replace(/\/$/, "")}/functions/v1/meteo-live`;
  }

  async function fetchEstacionesEnVivo(lat = -34.48, lon = -58.44, forzar = false) {
    let rawData = null;

    if (!forzar) {
      if (memLiveCache && Date.now() - memLiveCache.fetchedAt < CACHE_LIVE_TTL_MS) {
        rawData = memLiveCache;
      } else {
        try {
          const ls = window.localStorage.getItem(CACHE_LIVE_KEY);
          if (ls) {
            const parsed = JSON.parse(ls);
            if (parsed?.fetchedAt && Date.now() - parsed.fetchedAt < CACHE_LIVE_TTL_MS) {
              memLiveCache = parsed;
              rawData = parsed;
            }
          }
        } catch {
          // ignore
        }
      }
    }

    if (!rawData) {
      const url = `${getEdgeFunctionUrl()}?ina=1&smn=1${forzar ? "&force=1" : ""}`;
      const headers = {};
      if (window.HORIZONTE_CONFIG?.supabaseAnonKey) {
        headers.apikey = window.HORIZONTE_CONFIG.supabaseAnonKey;
      }
      const resp = await fetch(url, { headers });
      if (!resp.ok) throw new Error(`Estaciones en vivo HTTP ${resp.status}`);
      rawData = await resp.json();
      memLiveCache = rawData;
      try {
        window.localStorage.setItem(CACHE_LIVE_KEY, JSON.stringify(rawData));
      } catch {
        // ignore
      }
    }

    const enrichDist = (list) =>
      (Array.isArray(list) ? list : [])
        .map((st) => {
          const distKm = Math.round(distanciaKm(lat, lon, st.lat, st.lon));
          const distMN = Number((distKm / 1.852).toFixed(1));
          let extra = {};
          if (st.tipo === "ina" && st.actual && Number.isFinite(st.actual.altura_m)) {
            const astro = estimarMareaAstronomicaRdP(st.lat, st.lon, new Date(st.actual.ms));
            const desvio = astro !== null ? Number((st.actual.altura_m - astro).toFixed(2)) : null;
            extra = { mareaAstro_m: astro, desvioMeteo_m: desvio };
          }
          return { ...st, ...extra, distKm, distMN };
        })
        .sort((a, b) => a.distKm - b.distKm);

    const estacionesMetar = enrichDist(rawData.estacionesMetar);
    const estacionesIna = enrichDist(rawData.estacionesIna);

    return {
      fetchedAt: rawData.fetchedAt || Date.now(),
      estacionesMetar,
      estacionesIna,
      alertasSmn: Array.isArray(rawData.alertasSmn) ? rawData.alertasSmn : []
    };
  }

  // ============================================================================
  // Calibración en Vivo: compara las últimas 6–12 h reales de METAR vs. los 5 modelos
  // ============================================================================
  function calibrarModelosContraEstacion(estacionMetar, puntosPasados) {
    if (!estacionMetar?.historial?.length || !Array.isArray(puntosPasados) || !puntosPasados.length) {
      return null;
    }

    const cutoffMs = Date.now() - 12 * 3600000;
    const obsRecientes = estacionMetar.historial.filter((o) => o.ms >= cutoffMs && o.kt !== null);
    if (!obsRecientes.length) return null;

    const stats = {};
    for (const m of MODELOS) {
      stats[m.id] = { id: m.id, nombre: m.nombre, corto: m.corto, color: m.color, sumErrKt: 0, sumBiasKt: 0, sumErrDir: 0, nKt: 0, nDir: 0 };
    }

    for (const obs of obsRecientes) {
      // Buscar punto del modelo dentro de ±40 min
      let bestPt = null;
      let bestD = Infinity;
      for (const pt of puntosPasados) {
        const d = Math.abs(pt.ms - obs.ms);
        if (d < bestD) {
          bestD = d;
          bestPt = pt;
        }
      }
      if (!bestPt || bestD > 40 * 60000 || !bestPt.modelos) continue;

      for (const m of MODELOS) {
        const pred = bestPt.modelos[m.id];
        if (!pred || !Number.isFinite(pred.kt)) continue;
        const s = stats[m.id];
        s.sumErrKt += Math.abs(pred.kt - obs.kt);
        s.sumBiasKt += pred.kt - obs.kt;
        s.nKt++;
        if (obs.dir !== null && obs.kt >= 4 && Number.isFinite(pred.dir)) {
          s.sumErrDir += Math.abs(diffAng(pred.dir, obs.dir));
          s.nDir++;
        }
      }
    }

    const ranking = Object.values(stats)
      .filter((s) => s.nKt >= 2)
      .map((s) => {
        const maeKt = Number((s.sumErrKt / s.nKt).toFixed(1));
        const biasKt = Number((s.sumBiasKt / s.nKt).toFixed(1));
        const maeDir = s.nDir >= 2 ? Math.round(s.sumErrDir / s.nDir) : null;
        // Score compuesto (menor = más preciso hoy)
        const score = maeKt + (maeDir !== null ? maeDir / 30 : 0);
        return {
          id: s.id,
          nombre: s.nombre,
          corto: s.corto,
          color: s.color,
          maeKt,
          biasKt,
          maeDir,
          muestras: s.nKt,
          score
        };
      })
      .sort((a, b) => a.score - b.score);

    if (!ranking.length) return null;
    return {
      estacionNombre: estacionMetar.nombre,
      estacionId: estacionMetar.id,
      distKm: estacionMetar.distKm,
      mejorModelo: ranking[0],
      ranking
    };
  }

  // ============================================================================
  // Buscador de "Mejor Ventana para Navegar" (Go / No-Go personalizable)
  // ============================================================================
  function encontrarMejoresVentanas(puntos, limites = {}, lat = -34.48, lon = -58.44, modo = "consenso") {
    const cfg = {
      maxKt: Number(limites.maxKt ?? 18),
      minKt: Number(limites.minKt ?? 4),
      maxGust: Number(limites.maxGust ?? 24),
      maxOla: Number(limites.maxOla ?? 1.0),
      soloDia: limites.soloDia !== false,
      sinLluvia: limites.sinLluvia !== false,
      minHoras: Number(limites.minHoras ?? 3)
    };

    const ahoraMs = Date.now();
    const limite7d = ahoraMs + 7 * 86400000;
    const sel = (puntos || [])
      .filter((p) => p.ms >= ahoraMs - 30 * 60000 && p.ms <= limite7d)
      .map((p) => obtenerPuntoEnModo(p, modo));

    const cumple = (p) => {
      if (!p) return false;
      if (p.kt > cfg.maxKt) return false;
      if (p.gusts > cfg.maxGust) return false;
      if (p.olaM > cfg.maxOla) return false;
      if (p.wmo >= 95) return false;
      if (cfg.sinLluvia && p.precip >= 0.8) return false;
      if (cfg.soloDia && !p.esDia) return false;
      return true;
    };

    const ventanas = [];
    let actual = [];

    const cerrar = () => {
      if (actual.length >= cfg.minHoras) {
        const ini = actual[0];
        const fin = actual[actual.length - 1];
        const avgKt = Number((actual.reduce((a, b) => a + b.kt, 0) / actual.length).toFixed(1));
        const maxKt = Number(Math.max(...actual.map((x) => x.kt)).toFixed(1));
        const maxGust = Number(Math.max(...actual.map((x) => x.gusts)).toFixed(1));
        const maxOla = Number(Math.max(...actual.map((x) => x.olaM)).toFixed(1));
        const avgAcuerdo = Math.round(actual.reduce((a, b) => a + (b.acuerdoScore || 75), 0) / actual.length);
        const dirDom = mediaVectorialDir(actual.map((x) => x.dir), actual.map((x) => Math.max(1, x.kt)));
        const cumpleMinViento = avgKt >= cfg.minKt;

        // Puntaje 0-100: premia buen viento navegable (8-16 kt), acuerdo alto entre modelos, duración y poca ola
        let score = 60;
        if (avgKt >= 8 && avgKt <= 15) score += 20;
        else if (avgKt >= cfg.minKt && avgKt <= cfg.maxKt) score += 10;
        else score -= 12;
        score += Math.round((avgAcuerdo - 60) * 0.45);
        score += Math.min(12, actual.length * 1.5);
        score -= maxOla * 8;
        if (actual.some((x) => x.acuerdo === "divergencia")) score -= 14;
        score = Math.max(10, Math.min(99, Math.round(score)));

        const dtIni = new Date(ini.ms);
        const dtFin = new Date(fin.ms + 3600000);
        const diasSem = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
        const pad = (n) => String(n).padStart(2, "0");

        ventanas.push({
          diaLabel: `${diasSem[dtIni.getDay()]} ${pad(dtIni.getDate())}/${pad(dtIni.getMonth() + 1)}`,
          horaIni: `${pad(dtIni.getHours())}:00`,
          horaFin: `${pad(dtFin.getHours())}:00`,
          duracionH: actual.length,
          avgKt,
          maxKt,
          maxGust,
          maxOla,
          dirDom,
          cardinalDom: cardinal(dirDom),
          avgAcuerdo,
          acuerdoLabel: avgAcuerdo >= 80 ? "Alto" : avgAcuerdo >= 60 ? "Medio" : "Divergencia",
          cumpleMinViento,
          score,
          msIni: ini.ms
        });
      }
      actual = [];
    };

    for (let i = 0; i < sel.length; i++) {
      if (cumple(sel[i])) {
        if (actual.length && sel[i].ms - actual[actual.length - 1].ms > 2 * 3600000) {
          cerrar();
        }
        actual.push(sel[i]);
      } else {
        cerrar();
      }
    }
    cerrar();

    return ventanas.sort((a, b) => b.score - a.score).slice(0, 8);
  }

  window.HorizonteMeteoCore = {
    MODELOS,
    MODOS_CALCULO,
    WINDGURU_SPOTS,
    LINKS_OFICIALES,
    esc,
    safeSlug,
    normAng,
    diffAng,
    lerpAng,
    cardinal,
    beaufort,
    colorVientoKt,
    colorNubePct,
    wmoInfo,
    symbolMetNoAWMO,
    distanciaKm,
    esCoordenadaRioPlata,
    estimarOlaRdP,
    estimarOlaLocal,
    calcularSolDia,
    esHoraDiurna,
    estimarMareaAstronomicaRdP,
    obtenerWindguruSpot,
    construirUrlWindguruIframe,
    cargarZonasPersonalizadas,
    guardarZonaPersonalizada,
    eliminarZonaPersonalizada,
    buscarUbicaciones,
    fetchPronosticoMultiModelo,
    obtenerPuntoEnModo,
    fetchEstacionesEnVivo,
    calibrarModelosContraEstacion,
    encontrarMejoresVentanas
  };
})();
