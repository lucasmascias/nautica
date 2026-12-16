import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// ============================================================================
// Horizonte Náutico — Edge Function: meteo-live
// Proxy seguro con caché en memoria (8 min) para estaciones reales (últimas 24 h):
// 1) NOAA Aviation Weather Center (METAR + TAF) -> viento, ráfagas, QNH, temp, visibilidad
// 2) INA / SIyAH (alerta.ina.gob.ar) -> Pilote Norden, Oyarvide, San Fernando, La Plata, Atalaya
// 3) SMN Argentina (best-effort) -> alertas meteorológicas vigentes
// ============================================================================

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json; charset=utf-8",
};

interface MetarStationDef {
  id: string;
  nombre: string;
  zona: string;
  lat: number;
  lon: number;
  esRioPlata: boolean;
}

interface InaStationDef {
  id: string;
  siteCode: number;
  nombre: string;
  zona: string;
  lat: number;
  lon: number;
  esRioPlata: boolean;
}

const METAR_STATIONS: MetarStationDef[] = [
  { id: "SABE", nombre: "Aeroparque (Costa Bs. As.)", zona: "RdP Interior", lat: -34.559, lon: -58.416, esRioPlata: true },
  { id: "SADF", nombre: "San Fernando (Delta / Norte)", zona: "RdP Interior", lat: -34.453, lon: -58.590, esRioPlata: true },
  { id: "SADL", nombre: "La Plata", zona: "RdP Medio", lat: -34.972, lon: -57.895, esRioPlata: true },
  { id: "SAEZ", nombre: "Ezeiza", zona: "AMBA", lat: -34.822, lon: -58.536, esRioPlata: true },
  { id: "SUCA", nombre: "Colonia del Sacramento", zona: "RdP Medio", lat: -34.456, lon: -57.771, esRioPlata: true },
  { id: "SUMU", nombre: "Montevideo (Carrasco)", zona: "RdP Exterior", lat: -34.838, lon: -56.031, esRioPlata: true },
  { id: "SULS", nombre: "Punta del Este", zona: "RdP Exterior", lat: -34.855, lon: -55.094, esRioPlata: true },
  { id: "SAZM", nombre: "Mar del Plata", zona: "Costa Atlántica", lat: -37.934, lon: -57.573, esRioPlata: false },
  { id: "SAZB", nombre: "Bahía Blanca", zona: "Costa Atlántica", lat: -38.725, lon: -62.169, esRioPlata: false },
  { id: "SAZS", nombre: "Bariloche (Nahuel Huapi)", zona: "Lagos Patagónicos", lat: -41.151, lon: -71.158, esRioPlata: false },
];

const INA_STATIONS: InaStationDef[] = [
  { id: "ina_1740", siteCode: 1740, nombre: "Pilote Norden (RdP)", zona: "RdP Interior", lat: -34.629, lon: -57.925, esRioPlata: true },
  { id: "ina_1706", siteCode: 1706, nombre: "Torre Oyarvide (RdP)", zona: "RdP Medio", lat: -35.100, lon: -57.130, esRioPlata: true },
  { id: "ina_52", siteCode: 52, nombre: "San Fernando (Mareógrafo INA)", zona: "RdP Interior", lat: -34.434, lon: -58.545, esRioPlata: true },
  { id: "ina_1708", siteCode: 1708, nombre: "La Plata (Mareógrafo INA)", zona: "RdP Medio", lat: -34.819, lon: -57.882, esRioPlata: true },
  { id: "ina_1739", siteCode: 1739, nombre: "Atalaya (RdP)", zona: "RdP Medio", lat: -35.017, lon: -57.533, esRioPlata: true },
];

const METAR_MAP = new Map(METAR_STATIONS.map((s) => [s.id, s]));

const CACHE_TTL_MS = 8 * 60 * 1000;
const cache = new Map<string, { ts: number; data: unknown }>();

function getCached(key: string): unknown | null {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.ts < CACHE_TTL_MS) return hit.data;
  return null;
}

function setCached(key: string, data: unknown) {
  cache.set(key, { ts: Date.now(), data });
}

async function fetchWithTimeout(url: string, ms = 7500, headers: Record<string, string> = {}): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": "HorizonteNautico/2.0 (https://lucasmascias.github.io/nautica)",
        Accept: "application/json, text/plain, */*",
        ...headers,
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function parseObsTimeMs(raw: Record<string, unknown>): number {
  if (typeof raw.obsTime === "number" && Number.isFinite(raw.obsTime)) {
    return raw.obsTime > 1e12 ? raw.obsTime : raw.obsTime * 1000;
  }
  const rep = raw.reportTime || raw.receiptTime;
  if (typeof rep === "string") {
    const parsed = Date.parse(rep.endsWith("Z") ? rep : `${rep}Z`);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
}

function normNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function fetchMetarAndTaf(ids: string[]) {
  const validIds = ids.filter((id) => METAR_MAP.has(id));
  if (!validIds.length) return { metar: [], taf: {} };

  const idList = validIds.join(",");
  const metarUrl = `https://aviationweather.gov/api/data/metar?ids=${encodeURIComponent(idList)}&hours=24&format=json`;
  const tafUrl = `https://aviationweather.gov/api/data/taf?ids=${encodeURIComponent(idList)}&format=json`;

  const [mRes, tRes] = await Promise.allSettled([
    fetchWithTimeout(metarUrl, 8000),
    fetchWithTimeout(tafUrl, 6000),
  ]);

  const tafById: Record<string, string> = {};
  if (tRes.status === "fulfilled" && tRes.value.ok) {
    try {
      const tj = await tRes.value.json();
      if (Array.isArray(tj)) {
        for (const item of tj) {
          const code = String(item?.icaoId || "").toUpperCase();
          if (code && item?.rawTAF) tafById[code] = String(item.rawTAF);
        }
      }
    } catch {
      // ignore TAF parse errors
    }
  }

  const byStation = new Map<string, Array<Record<string, unknown>>>();
  if (mRes.status === "fulfilled" && mRes.value.ok) {
    try {
      const mj = await mRes.value.json();
      if (Array.isArray(mj)) {
        for (const obs of mj) {
          const code = String(obs?.icaoId || "").toUpperCase();
          if (!METAR_MAP.has(code)) continue;
          const ms = parseObsTimeMs(obs);
          const kt = normNum(obs.wspd);
          const gusts = normNum(obs.wgst);
          const wdirRaw = obs.wdir;
          const dir = wdirRaw === "VRB" ? null : normNum(wdirRaw);
          const qnh = normNum(obs.altim);
          const temp = normNum(obs.temp);
          const dewp = normNum(obs.dewp);
          const visib = obs.visib !== undefined && obs.visib !== null ? String(obs.visib) : null;
          const wx = obs.wxString ? String(obs.wxString) : "";
          const rawOb = obs.rawOb ? String(obs.rawOb) : "";

          if (!byStation.has(code)) byStation.set(code, []);
          byStation.get(code)!.push({
            ms,
            iso: new Date(ms).toISOString(),
            kt: kt !== null ? Number(kt.toFixed(1)) : null,
            gusts: gusts !== null ? Number(gusts.toFixed(1)) : null,
            dir: dir !== null ? Math.round(dir) : null,
            vrb: wdirRaw === "VRB",
            pressure: qnh !== null ? Number(qnh.toFixed(1)) : null,
            temp: temp !== null ? Number(temp.toFixed(1)) : null,
            dewp: dewp !== null ? Number(dewp.toFixed(1)) : null,
            visib,
            wx,
            rawOb,
          });
        }
      }
    } catch {
      // ignore parse errors
    }
  }

  const estaciones = validIds.map((code) => {
    const meta = METAR_MAP.get(code)!;
    const rawHist = byStation.get(code) || [];
    // Orden ascendente y deduplicar por timestamp
    const seen = new Set<number>();
    const historial = rawHist
      .sort((a, b) => Number(a.ms) - Number(b.ms))
      .filter((item) => {
        const key = Math.round(Number(item.ms) / 60000);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    const actual = historial.length ? historial[historial.length - 1] : null;
    // Calcular tendencia barométrica ~3h
    let dp3h: number | null = null;
    if (actual && actual.pressure !== null && historial.length >= 2) {
      const targetMs = Number(actual.ms) - 3 * 3600000;
      let ref = historial[0];
      let bestDiff = Infinity;
      for (const h of historial) {
        if (h.pressure === null) continue;
        const d = Math.abs(Number(h.ms) - targetMs);
        if (d < bestDiff) {
          bestDiff = d;
          ref = h;
        }
      }
      if (ref && ref.pressure !== null && bestDiff <= 2.5 * 3600000 && Number(ref.ms) < Number(actual.ms)) {
        dp3h = Number((Number(actual.pressure) - Number(ref.pressure)).toFixed(1));
      }
    }
    return {
      ...meta,
      tipo: "metar",
      disponible: Boolean(actual),
      actual,
      dp3h,
      taf: tafById[code] || null,
      historial,
    };
  });

  return { metar: estaciones, taf: tafById };
}

function extractInaSeriesPoints(json: unknown): Array<{ ms: number; iso: string; valor: number }> {
  const out: Array<{ ms: number; iso: string; valor: number }> = [];
  const pushItem = (tRaw: unknown, vRaw: unknown) => {
    const val = normNum(vRaw);
    if (val === null) return;
    let ms = NaN;
    if (typeof tRaw === "string") {
      ms = Date.parse(tRaw);
    } else if (typeof tRaw === "number") {
      ms = tRaw > 1e12 ? tRaw : tRaw * 1000;
    }
    if (!Number.isFinite(ms)) return;
    out.push({ ms, iso: new Date(ms).toISOString(), valor: Number(val.toFixed(2)) });
  };

  const visit = (node: unknown) => {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const el of node) {
        if (Array.isArray(el) && el.length >= 2) {
          pushItem(el[0], el[1]);
        } else if (el && typeof el === "object") {
          const o = el as Record<string, unknown>;
          if ("timestart" in o && "valor" in o) {
            pushItem(o.timestart, o.valor);
          } else if ("fecha" in o && "valor" in o) {
            pushItem(o.fecha, o.valor);
          } else if ("observaciones" in o) {
            visit(o.observaciones);
          } else if ("data" in o) {
            visit(o.data);
          }
        }
      }
    } else if (typeof node === "object") {
      const o = node as Record<string, unknown>;
      if ("observaciones" in o) visit(o.observaciones);
      else if ("data" in o) visit(o.data);
      else if ("series" in o) visit(o.series);
      else if ("rows" in o) visit(o.rows);
    }
  };

  visit(json);
  const seen = new Set<number>();
  return out
    .sort((a, b) => a.ms - b.ms)
    .filter((p) => {
      const k = Math.round(p.ms / 300000); // dedup 5 min
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

async function fetchInaStation(st: InaStationDef) {
  const now = new Date();
  const start = new Date(now.getTime() - 26 * 3600000);
  const fmt = (d: Date) => d.toISOString().slice(0, 19);

  // Consultar altura hidrométrica (varId=2) y opcionalmente serie de marea meteorológica (varId=36)
  const urlAlt = `https://alerta.ina.gob.ar/pub/datos/series?siteCode=${st.siteCode}&varId=2&timeStart=${encodeURIComponent(fmt(start))}&timeEnd=${encodeURIComponent(fmt(now))}&format=json`;
  const urlAltAlt = `https://alerta.ina.gob.ar/a5/obs/puntual/series?estacion_id=${st.siteCode}&var_id=2&timestart=${encodeURIComponent(fmt(start))}&timeend=${encodeURIComponent(fmt(now))}`;

  let puntos: Array<{ ms: number; iso: string; valor: number }> = [];
  let fuente = "INA / SIyAH";

  for (const u of [urlAlt, urlAltAlt]) {
    try {
      const r = await fetchWithTimeout(u, 6500);
      if (r.ok) {
        const j = await r.json();
        const pts = extractInaSeriesPoints(j);
        if (pts.length) {
          puntos = pts;
          break;
        }
      }
    } catch {
      // try next URL
    }
  }

  // Filtrar últimas 24 h
  const cutoff = Date.now() - 25 * 3600000;
  const historial = puntos.filter((p) => p.ms >= cutoff);
  const actual = historial.length ? historial[historial.length - 1] : null;

  let tendenciaM: string | null = null;
  let delta1h: number | null = null;
  if (actual && historial.length >= 2) {
    const targetMs = actual.ms - 3600000;
    let ref = historial[0];
    let best = Infinity;
    for (const p of historial) {
      const d = Math.abs(p.ms - targetMs);
      if (d < best) {
        best = d;
        ref = p;
      }
    }
    if (ref && ref.ms < actual.ms) {
      delta1h = Number((actual.valor - ref.valor).toFixed(2));
      tendenciaM = delta1h > 0.03 ? "creciente" : delta1h < -0.03 ? "bajante" : "estoa";
    }
  }

  return {
    ...st,
    tipo: "ina",
    fuente,
    disponible: Boolean(actual),
    actual: actual ? { ms: actual.ms, iso: actual.iso, altura_m: actual.valor, delta1h, tendencia: tendenciaM } : null,
    historial: historial.map((p) => ({ ms: p.ms, iso: p.iso, altura_m: p.valor })),
  };
}

async function fetchSmnAlertsBestEffort() {
  try {
    const r = await fetchWithTimeout("https://ws.smn.gob.ar/alerts/type/AL", 4500);
    if (!r.ok) return [];
    const j = await r.json();
    if (!Array.isArray(j)) return [];
    return j.slice(0, 12).map((a: Record<string, unknown>) => ({
      titulo: String(a.title || "Alerta SMN"),
      estado: String(a.status || ""),
      descripcion: String(a.description || "").slice(0, 280),
      zonas: typeof a.zones === "object" && a.zones ? Object.values(a.zones as Record<string, string>).slice(0, 8) : [],
      fecha: String(a.date || ""),
      hora: String(a.hour || ""),
    }));
  } catch {
    return [];
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: CORS_HEADERS });
  }

  try {
    const url = new URL(req.url);
    const idsParam = (url.searchParams.get("metar") || "").trim();
    const includeIna = url.searchParams.get("ina") !== "0";
    const includeSmn = url.searchParams.get("smn") !== "0";
    const force = url.searchParams.get("force") === "1";

    const requestedMetar = idsParam
      ? idsParam.split(",").map((s) => s.trim().toUpperCase()).filter((id) => METAR_MAP.has(id))
      : METAR_STATIONS.map((s) => s.id);

    const cacheKey = `live:${requestedMetar.sort().join(",")}:ina=${includeIna ? 1 : 0}:smn=${includeSmn ? 1 : 0}`;
    if (!force) {
      const hit = getCached(cacheKey);
      if (hit) {
        return new Response(JSON.stringify({ ...(hit as Record<string, unknown>), cached: true }), {
          headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=300" },
        });
      }
    }

    const [metarRes, inaRes, smnRes] = await Promise.all([
      fetchMetarAndTaf(requestedMetar),
      includeIna ? Promise.allSettled(INA_STATIONS.map((s) => fetchInaStation(s))) : Promise.resolve([]),
      includeSmn ? fetchSmnAlertsBestEffort() : Promise.resolve([]),
    ]);

    const inaEstaciones = (inaRes as Array<PromiseSettledResult<unknown>>)
      .filter((r): r is PromiseFulfilledResult<unknown> => r.status === "fulfilled")
      .map((r) => r.value);

    const payload = {
      fetchedAt: Date.now(),
      cached: false,
      estacionesMetar: metarRes.metar,
      estacionesIna: inaEstaciones,
      alertasSmn: smnRes,
    };

    setCached(cacheKey, payload);

    return new Response(JSON.stringify(payload), {
      headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=300" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Error interno en meteo-live" }),
      { status: 500, headers: CORS_HEADERS },
    );
  }
});
