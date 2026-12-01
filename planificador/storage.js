(() => {
  "use strict";

  const LS_KEYS = {
    veleros: "hn_plan_veleros_v1",
    viajes: "hn_plan_viajes_v1",
    aportes: "hn_plan_aportes_v1",
    reportes: "hn_plan_reportes_v1"
  };

  function leerLS(key) {
    try {
      const raw = window.localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function guardarLS(key, arr) {
    try {
      window.localStorage.setItem(key, JSON.stringify(arr));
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
    return {
      client,
      user,
      autorNombre: profile?.full_name || user.user_metadata?.full_name || user.email || "Navegante"
    };
  }

  function generarIdLocal(prefijo) {
    return `${prefijo}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  // ---- 1. Veleros del usuario ----
  async function cargarVeleros() {
    const sb = obtenerSupabase();
    const locales = leerLS(LS_KEYS.veleros);
    if (!sb) return { items: locales, fuente: "local" };

    try {
      const { data, error } = await sb.client
        .from("veleros_usuario")
        .select("*")
        .eq("user_id", sb.user.id)
        .order("updated_at", { ascending: false });
      if (error) throw error;
      const lista = Array.isArray(data) ? data : [];
      guardarLS(LS_KEYS.veleros, lista);
      return { items: lista, fuente: "supabase" };
    } catch (err) {
      console.warn("Usando caché local para veleros_usuario:", err?.message || err);
      return { items: locales, fuente: "local" };
    }
  }

  async function guardarVelero(velero) {
    const sb = obtenerSupabase();
    const payload = {
      nombre: String(velero.nombre || "Mi Velero").trim(),
      matricula: String(velero.matricula || "").trim() || null,
      preset_base: velero.preset_base || null,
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
      const locales = leerLS(LS_KEYS.veleros);
      const id = velero.id && !String(velero.id).startsWith("preset_") ? velero.id : generarIdLocal("vel");
      const item = { id, ...payload, updated_at: new Date().toISOString() };
      const filtrados = locales.filter((x) => x.id !== id);
      filtrados.unshift(item);
      guardarLS(LS_KEYS.veleros, filtrados);
      return { item, fuente: "local" };
    };

    if (!sb) return guardarLocal();

    try {
      const esUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(velero.id || ""));
      const row = { ...payload, user_id: sb.user.id };
      if (esUuid) row.id = velero.id;
      const { data, error } = await sb.client
        .from("veleros_usuario")
        .upsert(row, { onConflict: "id" })
        .select("*")
        .single();
      if (error) throw error;
      const locales = leerLS(LS_KEYS.veleros).filter((x) => x.id !== data.id);
      locales.unshift(data);
      guardarLS(LS_KEYS.veleros, locales);
      return { item: data, fuente: "supabase" };
    } catch (err) {
      console.warn("Fallback local al guardar velero:", err?.message || err);
      return guardarLocal();
    }
  }

  // ---- 2. Viajes guardados ----
  async function cargarViajes(regionId = "rdp-montevideo") {
    const sb = obtenerSupabase();
    const locales = leerLS(LS_KEYS.viajes).filter((v) => !regionId || v.region_id === regionId);
    if (!sb) return { items: locales, fuente: "local" };

    try {
      const { data, error } = await sb.client
        .from("viajes_guardados")
        .select("*")
        .eq("user_id", sb.user.id)
        .eq("region_id", regionId)
        .order("updated_at", { ascending: false })
        .limit(40);
      if (error) throw error;
      const lista = Array.isArray(data) ? data : [];
      guardarLS(LS_KEYS.viajes, lista);
      return { items: lista, fuente: "supabase" };
    } catch (err) {
      console.warn("Usando caché local para viajes_guardados:", err?.message || err);
      return { items: locales, fuente: "local" };
    }
  }

  async function guardarViaje(viaje) {
    const sb = obtenerSupabase();
    const payload = {
      region_id: viaje.region_id || "rdp-montevideo",
      nombre: String(viaje.nombre || "Derrota planificada").trim(),
      modo: viaje.modo || "manual",
      origen_nombre: viaje.origen_nombre || "",
      destino_nombre: viaje.destino_nombre || "",
      fecha_zarpada: viaje.fecha_zarpada || new Date().toISOString(),
      velero_snapshot: viaje.velero_snapshot || {},
      escenario_json: viaje.escenario_json || {},
      waypoints_json: viaje.waypoints_json || [],
      resumen_json: viaje.resumen_json || {},
      notas_patron: viaje.notas_patron || ""
    };

    const guardarLocal = () => {
      const locales = leerLS(LS_KEYS.viajes);
      const item = { id: generarIdLocal("viaje"), ...payload, updated_at: new Date().toISOString() };
      locales.unshift(item);
      guardarLS(LS_KEYS.viajes, locales.slice(0, 40));
      return { item, fuente: "local" };
    };

    if (!sb) return guardarLocal();

    try {
      const { data, error } = await sb.client
        .from("viajes_guardados")
        .insert({ ...payload, user_id: sb.user.id })
        .select("*")
        .single();
      if (error) throw error;
      const locales = leerLS(LS_KEYS.viajes).filter((x) => x.id !== data.id);
      locales.unshift(data);
      guardarLS(LS_KEYS.viajes, locales.slice(0, 40));
      return { item: data, fuente: "supabase" };
    } catch (err) {
      console.warn("Fallback local al guardar viaje:", err?.message || err);
      return guardarLocal();
    }
  }

  async function eliminarViaje(viajeId) {
    const sb = obtenerSupabase();
    const locales = leerLS(LS_KEYS.viajes).filter((x) => x.id !== viajeId);
    guardarLS(LS_KEYS.viajes, locales);
    if (!sb) return;
    const esUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(viajeId || ""));
    if (!esUuid) return;
    try {
      await sb.client.from("viajes_guardados").delete().eq("id", viajeId).eq("user_id", sb.user.id);
    } catch {
      // Ignorar si la tabla aún no existe
    }
  }

  // ---- 3. Aportes de navegantes (antes de exportar PDF) ----
  async function cargarAportes(regionId = "rdp-montevideo") {
    const sb = obtenerSupabase();
    const locales = leerLS(LS_KEYS.aportes).filter((a) => !regionId || a.region_id === regionId);
    if (!sb) return { items: locales, fuente: "local" };

    try {
      const { data, error } = await sb.client
        .from("aportes_navegantes")
        .select("*")
        .eq("region_id", regionId)
        .order("created_at", { ascending: false })
        .limit(80);
      if (error) throw error;
      const lista = Array.isArray(data) ? data : [];
      guardarLS(LS_KEYS.aportes, lista);
      return { items: lista, fuente: "supabase" };
    } catch (err) {
      console.warn("Usando caché local para aportes_navegantes:", err?.message || err);
      return { items: locales, fuente: "local" };
    }
  }

  async function guardarAporte(aporte) {
    const sb = obtenerSupabase();
    const payload = {
      region_id: aporte.region_id || "rdp-montevideo",
      zona_tramo: String(aporte.zona_tramo || "General").trim(),
      categoria: aporte.categoria || "recomendacion",
      comentario: String(aporte.comentario || "").trim(),
      lat: Number.isFinite(Number(aporte.lat)) ? Number(aporte.lat) : null,
      lon: Number.isFinite(Number(aporte.lon)) ? Number(aporte.lon) : null,
      radio_influencia_mn: Number(aporte.radio_influencia_mn || 2.0),
      compartir_comunidad: Boolean(aporte.compartir_comunidad),
      estado: "pendiente"
    };
    if (!payload.comentario) return { item: null, fuente: "none" };

    const guardarLocal = () => {
      const locales = leerLS(LS_KEYS.aportes);
      const item = {
        id: generarIdLocal("ap"),
        autor_nombre: sb?.autorNombre || "Patrón",
        ...payload,
        created_at: new Date().toISOString()
      };
      locales.unshift(item);
      guardarLS(LS_KEYS.aportes, locales.slice(0, 80));
      return { item, fuente: "local" };
    };

    if (!sb) return guardarLocal();

    try {
      const { data, error } = await sb.client
        .from("aportes_navegantes")
        .insert({ ...payload, user_id: sb.user.id, autor_nombre: sb.autorNombre })
        .select("*")
        .single();
      if (error) throw error;
      const locales = leerLS(LS_KEYS.aportes).filter((x) => x.id !== data.id);
      locales.unshift(data);
      guardarLS(LS_KEYS.aportes, locales.slice(0, 80));
      return { item: data, fuente: "supabase" };
    } catch (err) {
      console.warn("Fallback local al guardar aporte:", err?.message || err);
      return guardarLocal();
    }
  }

  // ---- 4. Reportes de errores en simulación ----
  async function cargarReportes(regionId = "rdp-montevideo") {
    const sb = obtenerSupabase();
    const locales = leerLS(LS_KEYS.reportes).filter((r) => !regionId || r.region_id === regionId);
    if (!sb) return { items: locales, fuente: "local" };

    try {
      const { data, error } = await sb.client
        .from("reportes_simulacion")
        .select("*")
        .eq("region_id", regionId)
        .order("created_at", { ascending: false })
        .limit(80);
      if (error) throw error;
      const lista = Array.isArray(data) ? data : [];
      guardarLS(LS_KEYS.reportes, lista);
      return { items: lista, fuente: "supabase" };
    } catch (err) {
      console.warn("Usando caché local para reportes_simulacion:", err?.message || err);
      return { items: locales, fuente: "local" };
    }
  }

  async function guardarReporte(reporte) {
    const sb = obtenerSupabase();
    const payload = {
      region_id: reporte.region_id || "rdp-montevideo",
      tipo_error: reporte.tipo_error || "otro",
      descripcion: String(reporte.descripcion || "").trim(),
      lat: Number.isFinite(Number(reporte.lat)) ? Number(reporte.lat) : null,
      lon: Number.isFinite(Number(reporte.lon)) ? Number(reporte.lon) : null,
      evitar_en_simulacion: Boolean(reporte.evitar_en_simulacion),
      radio_evitar_mn: Number(reporte.radio_evitar_mn ?? 0.35),
      contexto_json: reporte.contexto_json || {},
      estado: "abierto"
    };
    if (!payload.descripcion) return { item: null, fuente: "none" };

    const guardarLocal = () => {
      const locales = leerLS(LS_KEYS.reportes);
      const item = {
        id: generarIdLocal("rep"),
        autor_nombre: sb?.autorNombre || "Patrón",
        ...payload,
        created_at: new Date().toISOString()
      };
      locales.unshift(item);
      guardarLS(LS_KEYS.reportes, locales.slice(0, 80));
      return { item, fuente: "local" };
    };

    if (!sb) return guardarLocal();

    try {
      const { data, error } = await sb.client
        .from("reportes_simulacion")
        .insert({ ...payload, user_id: sb.user.id, autor_nombre: sb.autorNombre })
        .select("*")
        .single();
      if (error) throw error;
      const locales = leerLS(LS_KEYS.reportes).filter((x) => x.id !== data.id);
      locales.unshift(data);
      guardarLS(LS_KEYS.reportes, locales.slice(0, 80));
      return { item: data, fuente: "supabase" };
    } catch (err) {
      console.warn("Fallback local al guardar reporte:", err?.message || err);
      return guardarLocal();
    }
  }

  window.HorizontePlanStorage = {
    cargarVeleros,
    guardarVelero,
    cargarViajes,
    guardarViaje,
    eliminarViaje,
    cargarAportes,
    guardarAporte,
    cargarReportes,
    guardarReporte
  };
})();
