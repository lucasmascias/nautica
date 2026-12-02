(() => {
  "use strict";

  // ============================================================================
  // Horizonte Náutico — Exportador Vectorial HD de Teoría (PDF) y Diagramas (PNG/SVG)
  // - Texto 100% vectorial + SVGs nativos (resolución infinita en impresión/PDF)
  // - Filtrado inteligente según perfil: "timonel" | "patron" (exclusivos) | "todos"
  // - Reglas estrictas @page A4 y break-inside: avoid (sin cortes feos)
  // - Descarga individual de cualquier diagrama en PNG 3x HD o SVG
  // ============================================================================

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function resolverUrlAbsoluta(relPath) {
    try {
      return new URL(relPath, window.location.href).href;
    } catch {
      return relPath;
    }
  }

  function esSeccionExclusivaPatron(titulo) {
    const t = String(titulo || "");
    if (!/patr[oó]n/i.test(t)) return false;
    if (/timonel\s+y\s+patr[oó]n/i.test(t)) return false;
    return true;
  }

  function filtrarSubcategoriaPorAlcance(sub, alcance) {
    if (!sub || sub.tipoEspecial === "meteo15") return null;
    const secciones = Array.isArray(sub.teoria?.secciones) ? sub.teoria.secciones : [];

    if (alcance === "todos") {
      return { ...sub, seccionesFiltradas: secciones, notaAlcance: "" };
    }

    if (alcance === "timonel") {
      const filtradas = secciones.filter((s) => !esSeccionExclusivaPatron(s.titulo));
      if (!filtradas.length) return null;
      return { ...sub, seccionesFiltradas: filtradas, notaAlcance: "" };
    }

    if (alcance === "patron") {
      const exclusivas = secciones.filter((s) => esSeccionExclusivaPatron(s.titulo));
      if (exclusivas.length > 0) {
        return { ...sub, seccionesFiltradas: exclusivas, notaAlcance: "Bloques exclusivos de Patrón" };
      }
      const tienePregPatron = (sub.flashcards || []).some((f) => f.nivel === "patron");
      if (tienePregPatron) {
        return {
          ...sub,
          seccionesFiltradas: secciones,
          notaAlcance: "Tema base con evaluación específica de Patrón"
        };
      }
      return null;
    }

    return { ...sub, seccionesFiltradas: secciones, notaAlcance: "" };
  }

  function formatearPuntoHtml(texto) {
    const str = String(texto || "");
    const idx = str.indexOf(":");
    if (idx > 1 && idx <= 82) {
      const pref = str.slice(0, idx + 1);
      const rest = str.slice(idx + 1);
      if (!pref.includes(". ") && rest.trim().length > 0) {
        return `<strong>${esc(pref)}</strong>${esc(rest)}`;
      }
    }
    return esc(str);
  }

  function renderFiguraHtml(figura) {
    if (!figura || !figura.src) return "";
    const url = resolverUrlAbsoluta(`${figura.src}?v=4`);
    return `
      <figure class="pdf-figure">
        <div class="pdf-figure-frame">
          <img src="${esc(url)}" alt="${esc(figura.alt || figura.pie || "Diagrama náutico")}" />
        </div>
        ${figura.pie ? `<figcaption>${esc(figura.pie)}</figcaption>` : ""}
      </figure>`;
  }

  function renderGaleriaHtml(galeria) {
    if (!galeria || !Array.isArray(galeria.items) || !galeria.items.length) return "";
    const cols = galeria.cols === 4 ? "cols-4" : "cols-6";
    const itemsHtml = galeria.items
      .map((item) => {
        const url = resolverUrlAbsoluta(item.src);
        return `
          <div class="pdf-gal-item">
            <div class="pdf-gal-img"><img src="${esc(url)}" alt="${esc(item.titulo || "")}" /></div>
            <div class="pdf-gal-title">${esc(item.titulo || "")}</div>
            ${item.subtitulo ? `<div class="pdf-gal-sub">${esc(item.subtitulo)}</div>` : ""}
          </div>`;
      })
      .join("");
    return `
      <figure class="pdf-gallery">
        <div class="pdf-gal-grid ${cols}">${itemsHtml}</div>
        ${galeria.pie ? `<figcaption>${esc(galeria.pie)}</figcaption>` : ""}
      </figure>`;
  }

  function renderTablaHtml(tabla) {
    if (!tabla || !Array.isArray(tabla.filas) || !tabla.filas.length) return "";
    const ths = (tabla.columnas || []).map((c) => `<th>${esc(c)}</th>`).join("");
    const trs = tabla.filas
      .map(
        (fila) =>
          `<tr>${(fila || [])
            .map((cel, i) => `<td class="${i === 0 ? "col-key" : ""}">${esc(cel)}</td>`)
            .join("")}</tr>`
      )
      .join("");
    return `
      <div class="pdf-table-wrap">
        ${tabla.titulo ? `<h5>${esc(tabla.titulo)}</h5>` : ""}
        <table>
          <thead><tr>${ths}</tr></thead>
          <tbody>${trs}</tbody>
        </table>
      </div>`;
  }

  function exportarTeoriaPDF({ categorias = [], alcance = "todos", tituloDocumento = "" }) {
    const metaAlcance = {
      timonel: {
        etiqueta: "Solo Timonel de Yate",
        badge: "TIMONEL",
        slug: "Timonel"
      },
      patron: {
        etiqueta: "Solo Patrón de Yate (Contenidos exclusivos)",
        badge: "SOLO PATRÓN",
        slug: "Solo-Patron"
      },
      todos: {
        etiqueta: "Programa Completo (Timonel + Patrón)",
        badge: "PROGRAMA COMPLETO",
        slug: "Completo"
      }
    }[alcance] || {
      etiqueta: "Programa Completo (Timonel + Patrón)",
      badge: "PROGRAMA COMPLETO",
      slug: "Completo"
    };

    const bloquesCat = categorias
      .map((cat) => {
        const subs = (cat.subcategorias || [])
          .map((s) => filtrarSubcategoriaPorAlcance(s, alcance))
          .filter(Boolean);
        return { cat, subs };
      })
      .filter((b) => b.subs.length > 0);

    const fechaStr = new Date().toLocaleDateString("es-AR", {
      day: "2-digit",
      month: "long",
      year: "numeric"
    });

    const tituloFinal =
      tituloDocumento ||
      (categorias.length === 1 ? `Apuntes de ${categorias[0].titulo}` : "Manual Completo de Apuntes Náuticos");

    const indiceHtml = bloquesCat
      .map(
        (b, cIdx) => `
          <div class="toc-cat">
            <div class="toc-cat-title">${cIdx + 1}. ${esc(b.cat.titulo)}</div>
            <ul class="toc-list">
              ${b.subs
                .map(
                  (s, sIdx) =>
                    `<li><span>${cIdx + 1}.${sIdx + 1} ${esc(s.titulo)}</span>${
                      s.notaAlcance ? `<em class="toc-tag">${esc(s.notaAlcance)}</em>` : ""
                    }</li>`
                )
                .join("")}
            </ul>
          </div>`
      )
      .join("");

    const contenidoHtml = bloquesCat.length
      ? bloquesCat
          .map((b, cIdx) => {
            const subsHtml = b.subs
              .map((sub, sIdx) => {
                const secsHtml = sub.seccionesFiltradas
                  .map((sec, k) => {
                    const pts = (sec.puntos || []).map((pt) => `<li>${formatearPuntoHtml(pt)}</li>`).join("");
                    const esPat = esSeccionExclusivaPatron(sec.titulo);
                    return `
                      <article class="pdf-block">
                        <h4>
                          <span class="pdf-num">${String(k + 1).padStart(2, "0")}</span>
                          <span>${esc(sec.titulo)}</span>
                          ${esPat ? `<span class="pdf-pat-tag">PATRÓN</span>` : ""}
                        </h4>
                        <ul>${pts}</ul>
                        ${renderFiguraHtml(sec.figura)}
                        ${renderGaleriaHtml(sec.galeria)}
                      </article>`;
                  })
                  .join("");

                const formulas = Array.isArray(sub.teoria?.formulas) ? sub.teoria.formulas : [];
                const formulasHtml = formulas.length
                  ? `
                    <div class="pdf-formulas">
                      <h5>Fórmulas y valores clave de examen</h5>
                      <div class="pdf-formulas-grid">
                        ${formulas
                          .map(
                            (f) => `
                              <div class="pdf-formula-card">
                                <div class="pf-title">${esc(f.titulo)}</div>
                                <div class="pf-expr">${esc(f.expresion)}</div>
                                <div class="pf-exp">${esc(f.explicacion)}</div>
                              </div>`
                          )
                          .join("")}
                      </div>
                    </div>`
                  : "";

                const mnemos = Array.isArray(sub.teoria?.mnemotecnias) ? sub.teoria.mnemotecnias : [];
                const mnemosHtml = mnemos.length
                  ? `
                    <div class="pdf-mnemos">
                      <h5>Reglas mnemotécnicas</h5>
                      <div class="pdf-mnemos-grid">
                        ${mnemos
                          .map(
                            (m) => `
                              <div class="pdf-mnemo-card">
                                <div class="pm-rule">${esc(m.regla)}</div>
                                <div class="pm-desc">${esc(m.significado)}</div>
                              </div>`
                          )
                          .join("")}
                      </div>
                    </div>`
                  : "";

                return `
                  <section class="pdf-sub">
                    <div class="pdf-sub-head">
                      <div class="pdf-sub-crumb">${esc(b.cat.titulo)} · Tema ${cIdx + 1}.${sIdx + 1}${
                  sub.notaAlcance ? ` · ${esc(sub.notaAlcance)}` : ""
                }</div>
                      <h3>${esc(sub.titulo)}</h3>
                      ${sub.teoria?.introduccion ? `<p class="pdf-intro">${esc(sub.teoria.introduccion)}</p>` : ""}
                    </div>
                    ${secsHtml}
                    ${renderTablaHtml(sub.teoria?.tabla)}
                    ${formulasHtml}
                    ${mnemosHtml}
                  </section>`;
              })
              .join("");

            return `
              <div class="pdf-category-wrap ${cIdx > 0 ? "page-break-before" : ""}">
                <div class="pdf-cat-banner">
                  <span class="pdf-cat-num">ÁREA ${cIdx + 1}</span>
                  <h2>${esc(b.cat.titulo)}</h2>
                  <p>${esc(b.cat.descripcion || "")}</p>
                </div>
                ${subsHtml}
              </div>`;
          })
          .join("")
      : `<div class="pdf-empty">Esta área no contiene bloques exclusivos de Patrón (todo su contenido es base de Timonel y entra completo al exportar "Todo").</div>`;

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Horizonte Náutico · ${esc(tituloFinal)} (${esc(metaAlcance.slug)})</title>
  <style>
    @page { size: A4; margin: 13mm 14mm 15mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #12283a;
      background: #edf3f5;
      line-height: 1.48;
      font-size: 10.6px;
    }
    .print-bar {
      position: sticky; top: 0; z-index: 20;
      background: linear-gradient(90deg, #0a2030, #0f4c54);
      color: #fff; padding: 10px 20px;
      display: flex; justify-content: space-between; align-items: center; gap: 12px;
      box-shadow: 0 4px 14px rgba(10,32,48,0.22);
    }
    .print-bar-meta { font-size: 12.5px; }
    .print-bar-btns { display: flex; gap: 8px; }
    .print-bar button {
      background: #167a80; color: #fff; border: 1px solid rgba(255,255,255,0.28);
      padding: 8px 16px; border-radius: 7px; font-weight: 700; font-size: 12.5px; cursor: pointer;
    }
    .print-bar button:hover { background: #1c969d; }
    .sheet {
      max-width: 840px; margin: 18px auto 36px; background: #fff;
      padding: 26px 30px 36px; border-radius: 10px;
      box-shadow: 0 10px 30px rgba(10,32,48,0.1);
    }
    .cover {
      border-bottom: 3px solid #116268;
      padding-bottom: 14px;
      margin-bottom: 16px;
      display: flex; justify-content: space-between; align-items: flex-end; gap: 14px;
    }
    .cover-brand {
      font-size: 10px; font-weight: 800; letter-spacing: 1.2px; text-transform: uppercase;
      color: #116268; margin-bottom: 4px;
    }
    .cover h1 { margin: 0; font-size: 22px; color: #0a2030; line-height: 1.18; }
    .cover-sub { margin: 5px 0 0; font-size: 11.2px; color: #4b6273; }
    .cover-badge {
      background: #0c444a; color: #dff7f8; font-weight: 800; font-size: 10px;
      letter-spacing: 0.6px; padding: 5px 11px; border-radius: 999px; white-space: nowrap;
    }
    .toc-box {
      background: #f4f8f9; border: 1px solid #c5d6dc; border-radius: 8px;
      padding: 12px 14px; margin-bottom: 18px; break-inside: avoid;
    }
    .toc-title {
      font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.8px;
      color: #116268; margin-bottom: 8px;
    }
    .toc-cat { margin-bottom: 6px; }
    .toc-cat-title { font-weight: 800; color: #0a2030; font-size: 11px; margin-bottom: 2px; }
    .toc-list { margin: 0; padding-left: 16px; columns: 2; column-gap: 18px; }
    .toc-list li { margin-bottom: 2px; font-size: 9.8px; color: #2b4456; break-inside: avoid; }
    .toc-tag { color: #d96b1f; font-style: normal; font-weight: 700; margin-left: 4px; font-size: 8.8px; }
    .page-break-before { page-break-before: always; break-before: page; }
    .pdf-cat-banner {
      background: linear-gradient(135deg, #0a2030 0%, #114c57 100%);
      color: #fff; border-radius: 8px; padding: 11px 15px; margin: 14px 0 12px;
      break-inside: avoid; break-after: avoid;
    }
    .pdf-cat-num { font-size: 9px; font-weight: 800; letter-spacing: 1px; color: #8adadd; }
    .pdf-cat-banner h2 { margin: 2px 0 3px; font-size: 16px; color: #fff; }
    .pdf-cat-banner p { margin: 0; font-size: 10px; color: #d6e7ec; }
    .pdf-sub { margin-bottom: 16px; }
    .pdf-sub-head { break-inside: avoid; break-after: avoid; margin-bottom: 8px; }
    .pdf-sub-crumb { font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.6px; color: #116268; }
    .pdf-sub-head h3 { margin: 2px 0 5px; font-size: 14px; color: #0a2030; border-bottom: 1.5px solid #dff2f2; padding-bottom: 3px; }
    .pdf-intro {
      margin: 4px 0 0; padding: 7px 10px; background: #f0f9f9; border-left: 3px solid #116268;
      border-radius: 0 5px 5px 0; font-size: 10.2px; color: #1a3345;
    }
    .pdf-block {
      background: #fafcfd; border: 1px solid #d5e2e7; border-radius: 7px;
      padding: 9px 12px; margin-bottom: 9px;
    }
    .pdf-block h4 {
      margin: 0 0 6px; font-size: 11.4px; color: #0a2030;
      display: flex; align-items: center; gap: 7px; break-after: avoid;
    }
    .pdf-num {
      display: inline-flex; align-items: center; justify-content: center;
      width: 21px; height: 21px; border-radius: 5px;
      background: #11354a; color: #8adadd; font-size: 9px; font-weight: 800; flex-shrink: 0;
    }
    .pdf-pat-tag {
      margin-left: auto; font-size: 8.4px; font-weight: 800; padding: 1px 6px;
      border-radius: 4px; background: #fdf3e7; color: #a64b0d; border: 1px solid #ef9a56;
    }
    .pdf-block ul { margin: 0; padding-left: 15px; }
    .pdf-block li { margin-bottom: 3.5px; break-inside: avoid; }
    .pdf-figure, .pdf-gallery {
      margin: 9px 0 2px; padding: 8px; background: #fff;
      border: 1px solid #d4e1e7; border-radius: 6px; break-inside: avoid;
    }
    .pdf-figure-frame { text-align: center; }
    .pdf-figure img { max-width: 100%; width: auto; max-height: 295px; height: auto; display: block; margin: 0 auto; }
    figcaption { margin-top: 5px; text-align: center; font-size: 9px; font-style: italic; color: #4b6273; }
    .pdf-gal-grid { display: grid; gap: 6px; }
    .pdf-gal-grid.cols-6 { grid-template-columns: repeat(6, 1fr); }
    .pdf-gal-grid.cols-4 { grid-template-columns: repeat(4, 1fr); }
    .pdf-gal-item { border: 1px solid #e2ebf0; border-radius: 5px; padding: 5px 4px; text-align: center; background: #f9fbfc; }
    .pdf-gal-img { height: 58px; display: flex; align-items: center; justify-content: center; margin-bottom: 3px; background: #fff; border-radius: 3px; }
    .pdf-gal-img img { max-width: 100%; max-height: 100%; object-fit: contain; }
    .pdf-gal-title { font-size: 8.4px; font-weight: 700; color: #0a2030; line-height: 1.2; }
    .pdf-gal-sub { font-size: 7.5px; color: #546a7b; margin-top: 1px; }
    .pdf-table-wrap { margin: 8px 0; break-inside: avoid; }
    .pdf-table-wrap h5 { margin: 0 0 5px; font-size: 10.6px; color: #0c444a; }
    table { width: 100%; border-collapse: collapse; font-size: 9.4px; }
    th, td { border: 1px solid #c9d8df; padding: 4.5px 6px; text-align: left; vertical-align: top; }
    th { background: #11354a; color: #fff; font-weight: 700; }
    tr:nth-child(even) td { background: #f6fafb; }
    td.col-key { font-weight: 700; color: #0a2030; }
    .pdf-formulas, .pdf-mnemos {
      margin: 8px 0; padding: 9px 11px; border-radius: 7px; break-inside: avoid;
    }
    .pdf-formulas { background: #f2f8f9; border: 1px solid #c5d9df; }
    .pdf-formulas h5 { margin: 0 0 6px; font-size: 10.4px; color: #0c444a; text-transform: uppercase; letter-spacing: 0.4px; }
    .pdf-formulas-grid, .pdf-mnemos-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 7px; }
    .pdf-formula-card { background: #fff; border: 1px solid #d2e1e6; border-radius: 5px; padding: 6px 8px; break-inside: avoid; }
    .pf-title { font-size: 8.6px; font-weight: 800; text-transform: uppercase; color: #116268; }
    .pf-expr { font-family: ui-monospace, Consolas, monospace; font-size: 9.8px; font-weight: 700; background: #eaf3f5; padding: 3px 5px; border-radius: 4px; margin: 3px 0; color: #0a2030; }
    .pf-exp { font-size: 9px; color: #4b6273; }
    .pdf-mnemos { background: #0f3347; color: #fff; }
    .pdf-mnemos h5 { margin: 0 0 6px; font-size: 10.4px; color: #8adadd; text-transform: uppercase; letter-spacing: 0.4px; }
    .pdf-mnemo-card { background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.16); border-radius: 5px; padding: 6px 8px; break-inside: avoid; }
    .pm-rule { font-weight: 800; color: #ef9a56; font-size: 9.8px; margin-bottom: 2px; }
    .pm-desc { font-size: 9px; color: #dce8ec; }
    .pdf-empty { padding: 18px; border: 1px solid #c5d6dc; border-radius: 8px; background: #f4f8f9; text-align: center; font-size: 11px; color: #4b6273; }
    .pdf-footer {
      margin-top: 18px; padding-top: 8px; border-top: 1px solid #c5d6dc;
      display: flex; justify-content: space-between; font-size: 9px; color: #5b7282;
    }
    @media print {
      body { background: #fff; }
      .print-bar { display: none !important; }
      .sheet { max-width: none; margin: 0; padding: 0; box-shadow: none; border-radius: 0; }
    }
  </style>
</head>
<body>
  <div class="print-bar">
    <div class="print-bar-meta">
      <strong>Horizonte Náutico</strong> · ${esc(tituloFinal)} · <em>${esc(metaAlcance.etiqueta)}</em>
    </div>
    <div class="print-bar-btns">
      <button id="btn-print-now" type="button">Guardar PDF / Imprimir (HD Vectorial)</button>
    </div>
  </div>
  <div class="sheet">
    <header class="cover">
      <div>
        <div class="cover-brand">&#9875; Horizonte Náutico · Programa Oficial</div>
        <h1>${esc(tituloFinal)}</h1>
        <p class="cover-sub">${esc(metaAlcance.etiqueta)} · Generado el ${esc(fechaStr)}</p>
      </div>
      <span class="cover-badge">${esc(metaAlcance.badge)}</span>
    </header>
    ${bloquesCat.length ? `<div class="toc-box"><div class="toc-title">Índice de contenidos</div>${indiceHtml}</div>` : ""}
    ${contenidoHtml}
    <footer class="pdf-footer">
      <span>&#9875; Horizonte Náutico · Guía de Estudio Timonel y Patrón de Yate</span>
      <span>Documento vectorial HD · ${esc(fechaStr)}</span>
    </footer>
  </div>
</body>
</html>`;

    const win = window.open("", "_blank");
    if (!win) {
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Horizonte-Nautico-${metaAlcance.slug}.html`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();

    const btnPrint = win.document.getElementById("btn-print-now");
    if (btnPrint) {
      btnPrint.addEventListener("click", () => win.print());
    }
    const imgs = Array.from(win.document.images || []);
    Promise.all(
      imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise((res) => {
          img.addEventListener("load", res, { once: true });
          img.addEventListener("error", res, { once: true });
        });
      })
    ).then(() => {
      if (btnPrint) btnPrint.textContent = "Guardar PDF / Imprimir (HD Vectorial · Listo)";
    });
    try {
      win.opener = null;
    } catch {
      // Ignorar si el navegador restringe opener
    }
  }

  // Descarga individual de un diagrama SVG en PNG 3x HD o SVG vectorial limpio
  async function descargarFiguraHD(src, nombreBase = "diagrama-nautico", formato = "png") {
    const slug = String(nombreBase)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") || "diagrama-nautico";

    const url = resolverUrlAbsoluta(src);

    if (formato === "svg" && /\.svg(\?|$)/i.test(src)) {
      try {
        const resp = await fetch(url);
        const text = await resp.text();
        const blob = new Blob([text], { type: "image/svg+xml;charset=utf-8" });
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = `Horizonte-Nautico-${slug}.svg`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
        return;
      } catch (_e) {
        // Fallback a PNG
      }
    }

    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        const natW = img.naturalWidth || 820;
        const natH = img.naturalHeight || 300;
        const scale = natW < 1200 ? 3 : 2;
        const pad = 24 * scale;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(natW * scale + pad * 2);
        canvas.height = Math.round(natH * scale + pad * 2);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, pad, pad, natW * scale, natH * scale);
        const dataUrl = canvas.toDataURL("image/png");
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = `Horizonte-Nautico-${slug}-HD.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        resolve(true);
      };
      img.onerror = () => {
        window.open(url, "_blank", "noopener");
        resolve(false);
      };
      img.src = url;
    });
  }

  window.HorizonteExportApuntes = {
    exportarTeoriaPDF,
    descargarFiguraHD
  };
})();
