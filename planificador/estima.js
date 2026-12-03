(() => {
  "use strict";

  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;
  const EARTH_RADIUS_NM = 3440.065;

  const POLAR_TWS = [6, 10, 15, 20, 25];
  const POLAR_TWA = [45, 60, 90, 135, 180];

  const VELERO_PRESETS = {
    avan_660: {
      id: "avan_660",
      nombre: "Avan 660",
      matricula: "",
      preset_base: "avan_660",
      descripcion: "Velero escuela y crucero chico clásico del Río de la Plata.",
      eslora_ft: 22,
      calado_m: 1.00,
      resguardo_quilla_m: 0.35,
      margen_respeto_mn: 0.15,
      angulo_cenida_deg: 42,
      desvio_compas_deg: 0,
      usar_motor_bajo_viento: true,
      umbral_motor_kt: 5.0,
      velocidad_motor_kt: 5.0,
      polar_json: {
        tws: POLAR_TWS,
        twa: POLAR_TWA,
        // filas = TWS [6,10,15,20,25], columnas = TWA [45,60,90,135,180]
        vel: [
          [2.8, 3.3, 3.6, 3.2, 2.5],
          [4.0, 4.6, 5.0, 4.7, 3.9],
          [4.8, 5.4, 5.8, 5.6, 4.8],
          [5.1, 5.7, 6.1, 6.0, 5.3],
          [5.0, 5.6, 6.2, 6.3, 5.7]
        ]
      },
      abatimiento_json: {
        // grados de abatimiento por ángulo al viento (TWA)
        "45": 6,
        "60": 4,
        "90": 3,
        "135": 1,
        "180": 0
      }
    },
    rio_de_la_plata: {
      id: "rio_de_la_plata",
      nombre: "Río de la Plata",
      matricula: "",
      preset_base: "rio_de_la_plata",
      descripcion: "Crucero clásico rioplatense equilibrado para travesías a Colonia y Montevideo.",
      eslora_ft: 28,
      calado_m: 1.30,
      resguardo_quilla_m: 0.40,
      margen_respeto_mn: 0.18,
      angulo_cenida_deg: 40,
      desvio_compas_deg: 0,
      usar_motor_bajo_viento: true,
      umbral_motor_kt: 5.0,
      velocidad_motor_kt: 6.0,
      polar_json: {
        tws: POLAR_TWS,
        twa: POLAR_TWA,
        vel: [
          [3.3, 3.9, 4.3, 3.8, 3.0],
          [4.7, 5.4, 5.9, 5.5, 4.6],
          [5.6, 6.3, 6.8, 6.6, 5.7],
          [6.0, 6.7, 7.2, 7.1, 6.3],
          [5.9, 6.6, 7.3, 7.4, 6.7]
        ]
      },
      abatimiento_json: {
        "45": 5,
        "60": 3.5,
        "90": 2.5,
        "135": 1,
        "180": 0
      }
    },
    nautico_2: {
      id: "nautico_2",
      nombre: "Náutico II",
      matricula: "",
      preset_base: "nautico_2",
      descripcion: "Velero clásico de gran eslora (diseño Germán Frers), alto rendimiento en travesía.",
      eslora_ft: 61,
      calado_m: 1.70,
      resguardo_quilla_m: 0.45,
      margen_respeto_mn: 0.25,
      angulo_cenida_deg: 38,
      desvio_compas_deg: 0,
      usar_motor_bajo_viento: true,
      umbral_motor_kt: 5.0,
      velocidad_motor_kt: 8.0,
      polar_json: {
        tws: POLAR_TWS,
        twa: POLAR_TWA,
        vel: [
          [4.6, 5.4, 6.0, 5.3, 4.2],
          [6.4, 7.4, 8.1, 7.5, 6.3],
          [7.6, 8.6, 9.3, 9.0, 7.8],
          [8.2, 9.2, 10.0, 9.8, 8.8],
          [8.1, 9.1, 10.2, 10.4, 9.4]
        ]
      },
      abatimiento_json: {
        "45": 4,
        "60": 3,
        "90": 2,
        "135": 0.5,
        "180": 0
      }
    }
  };

  function clonarVelero(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function normalizarAngulo(deg) {
    let a = Number(deg) % 360;
    if (Number.isNaN(a)) return 0;
    if (a < 0) a += 360;
    return a;
  }

  function diferenciaAngularConSigno(destino, origen) {
    let d = normalizarAngulo(destino) - normalizarAngulo(origen);
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    return d;
  }

  function formatoGrados(deg) {
    const n = Math.round(normalizarAngulo(deg)) % 360;
    return `${String(n).padStart(3, "0")}°`;
  }

  function formatoCoordNautica(valor, esLat) {
    const hemi = esLat ? (valor < 0 ? "S" : "N") : (valor < 0 ? "W" : "E");
    const abs = Math.abs(valor);
    const grados = Math.floor(abs);
    const minutos = (abs - grados) * 60;
    const padG = esLat ? 2 : 3;
    return `${String(grados).padStart(padG, "0")}° ${minutos.toFixed(3).padStart(6, "0")}' ${hemi}`;
  }

  function formatoDuracion(horas) {
    if (!Number.isFinite(horas) || horas < 0) return "—";
    const totalMin = Math.round(horas * 60);
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h === 0) return `${m} min`;
    return `${h}h ${String(m).padStart(2, "0")}m`;
  }

  function formatoHoraLocal(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "—";
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }

  function formatoFechaHoraCorta(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "—";
    const dd = String(date.getDate()).padStart(2, "0");
    const mm = String(date.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mm} ${formatoHoraLocal(date)}`;
  }

  function direccionCardinal(deg) {
    const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    const idx = Math.round(normalizarAngulo(deg) / 22.5) % 16;
    return dirs[idx];
  }

  // Distancia en millas náuticas (Haversine)
  function distanciaMN(lat1, lon1, lat2, lon2) {
    const dLat = (lat2 - lat1) * DEG2RAD;
    const dLon = (lon2 - lon1) * DEG2RAD;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * EARTH_RADIUS_NM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // Rumbo verdadero loxodrómico (carta Mercator)
  function rumboVerdadero(lat1, lon1, lat2, lon2) {
    const phi1 = lat1 * DEG2RAD;
    const phi2 = lat2 * DEG2RAD;
    let dLon = (lon2 - lon1) * DEG2RAD;
    const dPsi = Math.log(Math.tan(Math.PI / 4 + phi2 / 2) / Math.tan(Math.PI / 4 + phi1 / 2));
    if (Math.abs(dLon) > Math.PI) {
      dLon = dLon > 0 ? -(2 * Math.PI - dLon) : (2 * Math.PI + dLon);
    }
    return normalizarAngulo(Math.atan2(dLon, dPsi) * RAD2DEG);
  }

  // Punto destino moviéndose distMN millas al rumbo rDeg
  function puntoDestino(lat1, lon1, rDeg, distMN) {
    const ang = rDeg * DEG2RAD;
    const dLat = (distMN / 60) * Math.cos(ang);
    const lat2 = lat1 + dLat;
    const cosMid = Math.cos(((lat1 + lat2) / 2) * DEG2RAD);
    const dLon = cosMid > 1e-6 ? ((distMN / 60) * Math.sin(ang)) / cosMid : 0;
    return { lat: lat2, lon: lon1 + dLon };
  }

  // Declinación magnética estimada (modelo regional WMM2025 para Cono Sur / Río de la Plata)
  // Convención: Oeste (W) negativo, Este (E) positivo.
  // Bs. As. (-34.6, -58.4) en 2026 ≈ -10.8° W; Montevideo (-34.9, -56.2) ≈ -12.4° W.
  function declinacionMagnetica(lat, lon, fecha) {
    const anio = fecha instanceof Date && !Number.isNaN(fecha.getTime())
      ? fecha.getFullYear() + (fecha.getMonth() / 12)
      : 2026.5;
    const base = -10.8 + (lon - (-58.4)) * (-0.72) + (lat - (-34.6)) * (0.28);
    const derivaAnual = (anio - 2026.0) * (-0.16);
    return Number((base + derivaAnual).toFixed(1));
  }

  // Salida y puesta del sol aproximadas (algoritmo NOAA simplificado) para detectar tramos nocturnos
  function calcularSol(lat, lon, fecha) {
    const d = fecha instanceof Date ? fecha : new Date();
    const inicioAnio = new Date(d.getFullYear(), 0, 0);
    const diaDelAnio = Math.floor((d - inicioAnio) / 86400000);
    const tzOffsetH = -d.getTimezoneOffset() / 60;

    function calcEvento(esSalida) {
      const lngHora = lon / 15;
      const t = diaDelAnio + ((esSalida ? 6 : 18) - lngHora) / 24;
      const M = 0.9856 * t - 3.289;
      let L = M + 1.916 * Math.sin(M * DEG2RAD) + 0.02 * Math.sin(2 * M * DEG2RAD) + 282.634;
      L = normalizarAngulo(L);
      let RA = Math.atan(0.91764 * Math.tan(L * DEG2RAD)) * RAD2DEG;
      RA = normalizarAngulo(RA);
      const Lq = Math.floor(L / 90) * 90;
      const RAq = Math.floor(RA / 90) * 90;
      RA = (RA + (Lq - RAq)) / 15;

      const sinDec = 0.39782 * Math.sin(L * DEG2RAD);
      const cosDec = Math.cos(Math.asin(sinDec));
      const cosH = (Math.cos(90.833 * DEG2RAD) - sinDec * Math.sin(lat * DEG2RAD)) / (cosDec * Math.cos(lat * DEG2RAD));
      if (cosH > 1 || cosH < -1) return null;

      let H = esSalida ? (360 - Math.acos(cosH) * RAD2DEG) : (Math.acos(cosH) * RAD2DEG);
      H = H / 15;
      const T = H + RA - 0.06571 * t - 6.622;
      let UT = (T - lngHora) % 24;
      if (UT < 0) UT += 24;
      let localH = (UT + tzOffsetH) % 24;
      if (localH < 0) localH += 24;
      const res = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
      res.setMinutes(Math.round(localH * 60));
      return res;
    }

    const amanecer = calcEvento(true);
    const atardecer = calcEvento(false);
    const esNoche = amanecer && atardecer ? (d < amanecer || d > atardecer) : false;
    return { amanecer, atardecer, esNoche };
  }

  // Interpolación de tabla polar 2D (TWS x TWA)
  function velocidadPolar(velero, tws, twaAbs) {
    const angMin = Number(velero.angulo_cenida_deg || 40);
    if (twaAbs < angMin - 0.5) return 0;

    const polar = velero.polar_json || VELERO_PRESETS.rio_de_la_plata.polar_json;
    const twsArr = polar.tws || POLAR_TWS;
    const twaArr = polar.twa || POLAR_TWA;
    const mat = polar.vel;
    if (!Array.isArray(mat) || !mat.length) return 4.5;

    // Clamping de TWS con atenuación suave por debajo del mínimo (6 kt)
    const minTws = twsArr[0];
    const maxTws = twsArr[twsArr.length - 1];
    let factorBajo = 1;
    let twsEff = tws;
    if (tws < minTws) {
      factorBajo = Math.max(0.12, tws / minTws);
      twsEff = minTws;
    } else if (tws > maxTws) {
      twsEff = maxTws;
    }

    // Encontrar índices de TWS
    let i0 = 0;
    let i1 = 0;
    for (let i = 0; i < twsArr.length - 1; i++) {
      if (twsEff >= twsArr[i] && twsEff <= twsArr[i + 1]) {
        i0 = i;
        i1 = i + 1;
        break;
      }
      if (twsEff >= twsArr[twsArr.length - 1]) {
        i0 = twsArr.length - 1;
        i1 = i0;
      }
    }

    // Para TWA entre angMin y twaArr[0] (45°), usar columna 0 con leve penalización si ciñe más cerrado que 45°
    const twaClamped = Math.max(twaArr[0], Math.min(twaArr[twaArr.length - 1], twaAbs));
    let factorCenidaCerrada = 1;
    if (twaAbs < twaArr[0]) {
      const span = Math.max(1, twaArr[0] - angMin);
      const frac = Math.max(0, Math.min(1, (twaAbs - angMin) / span));
      factorCenidaCerrada = 0.86 + 0.14 * frac;
    }

    let j0 = 0;
    let j1 = 0;
    for (let j = 0; j < twaArr.length - 1; j++) {
      if (twaClamped >= twaArr[j] && twaClamped <= twaArr[j + 1]) {
        j0 = j;
        j1 = j + 1;
        break;
      }
      if (twaClamped >= twaArr[twaArr.length - 1]) {
        j0 = twaArr.length - 1;
        j1 = j0;
      }
    }

    const tx = i1 === i0 ? 0 : (twsEff - twsArr[i0]) / (twsArr[i1] - twsArr[i0]);
    const ty = j1 === j0 ? 0 : (twaClamped - twaArr[j0]) / (twaArr[j1] - twaArr[j0]);

    const v00 = Number(mat[i0][j0]) || 0;
    const v01 = Number(mat[i0][j1]) || 0;
    const v10 = Number(mat[i1][j0]) || 0;
    const v11 = Number(mat[i1][j1]) || 0;

    const v0 = v00 + (v01 - v00) * ty;
    const v1 = v10 + (v11 - v10) * ty;
    const v = (v0 + (v1 - v0) * tx) * factorBajo * factorCenidaCerrada;
    return Math.max(0.2, Number(v.toFixed(2)));
  }

  // Abatimiento en grados según ángulo al viento (TWA)
  function abatimientoPorAngulo(velero, twaAbs, tws) {
    const tabla = velero.abatimiento_json || VELERO_PRESETS.rio_de_la_plata.abatimiento_json;
    const keys = Object.keys(tabla)
      .map((k) => Number(k))
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => a - b);
    if (!keys.length) return 0;

    let ab = 0;
    if (twaAbs <= keys[0]) {
      ab = Number(tabla[String(keys[0])]) || 0;
    } else if (twaAbs >= keys[keys.length - 1]) {
      ab = Number(tabla[String(keys[keys.length - 1])]) || 0;
    } else {
      for (let i = 0; i < keys.length - 1; i++) {
        if (twaAbs >= keys[i] && twaAbs <= keys[i + 1]) {
          const frac = (twaAbs - keys[i]) / (keys[i + 1] - keys[i]);
          const a0 = Number(tabla[String(keys[i])]) || 0;
          const a1 = Number(tabla[String(keys[i + 1])]) || 0;
          ab = a0 + (a1 - a0) * frac;
          break;
        }
      }
    }
    // Escala leve con intensidad del viento (referencia 12 kt; sin viento = 0)
    if (tws < 2) return 0;
    const factorViento = Math.min(1.35, Math.max(0.4, tws / 12));
    return Number((ab * factorViento).toFixed(1));
  }

  function nombreAmuraYPopa(twaConSigno, angMin) {
    const abs = Math.abs(twaConSigno);
    const banda = twaConSigno >= 0 ? "Estribor" : "Babor";
    let punto = "Través";
    if (abs < angMin) punto = "Zona muerta (proa al viento)";
    else if (abs <= 58) punto = "Ceñida";
    else if (abs <= 78) punto = "Descuartelar";
    else if (abs <= 105) punto = "Través";
    else if (abs <= 155) punto = "Aleta / Largo";
    else punto = "Popa redonda";
    return { banda, punto, texto: `${punto} · Amura ${banda} (${Math.round(abs)}°)` };
  }

  // ---- Mareas (SHN tabla anual + síntesis armónica de respaldo) ----
  function encontrarEstacionMarea(mareasData, lat, lon) {
    if (!mareasData || !mareasData.estaciones) return null;
    if (!mareasData._estList) {
      mareasData._estList = Object.entries(mareasData.estaciones).map(([id, est]) => ({ id, ...est }));
    }
    const list = mareasData._estList;
    const cosL = Math.cos(lat * DEG2RAD);
    let mejor = null;
    let mejorDistSq = Infinity;
    for (let i = 0; i < list.length; i++) {
      const est = list[i];
      const dLat = lat - est.lat;
      const dLon = (lon - est.lon) * cosL;
      const d2 = dLat * dLat + dLon * dLon;
      if (d2 < mejorDistSq) {
        mejorDistSq = d2;
        mejor = est;
      }
    }
    return mejor;
  }

  function alturaArmonica(estacion, fecha) {
    // Horas desde epoch 2026-01-01T00:00:00-03:00
    const refMs = Date.UTC(2026, 0, 1, 3, 0, 0);
    const tHoras = (fecha.getTime() - refMs) / 3600000;
    let h = Number(estacion.nivel_medio_m || 0.9);
    const consts = estacion.constituyentes || [];
    for (let i = 0; i < consts.length; i++) {
      const c = consts[i];
      h += c.amp * Math.cos((c.vel * tHoras - c.fase) * DEG2RAD);
    }
    return h;
  }

  function calcularMareaEnInstante(mareasData, lat, lon, fecha, ajusteMeteoM = 0, estacionForzadaId = null) {
    const est =
      estacionForzadaId && mareasData?.estaciones?.[estacionForzadaId]
        ? { id: estacionForzadaId, ...mareasData.estaciones[estacionForzadaId] }
        : encontrarEstacionMarea(mareasData, lat, lon);

    if (!est) {
      return {
        estacion_id: "generica",
        estacion_nombre: "Estación base",
        altura_astronomica_m: 0.9,
        altura_m: 0.9 + ajusteMeteoM,
        tendencia: "estoa",
        tasa_m_h: 0,
        fase_norm: 0
      };
    }

    // Revisar si existe tabla anual manual SHN para ese día
    const yyyy = fecha.getFullYear();
    const mm = String(fecha.getMonth() + 1).padStart(2, "0");
    const dd = String(fecha.getDate()).padStart(2, "0");
    const keyFecha = `${yyyy}-${mm}-${dd}`;
    const tablaDia = mareasData?.tablas_anuales?.[est.id]?.[keyFecha];

    let hAstro = 0;
    let hDespues = 0;
    if (Array.isArray(tablaDia) && tablaDia.length >= 2) {
      // Interpolación cosenoidal entre extremos oficiales SHN
      const puntos = tablaDia
        .map((p) => {
          const [hh, mi] = String(p.hora || "00:00").split(":").map(Number);
          return {
            min: (hh || 0) * 60 + (mi || 0),
            h: Number(p.altura_m)
          };
        })
        .sort((a, b) => a.min - b.min);

      const minActual = fecha.getHours() * 60 + fecha.getMinutes();
      const interpMin = (m) => {
        if (m <= puntos[0].min) return puntos[0].h;
        if (m >= puntos[puntos.length - 1].min) return puntos[puntos.length - 1].h;
        for (let i = 0; i < puntos.length - 1; i++) {
          if (m >= puntos[i].min && m <= puntos[i + 1].min) {
            const frac = (m - puntos[i].min) / Math.max(1, puntos[i + 1].min - puntos[i].min);
            const c = (1 - Math.cos(Math.PI * frac)) / 2;
            return puntos[i].h + (puntos[i + 1].h - puntos[i].h) * c;
          }
        }
        return puntos[0].h;
      };
      hAstro = interpMin(minActual);
      hDespues = interpMin(minActual + 15);
    } else {
      hAstro = alturaArmonica(est, fecha);
      hDespues = alturaArmonica(est, new Date(fecha.getTime() + 15 * 60000));
    }

    const tasaMH = (hDespues - hAstro) * 4; // m/hora
    const faseNorm = Math.max(-1, Math.min(1, tasaMH / 0.22));
    let tendencia = "estoa";
    if (tasaMH > 0.025) tendencia = "creciente";
    else if (tasaMH < -0.025) tendencia = "bajante";

    return {
      estacion_id: est.id,
      estacion_nombre: est.nombre,
      altura_astronomica_m: Number(hAstro.toFixed(2)),
      altura_m: Number((hAstro + ajusteMeteoM).toFixed(2)),
      tendencia,
      tasa_m_h: Number(tasaMH.toFixed(3)),
      fase_norm: Number(faseNorm.toFixed(2))
    };
  }

  function generarCurvaMarea24h(mareasData, lat, lon, fechaInicio, ajusteMeteoM = 0) {
    const base = new Date(fechaInicio.getFullYear(), fechaInicio.getMonth(), fechaInicio.getDate(), 0, 0, 0, 0);
    const est = encontrarEstacionMarea(mareasData, lat, lon);
    const puntos = [];
    for (let m = 0; m <= 24 * 60; m += 20) {
      const f = new Date(base.getTime() + m * 60000);
      const res = calcularMareaEnInstante(mareasData, lat, lon, f, ajusteMeteoM, est?.id);
      puntos.push({
        fecha: f,
        horas: m / 60,
        horaTexto: formatoHoraLocal(f),
        altura_m: res.altura_m,
        altura_astronomica_m: res.altura_astronomica_m,
        tendencia: res.tendencia
      });
    }
    // Detectar pleamares y bajamares del día
    const extremos = [];
    for (let i = 1; i < puntos.length - 1; i++) {
      const prev = puntos[i - 1].altura_m;
      const curr = puntos[i].altura_m;
      const next = puntos[i + 1].altura_m;
      if (curr > prev && curr >= next) {
        extremos.push({ tipo: "Pleamar", hora: puntos[i].horaTexto, altura_m: curr });
      } else if (curr < prev && curr <= next) {
        extremos.push({ tipo: "Bajamar", hora: puntos[i].horaTexto, altura_m: curr });
      }
    }
    return {
      estacion_id: est?.id || "buenos_aires",
      estacion_nombre: est?.nombre || "Buenos Aires",
      puntos,
      extremos
    };
  }

  // ---- Corrientes por carta y por tabla de marea ----
  function calcularCorrientePorCarta(region, mareasData, lat, lon, fecha, ajusteMeteoM = 0) {
    const zonas = region?.corrientes_carta || [];
    if (!zonas.length) {
      return { dir: 135, kt: 0.4, estado: "estoa", zona: "General" };
    }
    let mejor = zonas[0];
    let mejorDist = Infinity;
    for (let i = 0; i < zonas.length; i++) {
      const d = distanciaMN(lat, lon, zonas[i].lat, zonas[i].lon);
      if (d < mejorDist) {
        mejorDist = d;
        mejor = zonas[i];
      }
    }

    const marea = calcularMareaEnInstante(mareasData, mejor.lat, mejor.lon, fecha, ajusteMeteoM, mejor.puerto_patron);
    const fase = marea.fase_norm; // +1 pico creciente, -1 pico bajante, 0 estoa

    // Vector descarga fluvial neta (siempre hacia el SE / mar)
    const dn = mejor.descarga_neta || { dir: 135, kt: 0.2 };
    let vx = dn.kt * Math.sin(dn.dir * DEG2RAD);
    let vy = dn.kt * Math.cos(dn.dir * DEG2RAD);

    if (fase >= 0) {
      const mag = mejor.creciente.kt * Math.abs(fase);
      vx += mag * Math.sin(mejor.creciente.dir * DEG2RAD);
      vy += mag * Math.cos(mejor.creciente.dir * DEG2RAD);
    } else {
      const mag = mejor.bajante.kt * Math.abs(fase);
      vx += mag * Math.sin(mejor.bajante.dir * DEG2RAD);
      vy += mag * Math.cos(mejor.bajante.dir * DEG2RAD);
    }

    const kt = Math.hypot(vx, vy);
    const dir = kt > 0.03 ? normalizarAngulo(Math.atan2(vx, vy) * RAD2DEG) : dn.dir;

    return {
      dir: Math.round(dir),
      kt: Number(kt.toFixed(2)),
      estado: marea.tendencia,
      zona: mejor.nombre,
      puerto_patron: mejor.puerto_patron
    };
  }

  // ---- Geometría para bancos, tierra, calado, fondo y peligros ----
  function obtenerBboxPoligono(poly) {
    if (!poly || !poly.length) return null;
    if (poly._bbox) return poly._bbox;
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const la = poly[i][0];
      const lo = poly[i][1];
      if (la < minLat) minLat = la;
      if (la > maxLat) maxLat = la;
      if (lo < minLon) minLon = lo;
      if (lo > maxLon) maxLon = lo;
    }
    poly._bbox = { minLat, maxLat, minLon, maxLon };
    return poly._bbox;
  }

  function puntoEnPoligono(lat, lon, poly) {
    const bb = obtenerBboxPoligono(poly);
    if (!bb || lat < bb.minLat || lat > bb.maxLat || lon < bb.minLon || lon > bb.maxLon) {
      return false;
    }
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const yi = poly[i][0];
      const xi = poly[i][1];
      const yj = poly[j][0];
      const xj = poly[j][1];
      const intersect = ((yi > lat) !== (yj > lat)) &&
        (lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function distanciaPuntoASegmentoMN(lat, lon, lat1, lon1, lat2, lon2) {
    const cosL = Math.cos(((lat1 + lat2) / 2) * DEG2RAD);
    const px = lon * cosL;
    const py = lat;
    const ax = lon1 * cosL;
    const ay = lat1;
    const bx = lon2 * cosL;
    const by = lat2;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 1e-12) {
      t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    }
    const projX = ax + t * dx;
    const projY = ay + t * dy;
    return Math.hypot(px - projX, py - projY) * 60;
  }

  function distanciaPuntoAPoligonoMN(lat, lon, poly, maxDistMN) {
    const bb = obtenerBboxPoligono(poly);
    if (!bb) return Infinity;
    if (maxDistMN > 0) {
      const padLat = maxDistMN / 60;
      const padLon = maxDistMN / 42; // conservador hasta ~45° de latitud
      if (
        lat < bb.minLat - padLat ||
        lat > bb.maxLat + padLat ||
        lon < bb.minLon - padLon ||
        lon > bb.maxLon + padLon
      ) {
        return Infinity;
      }
    }
    if (puntoEnPoligono(lat, lon, poly)) return 0;
    let minD = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const d = distanciaPuntoASegmentoMN(lat, lon, poly[j][0], poly[j][1], poly[i][0], poly[i][1]);
      if (d < minD) {
        minD = d;
        if (maxDistMN > 0 && minD < maxDistMN) return minD;
      }
    }
    return minD;
  }

  function evaluarSondaYEntorno(region, lat, lon, soloProfundidad = false) {
    if (!region) {
      return { sonda_prs_m: 4.0, enTierra: false, banco: null, canal: null, fondo: "F / A (M / S)" };
    }

    // 1. Chequear tierra/islas (con prefiltro AABB)
    const tierras = region.tierras_exclusion || [];
    for (let i = 0; i < tierras.length; i++) {
      if (puntoEnPoligono(lat, lon, tierras[i].poligono)) {
        return {
          sonda_prs_m: 0,
          enTierra: true,
          banco: tierras[i].nombre,
          canal: null,
          fondo: "Tierra / Isla"
        };
      }
    }

    // 2. Chequear si está sobre un canal dragado o paso seguro (con prefiltro AABB)
    const canales = region.canales || [];
    let canalEncontrado = null;
    for (let i = 0; i < canales.length; i++) {
      const c = canales[i];
      const traza = c.traza || [];
      if (traza.length < 2) continue;
      const bb = obtenerBboxPoligono(traza);
      const ancho = c.ancho_mn || 0.2;
      const padLat = ancho / 60 + 0.002;
      const padLon = ancho / 42 + 0.003;
      if (
        lat < bb.minLat - padLat ||
        lat > bb.maxLat + padLat ||
        lon < bb.minLon - padLon ||
        lon > bb.maxLon + padLon
      ) {
        continue;
      }
      for (let k = 0; k < traza.length - 1; k++) {
        const d = distanciaPuntoASegmentoMN(lat, lon, traza[k][0], traza[k][1], traza[k + 1][0], traza[k + 1][1]);
        if (d <= ancho) {
          canalEncontrado = c;
          break;
        }
      }
      if (canalEncontrado) break;
    }

    // 3. Calidad de fondo más cercana (se omite en modo rápido de ruteo donde solo importa sonda/entorno)
    let fondoTexto = "F / A (M / S)";
    const cosL = Math.cos(lat * DEG2RAD);
    if (!soloProfundidad) {
      const fondos = region.calidad_fondos || [];
      let bestFondoDistSq = Infinity;
      for (let i = 0; i < fondos.length; i++) {
        const f = fondos[i];
        const dLat = lat - f.lat;
        const dLon = (lon - f.lon) * cosL;
        const d2 = dLat * dLat + dLon * dLon;
        if (d2 < bestFondoDistSq) {
          bestFondoDistSq = d2;
          fondoTexto = `${f.nombre} [${f.codigo_es} · ${f.codigo_en}]`;
        }
      }
    }

    // 4. Si está dentro de un canal dragado, prevalece su sonda determinante
    if (canalEncontrado) {
      return {
        sonda_prs_m: canalEncontrado.sonda_prs_m,
        enTierra: false,
        banco: null,
        canal: canalEncontrado,
        fondo: fondoTexto
      };
    }

    // 4.5. Chequear zonas de refulado (depósitos de dragado de canales)
    const refulados = region.refulados || [];
    for (let i = 0; i < refulados.length; i++) {
      const r = refulados[i];
      if (puntoEnPoligono(lat, lon, r.poligono)) {
        return {
          sonda_prs_m: r.sonda_prs_m,
          enTierra: false,
          banco: r.nombre,
          refulado: r,
          canal: null,
          fondo: r.fondo || fondoTexto
        };
      }
    }

    // 5. Chequear bancos / bajos fondos
    const bancos = region.bancos_peligros || [];
    let bancoMenor = null;
    for (let i = 0; i < bancos.length; i++) {
      const b = bancos[i];
      if (puntoEnPoligono(lat, lon, b.poligono)) {
        if (!bancoMenor || b.sonda_prs_m < bancoMenor.sonda_prs_m) {
          bancoMenor = b;
        }
      }
    }
    if (bancoMenor) {
      return {
        sonda_prs_m: bancoMenor.sonda_prs_m,
        enTierra: false,
        banco: bancoMenor.nombre,
        canal: null,
        fondo: bancoMenor.fondo || fondoTexto
      };
    }

    // 6. Interpolación IDW rápida de sondas puntuales del Río de la Plata
    const sondas = region.sondas || [];
    if (sondas.length) {
      let sumW = 0;
      let sumV = 0;
      const cosScale = 60 * cosL;
      for (let i = 0; i < sondas.length; i++) {
        const s = sondas[i];
        const dLat = (lat - s.lat) * 60;
        const dLon = (lon - s.lon) * cosScale;
        const d2 = dLat * dLat + dLon * dLon;
        const w = 1 / (d2 > 0.0225 ? d2 : 0.0225);
        sumW += w;
        sumV += w * s.m;
      }
      return {
        sonda_prs_m: Number((sumV / sumW).toFixed(1)),
        enTierra: false,
        banco: null,
        canal: null,
        fondo: fondoTexto
      };
    }

    return { sonda_prs_m: 3.5, enTierra: false, banco: null, canal: null, fondo: fondoTexto };
  }

  function cartaOficialParaPunto(region, lat, lon) {
    const cartas = region?.cartas || [];
    // Preferir la carta de mayor detalle (menor denominador de escala) que contenga el punto
    const candidatas = cartas.filter((c) => {
      if (!c.bounds) return false;
      const [[s, w], [n, e]] = c.bounds;
      return lat >= s && lat <= n && lon >= w && lon <= e;
    });
    if (!candidatas.length) return "H-116";
    candidatas.sort((a, b) => a.escala - b.escala);
    const c = candidatas[0];
    return `${c.organismo} ${c.codigo}`;
  }

  // ---- Resolución instantánea del triángulo de velocidades para un punto/instante ----
  function resolverTrianguloEnInstante({
    cog,
    viento,
    corriente,
    dm,
    desvio = 0,
    velero,
    motorPrevio = false
  }) {
    const angMin = Number(velero.angulo_cenida_deg || 40);
    const umbral = Number(velero.umbral_motor_kt || 5.0);
    // Evaluar el motor auxiliar por RACHA (no solo viento base), con histéresis de +0.8 kt al volver a vela
    const rachaEfectiva = Number.isFinite(Number(viento.gusts))
      ? Math.max(Number(viento.kt || 0), Number(viento.gusts))
      : Number(viento.kt || 0);
    const umbralIzado = umbral + 0.8;
    const usaMotor = Boolean(
      velero.usar_motor_bajo_viento &&
      (motorPrevio ? rachaEfectiva < umbralIzado : rachaEfectiva < umbral)
    );

    let rv = cog;
    let rs = cog;
    let vp = usaMotor ? Number(velero.velocidad_motor_kt || 5.5) : 4.5;
    let ab = 0;
    let sog = vp;
    let enZonaMuerta = false;
    let imposiblePorCorriente = false;
    let twaConSigno = diferenciaAngularConSigno(viento.dir, rv);

    const ic = Number(corriente?.kt || 0);
    const dirC = Number(corriente?.dir || 0);
    const angCvsCOG = (dirC - cog) * DEG2RAD;
    const cPerp = ic * Math.sin(angCvsCOG); // + empuja a estribor del COG
    const cPara = ic * Math.cos(angCvsCOG); // + a favor del COG

    if (usaMotor) {
      vp = Math.max(0.5, Number(velero.velocidad_motor_kt || 5.5));
      ab = 0;
      const ratio = cPerp / vp;
      if (Math.abs(ratio) >= 0.98) {
        imposiblePorCorriente = true;
        rs = normalizarAngulo(cog - Math.sign(cPerp) * 80);
        rv = rs;
        sog = Math.max(0.2, vp * Math.cos(80 * DEG2RAD) + cPara);
      } else {
        const corrDeriva = Math.asin(ratio) * RAD2DEG;
        rs = normalizarAngulo(cog - corrDeriva);
        rv = rs;
        sog = Math.max(0.2, vp * Math.cos(corrDeriva * DEG2RAD) + cPara);
      }
      twaConSigno = diferenciaAngularConSigno(viento.dir, rv);
    } else {
      for (let iter = 0; iter < 6; iter++) {
        twaConSigno = diferenciaAngularConSigno(viento.dir, rv);
        const twaAbs = Math.abs(twaConSigno);
        if (twaAbs < angMin - 0.5) {
          enZonaMuerta = true;
          vp = velocidadPolar(velero, viento.kt, angMin);
          ab = abatimientoPorAngulo(velero, angMin, viento.kt);
        } else {
          enZonaMuerta = false;
          vp = velocidadPolar(velero, viento.kt, twaAbs);
          ab = abatimientoPorAngulo(velero, twaAbs, viento.kt);
        }

        const ratio = cPerp / Math.max(0.2, vp);
        if (Math.abs(ratio) >= 0.98) {
          imposiblePorCorriente = true;
          rs = normalizarAngulo(cog - Math.sign(cPerp) * 78);
          sog = Math.max(0.2, vp * Math.cos(78 * DEG2RAD) + cPara);
        } else {
          imposiblePorCorriente = false;
          const corrDeriva = Math.asin(ratio) * RAD2DEG;
          rs = normalizarAngulo(cog - corrDeriva);
          sog = Math.max(0.2, vp * Math.cos(corrDeriva * DEG2RAD) + cPara);
        }

        const signoViento = twaConSigno >= 0 ? 1 : -1;
        rv = normalizarAngulo(rs + signoViento * ab);
      }

      twaConSigno = diferenciaAngularConSigno(viento.dir, rv);
      if (Math.abs(twaConSigno) < angMin - 0.5) {
        enZonaMuerta = true;
      }
    }

    const rm = normalizarAngulo(rv - dm);
    const rc = normalizarAngulo(rm - desvio);
    const amura = usaMotor
      ? {
          banda: "Motor",
          punto: "Motor auxiliar",
          texto: `Motor auxiliar (viento ${viento.kt.toFixed(1)} kt < ${umbral} kt)`
        }
      : nombreAmuraYPopa(twaConSigno, angMin);

    return {
      rv: Number(rv.toFixed(1)),
      rs: Number(rs.toFixed(1)),
      rm: Number(rm.toFixed(1)),
      rc: Number(rc.toFixed(1)),
      vp: Number(vp.toFixed(2)),
      ab: Number(ab.toFixed(1)),
      sog: Number(sog.toFixed(2)),
      usaMotor,
      enZonaMuerta,
      imposiblePorCorriente,
      twaConSigno,
      twa_deg: Math.round(twaConSigno),
      amura
    };
  }

  // ---- Resolución matemática de Estima para una pierna (WP1 -> WP2) ----
  // Integra por sub-pasos en bordes largos (> 4,5 MN) para reflejar evolución de viento,
  // cambios de marea/corriente y transiciones Motor <-> Vela durante la navegación.
  function resolverPierna({
    indice,
    p1,
    p2,
    horaSalida,
    velero,
    obtenerViento,
    obtenerMarea,
    obtenerCorriente,
    declinacionOverride,
    region,
    senales,
    reportesEvitar
  }) {
    const dist = distanciaMN(p1.lat, p1.lon, p2.lat, p2.lon);
    const cog = rumboVerdadero(p1.lat, p1.lon, p2.lat, p2.lon);
    const midLat = (p1.lat + p2.lat) / 2;
    const midLon = (p1.lon + p2.lon) / 2;
    const desvio = Number(velero.desvio_compas_deg || 0);
    const angMin = Number(velero.angulo_cenida_deg || 40);

    const numSub = dist > 4.5 ? Math.min(16, Math.max(2, Math.ceil(dist / 5.5))) : 1;
    const subDist = dist / numSub;
    const midSubIdx = Math.floor(numSub / 2);

    let tActualMs = horaSalida.getTime();
    let duracionH = 0;
    let tiempoMotorH = 0;
    let tiempoVelaH = 0;
    let vpPond = 0;
    let abPond = 0;
    let motorEstado = false;
    let enZonaMuerta = false;
    let imposiblePorCorriente = false;

    let repSol = null;
    let repViento = null;
    let repMarea = null;
    let repCorriente = null;
    let repDm = 0;

    let vientoInicio = null;
    let vientoFin = null;
    let vientoMaxKt = -1;
    let corrEstadosSet = new Set();
    const transiciones = [];

    for (let s = 0; s < numSub; s++) {
      const fMid = (s + 0.5) / numSub;
      const latS = p1.lat + (p2.lat - p1.lat) * fMid;
      const lonS = p1.lon + (p2.lon - p1.lon) * fMid;
      const tS = new Date(tActualMs);

      const wS = obtenerViento(latS, lonS, tS);
      const mS = obtenerMarea(latS, lonS, tS);
      const cS = obtenerCorriente(latS, lonS, tS);
      const dmS = Number.isFinite(declinacionOverride)
        ? declinacionOverride
        : declinacionMagnetica(latS, lonS, tS);

      const solS = resolverTrianguloEnInstante({
        cog,
        viento: wS,
        corriente: cS,
        dm: dmS,
        desvio,
        velero,
        motorPrevio: s > 0 ? motorEstado : false
      });

      if (s === 0) {
        vientoInicio = wS;
      } else if (solS.usaMotor !== motorEstado) {
        transiciones.push({
          tipo: solS.usaMotor ? "vela_a_motor" : "motor_a_vela",
          hora: new Date(tActualMs),
          dist_mn: Number((s * subDist).toFixed(1)),
          viento_kt: Number(wS.kt.toFixed(1)),
          viento_dir: Math.round(wS.dir)
        });
      }
      motorEstado = solS.usaMotor;
      vientoFin = wS;
      if (wS.kt > vientoMaxKt) vientoMaxKt = wS.kt;
      if (cS?.estado && cS.estado !== "estoa") corrEstadosSet.add(cS.estado);

      if (solS.enZonaMuerta && !solS.usaMotor) enZonaMuerta = true;
      if (solS.imposiblePorCorriente) imposiblePorCorriente = true;

      const dtSub = dist > 0 ? subDist / Math.max(0.2, solS.sog) : 0;
      duracionH += dtSub;
      if (solS.usaMotor) tiempoMotorH += dtSub;
      else tiempoVelaH += dtSub;
      vpPond += solS.vp * dtSub;
      abPond += solS.ab * dtSub;

      if (s === midSubIdx || !repSol) {
        repSol = solS;
        repViento = wS;
        repMarea = mS;
        repCorriente = cS;
        repDm = dmS;
      }

      tActualMs += dtSub * 3600000;
    }

    const viento = repViento;
    const marea = repMarea;
    const corriente = repCorriente;
    const dm = repDm;
    const rv = repSol.rv;
    const rs = repSol.rs;
    const rm = repSol.rm;
    const rc = repSol.rc;
    const twaConSigno = repSol.twaConSigno;
    const vp = duracionH > 0 ? vpPond / duracionH : repSol.vp;
    const ab = duracionH > 0 ? abPond / duracionH : repSol.ab;
    const sog = duracionH > 0 ? dist / duracionH : repSol.sog;
    const pctMotor = duracionH > 0
      ? Math.round((tiempoMotorH / duracionH) * 100)
      : (repSol.usaMotor ? 100 : 0);
    const esMixto = tiempoMotorH > 0.02 && tiempoVelaH > 0.02;
    const usaMotor = esMixto ? (pctMotor >= 50) : (tiempoMotorH > 0 || repSol.usaMotor);
    const cambioMarea = corrEstadosSet.has("creciente") && corrEstadosSet.has("bajante");
    const deltaVientoKt = vientoInicio && vientoFin ? Math.abs(vientoFin.kt - vientoInicio.kt) : 0;
    const deltaVientoDir = vientoInicio && vientoFin
      ? Math.abs(diferenciaAngularConSigno(vientoFin.dir, vientoInicio.dir))
      : 0;

    const eta = new Date(horaSalida.getTime() + duracionH * 3600000);
    const horaMedia = new Date(horaSalida.getTime() + (duracionH / 2) * 3600000);
    const sol = calcularSol(midLat, midLon, horaMedia);

    // Muestrear profundidad, calidad de fondo y peligros a lo largo del borde
    const pasos = Math.max(8, Math.min(28, Math.ceil(dist * 2.5)));
    let sondaMinPrs = Infinity;
    let caladoDetMin = Infinity;
    let cruzaTierra = false;
    let fondoResumen = "";
    const peligrosSet = new Map();
    const cartasSet = new Set();

    for (let s = 0; s <= pasos; s++) {
      const f = s / pasos;
      const latS = p1.lat + (p2.lat - p1.lat) * f;
      const lonS = p1.lon + (p2.lon - p1.lon) * f;
      const tS = new Date(horaSalida.getTime() + duracionH * f * 3600000);
      const mS = obtenerMarea(latS, lonS, tS);
      const env = evaluarSondaYEntorno(region, latS, lonS);
      if (env.enTierra) {
        cruzaTierra = true;
        peligrosSet.set(`tierra_${env.banco}`, `Cruza costa/isla: ${env.banco}`);
      }
      if (env.sonda_prs_m < sondaMinPrs) {
        sondaMinPrs = env.sonda_prs_m;
      }
      const profReal = env.sonda_prs_m + mS.altura_m;
      if (profReal < caladoDetMin) {
        caladoDetMin = profReal;
      }
      if (s === Math.floor(pasos / 2)) {
        fondoResumen = env.fondo;
      }
      if (env.banco && !env.enTierra) {
        peligrosSet.set(`banco_${env.banco}`, `${env.banco} (sonda ${env.sonda_prs_m.toFixed(1)} m PRS)`);
      }
      if (env.canal && env.canal.trafico_comercial) {
        peligrosSet.set(`canal_${env.canal.id}`, `Cruce ${env.canal.nombre} (tráfico comercial)`);
      }
      cartasSet.add(cartaOficialParaPunto(region, latS, lonS));
    }

    // Buscar señales/pecios/peligros cercanos al segmento
    const margenRespeto = Number(velero.margen_respeto_mn || 0.15);
    const radioAviso = Math.max(0.45, margenRespeto * 2.2);
    let violaMargen = false;
    const senalesCercanas = [];

    if (Array.isArray(senales)) {
      for (let i = 0; i < senales.length; i++) {
        const sn = senales[i];
        const dSeg = distanciaPuntoASegmentoMN(sn.lat, sn.lon, p1.lat, p1.lon, p2.lat, p2.lon);
        if (dSeg <= radioAviso && sn.peligro) {
          const banda = diferenciaAngularConSigno(rumboVerdadero(p1.lat, p1.lon, sn.lat, sn.lon), cog) >= 0
            ? "estribor"
            : "babor";
          senalesCercanas.push({
            id: sn.id,
            nombre: sn.nombre,
            lat: sn.lat,
            lon: sn.lon,
            dist_mn: Number(dSeg.toFixed(2)),
            banda,
            ciega: sn.ciega,
            luz: sn.luz?.texto || "Ciega"
          });
          if (dSeg < margenRespeto) {
            violaMargen = true;
            peligrosSet.set(`margen_${sn.id}`, `¡Muy cerca (${dSeg.toFixed(2)} MN) de ${sn.nombre} por ${banda}!`);
          } else {
            peligrosSet.set(`pel_${sn.id}`, `${sn.nombre} a ${dSeg.toFixed(2)} MN por ${banda}`);
          }
        }
      }
    }

    // Chequear reportes comunitarios/propios con zona a evitar
    if (Array.isArray(reportesEvitar)) {
      reportesEvitar.forEach((rep) => {
        if (!Number.isFinite(Number(rep.lat)) || !Number.isFinite(Number(rep.lon))) return;
        const dSeg = distanciaPuntoASegmentoMN(Number(rep.lat), Number(rep.lon), p1.lat, p1.lon, p2.lat, p2.lon);
        const rad = Number(rep.radio_evitar_mn || 0.35);
        if (dSeg <= Math.max(rad, 0.5)) {
          peligrosSet.set(`rep_${rep.id}`, `Reporte navegante: ${rep.descripcion}`);
          if (rep.evitar_en_simulacion && dSeg < rad) violaMargen = true;
        }
      });
    }

    // Evaluar estado de seguridad del borde
    const caladoMinRequerido = Number(velero.calado_m || 1.2) + Number(velero.resguardo_quilla_m || 0.35);
    let estado = "ok";
    const alertas = [];
    if (cruzaTierra) {
      estado = "peligro";
      alertas.push("El borde atraviesa tierra firme o una isla.");
    }
    if (caladoDetMin < Number(velero.calado_m || 1.2)) {
      estado = "peligro";
      alertas.push(`Calado insuficiente (${caladoDetMin.toFixed(2)} m disponibles vs ${Number(velero.calado_m).toFixed(2)} m de calado).`);
    } else if (caladoDetMin < caladoMinRequerido) {
      if (estado !== "peligro") estado = "precaucion";
      alertas.push(`Poco resguardo bajo quilla (${caladoDetMin.toFixed(2)} m vs ${caladoMinRequerido.toFixed(2)} m recomendados).`);
    }
    if (enZonaMuerta) {
      estado = "peligro";
      alertas.push(`Rumbo dentro del ángulo muerto de ceñida (${Math.round(Math.abs(twaConSigno))}° < ${angMin}°): necesitás bordejear.`);
    }
    if (violaMargen) {
      if (estado !== "peligro") estado = "precaucion";
      alertas.push(`Borde a menos de ${margenRespeto.toFixed(2)} MN de un peligro o señal.`);
    }
    if (imposiblePorCorriente) {
      if (estado !== "peligro") estado = "precaucion";
      alertas.push("Corriente transversal muy intensa respecto a la velocidad del barco.");
    }

    let amuraInfo;
    if (esMixto) {
      const primeraTrans = transiciones[0];
      const flecha = primeraTrans?.tipo === "motor_a_vela" ? "Motor → Vela" : "Vela → Motor";
      amuraInfo = {
        banda: pctMotor >= 50 ? "Motor" : nombreAmuraYPopa(twaConSigno, angMin).banda,
        punto: `Mixto (${flecha})`,
        texto: `${flecha} (${100 - pctMotor}% vela · viento ${vientoInicio.kt.toFixed(0)}→${vientoFin.kt.toFixed(0)} kt)`
      };
    } else if (usaMotor) {
      const rachaTxt = Number.isFinite(Number(viento.gusts)) ? Math.max(viento.kt, Number(viento.gusts)) : viento.kt;
      amuraInfo = {
        banda: "Motor",
        punto: "Motor auxiliar",
        texto: `Motor auxiliar (racha ${rachaTxt.toFixed(1)} kt < ${velero.umbral_motor_kt} kt)`
      };
    } else {
      amuraInfo = nombreAmuraYPopa(twaConSigno, angMin);
    }

    return {
      indice,
      desde: p1,
      hasta: p2,
      distancia_mn: Number(dist.toFixed(2)),
      cog: Number(cog.toFixed(1)),
      rs: Number(rs.toFixed(1)),
      rv: Number(rv.toFixed(1)),
      rm: Number(rm.toFixed(1)),
      rc: Number(rc.toFixed(1)),
      dm,
      desvio,
      vp: Number(vp.toFixed(2)),
      sog: Number(sog.toFixed(2)),
      duracion_h: Number(duracionH.toFixed(3)),
      hora_salida: horaSalida,
      eta,
      viento,
      marea,
      corriente,
      abatimiento_deg: Number(ab.toFixed(1)),
      twa_deg: Math.round(twaConSigno),
      amura: amuraInfo,
      usa_motor: usaMotor,
      es_mixto: esMixto,
      pct_motor: pctMotor,
      cambio_marea: cambioMarea,
      delta_viento_kt: Number(deltaVientoKt.toFixed(1)),
      delta_viento_dir: Math.round(deltaVientoDir),
      viento_max_kt: Number(Math.max(viento.kt, vientoMaxKt).toFixed(1)),
      transiciones,
      en_zona_muerta: enZonaMuerta,
      es_nocturno: sol.esNoche,
      sol,
      sonda_min_prs_m: Number(sondaMinPrs.toFixed(2)),
      calado_determinante_m: Number(caladoDetMin.toFixed(2)),
      calidad_fondo: fondoResumen || "Fango y Arena [F / A]",
      peligros: Array.from(peligrosSet.values()).slice(0, 6),
      senales_cercanas: senalesCercanas.slice(0, 8),
      cartas: Array.from(cartasSet),
      estado,
      alertas
    };
  }

  // ---- Diagrama SVG del Triángulo de Velocidades para estudiar Estima ----
  function renderTrianguloVelocidadesSVG(pierna) {
    if (!pierna) return "";
    const cx = 170;
    const cy = 145;
    const maxV = Math.max(pierna.vp, pierna.sog, pierna.corriente.kt, 1);
    const scale = 92 / maxV;

    const toXY = (mag, deg) => {
      const r = deg * DEG2RAD;
      return {
        x: cx + mag * scale * Math.sin(r),
        y: cy - mag * scale * Math.cos(r)
      };
    };

    const pProa = toXY(pierna.vp, pierna.rv);
    const pSup = toXY(pierna.vp, pierna.rs);
    const pFin = {
      x: pSup.x + pierna.corriente.kt * scale * Math.sin(pierna.corriente.dir * DEG2RAD),
      y: pSup.y - pierna.corriente.kt * scale * Math.cos(pierna.corriente.dir * DEG2RAD)
    };

    // Flecha de viento (en esquina superior derecha indicando hacia donde sopla = dir + 180)
    const wCx = 300;
    const wCy = 46;
    const wRad = normalizarAngulo(pierna.viento.dir + 180) * DEG2RAD;
    const wX1 = wCx - 16 * Math.sin(wRad);
    const wY1 = wCy + 16 * Math.cos(wRad);
    const wX2 = wCx + 16 * Math.sin(wRad);
    const wY2 = wCy - 16 * Math.cos(wRad);

    return `
      <svg viewBox="0 0 340 290" class="triangulo-svg" role="img" aria-label="Triángulo de velocidades de la pierna ${pierna.indice + 1}">
        <defs>
          <marker id="arr-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563eb" />
          </marker>
          <marker id="arr-orange" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#ea7019" />
          </marker>
          <marker id="arr-green" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#15803d" />
          </marker>
          <marker id="arr-wind" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#0284c7" />
          </marker>
        </defs>

        <!-- Rosa guía sutil -->
        <circle cx="${cx}" cy="${cy}" r="110" fill="none" stroke="#dbe3ea" stroke-dasharray="4 4" />
        <line x1="${cx}" y1="${cy - 118}" x2="${cx}" y2="${cy + 118}" stroke="#e2e8f0" />
        <line x1="${cx - 118}" y1="${cy}" x2="${cx + 118}" y2="${cy}" stroke="#e2e8f0" />
        <text x="${cx}" y="${cy - 122}" text-anchor="middle" font-size="11" font-weight="700" fill="#243d66">N (000°)</text>
        <text x="${cx + 124}" y="${cy + 4}" text-anchor="start" font-size="10" fill="#64748b">E</text>
        <text x="${cx}" y="${cy + 132}" text-anchor="middle" font-size="10" fill="#64748b">S</text>
        <text x="${cx - 124}" y="${cy + 4}" text-anchor="end" font-size="10" fill="#64748b">W</text>

        <!-- Indicador de viento -->
        <circle cx="${wCx}" cy="${wCy}" r="24" fill="#f0f9ff" stroke="#bae6fd" />
        <line x1="${wX1.toFixed(1)}" y1="${wY1.toFixed(1)}" x2="${wX2.toFixed(1)}" y2="${wY2.toFixed(1)}" stroke="#0284c7" stroke-width="2.4" marker-end="url(#arr-wind)" />
        <text x="${wCx}" y="${wCy + 36}" text-anchor="middle" font-size="9.5" font-weight="600" fill="#0369a1">Viento ${formatoGrados(pierna.viento.dir)} · ${pierna.viento.kt}kt</text>

        <!-- Línea de proa Rv (punteada si hay abatimiento) -->
        ${pierna.abatimiento_deg > 0 ? `<line x1="${cx}" y1="${cy}" x2="${pProa.x.toFixed(1)}" y2="${pProa.y.toFixed(1)}" stroke="#60a5fa" stroke-width="1.8" stroke-dasharray="4 3" />` : ""}

        <!-- Vector Superficie (Vp, Rs) -->
        <line x1="${cx}" y1="${cy}" x2="${pSup.x.toFixed(1)}" y2="${pSup.y.toFixed(1)}" stroke="#2563eb" stroke-width="2.8" marker-end="url(#arr-blue)" />

        <!-- Vector Corriente -->
        <line x1="${pSup.x.toFixed(1)}" y1="${pSup.y.toFixed(1)}" x2="${pFin.x.toFixed(1)}" y2="${pFin.y.toFixed(1)}" stroke="#ea7019" stroke-width="2.6" marker-end="url(#arr-orange)" />

        <!-- Vector Resultante sobre el fondo (SOG, COG) -->
        <line x1="${cx}" y1="${cy}" x2="${pFin.x.toFixed(1)}" y2="${pFin.y.toFixed(1)}" stroke="#15803d" stroke-width="3.1" marker-end="url(#arr-green)" />

        <circle cx="${cx}" cy="${cy}" r="4" fill="#182a47" />
      </svg>
    `;
  }

  window.HorizonteEstima = {
    VELERO_PRESETS,
    POLAR_TWS,
    POLAR_TWA,
    clonarVelero,
    normalizarAngulo,
    diferenciaAngularConSigno,
    formatoGrados,
    formatoCoordNautica,
    formatoDuracion,
    formatoHoraLocal,
    formatoFechaHoraCorta,
    direccionCardinal,
    distanciaMN,
    rumboVerdadero,
    puntoDestino,
    declinacionMagnetica,
    calcularSol,
    velocidadPolar,
    abatimientoPorAngulo,
    nombreAmuraYPopa,
    encontrarEstacionMarea,
    calcularMareaEnInstante,
    generarCurvaMarea24h,
    calcularCorrientePorCarta,
    obtenerBboxPoligono,
    puntoEnPoligono,
    distanciaPuntoASegmentoMN,
    distanciaPuntoAPoligonoMN,
    evaluarSondaYEntorno,
    cartaOficialParaPunto,
    resolverTrianguloEnInstante,
    resolverPierna,
    renderTrianguloVelocidadesSVG
  };
})();
