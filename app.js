(() => {
  "use strict";

  const STORAGE_KEY = "horizonte_nautico_v2_dominadas";
  const PREV_SCORES_PREFIX = "horizonte_nautico_prev_scores_";
  const FALLADAS_PREFIX = "horizonte_nautico_falladas_";
  const ULTIMO_TEMA_PREFIX = "horizonte_nautico_ultimo_tema_";
  const REVIEW_DATES_PREFIX = "horizonte_nautico_review_dates_";
  const STUDY_DAYS_PREFIX = "horizonte_nautico_study_days_";
  const PREF_AUTO_AVANCE_PRACTICA_KEY = "horizonte_nautico_pref_auto_avance_practica_v1";
  const PREF_AUTO_AVANCE_SIMULACRO_KEY = "horizonte_nautico_pref_auto_avance_simulacro_v1";
  const REPASO_DIAS_UMBRAL = 14;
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
    vistaActual: "home", // "home" | "estudio" | "planificador" | "entrenamiento"
    filtroNivel: "todos", // estrictamente derivado del perfil ("timonel" | "todos")
    categoriaActivaId: null,
    subcategoriaActivaPorCat: new Map(), // catId -> subId
    modoActivo: "apunte", // "apunte" | "practica"
    soloFalladasSub: false,
    mazos: new Map(), // subId -> array de preguntas
    indiceTarjeta: new Map(), // subId -> índice actual
    cardMetaById: new Map(), // cardId -> { categoryId, subcategoryId }
    opcionesOrdenadas: new Map(), // cardId -> [{ clave, texto, esCorrecta }]
    bancosOrdenados: new Map(), // cardId -> array estable de palabras para etiquetado
    respuestasSesion: new Map(), // cardId -> resultado de la sesión
    resumenSubcategoria: new Set(), // subId mostrando resumen de fin de intento
    pistasAbiertas: new Set(), // cardId con banco de palabras visible
    ultimoInputEtiquetado: null,
    lightbox: {
      abierto: false,
      src: "",
      caption: "",
      escala: 1
    },
    buscadorAbierto: false,
    buscadorIdx: -1,
    subnavAbierta: false,
    subnavHoverCatId: null,
    subnavCloseTimer: null,
    dominadas: new Set(),
    falladas: new Set(),
    fechasRepaso: new Map(), // cardId -> timestampMs del último acierto
    diasEstudio: new Set(), // "YYYY-MM-DD" días con actividad de estudio
    prevScores: new Map(), // subId -> { pct, dominadas, total, fecha }
    ultimoTema: null, // { catId, subId, titulo }
    autoAvancePractica: true,
    autoAvanceSimulacro: false,
    autoAvanceTimerId: null,
    entrenamiento: {
      tipo: null, // "simulacro" | "falladas"
      fase: "setup", // "setup" | "activo" | "resultado"
      cantidad: 30,
      minutos: 45,
      preguntas: [],
      opcionesMap: new Map(),
      respuestas: new Map(),
      dudosas: new Set(),
      indice: 0,
      inicioMs: 0,
      restanteSeg: 0,
      timerId: null
    },
    eventosRegistrados: false,
    datosCargados: false
  };

  // Referencias al DOM
  const dom = {
    logoInicio: document.getElementById("logo-inicio"),
    navCategoriasWrapper: document.getElementById("nav-categorias-wrapper"),
    navCategorias: document.getElementById("nav-categorias"),
    subnavBarWrapper: document.getElementById("subnav-bar-wrapper"),
    progresoGlobalWrap: document.getElementById("progreso-global-wrap"),
    progresoGlobalBtn: document.getElementById("progreso-global"),
    progresoGlobalTexto: document.getElementById("progreso-global-texto"),
    progresoGlobalPct: document.getElementById("progreso-global-pct"),
    progresoGlobalBar: document.getElementById("progreso-global-bar"),
    progresoPopover: document.getElementById("progreso-popover"),
    progresoPopoverCurso: document.getElementById("progreso-popover-curso"),
    progresoPopoverRacha: document.getElementById("progreso-popover-racha"),
    progresoPopoverLista: document.getElementById("progreso-popover-lista"),
    btnPopoverFalladas: document.getElementById("btn-popover-falladas"),
    btnPopoverRepaso: document.getElementById("btn-popover-repaso"),
    btnPopoverSimulacro: document.getElementById("btn-popover-simulacro"),
    btnPopoverReiniciarTodo: document.getElementById("btn-popover-reiniciar-todo"),
    btnDropdownReiniciarTodo: document.getElementById("btn-dropdown-reiniciar-todo"),
    prefAutoAvancePractica: document.getElementById("pref-auto-avance-practica"),
    prefAutoAvanceSimulacro: document.getElementById("pref-auto-avance-simulacro"),
    btnHeroContinuar: document.getElementById("btn-hero-continuar"),
    btnHeroSimulacro: document.getElementById("btn-hero-simulacro"),
    btnHeroFalladas: document.getElementById("btn-hero-falladas"),
    heroFalladasCount: document.getElementById("hero-falladas-count"),
    btnHeroRepaso: document.getElementById("btn-hero-repaso"),
    heroRepasoCount: document.getElementById("hero-repaso-count"),
    resumenCatalogo: document.getElementById("resumen-catalogo"),
    vistaHome: document.getElementById("vista-home"),
    estudioPanel: document.getElementById("estudio-panel"),
    planificadorPanel: document.getElementById("planificador-panel"),
    entrenamientoPanel: document.getElementById("entrenamiento-panel"),
    entrenamientoBody: document.getElementById("entrenamiento-body"),
    entrenamientoBadgeMeta: document.getElementById("entrenamiento-badge-meta"),
    btnEntrenamientoVolver: document.getElementById("btn-entrenamiento-volver"),
    btnVolverInicio: document.getElementById("btn-volver-inicio"),
    exportPdfMenu: document.getElementById("export-pdf-menu"),
    btnExportarPdf: document.getElementById("btn-exportar-pdf"),
    btnExportarPdfTexto: document.getElementById("btn-exportar-pdf-texto"),
    exportPdfDropdown: document.getElementById("export-pdf-dropdown"),
    btnExportCatPerfil: document.getElementById("btn-export-cat-perfil"),
    btnExportCatTodo: document.getElementById("btn-export-cat-todo"),
    btnExportProgPerfil: document.getElementById("btn-export-programa-perfil"),
    btnExportProgTodo: document.getElementById("btn-export-programa-todo"),
    exportOptPerfilTitulo: document.getElementById("export-opt-perfil-titulo"),
    exportOptPerfilDesc: document.getElementById("export-opt-perfil-desc"),
    exportOptTodoTitulo: document.getElementById("export-opt-todo-titulo"),
    exportOptProgPerfilTitulo: document.getElementById("export-opt-prog-perfil-titulo"),
    categoriasGrid: document.getElementById("categorias-grid"),
    avisoLocal: document.getElementById("aviso-local"),
    cerrarAviso: document.getElementById("cerrar-aviso"),
    estadoCargaWrapper: document.getElementById("estado-carga-wrapper"),
    estadoCarga: document.getElementById("estado-carga"),
    workspace: document.getElementById("workspace-estudio"),
    modoTabs: document.querySelector(".modo-tabs"),
    categoriaActivaProgreso: document.getElementById("categoria-activa-progreso"),
    subcategoriasBar: document.getElementById("subcategorias-bar"),
    subcategoriaBreadcrumb: document.getElementById("subcategoria-breadcrumb"),
    subcategoriaTitulo: document.getElementById("subcategoria-titulo"),
    subcategoriaResumen: document.getElementById("subcategoria-resumen"),
    tabApunte: document.getElementById("tab-apunte"),
    tabPractica: document.getElementById("tab-practica"),
    tabLaboratorio: document.getElementById("tab-laboratorio"),
    vistaApunte: document.getElementById("vista-apunte"),
    vistaMeteoAsistente: document.getElementById("vista-meteo-asistente"),
    vistaPractica: document.getElementById("vista-practica"),
    vistaLaboratorio: document.getElementById("vista-laboratorio"),
    btnIrLaboratorio: document.getElementById("btn-ir-laboratorio"),
    apunteDerroterosRoot: document.getElementById("apunte-derroteros-root"),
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
    flashcardAnterior: document.getElementById("flashcard-anterior"),
    btnSoloFalladas: document.getElementById("btn-solo-falladas"),
    subFalladasCount: document.getElementById("sub-falladas-count"),
    btnAtajosInfo: document.getElementById("btn-atajos-info"),
    atajosPopover: document.getElementById("atajos-popover"),
    progresoFill: document.getElementById("progreso-fill"),
    quizCard: document.getElementById("quiz-card"),
    quizCardBody: document.getElementById("quiz-card-body"),
    quizFeedbackLeftSlot: document.getElementById("quiz-feedback-left-slot"),
    quizColAnswers: document.querySelector("#quiz-card-body .quiz-col-answers"),
    quizCardFooter: document.querySelector("#quiz-card .quiz-card-footer"),
    btnMarcarRepaso: document.getElementById("btn-marcar-repaso"),
    quizTipoBadge: document.getElementById("quiz-tipo-badge"),
    quizNivelBadge: document.getElementById("quiz-nivel-badge"),
    quizEstadoBadge: document.getElementById("quiz-estado-badge"),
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
    quizResumen: document.getElementById("quiz-resumen"),
    btnAnterior: document.getElementById("btn-anterior"),
    btnSiguiente: document.getElementById("btn-siguiente"),
    btnFinalizarIntento: document.getElementById("btn-finalizar-intento"),
    btnMezclar: document.getElementById("btn-mezclar"),
    btnReiniciar: document.getElementById("btn-reiniciar"),
    quizControles: document.querySelector("#vista-practica .quiz-controles"),
    indicadores: document.getElementById("flashcard-indicadores"),
    // Buscador global y Lightbox
    btnGlobalSearch: document.getElementById("btn-global-search"),
    searchModal: document.getElementById("global-search-modal"),
    searchInput: document.getElementById("global-search-input"),
    searchClose: document.getElementById("global-search-close"),
    searchMeta: document.getElementById("global-search-meta"),
    searchResults: document.getElementById("global-search-results"),
    lightboxModal: document.getElementById("img-lightbox-modal"),
    lightboxStage: document.getElementById("lightbox-stage"),
    lightboxImg: document.getElementById("lightbox-img"),
    lightboxCaption: document.getElementById("lightbox-caption"),
    lightboxZoomIn: document.getElementById("lightbox-zoom-in"),
    lightboxZoomOut: document.getElementById("lightbox-zoom-out"),
    lightboxZoomReset: document.getElementById("lightbox-zoom-reset"),
    lightboxDownload: document.getElementById("lightbox-download"),
    lightboxClose: document.getElementById("lightbox-close"),
    btnFeedbackCard: document.getElementById("btn-feedback-card"),
    btnFooterFeedback: document.getElementById("btn-footer-feedback"),
    feedbackModal: document.getElementById("feedback-modal"),
    feedbackClose: document.getElementById("feedback-modal-close"),
    feedbackForm: document.getElementById("feedback-form"),
    feedbackContextoPill: document.getElementById("feedback-contexto-pill"),
    feedbackTipo: document.getElementById("feedback-tipo"),
    feedbackMensaje: document.getElementById("feedback-mensaje"),
    feedbackStatus: document.getElementById("feedback-status"),
    btnFeedbackEnviar: document.getElementById("btn-feedback-enviar"),
    btnFeedbackCopiar: document.getElementById("btn-feedback-copiar")
  };

  function esModoInvitado() {
    return Boolean(window.HorizonteAuth?.isGuest?.());
  }

  function obtenerUserKey() {
    return window.HorizonteAuth?.getUser?.()?.id || "anon";
  }

  function claveDiaLocal(fecha = new Date()) {
    const y = fecha.getFullYear();
    const m = String(fecha.getMonth() + 1).padStart(2, "0");
    const d = String(fecha.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function cargarDatosLocalesUsuario() {
    const uid = obtenerUserKey();
    state.prevScores.clear();
    state.falladas.clear();
    state.fechasRepaso.clear();
    state.diasEstudio.clear();
    state.ultimoTema = null;
    if (esModoInvitado()) return;
    try {
      const rawPrev = window.localStorage.getItem(`${PREV_SCORES_PREFIX}${uid}`);
      if (rawPrev) {
        const obj = JSON.parse(rawPrev);
        if (obj && typeof obj === "object") {
          Object.entries(obj).forEach(([k, v]) => {
            if (v && typeof v === "object") {
              const pct = Number(v.pct);
              const dominadas = Number(v.dominadas);
              const total = Number(v.total);
              if (Number.isFinite(pct) && Number.isFinite(dominadas) && Number.isFinite(total)) {
                state.prevScores.set(k, {
                  pct: Math.round(pct),
                  dominadas: Math.max(0, Math.round(dominadas)),
                  total: Math.max(0, Math.round(total))
                });
              }
            }
          });
        }
      }
      const rawFall = window.localStorage.getItem(`${FALLADAS_PREFIX}${uid}`);
      if (rawFall) {
        const arr = JSON.parse(rawFall);
        if (Array.isArray(arr)) arr.forEach((id) => state.falladas.add(id));
      }
      const rawUlt = window.localStorage.getItem(`${ULTIMO_TEMA_PREFIX}${uid}`);
      if (rawUlt) {
        const parsed = JSON.parse(rawUlt);
        if (parsed && parsed.catId && parsed.subId) state.ultimoTema = parsed;
      }
      const rawRev = window.localStorage.getItem(`${REVIEW_DATES_PREFIX}${uid}`);
      if (rawRev) {
        const obj = JSON.parse(rawRev);
        if (obj && typeof obj === "object") {
          Object.entries(obj).forEach(([k, v]) => {
            if (Number.isFinite(Number(v))) state.fechasRepaso.set(k, Number(v));
          });
        }
      }
      const rawDias = window.localStorage.getItem(`${STUDY_DAYS_PREFIX}${uid}`);
      if (rawDias) {
        const arr = JSON.parse(rawDias);
        if (Array.isArray(arr)) arr.forEach((d) => state.diasEstudio.add(String(d)));
      }
    } catch {
      // Ignorar si storage no está disponible
    }
  }

  function limpiarDatosLocalesUsuario(userId) {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      if (userId) {
        window.localStorage.removeItem(`${PREV_SCORES_PREFIX}${userId}`);
        window.localStorage.removeItem(`${FALLADAS_PREFIX}${userId}`);
        window.localStorage.removeItem(`${ULTIMO_TEMA_PREFIX}${userId}`);
        window.localStorage.removeItem(`${REVIEW_DATES_PREFIX}${userId}`);
        window.localStorage.removeItem(`${STUDY_DAYS_PREFIX}${userId}`);
      }
    } catch {
      // Ignorar si storage no está disponible
    }
  }

  function guardarFechasRepaso() {
    if (esModoInvitado()) return;
    try {
      const obj = {};
      state.fechasRepaso.forEach((ts, id) => {
        obj[id] = ts;
      });
      window.localStorage.setItem(`${REVIEW_DATES_PREFIX}${obtenerUserKey()}`, JSON.stringify(obj));
    } catch {}
  }

  function guardarDiasEstudio() {
    if (esModoInvitado()) return;
    try {
      const recientes = [...state.diasEstudio].sort().slice(-90);
      window.localStorage.setItem(`${STUDY_DAYS_PREFIX}${obtenerUserKey()}`, JSON.stringify(recientes));
    } catch {}
  }

  function registrarActividadEstudio(cardId, esCorrecta) {
    state.diasEstudio.add(claveDiaLocal(new Date()));
    guardarDiasEstudio();
    if (cardId && esCorrecta) {
      state.fechasRepaso.set(cardId, Date.now());
      guardarFechasRepaso();
    }
  }

  function sembrarFechasRepasoIniciales() {
    let cambio = false;
    const ahora = Date.now();
    state.dominadas.forEach((id) => {
      if (!state.fechasRepaso.has(id)) {
        state.fechasRepaso.set(id, ahora);
        cambio = true;
      }
    });
    if (cambio) guardarFechasRepaso();
  }

  function calcularRachaSemanal() {
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const letras = ["D", "L", "M", "X", "J", "V", "S"];
    const ultimos7 = [];
    let activosSemana = 0;
    for (let i = 6; i >= 0; i--) {
      const f = new Date(hoy.getTime() - i * 86400000);
      const key = claveDiaLocal(f);
      const done = state.diasEstudio.has(key);
      if (done) activosSemana += 1;
      ultimos7.push({ letra: letras[f.getDay()], done, esHoy: i === 0 });
    }
    // Racha consecutiva terminando hoy o ayer
    let racha = 0;
    const hoyKey = claveDiaLocal(hoy);
    let offset = state.diasEstudio.has(hoyKey) ? 0 : 1;
    while (offset < 90) {
      const f = new Date(hoy.getTime() - offset * 86400000);
      if (state.diasEstudio.has(claveDiaLocal(f))) {
        racha += 1;
        offset += 1;
      } else {
        break;
      }
    }
    return { racha, activosSemana, ultimos7 };
  }

  function obtenerRepasoEspaciadoGlobal() {
    const ahora = Date.now();
    const umbralMs = REPASO_DIAS_UMBRAL * 86400000;
    const todas = [];
    const vencidas = [];
    state.categorias.forEach((cat) => {
      cat.subcategorias.forEach((sub) => {
        obtenerFlashcardsFiltradas(sub).forEach((card) => {
          if (card.tipo === "etiquetado") return;
          if (!state.dominadas.has(card.id)) return;
          const ts = state.fechasRepaso.get(card.id) || ahora;
          const dias = Math.floor((ahora - ts) / 86400000);
          const item = { card, cat, sub, ts, dias };
          todas.push(item);
          if (ahora - ts >= umbralMs) {
            vencidas.push(item);
          }
        });
      });
    });
    todas.sort((a, b) => a.ts - b.ts);
    vencidas.sort((a, b) => a.ts - b.ts);
    return {
      vencidas,
      seleccion: vencidas.length ? vencidas.slice(0, 20) : todas.slice(0, 12),
      totalDominadas: todas.length
    };
  }

  function guardarPrevScores() {
    if (esModoInvitado()) return;
    try {
      const obj = {};
      state.prevScores.forEach((v, k) => {
        obj[k] = v;
      });
      window.localStorage.setItem(`${PREV_SCORES_PREFIX}${obtenerUserKey()}`, JSON.stringify(obj));
    } catch {}
  }

  function guardarFalladas() {
    if (esModoInvitado()) return;
    try {
      window.localStorage.setItem(`${FALLADAS_PREFIX}${obtenerUserKey()}`, JSON.stringify([...state.falladas]));
    } catch {}
  }

  function guardarUltimoTema(cat, sub) {
    if (!cat || !sub) return;
    state.ultimoTema = { catId: cat.id, subId: sub.id, titulo: sub.titulo };
    if (!esModoInvitado()) {
      try {
        window.localStorage.setItem(`${ULTIMO_TEMA_PREFIX}${obtenerUserKey()}`, JSON.stringify(state.ultimoTema));
      } catch {}
    }
    actualizarBotonesHero();
  }

  function cargarProgresoGuardado() {
    if (esModoInvitado()) return;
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
    if (esModoInvitado()) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...state.dominadas]));
    } catch {
      // Ignorar si el navegador restringe almacenamiento local.
    }
  }

  async function cargarDatos() {
    const response = await fetch("datos.json?v=22");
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

    const normalizadas = origen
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

    // Sumar subcategoría interactiva: Asistente Meteorológico a 15 Días en Meteorología
    const catMeteo = normalizadas.find((c) => c.id === "meteorologia");
    if (catMeteo && !catMeteo.subcategorias.some((s) => s.id === "asistente-meteo-15-dias")) {
      catMeteo.subcategorias.push({
        id: "asistente-meteo-15-dias",
        titulo: "Asistente 15 Días (En Vivo)",
        resumen:
          "Mapa Windy con isobaras, tabla meteorológica estilo Windguru a 15 días y análisis didáctico de fenómenos para tu zona de navegación predeterminada.",
        tipoEspecial: "meteo15",
        teoria: { introduccion: "", secciones: [], mnemotecnias: [] },
        flashcards: []
      });
    }

    return normalizadas;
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

  function obtenerCursoPerfil() {
    const curso = window.HorizonteAuth?.getCourse?.();
    return curso === "timonel" ? "timonel" : "patron";
  }

  function obtenerFalladasFiltradasGlobal() {
    const lista = [];
    state.categorias.forEach((cat) => {
      cat.subcategorias.forEach((sub) => {
        obtenerFlashcardsFiltradas(sub).forEach((card) => {
          if (state.falladas.has(card.id)) {
            lista.push({ card, cat, sub });
          }
        });
      });
    });
    return lista;
  }

  function reconstruirMazosPorFiltro() {
    state.categorias.forEach((cat) => {
      cat.subcategorias.forEach((sub) => {
        const filtradas = obtenerFlashcardsFiltradas(sub);
        const activas =
          state.soloFalladasSub && sub.id === obtenerSubcategoriaActiva()?.id
            ? filtradas.filter((c) => state.falladas.has(c.id))
            : filtradas;
        const mazoFinal = activas.length > 0 ? activas : filtradas;
        state.mazos.set(sub.id, [...mazoFinal]);
        const idx = state.indiceTarjeta.get(sub.id) || 0;
        state.indiceTarjeta.set(sub.id, mazoFinal.length > 0 ? Math.min(idx, mazoFinal.length - 1) : 0);
      });
    });
  }

  function aplicarFiltroNivel(nuevoNivel, reRender = true) {
    if (!["todos", "timonel", "patron"].includes(nuevoNivel)) return;
    state.filtroNivel = nuevoNivel;
    state.soloFalladasSub = false;
    if (!state.datosCargados) return;
    reconstruirMazosPorFiltro();
    if (reRender) {
      actualizarResumenGlobal();
      renderTarjetasCategorias();
      const cat = obtenerCategoriaActiva();
      const sub = obtenerSubcategoriaActiva();
      if (state.vistaActual === "estudio" && cat && sub) {
        renderBarraSubcategorias(cat, sub);
        renderApunte(cat, sub);
        renderPractica(sub);
        if (state.modoActivo === "laboratorio" && dom.vistaLaboratorio && window.HorizonteLab?.hasLab?.(sub.id)) {
          window.HorizonteLab.mount(dom.vistaLaboratorio, sub);
        }
      } else if (state.vistaActual === "entrenamiento" && state.entrenamiento.fase === "setup") {
        renderEntrenamiento();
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

  function actualizarBotonesHero() {
    const falladasGlobal = obtenerFalladasFiltradasGlobal();
    const cantFalladas = falladasGlobal.length;
    if (dom.btnHeroFalladas && dom.heroFalladasCount) {
      dom.heroFalladasCount.textContent = String(cantFalladas);
      dom.btnHeroFalladas.hidden = cantFalladas === 0;
    }
    if (dom.btnPopoverFalladas) {
      dom.btnPopoverFalladas.textContent = `Repasar falladas (${cantFalladas})`;
      dom.btnPopoverFalladas.hidden = cantFalladas === 0;
    }

    const rep = obtenerRepasoEspaciadoGlobal();
    const cantVencidas = rep.vencidas.length;
    if (dom.btnHeroRepaso && dom.heroRepasoCount) {
      if (cantVencidas > 0) {
        dom.heroRepasoCount.textContent = String(cantVencidas);
        dom.btnHeroRepaso.hidden = false;
      } else {
        dom.btnHeroRepaso.hidden = true;
      }
    }
    if (dom.btnPopoverRepaso) {
      if (cantVencidas > 0) {
        dom.btnPopoverRepaso.textContent = `Repaso espaciado (${cantVencidas})`;
        dom.btnPopoverRepaso.hidden = false;
      } else if (rep.totalDominadas >= 5) {
        dom.btnPopoverRepaso.textContent = `Repaso memoria (${rep.seleccion.length})`;
        dom.btnPopoverRepaso.hidden = false;
      } else {
        dom.btnPopoverRepaso.hidden = true;
      }
    }

    if (dom.btnHeroContinuar) {
      if (state.ultimoTema && state.categorias.some((c) => c.id === state.ultimoTema.catId)) {
        const corto =
          state.ultimoTema.titulo.length > 30
            ? `${state.ultimoTema.titulo.slice(0, 29)}…`
            : state.ultimoTema.titulo;
        dom.btnHeroContinuar.textContent = `Continuar: ${corto} →`;
        dom.btnHeroContinuar.hidden = false;
      } else {
        dom.btnHeroContinuar.hidden = true;
      }
    }
  }

  function actualizarResumenGlobal() {
    const g = contarEstadisticasGlobales();
    const pctGlobal = g.totalCards > 0 ? Math.round((g.dominadas / g.totalCards) * 100) : 0;
    if (dom.progresoGlobalTexto) {
      dom.progresoGlobalTexto.textContent = `${g.dominadas} / ${g.totalCards} sabidas`;
    }
    if (dom.progresoGlobalPct) {
      dom.progresoGlobalPct.textContent = `${pctGlobal}%`;
    }
    if (dom.progresoGlobalBar) {
      dom.progresoGlobalBar.style.width = `${pctGlobal}%`;
    }
    dom.resumenCatalogo.textContent = `${g.categorias} áreas · ${g.subcategorias} temas · ${g.totalCards} preguntas`;

    if (dom.progresoPopoverCurso) {
      dom.progresoPopoverCurso.textContent = obtenerCursoPerfil() === "timonel" ? "Timonel" : "Patrón";
    }
    if (dom.progresoPopoverRacha) {
      const { racha, activosSemana, ultimos7 } = calcularRachaSemanal();
      const rachaTxt = racha > 0 ? `🔥 Racha: ${racha} día${racha === 1 ? "" : "s"}` : "🔥 Empezá tu racha hoy";
      dom.progresoPopoverRacha.innerHTML = `
        <div class="progreso-racha-top">
          <span>${rachaTxt}</span>
          <span>${activosSemana}/7 esta semana</span>
        </div>
        <div class="progreso-racha-days" aria-label="Días estudiados en los últimos 7 días">
          ${ultimos7
            .map(
              (d) =>
                `<span class="racha-day-dot${d.done ? " is-done" : ""}${d.esHoy ? " is-today" : ""}">${d.letra}</span>`
            )
            .join("")}
        </div>
      `;
    }
    if (dom.progresoPopoverLista) {
      dom.progresoPopoverLista.innerHTML = "";
      state.categorias.forEach((cat) => {
        const st = contarEstadisticasCategoria(cat);
        const pct = st.total > 0 ? Math.round((st.dominadas / st.total) * 100) : 0;
        const row = document.createElement("div");
        row.className = "progreso-area-row";
        row.innerHTML = `
          <div class="progreso-area-meta">
            <span></span>
            <span>${st.dominadas}/${st.total} (${pct}%)</span>
          </div>
          <div class="progreso-area-track"><div class="progreso-area-fill" style="width:${pct}%"></div></div>
        `;
        row.querySelector(".progreso-area-meta span").textContent = cat.titulo;
        dom.progresoPopoverLista.appendChild(row);
      });
    }

    actualizarBotonesHero();
  }

  function renderNavegacion() {
    dom.navCategorias.innerHTML = "";
    state.categorias.forEach((cat) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "nav-cat-btn";
      btn.dataset.catId = cat.id;
      btn.textContent = cat.titulo;
      if (state.vistaActual === "estudio" && cat.id === state.categoriaActivaId) {
        btn.classList.add("is-active");
        btn.setAttribute("aria-current", "true");
      }
      if (state.subnavAbierta && state.subnavHoverCatId === cat.id) {
        btn.classList.add("is-hover-preview");
      }
      btn.addEventListener("mouseenter", () => abrirSubnavParaCategoria(cat.id));
      btn.addEventListener("mouseleave", () => programarCierreSubnav(190));
      btn.addEventListener("focus", () => abrirSubnavParaCategoria(cat.id));
      btn.addEventListener("click", () => {
        const esMovil = esViewportMovil();
        const esTouch = Boolean(window.matchMedia && window.matchMedia("(hover: none)").matches);
        if (!esMovil && esTouch && state.vistaActual === "estudio" && state.categoriaActivaId === cat.id) {
          if (state.subnavAbierta && state.subnavHoverCatId === cat.id) {
            cerrarSubnav();
          } else {
            abrirSubnavParaCategoria(cat.id);
          }
          return;
        }
        seleccionarCategoria(cat.id, true);
      });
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
    btnPlan.addEventListener("mouseenter", () => cerrarSubnav());
    btnPlan.addEventListener("click", () => mostrarPlanificador(true));
    liPlan.appendChild(btnPlan);
    dom.navCategorias.appendChild(liPlan);

    if (esViewportMovil()) {
      const activo = dom.navCategorias.querySelector(".nav-cat-btn.is-active");
      if (activo && typeof activo.scrollIntoView === "function") {
        activo.scrollIntoView({ behavior: "auto", inline: "center", block: "nearest" });
      }
    }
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

      const iconoHtml = Object.prototype.hasOwnProperty.call(ICONOS, cat.icono)
        ? ICONOS[cat.icono]
        : ICONOS.compass;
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

  function actualizarBotonExportarPdf(cat) {
    if (!cat) return;
    const curso = obtenerCursoPerfil();
    const esTimonel = curso === "timonel";

    if (dom.btnExportarPdfTexto) {
      dom.btnExportarPdfTexto.textContent = `Exportar Teoría (${cat.titulo})`;
    }
    if (dom.exportOptPerfilTitulo) {
      dom.exportOptPerfilTitulo.textContent = esTimonel
        ? `Solo Timonel · ${cat.titulo}`
        : `Solo Patrón (exclusivos) · ${cat.titulo}`;
    }
    if (dom.exportOptPerfilDesc) {
      dom.exportOptPerfilDesc.textContent = esTimonel
        ? "Teoría de Timonel de esta área (sin bloques exclusivos de Patrón)"
        : "Únicamente los bloques y temas exclusivos de Patrón de esta área";
    }
    if (dom.exportOptTodoTitulo) {
      dom.exportOptTodoTitulo.textContent = `Todo (Timonel + Patrón) · ${cat.titulo}`;
    }
    if (dom.exportOptProgPerfilTitulo) {
      dom.exportOptProgPerfilTitulo.textContent = esTimonel
        ? "Programa completo · Solo Timonel (5 áreas)"
        : "Programa completo · Solo Patrón (5 áreas)";
    }
  }

  function cargarPreferenciasPractica() {
    try {
      const valPrac = localStorage.getItem(PREF_AUTO_AVANCE_PRACTICA_KEY);
      state.autoAvancePractica = valPrac === null ? true : valPrac === "1";
      const valSim = localStorage.getItem(PREF_AUTO_AVANCE_SIMULACRO_KEY);
      state.autoAvanceSimulacro = valSim === "1";
    } catch {
      state.autoAvancePractica = true;
      state.autoAvanceSimulacro = false;
    }
    if (dom.prefAutoAvancePractica) {
      dom.prefAutoAvancePractica.checked = state.autoAvancePractica;
    }
    if (dom.prefAutoAvanceSimulacro) {
      dom.prefAutoAvanceSimulacro.checked = state.autoAvanceSimulacro;
    }
  }

  function guardarPreferenciasPractica() {
    try {
      localStorage.setItem(PREF_AUTO_AVANCE_PRACTICA_KEY, state.autoAvancePractica ? "1" : "0");
      localStorage.setItem(PREF_AUTO_AVANCE_SIMULACRO_KEY, state.autoAvanceSimulacro ? "1" : "0");
    } catch {
      // Ignorar si localStorage está bloqueado
    }
  }

  function cancelarAutoAvance() {
    if (state.autoAvanceTimerId) {
      window.clearTimeout(state.autoAvanceTimerId);
      state.autoAvanceTimerId = null;
    }
  }

  function sincronizarUiModoEstudio() {
    const enEstudio = state.vistaActual === "estudio";
    const enHome = state.vistaActual === "home";
    const sub = enEstudio ? obtenerSubcategoriaActiva() : null;
    const esMeteo15 = Boolean(sub && sub.tipoEspecial === "meteo15");

    if (dom.logoInicio) {
      dom.logoInicio.classList.toggle("is-compact-logo", !enHome);
      dom.logoInicio.title = enHome ? "Horizonte Náutico" : "Horizonte Náutico — Volver al inicio";
    }
    if (dom.modoTabs) {
      dom.modoTabs.hidden = !enEstudio || esMeteo15;
    }
    if (dom.exportPdfMenu) {
      dom.exportPdfMenu.hidden = !enEstudio || esMeteo15 || state.modoActivo !== "apunte";
    }
    if (dom.workspace) {
      dom.workspace.classList.toggle("is-practica-mode", enEstudio && !esMeteo15 && state.modoActivo === "practica");
    }
  }

  function cerrarMenusFlotantes() {
    if (dom.exportPdfDropdown && !dom.exportPdfDropdown.hidden) {
      dom.exportPdfDropdown.hidden = true;
      dom.btnExportarPdf?.setAttribute("aria-expanded", "false");
    }
    if (dom.progresoPopover && !dom.progresoPopover.hidden) {
      dom.progresoPopover.hidden = true;
      dom.progresoGlobalBtn?.setAttribute("aria-expanded", "false");
    }
    if (dom.atajosPopover && !dom.atajosPopover.hidden) {
      dom.atajosPopover.hidden = true;
      dom.btnAtajosInfo?.setAttribute("aria-expanded", "false");
    }
    const userDropdown = document.getElementById("user-dropdown");
    const userMenuBtn = document.getElementById("user-menu-btn");
    if (userDropdown && !userDropdown.hidden) {
      userDropdown.hidden = true;
      userMenuBtn?.setAttribute("aria-expanded", "false");
    }
    cerrarSubnav();
  }

  function cancelarCierreSubnav() {
    if (state.subnavCloseTimer) {
      clearTimeout(state.subnavCloseTimer);
      state.subnavCloseTimer = null;
    }
  }

  function cerrarSubnav() {
    cancelarCierreSubnav();
    state.subnavAbierta = false;
    state.subnavHoverCatId = null;
    if (dom.subnavBarWrapper) {
      dom.subnavBarWrapper.classList.remove("is-open");
    }
    if (dom.navCategorias) {
      dom.navCategorias.querySelectorAll(".nav-cat-btn.is-hover-preview").forEach((el) => {
        el.classList.remove("is-hover-preview");
      });
    }
  }

  function programarCierreSubnav(delayMs = 190) {
    cancelarCierreSubnav();
    state.subnavCloseTimer = window.setTimeout(() => {
      cerrarSubnav();
    }, delayMs);
  }

  function renderChipsSubcategorias(cat, subActivaId) {
    if (!cat || !dom.subcategoriasBar) return;
    dom.subcategoriasBar.innerHTML = "";
    cat.subcategorias.forEach((sub) => {
      const esMeteo15 = sub.tipoEspecial === "meteo15";
      const subDom = esMeteo15 ? 0 : contarDominadasSubcategoria(sub);
      const subTot = esMeteo15 ? 0 : obtenerFlashcardsFiltradas(sub).length;
      const completa = !esMeteo15 && subTot > 0 && subDom === subTot;
      const esActiva = Boolean(subActivaId) && sub.id === subActivaId;

      const chip = document.createElement("button");
      chip.type = "button";
      chip.role = "tab";
      chip.className = `subcat-chip${esActiva ? " is-active" : ""}${completa ? " is-complete" : ""}`;
      chip.setAttribute("aria-selected", String(esActiva));

      const labelSpan = document.createElement("span");
      labelSpan.textContent = sub.titulo;

      const badge = document.createElement("span");
      badge.className = "subcat-chip-badge";
      badge.textContent = esMeteo15 ? "EN VIVO" : completa ? "✓" : `${subDom}/${subTot}`;

      chip.appendChild(labelSpan);
      if (!esMeteo15 && window.HorizonteLab?.hasLab?.(sub.id)) {
        const labDot = document.createElement("span");
        labDot.className = "subcat-chip-lab";
        labDot.title = "Incluye Laboratorio interactivo";
        labDot.textContent = "⚡";
        chip.appendChild(labDot);
      }
      chip.appendChild(badge);
      chip.addEventListener("click", () => {
        cerrarSubnav();
        if (state.vistaActual === "estudio" && state.categoriaActivaId === cat.id) {
          seleccionarSubcategoria(cat.id, sub.id);
        } else {
          seleccionarCategoria(cat.id, true, sub.id);
        }
      });
      dom.subcategoriasBar.appendChild(chip);
    });
  }

  function esViewportMovil() {
    return Boolean(window.matchMedia && window.matchMedia("(max-width: 768px)").matches);
  }

  function abrirSubnavParaCategoria(catId) {
    if (esViewportMovil()) return;
    const cat = state.categorias.find((c) => c.id === catId);
    if (!cat || !cat.subcategorias.length || !dom.subnavBarWrapper) return;
    cancelarCierreSubnav();
    state.subnavAbierta = true;
    state.subnavHoverCatId = cat.id;

    const subActivaId =
      state.vistaActual === "estudio" && state.categoriaActivaId === cat.id
        ? state.subcategoriaActivaPorCat.get(cat.id)
        : null;
    renderChipsSubcategorias(cat, subActivaId);

    if (dom.navCategorias) {
      dom.navCategorias.querySelectorAll(".nav-cat-btn").forEach((btn) => {
        btn.classList.toggle("is-hover-preview", btn.dataset.catId === cat.id);
      });
    }

    dom.subnavBarWrapper.hidden = false;
    dom.subnavBarWrapper.classList.add("is-open");
  }

  function renderBarraSubcategorias(cat, subActiva) {
    const { dominadas, total } = contarEstadisticasCategoria(cat);
    if (dom.categoriaActivaProgreso) {
      dom.categoriaActivaProgreso.textContent = `${dominadas} / ${total} dominadas en ${cat.titulo}`;
    }
    actualizarBotonExportarPdf(cat);

    if (esViewportMovil() || !state.subnavHoverCatId || state.subnavHoverCatId === cat.id) {
      renderChipsSubcategorias(cat, subActiva?.id || null);
      if (esViewportMovil() && dom.subcategoriasBar) {
        const chipActivo = dom.subcategoriasBar.querySelector(".subcat-chip.is-active");
        if (chipActivo && typeof chipActivo.scrollIntoView === "function") {
          chipActivo.scrollIntoView({ behavior: "auto", inline: "center", block: "nearest" });
        }
      }
    }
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
    img.className = "apunte-figura-img is-zoomable-img";
    img.src = `${figura.src}?v=6`;
    img.alt = figura.alt || figura.pie || "Diagrama explicativo";
    img.loading = "lazy";
    img.title = "Tocá para ampliar el diagrama";
    img.addEventListener("click", () => {
      abrirLightbox(img.src, figura.pie || figura.alt || "Diagrama náutico", false, figura.src);
    });
    frame.appendChild(img);
    figure.appendChild(frame);

    if (figura.pie) {
      const caption = document.createElement("figcaption");
      caption.className = "apunte-figura-pie";
      caption.textContent = figura.pie;
      figure.appendChild(caption);
    }

    const bar = document.createElement("div");
    bar.className = "apunte-figura-toolbar";

    const btnZoom = document.createElement("button");
    btnZoom.type = "button";
    btnZoom.className = "btn-descargar-fig";
    btnZoom.textContent = "🔍 Ampliar";
    btnZoom.title = "Abrir diagrama en pantalla completa con zoom";
    btnZoom.addEventListener("click", () => {
      abrirLightbox(img.src, figura.pie || figura.alt || "Diagrama náutico", false, figura.src);
    });
    bar.appendChild(btnZoom);

    if (window.HorizonteExportApuntes) {
      const btnPng = document.createElement("button");
      btnPng.type = "button";
      btnPng.className = "btn-descargar-fig";
      btnPng.textContent = "Descargar PNG HD";
      btnPng.title = "Descargar diagrama en alta resolución (PNG 3x)";
      btnPng.addEventListener("click", () => {
        window.HorizonteExportApuntes.descargarFiguraHD(figura.src, figura.alt || figura.pie || "diagrama", "png");
      });
      bar.appendChild(btnPng);

      if (/\.svg(\?|$)/i.test(figura.src)) {
        const btnSvg = document.createElement("button");
        btnSvg.type = "button";
        btnSvg.className = "btn-descargar-fig";
        btnSvg.textContent = "SVG";
        btnSvg.title = "Descargar gráfico vectorial original (SVG)";
        btnSvg.addEventListener("click", () => {
          window.HorizonteExportApuntes.descargarFiguraHD(figura.src, figura.alt || figura.pie || "diagrama", "svg");
        });
        bar.appendChild(btnSvg);
      }
    }

    figure.appendChild(bar);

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
      img.className = "is-zoomable-img";
      img.src = item.src;
      img.alt = item.titulo || "Referencia visual";
      img.title = "Tocá para ampliar";
      img.loading = "lazy";
      img.addEventListener("click", () => {
        const cap = item.subtitulo ? `${item.titulo} — ${item.subtitulo}` : (item.titulo || "Referencia visual");
        abrirLightbox(item.src, cap, item.src.includes("assets/luces/"), item.src);
      });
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

    const esMeteo15 = sub.tipoEspecial === "meteo15";
    sincronizarUiModoEstudio();

    if (esMeteo15) {
      window.HorizonteLab?.unmount?.();
      dom.vistaApunte.hidden = true;
      dom.vistaPractica.hidden = true;
      if (dom.vistaLaboratorio) dom.vistaLaboratorio.hidden = true;
      if (dom.tabLaboratorio) dom.tabLaboratorio.hidden = true;
      if (dom.vistaMeteoAsistente) {
        dom.vistaMeteoAsistente.hidden = false;
        if (window.HorizonteMeteoAsistente) {
          window.HorizonteMeteoAsistente.montar(dom.vistaMeteoAsistente, {
            onAbrirTeoria: (subId) => {
              seleccionarSubcategoria("meteorologia", subId);
              cambiarModo("apunte");
            },
            onAbrirPlanificador: async (msIni) => {
              await mostrarPlanificador(true);
              if (Number.isFinite(msIni)) {
                const dt = new Date(msIni);
                const pad = (n) => String(n).padStart(2, "0");
                const localVal = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
                window.setTimeout(() => {
                  const inp = document.getElementById("plan-inp-fecha");
                  if (inp) {
                    inp.value = localVal;
                    inp.dispatchEvent(new Event("change", { bubbles: true }));
                  }
                }, 250);
              }
            }
          });
        }
      }
      return;
    }

    if (dom.vistaMeteoAsistente) {
      dom.vistaMeteoAsistente.hidden = true;
    }

    const tieneLab = Boolean(window.HorizonteLab?.hasLab?.(sub.id));
    const esDerroteros = sub.id === "derroteros";
    if (dom.tabLaboratorio) {
      dom.tabLaboratorio.hidden = !tieneLab;
      const labSpan = dom.tabLaboratorio.querySelector("span");
      if (labSpan) labSpan.textContent = esDerroteros ? "Tramos" : "Lab";
      dom.tabLaboratorio.title = esDerroteros ? "Práctica de Tramos" : "Laboratorio interactivo";
    }
    if (dom.btnIrLaboratorio) {
      dom.btnIrLaboratorio.hidden = !tieneLab;
      dom.btnIrLaboratorio.textContent = esDerroteros
        ? "⚡ Practicar rumbos y puntos notables"
        : "⚡ Abrir Laboratorio interactivo";
    }
    if (state.modoActivo === "laboratorio" && !tieneLab) {
      state.modoActivo = "apunte";
      window.HorizonteLab?.unmount?.();
    }

    dom.vistaApunte.hidden = state.modoActivo !== "apunte";
    dom.vistaPractica.hidden = state.modoActivo !== "practica";
    if (dom.vistaLaboratorio) {
      dom.vistaLaboratorio.hidden = state.modoActivo !== "laboratorio";
    }

    const esPerfilTimonel = obtenerCursoPerfil() === "timonel";

    if (esDerroteros && dom.apunteDerroterosRoot && window.HorizonteDerroteros) {
      dom.apunteDerroterosRoot.hidden = false;
      dom.apunteIntro.hidden = true;
      dom.apunteSecciones.hidden = true;
      dom.apunteSecciones.innerHTML = "";
      window.HorizonteDerroteros.mountTeoria(dom.apunteDerroterosRoot, {
        onIrEntrenador: () => cambiarModo("laboratorio")
      });
    } else {
      if (dom.apunteDerroterosRoot) {
        dom.apunteDerroterosRoot.hidden = true;
        dom.apunteDerroterosRoot.innerHTML = "";
      }
      dom.apunteIntro.hidden = !sub.teoria.introduccion;
      dom.apunteIntro.textContent = sub.teoria.introduccion || "";

      // Secciones de teoría completas de la subcategoría
      dom.apunteSecciones.hidden = false;
      dom.apunteSecciones.innerHTML = "";
      const secciones = Array.isArray(sub.teoria.secciones) ? sub.teoria.secciones : [];

      secciones.forEach((seccion, idx) => {
        const tituloSec = String(seccion.titulo || "");
        const esSeccionPatron = /patr[oó]n/i.test(tituloSec) && !/timonel\s+y\s+patr[oó]n/i.test(tituloSec);
        const numStr = String(idx + 1).padStart(2, "0");

        const ul = document.createElement("ul");
        ul.className = "apunte-lista";
        (seccion.puntos || []).forEach((punto) => {
          ul.appendChild(crearPuntoApunte(punto));
        });

        if (esPerfilTimonel && esSeccionPatron) {
          const details = document.createElement("details");
          details.className = "apunte-patron-collapsible";

          const summary = document.createElement("summary");
          summary.className = "apunte-patron-summary";
          const numSpan = document.createElement("span");
          numSpan.className = "apunte-numero";
          numSpan.textContent = numStr;
          const titleSpan = document.createElement("span");
          titleSpan.textContent = seccion.titulo;
          const patronTag = document.createElement("span");
          patronTag.className = "apunte-patron-badge";
          patronTag.textContent = "SOLO PATRÓN";
          summary.appendChild(numSpan);
          summary.appendChild(titleSpan);
          summary.appendChild(patronTag);

          const body = document.createElement("div");
          body.className = "apunte-patron-collapsible-body";
          body.appendChild(ul);
          if (seccion.figura && seccion.figura.src) {
            body.appendChild(crearFiguraApunte(seccion.figura));
          }
          if (seccion.galeria && Array.isArray(seccion.galeria.items) && seccion.galeria.items.length > 0) {
            body.appendChild(crearGaleriaApunte(seccion.galeria));
          }

          details.appendChild(summary);
          details.appendChild(body);
          dom.apunteSecciones.appendChild(details);
          return;
        }

        const article = document.createElement("article");
        article.className = "apunte-bloque";

        const heading = document.createElement("h4");
        heading.className = "apunte-bloque-titulo";
        const numSpan = document.createElement("span");
        numSpan.className = "apunte-numero";
        numSpan.textContent = numStr;
        const titleSpan = document.createElement("span");
        titleSpan.textContent = seccion.titulo;
        heading.appendChild(numSpan);
        heading.appendChild(titleSpan);

        if (esSeccionPatron) {
          const patronTag = document.createElement("span");
          patronTag.className = "apunte-patron-badge";
          patronTag.textContent = "PATRÓN";
          heading.appendChild(patronTag);
        }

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
    const mnemosRaw = Array.isArray(sub.teoria.mnemotecnias) ? sub.teoria.mnemotecnias : [];
    const mnemos = esPerfilTimonel ? mnemosRaw.filter((m) => m.nivel !== "patron") : mnemosRaw;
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

    const sincronizarChipsUsados = () => {
      const inputs = Array.from(dom.etiquetadoGrid.querySelectorAll(".etiquetado-input"));
      const usados = new Set(
        inputs.map((inp) => normalizarTextoNautico(inp.value)).filter(Boolean)
      );
      dom.etiquetadoBanco.querySelectorAll(".pista-chip").forEach((chip) => {
        const usada = usados.has(normalizarTextoNautico(chip.textContent));
        chip.classList.toggle("is-used", usada);
        chip.title = usada ? "Tocá para quitar de la casilla" : "Tocá para completar la casilla activa";
      });
    };

    dom.etiquetadoBanco.innerHTML = "";
    if (!evaluada) {
      let palabras = state.bancosOrdenados.get(pregunta.id);
      if (!Array.isArray(palabras) || palabras.length !== items.length) {
        palabras = mezclarArray(items.map((it) => it.respuesta));
        state.bancosOrdenados.set(pregunta.id, palabras);
      }
      palabras.forEach((palabra) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "pista-chip";
        chip.textContent = palabra;
        chip.addEventListener("click", () => {
          const inputs = Array.from(dom.etiquetadoGrid.querySelectorAll(".etiquetado-input"));
          const normPal = normalizarTextoNautico(palabra);
          const yaEnInput = inputs.find((inp) => !inp.disabled && normalizarTextoNautico(inp.value) === normPal);
          if (yaEnInput) {
            yaEnInput.value = "";
            yaEnInput.focus();
            state.ultimoInputEtiquetado = yaEnInput;
            sincronizarChipsUsados();
            return;
          }

          const objetivo =
            (state.ultimoInputEtiquetado &&
              inputs.includes(state.ultimoInputEtiquetado) &&
              !state.ultimoInputEtiquetado.disabled &&
              !state.ultimoInputEtiquetado.value.trim() &&
              state.ultimoInputEtiquetado) ||
            inputs.find((inp) => !inp.disabled && !inp.value.trim()) ||
            (state.ultimoInputEtiquetado &&
              inputs.includes(state.ultimoInputEtiquetado) &&
              !state.ultimoInputEtiquetado.disabled &&
              state.ultimoInputEtiquetado) ||
            null;

          if (objetivo) {
            objetivo.value = palabra;
            sincronizarChipsUsados();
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
        input.addEventListener("input", sincronizarChipsUsados);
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

    if (!evaluada) {
      sincronizarChipsUsados();
    }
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
      state.falladas.delete(pregunta.id);
    } else {
      state.dominadas.delete(pregunta.id);
      state.falladas.add(pregunta.id);
    }
    registrarActividadEstudio(pregunta.id, esCorrecta);
    guardarFalladas();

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

  function actualizarBadgeAnteriorYFalladas(sub) {
    const filtradas = obtenerFlashcardsFiltradas(sub);
    const totalBase = filtradas.length;
    const domBase = contarDominadasSubcategoria(sub);
    const pctActual = totalBase > 0 ? Math.round((domBase / totalBase) * 100) : 0;

    if (dom.flashcardAnterior) {
      const prev = state.prevScores.get(sub.id);
      if (prev && Number.isFinite(Number(prev.pct))) {
        const prevPct = Math.round(Number(prev.pct));
        const prevDom = Math.max(0, Math.round(Number(prev.dominadas) || 0));
        const prevTot = Math.max(0, Math.round(Number(prev.total) || 0));
        let deltaHtml = "";
        if (domBase > 0) {
          const diff = pctActual - prevPct;
          if (diff > 0) deltaHtml = ` <span class="delta-up">↑ +${diff}%</span>`;
          else if (diff < 0) deltaHtml = ` <span class="delta-down">↓ ${diff}%</span>`;
        }
        dom.flashcardAnterior.innerHTML = `Anterior: ${prevPct}% (${prevDom}/${prevTot})${deltaHtml}`;
        dom.flashcardAnterior.hidden = false;
      } else {
        dom.flashcardAnterior.hidden = true;
      }
    }

    const cantFalladasSub = filtradas.filter((c) => state.falladas.has(c.id)).length;
    if (dom.btnSoloFalladas && dom.subFalladasCount) {
      dom.subFalladasCount.textContent = String(cantFalladasSub);
      dom.btnSoloFalladas.hidden = cantFalladasSub === 0 && !state.soloFalladasSub;
      dom.btnSoloFalladas.classList.toggle("is-active", state.soloFalladasSub);
      dom.btnSoloFalladas.setAttribute("aria-pressed", String(state.soloFalladasSub));
    }
  }

  function renderPractica(sub) {
    if (!sub || sub.tipoEspecial === "meteo15") return;
    actualizarBadgeAnteriorYFalladas(sub);

    const mazo = state.mazos.get(sub.id) || [];
    const total = mazo.length;
    if (total === 0) {
      state.resumenSubcategoria.delete(sub.id);
      if (dom.quizResumen) dom.quizResumen.hidden = true;
      if (dom.quizCard) dom.quizCard.hidden = false;
      dom.flashcardContador.textContent = "Sin preguntas en este tema";
      dom.flashcardDominadas.textContent = "Dominadas: 0 / 0";
      dom.progresoFill.style.width = "0%";
      dom.quizTipoBadge.textContent = state.soloFalladasSub ? "Solo falladas" : "Curso activo";
      if (dom.quizNivelBadge) dom.quizNivelBadge.hidden = true;
      dom.quizEstadoBadge.textContent = "—";
      dom.quizEstadoBadge.classList.remove("is-mastered");
      dom.quizMedia.hidden = true;
      dom.quizEtiquetado.hidden = true;
      dom.quizFeedback.hidden = true;
      dom.quizPregunta.textContent = state.soloFalladasSub
        ? "¡Excelente! Ya no tenés preguntas falladas pendientes en este tema."
        : "Este tema no tiene preguntas asignadas a tu curso actual (podés cambiar de Timonel a Patrón desde tu perfil arriba a la derecha).";
      dom.quizOpciones.hidden = false;
      dom.quizOpciones.classList.remove("is-vof");
      dom.quizOpciones.innerHTML = "";
      if (state.soloFalladasSub) {
        const wrap = document.createElement("div");
        wrap.className = "quiz-vacio-filtro";
        const btnVolver = document.createElement("button");
        btnVolver.type = "button";
        btnVolver.className = "btn btn-primary";
        btnVolver.textContent = "Volver a todas las preguntas del tema";
        btnVolver.addEventListener("click", () => {
          state.soloFalladasSub = false;
          reconstruirMazosPorFiltro();
          renderPractica(sub);
        });
        wrap.appendChild(btnVolver);
        dom.quizOpciones.appendChild(wrap);
      }
      if (dom.quizControles) dom.quizControles.hidden = true;
      if (dom.quizCardFooter) dom.quizCardFooter.hidden = true;
      if (dom.btnMarcarRepaso) dom.btnMarcarRepaso.hidden = true;
      if (dom.quizCardBody) {
        dom.quizCardBody.classList.add("is-text-only");
        dom.quizCardBody.classList.remove("is-diagram-mode");
      }
      dom.btnAnterior.hidden = true;
      dom.btnSiguiente.hidden = true;
      if (dom.btnFinalizarIntento) dom.btnFinalizarIntento.hidden = true;
      dom.indicadores.innerHTML = "";
      return;
    }

    if (state.resumenSubcategoria.has(sub.id)) {
      renderResumenIntentoPractica(sub, mazo);
      return;
    }

    if (dom.quizResumen) dom.quizResumen.hidden = true;
    if (dom.quizCard) dom.quizCard.hidden = false;
    if (dom.quizControles) dom.quizControles.hidden = false;
    if (dom.quizCardFooter) dom.quizCardFooter.hidden = false;

    const indice = state.indiceTarjeta.get(sub.id) || 0;
    const preguntaActual = mazo[indice];
    const dominadasCount = contarDominadasSubcategoria(sub);
    const esDominada = state.dominadas.has(preguntaActual.id);
    const respuestaSesion = state.respuestasSesion.get(preguntaActual.id) || null;
    const esVoF = preguntaActual.tipo === "vof";
    const esEtiquetado = preguntaActual.tipo === "etiquetado";
    const esPatron = preguntaActual.nivel === "patron";
    const tieneImagen = Boolean(preguntaActual.imagen && preguntaActual.imagen.src);
    const estaMarcadaRepaso = state.falladas.has(preguntaActual.id);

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

    if (dom.btnMarcarRepaso) {
      dom.btnMarcarRepaso.hidden = false;
      dom.btnMarcarRepaso.classList.toggle("is-flagged", estaMarcadaRepaso);
      dom.btnMarcarRepaso.setAttribute("aria-pressed", String(estaMarcadaRepaso));
      const lbl = dom.btnMarcarRepaso.querySelector(".flag-label");
      if (lbl) lbl.textContent = estaMarcadaRepaso ? "En repaso" : "Repasar";
      dom.btnMarcarRepaso.title = estaMarcadaRepaso
        ? "Quitar de la lista de repaso (tecla M)"
        : "Marcar para repasar (tecla M)";
    }

    dom.quizEstadoBadge.textContent = esDominada ? "✓ Dominada" : "Pendiente";
    dom.quizEstadoBadge.classList.toggle("is-mastered", esDominada);

    if (dom.quizCardBody) {
      dom.quizCardBody.classList.toggle("is-text-only", !tieneImagen && !esEtiquetado);
      dom.quizCardBody.classList.toggle("is-diagram-mode", esEtiquetado);
    }

    // Ubicar bloque de feedback: izquierda debajo de la pregunta si no hay imagen; derecha si hay imagen/diagrama
    if (dom.quizFeedback) {
      const targetParent = !tieneImagen && !esEtiquetado ? dom.quizFeedbackLeftSlot : dom.quizColAnswers;
      if (targetParent && dom.quizFeedback.parentElement !== targetParent) {
        targetParent.appendChild(dom.quizFeedback);
      }
    }

    // Imagen opcional (diagramas numerados, luces, boyas, anclas, RIPA, nudos)
    dom.quizMedia.classList.toggle("is-diagram", esEtiquetado);
    const esEscenaNocturna = Boolean(
      tieneImagen && preguntaActual.imagen.src.includes("assets/luces/")
    );
    dom.quizMedia.classList.toggle("is-dark", esEscenaNocturna);
    if (tieneImagen) {
      dom.quizImagen.src = preguntaActual.imagen.src;
      dom.quizImagen.alt = preguntaActual.imagen.alt || "Imagen de la pregunta";
      dom.quizImagen.classList.add("is-zoomable-img");
      dom.quizImagen.title = "Tocá para ampliar la imagen";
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

        const shortcutSpan = document.createElement("span");
        shortcutSpan.className = "quiz-opcion-shortcut";
        shortcutSpan.setAttribute("aria-hidden", "true");
        shortcutSpan.textContent = esVoF ? op.clave : String(idx + 1);

        btn.appendChild(keySpan);
        btn.appendChild(textSpan);
        btn.appendChild(shortcutSpan);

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
    } else {
      dom.quizFeedback.hidden = true;
      dom.quizFeedback.classList.remove("is-correct", "is-wrong");
    }

    const esPrimera = indice === 0;
    const esUltima = indice >= total - 1;
    dom.btnAnterior.hidden = false;
    dom.btnAnterior.disabled = esPrimera;
    dom.btnSiguiente.hidden = esUltima;
    dom.btnSiguiente.disabled = esUltima;
    if (dom.btnFinalizarIntento) {
      dom.btnFinalizarIntento.hidden = !esUltima;
    }

    renderIndicadores(sub, mazo, indice);
  }

  function calcularResultadosMazo(mazo) {
    let correctas = 0;
    let erroneas = 0;
    let sinResponder = 0;
    const detalles = [];

    mazo.forEach((card, idx) => {
      const resp = state.respuestasSesion.get(card.id);
      if (resp) {
        if (resp.esCorrecta) {
          correctas += 1;
        } else {
          erroneas += 1;
          detalles.push({ card, idx, estado: "erronea" });
        }
      } else if (state.dominadas.has(card.id)) {
        correctas += 1;
      } else if (state.falladas.has(card.id)) {
        erroneas += 1;
        detalles.push({ card, idx, estado: "erronea" });
      } else {
        sinResponder += 1;
        detalles.push({ card, idx, estado: "sin_responder" });
      }
    });

    const total = mazo.length;
    const pct = total > 0 ? Math.round((correctas / total) * 100) : 0;
    return { total, correctas, erroneas, sinResponder, pct, detalles };
  }

  function obtenerRespuestaCorrectaTexto(card) {
    if (card.tipo === "vof") {
      return card.correcta === true ? "Verdadero" : "Falso";
    }
    if (card.tipo === "etiquetado") {
      return (card.partes || []).map((p) => `${p.numero}. ${p.nombre}`).join(" · ") || "—";
    }
    return card.opciones?.[card.correcta] || "—";
  }

  function renderResumenIntentoPractica(sub, mazo) {
    const cat = obtenerCategoriaActiva();
    const { total, correctas, erroneas, sinResponder, pct, detalles } = calcularResultadosMazo(mazo);
    const aprobado = pct >= 70;
    const subIdx = cat ? cat.subcategorias.findIndex((s) => s.id === sub.id) : -1;
    const tieneSiguienteTema = Boolean(cat && subIdx >= 0 && subIdx < cat.subcategorias.length - 1);

    dom.flashcardContador.textContent = `Intento finalizado (${total} preguntas)`;
    dom.flashcardDominadas.textContent = `Dominadas: ${contarDominadasSubcategoria(sub)} / ${total}`;
    dom.progresoFill.style.width = `${pct}%`;

    if (dom.quizCard) dom.quizCard.hidden = true;
    if (dom.quizControles) dom.quizControles.hidden = true;
    if (!dom.quizResumen) return;

    dom.quizResumen.hidden = false;
    dom.quizResumen.innerHTML = `
      <div class="sim-report-banner ${aprobado ? "is-pass" : "is-fail"}">
        <div>
          <p style="font-size:0.78rem;font-weight:800;text-transform:uppercase;letter-spacing:0.8px;opacity:0.88;margin:0;">
            Devolución del intento · ${escHtml(sub.titulo)}
          </p>
          <h3 style="font-size:1.5rem;margin:0.25rem 0 0.2rem;">
            ${aprobado ? (pct === 100 ? "✓ ¡Puntaje perfecto!" : "✓ ¡Muy buen resultado!") : "Conviene repasar este tema"}
          </h3>
          <p style="font-size:0.9rem;opacity:0.92;margin:0;">
            ${correctas} correcta${correctas === 1 ? "" : "s"} · ${erroneas} errónea${erroneas === 1 ? "" : "s"}${sinResponder > 0 ? ` · ${sinResponder} sin responder` : ""} (de ${total})
          </p>
        </div>
        <div class="sim-report-score">${pct}%</div>
      </div>

      <div class="quiz-resumen-stats">
        <div class="quiz-resumen-stat is-ok">
          <span class="quiz-resumen-stat-num">${correctas}</span>
          <span class="quiz-resumen-stat-lbl">Correctas</span>
        </div>
        <div class="quiz-resumen-stat is-err">
          <span class="quiz-resumen-stat-num">${erroneas}</span>
          <span class="quiz-resumen-stat-lbl">Erróneas</span>
        </div>
        ${
          sinResponder > 0
            ? `<div class="quiz-resumen-stat is-pending">
                 <span class="quiz-resumen-stat-num">${sinResponder}</span>
                 <span class="quiz-resumen-stat-lbl">Sin responder</span>
               </div>`
            : `<div class="quiz-resumen-stat">
                 <span class="quiz-resumen-stat-num">${total}</span>
                 <span class="quiz-resumen-stat-lbl">Total preguntas</span>
               </div>`
        }
      </div>

      <div class="quiz-resumen-actions">
        <button type="button" id="btn-resumen-volver" class="btn btn-outline">Revisar preguntas <kbd class="btn-kbd-hint">&larr;</kbd></button>
        ${
          erroneas > 0 && !state.soloFalladasSub
            ? `<button type="button" id="btn-resumen-falladas" class="btn btn-outline">Repasar erróneas (${erroneas}) <kbd class="btn-kbd-hint">R</kbd></button>`
            : ""
        }
        <button type="button" id="btn-resumen-reiniciar" class="btn ${tieneSiguienteTema ? "btn-outline" : "btn-primary"}">Reiniciar tema${!tieneSiguienteTema ? ' <kbd class="btn-kbd-hint">Enter</kbd>' : ""}</button>
        ${
          tieneSiguienteTema
            ? `<button type="button" id="btn-resumen-sig-tema" class="btn btn-primary">Siguiente tema &rarr; <kbd class="btn-kbd-hint">Enter</kbd></button>`
            : ""
        }
      </div>

      ${
        detalles.length > 0
          ? `<div class="quiz-resumen-errores">
               <h4>${erroneas > 0 ? "Preguntas a reforzar" : "Preguntas sin responder"} (${detalles.length})</h4>
               ${detalles
                 .map(
                   ({ card, idx, estado }) => `
                 <div class="quiz-resumen-err-item ${estado === "sin_responder" ? "is-unanswered" : ""}">
                   <p class="quiz-resumen-err-q">${idx + 1}. ${escHtml(card.pregunta)}</p>
                   <p class="quiz-resumen-err-meta">
                     ${estado === "sin_responder" ? "Sin responder · " : ""}Respuesta correcta: <strong>${escHtml(obtenerRespuestaCorrectaTexto(card))}</strong>
                   </p>
                   ${card.explicacion ? `<p class="quiz-resumen-err-exp">${escHtml(card.explicacion)}</p>` : ""}
                 </div>`
                 )
                 .join("")}
             </div>`
          : ""
      }
    `;

    dom.quizResumen.querySelector("#btn-resumen-volver")?.addEventListener("click", () => {
      state.resumenSubcategoria.delete(sub.id);
      renderPractica(sub);
    });
    dom.quizResumen.querySelector("#btn-resumen-falladas")?.addEventListener("click", () => {
      state.resumenSubcategoria.delete(sub.id);
      if (!state.soloFalladasSub) alternarSoloFalladasSub();
    });
    dom.quizResumen.querySelector("#btn-resumen-reiniciar")?.addEventListener("click", () => {
      reiniciarSubcategoriaActiva();
    });
    dom.quizResumen.querySelector("#btn-resumen-sig-tema")?.addEventListener("click", () => {
      state.resumenSubcategoria.delete(sub.id);
      navegarSubcategoriaVecina(1);
    });

    renderIndicadores(sub, mazo, -1);
  }

  function finalizarIntentoPractica() {
    const sub = obtenerSubcategoriaActiva();
    if (!sub) return;
    const mazo = state.mazos.get(sub.id) || [];
    if (mazo.length === 0) return;

    const { sinResponder } = calcularResultadosMazo(mazo);
    if (sinResponder > 0) {
      const ok = window.confirm(
        `Te quedan ${sinResponder} pregunta${sinResponder === 1 ? "" : "s"} sin responder en este tema. ¿Querés finalizar el intento y ver tu resultado igual?`
      );
      if (!ok) return;
    }

    state.resumenSubcategoria.add(sub.id);
    renderPractica(sub);
    dom.workspace?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderIndicadores(sub, mazo, indiceActivo) {
    dom.indicadores.innerHTML = "";
    let activoEl = null;
    mazo.forEach((card, idx) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "indicador-btn";
      const resp = state.respuestasSesion.get(card.id);
      const marcadaRepaso = state.falladas.has(card.id);
      if (idx === indiceActivo) {
        dot.classList.add("is-current");
        activoEl = dot;
      }
      if (resp && !resp.esCorrecta) {
        dot.classList.add("is-wrong");
      } else if (marcadaRepaso) {
        dot.classList.add("is-flagged");
      } else if (state.dominadas.has(card.id)) {
        dot.classList.add("is-mastered");
      }
      dot.setAttribute("aria-label", `Ir a la pregunta ${idx + 1}${marcadaRepaso ? " (marcada para repasar)" : ""}`);
      dot.textContent = String(idx + 1);
      dot.addEventListener("click", () => {
        cancelarAutoAvance();
        state.resumenSubcategoria.delete(sub.id);
        state.indiceTarjeta.set(sub.id, idx);
        renderPractica(sub);
      });
      dom.indicadores.appendChild(dot);
    });
    if (activoEl && typeof activoEl.scrollIntoView === "function") {
      activoEl.scrollIntoView({ inline: "nearest", block: "nearest" });
    }
  }

  function alternarMarcarRepasoPractica() {
    const sub = obtenerSubcategoriaActiva();
    if (!sub) return;
    const mazo = state.mazos.get(sub.id) || [];
    const indice = state.indiceTarjeta.get(sub.id) || 0;
    const pregunta = mazo[indice];
    if (!pregunta) return;

    cancelarAutoAvance();
    if (state.falladas.has(pregunta.id)) {
      state.falladas.delete(pregunta.id);
    } else {
      state.falladas.add(pregunta.id);
    }
    guardarFalladas();
    renderPractica(sub);
    actualizarResumenGlobal();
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

    cancelarAutoAvance();
    const esCorrecta = Boolean(elegida.esCorrecta);
    state.respuestasSesion.set(pregunta.id, { elegidaIdx: indiceOpcion, esCorrecta });

    if (esCorrecta) {
      state.dominadas.add(pregunta.id);
      state.falladas.delete(pregunta.id);
    } else {
      state.dominadas.delete(pregunta.id);
      state.falladas.add(pregunta.id);
    }
    registrarActividadEstudio(pregunta.id, esCorrecta);
    guardarFalladas();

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

    // Avance automático rápido al acertar (configurable desde el perfil)
    if (esCorrecta && state.autoAvancePractica) {
      const subIdSnap = sub.id;
      const idxSnap = indice;
      state.autoAvanceTimerId = window.setTimeout(() => {
        state.autoAvanceTimerId = null;
        if (state.vistaActual !== "estudio" || state.modoActivo !== "practica") return;
        const subAct = obtenerSubcategoriaActiva();
        if (!subAct || subAct.id !== subIdSnap) return;
        const mazoAct = state.mazos.get(subAct.id) || [];
        if ((state.indiceTarjeta.get(subAct.id) || 0) !== idxSnap) return;

        if (idxSnap < mazoAct.length - 1) {
          cambiarTarjeta(1);
        } else if (calcularResultadosMazo(mazoAct).sinResponder === 0) {
          state.resumenSubcategoria.add(subAct.id);
          renderPractica(subAct);
        }
      }, 180);
    }
  }

  function sincronizarHashEstudio(usarReplace = true) {
    if (state.vistaActual !== "estudio") return;
    const cat = obtenerCategoriaActiva();
    const sub = obtenerSubcategoriaActiva();
    if (!cat || !sub) return;
    const hashObjetivo =
      sub.tipoEspecial === "meteo15"
        ? `#categoria/${encodeURIComponent(cat.id)}/${encodeURIComponent(sub.id)}`
        : `#categoria/${encodeURIComponent(cat.id)}/${encodeURIComponent(sub.id)}/${state.modoActivo}`;
    if (window.location.hash === hashObjetivo) return;
    if (usarReplace && window.history && typeof window.history.replaceState === "function") {
      window.history.replaceState(null, "", hashObjetivo);
    } else {
      window.location.hash = hashObjetivo;
    }
  }

  function cambiarModo(nuevoModo, actualizarHash = true) {
    if (nuevoModo !== "apunte" && nuevoModo !== "practica" && nuevoModo !== "laboratorio") return;
    const sub = obtenerSubcategoriaActiva();
    if (sub && sub.tipoEspecial === "meteo15") {
      return;
    }

    const tieneLab = Boolean(sub && window.HorizonteLab?.hasLab?.(sub.id));
    if (nuevoModo === "laboratorio" && !tieneLab) {
      nuevoModo = "apunte";
    }
    state.modoActivo = nuevoModo;

    const esApunte = nuevoModo === "apunte";
    const esPractica = nuevoModo === "practica";
    const esLab = nuevoModo === "laboratorio";

    dom.tabApunte.classList.toggle("is-active", esApunte);
    dom.tabApunte.setAttribute("aria-selected", String(esApunte));
    dom.tabPractica.classList.toggle("is-active", esPractica);
    dom.tabPractica.setAttribute("aria-selected", String(esPractica));
    if (dom.tabLaboratorio) {
      dom.tabLaboratorio.hidden = !tieneLab;
      dom.tabLaboratorio.classList.toggle("is-active", esLab);
      dom.tabLaboratorio.setAttribute("aria-selected", String(esLab));
    }

    dom.vistaApunte.hidden = !esApunte;
    dom.vistaPractica.hidden = !esPractica;
    if (dom.vistaLaboratorio) {
      dom.vistaLaboratorio.hidden = !esLab;
    }

    if (esLab && sub && dom.vistaLaboratorio) {
      window.HorizonteLab?.mount?.(dom.vistaLaboratorio, sub);
    } else {
      window.HorizonteLab?.unmount?.();
    }

    if (esPractica && sub) {
      renderPractica(sub);
    }
    cancelarAutoAvance();
    sincronizarUiModoEstudio();
    if (actualizarHash && state.vistaActual === "estudio") {
      sincronizarHashEstudio(true);
    }
  }

  function detenerTimerSimulacro() {
    if (state.entrenamiento.timerId) {
      window.clearInterval(state.entrenamiento.timerId);
      state.entrenamiento.timerId = null;
    }
  }

  function mostrarHome(actualizarHash = true) {
    detenerTimerSimulacro();
    cancelarAutoAvance();
    window.HorizonteLab?.unmount?.();
    cerrarMenusFlotantes();
    state.vistaActual = "home";
    dom.vistaHome.hidden = false;
    dom.estudioPanel.hidden = true;
    if (dom.planificadorPanel) {
      dom.planificadorPanel.hidden = true;
    }
    if (dom.entrenamientoPanel) {
      dom.entrenamientoPanel.hidden = true;
    }
    if (dom.navCategoriasWrapper) {
      dom.navCategoriasWrapper.hidden = true;
    }
    if (dom.subnavBarWrapper) {
      dom.subnavBarWrapper.hidden = true;
    }
    sincronizarUiModoEstudio();

    renderTarjetasCategorias();
    actualizarResumenGlobal();

    if (actualizarHash && window.location.hash !== "#inicio" && window.location.hash !== "") {
      window.location.hash = "#inicio";
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  let planificadorLoaderPromise = null;

  function cargarCssDinamico(href, integrity) {
    return new Promise((resolve, reject) => {
      const existente = document.querySelector(`link[rel="stylesheet"][data-lazy-href="${href}"]`);
      if (existente) {
        resolve();
        return;
      }
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      link.dataset.lazyHref = href;
      if (integrity) {
        link.integrity = integrity;
        link.crossOrigin = "anonymous";
      }
      link.onload = () => resolve();
      link.onerror = () => {
        link.remove();
        reject(new Error(`No se pudo cargar hoja de estilo: ${href}`));
      };
      document.head.appendChild(link);
    });
  }

  function cargarScriptDinamico(src, integrity) {
    return new Promise((resolve, reject) => {
      const existente = document.querySelector(`script[data-lazy-src="${src}"]`);
      if (existente && existente.dataset.loaded === "1") {
        resolve();
        return;
      }
      if (existente) existente.remove();
      const script = document.createElement("script");
      script.src = src;
      script.async = false;
      script.dataset.lazySrc = src;
      if (integrity) {
        script.integrity = integrity;
        script.crossOrigin = "anonymous";
      }
      script.onload = () => {
        script.dataset.loaded = "1";
        resolve();
      };
      script.onerror = () => {
        script.remove();
        reject(new Error(`No se pudo cargar script: ${src}`));
      };
      document.head.appendChild(script);
    });
  }

  function cargarModuloPlanificador() {
    if (window.HorizontePlanificador && typeof window.HorizontePlanificador.abrir === "function") {
      return Promise.resolve();
    }
    if (planificadorLoaderPromise) return planificadorLoaderPromise;

    const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    const LEAFLET_CSS_SRI = "sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H";
    const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    const LEAFLET_JS_SRI = "sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH";

    const cssPromise = Promise.all([
      cargarCssDinamico(LEAFLET_CSS, LEAFLET_CSS_SRI),
      cargarCssDinamico("planificador/planificador.css?v=15")
    ]);

    const scripts = [
      { src: LEAFLET_JS, sri: LEAFLET_JS_SRI },
      { src: "planificador/estima.js?v=5" },
      { src: "planificador/ruteo.js?v=5" },
      { src: "planificador/carta-shn.js?v=10" },
      { src: "planificador/meteo.js?v=6" },
      { src: "planificador/storage.js?v=2" },
      { src: "planificador/exportador.js?v=7" },
      { src: "planificador/planificador.js?v=22" }
    ];

    const jsPromise = scripts.reduce(
      (chain, item) => chain.then(() => cargarScriptDinamico(item.src, item.sri)),
      Promise.resolve()
    );

    planificadorLoaderPromise = Promise.all([cssPromise, jsPromise]).catch((err) => {
      planificadorLoaderPromise = null;
      throw err;
    });
    return planificadorLoaderPromise;
  }

  async function mostrarPlanificador(actualizarHash = true) {
    detenerTimerSimulacro();
    cancelarAutoAvance();
    cerrarMenusFlotantes();
    state.vistaActual = "planificador";
    dom.vistaHome.hidden = true;
    dom.estudioPanel.hidden = true;
    if (dom.entrenamientoPanel) {
      dom.entrenamientoPanel.hidden = true;
    }
    if (dom.planificadorPanel) {
      dom.planificadorPanel.hidden = false;
    }
    if (dom.navCategoriasWrapper) {
      dom.navCategoriasWrapper.hidden = false;
    }
    if (dom.subnavBarWrapper) {
      dom.subnavBarWrapper.hidden = true;
    }
    sincronizarUiModoEstudio();

    renderNavegacion();

    if (actualizarHash && window.location.hash !== "#planificador") {
      window.location.hash = "#planificador";
    }
    window.scrollTo({ top: 0, behavior: "auto" });

    if (!window.HorizontePlanificador && dom.planificadorPanel && !dom.planificadorPanel.hasChildNodes()) {
      const loader = document.createElement("div");
      loader.className = "container estado-carga-wrapper";
      const msg = document.createElement("div");
      msg.className = "estado-mensaje";
      msg.textContent = "Cargando carta náutica y módulo Planificá tu Viaje...";
      loader.appendChild(msg);
      dom.planificadorPanel.appendChild(loader);
    }

    try {
      await cargarModuloPlanificador();
      if (state.vistaActual !== "planificador") return;
      if (window.HorizontePlanificador && typeof window.HorizontePlanificador.abrir === "function") {
        await window.HorizontePlanificador.abrir();
      }
    } catch (err) {
      console.error("Error cargando el módulo Planificador:", err);
      if (dom.planificadorPanel) {
        dom.planificadorPanel.textContent = "";
        const wrap = document.createElement("div");
        wrap.className = "container estado-carga-wrapper";
        const msg = document.createElement("div");
        msg.className = "estado-mensaje es-error";
        msg.textContent = "No se pudo cargar el Planificador Náutico. Verificá tu conexión e intentá nuevamente.";
        wrap.appendChild(msg);
        dom.planificadorPanel.appendChild(wrap);
      }
    }
  }

  function seleccionarCategoria(catId, actualizarHash = true, subIdForzado = null, modoForzado = null) {
    const cat = state.categorias.find((c) => c.id === catId);
    if (!cat || !cat.subcategorias.length) return;

    detenerTimerSimulacro();
    cerrarMenusFlotantes();
    state.vistaActual = "estudio";
    state.categoriaActivaId = cat.id;
    state.soloFalladasSub = false;
    const subIdObjetivo = subIdForzado || state.subcategoriaActivaPorCat.get(cat.id);
    const subObjetivo = cat.subcategorias.find((s) => s.id === subIdObjetivo) || cat.subcategorias[0];
    state.subcategoriaActivaPorCat.set(cat.id, subObjetivo.id);
    if (modoForzado === "apunte" || modoForzado === "practica" || modoForzado === "laboratorio") {
      state.modoActivo = modoForzado;
    }

    dom.vistaHome.hidden = true;
    dom.estudioPanel.hidden = false;
    if (dom.planificadorPanel) {
      dom.planificadorPanel.hidden = true;
    }
    if (dom.entrenamientoPanel) {
      dom.entrenamientoPanel.hidden = true;
    }
    if (dom.navCategoriasWrapper) {
      dom.navCategoriasWrapper.hidden = false;
    }
    if (dom.subnavBarWrapper) {
      dom.subnavBarWrapper.hidden = false;
    }

    reconstruirMazosPorFiltro();
    guardarUltimoTema(cat, subObjetivo);
    renderNavegacion();
    renderBarraSubcategorias(cat, subObjetivo);
    renderApunte(cat, subObjetivo);
    cambiarModo(state.modoActivo, false);
    if (state.modoActivo === "apunte") {
      renderPractica(subObjetivo);
    }

    if (actualizarHash) {
      sincronizarHashEstudio(false);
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
    if (hash === "#simulacro") {
      abrirEntrenamiento("simulacro", false);
      return;
    }
    if (hash === "#falladas") {
      abrirEntrenamiento("falladas", false);
      return;
    }
    if (hash === "#repaso") {
      abrirEntrenamiento("repaso", false);
      return;
    }
    const match = hash.match(/^#categoria\/([^/]+)(?:\/([^/]+))?(?:\/(apunte|practica|laboratorio))?$/);
    if (match) {
      const catId = decodeURIComponent(match[1]);
      const subId = match[2] ? decodeURIComponent(match[2]) : null;
      const modo = match[3] || null;
      const existe = state.categorias.some((c) => c.id === catId);
      if (existe) {
        seleccionarCategoria(catId, false, subId, modo);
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
    state.soloFalladasSub = false;
    reconstruirMazosPorFiltro();
    guardarUltimoTema(cat, sub);

    renderBarraSubcategorias(cat, sub);
    renderApunte(cat, sub);
    renderPractica(sub);
    cambiarModo(state.modoActivo, false);
    sincronizarHashEstudio(true);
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
    cancelarAutoAvance();
    const sub = obtenerSubcategoriaActiva();
    if (!sub) return;
    const mazo = state.mazos.get(sub.id) || [];
    if (mazo.length <= 1) return;

    const actual = state.indiceTarjeta.get(sub.id) || 0;
    const siguiente = Math.max(0, Math.min(mazo.length - 1, actual + delta));
    if (siguiente === actual) return;
    state.resumenSubcategoria.delete(sub.id);
    state.indiceTarjeta.set(sub.id, siguiente);
    renderPractica(sub);
  }

  function mezclarMazoActivo() {
    const sub = obtenerSubcategoriaActiva();
    if (!sub) return;
    state.resumenSubcategoria.delete(sub.id);
    const copia = mezclarArray(state.mazos.get(sub.id) || obtenerFlashcardsFiltradas(sub));
    copia.forEach((c) => {
      if (!state.respuestasSesion.has(c.id)) {
        state.opcionesOrdenadas.delete(c.id);
      }
    });
    state.mazos.set(sub.id, copia);
    state.indiceTarjeta.set(sub.id, 0);
    renderPractica(sub);
  }

  function alternarSoloFalladasSub() {
    const sub = obtenerSubcategoriaActiva();
    if (!sub) return;
    state.resumenSubcategoria.delete(sub.id);
    state.soloFalladasSub = !state.soloFalladasSub;
    reconstruirMazosPorFiltro();
    state.indiceTarjeta.set(sub.id, 0);
    renderPractica(sub);
  }

  function reiniciarSubcategoriaActiva() {
    const cat = obtenerCategoriaActiva();
    const sub = obtenerSubcategoriaActiva();
    if (!cat || !sub) return;

    const filtradas = obtenerFlashcardsFiltradas(sub);
    const totAntes = filtradas.length;
    const domAntes = contarDominadasSubcategoria(sub);
    const huboRespondidas = filtradas.some((c) => state.respuestasSesion.has(c.id));
    const pctAntes = totAntes > 0 ? Math.round((domAntes / totAntes) * 100) : 0;

    const msg =
      domAntes > 0 || huboRespondidas
        ? `¿Reiniciar "${sub.titulo}" para volver a probar tus conocimientos?\n\nTu puntaje anterior (${pctAntes}% · ${domAntes}/${totAntes}) quedará guardado como referencia.`
        : `¿Reiniciar el progreso de "${sub.titulo}"?`;
    if (!window.confirm(msg)) return;

    // Guardar % anterior SOLO si hubo avance real (evitar pisar con 0% en doble reinicio)
    if (totAntes > 0 && (domAntes > 0 || huboRespondidas)) {
      state.prevScores.set(sub.id, {
        pct: pctAntes,
        dominadas: domAntes,
        total: totAntes,
        fecha: new Date().toISOString()
      });
      guardarPrevScores();
    }

    filtradas.forEach((c) => {
      state.dominadas.delete(c.id);
      state.falladas.delete(c.id);
      state.respuestasSesion.delete(c.id);
      state.opcionesOrdenadas.delete(c.id);
      state.bancosOrdenados.delete(c.id);
    });
    guardarFalladas();
    state.soloFalladasSub = false;
    state.resumenSubcategoria.delete(sub.id);

    if (window.HorizonteAuth && window.HorizonteAuth.isAuthenticated()) {
      const cardsMeta = filtradas.map((c) => ({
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

  function reiniciarTodoElProgreso() {
    let totalPreguntas = 0;
    let totalDominadas = 0;
    state.categorias.forEach((cat) => {
      cat.subcategorias.forEach((sub) => {
        const filtradas = obtenerFlashcardsFiltradas(sub);
        totalPreguntas += filtradas.length;
        totalDominadas += contarDominadasSubcategoria(sub);
      });
    });

    const pctGlobal = totalPreguntas > 0 ? Math.round((totalDominadas / totalPreguntas) * 100) : 0;
    const huboAvance = totalDominadas > 0 || state.falladas.size > 0 || state.respuestasSesion.size > 0;
    const msg = huboAvance
      ? `¿Reiniciar TODAS las preguntas de todos los temas para empezar de cero?\n\nTu avance actual es ${pctGlobal}% (${totalDominadas}/${totalPreguntas} dominadas). El puntaje anterior de cada tema con progreso quedará guardado como referencia.`
      : "¿Reiniciar el progreso global de todas las preguntas?";
    if (!window.confirm(msg)) return;

    // Guardar referencia de puntaje anterior por cada subcategoría que tenía avance
    const ahoraIso = new Date().toISOString();
    state.categorias.forEach((cat) => {
      cat.subcategorias.forEach((sub) => {
        const filtradas = obtenerFlashcardsFiltradas(sub);
        const tot = filtradas.length;
        if (tot === 0) return;
        const dom = contarDominadasSubcategoria(sub);
        const huboResp = filtradas.some((c) => state.respuestasSesion.has(c.id));
        if (dom > 0 || huboResp) {
          state.prevScores.set(sub.id, {
            pct: Math.round((dom / tot) * 100),
            dominadas: dom,
            total: tot,
            fecha: ahoraIso
          });
        }
      });
    });
    guardarPrevScores();

    state.dominadas.clear();
    state.falladas.clear();
    state.fechasRepaso.clear();
    state.respuestasSesion.clear();
    state.opcionesOrdenadas.clear();
    state.bancosOrdenados.clear();
    state.pistasAbiertas.clear();
    state.resumenSubcategoria.clear();
    state.soloFalladasSub = false;

    guardarFalladas();
    guardarFechasRepaso();

    if (window.HorizonteAuth && window.HorizonteAuth.isAuthenticated()) {
      if (typeof window.HorizonteAuth.resetAllProgress === "function") {
        window.HorizonteAuth.resetAllProgress();
      }
    } else {
      guardarProgreso();
    }

    reconstruirMazosPorFiltro();
    state.categorias.forEach((cat) => {
      cat.subcategorias.forEach((sub) => {
        state.indiceTarjeta.set(sub.id, 0);
      });
    });

    cerrarMenusFlotantes();
    const userDropdown = document.getElementById("user-dropdown");
    const userMenuBtn = document.getElementById("user-menu-btn");
    if (userDropdown && !userDropdown.hidden) {
      userDropdown.hidden = true;
      userMenuBtn?.setAttribute("aria-expanded", "false");
    }

    renderTarjetasCategorias();
    actualizarResumenGlobal();

    if (state.vistaActual === "estudio") {
      const cat = obtenerCategoriaActiva();
      const sub = obtenerSubcategoriaActiva();
      if (cat && sub) {
        renderBarraSubcategorias(cat, sub);
        renderPractica(sub);
      }
    }
  }

  // ============================================================================
  // Vista 4: Simulacro de Examen y Repaso Global de Falladas
  // ============================================================================
  function escHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function prepararOpcionesSimulacro(pregunta) {
    if (pregunta.tipo === "vof") {
      return [
        { clave: "V", texto: "Verdadero", esCorrecta: pregunta.correcta === true },
        { clave: "F", texto: "Falso", esCorrecta: pregunta.correcta === false }
      ];
    }
    const crudas = Array.isArray(pregunta.opciones) ? pregunta.opciones : [];
    const mezcladas = mezclarArray(crudas.map((texto, idx) => ({ texto, esCorrecta: idx === pregunta.correcta })));
    return mezcladas.map((it, idx) => ({
      clave: LETRAS_OPCIONES[idx] || String(idx + 1),
      texto: it.texto,
      esCorrecta: it.esCorrecta
    }));
  }

  function seleccionarPreguntasBalanceadas(cantidad) {
    const porCat = state.categorias
      .map((cat) => {
        const pool = [];
        cat.subcategorias.forEach((sub) => {
          obtenerFlashcardsFiltradas(sub).forEach((card) => {
            if (card.tipo !== "etiquetado") {
              pool.push({ card, cat, sub });
            }
          });
        });
        return { cat, pool: mezclarArray(pool) };
      })
      .filter((x) => x.pool.length > 0);

    const seleccion = [];
    const usadas = new Set();
    let ronda = 0;
    while (seleccion.length < cantidad) {
      let agregoEnRonda = false;
      for (let i = 0; i < porCat.length && seleccion.length < cantidad; i++) {
        const item = porCat[i].pool[ronda];
        if (item && !usadas.has(item.card.id)) {
          usadas.add(item.card.id);
          seleccion.push(item);
          agregoEnRonda = true;
        }
      }
      if (!agregoEnRonda) break;
      ronda += 1;
    }
    return mezclarArray(seleccion);
  }

  function formatoTimerSeg(seg) {
    const s = Math.max(0, Math.floor(seg));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function abrirEntrenamiento(tipo, actualizarHash = true) {
    detenerTimerSimulacro();
    cancelarAutoAvance();
    window.HorizonteLab?.unmount?.();
    cerrarMenusFlotantes();
    state.vistaActual = "entrenamiento";
    state.entrenamiento.tipo = tipo;
    state.entrenamiento.opcionesMap.clear();
    state.entrenamiento.respuestas.clear();
    state.entrenamiento.dudosas.clear();
    state.entrenamiento.indice = 0;

    dom.vistaHome.hidden = true;
    dom.estudioPanel.hidden = true;
    if (dom.planificadorPanel) dom.planificadorPanel.hidden = true;
    if (dom.entrenamientoPanel) dom.entrenamientoPanel.hidden = false;
    if (dom.navCategoriasWrapper) dom.navCategoriasWrapper.hidden = false;
    if (dom.subnavBarWrapper) dom.subnavBarWrapper.hidden = true;
    sincronizarUiModoEstudio();

    renderNavegacion();

    if (tipo === "falladas") {
      const lista = mezclarArray(
        obtenerFalladasFiltradasGlobal().filter((x) => x.card.tipo !== "etiquetado")
      );
      state.entrenamiento.preguntas = lista;
      lista.forEach((it) => {
        state.entrenamiento.opcionesMap.set(it.card.id, prepararOpcionesSimulacro(it.card));
      });
      state.entrenamiento.fase = "activo";
    } else if (tipo === "repaso") {
      const rep = obtenerRepasoEspaciadoGlobal();
      const lista = rep.seleccion;
      state.entrenamiento.preguntas = lista;
      lista.forEach((it) => {
        state.entrenamiento.opcionesMap.set(it.card.id, prepararOpcionesSimulacro(it.card));
      });
      state.entrenamiento.fase = "activo";
    } else {
      state.entrenamiento.fase = "setup";
    }

    if (actualizarHash) {
      const target = tipo === "falladas" ? "#falladas" : tipo === "repaso" ? "#repaso" : "#simulacro";
      if (window.location.hash !== target) window.location.hash = target;
    }
    renderEntrenamiento();
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function iniciarSimulacro() {
    const e = state.entrenamiento;
    detenerTimerSimulacro();
    cancelarAutoAvance();
    const lista = seleccionarPreguntasBalanceadas(e.cantidad);
    e.preguntas = lista;
    e.opcionesMap.clear();
    e.respuestas.clear();
    e.dudosas.clear();
    lista.forEach((it) => {
      e.opcionesMap.set(it.card.id, prepararOpcionesSimulacro(it.card));
    });
    e.indice = 0;
    e.fase = "activo";
    e.inicioMs = Date.now();
    e.restanteSeg = e.minutos > 0 ? e.minutos * 60 : 0;

    if (e.minutos > 0) {
      e.timerId = window.setInterval(() => {
        e.restanteSeg -= 1;
        const el = document.getElementById("sim-timer-display");
        if (el) {
          el.textContent = `⏱ ${formatoTimerSeg(e.restanteSeg)}`;
          el.classList.toggle("is-urgent", e.restanteSeg <= 180);
        }
        if (e.restanteSeg <= 0) {
          entregarSimulacro();
        }
      }, 1000);
    }
    renderEntrenamiento();
  }

  function alternarMarcarEntrenamiento() {
    const e = state.entrenamiento;
    if (state.vistaActual !== "entrenamiento" || e.fase !== "activo") return;
    const item = e.preguntas[e.indice];
    if (!item) return;

    cancelarAutoAvance();
    if (e.tipo === "simulacro") {
      if (e.dudosas.has(item.card.id)) {
        e.dudosas.delete(item.card.id);
      } else {
        e.dudosas.add(item.card.id);
      }
      renderEntrenamiento();
      return;
    }

    if (state.falladas.has(item.card.id)) {
      state.falladas.delete(item.card.id);
    } else {
      state.falladas.add(item.card.id);
    }
    guardarFalladas();
    actualizarResumenGlobal();
    renderEntrenamiento();
  }

  function responderEntrenamiento(opcionIdx) {
    const e = state.entrenamiento;
    const item = e.preguntas[e.indice];
    if (!item) return;
    const ops = e.opcionesMap.get(item.card.id) || [];
    const elegida = ops[opcionIdx];
    if (!elegida) return;

    cancelarAutoAvance();

    if (e.tipo === "falladas" || e.tipo === "repaso") {
      if (e.respuestas.has(item.card.id)) return;
      const esCorrecta = Boolean(elegida.esCorrecta);
      e.respuestas.set(item.card.id, { opcionIdx, esCorrecta });
      if (esCorrecta) {
        state.dominadas.add(item.card.id);
        state.falladas.delete(item.card.id);
      } else {
        if (e.tipo === "repaso") state.dominadas.delete(item.card.id);
        state.falladas.add(item.card.id);
      }
      registrarActividadEstudio(item.card.id, esCorrecta);
      guardarFalladas();
      if (window.HorizonteAuth && window.HorizonteAuth.isAuthenticated()) {
        window.HorizonteAuth.setCardMastered({
          cardId: item.card.id,
          categoryId: item.cat.id,
          subcategoryId: item.sub.id,
          mastered: esCorrecta,
          allMasteredSet: state.dominadas
        });
      } else {
        guardarProgreso();
      }
      actualizarResumenGlobal();
      renderEntrenamiento();

      if (esCorrecta && state.autoAvancePractica) {
        const idxSnap = e.indice;
        const tipoSnap = e.tipo;
        state.autoAvanceTimerId = window.setTimeout(() => {
          state.autoAvanceTimerId = null;
          if (state.vistaActual !== "entrenamiento" || e.fase !== "activo" || e.tipo !== tipoSnap) return;
          if (e.indice !== idxSnap) return;
          if (e.indice < e.preguntas.length - 1) {
            e.indice += 1;
            renderEntrenamiento();
          } else if (e.respuestas.size === e.preguntas.length) {
            e.fase = "resultado";
            renderEntrenamiento();
          }
        }, 180);
      }
      return;
    }

    // Modo Simulacro: guarda selección sin revelar respuesta hasta entregar
    e.respuestas.set(item.card.id, { opcionIdx, esCorrecta: Boolean(elegida.esCorrecta) });
    renderEntrenamiento();

    if (state.autoAvanceSimulacro && e.indice < e.preguntas.length - 1) {
      const idxSnap = e.indice;
      state.autoAvanceTimerId = window.setTimeout(() => {
        state.autoAvanceTimerId = null;
        if (state.vistaActual !== "entrenamiento" || e.fase !== "activo" || e.tipo !== "simulacro") return;
        if (e.indice !== idxSnap) return;
        e.indice += 1;
        renderEntrenamiento();
      }, 160);
    }
  }

  function entregarSimulacro() {
    const e = state.entrenamiento;
    detenerTimerSimulacro();
    e.fase = "resultado";

    // Registrar resultados del simulacro en lote (evitando escrituras repetidas a localStorage)
    const ahora = Date.now();
    const loteSync = [];
    state.diasEstudio.add(claveDiaLocal(new Date()));
    e.preguntas.forEach((it) => {
      const resp = e.respuestas.get(it.card.id);
      if (!resp || !resp.esCorrecta) {
        state.falladas.add(it.card.id);
      } else {
        state.dominadas.add(it.card.id);
        state.falladas.delete(it.card.id);
        state.fechasRepaso.set(it.card.id, ahora);
        loteSync.push({
          cardId: it.card.id,
          categoryId: it.cat?.id || null,
          subcategoryId: it.sub?.id || null,
          mastered: true
        });
      }
    });
    guardarDiasEstudio();
    guardarFechasRepaso();
    guardarFalladas();
    if (window.HorizonteAuth && window.HorizonteAuth.isAuthenticated()) {
      if (loteSync.length && typeof window.HorizonteAuth.syncMasteredCards === "function") {
        window.HorizonteAuth.syncMasteredCards(loteSync, state.dominadas);
      }
    } else {
      guardarProgreso();
    }
    actualizarResumenGlobal();
    renderEntrenamiento();
  }

  function renderEntrenamiento() {
    if (!dom.entrenamientoBody) return;
    const e = state.entrenamiento;
    const cursoNombre = obtenerCursoPerfil() === "timonel" ? "Timonel de Yate" : "Patrón de Yate";

    if (e.tipo === "falladas" || e.tipo === "repaso") {
      const esRepaso = e.tipo === "repaso";
      if (dom.entrenamientoBadgeMeta) {
        dom.entrenamientoBadgeMeta.textContent = esRepaso
          ? `Repaso espaciado · ${cursoNombre}`
          : `Repaso de falladas · ${cursoNombre}`;
      }
      if (!e.preguntas.length) {
        dom.entrenamientoBody.innerHTML = esRepaso
          ? `
          <div class="sim-setup-head">
            <h2>Todavía no hay tarjetas listas para repaso espaciado</h2>
            <p>A medida que domines preguntas en Modo Práctica o Simulacro, el sistema las agendará automáticamente para repasarlas a los ${REPASO_DIAS_UMBRAL} días y fijarlas a largo plazo.</p>
          </div>
          <button type="button" id="ent-ir-sim" class="btn btn-primary">Hacer un Simulacro de Examen</button>
        `
          : `
          <div class="sim-setup-head">
            <h2>¡Sin preguntas falladas pendientes!</h2>
            <p>A medida que respondas preguntas en Modo Práctica o en un Simulacro, cualquier error quedará guardado acá para repasarlo enfocado.</p>
          </div>
          <button type="button" id="ent-ir-sim" class="btn btn-primary">Hacer un Simulacro de Examen</button>
        `;
        dom.entrenamientoBody.querySelector("#ent-ir-sim")?.addEventListener("click", () => abrirEntrenamiento("simulacro", true));
        return;
      }

      if (e.fase === "resultado") {
        const total = e.preguntas.length;
        let correctas = 0;
        let erroneas = 0;
        let sinResp = 0;
        e.preguntas.forEach((it) => {
          const r = e.respuestas.get(it.card.id);
          if (!r) sinResp += 1;
          else if (r.esCorrecta) correctas += 1;
          else erroneas += 1;
        });
        const pct = total > 0 ? Math.round((correctas / total) * 100) : 0;
        const aprobado = pct >= 70;
        dom.entrenamientoBody.innerHTML = `
          <div class="sim-report-banner ${aprobado ? "is-pass" : "is-fail"}">
            <div>
              <p style="font-size:0.78rem;font-weight:800;text-transform:uppercase;letter-spacing:0.8px;opacity:0.88;margin:0;">
                Resultado · ${esRepaso ? "Repaso espaciado" : "Repaso de falladas"}
              </p>
              <h2 style="font-size:1.55rem;margin:0.25rem 0 0.2rem;">${aprobado ? "✓ ¡Excelente repaso!" : "Seguí practicando"}</h2>
              <p style="font-size:0.9rem;opacity:0.92;margin:0;">${correctas} correctas · ${erroneas} erróneas${sinResp > 0 ? ` · ${sinResp} sin responder` : ""} (de ${total})</p>
            </div>
            <div class="sim-report-score">${pct}%</div>
          </div>
          <div class="quiz-resumen-stats">
            <div class="quiz-resumen-stat is-ok"><span class="quiz-resumen-stat-num">${correctas}</span><span class="quiz-resumen-stat-lbl">Correctas</span></div>
            <div class="quiz-resumen-stat is-err"><span class="quiz-resumen-stat-num">${erroneas}</span><span class="quiz-resumen-stat-lbl">Erróneas</span></div>
            ${sinResp > 0 ? `<div class="quiz-resumen-stat is-pending"><span class="quiz-resumen-stat-num">${sinResp}</span><span class="quiz-resumen-stat-lbl">Sin responder</span></div>` : `<div class="quiz-resumen-stat"><span class="quiz-resumen-stat-num">${total}</span><span class="quiz-resumen-stat-lbl">Total</span></div>`}
          </div>
          <div class="quiz-resumen-actions">
            <button type="button" id="ent-res-volver" class="btn btn-outline">Revisar preguntas <kbd class="btn-kbd-hint">R</kbd></button>
            <button type="button" id="ent-res-inicio" class="btn btn-primary">Volver al inicio <kbd class="btn-kbd-hint">Enter</kbd></button>
          </div>
        `;
        dom.entrenamientoBody.querySelector("#ent-res-volver")?.addEventListener("click", () => {
          e.fase = "activo";
          renderEntrenamiento();
        });
        dom.entrenamientoBody.querySelector("#ent-res-inicio")?.addEventListener("click", () => mostrarHome(true));
        return;
      }

      const item = e.preguntas[e.indice];
      const ops = e.opcionesMap.get(item.card.id) || [];
      const resp = e.respuestas.get(item.card.id) || null;
      const esVoF = item.card.tipo === "vof";
      const tieneImagen = Boolean(item.card.imagen?.src);
      const estaMarcadaRepaso = state.falladas.has(item.card.id);
      const resueltas = Array.from(e.respuestas.values()).filter((r) => r.esCorrecta).length;
      const etiquetaContador = esRepaso ? "Repaso" : "Fallada";
      const etiquetaOk = esRepaso ? "Reforzadas hoy" : "Corregidas ahora";
      const diasInfo = esRepaso && Number.isFinite(item.dias)
        ? (item.dias >= REPASO_DIAS_UMBRAL ? ` · Hace ${item.dias} d` : item.dias > 0 ? ` · Hace ${item.dias} d` : " · Reciente")
        : "";
      const pctBar = e.preguntas.length > 0 ? Math.round((e.respuestas.size / e.preguntas.length) * 100) : 0;
      const feedbackHtml = resp
        ? `<div class="quiz-feedback ${resp.esCorrecta ? "is-correct" : "is-wrong"}">
             <p class="quiz-feedback-titulo">${resp.esCorrecta ? (esRepaso ? "✓ ¡Bien! Memoria reforzada por 14 días más" : "✓ ¡Excelente! Salió de tu lista de falladas") : "✕ Incorrecta — quedó guardada en Falladas para repasar"}</p>
             <p class="quiz-feedback-texto">${escHtml(item.card.explicacion || "")}</p>
           </div>`
        : "";

      dom.entrenamientoBody.innerHTML = `
        <div class="sim-exam-bar">
          <div class="practica-metricas">
            <span class="metrica-pill">${etiquetaContador} ${e.indice + 1} de ${e.preguntas.length}${diasInfo}</span>
            <span class="metrica-pill metrica-exito">${etiquetaOk}: ${resueltas} / ${e.preguntas.length}</span>
          </div>
          <span class="metrica-pill">${escHtml(item.cat.titulo)} · ${escHtml(item.sub.titulo)}</span>
        </div>
        <div class="progreso-track" aria-hidden="true"><div class="progreso-fill" style="width:${pctBar}%"></div></div>
        <article class="quiz-card">
          <div class="quiz-card-meta">
            <div class="quiz-badges-left">
              <span class="quiz-tipo-badge ${esVoF ? "is-vof" : ""}">${esVoF ? "Verdadero / Falso" : "Multiple Choice"}</span>
              <span class="quiz-nivel-badge">${escHtml(item.cat.titulo)}</span>
            </div>
            <div class="quiz-meta-right">
              <button type="button" id="ent-btn-flag" class="btn-quiz-flag ${estaMarcadaRepaso ? "is-flagged" : ""}" aria-pressed="${String(estaMarcadaRepaso)}" title="Marcar para repasar (tecla M)">
                <span class="flag-icon" aria-hidden="true">&#9873;</span>
                <span class="flag-label">${estaMarcadaRepaso ? "En repaso" : "Repasar"}</span>
                <kbd class="flag-kbd">M</kbd>
              </button>
              <span class="quiz-estado-badge ${resp?.esCorrecta ? "is-mastered" : ""}">${resp ? (resp.esCorrecta ? (esRepaso ? "✓ Reforzada (+14 d)" : "✓ Corregida") : (esRepaso ? "✕ Pasó a falladas" : "✕ Sigue en falladas")) : "Pendiente"}</span>
            </div>
          </div>
          <div class="quiz-card-body ${tieneImagen ? "" : "is-text-only"}">
            <div class="quiz-col-prompt">
              <p class="quiz-pregunta">${escHtml(item.card.pregunta)}</p>
              ${
                tieneImagen
                  ? `<figure class="quiz-media ${item.card.imagen.src.includes("assets/luces/") ? "is-dark" : ""}"><img class="quiz-imagen is-zoomable-img" title="Tocá para ampliar" src="${escHtml(item.card.imagen.src)}" alt="${escHtml(item.card.imagen.alt || "")}">${item.card.imagen.caption ? `<figcaption class="quiz-imagen-caption">${escHtml(item.card.imagen.caption)}</figcaption>` : ""}</figure>`
                  : `<div class="quiz-feedback-slot">${feedbackHtml}</div>`
              }
            </div>
            <div class="quiz-col-answers">
              <div class="quiz-opciones ${esVoF ? "is-vof" : ""}">
                ${ops
                  .map((op, idx) => {
                    let cls = "quiz-opcion-btn";
                    if (resp) {
                      if (op.esCorrecta) cls += " is-correct";
                      else if (idx === resp.opcionIdx) cls += " is-wrong";
                      else cls += " is-dimmed";
                    }
                    return `<button type="button" class="${cls}" data-ent-op="${idx}" ${resp ? "disabled" : ""}>
                      <span class="quiz-opcion-key">${escHtml(op.clave)}</span>
                      <span class="quiz-opcion-text">${escHtml(op.texto)}</span>
                      <span class="quiz-opcion-shortcut" aria-hidden="true">${esVoF ? escHtml(op.clave) : idx + 1}</span>
                    </button>`;
                  })
                  .join("")}
              </div>
              ${tieneImagen ? feedbackHtml : ""}
            </div>
          </div>
          <div class="quiz-card-footer">
            <div class="quiz-controles">
              <button type="button" id="ent-prev" class="btn btn-outline" ${e.indice === 0 ? "disabled" : ""}>&larr; Anterior</button>
              <div class="indicadores">
                ${e.preguntas
                  .map((it, idx) => {
                    const r = e.respuestas.get(it.card.id);
                    const flg = state.falladas.has(it.card.id);
                    let cls = `indicador-btn${idx === e.indice ? " is-current" : ""}`;
                    if (r && !r.esCorrecta) cls += " is-wrong";
                    else if (flg) cls += " is-flagged";
                    else if (r && r.esCorrecta) cls += " is-mastered";
                    return `<button type="button" class="${cls}" data-ent-jump="${idx}">${idx + 1}</button>`;
                  })
                  .join("")}
              </div>
              <div class="quiz-controles-next">
                ${
                  e.indice < e.preguntas.length - 1
                    ? `<button type="button" id="ent-next" class="btn btn-primary">Siguiente &rarr;</button>`
                    : `<button type="button" id="ent-finish" class="btn btn-primary btn-finalizar">Finalizar intento &#10003;</button>`
                }
              </div>
            </div>
          </div>
        </article>
        <p class="atajos-ayuda">Atajos: <kbd>1</kbd>–<kbd>4</kbd> o <kbd>V</kbd>/<kbd>F</kbd> responder &middot; <kbd>Espacio</kbd>/<kbd>Enter</kbd> siguiente &middot; <kbd>&larr;</kbd>/<kbd>&rarr;</kbd> navegar &middot; <kbd>M</kbd> repasar</p>
      `;

      dom.entrenamientoBody.querySelector("#ent-btn-flag")?.addEventListener("click", alternarMarcarEntrenamiento);
      dom.entrenamientoBody.querySelectorAll("[data-ent-op]").forEach((btn) => {
        btn.addEventListener("click", () => responderEntrenamiento(Number(btn.dataset.entOp)));
      });
      dom.entrenamientoBody.querySelector("#ent-prev")?.addEventListener("click", () => {
        if (e.indice > 0) {
          cancelarAutoAvance();
          e.indice -= 1;
          renderEntrenamiento();
        }
      });
      dom.entrenamientoBody.querySelector("#ent-next")?.addEventListener("click", () => {
        if (e.indice < e.preguntas.length - 1) {
          cancelarAutoAvance();
          e.indice += 1;
          renderEntrenamiento();
        }
      });
      dom.entrenamientoBody.querySelector("#ent-finish")?.addEventListener("click", () => {
        cancelarAutoAvance();
        e.fase = "resultado";
        renderEntrenamiento();
      });
      dom.entrenamientoBody.querySelectorAll("[data-ent-jump]").forEach((btn) => {
        btn.addEventListener("click", () => {
          cancelarAutoAvance();
          e.indice = Number(btn.dataset.entJump);
          renderEntrenamiento();
        });
      });
      dom.entrenamientoBody.querySelector(".indicador-btn.is-current")?.scrollIntoView({ inline: "nearest", block: "nearest" });
      return;
    }

    // ---- MODO SIMULACRO DE EXAMEN ----
    if (dom.entrenamientoBadgeMeta) {
      dom.entrenamientoBadgeMeta.textContent = `Simulacro · ${cursoNombre}`;
    }

    if (e.fase === "setup") {
      const disponibles = seleccionarPreguntasBalanceadas(999).length;
      dom.entrenamientoBody.innerHTML = `
        <div class="sim-setup-head">
          <h2>Simulacro de Examen · ${escHtml(cursoNombre)}</h2>
          <p>Mezcla balanceada de las 5 áreas oficiales según tu perfil actual. Sin pistas ni corrección inmediata hasta entregar, con nota final (aprobación ≥ 70%) y desglose por área.</p>
        </div>
        <div class="sim-setup-grid">
          <div class="sim-config-box">
            <label>Cantidad de preguntas (disponibles: ${disponibles})</label>
            <div class="sim-pill-group">
              ${[20, 30, 40, 50]
                .map(
                  (n) =>
                    `<button type="button" class="sim-pill-btn ${e.cantidad === n ? "is-active" : ""}" data-sim-cant="${n}">${n} preguntas</button>`
                )
                .join("")}
            </div>
          </div>
          <div class="sim-config-box">
            <label>Temporizador opcional</label>
            <div class="sim-pill-group">
              ${[
                { m: 0, lbl: "Sin límite" },
                { m: 30, lbl: "30 min" },
                { m: 45, lbl: "45 min" },
                { m: 60, lbl: "60 min" }
              ]
                .map(
                  (t) =>
                    `<button type="button" class="sim-pill-btn ${e.minutos === t.m ? "is-active" : ""}" data-sim-min="${t.m}">${t.lbl}</button>`
                )
                .join("")}
            </div>
          </div>
        </div>
        <div style="display:flex;gap:0.65rem;flex-wrap:wrap;align-items:center;">
          <button type="button" id="btn-sim-comenzar" class="btn btn-primary">Comenzar Simulacro &rarr;</button>
          <span style="font-size:0.84rem;color:var(--text-muted);">Las preguntas que erres se guardan automáticamente en <strong>Falladas</strong> para repasarlas después.</span>
        </div>
      `;

      dom.entrenamientoBody.querySelectorAll("[data-sim-cant]").forEach((b) => {
        b.addEventListener("click", () => {
          e.cantidad = Number(b.dataset.simCant);
          renderEntrenamiento();
        });
      });
      dom.entrenamientoBody.querySelectorAll("[data-sim-min]").forEach((b) => {
        b.addEventListener("click", () => {
          e.minutos = Number(b.dataset.simMin);
          renderEntrenamiento();
        });
      });
      dom.entrenamientoBody.querySelector("#btn-sim-comenzar")?.addEventListener("click", iniciarSimulacro);
      return;
    }

    if (e.fase === "activo") {
      const item = e.preguntas[e.indice];
      const ops = e.opcionesMap.get(item.card.id) || [];
      const resp = e.respuestas.get(item.card.id) || null;
      const esVoF = item.card.tipo === "vof";
      const tieneImagen = Boolean(item.card.imagen?.src);
      const esDudosa = e.dudosas.has(item.card.id);
      const cantDudosas = e.dudosas.size;
      const respondidasCount = e.respuestas.size;
      const pctBar = Math.round((respondidasCount / e.preguntas.length) * 100);

      dom.entrenamientoBody.innerHTML = `
        <div class="sim-exam-bar">
          <div class="practica-metricas">
            <span class="metrica-pill">Pregunta ${e.indice + 1} de ${e.preguntas.length}</span>
            <span class="metrica-pill metrica-exito">Respondidas: ${respondidasCount} / ${e.preguntas.length}</span>
            ${cantDudosas > 0 ? `<button type="button" id="btn-sim-next-dudosa" class="btn-quiz-flag is-flagged" title="Ir a la siguiente pregunta dudosa">&#9873; ${cantDudosas} dudosa${cantDudosas === 1 ? "" : "s"}</button>` : ""}
            ${e.minutos > 0 ? `<span id="sim-timer-display" class="sim-timer ${e.restanteSeg <= 180 ? "is-urgent" : ""}">⏱ ${formatoTimerSeg(e.restanteSeg)}</span>` : ""}
          </div>
          <button type="button" id="btn-sim-entregar" class="btn btn-primary">Entregar examen (${respondidasCount}/${e.preguntas.length})</button>
        </div>
        <div class="progreso-track" aria-hidden="true"><div class="progreso-fill" style="width:${pctBar}%"></div></div>
        <article class="quiz-card">
          <div class="quiz-card-meta">
            <div class="quiz-badges-left">
              <span class="quiz-tipo-badge ${esVoF ? "is-vof" : ""}">${esVoF ? "Verdadero / Falso" : "Multiple Choice"}</span>
              <span class="quiz-nivel-badge">${escHtml(item.cat.titulo)}</span>
            </div>
            <div class="quiz-meta-right">
              <button type="button" id="ent-btn-flag" class="btn-quiz-flag ${esDudosa ? "is-flagged" : ""}" aria-pressed="${String(esDudosa)}" title="Marcar como dudosa para revisar antes de entregar (tecla M)">
                <span class="flag-icon" aria-hidden="true">&#9873;</span>
                <span class="flag-label">${esDudosa ? "Dudosa" : "Marcar dudosa"}</span>
                <kbd class="flag-kbd">M</kbd>
              </button>
              <span class="quiz-estado-badge ${resp ? "is-mastered" : ""}">${resp ? "Marcada" : "Sin responder"}</span>
            </div>
          </div>
          <div class="quiz-card-body ${tieneImagen ? "" : "is-text-only"}">
            <div class="quiz-col-prompt">
              <p class="quiz-pregunta">${escHtml(item.card.pregunta)}</p>
              ${
                tieneImagen
                  ? `<figure class="quiz-media ${item.card.imagen.src.includes("assets/luces/") ? "is-dark" : ""}"><img class="quiz-imagen is-zoomable-img" title="Tocá para ampliar" src="${escHtml(item.card.imagen.src)}" alt="${escHtml(item.card.imagen.alt || "")}">${item.card.imagen.caption ? `<figcaption class="quiz-imagen-caption">${escHtml(item.card.imagen.caption)}</figcaption>` : ""}</figure>`
                  : ""
              }
            </div>
            <div class="quiz-col-answers">
              <div class="quiz-opciones ${esVoF ? "is-vof" : ""}">
                ${ops
                  .map((op, idx) => {
                    const picked = resp && resp.opcionIdx === idx;
                    return `<button type="button" class="quiz-opcion-btn sim-opcion-btn ${picked ? "is-picked" : ""}" data-ent-op="${idx}">
                      <span class="quiz-opcion-key">${escHtml(op.clave)}</span>
                      <span class="quiz-opcion-text">${escHtml(op.texto)}</span>
                      <span class="quiz-opcion-shortcut" aria-hidden="true">${esVoF ? escHtml(op.clave) : idx + 1}</span>
                    </button>`;
                  })
                  .join("")}
              </div>
            </div>
          </div>
          <div class="quiz-card-footer">
            <div class="quiz-controles">
              <button type="button" id="ent-prev" class="btn btn-outline" ${e.indice === 0 ? "disabled" : ""}>&larr; Anterior</button>
              <div class="indicadores">
                ${e.preguntas
                  .map((it, idx) => {
                    const esFlag = e.dudosas.has(it.card.id);
                    let cls = `indicador-btn${idx === e.indice ? " is-current" : ""}`;
                    if (esFlag) cls += " is-flagged";
                    else if (e.respuestas.has(it.card.id)) cls += " is-mastered";
                    return `<button type="button" class="${cls}" data-sim-jump="${idx}" title="${esFlag ? "Dudosa" : ""}">${idx + 1}</button>`;
                  })
                  .join("")}
              </div>
              <div class="quiz-controles-next">
                <button type="button" id="ent-next" class="btn btn-primary ${e.indice === e.preguntas.length - 1 ? "btn-finalizar" : ""}">${e.indice === e.preguntas.length - 1 ? "Finalizar intento &#10003;" : "Siguiente &rarr;"}</button>
              </div>
            </div>
          </div>
        </article>
        <p class="atajos-ayuda">Atajos: <kbd>1</kbd>–<kbd>4</kbd> o <kbd>V</kbd>/<kbd>F</kbd> marcar &middot; <kbd>Espacio</kbd>/<kbd>Enter</kbd> siguiente &middot; <kbd>&larr;</kbd>/<kbd>&rarr;</kbd> navegar &middot; <kbd>M</kbd> dudosa</p>
      `;

      dom.entrenamientoBody.querySelector("#ent-btn-flag")?.addEventListener("click", alternarMarcarEntrenamiento);
      dom.entrenamientoBody.querySelector("#btn-sim-next-dudosa")?.addEventListener("click", () => {
        cancelarAutoAvance();
        const totalP = e.preguntas.length;
        for (let step = 1; step <= totalP; step += 1) {
          const cand = (e.indice + step) % totalP;
          if (e.dudosas.has(e.preguntas[cand].card.id)) {
            e.indice = cand;
            renderEntrenamiento();
            break;
          }
        }
      });
      dom.entrenamientoBody.querySelectorAll("[data-ent-op]").forEach((btn) => {
        btn.addEventListener("click", () => responderEntrenamiento(Number(btn.dataset.entOp)));
      });
      dom.entrenamientoBody.querySelector("#ent-prev")?.addEventListener("click", () => {
        if (e.indice > 0) {
          cancelarAutoAvance();
          e.indice -= 1;
          renderEntrenamiento();
        }
      });
      dom.entrenamientoBody.querySelector("#ent-next")?.addEventListener("click", () => {
        cancelarAutoAvance();
        if (e.indice < e.preguntas.length - 1) {
          e.indice += 1;
          renderEntrenamiento();
        } else {
          const sinResp = e.preguntas.length - e.respuestas.size;
          const ok =
            sinResp === 0 ||
            window.confirm(`Te quedan ${sinResp} preguntas sin responder. ¿Querés entregar el examen igual?`);
          if (ok) entregarSimulacro();
        }
      });
      dom.entrenamientoBody.querySelector("#btn-sim-entregar")?.addEventListener("click", () => {
        cancelarAutoAvance();
        const sinResp = e.preguntas.length - e.respuestas.size;
        const ok =
          sinResp === 0 ||
          window.confirm(`Te quedan ${sinResp} preguntas sin responder. ¿Querés entregar el simulacro ahora?`);
        if (ok) entregarSimulacro();
      });
      dom.entrenamientoBody.querySelectorAll("[data-sim-jump]").forEach((btn) => {
        btn.addEventListener("click", () => {
          cancelarAutoAvance();
          e.indice = Number(btn.dataset.simJump);
          renderEntrenamiento();
        });
      });
      dom.entrenamientoBody.querySelector(".indicador-btn.is-current")?.scrollIntoView({ inline: "nearest", block: "nearest" });
      return;
    }

    // ---- RESULTADO DEL SIMULACRO ----
    const total = e.preguntas.length;
    let aciertos = 0;
    const porArea = new Map();
    const errores = [];
    const acertadas = [];

    e.preguntas.forEach((it) => {
      if (!porArea.has(it.cat.id)) {
        porArea.set(it.cat.id, { titulo: it.cat.titulo, ok: 0, tot: 0 });
      }
      const stat = porArea.get(it.cat.id);
      stat.tot += 1;
      const resp = e.respuestas.get(it.card.id);
      const ops = e.opcionesMap.get(it.card.id) || [];
      const corrOp = ops.find((o) => o.esCorrecta);
      if (resp && resp.esCorrecta) {
        aciertos += 1;
        stat.ok += 1;
        acertadas.push({
          item: it,
          correctaTxt: corrOp?.texto || "—"
        });
      } else {
        errores.push({
          item: it,
          elegidaTxt: resp ? ops[resp.opcionIdx]?.texto || "—" : "Sin responder",
          correctaTxt: corrOp?.texto || "—"
        });
      }
    });

    const pct = total > 0 ? Math.round((aciertos / total) * 100) : 0;
    const aprobado = pct >= 70;
    const durSeg = Math.max(1, Math.round((Date.now() - e.inicioMs) / 1000));

    dom.entrenamientoBody.innerHTML = `
      <div class="sim-report-banner ${aprobado ? "is-pass" : "is-fail"}">
        <div>
          <p style="font-size:0.78rem;font-weight:800;text-transform:uppercase;letter-spacing:0.8px;opacity:0.88;">
            Resultado del Simulacro · ${escHtml(cursoNombre)}
          </p>
          <h2 style="font-size:1.6rem;margin:0.2rem 0;">${aprobado ? "✓ ¡Aprobado!" : "A reforzar antes del examen"}</h2>
          <p style="font-size:0.9rem;opacity:0.92;">${aciertos} correctas de ${total} · Tiempo: ${formatoTimerSeg(durSeg)} · Umbral: 70%</p>
        </div>
        <div class="sim-report-score">${pct}%</div>
      </div>

      <h3 style="font-size:1.05rem;color:var(--deep-lake);margin-bottom:0.65rem;">Desglose por área</h3>
      <div class="sim-areas-grid">
        ${Array.from(porArea.values())
          .map((a) => {
            const apct = a.tot > 0 ? Math.round((a.ok / a.tot) * 100) : 0;
            return `<div class="sim-area-card">
              <div class="sim-area-card-head">
                <span>${escHtml(a.titulo)}</span>
                <span>${a.ok}/${a.tot} (${apct}%)</span>
              </div>
              <div class="mini-track"><div class="mini-fill" style="width:${apct}%"></div></div>
            </div>`;
          })
          .join("")}
      </div>

      <div style="display:flex;gap:0.6rem;flex-wrap:wrap;margin-bottom:1.3rem;">
        <button type="button" id="btn-sim-nuevo" class="btn btn-primary">Nuevo Simulacro <kbd class="btn-kbd-hint">Enter</kbd></button>
        ${errores.length ? `<button type="button" id="btn-sim-repasar-err" class="btn btn-outline">Repasar mis falladas (${obtenerFalladasFiltradasGlobal().length}) <kbd class="btn-kbd-hint">R</kbd></button>` : ""}
        <button type="button" id="btn-sim-home" class="btn btn-ghost">Volver al inicio</button>
      </div>

      ${
        errores.length
          ? `<h3 style="font-size:1.05rem;color:var(--deep-lake);">Revisión de errores (${errores.length})</h3>
             <div class="sim-review-list">
               ${errores
                 .map(
                   (err) => `
                   <div class="sim-review-item">
                     <p class="sim-review-q">[${escHtml(err.item.cat.titulo)}] ${escHtml(err.item.card.pregunta)}</p>
                     <p class="sim-review-ans"><strong>Tu respuesta:</strong> ${escHtml(err.elegidaTxt)} &middot; <strong style="color:var(--green-600);">Correcta:</strong> ${escHtml(err.correctaTxt)}</p>
                     <p class="sim-review-exp">${escHtml(err.item.card.explicacion || "")}</p>
                   </div>`
                 )
                 .join("")}
             </div>`
          : `<div class="quiz-feedback is-correct"><p class="quiz-feedback-titulo">✓ ¡Puntaje perfecto sin errores!</p></div>`
      }
      ${
        acertadas.length
          ? `<details style="margin-top:1.25rem;">
               <summary style="cursor:pointer;font-weight:700;color:var(--deep-lake);padding:0.4rem 0;">Ver explicaciones de tus respuestas correctas (${acertadas.length})</summary>
               <div class="sim-review-list" style="margin-top:0.65rem;">
                 ${acertadas
                   .map(
                     (ok) => `
                     <div class="sim-review-item" style="border-left:3px solid var(--green-600);">
                       <p class="sim-review-q">[${escHtml(ok.item.cat.titulo)}] ${escHtml(ok.item.card.pregunta)}</p>
                       <p class="sim-review-ans"><strong style="color:var(--green-600);">✓ Correcta:</strong> ${escHtml(ok.correctaTxt)}</p>
                       <p class="sim-review-exp">${escHtml(ok.item.card.explicacion || "")}</p>
                     </div>`
                   )
                   .join("")}
               </div>
             </details>`
          : ""
      }
    `;

    dom.entrenamientoBody.querySelector("#btn-sim-nuevo")?.addEventListener("click", () => {
      e.fase = "setup";
      renderEntrenamiento();
    });
    dom.entrenamientoBody.querySelector("#btn-sim-repasar-err")?.addEventListener("click", () => abrirEntrenamiento("falladas", true));
    dom.entrenamientoBody.querySelector("#btn-sim-home")?.addEventListener("click", () => mostrarHome(true));
  }

  // ============================================================================
  // Lightbox Zoom para Diagramas e Imágenes + Buscador Global (Ctrl+K)
  // ============================================================================
  function normalizarBusqueda(txt) {
    return String(txt || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  function aplicarEscalaLightbox() {
    if (!dom.lightboxImg || !dom.lightboxZoomReset) return;
    const s = state.lightbox.escala;
    dom.lightboxImg.style.transform = `scale(${s})`;
    dom.lightboxZoomReset.textContent = `${Math.round(s * 100)}%`;
  }

  function abrirLightbox(src, caption = "", esOscura = false, rawSrc = "") {
    if (!dom.lightboxModal || !dom.lightboxImg || !src) return;
    cerrarMenusFlotantes();
    state.lightbox = {
      abierto: true,
      src: rawSrc || src,
      caption: caption || "Diagrama náutico",
      escala: 1
    };
    dom.lightboxImg.src = src;
    dom.lightboxImg.alt = state.lightbox.caption;
    if (dom.lightboxCaption) {
      dom.lightboxCaption.textContent = state.lightbox.caption;
    }
    if (dom.lightboxStage) {
      dom.lightboxStage.classList.toggle("is-dark-img", Boolean(esOscura));
    }
    aplicarEscalaLightbox();
    dom.lightboxModal.hidden = false;
  }

  function cerrarLightbox() {
    if (!dom.lightboxModal || dom.lightboxModal.hidden) return;
    dom.lightboxModal.hidden = true;
    state.lightbox.abierto = false;
    state.lightbox.escala = 1;
    if (dom.lightboxImg) {
      dom.lightboxImg.style.transform = "scale(1)";
    }
  }

  function abrirBuscadorGlobal() {
    if (!dom.searchModal || !dom.searchInput) return;
    if (
      window.HorizonteAuth &&
      ((!window.HorizonteAuth.isAuthenticated() && !esModoInvitado()) ||
        window.HorizonteAuth.isModalOpen())
    ) {
      return;
    }
    cerrarMenusFlotantes();
    cerrarLightbox();
    state.buscadorAbierto = true;
    dom.searchModal.hidden = false;
    dom.searchInput.value = "";
    renderResultadosBusqueda("");
    window.setTimeout(() => dom.searchInput.focus(), 10);
  }

  function cerrarBuscadorGlobal() {
    if (!dom.searchModal || dom.searchModal.hidden) return;
    dom.searchModal.hidden = true;
    state.buscadorAbierto = false;
  }

  function buscarEnPrograma(queryRaw) {
    const q = normalizarBusqueda(queryRaw);
    if (q.length < 2) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    const coincideTodos = (textoNorm) => tokens.every((t) => textoNorm.includes(t));

    const hits = [];
    const vistos = new Set();

    state.categorias.forEach((cat) => {
      cat.subcategorias.forEach((sub) => {
        const tituloSubNorm = normalizarBusqueda(`${cat.titulo} ${sub.titulo} ${sub.resumen || ""}`);
        if (coincideTodos(tituloSubNorm)) {
          const key = `sub:${sub.id}`;
          if (!vistos.has(key)) {
            vistos.add(key);
            hits.push({
              score: normalizarBusqueda(sub.titulo).includes(q) ? 100 : 80,
              tipo: sub.tipoEspecial === "meteo15" ? "Herramienta" : "Tema · Apunte",
              esPractica: false,
              titulo: sub.titulo,
              snippet: `${cat.titulo} — ${sub.resumen || sub.teoria?.introduccion || ""}`,
              catId: cat.id,
              subId: sub.id,
              modo: "apunte"
            });
          }
        }

        // Fórmulas
        (sub.teoria?.formulas || []).forEach((f) => {
          const blob = normalizarBusqueda(`${f.titulo} ${f.expresion} ${f.explicacion}`);
          if (coincideTodos(blob)) {
            const key = `form:${sub.id}:${f.titulo}`;
            if (!vistos.has(key)) {
              vistos.add(key);
              hits.push({
                score: 76,
                tipo: "Fórmula",
                esPractica: false,
                titulo: `${f.titulo} (${f.expresion})`,
                snippet: `${cat.titulo} · ${sub.titulo} — ${f.explicacion || ""}`,
                catId: cat.id,
                subId: sub.id,
                modo: "apunte"
              });
            }
          }
        });

        // Reglas mnemotécnicas
        (sub.teoria?.mnemotecnias || []).forEach((m) => {
          const blob = normalizarBusqueda(`${m.regla} ${m.significado}`);
          if (coincideTodos(blob)) {
            const key = `mn:${sub.id}:${m.regla}`;
            if (!vistos.has(key)) {
              vistos.add(key);
              hits.push({
                score: 74,
                tipo: "Mnemotecnia",
                esPractica: false,
                titulo: m.regla,
                snippet: `${cat.titulo} · ${sub.titulo} — ${m.significado || ""}`,
                catId: cat.id,
                subId: sub.id,
                modo: "apunte"
              });
            }
          }
        });

        // Secciones de teoría
        (sub.teoria?.secciones || []).forEach((sec) => {
          const puntosTxt = (sec.puntos || []).join(" ");
          const blob = normalizarBusqueda(`${sec.titulo} ${puntosTxt}`);
          if (coincideTodos(blob)) {
            const key = `sec:${sub.id}:${sec.titulo}`;
            if (!vistos.has(key)) {
              vistos.add(key);
              const puntoMatch =
                (sec.puntos || []).find((p) => coincideTodos(normalizarBusqueda(p))) ||
                (sec.puntos || [])[0] ||
                "";
              hits.push({
                score: normalizarBusqueda(sec.titulo).includes(q) ? 72 : 55,
                tipo: "Apunte",
                esPractica: false,
                titulo: `${sec.titulo} · ${sub.titulo}`,
                snippet: puntoMatch.length > 130 ? `${puntoMatch.slice(0, 129)}…` : puntoMatch,
                catId: cat.id,
                subId: sub.id,
                modo: "apunte"
              });
            }
          }
        });

        // Flashcards filtradas por perfil activo
        obtenerFlashcardsFiltradas(sub).forEach((card) => {
          const blob = normalizarBusqueda(`${card.pregunta} ${card.explicacion || ""}`);
          if (coincideTodos(blob)) {
            const key = `card:${card.id}`;
            if (!vistos.has(key)) {
              vistos.add(key);
              hits.push({
                score: 48,
                tipo: "Pregunta · Práctica",
                esPractica: true,
                titulo: card.pregunta,
                snippet: `${cat.titulo} · ${sub.titulo}`,
                catId: cat.id,
                subId: sub.id,
                modo: "practica",
                cardId: card.id
              });
            }
          }
        });
      });
    });

    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, 18);
  }

  function abrirResultadoBusqueda(hit) {
    cerrarBuscadorGlobal();
    if (!hit) return;
    seleccionarCategoria(hit.catId, true, hit.subId, hit.modo);
    if (hit.modo === "practica" && hit.cardId) {
      const mazo = state.mazos.get(hit.subId) || [];
      const idx = mazo.findIndex((c) => c.id === hit.cardId);
      if (idx >= 0) {
        state.indiceTarjeta.set(hit.subId, idx);
        const sub = obtenerSubcategoriaActiva();
        if (sub) renderPractica(sub);
      }
    }
  }

  function actualizarSeleccionBuscador(nuevoIdx) {
    if (!dom.searchResults) return;
    const items = Array.from(dom.searchResults.querySelectorAll(".search-result-item"));
    if (!items.length) {
      state.buscadorIdx = -1;
      return;
    }
    const idx = ((nuevoIdx % items.length) + items.length) % items.length;
    state.buscadorIdx = idx;
    items.forEach((el, i) => {
      const sel = i === idx;
      el.classList.toggle("is-selected", sel);
      el.setAttribute("aria-selected", String(sel));
    });
    items[idx].scrollIntoView({ block: "nearest" });
  }

  function renderResultadosBusqueda(queryRaw) {
    if (!dom.searchResults || !dom.searchMeta) return;
    state.buscadorIdx = -1;
    const q = String(queryRaw || "").trim();
    if (q.length < 2) {
      dom.searchMeta.textContent =
        "Escribí al menos 2 letras para buscar en las 5 áreas, apuntes, fórmulas, mnemotecnias y flashcards (usá ↑/↓ y Enter).";
      dom.searchResults.innerHTML =
        `<div class="search-empty">Probá con <strong>boya cardinal</strong>, <strong>pampero</strong>, <strong>declinación</strong>, <strong>remolque</strong> o <strong>fondeo</strong>.</div>`;
      return;
    }

    const resultados = buscarEnPrograma(q);
    dom.searchMeta.textContent = resultados.length
      ? `${resultados.length} resultado${resultados.length === 1 ? "" : "s"} para «${q}» · ↑/↓ para navegar · Enter para abrir`
      : `Sin resultados para «${q}»`;

    dom.searchResults.innerHTML = "";
    if (!resultados.length) {
      dom.searchResults.innerHTML = `<div class="search-empty">No encontramos coincidencias. Probá con otra palabra clave náutica.</div>`;
      return;
    }

    resultados.forEach((hit, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `search-result-item${idx === 0 ? " is-selected" : ""}`;
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", String(idx === 0));

      const top = document.createElement("div");
      top.className = "search-result-top";

      const title = document.createElement("span");
      title.className = "search-result-title";
      title.textContent = hit.titulo;

      const badge = document.createElement("span");
      badge.className = `search-result-badge${hit.esPractica ? " is-practica" : ""}`;
      badge.textContent = hit.tipo;

      top.appendChild(title);
      top.appendChild(badge);

      const snip = document.createElement("p");
      snip.className = "search-result-snippet";
      snip.textContent = hit.snippet || "";

      btn.appendChild(top);
      btn.appendChild(snip);
      btn.addEventListener("mouseenter", () => actualizarSeleccionBuscador(idx));
      btn.addEventListener("click", () => abrirResultadoBusqueda(hit));
      dom.searchResults.appendChild(btn);
    });
    state.buscadorIdx = 0;
  }

  function registrarEventos() {
    if (dom.logoInicio) {
      dom.logoInicio.addEventListener("click", (event) => {
        event.preventDefault();
        mostrarHome(true);
      });
    }

    if (dom.btnVolverInicio) {
      dom.btnVolverInicio.addEventListener("click", () => mostrarHome(true));
    }

    if (dom.btnEntrenamientoVolver) {
      dom.btnEntrenamientoVolver.addEventListener("click", () => mostrarHome(true));
    }

    // Popover de progreso en navbar
    if (dom.progresoGlobalBtn && dom.progresoPopover) {
      dom.progresoGlobalBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        const abrir = dom.progresoPopover.hidden;
        cerrarMenusFlotantes();
        dom.progresoPopover.hidden = !abrir;
        dom.progresoGlobalBtn.setAttribute("aria-expanded", String(abrir));
      });
    }

    if (dom.btnPopoverSimulacro) {
      dom.btnPopoverSimulacro.addEventListener("click", () => abrirEntrenamiento("simulacro", true));
    }
    if (dom.btnPopoverFalladas) {
      dom.btnPopoverFalladas.addEventListener("click", () => abrirEntrenamiento("falladas", true));
    }
    if (dom.btnPopoverReiniciarTodo) {
      dom.btnPopoverReiniciarTodo.addEventListener("click", reiniciarTodoElProgreso);
    }
    if (dom.btnDropdownReiniciarTodo) {
      dom.btnDropdownReiniciarTodo.addEventListener("click", reiniciarTodoElProgreso);
    }

    // Acciones rápidas del Hero
    if (dom.btnHeroSimulacro) {
      dom.btnHeroSimulacro.addEventListener("click", () => abrirEntrenamiento("simulacro", true));
    }
    if (dom.btnHeroFalladas) {
      dom.btnHeroFalladas.addEventListener("click", () => abrirEntrenamiento("falladas", true));
    }
    if (dom.btnHeroContinuar) {
      dom.btnHeroContinuar.addEventListener("click", () => {
        if (state.ultimoTema) {
          state.subcategoriaActivaPorCat.set(state.ultimoTema.catId, state.ultimoTema.subId);
          seleccionarCategoria(state.ultimoTema.catId, true);
        }
      });
    }

    // Menú Exportar Teoría (PDF vectorial HD dependiente del perfil)
    if (dom.btnExportarPdf && dom.exportPdfDropdown) {
      dom.btnExportarPdf.addEventListener("click", (event) => {
        event.stopPropagation();
        const abrir = dom.exportPdfDropdown.hidden;
        cerrarMenusFlotantes();
        dom.exportPdfDropdown.hidden = !abrir;
        dom.btnExportarPdf.setAttribute("aria-expanded", String(abrir));
      });
    }

    const lanzarExport = (soloCatActiva, modoAlcance) => {
      cerrarMenusFlotantes();
      if (!window.HorizonteExportApuntes) return;
      const cat = obtenerCategoriaActiva();
      const categorias = soloCatActiva && cat ? [cat] : state.categorias;
      const tituloDocumento = soloCatActiva && cat ? `Apuntes de ${cat.titulo}` : "Programa Completo de Apuntes Náuticos";
      window.HorizonteExportApuntes.exportarTeoriaPDF({
        categorias,
        alcance: modoAlcance,
        tituloDocumento
      });
    };

    dom.btnExportCatPerfil?.addEventListener("click", () => lanzarExport(true, obtenerCursoPerfil()));
    dom.btnExportCatTodo?.addEventListener("click", () => lanzarExport(true, "todos"));
    dom.btnExportProgPerfil?.addEventListener("click", () => lanzarExport(false, obtenerCursoPerfil()));
    dom.btnExportProgTodo?.addEventListener("click", () => lanzarExport(false, "todos"));

    // Popover de Atajos de teclado
    if (dom.btnAtajosInfo && dom.atajosPopover) {
      dom.btnAtajosInfo.addEventListener("click", (event) => {
        event.stopPropagation();
        const abrir = dom.atajosPopover.hidden;
        cerrarMenusFlotantes();
        dom.atajosPopover.hidden = !abrir;
        dom.btnAtajosInfo.setAttribute("aria-expanded", String(abrir));
      });
    }

    if (dom.subnavBarWrapper) {
      dom.subnavBarWrapper.addEventListener("mouseenter", () => cancelarCierreSubnav());
      dom.subnavBarWrapper.addEventListener("mouseleave", () => programarCierreSubnav(190));
    }

    document.addEventListener("click", (event) => {
      if (
        state.subnavAbierta &&
        dom.subnavBarWrapper &&
        !dom.subnavBarWrapper.contains(event.target) &&
        (!dom.navCategoriasWrapper || !dom.navCategoriasWrapper.contains(event.target))
      ) {
        cerrarSubnav();
      }
      if (dom.exportPdfMenu && !dom.exportPdfMenu.contains(event.target) && dom.exportPdfDropdown && !dom.exportPdfDropdown.hidden) {
        dom.exportPdfDropdown.hidden = true;
        dom.btnExportarPdf?.setAttribute("aria-expanded", "false");
      }
      if (dom.progresoGlobalWrap && !dom.progresoGlobalWrap.contains(event.target) && dom.progresoPopover && !dom.progresoPopover.hidden) {
        dom.progresoPopover.hidden = true;
        dom.progresoGlobalBtn?.setAttribute("aria-expanded", "false");
      }
      if (dom.atajosPopover && !dom.atajosPopover.hidden && !event.target.closest(".atajos-popover-wrap")) {
        dom.atajosPopover.hidden = true;
        dom.btnAtajosInfo?.setAttribute("aria-expanded", "false");
      }
    });

    window.addEventListener("hashchange", () => {
      if (window.HorizonteAuth && !window.HorizonteAuth.isAuthenticated() && !esModoInvitado()) return;
      aplicarRutaDesdeHash();
    });

    dom.tabApunte.addEventListener("click", () => cambiarModo("apunte"));
    dom.tabPractica.addEventListener("click", () => cambiarModo("practica"));
    dom.tabLaboratorio?.addEventListener("click", () => cambiarModo("laboratorio"));

    dom.btnSubAnterior.addEventListener("click", () => navegarSubcategoriaVecina(-1));
    dom.btnSubSiguiente.addEventListener("click", () => navegarSubcategoriaVecina(1));

    dom.btnIrLaboratorio?.addEventListener("click", () => {
      cambiarModo("laboratorio");
      dom.workspace.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    dom.btnIrPractica.addEventListener("click", () => {
      cambiarModo("practica");
      dom.workspace.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    dom.btnAnterior.addEventListener("click", () => cambiarTarjeta(-1));
    dom.btnSiguiente.addEventListener("click", () => cambiarTarjeta(1));
    dom.btnFinalizarIntento?.addEventListener("click", finalizarIntentoPractica);
    dom.btnMarcarRepaso?.addEventListener("click", alternarMarcarRepasoPractica);
    dom.btnMezclar.addEventListener("click", mezclarMazoActivo);
    dom.btnReiniciar.addEventListener("click", reiniciarSubcategoriaActiva);
    dom.btnSoloFalladas?.addEventListener("click", alternarSoloFalladasSub);

    dom.prefAutoAvancePractica?.addEventListener("change", () => {
      state.autoAvancePractica = Boolean(dom.prefAutoAvancePractica.checked);
      guardarPreferenciasPractica();
    });
    dom.prefAutoAvanceSimulacro?.addEventListener("change", () => {
      state.autoAvanceSimulacro = Boolean(dom.prefAutoAvanceSimulacro.checked);
      guardarPreferenciasPractica();
    });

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

    // Buscador global (botón navbar + modal + navegación completa con teclado ↑/↓/Enter)
    dom.btnHeroRepaso?.addEventListener("click", () => abrirEntrenamiento("repaso", true));
    dom.btnPopoverRepaso?.addEventListener("click", () => abrirEntrenamiento("repaso", true));
    dom.btnGlobalSearch?.addEventListener("click", abrirBuscadorGlobal);
    dom.searchClose?.addEventListener("click", cerrarBuscadorGlobal);
    dom.searchModal?.addEventListener("click", (event) => {
      if (event.target === dom.searchModal) cerrarBuscadorGlobal();
    });
    dom.searchInput?.addEventListener("input", () => {
      renderResultadosBusqueda(dom.searchInput.value);
    });
    dom.searchInput?.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        actualizarSeleccionBuscador(state.buscadorIdx + 1);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        actualizarSeleccionBuscador(state.buscadorIdx - 1);
        return;
      }
      if (event.key === "Enter") {
        const items = Array.from(dom.searchResults?.querySelectorAll(".search-result-item") || []);
        const elegido = items[state.buscadorIdx] || items[0];
        if (elegido) {
          event.preventDefault();
          elegido.click();
        }
      }
    });

    // Lightbox Zoom para diagramas e imágenes (Apunte, Práctica y Simulacro)
    dom.quizImagen?.addEventListener("click", () => {
      if (!dom.quizImagen.src) return;
      const esOscura = dom.quizMedia?.classList.contains("is-dark");
      const cap =
        (dom.quizImagenCaption && !dom.quizImagenCaption.hidden && dom.quizImagenCaption.textContent) ||
        dom.quizImagen.alt ||
        "Imagen de práctica";
      abrirLightbox(dom.quizImagen.src, cap, esOscura, dom.quizImagen.getAttribute("src"));
    });

    dom.entrenamientoBody?.addEventListener("click", (event) => {
      const img = event.target?.closest?.("img.quiz-imagen");
      if (!img || !img.src) return;
      const fig = img.closest(".quiz-media");
      abrirLightbox(img.src, img.alt || "Imagen de examen", Boolean(fig?.classList.contains("is-dark")), img.getAttribute("src"));
    });

    dom.lightboxClose?.addEventListener("click", cerrarLightbox);
    dom.lightboxStage?.addEventListener("click", (event) => {
      if (event.target === dom.lightboxStage) cerrarLightbox();
    });
    dom.lightboxImg?.addEventListener("dblclick", () => {
      state.lightbox.escala = state.lightbox.escala > 1.2 ? 1 : 1.85;
      aplicarEscalaLightbox();
    });
    dom.lightboxZoomIn?.addEventListener("click", () => {
      state.lightbox.escala = Math.min(3, Number((state.lightbox.escala + 0.35).toFixed(2)));
      aplicarEscalaLightbox();
    });
    dom.lightboxZoomOut?.addEventListener("click", () => {
      state.lightbox.escala = Math.max(0.75, Number((state.lightbox.escala - 0.35).toFixed(2)));
      aplicarEscalaLightbox();
    });
    dom.lightboxZoomReset?.addEventListener("click", () => {
      state.lightbox.escala = 1;
      aplicarEscalaLightbox();
    });
    dom.lightboxDownload?.addEventListener("click", () => {
      if (!state.lightbox.src) return;
      if (window.HorizonteExportApuntes && typeof window.HorizonteExportApuntes.descargarFiguraHD === "function") {
        window.HorizonteExportApuntes.descargarFiguraHD(state.lightbox.src, state.lightbox.caption, "png");
      } else {
        try {
          const parsed = new URL(state.lightbox.src, window.location.href);
          if (parsed.protocol === "https:" || parsed.protocol === "http:") {
            window.open(parsed.href, "_blank", "noopener,noreferrer");
          }
        } catch {
          // Ignorar URL inválida
        }
      }
    });

    document.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (state.buscadorAbierto) cerrarBuscadorGlobal();
        else abrirBuscadorGlobal();
        return;
      }
      if (event.key === "Escape") {
        if (state.lightbox.abierto) {
          cerrarLightbox();
          return;
        }
        if (state.buscadorAbierto) {
          cerrarBuscadorGlobal();
          return;
        }
        cerrarMenusFlotantes();
        return;
      }
      if (state.lightbox.abierto || state.buscadorAbierto) return;
      if (dom.feedbackModal && !dom.feedbackModal.hidden) return;
      if (
        window.HorizonteAuth &&
        ((!window.HorizonteAuth.isAuthenticated() && !esModoInvitado()) ||
          window.HorizonteAuth.isModalOpen())
      ) {
        return;
      }
      const tag = event.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        abrirBuscadorGlobal();
        return;
      }

      // Atajos en Simulacro / Repaso global de falladas
      if (state.vistaActual === "entrenamiento") {
        const e = state.entrenamiento;
        const tecla = event.key.toLowerCase();
        const esEspacio = event.key === " " || event.code === "Space";

        if (e.fase === "resultado") {
          if (event.key === "Enter" || esEspacio) {
            event.preventDefault();
            const btnPrimary =
              dom.entrenamientoBody?.querySelector("#btn-sim-nuevo") ||
              dom.entrenamientoBody?.querySelector("#ent-res-inicio");
            if (btnPrimary) btnPrimary.click();
            else mostrarHome(true);
            return;
          }
          if (tecla === "r") {
            const btnRep =
              dom.entrenamientoBody?.querySelector("#btn-sim-repasar-err") ||
              dom.entrenamientoBody?.querySelector("#ent-res-volver");
            if (btnRep) {
              event.preventDefault();
              btnRep.click();
            }
            return;
          }
          return;
        }

        if (e.fase !== "activo") return;
        const item = e.preguntas[e.indice];
        if (!item) return;

        if (event.key === "ArrowRight") {
          event.preventDefault();
          cancelarAutoAvance();
          if (e.indice < e.preguntas.length - 1) {
            e.indice += 1;
            renderEntrenamiento();
          }
          return;
        }
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          cancelarAutoAvance();
          if (e.indice > 0) {
            e.indice -= 1;
            renderEntrenamiento();
          }
          return;
        }
        if (tecla === "m" && !event.ctrlKey && !event.metaKey && !event.altKey) {
          event.preventDefault();
          alternarMarcarEntrenamiento();
          return;
        }
        if (esEspacio || event.key === "Enter") {
          if (esEspacio) event.preventDefault();
          if (e.respuestas.has(item.card.id)) {
            event.preventDefault();
            cancelarAutoAvance();
            if (e.indice < e.preguntas.length - 1) {
              e.indice += 1;
              renderEntrenamiento();
            } else if (e.tipo === "simulacro") {
              const sinResp = e.preguntas.length - e.respuestas.size;
              const ok =
                sinResp === 0 ||
                window.confirm(`Te quedan ${sinResp} preguntas sin responder. ¿Querés entregar el examen igual?`);
              if (ok) entregarSimulacro();
            } else {
              e.fase = "resultado";
              renderEntrenamiento();
            }
          }
          return;
        }
        if (item.card.tipo === "vof") {
          if (tecla === "v" || tecla === "1") {
            event.preventDefault();
            responderEntrenamiento(0);
          } else if (tecla === "f" || tecla === "2") {
            event.preventDefault();
            responderEntrenamiento(1);
          }
        } else {
          const mapaMc = { "1": 0, "2": 1, "3": 2, "4": 3, a: 0, b: 1, c: 2, d: 3 };
          if (Object.prototype.hasOwnProperty.call(mapaMc, tecla)) {
            event.preventDefault();
            responderEntrenamiento(mapaMc[tecla]);
          }
        }
        return;
      }

      // Atajos en Modo Práctica
      if (state.vistaActual !== "estudio" || state.modoActivo !== "practica") return;

      const sub = obtenerSubcategoriaActiva();
      if (!sub || sub.tipoEspecial === "meteo15") return;

      const teclaPrac = event.key.toLowerCase();
      const esEspacioPrac = event.key === " " || event.code === "Space";

      // Atajos en la pantalla de resumen final del intento
      if (state.resumenSubcategoria.has(sub.id)) {
        if (event.key === "Enter" || esEspacioPrac) {
          event.preventDefault();
          const btnSig = dom.quizResumen?.querySelector("#btn-resumen-sig-tema");
          const btnRei = dom.quizResumen?.querySelector("#btn-resumen-reiniciar");
          (btnSig || btnRei)?.click();
          return;
        }
        if (teclaPrac === "r" && !event.ctrlKey && !event.metaKey && !event.altKey) {
          event.preventDefault();
          const btnFall = dom.quizResumen?.querySelector("#btn-resumen-falladas");
          const btnVol = dom.quizResumen?.querySelector("#btn-resumen-volver");
          (btnFall || btnVol)?.click();
          return;
        }
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          dom.quizResumen?.querySelector("#btn-resumen-volver")?.click();
          return;
        }
        return;
      }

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

      const mazo = state.mazos.get(sub.id) || [];
      const indiceActual = state.indiceTarjeta.get(sub.id) || 0;
      const pregunta = mazo[indiceActual];
      if (!pregunta) return;

      if (teclaPrac === "m" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        alternarMarcarRepasoPractica();
        return;
      }

      const yaRespondida = state.respuestasSesion.has(pregunta.id);
      if (esEspacioPrac || event.key === "Enter") {
        if (esEspacioPrac) event.preventDefault();
        if (yaRespondida) {
          event.preventDefault();
          cancelarAutoAvance();
          if (indiceActual >= mazo.length - 1) {
            finalizarIntentoPractica();
          } else {
            cambiarTarjeta(1);
          }
        }
        return;
      }
      if (pregunta.tipo === "etiquetado" || yaRespondida) return;

      if (pregunta.tipo === "vof") {
        if (teclaPrac === "v" || teclaPrac === "1") {
          event.preventDefault();
          responderPregunta(0);
        } else if (teclaPrac === "f" || teclaPrac === "2") {
          event.preventDefault();
          responderPregunta(1);
        }
      } else {
        const mapaMc = { "1": 0, "2": 1, "3": 2, "4": 3, a: 0, b: 1, c: 2, d: 3 };
        if (Object.prototype.hasOwnProperty.call(mapaMc, teclaPrac)) {
          event.preventDefault();
          responderPregunta(mapaMc[teclaPrac]);
        }
      }
    });
  }

  async function iniciar() {
    cargarPreferenciasPractica();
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
      state.resumenSubcategoria.clear();
      state.opcionesOrdenadas.clear();
      cargarDatosLocalesUsuario();

      if (window.HorizonteAuth && window.HorizonteAuth.isAuthenticated()) {
        state.dominadas = await window.HorizonteAuth.loadProgress(state.cardMetaById);
        sembrarFechasRepasoIniciales();
        const curso = window.HorizonteAuth.getCourse();
        aplicarFiltroNivel(curso === "timonel" ? "timonel" : "todos", false);
      } else if (esModoInvitado()) {
        state.dominadas.clear();
        const curso = window.HorizonteAuth.getCourse();
        aplicarFiltroNivel(curso === "timonel" ? "timonel" : "todos", false);
      } else {
        state.dominadas.clear();
        cargarProgresoGuardado();
        sembrarFechasRepasoIniciales();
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

  // ============================================================================
  // Modal de Feedback / Reporte de Correcciones
  // ============================================================================
  let feedbackContextoActual = { contexto: "", cardId: null, pregunta: "" };

  function mostrarEstadoFeedback(texto, tipo = "ok") {
    if (!dom.feedbackStatus) return;
    if (!texto) {
      dom.feedbackStatus.hidden = true;
      dom.feedbackStatus.textContent = "";
      dom.feedbackStatus.className = "feedback-status";
      return;
    }
    dom.feedbackStatus.hidden = false;
    dom.feedbackStatus.textContent = texto;
    dom.feedbackStatus.className = `feedback-status is-${tipo}`;
  }

  function construirTextoReporteFeedback() {
    const tipoLabel = dom.feedbackTipo?.selectedOptions?.[0]?.textContent || "Feedback";
    const msg = (dom.feedbackMensaje?.value || "").trim();
    const lineas = [
      `Horizonte Náutico · ${tipoLabel}`,
      feedbackContextoActual.contexto ? `Sección: ${feedbackContextoActual.contexto}` : null,
      feedbackContextoActual.cardId ? `ID pregunta: ${feedbackContextoActual.cardId}` : null,
      feedbackContextoActual.pregunta ? `Pregunta: ${feedbackContextoActual.pregunta}` : null,
      `Comentario: ${msg || "(sin detalle)"}`
    ].filter(Boolean);
    return lineas.join("\n");
  }

  function abrirModalFeedback(desdeTarjeta = false) {
    if (!dom.feedbackModal) return;
    feedbackContextoActual = { contexto: "", cardId: null, pregunta: "" };

    if (desdeTarjeta) {
      const cat = obtenerCategoriaActiva();
      const sub = obtenerSubcategoriaActiva();
      const mazo = sub ? state.mazos.get(sub.id) || [] : [];
      const idx = sub ? state.indiceTarjeta.get(sub.id) || 0 : 0;
      const card = mazo[idx] || null;
      if (cat && sub) {
        feedbackContextoActual.contexto = `${cat.titulo} → ${sub.titulo}`;
      }
      if (card) {
        feedbackContextoActual.cardId = card.id;
        feedbackContextoActual.pregunta = card.pregunta || "";
      }
      if (dom.feedbackTipo) dom.feedbackTipo.value = "correccion";
    } else {
      const cat = obtenerCategoriaActiva();
      const sub = obtenerSubcategoriaActiva();
      if (state.vistaActual === "estudio" && cat && sub) {
        feedbackContextoActual.contexto = `${cat.titulo} → ${sub.titulo}`;
      } else {
        feedbackContextoActual.contexto = `Vista: ${state.vistaActual}`;
      }
      if (dom.feedbackTipo) dom.feedbackTipo.value = "sugerencia";
    }

    if (dom.feedbackContextoPill) {
      if (feedbackContextoActual.cardId) {
        dom.feedbackContextoPill.textContent = `${feedbackContextoActual.contexto} · Pregunta ${feedbackContextoActual.cardId}`;
        dom.feedbackContextoPill.hidden = false;
      } else if (feedbackContextoActual.contexto) {
        dom.feedbackContextoPill.textContent = feedbackContextoActual.contexto;
        dom.feedbackContextoPill.hidden = false;
      } else {
        dom.feedbackContextoPill.hidden = true;
      }
    }

    if (dom.feedbackMensaje) dom.feedbackMensaje.value = "";
    mostrarEstadoFeedback("");
    dom.feedbackModal.hidden = false;
    document.body.classList.add("modal-open");
    window.setTimeout(() => dom.feedbackMensaje?.focus(), 40);
  }

  function cerrarModalFeedback() {
    if (!dom.feedbackModal) return;
    dom.feedbackModal.hidden = true;
    document.body.classList.remove("modal-open");
  }

  async function copiarReporteAlPortapapeles() {
    const msg = (dom.feedbackMensaje?.value || "").trim();
    if (msg.length < 3) {
      mostrarEstadoFeedback("Escribí primero un breve comentario antes de copiar.", "warn");
      dom.feedbackMensaje?.focus();
      return;
    }
    const texto = construirTextoReporteFeedback();
    try {
      await navigator.clipboard.writeText(texto);
      mostrarEstadoFeedback("✓ Reporte copiado. Ya podés pegarlo en WhatsApp y mandarlo.", "ok");
    } catch {
      mostrarEstadoFeedback("No se pudo copiar automáticamente; seleccioná tu mensaje y copialo.", "warn");
    }
  }

  async function enviarFeedback(event) {
    event.preventDefault();
    const msg = (dom.feedbackMensaje?.value || "").trim();
    if (msg.length < 5) {
      mostrarEstadoFeedback("Por favor escribí al menos 5 caracteres para poder entender tu comentario.", "warn");
      dom.feedbackMensaje?.focus();
      return;
    }

    if (dom.btnFeedbackEnviar) dom.btnFeedbackEnviar.disabled = true;
    mostrarEstadoFeedback("Enviando feedback...", "info");

    const client = window.HorizonteAuth?.getClient?.();
    const user = window.HorizonteAuth?.getUser?.();
    let guardadoNube = false;

    if (client) {
      try {
        const { error } = await client.from("feedback_usuarios").insert({
          user_id: user?.id || null,
          es_invitado: esModoInvitado(),
          tipo: dom.feedbackTipo?.value || "otro",
          contexto: feedbackContextoActual.contexto || null,
          card_id: feedbackContextoActual.cardId || null,
          mensaje: msg,
          pagina_hash: window.location.hash || "#inicio"
        });
        if (!error) guardadoNube = true;
      } catch {
        guardadoNube = false;
      }
    }

    if (dom.btnFeedbackEnviar) dom.btnFeedbackEnviar.disabled = false;

    if (guardadoNube) {
      mostrarEstadoFeedback("✓ ¡Gracias! Tu comentario se guardó correctamente.", "ok");
      if (dom.feedbackMensaje) dom.feedbackMensaje.value = "";
      return;
    }

    // Fallback confiable: copiar listo para WhatsApp si aún no se creó la tabla feedback_usuarios
    const texto = construirTextoReporteFeedback();
    try {
      await navigator.clipboard.writeText(texto);
      mostrarEstadoFeedback("✓ Copiamos tu reporte al portapapeles listo para pegar en WhatsApp y enviarlo.", "ok");
    } catch {
      mostrarEstadoFeedback("Tu mensaje está listo: usá 'Copiar para WhatsApp' para enviarlo.", "warn");
    }
  }

  function registrarEventosFeedback() {
    dom.btnFeedbackCard?.addEventListener("click", () => abrirModalFeedback(true));
    dom.btnFooterFeedback?.addEventListener("click", () => abrirModalFeedback(false));
    dom.feedbackClose?.addEventListener("click", cerrarModalFeedback);
    dom.feedbackModal?.addEventListener("click", (event) => {
      if (event.target === dom.feedbackModal) cerrarModalFeedback();
    });
    dom.feedbackForm?.addEventListener("submit", enviarFeedback);
    dom.btnFeedbackCopiar?.addEventListener("click", copiarReporteAlPortapapeles);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && dom.feedbackModal && !dom.feedbackModal.hidden) {
        cerrarModalFeedback();
      }
    });
  }

  registrarEventosFeedback();

  if (window.HorizonteAuth) {
    window.HorizonteAuth.onAuthReady(() => {
      iniciar();
    });
    if (typeof window.HorizonteAuth.onCourseChange === "function") {
      window.HorizonteAuth.onCourseChange((curso) => {
        aplicarFiltroNivel(curso === "timonel" ? "timonel" : "todos", true);
      });
    }
    if (typeof window.HorizonteAuth.onNavZoneChange === "function") {
      window.HorizonteAuth.onNavZoneChange((zona) => {
        if (window.HorizonteMeteoAsistente) {
          window.HorizonteMeteoAsistente.sincronizarZonaDesdePerfil(zona);
        }
      });
    }
    window.HorizonteAuth.onSignOut((prevUserId) => {
      detenerTimerSimulacro();
      cancelarAutoAvance();
      limpiarDatosLocalesUsuario(prevUserId);
      state.dominadas.clear();
      state.falladas.clear();
      state.fechasRepaso.clear();
      state.diasEstudio.clear();
      state.prevScores.clear();
      state.respuestasSesion.clear();
      state.resumenSubcategoria.clear();
      state.opcionesOrdenadas.clear();
      state.bancosOrdenados.clear();
      state.pistasAbiertas.clear();
      state.soloFalladasSub = false;
      state.ultimoTema = null;
      state.entrenamiento.preguntas = [];
      state.entrenamiento.opcionesMap.clear();
      state.entrenamiento.respuestas.clear();
      state.entrenamiento.dudosas.clear();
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
