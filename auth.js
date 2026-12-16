(() => {
  "use strict";

  const LEGACY_STORAGE_KEY = "horizonte_nautico_v2_dominadas";
  const USER_CACHE_PREFIX = "horizonte_nautico_v3_dominadas_";
  const MIGRATED_PREFIX = "horizonte_nautico_v3_migrated_";
  const NAV_ZONE_PREFIX = "horizonte_nautico_nav_zone_";

  const NAV_ZONES = [
    {
      id: "rdp_interior",
      nombre: "Río de la Plata Interior (San Isidro / Olivos)",
      nombreCorto: "RdP Interior · San Isidro",
      lat: -34.48,
      lon: -58.44,
      zoom: 10,
      esRioPlata: true,
      descripcion: "Playa Honda, Canal Costanero, San Isidro, Olivos y Buenos Aires."
    },
    {
      id: "rdp_medio",
      nombre: "Río de la Plata Medio (Colonia / La Plata)",
      nombreCorto: "RdP Medio · Colonia",
      lat: -34.55,
      lon: -57.82,
      zoom: 9,
      esRioPlata: true,
      descripcion: "Cruce a Colonia, Farallón, Canal Mitre, Ensenada y La Plata."
    },
    {
      id: "rdp_exterior",
      nombre: "Río de la Plata Exterior (Montevideo / P. del Este)",
      nombreCorto: "RdP Exterior · Montevideo",
      lat: -34.93,
      lon: -56.20,
      zoom: 8,
      esRioPlata: true,
      descripcion: "Aguas exteriores del estuario, Banco Inglés, Montevideo y Punta del Este."
    },
    {
      id: "delta_parana",
      nombre: "Delta del Paraná (Tigre / San Fernando)",
      nombreCorto: "Delta · Tigre",
      lat: -34.41,
      lon: -58.57,
      zoom: 11,
      esRioPlata: true,
      descripcion: "Ríos interiores del Delta, Vinculación, Luján, San Antonio y Paraná de las Palmas."
    },
    {
      id: "costa_atlantica",
      nombre: "Costa Atlántica (Mar del Plata)",
      nombreCorto: "Mar del Plata · Atlántico",
      lat: -38.04,
      lon: -57.53,
      zoom: 9,
      esRioPlata: false,
      descripcion: "Navegación oceánica costera, oleaje atlántico y frentes patagónicos."
    },
    {
      id: "lagos_sur",
      nombre: "Lagos Patagónicos (Nahuel Huapi / Bariloche)",
      nombreCorto: "Lagos · Nahuel Huapi",
      lat: -41.12,
      lon: -71.30,
      zoom: 10,
      esRioPlata: false,
      descripcion: "Aguas interiores de cordillera, vientos intensos del cuadrante W/NW y ráfagas orográficas."
    }
  ];

  const CURSOS = {
    timonel: {
      id: "timonel",
      nombreCorto: "Timonel",
      nombreLargo: "Timonel de Yate",
      descripcion:
        "Navegación deportiva, RIPA, luces, balizamiento IALA-B, seguridad, primeros auxilios y meteorología básica."
    },
    patron: {
      id: "patron",
      nombreCorto: "Patrón",
      nombreLargo: "Patrón de Yate",
      descripcion:
        "Navegación costera, cartas náuticas, mareas, estima, cálculo de rumbos, radiocomunicaciones y maniobra avanzada."
    }
  };

  const authState = {
    client: null,
    configured: false,
    user: null,
    profile: null,
    isGuest: false,
    navZoneId: "rdp_interior",
    reviewCounts: new Map(), // card_id -> times_reviewed
    modalObligatorio: false,
    guardandoCurso: false,
    listenersReady: new Set(),
    listenersCurso: new Set(),
    listenersNavZone: new Set(),
    listenersSignOut: new Set(),
    sessionSequence: 0,
    inicializandoUserId: null,
    gisReady: false,
    gisRawNonce: null,
    gisClientId: null
  };

  let dom = {};

  function capturarDom() {
    dom = {
      authLoading: document.getElementById("auth-loading"),
      authGate: document.getElementById("auth-gate"),
      googleGsiWrap: document.getElementById("google-gsi-wrap"),
      googleGsiBtn: document.getElementById("google-gsi-btn"),
      btnGoogleLogin: document.getElementById("btn-google-login"),
      btnGuestLogin: document.getElementById("btn-guest-login"),
      guestBanner: document.getElementById("guest-banner"),
      btnGuestBannerGoogle: document.getElementById("btn-guest-banner-google"),
      authError: document.getElementById("auth-error"),
      authConfigNotice: document.getElementById("auth-config-notice"),
      authConfigNoticeText: document.getElementById("auth-config-notice-text"),
      appShell: document.getElementById("app-shell"),
      // Navbar usuario
      userMenu: document.getElementById("user-menu"),
      userMenuBtn: document.getElementById("user-menu-btn"),
      userAvatar: document.getElementById("user-avatar"),
      userAvatarFallback: document.getElementById("user-avatar-fallback"),
      userNameShort: document.getElementById("user-name-short"),
      userCursoBadge: document.getElementById("user-curso-badge"),
      userDropdown: document.getElementById("user-dropdown"),
      dropdownUserName: document.getElementById("dropdown-user-name"),
      dropdownUserEmail: document.getElementById("dropdown-user-email"),
      dropdownCursoActual: document.getElementById("dropdown-curso-actual"),
      dropdownCursoOpts: Array.from(document.querySelectorAll("[data-dropdown-course]")),
      dropdownNavZone: document.getElementById("dropdown-nav-zone"),
      dropdownSyncStatus: document.getElementById("dropdown-sync-status"),
      btnCambiarCurso: document.getElementById("btn-cambiar-curso"),
      btnCerrarSesion: document.getElementById("btn-cerrar-sesion"),
      // Modal de selección / cambio de curso
      courseModal: document.getElementById("course-modal"),
      courseModalTitle: document.getElementById("course-modal-title"),
      courseModalSubtitle: document.getElementById("course-modal-subtitle"),
      courseModalClose: document.getElementById("course-modal-close"),
      courseModalError: document.getElementById("course-modal-error"),
      courseOptionBtns: Array.from(document.querySelectorAll("[data-course-option]"))
    };
  }

  function obtenerClaveZona() {
    return `${NAV_ZONE_PREFIX}${authState.user?.id || "anon"}`;
  }

  function cargarZonaGuardada() {
    try {
      const saved = window.localStorage.getItem(obtenerClaveZona());
      if (saved && NAV_ZONES.some((z) => z.id === saved)) {
        authState.navZoneId = saved;
      } else {
        authState.navZoneId = NAV_ZONES[0].id;
      }
    } catch {
      authState.navZoneId = NAV_ZONES[0].id;
    }
    poblarSelectorZona();
  }

  function poblarSelectorZona() {
    if (!dom.dropdownNavZone) return;
    if (!dom.dropdownNavZone.options.length) {
      NAV_ZONES.forEach((z) => {
        const opt = document.createElement("option");
        opt.value = z.id;
        opt.textContent = z.nombre;
        dom.dropdownNavZone.appendChild(opt);
      });
    }
    dom.dropdownNavZone.value = authState.navZoneId;
  }

  function getNavZone() {
    return NAV_ZONES.find((z) => z.id === authState.navZoneId) || NAV_ZONES[0];
  }

  function setNavZone(zoneId) {
    const found = NAV_ZONES.find((z) => z.id === zoneId);
    if (!found) return;
    authState.navZoneId = found.id;
    if (!authState.isGuest) {
      try {
        window.localStorage.setItem(obtenerClaveZona(), found.id);
      } catch {
        // Ignorar errores de storage
      }
    }
    poblarSelectorZona();
    authState.listenersNavZone.forEach((cb) => {
      try {
        cb(found);
      } catch (err) {
        console.error("Error en listener onNavZoneChange:", err);
      }
    });
  }

  function esConfigValida(cfg) {
    if (!cfg || typeof cfg !== "object") return false;
    const url = String(cfg.supabaseUrl || "").trim();
    const key = String(cfg.supabaseAnonKey || "").trim();
    if (!url || !key) return false;
    if (url.includes("TU-PROYECTO") || key.includes("TU-SUPABASE-ANON-KEY")) return false;
    return url.startsWith("https://") || url.startsWith("http://");
  }

  function mostrarErrorGate(mensaje) {
    if (!dom.authError) return;
    if (!mensaje) {
      dom.authError.hidden = true;
      dom.authError.textContent = "";
      return;
    }
    dom.authError.hidden = false;
    dom.authError.textContent = mensaje;
  }

  function esUrlAvatarSegura(url) {
    if (!url || typeof url !== "string") return false;
    try {
      const parsed = new URL(url.trim());
      return parsed.protocol === "https:";
    } catch {
      return false;
    }
  }

  function limpiarStorageLocalUsuario(userId) {
    try {
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
      // Limpiar claves legadas sin prefijo de usuario del planificador
      ["hn_plan_veleros_v1", "hn_plan_viajes_v1", "hn_plan_aportes_v1", "hn_plan_reportes_v1"].forEach((k) => {
        window.localStorage.removeItem(k);
      });
      if (userId) {
        window.localStorage.removeItem(`${USER_CACHE_PREFIX}${userId}`);
        window.localStorage.removeItem(`${NAV_ZONE_PREFIX}${userId}`);
        [
          "hn_plan_veleros_v2_",
          "hn_plan_viajes_v2_",
          "hn_plan_aportes_v2_",
          "hn_plan_reportes_v2_"
        ].forEach((pref) => {
          window.localStorage.removeItem(`${pref}${userId}`);
        });
      }
    } catch {
      // Ignorar si storage no está disponible
    }
  }

  function mostrarAvisoConfig(titulo, detalle) {
    if (!dom.authConfigNotice || !dom.authConfigNoticeText) return;
    if (!titulo && !detalle) {
      dom.authConfigNotice.hidden = true;
      dom.authConfigNoticeText.textContent = "";
      return;
    }
    dom.authConfigNoticeText.textContent = "";
    if (titulo) {
      const strong = document.createElement("strong");
      strong.textContent = titulo;
      dom.authConfigNoticeText.appendChild(strong);
      dom.authConfigNoticeText.appendChild(document.createTextNode(" "));
    }
    if (detalle) {
      dom.authConfigNoticeText.appendChild(document.createTextNode(detalle));
    }
    dom.authConfigNotice.hidden = false;
  }

  function mostrarEstadoSync(texto, tipo = "ok") {
    if (!dom.dropdownSyncStatus) return;
    dom.dropdownSyncStatus.textContent = texto;
    dom.dropdownSyncStatus.dataset.state = tipo;
  }

  function obtenerIniciales(nombre, email) {
    const base = (nombre || email || "U").trim();
    const partes = base.split(/\s+/).filter(Boolean);
    if (partes.length >= 2) {
      return `${partes[0][0]}${partes[1][0]}`.toUpperCase();
    }
    return base.slice(0, 2).toUpperCase();
  }

  function obtenerPrimerNombre(nombre, email) {
    if (nombre && nombre.trim()) {
      return nombre.trim().split(/\s+/)[0];
    }
    if (email && email.includes("@")) {
      return email.split("@")[0];
    }
    return "Navegante";
  }

  function mostrarVista(vista) {
    // vista: "loading" | "gate" | "app"
    if (dom.authLoading) dom.authLoading.hidden = vista !== "loading";
    if (dom.authGate) dom.authGate.hidden = vista !== "gate";
    if (dom.appShell) dom.appShell.hidden = vista !== "app";
  }

  function cerrarDropdown() {
    if (!dom.userDropdown || !dom.userMenuBtn) return;
    dom.userDropdown.hidden = true;
    dom.userMenuBtn.setAttribute("aria-expanded", "false");
  }

  function alternarDropdown() {
    if (!dom.userDropdown || !dom.userMenuBtn) return;
    const abrir = dom.userDropdown.hidden;
    dom.userDropdown.hidden = !abrir;
    dom.userMenuBtn.setAttribute("aria-expanded", String(abrir));
  }

  function renderPerfilUI() {
    if (!authState.profile || (!authState.user && !authState.isGuest)) return;

    const fullName = authState.isGuest
      ? "Invitado"
      : authState.profile.full_name ||
        authState.user.user_metadata?.full_name ||
        authState.user.user_metadata?.name ||
        "";
    const email = authState.isGuest
      ? "Modo invitado · el progreso no se guarda"
      : authState.profile.email || authState.user.email || "";
    const avatarUrl = authState.isGuest
      ? ""
      : authState.profile.avatar_url ||
        authState.user.user_metadata?.avatar_url ||
        authState.user.user_metadata?.picture ||
        "";

    const cursoKey = authState.profile.curso_objetivo;
    const cursoInfo = CURSOS[cursoKey] || null;

    if (dom.guestBanner) {
      dom.guestBanner.hidden = !authState.isGuest;
    }
    if (dom.btnCerrarSesion) {
      dom.btnCerrarSesion.textContent = authState.isGuest
        ? "Salir del modo invitado"
        : "Cerrar sesión";
    }

    if (dom.userNameShort) {
      dom.userNameShort.textContent = obtenerPrimerNombre(fullName, email);
    }
    if (dom.dropdownUserName) {
      dom.dropdownUserName.textContent = fullName || obtenerPrimerNombre(fullName, email);
    }
    if (dom.dropdownUserEmail) {
      dom.dropdownUserEmail.textContent = email;
    }

    if (dom.userAvatar && dom.userAvatarFallback) {
      if (esUrlAvatarSegura(avatarUrl)) {
        dom.userAvatar.src = avatarUrl;
        dom.userAvatar.alt = fullName ? `Foto de ${fullName}` : "Avatar de usuario";
        dom.userAvatar.hidden = false;
        dom.userAvatarFallback.hidden = true;
        dom.userAvatar.onerror = () => {
          dom.userAvatar.hidden = true;
          dom.userAvatarFallback.hidden = false;
          dom.userAvatarFallback.textContent = obtenerIniciales(fullName, email);
        };
      } else {
        dom.userAvatar.removeAttribute("src");
        dom.userAvatar.hidden = true;
        dom.userAvatarFallback.hidden = false;
        dom.userAvatarFallback.textContent = obtenerIniciales(fullName, email);
      }
    }

    if (dom.userCursoBadge) {
      if (cursoInfo) {
        dom.userCursoBadge.textContent = cursoInfo.nombreCorto;
        dom.userCursoBadge.dataset.curso = cursoInfo.id;
        dom.userCursoBadge.hidden = false;
      } else {
        dom.userCursoBadge.hidden = true;
      }
    }

    if (dom.dropdownCursoActual) {
      dom.dropdownCursoActual.textContent = cursoInfo ? cursoInfo.nombreLargo : "Sin definir";
    }

    if (Array.isArray(dom.dropdownCursoOpts)) {
      dom.dropdownCursoOpts.forEach((btn) => {
        const activo = btn.dataset.dropdownCourse === cursoKey;
        btn.classList.toggle("is-active", activo);
        btn.setAttribute("aria-pressed", String(activo));
      });
    }

    poblarSelectorZona();
    actualizarTarjetasModalCurso();
  }

  function actualizarTarjetasModalCurso() {
    const activo = authState.profile?.curso_objetivo || null;
    dom.courseOptionBtns.forEach((btn) => {
      const opcion = btn.dataset.courseOption;
      const esActivo = opcion === activo;
      btn.classList.toggle("is-selected", esActivo);
      btn.setAttribute("aria-pressed", String(esActivo));
      const tag = btn.querySelector(".course-option-tag");
      if (tag) {
        tag.textContent = esActivo ? "Curso actual" : "Elegir";
      }
    });
  }

  function abrirModalCurso(obligatorio = false) {
    if (!dom.courseModal) return;
    authState.modalObligatorio = obligatorio;

    if (dom.courseModalError) {
      dom.courseModalError.hidden = true;
      dom.courseModalError.textContent = "";
    }

    if (obligatorio) {
      const primerNombre = obtenerPrimerNombre(
        authState.profile?.full_name || authState.user?.user_metadata?.full_name,
        authState.user?.email
      );
      if (dom.courseModalTitle) {
        dom.courseModalTitle.textContent = `¡Hola, ${primerNombre}! ¿Qué curso estás preparando?`;
      }
      if (dom.courseModalSubtitle) {
        dom.courseModalSubtitle.textContent =
          "Elegí tu objetivo actual para personalizar tu perfil. Vas a poder cambiarlo en cualquier momento (por ejemplo, al aprobar Timonel y pasar a Patrón).";
      }
      if (dom.courseModalClose) dom.courseModalClose.hidden = true;
    } else {
      if (dom.courseModalTitle) {
        dom.courseModalTitle.textContent = "Cambiar curso objetivo";
      }
      if (dom.courseModalSubtitle) {
        dom.courseModalSubtitle.textContent =
          "¿Ya rendiste Timonel o querés cambiar de objetivo? Actualizá tu curso cuando quieras sin perder tu progreso guardado.";
      }
      if (dom.courseModalClose) dom.courseModalClose.hidden = false;
    }

    actualizarTarjetasModalCurso();
    cerrarDropdown();
    dom.courseModal.hidden = false;
    document.body.classList.add("modal-open");
  }

  function cerrarModalCurso() {
    if (!dom.courseModal || authState.modalObligatorio) return;
    dom.courseModal.hidden = true;
    document.body.classList.remove("modal-open");
  }

  async function guardarCursoObjetivo(cursoId) {
    if (!CURSOS[cursoId] || authState.guardandoCurso) {
      return;
    }

    if (authState.isGuest) {
      authState.profile = {
        ...(authState.profile || { id: null, full_name: "Invitado", avatar_url: null }),
        curso_objetivo: cursoId
      };
      const eraOnboarding = authState.modalObligatorio;
      authState.modalObligatorio = false;
      renderPerfilUI();
      cerrarModalCurso();
      if (eraOnboarding) {
        mostrarVista("app");
      }
      notificarCursoActualizado();
      return;
    }

    if (!authState.client || !authState.user) {
      return;
    }

    authState.guardandoCurso = true;
    dom.courseOptionBtns.forEach((b) => {
      b.disabled = true;
    });
    if (dom.courseModalError) {
      dom.courseModalError.hidden = true;
      dom.courseModalError.textContent = "";
    }

    try {
      const ahora = new Date().toISOString();
      const fullName =
        authState.profile?.full_name ||
        authState.user.user_metadata?.full_name ||
        authState.user.user_metadata?.name ||
        null;
      const avatarUrl =
        authState.profile?.avatar_url ||
        authState.user.user_metadata?.avatar_url ||
        authState.user.user_metadata?.picture ||
        null;

      let data = null;
      let error = null;

      if (authState.profile?.id) {
        ({ data, error } = await authState.client
          .from("profiles")
          .update({
            full_name: fullName,
            avatar_url: avatarUrl,
            curso_objetivo: cursoId,
            curso_actualizado_at: ahora
          })
          .eq("id", authState.user.id)
          .select("id, full_name, avatar_url, curso_objetivo, curso_actualizado_at")
          .single());
      } else {
        ({ data, error } = await authState.client
          .from("profiles")
          .insert({
            id: authState.user.id,
            full_name: fullName,
            avatar_url: avatarUrl,
            curso_objetivo: cursoId,
            curso_actualizado_at: ahora
          })
          .select("id, full_name, avatar_url, curso_objetivo, curso_actualizado_at")
          .single());
      }

      if (error) throw error;

      authState.profile = data;
      const eraOnboarding = authState.modalObligatorio;
      authState.modalObligatorio = false;
      renderPerfilUI();
      cerrarModalCurso();

      if (eraOnboarding) {
        mostrarVista("app");
      }

      notificarCursoActualizado();
    } catch (error) {
      if (dom.courseModalError) {
        dom.courseModalError.hidden = false;
        dom.courseModalError.textContent = `No se pudo guardar el curso: ${error.message}`;
      }
    } finally {
      authState.guardandoCurso = false;
      dom.courseOptionBtns.forEach((b) => {
        b.disabled = false;
      });
    }
  }

  async function cargarOCrearPerfil(user) {
    const { data, error } = await authState.client
      .from("profiles")
      .select("id, full_name, avatar_url, curso_objetivo, curso_actualizado_at")
      .eq("id", user.id)
      .maybeSingle();

    if (error) throw error;
    if (data) return data;

    const nuevoPerfil = {
      id: user.id,
      full_name: user.user_metadata?.full_name || user.user_metadata?.name || null,
      avatar_url: user.user_metadata?.avatar_url || user.user_metadata?.picture || null,
      curso_objetivo: null
    };

    const { data: creado, error: insertError } = await authState.client
      .from("profiles")
      .insert(nuevoPerfil)
      .select("id, full_name, avatar_url, curso_objetivo, curso_actualizado_at")
      .single();

    if (insertError) throw insertError;
    return creado;
  }

  function notificarAuthListo() {
    const payload = {
      user: authState.user,
      profile: authState.profile
    };
    authState.listenersReady.forEach((cb) => {
      try {
        cb(payload);
      } catch (err) {
        console.error("Error en listener onAuthReady:", err);
      }
    });
  }

  function notificarCursoActualizado() {
    const curso = authState.profile?.curso_objetivo || null;
    authState.listenersCurso.forEach((cb) => {
      try {
        cb(curso, authState.profile);
      } catch (err) {
        console.error("Error en listener onCourseChange:", err);
      }
    });
  }

  function notificarSignOut(prevUserId) {
    authState.listenersSignOut.forEach((cb) => {
      try {
        cb(prevUserId);
      } catch (err) {
        console.error("Error en listener onSignOut:", err);
      }
    });
  }

  async function manejarSesion(session) {
    if (!session || !session.user) {
      if (authState.isGuest) return;
      const seq = ++authState.sessionSequence;
      const prevUserId = authState.user?.id || null;
      const habiaUsuario = Boolean(authState.user);
      authState.inicializandoUserId = null;
      authState.user = null;
      authState.profile = null;
      if (dom.guestBanner) dom.guestBanner.hidden = true;
      authState.navZoneId = NAV_ZONES[0].id;
      authState.reviewCounts.clear();
      authState.modalObligatorio = false;
      if (dom.courseModal) {
        dom.courseModal.hidden = true;
        document.body.classList.remove("modal-open");
      }
      if (dom.userAvatar) {
        dom.userAvatar.removeAttribute("src");
        dom.userAvatar.hidden = true;
      }
      if (dom.dropdownUserName) dom.dropdownUserName.textContent = "";
      if (dom.dropdownUserEmail) dom.dropdownUserEmail.textContent = "";
      cerrarDropdown();
      if (dom.btnGoogleLogin && authState.configured) {
        dom.btnGoogleLogin.disabled = false;
        dom.btnGoogleLogin.classList.remove("is-loading");
      }
      mostrarVista("gate");
      if (habiaUsuario && seq === authState.sessionSequence) {
        limpiarStorageLocalUsuario(prevUserId);
        notificarSignOut(prevUserId);
      }
      return;
    }

    // Evitar recargas innecesarias ante TOKEN_REFRESHED o INITIAL_SESSION duplicado del mismo usuario
    if (
      (authState.user && authState.user.id === session.user.id && authState.profile) ||
      authState.inicializandoUserId === session.user.id
    ) {
      authState.user = session.user;
      return;
    }

    const seq = ++authState.sessionSequence;
    authState.inicializandoUserId = session.user.id;
    mostrarVista("loading");
    mostrarErrorGate("");

    try {
      const profile = await cargarOCrearPerfil(session.user);
      if (seq !== authState.sessionSequence) return;

      authState.isGuest = false;
      authState.user = session.user;
      authState.profile = profile;
      authState.inicializandoUserId = null;
      cargarZonaGuardada();
      renderPerfilUI();
      mostrarEstadoSync("Progreso sincronizado en la nube", "ok");

      // Limpiar hash vacío dejado por OAuth si existiera
      if (window.location.hash === "#") {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }

      if (!profile.curso_objetivo) {
        mostrarVista("app");
        notificarAuthListo();
        abrirModalCurso(true);
      } else {
        mostrarVista("app");
        notificarAuthListo();
      }
    } catch (error) {
      if (seq !== authState.sessionSequence) return;
      authState.inicializandoUserId = null;
      console.error("Error al inicializar sesión:", error);
      mostrarVista("gate");
      mostrarErrorGate(
        "No pudimos cargar tu perfil desde el servidor. Verificá tu conexión e intentá nuevamente."
      );
    }
  }

  async function generarNonceGoogle() {
    if (!window.crypto || !window.crypto.subtle || typeof window.crypto.getRandomValues !== "function") {
      return { rawNonce: null, hashedNonce: null };
    }
    const bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    const rawNonce = btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    const encoded = new TextEncoder().encode(rawNonce);
    const hashBuf = await window.crypto.subtle.digest("SHA-256", encoded);
    const hashedNonce = Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return { rawNonce, hashedNonce };
  }

  async function manejarRespuestaGoogleGsi(response) {
    if (!authState.client || !response || !response.credential) {
      mostrarErrorGate("No se recibió credencial válida de Google. Intentá nuevamente.");
      return;
    }

    const nonceActual = authState.gisRawNonce;
    mostrarErrorGate("");
    mostrarVista("loading");

    try {
      const payload = {
        provider: "google",
        token: response.credential
      };
      if (nonceActual) {
        payload.nonce = nonceActual;
      }

      const { data, error } = await authState.client.auth.signInWithIdToken(payload);
      if (error) throw error;

      // Regenerar nonce de un solo uso para futuros inicios de sesión
      prepararGoogleIdentity(authState.gisClientId);

      if (data?.session) {
        await manejarSesion(data.session);
      }
    } catch (error) {
      console.error("Error en signInWithIdToken de Google:", error);
      mostrarVista("gate");
      mostrarErrorGate(`No se pudo iniciar sesión con Google: ${error.message}`);
      prepararGoogleIdentity(authState.gisClientId);
    }
  }

  async function prepararGoogleIdentity(clientId) {
    const cleanId = String(clientId || "").trim();
    if (!cleanId || !dom.googleGsiWrap || !dom.googleGsiBtn) return false;
    if (!window.google || !window.google.accounts || !window.google.accounts.id) return false;

    try {
      authState.gisClientId = cleanId;
      const { rawNonce, hashedNonce } = await generarNonceGoogle();
      authState.gisRawNonce = rawNonce;

      const initOpts = {
        client_id: cleanId,
        callback: manejarRespuestaGoogleGsi,
        auto_select: false,
        cancel_on_tap_outside: true,
        itp_support: true,
        use_fedcm_for_prompt: true
      };
      if (hashedNonce) {
        initOpts.nonce = hashedNonce;
      }

      window.google.accounts.id.initialize(initOpts);

      dom.googleGsiBtn.textContent = "";
      const cardEl = dom.googleGsiWrap.parentElement;
      let innerAncho = 0;
      if (cardEl) {
        const cs = window.getComputedStyle(cardEl);
        const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
        innerAncho = Math.max(0, cardEl.clientWidth - padX);
      }
      const ancho = innerAncho > 220
        ? Math.min(380, Math.floor(innerAncho))
        : Math.min(360, Math.max(220, window.innerWidth - 76));

      window.google.accounts.id.renderButton(dom.googleGsiBtn, {
        type: "standard",
        theme: "outline",
        size: "large",
        shape: "rectangular",
        text: "continue_with",
        locale: "es",
        width: ancho
      });

      authState.gisReady = true;
      dom.googleGsiWrap.hidden = false;
      if (dom.btnGoogleLogin) dom.btnGoogleLogin.hidden = true;
      return true;
    } catch (err) {
      console.warn("Google Identity Services no disponible, usando flujo OAuth estándar:", err);
      authState.gisReady = false;
      dom.googleGsiWrap.hidden = true;
      if (dom.btnGoogleLogin) dom.btnGoogleLogin.hidden = false;
      return false;
    }
  }

  function inicializarGoogleIdentityCuandoCargue(clientId) {
    const cleanId = String(clientId || "").trim();
    if (!cleanId) return;
    authState.gisClientId = cleanId;

    if (window.google?.accounts?.id) {
      prepararGoogleIdentity(cleanId);
      return;
    }

    const scriptEl = document.getElementById("google-gsi-script");
    if (scriptEl) {
      scriptEl.addEventListener(
        "load",
        () => {
          prepararGoogleIdentity(cleanId);
        },
        { once: true }
      );
    }

    // Respaldo breve por si el script terminó de cargar antes de registrar el listener
    let intentos = 0;
    const timer = window.setInterval(() => {
      intentos += 1;
      if (window.google?.accounts?.id) {
        window.clearInterval(timer);
        if (!authState.gisReady) prepararGoogleIdentity(cleanId);
      } else if (intentos >= 20) {
        window.clearInterval(timer);
      }
    }, 200);
  }

  async function iniciarLoginGoogle() {
    if (!authState.client || !authState.configured) return;

    // Si estamos en modo invitado y Google Identity está activo, volver a la pantalla
    // con el botón oficial de Google para evitar el redirect por supabase.co
    if (authState.isGuest && authState.gisReady) {
      await cerrarSesion();
      return;
    }

    mostrarErrorGate("");
    if (dom.btnGoogleLogin) {
      dom.btnGoogleLogin.disabled = true;
      dom.btnGoogleLogin.classList.add("is-loading");
    }

    try {
      const redirectUrl = `${window.location.origin}${window.location.pathname}`;
      const { error } = await authState.client.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: redirectUrl,
          queryParams: {
            prompt: "select_account"
          }
        }
      });

      if (error) throw error;
    } catch (error) {
      mostrarErrorGate(`No se pudo iniciar sesión con Google: ${error.message}`);
      if (dom.btnGoogleLogin) {
        dom.btnGoogleLogin.disabled = false;
        dom.btnGoogleLogin.classList.remove("is-loading");
      }
    }
  }

  function iniciarModoInvitado() {
    authState.sessionSequence += 1;
    authState.inicializandoUserId = null;
    authState.isGuest = true;
    authState.user = null;
    authState.profile = {
      id: null,
      full_name: "Invitado",
      avatar_url: null,
      curso_objetivo: "timonel"
    };
    authState.navZoneId = NAV_ZONES[0].id;
    authState.reviewCounts.clear();
    mostrarErrorGate("");
    poblarSelectorZona();
    renderPerfilUI();
    mostrarEstadoSync("Sin guardar (modo invitado)", "error");
    mostrarVista("app");
    notificarAuthListo();
    abrirModalCurso(false);
    if (dom.courseModalTitle) {
      dom.courseModalTitle.textContent = "¡Bienvenido! ¿Qué curso querés probar?";
    }
    if (dom.courseModalSubtitle) {
      dom.courseModalSubtitle.textContent =
        "Estás entrando como invitado: podés recorrer todos los apuntes, preguntas y simulacros, pero tu progreso no se guardará al cerrar o recargar.";
    }
  }

  async function cerrarSesion() {
    cerrarDropdown();
    if (authState.isGuest) {
      authState.isGuest = false;
      authState.profile = null;
      authState.user = null;
      if (dom.guestBanner) dom.guestBanner.hidden = true;
      if (dom.courseModal) {
        dom.courseModal.hidden = true;
        document.body.classList.remove("modal-open");
      }
      mostrarVista("gate");
      notificarSignOut(null);
      return;
    }
    if (!authState.client) return;
    try {
      window.google?.accounts?.id?.disableAutoSelect?.();
    } catch {
      // Ignorar si GIS no está cargado
    }
    try {
      const { error } = await authState.client.auth.signOut();
      if (error) throw error;
      if (authState.gisClientId) {
        prepararGoogleIdentity(authState.gisClientId);
      }
    } catch (error) {
      console.error("Error al cerrar sesión:", error);
    }
  }

  // ---- Sincronización de progreso (card_progress) ----

  function leerCacheLocalUsuario(userId) {
    try {
      const raw = window.localStorage.getItem(`${USER_CACHE_PREFIX}${userId}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function guardarCacheLocalUsuario(userId, masteredSet) {
    try {
      window.localStorage.setItem(
        `${USER_CACHE_PREFIX}${userId}`,
        JSON.stringify([...masteredSet])
      );
    } catch {
      // Ignorar si localStorage no está disponible.
    }
  }

  function leerProgresoLegacy() {
    try {
      const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async function loadProgress(cardMetaById = new Map()) {
    const mastered = new Set();
    authState.reviewCounts.clear();

    if (!authState.client || !authState.user) {
      return mastered;
    }

    const userId = authState.user.id;
    mostrarEstadoSync("Sincronizando progreso...", "syncing");

    try {
      const { data, error } = await authState.client
        .from("card_progress")
        .select("card_id, mastered, times_reviewed")
        .eq("user_id", userId);

      if (error) throw error;

      const enNube = new Set();
      (data || []).forEach((row) => {
        enNube.add(row.card_id);
        authState.reviewCounts.set(row.card_id, Number(row.times_reviewed) || 0);
        if (row.mastered) {
          mastered.add(row.card_id);
        }
      });

      // Migración única de progreso anterior guardado en localStorage (antes del login)
      const yaMigrado = (() => {
        try {
          return window.localStorage.getItem(`${MIGRATED_PREFIX}${userId}`) === "1";
        } catch {
          return true;
        }
      })();

      if (!yaMigrado) {
        const legacyIds = leerProgresoLegacy().filter(
          (id) => !enNube.has(id) && (cardMetaById.size === 0 || cardMetaById.has(id))
        );

        if (legacyIds.length > 0) {
          const ahora = new Date().toISOString();
          const filas = legacyIds.map((cardId) => {
            const meta = cardMetaById.get(cardId) || {};
            return {
              user_id: userId,
              card_id: cardId,
              category_id: meta.categoryId || null,
              subcategory_id: meta.subcategoryId || null,
              mastered: true,
              times_reviewed: 1,
              last_reviewed_at: ahora
            };
          });

          const { error: migrateError } = await authState.client
            .from("card_progress")
            .upsert(filas, { onConflict: "user_id,card_id" });

          if (!migrateError) {
            legacyIds.forEach((id) => {
              mastered.add(id);
              authState.reviewCounts.set(id, 1);
            });
          }
        }

        try {
          window.localStorage.setItem(`${MIGRATED_PREFIX}${userId}`, "1");
          window.localStorage.removeItem(LEGACY_STORAGE_KEY);
        } catch {
          // Ignorar
        }
      }

      guardarCacheLocalUsuario(userId, mastered);
      mostrarEstadoSync("Progreso sincronizado en la nube", "ok");
      return mastered;
    } catch (error) {
      console.error("Error al cargar progreso desde Supabase:", error);
      leerCacheLocalUsuario(userId).forEach((id) => mastered.add(id));
      mostrarEstadoSync("Sin conexión · usando respaldo local", "error");
      return mastered;
    }
  }

  async function setCardMastered({ cardId, categoryId, subcategoryId, mastered, allMasteredSet }) {
    if (!authState.client || !authState.user || !cardId) return;

    const userId = authState.user.id;
    if (allMasteredSet) {
      guardarCacheLocalUsuario(userId, allMasteredSet);
    }

    const nextCount = (authState.reviewCounts.get(cardId) || 0) + 1;
    authState.reviewCounts.set(cardId, nextCount);
    mostrarEstadoSync("Guardando avance...", "syncing");

    try {
      const { error } = await authState.client.from("card_progress").upsert(
        {
          user_id: userId,
          card_id: cardId,
          category_id: categoryId || null,
          subcategory_id: subcategoryId || null,
          mastered: Boolean(mastered),
          times_reviewed: nextCount,
          last_reviewed_at: new Date().toISOString()
        },
        { onConflict: "user_id,card_id" }
      );

      if (error) throw error;
      mostrarEstadoSync("Progreso sincronizado en la nube", "ok");
    } catch (error) {
      console.error("Error al guardar tarjeta en Supabase:", error);
      mostrarEstadoSync("Error al sincronizar (respaldado localmente)", "error");
    }
  }

  async function syncMasteredCards(cards, allMasteredSet) {
    if (!authState.client || !authState.user || !Array.isArray(cards) || cards.length === 0) return;

    const userId = authState.user.id;
    if (allMasteredSet) {
      guardarCacheLocalUsuario(userId, allMasteredSet);
    }

    const ahora = new Date().toISOString();
    const filas = cards
      .filter((item) => item && item.cardId)
      .map((item) => {
        const nextCount = (authState.reviewCounts.get(item.cardId) || 0) + 1;
        authState.reviewCounts.set(item.cardId, nextCount);
        return {
          user_id: userId,
          card_id: item.cardId,
          category_id: item.categoryId || null,
          subcategory_id: item.subcategoryId || null,
          mastered: Boolean(item.mastered),
          times_reviewed: nextCount,
          last_reviewed_at: ahora
        };
      });

    if (!filas.length) return;
    mostrarEstadoSync("Guardando avance...", "syncing");
    try {
      const { error } = await authState.client
        .from("card_progress")
        .upsert(filas, { onConflict: "user_id,card_id" });
      if (error) throw error;
      mostrarEstadoSync("Progreso sincronizado en la nube", "ok");
    } catch (error) {
      console.error("Error al sincronizar lote en Supabase:", error);
      mostrarEstadoSync("Error al sincronizar (respaldado localmente)", "error");
    }
  }

  async function resetSubcategoryProgress(cards, allMasteredSet) {
    if (!authState.client || !authState.user || !Array.isArray(cards) || cards.length === 0) return;

    const userId = authState.user.id;
    if (allMasteredSet) {
      guardarCacheLocalUsuario(userId, allMasteredSet);
    }

    mostrarEstadoSync("Reiniciando tema en la nube...", "syncing");
    const ahora = new Date().toISOString();
    const filas = cards.map((item) => ({
      user_id: userId,
      card_id: item.cardId,
      category_id: item.categoryId || null,
      subcategory_id: item.subcategoryId || null,
      mastered: false,
      times_reviewed: authState.reviewCounts.get(item.cardId) || 0,
      last_reviewed_at: ahora
    }));

    try {
      const { error } = await authState.client
        .from("card_progress")
        .upsert(filas, { onConflict: "user_id,card_id" });

      if (error) throw error;
      mostrarEstadoSync("Progreso sincronizado en la nube", "ok");
    } catch (error) {
      console.error("Error al reiniciar subcategoría en Supabase:", error);
      mostrarEstadoSync("Error al sincronizar reinicio", "error");
    }
  }

  async function resetAllProgress() {
    if (!authState.client || !authState.user) return;

    const userId = authState.user.id;
    guardarCacheLocalUsuario(userId, new Set());
    authState.reviewCounts.clear();

    mostrarEstadoSync("Reiniciando todo el progreso en la nube...", "syncing");
    try {
      const { error } = await authState.client
        .from("card_progress")
        .delete()
        .eq("user_id", userId);

      if (error) {
        const { error: updError } = await authState.client
          .from("card_progress")
          .update({ mastered: false, last_reviewed_at: new Date().toISOString() })
          .eq("user_id", userId);
        if (updError) throw updError;
      }
      mostrarEstadoSync("Progreso reiniciado y sincronizado", "ok");
    } catch (error) {
      console.error("Error al reiniciar todo el progreso en Supabase:", error);
      mostrarEstadoSync("Error al sincronizar reinicio total", "error");
    }
  }

  // ---- Eventos UI ----

  function registrarEventosUI() {
    if (dom.btnGoogleLogin) {
      dom.btnGoogleLogin.addEventListener("click", iniciarLoginGoogle);
    }
    if (dom.btnGuestLogin) {
      dom.btnGuestLogin.addEventListener("click", iniciarModoInvitado);
    }
    if (dom.btnGuestBannerGoogle) {
      dom.btnGuestBannerGoogle.addEventListener("click", () => {
        if (authState.configured && authState.client) {
          iniciarLoginGoogle();
        } else {
          cerrarSesion();
        }
      });
    }

    if (dom.userMenuBtn) {
      dom.userMenuBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        alternarDropdown();
      });
    }

    if (dom.btnCambiarCurso) {
      dom.btnCambiarCurso.addEventListener("click", () => abrirModalCurso(false));
    }

    if (Array.isArray(dom.dropdownCursoOpts)) {
      dom.dropdownCursoOpts.forEach((btn) => {
        btn.addEventListener("click", () => {
          const curso = btn.dataset.dropdownCourse;
          if (curso && curso !== authState.profile?.curso_objetivo) {
            guardarCursoObjetivo(curso);
          }
        });
      });
    }

    if (dom.dropdownNavZone) {
      dom.dropdownNavZone.addEventListener("change", (event) => {
        setNavZone(event.target.value);
      });
    }

    if (dom.btnCerrarSesion) {
      dom.btnCerrarSesion.addEventListener("click", cerrarSesion);
    }

    if (dom.courseModalClose) {
      dom.courseModalClose.addEventListener("click", cerrarModalCurso);
    }

    if (dom.courseModal) {
      dom.courseModal.addEventListener("click", (event) => {
        if (event.target === dom.courseModal && !authState.modalObligatorio) {
          cerrarModalCurso();
        }
      });
    }

    dom.courseOptionBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const curso = btn.dataset.courseOption;
        guardarCursoObjetivo(curso);
      });
    });

    document.addEventListener("click", (event) => {
      if (
        dom.userDropdown &&
        !dom.userDropdown.hidden &&
        dom.userMenu &&
        !dom.userMenu.contains(event.target)
      ) {
        cerrarDropdown();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        cerrarDropdown();
        if (dom.courseModal && !dom.courseModal.hidden && !authState.modalObligatorio) {
          cerrarModalCurso();
        }
      }
    });
  }

  async function inicializarAuth() {
    capturarDom();
    cargarZonaGuardada();
    registrarEventosUI();

    const cfg = window.HORIZONTE_CONFIG;
    const esArchivoLocal = window.location.protocol === "file:";

    if (esArchivoLocal) {
      mostrarVista("gate");
      if (dom.btnGoogleLogin) dom.btnGoogleLogin.disabled = true;
      mostrarAvisoConfig(
        "Abrí la app desde un servidor local:",
        "el inicio de sesión con Google no funciona con file://. Ejecutá un servidor HTTP local y abrí http://localhost:8000."
      );
      return;
    }

    if (!esConfigValida(cfg)) {
      mostrarVista("gate");
      if (dom.btnGoogleLogin) dom.btnGoogleLogin.disabled = true;
      mostrarAvisoConfig(
        "Falta conectar Supabase:",
        "configurá supabaseUrl y supabaseAnonKey en supabase-config.js."
      );
      return;
    }

    if (!window.supabase || typeof window.supabase.createClient !== "function") {
      mostrarVista("gate");
      if (dom.btnGoogleLogin) dom.btnGoogleLogin.disabled = true;
      mostrarErrorGate(
        "No se pudo cargar la librería de Supabase. Verificá tu conexión a internet y recargá la página."
      );
      return;
    }

    authState.configured = true;
    authState.client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });

    if (cfg.googleClientId) {
      inicializarGoogleIdentityCuandoCargue(cfg.googleClientId);
    }

    // Suscribirse a cambios de sesión (diferido para evitar deadlocks en SDK v2)
    authState.client.auth.onAuthStateChange((_event, session) => {
      window.setTimeout(() => {
        manejarSesion(session);
      }, 0);
    });

    try {
      const { data, error } = await authState.client.auth.getSession();
      if (error) throw error;
      await manejarSesion(data?.session || null);
    } catch (error) {
      console.error("Error al comprobar sesión:", error);
      mostrarVista("gate");
      mostrarErrorGate(`Error al verificar la sesión: ${error.message}`);
    }
  }

  // API pública para app.js
  window.HorizonteAuth = {
    CURSOS,
    NAV_ZONES,
    isAuthenticated: () => Boolean(authState.user),
    isGuest: () => Boolean(authState.isGuest),
    isModalOpen: () => Boolean(dom.courseModal && !dom.courseModal.hidden),
    getClient: () => authState.client,
    getUser: () => authState.user,
    getProfile: () => authState.profile,
    getCourse: () => authState.profile?.curso_objetivo || null,
    getNavZone,
    setNavZone,
    loginWithGoogle: iniciarLoginGoogle,
    openCourseSelector: () => abrirModalCurso(false),
    loadProgress,
    setCardMastered,
    syncMasteredCards,
    resetSubcategoryProgress,
    resetAllProgress,
    onAuthReady: (cb) => {
      if (typeof cb !== "function") return;
      authState.listenersReady.add(cb);
      if ((authState.user || authState.isGuest) && authState.profile) {
        cb({ user: authState.user, profile: authState.profile, isGuest: authState.isGuest });
      }
    },
    onCourseChange: (cb) => {
      if (typeof cb === "function") authState.listenersCurso.add(cb);
    },
    onNavZoneChange: (cb) => {
      if (typeof cb === "function") authState.listenersNavZone.add(cb);
    },
    onSignOut: (cb) => {
      if (typeof cb === "function") authState.listenersSignOut.add(cb);
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", inicializarAuth);
  } else {
    inicializarAuth();
  }
})();
