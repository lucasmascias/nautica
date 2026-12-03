(() => {
  "use strict";

  // ============================================================================
  // Horizonte Náutico — Módulo de Meteorología Náutica del Río de la Plata
  // - Pronóstico horario multi-zona (San Isidro / Colonia / Montevideo) Open-Meteo
  // - Interpolación espacio-temporal suave (circular para dirección del viento)
  // - Rachas, Presión MSL, Lluvia/Tormenta WMO, Temperatura y Oleaje est. RdP
  // - Alertas rioplatenses automáticas (Pampero, Sudestada, Borneo, Rachas, Tormenta)
  // - Meteograma SVG + Tira horaria estilo Windguru
  // ============================================================================

  const ZONAS_METEO = [
    { id: "rio_superior", nombre: "San Isidro / Bs. As.", lat: -34.48, lon: -58.38 },
    { id: "rio_medio", nombre: "Colonia / La Plata", lat: -34.55, lon: -57.82 },
    { id: "rio_exterior", nombre: "Montevideo / Exterior", lat: -34.93, lon: -56.20 }
  ];

  const HOURLY_VARS =
    "wind_speed_10m,wind_gusts_10m,wind_direction_10m,pressure_msl,precipitation,precipitation_probability,weather_code,temperature_2m,cloud_cover";

  function normAng(a) {
    let v = Number(a) % 360;
    if (Number.isNaN(v)) return 0;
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
    const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    return dirs[Math.round(normAng(deg) / 22.5) % 16];
  }

  function decodificarWMO(code) {
    const c = Number(code);
    if (!Number.isFinite(c) || c === 0) return { icono: "☀️", texto: "Despejado", severidad: 0 };
    if (c === 1 || c === 2) return { icono: "⛅", texto: "Algo nublado", severidad: 0 };
    if (c === 3) return { icono: "☁️", texto: "Nublado", severidad: 0 };
    if (c === 45 || c === 48) return { icono: "🌫️", texto: "Niebla / bruma", severidad: 1 };
    if (c >= 51 && c <= 57) return { icono: "🌦️", texto: "Llovizna", severidad: 1 };
    if (c >= 61 && c <= 65) return { icono: "🌧️", texto: c >= 65 ? "Lluvia intensa" : "Lluvia", severidad: c >= 65 ? 2 : 1 };
    if (c >= 80 && c <= 82) return { icono: "🌧️", texto: c === 82 ? "Chaparrones fuertes" : "Chaparrones", severidad: c === 82 ? 2 : 1 };
    if (c >= 95) return { icono: "⛈️", texto: "Tormenta eléctrica", severidad: 3 };
    return { icono: "🌤️", texto: "Variable", severidad: 0 };
  }

  // Estimación empírica de altura significativa de ola (m) en el Río de la Plata según viento, dirección (fetch) y sector
  function estimarOlaRdP(kt, dirDeg, lon) {
    const v = Math.max(0, Number(kt) || 0);
    if (v < 4) return 0.1;
    // Fetch mayor con vientos del SE / E / S (entran desde el estuario exterior / océano)
    const d = normAng(dirDeg);
    const factorFetch =
      (d >= 95 && d <= 175) ? 1.28 :
      (d >= 175 && d <= 235) ? 1.12 :
      (d >= 45 && d < 95) ? 1.05 : 0.78;
    // Sector exterior (hacia Montevideo) tiene más profundidad y ola más desarrollada que Playa Honda
    const factorZona = lon > -57.2 ? 1.25 : lon > -57.95 ? 1.05 : 0.85;
    const h = 0.0042 * v * v * factorFetch * factorZona;
    return Number(Math.max(0.1, Math.min(3.5, h)).toFixed(1));
  }

  function colorVientoKt(kt) {
    if (kt < 6) return "#e0f2fe";
    if (kt < 12) return "#bae6fd";
    if (kt < 17) return "#bbf7d0";
    if (kt < 22) return "#fef08a";
    if (kt < 28) return "#fed7aa";
    return "#fecaca";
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

  async function fetchMetNorway3Zonas() {
    const MS_TO_KT = 1.943844;
    const reqs = ZONAS_METEO.map(async (meta) => {
      const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${meta.lat.toFixed(3)}&lon=${meta.lon.toFixed(3)}`;
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`MET.no HTTP ${resp.status}`);
      const json = await resp.json();
      const ts = json?.properties?.timeseries;
      if (!Array.isArray(ts) || !ts.length) throw new Error("Sin timeseries MET.no");

      const timesMs = [];
      const time = [];
      const wind_speed_10m = [];
      const wind_gusts_10m = [];
      const wind_direction_10m = [];
      const pressure_msl = [];
      const precipitation = [];
      const precipitation_probability = [];
      const weather_code = [];
      const temperature_2m = [];
      const cloud_cover = [];

      for (let i = 0; i < ts.length; i++) {
        const entry = ts[i];
        const det = entry?.data?.instant?.details;
        if (!det) continue;
        const ms = new Date(entry.time).getTime();
        const kt = Number((Number(det.wind_speed || 0) * MS_TO_KT).toFixed(1));
        const gustRaw = Number(det.wind_speed_of_gust);
        const gustKt = Number.isFinite(gustRaw)
          ? Number((gustRaw * MS_TO_KT).toFixed(1))
          : Number((kt * (kt >= 14 ? 1.32 : 1.24)).toFixed(1));
        const n1 = entry?.data?.next_1_hours;
        const n6 = entry?.data?.next_6_hours;
        const prec = Number(n1?.details?.precipitation_amount ?? (n6?.details?.precipitation_amount ? n6.details.precipitation_amount / 6 : 0));
        const sym = n1?.summary?.symbol_code || n6?.summary?.symbol_code || "";

        timesMs.push(ms);
        time.push(entry.time);
        wind_speed_10m.push(kt);
        wind_gusts_10m.push(Math.max(kt, gustKt));
        wind_direction_10m.push(Number(det.wind_from_direction ?? 135));
        pressure_msl.push(Number(det.air_pressure_at_sea_level ?? 1013.5));
        precipitation.push(Number(prec.toFixed(2)));
        precipitation_probability.push(prec > 0.1 ? 70 : 10);
        weather_code.push(symbolMetNoAWMO(sym));
        temperature_2m.push(Number(det.air_temperature ?? 20));
        cloud_cover.push(Number(det.cloud_area_fraction ?? 25));
      }

      return {
        ...meta,
        timesMs,
        hourly: {
          time,
          wind_speed_10m,
          wind_gusts_10m,
          wind_direction_10m,
          pressure_msl,
          precipitation,
          precipitation_probability,
          weather_code,
          temperature_2m,
          cloud_cover
        }
      };
    });

    const settled = await Promise.allSettled(reqs);
    const zonas = settled.filter((r) => r.status === "fulfilled" && r.value?.timesMs?.length).map((r) => r.value);
    if (!zonas.length) return null;
    return {
      fetchedAt: Date.now(),
      proveedor: "MET Norway (ECMWF · 3 zonas)",
      zonas,
      aviso: ""
    };
  }

  // Descarga pronóstico horario con redundancia automática: Open-Meteo -> MET Norway (ECMWF) -> Caché local
  async function fetchPronostico3Zonas() {
    const LS_KEY = "hn_meteo_cache_v2";
    try {
      const raw = window.localStorage.getItem(LS_KEY);
      if (raw) {
        const cached = JSON.parse(raw);
        if (cached?.zonas?.length && Date.now() - cached.fetchedAt < 25 * 60000) {
          return cached;
        }
      }
    } catch (_e) {
      // Ignorar errores de storage
    }

    const guardarCache = (obj) => {
      try {
        window.localStorage.setItem(LS_KEY, JSON.stringify(obj));
      } catch (_e) {}
      return obj;
    };

    const parseZonasOM = (json) => {
      const arr = Array.isArray(json) ? json : [json];
      const zonas = [];
      for (let i = 0; i < arr.length; i++) {
        const item = arr[i];
        if (!item?.hourly?.time?.length) continue;
        const meta = ZONAS_METEO[i] || { id: `zona_${i}`, nombre: "Río de la Plata", lat: item.latitude, lon: item.longitude };
        const timesMs = item.hourly.time.map((t) => new Date(t).getTime());
        zonas.push({
          ...meta,
          timesMs,
          hourly: item.hourly
        });
      }
      return zonas;
    };

    // 1. Intentar Open-Meteo (3 zonas)
    try {
      const lats = ZONAS_METEO.map((z) => z.lat.toFixed(2)).join(",");
      const lons = ZONAS_METEO.map((z) => z.lon.toFixed(2)).join(",");
      const urlMulti =
        `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}` +
        `&hourly=${HOURLY_VARS}&wind_speed_unit=kn&timezone=auto&forecast_days=14`;
      const resp = await fetch(urlMulti);
      if (resp.ok) {
        const json = await resp.json();
        if (!json?.error) {
          const zonas = parseZonasOM(json);
          if (zonas.length) {
            return guardarCache({ fetchedAt: Date.now(), proveedor: "Open-Meteo (3 zonas)", zonas, aviso: "" });
          }
        }
      }
    } catch (_e) {
      // Continuar con respaldo MET Norway
    }

    // 2. Respaldo oficial automático: MET Norway (ECMWF · 3 zonas del Río de la Plata)
    try {
      const metNo = await fetchMetNorway3Zonas();
      if (metNo?.zonas?.length) {
        return guardarCache(metNo);
      }
    } catch (_e2) {
      // Continuar a fallback final
    }

    return {
      fetchedAt: Date.now(),
      proveedor: "Referencia (offline)",
      zonas: [],
      aviso: "No se pudo conectar con los servidores meteorológicos en este instante; usando viento de referencia (SE 12 kt). Podés reintentar o usar Escenario ficticio."
    };
  }

  function muestrearZonaEnTiempo(zona, targetMs) {
    const times = zona.timesMs;
    const h = zona.hourly;
    const n = times.length;
    if (!n) return null;

    let i0 = 0;
    let i1 = 0;
    let frac = 0;
    let fueraRango = false;

    if (targetMs <= times[0]) {
      i0 = 0; i1 = 0;
      if (times[0] - targetMs > 18 * 3600000) fueraRango = true;
    } else if (targetMs >= times[n - 1]) {
      i0 = n - 1; i1 = n - 1;
      if (targetMs - times[n - 1] > 18 * 3600000) fueraRango = true;
    } else {
      // Búsqueda binaria rápida
      let lo = 0, hi = n - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (times[mid] <= targetMs) lo = mid;
        else hi = mid;
      }
      i0 = lo;
      i1 = hi;
      const span = times[i1] - times[i0];
      frac = span > 0 ? (targetMs - times[i0]) / span : 0;
    }

    const lerpArr = (arr, defVal) => {
      if (!arr) return defVal;
      const v0 = Number(arr[i0]);
      const v1 = Number(arr[i1]);
      if (!Number.isFinite(v0) && !Number.isFinite(v1)) return defVal;
      if (!Number.isFinite(v1)) return v0;
      if (!Number.isFinite(v0)) return v1;
      return v0 + (v1 - v0) * frac;
    };

    const kt = lerpArr(h.wind_speed_10m, 12);
    const gusts = Math.max(kt, lerpArr(h.wind_gusts_10m, kt * 1.25));
    const d0 = Number(h.wind_direction_10m?.[i0] ?? 135);
    const d1 = Number(h.wind_direction_10m?.[i1] ?? d0);
    const dir = lerpAng(d0, d1, frac);
    const pressure = lerpArr(h.pressure_msl, 1013.5);
    const precip = lerpArr(h.precipitation, 0);
    const probPrecip = lerpArr(h.precipitation_probability, 0);
    const temp = lerpArr(h.temperature_2m, 20);
    const cloud = lerpArr(h.cloud_cover, 25);
    const wmoIdx = frac >= 0.5 ? i1 : i0;
    const weatherCode = Number(h.weather_code?.[wmoIdx] ?? 0);

    return { kt, gusts, dir, pressure, precip, probPrecip, temp, cloud, weatherCode, fueraRango };
  }

  // Interpolación espacio-temporal completa (3 zonas + hora exacta + evolución en modo ficticio)
  function consultarMeteo(cache, lat, lon, fecha, modo, ficticio, fechaBaseFicticio) {
    const dt = fecha instanceof Date ? fecha : new Date(fecha);
    if (modo === "ficticio" && ficticio) {
      const baseMs = fechaBaseFicticio instanceof Date ? fechaBaseFicticio.getTime() : dt.getTime();
      const horasTransc = (dt.getTime() - baseMs) / 3600000;
      const borneo = Number(ficticio.borneoDegH || 0);
      const deltaKt = Number(ficticio.deltaKtH || 0);
      const dir = Math.round(normAng(Number(ficticio.vientoDir || 135) + borneo * horasTransc));
      const kt = Number(Math.max(0, Math.min(60, Number(ficticio.vientoKt || 12) + deltaKt * horasTransc)).toFixed(1));
      const gusts = Number((kt * 1.22).toFixed(1));
      const ola = estimarOlaRdP(kt, dir, lon);
      const wmo = decodificarWMO(0);
      return {
        dir,
        cardinal: cardinal(dir),
        kt,
        gusts,
        pressure: 1014.0,
        precip: 0,
        probPrecip: 0,
        temp: 21,
        cloud: 20,
        weatherCode: 0,
        climaIcono: wmo.icono,
        climaTexto: wmo.texto,
        ola_m: ola,
        fuente: borneo || deltaKt ? "Ficticio (evolutivo)" : "Escenario ficticio",
        fueraRango: false
      };
    }

    const zonas = cache?.zonas || [];
    if (!zonas.length) {
      const ola = estimarOlaRdP(12, 135, lon);
      const wmo = decodificarWMO(1);
      return {
        dir: 135,
        cardinal: "SE",
        kt: 12.0,
        gusts: 15.0,
        pressure: 1014.0,
        precip: 0,
        probPrecip: 10,
        temp: 20,
        cloud: 30,
        weatherCode: 1,
        climaIcono: wmo.icono,
        climaTexto: wmo.texto,
        ola_m: ola,
        fuente: "Referencia (offline)",
        fueraRango: false
      };
    }

    const targetMs = dt.getTime();
    if (zonas.length === 1) {
      const m = muestrearZonaEnTiempo(zonas[0], targetMs);
      const wmo = decodificarWMO(m.weatherCode);
      return {
        dir: Math.round(m.dir),
        cardinal: cardinal(m.dir),
        kt: Number(m.kt.toFixed(1)),
        gusts: Number(m.gusts.toFixed(1)),
        pressure: Number(m.pressure.toFixed(1)),
        precip: Number(m.precip.toFixed(1)),
        probPrecip: Math.round(m.probPrecip),
        temp: Number(m.temp.toFixed(1)),
        cloud: Math.round(m.cloud),
        weatherCode: m.weatherCode,
        climaIcono: wmo.icono,
        climaTexto: wmo.texto,
        ola_m: estimarOlaRdP(m.kt, m.dir, lon),
        fuente: "Open-Meteo real",
        fueraRango: m.fueraRango
      };
    }

    // Ponderación espacial IDW entre las 3 zonas (San Isidro / Colonia / Montevideo)
    let sumW = 0, sumKt = 0, sumGust = 0, sumSin = 0, sumCos = 0, sumPres = 0, sumPrec = 0, sumProb = 0, sumTemp = 0, sumCloud = 0;
    let maxWmo = 0;
    let fueraRango = false;

    for (let i = 0; i < zonas.length; i++) {
      const z = zonas[i];
      const m = muestrearZonaEnTiempo(z, targetMs);
      if (!m) continue;
      if (m.fueraRango) fueraRango = true;
      const d = Math.hypot((lat - z.lat) * 60, (lon - z.lon) * 60 * Math.cos(lat * Math.PI / 180));
      const w = 1 / Math.pow(Math.max(1.5, d), 2);
      sumW += w;
      sumKt += w * m.kt;
      sumGust += w * m.gusts;
      sumSin += w * Math.sin((m.dir * Math.PI) / 180);
      sumCos += w * Math.cos((m.dir * Math.PI) / 180);
      sumPres += w * m.pressure;
      sumPrec += w * m.precip;
      sumProb += w * m.probPrecip;
      sumTemp += w * m.temp;
      sumCloud += w * m.cloud;
      if (m.weatherCode > maxWmo && d < 38) maxWmo = m.weatherCode;
    }

    const dir = normAng((Math.atan2(sumSin, sumCos) * 180) / Math.PI);
    const kt = sumW > 0 ? sumKt / sumW : 12;
    const gusts = sumW > 0 ? sumGust / sumW : 15;
    const wmo = decodificarWMO(maxWmo);

    return {
      dir: Math.round(dir),
      cardinal: cardinal(dir),
      kt: Number(kt.toFixed(1)),
      gusts: Number(gusts.toFixed(1)),
      pressure: Number((sumPres / sumW).toFixed(1)),
      precip: Number((sumPrec / sumW).toFixed(1)),
      probPrecip: Math.round(sumProb / sumW),
      temp: Number((sumTemp / sumW).toFixed(1)),
      cloud: Math.round(sumCloud / sumW),
      weatherCode: maxWmo,
      climaIcono: wmo.icono,
      climaTexto: wmo.texto,
      ola_m: estimarOlaRdP(kt, dir, lon),
      fuente: cache?.proveedor || "Pronóstico real (3 zonas)",
      fueraRango
    };
  }

  // Genera serie horaria del meteograma siguiendo la posición del barco a lo largo del viaje
  function generarSerieMeteograma({ cache, waypoints, piernas, fechaZarpada, modo, ficticio }) {
    const inicio = fechaZarpada instanceof Date ? fechaZarpada : new Date();
    const duracionH = (piernas || []).reduce((acc, p) => acc + (p.duracion_h || 0), 0);
    const ventanaH = Math.min(48, Math.max(16, Math.ceil(duracionH) + 4));
    const pasoH = ventanaH > 26 ? 2 : 1;

    const posEnHora = (dtMs) => {
      if (piernas && piernas.length) {
        for (let i = 0; i < piernas.length; i++) {
          const p = piernas[i];
          const t0 = p.hora_salida.getTime();
          const t1 = p.eta.getTime();
          if (dtMs <= t0) return { lat: p.desde.lat, lon: p.desde.lon };
          if (dtMs <= t1 && t1 > t0) {
            const f = (dtMs - t0) / (t1 - t0);
            return { lat: p.desde.lat + (p.hasta.lat - p.desde.lat) * f, lon: p.desde.lon + (p.hasta.lon - p.desde.lon) * f };
          }
        }
        const ult = piernas[piernas.length - 1];
        return { lat: ult.hasta.lat, lon: ult.hasta.lon };
      }
      if (waypoints && waypoints.length) {
        return { lat: waypoints[0].lat, lon: waypoints[0].lon };
      }
      return { lat: -34.55, lon: -58.10 };
    };

    const inicioMs = inicio.getTime();
    const finViajeMs = inicioMs + duracionH * 3600000;
    const serie = [];

    for (let hOff = -1; hOff <= ventanaH; hOff += pasoH) {
      const dt = new Date(inicioMs + hOff * 3600000);
      const pos = posEnHora(dt.getTime());
      const met = consultarMeteo(cache, pos.lat, pos.lon, dt, modo, ficticio, inicio);
      const pad = (n) => String(n).padStart(2, "0");
      serie.push({
        horasRel: hOff,
        fecha: dt,
        hora: `${pad(dt.getHours())}:${pad(dt.getMinutes())}`,
        diaCorto: `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}`,
        enViaje: duracionH > 0 ? (dt.getTime() >= inicioMs - 1800000 && dt.getTime() <= finViajeMs + 1800000) : (hOff >= 0 && hOff <= 8),
        ...met
      });
    }

    // Calcular tendencia barométrica en cada punto (respecto a 3 horas antes)
    for (let i = 0; i < serie.length; i++) {
      const prevIdx = Math.max(0, i - Math.round(3 / pasoH));
      const dp = serie[i].pressure - serie[prevIdx].pressure;
      serie[i].tendenciaPresion = dp <= -1.2 ? "baja" : dp >= 1.2 ? "sube" : "estable";
      serie[i].dp3h = Number(dp.toFixed(1));
    }

    return serie;
  }

  // Alertas meteorológicas rioplatenses automáticas (Pampero, Sudestada, Borneo, Rachas, Tormenta)
  function analizarAlertasMeteo(serie) {
    if (!serie || !serie.length) return [];
    const viaje = serie.filter((x) => x.enViaje);
    const muestra = viaje.length >= 2 ? viaje : serie;
    const alertas = [];

    // 1. Tormenta eléctrica
    const torm = muestra.find((x) => x.weatherCode >= 95);
    if (torm) {
      alertas.push({
        nivel: "peligro",
        codigo: "tormenta",
        titulo: "⛈️ Tormenta eléctrica prevista",
        texto: `Actividad eléctrica estimada alrededor de las ${torm.hora} hs (ráfagas ${torm.gusts} kt). Evaluar postergar zarpada o planificar puerto de abrigo.`
      });
    }

    // 2. Pampero / Frente frío (caída de presión >= 3 hPa o salto rápido a SW/S)
    let minDp = 0;
    let horaBaja = "";
    for (let i = 1; i < muestra.length; i++) {
      const prev = muestra[Math.max(0, i - 4)];
      const dp = muestra[i].pressure - prev.pressure;
      if (dp < minDp) {
        minDp = dp;
        horaBaja = muestra[i].hora;
      }
    }
    const rotaASW = muestra.some((x, idx) => {
      if (idx === 0) return false;
      const ant = muestra[idx - 1];
      const entraSW = x.dir >= 185 && x.dir <= 255 && x.kt >= 14;
      const veniaNorte = ant.dir <= 90 || ant.dir >= 310;
      return entraSW && (veniaNorte || Math.abs(diffAng(x.dir, ant.dir)) >= 45);
    });
    if (minDp <= -3.0 || rotaASW) {
      alertas.push({
        nivel: "peligro",
        codigo: "pampero",
        titulo: "🌬️ Posible entrada de Frente Frío / Pampero",
        texto: `Caída barométrica (${minDp.toFixed(1)} hPa${horaBaja ? ` hacia las ${horaBaja} hs` : ""}) y/o rotación marcada hacia el SW/S. Atento a ráfagas súbitas y bajante del río.`
      });
    }

    // 3. Sudestada (viento SE 105°-165° sostenido >= 17 kt)
    const sudestadaPts = muestra.filter((x) => x.dir >= 105 && x.dir <= 165 && x.kt >= 17);
    if (sudestadaPts.length >= 2) {
      const maxSE = Math.max(...sudestadaPts.map((x) => x.kt));
      alertas.push({
        nivel: "precaucion",
        codigo: "sudestada",
        titulo: "🌊 Condición de Sudestada (SE sostenido)",
        texto: `Viento del SE de hasta ${maxSE} kt: esperar ola corta incómoda y crecida extraordinaria del Río de la Plata (+0,5 a +1,2 m sobre tabla).`,
        sugerirMareaMeteo: 0.7
      });
    }

    // 4. Rachas fuertes (>= 24 kt)
    const maxGustObj = muestra.reduce((a, b) => (b.gusts > a.gusts ? b : a), muestra[0]);
    if (maxGustObj && maxGustObj.gusts >= 24) {
      alertas.push({
        nivel: maxGustObj.gusts >= 30 ? "peligro" : "precaucion",
        codigo: "rachas",
        titulo: `💨 Ráfagas fuertes de hasta ${maxGustObj.gusts} kt`,
        texto: `Pico previsto cerca de las ${maxGustObj.hora} hs (${maxGustObj.cardinal}, ola est. ${maxGustObj.ola_m} m). Preparar maniobra de rizos y líneas de vida.`
      });
    }

    // 5. Borneo importante (>= 35° entre inicio y fin o máximo desvío en el viaje)
    if (muestra.length >= 2) {
      const d0 = muestra[0].dir;
      let maxRot = 0;
      let ptMax = muestra[0];
      muestra.forEach((x) => {
        const d = Math.abs(diffAng(x.dir, d0));
        if (d > maxRot) {
          maxRot = d;
          ptMax = x;
        }
      });
      if (maxRot >= 35) {
        const sentido = diffAng(ptMax.dir, d0) >= 0 ? "a derecha (horario)" : "a izquierda (antihorario)";
        alertas.push({
          nivel: "info",
          codigo: "borneo",
          titulo: `🧭 Borneo de viento previsto (${Math.round(maxRot)}° ${sentido})`,
          texto: `Arranca del ${muestra[0].cardinal} (${muestra[0].dir}°) y rota hacia el ${ptMax.cardinal} (${ptMax.dir}°) para las ${ptMax.hora} hs. Clave para planificar tus bordejos.`
        });
      }
    }

    // 6. Calma prevista (< 5 kt)
    const calma = muestra.find((x) => x.kt < 5);
    if (calma) {
      alertas.push({
        nivel: "info",
        codigo: "calma",
        titulo: "⛽ Ventana de calma prevista",
        texto: `El viento cae a ${calma.kt} kt cerca de las ${calma.hora} hs. Verificar autonomía de gasoil para motor auxiliar.`
      });
    }

    return alertas;
  }

  function escHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Meteograma SVG (Viento sostenido + Rachas + Presión atmosférica)
  function renderMeteogramaSVG(serie) {
    if (!serie || serie.length < 2) return "";
    const W = 780;
    const H = 148;
    const padL = 38;
    const padR = 44;
    const padT = 16;
    const padB = 24;

    const maxW = Math.max(25, Math.ceil(Math.max(...serie.map((s) => s.gusts)) / 5) * 5 + 5);
    const presVals = serie.map((s) => s.pressure);
    const minP = Math.floor(Math.min(...presVals) - 2);
    const maxP = Math.ceil(Math.max(...presVals) + 2);
    const spanP = Math.max(6, maxP - minP);

    const xOf = (i) => padL + (i / (serie.length - 1)) * (W - padL - padR);
    const yW = (kt) => padT + ((maxW - kt) / maxW) * (H - padT - padB);
    const yP = (p) => padT + ((maxP - p) / spanP) * (H - padT - padB);

    const pathKt = serie.map((s, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yW(s.kt).toFixed(1)}`).join(" ");
    const areaKt = `${pathKt} L ${xOf(serie.length - 1).toFixed(1)} ${(H - padB).toFixed(1)} L ${xOf(0).toFixed(1)} ${(H - padB).toFixed(1)} Z`;
    const pathGust = serie.map((s, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yW(s.gusts).toFixed(1)}`).join(" ");
    const pathPres = serie.map((s, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yP(s.pressure).toFixed(1)}`).join(" ");

    // Sombreado de la ventana del viaje
    const idxStart = serie.findIndex((s) => s.enViaje);
    let idxEnd = idxStart;
    for (let i = serie.length - 1; i >= 0; i--) {
      if (serie[i].enViaje) { idxEnd = i; break; }
    }
    const viajeRect =
      idxStart >= 0 && idxEnd > idxStart
        ? `<rect x="${xOf(idxStart).toFixed(1)}" y="${padT}" width="${(xOf(idxEnd) - xOf(idxStart)).toFixed(1)}" height="${H - padT - padB}" fill="rgba(234,112,25,0.08)" stroke="rgba(234,112,25,0.28)" stroke-dasharray="3 3"/>`
        : "";

    const pasoLbl = Math.max(1, Math.ceil(serie.length / 10));
    const xTicks = serie
      .map((s, i) =>
        i % pasoLbl === 0
          ? `<line x1="${xOf(i).toFixed(1)}" y1="${padT}" x2="${xOf(i).toFixed(1)}" y2="${H - padB}" stroke="#e2e8f0"/><text x="${xOf(i).toFixed(1)}" y="${H - 7}" text-anchor="middle" font-size="9" fill="#64748b">${escHtml(s.hora)}</text>`
          : ""
      )
      .join("");

    return `
      <svg viewBox="0 0 ${W} ${H}" class="plan-tide-svg">
        ${xTicks}
        ${viajeRect}
        <text x="${padL - 5}" y="${padT + 4}" text-anchor="end" font-size="9" fill="#0369a1">${maxW}kt</text>
        <text x="${padL - 5}" y="${yW(maxW / 2).toFixed(1)}" text-anchor="end" font-size="9" fill="#0369a1">${Math.round(maxW / 2)}kt</text>
        <text x="${padL - 5}" y="${H - padB}" text-anchor="end" font-size="9" fill="#0369a1">0kt</text>
        <text x="${W - padR + 5}" y="${padT + 4}" text-anchor="start" font-size="9" fill="#7c3aed">${maxP}hPa</text>
        <text x="${W - padR + 5}" y="${H - padB}" text-anchor="start" font-size="9" fill="#7c3aed">${minP}hPa</text>
        <path d="${areaKt}" fill="rgba(2,132,199,0.13)"/>
        <path d="${pathKt}" fill="none" stroke="#0284c7" stroke-width="2.3"/>
        <path d="${pathGust}" fill="none" stroke="#ea580c" stroke-width="1.6" stroke-dasharray="4 3"/>
        <path d="${pathPres}" fill="none" stroke="#7c3aed" stroke-width="1.7" opacity="0.85"/>
      </svg>`;
  }

  // Tira horaria estilo Windguru
  function renderTablaWindguruHTML(serie) {
    if (!serie || !serie.length) return "";
    const cols = serie.slice(0, 20);
    const thHoras = cols.map((c) => `<th class="${c.enViaje ? "is-trip" : ""}">${escHtml(c.hora)}<br><small>${escHtml(c.diaCorto)}</small></th>`).join("");
    const tdKt = cols.map((c) => `<td style="background:${colorVientoKt(c.kt)};font-weight:800;">${Math.round(Number(c.kt) || 0)}</td>`).join("");
    const tdGust = cols.map((c) => `<td style="background:${colorVientoKt(c.gusts)};">${Math.round(Number(c.gusts) || 0)}</td>`).join("");
    const tdDir = cols
      .map(
        (c) => `<td><div class="wg-dir"><svg width="14" height="14" viewBox="0 0 24 24" style="transform:rotate(${Math.round(Number(c.dir) || 0)}deg)"><line x1="12" y1="3" x2="12" y2="21" stroke="#0f172a" stroke-width="2.6" stroke-linecap="round"/><polyline points="7 16 12 21 17 16" fill="none" stroke="#0f172a" stroke-width="2.6"/></svg><span>${escHtml(c.cardinal)}</span></div></td>`
      )
      .join("");
    const tdPres = cols
      .map((c) => {
        const fl = c.tendenciaPresion === "baja" ? "↘" : c.tendenciaPresion === "sube" ? "↗" : "→";
        const col = c.tendenciaPresion === "baja" ? "#b91c1c" : c.tendenciaPresion === "sube" ? "#15803d" : "#475569";
        return `<td style="color:${col};font-weight:600;">${Math.round(Number(c.pressure) || 1013)}<small>${fl}</small></td>`;
      })
      .join("");
    const tdClima = cols.map((c) => {
      const prec = Number(c.precip) || 0;
      return `<td title="${escHtml(c.climaTexto)} (${prec} mm)">${escHtml(c.climaIcono)}${prec >= 0.3 ? `<br><small>${prec}mm</small>` : ""}</td>`;
    }).join("");
    const tdOla = cols.map((c) => `<td>${(Number(c.ola_m) || 0).toFixed(1)}</td>`).join("");
    const tdTemp = cols.map((c) => `<td>${Math.round(Number(c.temp) || 0)}°</td>`).join("");

    return `
      <div class="wg-scroll">
        <table class="wg-table">
          <thead><tr><th>Hora</th>${thHoras}</tr></thead>
          <tbody>
            <tr><th>Viento (kt)</th>${tdKt}</tr>
            <tr><th>Ráfagas (kt)</th>${tdGust}</tr>
            <tr><th>Dirección</th>${tdDir}</tr>
            <tr><th>Presión (hPa)</th>${tdPres}</tr>
            <tr><th>Clima / Lluvia</th>${tdClima}</tr>
            <tr><th>Ola est. (m)</th>${tdOla}</tr>
            <tr><th>Temp (°C)</th>${tdTemp}</tr>
          </tbody>
        </table>
      </div>`;
  }

  window.HorizonteMeteo = {
    ZONAS_METEO,
    fetchPronostico3Zonas,
    consultarMeteo,
    generarSerieMeteograma,
    analizarAlertasMeteo,
    renderMeteogramaSVG,
    renderTablaWindguruHTML,
    estimarOlaRdP,
    decodificarWMO
  };
})();
