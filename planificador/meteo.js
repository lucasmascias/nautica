(() => {
  "use strict";

  // ============================================================================
  // Horizonte Náutico — Módulo de Meteorología Náutica del Planificador
  // Conectado al motor unificado HorizonteMeteoCore (5 modelos: ECMWF, GFS, ICON, GEM, MET.no):
  // - Pronóstico multi-modelo en 3 zonas del RdP (San Isidro / Colonia / Montevideo)
  // - Modos de cálculo: Consenso, Conservador (Peor modelo) o Modelo individual
  // - Interpolación espacio-temporal IDW + circular para dirección del viento
  // - Índice de acuerdo / dispersión entre modelos y alertas de divergencia
  // - Meteograma SVG con banda de incertidumbre + Tira horaria estilo Windguru
  // ============================================================================

  const ZONAS_METEO = [
    { id: "rio_superior", nombre: "San Isidro / Bs. As.", lat: -34.48, lon: -58.38 },
    { id: "rio_medio", nombre: "Colonia / La Plata", lat: -34.55, lon: -57.82 },
    { id: "rio_exterior", nombre: "Montevideo / Exterior", lat: -34.93, lon: -56.20 }
  ];

  const getCore = () => window.HorizonteMeteoCore;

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
    const C = getCore();
    if (C) {
      const info = C.wmoInfo(code);
      return { icono: info.ic, texto: info.txt, severidad: info.severidad };
    }
    const c = Number(code);
    if (!Number.isFinite(c) || c === 0) return { icono: "☀️", texto: "Despejado", severidad: 0 };
    if (c <= 2) return { icono: "⛅", texto: "Algo nublado", severidad: 0 };
    if (c === 3) return { icono: "☁️", texto: "Nublado", severidad: 0 };
    if (c === 45 || c === 48) return { icono: "🌫️", texto: "Niebla / bruma", severidad: 1 };
    if (c >= 51 && c <= 57) return { icono: "🌦️", texto: "Llovizna", severidad: 1 };
    if (c >= 61 && c <= 65) return { icono: "🌧️", texto: c >= 65 ? "Lluvia intensa" : "Lluvia", severidad: c >= 65 ? 2 : 1 };
    if (c >= 80 && c <= 82) return { icono: "🌧️", texto: "Chaparrones", severidad: 1 };
    if (c >= 95) return { icono: "⛈️", texto: "Tormenta eléctrica", severidad: 3 };
    return { icono: "🌤️", texto: "Variable", severidad: 0 };
  }

  function estimarOlaRdP(kt, dirDeg, lon) {
    const C = getCore();
    if (C) return C.estimarOlaRdP(kt, dirDeg, lon);
    const v = Math.max(0, Number(kt) || 0);
    if (v < 4) return 0.1;
    const d = normAng(dirDeg);
    const factorFetch =
      d >= 95 && d <= 175 ? 1.28 : d >= 175 && d <= 235 ? 1.12 : d >= 45 && d < 95 ? 1.05 : 0.78;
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

  function escHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Descarga pronóstico multi-modelo (5 fuentes) en las 3 zonas del RdP usando el core compartido
  async function fetchPronostico3Zonas(forzar = false) {
    const C = getCore();
    if (C && typeof C.fetchPronosticoMultiModelo === "function") {
      try {
        const reqs = ZONAS_METEO.map(async (meta) => {
          const data = await C.fetchPronosticoMultiModelo(meta.lat, meta.lon, {
            forzar,
            esRioPlata: true,
            zonaId: meta.id,
            dias: 14
          });
          const puntos = data?.puntos || [];
          const timesMs = puntos.map((p) => p.ms);
          return {
            ...meta,
            timesMs,
            puntos,
            modelosActivos: data?.modelosActivos || [],
            proveedor: data?.proveedor || "Multi-Modelo"
          };
        });

        const settled = await Promise.allSettled(reqs);
        const zonas = settled
          .filter((r) => r.status === "fulfilled" && r.value?.timesMs?.length)
          .map((r) => r.value);

        if (zonas.length) {
          return {
            fetchedAt: Date.now(),
            proveedor: zonas[0].proveedor || "Multi-Modelo (5 fuentes)",
            modelosActivos: zonas[0].modelosActivos || [],
            zonas,
            aviso: ""
          };
        }
      } catch {
        // continuar al fallback offline
      }
    }

    return {
      fetchedAt: Date.now(),
      proveedor: "Referencia (offline)",
      modelosActivos: [],
      zonas: [],
      aviso: "No se pudo conectar con los servidores meteorológicos en este instante; usando viento de referencia (SE 12 kt). Podés reintentar o usar Escenario ficticio."
    };
  }

  function muestrearZonaEnTiempo(zona, targetMs, modeloModo = "consenso") {
    const times = zona.timesMs;
    const pts = zona.puntos;
    const n = times?.length || 0;
    if (!n || !pts?.length) return null;

    let i0 = 0;
    let i1 = 0;
    let frac = 0;
    let fueraRango = false;

    if (targetMs <= times[0]) {
      i0 = 0;
      i1 = 0;
      if (times[0] - targetMs > 18 * 3600000) fueraRango = true;
    } else if (targetMs >= times[n - 1]) {
      i0 = n - 1;
      i1 = n - 1;
      if (targetMs - times[n - 1] > 18 * 3600000) fueraRango = true;
    } else {
      let lo = 0;
      let hi = n - 1;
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

    const C = getCore();
    const p0 = C ? C.obtenerPuntoEnModo(pts[i0], modeloModo) : pts[i0];
    const p1 = C ? C.obtenerPuntoEnModo(pts[i1], modeloModo) : pts[i1];
    const lerp = (a, b, defVal) => {
      const v0 = Number(a);
      const v1 = Number(b);
      if (!Number.isFinite(v0) && !Number.isFinite(v1)) return defVal;
      if (!Number.isFinite(v1)) return v0;
      if (!Number.isFinite(v0)) return v1;
      return v0 + (v1 - v0) * frac;
    };

    const kt = lerp(p0.kt, p1.kt, 12);
    const gusts = Math.max(kt, lerp(p0.gusts, p1.gusts, kt * 1.25));
    const dir = lerpAng(p0.dir ?? 135, p1.dir ?? p0.dir ?? 135, frac);
    const pressure = lerp(p0.pressure, p1.pressure, 1013.5);
    const precip = lerp(p0.precip, p1.precip, 0);
    const temp = lerp(p0.temp, p1.temp, 20);
    const cloud = lerp(p0.cloud, p1.cloud, 25);
    const ref = frac >= 0.5 ? p1 : p0;

    return {
      kt,
      gusts,
      dir,
      ktMin: lerp(p0.ktMin ?? p0.kt, p1.ktMin ?? p1.kt, kt),
      ktMax: lerp(p0.ktMax ?? p0.kt, p1.ktMax ?? p1.kt, kt),
      ktSpread: lerp(p0.ktSpread ?? 0, p1.ktSpread ?? 0, 0),
      dirSpread: lerp(p0.dirSpread ?? 0, p1.dirSpread ?? 0, 0),
      ktWorst: lerp(p0.ktWorst ?? p0.kt, p1.ktWorst ?? p1.kt, kt),
      gustWorst: lerp(p0.gustWorst ?? p0.gusts, p1.gustWorst ?? p1.gusts, gusts),
      acuerdo: ref.acuerdo || "alto",
      acuerdoScore: Math.round(lerp(p0.acuerdoScore ?? 80, p1.acuerdoScore ?? 80, 80)),
      modelosCount: Math.max(p0.modelosCount || 1, p1.modelosCount || 1),
      pressure,
      dp3h: lerp(p0.dp3h ?? 0, p1.dp3h ?? 0, 0),
      precip,
      probPrecip: precip >= 0.5 ? 75 : precip >= 0.1 ? 40 : 10,
      temp,
      cloud,
      weatherCode: Number(ref.wmo ?? 0),
      esDia: Boolean(ref.esDia),
      fueraRango
    };
  }

  // Interpolación espacio-temporal completa (3 zonas + modo multi-modelo + evolución ficticia)
  function consultarMeteo(cache, lat, lon, fecha, modo, ficticio, fechaBaseFicticio, modeloModo = "consenso") {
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
        ktMin: kt,
        ktMax: kt,
        ktSpread: 0,
        dirSpread: 0,
        ktWorst: kt,
        gustWorst: gusts,
        acuerdo: "alto",
        acuerdoScore: 100,
        modelosCount: 1,
        pressure: 1014.0,
        dp3h: 0,
        precip: 0,
        probPrecip: 0,
        temp: 21,
        cloud: 20,
        weatherCode: 0,
        climaIcono: wmo.icono,
        climaTexto: wmo.texto,
        ola_m: ola,
        esDia: true,
        fuente: borneo || deltaKt ? "Ficticio (evolutivo)" : "Escenario ficticio",
        modeloModo: "ficticio",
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
        ktMin: 12.0,
        ktMax: 12.0,
        ktSpread: 0,
        dirSpread: 0,
        ktWorst: 12.0,
        gustWorst: 15.0,
        acuerdo: "unico",
        acuerdoScore: 60,
        modelosCount: 0,
        pressure: 1014.0,
        dp3h: 0,
        precip: 0,
        probPrecip: 10,
        temp: 20,
        cloud: 30,
        weatherCode: 1,
        climaIcono: wmo.icono,
        climaTexto: wmo.texto,
        ola_m: ola,
        esDia: true,
        fuente: "Referencia (offline)",
        modeloModo,
        fueraRango: false
      };
    }

    const targetMs = dt.getTime();
    let sumW = 0,
      sumKt = 0,
      sumGust = 0,
      sumKtMin = 0,
      sumKtMax = 0,
      sumKtSpread = 0,
      sumDirSpread = 0,
      sumKtWorst = 0,
      sumGustWorst = 0,
      sumAcuerdo = 0,
      sumSin = 0,
      sumCos = 0,
      sumPres = 0,
      sumDp3h = 0,
      sumPrec = 0,
      sumProb = 0,
      sumTemp = 0,
      sumCloud = 0;
    let maxWmo = 0;
    let maxModelos = 1;
    let fueraRango = false;
    let hayDiverg = false;
    let esDia = true;

    for (let i = 0; i < zonas.length; i++) {
      const z = zonas[i];
      const m = muestrearZonaEnTiempo(z, targetMs, modeloModo);
      if (!m) continue;
      if (m.fueraRango) fueraRango = true;
      const d = Math.hypot((lat - z.lat) * 60, (lon - z.lon) * 60 * Math.cos((lat * Math.PI) / 180));
      const w = 1 / Math.pow(Math.max(1.5, d), 2);
      sumW += w;
      sumKt += w * m.kt;
      sumGust += w * m.gusts;
      sumKtMin += w * m.ktMin;
      sumKtMax += w * m.ktMax;
      sumKtSpread += w * m.ktSpread;
      sumDirSpread += w * m.dirSpread;
      sumKtWorst += w * m.ktWorst;
      sumGustWorst += w * m.gustWorst;
      sumAcuerdo += w * m.acuerdoScore;
      sumSin += w * Math.sin((m.dir * Math.PI) / 180);
      sumCos += w * Math.cos((m.dir * Math.PI) / 180);
      sumPres += w * m.pressure;
      sumDp3h += w * m.dp3h;
      sumPrec += w * m.precip;
      sumProb += w * m.probPrecip;
      sumTemp += w * m.temp;
      sumCloud += w * m.cloud;
      if (m.weatherCode > maxWmo && d < 42) maxWmo = m.weatherCode;
      if (m.modelosCount > maxModelos) maxModelos = m.modelosCount;
      if (m.acuerdo === "divergencia" && d < 35) hayDiverg = true;
      if (i === 0) esDia = m.esDia;
    }

    const dir = normAng((Math.atan2(sumSin, sumCos) * 180) / Math.PI);
    const kt = sumW > 0 ? sumKt / sumW : 12;
    const gusts = sumW > 0 ? sumGust / sumW : 15;
    const ktSpread = sumW > 0 ? Number((sumKtSpread / sumW).toFixed(1)) : 0;
    const dirSpread = sumW > 0 ? Math.round(sumDirSpread / sumW) : 0;
    const acuerdoScore = sumW > 0 ? Math.round(sumAcuerdo / sumW) : 75;
    const acuerdo =
      maxModelos <= 1
        ? "unico"
        : hayDiverg || ktSpread >= 7.5 || (kt >= 6 && dirSpread >= 70)
          ? "divergencia"
          : ktSpread >= 4 || (kt >= 6 && dirSpread >= 40)
            ? "medio"
            : "alto";

    const wmo = decodificarWMO(maxWmo);
    const C = getCore();
    const modoLbl = C ? (C.MODOS_CALCULO.find((x) => x.id === modeloModo)?.corto || modeloModo) : modeloModo;

    return {
      dir: Math.round(dir),
      cardinal: cardinal(dir),
      kt: Number(kt.toFixed(1)),
      gusts: Number(gusts.toFixed(1)),
      ktMin: Number((sumW > 0 ? sumKtMin / sumW : kt).toFixed(1)),
      ktMax: Number((sumW > 0 ? sumKtMax / sumW : kt).toFixed(1)),
      ktSpread,
      dirSpread,
      ktWorst: Number((sumW > 0 ? sumKtWorst / sumW : kt).toFixed(1)),
      gustWorst: Number((sumW > 0 ? sumGustWorst / sumW : gusts).toFixed(1)),
      acuerdo,
      acuerdoScore,
      modelosCount: maxModelos,
      pressure: Number((sumPres / sumW).toFixed(1)),
      dp3h: Number((sumDp3h / sumW).toFixed(1)),
      precip: Number((sumPrec / sumW).toFixed(1)),
      probPrecip: Math.round(sumProb / sumW),
      temp: Number((sumTemp / sumW).toFixed(1)),
      cloud: Math.round(sumCloud / sumW),
      weatherCode: maxWmo,
      climaIcono: wmo.icono,
      climaTexto: wmo.texto,
      ola_m: estimarOlaRdP(kt, dir, lon),
      esDia,
      fuente: `${cache?.proveedor || "Multi-Modelo"} · ${modoLbl}`,
      modeloModo,
      fueraRango
    };
  }

  // Genera serie horaria del meteograma siguiendo la posición del barco a lo largo del viaje
  function generarSerieMeteograma({ cache, waypoints, piernas, fechaZarpada, modo, ficticio, modeloModo = "consenso" }) {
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
      const met = consultarMeteo(cache, pos.lat, pos.lon, dt, modo, ficticio, inicio, modeloModo);
      const pad = (n) => String(n).padStart(2, "0");
      serie.push({
        horasRel: hOff,
        fecha: dt,
        hora: `${pad(dt.getHours())}:${pad(dt.getMinutes())}`,
        diaCorto: `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}`,
        enViaje: duracionH > 0 ? dt.getTime() >= inicioMs - 1800000 && dt.getTime() <= finViajeMs + 1800000 : hOff >= 0 && hOff <= 8,
        ...met
      });
    }

    for (let i = 0; i < serie.length; i++) {
      const prevIdx = Math.max(0, i - Math.round(3 / pasoH));
      const dp = serie[i].pressure - serie[prevIdx].pressure;
      serie[i].tendenciaPresion = dp <= -1.2 ? "baja" : dp >= 1.2 ? "sube" : "estable";
      serie[i].dp3h = Number(dp.toFixed(1));
    }

    return serie;
  }

  // Alertas meteorológicas rioplatenses automáticas + Divergencia entre modelos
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
        texto: `Actividad eléctrica estimada alrededor de las ${torm.hora} hs (rachas ${torm.gusts} kt). Evaluar postergar zarpada o planificar puerto de abrigo.`
      });
    }

    // 2. Pampero / Frente frío (exige rotación real hacia S/SW o caída barométrica marcada)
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
      const entraSW = x.dir >= 180 && x.dir <= 265 && (x.kt >= 13 || x.gusts >= 19);
      const veniaNorte = ant.dir <= 115 || ant.dir >= 295;
      return entraSW && (veniaNorte || Math.abs(diffAng(x.dir, ant.dir)) >= 55);
    });
    if (rotaASW) {
      alertas.push({
        nivel: "peligro",
        codigo: "pampero",
        titulo: "🌬️ Posible entrada de Frente Frío / Pampero",
        texto: `Rotación marcada hacia el SW/S${minDp <= -2.0 ? ` con caída barométrica (${minDp.toFixed(1)} hPa${horaBaja ? ` hacia las ${horaBaja} hs` : ""})` : ""}. Atento a rachas súbitas y bajante del río.`
      });
    } else if (minDp <= -4.5) {
      alertas.push({
        nivel: "precaucion",
        codigo: "pampero",
        titulo: "📉 Caída barométrica pre-frontal",
        texto: `Descenso marcado de presión (${minDp.toFixed(1)} hPa${horaBaja ? ` hacia las ${horaBaja} hs` : ""}). Vigilar rotación posterior al S/SW e inestabilidad.`
      });
    }

    // 3. Sudestada (persistencia continua del SE >= 15 kt)
    let rachaSE = 0;
    let maxRachaSE = 0;
    let maxSE = 0;
    for (let i = 0; i < muestra.length; i++) {
      const x = muestra[i];
      if (x.dir >= 105 && x.dir <= 165 && x.kt >= 15) {
        rachaSE++;
        if (rachaSE > maxRachaSE) maxRachaSE = rachaSE;
        if (x.kt > maxSE) maxSE = x.kt;
      } else {
        rachaSE = 0;
      }
    }
    if (maxRachaSE >= 3) {
      alertas.push({
        nivel: maxSE >= 22 ? "peligro" : "precaucion",
        codigo: "sudestada",
        titulo: "🌊 Condición de Sudestada (SE sostenido)",
        texto: `Viento persistente del SE de hasta ${maxSE} kt: esperar ola corta incómoda y crecida extraordinaria del Río de la Plata (+0,5 a +1,2 m sobre tabla).`,
        sugerirMareaMeteo: 0.7
      });
    }

    // 4. Divergencia entre modelos (ECMWF / GFS / ICON / GEM / MET.no)
    const divPts = muestra.filter((x) => x.acuerdo === "divergencia" && x.modelosCount >= 2);
    if (divPts.length) {
      const picoDiv = divPts.reduce((a, b) => ((b.ktSpread || 0) > (a.ktSpread || 0) ? b : a), divPts[0]);
      alertas.push({
        nivel: "precaucion",
        codigo: "divergencia",
        titulo: `⚖️ Modelos meteorológicos divergen (${picoDiv.ktMin}–${picoDiv.ktMax} kt)`,
        texto: `Cerca de las ${picoDiv.hora} hs hay baja certeza entre los ${picoDiv.modelosCount} modelos (Δ${picoDiv.ktSpread} kt / Δ${picoDiv.dirSpread}°). Probá simular también en modo «Conservador (Peor modelo)».`
      });
    }

    // 5. Rachas fuertes
    const maxGustObj = muestra.reduce((a, b) => (b.gusts > a.gusts ? b : a), muestra[0]);
    if (maxGustObj && maxGustObj.gusts >= 24) {
      alertas.push({
        nivel: maxGustObj.gusts >= 30 ? "peligro" : "precaucion",
        codigo: "rachas",
        titulo: `💨 Rachas fuertes de hasta ${maxGustObj.gusts} kt`,
        texto: `Pico previsto cerca de las ${maxGustObj.hora} hs (${maxGustObj.cardinal}, ola est. ${maxGustObj.ola_m} m). Preparar maniobra de rizos y líneas de vida.`
      });
    }

    // 6. Borneo importante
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

    // 7. Calma (alineado al criterio de motor auxiliar: rachas < 5 kt)
    const calma = muestra.find((x) => (x.gusts ?? x.kt) < 5);
    if (calma) {
      alertas.push({
        nivel: "info",
        codigo: "calma",
        titulo: "⛽ Ventana de calma prevista",
        texto: `Las rachas caen por debajo de 5 kt (${calma.kt} kt / R${calma.gusts} kt) cerca de las ${calma.hora} hs. Verificar autonomía de combustible para motor auxiliar.`
      });
    }

    return alertas;
  }

  // Meteograma SVG (Consenso + Banda de dispersión 5 modelos + Rachas + Presión + Noche)
  function renderMeteogramaSVG(serie) {
    if (!serie || serie.length < 2) return "";
    const W = 780;
    const H = 156;
    const padL = 38;
    const padR = 44;
    const padT = 16;
    const padB = 24;

    const maxW = Math.max(25, Math.ceil(Math.max(...serie.map((s) => Math.max(s.gusts, s.ktMax || s.kt))) / 5) * 5 + 5);
    const presVals = serie.map((s) => s.pressure);
    const minP = Math.floor(Math.min(...presVals) - 2);
    const maxP = Math.ceil(Math.max(...presVals) + 2);
    const spanP = Math.max(6, maxP - minP);

    const xOf = (i) => padL + (i / (serie.length - 1)) * (W - padL - padR);
    const yW = (kt) => padT + ((maxW - kt) / maxW) * (H - padT - padB);
    const yP = (p) => padT + ((maxP - p) / spanP) * (H - padT - padB);

    const nightRects = [];
    for (let i = 0; i < serie.length - 1; i++) {
      if (serie[i].esDia === false) {
        const x1 = xOf(i);
        const x2 = xOf(i + 1);
        nightRects.push(`<rect x="${x1.toFixed(1)}" y="${padT}" width="${(x2 - x1).toFixed(1)}" height="${H - padT - padB}" fill="rgba(15,23,42,0.06)"/>`);
      }
    }

    const upperBand = serie.map((s, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yW(s.ktMax ?? s.kt).toFixed(1)}`).join(" ");
    const lowerBand = serie
      .slice()
      .reverse()
      .map((s, rIdx) => {
        const i = serie.length - 1 - rIdx;
        return `L ${xOf(i).toFixed(1)} ${yW(s.ktMin ?? s.kt).toFixed(1)}`;
      })
      .join(" ");
    const spreadPoly = `${upperBand} ${lowerBand} Z`;

    const pathKt = serie.map((s, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yW(s.kt).toFixed(1)}`).join(" ");
    const pathGust = serie.map((s, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yW(s.gusts).toFixed(1)}`).join(" ");
    const pathPres = serie.map((s, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yP(s.pressure).toFixed(1)}`).join(" ");

    const idxStart = serie.findIndex((s) => s.enViaje);
    let idxEnd = idxStart;
    for (let i = serie.length - 1; i >= 0; i--) {
      if (serie[i].enViaje) {
        idxEnd = i;
        break;
      }
    }
    const viajeRect =
      idxStart >= 0 && idxEnd > idxStart
        ? `<rect x="${xOf(idxStart).toFixed(1)}" y="${padT}" width="${(xOf(idxEnd) - xOf(idxStart)).toFixed(1)}" height="${H - padT - padB}" fill="rgba(234,112,25,0.09)" stroke="rgba(234,112,25,0.32)" stroke-dasharray="3 3"/>`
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
        ${nightRects.join("")}
        ${xTicks}
        ${viajeRect}
        <text x="${padL - 5}" y="${padT + 4}" text-anchor="end" font-size="9" fill="#0369a1">${maxW}kt</text>
        <text x="${padL - 5}" y="${yW(maxW / 2).toFixed(1)}" text-anchor="end" font-size="9" fill="#0369a1">${Math.round(maxW / 2)}kt</text>
        <text x="${padL - 5}" y="${H - padB}" text-anchor="end" font-size="9" fill="#0369a1">0kt</text>
        <text x="${W - padR + 5}" y="${padT + 4}" text-anchor="start" font-size="9" fill="#7c3aed">${maxP}hPa</text>
        <text x="${W - padR + 5}" y="${H - padB}" text-anchor="start" font-size="9" fill="#7c3aed">${minP}hPa</text>
        <path d="${spreadPoly}" fill="rgba(2,132,199,0.20)"/>
        <path d="${pathKt}" fill="none" stroke="#0284c7" stroke-width="2.3"/>
        <path d="${pathGust}" fill="none" stroke="#ea580c" stroke-width="1.6" stroke-dasharray="4 3"/>
        <path d="${pathPres}" fill="none" stroke="#7c3aed" stroke-width="1.7" opacity="0.85"/>
      </svg>`;
  }

  // Tira horaria estilo Windguru con rango multi-modelo e índice de acuerdo
  function renderTablaWindguruHTML(serie) {
    if (!serie || !serie.length) return "";
    const cols = serie.slice(0, 20);
    const thHoras = cols.map((c) => `<th class="${c.enViaje ? "is-trip" : ""}">${escHtml(c.hora)}${c.esDia === false ? " 🌙" : ""}<br><small>${escHtml(c.diaCorto)}</small></th>`).join("");
    const tdKt = cols
      .map((c) => {
        const rango = c.modelosCount > 1 && c.ktSpread >= 2 ? `<br><small style="font-weight:500;color:#334155;">${Math.round(c.ktMin)}–${Math.round(c.ktMax)}</small>` : "";
        return `<td style="background:${colorVientoKt(c.kt)};font-weight:800;" title="Rango modelos: ${c.ktMin}–${c.ktMax} kt">${Math.round(Number(c.kt) || 0)}${rango}</td>`;
      })
      .join("");
    const tdGust = cols.map((c) => `<td style="background:${colorVientoKt(c.gusts)};">${Math.round(Number(c.gusts) || 0)}</td>`).join("");
    const tdDir = cols
      .map(
        (c) => `<td><div class="wg-dir"><svg width="14" height="14" viewBox="0 0 24 24" style="transform:rotate(${Math.round(Number(c.dir) || 0)}deg)"><line x1="12" y1="3" x2="12" y2="21" stroke="#0f172a" stroke-width="2.6" stroke-linecap="round"/><polyline points="7 16 12 21 17 16" fill="none" stroke="#0f172a" stroke-width="2.6"/></svg><span>${escHtml(c.cardinal)}</span></div></td>`
      )
      .join("");
    const tdAcuerdo = cols
      .map((c) => {
        const txt = c.acuerdo === "divergencia" ? "⚠ Div" : c.acuerdo === "medio" ? "~ Med" : c.acuerdo === "alto" ? "✓ Alto" : "1 mod";
        const bg = c.acuerdo === "divergencia" ? "#fee2e2" : c.acuerdo === "medio" ? "#fef3c7" : "#dcfce7";
        const fg = c.acuerdo === "divergencia" ? "#991b1b" : c.acuerdo === "medio" ? "#92400e" : "#166534";
        return `<td style="background:${bg};color:${fg};font-weight:700;font-size:0.66rem;" title="${c.modelosCount} modelos · Δ${c.ktSpread} kt · Δ${c.dirSpread}°">${txt}</td>`;
      })
      .join("");
    const tdPres = cols
      .map((c) => {
        const fl = c.tendenciaPresion === "baja" ? "↘" : c.tendenciaPresion === "sube" ? "↗" : "→";
        const col = c.tendenciaPresion === "baja" ? "#b91c1c" : c.tendenciaPresion === "sube" ? "#15803d" : "#475569";
        return `<td style="color:${col};font-weight:600;">${Math.round(Number(c.pressure) || 1013)}<small>${fl}</small></td>`;
      })
      .join("");
    const tdClima = cols
      .map((c) => {
        const prec = Number(c.precip) || 0;
        return `<td title="${escHtml(c.climaTexto)} (${prec} mm)">${escHtml(c.climaIcono)}${prec >= 0.3 ? `<br><small>${prec}mm</small>` : ""}</td>`;
      })
      .join("");
    const tdOla = cols.map((c) => `<td>${(Number(c.ola_m) || 0).toFixed(1)}</td>`).join("");
    const tdTemp = cols.map((c) => `<td>${Math.round(Number(c.temp) || 0)}°</td>`).join("");

    return `
      <div class="wg-scroll">
        <table class="wg-table">
          <thead><tr><th>Hora</th>${thHoras}</tr></thead>
          <tbody>
            <tr><th>Viento (kt)</th>${tdKt}</tr>
            <tr><th>Rachas (kt)</th>${tdGust}</tr>
            <tr><th>Dirección</th>${tdDir}</tr>
            <tr><th>Acuerdo 5 mod.</th>${tdAcuerdo}</tr>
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
