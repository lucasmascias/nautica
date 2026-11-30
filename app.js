(() => {
  "use strict";

  const STORAGE_KEY = "horizonte_nautico_v2_dominadas";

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
    categoriaActivaId: null,
    subcategoriaActivaPorCat: new Map(), // catId -> subId
    modoActivo: "apunte", // "apunte" | "practica"
    mazos: new Map(), // subId -> array de flashcards
    indiceTarjeta: new Map(), // subId -> índice actual
    cardMetaById: new Map(), // cardId -> { categoryId, subcategoryId }
    tarjetaVolteada: false,
    dominadas: new Set(),
    timerRespuesta: null,
    eventosRegistrados: false,
    datosCargados: false
  };

  // Referencias al DOM
  const dom = {
    navCategorias: document.getElementById("nav-categorias"),
    progresoGlobalTexto: document.getElementById("progreso-global-texto"),
    resumenCatalogo: document.getElementById("resumen-catalogo"),
    categoriasGrid: document.getElementById("categorias-grid"),
    avisoLocal: document.getElementById("aviso-local"),
    cerrarAviso: document.getElementById("cerrar-aviso"),
    estadoCarga: document.getElementById("estado-carga"),
    workspace: document.getElementById("workspace-estudio"),
    categoriaActivaIcono: document.getElementById("categoria-activa-icono"),
    categoriaActivaTitulo: document.getElementById("categoria-activa-titulo"),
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
    flashcardContador: document.getElementById("flashcard-contador"),
    flashcardDominadas: document.getElementById("flashcard-dominadas"),
    progresoFill: document.getElementById("progreso-fill"),
    flashcard: document.getElementById("flashcard"),
    flashcardPregunta: document.getElementById("flashcard-pregunta"),
    flashcardRespuesta: document.getElementById("flashcard-respuesta"),
    btnAnterior: document.getElementById("btn-anterior"),
    btnSiguiente: document.getElementById("btn-siguiente"),
    btnVoltear: document.getElementById("btn-voltear"),
    btnDominada: document.getElementById("btn-dominada"),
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
    try {
      const response = await fetch("datos.json?v=2", { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`No se pudo cargar datos.json (HTTP ${response.status})`);
      }
      const data = await response.json();
      return { data, desdeRespaldo: false };
    } catch (error) {
      if (window.location.protocol === "file:" && DATOS_RESPALDO_LOCAL) {
        return { data: DATOS_RESPALDO_LOCAL, desdeRespaldo: true };
      }
      throw error;
    }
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

        // Compatibilidad con estructura plana anterior (data.temas)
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

  function contarDominadasSubcategoria(sub) {
    return sub.flashcards.reduce(
      (acc, card) => acc + (state.dominadas.has(card.id) ? 1 : 0),
      0
    );
  }

  function contarEstadisticasCategoria(cat) {
    let total = 0;
    let dominadas = 0;
    cat.subcategorias.forEach((sub) => {
      total += sub.flashcards.length;
      dominadas += contarDominadasSubcategoria(sub);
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
    dom.resumenCatalogo.textContent = `${g.categorias} categorías · ${g.subcategorias} temas · ${g.totalCards} flashcards`;
  }

  function renderNavegacion() {
    dom.navCategorias.innerHTML = "";
    state.categorias.forEach((cat) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "nav-cat-btn";
      btn.textContent = cat.titulo;
      if (cat.id === state.categoriaActivaId) {
        btn.classList.add("is-active");
        btn.setAttribute("aria-current", "true");
      }
      btn.addEventListener("click", () => seleccionarCategoria(cat.id, true));
      li.appendChild(btn);
      dom.navCategorias.appendChild(li);
    });
  }

  function renderTarjetasCategorias() {
    dom.categoriasGrid.innerHTML = "";
    state.categorias.forEach((cat) => {
      const esActiva = cat.id === state.categoriaActivaId;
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
  }

  function renderBarraSubcategorias(cat, subActiva) {
    const { dominadas, total } = contarEstadisticasCategoria(cat);
    dom.categoriaActivaIcono.innerHTML = ICONOS[cat.icono] || ICONOS.compass;
    dom.categoriaActivaTitulo.textContent = cat.titulo;
    dom.categoriaActivaProgreso.textContent = `${dominadas} / ${total} tarjetas dominadas`;

    dom.subcategoriasBar.innerHTML = "";
    cat.subcategorias.forEach((sub) => {
      const subDom = contarDominadasSubcategoria(sub);
      const subTot = sub.flashcards.length;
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

  function renderApunte(cat, sub) {
    const idxActual = cat.subcategorias.findIndex((s) => s.id === sub.id);
    dom.subcategoriaBreadcrumb.textContent = `${cat.titulo} · Tema ${idxActual + 1} de ${cat.subcategorias.length}`;
    dom.subcategoriaTitulo.textContent = sub.titulo;
    dom.subcategoriaResumen.textContent = sub.resumen || "";

    dom.apunteIntro.textContent = sub.teoria.introduccion;

    // Secciones de teoría
    dom.apunteSecciones.innerHTML = "";
    sub.teoria.secciones.forEach((seccion, idx) => {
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

      const ul = document.createElement("ul");
      ul.className = "apunte-lista";
      seccion.puntos.forEach((punto) => {
        const li = document.createElement("li");
        li.textContent = punto;
        ul.appendChild(li);
      });

      article.appendChild(heading);
      article.appendChild(ul);
      dom.apunteSecciones.appendChild(article);
    });

    // Cuadro resaltado de fórmulas (opcional por subcategoría)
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

    // Cuadro resaltado de reglas mnemotécnicas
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

  function actualizarEstadoVolteo(volteada) {
    state.tarjetaVolteada = volteada;
    dom.flashcard.classList.toggle("is-flipped", volteada);
    dom.flashcard.setAttribute("aria-pressed", String(volteada));
    dom.btnVoltear.textContent = volteada ? "Ver pregunta" : "Dar vuelta";
  }

  function renderPractica(sub, animarCambio = false) {
    const mazo = state.mazos.get(sub.id) || [];
    const total = mazo.length;
    if (total === 0) return;

    const indice = state.indiceTarjeta.get(sub.id) || 0;
    const tarjetaActual = mazo[indice];
    const dominadasCount = contarDominadasSubcategoria(sub);
    const esDominada = state.dominadas.has(tarjetaActual.id);

    dom.flashcardContador.textContent = `Tarjeta ${indice + 1} de ${total}`;
    dom.flashcardDominadas.textContent = `Dominadas: ${dominadasCount} / ${total}`;
    dom.progresoFill.style.width = `${Math.round((dominadasCount / total) * 100)}%`;

    if (state.timerRespuesta) {
      window.clearTimeout(state.timerRespuesta);
      state.timerRespuesta = null;
    }

    const estabaVolteada = state.tarjetaVolteada;
    if (animarCambio && estabaVolteada) {
      actualizarEstadoVolteo(false);
      dom.flashcardPregunta.textContent = tarjetaActual.pregunta;
      state.timerRespuesta = window.setTimeout(() => {
        dom.flashcardRespuesta.textContent = tarjetaActual.respuesta;
        state.timerRespuesta = null;
      }, 220);
    } else {
      actualizarEstadoVolteo(false);
      dom.flashcardPregunta.textContent = tarjetaActual.pregunta;
      dom.flashcardRespuesta.textContent = tarjetaActual.respuesta;
    }

    dom.btnDominada.textContent = esDominada ? "✓ Sabida (quitar)" : "Marcar como sabida";
    dom.btnDominada.classList.toggle("is-marked", esDominada);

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
      if (idx === indiceActivo) dot.classList.add("is-current");
      if (state.dominadas.has(card.id)) dot.classList.add("is-mastered");
      dot.setAttribute("aria-label", `Ir a la tarjeta ${idx + 1}`);
      dot.textContent = String(idx + 1);
      dot.addEventListener("click", () => {
        state.indiceTarjeta.set(sub.id, idx);
        renderPractica(sub, true);
      });
      dom.indicadores.appendChild(dot);
    });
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
      renderPractica(sub, false);
    }
  }

  function seleccionarCategoria(catId, hacerScroll = false) {
    const cat = state.categorias.find((c) => c.id === catId);
    if (!cat || !cat.subcategorias.length) return;

    state.categoriaActivaId = cat.id;
    const subIdGuardada = state.subcategoriaActivaPorCat.get(cat.id);
    const subObjetivo = cat.subcategorias.find((s) => s.id === subIdGuardada) || cat.subcategorias[0];
    state.subcategoriaActivaPorCat.set(cat.id, subObjetivo.id);

    renderNavegacion();
    renderTarjetasCategorias();
    renderBarraSubcategorias(cat, subObjetivo);
    renderApunte(cat, subObjetivo);
    renderPractica(subObjetivo, false);

    if (hacerScroll) {
      const panel = document.getElementById("estudio-panel");
      if (panel) {
        panel.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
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
    renderPractica(sub, false);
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
    renderPractica(sub, true);
  }

  function alternarDominada() {
    const cat = obtenerCategoriaActiva();
    const sub = obtenerSubcategoriaActiva();
    if (!cat || !sub) return;

    const mazo = state.mazos.get(sub.id) || [];
    const indice = state.indiceTarjeta.get(sub.id) || 0;
    const tarjeta = mazo[indice];
    if (!tarjeta) return;

    if (state.dominadas.has(tarjeta.id)) {
      state.dominadas.delete(tarjeta.id);
    } else {
      state.dominadas.add(tarjeta.id);
    }

    const esDominada = state.dominadas.has(tarjeta.id);

    if (window.HorizonteAuth && window.HorizonteAuth.isAuthenticated()) {
      window.HorizonteAuth.setCardMastered({
        cardId: tarjeta.id,
        categoryId: cat.id,
        subcategoryId: sub.id,
        mastered: esDominada,
        allMasteredSet: state.dominadas
      });
    } else {
      guardarProgreso();
    }

    const dominadasCount = contarDominadasSubcategoria(sub);
    const total = mazo.length;
    dom.flashcardDominadas.textContent = `Dominadas: ${dominadasCount} / ${total}`;
    dom.progresoFill.style.width = `${Math.round((dominadasCount / total) * 100)}%`;

    dom.btnDominada.textContent = esDominada ? "✓ Sabida (quitar)" : "Marcar como sabida";
    dom.btnDominada.classList.toggle("is-marked", esDominada);

    renderIndicadores(sub, mazo, indice);
    renderBarraSubcategorias(cat, sub);
    renderTarjetasCategorias();
    actualizarResumenGlobal();
  }

  function mezclarMazoActivo() {
    const sub = obtenerSubcategoriaActiva();
    if (!sub) return;
    const copia = [...(state.mazos.get(sub.id) || sub.flashcards)];
    for (let i = copia.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copia[i], copia[j]] = [copia[j], copia[i]];
    }
    state.mazos.set(sub.id, copia);
    state.indiceTarjeta.set(sub.id, 0);
    renderPractica(sub, true);
  }

  function reiniciarSubcategoriaActiva() {
    const cat = obtenerCategoriaActiva();
    const sub = obtenerSubcategoriaActiva();
    if (!cat || !sub) return;

    sub.flashcards.forEach((c) => state.dominadas.delete(c.id));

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

    state.mazos.set(sub.id, [...sub.flashcards]);
    state.indiceTarjeta.set(sub.id, 0);

    renderBarraSubcategorias(cat, sub);
    renderTarjetasCategorias();
    actualizarResumenGlobal();
    renderPractica(sub, true);
  }

  function registrarEventos() {
    dom.tabApunte.addEventListener("click", () => cambiarModo("apunte"));
    dom.tabPractica.addEventListener("click", () => cambiarModo("practica"));

    dom.btnSubAnterior.addEventListener("click", () => navegarSubcategoriaVecina(-1));
    dom.btnSubSiguiente.addEventListener("click", () => navegarSubcategoriaVecina(1));

    dom.btnIrPractica.addEventListener("click", () => {
      cambiarModo("practica");
      dom.workspace.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    dom.flashcard.addEventListener("click", () => {
      actualizarEstadoVolteo(!state.tarjetaVolteada);
    });

    dom.flashcard.addEventListener("keydown", (event) => {
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        actualizarEstadoVolteo(!state.tarjetaVolteada);
      }
    });

    dom.btnVoltear.addEventListener("click", () => {
      actualizarEstadoVolteo(!state.tarjetaVolteada);
    });

    dom.btnAnterior.addEventListener("click", () => cambiarTarjeta(-1));
    dom.btnSiguiente.addEventListener("click", () => cambiarTarjeta(1));
    dom.btnDominada.addEventListener("click", alternarDominada);
    dom.btnMezclar.addEventListener("click", mezclarMazoActivo);
    dom.btnReiniciar.addEventListener("click", reiniciarSubcategoriaActiva);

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
      if (state.modoActivo !== "practica") return;
      const tag = event.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (event.key === "ArrowRight") {
        event.preventDefault();
        cambiarTarjeta(1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        cambiarTarjeta(-1);
      } else if (event.key === " " && event.target !== dom.flashcard && tag !== "BUTTON") {
        event.preventDefault();
        actualizarEstadoVolteo(!state.tarjetaVolteada);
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
        const { data, desdeRespaldo } = await cargarDatos();
        const categorias = normalizarCategorias(data);
        if (categorias.length === 0) {
          throw new Error("El archivo datos.json no contiene categorías ni temas válidos.");
        }

        if (desdeRespaldo && dom.avisoLocal) {
          dom.avisoLocal.hidden = false;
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

      if (window.HorizonteAuth && window.HorizonteAuth.isAuthenticated()) {
        state.dominadas = await window.HorizonteAuth.loadProgress(state.cardMetaById);
      } else {
        state.dominadas.clear();
        cargarProgresoGuardado();
      }

      dom.estadoCarga.hidden = true;
      dom.workspace.hidden = false;

      actualizarResumenGlobal();
      const catInicial = state.categoriaActivaId || state.categorias[0].id;
      seleccionarCategoria(catInicial, false);
      cambiarModo(state.modoActivo || "apunte");
    } catch (error) {
      dom.estadoCarga.classList.add("es-error");
      dom.estadoCarga.textContent = `Error al cargar el contenido: ${error.message}`;
    }
  }

  // Respaldo sincronizado automáticamente desde datos.json para uso directo con file://
  const DATOS_RESPALDO_LOCAL = {"tituloApp":"Horizonte Náutico — Guía Oficial Timonel y Patrón","categorias":[{"id":"navegacion","titulo":"Navegación","descripcion":"RIPA, luces, señales acústicas, balizamiento IALA-B, código de banderas, fondeo, nomenclatura naval y propulsión.","icono":"compass","subcategorias":[{"id":"ripa-derechos-paso","titulo":"RIPA y Derechos de Paso","resumen":"Reglas de rumbo y gobierno, prevención de abordajes y jerarquía de prioridades entre buques.","teoria":{"introduccion":"El Reglamento Internacional para Prevenir los Abordajes (RIPA / COLREGs) rige en alta mar y en todas las aguas navegables conectadas con ella. Su objetivo es establecer reglas inequívocas para evitar colisiones mediante vigilancia eficaz y maniobras tempranas.","secciones":[{"titulo":"Principios generales y riesgo de abordaje (Reglas 5 a 8)","puntos":["Vigilancia eficaz (Regla 5): mantener en todo momento vigilancia visual y auditiva permanente, además de todos los medios disponibles (radar, VHF, AIS).","Velocidad de seguridad (Regla 6): regular la velocidad según visibilidad, densidad de tráfico, maniobrabilidad, estado del mar y calado disponible.","Riesgo de abordaje (Regla 7): existe peligro de colisión cuando la marcación de un buque que se aproxima NO varía en forma apreciable (marcación constante y distancia decreciente).","Maniobra evasiva (Regla 8): debe ser franca, amplia, hecha con suficiente antelación y fácilmente perceptible por el otro buque (evitar sucesión de pequeños cambios)."]},{"titulo":"Situaciones entre buques de propulsión mecánica y a vela","puntos":["Buque que alcanza (Regla 13): todo buque que se aproxima a otro desde más de 22,5° a popa del través (sector de luz de alcance) debe mantenerse apartado, sea a vela o a motor.","Vuelta encontrada (Regla 14): dos buques mecánicos de proa o casi de proa deben caer ambos a ESTRIBOR para pasarse babor con babor.","Situación de cruce (Regla 15): entre mecánicos, cede el paso quien tiene al otro por su banda de ESTRIBOR (le ve el costado de babor / luz roja), evitando cruzarle por la proa.","Veleros entre sí (Regla 12): con amuras distintas, cede el que recibe el viento por babor; con la misma amura, cede el de barlovento al de sotavento."]},{"titulo":"Jerarquía de responsabilidades (Regla 18)","puntos":["1° Sin Gobierno (NUC) y 2° Capacidad de Maniobra Restringida (RAM).","3° Restringido por su Calado (CBD): los demás buques no deben estorbar su tránsito seguro.","4° Dedicado a la Pesca (en faena activa con redes o aparejos que restrinjan su maniobra).","5° Buque de Vela (exclusivamente a vela; si enciende el motor es buque mecánico aunque tenga velas izadas).","6° Propulsión Mecánica y 7° Hidroavión / Nave de vuelo rasante."]}],"formulas":[{"titulo":"Sector de Buque que Alcanza","expresion":"Más de 22,5° a popa del través (arco de 135°)","explicacion":"Coincide con el sector donde de noche solo verías la luz blanca de alcance del otro buque. Ante la duda, siempre se debe asumir que uno está alcanzando."}],"mnemotecnias":[{"regla":"Si Caminas Rápido Puedes Ver Mucho Horizonte","significado":"Jerarquía RIPA: Sin gobierno · Capacidad restringida · Restringido por calado · Pesca · Vela · Mecánica · Hidroavión."},{"regla":"Marcación constante = Colisión inminente","significado":"Si el ángulo visual hacia otro barco no cambia mientras se acerca, están en rumbo de abordaje."},{"regla":"Rojo a estribor, cedés el paso (como un semáforo)","significado":"En un cruce nocturno, si ves la luz roja de otro buque por tu estribor, debés maniobrar para apartarte."}]},"flashcards":[{"id":"nav-ripa-1","pregunta":"Según la Regla 7 del RIPA, ¿cuál es el indicador más claro de que existe riesgo de abordaje con otro buque que se aproxima?","respuesta":"Que la marcación (demora de compás) del buque que se aproxima no varíe en forma apreciable mientras la distancia disminuye."},{"id":"nav-ripa-2","pregunta":"Un velero navega con velas izadas y el motor encendido en marcha avante. ¿Qué jerarquía tiene según el RIPA?","respuesta":"Se considera un buque de propulsión mecánica (no de vela) y debe exhibir de día una marca cónica con el vértice hacia abajo."},{"id":"nav-ripa-3","pregunta":"Un velero está alcanzando a una lancha a motor por su popa. ¿Quién tiene derecho de paso?","respuesta":"La lancha a motor. Según la Regla 13, todo buque que alcanza a otro debe mantenerse apartado hasta haberlo adelantado y quedado completamente franco, sin importar si navega a vela o a motor."},{"id":"nav-ripa-4","pregunta":"Dos veleros se cruzan con el viento por la misma banda (misma amura). ¿Cuál debe ceder el paso?","respuesta":"Debe ceder el paso el velero que se encuentra a barlovento (más cerca de donde proviene el viento), dejando libre al velero de sotavento."}]},{"id":"luces-marcas-diurnas","titulo":"Luces de Navegación y Marcas Diurnas","resumen":"Sectores lumínicos, combinaciones verticales nocturnas y su equivalencia en marcas negras diurnas.","teoria":{"introduccion":"Las luces se exhiben desde la puesta hasta la salida del sol (y de día con visibilidad reducida), mientras que las marcas negras se exhiben de día para indicar situaciones especiales de maniobra o fondeo.","secciones":[{"titulo":"Luces básicas y sectores horizontales","puntos":["Luz de Tope: blanca, 225° hacia proa. Obligatoria en buques mecánicos (≥50 m llevan dos topes: proa más baja y popa más alta).","Luces de Costado: Roja a babor y Verde a estribor, cada una cubre 112,5° desde proa hacia su banda.","Luz de Alcance (popa): blanca, 135° hacia popa.","Luz de Remolque: amarilla, 135° hacia popa, colocada en línea vertical por encima de la luz de alcance."]},{"titulo":"Combinaciones verticales y marcas diurnas equivalentes","puntos":["Sin Gobierno (NUC): 2 luces rojas verticales (noche) / 2 esferas negras verticales (día).","Capacidad de Maniobra Restringida (RAM): Roja – Blanca – Roja (noche) / Esfera – Rombo – Esfera (día).","Restringido por su Calado (CBD): 3 luces rojas verticales (noche) / 1 cilindro negro (día).","Pesca de arrastre: Verde sobre Blanca; Pesca no arrastre: Roja sobre Blanca / Día: dos conos negros unidos por sus vértices (reloj de arena).","Fondeado: 1 luz blanca todo horizonte (\u003c50 m) / 1 esfera negra en proa (día). Varado: 2 rojas verticales + luz de fondeo / 3 esferas negras (día).","Práctico en servicio: Blanca sobre Roja (todo horizonte)."]},{"titulo":"Remolques y embarcaciones menores","puntos":["Remolcador con longitud de remolque ≤200 m: 2 luces de tope blancas en vertical. Si la longitud supera los 200 m: 3 luces de tope blancas en vertical y 1 rombo negro de día tanto en remolcador como en remolcado.","Veleros en navegación: luces de costado y alcance (sin tope blanco); opcionalmente pueden exhibir roja sobre verde en el tope del palo.","Embarcaciones mecánicas \u003c12 m: pueden llevar una luz blanca todo horizonte (360°) en lugar de tope y alcance, más luces de costado."]}],"formulas":[{"titulo":"Suma de arcos de navegación","expresion":"112,5° (Babor) + 112,5° (Estribor) + 135° (Alcance) = 360°","explicacion":"La luz de tope (225°) cubre exactamente la suma de ambos sectores de luces de costado."}],"mnemotecnias":[{"regla":"Rojo sobre Blanco, barco pescando · Blanco sobre Rojo, práctico a bordo","significado":"Distingue rápidamente pesqueros (no arrastre) de embarcaciones de práctico."},{"regla":"Verde sobre Blanco, arrastrero pescando","significado":"La luz verde superior identifica pesca de arrastre."},{"regla":"Rojo sobre Verde, velero que se pierde","significado":"Combinación opcional en el tope del mástil exclusiva de embarcaciones a vela."},{"regla":"Bolas negras: 1 Fondeado · 2 Sin Gobierno · 3 Varado","significado":"Progresión directa de esferas negras diurnas según la gravedad de la inmovilidad."}]},"flashcards":[{"id":"nav-luces-1","pregunta":"¿Qué marca diurna debe exhibir un buque varado y qué luces muestra de noche?","respuesta":"De día exhibe 3 esferas negras en línea vertical. De noche exhibe 2 luces rojas todo horizonte en vertical más las luces reglamentarias de buque fondeado."},{"id":"nav-luces-2","pregunta":"Si ves un buque con 3 luces de tope blancas en vertical, luces de costado y un rombo negro de día (en remolcador y remolcado), ¿de qué se trata?","respuesta":"Un remolcador cuya longitud total de remolque (desde la popa del remolcador hasta el extremo posterior del remolcado) supera los 200 metros."},{"id":"nav-luces-3","pregunta":"¿Cuál es el arco de visibilidad de una luz de tope, una luz de costado y una luz de alcance?","respuesta":"Luz de tope: 225° hacia proa. Luz de costado (roja o verde): 112,5° cada una. Luz de alcance (blanca a popa): 135°."},{"id":"nav-luces-4","pregunta":"¿Qué indica la marca diurna compuesta por esfera – rombo – esfera en línea vertical?","respuesta":"Buque con Capacidad de Maniobra Restringida (RAM), equivalente de noche a las luces verticales Roja – Blanca – Roja."}]},{"id":"senales-acusticas-canales","titulo":"Señales Acústicas y Canales Angostos","resumen":"Pitadas de maniobra, señales de niebla (Regla 35) y navegación reglamentaria en canales angostos (Regla 9).","teoria":{"introduccion":"Las señales acústicas permiten comunicar maniobras a la vista, advertir peligros y mantener la seguridad en visibilidad reducida. En canales angostos y pasos estrechos, las reglas se vuelven aún más estrictas.","secciones":[{"titulo":"Señales de maniobra a la vista (Regla 34)","puntos":["Pitada corta ≈ 1 segundo; Pitada larga = 4 a 6 segundos.","1 corta: \u0027Caigo a estribor\u0027. 2 cortas: \u0027Caigo a babor\u0027. 3 cortas: \u0027Estoy dando atrás\u0027.","5 o más pitadas cortas y rápidas: duda sobre si el otro buque maniobra lo suficiente o advertencia de peligro de abordaje.","1 pitada larga al aproximarse a un recodo u obstrucción sin visibilidad (debe ser contestada con 1 larga por cualquier buque que la escuche del otro lado)."]},{"titulo":"Canales angostos (Regla 9) y señales de adelantamiento","puntos":["Mantenerse lo más cerca posible del límite exterior del canal que quede por el costado de ESTRIBOR.","Embarcaciones menores de 20 m, veleros y pesqueros NO deben estorbar el tránsito de buques que solo puedan navegar con seguridad dentro del canal.","Evitar fondear dentro de un canal angosto y cruzarlo si ello estorba a buques restringidos al canal.","Adelantamiento en canal (cuando requiere maniobra del alcanzado): 2 largas + 1 corta (\u0027Pretendo alcanzarlo por su estribor\u0027); 2 largas + 2 cortas (\u0027Pretendo alcanzarlo por su babor\u0027). Conformidad del alcanzado: 1 larga – 1 corta – 1 larga – 1 corta (letra C en Morse)."]},{"titulo":"Señales acústicas en visibilidad reducida (Regla 35)","puntos":["Mecánico con arrancada: 1 pitada larga cada ≤2 minutos.","Mecánico en navegación pero parado y sin arrancada: 2 pitadas largas (separadas por ~2 s) cada ≤2 minutos.","NUC, RAM, CBD, Vela, Pesca o Remolcador: 1 pitada larga + 2 cortas cada ≤2 minutos.","Buque remolcado (el último si hay varios): 1 pitada larga + 3 cortas inmediatamente después de la señal del remolcador.","Buque fondeado (\u003c100 m): repique rápido de campana durante ~5 segundos cada ≤1 minuto (opcional: 1 corta – 1 larga – 1 corta para advertir posición)."]}],"mnemotecnias":[{"regla":"1 Estribor · 2 Babor · 3 Atrás · 5 Duda/Peligro","significado":"Resumen instantáneo de pitadas cortas de maniobra a la vista."},{"regla":"Larga–Corta–Larga–Corta = \u0027C\u0027 de Conforme","significado":"En Morse, \u0027- . - .\u0027 es la letra C: el buque alcanzado confirma que podés pasarlo en un canal angosto."},{"regla":"1 Larga + 2 Cortas = \u0027Soy especial en niebla\u0027","significado":"Todos los buques con prioridad/limitación (vela, pesca, RAM, NUC, CBD, remolcador) usan la misma señal de niebla."}]},"flashcards":[{"id":"nav-acus-1","pregunta":"En un canal angosto, ¿qué señal acústica emitís si necesitás que el buque de adelante maniobre para dejarte pasarlo por su banda de babor?","respuesta":"Dos pitadas largas seguidas de dos pitadas cortas (— — · ·). Si está de acuerdo, responderá con 1 larga, 1 corta, 1 larga, 1 corta (— · — ·)."},{"id":"nav-acus-2","pregunta":"Navegando en niebla cerrada escuchás 1 pitada larga seguida de 2 cortas cada 2 minutos. ¿Qué tipo de buque puede ser?","respuesta":"Un buque Sin Gobierno (NUC), con Capacidad de Maniobra Restringida (RAM), Restringido por Calado (CBD), un velero, un pesquero o un buque remolcando."},{"id":"nav-acus-3","pregunta":"¿Por qué margen del canal angosto debe navegar una embarcación según la Regla 9 del RIPA?","respuesta":"Lo más cerca posible del límite exterior del canal que quede por su costado de estribor, siempre que pueda hacerlo sin peligro."},{"id":"nav-acus-4","pregunta":"¿Qué diferencia hay en las señales de niebla entre un buque mecánico con arrancada y uno parado sin arrancada?","respuesta":"Con arrancada emite 1 pitada larga cada ≤2 minutos; parado y sin arrancada emite 2 pitadas largas consecutivas cada ≤2 minutos."}]},{"id":"balizamiento-iala-b","titulo":"Sistema de Balizamiento IALA (Región B)","resumen":"Boyas laterales (Región B), marcas cardinales, peligro aislado, aguas seguras, marcas especiales y nuevos peligros.","teoria":{"introduccion":"Argentina y toda América pertenecen a la Región B del sistema IALA (AISM). Su principio central en marcas laterales es: entrando desde el mar hacia puerto (sentido convencional de balizamiento), el color ROJO queda a ESTRIBOR y el VERDE a BABOR.","secciones":[{"titulo":"Marcas Laterales (Región B — Entrando desde el mar)","puntos":["Estribor (derecha entrando): color ROJO, forma cónica/castillete/espeque, marca de tope un cono rojo con vértice arriba, luz roja, numeración PAR.","Babor (izquierda entrando): color VERDE, forma cilíndrica/castillete/espeque, marca de tope un cilindro verde, luz verde, numeración IMPAR.","Bifurcación — Canal preferido a BABOR: boya roja con franja horizontal verde (se deja a estribor para seguir el canal principal), luz roja Fl(2+1).","Bifurcación — Canal preferido a ESTRIBOR: boya verde con franja horizontal roja (se deja a babor para seguir el canal principal), luz verde Fl(2+1)."]},{"titulo":"Marcas Cardinales (indican hacia qué cuadrante están las aguas seguras)","puntos":["Norte: Negra arriba / Amarilla abajo · 2 conos negros con vértices hacia ARRIBA · Luz blanca centelleante continua (Q o VQ).","Este: Negra – Amarilla – Negra · 2 conos opuestos por sus bases (rombo) · Luz blanca grupos de 3 destellos (Q(3) o VQ(3)).","Sur: Amarilla arriba / Negra abajo · 2 conos negros con vértices hacia ABAJO · Luz blanca 6 destellos + 1 largo (Q(6)+LFl).","Oeste: Amarilla – Negra – Amarilla · 2 conos unidos por sus vértices (copa de vino / reloj de arena) · Luz blanca grupos de 9 destellos (Q(9) o VQ(9))."]},{"titulo":"Otras marcas IALA fundamentales","puntos":["Peligro Aislado: negra con una o más franjas horizontales rojas · Tope: 2 esferas negras verticales · Luz blanca en grupos de 2 destellos Fl(2)W.","Aguas Seguras (recalada / eje de canal): franjas verticales rojas y blancas · Tope: 1 esfera roja · Luz blanca Isofase, Ocultación, Destello Largo o Morse \u0027A\u0027 (· —).","Marcas Especiales (zonas de regata, cables, tomas de agua): totalmente AMARILLAS · Tope: aspa amarilla (X) · Luz amarilla.","Nuevo Peligro (casco recién hundido sin cartografiar): franjas verticales azul y amarillo · Tope: cruz amarilla (+) · Luz alterna azul y amarilla cada 1 segundo."]}],"mnemotecnias":[{"regla":"R-E-E: Rojo a Estribor Entrando (y pares) · Verde a Babor (impares)","significado":"Regla de oro de la Región IALA B: entrando desde el mar dejás las rojas (pares) a tu derecha y las verdes (impares) a tu izquierda."},{"regla":"Reloj de las Cardinales: Este = 3 · Sur = 6(+1) · Oeste = 9 · Norte = continuo","significado":"Los destellos de las boyas cardinales coinciden con las horas del cuadrante del reloj."},{"regla":"Oeste = \u0027W\u0027 de Wine (copa de vino) · El negro indica adónde apuntan los vértices","significado":"En las boyas cardinales, las franjas negras siempre coinciden con la dirección hacia donde apuntan los vértices de los conos."}]},"flashcards":[{"id":"nav-iala-1","pregunta":"Entrando a puerto en Región IALA B, ¿de qué banda dejás las boyas rojas, qué forma de tope tienen y qué tipo de numeración llevan?","respuesta":"Se dejan por estribor (derecha), llevan marca de tope cónica roja (vértice hacia arriba) y numeración PAR."},{"id":"nav-iala-2","pregunta":"Avistás una boya pintada de negro con una franja horizontal roja y 2 esferas negras en el tope (de noche emite 2 destellos blancos). ¿Qué señala?","respuesta":"Una marca de Peligro Aislado: indica un obstáculo puntual (piedra, casco a pique) rodeado de aguas navegables alrededor."},{"id":"nav-iala-3","pregunta":"¿Por qué lado debés pasar una boya cardinal SUR y cuál es su ritmo lumínico nocturno?","respuesta":"Debés pasar por el SUR de la boya (las aguas seguras están al sur). De noche emite grupos de 6 destellos blancos rápidos seguidos de 1 destello largo."},{"id":"nav-iala-4","pregunta":"Si encontrás una boya verde con una franja horizontal roja (luz verde Fl(2+1)), ¿hacia qué lado queda el canal preferido?","respuesta":"El canal preferido queda a ESTRIBOR (la boya se comporta como lateral de babor del canal principal, dejándola a babor al entrar)."}]},{"id":"banderas-cis","titulo":"Banderas del Código Internacional (CIS)","resumen":"Significado reglamentario de las banderas náuticas esenciales y señales de socorro o maniobra.","teoria":{"introduccion":"El Código Internacional de Señales (CIS) permite comunicar mensajes estandarizados relacionados con la seguridad de la navegación y las personas mediante banderas alfabéticas, independientemente del idioma de las tripulaciones.","secciones":[{"titulo":"Banderas críticas de seguridad y operaciones","puntos":["ALFA (A — blanca y azul con cola de golondrina): \u0027Tengo buzo sumergido; manténgase bien alejado de mí y a poca velocidad\u0027.","BRAVO (B — roja con cola de golondrina): \u0027Estoy cargando, descargando o transportando mercancías peligrosas / combustible\u0027.","OSCAR (O — diagonal roja y amarilla): \u0027¡Hombre al agua!\u0027.","VICTOR (V — blanca con aspa roja en X): \u0027Necesito auxilio\u0027 (no necesariamente peligro mortal inmediato).","NOVEMBER sobre CHARLIE (N sobre C): señal internacional de SOCORRO (\u0027Estoy en peligro y necesito auxilio inmediato\u0027)."]},{"titulo":"Banderas de puerto, práctico y comunicaciones básicas","puntos":["CHARLIE (C — franjas horizontales azul, blanca, roja, blanca, azul): \u0027Sí\u0027 (Afirmativo).","NOVEMBER (N — damero azul y blanco): \u0027No\u0027 (Negativo).","HOTEL (H — mitad vertical blanca al asta y roja al batiente): \u0027Tengo práctico a bordo\u0027.","PAPA (P — azul con rectángulo blanco central, llamada \u0027Blue Peter\u0027): \u0027En puerto: todo el personal debe regresar a bordo porque el buque está próximo a zarpar\u0027.","QUEBEC (Q — totalmente amarilla): \u0027Mi buque está sano y pido libre plática\u0027 (trámite sanitario/aduanero al arribar del exterior)."]}],"mnemotecnias":[{"regla":"A = Agua/Buzo · B = Bomba/Peligroso · O = Overboard (Hombre al agua)","significado":"Asociación directa de las tres banderas de mayor alerta operativa en navegación deportiva."},{"regla":"P = Partida (Blue Peter) · Q = Quarantine (Cuarentena / Libre plática)","significado":"Ayuda a recordar las dos banderas clásicas de movimiento portuario e ingreso internacional."}]},"flashcards":[{"id":"nav-cis-1","pregunta":"¿Qué significa la bandera ALFA (mitad blanca al asta, mitad azul con cola de golondrina) izada en una embarcación?","respuesta":"\u0027Tengo buzo sumergido; manténgase bien alejado de mí y a poca velocidad\u0027."},{"id":"nav-cis-2","pregunta":"¿Qué combinación de dos banderas del Código Internacional constituye una señal de socorro (peligro grave)?","respuesta":"La bandera NOVEMBER (damero azul y blanco) izada por encima de la bandera CHARLIE (NC)."},{"id":"nav-cis-3","pregunta":"¿Qué indica la bandera BRAVO (roja con cola de golondrina)?","respuesta":"\u0027Estoy cargando, descargando o transportando mercancías peligrosas\u0027 (por ejemplo, combustible o explosivos)."},{"id":"nav-cis-4","pregunta":"¿Qué significa la bandera QUEBEC (amarilla) al arribar desde un puerto extranjero?","respuesta":"\u0027Mi buque está sano y pido libre plática\u0027 (solicitud de habilitación sanitaria y aduanera de ingreso)."}]},{"id":"equipos-fondeo-tenederos","titulo":"Equipos de Fondeo y Tipos de Tenederos","resumen":"Tipos de anclas, función de la cadena y catenaria, clasificación de fondos y longitud de filado.","teoria":{"introduccion":"La seguridad de un fondeo depende de elegir el ancla adecuada para el tipo de fondo (tenedero), contar con una línea de fondeo correctamente dimensionada y filar suficiente longitud para que la fuerza de tracción sobre el ancla sea siempre horizontal.","secciones":[{"titulo":"Tipos de anclas y sus usos principales","puntos":["Danforth (de uñas articuladas): excelente agarre en arena y fango blando por su gran superficie; liviana y fácil de estibar, pero deficiente en piedra o algas densas.","CQR (Arado) y Delta: gran capacidad de penetración y re-agarre si el viento bornea; muy confiables en fondos mixtos (arena, fango, conchilla).","Bruce (Garra): sin partes móviles, agarra muy rápido en arena, fango y fondos irregulares.","Almirantazgo (de cepo): tradicional y pesada, pero la mejor para atravesar vegetación/algas y enganchar en piedra.","Rezón: ancla plegable de 4 brazos, útil solo para botes auxiliares o pesca breve en piedra."]},{"titulo":"Línea de fondeo y tipos de tenederos","puntos":["Cadena: su peso forma una curva (catenaria) que amortigua los tirones del oleaje y mantiene la caña del ancla pegada al fondo (tiro horizontal). Ideal mínimo 1 eslora de cadena si se usa línea mixta.","Cabo de fondeo: debe ser de NAILON (poliamida) por su gran elasticidad para absorber sacudidas y porque se hunde (el polipropileno flota y se enreda en hélices).","Buenos tenederos: arena firme, fango compacto, arcilla.","Malos tenederos: piedra lisa, laja, tosca dura, algas espesas y conchilla suelta (el ancla garrea fácilmente)."]}],"formulas":[{"titulo":"Longitud de filado recomendada","expresion":"Buen tiempo (cadena): 3 a 5 × (Prof. + Francobordo) | Mal tiempo o cabo: 5 a 7 ×","explicacion":"La profundidad debe calcularse siempre considerando la PLEAMAR esperada en la zona de fondeo."}],"mnemotecnias":[{"regla":"Tiro horizontal = Ancla clavada · Tiro vertical = Ancla zafada","significado":"Filar poco cabo levanta la caña del ancla y provoca que garree; la cadena pesada asegura el tiro rasante al fondo."},{"regla":"D-A-F: Danforth en Arena y Fango","significado":"El ancla Danforth brilla en arena y fango (los fondos más comunes del Río de la Plata y Delta), pero no en piedra."}]},"flashcards":[{"id":"nav-fond-1","pregunta":"¿Por qué es fundamental intercalar un tramo de cadena entre el ancla y el cabo de fondeo?","respuesta":"Porque el peso de la cadena forma una catenaria que amortigua los tirones de la ola, protege contra el roce en el fondo y asegura que la tracción sobre la caña del ancla sea horizontal para que no se desclave."},{"id":"nav-fond-2","pregunta":"¿Qué material de cabo es el más recomendable para una línea de fondeo y por qué?","respuesta":"El nailon (poliamida), porque posee alta elasticidad para absorber los golpes de mar y se hunde en el agua, evitando quedar flotando cerca de hélices."},{"id":"nav-fond-3","pregunta":"¿Cuál es la longitud mínima de filado recomendada con buen tiempo y cuál en mal tiempo?","respuesta":"Con buen tiempo y cadena: 3 a 5 veces la profundidad (en pleamar) más el francobordo en proa. Con mal tiempo o línea mixta/cabo: 5 a 7 veces (o más)."},{"id":"nav-fond-4","pregunta":"¿Qué tipos de fondo se consideran buenos tenederos y cuáles malos?","respuesta":"Buenos tenederos: arena, fango compacto y arcilla. Malos tenederos: roca/laja lisa, tosca dura, algas densas y conchilla suelta."}]},{"id":"nomenclatura-instrumental","titulo":"Nomenclatura Naval e Instrumental de a Bordo","resumen":"Partes del casco, dimensiones principales, jarcia firme y de labor, e instrumentos esenciales de navegación.","teoria":{"introduccion":"Dominar el vocabulario náutico evita ambigüedades durante las maniobras. Asimismo, conocer las limitaciones y calibraciones del instrumental a bordo es esencial para no depender ciegamente de la electrónica.","secciones":[{"titulo":"Partes del casco y dimensiones","puntos":["Eslora: largo total de proa a popa. Manga: ancho máximo. Puntal: altura total desde la quilla hasta la cubierta.","Calado: profundidad máxima sumergida (desde la línea de flotación hasta la parte más baja de la quilla/timón). Francobordo: altura desde la línea de flotación hasta la borda.","Obra viva (carena): parte sumergida del casco. Obra muerta: parte emergida sobre la línea de flotación.","Sectores horizontales: Proa, Amuras (delanteros laterales), Través (90°), Aletas (traseros laterales) y Popa."]},{"titulo":"Jarcia firme, jarcia de labor y velas","puntos":["Jarcia firme (sostiene el palo): Estay de proa, Popel o Backstay (popa), Obenques (laterales) y Crucetas.","Jarcia de labor (cabos móviles): Drizas (izan velas), Escotas (cazan/filan el ángulo de la vela), Amantillo (sostiene la botavara), Contra o Vang (impide que suba la botavara).","Puños de una vela triangular: Puño de Driza (arriba), Puño de Amura (proa abajo) y Puño de Escota (popa abajo). Lados: Grátil (proa), Baluma (popa) y Pujamen (base)."]},{"titulo":"Instrumental náutico básico","puntos":["Compás magnético: montado en suspensión Cardán con línea de fe alineada a crujía; no depende de electricidad pero sufre desvío magnético.","Ecosonda: mide profundidad por rebote acústico; siempre verificar si está calibrada para medir desde la superficie, desde el transductor o bajo la quilla.","Corredera: mide velocidad respecto al AGUA (STW), diferente a la velocidad sobre el fondo (SOG) que mide el GPS.","Barómetro aneroide, anemómetro/veleta, radio VHF y GPS/Chartplotter (siempre con cartas actualizadas y respaldo en papel)."]}],"mnemotecnias":[{"regla":"Eslora = Largo · Manga = Ancho · Calado = Bajo el agua","significado":"Dimensiones básicas que todo patrón debe saber de memoria de su propia embarcación (especialmente el calado)."},{"regla":"SOG (GPS) = Suelo · STW (Corredera) = Agua","significado":"La diferencia entre velocidad de GPS y velocidad de corredera delata la presencia e intensidad de una corriente."}]},"flashcards":[{"id":"nav-nom-1","pregunta":"¿Qué diferencia existe entre obra viva y obra muerta?","respuesta":"La obra viva (o carena) es la parte del casco que permanece sumergida bajo la línea de flotación; la obra muerta es la parte emergida por encima de dicha línea."},{"id":"nav-nom-2","pregunta":"¿Cuál es la diferencia entre la velocidad medida por la corredera y la medida por el GPS?","respuesta":"La corredera mide la velocidad respecto al agua (STW, Speed Through Water), mientras que el GPS mide la velocidad efectiva sobre el fondo (SOG, Speed Over Ground), incluyendo el efecto de la corriente."},{"id":"nav-nom-3","pregunta":"Nombrá los tres lados y los tres puños de una vela triangular (mayor o foque).","respuesta":"Lados: grátil (borde de proa), baluma (borde de popa) y pujamen (borde inferior). Puños: puño de driza (superior), puño de amura (inferior proa) y puño de escota (inferior popa)."},{"id":"nav-nom-4","pregunta":"¿Qué es la línea de fe en un compás magnético?","respuesta":"Es la marca fija pintada en el mortero del compás, paralela al plano de crujía hacia proa, donde se lee el rumbo al que apunta la embarcación."}]},{"id":"propulsion-motor","titulo":"Sistemas de Propulsión y Motor","resumen":"Motores fuera de borda e internos, refrigeración, ventilación de sentina, electricidad y efecto de la hélice.","teoria":{"introduccion":"El mantenimiento preventivo del motor y la comprensión de sus sistemas auxiliares (refrigeración, combustible y electricidad) evitan la causa número uno de pedidos de auxilio en la navegación deportiva.","secciones":[{"titulo":"Tipos de motores y seguridad con combustible","puntos":["Fuera de borda: 2 tiempos (lubricación por mezcla de aceite en la nafta o inyección directa) vs 4 tiempos (aceite en cárter, menor consumo y emisiones).","Motores internos nafteros: los vapores de nafta son más pesados que el aire y se acumulan en la sentina con altísimo riesgo de explosión. Es OBLIGATORIO encender el extractor de gases (blower) al menos 4 a 5 minutos antes de dar arranque.","Motores internos diésel: más seguros frente a incendios (punto de inflamación más alto), alto torque y no dependen de chispa eléctrica una vez en marcha, aunque requieren filtros decantadores de agua limpios."]},{"titulo":"Refrigeración, electricidad y corrosión galvánica","puntos":["Refrigeración: por agua de mar/río directa o circuito cerrado con intercambiador de calor. Siempre comprobar al encender la salida del chorro de agua testigo (falla típica: rotor/impeller de goma reseco o toma de agua tapada por bolsa/camalote).","Sistema eléctrico: banco separado de batería de arranque y de servicios, llave selectora/corte general y fusibles adecuados.","Ánodos de sacrificio (zinc en agua salada, aluminio en salobre, magnesio en agua dulce): se corroen intencionalmente para proteger la pata, eje y hélice de la corrosión galvánica."]},{"titulo":"Efecto evolutivo de la hélice","puntos":["Una hélice dextrógira (gira en sentido horario vista desde popa en marcha avante) genera una presión lateral que tiende a desplazar la POPA hacia estribor en marcha avante y, mucho más notablemente, hacia BABOR al dar marcha atrás.","Conocer este efecto es clave para atracar por la banda favorable en espacios reducidos."]}],"mnemotecnias":[{"regla":"Nafta en sentina = Blower 5 minutos antes de arrancar","significado":"Nunca dar contacto eléctrico en un barco interno naftero sin ventilar y olfatear la sentina."},{"regla":"Al encender el motor: mirar el agua atrás (chorro testigo)","significado":"Si no sale agua por el escape/testigo en pocos segundos, apagar de inmediato para no fundir el motor."}]},"flashcards":[{"id":"nav-mot-1","pregunta":"¿Qué precaución obligatoria debe tomarse antes de arrancar un motor interno naftero, especialmente tras cargar combustible?","respuesta":"Cerrar escotillas durante la carga, abrir y ventilar la sentina y encender el extractor de gases (blower) durante al menos 4 a 5 minutos antes de dar arranque, ya que los vapores de nafta son más pesados que el aire y altamente explosivos."},{"id":"nav-mot-2","pregunta":"¿Qué indica la ausencia del chorro de agua testigo al poner en marcha el motor y cuál es la causa más frecuente?","respuesta":"Indica falla en el sistema de refrigeración (debe apagarse el motor de inmediato). Las causas más frecuentes son obstrucción en la toma de agua (bolsa/algas), llave de fondo cerrada o rotor (impeller) de la bomba dañado."},{"id":"nav-mot-3","pregunta":"¿Para qué sirven los ánodos de sacrificio (zinc, aluminio o magnesio) montados en la pata o eje de la embarcación?","respuesta":"Protegen las partes metálicas sumergidas (hélice, eje, pata) contra la corrosión galvánica, oxidándose ellos en lugar de los metales más nobles."},{"id":"nav-mot-4","pregunta":"Al dar marcha atrás con una hélice dextrógira (paso derecho) y timón a la vía, ¿hacia qué banda tiende a caer la popa?","respuesta":"Tiende a caer hacia BABOR por el efecto evolutivo de la hélice (prop walk)."}]}]},{"id":"cartografia","titulo":"Cartografía","descripcion":"Proyección Mercator, catálogo H-5000, declinación magnética, posicionamiento costero, estima y cálculo de mareas.","icono":"map","subcategorias":[{"id":"mercator-h5000","titulo":"Carta Náutica Mercator y Simbología (Catálogo H-5000)","resumen":"Propiedades de la proyección Mercator, escalas, medición de distancias y lectura de símbolos del SHN.","teoria":{"introduccion":"La carta náutica es una representación a escala de una porción de la superficie terrestre y del fondo marino. En Argentina las publica el Servicio de Hidrografía Naval (SHN) y su simbología oficial se compila en el Catálogo H-5000.","secciones":[{"titulo":"Proyección Mercator y medición de distancias","puntos":["Proyección cilíndrica CONFORME: respeta los ángulos reales en cualquier punto; meridianos y paralelos se cruzan a 90°.","Loxodrómica (rumbo constante): se representa como una LÍNEA RECTA, lo que facilita trazar derrotas con talco o reglas paralelas.","Escala de distancias: 1 minuto (1\u0027) de LATITUD equivale exactamente a 1 Milla Náutica (1.852 metros). Las distancias se miden SIEMPRE en la escala vertical lateral de latitudes, a la altura de la zona de trabajo (NUNCA en la escala de longitudes).","Escala grande (ej. 1:15.000, cuarterón de puerto) muestra mucho detalle y poca superficie; escala pequeña (ej. 1:500.000, arrumbamiento) muestra gran superficie y menos detalle."]},{"titulo":"Simbología esencial del Catálogo H-5000","puntos":["Sondajes: expresados en metros (y decímetros en subíndice en cartas modernas), siempre referidos al Plano de Reducción de Sondajes (PR).","Veriles o isobatas: líneas que unen puntos de igual profundidad (ej. veril de 2 m, 5 m, 10 m) y delimitan zonas sombreadas en celeste.","Sondajes subrayados: indican alturas que quedan al descubierto (por encima del PR) durante la bajamar.","Naturaleza del fondo: S (arena / sand), M (fango / mud), Cy (arcilla), R (roca), Sh (conchilla), Wd (algas). Peligros: cascos a pique (símbolo de casco con línea y trazos), rocas sumergidas (+), obstrucciones y cables submarinos."]}],"formulas":[{"titulo":"Equivalencia fundamental en la carta","expresion":"1° de Latitud = 60\u0027 = 60 Millas Náuticas | 1\u0027 Lat = 1 MN = 1.852 m | 1 Cable = 0,1 MN = 185,2 m","explicacion":"1 Nudo (kt) equivale a 1 Milla Náutica por hora (1,852 km/h)."}],"mnemotecnias":[{"regla":"Distancias: SIEMPRE en Latitud (costado), NUNCA en Longitud (arriba/abajo)","significado":"Los paralelos se achican hacia los polos, por lo que 1\u0027 de longitud solo vale 1 MN en el Ecuador."},{"regla":"Denominador chico = Escala grande = Mucho detalle","significado":"1:10.000 es una escala más grande (más zoom) que 1:100.000."}]},"flashcards":[{"id":"cart-mer-1","pregunta":"¿En qué escala de la carta Mercator se deben medir siempre las distancias y cuánto equivale 1 minuto en esa escala?","respuesta":"Siempre en la escala lateral de LATITUDES (a la misma latitud donde se navega). 1 minuto (1\u0027) de latitud equivale a 1 Milla Náutica (1.852 metros)."},{"id":"cart-mer-2","pregunta":"¿Por qué la proyección Mercator es la más utilizada en navegación náutica?","respuesta":"Porque es conforme (conserva los ángulos reales) y toda línea de rumbo constante (loxodrómica) se representa como una línea recta."},{"id":"cart-mer-3","pregunta":"En una carta del Catálogo H-5000, ¿qué significa un número de sondaje subrayado (por ejemplo, 0₅ subrayado)?","respuesta":"Indica una altura de fondo que queda al descubierto (por encima del Plano de Reducción) cuando la marea baja al nivel del PR."},{"id":"cart-mer-4","pregunta":"¿Qué indican las abreviaturas S, M y R en el fondo de una carta náutica internacional?","respuesta":"S = Arena (Sand), M = Fango (Mud) y R = Roca (Rock)."}]},{"id":"declinacion-conversion-rumbos","titulo":"Declinación Magnética (Dm) y Conversión de Rumbos","resumen":"Los tres nortes, actualización de la declinación magnética, desvío de compás y variación total.","teoria":{"introduccion":"El rumbo que trazamos en la carta está referido al Norte Verdadero (geográfico), pero el timonel gobierna mirando el compás magnético de a bordo. Para pasar de uno a otro debemos aplicar la Declinación Magnética y el Desvío del Compás.","secciones":[{"titulo":"Los tres Nortes y sus ángulos","puntos":["Norte Verdadero (Nv): dirección del Polo Norte geográfico (meridianos de la carta).","Norte Magnético (Nm): dirección hacia donde apunta una aguja imantada libre de interferencias. El ángulo entre Nv y Nm es la Declinación Magnética (Dm).","Norte de Compás (Nc): dirección que marca el compás de nuestro barco, afectado por hierros y equipos eléctricos a bordo. El ángulo entre Nm y Nc es el Desvío de Compás (Desv o Δ).","Convención de signos: Oeste (W) es NEGATIVO (−) y Este (E) es POSITIVO (+)."]},{"titulo":"Actualización de Dm y Tablilla de Desvíos","puntos":["La Dm figura dentro de la rosa de los vientos de la carta junto con su año de referencia y su variación anual (creciendo o decreciendo).","La Dm depende del LUGAR geográfico y el AÑO (es igual para todos los barcos en esa zona).","El Desvío depende del BARCO y del RUMBO al que apunta la proa; se consulta en la Tablilla de Desvíos del compás.","Variación Total (Vt): suma algebraica de la declinación actualizada más el desvío correspondiente al rumbo."]}],"formulas":[{"titulo":"Actualización de Declinación Magnética","expresion":"Dm actual = Dm carta ± (Años transcurridos × Variación anual)","explicacion":"Se suma si la variación dice \u0027creciente\u0027 (en magnitud hacia el mismo signo) y se resta si dice \u0027decreciente\u0027."},{"titulo":"Conversión de Rumbos (Compás ↔ Verdadero)","expresion":"Vt = Dm + Desv  |  Rv = Rc + Vt  |  Rc = Rv − Vt","explicacion":"Respetar estrictamente signos algebraicos: Este (+) y Oeste (−). Paso intermedio: Rm = Rc + Desv y Rv = Rm + Dm."}],"mnemotecnias":[{"regla":"De Compás a Carta (Verdadero): SUMO · De Carta a Compás: RESTO","significado":"C → V suma algebraicamente Vt (Rv = Rc + Vt); V → C resta algebraicamente Vt (Rc = Rv − Vt)."},{"regla":"Oeste es menos (−) · Este es más (+)","significado":"Si Dm = 10° W (−10°) y Desv = 2° E (+2°), entonces Vt = −10° + 2° = −8° (8° W)."}]},"flashcards":[{"id":"cart-dm-1","pregunta":"Si trazás en la carta un Rumbo Verdadero (Rv) = 090°, con Dm = 10° W (−10°) y Desvío = 2° W (−2°), ¿qué Rumbo de Compás (Rc) debés gobernar?","respuesta":"Vt = −10° + (−2°) = −12°. Como Rc = Rv − Vt, resulta Rc = 090° − (−12°) = 102°."},{"id":"cart-dm-2","pregunta":"Una carta de 2016 indica Dm = 8° 30\u0027 W, variando 10\u0027 W anual. ¿Cuál es la Dm actualizada en 2026?","respuesta":"Pasaron 10 años × 10\u0027 W = 100\u0027 W = 1° 40\u0027 W. Sumando al mismo signo (W): 8° 30\u0027 W + 1° 40\u0027 W = 10° 10\u0027 W."},{"id":"cart-dm-3","pregunta":"¿De qué depende la Declinación Magnética y de qué depende el Desvío de Compás?","respuesta":"La Declinación Magnética depende de la ubicación geográfica y del año. El Desvío depende del magnetismo propio de cada embarcación y del rumbo que está navegando."},{"id":"cart-dm-4","pregunta":"Navegás a un Rc = 240° con Vt = 8° W (−8°). ¿Cuál es tu Rumbo Verdadero (Rv) para trazar en la carta?","respuesta":"Rv = Rc + Vt = 240° + (−8°) = 232°."}]},{"id":"posicionamiento-costero","titulo":"Métodos de Posicionamiento Costero","resumen":"Líneas de posición (LOP), marcaciones simultáneas, enfilaciones y traslado de marcaciones sucesivas.","teoria":{"introduccion":"Posicionar la embarcación a la vista de costa consiste en obtener al menos dos Líneas de Posición (LOP) y hallar su intersección en la carta. Es la técnica fundamental para verificar el GPS y navegar ante fallas eléctricas.","secciones":[{"titulo":"Líneas de posición simultáneas","puntos":["Dos o tres marcaciones simultáneas (con pínula o compás de marcación): convertir cada marcación de compás a verdadera (Mv = Mc + Vt) y trazar la opuesta (±180°) desde cada punto notable.","Ángulos óptimos de corte: cerca de 90° entre dos objetos (evitar ángulos \u003c30° o \u003e150°) y 60° o 120° entre tres objetos.","Enfilación: observar dos puntos notables perfectamente alineados en una misma visual. Ofrece precisión altísima y NO requiere compás (además sirve para comprobar el desvío de compás comparando la visual verdadera con la leída).","Marcación y distancia: combina una marcación visual con una distancia medida por radar, telémetro o cruce de un veril conocido con la ecosonda."]},{"titulo":"Marcaciones sucesivas a un mismo objeto (traslado de LOP)","puntos":["Cuando solo hay un faro o punto notable visible, se toma una 1ª marcación (t1) y luego de navegar un rumbo y distancia conocidos se toma una 2ª marcación (t2).","Se traslada paralelamente la 1ª LOP en la dirección del rumbo navegado una distancia igual a la recorrida entre t1 y t2; su cruce con la 2ª LOP da la posición (Running Fix).","Caso especial (duplicación del ángulo en proa): si el ángulo relativo al objeto se duplica (ej. de 45° a 90° en el través), la distancia al objeto en la 2ª marcación es igual a la distancia navegada entre ambas tomas."]}],"formulas":[{"titulo":"Conversión de Marcación Polar y de Compás","expresion":"Mv = Rv + Mp (Estribor +, Babor −)  |  Mv = Mc + Vt","explicacion":"Para trazar desde el faro hacia el mar en la carta, se usa la marcación inversa: Mv ± 180°."}],"mnemotecnias":[{"regla":"Corte ideal: 90° con dos · 60°/120° con tres","significado":"Cuanto más perpendicular es el cruce de dos LOP, menor es el error de posición."},{"regla":"Enfilación = Precisión gratis (sin compás)","significado":"Dos objetos alineados en la costa te dan una LOP exacta y te permiten chequear el desvío de tu compás en el acto."}]},"flashcards":[{"id":"cart-pos-1","pregunta":"¿Cuál es el ángulo de corte ideal al posicionarse mediante dos marcaciones simultáneas?","respuesta":"Un ángulo cercano a los 90° (perpendiculares). Deben evitarse ángulos muy agudos (\u003c30°) o muy obtusos (\u003e150°) porque amplifican el error."},{"id":"cart-pos-2","pregunta":"¿Por qué una enfilación es una de las líneas de posición más valiosas y qué verificación adicional permite hacer?","respuesta":"Porque no depende de la lectura del compás (alta precisión inmediata). Además, comparando la dirección verdadera de la enfilación en la carta con la leída en el compás, permite verificar el desvío total."},{"id":"cart-pos-3","pregunta":"¿Cómo se calcula la posición cuando solo disponés de un único faro visible en la costa?","respuesta":"Mediante marcaciones sucesivas (traslado de LOP): se toma una primera marcación, se navega un rumbo y distancia conocidos, se traslada la primera LOP en ese vector y se cruza con una segunda marcación al mismo faro."},{"id":"cart-pos-4","pregunta":"En la regla de duplicación del ángulo en proa, si marcás un faro a 45° por estribor y tras navegar 2 millas lo marcás al través (90°), ¿a qué distancia pasás del faro?","respuesta":"A 2 millas náuticas (sin corriente), ya que se forma un triángulo isósceles donde la distancia al objeto iguala la distancia navegada entre ambas marcaciones."}]},{"id":"abatimiento-deriva-estima","titulo":"Abatimiento, Deriva y Navegación por Estima","resumen":"Efecto del viento (abatimiento), efecto de la corriente (deriva), triángulo de corrientes y cálculo de estima.","teoria":{"introduccion":"La navegación por estima permite predecir nuestra posición futura (o corregir el rumbo a gobernar) combinando rumbo, velocidad, tiempo y las fuerzas externas que desplazan a la embarcación: el viento y la corriente.","secciones":[{"titulo":"Abatimiento (viento) vs Deriva (corriente)","puntos":["Abatimiento (Ab): ángulo que forma la línea de crujía (Rv) con la estela en el agua (Rumbo de Superficie, Rs), causado por el VIENTO que empuja la obra muerta.","Signo del Abatimiento: si el viento viene por BABOR nos empuja hacia estribor (+Ab); si viene por ESTRIBOR nos empuja hacia babor (−Ab).","Deriva (Der): desplazamiento lateral causado por la CORRIENTE sobre la obra viva. El vector corriente se expresa siempre hacia DONDE VA (al revés del viento, que se nombra de donde viene).","Rumbo Efectivo (Re / COG) y Velocidad Efectiva (Ve / SOG): resultantes reales sobre el fondo tras sumar el vector de la embarcación (Rs, Vb) y el vector corriente (Rc_corr, Vc)."]},{"titulo":"Triángulo de corrientes: estima directa e inversa","puntos":["Estima directa (¿dónde voy a terminar?): trazo vector (Rs, Vb) por 1 hora, desde su extremo trazo el vector corriente (dirección e intensidad); unir el origen con el extremo final da Re y Ve.","Estima inversa (¿qué rumbo debo gobernar para llegar a un punto?): trazo el Re deseado desde el origen; desde el origen trazo el vector corriente; con compás de puntas secas abierto a Vb hago centro en el extremo de la corriente y corto el Re deseado; esa dirección es el Rs a gobernar."]}],"formulas":[{"titulo":"Fórmulas de Estima y Abatimiento","expresion":"D = V × T  |  T (min) = (D × 60) / V  |  Rs = Rv ± Ab","explicacion":"D en Millas Náuticas, V en Nudos y T en horas (o minutos con factor 60). Al abatimiento se suma (+) si el viento viene por babor y se resta (−) si viene por estribor."}],"mnemotecnias":[{"regla":"Viento: de dónde VIENE · Corriente: hacia dónde VA","significado":"Un viento Norte sopla hacia el Sur; una corriente al Norte (000°) empuja el barco hacia el Norte."},{"regla":"Viento por Babor (+), por Estribor (−)","significado":"Para pasar de Rv a Rs: si el viento pega en babor, te desvía a la derecha (suma grados)."}]},"flashcards":[{"id":"cart-est-1","pregunta":"¿Cuál es la diferencia conceptual entre abatimiento y deriva?","respuesta":"El abatimiento es el desvío de la derrota producido por el VIENTO sobre la obra muerta (diferencia entre Rv y Rs). La deriva es el desvío producido por la CORRIENTE sobre la obra viva (diferencia entre Rs y Re)."},{"id":"cart-est-2","pregunta":"Navegás a Rv = 100° con un viento fuerte por tu banda de estribor que produce 6° de abatimiento. ¿Cuál es tu Rumbo de Superficie (Rs)?","respuesta":"Rs = 094°. Como el viento pega por estribor, empuja a la embarcación hacia babor (se restan 6° al Rv)."},{"id":"cart-est-3","pregunta":"¿Cuánto tiempo tardarás en recorrer 9 millas náuticas a una velocidad efectiva de 6 nudos?","respuesta":"1 hora y 30 minutos (90 minutos). T = (9 × 60) / 6 = 90 minutos."},{"id":"cart-est-4","pregunta":"¿Cómo se define la dirección de una corriente en contraposición a la dirección del viento?","respuesta":"La corriente siempre se indica hacia DONDE VA (su rumbo de flujo), mientras que el viento se nombra según de DONDE VIENE."}]},{"id":"mareas-profundidades","titulo":"Mareas y Cálculo de Profundidades Reales","resumen":"Plano de reducción, tablas de marea (H-610), regla de los duodécimos, profundidad bajo la quilla y efecto meteorológico.","teoria":{"introduccion":"Saber cuánta agua real hay bajo la quilla en una hora determinada es vital en zonas poco profundas como el Río de la Plata y canales de acceso. El cálculo combina la carta náutica, las Tablas de Marea (SHN H-610) y la influencia del viento.","secciones":[{"titulo":"Términos esenciales de mareas","puntos":["Plano de Reducción de Sondajes (PR): nivel de referencia al que están referidos los sondajes de la carta (nivel de bajamares muy bajas) y las alturas de las Tablas de Marea.","Pleamar (PM) y Bajamar (BM): máxima y mínima altura del agua en un ciclo. Amplitud = Altura PM − Altura BM.","Profundidad Real (Pr): suma del Sondaje de la Carta (Sc) más la Altura de Marea (Hm) en ese instante (si el sondaje está subrayado, se RESTA a la altura de marea).","Margen bajo la quilla (UKC): Profundidad Real menos el calado de la embarcación."]},{"titulo":"Cálculo de horas intermedias y marea meteorológica","puntos":["Regla de los Duodécimos (para mareas semidiurnas de ~6 horas entre BM y PM): el agua sube o baja 1/12 en la 1ª hora, 2/12 en la 2ª, 3/12 en la 3ª, 3/12 en la 4ª, 2/12 en la 5ª y 1/12 en la 6ª.","En el Río de la Plata, la marea astronómica suele verse superada por la marea METEOROLÓGICA: la Sudestada apila agua contra la costa (+1 a +2,5 m sobre tabla) y el Pampero/Noroeste retira el agua (−0,5 a −1,5 m bajo tabla, pudiendo quedar por debajo del PR).","Siempre consultar las alturas reales en tiempo real (hidrómetros de PNA / SHN, ej. San Fernando, Buenos Aires, Pilote Norden) antes de zarpar."]}],"formulas":[{"titulo":"Profundidad Real y Margen Bajo la Quilla","expresion":"Pr = Sc + Hm  |  Agua bajo la quilla (UKC) = Pr − Calado","explicacion":"Sc: sondaje de carta; Hm: altura de marea (puede ser negativa con bajante extraordinaria por Pampero)."},{"titulo":"Regla de los Duodécimos (6 horas)","expresion":"1/12 · 2/12 · 3/12 · 3/12 · 2/12 · 1/12","explicacion":"La mayor velocidad de subida/bajada (y mayor corriente de marea) ocurre en la 3ª y 4ª hora (la mitad del ciclo)."}],"mnemotecnias":[{"regla":"1 – 2 – 3 – 3 – 2 – 1 (suma 12)","significado":"Proporción horaria de la amplitud de marea en un ciclo estándar de 6 horas entre bajamar y pleamar."},{"regla":"Carta + Marea = Agua Real","significado":"Pr = Sc + Hm; recordando que en el Río de la Plata el viento puede volver negativa la altura real de marea."}]},"flashcards":[{"id":"cart-mar-1","pregunta":"La carta indica un sondaje de 1,80 m, la altura de marea real es de +0,90 m y tu velero cala 1,50 m. ¿Cuál es la profundidad real y cuánta agua tenés bajo la quilla?","respuesta":"Profundidad real = 1,80 + 0,90 = 2,70 m. Agua bajo la quilla (UKC) = 2,70 − 1,50 = 1,20 m."},{"id":"cart-mar-2","pregunta":"Según la regla de los duodécimos, si la amplitud de marea es de 1,20 m en 6 horas desde bajamar, ¿cuánto habrá subido el nivel al cumplirse las primeras 3 horas?","respuesta":"Habrá subido 6/12 (la mitad de la amplitud): 1/12 + 2/12 + 3/12 = 6/12 × 1,20 m = 0,60 m."},{"id":"cart-mar-3","pregunta":"¿Qué es el Plano de Reducción de Sondajes (PR)?","respuesta":"Es el plano de referencia elegido para la zona al cual están referidos tanto los sondajes impresos en la carta náutica como las alturas de las Tablas de Marea."},{"id":"cart-mar-4","pregunta":"¿En qué horas del ciclo de marea se producen las corrientes de marea más intensas y los cambios de nivel más rápidos?","respuesta":"Durante la 3ª y la 4ª hora del ciclo (centro entre bajamar y pleamar), cuando el nivel varía 3/12 por hora."}]}]},{"id":"seguridad","titulo":"Seguridad","descripcion":"REGINAVE, habilitaciones, despacho Ord. 1/18, VHF y socorro, equipamiento, incendios, vías de agua, mal tiempo y primeros auxilios.","icono":"shield","subcategorias":[{"id":"legislacion-habilitaciones-reginave","titulo":"Legislación, Habilitaciones y REGINAVE","resumen":"Autoridad marítima (PNA), REGINAVE, categorías de certificados náuticos deportivos y documentación obligatoria a bordo.","teoria":{"introduccion":"La navegación deportiva en Argentina está regulada por el Régimen de la Navegación Marítima, Fluvial y Lacustre (REGINAVE) y las Ordenanzas Marítimas emitidas por la Prefectura Naval Argentina (PNA).","secciones":[{"titulo":"Habilitaciones náuticas deportivas (PNA)","puntos":["Conductor Náutico: habilita embarcaciones deportivas a motor hasta 7 metros de eslora y 140 HP de potencia (y artefactos deportivos tipo moto de agua) en ríos, lagos, canales y zonas protegidas/interiores habilitadas.","Timonel de Yate (Vela, Motor o Vela-Motor): habilita embarcaciones deportivas hasta 12 metros de eslora (sin límite de potencia en motor) en lagos, ríos interiores y Río de la Plata interior (hasta la línea imaginaria Punta Piedras – Punta Brava / Montevideo según normativa vigente).","Patrón de Yate (Vela, Motor o Vela-Motor): habilita embarcaciones deportivas (hasta 20 m según normativa) en lagos, ríos, Río de la Plata completo y zonas marítimas costeras hasta 12 millas náuticas de la costa.","Piloto de Yate: máxima categoría deportiva; habilita navegación oceánica sin límites de distancia."]},{"titulo":"Documentación obligatoria a bordo y responsabilidades","puntos":["Certificado de Matrícula (REY — Registro Especial de Yates) o constancia vigente y DNI de las personas a bordo.","Carnet habilitante vigente acorde al tipo de embarcación, propulsión y zona navegada.","Certificado de Elementos de Seguridad y autorización de manejo (si el timonel no es el titular registral).","Responsabilidad civil y penal del Patrón: es la máxima autoridad a bordo, responsable de la seguridad de los tripulantes, el cumplimiento del RIPA, el respeto de límites de alcoholemia vigentes (0,5 g/l para embarcaciones deportivas; 0,2 g/l en motos de agua) y el auxilio obligatorio a personas en peligro en el agua."]}],"mnemotecnias":[{"regla":"Conductor (7 m / 140 HP) → Timonel (12 m / RdlP Int.) → Patrón (Costa 12 MN) → Piloto (Océano)","significado":"Escalera progresiva de las cuatro habilitaciones náuticas deportivas de PNA."}]},"flashcards":[{"id":"seg-leg-1","pregunta":"¿Cuál es la diferencia principal de ámbito de navegación entre Timonel de Yate y Patrón de Yate?","respuesta":"Timonel de Yate habilita navegación en ríos, lagos y Río de la Plata interior (hasta 12 m de eslora); Patrón de Yate amplía al Río de la Plata completo y navegación marítima costera hasta 12 millas náuticas de la costa."},{"id":"seg-leg-2","pregunta":"¿Qué documentación básica obligatoria debe llevarse a bordo al navegar una embarcación deportiva?","respuesta":"Certificado de Matrícula (REY), carnet habilitante vigente acorde a la embarcación y zona, DNI de la tripulación y autorización del propietario en caso de no navegar el titular."},{"id":"seg-leg-3","pregunta":"¿Qué organismo ejerce como Autoridad Marítima nacional y bajo qué régimen reglamentario principal opera la náutica deportiva?","respuesta":"La Prefectura Naval Argentina (PNA), bajo el Régimen de la Navegación Marítima, Fluvial y Lacustre (REGINAVE) y sus Ordenanzas Marítimas."},{"id":"seg-leg-4","pregunta":"¿Cuáles son los límites máximos de eslora y potencia para la categoría Conductor Náutico?","respuesta":"Hasta 7 metros de eslora y hasta 140 HP de potencia (además de habilitar motos de agua/artefactos acuáticos deportivos)."}]},{"id":"despacho-rol-ord1-18","titulo":"Régimen de Despacho, Rol y Zonas (Ord. 1/18)","resumen":"Clasificación de zonas de navegación, confección del Rol de Tripulación y trámites de despacho de salida y entrada.","teoria":{"introduccion":"La Ordenanza Marítima 1/18 (DPSN) establece el régimen operativo, los elementos de seguridad por zona y el procedimiento de despacho para embarcaciones deportivas en clubes náuticos y dependencias de Prefectura.","secciones":[{"titulo":"Zonas de navegación establecidas","puntos":["Aguas Protegidas: zonas abrigadas, puertos, canales del Delta y lagos menores con mínima exposición al oleaje.","Fluvial / Lacustre y Río de la Plata Interior: ríos navegables, grandes lagos y sector interior del Río de la Plata.","Río de la Plata Exterior: al Este de la línea Punta Piedras – Punta Brava hasta la línea Punta Rasa – Punta del Este.","Marítima Costera (hasta 12 MN de la costa) y Oceánica (más allá de las 12 MN)."]},{"titulo":"Despacho, Rol de Tripulación y cierre al arribo","puntos":["Rol de Tripulación: planilla oficial donde constan los datos del barco, patrón a cargo, lista completa de tripulantes con DNI, destino, derrota prevista y fecha/hora estimada de arribo (ETA).","Menores de edad al exterior: requieren autorización formal de ambos padres (o permiso notarial/migratorio vigente).","El despacho de salida puede realizarse ante la autoridad del Club Náutico (en navegaciones locales) o directamente ante Prefectura / Migraciones en cruces internacionales (ej. puertos uruguayos).","Obligación crítica: CERRAR el despacho (comunicar el arribo) inmediatamente al regresar o llegar a destino; no hacerlo puede disparar innecesariamente un operativo de búsqueda y rescate (SAR)."]}],"mnemotecnias":[{"regla":"Despacho abierto sin cierre = Alerta SAR en camino","significado":"Siempre avisar al club o a PNA apenas se amarra de regreso o en puerto de destino."}]},"flashcards":[{"id":"seg-desp-1","pregunta":"¿Por qué es obligatorio comunicar el arribo y cerrar el despacho al llegar a destino o regresar al club?","respuesta":"Porque si vence la hora estimada de arribo (ETA) sin confirmación de llegada, la autoridad marítima puede presumir una emergencia y activar un operativo de búsqueda y rescate (SAR)."},{"id":"seg-desp-2","pregunta":"¿Qué datos esenciales contiene el Rol de Tripulación en un despacho náutico?","respuesta":"Identificación y matrícula de la embarcación, datos y habilitación del patrón a cargo, nómina completa de tripulantes con documentos, puerto de destino y fecha/hora estimada de arribo."},{"id":"seg-desp-3","pregunta":"¿Qué norma de la Prefectura Naval Argentina regula los elementos de seguridad y el régimen operativo de las embarcaciones deportivas?","respuesta":"La Ordenanza Marítima 1/18 (DPSN) y sus anexos por zona de navegación."}]},{"id":"comunicaciones-vhf-socorro","titulo":"Plan de Comunicaciones VHF y Protocolo de Socorro","resumen":"Canales VHF marinos, DSC Canal 70, prioridades MAYDAY / PAN-PAN / SECURITÉ y formato oficial de llamada.","teoria":{"introduccion":"La radio VHF marina (banda 156–174 MHz, alcance visual/horizonte) es el medio principal de seguridad en el agua. A diferencia del teléfono celular, permite que tanto Prefectura como todos los barcos cercanos escuchen simultáneamente una emergencia.","secciones":[{"titulo":"Canales clave de VHF marino","puntos":["Canal 16 (156,8 MHz): canal internacional de SOCORRO, URGENCIA, SEGURIDAD y LLAMADA. Escucha obligatoria permanente; jamás mantener conversaciones prolongadas aquí.","Canal 70: exclusivo para Llamada Selectiva Digital (DSC — alerta automática con posición GPS y código MMSI). PROHIBIDO transmitir voz.","Canales de trabajo entre embarcaciones deportivas: 68, 69, 71, 72 y 77 (una vez establecido el contacto en C16, pasar a un canal de trabajo).","Canales 15 y 17: limitados a baja potencia (1 W) para comunicaciones internas a bordo.","Potencia de transmisión: usar 1 W en puerto o distancias cortas y 25 W para llamadas a distancia o emergencias."]},{"titulo":"Prioridades y protocolo completo de llamada MAYDAY","puntos":["1° MAYDAY (x3): peligro grave e inminente para la vida humana o el buque (incendio incontrolable, hundimiento, hombre al agua sin recuperación).","2° PAN-PAN (x3): urgencia seria sin riesgo inminente de vida o pérdida del buque (avería de motor a la deriva segura, tripulante herido estable).","3° SECURITÉ (x3): aviso de seguridad a la navegación (alerta meteorológica, tronco/boya a la deriva).","Estructura MAYDAY en Canal 16 (25 W): \u0027MAYDAY, MAYDAY, MAYDAY · Aquí [Nombre x3 + Matrícula/MMSI] · MAYDAY [Nombre] · Mi posición es [Lat/Lon o referencia] · Naturaleza del peligro · Auxilio requerido · Cantidad de personas a bordo e información útil · CAMBIO\u0027.","Control del silencio radioeléctrico: \u0027SEELONCE MAYDAY\u0027 (impone silencio en el canal mientras dura la emergencia) y \u0027SEELONCE FEENEE\u0027 (fin de la emergencia, canal liberado)."]}],"mnemotecnias":[{"regla":"M-I-P-N-A-P (Mayday · Identidad · Posición · Naturaleza · Auxilio · Personas)","significado":"Secuencia ordenada de datos que no pueden faltar jamás en una llamada de socorro."},{"regla":"Canal 16 = Voz de socorro · Canal 70 = Digital (DSC, sin voz)","significado":"Los dos canales sagrados del sistema mundial de socorro GMDSS en VHF."}]},"flashcards":[{"id":"seg-vhf-1","pregunta":"¿Para qué está reservado exclusivamente el Canal 70 de VHF marino?","respuesta":"Exclusivamente para Llamada Selectiva Digital (DSC), envío de alertas automáticas de socorro con código MMSI y posición GPS. Está prohibido usarlo para comunicaciones de voz."},{"id":"seg-vhf-2","pregunta":"¿En qué orden exacto deben transmitirse los datos en una llamada MAYDAY por Canal 16?","respuesta":"1) MAYDAY (x3), 2) Identificación del barco (x3) y matrícula/MMSI, 3) Posición precisa, 4) Naturaleza del peligro, 5) Auxilio requerido, 6) Número de personas a bordo y datos adicionales, cerrando con \u0027CAMBIO\u0027."},{"id":"seg-vhf-3","pregunta":"¿Qué significa escuchar la expresión \u0027SEELONCE MAYDAY\u0027 en el Canal 16?","respuesta":"Es la orden de la estación directora de socorro imponiendo silencio absoluto en el canal a todas las embarcaciones que no participen de la emergencia."},{"id":"seg-vhf-4","pregunta":"¿Cuál es la diferencia de uso entre la potencia de 1 W y 25 W en un equipo VHF fijo?","respuesta":"1 W se usa en puertos, canales interiores y cortas distancias para evitar interferencias; 25 W se utiliza en aguas abiertas, largas distancias y situaciones de emergencia."}]},{"id":"equipo-seguridad-abandono-pirotecnia","titulo":"Equipo de Seguridad, Abandono y Pirotecnia","resumen":"Chalecos DAF, pirotecnia diurna y nocturna, señales de socorro del Anexo IV del RIPA y protocolo de abandono.","teoria":{"introduccion":"El equipo de salvamento debe estar completo, vigente y accesible en segundos. Conocer cuándo utilizar cada señal pirotécnica y cómo decidir un abandono puede marcar la diferencia en una emergencia real.","secciones":[{"titulo":"Elementos de salvamento y pirotecnia reglamentaria","puntos":["Chalecos salvavidas (DAF): aprobados por PNA, uno por cada persona a bordo (tallajes adecuados para niños), con silbato y cintas reflectivas, guardados en lugar de acceso inmediato.","Salvavidas circular: con cabo flotante de 27,5 m (y boya luminosa autoencendible en zonas exteriores/marítimas).","Bengala de mano roja: visibilidad nocturna de corto alcance (~3–5 MN, dura ~60 s); sostenerla SIEMPRE a sotavento (brazo extendido fuera de la borda) para que las chispas caigan al agua y no sobre el barco o la balsa.","Cohete con paracaídas rojo: sube hasta ~300 m, dura ~40 s y es visible hasta ~20–25 MN (ideal para pedir auxilio a larga distancia).","Señal fumígena naranja (bote de humo): uso DIURNO; emite humo naranja denso durante ~3 minutos visible desde el aire y el mar (se lanza al agua a sotavento)."]},{"titulo":"Protocolo de abandono del buque","puntos":["Regla de oro: el barco es la mejor balsa mientras flote. Solo abandonar cuando el hundimiento sea inminente o un incendio sea completamente incontrolable.","Emitir MAYDAY previo con posición actualizada antes de abandonar y activar radiobaliza EPIRB/PLB si se posee.","Llevar la bolsa de abandono (grab bag): agua potable, VHF portátil estanco, pirotecnia extra, linterna, espejo de señales, botiquín/medicación y ropa térmica.","Embarcar a la balsa salvavidas directamente sin mojarse (\u0027subir a la balsa\u0027), cortar la boza solo cuando estén todos adentro y alejarse del casco que se hunde."]}],"mnemotecnias":[{"regla":"Pirotecnia SIEMPRE a sotavento · Humo naranja de día · Rojo de noche","significado":"Sostener la bengala a sotavento evita quemaduras en la mano o incendiar la cubierta/balsa con la escoria caliente."},{"regla":"Nunca \u0027bajar\u0027 a la balsa — solo \u0027subir\u0027 a ella cuando el barco se hunde","significado":"Muchos cascos dañados siguen flotando horas; abandonar prematuramente aumenta el riesgo de hipotermia y pérdida de visibilidad."}]},"flashcards":[{"id":"seg-eq-1","pregunta":"¿De qué banda del barco debe sostenerse y encenderse una bengala de mano roja?","respuesta":"Siempre a SOTAVENTO y fuera de la borda, con el brazo extendido e inclinado hacia abajo/afuera para que el humo y las gotas incandescentes caigan al agua."},{"id":"seg-eq-2","pregunta":"¿Qué diferencia de uso existe entre un cohete con paracaídas rojo y una señal fumígena naranja?","respuesta":"El cohete rojo con paracaídas sirve para alertar a gran distancia (especialmente de noche, hasta ~25 MN); la señal fumígena naranja es de uso exclusivamente DIURNO para facilitar la localización visual y aérea."},{"id":"seg-eq-3","pregunta":"¿Cuándo se debe tomar la decisión de abandonar la embarcación hacia una balsa salvavidas?","respuesta":"Únicamente como último recurso, cuando el hundimiento es inminente o un incendio a bordo es totalmente incontrolable, habiendo emitido previamente el MAYDAY."},{"id":"seg-eq-4","pregunta":"¿Qué elementos esenciales conviene tener listos en una bolsa de abandono (grab bag)?","respuesta":"Agua potable, VHF portátil estanco, pirotecnia de reserva, linterna estanca, espejo de señales, botiquín/medicamentos personales, cuchillo y radiobaliza (EPIRB/PLB) si se dispone."}]},{"id":"control-averias-vias-agua-incendios","titulo":"Control de Averías, Vías de Agua e Incendios","resumen":"Clases de fuego y matafuegos, lucha contra incendios en motor y técnicas de taponamiento de vías de agua.","teoria":{"introduccion":"A bordo no existen los bomberos a dos minutos de distancia: la tripulación es su propia brigada de emergencias. Actuar con método frente al fuego o una vía de agua salva la embarcación.","secciones":[{"titulo":"Lucha contra incendios y clases de fuego","puntos":["Tetraedro del fuego: Combustible + Oxígeno + Calor + Reacción en cadena. Extinguir consiste en eliminar al menos uno.","Clase A (sólidos: madera, cabos, colchones): agua, espuma o polvo químico ABC.","Clase B (líquidos inflamables: nafta, gasoil, aceite): polvo ABC, CO2 o espuma. NUNCA usar agua a chorro (dispersa el combustible ardiendo sobre la superficie).","Clase C (instalaciones eléctricas bajo tensión): CO2 o polvo ABC; cortar de inmediato la llave general de baterías.","Incendio en compartimento de motor: cortar combustible, cortar electricidad y ventilación; NO abrir de par en par la tapa del motor (el oxígeno aviva violentamente el fuego) — descargar el extintor a través del orificio/mirilla."]},{"titulo":"Control de vías de agua","puntos":["1° Identificar el origen: revisar primero pasacascos, llaves de fondo, prensaestopas del eje y mangueras de refrigeración/baño (causan la mayoría de las inundaciones).","2° Cerrar las llaves de fondo correspondientes y poner en marcha bombas de achique eléctricas y manuales.","3° Taponar roturas: introducir espiches cónicos de madera blanda (recomendable llevar uno atado junto a cada pasacasco), trapos o masilla epoxi bajo el agua; en rumbos grandes, pasar una vela o lona por el exterior del casco (pallete de colisión) para que la presión del agua la aplaste contra la abertura.","4° Maniobra de ayuda: si la vía está en una banda cerca de la flotación, escorar el barco hacia la banda opuesta para sacar el rumbo fuera del agua."]}],"mnemotecnias":[{"regla":"A = Arde sólido · B = Bencina/líquidos · C = Corriente eléctrica","significado":"Clasificación rápida de fuegos. Un extintor triclase ABC cubre los tres tipos habituales a bordo."},{"regla":"Fuego en motor = Cerrar aire, cortar nafta/luz, disparar por mirilla","significado":"Abrir la tapa del motor en llamas alimenta el fuego con oxígeno fresco."}]},"flashcards":[{"id":"seg-av-1","pregunta":"¿Por qué NUNCA debe arrojarse agua a chorro sobre un incendio de Clase B (nafta o aceite) o Clase C (eléctrico)?","respuesta":"En Clase B el combustible flota sobre el agua y el chorro propaga el incendio; en Clase C el agua conduce la electricidad con riesgo de electrocución y cortocircuitos."},{"id":"seg-av-2","pregunta":"Ante un incendio dentro de la caja de motor, ¿por qué no se debe abrir completamente la tapa para combatirlo?","respuesta":"Porque al abrirla ingresa repentinamente aire rico en oxígeno que aviva explosivamente las llamas. Debe descargarse el matafuego a través del orificio de extinción manteniendo el compartimento cerrado y cortando combustible y corriente."},{"id":"seg-av-3","pregunta":"¿Para qué sirven los espiches cónicos de madera blanda a bordo y dónde conviene tenerlos?","respuesta":"Sirven para taponar de emergencia la rotura de un pasacasco o manguera bajo la línea de flotación (la madera se hincha al mojarse sellando mejor). Conviene llevar uno del diámetro adecuado atado junto a cada llave de fondo."},{"id":"seg-av-4","pregunta":"Si se produce un rumbo (agujero) grande en el casco bajo el agua, ¿en qué consiste un \u0027pallete de colisión\u0027?","respuesta":"En pasar una lona, vela o colchón por el exterior del casco sujeto con cabos para cubrir la abertura, aprovechando la propia presión del agua exterior para sellar y reducir drásticamente el ingreso de agua."}]},{"id":"mal-tiempo-primeros-auxilios","titulo":"Navegación con Mal Tiempo y Primeros Auxilios","resumen":"Preparación a son de mar, tácticas de capear y correr el temporal, prevención de hipotermia y atención inicial a bordo.","teoria":{"introduccion":"Navegar en condiciones adversas exige preparación anticipada del barco y de la tripulación. Asimismo, saber actuar frente a la hipotermia, traumatismos o emergencias médicas a bordo es parte fundamental del examen de Patrón.","secciones":[{"titulo":"Preparación a son de mar y tácticas de temporal","puntos":["A son de mar: trincar todo objeto suelto en cubierta e interior, cerrar escotillas, tambuchos y llaves de fondo no esenciales, colocar chalecos y arneses con líneas de vida tendidas de proa a popa.","Reducir superficie vélica temprano (rizos / tormentín) y comprobar autonomía de combustible.","Capear el temporal: presentar la amura (~45° respecto a las olas) a velocidad reducida suficiente para mantener gobierno, evitando tanto clavar la proa como quedar atravesado.","Correr el temporal: navegar con la popa o aleta a las olas controlando la velocidad (eventualmente remolcando cabos largos o ancla de capa por popa) para evitar atravesarse (broaching) o dar una voltereta de proa (pitchpoling).","NUNCA quedar atravesado al través de olas rompientes (máximo riesgo de vuelco)."]},{"titulo":"Primeros auxilios náuticos esenciales","puntos":["Hipotermia (temperatura corporal \u003c35 °C): retirar ropa húmeda con cuidado, resguardar del viento, abrigar progresivamente tronco y cabeza (manta térmica), dar bebidas tibias y azucaradas SOLO si está plenamente consciente. NUNCA dar alcohol ni frotar vigorosamente extremidades (riesgo de shock por retorno de sangre fría al corazón).","Hemorragias: compresión directa firme con gasas limpias y vendaje compresivo; mantener al herido recostado y abrigado.","Quemaduras (sol, escape, cocina): enfriar con agua limpia fresca (no hielo directo), no reventar ampollas ni aplicar aceites/cremas caseras.","RCP básica (persona inconsciente que no respira normalmente): pedir auxilio (VHF MAYDAY), iniciar compresiones torácicas fuertes y rápidas en el centro del pecho (100–120 por minuto, relación 30 compresiones / 2 ventilaciones)."]}],"mnemotecnias":[{"regla":"Hipotermia: Sin alcohol · Sin fricciones · Calor suave al centro","significado":"Evita el colapso circulatorio (afterdrop) al recalentar a un náufrago rescatado del agua fría."},{"regla":"Olas: 45° por la amura (capear) o popa controlada (correr) — nunca al través","significado":"Mantener un ángulo seguro respecto al tren de olas minimiza el riesgo de vuelco."}]},"flashcards":[{"id":"seg-mt-1","pregunta":"¿En qué consiste la táctica de \u0027capear el temporal\u0027 con una embarcación?","respuesta":"En navegar a velocidad reducida presentando la amura (aproximadamente a 45° de las olas), manteniendo gobierno suficiente para superar las crestas sin clavar la proa ni atravesarse al oleaje."},{"id":"seg-mt-2","pregunta":"¿Por qué NO se debe dar alcohol ni frotar brazos y piernas a una persona rescatada con hipotermia?","respuesta":"Porque el alcohol y las fricciones dilatan los vasos periféricos, provocando pérdida adicional de calor y enviando sangre fría de las extremidades hacia el corazón (efecto afterdrop), lo que puede causar un paro cardíaco."},{"id":"seg-mt-3","pregunta":"¿Qué significa preparar la embarcación \u0027a son de mar\u0027 antes de enfrentar mal tiempo?","respuesta":"Asegurar y trincar todos los objetos sueltos en cubierta e interior, cerrar herméticamente escotillas y portillos, tender líneas de vida, colocar chalecos/arneses y revisar bombas de achique y comunicaciones."},{"id":"seg-mt-4","pregunta":"¿Qué función cumple remolcar cabos largos o un ancla de capa por popa cuando se corre un temporal?","respuesta":"Frena la embarcación al bajar por la cara de las olas grandes, ayudando a mantener la popa alineada con el oleaje y evitando que el barco se atraviese (broaching)."}]}]},{"id":"maniobras","titulo":"Maniobras","descripcion":"Fondeo operativo, rescate Hombre al Agua (MOB), cabuyería, atraque y desatraque, varadura, remolque y toma de rizos.","icono":"anchor","subcategorias":[{"id":"maniobras-fondeo","titulo":"Maniobras Operativas de Fondeo","resumen":"Selección del fondeadero, ejecución paso a paso, comprobación de garreo y maniobra para levar el ancla.","teoria":{"introduccion":"Fondear correctamente implica coordinar gobierno, lectura del viento/corriente y control de la línea de fondeo para que el ancla clave firmemente y la embarcación bornee sin riesgos.","secciones":[{"titulo":"Ejecución paso a paso del fondeo","puntos":["1° Elegir el lugar: verificar resguardo frente al viento actual y pronosticado, buen tenedero, profundidad suficiente en bajamar y círculo de borneo libre de obstáculos u otros barcos.","2° Aproximación: entrar SIEMPRE proa al viento o a la corriente (el factor predominante) a mínima velocidad hasta detener completamente la arrancada sobre el punto elegido.","3° Dar fondo: bajar el ancla de forma controlada hasta tocar fondo (nunca arrojar toda la cadena amontonada encima del ancla, pues se enreda).","4° Filar y afirmar: dejar caer el barco suavemente hacia atrás (o dar un toque muy suave de marcha atrás) mientras se fila de 3 a 5 veces la profundidad (o 5 a 7 con mal tiempo/cabo), afirmar en la bita/cornamusa de proa.","5° Comprobar agarre (hacer cabeza): dar marcha atrás moderada; la línea debe tensarse y el barco frenar sin vibraciones ni desplazamientos. Tomar marcaciones/enfilaciones en tierra y activar la alarma de fondeo del GPS."]},{"titulo":"Garreo y maniobra de levar (izar el ancla)","puntos":["Garreo: ocurre cuando el ancla se desliza por el fondo sin agarrar (se detecta por cambio en las enfilaciones, tirones bruscos en la cadena o deriva en GPS). Solución: filar más cadena si hay espacio o levar y volver a fondear.","Levar ancla: avanzar muy despacio a motor siguiendo la dirección de la cadena (guiado por señales del proel) mientras se cobra sin hacer fuerza excesiva con el malacate; cuando la cadena queda \u0027a pique\u0027 (vertical), despegar el ancla y estibarla firmemente."]}],"formulas":[{"titulo":"Radio de Borneo aproximado","expresion":"Radio de borneo ≈ Longitud filada + Eslora del barco","explicacion":"Todo este círculo alrededor del ancla debe permanecer libre de bajos, rocas y embarcaciones vecinas si el viento o la corriente rotan 360°."}],"mnemotecnias":[{"regla":"Proa al viento · Parar · Bajar (no tirar) · Filar atrás · Comprobar con enfilación","significado":"Secuencia exacta para un fondeo limpio y seguro al primer intento."}]},"flashcards":[{"id":"man-fond-1","pregunta":"¿Con qué orientación respecto al viento o la corriente debe aproximarse la embarcación al punto de fondeo?","respuesta":"Siempre con la PROA al viento o a la corriente (lo que ejerza mayor fuerza sobre el barco), deteniendo completamente la arrancada antes de bajar el ancla."},{"id":"man-fond-2","pregunta":"¿Cómo se comprueba que el ancla \u0027hizo cabeza\u0027 (clavó bien) y no está garreando?","respuesta":"Dando marcha atrás moderada con la cadena afirmada: el barco debe frenarse firmemente sin tirones continuos y las enfilaciones o marcaciones tomadas en tierra deben mantenerse constantes."},{"id":"man-fond-3","pregunta":"¿Qué significa que la cadena del ancla esté \u0027a pique\u0027 al iniciar la maniobra de levar?","respuesta":"Significa que la embarcación avanzó justo por encima del ancla y la cadena cae completamente vertical, posición en la cual es más fácil despegar el ancla del fondo."},{"id":"man-fond-4","pregunta":"¿Por qué no se debe soltar de golpe toda la cadena sobre el ancla al dar fondo?","respuesta":"Porque la cadena cae amontonada encima de las uñas y el cepo del ancla, enredándola e impidiendo que clave en el fondo."}]},{"id":"hombre-al-agua-mob","titulo":"Hombre al Agua (MOB)","resumen":"Reacción inmediata, maniobras de regreso a motor (Williamson / Anderson) y a vela (Quick Stop / En 8), y recogida segura.","teoria":{"introduccion":"La caída de un tripulante al agua es una emergencia crítica donde la pérdida de contacto visual o la hipotermia actúan en minutos. Cada segundo inicial cuenta.","secciones":[{"titulo":"Acciones inmediatas (primeros 5 segundos)","puntos":["1° Gritar \u0027¡HOMBRE AL AGUA POR BABOR/ESTRIBOR!\u0027 para alertar a toda la tripulación.","2° Lanzar de inmediato el salvavidas circular, boya MOB o cualquier elemento flotante (marca la posición incluso si no llega a las manos del náufrago).","3° Designar a un tripulante exclusivo que SEÑALE constantemente al náufrago sin apartar la vista jamás.","4° Presionar el botón MOB en el GPS/plotter y, si hay riesgo de golpe con la hélice, meter la popa hacia el lado opuesto (caer a la banda de caída)."]},{"titulo":"Maniobras de retorno a motor y a vela","puntos":["A motor — Curva de Anderson (giro simple 270°): la más rápida cuando se ve claramente al náufrago; caer todo a la banda de caída hasta completar el retorno.","A motor — Curva de Boutakow / Williamson: ideal con mala visibilidad o de noche; meter todo timón a la banda de caída hasta variar 60° el rumbo, luego todo timón a la banda opuesta hasta quedar en el rumbo exactamente inverso (180°), recorriendo la propia estela.","A vela — Parada rápida (Quick Stop): virar por avante de inmediato sin tocar la escota de foque para quedar al pairo acuartelado muy cerca del náufrago y maniobrar desde allí.","A vela — Maniobra en 8: ponerse al través, alejarse unos largos, virar por avante, caer a sotavento del náufrago y aproximarse en ceñida controlada soltando escotas para llegar casi sin arrancada."]},{"titulo":"Aproximación final y recogida","puntos":["Aproximarse siempre proa al viento a mínima velocidad (quedando a barlovento si hay que protegerlo del oleaje con el casco, o a sotavento en velero pequeño para evitar que el barco derive sobre él según condiciones).","Poner SIEMPRE el motor en PUNTO MUERTO al llegar junto al náufrago para evitar accidentes fatales con la hélice.","Si el náufrago presenta signos de hipotermia severa, intentar izarlo en posición horizontal."]}],"mnemotecnias":[{"regla":"Gritar · Tirar · Señalar · Botón MOB · Maniobrar","significado":"Reflejo instantáneo que evita perder de vista al náufrago entre las olas."},{"regla":"Williamson = 60° a la banda de caída + todo a la opuesta = Rumbo inverso (180°)","significado":"Te devuelve con exactitud sobre tu propia estela cuando no ves al náufrago (noche o niebla)."}]},"flashcards":[{"id":"man-mob-1","pregunta":"Si alguien cae al agua por tu banda de estribor con el motor en marcha, ¿hacia qué banda debés meter el timón inicialmente y por qué?","respuesta":"Hacia ESTRIBOR (la misma banda de caída), porque al girar la proa a estribor la popa y la hélice se apartan hacia babor, alejándose del náufrago."},{"id":"man-mob-2","pregunta":"¿Cuándo es especialmente recomendable aplicar la curva de Williamson (Boutakow) en lugar de una curva simple?","respuesta":"De noche, en niebla o cuando se perdió contacto visual inmediato con el náufrago, ya que devuelve al barco exactamente sobre su propia estela en rumbo inverso (180°)."},{"id":"man-mob-3","pregunta":"¿Cuál es la ventaja principal del método \u0027Quick Stop\u0027 (parada rápida) en un velero ante Hombre al Agua?","respuesta":"Mantiene al velero muy cerca del náufrago desde el primer momento (al virar inmediatamente y quedar al pairo acuartelado), reduciendo el riesgo de perderlo de vista."},{"id":"man-mob-4","pregunta":"¿Qué precaución indispensable debe tomarse con el motor en el instante de acercarse a recoger al náufrago?","respuesta":"Colocar la palanca de mando en PUNTO MUERTO (o apagar el motor) antes de que el náufrago quede cerca de la popa o costado, evitando cualquier riesgo con la hélice."}]},{"id":"cabuyeria-cabos-amarre","titulo":"Cabuyería y Cabos de Amarre","resumen":"Nudos náuticos esenciales para examen y función exacta de cada cabo de amarre en puerto.","teoria":{"introduccion":"Un buen nudo náutico debe ser seguro bajo máxima tensión y fácil de desatar después. Igualmente, disponer correctamente los cabos de amarre protege al barco frente a mareas, vientos y estelas en puerto.","secciones":[{"titulo":"Nudos náuticos fundamentales","puntos":["As de guía (Bowline): forma una gaza fija muy resistente que NO se corre ni se azoca; se desata fácilmente incluso tras soportar grandes esfuerzos (amarras, escotas, rescates).","Ballestrinque: nudo rápido para afirmar un cabo a un poste, pasamanos o candelero (muy usado para colgar defensas); requiere tensión o un cote de seguridad para no aflojarse.","Ocho (Lasca): nudo de tope por excelencia en chicotes de escotas y drizas para impedir que se escapen por poleas o mordazas.","Llano o Rizo: sirve para unir dos cabos de IGUAL mena (diámetro) o tomar rizos en una vela.","Vuelta de escota: sirve para unir dos cabos de DISTINTA mena (puede hacerse doble para mayor seguridad en cabos resbaladizos).","Vuelta de cornamusa: forma correcta de afirmar una amarra en cornamusa (una vuelta completa en la base, ocho cruzado y un último cruce mordido solo si es necesario, sin trabar el chicote)."]},{"titulo":"Cabos de amarre en puerto (amarrado de costado)","puntos":["Largo de proa: sale desde proa hacia adelante en el muelle; impide que el barco se desplace hacia ATRÁS y aleje la proa.","Largo de popa: sale desde popa hacia atrás en el muelle; impide que el barco avance hacia ADELANTE y aleje la popa.","Spring de proa (esprín): sale desde proa hacia ATRÁS en el muelle; impide que el barco avance hacia ADELANTE.","Spring de popa: sale desde popa hacia ADELANTE en el muelle; impide que el barco retroceda hacia ATRÁS.","Traveses (de proa y popa): perpendiculares al muelle; mantienen el costado pegado al muelle (dar seno suficiente si hay amplitud de marea)."]}],"mnemotecnias":[{"regla":"Llano = Igual mena · Vuelta de Escota = Distinta mena","significado":"Pregunta clásica de examen sobre qué nudo elegir según el grosor de los cabos a unir."},{"regla":"Los SPRINGS se cruzan en diagonal y frenan el avance/retroceso paralelo al muelle","significado":"Spring de proa frena hacia adelante; spring de popa frena hacia atrás."}]},"flashcards":[{"id":"man-cab-1","pregunta":"¿Qué nudo debés utilizar para unir dos cabos de distinto diámetro (distinta mena)?","respuesta":"La Vuelta de Escota (simple o doble), ya que el nudo llano puede deslizarse y soltarse cuando los cabos tienen distinto grosor."},{"id":"man-cab-2","pregunta":"¿Por qué el As de Guía es considerado el rey de los nudos náuticos?","respuesta":"Porque crea una gaza fija que no se corre (no ahorca), soporta enormes tensiones y, sin embargo, siempre puede desatarse con facilidad quebrando el seno posterior."},{"id":"man-cab-3","pregunta":"¿Qué movimiento del barco amarrado de costado al muelle impide el \u0027spring de proa\u0027?","respuesta":"El spring de proa (que sale desde la proa hacia atrás en el muelle) impide que la embarcación se desplace hacia ADELANTE."},{"id":"man-cab-4","pregunta":"¿Para qué se utiliza principalmente el nudo Ocho (o lasca) a bordo de un velero?","respuesta":"Como nudo de tope en los chicotes de escotas y drizas para evitar que el cabo se escape por poleas, pastecas o guiacabos."}]},{"id":"maniobras-puerto-desatraque","titulo":"Maniobras de Puerto y Desatraque sin Motor","resumen":"Atraque controlado con viento/corriente, uso táctico de springs en amarra y maniobras de entrada/salida a vela.","teoria":{"introduccion":"El secreto de toda maniobra portuaria segura es la velocidad mínima de gobierno: \u0027nunca te acerques a un muelle más rápido de lo que estarías dispuesto a chocarlo\u0027.","secciones":[{"titulo":"Atraque a motor y uso de springs","puntos":["Preparar defensas, bichero y cabos (largos y springs pasados por fuera de obenques) ANTES de ingresar a la dársena.","Aproximarse al muelle con un ángulo cerrado (20° a 30°), idealmente proa contra la corriente o el viento predominante para mantener mejor control a baja velocidad.","Desatraque con spring de proa (muy útil con viento hacia el muelle o barcos muy pegados adelante y atrás): dejar afirmado SOLO el spring de proa (colocar buena defensa en amura), dar marcha avante muy suave con el timón metido HACIA el muelle → la popa se abrirá limpiamente hacia afuera, permitiendo luego soltar el spring y salir marcha atrás.","Nunca colocar manos ni pies entre el casco y el muelle para frenar la embarcación (usar siempre defensas o bichero)."]},{"titulo":"Atraque y desatraque a vela (sin motor)","puntos":["Evaluar primero la dirección del viento y definir siempre una vía de escape limpia hacia sotavento por si hay que abortar.","Regla esencial para atracar a vela: planificar el tramo final entrando PROA AL VIENTO (en la zona de frenado), dejando las velas flameando (escotas filadas) o arriando el foque con antelación para llegar al muelle perdiendo la arrancada suavemente.","Si el muelle obliga a llegar con viento de popa, reducir superficie al mínimo (solo foque o solo mayor muy filada) con enorme anticipación o fondear antes y acercarse cobrando cabo.","Desatraque a vela: izar velas solo cuando el barco puede orientarse libremente; con viento de proa, acuartelar el foque para hacer caer la proa hacia la banda de salida antes de cazar."]}],"mnemotecnias":[{"regla":"Spring de proa + Avante + Timón al muelle = Popa afuera","significado":"Maniobra maestra para despegar la popa del muelle sin depender de espacio por delante."},{"regla":"A vela en puerto: llegar proa al viento = freno natural","significado":"Aproarse al viento quita potencia a las velas y detiene el barco de forma predecible."}]},"flashcards":[{"id":"man-pto-1","pregunta":"Estás amarrado de costado con barcos muy cerca a proa y popa y viento hacia el muelle. ¿Cómo abrís la popa usando el spring de proa?","respuesta":"Protegiendo bien la amura con defensas, dejás afirmado solo el spring de proa, metés el timón HACIA el muelle y das marcha avante suave: la popa girará abriéndose hacia afuera para luego soltar y salir marcha atrás."},{"id":"man-pto-2","pregunta":"¿Cuál es la dirección ideal de aproximación final al atracar un velero sin motor?","respuesta":"Proa al viento (aproado), con las velas flameando o parcialmente arriadas para usar el propio viento como freno natural y detener la arrancada junto al muelle."},{"id":"man-pto-3","pregunta":"¿Con qué ángulo aproximado conviene acercarse de costado a un muelle al atracar a motor?","respuesta":"En un ángulo cerrado de unos 20° a 30°, a mínima velocidad de gobierno y preferentemente contra la corriente o viento predominante."},{"id":"man-pto-4","pregunta":"Al desatracar a vela con el viento de proa, ¿qué maniobra con el foque ayuda a hacer girar la proa rápidamente hacia la banda de salida?","respuesta":"Acuartelar el foque (cazarlo o sostenerlo hacia la banda de barlovento) para que el viento empuje la proa hacia sotavento en la dirección deseada."}]},{"id":"varadura-remolque","titulo":"Varadura y Maniobra de Remolque","resumen":"Pasos inmediatos tras varar, técnicas para zafar (escora, anclote, marea) y remolque seguro en navegación.","teoria":{"introduccion":"Las varaduras en bancos de arena o barro son frecuentes en el Río de la Plata y Delta. Mantener la calma y aplicar el orden correcto evita daños estructurales al casco y al motor.","secciones":[{"titulo":"Protocolo ante varadura y técnicas para zafar","puntos":["1° Seguridad primero: comprobar que no haya tripulantes lastimados ni vías de agua (revisar sentina y zona de quilla/timón).","2° Motor: no abusar de la marcha atrás a altas revoluciones si levanta barro/arena que pueda tapar la toma de refrigeración del motor.","3° Evaluar la marea y sondear alrededor con bichero/sonda para saber hacia dónde están las aguas más profundas.","4° Reducir calado (en veleros): escorar deliberadamente el barco desplazando la tripulación a una banda o sacando la botavara hacia afuera con peso colgado (en un velero con quilla, escorar reduce notablemente el calado efectivo).","5° Ancla de respeto (anclote): llevar un ancla en bote auxiliar hacia aguas profundas, fondearla y cobrar firme con el molinete mientras se intenta zafar."]},{"titulo":"Maniobra de remolque segura","puntos":["Usar un cabo largo, resistente y elástico (nailon) para amortiguar tirones; regular la longitud para que ambos barcos naveguen \u0027en fase\u0027 (ambos sobre crestas o ambos en senos de ola).","Distribuir el esfuerzo en la proa del remolcado mediante una \u0027pata de gallo\u0027 afirmada en ambas cornamusas de proa (o base del palo en velero), evitando arrancar una única cornamusa.","Iniciar la tracción MUY lentamente hasta tensar el cabo; mantener siempre un cuchillo afilado a mano para cortar en emergencia y alejar a la tripulación de la línea de tiro (efecto látigo si corta el cabo).","El remolcado debe mantener timonel gobernando en la estela del remolcador; si es remolque abarloado (en puerto), colocar abundantes defensas y posicionar la popa del remolcador ligeramente más atrás que la del remolcado para mejor gobierno."]}],"mnemotecnias":[{"regla":"Varadura en velero: Escorar = Menos calado","significado":"Inclinar el barco (con tripulación o peso en la botavara) levanta la quilla unos centímetros clave para zafar del banco."},{"regla":"Remolque: Pata de gallo · Cabo largo en fase · Nadie en la línea de tiro","significado":"Evita arrancar herrajes y previene accidentes graves por latigazo del cabo."}]},"flashcards":[{"id":"man-var-1","pregunta":"¿Qué es lo PRIMERO que debe verificarse inmediatamente después de sufrir una varadura?","respuesta":"El estado de la tripulación y la integridad estanca del casco (revisar sentinas en busca de posibles vías de agua), antes de intentar maniobras bruscas para zafar."},{"id":"man-var-2","pregunta":"¿Cómo se logra reducir el calado de un velero varado en un banco de arena o barro para ayudar a zafarlo?","respuesta":"Escorando el barco deliberadamente (desplazando el peso de la tripulación a una banda o sacando la botavara hacia afuera con peso/driza), lo que eleva verticalmente el extremo inferior de la quilla."},{"id":"man-var-3","pregunta":"¿Cómo debe afirmarse el cabo de remolque en la proa de la embarcación remolcada para no dañar la cubierta?","respuesta":"Mediante una \u0027pata de gallo\u0027 que reparta la tensión entre las dos cornamusas/bitas de proa (o tomando también la base del mástil en un velero), protegiendo los puntos de roce."},{"id":"man-var-4","pregunta":"Durante un remolque con oleaje, ¿cómo conviene regular la longitud del cabo de remolque?","respuesta":"Ajustándola para que ambas embarcaciones naveguen en fase (subiendo juntas a las crestas y bajando juntas a los senos), minimizando los tirones bruscos."}]},{"id":"velamen-toma-rizos","titulo":"Gobierno y Maniobras de Velamen (Toma de Rizos)","resumen":"Rumbos respecto al viento, virada por avante vs trasluchada controlada y secuencia segura de toma de rizos.","teoria":{"introduccion":"El equilibrio vélico permite gobernar el barco con mínimo ángulo de timón y sin escora excesiva. Cuando el viento refresca, reducir trapo a tiempo mantiene la seguridad y a menudo hasta mejora la velocidad.","secciones":[{"titulo":"Rumbos respecto al viento, virada y trasluchada","puntos":["Rumbos de vela (de proa a popa): Ceñida (~40°–45° al viento), Descuartelar (~60°), Través (90°), Aleta/Largo (~120°–150°) y Popa redonda (180°). Dentro de ~45° de proa está la zona muerta (proa al viento).","Virada por avante: cruzar la proa por la línea del viento; maniobra segura donde la vela flamea antes de llenarse por la otra banda.","Trasluchada (virada por redondo): cruzar la popa por la línea del viento; maniobra delicada porque la botavara pasa con fuerza de una banda a otra. Para hacerla segura: cazar la mayor al centro ANTES de cruzar el viento, pasar suavemente y filar escota controladamente por la nueva banda.","Barco ardiente (tiende a orzar al viento): exceso de vela en popa (mayor muy cazada o mucha escora); se corrige filando mayor o tomando un rizo. Barco blando (tiende a arribar): exceso de vela en proa."]},{"titulo":"Toma de rizos (reducción de superficie de la vela mayor)","puntos":["Regla práctica: \u0027En el momento en que te preguntás si conviene tomar un rizo, es momento de tomarlo\u0027.","Secuencia ordenada: 1) Ponerse en rumbo de ceñida abierta/descuartelar (o proa al viento si se usa motor), 2) Cazar ligeramente el amantillo para sostener la botavara, 3) Filar la escota de mayor y la contra (vang) para quitar presión a la vela, 4) Arriar la driza de mayor hasta la marca del rizo, 5) Enganchar el ollao de amura (proa) en el gancho/cabo de rizo, 6) Re-tesar la driza, 7) Cazar firme el amante de rizo de escota (popa), 8) Aflojar amantillo, cazar escota y atar los matafiones del paño sobrante sin apretarlos a la botavara."]}],"mnemotecnias":[{"regla":"Orzar = Acercar proa al viento · Arribar = Alejar proa del viento","significado":"Vocabulario básico de gobierno a vela."},{"regla":"Trasluchada segura: Cazar al centro → Pasar popa → Filar controlado","significado":"Evita el golpe violento de la botavara sobre la tripulación y la jarcia."}]},"flashcards":[{"id":"man-vel-1","pregunta":"¿Por qué una trasluchada involuntaria (por la aleta/popa) es peligrosa y cómo se ejecuta de forma controlada?","respuesta":"Porque la botavara cruza violentamente de banda a banda pudiendo golpear tripulantes o romper el aparejo. Controlada se hace cazando la escota de mayor casi al centro antes de cruzar la popa por el viento y filando suavemente en la nueva amura."},{"id":"man-vel-2","pregunta":"¿Qué significa que un velero tenga tendencia \u0027ardiente\u0027 y cómo se corrige?","respuesta":"Que tiende constantemente a orzar (llevar la proa hacia el viento), exigiendo mucho timón. Se corrige reduciendo escora y presión atrás: filando algo la escota de mayor o tomando un rizo."},{"id":"man-vel-3","pregunta":"Al iniciar la toma de un rizo en la vela mayor, ¿por qué se debe filar la contra (vang) y sostener la botavara con el amantillo antes de bajar la driza?","respuesta":"Para quitar tensión a la baluma y evitar que la botavara caiga sobre el cockpit o la cubierta al aflojar la driza de mayor."},{"id":"man-vel-4","pregunta":"¿Qué diferencia hay entre orzar y arribar?","respuesta":"Orzar es llevar la proa hacia donde viene el viento (achicar el ángulo con el viento); arribar (o caer) es alejar la proa de la dirección del viento."}]}]},{"id":"meteorologia","titulo":"Meteorología","descripcion":"Presión atmosférica, barómetro, masas de aire, frentes, escalas Beaufort/Douglas, vientos locales del Río de la Plata y nubes peligrosas.","icono":"wind","subcategorias":[{"id":"presion-tendencia-barometrica","titulo":"Presión Atmosférica y Tendencia Barométrica","resumen":"Isobaras, centros de alta y baja presión en el Hemisferio Sur, Ley de Buys-Ballot y lectura del barómetro.","teoria":{"introduccion":"El barómetro es el mejor centinela meteorológico a bordo. Más importante que la lectura aislada de presión es la velocidad y dirección del cambio (tendencia barométrica en las últimas 3 horas).","secciones":[{"titulo":"Presión normal, isobaras y centros báricos (Hemisferio Sur)","puntos":["Presión atmosférica estándar a nivel del mar: 1013,2 hPa (hectopascales o milibares), equivalente a 760 mmHg.","Isobaras: líneas que unen puntos de igual presión en una carta sinóptica. Cuanto más juntas estén las isobaras, mayor es el gradiente bárico y MÁS FUERTE es el viento.","Centro de Alta Presión (Anticiclón — A/H): aire descendente, tiempo generalmente bueno y estable. En el Hemisferio Sur el viento gira en sentido ANTIHORARIO y hacia afuera.","Centro de Baja Presión (Ciclón / Depresión — B/L): aire ascendente que forma nubes, lluvia y vientos intensos. En el Hemisferio Sur el viento gira en sentido HORARIO y hacia adentro."]},{"titulo":"Tendencia barométrica y Ley de Buys-Ballot","puntos":["Ley de Buys-Ballot (Hemisferio Sur): si te colocás de cara al viento, el centro de Baja Presión (mal tiempo) se ubica hacia tu IZQUIERDA y ligeramente hacia atrás (aprox. 90°–120°).","Caída lenta (1 a 2 hPa en 3 h): aproximación lejana de depresión o cambio gradual.","Caída moderada a rápida (2 a 4 hPa en 3 h): alerta clara de frente frío o aumento inminente del viento.","Caída brusca (\u003e4 a 5 hPa en 3 h): tormenta fuerte o temporal inminente; buscar refugio de inmediato.","Ascenso rápido tras un mínimo: suele indicar que acaba de pasar un frente frío (pueden mantenerse ráfagas fuertes al inicio antes de mejorar)."]}],"formulas":[{"titulo":"Referencia barométrica estándar","expresion":"P₀ = 1013,2 hPa = 760 mmHg | Alerta crítica: ΔP ≤ −3 hPa en 3 horas","explicacion":"Registrar la presión cada 3 horas en el libro de bitácora permite detectar tendencias antes de ver nubes en el horizonte."}],"mnemotecnias":[{"regla":"Hemisferio Sur: Alta = Antihoraria · Baja = Horaria (reloj)","significado":"Fácil de recordar: \u0027A\u0027 de Alta coincide con \u0027A\u0027 de Antihorario en el Hemisferio Sur."},{"regla":"Presión que baja rápido → Viento que sube rápido","significado":"Una caída barométrica pronunciada en pocas horas siempre anticipa viento fuerte."}]},"flashcards":[{"id":"met-pres-1","pregunta":"En el Hemisferio Sur, ¿en qué sentido gira el viento alrededor de un centro de Baja Presión y en cuál alrededor de una Alta Presión?","respuesta":"Alrededor de una Baja Presión gira en sentido HORARIO (convergiendo hacia adentro); alrededor de una Alta Presión gira en sentido ANTIHORARIO (divergiendo hacia afuera)."},{"id":"met-pres-2","pregunta":"Según la Ley de Buys-Ballot en el Hemisferio Sur, si te ponés de frente al viento, ¿hacia qué lado queda el centro de Baja Presión?","respuesta":"Hacia tu IZQUIERDA (y ligeramente hacia atrás, entre 90° y 120° a tu izquierda)."},{"id":"met-pres-3","pregunta":"En una carta meteorológica sinóptica, ¿qué indica encontrar isobaras muy juntas entre sí?","respuesta":"Indica un fuerte gradiente barométrico (cambio brusco de presión en poca distancia), lo que genera vientos muy intensos."},{"id":"met-pres-4","pregunta":"¿Qué valor tiene la presión atmosférica normal al nivel del mar y qué señala una caída de 4 hPa en 3 horas?","respuesta":"La presión normal es 1013,2 hPa. Una caída de 4 hPa en 3 horas indica la aproximación rápida de un frente frío o depresión intensa con vientos fuertes o tormenta inminente."}]},{"id":"masas-frentes-escalas","titulo":"Masas de Aire, Frentes y Escalas (Beaufort / Douglas)","resumen":"Frentes fríos, cálidos y ocluidos, comportamiento del viento al paso frontal, Escala Beaufort y Escala Douglas.","teoria":{"introduccion":"La interacción entre masas de aire con distinta temperatura y humedad genera frentes atmosféricos. Conocer su estructura y las escalas internacionales de viento y oleaje permite interpretar correctamente los pronósticos.","secciones":[{"titulo":"Frentes fríos, cálidos y ocluidos","puntos":["Frente Frío (línea azul con triángulos): la masa de aire frío y denso avanza en cuña levantando bruscamente el aire cálido → nubes de desarrollo vertical (Cumulonimbus), chubascos intensos pero relativamente breves, ráfagas fuertes, rotación brusca del viento (al Sudoeste en nuestra región), descenso térmico y posterior ascenso de presión.","Frente Cálido (línea roja con semicírculos): el aire cálido asciende lentamente sobre una cuña fría → secuencia extensa de nubes estratiformes (Cirrus → Cirrostratus → Altostratus → Nimbostratus), lluvias persistentes y reducción progresiva de visibilidad.","Frente Ocluido (línea violeta alternando triángulos y semicírculos): ocurre cuando un frente frío, más veloz, alcanza al frente cálido elevando por completo la masa de aire cálido."]},{"titulo":"Escala Beaufort (viento) y Escala Douglas (mar)","puntos":["Escala Beaufort: clasifica la fuerza del viento del 0 (Calma, \u003c1 kt) al 12 (Huracán, ≥64 kt) observando su efecto sobre la superficie del mar.","Referencias útiles de Beaufort: F3 (7–10 kt, primeros borreguillos aislados), F4 (11–16 kt, brisa moderada ideal para navegar), F5 (17–21 kt, brisa fresca con muchos borreguillos), F6 (22–27 kt, viento fuerte, tomar rizos), F7 (28–33 kt, viento muy fuerte), F8 (34–40 kt, temporal).","Escala Douglas: clasifica el estado del mar según la altura significativa de las olas, desde grado 0 (Calma / Llana, 0 m) y grado 3 (Marejadilla, 0,5–1,25 m) hasta grado 9 (Enorme, \u003e14 m)."]}],"formulas":[{"titulo":"Conversión rápida de velocidades de viento","expresion":"1 Nudo (kt) = 1,852 km/h  |  km/h ÷ 1,852 ≈ Nudos","explicacion":"Ejemplo práctico: un pronóstico de 37 km/h equivale aproximadamente a 20 nudos (Beaufort 5)."}],"mnemotecnias":[{"regla":"Frente Frío = Rápido, vertical (Cb) y violento · Frente Cálido = Lento, plano (Stratus) y largo","significado":"Resume el contraste clásico entre ambos frentes en tipo de nubes, duración de lluvia y ráfagas."},{"regla":"Beaufort mide Viento (0–12) · Douglas mide Olas (0–9)","significado":"Dos escalas distintas que siempre aparecen juntas en los boletines marítimos."}]},"flashcards":[{"id":"met-fr-1","pregunta":"¿Qué tipo de nubes y precipitaciones caracteriza al paso de un Frente Frío frente a un Frente Cálido?","respuesta":"El Frente Frío genera nubes de gran desarrollo vertical (Cumulonimbus), chubascos intensos pero breves y ráfagas fuertes; el Frente Cálido produce nubes estratiformes (Ci→Cs→As→Ns) con lluvias débiles a moderadas pero prolongadas."},{"id":"met-fr-2","pregunta":"¿Qué mide la Escala Beaufort y qué mide la Escala Douglas?","respuesta":"La Escala Beaufort mide la intensidad del viento (de 0 a 12); la Escala Douglas mide el estado del mar según la altura de las olas (de 0 a 9)."},{"id":"met-fr-3","pregunta":"¿A cuántos nudos aproximados equivale un viento de Fuerza 6 en la Escala Beaufort y qué acción sugiere a bordo de un velero?","respuesta":"Equivale a 22–27 nudos (aprox. 40–50 km/h, viento fuerte con abundantes crestas blancas y espuma). Sugiere reducir superficie vélica (tomar rizos) y extremar precauciones."},{"id":"met-fr-4","pregunta":"¿Cómo se representa gráficamente un frente frío y un frente cálido en una carta sinóptica?","respuesta":"El frente frío se representa con una línea azul con triángulos apuntando hacia donde avanza; el frente cálido con una línea roja con semicírculos en el sentido de avance."}]},{"id":"vientos-locales-rio-plata","titulo":"Dinámica Local de Vientos del Río de la Plata (Sudestada, Pampero y Virazón)","resumen":"Génesis, señales previas y efectos sobre el oleaje y el nivel del agua del Pampero, la Sudestada y la brisa de virazón.","teoria":{"introduccion":"El Río de la Plata es un estuario amplio y somero donde los vientos locales dominan tanto el estado del oleaje (ola corta y rompiente por poca profundidad) como el nivel real del agua.","secciones":[{"titulo":"Pampero (Sudoeste — SW)","puntos":["Origen: ingreso de una masa de aire polar fría y seca tras el paso de un frente frío.","Señales previas: viento del Norte/Noroeste cálido y húmedo, presión en descenso marcado, formación de nubosidad oscura en el cuadrante SW (nube rolo o arco de tormenta).","Comportamiento: rotación brusca al SW con ráfagas muy intensas y descenso abrupto de temperatura. Se llama \u0027Pampero sucio\u0027 si llega con tormenta eléctrica/lluvia, y \u0027Pampero limpio\u0027 cuando despeja rápido con aire seco y alta visibilidad.","Efecto en el río: empuja el agua hacia el océano provocando fuertes BAJANTES (alto riesgo de varadura en bancos y canales de acceso)."]},{"titulo":"Sudestada (Sudeste — SE)","puntos":["Origen: combinación de un centro de baja presión sobre el litoral/norte de Uruguay y un anticiclón en el Atlántico sur que canalizan aire frío y húmedo desde el Sudeste.","Comportamiento: viento persistente (puede durar 1 a 3 días), cielo cubierto, lluvias o lloviznas continuas y ola muy corta, empinada e incómoda por la escasa profundidad del estuario.","Efecto en el río: actúa como un tapón hidráulico que impide el desagüe natural del Río de la Plata, generando grandes CRECIDAS e inundaciones costeras."]},{"titulo":"Virazón y Terral (brisas térmicas diarias)","puntos":["Virazón (brisa de agua a tierra): durante tardes soleadas con poco viento sinóptico, la tierra se calienta más rápido que el agua; el aire cálido sube sobre la costa y succiona aire más fresco desde el río hacia la costa (en la costa argentina sopla del E/SE a partir del mediodía/tarde y suele calmar al atardecer).","Terral (brisa nocturna de tierra a agua): por la noche la tierra se enfría más rápido que el agua e invierte suavemente el flujo desde la costa hacia el río."]}],"mnemotecnias":[{"regla":"Sudestada = Sube el río (SE húmedo) · Pampero = Pone seco y baja el río (SW frío)","significado":"Efecto contrario exacto sobre el nivel del Río de la Plata."},{"regla":"Virazón = Viento de tarde desde el agua hacia la costa caliente","significado":"Aire cálido sube en tierra → entra brisa fresca del río por la tarde."}]},"flashcards":[{"id":"met-loc-1","pregunta":"¿Qué efecto produce el Pampero y cuál la Sudestada sobre el nivel de agua del Río de la Plata?","respuesta":"El Pampero (SW) retira el agua hacia el mar causando fuertes BAJANTES (riesgo de varadura). La Sudestada (SE) impide el desagüe y apila agua contra la costa provocando grandes CRECIDAS."},{"id":"met-loc-2","pregunta":"¿Qué señales previas suelen anunciar la llegada de un Pampero?","respuesta":"Viento previo del Norte/Noroeste cálido y húmedo, descenso sostenido o brusco del barómetro y la aparición de un frente de nubes oscuras (cumulonimbus o nube en arco) avanzando desde el Sudoeste."},{"id":"met-loc-3","pregunta":"¿Qué mecanismo físico produce la Virazón en las tardes soleadas de primavera y verano?","respuesta":"El calentamiento diferencial: la tierra se calienta mucho más rápido que el agua, el aire cálido asciende sobre la costa creando una baja térmica local y entra aire más fresco desde el río hacia tierra."},{"id":"met-loc-4","pregunta":"¿Por qué el oleaje del Río de la Plata durante una Sudestada resulta especialmente incómodo y peligroso para embarcaciones deportivas?","respuesta":"Porque la escasa profundidad del estuario y el viento persistente del SE a favor del eje del río generan una ola muy corta, empinada y rompiente que golpea con gran frecuencia el casco."}]},{"id":"nubes-fenomenos-peligrosos","titulo":"Tipos de Nubes y Fenómenos Peligrosos","resumen":"Clasificación por pisos de altura, Cumulonimbus y frente de ráfaga, niebla de advección y protección ante tormentas eléctricas.","teoria":{"introduccion":"El cielo anticipa los cambios atmosféricos antes que muchos pronósticos locales. Distinguir nubes inofensivas de formaciones convectivas peligrosas o bancos de niebla es esencial para decidir a tiempo.","secciones":[{"titulo":"Familias de nubes por altura","puntos":["Altas (\u003e6.000 m, cristales de hielo): Cirrus (Ci, fibrosas \u0027colas de caballo\u0027), Cirrostratus (Cs, velo blanquecino que forma halo solar/lunar) y Cirrocumulus (Cc). Cuando Cirrus aumentan y se espesan en Cs suelen anunciar frente en 12–24 horas.","Medias (2.000 a 6.000 m): Altostratus (As, manto gris que apaga el sol) y Altocumulus (Ac, borreguitos medios).","Bajas (\u003c2.000 m): Stratus (St, capas bajas grises), Stratocumulus (Sc) y Nimbostratus (Ns, gris oscura de lluvia continua y prolongada).","Desarrollo Vertical: Cumulus (Cu, de buen tiempo cuando son pequeños y aislados) y Cumulonimbus (Cb, nube gigante de tormenta con cima plana en forma de yunque)."]},{"titulo":"Fenómenos meteorológicos peligrosos para el navegante","puntos":["Cumulonimbus (Cb) y frente de ráfaga (nube rolo / arcus): provocan microrráfagas violentas (downbursts), rotación súbita del viento, granizo, pérdida de visibilidad y rayos. Al avistar una nube rolo acercándose, arriar velas o rizar de inmediato y ponerse chalecos.","Tormenta eléctrica a bordo: mantenerse lejos de mástil, obenques y partes metálicas; no usar VHF durante la descarga directa (desconectar electrónica no esencial si es posible) y buscar resguardo en puerto.","Niebla: nube a ras del agua que reduce la visibilidad por debajo de 1 km. En el Río de la Plata predomina la niebla de ADVECCIÓN (aire cálido y húmedo desplazándose sobre agua fría). Exige velocidad de seguridad, señales acústicas de niebla (Regla 35) y vigilancia extrema."]}],"mnemotecnias":[{"regla":"Cirro = Arriba (hielo) · Alto = Medio · Nimbo = Lluvia · Cumulonimbus = Peligro","significado":"Los prefijos latinos revelan inmediatamente la altura y el riesgo de cualquier nube."},{"regla":"Nube rolo / yunque en el horizonte = Rizar y chalecos YA","significado":"No esperar a que llegue la primera ráfaga para bajar velas."}]},"flashcards":[{"id":"met-nub-1","pregunta":"¿Qué indica la aparición de un halo alrededor del sol o la luna producido por nubes Cirrostratus tras el avance de Cirrus?","respuesta":"Suele indicar la aproximación de un sistema frontal (frente cálido o depresión) con deterioro del tiempo y lluvias probables dentro de las próximas 12 a 24 horas."},{"id":"met-nub-2","pregunta":"¿Qué fenómeno peligroso anuncia una \u0027nube rolo\u0027 o arco oscuro bajo en la base delantera de un Cumulonimbus?","respuesta":"Un frente de ráfaga (gust front): la llegada inminente de ráfagas de viento muy violentas y un cambio brusco de dirección del viento antes o junto con la lluvia."},{"id":"met-nub-3","pregunta":"¿Cómo se forma la niebla de advección, muy común en el Río de la Plata y costas marítimas?","respuesta":"Cuando una masa de aire cálido y húmedo se desplaza horizontalmente sobre una superficie de agua más fría, enfriándose por debajo de su punto de rocío y condensando vapor a ras del agua."},{"id":"met-nub-4","pregunta":"¿Qué precauciones deben tomarse a bordo si sorprende una tormenta eléctrica intensa en navegación?","respuesta":"Evitar contacto con mástil, obenques, estays y pasamanos metálicos, permanecer en el interior protegido si hay cabina, reducir velas y desconectar equipos electrónicos no indispensables (manteniendo precaución al operar radio/antena)."}]}]}]};

  if (window.HorizonteAuth) {
    window.HorizonteAuth.onAuthReady(() => {
      iniciar();
    });
    window.HorizonteAuth.onSignOut(() => {
      state.dominadas.clear();
      if (state.datosCargados) {
        actualizarResumenGlobal();
      }
    });
  } else {
    iniciar();
  }
})();
