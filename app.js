(() => {
  "use strict";

  const STORAGE_KEY = "horizonte_nautico_v2_dominadas";
  const LETRAS_OPCIONES = ["A", "B", "C", "D"];

  const ICONOS = {
    compass: `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10"></circle>
        <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon>
      </svg>`,
    map: `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"></polygon>
        <line x1="8" y1="2" x2="8" y2="18"></line>
        <line x1="16" y1="6" x2="16" y2="22"></line>
      </svg>`,
    shield: `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
        <path d="M9 12l2 2 4-4"></path>
      </svg>`,
    anchor: `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="5" r="2.5"></circle>
        <line x1="12" y1="7.5" x2="12" y2="21"></line>
        <path d="M5 12H2a10 10 0 0 0 20 0h-3"></path>
        <line x1="8" y1="11" x2="16" y2="11"></line>
      </svg>`,
    wind: `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M9.59 4.59A2 2 0 1 1 11 8H2"></path>
        <path d="M12.59 19.41A2 2 0 1 0 14 16H2"></path>
        <path d="M17.73 7.73A2.5 2.5 0 1 1 19.5 12H2"></path>
      </svg>`
  };

  // Estado global
  const state = {
    categorias: [],
    vistaActual: "home", // "home" | "estudio"
    filtroNivel: "todos", // "todos" | "timonel" | "patron"
    categoriaActivaId: null,
    subcategoriaActivaPorCat: new Map(), // catId -> subId
    modoActivo: "apunte", // "apunte" | "practica"
    mazos: new Map(), // subId -> array de preguntas
    indiceTarjeta: new Map(), // subId -> índice actual
    cardMetaById: new Map(), // cardId -> { categoryId, subcategoryId }
    opcionesOrdenadas: new Map(), // cardId -> [{ clave, texto, esCorrecta }]
    respuestasSesion: new Map(), // cardId -> resultado de la sesión
    pistasAbiertas: new Set(), // cardId con banco de palabras visible
    ultimoInputEtiquetado: null,
    dominadas: new Set(),
    eventosRegistrados: false,
    datosCargados: false
  };

  // Referencias al DOM
  const dom = {
    logoInicio: document.getElementById("logo-inicio"),
    navCategoriasWrapper: document.getElementById("nav-categorias-wrapper"),
    navCategorias: document.getElementById("nav-categorias"),
    subnavBarWrapper: document.getElementById("subnav-bar-wrapper"),
    progresoGlobalTexto: document.getElementById("progreso-global-texto"),
    resumenCatalogo: document.getElementById("resumen-catalogo"),
    vistaHome: document.getElementById("vista-home"),
    estudioPanel: document.getElementById("estudio-panel"),
    planificadorPanel: document.getElementById("planificador-panel"),
    btnVolverInicio: document.getElementById("btn-volver-inicio"),
    btnExportarPdf: document.getElementById("btn-exportar-pdf"),
    btnExportarPdfTexto: document.getElementById("btn-exportar-pdf-texto"),
    categoriasGrid: document.getElementById("categorias-grid"),
    avisoLocal: document.getElementById("aviso-local"),
    cerrarAviso: document.getElementById("cerrar-aviso"),
    estadoCargaWrapper: document.getElementById("estado-carga-wrapper"),
    estadoCarga: document.getElementById("estado-carga"),
    workspace: document.getElementById("workspace-estudio"),
    categoriaActivaProgreso: document.getElementById("categoria-activa-progreso"),
    subcategoriasBar: document.getElementById("subcategorias-bar"),
    subcategoriaBreadcrumb: document.getElementById("subcategoria-breadcrumb"),
    subcategoriaTitulo: document.getElementById("subcategoria-titulo"),
    subcategoriaResumen: document.getElementById("subcategoria-resumen"),
    tabApunte: document.getElementById("tab-apunte"),
    tabPractica: document.getElementById("tab-practica"),
    vistaApunte: document.getElementById("vista-apunte"),
    vistaPractica: document.getElementById("vista-practica"),
    apunteIntro: document.getElementById("apunte-intro"),
    apunteSecciones: document.getElementById("apunte-secciones"),
    bloqueFormulas: document.getElementById("bloque-formulas"),
    apunteFormulas: document.getElementById("apunte-formulas"),
    bloqueMnemotecnias: document.getElementById("bloque-mnemotecnias"),
    apunteMnemotecnias: document.getElementById("apunte-mnemotecnias"),
    btnSubAnterior: document.getElementById("btn-sub-anterior"),
    btnSubSiguiente: document.getElementById("btn-sub-siguiente"),
    btnIrPractica: document.getElementById("btn-ir-practica"),
    // Modo Práctica (Quiz MC / VoF / Diagrama numerado)
    flashcardContador: document.getElementById("flashcard-contador"),
    flashcardDominadas: document.getElementById("flashcard-dominadas"),
    progresoFill: document.getElementById("progreso-fill"),
    quizCard: document.getElementById("quiz-card"),
    quizTipoBadge: document.getElementById("quiz-tipo-badge"),
    quizNivelBadge: document.getElementById("quiz-nivel-badge"),
    quizEstadoBadge: document.getElementById("quiz-estado-badge"),
    filtroNivelBtns: Array.from(document.querySelectorAll("[data-nivel-filtro]")),
    quizMedia: document.getElementById("quiz-media"),
    quizImagen: document.getElementById("quiz-imagen"),
    quizImagenCaption: document.getElementById("quiz-imagen-caption"),
    quizPregunta: document.getElementById("quiz-pregunta"),
    quizOpciones: document.getElementById("quiz-opciones"),
    quizEtiquetado: document.getElementById("quiz-etiquetado"),
    btnTogglePista: document.getElementById("btn-toggle-pista"),
    etiquetadoBanco: document.getElementById("etiquetado-banco"),
    etiquetadoGrid: document.getElementById("etiquetado-grid"),
    btnComprobarEtiquetado: document.getElementById("btn-comprobar-etiquetado"),
    quizFeedback: document.getElementById("quiz-feedback"),
    quizFeedbackTitulo: document.getElementById("quiz-feedback-titulo"),
    quizFeedbackTexto: document.getElementById("quiz-feedback-texto"),
    btnAnterior: document.getElementById("btn-anterior"),
    btnReintentar: document.getElementById("btn-reintentar"),
    btnSiguiente: document.getElementById("btn-siguiente"),
    btnMezclar: document.getElementById("btn-mezclar"),
    btnReiniciar: document.getElementById("btn-reiniciar"),
    indicadores: document.getElementById("flashcard-indicadores")
  };

  function cargarProgresoGuardado() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        parsed.forEach((id) => state.dominadas.add(id));
      }
    } catch {
      // Si localStorage no está disponible, el progreso permanece en memoria.
    }
  }

  function guardarProgreso() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...state.dominadas]));
    } catch {
      // Ignorar si el navegador restringe almacenamiento local.
    }
  }

  async function cargarDatos() {
    const response = await fetch("datos.json?v=15", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`No se pudo cargar datos.json (HTTP ${response.status})`);
    }
    const data = await response.json();
    return { data, desdeRespaldo: false };
  }

  function normalizarCategorias(data) {
    if (!data || typeof data !== "object") return [];

    const origen = Array.isArray(data.categorias)
      ? data.categorias
      : Array.isArray(data.temas)
        ? data.temas
        : [];

    return origen
      .map((item, idx) => {
        if (Array.isArray(item.subcategorias) && item.subcategorias.length > 0) {
          return {
            ...item,
            subcategorias: item.subcategorias.map((sub, subIdx) => ({
              ...sub,
              id: sub.id || `${item.id || "cat"}-sub-${subIdx + 1}`,
              flashcards: Array.isArray(sub.flashcards)
                ? sub.flashcards
                : Array.isArray(sub.preguntas)
                  ? sub.preguntas
                  : []
            }))
          };
        }

        const cards = Array.isArray(item.flashcards)
          ? item.flashcards
          : Array.isArray(item.preguntas)
            ? item.preguntas
            : [];
        return {
          id: item.id || `categoria-${idx + 1}`,
          titulo: item.titulo || `Tema ${idx + 1}`,
          descripcion: item.descripcion || item.subtitulo || "",
          icono: item.icono || "compass",
          subcategorias: [
            {
              id: `${item.id || `tema-${idx + 1}`}-general`,
              titulo: item.titulo || `Tema ${idx + 1}`,
              resumen: item.subtitulo || item.descripcion || "",
              teoria: item.teoria || { introduccion: "", secciones: [], mnemotecnias: [] },
              flashcards: cards
            }
          ]
        };
      })
      .filter((cat) => cat.subcategorias.length > 0);
  }

  function obtenerCategoriaActiva() {
    return state.categorias.find((c) => c.id === state.categoriaActivaId) || null;
  }

  function obtenerSubcategoriaActiva() {
    const cat = obtenerCategoriaActiva();
    if (!cat || !cat.subcategorias.length) return null;
    const subId = state.subcategoriaActivaPorCat.get(cat.id);
    return cat.subcategorias.find((s) => s.id === subId) || cat.subcategorias[0];
  }

  function obtenerFlashcardsFiltradas(sub) {
    const todas = Array.isArray(sub?.flashcards) ? sub.flashcards : [];
    if (state.filtroNivel === "timonel") {
      return todas.filter((c) => (c.nivel || "timonel") === "timonel");
    }
    if (state.filtroNivel === "patron") {
      return todas.filter((c) => c.nivel === "patron");
    }
    return todas;
  }

  function reconstruirMazosPorFiltro() {
    state.categorias.forEach((cat) => {
      cat.subcategorias.forEach((sub) => {
        const filtradas = obtenerFlashcardsFiltradas(sub);
        state.mazos.set(sub.id, [...filtradas]);
        const idx = state.indiceTarjeta.get(sub.id) || 0;
        state.indiceTarjeta.set(sub.id, filtradas.length > 0 ? Math.min(idx, filtradas.length - 1) : 0);
      });
    });
  }

  function actualizarBotonesFiltroNivel() {
    if (!Array.isArray(dom.filtroNivelBtns)) return;
    dom.filtroNivelBtns.forEach((btn) => {
      const activo = btn.dataset.nivelFiltro === state.filtroNivel;
      btn.classList.toggle("is-active", activo);
      btn.setAttribute("aria-pressed", String(activo));
    });
  }

  function aplicarFiltroNivel(nuevoNivel, reRender = true) {
    if (!["todos", "timonel", "patron"].includes(nuevoNivel)) return;
    state.filtroNivel = nuevoNivel;
    actualizarBotonesFiltroNivel();
    if (!state.datosCargados) return;
    reconstruirMazosPorFiltro();
    if (reRender) {
      actualizarResumenGlobal();
      renderTarjetasCategorias();
      const cat = obtenerCategoriaActiva();
      const sub = obtenerSubcategoriaActiva();
      if (state.vistaActual === "estudio" && cat && sub) {
        renderBarraSubcategorias(cat, sub);
        renderPractica(sub);
      }
    }
  }

  function contarDominadasSubcategoria(sub) {
    return obtenerFlashcardsFiltradas(sub).reduce(
      (acc, card) => acc + (state.dominadas.has(card.id) ? 1 : 0),
      0
    );
  }

  function contarEstadisticasCategoria(cat) {
    let total = 0;
    let dominadas = 0;
    cat.subcategorias.forEach((sub) => {
      const filtradas = obtenerFlashcardsFiltradas(sub);
      total += filtradas.length;
      dominadas += filtradas.reduce((acc, card) => acc + (state.dominadas.has(card.id) ? 1 : 0), 0);
    });
    return { dominadas, total };
  }

  function contarEstadisticasGlobales() {
    let totalSub = 0;
    let totalCards = 0;
    let dominadas = 0;
    state.categorias.forEach((cat) => {
      totalSub += cat.subcategorias.length;
      const stats = contarEstadisticasCategoria(cat);
      totalCards += stats.total;
      dominadas += stats.dominadas;
    });
    return {
      categorias: state.categorias.length,
      subcategorias: totalSub,
      dominadas,
      totalCards
    };
  }

  function actualizarResumenGlobal() {
    const g = contarEstadisticasGlobales();
    dom.progresoGlobalTexto.textContent = `${g.dominadas} / ${g.totalCards} sabidas`;
    dom.resumenCatalogo.textContent = `${g.categorias} categorías · ${g.subcategorias} temas · ${g.totalCards} preguntas`;
  }

  function renderNavegacion() {
    dom.navCategorias.innerHTML = "";
    state.categorias.forEach((cat) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "nav-cat-btn";
      btn.textContent = cat.titulo;
      if (state.vistaActual === "estudio" && cat.id === state.categoriaActivaId) {
        btn.classList.add("is-active");
        btn.setAttribute("aria-current", "true");
      }
      btn.addEventListener("click", () => seleccionarCategoria(cat.id, true));
      li.appendChild(btn);
      dom.navCategorias.appendChild(li);
    });

    // 6ta solapa: Planificá tu Viaje (disponible para Timonel y Patrón)
    const liPlan = document.createElement("li");
    const btnPlan = document.createElement("button");
    btnPlan.type = "button";
    btnPlan.className = "nav-cat-btn nav-cat-btn-plan";
    btnPlan.textContent = "Planificá tu Viaje";
    if (state.vistaActual === "planificador") {
      btnPlan.classList.add("is-active");
      btnPlan.setAttribute("aria-current", "true");
    }
    btnPlan.addEventListener("click", () => mostrarPlanificador(true));
    liPlan.appendChild(btnPlan);
    dom.navCategorias.appendChild(liPlan);
  }

  function renderTarjetasCategorias() {
    dom.categoriasGrid.innerHTML = "";
    state.categorias.forEach((cat) => {
      const esActiva = state.vistaActual === "estudio" && cat.id === state.categoriaActivaId;
      const { dominadas, total } = contarEstadisticasCategoria(cat);
      const pct = total > 0 ? Math.round((dominadas / total) * 100) : 0;

      const card = document.createElement("button");
      card.type = "button";
      card.className = `categoria-card${esActiva ? " is-active" : ""}`;
      card.setAttribute("role", "listitem");
      card.setAttribute("aria-pressed", String(esActiva));

      const iconoHtml = ICONOS[cat.icono] || ICONOS.compass;
      card.innerHTML = `
        <div class="categoria-card-top">
          <span class="categoria-icono">${iconoHtml}</span>
          <span class="categoria-badge-count">${cat.subcategorias.length} temas</span>
        </div>
        <h3 class="categoria-card-titulo"></h3>
        <p class="categoria-card-desc"></p>
        <div class="categoria-card-footer">
          <div class="categoria-mini-meta">
            <span>Progreso</span>
            <span>${dominadas}/${total} (${pct}%)</span>
          </div>
          <div class="mini-track" aria-hidden="true">
            <div class="mini-fill" style="width: ${pct}%"></div>
          </div>
        </div>
      `;

      card.querySelector(".categoria-card-titulo").textContent = cat.titulo;
      card.querySelector(".categoria-card-desc").textContent = cat.descripcion;

      card.addEventListener("click", () => seleccionarCategoria(cat.id, true));
      dom.categoriasGrid.appendChild(card);
    });

    // 6ta tarjeta destacada en el inicio: Planificá tu Viaje
    const planCard = document.createElement("button");
    planCard.type = "button";
    planCard.className = `categoria-card categoria-card-plan${state.vistaActual === "planificador" ? " is-active" : ""}`;
    planCard.setAttribute("role", "listitem");
    planCard.innerHTML = `
      <div class="categoria-card-top">
        <span class="categoria-icono">${ICONOS.map}</span>
        <span class="categoria-badge-count">Carta &amp; Estima</span>
      </div>
      <h3 class="categoria-card-titulo">Planificá tu Viaje</h3>
      <p class="categoria-card-desc">
        Carta GPS interactiva hasta Montevideo con boyas IALA-B, mareas SHN, pronóstico real, polares de velero, modo noche, triángulo de velocidades y derrotero PDF / GPX.
      </p>
      <div class="categoria-card-footer">
        <div class="categoria-mini-meta">
          <span>Simulador + Escenario libre</span>
          <span>Abrir &rarr;</span>
        </div>
      </div>
    `;
    planCard.addEventListener("click", () => mostrarPlanificador(true));
    dom.categoriasGrid.appendChild(planCard);
  }

  function obtenerMetaPdfPorFiltro(filtro) {
    if (filtro === "timonel") {
      return {
        sufijo: "timonel",
        archivo: "Timonel",
        etiqueta: "Timonel",
        aria: "apuntes de Solo Timonel"
      };
    }
    if (filtro === "patron") {
      return {
        sufijo: "patron",
        archivo: "Patron",
        etiqueta: "Patrón",
        aria: "apuntes de Solo Patrón"
      };
    }
    return {
      sufijo: "todos",
      archivo: "Completo",
      etiqueta: "Todo",
      aria: "apuntes completos (Timonel y Patrón)"
    };
  }

  function actualizarBotonExportarPdf(cat) {
    if (!cat) return;
    const meta = obtenerMetaPdfPorFiltro(state.filtroNivel);
    if (dom.btnExportarPdf) {
      dom.btnExportarPdf.href = `assets/apuntes/apuntes-${cat.id}-${meta.sufijo}.pdf?v=4`;
      dom.btnExportarPdf.download = `Horizonte-Nautico-Apuntes-${cat.id}-${meta.archivo}.pdf`;
      dom.btnExportarPdf.setAttribute("aria-label", `Exportar ${meta.aria} de ${cat.titulo} en PDF`);
      dom.btnExportarPdf.title = `Descargar PDF de ${cat.titulo} (${meta.etiqueta})`;
    }
    if (dom.btnExportarPdfTexto) {
      dom.btnExportarPdfTexto.textContent = `Exportar PDF · ${cat.titulo} (${meta.etiqueta})`;
    }
  }

  function renderBarraSubcategorias(cat, subActiva) {
    const { dominadas, total } = contarEstadisticasCategoria(cat);
    if (dom.categoriaActivaProgreso) {
      dom.categoriaActivaProgreso.textContent = `${dominadas} / ${total} dominadas en ${cat.titulo}`;
    }
    actualizarBotonExportarPdf(cat);

    dom.subcategoriasBar.innerHTML = "";
    cat.subcategorias.forEach((sub) => {
      const subDom = contarDominadasSubcategoria(sub);
      const subTot = obtenerFlashcardsFiltradas(sub).length;
      const completa = subTot > 0 && subDom === subTot;
      const esActiva = sub.id === subActiva.id;

      const chip = document.createElement("button");
      chip.type = "button";
      chip.role = "tab";
      chip.className = `subcat-chip${esActiva ? " is-active" : ""}${completa ? " is-complete" : ""}`;
      chip.setAttribute("aria-selected", String(esActiva));

      const labelSpan = document.createElement("span");
      labelSpan.textContent = sub.titulo;

      const badge = document.createElement("span");
      badge.className = "subcat-chip-badge";
      badge.textContent = completa ? "✓" : `${subDom}/${subTot}`;

      chip.appendChild(labelSpan);
      chip.appendChild(badge);
      chip.addEventListener("click", () => seleccionarSubcategoria(cat.id, sub.id));
      dom.subcategoriasBar.appendChild(chip);
    });
  }

  function crearPuntoApunte(texto) {
    const li = document.createElement("li");
    const str = String(texto || "");
    const idxDosPuntos = str.indexOf(":");
    if (idxDosPuntos > 1 && idxDosPuntos <= 82) {
      const prefijo = str.slice(0, idxDosPuntos + 1);
      const resto = str.slice(idxDosPuntos + 1);
      if (!prefijo.includes(". ") && resto.trim().length > 0) {
        const strong = document.createElement("strong");
        strong.textContent = prefijo;
        li.appendChild(strong);
        li.appendChild(document.createTextNode(resto));
        return li;
      }
    }
    li.textContent = str;
    return li;
  }

  function crearFiguraApunte(figura) {
    const figure = document.createElement("figure");
    figure.className = "apunte-figura";

    const frame = document.createElement("div");
    frame.className = "apunte-figura-frame";

    const img = document.createElement("img");
    img.className = "apunte-figura-img";
    img.src = `${figura.src}?v=2`;
    img.alt = figura.alt || figura.pie || "Diagrama explicativo";
    img.loading = "lazy";
    frame.appendChild(img);
    figure.appendChild(frame);

    if (figura.pie) {
      const caption = document.createElement("figcaption");
      caption.className = "apunte-figura-pie";
      caption.textContent = figura.pie;
      figure.appendChild(caption);
    }

    return figure;
  }

  function crearGaleriaApunte(galeria) {
    const figure = document.createElement("figure");
    figure.className = "apunte-galeria-box";

    const grid = document.createElement("div");
    grid.className = "apunte-galeria-grid";
    if (galeria.cols === 4) {
      grid.classList.add("cols-4");
    }

    (galeria.items || []).forEach((item) => {
      const card = document.createElement("div");
      card.className = "apunte-galeria-item";

      const imgWrap = document.createElement("div");
      imgWrap.className = "apunte-galeria-media";
      const img = document.createElement("img");
      img.src = item.src;
      img.alt = item.titulo || "Referencia visual";
      img.loading = "lazy";
      imgWrap.appendChild(img);

      const titulo = document.createElement("p");
      titulo.className = "apunte-galeria-titulo";
      titulo.textContent = item.titulo || "";

      card.appendChild(imgWrap);
      card.appendChild(titulo);

      if (item.subtitulo) {
        const sub = document.createElement("p");
        sub.className = "apunte-galeria-sub";
        sub.textContent = item.subtitulo;
        card.appendChild(sub);
      }

      grid.appendChild(card);
    });

    figure.appendChild(grid);

    if (galeria.pie) {
      const caption = document.createElement("figcaption");
      caption.className = "apunte-figura-pie";
      caption.textContent = galeria.pie;
      figure.appendChild(caption);
    }

    return figure;
  }

  function crearTablaApunte(tabla) {
    const box = document.createElement("div");
    box.className = "apunte-tabla-box";

    if (tabla.titulo) {
      const title = document.createElement("h4");
      title.className = "apunte-tabla-titulo";
      title.textContent = tabla.titulo;
      box.appendChild(title);
    }

    const scroll = document.createElement("div");
    scroll.className = "apunte-tabla-scroll";

    const table = document.createElement("table");
    table.className = "apunte-tabla";

    const thead = document.createElement("thead");
    const trHead = document.createElement("tr");
    (tabla.columnas || []).forEach((col) => {
      const th = document.createElement("th");
      th.textContent = col;
      trHead.appendChild(th);
    });
    thead.appendChild(trHead);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    (tabla.filas || []).forEach((fila) => {
      const tr = document.createElement("tr");
      (fila || []).forEach((celda, colIdx) => {
        const td = document.createElement("td");
        if (colIdx === 0) td.className = "apunte-tabla-col-clave";
        td.textContent = celda;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);

    scroll.appendChild(table);
    box.appendChild(scroll);
    return box;
  }

  function renderApunte(cat, sub) {
    const idxActual = cat.subcategorias.findIndex((s) => s.id === sub.id);
    dom.subcategoriaBreadcrumb.textContent = `${cat.titulo} · Tema ${idxActual + 1} de ${cat.subcategorias.length}`;
    dom.subcategoriaTitulo.textContent = sub.titulo;
    dom.subcategoriaResumen.textContent = sub.resumen || "";

    dom.apunteIntro.hidden = !sub.teoria.introduccion;
    dom.apunteIntro.textContent = sub.teoria.introduccion || "";

    // Secciones de teoría completas de la subcategoría
    dom.apunteSecciones.hidden = false;
    dom.apunteSecciones.innerHTML = "";
    const secciones = Array.isArray(sub.teoria.secciones) ? sub.teoria.secciones : [];
    secciones.forEach((seccion, idx) => {
      const article = document.createElement("article");
      article.className = "apunte-bloque";

      const heading = document.createElement("h4");
      heading.className = "apunte-bloque-titulo";
      const numSpan = document.createElement("span");
      numSpan.className = "apunte-numero";
      numSpan.textContent = String(idx + 1).padStart(2, "0");
      const titleSpan = document.createElement("span");
      titleSpan.textContent = seccion.titulo;
      heading.appendChild(numSpan);
      heading.appendChild(titleSpan);

      if (/patr[oó]n/i.test(seccion.titulo || "")) {
        const patronTag = document.createElement("span");
        patronTag.className = "apunte-patron-badge";
        patronTag.textContent = "PATRÓN";
        heading.appendChild(patronTag);
      }

      const ul = document.createElement("ul");
      ul.className = "apunte-lista";
      (seccion.puntos || []).forEach((punto) => {
        ul.appendChild(crearPuntoApunte(punto));
      });

      article.appendChild(heading);
      article.appendChild(ul);

      if (seccion.figura && seccion.figura.src) {
        article.appendChild(crearFiguraApunte(seccion.figura));
      }

      if (seccion.galeria && Array.isArray(seccion.galeria.items) && seccion.galeria.items.length > 0) {
        article.appendChild(crearGaleriaApunte(seccion.galeria));
      }

      dom.apunteSecciones.appendChild(article);
    });

    // Tabla de síntesis del tema (si existe)
    if (sub.teoria.tabla && Array.isArray(sub.teoria.tabla.filas) && sub.teoria.tabla.filas.length > 0) {
      dom.apunteSecciones.appendChild(crearTablaApunte(sub.teoria.tabla));
    }

    // Cuadro resaltado de fórmulas (si existen)
    const formulas = Array.isArray(sub.teoria.formulas) ? sub.teoria.formulas : [];
    dom.apunteFormulas.innerHTML = "";
    if (formulas.length > 0) {
      dom.bloqueFormulas.hidden = false;
      formulas.forEach((f) => {
        const card = document.createElement("div");
        card.className = "formula-card";

        const titulo = document.createElement("p");
        titulo.className = "formula-titulo";
        titulo.textContent = f.titulo;

        const expr = document.createElement("p");
        expr.className = "formula-expresion";
        expr.textContent = f.expresion;

        const exp = document.createElement("p");
        exp.className = "formula-explicacion";
        exp.textContent = f.explicacion;

        card.appendChild(titulo);
        card.appendChild(expr);
        card.appendChild(exp);
        dom.apunteFormulas.appendChild(card);
      });
    } else {
      dom.bloqueFormulas.hidden = true;
    }

    // Cuadro resaltado de reglas mnemotécnicas (si existen)
    const mnemos = Array.isArray(sub.teoria.mnemotecnias) ? sub.teoria.mnemotecnias : [];
    dom.apunteMnemotecnias.innerHTML = "";
    if (mnemos.length > 0) {
      dom.bloqueMnemotecnias.hidden = false;
      mnemos.forEach((item) => {
        const card = document.createElement("div");
        card.className = "mnemo-card";

        const regla = document.createElement("p");
        regla.className = "mnemo-regla";
        regla.textContent = item.regla;

        const significado = document.createElement("p");
        significado.className = "mnemo-significado";
        significado.textContent = item.significado;

        card.appendChild(regla);
        card.appendChild(significado);
        dom.apunteMnemotecnias.appendChild(card);
      });
    } else {
      dom.bloqueMnemotecnias.hidden = true;
    }

    dom.btnSubAnterior.disabled = idxActual <= 0;
    dom.btnSubSiguiente.disabled = idxActual >= cat.subcategorias.length - 1;
  }

  // ---- Motor de práctica: Multiple Choice, Verdadero/Falso e Imágenes ----

  function mezclarArray(arr) {
    const copia = [...arr];
    for (let i = copia.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copia[i], copia[j]] = [copia[j], copia[i]];
    }
    return copia;
  }

  function obtenerOpcionesPregunta(pregunta) {
    if (state.opcionesOrdenadas.has(pregunta.id)) {
      return state.opcionesOrdenadas.get(pregunta.id);
    }

    let opciones = [];
    if (pregunta.tipo === "vof") {
      opciones = [
        { clave: "V", texto: "Verdadero", esCorrecta: pregunta.correcta === true },
        { clave: "F", texto: "Falso", esCorrecta: pregunta.correcta === false }
      ];
    } else {
      const crudas = Array.isArray(pregunta.opciones) ? pregunta.opciones : [];
      const conFlag = crudas.map((texto, idx) => ({
        texto,
        esCorrecta: idx === pregunta.correcta
      }));
      const mezcladas = mezclarArray(conFlag);
      opciones = mezcladas.map((item, idx) => ({
        clave: LETRAS_OPCIONES[idx] || String(idx + 1),
        texto: item.texto,
        esCorrecta: item.esCorrecta
      }));
    }

    state.opcionesOrdenadas.set(pregunta.id, opciones);
    return opciones;
  }

  function normalizarTextoNautico(texto) {
    return String(texto || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^(el|la|los|las|un|una)\s+/, "");
  }

  function renderEtiquetado(pregunta, respuestaSesion) {
    const items = Array.isArray(pregunta.items) ? pregunta.items : [];
    const evaluada = Boolean(respuestaSesion && respuestaSesion.tipo === "etiquetado");

    dom.quizEtiquetado.hidden = false;
    state.ultimoInputEtiquetado = null;

    // Banco de palabras (pista opcional)
    const pistaVisible = state.pistasAbiertas.has(pregunta.id);
    dom.btnTogglePista.textContent = pistaVisible
      ? "Ocultar banco de palabras"
      : "Ver banco de palabras (pista)";
    dom.btnTogglePista.hidden = evaluada;
    dom.etiquetadoBanco.hidden = evaluada || !pistaVisible;

    dom.etiquetadoBanco.innerHTML = "";
    if (!evaluada) {
      const palabras = mezclarArray(items.map((it) => it.respuesta));
      palabras.forEach((palabra) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "pista-chip";
        chip.textContent = palabra;
        chip.addEventListener("click", () => {
          const inputs = Array.from(dom.etiquetadoGrid.querySelectorAll(".etiquetado-input"));
          const objetivo =
            (state.ultimoInputEtiquetado &&
              inputs.includes(state.ultimoInputEtiquetado) &&
              !state.ultimoInputEtiquetado.disabled &&
              state.ultimoInputEtiquetado) ||
            inputs.find((inp) => !inp.disabled && !inp.value.trim()) ||
            inputs[0];

          if (objetivo) {
            objetivo.value = palabra;
            const siguienteVacio = inputs.find((inp) => !inp.disabled && !inp.value.trim());
            if (siguienteVacio) {
              siguienteVacio.focus();
              state.ultimoInputEtiquetado = siguienteVacio;
            }
          }
        });
        dom.etiquetadoBanco.appendChild(chip);
      });
    }

    // Grilla de inputs numerados
    dom.etiquetadoGrid.innerHTML = "";
    items.forEach((item, idx) => {
      const fila = document.createElement("div");
      fila.className = "etiquetado-item";

      const numBadge = document.createElement("span");
      numBadge.className = "etiquetado-num";
      numBadge.textContent = String(item.numero);

      const campoWrap = document.createElement("div");
      campoWrap.className = "etiquetado-campo";

      const input = document.createElement("input");
      input.type = "text";
      input.className = "etiquetado-input";
      input.placeholder = `Nombre del punto ${item.numero}...`;
      input.autocomplete = "off";
      input.setAttribute("aria-label", `Nombre del número ${item.numero}`);
      input.dataset.itemIndex = String(idx);

      if (evaluada) {
        const det = respuestaSesion.detalle[idx];
        input.value = det ? det.valor : "";
        input.disabled = true;
        input.classList.add(det && det.ok ? "is-correct" : "is-wrong");

        campoWrap.appendChild(input);
        if (det && !det.ok) {
          const corr = document.createElement("p");
          corr.className = "etiquetado-correccion";
          corr.textContent = `Correcta: ${item.respuesta}`;
          campoWrap.appendChild(corr);
        }
      } else {
        input.addEventListener("focus", () => {
          state.ultimoInputEtiquetado = input;
        });
        input.addEventListener("keydown", (event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            const inputs = Array.from(dom.etiquetadoGrid.querySelectorAll(".etiquetado-input"));
            if (idx < inputs.length - 1) {
              inputs[idx + 1].focus();
            } else {
              comprobarEtiquetado();
            }
          }
        });
        campoWrap.appendChild(input);
      }

      fila.appendChild(numBadge);
      fila.appendChild(campoWrap);
      dom.etiquetadoGrid.appendChild(fila);
    });

    dom.btnComprobarEtiquetado.hidden = evaluada;
  }

  function comprobarEtiquetado() {
    const cat = obtenerCategoriaActiva();
    const sub = obtenerSubcategoriaActiva();
    if (!cat || !sub) return;

    const mazo = state.mazos.get(sub.id) || [];
    const indice = state.indiceTarjeta.get(sub.id) || 0;
    const pregunta = mazo[indice];
    if (!pregunta || pregunta.tipo !== "etiquetado") return;

    const items = Array.isArray(pregunta.items) ? pregunta.items : [];
    const inputs = Array.from(dom.etiquetadoGrid.querySelectorAll(".etiquetado-input"));
    let aciertos = 0;

    const detalle = items.map((item, idx) => {
      const valor = inputs[idx] ? inputs[idx].value.trim() : "";
      const norm = normalizarTextoNautico(valor);
      const aceptadas = new Set(
        [item.respuesta, ...(Array.isArray(item.aceptadas) ? item.aceptadas : [])].map(
          normalizarTextoNautico
        )
      );
      const ok = Boolean(norm) && aceptadas.has(norm);
      if (ok) aciertos += 1;
      return { numero: item.numero, valor, ok };
    });

    const esCorrecta = items.length > 0 && aciertos === items.length;
    state.respuestasSesion.set(pregunta.id, {
      tipo: "etiquetado",
      aciertos,
      total: items.length,
      esCorrecta,
      detalle
    });

    if (esCorrecta) {
      state.dominadas.add(pregunta.id);
    } else {
      state.dominadas.delete(pregunta.id);
    }

    if (window.HorizonteAuth && window.HorizonteAuth.isAuthenticated()) {
      window.HorizonteAuth.setCardMastered({
        cardId: pregunta.id,
        categoryId: cat.id,
        subcategoryId: sub.id,
        mastered: esCorrecta,
        allMasteredSet: state.dominadas
      });
    } else {
      guardarProgreso();
    }

    renderPractica(sub);
    renderBarraSubcategorias(cat, sub);
    renderTarjetasCategorias();
    actualizarResumenGlobal();
  }

  function renderPractica(sub) {
    const mazo = state.mazos.get(sub.id) || [];
    const total = mazo.length;
    if (total === 0) {
      dom.flashcardContador.textContent = "Sin preguntas en este filtro";
      dom.flashcardDominadas.textContent = "Dominadas: 0 / 0";
      dom.progresoFill.style.width = "0%";
      dom.quizTipoBadge.textContent = "Filtro activo";
      if (dom.quizNivelBadge) dom.quizNivelBadge.hidden = true;
      dom.quizEstadoBadge.textContent = "—";
      dom.quizEstadoBadge.classList.remove("is-mastered");
      dom.quizMedia.hidden = true;
      dom.quizEtiquetado.hidden = true;
      dom.quizFeedback.hidden = true;
      dom.btnReintentar.hidden = true;
      dom.quizPregunta.textContent = "Este tema no tiene preguntas exclusivas de Patrón (todo su contenido es base de Timonel y también entra en Patrón).";
      dom.quizOpciones.hidden = false;
      dom.quizOpciones.classList.remove("is-vof");
      dom.quizOpciones.innerHTML = "";
      const wrap = document.createElement("div");
      wrap.className = "quiz-vacio-filtro";
      const btnVerTodas = document.createElement("button");
      btnVerTodas.type = "button";
      btnVerTodas.className = "btn btn-primary";
      btnVerTodas.textContent = "Ver todas las preguntas (Timonel + Patrón)";
      btnVerTodas.addEventListener("click", () => aplicarFiltroNivel("todos", true));
      wrap.appendChild(btnVerTodas);
      dom.quizOpciones.appendChild(wrap);
      dom.btnAnterior.disabled = true;
      dom.btnSiguiente.disabled = true;
      dom.indicadores.innerHTML = "";
      return;
    }

    const indice = state.indiceTarjeta.get(sub.id) || 0;
    const preguntaActual = mazo[indice];
    const dominadasCount = contarDominadasSubcategoria(sub);
    const esDominada = state.dominadas.has(preguntaActual.id);
    const respuestaSesion = state.respuestasSesion.get(preguntaActual.id) || null;
    const esVoF = preguntaActual.tipo === "vof";
    const esEtiquetado = preguntaActual.tipo === "etiquetado";
    const esPatron = preguntaActual.nivel === "patron";

    dom.flashcardContador.textContent = `Pregunta ${indice + 1} de ${total}`;
    dom.flashcardDominadas.textContent = `Dominadas: ${dominadasCount} / ${total}`;
    dom.progresoFill.style.width = `${Math.round((dominadasCount / total) * 100)}%`;

    // Badges superiores
    dom.quizTipoBadge.textContent = esEtiquetado
      ? "Completar diagrama"
      : esVoF
        ? "Verdadero / Falso"
        : "Multiple Choice";
    dom.quizTipoBadge.classList.toggle("is-vof", esVoF);
    dom.quizTipoBadge.classList.toggle("is-diagram", esEtiquetado);

    if (dom.quizNivelBadge) {
      dom.quizNivelBadge.hidden = false;
      dom.quizNivelBadge.textContent = esPatron ? "Patrón" : "Timonel";
      dom.quizNivelBadge.classList.toggle("is-patron", esPatron);
    }

    dom.quizEstadoBadge.textContent = esDominada ? "✓ Dominada" : "Pendiente";
    dom.quizEstadoBadge.classList.toggle("is-mastered", esDominada);

    // Imagen opcional (diagramas numerados, luces, boyas, anclas, RIPA, nudos)
    dom.quizMedia.classList.toggle("is-diagram", esEtiquetado);
    const esEscenaNocturna = Boolean(
      preguntaActual.imagen &&
        preguntaActual.imagen.src &&
        preguntaActual.imagen.src.includes("assets/luces/")
    );
    dom.quizMedia.classList.toggle("is-dark", esEscenaNocturna);
    if (preguntaActual.imagen && preguntaActual.imagen.src) {
      dom.quizImagen.src = preguntaActual.imagen.src;
      dom.quizImagen.alt = preguntaActual.imagen.alt || "Imagen de la pregunta";
      if (preguntaActual.imagen.caption) {
        dom.quizImagenCaption.textContent = preguntaActual.imagen.caption;
        dom.quizImagenCaption.hidden = false;
      } else {
        dom.quizImagenCaption.hidden = true;
      }
      dom.quizMedia.hidden = false;
    } else {
      dom.quizMedia.hidden = true;
      dom.quizImagen.removeAttribute("src");
    }

    dom.quizPregunta.textContent = preguntaActual.pregunta;

    if (esEtiquetado) {
      dom.quizOpciones.hidden = true;
      dom.quizOpciones.innerHTML = "";
      renderEtiquetado(preguntaActual, respuestaSesion);
    } else {
      dom.quizEtiquetado.hidden = true;
      dom.quizOpciones.hidden = false;

      // Opciones interactivas (MC / VoF)
      const opciones = obtenerOpcionesPregunta(preguntaActual);
      dom.quizOpciones.innerHTML = "";
      dom.quizOpciones.classList.toggle("is-vof", esVoF);

      opciones.forEach((op, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "quiz-opcion-btn";

        const keySpan = document.createElement("span");
        keySpan.className = "quiz-opcion-key";
        keySpan.textContent = op.clave;

        const textSpan = document.createElement("span");
        textSpan.className = "quiz-opcion-text";
        textSpan.textContent = op.texto;

        btn.appendChild(keySpan);
        btn.appendChild(textSpan);

        if (respuestaSesion) {
          btn.disabled = true;
          if (op.esCorrecta) {
            btn.classList.add("is-correct");
          } else if (idx === respuestaSesion.elegidaIdx) {
            btn.classList.add("is-wrong");
          } else {
            btn.classList.add("is-dimmed");
          }
        } else {
          btn.addEventListener("click", () => responderPregunta(idx));
        }

        dom.quizOpciones.appendChild(btn);
      });
    }

    // Feedback con explicación
    if (respuestaSesion) {
      dom.quizFeedback.hidden = false;
      dom.quizFeedback.classList.toggle("is-correct", respuestaSesion.esCorrecta);
      dom.quizFeedback.classList.toggle("is-wrong", !respuestaSesion.esCorrecta);
      if (respuestaSesion.tipo === "etiquetado") {
        dom.quizFeedbackTitulo.textContent = respuestaSesion.esCorrecta
          ? `✓ ¡Excelente! Acertaste las ${respuestaSesion.total} partes`
          : `Acertaste ${respuestaSesion.aciertos} de ${respuestaSesion.total} partes`;
      } else {
        dom.quizFeedbackTitulo.textContent = respuestaSesion.esCorrecta
          ? "✓ ¡Respuesta correcta!"
          : "✕ Respuesta incorrecta";
      }
      dom.quizFeedbackTexto.textContent =
        preguntaActual.explicacion || preguntaActual.respuesta || "";
      dom.btnReintentar.hidden = false;
    } else {
      dom.quizFeedback.hidden = true;
      dom.quizFeedback.classList.remove("is-correct", "is-wrong");
      dom.btnReintentar.hidden = true;
    }

    dom.btnAnterior.disabled = total <= 1;
    dom.btnSiguiente.disabled = total <= 1;

    renderIndicadores(sub, mazo, indice);
  }

  function renderIndicadores(sub, mazo, indiceActivo) {
    dom.indicadores.innerHTML = "";
    mazo.forEach((card, idx) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "indicador-btn";
      const resp = state.respuestasSesion.get(card.id);
      if (idx === indiceActivo) dot.classList.add("is-current");
      if (state.dominadas.has(card.id)) {
        dot.classList.add("is-mastered");
      } else if (resp && !resp.esCorrecta) {
        dot.classList.add("is-wrong");
      }
      dot.setAttribute("aria-label", `Ir a la pregunta ${idx + 1}`);
      dot.textContent = String(idx + 1);
      dot.addEventListener("click", () => {
        state.indiceTarjeta.set(sub.id, idx);
        renderPractica(sub);
      });
      dom.indicadores.appendChild(dot);
    });
  }

  function responderPregunta(indiceOpcion) {
    const cat = obtenerCategoriaActiva();
    const sub = obtenerSubcategoriaActiva();
    if (!cat || !sub) return;

    const mazo = state.mazos.get(sub.id) || [];
    const indice = state.indiceTarjeta.get(sub.id) || 0;
    const pregunta = mazo[indice];
    if (!pregunta || state.respuestasSesion.has(pregunta.id)) return;

    const opciones = obtenerOpcionesPregunta(pregunta);
    const elegida = opciones[indiceOpcion];
    if (!elegida) return;

    const esCorrecta = Boolean(elegida.esCorrecta);
    state.respuestasSesion.set(pregunta.id, { elegidaIdx: indiceOpcion, esCorrecta });

    if (esCorrecta) {
      state.dominadas.add(pregunta.id);
    } else {
      state.dominadas.delete(pregunta.id);
    }

    if (window.HorizonteAuth && window.HorizonteAuth.isAuthenticated()) {
      window.HorizonteAuth.setCardMastered({
        cardId: pregunta.id,
        categoryId: cat.id,
        subcategoryId: sub.id,
        mastered: esCorrecta,
        allMasteredSet: state.dominadas
      });
    } else {
      guardarProgreso();
    }

    renderPractica(sub);
    renderBarraSubcategorias(cat, sub);
    renderTarjetasCategorias();
    actualizarResumenGlobal();
  }

  function reintentarPreguntaActiva() {
    const sub = obtenerSubcategoriaActiva();
    if (!sub) return;
    const mazo = state.mazos.get(sub.id) || [];
    const indice = state.indiceTarjeta.get(sub.id) || 0;
    const pregunta = mazo[indice];
    if (!pregunta) return;

    state.respuestasSesion.delete(pregunta.id);
    state.opcionesOrdenadas.delete(pregunta.id);
    renderPractica(sub);
  }

  function cambiarModo(nuevoModo) {
    if (nuevoModo !== "apunte" && nuevoModo !== "practica") return;
    state.modoActivo = nuevoModo;

    const esApunte = nuevoModo === "apunte";
    dom.tabApunte.classList.toggle("is-active", esApunte);
    dom.tabApunte.setAttribute("aria-selected", String(esApunte));
    dom.tabPractica.classList.toggle("is-active", !esApunte);
    dom.tabPractica.setAttribute("aria-selected", String(!esApunte));

    dom.vistaApunte.hidden = !esApunte;
    dom.vistaPractica.hidden = esApunte;

    const sub = obtenerSubcategoriaActiva();
    if (!esApunte && sub) {
      renderPractica(sub);
    }
  }

  function mostrarHome(actualizarHash = true) {
    state.vistaActual = "home";
    dom.vistaHome.hidden = false;
    dom.estudioPanel.hidden = true;
    if (dom.planificadorPanel) {
      dom.planificadorPanel.hidden = true;
    }
    if (dom.navCategoriasWrapper) {
      dom.navCategoriasWrapper.hidden = true;
    }
    if (dom.subnavBarWrapper) {
      dom.subnavBarWrapper.hidden = true;
    }

    renderTarjetasCategorias();
    actualizarResumenGlobal();

    if (actualizarHash && window.location.hash !== "#inicio" && window.location.hash !== "") {
      window.location.hash = "#inicio";
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function mostrarPlanificador(actualizarHash = true) {
    state.vistaActual = "planificador";
    dom.vistaHome.hidden = true;
    dom.estudioPanel.hidden = true;
    if (dom.planificadorPanel) {
      dom.planificadorPanel.hidden = false;
    }
    if (dom.navCategoriasWrapper) {
      dom.navCategoriasWrapper.hidden = false;
    }
    if (dom.subnavBarWrapper) {
      dom.subnavBarWrapper.hidden = true;
    }

    renderNavegacion();

    if (actualizarHash && window.location.hash !== "#planificador") {
      window.location.hash = "#planificador";
    }
    window.scrollTo({ top: 0, behavior: "auto" });

    if (window.HorizontePlanificador && typeof window.HorizontePlanificador.abrir === "function") {
      window.HorizontePlanificador.abrir();
    }
  }

  function seleccionarCategoria(catId, actualizarHash = true) {
    const cat = state.categorias.find((c) => c.id === catId);
    if (!cat || !cat.subcategorias.length) return;

    state.vistaActual = "estudio";
    state.categoriaActivaId = cat.id;
    const subIdGuardada = state.subcategoriaActivaPorCat.get(cat.id);
    const subObjetivo = cat.subcategorias.find((s) => s.id === subIdGuardada) || cat.subcategorias[0];
    state.subcategoriaActivaPorCat.set(cat.id, subObjetivo.id);

    dom.vistaHome.hidden = true;
    dom.estudioPanel.hidden = false;
    if (dom.planificadorPanel) {
      dom.planificadorPanel.hidden = true;
    }
    if (dom.navCategoriasWrapper) {
      dom.navCategoriasWrapper.hidden = false;
    }
    if (dom.subnavBarWrapper) {
      dom.subnavBarWrapper.hidden = false;
    }

    renderNavegacion();
    renderBarraSubcategorias(cat, subObjetivo);
    renderApunte(cat, subObjetivo);
    renderPractica(subObjetivo);

    const hashObjetivo = `#categoria/${cat.id}`;
    if (actualizarHash && window.location.hash !== hashObjetivo) {
      window.location.hash = hashObjetivo;
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function aplicarRutaDesdeHash() {
    if (!state.datosCargados) return;
    const hash = window.location.hash || "";
    if (hash === "#planificador") {
      mostrarPlanificador(false);
      return;
    }
    const match = hash.match(/^#categoria\/([^/]+)$/);
    if (match) {
      const catId = decodeURIComponent(match[1]);
      const existe = state.categorias.some((c) => c.id === catId);
      if (existe) {
        seleccionarCategoria(catId, false);
        return;
      }
    }
    mostrarHome(false);
  }

  function seleccionarSubcategoria(catId, subId) {
    const cat = state.categorias.find((c) => c.id === catId);
    if (!cat) return;
    const sub = cat.subcategorias.find((s) => s.id === subId);
    if (!sub) return;

    state.categoriaActivaId = cat.id;
    state.subcategoriaActivaPorCat.set(cat.id, sub.id);

    renderBarraSubcategorias(cat, sub);
    renderApunte(cat, sub);
    renderPractica(sub);
  }

  function navegarSubcategoriaVecina(delta) {
    const cat = obtenerCategoriaActiva();
    const sub = obtenerSubcategoriaActiva();
    if (!cat || !sub) return;
    const idx = cat.subcategorias.findIndex((s) => s.id === sub.id);
    const siguiente = cat.subcategorias[idx + delta];
    if (!siguiente) return;

    seleccionarSubcategoria(cat.id, siguiente.id);
    dom.workspace.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function cambiarTarjeta(delta) {
    const sub = obtenerSubcategoriaActiva();
    if (!sub) return;
    const mazo = state.mazos.get(sub.id) || [];
    if (mazo.length <= 1) return;

    const actual = state.indiceTarjeta.get(sub.id) || 0;
    const siguiente = (actual + delta + mazo.length) % mazo.length;
    state.indiceTarjeta.set(sub.id, siguiente);
    renderPractica(sub);
  }

  function mezclarMazoActivo() {
    const sub = obtenerSubcategoriaActiva();
    if (!sub) return;
    const copia = mezclarArray(state.mazos.get(sub.id) || obtenerFlashcardsFiltradas(sub));
    copia.forEach((c) => state.opcionesOrdenadas.delete(c.id));
    state.mazos.set(sub.id, copia);
    state.indiceTarjeta.set(sub.id, 0);
    renderPractica(sub);
  }

  function reiniciarSubcategoriaActiva() {
    const cat = obtenerCategoriaActiva();
    const sub = obtenerSubcategoriaActiva();
    if (!cat || !sub) return;

    sub.flashcards.forEach((c) => {
      state.dominadas.delete(c.id);
      state.respuestasSesion.delete(c.id);
      state.opcionesOrdenadas.delete(c.id);
    });

    if (window.HorizonteAuth && window.HorizonteAuth.isAuthenticated()) {
      const cardsMeta = sub.flashcards.map((c) => ({
        cardId: c.id,
        categoryId: cat.id,
        subcategoryId: sub.id
      }));
      window.HorizonteAuth.resetSubcategoryProgress(cardsMeta, state.dominadas);
    } else {
      guardarProgreso();
    }

    state.mazos.set(sub.id, [...obtenerFlashcardsFiltradas(sub)]);
    state.indiceTarjeta.set(sub.id, 0);

    renderBarraSubcategorias(cat, sub);
    renderTarjetasCategorias();
    actualizarResumenGlobal();
    renderPractica(sub);
  }

  function registrarEventos() {
    if (dom.logoInicio) {
      dom.logoInicio.addEventListener("click", (event) => {
        event.preventDefault();
        mostrarHome(true);
      });
    }

    if (dom.btnVolverInicio) {
      dom.btnVolverInicio.addEventListener("click", () => {
        mostrarHome(true);
      });
    }

    if (Array.isArray(dom.filtroNivelBtns)) {
      dom.filtroNivelBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          aplicarFiltroNivel(btn.dataset.nivelFiltro || "todos", true);
        });
      });
    }

    window.addEventListener("hashchange", () => {
      if (window.HorizonteAuth && !window.HorizonteAuth.isAuthenticated()) return;
      aplicarRutaDesdeHash();
    });

    dom.tabApunte.addEventListener("click", () => cambiarModo("apunte"));
    dom.tabPractica.addEventListener("click", () => cambiarModo("practica"));

    dom.btnSubAnterior.addEventListener("click", () => navegarSubcategoriaVecina(-1));
    dom.btnSubSiguiente.addEventListener("click", () => navegarSubcategoriaVecina(1));

    dom.btnIrPractica.addEventListener("click", () => {
      cambiarModo("practica");
      dom.workspace.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    dom.btnAnterior.addEventListener("click", () => cambiarTarjeta(-1));
    dom.btnSiguiente.addEventListener("click", () => cambiarTarjeta(1));
    dom.btnReintentar.addEventListener("click", reintentarPreguntaActiva);
    dom.btnMezclar.addEventListener("click", mezclarMazoActivo);
    dom.btnReiniciar.addEventListener("click", reiniciarSubcategoriaActiva);

    if (dom.btnComprobarEtiquetado) {
      dom.btnComprobarEtiquetado.addEventListener("click", comprobarEtiquetado);
    }

    if (dom.btnTogglePista) {
      dom.btnTogglePista.addEventListener("click", () => {
        const sub = obtenerSubcategoriaActiva();
        if (!sub) return;
        const mazo = state.mazos.get(sub.id) || [];
        const pregunta = mazo[state.indiceTarjeta.get(sub.id) || 0];
        if (!pregunta) return;
        if (state.pistasAbiertas.has(pregunta.id)) {
          state.pistasAbiertas.delete(pregunta.id);
        } else {
          state.pistasAbiertas.add(pregunta.id);
        }
        const abierta = state.pistasAbiertas.has(pregunta.id);
        dom.etiquetadoBanco.hidden = !abierta;
        dom.btnTogglePista.textContent = abierta
          ? "Ocultar banco de palabras"
          : "Ver banco de palabras (pista)";
      });
    }

    if (dom.cerrarAviso) {
      dom.cerrarAviso.addEventListener("click", () => {
        dom.avisoLocal.hidden = true;
      });
    }

    document.addEventListener("keydown", (event) => {
      if (
        window.HorizonteAuth &&
        (!window.HorizonteAuth.isAuthenticated() || window.HorizonteAuth.isModalOpen())
      ) {
        return;
      }
      if (state.vistaActual !== "estudio" || state.modoActivo !== "practica") return;
      const tag = event.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (event.key === "ArrowRight") {
        event.preventDefault();
        cambiarTarjeta(1);
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        cambiarTarjeta(-1);
        return;
      }

      const sub = obtenerSubcategoriaActiva();
      if (!sub) return;
      const mazo = state.mazos.get(sub.id) || [];
      const pregunta = mazo[state.indiceTarjeta.get(sub.id) || 0];
      if (!pregunta || pregunta.tipo === "etiquetado" || state.respuestasSesion.has(pregunta.id)) return;

      const tecla = event.key.toLowerCase();
      if (pregunta.tipo === "vof") {
        if (tecla === "v" || tecla === "1") {
          event.preventDefault();
          responderPregunta(0);
        } else if (tecla === "f" || tecla === "2") {
          event.preventDefault();
          responderPregunta(1);
        }
      } else {
        const mapaMc = { "1": 0, "2": 1, "3": 2, "4": 3, a: 0, b: 1, c: 2, d: 3 };
        if (Object.prototype.hasOwnProperty.call(mapaMc, tecla)) {
          event.preventDefault();
          responderPregunta(mapaMc[tecla]);
        }
      }
    });
  }

  async function iniciar() {
    if (!state.eventosRegistrados) {
      registrarEventos();
      state.eventosRegistrados = true;
    }

    try {
      if (!state.datosCargados) {
        const { data } = await cargarDatos();
        const categorias = normalizarCategorias(data);
        if (categorias.length === 0) {
          throw new Error("El archivo datos.json no contiene categorías ni temas válidos.");
        }

        state.categorias = categorias;
        state.cardMetaById.clear();
        state.categorias.forEach((cat) => {
          if (cat.subcategorias.length > 0) {
            state.subcategoriaActivaPorCat.set(cat.id, cat.subcategorias[0].id);
          }
          cat.subcategorias.forEach((sub) => {
            state.mazos.set(sub.id, [...sub.flashcards]);
            state.indiceTarjeta.set(sub.id, 0);
            sub.flashcards.forEach((card) => {
              state.cardMetaById.set(card.id, {
                categoryId: cat.id,
                subcategoryId: sub.id
              });
            });
          });
        });

        state.datosCargados = true;
      }

      state.respuestasSesion.clear();
      state.opcionesOrdenadas.clear();

      if (window.HorizonteAuth && window.HorizonteAuth.isAuthenticated()) {
        state.dominadas = await window.HorizonteAuth.loadProgress(state.cardMetaById);
        const curso = window.HorizonteAuth.getCourse();
        aplicarFiltroNivel(curso === "timonel" ? "timonel" : "todos", false);
      } else {
        state.dominadas.clear();
        cargarProgresoGuardado();
        aplicarFiltroNivel("todos", false);
      }

      if (dom.estadoCargaWrapper) {
        dom.estadoCargaWrapper.hidden = true;
      }

      actualizarResumenGlobal();
      cambiarModo("apunte");
      aplicarRutaDesdeHash();
    } catch (error) {
      if (dom.estadoCargaWrapper) {
        dom.estadoCargaWrapper.hidden = false;
      }
      dom.estadoCarga.classList.add("es-error");
      dom.estadoCarga.textContent = `Error al cargar el contenido: ${error.message}`;
    }
  }

  if (window.HorizonteAuth) {
    window.HorizonteAuth.onAuthReady(() => {
      iniciar();
    });
    if (typeof window.HorizonteAuth.onCourseChange === "function") {
      window.HorizonteAuth.onCourseChange((curso) => {
        aplicarFiltroNivel(curso === "timonel" ? "timonel" : "todos", true);
      });
    }
    window.HorizonteAuth.onSignOut(() => {
      state.dominadas.clear();
      state.respuestasSesion.clear();
      state.opcionesOrdenadas.clear();
      state.vistaActual = "home";
      state.categoriaActivaId = null;
      if (state.datosCargados) {
        mostrarHome(false);
      }
    });
  } else {
    iniciar();
  }
})();
