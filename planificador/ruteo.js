(() => {
  "use strict";

  // Motor de Simulación de Derrota Óptima a Vela (Isócronas Modificadas + Pasos Náuticos + Margen de Respeto)
  // Diseñado para generar derrotas realistas (bordejos largos y limpios, respeto a bancos/boyas/peligros,
  // aprovechamiento de corriente y modo motor auxiliar cuando el viento cae debajo del umbral).

  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;

  function segmentLibreDeObstaculos({
    p1,
    p2,
    horaInicio,
    duracionH,
    velero,
    obtenerMarea,
    region,
    peligrosPuntuales,
    reportesEvitar
  }) {
    const E = window.HorizonteEstima;
    const dist = E.distanciaMN(p1.lat, p1.lon, p2.lat, p2.lon);
    const pasos = Math.max(3, Math.min(20, Math.ceil(dist * 2.0)));
    const margenMN = Number(velero.margen_respeto_mn || 0.15);
    const margenTierra = Math.max(0.08, margenMN * 0.7);
    const margenBanco = margenMN * 0.65;
    const margenRef = margenMN * 0.75;
    const caladoMin = Number(velero.calado_m || 1.2) + Number(velero.resguardo_quilla_m || 0.35);

    const segMinLat = p1.lat < p2.lat ? p1.lat : p2.lat;
    const segMaxLat = p1.lat > p2.lat ? p1.lat : p2.lat;
    const segMinLon = p1.lon < p2.lon ? p1.lon : p2.lon;
    const segMaxLon = p1.lon > p2.lon ? p1.lon : p2.lon;
    const padLat = Math.max(margenMN, 0.2) / 60 + 0.002;
    const padLon = Math.max(margenMN, 0.2) / 42 + 0.003;

    // Prefiltrar polígonos por AABB del segmento (descarta >90% de polígonos en O(1))
    const tierrasRaw = region?.tierras_exclusion || [];
    const tierrasCerca = [];
    for (let i = 0; i < tierrasRaw.length; i++) {
      const bb = E.obtenerBboxPoligono(tierrasRaw[i].poligono);
      if (
        bb &&
        segMaxLat + padLat >= bb.minLat &&
        segMinLat - padLat <= bb.maxLat &&
        segMaxLon + padLon >= bb.minLon &&
        segMinLon - padLon <= bb.maxLon
      ) {
        tierrasCerca.push(tierrasRaw[i]);
      }
    }

    const bancosRaw = region?.bancos_peligros || [];
    const bancosCerca = [];
    for (let i = 0; i < bancosRaw.length; i++) {
      const bb = E.obtenerBboxPoligono(bancosRaw[i].poligono);
      if (
        bb &&
        segMaxLat + padLat >= bb.minLat &&
        segMinLat - padLat <= bb.maxLat &&
        segMaxLon + padLon >= bb.minLon &&
        segMinLon - padLon <= bb.maxLon
      ) {
        bancosCerca.push(bancosRaw[i]);
      }
    }

    const refuladosRaw = region?.refulados || [];
    const refuladosCerca = [];
    for (let i = 0; i < refuladosRaw.length; i++) {
      const bb = E.obtenerBboxPoligono(refuladosRaw[i].poligono);
      if (
        bb &&
        segMaxLat + padLat >= bb.minLat &&
        segMinLat - padLat <= bb.maxLat &&
        segMaxLon + padLon >= bb.minLon &&
        segMinLon - padLon <= bb.maxLon
      ) {
        refuladosCerca.push(refuladosRaw[i]);
      }
    }

    // 4. Margen de respeto a peligros puntuales (pecios, rocas, boyas de peligro) con prefiltro AABB
    if (Array.isArray(peligrosPuntuales)) {
      const pelPadLat = margenMN / 60 + 0.001;
      const pelPadLon = margenMN / 42 + 0.002;
      for (let i = 0; i < peligrosPuntuales.length; i++) {
        const pel = peligrosPuntuales[i];
        if (
          pel.lat < segMinLat - pelPadLat ||
          pel.lat > segMaxLat + pelPadLat ||
          pel.lon < segMinLon - pelPadLon ||
          pel.lon > segMaxLon + pelPadLon
        ) {
          continue;
        }
        const dSeg = E.distanciaPuntoASegmentoMN(pel.lat, pel.lon, p1.lat, p1.lon, p2.lat, p2.lon);
        if (dSeg < margenMN) {
          return false;
        }
      }
    }

    // 5. Zonas de evitación reportadas por el navegante / comunidad
    if (Array.isArray(reportesEvitar) && reportesEvitar.length) {
      for (let i = 0; i < reportesEvitar.length; i++) {
        const rep = reportesEvitar[i];
        if (!rep.evitar_en_simulacion) continue;
        const rLat = Number(rep.lat);
        const rLon = Number(rep.lon);
        if (!Number.isFinite(rLat) || !Number.isFinite(rLon)) continue;
        const rad = Math.max(0.15, Number(rep.radio_evitar_mn || 0.35));
        const rPadLat = rad / 60 + 0.001;
        const rPadLon = rad / 42 + 0.002;
        if (
          rLat < segMinLat - rPadLat ||
          rLat > segMaxLat + rPadLat ||
          rLon < segMinLon - rPadLon ||
          rLon > segMaxLon + rPadLon
        ) {
          continue;
        }
        const dSeg = E.distanciaPuntoASegmentoMN(rLat, rLon, p1.lat, p1.lon, p2.lat, p2.lon);
        if (dSeg < rad) {
          return false;
        }
      }
    }

    // Evaluar marea una sola vez para pasos cortos (<= 1.5 h) o interpolando inicio/fin en tramos largos
    const midLat = (p1.lat + p2.lat) * 0.5;
    const midLon = (p1.lon + p2.lon) * 0.5;
    const tIniMs = horaInicio.getTime();
    const usarMareaUnica = (duracionH || 0) <= 1.5;
    const mareaMid = usarMareaUnica
      ? obtenerMarea(midLat, midLon, new Date(tIniMs + (duracionH || 0) * 1800000))
      : null;
    const mareaIni = usarMareaUnica ? mareaMid : obtenerMarea(p1.lat, p1.lon, horaInicio);
    const mareaFin = usarMareaUnica
      ? mareaMid
      : obtenerMarea(p2.lat, p2.lon, new Date(tIniMs + (duracionH || 0) * 3600000));

    for (let s = 1; s <= pasos; s++) {
      const f = s / pasos;
      const lat = p1.lat + (p2.lat - p1.lat) * f;
      const lon = p1.lon + (p2.lon - p1.lon) * f;

      // 1. Tierra e islas con margen de respeto
      for (let i = 0; i < tierrasCerca.length; i++) {
        if (E.distanciaPuntoAPoligonoMN(lat, lon, tierrasCerca[i].poligono, margenTierra) < margenTierra) {
          return false;
        }
      }

      // 2. Profundidad real (sonda + marea) en ese punto y horario (modo rápido sin calidad de fondo)
      const alturaMarea = usarMareaUnica
        ? mareaMid.altura_m
        : mareaIni.altura_m + (mareaFin.altura_m - mareaIni.altura_m) * f;
      const env = E.evaluarSondaYEntorno(region, lat, lon, true);
      if (env.enTierra) return false;
      if (env.sonda_prs_m + alturaMarea < caladoMin) {
        return false;
      }

      // 3. Respeto lateral a bancos y refulados no navegables para este calado
      if (!env.canal) {
        for (let i = 0; i < bancosCerca.length; i++) {
          const b = bancosCerca[i];
          if (b.sonda_prs_m + alturaMarea < caladoMin) {
            if (E.distanciaPuntoAPoligonoMN(lat, lon, b.poligono, margenBanco) < margenBanco) {
              return false;
            }
          }
        }
        for (let i = 0; i < refuladosCerca.length; i++) {
          const r = refuladosCerca[i];
          if (r.sonda_prs_m + alturaMarea < caladoMin) {
            if (E.distanciaPuntoAPoligonoMN(lat, lon, r.poligono, margenRef) < margenRef) {
              return false;
            }
          }
        }
      }
    }

    return true;
  }

  // Avanza un paso de tiempo dtHoras desde `nodo` apuntando a `rumboProa` (Rv)
  function avanzarPaso({
    nodo,
    rumboProa,
    dtHoras,
    velero,
    obtenerViento,
    obtenerMarea,
    obtenerCorriente,
    vientoPre,
    corrientePre
  }) {
    const E = window.HorizonteEstima;
    const viento = vientoPre || obtenerViento(nodo.lat, nodo.lon, nodo.tiempo);
    const corriente = corrientePre || obtenerCorriente(nodo.lat, nodo.lon, nodo.tiempo);
    const angMin = Number(velero.angulo_cenida_deg || 40);
    const umbral = Number(velero.umbral_motor_kt || 5.0);
    // Evaluar motor auxiliar por RACHA (no por base), con histéresis +0.8 kt al volver a vela
    const rachaEfectiva = Number.isFinite(Number(viento.gusts))
      ? Math.max(Number(viento.kt || 0), Number(viento.gusts))
      : Number(viento.kt || 0);
    const usaMotor = Boolean(
      velero.usar_motor_bajo_viento &&
      (nodo.usaMotor ? rachaEfectiva < umbral + 0.8 : rachaEfectiva < umbral)
    );

    const twaConSigno = E.diferenciaAngularConSigno(viento.dir, rumboProa);
    const twaAbs = Math.abs(twaConSigno);
    if (!usaMotor && twaAbs < angMin - 0.5) {
      return null; // Dentro del ángulo muerto de ceñida
    }

    const vp = usaMotor
      ? Math.max(0.5, Number(velero.velocidad_motor_kt || 5.5))
      : E.velocidadPolar(velero, viento.kt, twaAbs);
    const ab = usaMotor ? 0 : E.abatimientoPorAngulo(velero, twaAbs, viento.kt);

    // Rumbo de superficie tras abatimiento a sotavento
    const signoViento = twaConSigno >= 0 ? 1 : -1;
    const rs = E.normalizarAngulo(rumboProa - signoViento * ab);

    // Suma vectorial (Vp, Rs) + (Ic, DirC)
    const vx = vp * Math.sin(rs * DEG2RAD) + corriente.kt * Math.sin(corriente.dir * DEG2RAD);
    const vy = vp * Math.cos(rs * DEG2RAD) + corriente.kt * Math.cos(corriente.dir * DEG2RAD);
    const sog = Math.hypot(vx, vy);
    if (sog < 0.25) return null;

    const cog = E.normalizarAngulo(Math.atan2(vx, vy) * RAD2DEG);
    const distAvanzada = sog * dtHoras;
    const nextPos = E.puntoDestino(nodo.lat, nodo.lon, cog, distAvanzada);
    const amura = usaMotor ? "M" : (twaConSigno >= 0 ? "E" : "B");

    return {
      lat: nextPos.lat,
      lon: nextPos.lon,
      tiempo: new Date(nodo.tiempo.getTime() + dtHoras * 3600000),
      rumboProa,
      cog,
      sog,
      amura,
      usaMotor,
      vientoDir: viento.dir,
      vientoKt: viento.kt,
      corrEstado: corriente?.estado || "estoa"
    };
  }

  // Determina corredores náuticos realistas de salida/entrada (ida y vuelta)
  function obtenerWaypointsCorredor(region, origen, destino) {
    const E = window.HorizonteEstima;
    const pasos = region?.pasos_navegacion;
    if (!pasos) return [];

    const pts = [];
    const distTotal = E.distanciaMN(origen.lat, origen.lon, destino.lat, destino.lon);
    if (distTotal <= 6) return pts;

    const cercaSanIsidroOrig = E.distanciaMN(origen.lat, origen.lon, -34.448, -58.503) < 4.5;
    const cercaSanIsidroDest = E.distanciaMN(destino.lat, destino.lon, -34.448, -58.503) < 4.5;
    const cercaColoniaOrig = E.distanciaMN(origen.lat, origen.lon, -34.468, -57.854) < 5;
    const cercaColoniaDest = E.distanciaMN(destino.lat, destino.lon, -34.468, -57.854) < 5;
    const cercaMvdOrig = E.distanciaMN(origen.lat, origen.lon, -34.909, -56.127) < 12;
    const cercaMvdDest = E.distanciaMN(destino.lat, destino.lon, -34.909, -56.127) < 12;

    // Salidas limpias desde origen
    if (cercaSanIsidroOrig) {
      pts.push({ nombre: "Ex Costanero Km 19,3", lat: -34.4708, lon: -58.4692 });
      if (destino.lon > -58.20 && destino.lat >= -34.62) {
        pts.push({ nombre: "Cruce Mitre Km 25,2", lat: -34.5173, lon: -58.3512 });
        pts.push({ nombre: "Paso UNEN B", lat: -34.5141, lon: -58.3269 });
        pts.push({ nombre: "Paso UNEN A", lat: -34.4929, lon: -58.2916 });
      } else if (destino.lat < -34.62) {
        pts.push({ nombre: "Frente Bs. As. (Mitre Km 13,6)", lat: -34.5995, lon: -58.2587 });
      }
    } else if (cercaMvdOrig && destino.lon < -57.0) {
      pts.push({ nombre: "Pta. Carretas (S Emisario)", lat: -34.9623, lon: -56.1550 });
      pts.push({ nombre: "Faro La Panela (N)", lat: -34.9117, lon: -56.4482 });
    } else if (cercaColoniaOrig && destino.lon < -58.05) {
      pts.push({ nombre: "Salida Sur Colonia", lat: -34.4840, lon: -57.8760 });
      pts.push({ nombre: "Paso Farallón Km 60,1", lat: -34.5084, lon: -57.9400 });
    }

    // Aproximaciones limpias a destino
    if (cercaColoniaDest && origen.lon < -58.05) {
      pts.push({ nombre: "Paso Farallón Km 60,1", lat: -34.5084, lon: -57.9400 });
      pts.push({ nombre: "Aprox. Sur Colonia", lat: -34.4840, lon: -57.8760 });
    } else if (cercaMvdDest && origen.lon < -57.0) {
      pts.push({ nombre: "Faro La Panela (N)", lat: -34.9117, lon: -56.4482 });
      pts.push({ nombre: "Pta. Carretas (S Emisario)", lat: -34.9623, lon: -56.1550 });
    } else if (cercaSanIsidroDest) {
      if (origen.lon > -58.20 && origen.lat >= -34.62) {
        pts.push({ nombre: "Paso UNEN A", lat: -34.4929, lon: -58.2916 });
        pts.push({ nombre: "Paso UNEN B", lat: -34.5141, lon: -58.3269 });
        pts.push({ nombre: "Cruce Mitre Km 25,2", lat: -34.5173, lon: -58.3512 });
      } else if (origen.lat < -34.62) {
        pts.push({ nombre: "Frente Bs. As. (Mitre Km 13,6)", lat: -34.5995, lon: -58.2587 });
      }
      pts.push({ nombre: "Ex Costanero Km 19,3", lat: -34.4708, lon: -58.4692 });
    }

    return pts;
  }

  // Ruteo por Isócronas Modificadas para un tramo A -> B
  function rutearTramoIsocronas({
    pA,
    pB,
    horaInicio,
    velero,
    obtenerViento,
    obtenerMarea,
    obtenerCorriente,
    region,
    peligrosPuntuales,
    reportesEvitar
  }) {
    const E = window.HorizonteEstima;
    const distDirecta = E.distanciaMN(pA.lat, pA.lon, pB.lat, pB.lon);
    if (distDirecta < 0.25) {
      return { puntos: [pA, pB], isocronas: [], horaFin: horaInicio };
    }

    // 1. Intentar primero ruta directa si el tramo es corto/limpio y navegable sin zona muerta ni obstáculos
    const pruebaDirecta = E.resolverPierna({
      indice: 0,
      p1: pA,
      p2: pB,
      horaSalida: horaInicio,
      velero,
      obtenerViento,
      obtenerMarea,
      obtenerCorriente,
      region,
      senales: peligrosPuntuales,
      reportesEvitar
    });

    const directaLimpia =
      !pruebaDirecta.en_zona_muerta &&
      segmentLibreDeObstaculos({
        p1: pA,
        p2: pB,
        horaInicio,
        duracionH: pruebaDirecta.duracion_h,
        velero,
        obtenerMarea,
        region,
        peligrosPuntuales,
        reportesEvitar
      });

    const estableDirecto =
      !pruebaDirecta.es_mixto &&
      !pruebaDirecta.cambio_marea &&
      (pruebaDirecta.delta_viento_dir || 0) < 25 &&
      (pruebaDirecta.delta_viento_kt || 0) < 5;

    if (directaLimpia && distDirecta <= 12 && estableDirecto) {
      return {
        puntos: [pA, pB],
        isocronas: [],
        horaFin: pruebaDirecta.eta
      };
    }

    // 2. Método de Isócronas Modificadas con penalización de virada
    const dtHoras = distDirecta > 45 ? 1.0 : distDirecta > 15 ? 0.5 : 0.25;
    const maxPasos = Math.min(44, Math.max(12, Math.ceil((distDirecta / 2.2) / dtHoras) + 8));
    const penalizacionViradaH = 0.08; // ~5 min de penalización por virada para lograr bordejos largos y realistas
    const numSectores = 48;
    const sectorDeg = 360 / numSectores;

    const wIni = obtenerViento(pA.lat, pA.lon, horaInicio);
    const cIni = obtenerCorriente(pA.lat, pA.lon, horaInicio);
    const nodoRaiz = {
      lat: pA.lat,
      lon: pA.lon,
      tiempo: horaInicio,
      costoH: 0,
      amura: null,
      rumboProa: null,
      usaMotor: Boolean(
        velero.usar_motor_bajo_viento &&
        (Number.isFinite(Number(wIni.gusts)) ? Math.max(Number(wIni.kt || 0), Number(wIni.gusts)) : Number(wIni.kt || 0)) < Number(velero.umbral_motor_kt || 5.0)
      ),
      vientoDir: wIni.dir,
      vientoKt: wIni.kt,
      corrEstado: cIni?.estado || "estoa",
      padre: null
    };

    let frente = [nodoRaiz];
    const isocronasVis = [];
    let mejorLlegada = null;

    // Abanico relativo al rumbo hacia destino (paso 10° + laylines exactos de ceñida por nodo)
    const offsets = [];
    for (let o = -100; o <= 100; o += 10) {
      offsets.push(o);
    }
    const angMinVelero = Number(velero.angulo_cenida_deg || 40);

    for (let paso = 0; paso < maxPasos; paso++) {
      const candidatos = [];
      const distUmbralLlegada = Math.max(0.6, dtHoras * 5.2);

      for (let i = 0; i < frente.length; i++) {
        const nodo = frente[i];
        const distAlFin = E.distanciaMN(nodo.lat, nodo.lon, pB.lat, pB.lon);
        const rumboAlFin = E.rumboVerdadero(nodo.lat, nodo.lon, pB.lat, pB.lon);
        const vientoNodo = obtenerViento(nodo.lat, nodo.lon, nodo.tiempo);
        const corrienteNodo = obtenerCorriente(nodo.lat, nodo.lon, nodo.tiempo);

        // Probar llegada directa al destino si estamos cerca o en buena amura
        if (distAlFin <= distUmbralLlegada * 1.45) {
          const tramoFin = E.resolverPierna({
            indice: 0,
            p1: nodo,
            p2: pB,
            horaSalida: nodo.tiempo,
            velero,
            obtenerViento,
            obtenerMarea,
            obtenerCorriente,
            region,
            senales: peligrosPuntuales,
            reportesEvitar
          });
          if (
            !tramoFin.en_zona_muerta &&
            segmentLibreDeObstaculos({
              p1: nodo,
              p2: pB,
              horaInicio: nodo.tiempo,
              duracionH: tramoFin.duracion_h,
              velero,
              obtenerMarea,
              region,
              peligrosPuntuales,
              reportesEvitar
            })
          ) {
            const cambioAmura = nodo.amura && tramoFin.amura &&
              ((nodo.amura === "E" && tramoFin.amura.banda === "Babor") ||
               (nodo.amura === "B" && tramoFin.amura.banda === "Estribor"));
            const costoTotal = nodo.costoH + tramoFin.duracion_h + (cambioAmura ? penalizacionViradaH : 0);
            if (!mejorLlegada || costoTotal < mejorLlegada.costoH) {
              mejorLlegada = {
                lat: pB.lat,
                lon: pB.lon,
                tiempo: tramoFin.eta,
                costoH: costoTotal,
                amura: tramoFin.usa_motor ? "M" : (tramoFin.amura.banda === "Estribor" ? "E" : "B"),
                usaMotor: tramoFin.usa_motor,
                vientoDir: tramoFin.viento?.dir,
                vientoKt: tramoFin.viento?.kt,
                corrEstado: tramoFin.corriente?.estado || "estoa",
                padre: nodo
              };
            }
          }
        }

        // Expandir abanico de rumbos + laylines exactos de ceñida (Babor y Estribor)
        const rumbosProbar = new Array(offsets.length + 2);
        for (let k = 0; k < offsets.length; k++) {
          rumbosProbar[k] = E.normalizarAngulo(rumboAlFin + offsets[k]);
        }
        rumbosProbar[offsets.length] = E.normalizarAngulo(vientoNodo.dir + angMinVelero + 1);
        rumbosProbar[offsets.length + 1] = E.normalizarAngulo(vientoNodo.dir - angMinVelero - 1);

        for (let k = 0; k < rumbosProbar.length; k++) {
          const rv = rumbosProbar[k];
          const av = avanzarPaso({
            nodo,
            rumboProa: rv,
            dtHoras,
            velero,
            obtenerViento,
            obtenerMarea,
            obtenerCorriente,
            vientoPre: vientoNodo,
            corrientePre: corrienteNodo
          });
          if (!av) continue;

          if (
            !segmentLibreDeObstaculos({
              p1: nodo,
              p2: av,
              horaInicio: nodo.tiempo,
              duracionH: dtHoras,
              velero,
              obtenerMarea,
              region,
              peligrosPuntuales,
              reportesEvitar
            })
          ) {
            continue;
          }

          const cambioAmura = nodo.amura && av.amura !== nodo.amura && nodo.amura !== "M" && av.amura !== "M";
          const costoH = nodo.costoH + dtHoras + (cambioAmura ? penalizacionViradaH : 0);
          const nuevaDistFin = E.distanciaMN(av.lat, av.lon, pB.lat, pB.lon);
          // Poda suave: no alejarse absurdamente del destino
          if (nuevaDistFin > distDirecta * 1.45 + 6) continue;

          candidatos.push({
            lat: av.lat,
            lon: av.lon,
            tiempo: av.tiempo,
            costoH,
            amura: av.amura,
            usaMotor: av.usaMotor,
            vientoDir: av.vientoDir,
            vientoKt: av.vientoKt,
            corrEstado: av.corrEstado,
            rumboProa: av.rumboProa,
            distFin: nuevaDistFin,
            padre: nodo
          });
        }
      }

      if (mejorLlegada && paso >= 1) {
        // Ya encontramos llegada óptima en este frente
        break;
      }
      if (!candidatos.length) break;

      // Poda por sectores angulares desde el origen + preservación de ambas amuras (E y B)
      // para que los bordejos hacia el destino no se colapsen prematuramente.
      const mejoresPorSector = new Map();
      for (let i = 0; i < candidatos.length; i++) {
        const c = candidatos[i];
        const bearingDesdeA = E.rumboVerdadero(pA.lat, pA.lon, c.lat, c.lon);
        const sector = Math.floor(bearingDesdeA / sectorDeg);
        const key = `${sector}_${c.amura}`;
        // Score: priorizar cercanía al destino penalizando cambios de amura
        const score = c.distFin + (c.costoH - (paso + 1) * dtHoras) * 4.5;
        const prev = mejoresPorSector.get(key);
        if (!prev || score < prev.score) {
          mejoresPorSector.set(key, { nodo: c, score });
        }
      }

      const nuevoFrente = Array.from(mejoresPorSector.values())
        .sort((a, b) => a.score - b.score)
        .slice(0, 24)
        .map((x) => x.nodo);

      if (!nuevoFrente.length) break;
      frente = nuevoFrente;

      // Guardar envolvente simplificada para capa opcional de isócronas
      const isoPts = nuevoFrente
        .map((n) => ({ lat: n.lat, lon: n.lon, ang: E.rumboVerdadero(pA.lat, pA.lon, n.lat, n.lon) }))
        .sort((a, b) => a.ang - b.ang)
        .map((n) => [n.lat, n.lon]);
      if (isoPts.length >= 3) {
        isocronasVis.push({ paso: paso + 1, horas: Number(((paso + 1) * dtHoras).toFixed(2)), coords: isoPts });
      }
    }

    // Si las isócronas no lograron tocar el destino exacto, intentar bordejo geométrico clásico de 1 virada
    if (!mejorLlegada) {
      if (directaLimpia) {
        return { puntos: [pA, pB], isocronas: isocronasVis, horaFin: pruebaDirecta.eta };
      }
      const bordejo = construirBordejoClasico({
        pA,
        pB,
        horaInicio,
        velero,
        obtenerViento,
        obtenerMarea,
        obtenerCorriente,
        region,
        peligrosPuntuales,
        reportesEvitar
      });
      return { puntos: bordejo.puntos, isocronas: isocronasVis, horaFin: bordejo.horaFin };
    }

    // Reconstruir cadena de nodos
    const crudos = [];
    let curr = mejorLlegada;
    while (curr) {
      crudos.push(curr);
      curr = curr.padre;
    }
    crudos.reverse();

    // Simplificación náutica: unir pasos consecutivos que mantengan la misma amura/rumbo y estén libres de obstáculos
    const limpios = simplificarDerrotaNautica({
      nodos: crudos,
      velero,
      obtenerViento,
      obtenerMarea,
      obtenerCorriente,
      region,
      peligrosPuntuales,
      reportesEvitar
    });

    return {
      puntos: limpios,
      isocronas: isocronasVis,
      horaFin: mejorLlegada.tiempo
    };
  }

  function construirBordejoClasico({
    pA,
    pB,
    horaInicio,
    velero,
    obtenerViento,
    obtenerMarea,
    obtenerCorriente,
    region,
    peligrosPuntuales,
    reportesEvitar
  }) {
    const E = window.HorizonteEstima;
    const viento = obtenerViento((pA.lat + pB.lat) / 2, (pA.lon + pB.lon) / 2, horaInicio);
    const angCe = Number(velero.angulo_cenida_deg || 42) + 3;
    const dist = E.distanciaMN(pA.lat, pA.lon, pB.lat, pB.lon);
    const cog = E.rumboVerdadero(pA.lat, pA.lon, pB.lat, pB.lon);
    const diff = Math.abs(E.diferenciaAngularConSigno(viento.dir, cog));

    // Si es ceñida pura, probar un bordejo de 1 virada (estribor primero o babor primero)
    if (diff < angCe) {
      const r1 = E.normalizarAngulo(viento.dir + angCe);
      const r2 = E.normalizarAngulo(viento.dir - angCe);
      const mitad = dist / (2 * Math.max(0.25, Math.cos(angCe * DEG2RAD)));

      const cand1 = E.puntoDestino(pA.lat, pA.lon, r1, mitad);
      const cand2 = E.puntoDestino(pA.lat, pA.lon, r2, mitad);
      for (const wp of [cand1, cand2]) {
        const ok1 = segmentLibreDeObstaculos({
          p1: pA,
          p2: wp,
          horaInicio,
          duracionH: mitad / 4,
          velero,
          obtenerMarea,
          region,
          peligrosPuntuales,
          reportesEvitar
        });
        const ok2 = segmentLibreDeObstaculos({
          p1: wp,
          p2: pB,
          horaInicio: new Date(horaInicio.getTime() + (mitad / 4) * 3600000),
          duracionH: mitad / 4,
          velero,
          obtenerMarea,
          region,
          peligrosPuntuales,
          reportesEvitar
        });
        if (ok1 && ok2) {
          return {
            puntos: [pA, { nombre: "Virada", lat: wp.lat, lon: wp.lon }, pB],
            horaFin: new Date(horaInicio.getTime() + (mitad / 2) * 3600000)
          };
        }
      }
    }

    return {
      puntos: [pA, pB],
      horaFin: new Date(horaInicio.getTime() + (dist / 4.5) * 3600000)
    };
  }

  function hayTransicionSignificativa(nodos, i, j, E) {
    const ref = nodos[i + 1];
    if (!ref) return false;
    const distIJ = E.distanciaMN(nodos[i].lat, nodos[i].lon, nodos[j].lat, nodos[j].lon);
    if (distIJ > 16) return true;
    const tIni = nodos[i].tiempo ? nodos[i].tiempo.getTime() : 0;
    const tFin = nodos[j].tiempo ? nodos[j].tiempo.getTime() : 0;
    if (tIni && tFin && (tFin - tIni) / 3600000 > 3.2) return true;

    for (let k = i + 2; k <= j; k++) {
      const nk = nodos[k];
      if (!nk) continue;
      // 1. Nunca colapsar a través de un cambio Motor <-> Vela
      if (typeof nk.usaMotor === "boolean" && typeof ref.usaMotor === "boolean" && nk.usaMotor !== ref.usaMotor) {
        return true;
      }
      // 2. No colapsar a través de una inversión de corriente (creciente <-> bajante)
      if (
        ref.corrEstado &&
        nk.corrEstado &&
        ref.corrEstado !== "estoa" &&
        nk.corrEstado !== "estoa" &&
        nk.corrEstado !== ref.corrEstado
      ) {
        return true;
      }
      // 3. No colapsar frente a un borneo fuerte o cambio marcado de intensidad
      if (Number.isFinite(ref.vientoDir) && Number.isFinite(nk.vientoDir)) {
        if (Math.abs(E.diferenciaAngularConSigno(nk.vientoDir, ref.vientoDir)) >= 25) {
          return true;
        }
      }
      if (Number.isFinite(ref.vientoKt) && Number.isFinite(nk.vientoKt)) {
        if (Math.abs(nk.vientoKt - ref.vientoKt) >= 5.5) {
          return true;
        }
      }
    }
    return false;
  }

  function nombreWaypointTransicion(ref, sig, distPrev, E) {
    if (!ref || !sig) return "";
    if (ref.usaMotor === true && sig.usaMotor === false) {
      return `Izado de velas (${Math.round(sig.vientoKt || 0)} kt)`;
    }
    if (ref.usaMotor === false && sig.usaMotor === true) {
      return `Motor auxiliar (${(sig.vientoKt || 0).toFixed(1)} kt)`;
    }
    if (ref.amura && sig.amura && ref.amura !== sig.amura && ref.amura !== "M" && sig.amura !== "M") {
      return "Virada";
    }
    if (
      ref.corrEstado &&
      sig.corrEstado &&
      ref.corrEstado !== "estoa" &&
      sig.corrEstado !== "estoa" &&
      ref.corrEstado !== sig.corrEstado
    ) {
      return `Cambio marea (${sig.corrEstado})`;
    }
    const dDir = Number.isFinite(ref.vientoDir) && Number.isFinite(sig.vientoDir)
      ? Math.abs(E.diferenciaAngularConSigno(sig.vientoDir, ref.vientoDir))
      : 0;
    const dKt = Number.isFinite(ref.vientoKt) && Number.isFinite(sig.vientoKt)
      ? Math.abs(sig.vientoKt - ref.vientoKt)
      : 0;
    if (dDir >= 25 || dKt >= 5.5) {
      return `Borneo / Ajuste (${Math.round(sig.vientoKt || 0)} kt)`;
    }
    if (distPrev >= 13) {
      return "Ajuste derrota";
    }
    return "Virada";
  }

  function simplificarDerrotaNautica({
    nodos,
    velero,
    obtenerViento,
    obtenerMarea,
    obtenerCorriente,
    region,
    peligrosPuntuales,
    reportesEvitar
  }) {
    if (nodos.length <= 2) {
      return nodos.map((n) => ({ lat: n.lat, lon: n.lon, nombre: n.nombre || "" }));
    }
    const E = window.HorizonteEstima;
    const resultado = [{ ...nodos[0] }];
    let i = 0;

    while (i < nodos.length - 1) {
      let mejorJ = i + 1;
      // Buscar el nodo más lejano alcanzable directamente sin cruzar cambios de motor/vela,
      // marea ni borneos fuertes, y libre de obstáculos
      for (let j = nodos.length - 1; j > i + 1; j--) {
        if (hayTransicionSignificativa(nodos, i, j, E)) continue;
        const tramo = E.resolverPierna({
          indice: 0,
          p1: nodos[i],
          p2: nodos[j],
          horaSalida: nodos[i].tiempo || new Date(),
          velero,
          obtenerViento,
          obtenerMarea,
          obtenerCorriente,
          region,
          senales: peligrosPuntuales,
          reportesEvitar
        });
        if (tramo.en_zona_muerta) continue;
        if (tramo.es_mixto || tramo.cambio_marea) continue;
        const libre = segmentLibreDeObstaculos({
          p1: nodos[i],
          p2: nodos[j],
          horaInicio: nodos[i].tiempo || new Date(),
          duracionH: tramo.duracion_h,
          velero,
          obtenerMarea,
          region,
          peligrosPuntuales,
          reportesEvitar
        });
        if (libre) {
          mejorJ = j;
          break;
        }
      }
      const nodoElegido = { ...nodos[mejorJ] };
      if (mejorJ < nodos.length - 1 && !nodoElegido.nombre) {
        const refPaso = nodos[i + 1];
        const sigPaso = nodos[mejorJ + 1];
        const distPrev = E.distanciaMN(nodos[i].lat, nodos[i].lon, nodoElegido.lat, nodoElegido.lon);
        nodoElegido.nombre = nombreWaypointTransicion(refPaso, sigPaso, distPrev, E);
      }
      resultado.push(nodoElegido);
      i = mejorJ;
    }

    return resultado.map((n, idx) => ({
      lat: Number(n.lat.toFixed(5)),
      lon: Number(n.lon.toFixed(5)),
      nombre: n.nombre || (idx === 0 ? "Origen" : idx === resultado.length - 1 ? "Destino" : `Virada ${idx}`)
    }));
  }

  function simularDerrotaOptima({
    origen,
    destino,
    horaZarpada,
    velero,
    obtenerViento,
    obtenerMarea,
    obtenerCorriente,
    region,
    senales,
    reportesEvitar
  }) {
    const t0 = performance.now();
    const E = window.HorizonteEstima;
    const peligrosPuntuales = (senales || []).filter((s) => s.peligro);

    // 1. Evaluar si conviene encadenar corredores náuticos clave (Costanero, UNEN A-B, La Panela, etc.)
    const intermedios = obtenerWaypointsCorredor(region, origen, destino);
    const secuencia = [
      { nombre: origen.nombre || "Origen", lat: origen.lat, lon: origen.lon },
      ...intermedios,
      { nombre: destino.nombre || "Destino", lat: destino.lat, lon: destino.lon }
    ];

    const waypointsFinales = [];
    const todasIsocronas = [];
    let horaActual = new Date(horaZarpada.getTime());

    for (let s = 0; s < secuencia.length - 1; s++) {
      const pA = secuencia[s];
      const pB = secuencia[s + 1];
      const resTramo = rutearTramoIsocronas({
        pA,
        pB,
        horaInicio: horaActual,
        velero,
        obtenerViento,
        obtenerMarea,
        obtenerCorriente,
        region,
        peligrosPuntuales,
        reportesEvitar
      });

      resTramo.puntos.forEach((pt, idx) => {
        if (s > 0 && idx === 0) return; // evitar duplicado en empalme
        const nombre =
          idx === 0 && s === 0
            ? (origen.nombre || "Origen")
            : idx === resTramo.puntos.length - 1 && s === secuencia.length - 2
              ? (destino.nombre || "Destino")
              : idx === resTramo.puntos.length - 1 && pB.nombre
                ? pB.nombre
                : pt.nombre || `Virada`;
        waypointsFinales.push({
          lat: Number(pt.lat.toFixed(5)),
          lon: Number(pt.lon.toFixed(5)),
          nombre
        });
      });

      if (resTramo.isocronas.length) {
        todasIsocronas.push(...resTramo.isocronas);
      }
      horaActual = resTramo.horaFin || horaActual;
    }

    // Renumerar viradas intermedias sin nombre específico
    let numVirada = 1;
    waypointsFinales.forEach((wp, idx) => {
      if (idx === 0) wp.nombre = origen.nombre || "Origen";
      else if (idx === waypointsFinales.length - 1) wp.nombre = destino.nombre || "Destino";
      else if (!wp.nombre || wp.nombre.startsWith("Virada")) {
        wp.nombre = `Virada ${numVirada++}`;
      }
    });

    const elapsed = Math.round(performance.now() - t0);
    return {
      waypoints: waypointsFinales,
      isocronas: todasIsocronas,
      tiempo_calc_ms: elapsed,
      dist_directa_mn: Number(E.distanciaMN(origen.lat, origen.lon, destino.lat, destino.lon).toFixed(2))
    };
  }

  window.HorizonteRuteo = {
    simularDerrotaOptima,
    segmentLibreDeObstaculos
  };
})();
