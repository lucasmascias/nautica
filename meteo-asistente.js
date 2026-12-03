(() => {
  "use strict";

  // ============================================================================
  // Horizonte Náutico — Asistente Meteorológico a 15 Días (En Vivo)
  // 1) Mapa interactivo Windy.com centrado en la zona predeterminada del usuario
  // 2) Tabla fría estilo Windguru a 15 días (Open-Meteo + Marine API + fallback MET.no)
  // 3) Meteograma SVG 15 días + Análisis completo y didáctico de fenómenos
  // 4) Exportación a Briefing Meteorológico PDF (A4 HD)
  // ============================================================================

  const CACHE_PREFIX = "hn_meteo15_v1_";
  const CACHE_TTL_MS = 25 * 60 * 1000;

  const OVERLAYS_WINDY = [
    { id: "wind", label: "Viento + Isobaras" },
    { id: "gust", label: "Ráfagas" },
    { id: "pressure", label: "Presión" },
    { id: "waves", label: "Olas" },
    { id: "rain", label: "Lluvia / Tormenta" },
    { id: "clouds", label: "Nubes" }
  ];

  const HINTS_FILAS = {
    viento: "Viento sostenido a 10 m en nudos (kt). En la tabla Windguru el color indica intensidad: celeste (<12 kt), verde (12–16 kt), amarillo (17–21 kt), naranja (22–27 kt) y rojo (≥28 kt).",
    rachas: "Ráfagas máximas previstas. Si las ráfagas superan en más de 35–40% al viento sostenido indican atmósfera inestable (chubascos o frente frío cercano) y conviene prever rizos.",
    direccion: "Flecha estilo Windguru: apunta HACIA DONDE va el viento (igual que la dirección de desplazamiento de las partículas en Windy). El texto muestra el cuadrante desde donde SOPLA (ej. SW = Pampero).",
    olas: "Altura significativa de ola (m) y período (s). En el Río de la Plata el SE/S genera ola corta e incómoda por fetch y poca profundidad; el período corto (<4 s) hace la navegación más golpeada.",
    nubesA: "Nubes Altas (Cirrus / Cirrostratus >6.000 m): no dan lluvia inmediata, pero cuando avanzan en aumento anticipan un frente cálido o sistema frontal en 18–36 horas.",
    nubesM: "Nubes Medias (Altostratus / Altocumulus 2.000–6.000 m): su espesamiento con presión en descenso confirma acercamiento de frente o inestabilidad.",
    nubesB: "Nubes Bajas (Stratus / Cumulus / Cumulonimbus <2.000 m): asociadas a lloviznas, baja visibilidad (Sudestada) o tormentas convectivas con ráfagas.",
    lluvia: "Precipitación acumulada (mm) en el intervalo. Más de 3–5 mm en 3 h ya implica lluvia moderada/fuerte con reducción importante de visibilidad en el agua.",
    presion: "Presión a nivel del mar (hPa). Normal: 1013 hPa. Caídas rápidas (↘) anticipan frente frío/Pampero o baja presión; suba rápida (↗) tras lluvia indica limpieza y entrada de aire frío/seco.",
    temp: "Temperatura del aire a 2 m (°C). Un descenso brusco de temperatura junto con rotación al SW/S confirma el pasaje del frente frío."
  };

  const state = {
    container: null,
    onAbrirTeoria: null,
    zonaId: "rdp_interior",
    overlay: "wind",
    resolucion: "6h", // "3h" (7d) | "6h" (15d) | "diario" (15d)
    hintActivo: "viento",
    datos: null,
    cargando: false,
    error: ""
  };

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

  function cardinal(deg) {
    const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    return dirs[Math.round(normAng(deg) / 22.5) % 16];
  }

  function beaufort(kt) {
    const v = Number(kt) || 0;
    if (v < 1) return { f: 0, nombre: "Calma" };
    if (v < 4) return { f: 1, nombre: "Ventolina" };
    if (v < 7) return { f: 2, nombre: "Brisa muy débil" };
    if (v < 11) return { f: 3, nombre: "Brisa débil" };
    if (v < 17) return { f: 4, nombre: "Brisa moderada" };
    if (v < 22) return { f: 5, nombre: "Brisa fresca" };
    if (v < 28) return { f: 6, nombre: "Viento fuerte" };
    if (v < 34) return { f: 7, nombre: "Viento muy fuerte" };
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
    if (!Number.isFinite(c) || c === 0) return { ic: "☀️", txt: "Despejado" };
    if (c <= 2) return { ic: "⛅", txt: "Algo nublado" };
    if (c === 3) return { ic: "☁️", txt: "Cubierto" };
    if (c === 45 || c === 48) return { ic: "🌫️", txt: "Niebla / bruma" };
    if (c >= 51 && c <= 57) return { ic: "🌦️", txt: "Llovizna" };
    if (c >= 61 && c <= 65) return { ic: "🌧️", txt: c >= 65 ? "Lluvia fuerte" : "Lluvia" };
    if (c >= 80 && c <= 82) return { ic: "🌧️", txt: "Chaparrones" };
    if (c >= 95) return { ic: "⛈️", txt: "Tormenta eléctrica" };
    return { ic: "🌤️", txt: "Variable" };
  }

  function obtenerZonasDisponibles() {
    if (window.HorizonteAuth && Array.isArray(window.HorizonteAuth.NAV_ZONES)) {
      return window.HorizonteAuth.NAV_ZONES;
    }
    return [
      { id: "rdp_interior", nombre: "Río de la Plata Interior (San Isidro / Olivos)", nombreCorto: "RdP Interior", lat: -34.48, lon: -58.44, zoom: 10, esRioPlata: true }
    ];
  }

  function obtenerZonaActual() {
    const zonas = obtenerZonasDisponibles();
    return zonas.find((z) => z.id === state.zonaId) || zonas[0];
  }

  function estimarOlaLocal(kt, dir, zona) {
    if (window.HorizonteMeteo && typeof window.HorizonteMeteo.estimarOlaRdP === "function" && zona.esRioPlata) {
      return window.HorizonteMeteo.estimarOlaRdP(kt, dir, zona.lon);
    }
    const v = Math.max(0, Number(kt) || 0);
    if (v < 4) return 0.1;
    return Number(Math.max(0.1, Math.min(4.2, 0.0046 * v * v)).toFixed(1));
  }

  async function fetchDatos15Dias(zona, forzar = false) {
    const cacheKey = `${CACHE_PREFIX}${zona.id}`;
    if (!forzar) {
      try {
        const raw = window.localStorage.getItem(cacheKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.puntos?.length && Date.now() - parsed.fetchedAt < CACHE_TTL_MS) {
            return parsed;
          }
        }
      } catch (_e) {}
    }

    const guardar = (obj) => {
      try {
        window.localStorage.setItem(cacheKey, JSON.stringify(obj));
      } catch (_e) {}
      return obj;
    };

    // 1. Open-Meteo Forecast (15 días) + Marine API (olas) en paralelo
    try {
      const fUrl =
        `https://api.open-meteo.com/v1/forecast?latitude=${zona.lat.toFixed(3)}&longitude=${zona.lon.toFixed(3)}` +
        `&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m,pressure_msl,cloud_cover,cloud_cover_high,cloud_cover_mid,cloud_cover_low,precipitation,weather_code,temperature_2m` +
        `&wind_speed_unit=kn&timezone=auto&forecast_days=15`;
      const mUrl =
        `https://marine-api.open-meteo.com/v1/marine?latitude=${zona.lat.toFixed(3)}&longitude=${zona.lon.toFixed(3)}` +
        `&hourly=wave_height,wave_period,wave_direction&timezone=auto&forecast_days=8`;

      const [fResp, mResp] = await Promise.allSettled([fetch(fUrl), fetch(mUrl)]);
      if (fResp.status === "fulfilled" && fResp.value.ok) {
        const fj = await fResp.value.json();
        let marineMap = new Map();
        if (mResp.status === "fulfilled" && mResp.value.ok) {
          try {
            const mj = await mResp.value.json();
            const mt = mj?.hourly?.time || [];
            for (let i = 0; i < mt.length; i++) {
              const wh = Number(mj.hourly.wave_height?.[i]);
              const wp = Number(mj.hourly.wave_period?.[i]);
              if (Number.isFinite(wh)) {
                marineMap.set(mt[i], { h: Number(wh.toFixed(1)), per: Number.isFinite(wp) ? Math.round(wp) : null });
              }
            }
          } catch (_e) {}
        }

        const h = fj?.hourly;
        if (h && Array.isArray(h.time) && h.time.length) {
          const puntos = [];
          const ahoraMs = Date.now() - 2 * 3600000;
          for (let i = 0; i < h.time.length; i++) {
            const dt = new Date(h.time[i]);
            if (dt.getTime() < ahoraMs) continue;
            const kt = Number(h.wind_speed_10m?.[i] ?? 0);
            const gusts = Math.max(kt, Number(h.wind_gusts_10m?.[i] ?? kt * 1.25));
            const dir = normAng(h.wind_direction_10m?.[i] ?? 135);
            const mar = marineMap.get(h.time[i]);
            puntos.push({
              iso: h.time[i],
              ms: dt.getTime(),
              kt: Number(kt.toFixed(1)),
              gusts: Number(gusts.toFixed(1)),
              dir: Math.round(dir),
              cardinal: cardinal(dir),
              pressure: Number((h.pressure_msl?.[i] ?? 1013.5).toFixed(1)),
              cloud: Math.round(h.cloud_cover?.[i] ?? 0),
              cloudH: Math.round(h.cloud_cover_high?.[i] ?? 0),
              cloudM: Math.round(h.cloud_cover_mid?.[i] ?? 0),
              cloudL: Math.round(h.cloud_cover_low?.[i] ?? 0),
              precip: Number((h.precipitation?.[i] ?? 0).toFixed(1)),
              wmo: Number(h.weather_code?.[i] ?? 0),
              temp: Number((h.temperature_2m?.[i] ?? 20).toFixed(1)),
              olaM: mar ? mar.h : estimarOlaLocal(kt, dir, zona),
              olaPer: mar ? mar.per : null,
              olaEsModelo: Boolean(mar)
            });
          }
          if (puntos.length) {
            return guardar({
              fetchedAt: Date.now(),
              proveedor: marineMap.size ? "Open-Meteo (15d) + Marine API" : "Open-Meteo (15 días)",
              zonaId: zona.id,
              puntos
            });
          }
        }
      }
    } catch (_e) {}

    // 2. Fallback automático: MET Norway (~9–10 días ECMWF)
    try {
      const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${zona.lat.toFixed(3)}&lon=${zona.lon.toFixed(3)}`;
      const resp = await fetch(url);
      if (resp.ok) {
        const json = await resp.json();
        const ts = json?.properties?.timeseries || [];
        const MS_TO_KT = 1.943844;
        const puntos = ts
          .map((e) => {
            const d = e?.data?.instant?.details;
            if (!d) return null;
            const kt = Number((Number(d.wind_speed || 0) * MS_TO_KT).toFixed(1));
            const gRaw = Number(d.wind_speed_of_gust);
            const gusts = Number.isFinite(gRaw) ? Number((gRaw * MS_TO_KT).toFixed(1)) : Number((kt * 1.28).toFixed(1));
            const dir = Math.round(normAng(d.wind_from_direction ?? 135));
            const n1 = e?.data?.next_1_hours;
            const n6 = e?.data?.next_6_hours;
            const precip = Number(n1?.details?.precipitation_amount ?? (n6?.details?.precipitation_amount ? n6.details.precipitation_amount / 6 : 0));
            const cloud = Math.round(Number(d.cloud_area_fraction ?? 25));
            return {
              iso: e.time,
              ms: new Date(e.time).getTime(),
              kt,
              gusts: Math.max(kt, gusts),
              dir,
              cardinal: cardinal(dir),
              pressure: Number(Number(d.air_pressure_at_sea_level ?? 1013.5).toFixed(1)),
              cloud,
              cloudH: Math.round(cloud * 0.4),
              cloudM: Math.round(cloud * 0.5),
              cloudL: Math.round(cloud * 0.6),
              precip: Number(precip.toFixed(1)),
              wmo: precip >= 2 ? 63 : precip >= 0.2 ? 51 : cloud > 70 ? 3 : cloud > 25 ? 2 : 0,
              temp: Number(Number(d.air_temperature ?? 20).toFixed(1)),
              olaM: estimarOlaLocal(kt, dir, zona),
              olaPer: null,
              olaEsModelo: false
            };
          })
          .filter(Boolean);
        if (puntos.length) {
          return guardar({
            fetchedAt: Date.now(),
            proveedor: "MET Norway (ECMWF · respaldo)",
            zonaId: zona.id,
            puntos
          });
        }
      }
    } catch (_e2) {}

    throw new Error("No se pudo conectar con Open-Meteo ni con el servidor de respaldo MET Norway. Verificá tu conexión y volvé a intentar.");
  }

  function agruparPorDias(puntos) {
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
      // Dirección vectorial dominante
      let sx = 0, sy = 0;
      its.forEach((x) => {
        const r = (x.dir * Math.PI) / 180;
        sx += Math.sin(r) * Math.max(1, x.kt);
        sy += Math.cos(r) * Math.max(1, x.kt);
      });
      const dirDom = Math.round(normAng((Math.atan2(sx, sy) * 180) / Math.PI));
      const sem =
        maxWmo >= 95 || maxGust >= 28 || maxKt >= 22
          ? "rojo"
          : maxGust >= 20 || maxKt >= 16 || sumPrecip >= 6
            ? "amarillo"
            : "verde";
      return {
        ...d,
        maxKt: Number(maxKt.toFixed(1)),
        maxGust: Number(maxGust.toFixed(1)),
        avgKt: Number(avgKt.toFixed(1)),
        sumPrecip: Number(sumPrecip.toFixed(1)),
        minPres: Number(minPres.toFixed(1)),
        maxPres: Number(maxPres.toFixed(1)),
        avgPres: Number(avgPres.toFixed(1)),
        minTemp: Math.round(minTemp),
        maxTemp: Math.round(maxTemp),
        maxOla: Number(maxOla.toFixed(1)),
        maxWmo,
        avgCloud,
        dirDom,
        cardinalDom: cardinal(dirDom),
        bf: beaufort(maxKt),
        semaforo: sem
      };
    });
  }

  function construirColumnasTabla(puntos, resolucion) {
    const dias = agruparPorDias(puntos);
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
            temp: d.maxTemp,
            wmo: d.maxWmo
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

    for (let i = 0; i < cols.length; i++) {
      const prev = cols[Math.max(0, i - 1)];
      const dp = cols[i].pressure - prev.pressure;
      cols[i].tendPres = dp <= -1.4 ? "baja" : dp >= 1.4 ? "sube" : "estable";
    }

    return { diasHeader, cols };
  }

  function renderMeteograma15SVG(puntos) {
    const muestra = puntos.filter((_, i) => i % 3 === 0);
    if (muestra.length < 3) return "";
    const W = 860;
    const H = 172;
    const padL = 40;
    const padR = 46;
    const padT = 18;
    const padB = 26;

    const maxW = Math.max(25, Math.ceil(Math.max(...muestra.map((s) => s.gusts)) / 5) * 5 + 5);
    const presVals = muestra.map((s) => s.pressure);
    const minP = Math.floor(Math.min(...presVals) - 2);
    const maxP = Math.ceil(Math.max(...presVals) + 2);
    const spanP = Math.max(8, maxP - minP);

    const xOf = (i) => padL + (i / (muestra.length - 1)) * (W - padL - padR);
    const yW = (kt) => padT + ((maxW - kt) / maxW) * (H - padT - padB);
    const yP = (p) => padT + ((maxP - p) / spanP) * (H - padT - padB);

    const pathKt = muestra.map((s, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yW(s.kt).toFixed(1)}`).join(" ");
    const areaKt = `${pathKt} L ${xOf(muestra.length - 1).toFixed(1)} ${(H - padB).toFixed(1)} L ${xOf(0).toFixed(1)} ${(H - padB).toFixed(1)} Z`;
    const pathGust = muestra.map((s, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yW(s.gusts).toFixed(1)}`).join(" ");
    const pathPres = muestra.map((s, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yP(s.pressure).toFixed(1)}`).join(" ");

    const ticks = [];
    let lastDay = -1;
    muestra.forEach((s, i) => {
      const dt = new Date(s.ms);
      if (dt.getDate() !== lastDay) {
        lastDay = dt.getDate();
        const x = xOf(i).toFixed(1);
        ticks.push(`<line x1="${x}" y1="${padT}" x2="${x}" y2="${H - padB}" stroke="#e2ecf0"/>`);
        ticks.push(`<text x="${x}" y="${H - 8}" text-anchor="middle" font-size="9" fill="#4b6273" font-weight="600">${dt.getDate()}/${dt.getMonth() + 1}</text>`);
      }
    });

    return `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Meteograma de viento, ráfagas y presión a 15 días">
        <rect x="${padL}" y="${padT}" width="${W - padL - padR}" height="${H - padT - padB}" fill="#ffffff"/>
        ${ticks.join("")}
        <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" font-size="9" font-weight="700" fill="#116268">${maxW}kt</text>
        <text x="${padL - 6}" y="${yW(maxW / 2).toFixed(1)}" text-anchor="end" font-size="9" fill="#116268">${Math.round(maxW / 2)}kt</text>
        <text x="${padL - 6}" y="${H - padB}" text-anchor="end" font-size="9" fill="#116268">0kt</text>
        <text x="${W - padR + 6}" y="${padT + 4}" text-anchor="start" font-size="9" font-weight="700" fill="#6d28d9">${maxP}hPa</text>
        <text x="${W - padR + 6}" y="${H - padB}" text-anchor="start" font-size="9" fill="#6d28d9">${minP}hPa</text>
        <path d="${areaKt}" fill="rgba(22, 122, 128, 0.14)"/>
        <path d="${pathKt}" fill="none" stroke="#116268" stroke-width="2.1"/>
        <path d="${pathGust}" fill="none" stroke="#d96b1f" stroke-width="1.5" stroke-dasharray="4 3"/>
        <path d="${pathPres}" fill="none" stroke="#6d28d9" stroke-width="1.7" opacity="0.9"/>
        <g font-size="9.5" font-weight="700">
          <line x1="${padL + 6}" y1="10" x2="${padL + 22}" y2="10" stroke="#116268" stroke-width="2.5"/>
          <text x="${padL + 26}" y="13" fill="#116268">Viento sostenido (kt)</text>
          <line x1="${padL + 150}" y1="10" x2="${padL + 166}" y2="10" stroke="#d96b1f" stroke-width="2" stroke-dasharray="4 2"/>
          <text x="${padL + 170}" y="13" fill="#d96b1f">Ráfagas (kt)</text>
          <line x1="${padL + 252}" y1="10" x2="${padL + 268}" y2="10" stroke="#6d28d9" stroke-width="2"/>
          <text x="${padL + 272}" y="13" fill="#6d28d9">Presión MSL (hPa)</text>
        </g>
      </svg>`;
  }

  function generarAnalisisCompleto(puntos, dias, zona) {
    // 1. Tramos / Película de los 15 días
    const rangos = [
      { titulo: "Corto plazo · Días 1 a 3 (Alta precisión)", slice: dias.slice(0, 3) },
      { titulo: "Mediano plazo · Días 4 a 7 (Confiable)", slice: dias.slice(3, 7) },
      { titulo: "Segunda semana · Días 8 a 11 (Tendencia)", slice: dias.slice(7, 11) },
      { titulo: "Horizonte extendido · Días 12 a 15 (Tendencia)", slice: dias.slice(11, 15) }
    ].filter((r) => r.slice.length > 0);

    const tramos = rangos.map((r) => {
      const ds = r.slice;
      const maxKt = Math.max(...ds.map((d) => d.maxKt));
      const maxGust = Math.max(...ds.map((d) => d.maxGust));
      const rainTot = ds.reduce((a, b) => a + b.sumPrecip, 0);
      const minP = Math.min(...ds.map((d) => d.minPres));
      const maxP = Math.max(...ds.map((d) => d.maxPres));
      const dirs = Array.from(new Set(ds.map((d) => d.cardinalDom))).slice(0, 3).join(" / ");
      const bf = beaufort(maxKt);
      const rangoFechas = `${ds[0].etiquetaCorta} a ${ds[ds.length - 1].etiquetaCorta}`;
      const climaTxt =
        rainTot >= 12
          ? `precipitaciones relevantes (~${rainTot.toFixed(0)} mm acumulados)`
          : rainTot >= 2
            ? `posibles lluvias aisladas (~${rainTot.toFixed(1)} mm)`
            : "escasa o nula probabilidad de lluvia";
      const presTxt =
        maxP - minP >= 8
          ? `fuerte variación barométrica (${minP} a ${maxP} hPa, paso frontal probable)`
          : minP >= 1017
            ? `dominio anticiclónico estable (${minP}–${maxP} hPa)`
            : `presión moderada (${minP}–${maxP} hPa)`;
      return {
        titulo: `${r.titulo}`,
        fechas: rangoFechas,
        texto: `Predominio de vientos del sector ${dirs} con picos de ${maxKt} kt (Beaufort F${bf.f} · ${bf.nombre}, ráfagas hasta ${maxGust} kt), ${presTxt} y ${climaTxt}.`
      };
    });

    // 2. Detección educativa de fenómenos
    const fenomenos = [];

    // 2a. Tormentas eléctricas (WMO >= 95)
    const diasTorm = dias.filter((d) => d.maxWmo >= 95);
    if (diasTorm.length) {
      fenomenos.push({
        nivel: "peligro",
        titulo: `⛈️ Actividad convectiva / Tormentas eléctricas (${diasTorm.map((d) => d.etiquetaCorta).join(", ")})`,
        explicacion: `El modelo marca señal de tormenta (Cumulonimbus) con ráfagas de hasta ${Math.max(...diasTorm.map((d) => d.maxGust))} kt. Cómo verlo arriba: buscá picos simultáneos en la fila de Nubes Bajas, Lluvia y saltos bruscos de Ráfagas sobre el viento sostenido; en Windy activá la capa "Lluvia / Tormenta".`,
        teoriaSubId: "nubes-fenomenos-peligrosos",
        teoriaLabel: "Repasar Nubes Cb y Turbonadas"
      });
    }

    // 2b. Paso de Frente Frío / Pampero (caída de presión >= 5 hPa en 24h y/o rotación a SW/S)
    const eventosFrente = [];
    for (let i = 1; i < dias.length; i++) {
      const ant = dias[i - 1];
      const act = dias[i];
      const dp = act.minPres - ant.maxPres;
      const rotaSW =
        act.dirDom >= 180 &&
        act.dirDom <= 265 &&
        (ant.dirDom <= 100 || ant.dirDom >= 300 || Math.abs(diffAng(act.dirDom, ant.dirDom)) >= 55);
      if (dp <= -5.5 || (rotaSW && act.maxKt >= 13)) {
        eventosFrente.push({ dia: act, dp: Number(dp.toFixed(1)), rotaSW });
      }
    }
    if (eventosFrente.length) {
      const ev = eventosFrente[0];
      const extras = eventosFrente.slice(1, 3).map((e) => e.dia.etiquetaCorta);
      const notaRdP = zona.esRioPlata
        ? " En el Río de la Plata este patrón tipo Pampero empuja el agua hacia afuera y provoca bajante marcada (riesgo de varadura en bancos y canales someros)."
        : "";
      fenomenos.push({
        nivel: ev.dia.maxGust >= 25 ? "peligro" : "precaucion",
        titulo: `🌬️ Paso de Frente Frío${zona.esRioPlata ? " / Patrón Pampero" : ""} hacia ${ev.dia.etiqueta}${extras.length ? ` (y ${extras.join(", ")})` : ""}`,
        explicacion: `Se detecta caída barométrica (${ev.dp} hPa) acompañada de rotación del viento hacia el sector ${ev.dia.cardinalDom} (hasta ${ev.dia.maxKt} kt / ráfagas ${ev.dia.maxGust} kt).${notaRdP} Cómo verlo arriba: mirá la caída de la curva violeta de presión en el meteograma, las flechas girando al SW en la tabla y el apretamiento de isobaras en Windy (capa Presión).`,
        teoriaSubId: zona.esRioPlata ? "vientos-locales-rio-plata" : "masas-frentes-escalas",
        teoriaLabel: zona.esRioPlata ? "Repasar Pampero y Vientos Locales" : "Repasar Frentes Fríos y Cálidos"
      });
    }

    // 2c. Sudestada (viento SE sostenido en Río de la Plata)
    const diasSE = dias.filter((d) => d.dirDom >= 100 && d.dirDom <= 165 && d.maxKt >= 15);
    if (diasSE.length && zona.esRioPlata) {
      const maxSE = Math.max(...diasSE.map((d) => d.maxKt));
      fenomenos.push({
        nivel: maxSE >= 22 ? "peligro" : "precaucion",
        titulo: `🌊 Patrón de Sudestada (SE sostenido en ${diasSE.slice(0, 3).map((d) => d.etiquetaCorta).join(", ")})`,
        explicacion: `Viento del cuadrante Sudeste con picos de ${maxSE} kt (ola est. hasta ${Math.max(...diasSE.map((d) => d.maxOla))} m). En el Río de la Plata el SE actúa como tapón hidráulico: frena el desagüe, genera crecida extraordinaria y ola corta/empinada muy incómoda. Cómo verlo arriba: varias columnas seguidas en la tabla con flechas apuntando hacia el NW y nubosidad baja persistente.`,
        teoriaSubId: "vientos-locales-rio-plata",
        teoriaLabel: "Repasar dinámica de Sudestada"
      });
    }

    // 2d. Inestabilidad / Rachas altas respecto a sostenido
    const diasRachas = dias.filter((d) => d.maxGust >= 24);
    if (diasRachas.length) {
      const pico = diasRachas.reduce((a, b) => (b.maxGust > a.maxGust ? b : a), diasRachas[0]);
      fenomenos.push({
        nivel: pico.maxGust >= 30 ? "peligro" : "precaucion",
        titulo: `💨 Jornadas ventosas con ráfagas fuertes (pico ${pico.maxGust} kt el ${pico.etiqueta})`,
        explicacion: `Viento máximo previsto de ${pico.maxKt} kt (Beaufort F${pico.bf.f} · ${pico.bf.nombre}) con ráfagas de ${pico.maxGust} kt del ${pico.cardinalDom}. En navegación deportiva con F5–F6 conviene tomar 1º/2º rizo anticipado, usar arnés/línea de vida y verificar margen bajo quilla.`,
        teoriaSubId: "masas-frentes-escalas",
        teoriaLabel: "Repasar Escala Beaufort y Douglas"
      });
    }

    // 2e. Dominio anticiclónico / buen tiempo y brisa térmica
    const diasAntic = dias.filter((d) => d.avgPres >= 1017 && d.maxKt <= 15 && d.sumPrecip < 1);
    if (diasAntic.length) {
      fenomenos.push({
        nivel: "info",
        titulo: `☀️ Ventanas anticiclónicas estables (${diasAntic.slice(0, 4).map((d) => d.etiquetaCorta).join(", ")})`,
        explicacion: `Presión alta y pareja (≥1017 hPa), gradiente bárico suave y cielo mayormente despejado. En tardes soleadas con poco gradiente sinóptico, esperá la rotación térmica de la tarde (Virazón del E/SE en la costa del Río de la Plata) que refresca entre las 14 y 18 hs.`,
        teoriaSubId: "presion-tendencia-barometrica",
        teoriaLabel: "Repasar Centros Báricos y Tendencia"
      });
    }

    if (!fenomenos.length) {
      fenomenos.push({
        nivel: "info",
        titulo: "🧭 Circulación sinóptica moderada sin eventos severos destacados",
        explicacion: "En los próximos 15 días no se observan caídas barométricas extremas ni tormentas fuertes generalizadas. Igualmente controlá los borneos diarios y la actualización a 48–72 h antes de zarpar.",
        teoriaSubId: "presion-tendencia-barometrica",
        teoriaLabel: "Repasar Presión y Tendencia Barométrica"
      });
    }

    return { tramos, fenomenos };
  }

  function exportarBriefingPDF() {
    if (!state.datos?.puntos?.length) return;
    const zona = obtenerZonaActual();
    const dias = agruparPorDias(state.datos.puntos);
    const { tramos, fenomenos } = generarAnalisisCompleto(state.datos.puntos, dias, zona);
    const meteogramaSvg = renderMeteograma15SVG(state.datos.puntos);
    const fechaStr = new Date().toLocaleString("es-AR");

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Briefing Meteorológico 15 Días — ${esc(zona.nombre)}</title>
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
    <span><strong>Horizonte Náutico</strong> · Briefing Meteorológico 15 Días · ${esc(zona.nombre)}</span>
    <button id="btn-print-briefing" type="button">Guardar PDF / Imprimir</button>
  </div>
  <div class="wrap">
    <header>
      <div style="font-size:9.5px;font-weight:800;color:#116268;text-transform:uppercase;">&#9875; Horizonte Náutico · Briefing Meteorológico</div>
      <h1>Pronóstico y Análisis Sinóptico a 15 Días</h1>
      <p>Zona: <strong>${esc(zona.nombre)}</strong> (${zona.lat.toFixed(2)}°, ${zona.lon.toFixed(2)}°) · Fuente: ${esc(state.datos.proveedor)} · Emitido: ${esc(fechaStr)}</p>
    </header>
    <h3>Meteograma 15 Días (Viento, Ráfagas y Presión MSL)</h3>
    <div class="box">${meteogramaSvg}</div>
    <h3>Resumen Diario (Escala Beaufort, Presión y Ventana)</h3>
    <table>
      <thead><tr><th>Día</th><th>Confianza</th><th>Viento Máx</th><th>Ráfagas</th><th>Dir.</th><th>Beaufort</th><th>Presión</th><th>Lluvia</th><th>Ola est.</th><th>Temp.</th></tr></thead>
      <tbody>
        ${dias
          .map(
            (d) => `<tr>
              <td><strong>${esc(d.etiqueta)}</strong></td>
              <td>${d.confianza === "alta" ? "Alta" : d.confianza === "media" ? "Media" : "Tendencia"}</td>
              <td style="background:${colorVientoKt(d.maxKt)};font-weight:700;">${d.maxKt} kt</td>
              <td style="background:${colorVientoKt(d.maxGust)};">${d.maxGust} kt</td>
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
    <h3>Fenómenos Detectados</h3>
    ${fenomenos.map((f) => `<div class="ph p-${safeSlug(f.nivel, "info")}"><strong>${esc(f.titulo)}</strong><p style="margin:3px 0 0;">${esc(f.explicacion)}</p></div>`).join("")}
    <p style="margin-top:12px;font-size:9px;color:#4b6273;">Aviso náutico: Briefing educativo. Antes de zarpar confirmar siempre los avisos oficiales del SMN, Prefectura Naval Argentina y Tabla de Mareas SHN.</p>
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
    if (btnPrint) {
      btnPrint.addEventListener("click", () => win.print());
    }
    try {
      win.opener = null;
    } catch {
      // Ignorar si el navegador restringe opener
    }
  }

  function render() {
    if (!state.container) return;
    const zona = obtenerZonaActual();
    const zonas = obtenerZonasDisponibles();
    const zonaPerfil = window.HorizonteAuth?.getNavZone?.();
    const esPredeterminada = zonaPerfil && zonaPerfil.id === zona.id;

    const windyUrl =
      `https://embed.windy.com/embed.html?type=map&location=coordinates&metricRain=mm&metricTemp=%C2%B0C&metricWind=kt` +
      `&zoom=${zona.zoom || 9}&overlay=${encodeURIComponent(state.overlay)}&product=ecmwf&level=surface` +
      `&lat=${zona.lat.toFixed(3)}&lon=${zona.lon.toFixed(3)}&pressure=true&detailLat=${zona.lat.toFixed(3)}&detailLon=${zona.lon.toFixed(3)}&marker=true`;

    let contenidoDatosHtml = "";
    if (state.cargando) {
      contenidoDatosHtml = `<div class="meteo15-card"><p style="text-align:center;padding:1.6rem;color:var(--text-muted);font-weight:600;">Cargando pronóstico en vivo a 15 días para ${esc(zona.nombre)}...</p></div>`;
    } else if (state.error) {
      contenidoDatosHtml = `<div class="meteo15-card"><div class="auth-error" style="margin:0;">${esc(state.error)}</div><div style="margin-top:0.8rem;"><button id="m15-reintentar" type="button" class="btn btn-primary">Reintentar conexión</button></div></div>`;
    } else if (state.datos?.puntos?.length) {
      const dias = agruparPorDias(state.datos.puntos);
      const { diasHeader, cols } = construirColumnasTabla(state.datos.puntos, state.resolucion);
      const { tramos, fenomenos } = generarAnalisisCompleto(state.datos.puntos, dias, zona);
      const meteogramaSvg = renderMeteograma15SVG(state.datos.puntos);

      const thDias = diasHeader
        .map(
          (dh) =>
            `<th colspan="${Math.max(1, Math.round(Number(dh.colspan) || 1))}" class="wg-day-head conf-${safeSlug(dh.confianza, "media")}-col">${esc(dh.etiqueta)}</th>`
        )
        .join("");
      const thHoras = cols.map((c) => `<th class="wg-hour-head">${esc(c.horaLbl)}</th>`).join("");
      const tdKt = cols
        .map((c) => `<td style="background:${colorVientoKt(c.kt)};font-weight:800;color:#0a2030;">${Math.round(Number(c.kt) || 0)}</td>`)
        .join("");
      const tdGust = cols
        .map((c) => `<td style="background:${colorVientoKt(c.gusts)};color:#12283a;">${Math.round(Number(c.gusts) || 0)}</td>`)
        .join("");
      const tdDir = cols
        .map((c) => {
          // Flecha estilo Windguru apunta HACIA DONDE va el viento (dir + 180 desde el Norte = dir rotando flecha hacia abajo)
          const rot = Math.round(normAng(c.dir));
          const card = esc(c.cardinal);
          return `<td title="Viento del ${card} (${rot}°)"><div style="display:flex;flex-direction:column;align-items:center;gap:1px;"><svg width="13" height="13" viewBox="0 0 24 24" style="transform:rotate(${rot}deg)"><line x1="12" y1="3" x2="12" y2="20" stroke="#0a2030" stroke-width="2.6" stroke-linecap="round"/><polyline points="7 15 12 20 17 15" fill="none" stroke="#0a2030" stroke-width="2.6"/></svg><span style="font-size:0.66rem;font-weight:700;color:#4b6273;">${card}</span></div></td>`;
        })
        .join("");
      const tdOlas = cols
        .map((c) => {
          const olaM = Number(c.olaM) || 0;
          const olaPer = Number(c.olaPer);
          const perHtml = Number.isFinite(olaPer) && olaPer > 0 ? `<br><small style="color:#4b6273;">${Math.round(olaPer)}s</small>` : "";
          return `<td title="${c.olaEsModelo ? "Modelo Marine API" : "Estimación por viento/fetch"}">${olaM.toFixed(1)}${perHtml}</td>`;
        })
        .join("");
      const tdCloudH = cols.map((c) => { const v = Math.round(Number(c.cloudH) || 0); return `<td style="background:${colorNubePct(v)};">${v}</td>`; }).join("");
      const tdCloudM = cols.map((c) => { const v = Math.round(Number(c.cloudM) || 0); return `<td style="background:${colorNubePct(v)};">${v}</td>`; }).join("");
      const tdCloudL = cols.map((c) => { const v = Math.round(Number(c.cloudL) || 0); return `<td style="background:${colorNubePct(v)};">${v}</td>`; }).join("");
      const tdLluvia = cols
        .map((c) => {
          const w = wmoInfo(c.wmo);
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
          return `<td style="color:${col};font-weight:700;">${Math.round(Number(c.pressure) || 1013)}<small>${fl}</small></td>`;
        })
        .join("");
      const tdTemp = cols.map((c) => `<td>${Math.round(Number(c.temp) || 0)}°</td>`).join("");

      contenidoDatosHtml = `
        <!-- Bloque 2: Tabla Fría estilo Windguru (15 días) -->
        <div class="meteo15-card">
          <div class="meteo15-card-head">
            <div>
              <h4>Tabla meteorológica estilo Windguru (15 días)</h4>
              <p class="meteo15-card-sub">Fuente: ${esc(state.datos.proveedor)} · Tocá el nombre de cualquier fila para ver cómo leerla</p>
            </div>
            <div class="meteo15-overlay-bar" role="group" aria-label="Resolución de tabla">
              <button type="button" class="meteo15-pill ${state.resolucion === "3h" ? "is-active" : ""}" data-m15-res="3h">Detalle 3h (7 días)</button>
              <button type="button" class="meteo15-pill ${state.resolucion === "6h" ? "is-active" : ""}" data-m15-res="6h">Completo 6h (15 días)</button>
              <button type="button" class="meteo15-pill ${state.resolucion === "diario" ? "is-active" : ""}" data-m15-res="diario">Resumen Diario (15d)</button>
            </div>
          </div>

          <div class="meteo15-confidence-legend">
            <span class="conf-badge conf-alta">● Días 1–3: Alta precisión</span>
            <span class="conf-badge conf-media">● Días 4–7: Tendencia confiable</span>
            <span class="conf-badge conf-tendencia">● Días 8–15: Tendencia sinóptica orientativa</span>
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
                <tr><th class="wg-sticky-col" data-m15-hint="rachas">Ráfagas (kt)</th>${tdGust}</tr>
                <tr><th class="wg-sticky-col" data-m15-hint="direccion">Dirección</th>${tdDir}</tr>
                <tr><th class="wg-sticky-col" data-m15-hint="olas">Olas (m / s)</th>${tdOlas}</tr>
                <tr><th class="wg-sticky-col" data-m15-hint="nubesA">Nubes Altas (%)</th>${tdCloudH}</tr>
                <tr><th class="wg-sticky-col" data-m15-hint="nubesM">Nubes Medias (%)</th>${tdCloudM}</tr>
                <tr><th class="wg-sticky-col" data-m15-hint="nubesB">Nubes Bajas (%)</th>${tdCloudL}</tr>
                <tr><th class="wg-sticky-col" data-m15-hint="lluvia">Lluvia (mm) / Cielo</th>${tdLluvia}</tr>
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
          </div>
        </div>

        <!-- Bloque 3: Análisis Completo y Didáctico -->
        <div class="meteo15-card">
          <div class="meteo15-card-head">
            <div>
              <h4>Análisis sinóptico y didáctico de los próximos 15 días</h4>
              <p class="meteo15-card-sub">Traducción práctica de la tabla y el mapa para ${esc(zona.nombre)}</p>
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

          <h5 style="font-size:0.94rem;color:var(--deep-lake);margin-bottom:0.55rem;">Fenómenos detectados y cómo identificarlos arriba</h5>
          <div class="meteo15-phenom-list">
            ${fenomenos
              .map(
                (f) => `
                <div class="meteo15-phenom-card lvl-${safeSlug(f.nivel, "info")}">
                  <div class="meteo15-phenom-top">
                    <strong>${esc(f.titulo)}</strong>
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

          <h5 style="font-size:0.94rem;color:var(--deep-lake);margin-bottom:0.55rem;">Semáforo orientativo de ventanas diarias (Escala Beaufort)</h5>
          <div class="meteo15-ventanas-grid">
            ${dias
              .map(
                (d) => `
                <div class="meteo15-ventana-dia sem-${safeSlug(d.semaforo, "amarillo")}">
                  <div style="display:flex;justify-content:space-between;font-weight:800;color:var(--deep-lake);">
                    <span>${esc(d.etiquetaCorta)}</span>
                    <span>${wmoInfo(d.maxWmo).ic}</span>
                  </div>
                  <div style="font-weight:700;color:#0c444a;">${Number(d.maxKt) || 0} kt · ${esc(d.cardinalDom)}</div>
                  <div style="color:var(--text-muted);">Ráfagas ${Number(d.maxGust) || 0} kt · F${Number(d.bf?.f) || 0}</div>
                  <div style="color:var(--text-muted);">${Number(d.minPres) || 0}–${Number(d.maxPres) || 0} hPa</div>
                </div>`
              )
              .join("")}
          </div>

          <div class="meteo15-disclaimer">
            <strong>Criterio marinero y aviso oficial:</strong> Este asistente tiene fines educativos y de planificación preliminar. Los días 1–3 ofrecen alta precisión; los días 8–15 son únicamente tendencia sinóptica. Antes de zarpar verificá siempre el pronóstico oficial del <strong>SMN</strong>, los avisos de <strong>Prefectura Naval Argentina</strong> y las mareas del <strong>SHN</strong>.
          </div>
        </div>
      `;
    }

    state.container.innerHTML = `
      <div class="meteo15-shell">
        <div class="meteo15-toolbar">
          <div class="meteo15-zone-controls">
            <label for="m15-zone-select" style="font-size:0.82rem;font-weight:800;color:var(--deep-lake);">Zona:</label>
            <select id="m15-zone-select" class="meteo15-zone-select">
              ${zonas.map((z) => `<option value="${esc(z.id)}" ${z.id === zona.id ? "selected" : ""}>${esc(z.nombre)}</option>`).join("")}
            </select>
            ${
              !esPredeterminada
                ? `<button id="m15-set-default" type="button" class="meteo15-pill">Fijar como predeterminada</button>`
                : `<span class="conf-badge conf-alta">✓ Zona predeterminada del perfil</span>`
            }
          </div>
          <div class="meteo15-zone-controls">
            <span class="meteo15-meta-status">${zona.lat.toFixed(2)}°, ${zona.lon.toFixed(2)}°</span>
            <button id="m15-refresh" type="button" class="btn btn-outline" style="padding:0.38rem 0.78rem;font-size:0.8rem;">Actualizar pronóstico</button>
          </div>
        </div>

        <!-- Bloque 1: Mapa Interactivo Windy.com -->
        <div class="meteo15-card">
          <div class="meteo15-card-head">
            <div>
              <h4>Mapa meteorológico interactivo (Windy · ECMWF + Isobaras)</h4>
              <p class="meteo15-card-sub">Activá las distintas capas para ver circulación bárica, frentes y olas sobre ${esc(zona.nombreCorto || zona.nombre)}</p>
            </div>
            <div class="meteo15-overlay-bar" role="group" aria-label="Capas del mapa Windy">
              ${OVERLAYS_WINDY.map(
                (ov) =>
                  `<button type="button" class="meteo15-pill ${state.overlay === ov.id ? "is-active" : ""}" data-m15-overlay="${esc(ov.id)}">${esc(ov.label)}</button>`
              ).join("")}
            </div>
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
            Tip de lectura: las líneas blancas son <strong>isobaras</strong> (igual presión). Cuando se juntan, aumenta el gradiente bárico y el viento se intensifica; en el Hemisferio Sur el viento gira horario alrededor de una Baja (B) y antihorario en una Alta (A).
          </p>
        </div>

        ${contenidoDatosHtml}
      </div>
    `;

    // Bind events
    const sel = state.container.querySelector("#m15-zone-select");
    if (sel) {
      sel.addEventListener("change", (e) => {
        state.zonaId = e.target.value;
        cargarYRenderizar(false);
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
    if (btnRef) {
      btnRef.addEventListener("click", () => cargarYRenderizar(true));
    }

    const btnReint = state.container.querySelector("#m15-reintentar");
    if (btnReint) {
      btnReint.addEventListener("click", () => cargarYRenderizar(true));
    }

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
        if (box) {
          box.innerHTML = `<strong>Lectura rápida:</strong> ${esc(HINTS_FILAS[k])}`;
        }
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
    if (btnBrief) {
      btnBrief.addEventListener("click", exportarBriefingPDF);
    }
  }

  async function cargarYRenderizar(forzar = false) {
    const zona = obtenerZonaActual();
    state.cargando = true;
    state.error = "";
    render();
    try {
      state.datos = await fetchDatos15Dias(zona, forzar);
    } catch (err) {
      state.datos = null;
      state.error = err.message || "Error al obtener pronóstico.";
    } finally {
      state.cargando = false;
      render();
    }
  }

  function montar(containerEl, { onAbrirTeoria } = {}) {
    state.container = containerEl;
    state.onAbrirTeoria = onAbrirTeoria || null;
    const zonaPerfil = window.HorizonteAuth?.getNavZone?.();
    if (zonaPerfil && (!state.datos || state.datos.zonaId !== zonaPerfil.id)) {
      state.zonaId = zonaPerfil.id;
    }
    if (!state.datos || state.datos.zonaId !== state.zonaId) {
      cargarYRenderizar(false);
    } else {
      render();
    }
  }

  function sincronizarZonaDesdePerfil(zona) {
    if (!zona) return;
    state.zonaId = zona.id;
    if (state.container && !state.container.hidden) {
      cargarYRenderizar(false);
    }
  }

  window.HorizonteMeteoAsistente = {
    montar,
    sincronizarZonaDesdePerfil
  };
})();
