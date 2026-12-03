(() => {
  "use strict";

  function escaparXml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function escaparHtml(str) {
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

  // ---- 1. Exportar archivo .GPX (Ruta + Waypoints de seguridad cercanos) ----
  function generarGPX({ nombreRuta, waypoints, piernas, velero, fechaZarpada }) {
    const E = window.HorizonteEstima;
    const ahoraIso = new Date().toISOString();
    const titulo = nombreRuta || "Derrota Horizonte Náutico";

    // Recopilar peligros cercanos únicos como waypoints de seguridad
    const segMap = new Map();
    (piernas || []).forEach((p) => {
      (p.senales_cercanas || []).forEach((sn) => {
        if (!segMap.has(sn.id)) segMap.set(sn.id, sn);
      });
    });

    const wptsXml = (waypoints || [])
      .map((wp, idx) => {
        const pierna = piernas?.[idx];
        const desc = pierna
          ? `Rv ${E.formatoGrados(pierna.rv)} | Rm ${E.formatoGrados(pierna.rm)} | ${pierna.distancia_mn} MN | ETA ${E.formatoHoraLocal(pierna.eta)}`
          : "Punto final de derrota";
        return `  <wpt lat="${wp.lat.toFixed(6)}" lon="${wp.lon.toFixed(6)}">
    <name>${escaparXml(`WP${String(idx + 1).padStart(2, "0")} ${wp.nombre || ""}`.trim())}</name>
    <desc>${escaparXml(desc)}</desc>
    <sym>Waypoint</sym>
  </wpt>`;
      })
      .join("\n");

    const segXml = Array.from(segMap.values())
      .map((sn) => `  <wpt lat="${sn.lat.toFixed(6)}" lon="${sn.lon.toFixed(6)}">
    <name>${escaparXml(`PEL: ${sn.nombre}`)}</name>
    <desc>${escaparXml(`Peligro cercano (${sn.dist_mn} MN por ${sn.banda}) · ${sn.luz}`)}</desc>
    <sym>Skull and Crossbones</sym>
  </wpt>`)
      .join("\n");

    const rtePtsXml = (waypoints || [])
      .map((wp, idx) => `    <rtept lat="${wp.lat.toFixed(6)}" lon="${wp.lon.toFixed(6)}">
      <name>${escaparXml(`WP${String(idx + 1).padStart(2, "0")} ${wp.nombre || ""}`.trim())}</name>
    </rtept>`)
      .join("\n");

    return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Horizonte Náutico — Planificá tu Viaje" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escaparXml(titulo)}</name>
    <desc>${escaparXml(`Velero: ${velero?.nombre || "Velero"} (${velero?.eslora_ft || ""} ft · Calado ${velero?.calado_m || ""} m) · Zarpada: ${fechaZarpada ? fechaZarpada.toISOString() : ahoraIso}`)}</desc>
    <time>${ahoraIso}</time>
  </metadata>
${wptsXml}
${segXml}
  <rte>
    <name>${escaparXml(titulo)}</name>
${rtePtsXml}
  </rte>
</gpx>
`;
  }

  function descargarGPX(params) {
    const contenido = generarGPX(params);
    const blob = new Blob([contenido], { type: "application/gpx+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = String(params.nombreRuta || "derrota")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    a.href = url;
    a.download = `Horizonte-Nautico-${slug || "derrota"}.gpx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  // ---- 2. PDF / Derrotero Completo Imprimible (estilo Derrotero real de travesía) ----
  function obtenerEstacionesVhfDeRuta(region, waypoints) {
    const E = window.HorizonteEstima;
    const estaciones = region?.estaciones_vhf || [];
    if (!waypoints?.length) return estaciones;
    return estaciones.filter((est) =>
      waypoints.some((wp) => E.distanciaMN(wp.lat, wp.lon, est.lat, est.lon) <= (est.alcance_mn || 22) + 8)
    );
  }

  function obtenerPuertosAbrigoDeRuta(region, waypoints) {
    const E = window.HorizonteEstima;
    const puertos = (region?.puertos || []).filter((p) => p.es_abrigo);
    if (!waypoints?.length) return puertos;
    return puertos
      .map((p) => {
        let minD = Infinity;
        waypoints.forEach((wp) => {
          const d = E.distanciaMN(wp.lat, wp.lon, p.lat, p.lon);
          if (d < minD) minD = d;
        });
        return { ...p, dist_min_mn: Number(minD.toFixed(1)) };
      })
      .filter((p) => p.dist_min_mn <= 28)
      .sort((a, b) => a.dist_min_mn - b.dist_min_mn);
  }

  function abrirDerroteroImprimible({
    nombreRuta,
    modo,
    waypoints,
    piernas,
    resumen,
    velero,
    fechaZarpada,
    curvaMarea,
    serieMeteo,
    alertasMeteo,
    region,
    senales,
    regataInfo,
    aportesAplicables,
    notaPatronActual,
    tripulantes
  }) {
    const E = window.HorizonteEstima;
    const SHN = window.HorizonteCartaSHN;
    const estacionesVhf = obtenerEstacionesVhfDeRuta(region, waypoints);
    const puertosAbrigo = obtenerPuertosAbrigoDeRuta(region, waypoints);
    const cruzaUruguay = waypoints.some((w) => w.lon > -57.95) || estacionesVhf.some((e) => e.pais === "UY");
    const destinoNombre = waypoints[waypoints.length - 1]?.nombre || "Destino";
    const origenNombre = waypoints[0]?.nombre || "Origen";
    const etaFinal = piernas.length ? E.formatoFechaHoraCorta(piernas[piernas.length - 1].eta) : "—";

    // Generar captura cartográfica general estilo SHN H-118 en alta resolución (2.5x Retina PNG)
    const imgGeneralUrl = SHN
      ? SHN.renderSnapshotDataUrl({
          region,
          senales,
          waypoints,
          piernas,
          piernaActivaIdx: -1,
          regataInfo,
          width: 820,
          height: 380,
          scale: 2.5
        })
      : "";

    const pelSeguridad = new Map();
    piernas.forEach((p) => {
      (p.senales_cercanas || []).forEach((s) => {
        if (!pelSeguridad.has(s.id)) pelSeguridad.set(s.id, s);
      });
    });

    const narracionHtml = piernas
      .map((p, idx) => {
        const w1 = p.desde.nombre || `WP ${idx + 1}`;
        const w2 = p.hasta.nombre || `WP ${idx + 2}`;
        const propTexto = p.usa_motor
          ? `Con viento débil (${p.viento.kt} kt del ${escaparHtml(E.direccionCardinal(p.viento.dir))}), se prevé navegar a <strong>motor auxiliar</strong> a ${p.vp} kt apuntando directo y corrigiendo únicamente deriva por corriente.`
          : `Se navega <strong>a vela</strong> (${escaparHtml(p.amura.texto)}) con viento real de ${p.viento.kt} kt del ${escaparHtml(E.direccionCardinal(p.viento.dir))} (${E.formatoGrados(p.viento.dir)}), velocidad propulsora estimada de ${p.vp} kt y abatimiento de ${p.abatimiento_deg}°.`;

        const pelHtml = p.peligros.length
          ? `<p class="tramo-alerta"><strong>Peligros y atención en el borde:</strong> ${p.peligros.map(escaparHtml).join(" · ")}</p>`
          : `<p class="tramo-ok">Sin peligros inmediatos dentro del margen de respeto (${escaparHtml(velero.margen_respeto_mn)} MN).</p>`;

        const alertaHtml = p.alertas.length
          ? `<div class="box-warn"><strong>¡Atención!</strong> ${p.alertas.map(escaparHtml).join(" ")}</div>`
          : "";

        // Captura cartográfica individual del borde en alta resolución (2.5x Retina SHN H-118)
        const imgBordeUrl = SHN
          ? SHN.renderSnapshotDataUrl({
              region,
              senales,
              waypoints,
              piernas,
              piernaActivaIdx: idx,
              regataInfo,
              width: 740,
              height: 295,
              scale: 2.5
            })
          : "";

        const fotoBordeHtml = imgBordeUrl
          ? `<figure class="borde-foto-wrap">
               <img src="${imgBordeUrl}" alt="Carta náutica del Borde ${idx + 1}: ${escaparHtml(w1)} a ${escaparHtml(w2)}" class="borde-foto-img" />
               <figcaption>Carta del Borde ${idx + 1} (${escaparHtml(w1)} &rarr; ${escaparHtml(w2)}) · Rv ${E.formatoGrados(p.rv)} · Rm ${E.formatoGrados(p.rm)} · ${p.distancia_mn} MN · ${escaparHtml(p.cartas.join(", "))}</figcaption>
             </figure>`
          : "";

        return `
          <div class="tramo-card">
            <h4>Borde ${idx + 1}: ${escaparHtml(w1)} &rarr; ${escaparHtml(w2)} ${p.es_nocturno ? "🌙 (Nocturno)" : ""}</h4>
            ${fotoBordeHtml}
            <p>
              Desde <strong>${escaparHtml(w1)}</strong> (${E.formatoCoordNautica(p.desde.lat, true)}, ${E.formatoCoordNautica(p.desde.lon, false)})
              poner <strong>Rv ${E.formatoGrados(p.rv)}</strong> / <strong>Rm ${E.formatoGrados(p.rm)}</strong>
              (derrota efectiva sobre el fondo COG ${E.formatoGrados(p.cog)}) por <strong>${p.distancia_mn} MN</strong>
              (duración estimada ${E.formatoDuracion(p.duracion_h)}, ETA ${E.formatoHoraLocal(p.eta)}).
            </p>
            <p>
              ${propTexto}
              Corriente esperada hacia el ${E.formatoGrados(p.corriente.dir)} (${escaparHtml(E.direccionCardinal(p.corriente.dir))}) a ${p.corriente.kt} kt (${escaparHtml(p.corriente.estado)}),
              resultando en una velocidad efectiva sobre el fondo (<strong>SOG</strong>) de <strong>${p.sog} kt</strong>.
            </p>
            <p class="tramo-meta">
              <strong>Calado determinante:</strong> ${p.calado_determinante_m.toFixed(2)} m (sonda ${p.sonda_min_prs_m.toFixed(1)} m + marea ${p.marea.altura_m >= 0 ? "+" : ""}${p.marea.altura_m.toFixed(2)} m) ·
              <strong>Calidad de fondo:</strong> ${escaparHtml(p.calidad_fondo)} ·
              <strong>Carta ref.:</strong> ${escaparHtml(p.cartas.join(", "))}
            </p>
            ${pelHtml}
            ${alertaHtml}
          </div>`;
      })
      .join("");

    let acumMN = 0;
    const tablaWaypointsHtml = waypoints
      .map((wp, idx) => {
        const p = piernas[idx];
        const distTxt = p ? `${p.distancia_mn} MN` : "Llegada";
        const acumTxt = idx === 0 ? "0.0 MN" : `+${acumMN.toFixed(1)} MN`;
        if (p) acumMN += p.distancia_mn;
        const etaTxt = idx === 0 ? E.formatoHoraLocal(fechaZarpada) : (piernas[idx - 1] ? E.formatoHoraLocal(piernas[idx - 1].eta) : "—");
        return `
          <tr>
            <td><strong>WP${String(idx + 1).padStart(2, "0")}</strong></td>
            <td>${escaparHtml(wp.nombre || `Virada ${idx}`)}</td>
            <td class="mono">${E.formatoCoordNautica(wp.lat, true)}<br>${E.formatoCoordNautica(wp.lon, false)}</td>
            <td class="mono">${p ? E.formatoGrados(p.rv) : "—"}</td>
            <td class="mono">${p ? E.formatoGrados(p.rm) : "—"}</td>
            <td class="mono">${distTxt}<br><small>${acumTxt}</small></td>
            <td class="mono">${p ? `${p.sog} kt` : "—"}</td>
            <td class="mono">${etaTxt}</td>
          </tr>`;
      })
      .join("");

    const notasCombinadas = [];
    if (notaPatronActual && notaPatronActual.trim()) {
      notasCombinadas.push({
        zona_tramo: "Nota de este viaje",
        categoria: "recomendacion",
        autor_nombre: "Patrón (actual)",
        comentario: notaPatronActual.trim()
      });
    }
    (aportesAplicables || []).forEach((a) => notasCombinadas.push(a));

    const aportesHtml = notasCombinadas.length
      ? `
        <section class="pdf-sec">
          <h3>Notas y Recomendaciones de Navegantes</h3>
          <ul class="pdf-list">
            ${notasCombinadas
              .map(
                (a) =>
                  `<li><strong>[${escaparHtml(a.zona_tramo || "General")} · ${escaparHtml(a.categoria || "Nota")}]</strong> ${escaparHtml(a.comentario)} <span class="muted">(${escaparHtml(nombrePublicoSeguro(a.autor_nombre, "Navegante"))})</span></li>`
              )
              .join("")}
          </ul>
        </section>`
      : "";

    const guionLlamada = cruzaUruguay
      ? `"${estacionesVhf.find((e) => e.pais === "UY")?.nombre || "Control Colonia / Montevideo"} para ${velero.nombre}${velero.matricula ? `, matrícula ${velero.matricula}` : ""}, somos ${tripulantes || "___"} tripulantes, zarpados de ${origenNombre} con destino ${destinoNombre}, ETA aproximada ${etaFinal}, cambio."`
      : `"${estacionesVhf[0]?.nombre || "Prefectura Naval Radio"} para ${velero.nombre}${velero.matricula ? `, matrícula ${velero.matricula}` : ""}, informando navegación de ${origenNombre} a ${destinoNombre}, ${tripulantes || "___"} tripulantes a bordo, ETA ${etaFinal}, cambio."`;

    const extremosMareaHtml = (curvaMarea?.extremos || [])
      .map((ex) => `<li><strong>${escaparHtml(ex.tipo)}:</strong> ${escaparHtml(ex.hora)} hs · <strong>${ex.altura_m >= 0 ? "+" : ""}${Number(ex.altura_m).toFixed(2)} m</strong></li>`)
      .join("");

    const meteoViaje = (serieMeteo || []).filter((x) => x.enViaje).slice(0, 14);
    const meteoPdfHtml = meteoViaje.length
      ? `
        <section class="pdf-sec">
          <h3>Evolución Meteorológica Prevista durante la Travesía</h3>
          ${(alertasMeteo || []).length
            ? (alertasMeteo || [])
                .map(
                  (a) => `<div class="${a.nivel === "peligro" ? "box-warn" : "box-info"}" style="margin-bottom:5px;"><strong>${escaparHtml(a.titulo)}:</strong> ${escaparHtml(a.texto)}</div>`
                )
                .join("")
            : `<div class="box-info">Sin alertas severas de Pampero, Sudestada o tormenta eléctrica detectadas en la ventana horaria del cruce.</div>`}
          <table>
            <thead>
              <tr>
                <th>Hora</th><th>Viento (kt)</th><th>Ráfagas</th><th>Dirección</th><th>Presión</th><th>Clima / Lluvia</th><th>Ola est.</th><th>Temp.</th>
              </tr>
            </thead>
            <tbody>
              ${meteoViaje
                .map(
                  (m) => `<tr>
                    <td class="mono"><strong>${escaparHtml(m.hora)}</strong> (${escaparHtml(m.diaCorto)})</td>
                    <td class="mono"><strong>${m.kt} kt</strong></td>
                    <td class="mono">${m.gusts} kt</td>
                    <td class="mono">${m.dir}° (${escaparHtml(m.cardinal)})</td>
                    <td class="mono">${m.pressure} hPa</td>
                    <td>${escaparHtml(m.climaIcono)} ${escaparHtml(m.climaTexto)}${m.precip >= 0.3 ? ` (${m.precip} mm)` : ""}</td>
                    <td class="mono">${m.ola_m.toFixed(1)} m</td>
                    <td class="mono">${Math.round(m.temp)}°C</td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </section>`
      : "";

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Derrotero — ${escaparHtml(nombreRuta)}</title>
  <style>
    @page { size: A4; margin: 13mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: "Segoe UI", system-ui, Arial, sans-serif; color: #12283a; line-height: 1.48; font-size: 11px; margin: 0; background: #fff; }
    .print-bar { position: sticky; top: 0; background: linear-gradient(90deg, #0a2030, #0f4c54); color: #fff; padding: 10px 18px; display: flex; justify-content: space-between; align-items: center; gap: 12px; z-index: 10; }
    .print-bar button { background: #167a80; color: #fff; border: 1px solid rgba(255,255,255,0.28); padding: 8px 16px; border-radius: 6px; font-weight: 700; cursor: pointer; font-size: 13px; }
    .page-wrap { max-width: 820px; margin: 0 auto; padding: 18px 22px 40px; }
    header.pdf-head { border-bottom: 3px solid #116268; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; }
    header.pdf-head h1 { margin: 0; font-size: 21px; color: #0a2030; }
    header.pdf-head .sub { margin: 4px 0 0; color: #4b6273; font-size: 12px; }
    .brand { font-weight: 800; color: #116268; font-size: 12px; text-transform: uppercase; letter-spacing: .5px; }
    .abstract-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; background: #f2f8f9; border: 1px solid #c5d6dc; border-radius: 8px; padding: 10px 12px; margin-bottom: 14px; break-inside: avoid; }
    .abstract-grid div strong { display: block; font-size: 9.5px; text-transform: uppercase; color: #4b6273; }
    .abstract-grid div span { font-size: 12px; font-weight: 700; color: #0a2030; }
    .pdf-sec { margin-bottom: 16px; break-inside: avoid; page-break-inside: avoid; }
    h3 { font-size: 13.5px; color: #0a2030; border-left: 4px solid #167a80; padding-left: 8px; margin: 14px 0 8px; break-after: avoid; }
    h4 { font-size: 12px; color: #11354a; margin: 0 0 4px; break-after: avoid; }
    .cols-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .box { border: 1px solid #c5d6dc; border-radius: 6px; padding: 9px 11px; background: #fafcfd; }
    .box-warn { background: #fff4ed; border-left: 4px solid #dc2626; padding: 7px 10px; margin-top: 6px; font-size: 10.5px; }
    .box-info { background: #f0f9f9; border-left: 4px solid #116268; padding: 8px 11px; margin: 8px 0; font-size: 10.8px; }
    .pdf-list { margin: 4px 0 0; padding-left: 16px; }
    .pdf-list li { margin-bottom: 3px; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 10px; }
    th, td { border: 1px solid #cbd9e0; padding: 5px 6px; text-align: left; vertical-align: top; }
    th { background: #11354a; color: #fff; font-weight: 700; }
    tr:nth-child(even) td { background: #f6fafb; }
    .mono { font-family: ui-monospace, Consolas, monospace; }
    .tramo-card { border: 1px solid #c5d6dc; border-radius: 6px; padding: 9px 11px; margin-bottom: 10px; break-inside: avoid; page-break-inside: avoid; }
    .tramo-card p { margin: 3px 0; }
    .borde-foto-wrap { margin: 6px 0 8px; padding: 0; break-inside: avoid; }
    .borde-foto-img { width: 100%; height: auto; display: block; border: 1px solid #0a2030; border-radius: 5px; image-rendering: auto; }
    .borde-foto-wrap figcaption { font-size: 9.2px; color: #475569; text-align: center; margin-top: 3px; font-style: italic; }
    .carta-general-wrap { margin: 10px 0 14px; page-break-inside: avoid; }
    .tramo-meta { color: #334155; font-size: 10.2px; }
    .tramo-alerta { color: #9a3412; font-size: 10.2px; }
    .tramo-ok { color: #15803d; font-size: 10.2px; }
    .muted { color: #64748b; }
    .disclaimer { margin-top: 16px; padding: 10px 12px; border: 1px solid #cbd5e1; background: #f8fafc; font-size: 9.8px; color: #475569; }
    @media print { .print-bar { display: none !important; } .page-wrap { padding: 0; max-width: none; } }
  </style>
</head>
<body>
  <div class="print-bar">
    <span><strong>Horizonte Náutico</strong> · Derrotero Imprimible / PDF Alta Resolución (Cartas 2.5x HD)</span>
    <button id="btn-print-derrotero" type="button">Imprimir / Guardar PDF (HD)</button>
  </div>
  <div class="page-wrap">
    <header class="pdf-head">
      <div>
        <div class="brand">Horizonte Náutico · Hoja de Derrota y Seguridad</div>
        <h1>Derrotero: ${escaparHtml(nombreRuta)}</h1>
        <p class="sub">${escaparHtml(region?.nombre || "Río de la Plata")} · Modo: ${escaparHtml(modo)} · Generado el ${escaparHtml(E.formatoFechaHoraCorta(new Date()))}</p>
      </div>
    </header>

    <div class="abstract-grid">
      <div><strong>De / A</strong><span>${escaparHtml(origenNombre)} &rarr; ${escaparHtml(destinoNombre)}</span></div>
      <div><strong>Zarpada / ETA final</strong><span>${escaparHtml(E.formatoFechaHoraCorta(fechaZarpada))} &rarr; ${escaparHtml(etaFinal)}</span></div>
      <div><strong>Distancia / Tiempo</strong><span>${resumen.distancia_total_mn} MN · ${escaparHtml(E.formatoDuracion(resumen.duracion_total_h))}</span></div>
      <div><strong>Velero</strong><span>${escaparHtml(velero.nombre)} (${escaparHtml(velero.eslora_ft)} ft · Calado ${Number(velero.calado_m).toFixed(2)} m)</span></div>
      <div><strong>Calado determinante mín.</strong><span>${resumen.calado_min_m.toFixed(2)} m (vel. media ${resumen.sog_media} kt)</span></div>
      <div><strong>Cartas oficiales</strong><span>${escaparHtml((resumen.cartas || []).join(", ") || "SHN H-118 / H-116")}</span></div>
    </div>

    ${imgGeneralUrl ? `
    <figure class="carta-general-wrap borde-foto-wrap">
      <img src="${imgGeneralUrl}" alt="Carta general de la derrota" class="borde-foto-img" />
      <figcaption>Carta General de la Derrota (Estilo SHN H-118 · Batimetría, Bancos, Refulados y Boyado) · ${resumen.distancia_total_mn} MN</figcaption>
    </figure>` : ""}

    ${regataInfo && regataInfo.tactica ? `
    <div class="box-info">
      <strong>&#127942; Táctica de Regata (${escaparHtml(regataInfo.nombre)}):</strong>
      ${escaparHtml(regataInfo.tactica.extremoFavorecido)} (${regataInfo.tactica.ventajaDeg}° / ~${regataInfo.tactica.ventajaM} m) ·
      Viradas (avante/redondo): <strong>${regataInfo.tactica.viradas}</strong> · VMG media: <strong>${regataInfo.tactica.vmgMedia} kt</strong>.
      ${regataInfo.tactica.notas ? `<br>${escaparHtml(regataInfo.tactica.notas)}` : ""}
    </div>` : ""}

    ${cruzaUruguay ? `
    <div class="box-info">
      <strong>Despacho internacional (Rol Online PNA):</strong> Tramitar en <code>https://dnau.prefecturanaval.gob.ar</code> 2 o 3 días antes de zarpar (entrada y salida). Llevar copias impresas, DNI/Pasaporte, certificado de matrícula, habilitación (Timonel/Patrón) y pabellón argentino + bandera de cortesía uruguaya en obenque de estribor.
    </div>` : ""}

    <section class="pdf-sec">
      <h3>Seguridad Pre-Zarpada y En Navegación</h3>
      <div class="cols-2">
        <div class="box">
          <h4>Antes de zarpar, revisar:</h4>
          <ul class="pdf-list">
            <li>Nivel de aceite del motor, pata y combustible suficiente (para cruces de canales y calmas).</li>
            <li>Chalecos salvavidas a mano, arneses, líneas de vida, bengalas vigentes y matafuego.</li>
            <li>Cerrar esclusas innecesarias (pileta/baño) y chequear bomba de achique.</li>
            <li>Radio VHF encendida en <strong>Canal 16</strong> (verificada) y batería cargada.</li>
            <li>Tabla de mareas del día, pronóstico actualizado y Avisos a los Navegantes (SHN/SOHMA).</li>
            <li>Cabos de amarre, defensas listas, traje de agua, linterna y documentación a bordo.</li>
          </ul>
        </div>
        <div class="box">
          <h4>Durante el cruce, controlar:</h4>
          <ul class="pdf-list">
            <li>Llevar bitácora al pasar cada waypoint, boya de referencia o cambio de bordo.</li>
            <li>Vigilar sentinas, temperatura/aceite del motor y consumo de gasoil si se usa motor auxiliar.</li>
            <li>Monitorear rotación del viento, barómetro y frentes (Pampero / Sudestada).</li>
            <li><strong>Cruce de canales comerciales</strong> (Mitre, Acceso, Farallón, Montevideo): verificar buques y ferries rápidos; motor listo por seguridad.</li>
            <li>Para el regreso recíproco, sumar/restar 180° a los rumbos base y recalcular deriva.</li>
          </ul>
        </div>
      </div>
    </section>

    <section class="pdf-sec">
      <h3>Comunicaciones VHF y Estaciones Costeras</h3>
      <div class="box-info">
        <strong>Guión de llamada sugerido:</strong> ${escaparHtml(guionLlamada)}
      </div>
      <div class="cols-2">
        <div class="box">
          <h4>Canales VHF generales</h4>
          <ul class="pdf-list">
            <li><strong>Canal 16:</strong> Llamada, socorro y seguridad (escucha permanente obligatoria).</li>
            <li><strong>Canales 6 / 8:</strong> Comunicación barco a barco.</li>
            <li><strong>Canal 15:</strong> Pronósticos meteorológicos y avisos.</li>
            <li><strong>Canal 9 / 12 / 14:</strong> Tráfico portuario PNA / Rada / Canales.</li>
            <li><strong>Canales 70 / 71 / 72 / 73 / 74:</strong> Clubes náuticos, YPC Colonia (71), YCU Buceo (71), Canal Mitre (71), CNSI (74).</li>
          </ul>
        </div>
        <div class="box">
          <h4>Estaciones Costeras en tu zona</h4>
          <ul class="pdf-list">
            ${estacionesVhf
              .map(
                (e) =>
                  `<li><strong>${escaparHtml(e.nombre)} (${escaparHtml(e.pais)}):</strong> ${escaparHtml(e.indicativo)} — VHF <strong>${escaparHtml(e.canales)}</strong></li>`
              )
              .join("")}
          </ul>
        </div>
      </div>
    </section>

    ${meteoPdfHtml}

    ${aportesHtml}

    <section class="pdf-sec">
      <h3>Derrotero Explicado Tramo por Tramo</h3>
      ${narracionHtml}
    </section>

    <section class="pdf-sec">
      <h3>Tabla de Waypoints de la Derrota (Datum WGS'84)</h3>
      <table>
        <thead>
          <tr>
            <th>WP</th><th>Nombre</th><th>Lat / Lon</th><th>Rv</th><th>Rm</th><th>Dist. / Acum.</th><th>SOG</th><th>ETA</th>
          </tr>
        </thead>
        <tbody>${tablaWaypointsHtml}</tbody>
      </table>
    </section>

    ${pelSeguridad.size ? `
    <section class="pdf-sec">
      <h3>Waypoints de Seguridad y Peligros Cercanos</h3>
      <table>
        <thead>
          <tr><th>Peligro / Señal</th><th>Ubicación relativa</th><th>Luz / Balizamiento</th><th>Coordenadas</th></tr>
        </thead>
        <tbody>
          ${Array.from(pelSeguridad.values())
            .map(
              (s) => `<tr>
                <td><strong>${escaparHtml(s.nombre)}</strong></td>
                <td>${s.dist_mn} MN por ${escaparHtml(s.banda)}</td>
                <td>${escaparHtml(s.luz)}</td>
                <td class="mono">${E.formatoCoordNautica(s.lat, true)} · ${E.formatoCoordNautica(s.lon, false)}</td>
              </tr>`
            )
            .join("")}
        </tbody>
      </table>
    </section>` : ""}

    <section class="pdf-sec">
      <h3>Puertos Alternativos / de Abrigo Cercanos</h3>
      <table>
        <thead>
          <tr><th>Puerto</th><th>País</th><th>Dist. mín.</th><th>Calado acceso</th><th>VHF</th><th>Coordenadas</th></tr>
        </thead>
        <tbody>
          ${puertosAbrigo
            .map(
              (p) => `<tr>
                <td><strong>${escaparHtml(p.nombre)}</strong></td>
                <td>${escaparHtml(p.pais)}</td>
                <td class="mono">${p.dist_min_mn} MN</td>
                <td class="mono">${p.calado_acceso_m.toFixed(1)} m</td>
                <td>${escaparHtml(p.vhf)}</td>
                <td class="mono">${E.formatoCoordNautica(p.lat, true)} · ${E.formatoCoordNautica(p.lon, false)}</td>
              </tr>`
            )
            .join("")}
        </tbody>
      </table>
    </section>

    <section class="pdf-sec">
      <h3>Mareas del Día y Tabla de Calidad de Fondos</h3>
      <div class="cols-2">
        <div class="box">
          <h4>Mareas de referencia (${escaparHtml(curvaMarea?.estacion_nombre || "Buenos Aires")})</h4>
          <ul class="pdf-list">${extremosMareaHtml || "<li>Consultar tabla oficial SHN H-610 del día.</li>"}</ul>
          <p class="muted" style="margin-top:6px;">Recordar que en el Río de la Plata el viento (Sudestada / Pampero / N-NW sostenido) modifica significativamente la marea astronómica y las corrientes.</p>
        </div>
        <div class="box">
          <h4>Abreviaturas de Calidad de Fondos en Carta</h4>
          <table>
            <thead><tr><th>Español</th><th>Carta (ES)</th><th>Inglés</th><th>Carta (EN)</th></tr></thead>
            <tbody>
              <tr><td>Arena</td><td>A</td><td>Sand</td><td>S</td></tr>
              <tr><td>Fango</td><td>F</td><td>Mud</td><td>M</td></tr>
              <tr><td>Arcilla</td><td>Ac</td><td>Clay</td><td>Cy</td></tr>
              <tr><td>Limo (barro)</td><td>L / Lm</td><td>Silt</td><td>Si</td></tr>
              <tr><td>Piedra / Roca</td><td>P / R</td><td>Stone / Rock</td><td>St / R</td></tr>
              <tr><td>Conchilla / Algas</td><td>C / Alg</td><td>Shells / Seaweed</td><td>Sh / Wd</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <div class="disclaimer">
      <strong>Consideraciones generales y aviso náutico:</strong> Este derrotero fue generado con fines de planificación preliminar y práctica de estima (Patrón de Yate) sobre datum <strong>WGS'84</strong>, distancias en <strong>MN</strong>, profundidades en <strong>m</strong> y balizamiento <strong>IALA-B</strong>. Las condiciones reales del estuario, sedimentaciones y boyados cambian periódicamente: verificar siempre las cartas náuticas oficiales vigentes (SHN / SOHMA), los <em>Avisos a los Navegantes</em> y los partes de Prefectura antes de zarpar.
    </div>
  </div>
</body>
</html>`;

    const win = window.open("", "_blank");
    if (!win) {
      // Fallback: descargar como HTML imprimible si el navegador bloqueó popups
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "Horizonte-Nautico-Derrotero.html";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    const btnPrint = win.document.getElementById("btn-print-derrotero");
    if (btnPrint) {
      btnPrint.addEventListener("click", () => win.print());
    }
    try {
      win.opener = null;
    } catch {
      // Ignorar si el navegador restringe opener
    }
  }

  // ---- 3. Descargar Carta General / Regata en imagen PNG Ultra-HD (2200×1150 px) ----
  function descargarCartaPNG({ nombreRuta, region, senales, waypoints, piernas, regataInfo }) {
    const SHN = window.HorizonteCartaSHN;
    if (!SHN || !waypoints || waypoints.length < 2) return false;
    const dataUrl = SHN.renderSnapshotDataUrl({
      region,
      senales,
      waypoints,
      piernas,
      piernaActivaIdx: -1,
      regataInfo,
      width: 880,
      height: 460,
      scale: 2.5
    });
    if (!dataUrl) return false;
    const slug = String(nombreRuta || "carta-derrota")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `Horizonte-Nautico-${slug || "carta"}-HD.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return true;
  }

  window.HorizonteExportador = {
    generarGPX,
    descargarGPX,
    descargarCartaPNG,
    abrirDerroteroImprimible,
    obtenerEstacionesVhfDeRuta,
    obtenerPuertosAbrigoDeRuta
  };
})();
