(() => {
  "use strict";

  const LEGACY_KEYS = [
    "hn_plan_veleros_v1",
    "hn_plan_viajes_v1",
    "hn_plan_aportes_v1",
    "hn_plan_reportes_v1"
  ];

  const LS_PREFIX = {
    veleros: "hn_plan_veleros_v2_",
    viajes: "hn_plan_viajes_v2_",
    aportes: "hn_plan_aportes_v2_",
    reportes: "hn_plan_reportes_v2_"
  };

  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const VELEROS_COLS =
    "id, nombre, matricula, preset_base, eslora_ft, calado_m, resguardo_quilla_m, margen_respeto_mn, angulo_cenida_deg, desvio_compas_deg, usar_motor_bajo_viento, umbral_motor_kt, velocidad_motor_kt, polar_json, abatimiento_json, es_favorito, created_at, updated_at";

  // Listado liviano de viajes: NO trae columnas jsonb pesadas (velero_snapshot, escenario_json, waypoints_json, resumen_json)
  const VIAJES_LIST_COLS =
    "id, region_id, nombre, modo, origen_nombre, destino_nombre, fecha_zarpada, created_at, updated_at";

  const VIAJE_DETAIL_COLS =
    "id, region_id, nombre, modo, origen_nombre, destino_nombre, fecha_zarpada, velero_snapshot, escenario_json, waypoints_json, resumen_json, notas_patron, created_at, updated_at";

  const APORTES_COLS =
    "id, region_id, autor_nombre, zona_tramo, categoria, comentario, lat, lon, radio_influencia_mn, compartir_comunidad, estado, created_at";

  // Listado liviano de reportes: omite contexto_json (pesado y no utilizado en el mapa/cliente)
  const REPORTES_COLS =
    "id, region_id, autor_nombre, tipo_error, descripcion, lat, lon, evitar_en_simulacion, radio_evitar_mn, estado, created_at";

  function obtenerUserIdActual() {
    try {
      const uid = window.HorizonteAuth?.getUser?.()?.id;
      return uid ? String(uid) : "anon";
    } catch {
      return "anon";
    }
  }

  function claveLS(tipo, userId = obtenerUserIdActual()) {
    return `${LS_PREFIX[tipo]}${userId || "anon"}`;
  }

  function limpiarClavesLegadas() {
    try {
      LEGACY_KEYS.forEach((k) => window.localStorage.removeItem(k));
    } catch {
      // Ignorar si storage no está disponible
    }
  }

  function limpiarCacheLocal(userId) {
    limpiarClavesLegadas();
    const uid = userId || obtenerUserIdActual();
    try {
      Object.keys(LS_PREFIX).forEach((tipo) => {
        window.localStorage.removeItem(claveLS(tipo, uid));
      });
    } catch {
      // Ignorar si storage no está disponible
    }
  }

  function sanitizarNombrePublico(nombre) {
    const limpio = String(nombre || "").trim();
    if (!limpio || limpio.includes("@")) return "Navegante";
    return limpio.slice(0, 80);
  }

  function leerLS(tipo) {
    try {
      const raw = window.localStorage.getItem(claveLS(tipo));
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function guardarLS(tipo, arr) {
    try {
      window.localStorage.setItem(claveLS(tipo), JSON.stringify(arr));
    } catch {
      // Sin almacenamiento local disponible
    }
  }

  function obtenerSupabase() {
    if (!window.HorizonteAuth || !window.HorizonteAuth.isAuthenticated()) return null;
    const client = typeof window.HorizonteAuth.getClient === "function"
      ? window.HorizonteAuth.getClient()
      : null;
    const user = window.HorizonteAuth.getUser();
    const profile = window.HorizonteAuth.getProfile();
    if (!client || !user) return null;
    const nombreCrudo =
      profile?.full_name ||
      user.user_metadata?.full_name ||
      user.user_metadata?.name ||
      "";
    return {
      client,
      user,
      autorNombre: sanitizarNombrePublico(nombreCrudo)
    };
  }

  function generarIdLocal(prefijo) {
    return `${prefijo}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  limpiarClavesLegadas();

  // ---- 1. Veleros del usuario ----
  async function cargarVeleros() {
    const sb = obtenerSupabase();
    const locales = leerLS("veleros");
    if (!sb) return { items: locales, fuente: "local" };

    try {
      const { data, error } = await sb.client
        .from("veleros_usuario")
        .select(VELEROS_COLS)
        .eq("user_id", sb.user.id)
        .order("updated_at", { ascending: false })
        .limit(25);
      if (error) throw error;
      const lista = Array.isArray(data) ? data : [];
      guardarLS("veleros", lista);
      return { items: lista, fuente: "supabase" };
    } catch (err) {
      console.warn("Usando caché local para veleros_usuario:", err?.message || err);
      return { items: locales, fuente: "local" };
    }
  }

  async function guardarVelero(velero) {
    const sb = obtenerSupabase();
    const payload = {
      nombre: String(velero.nombre || "Mi Velero").trim().slice(0, 80),
      matricula: String(velero.matricula || "").trim().slice(0, 40) || null,
      preset_base: velero.preset_base ? String(velero.preset_base).slice(0, 60) : null,
      eslora_ft: Number(velero.eslora_ft || 28),
      calado_m: Number(velero.calado_m || 1.3),
      resguardo_quilla_m: Number(velero.resguardo_quilla_m ?? 0.4),
      margen_respeto_mn: Number(velero.margen_respeto_mn ?? 0.15),
      angulo_cenida_deg: Math.round(Number(velero.angulo_cenida_deg || 40)),
      desvio_compas_deg: Number(velero.desvio_compas_deg || 0),
      usar_motor_bajo_viento: Boolean(velero.usar_motor_bajo_viento),
      umbral_motor_kt: Number(velero.umbral_motor_kt ?? 5.0),
      velocidad_motor_kt: Number(velero.velocidad_motor_kt || 5.5),
      polar_json: velero.polar_json || {},
      abatimiento_json: velero.abatimiento_json || {}
    };

    const guardarLocal = () => {
      const locales = leerLS("veleros");
      const id = velero.id && !String(velero.id).startsWith("preset_") ? velero.id : generarIdLocal("vel");
      const item = { id, ...payload, updated_at: new Date().toISOString() };
      const filtrados = locales.filter((x) => x.id !== id);
      filtrados.unshift(item);
      guardarLS("veleros", filtrados.slice(0, 25));
      return { item, fuente: "local" };
    };

    if (!sb) return guardarLocal();

    try {
      const esUuid = UUID_RE.test(String(velero.id || ""));
      const row = { ...payload, user_id: sb.user.id };
      if (esUuid) row.id = velero.id;
      const { data, error } = await sb.client
        .from("veleros_usuario")
        .upsert(row, { onConflict: "id" })
        .select(VELEROS_COLS)
        .single();
      if (error) throw error;
      const locales = leerLS("veleros").filter((x) => x.id !== data.id);
      locales.unshift(data);
      guardarLS("veleros", locales.slice(0, 25));
      return { item: data, fuente: "supabase" };
    } catch (err) {
      console.warn("Fallback local al guardar velero:", err?.message || err);
      return guardarLocal();
    }
  }

  // ---- 2. Viajes guardados (listado liviano + detalle bajo demanda) ----
  async function cargarViajes(regionId = "rdp-montevideo") {
    const sb = obtenerSupabase();
    const locales = leerLS("viajes").filter((v) => !regionId || v.region_id === regionId);
    if (!sb) return { items: locales, fuente: "local" };

    try {
      const { data, error } = await sb.client
        .from("viajes_guardados")
        .select(VIAJES_LIST_COLS)
        .eq("user_id", sb.user.id)
        .eq("region_id", regionId)
        .order("updated_at", { ascending: false })
        .limit(40);
      if (error) throw error;
      const lista = Array.isArray(data) ? data : [];
      // Preservar en caché local las demás regiones y metadatos livianos
      const otrasRegiones = leerLS("viajes").filter((v) => regionId && v.region_id !== regionId);
      guardarLS("viajes", [...lista, ...otrasRegiones].slice(0, 60));
      return { items: lista, fuente: "supabase" };
    } catch (err) {
      console.warn("Usando caché local para viajes_guardados:", err?.message || err);
      return { items: locales, fuente: "local" };
    }
  }

  async function cargarViajeDetalle(viajeId) {
    const locales = leerLS("viajes");
    const localMatch = locales.find((v) => String(v.id) === String(viajeId)) || null;
    if (localMatch && Array.isArray(localMatch.waypoints_json)) {
      return { item: localMatch, fuente: "local" };
    }

    const sb = obtenerSupabase();
    if (!sb || !UUID_RE.test(String(viajeId || ""))) {
      return { item: localMatch, fuente: "local" };
    }

    try {
      const { data, error } = await sb.client
        .from("viajes_guardados")
        .select(VIAJE_DETAIL_COLS)
        .eq("id", viajeId)
        .eq("user_id", sb.user.id)
        .single();
      if (error) throw error;
      return { item: data, fuente: "supabase" };
    } catch (err) {
      console.warn("No se pudo cargar detalle del viaje desde Supabase:", err?.message || err);
      return { item: localMatch, fuente: "local" };
    }
  }

  async function guardarViaje(viaje) {
    const sb = obtenerSupabase();
    const payload = {
      region_id: String(viaje.region_id || "rdp-montevideo").slice(0, 60),
      nombre: String(viaje.nombre || "Derrota planificada").trim().slice(0, 140),
      modo: viaje.modo || "manual",
      origen_nombre: String(viaje.origen_nombre || "").trim().slice(0, 120),
      destino_nombre: String(viaje.destino_nombre || "").trim().slice(0, 120),
      fecha_zarpada: viaje.fecha_zarpada || new Date().toISOString(),
      velero_snapshot: viaje.velero_snapshot || {},
      escenario_json: viaje.escenario_json || {},
      waypoints_json: viaje.waypoints_json || [],
      resumen_json: viaje.resumen_json || {},
      notas_patron: String(viaje.notas_patron || "").trim().slice(0, 2000)
    };

    const resumenLiviano = (row) => ({
      id: row.id,
      region_id: row.region_id,
      nombre: row.nombre,
      modo: row.modo,
      origen_nombre: row.origen_nombre,
      destino_nombre: row.destino_nombre,
      fecha_zarpada: row.fecha_zarpada,
      created_at: row.created_at,
      updated_at: row.updated_at
    });

    const guardarLocal = () => {
      const locales = leerLS("viajes");
      const item = { id: generarIdLocal("viaje"), ...payload, updated_at: new Date().toISOString() };
      locales.unshift(item);
      guardarLS("viajes", locales.slice(0, 40));
      return { item, fuente: "local" };
    };

    if (!sb) return guardarLocal();

    try {
      const { data, error } = await sb.client
        .from("viajes_guardados")
        .insert({ ...payload, user_id: sb.user.id })
        .select(VIAJE_DETAIL_COLS)
        .single();
      if (error) throw error;
      const locales = leerLS("viajes").filter((x) => x.id !== data.id);
      locales.unshift(resumenLiviano(data));
      guardarLS("viajes", locales.slice(0, 40));
      return { item: data, fuente: "supabase" };
    } catch (err) {
      console.warn("Fallback local al guardar viaje:", err?.message || err);
      return guardarLocal();
    }
  }

  async function eliminarViaje(viajeId) {
    const sb = obtenerSupabase();
    const locales = leerLS("viajes").filter((x) => String(x.id) !== String(viajeId));
    guardarLS("viajes", locales);
    if (!sb) return;
    if (!UUID_RE.test(String(viajeId || ""))) return;
    try {
      await sb.client.from("viajes_guardados").delete().eq("id", viajeId).eq("user_id", sb.user.id);
    } catch {
      // Ignorar si la tabla aún no existe
    }
  }

  // ---- 3. Aportes de navegantes (antes de exportar PDF) ----
  async function cargarAportes(regionId = "rdp-montevideo") {
    const sb = obtenerSupabase();
    const locales = leerLS("aportes").filter((a) => !regionId || a.region_id === regionId);
    if (!sb) return { items: locales, fuente: "local" };

    try {
      const { data, error } = await sb.client
        .from("aportes_navegantes")
        .select(APORTES_COLS)
        .eq("region_id", regionId)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      const lista = (Array.isArray(data) ? data : []).map((row) => ({
        ...row,
        autor_nombre: sanitizarNombrePublico(row.autor_nombre)
      }));
      guardarLS("aportes", lista);
      return { items: lista, fuente: "supabase" };
    } catch (err) {
      console.warn("Usando caché local para aportes_navegantes:", err?.message || err);
      return { items: locales, fuente: "local" };
    }
  }

  async function guardarAporte(aporte) {
    const sb = obtenerSupabase();
    const payload = {
      region_id: String(aporte.region_id || "rdp-montevideo").slice(0, 60),
      zona_tramo: String(aporte.zona_tramo || "General").trim().slice(0, 120),
      categoria: aporte.categoria || "recomendacion",
      comentario: String(aporte.comentario || "").trim().slice(0, 1500),
      lat: Number.isFinite(Number(aporte.lat)) ? Number(aporte.lat) : null,
      lon: Number.isFinite(Number(aporte.lon)) ? Number(aporte.lon) : null,
      radio_influencia_mn: Number(aporte.radio_influencia_mn || 2.0),
      compartir_comunidad: Boolean(aporte.compartir_comunidad),
      estado: "pendiente"
    };
    if (!payload.comentario) return { item: null, fuente: "none" };

    const autorPublico = sanitizarNombrePublico(sb?.autorNombre);

    const guardarLocal = () => {
      const locales = leerLS("aportes");
      const item = {
        id: generarIdLocal("ap"),
        autor_nombre: autorPublico,
        ...payload,
        created_at: new Date().toISOString()
      };
      locales.unshift(item);
      guardarLS("aportes", locales.slice(0, 30));
      return { item, fuente: "local" };
    };

    if (!sb) return guardarLocal();

    try {
      const { data, error } = await sb.client
        .from("aportes_navegantes")
        .insert({ ...payload, user_id: sb.user.id, autor_nombre: autorPublico })
        .select(APORTES_COLS)
        .single();
      if (error) throw error;
      const limpio = { ...data, autor_nombre: sanitizarNombrePublico(data.autor_nombre) };
      const locales = leerLS("aportes").filter((x) => x.id !== limpio.id);
      locales.unshift(limpio);
      guardarLS("aportes", locales.slice(0, 30));
      return { item: limpio, fuente: "supabase" };
    } catch (err) {
      console.warn("Fallback local al guardar aporte:", err?.message || err);
      return guardarLocal();
    }
  }

  // ---- 4. Reportes de errores en simulación ----
  async function cargarReportes(regionId = "rdp-montevideo") {
    const sb = obtenerSupabase();
    const locales = leerLS("reportes").filter((r) => !regionId || r.region_id === regionId);
    if (!sb) return { items: locales, fuente: "local" };

    try {
      const { data, error } = await sb.client
        .from("reportes_simulacion")
        .select(REPORTES_COLS)
        .eq("region_id", regionId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      const lista = (Array.isArray(data) ? data : []).map((row) => ({
        ...row,
        autor_nombre: sanitizarNombrePublico(row.autor_nombre)
      }));
      guardarLS("reportes", lista);
      return { items: lista, fuente: "supabase" };
    } catch (err) {
      console.warn("Usando caché local para reportes_simulacion:", err?.message || err);
      return { items: locales, fuente: "local" };
    }
  }

  async function guardarReporte(reporte) {
    const sb = obtenerSupabase();
    const payload = {
      region_id: String(reporte.region_id || "rdp-montevideo").slice(0, 60),
      tipo_error: reporte.tipo_error || "otro",
      descripcion: String(reporte.descripcion || "").trim().slice(0, 1500),
      lat: Number.isFinite(Number(reporte.lat)) ? Number(reporte.lat) : null,
      lon: Number.isFinite(Number(reporte.lon)) ? Number(reporte.lon) : null,
      evitar_en_simulacion: Boolean(reporte.evitar_en_simulacion),
      radio_evitar_mn: Number(reporte.radio_evitar_mn ?? 0.35),
      contexto_json: reporte.contexto_json || {},
      estado: "abierto"
    };
    if (!payload.descripcion) return { item: null, fuente: "none" };

    const autorPublico = sanitizarNombrePublico(sb?.autorNombre);

    const guardarLocal = () => {
      const locales = leerLS("reportes");
      const item = {
        id: generarIdLocal("rep"),
        autor_nombre: autorPublico,
        region_id: payload.region_id,
        tipo_error: payload.tipo_error,
        descripcion: payload.descripcion,
        lat: payload.lat,
        lon: payload.lon,
        evitar_en_simulacion: payload.evitar_en_simulacion,
        radio_evitar_mn: payload.radio_evitar_mn,
        estado: payload.estado,
        created_at: new Date().toISOString()
      };
      locales.unshift(item);
      guardarLS("reportes", locales.slice(0, 50));
      return { item, fuente: "local" };
    };

    if (!sb) return guardarLocal();

    try {
      const { data, error } = await sb.client
        .from("reportes_simulacion")
        .insert({ ...payload, user_id: sb.user.id, autor_nombre: autorPublico })
        .select(REPORTES_COLS)
        .single();
      if (error) throw error;
      const limpio = { ...data, autor_nombre: sanitizarNombrePublico(data.autor_nombre) };
      const locales = leerLS("reportes").filter((x) => x.id !== limpio.id);
      locales.unshift(limpio);
      guardarLS("reportes", locales.slice(0, 50));
      return { item: limpio, fuente: "supabase" };
    } catch (err) {
      console.warn("Fallback local al guardar reporte:", err?.message || err);
      return guardarLocal();
    }
  }

  window.HorizontePlanStorage = {
    cargarVeleros,
    guardarVelero,
    cargarViajes,
    cargarViajeDetalle,
    guardarViaje,
    eliminarViaje,
    cargarAportes,
    guardarAporte,
    cargarReportes,
    guardarReporte,
    limpiarCacheLocal,
    sanitizarNombrePublico
  };
})();
