(() => {
  "use strict";

  // ============================================================================
  // Horizonte Náutico — Motor Cartográfico Náutico Estilo SHN H-118 / S-52
  // 1) Grilla batimétrica calibrada + canales dragados + bancos + refulados
  // 2) Tile Layer Canvas sobre Esri Light Gray (costas/escolleras pixel-perfect)
  // 3) Símbolos INT-1 / IALA-B y Rosa de los Vientos SHN
  // 4) Generador de capturas de carta alta resolución (PNG) para Derrotero PDF
  // ============================================================================

  const DEG2RAD = Math.PI / 180;
  const GRID_BOUNDS = {
    latMin: -35.30,
    latMax: -34.05,
    lonMin: -58.80,
    lonMax: -55.85,
    cols: 200,
    rows: 130
  };

  let bathyGrid = null; // Float32Array(rows * cols)
  let bathyRegionId = null;
  let islasCostaBB = [];
  let islaMaskCanvas = null;
  let islaMaskCtx = null;

  function puntoEnPoligono(lat, lon, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const yi = poly[i][0];
      const xi = poly[i][1];
      const yj = poly[j][0];
      const xj = poly[j][1];
      const inter = ((yi > lat) !== (yj > lat)) &&
        (lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi);
      if (inter) inside = !inside;
    }
    return inside;
  }

  function distSegMN(lat, lon, lat1, lon1, lat2, lon2) {
    const cosL = Math.cos(((lat1 + lat2) / 2) * DEG2RAD);
    const px = lon * cosL;
    const py = lat;
    const ax = lon1 * cosL;
    const ay = lat1;
    const bx = lon2 * cosL;
    const by = lat2;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 1e-12) {
      t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    }
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy)) * 60;
  }

  // Construye una grilla batimétrica continua en ~20ms para renderizar tiles a 60fps
  function construirGrillaBatimetrica(region) {
    if (!region) return null;
    if (bathyGrid && bathyRegionId === (region.id + "_" + (region.version || ""))) {
      return bathyGrid;
    }

    const { latMin, latMax, lonMin, lonMax, cols, rows } = GRID_BOUNDS;
    const grid = new Float32Array(rows * cols);
    const sondas = region.sondas || [];
    const bancos = region.bancos_peligros || [];
    const refulados = region.refulados || [];
    const canales = region.canales || [];

    // Pre-calcular bounding boxes de bancos y refulados para acelerar
    const prepararPolis = (lista) =>
      lista.map((item) => {
        let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
        (item.poligono || []).forEach(([la, lo]) => {
          if (la < minLat) minLat = la;
          if (la > maxLat) maxLat = la;
          if (lo < minLon) minLon = lo;
          if (lo > maxLon) maxLon = lo;
        });
        return { item, minLat, maxLat, minLon, maxLon };
      });

    const bancosBB = prepararPolis(bancos);
    const refBB = prepararPolis(refulados);
    islasCostaBB = prepararPolis(region.islas_costa || []);

    for (let r = 0; r < rows; r++) {
      const lat = latMin + (r / (rows - 1)) * (latMax - latMin);
      const cosLat = Math.cos(lat * DEG2RAD);

      for (let c = 0; c < cols; c++) {
        const lon = lonMin + (c / (cols - 1)) * (lonMax - lonMin);

        // 1. IDW de sondas SHN calibradas (potencia 2.8 para transiciones suaves pero locales)
        let sumW = 0;
        let sumV = 0;
        for (let i = 0; i < sondas.length; i++) {
          const s = sondas[i];
          const dLat = (lat - s.lat) * 60;
          const dLon = (lon - s.lon) * 60 * cosLat;
          const d2 = dLat * dLat + dLon * dLon;
          if (d2 < 0.01) {
            sumW = 1;
            sumV = s.m;
            break;
          }
          // Solo ponderar sondas razonablemente cercanas o de apoyo
          if (d2 > 625) continue; // > 25 MN
          const w = 1 / Math.pow(d2 + 0.08, 1.45);
          sumW += w;
          sumV += w * s.m;
        }
        let depth = sumW > 0 ? sumV / sumW : 3.8;

        // 2. Influencia de bancos y bajos fondos
        for (let i = 0; i < bancosBB.length; i++) {
          const bb = bancosBB[i];
          if (lat >= bb.minLat && lat <= bb.maxLat && lon >= bb.minLon && lon <= bb.maxLon) {
            if (puntoEnPoligono(lat, lon, bb.item.poligono)) {
              depth = Math.min(depth, bb.item.sonda_prs_m);
            }
          }
        }

        // 3. Influencia de refulados de canales (zonas muy someras < 0.9m)
        for (let i = 0; i < refBB.length; i++) {
          const bb = refBB[i];
          if (lat >= bb.minLat && lat <= bb.maxLat && lon >= bb.minLon && lon <= bb.maxLon) {
            if (puntoEnPoligono(lat, lon, bb.item.poligono)) {
              depth = Math.min(depth, bb.item.sonda_prs_m);
            }
          }
        }

        // 4. Canales dragados y pasos (prevalecen sobre el fondo lateral)
        for (let i = 0; i < canales.length; i++) {
          const ch = canales[i];
          const traza = ch.traza || [];
          const ancho = Math.max(0.16, ch.ancho_mn || 0.22);
          for (let k = 0; k < traza.length - 1; k++) {
            const d = distSegMN(lat, lon, traza[k][0], traza[k][1], traza[k + 1][0], traza[k + 1][1]);
            if (d <= ancho) {
              depth = Math.max(depth, ch.sonda_prs_m);
              break;
            }
          }
        }

        grid[r * cols + c] = depth;
      }
    }

    bathyGrid = grid;
    bathyRegionId = region.id + "_" + (region.version || "");
    return bathyGrid;
  }

  // Interpolación bilineal O(1) de profundidad en cualquier lat/lon
  function profundidadEn(lat, lon) {
    if (!bathyGrid) return 4.0;
    const { latMin, latMax, lonMin, lonMax, cols, rows } = GRID_BOUNDS;
    const fy = ((lat - latMin) / (latMax - latMin)) * (rows - 1);
    const fx = ((lon - lonMin) / (lonMax - lonMin)) * (cols - 1);
    if (fy < 0 || fy >= rows - 1 || fx < 0 || fx >= cols - 1) {
      // Fuera de la grilla (hacia el mar abierto -> más profundo)
      return lon > -56.0 || lat < -35.2 ? 12.0 : 2.5;
    }
    const y0 = Math.floor(fy);
    const x0 = Math.floor(fx);
    const ty = fy - y0;
    const tx = fx - x0;
    const idx = y0 * cols + x0;
    const v00 = bathyGrid[idx];
    const v10 = bathyGrid[idx + 1];
    const v01 = bathyGrid[idx + cols];
    const v11 = bathyGrid[idx + cols + 1];
    const top = v00 + (v10 - v00) * tx;
    const bot = v01 + (v11 - v01) * tx;
    return top + (bot - top) * ty;
  }

  // Banda batimétrica SHN (0..5)
  // 0: < 0.5m (vela/desplayado verde), 1: 0.5-1.8m (azul fuerte), 2: 1.8-3.0m (azul medio),
  // 3: 3.0-5.0m (celeste claro), 4: 5.0-10.0m (casi blanco), 5: >= 10m (blanco puro)
  function bandaProfundidad(d) {
    if (d < 0.6) return 0;
    if (d < 1.8) return 1;
    if (d < 3.0) return 2;
    if (d < 5.0) return 3;
    if (d < 10.0) return 4;
    return 5;
  }

  // Paletas auténticas SHN H-118 (Día) y ECDIS S-52 (Noche)
  const PALETA_DIA = {
    bandas: [
      [182, 214, 156], // < 0.6 m: verde desplayado / vela SHN
      [135, 196, 232], // 0.6 - 1.8 m: azul somero (1 braza / < 2m)
      [180, 220, 244], // 1.8 - 3.0 m: azul medio SHN
      [218, 239, 250], // 3.0 - 5.0 m: celeste claro SHN
      [242, 249, 253], // 5.0 - 10.0 m: aguas navegables
      [255, 255, 255]  // >= 10.0 m: aguas profundas / canales 34'
    ],
    contorno: [44, 118, 174],
    contornoVela: [82, 134, 68],
    tierraBase: [236, 226, 192], // beige/pergamino SHN H-118
    tierraUrbana: [223, 210, 172],
    costaBorde: [108, 92, 62],
    aguaPlana: [218, 238, 249]
  };

  const PALETA_NOCHE = {
    bandas: [
      [26, 52, 36],   // < 0.6 m
      [18, 46, 78],   // 0.6 - 1.8 m
      [13, 33, 58],   // 1.8 - 3.0 m
      [9, 23, 42],    // 3.0 - 5.0 m
      [6, 15, 29],    // 5.0 - 10.0 m
      [3, 9, 18]      // >= 10.0 m
    ],
    contorno: [46, 108, 162],
    contornoVela: [64, 124, 82],
    tierraBase: [34, 30, 22],
    tierraUrbana: [44, 39, 29],
    costaBorde: [102, 88, 60],
    aguaPlana: [9, 22, 40]
  };

  function tileXYToLatLon(x, y, z) {
    const n = Math.pow(2, z);
    const lon = (x / n) * 360 - 180;
    const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n)));
    const lat = (latRad * 180) / Math.PI;
    return { lat, lon };
  }

  // ---- Tile Layer Canvas SHN H-118 (con caché LRU en memoria para paneo/zoom a 60 fps) ----
  const SHN_TILE_CACHE = new Map();
  const SHN_TILE_CACHE_MAX = 180;

  function guardarTileEnCache(key, srcCanvas) {
    if (SHN_TILE_CACHE.size >= SHN_TILE_CACHE_MAX) {
      const oldestKey = SHN_TILE_CACHE.keys().next().value;
      if (oldestKey !== undefined) SHN_TILE_CACHE.delete(oldestKey);
    }
    const copy = document.createElement("canvas");
    copy.width = srcCanvas.width;
    copy.height = srcCanvas.height;
    copy.getContext("2d").drawImage(srcCanvas, 0, 0);
    SHN_TILE_CACHE.set(key, copy);
  }

  function crearCapaCartaSHN(region, getEstadoFn) {
    construirGrillaBatimetrica(region);

    const SHNGridLayer = window.L.GridLayer.extend({
      createTile: function (coords, done) {
        const tile = document.createElement("canvas");
        const size = this.getTileSize();
        tile.width = size.x;
        tile.height = size.y;
        const ctx = tile.getContext("2d", { willReadFrequently: true });

        const st = typeof getEstadoFn === "function" ? getEstadoFn() : { modoNoche: false, batimetria: true };
        const cacheKey = `${coords.z}_${coords.x}_${coords.y}_${st.modoNoche ? 1 : 0}_${st.batimetria ? 1 : 0}`;
        const cached = SHN_TILE_CACHE.get(cacheKey);
        if (cached) {
          // Refrescar LRU y pintar instantáneamente (<0.2 ms)
          SHN_TILE_CACHE.delete(cacheKey);
          SHN_TILE_CACHE.set(cacheKey, cached);
          ctx.drawImage(cached, 0, 0);
          window.setTimeout(() => done(null, tile), 0);
          return tile;
        }

        const pal = st.modoNoche ? PALETA_NOCHE : PALETA_DIA;

        // Cargar Esri World_Light_Gray_Base (CORS *, z <= 15) para máscara pixel-perfect de costas/islas/escolleras
        const nativeZ = Math.min(coords.z, 15);
        const scale = Math.pow(2, coords.z - nativeZ);
        const srcX = Math.floor(coords.x / scale);
        const srcY = Math.floor(coords.y / scale);
        const subX = (coords.x - srcX * scale) * (size.x / scale);
        const subY = (coords.y - srcY * scale) * (size.y / scale);
        const subW = size.x / scale;
        const subH = size.y / scale;

        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          try {
            ctx.drawImage(img, subX, subY, subW, subH, 0, 0, size.x, size.y);
            estilizarTileSHN(ctx, size.x, size.y, coords, pal, st, true);
            guardarTileEnCache(cacheKey, tile);
          } catch (_err) {
            estilizarTileSHN(ctx, size.x, size.y, coords, pal, st, false);
          }
          done(null, tile);
        };
        img.onerror = () => {
          estilizarTileSHN(ctx, size.x, size.y, coords, pal, st, false);
          done(null, tile);
        };
        img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/${nativeZ}/${srcY}/${srcX}`;

        return tile;
      }
    });

    return new SHNGridLayer({
      maxZoom: 17,
      minZoom: 7,
      keepBuffer: 5,
      updateWhenZooming: false,
      updateWhenIdle: false,
      attribution: "Carta estilo SHN H-118 · Batimetría Horizonte Náutico · Costas Esri"
    });
  }

  function estilizarTileSHN(ctx, w, h, coords, pal, st, tieneBaseEsri) {
    const imgData = tieneBaseEsri ? ctx.getImageData(0, 0, w, h) : ctx.createImageData(w, h);
    const data = imgData.data;

    // Pre-calcular latitud por fila y longitud por columna
    const lats = new Float64Array(h);
    const lons = new Float64Array(w);
    const n = Math.pow(2, coords.z);
    for (let x = 0; x < w; x++) {
      lons[x] = ((coords.x + (x + 0.5) / w) / n) * 360 - 180;
    }
    for (let y = 0; y < h; y++) {
      const ty = coords.y + (y + 0.5) / h;
      lats[y] = (Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / n))) * 180) / Math.PI;
    }

    // 1. Clasificar agua vs tierra (pixel-perfect desde Esri Light Gray Base)
    const waterMask = new Uint8Array(w * h);
    if (tieneBaseEsri) {
      for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        // En Esri World_Light_Gray_Base el agua es ~rgb(208,207,212) (b>r y lum<222)
        // La tierra es ~rgb(231..248, 231..248, 231..248)
        const esAgua = (b - r >= 2 && b >= g && r <= 221 && g <= 221);
        waterMask[p] = esAgua ? 1 : 0;
      }
    } else {
      waterMask.fill(1);
    }

    // 1b. Superponer islas reales de region.islas_costa (Esri Light Gray omite San Gabriel, Farallón, López, Hornos, Flores, etc.)
    if (islasCostaBB.length > 0) {
      const tileLatMin = lats[h - 1] - 0.002;
      const tileLatMax = lats[0] + 0.002;
      const tileLonMin = lons[0] - 0.002;
      const tileLonMax = lons[w - 1] + 0.002;
      const islasEnTile = [];
      for (let k = 0; k < islasCostaBB.length; k++) {
        const bb = islasCostaBB[k];
        if (bb.maxLat >= tileLatMin && bb.minLat <= tileLatMax && bb.maxLon >= tileLonMin && bb.minLon <= tileLonMax) {
          islasEnTile.push(bb);
        }
      }
      if (islasEnTile.length > 0) {
        if (!islaMaskCanvas || islaMaskCanvas.width !== w || islaMaskCanvas.height !== h) {
          islaMaskCanvas = document.createElement("canvas");
          islaMaskCanvas.width = w;
          islaMaskCanvas.height = h;
          islaMaskCtx = islaMaskCanvas.getContext("2d", { willReadFrequently: true });
        }
        islaMaskCtx.clearRect(0, 0, w, h);
        islaMaskCtx.fillStyle = "#ffffff";
        islaMaskCtx.strokeStyle = "#ffffff";
        islaMaskCtx.lineWidth = 1.0;
        for (let k = 0; k < islasEnTile.length; k++) {
          const poly = islasEnTile[k].item.poligono;
          if (!poly || poly.length < 3) continue;
          islaMaskCtx.beginPath();
          for (let j = 0; j < poly.length; j++) {
            const la = poly[j][0];
            const lo = poly[j][1];
            const px = (((lo + 180) / 360) * n - coords.x) * w;
            const rad = la * DEG2RAD;
            const ty = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
            const py = (ty - coords.y) * h;
            if (j === 0) islaMaskCtx.moveTo(px, py);
            else islaMaskCtx.lineTo(px, py);
          }
          islaMaskCtx.closePath();
          islaMaskCtx.fill();
          islaMaskCtx.stroke();
        }
        const mData = islaMaskCtx.getImageData(0, 0, w, h).data;
        for (let p = 0, i = 0; p < waterMask.length; p++, i += 4) {
          if (mData[i + 3] >= 96) {
            waterMask[p] = 0;
            data[i] = 242;
          }
        }
      }
    }

    // 2. Calcular banda batimétrica con submuestreo 2×2 (4× más rápido; costa sigue pixel-perfect 1×1)
    const bandas = new Int8Array(w * h);
    if (st.batimetria) {
      bandas.fill(-1);
      for (let y = 0; y < h; y += 2) {
        const lat = lats[y];
        const rowOff = y * w;
        const nextRowOff = y + 1 < h ? (y + 1) * w : -1;
        for (let x = 0; x < w; x += 2) {
          const p00 = rowOff + x;
          const p10 = x + 1 < w ? p00 + 1 : -1;
          const p01 = nextRowOff >= 0 ? nextRowOff + x : -1;
          const p11 = nextRowOff >= 0 && x + 1 < w ? nextRowOff + x + 1 : -1;
          if (
            !waterMask[p00] &&
            (p10 < 0 || !waterMask[p10]) &&
            (p01 < 0 || !waterMask[p01]) &&
            (p11 < 0 || !waterMask[p11])
          ) {
            continue;
          }
          const bVal = bandaProfundidad(profundidadEn(lat, lons[x]));
          if (waterMask[p00]) bandas[p00] = bVal;
          if (p10 >= 0 && waterMask[p10]) bandas[p10] = bVal;
          if (p01 >= 0 && waterMask[p01]) bandas[p01] = bVal;
          if (p11 >= 0 && waterMask[p11]) bandas[p11] = bVal;
        }
      }
    }

    // 3. Pintar todos los píxeles en paleta SHN H-118 (con contornos automáticos y línea de costa)
    for (let y = 0; y < h; y++) {
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        const p = rowOff + x;
        const i = p * 4;

        if (!waterMask[p]) {
          // Verificar si toca agua adyacente -> línea de costa nítida SHN
          const tocaAgua =
            (x > 0 && waterMask[p - 1]) ||
            (x < w - 1 && waterMask[p + 1]) ||
            (y > 0 && waterMask[p - w]) ||
            (y < h - 1 && waterMask[p + w]);

          if (tocaAgua) {
            data[i] = pal.costaBorde[0];
            data[i + 1] = pal.costaBorde[1];
            data[i + 2] = pal.costaBorde[2];
            data[i + 3] = 255;
          } else {
            // Sutil relieve urbano/muelles sobre pergamino náutico SHN
            const lumOrig = tieneBaseEsri ? data[i] : 240;
            const esSombra = lumOrig < 236;
            const base = esSombra ? pal.tierraUrbana : pal.tierraBase;
            data[i] = base[0];
            data[i + 1] = base[1];
            data[i + 2] = base[2];
            data[i + 3] = 255;
          }
          continue;
        }

        // Pixel de agua
        if (!st.batimetria) {
          data[i] = pal.aguaPlana[0];
          data[i + 1] = pal.aguaPlana[1];
          data[i + 2] = pal.aguaPlana[2];
          data[i + 3] = 255;
          continue;
        }

        const b = bandas[p];
        // Detectar cruce de isóbata (veril) respecto a pixel derecho o inferior
        let esContorno = false;
        let esContornoVela = false;
        if (x < w - 1 && waterMask[p + 1] && bandas[p + 1] !== b) {
          esContorno = true;
          if (b === 0 || bandas[p + 1] === 0) esContornoVela = true;
        } else if (y < h - 1 && waterMask[p + w] && bandas[p + w] !== b) {
          esContorno = true;
          if (b === 0 || bandas[p + w] === 0) esContornoVela = true;
        }

        if (esContorno) {
          const col = esContornoVela ? pal.contornoVela : pal.contorno;
          data[i] = col[0];
          data[i + 1] = col[1];
          data[i + 2] = col[2];
          data[i + 3] = 255;
        } else {
          const col = pal.bandas[b] || pal.aguaPlana;
          // Punteado fino SHN en bancos que velan (< 0.6 m)
          const puntito = b === 0 && ((x % 6 === 0 && y % 6 === 0) || (x % 6 === 3 && y % 6 === 3));
          data[i] = puntito ? Math.max(0, col[0] - 28) : col[0];
          data[i + 1] = puntito ? Math.max(0, col[1] - 22) : col[1];
          data[i + 2] = puntito ? Math.max(0, col[2] - 26) : col[2];
          data[i + 3] = 255;
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
  }

  // ---- Formato de Sonda SHN (entero + decímetro subíndice, ej: 2₄, 1₂, 0₆) ----
  function formatoSondaSHN(metros) {
    const val = Number(metros);
    if (!Number.isFinite(val)) return "";
    const abs = Math.abs(val);
    if (abs >= 10) {
      return `<span class="sonda-int">${Math.round(abs)}</span>`;
    }
    const ent = Math.floor(abs + 1e-6);
    const dec = Math.round((abs - ent) * 10);
    if (dec === 10) {
      return `<span class="sonda-int">${ent + 1}</span>`;
    }
    const esVela = val <= 0.45;
    return `<span class="sonda-int${esVela ? " is-drying" : ""}">${ent}<sub>${dec}</sub></span>`;
  }

  // ---- Rosa de los Vientos Náutica SHN (SVG magenta clásico con norte verdadero y magnético) ----
  function crearHtmlRosaVientos(dmDeg, anio, etiqueta) {
    const dmAbs = Math.abs(dmDeg).toFixed(1);
    const hemi = dmDeg < 0 ? "W" : "E";
    const ticksExt = [];
    for (let a = 0; a < 360; a += 10) {
      const largo = a % 30 === 0 ? 7 : 4;
      const w = a % 90 === 0 ? 1.3 : 0.7;
      ticksExt.push(`<line x1="60" y1="6" x2="60" y2="${6 + largo}" stroke="#9b2c7c" stroke-width="${w}" transform="rotate(${a} 60 60)"/>`);
    }
    const ticksMag = [];
    for (let a = 0; a < 360; a += 30) {
      ticksMag.push(`<line x1="60" y1="22" x2="60" y2="27" stroke="#9b2c7c" stroke-width="0.7" transform="rotate(${a} 60 60)"/>`);
    }
    const etiquetaSegura = String(etiqueta || "Rosa de los Vientos SHN")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
    return `
      <div class="shn-compass-rose" title="${etiquetaSegura}">
        <svg viewBox="0 0 120 120" width="114" height="114">
          <circle cx="60" cy="60" r="54" fill="none" stroke="#9b2c7c" stroke-width="1" opacity="0.78"/>
          <circle cx="60" cy="60" r="38" fill="none" stroke="#9b2c7c" stroke-width="0.8" stroke-dasharray="2 2" opacity="0.72"/>
          ${ticksExt.join("")}
          <!-- Norte Verdadero (estrella) -->
          <polygon points="60,1 62.5,8 60,6.5 57.5,8" fill="#9b2c7c"/>
          <line x1="60" y1="13" x2="60" y2="107" stroke="#9b2c7c" stroke-width="0.6" opacity="0.5"/>
          <line x1="13" y1="60" x2="107" y2="60" stroke="#9b2c7c" stroke-width="0.6" opacity="0.5"/>
          <text x="60" y="19" text-anchor="middle" font-size="6.5" font-weight="700" fill="#9b2c7c">000</text>
          <text x="101" y="62.5" text-anchor="middle" font-size="6" fill="#9b2c7c">090</text>
          <text x="60" y="106" text-anchor="middle" font-size="6" fill="#9b2c7c">180</text>
          <text x="19" y="62.5" text-anchor="middle" font-size="6" fill="#9b2c7c">270</text>
          <!-- Rosa Magnética rotada por Dm -->
          <g transform="rotate(${dmDeg.toFixed(1)} 60 60)">
            ${ticksMag.join("")}
            <line x1="60" y1="22" x2="60" y2="96" stroke="#9b2c7c" stroke-width="0.9" opacity="0.85"/>
            <polygon points="60,20 62.5,27 60,25.5" fill="#9b2c7c"/>
          </g>
          <text x="60" y="57" text-anchor="middle" font-size="6.2" font-weight="700" fill="#86198f">Var ${dmAbs}°${hemi}</text>
          <text x="60" y="65" text-anchor="middle" font-size="5.4" fill="#86198f">(${anio}) 8'W</text>
        </svg>
      </div>`;
  }

  // ---- Símbolos Oficiales SHN H-5000 / INT-1 con colores IALA-B respectivos ----
  function crearHtmlSenalINT1(sn, claseAnim) {
    const tipo = String(sn.tipo || "").toLowerCase();
    const cat = String(sn.categoria || "").toLowerCase();
    const color = String(sn.color || "").toLowerCase();
    const nombre = String(sn.nombre || "").toLowerCase();
    const ciega = Boolean(sn.ciega);
    const luzColor = sn.luz?.color || "W";
    // Gota de destello estilo SHN H-5000 (magenta clásico para blanca, o su color respectivo R/G/Y)
    const flareCol = { R: "#ef4444", G: "#16a34a", Y: "#eab308", W: "#db2777" }[luzColor] || "#db2777";

    const haloHtml = ciega
      ? ""
      : `<span class="seamark-light-halo ${claseAnim.halo} ${claseAnim.anim}" style="--dur:${claseAnim.dur}s"></span>`;

    // Gota de luz H-5000 inclinada hacia arriba-izquierda (como en la tabla oficial SHN)
    const flareUpperLeft = (cx, cy) =>
      ciega
        ? ""
        : `<path d="M ${cx} ${cy} L ${cx - 7.5} ${cy - 8.5} A 2.1 2.1 0 1 1 ${cx - 4.3} ${cy - 10.6} Z" fill="${flareCol}" opacity="0.92"/>`;

    // 1. PECIOS / OBSTRUCCIONES / ROCAS (Símbolos H-5000 exactos de la lámina oficial)
    if (sn.capa === "pecios") {
      if (tipo === "obstruction" || tipo === "pile") {
        // OBSTRUCCIÓN H-5000: círculo punteado con tinte celeste sutil
        return `<div class="shn-sym shn-sym-wreck ${ciega ? "is-blind" : "is-lit"}">
          <svg viewBox="0 0 24 24" width="21" height="21">
            <circle cx="12" cy="12" r="7" fill="rgba(147, 197, 253, 0.35)" stroke="#0f172a" stroke-width="1.35" stroke-dasharray="2.1 1.6"/>
            <text x="12" y="14.2" text-anchor="middle" font-size="5.6" font-weight="800" fill="#0f172a">Ob</text>
          </svg>${haloHtml}</div>`;
      }
      if (tipo === "rock") {
        // ROCA / PELIGRO H-5000: cruz con 4 puntos dentro de contorno punteado
        return `<div class="shn-sym shn-sym-wreck ${ciega ? "is-blind" : "is-lit"}">
          <svg viewBox="0 0 24 24" width="21" height="21">
            <circle cx="12" cy="12" r="7.5" fill="rgba(147, 197, 253, 0.35)" stroke="#0f172a" stroke-width="1.1" stroke-dasharray="1.8 1.5"/>
            <line x1="12" y1="7.5" x2="12" y2="16.5" stroke="#0f172a" stroke-width="1.6"/>
            <line x1="7.5" y1="12" x2="16.5" y2="12" stroke="#0f172a" stroke-width="1.6"/>
            <circle cx="9.2" cy="9.2" r="0.95" fill="#0f172a"/>
            <circle cx="14.8" cy="9.2" r="0.95" fill="#0f172a"/>
            <circle cx="9.2" cy="14.8" r="0.95" fill="#0f172a"/>
            <circle cx="14.8" cy="14.8" r="0.95" fill="#0f172a"/>
          </svg>${haloHtml}</div>`;
      }
      // CASCO A PIQUE visible/conocido vs PALOS sumergidos (óvalo punteado con 3 travesaños)
      const esCascoVisible = /lambar|norma mabel|viena|intramar|traverso|tung|helios|ventarr/i.test(nombre);
      if (esCascoVisible) {
        // CASCO A PIQUE H-5000 (silueta de casco inclinado con palo sobre línea de agua)
        return `<div class="shn-sym shn-sym-wreck ${ciega ? "is-blind" : "is-lit"}">
          <svg viewBox="0 0 26 20" width="23" height="18">
            <line x1="3" y1="15" x2="23" y2="15" stroke="#0f172a" stroke-width="1.4"/>
            <path d="M 6 15 L 4 7 C 9 10 15 11.5 22 15 Z" fill="#1e293b" stroke="#0f172a" stroke-width="0.9"/>
            <line x1="11.5" y1="12" x2="15.5" y2="5.5" stroke="#0f172a" stroke-width="1.5" stroke-linecap="round"/>
            <circle cx="12" cy="15" r="1.5" fill="#fff" stroke="#0f172a" stroke-width="1.1"/>
          </svg>${haloHtml}</div>`;
      }
      // PALOS H-5000 (pecio peligroso sumergido: óvalo punteado + línea con 3 travesaños)
      return `<div class="shn-sym shn-sym-wreck ${ciega ? "is-blind" : "is-lit"}">
        <svg viewBox="0 0 26 18" width="23" height="16">
          <ellipse cx="13" cy="9" rx="10.5" ry="6.2" fill="rgba(147, 197, 253, 0.32)" stroke="#0f172a" stroke-width="1.1" stroke-dasharray="2.1 1.4"/>
          <line x1="4.8" y1="9" x2="21.2" y2="9" stroke="#0f172a" stroke-width="1.5"/>
          <line x1="9" y1="5.8" x2="9" y2="12.2" stroke="#0f172a" stroke-width="1.35"/>
          <line x1="13" y1="4.8" x2="13" y2="13.2" stroke="#0f172a" stroke-width="1.45"/>
          <line x1="17" y1="5.8" x2="17" y2="12.2" stroke="#0f172a" stroke-width="1.35"/>
        </svg>${haloHtml}</div>`;
    }

    // 2. FAROS, BALIZAS LUMINOSAS Y TORRES (H-5000 exactos de la lámina oficial)
    if (sn.capa === "faros") {
      if (tipo === "landmark") {
        // TORRE / CHIMENEA H-5000 (círculo con punto central)
        return `<div class="shn-sym shn-sym-faro is-blind">
          <svg viewBox="0 0 24 24" width="20" height="20">
            <circle cx="12" cy="12" r="5.5" fill="#fff" stroke="#0f172a" stroke-width="1.5"/>
            <circle cx="12" cy="12" r="1.6" fill="#0f172a"/>
          </svg></div>`;
      }
      if (tipo === "light_minor") {
        // BALIZA LUMINOSA H-5000: círculo con punto central + gota de luz arriba-izquierda
        return `<div class="shn-sym shn-sym-faro ${ciega ? "is-blind" : "is-lit"}">
          <svg viewBox="0 0 26 26" width="22" height="22">
            ${flareUpperLeft(14, 15)}
            <circle cx="14" cy="15" r="4.6" fill="#fff" stroke="#0f172a" stroke-width="1.5"/>
            <circle cx="14" cy="15" r="1.5" fill="#0f172a"/>
          </svg>${haloHtml}</div>`;
      }
      // FARO PRINCIPAL H-5000: estrella negra de 5 puntas con centro blanco + gota de luz
      return `<div class="shn-sym shn-sym-faro is-lit">
        <svg viewBox="0 0 28 28" width="25" height="25">
          ${flareUpperLeft(15, 16)}
          <polygon points="15,8.5 16.9,13.6 22.3,13.6 17.9,16.8 19.5,22 15,18.9 10.5,22 12.1,16.8 7.7,13.6 13.1,13.6" fill="#0f172a" stroke="#fff" stroke-width="0.9"/>
          <circle cx="15" cy="16" r="1.9" fill="#ffffff"/>
        </svg>${haloHtml}</div>`;
    }

    // 3. BALIZAS FIJAS / ESPEQUES (beacon_*) — Símbolo H-5000 de mástil vertical sobre estrella/base
    const esBalizaFija = tipo.startsWith("beacon");
    if (esBalizaFija) {
      let topSvg = "";
      let mastCol = "#0f172a";
      if (tipo.includes("lateral")) {
        if (color.includes("red") && color.includes("green")) {
          const prefPort = cat === "preferred_channel_port" || color.startsWith("red");
          mastCol = prefPort ? "#dc2626" : "#16a34a";
          topSvg = prefPort
            ? `<polygon points="14,4.5 17.8,10.5 10.2,10.5" fill="#dc2626" stroke="#0f172a" stroke-width="0.9"/><rect x="11.5" y="7.8" width="5" height="1.6" fill="#16a34a"/>`
            : `<rect x="10.6" y="5" width="6.8" height="5.5" fill="#16a34a" stroke="#0f172a" stroke-width="0.9"/><rect x="10.8" y="7" width="6.4" height="1.7" fill="#dc2626"/>`;
        } else if (color.includes("red")) {
          mastCol = "#dc2626";
          topSvg = `<polygon points="14,4.5 17.8,10.5 10.2,10.5" fill="#dc2626" stroke="#0f172a" stroke-width="0.9"/>`;
        } else {
          mastCol = "#16a34a";
          topSvg = `<rect x="10.6" y="5" width="6.8" height="5.5" fill="#16a34a" stroke="#0f172a" stroke-width="0.9"/>`;
        }
      } else if (tipo.includes("isolated_danger")) {
        topSvg = `<circle cx="14" cy="5.5" r="2.1" fill="#0f172a"/><circle cx="14" cy="9.8" r="2.1" fill="#dc2626" stroke="#0f172a" stroke-width="0.7"/>`;
      } else if (tipo.includes("safe_water")) {
        mastCol = "#dc2626";
        topSvg = `<circle cx="14" cy="7.5" r="3" fill="#dc2626" stroke="#fff" stroke-width="0.8"/>`;
      } else if (tipo.includes("cardinal")) {
        if (cat === "south") {
          topSvg = `<polygon points="11.2,3.5 16.8,3.5 14,7.1" fill="#0f172a"/><polygon points="11.2,7.6 16.8,7.6 14,11.2" fill="#facc15" stroke="#0f172a" stroke-width="0.7"/>`;
        } else if (cat === "east") {
          topSvg = `<polygon points="14,3.2 16.8,6.8 11.2,6.8" fill="#0f172a"/><polygon points="11.2,7.5 16.8,7.5 14,11.1" fill="#facc15" stroke="#0f172a" stroke-width="0.7"/>`;
        } else if (cat === "west") {
          topSvg = `<polygon points="11.2,3.4 16.8,3.4 14,6.9" fill="#0f172a"/><polygon points="14,7.4 16.8,11 11.2,11" fill="#facc15" stroke="#0f172a" stroke-width="0.7"/>`;
        } else {
          topSvg = `<polygon points="14,3.5 16.8,7.2 11.2,7.2" fill="#0f172a"/><polygon points="14,7.8 16.8,11.2 11.2,11.2" fill="#facc15" stroke="#0f172a" stroke-width="0.8"/>`;
        }
      } else {
        mastCol = "#ca8a04";
        topSvg = `<line x1="11.2" y1="5.2" x2="16.8" y2="10.8" stroke="#eab308" stroke-width="2.1"/><line x1="16.8" y1="5.2" x2="11.2" y2="10.8" stroke="#eab308" stroke-width="2.1"/>`;
      }

      return `<div class="shn-sym shn-sym-buoy ${ciega ? "is-blind" : "is-lit"}">
        <svg viewBox="0 0 26 24" width="22" height="20">
          ${flareUpperLeft(14, 18)}
          <line x1="9" y1="18.5" x2="19" y2="18.5" stroke="#0f172a" stroke-width="1.3"/>
          <line x1="14" y1="10" x2="14" y2="18.5" stroke="${mastCol}" stroke-width="2.2"/>
          ${topSvg}
          <circle cx="14" cy="18.5" r="1.9" fill="#fff" stroke="#0f172a" stroke-width="1.2"/>
        </svg>${haloHtml}</div>`;
    }

    // 4. BOYAS FLOTANTES H-5000 / INT-1 (inclinadas sobre línea de flotación con círculo de posición + colores IALA-B)
    let bodySvg = "";
    let topmarkSvg = "";

    if (tipo.includes("isolated_danger")) {
      // Peligro Aislado: castillete Negro-Rojo-Negro + 2 esferas negras arriba
      bodySvg = `
        <g transform="rotate(15 13 18)">
          <polygon points="10.3,18 11.5,9.5 14.5,9.5 15.7,18" fill="#111827" stroke="#0f172a" stroke-width="0.9"/>
          <rect x="10.9" y="12.6" width="4.2" height="2.6" fill="#dc2626"/>
          <circle cx="13" cy="6.8" r="1.7" fill="#0f172a" stroke="#fff" stroke-width="0.5"/>
          <circle cx="13" cy="3.5" r="1.7" fill="#0f172a" stroke="#fff" stroke-width="0.5"/>
        </g>`;
    } else if (tipo.includes("safe_water")) {
      // Aguas Seguras: boya esférica franjas verticales rojas y blancas + esfera roja arriba
      bodySvg = `
        <g transform="rotate(10 13 18)">
          <path d="M 8.5 18 A 4.8 4.8 0 0 1 17.5 18 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1"/>
          <path d="M 11.3 18 L 11.3 13.4 A 4.8 4.8 0 0 1 14.7 13.4 L 14.7 18 Z" fill="#dc2626"/>
          <line x1="13" y1="13" x2="13" y2="9.2" stroke="#0f172a" stroke-width="1.1"/>
          <circle cx="13" cy="8.1" r="1.9" fill="#dc2626" stroke="#0f172a" stroke-width="0.7"/>
        </g>`;
    } else if (tipo.includes("cardinal")) {
      // Cardinales N/S/E/W: cuerpo amarillo/negro + doble cono exacto según cuadrante
      let bandTop = "#111827", bandMid = "#facc15", bandBot = "#facc15";
      let cones = `<polygon points="13,3 15.2,6.2 10.8,6.2" fill="#0f172a"/><polygon points="13,6.6 15.2,9.4 10.8,9.4" fill="#0f172a"/>`;
      if (cat === "south") {
        bandTop = "#facc15"; bandMid = "#facc15"; bandBot = "#111827";
        cones = `<polygon points="10.8,3.2 15.2,3.2 13,6.2" fill="#0f172a"/><polygon points="10.8,6.6 15.2,6.6 13,9.5" fill="#0f172a"/>`;
      } else if (cat === "east") {
        bandTop = "#111827"; bandMid = "#facc15"; bandBot = "#111827";
        cones = `<polygon points="13,3 15.2,6 10.8,6" fill="#0f172a"/><polygon points="10.8,6.4 15.2,6.4 13,9.5" fill="#0f172a"/>`;
      } else if (cat === "west") {
        bandTop = "#facc15"; bandMid = "#111827"; bandBot = "#facc15";
        cones = `<polygon points="10.8,3.2 15.2,3.2 13,6.2" fill="#0f172a"/><polygon points="13,6.4 15.2,9.5 10.8,9.5" fill="#0f172a"/>`;
      }
      bodySvg = `
        <g transform="rotate(15 13 18)">
          <rect x="10.8" y="10.2" width="4.4" height="2.6" fill="${bandTop}" stroke="#0f172a" stroke-width="0.6"/>
          <rect x="10.6" y="12.8" width="4.8" height="2.6" fill="${bandMid}" stroke="#0f172a" stroke-width="0.6"/>
          <rect x="10.2" y="15.4" width="5.6" height="2.6" fill="${bandBot}" stroke="#0f172a" stroke-width="0.6"/>
          ${cones}
        </g>`;
    } else if (tipo.includes("special")) {
      // Especial Amarilla (Refulados, clubes CUBA/YCSI/CVB): boya inclinada amarilla + aspa X
      bodySvg = `
        <g transform="rotate(16 13 18)">
          <polygon points="9.6,18 11.2,10.5 14.8,10.5 16.4,18" fill="#facc15" stroke="#0f172a" stroke-width="0.95"/>
          <line x1="11" y1="5.6" x2="15" y2="9.4" stroke="#ca8a04" stroke-width="1.7"/>
          <line x1="15" y1="5.6" x2="11" y2="9.4" stroke="#ca8a04" stroke-width="1.7"/>
        </g>`;
    } else if (color.includes("red") && color.includes("green")) {
      // Bifurcación IALA-B: Rojo-Verde-Rojo (canal principal babor) o Verde-Rojo-Verde (canal principal estribor)
      const prefPort = cat === "preferred_channel_port" || color.startsWith("red");
      bodySvg = prefPort
        ? `<g transform="rotate(16 13 18)">
            <polygon points="8.6,18 13,8.5 17.4,18" fill="#dc2626" stroke="#0f172a" stroke-width="0.95"/>
            <rect x="10.1" y="13.2" width="5.8" height="2.4" fill="#16a34a"/>
          </g>`
        : `<g transform="rotate(16 13 18)">
            <rect x="9.3" y="9.8" width="7.4" height="8.2" rx="0.8" fill="#16a34a" stroke="#0f172a" stroke-width="0.95"/>
            <rect x="9.5" y="12.7" width="7" height="2.5" fill="#dc2626"/>
          </g>`;
    } else if (color.includes("red")) {
      // Lateral Estribor IALA-B: boya cónica roja inclinada (estilo H-5000)
      bodySvg = `
        <g transform="rotate(16 13 18)">
          <polygon points="8.6,18 13,8.5 17.4,18" fill="#dc2626" stroke="#0f172a" stroke-width="0.95"/>
        </g>`;
    } else if (color.includes("green")) {
      // Lateral Babor IALA-B: boya cilíndrica / castillete verde inclinada (estilo H-5000)
      bodySvg = `
        <g transform="rotate(16 13 18)">
          <rect x="9.3" y="9.8" width="7.4" height="8.2" rx="0.8" fill="#16a34a" stroke="#0f172a" stroke-width="0.95"/>
        </g>`;
    } else {
      bodySvg = `
        <g transform="rotate(16 13 18)">
          <polygon points="9.5,18 13,9.5 16.5,18" fill="#eab308" stroke="#0f172a" stroke-width="0.95"/>
        </g>`;
    }

    return `<div class="shn-sym shn-sym-buoy ${ciega ? "is-blind" : "is-lit"}">
      <svg viewBox="0 0 26 23" width="22" height="20">
        ${flareUpperLeft(13, 18)}
        ${bodySvg}
        ${topmarkSvg}
        <!-- Línea de agua + círculo de posición exacta H-5000 -->
        <line x1="7.5" y1="18" x2="18.5" y2="18" stroke="#0f172a" stroke-width="1.25"/>
        <circle cx="13" cy="18" r="1.9" fill="#ffffff" stroke="#0f172a" stroke-width="1.15"/>
      </svg>${haloHtml}</div>`;
  }

  // ---- Generador de Capturas de Carta Alta Resolución (PNG) para el Derrotero PDF ----
  // 100% offscreen Canvas (sin CORS), dibuja estilo SHN H-118 + bancos + refulados + canales +
  // boyas cercanas + ruta completa + borde resaltado + viento/corriente + rosa + barra de escala.
  function renderSnapshotDataUrl({
    region,
    senales,
    waypoints,
    piernas,
    piernaActivaIdx = -1, // -1 = vista general completa; >= 0 = zoom centrado en ese borde
    regataInfo = null,
    width = 760,
    height = 350,
    scale = 2.5
  }) {
    if (!region || !waypoints || waypoints.length < 2) return "";
    construirGrillaBatimetrica(region);

    const E = window.HorizonteEstima;
    const dpr = Math.max(1, Math.min(3, Number(scale) || 2.5));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    // 1. Determinar encuadre (bounding box)
    let latMin = Infinity, latMax = -Infinity, lonMin = Infinity, lonMax = -Infinity;
    const incluir = (la, lo) => {
      if (la < latMin) latMin = la;
      if (la > latMax) latMax = la;
      if (lo < lonMin) lonMin = lo;
      if (lo > lonMax) lonMax = lo;
    };

    const esVistaGeneral = piernaActivaIdx < 0 || !piernas || !piernas[piernaActivaIdx];
    if (esVistaGeneral) {
      waypoints.forEach((w) => incluir(w.lat, w.lon));
      if (regataInfo?.marcas) {
        regataInfo.marcas.forEach((m) => incluir(m.lat, m.lon));
      }
    } else {
      const p = piernas[piernaActivaIdx];
      incluir(p.desde.lat, p.desde.lon);
      incluir(p.hasta.lat, p.hasta.lon);
    }

    // Margen generoso y corrección de relación de aspecto Mercator local
    const midLat = (latMin + latMax) / 2;
    const cosMid = Math.cos(midLat * DEG2RAD);
    const padLat = Math.max(esVistaGeneral ? 0.06 : 0.035, (latMax - latMin) * (esVistaGeneral ? 0.25 : 0.45));
    const padLon = Math.max(esVistaGeneral ? 0.09 : 0.055, (lonMax - lonMin) * (esVistaGeneral ? 0.25 : 0.45));
    latMin -= padLat;
    latMax += padLat;
    lonMin -= padLon;
    lonMax += padLon;

    // Ajustar aspecto para no deformar ángulos náuticos
    const aspectCanvas = width / height;
    const spanY = latMax - latMin;
    const spanXProj = (lonMax - lonMin) * cosMid;
    if (spanXProj / spanY < aspectCanvas) {
      const targetSpanLon = (spanY * aspectCanvas) / cosMid;
      const extra = (targetSpanLon - (lonMax - lonMin)) / 2;
      lonMin -= extra;
      lonMax += extra;
    } else {
      const targetSpanLat = spanXProj / aspectCanvas;
      const extra = (targetSpanLat - spanY) / 2;
      latMin -= extra;
      latMax += extra;
    }

    const toXY = (lat, lon) => [
      ((lon - lonMin) / (lonMax - lonMin)) * width,
      ((latMax - lat) / (latMax - latMin)) * height
    ];

    // 2. Renderizar batimetría SHN H-118 pixel a pixel (step=1 nítido, escalado suave a Retina)
    const bathyCanvas = document.createElement("canvas");
    bathyCanvas.width = width;
    bathyCanvas.height = height;
    const bctx = bathyCanvas.getContext("2d");
    const imgData = bctx.createImageData(width, height);
    const data = imgData.data;
    const bandBuf = new Int8Array(width * height);

    for (let y = 0; y < height; y++) {
      const lat = latMax - (y / height) * (latMax - latMin);
      const rowOff = y * width;
      for (let x = 0; x < width; x++) {
        const lon = lonMin + (x / width) * (lonMax - lonMin);
        bandBuf[rowOff + x] = bandaProfundidad(profundidadEn(lat, lon));
      }
    }

    for (let y = 0; y < height; y++) {
      const rowOff = y * width;
      for (let x = 0; x < width; x++) {
        const idxB = rowOff + x;
        const b = bandBuf[idxB];
        const esContorno =
          (x < width - 1 && bandBuf[idxB + 1] !== b) ||
          (y < height - 1 && bandBuf[idxB + width] !== b);
        const col = esContorno
          ? (b === 0 ? PALETA_DIA.contornoVela : PALETA_DIA.contorno)
          : PALETA_DIA.bandas[b];
        const i = idxB * 4;
        data[i] = col[0];
        data[i + 1] = col[1];
        data[i + 2] = col[2];
        data[i + 3] = 255;
      }
    }
    bctx.putImageData(imgData, 0, 0);
    ctx.drawImage(bathyCanvas, 0, 0, canvas.width, canvas.height);

    // Escalar todo el trazado vectorial (costas, canales, boyas, derrota, textos y HUD) a 2.5x Retina
    ctx.scale(dpr, dpr);

    // 3. Dibujar polígonos de tierra e islas (pergamino SHN + costa sepia)
    const tieneIslasReales = Array.isArray(region.islas_costa) && region.islas_costa.length > 0;
    const omitirCajasIslas = new Set(["isla_farallon_tierra", "isla_san_gabriel_tierra", "islas_lopez_tierra"]);
    const dibujarPoligonoTierra = (poly) => {
      if (!poly?.length) return;
      ctx.beginPath();
      poly.forEach(([la, lo], i) => {
        const [x, y] = toXY(la, lo);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fillStyle = "#ebe1be";
      ctx.fill();
      ctx.strokeStyle = "#6c5c3e";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    };
    (region.tierras_exclusion || []).forEach((t) => {
      if (tieneIslasReales && omitirCajasIslas.has(t.id)) return;
      dibujarPoligonoTierra(t.poligono);
    });
    if (tieneIslasReales) {
      region.islas_costa.forEach((isl) => dibujarPoligonoTierra(isl.poligono));
    }

    // 4. Refulados (tramado diagonal magenta SHN, sin etiqueta de texto encima)
    const patCanvas = document.createElement("canvas");
    patCanvas.width = 8;
    patCanvas.height = 8;
    const pctx = patCanvas.getContext("2d");
    pctx.strokeStyle = "rgba(157, 23, 77, 0.55)";
    pctx.lineWidth = 1;
    pctx.beginPath();
    pctx.moveTo(0, 8); pctx.lineTo(8, 0);
    pctx.stroke();
    const refPattern = ctx.createPattern(patCanvas, "repeat");

    (region.refulados || []).forEach((r) => {
      if (!r.poligono?.length) return;
      ctx.save();
      ctx.beginPath();
      r.poligono.forEach(([la, lo], i) => {
        const [x, y] = toXY(la, lo);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fillStyle = refPattern;
      ctx.fill();
      ctx.setLineDash([4, 2]);
      ctx.strokeStyle = "#9d174d";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    });

    // 5. Canales dragados
    (region.canales || []).forEach((c) => {
      if (!c.traza?.length) return;
      ctx.save();
      ctx.beginPath();
      c.traza.forEach(([la, lo], i) => {
        const [x, y] = toXY(la, lo);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = c.trafico_comercial ? "rgba(124, 58, 237, 0.72)" : "rgba(2, 132, 199, 0.75)";
      ctx.lineWidth = c.trafico_comercial ? 2.2 : 1.5;
      ctx.stroke();
      ctx.restore();
    });

    // 6. Grilla Lat/Lon sutil + marcas de borde
    const pasoGrilla = (latMax - latMin) > 0.6 ? 0.25 : 0.1;
    ctx.save();
    ctx.strokeStyle = "rgba(71, 85, 105, 0.24)";
    ctx.lineWidth = 0.7;
    ctx.font = "9px ui-monospace, Consolas, monospace";
    ctx.fillStyle = "#334155";
    for (let la = Math.ceil(latMin / pasoGrilla) * pasoGrilla; la < latMax; la += pasoGrilla) {
      const [, y] = toXY(la, lonMin);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
      ctx.fillText(`${Math.abs(la).toFixed(2)}°S`, 4, y - 2);
    }
    for (let lo = Math.ceil(lonMin / pasoGrilla) * pasoGrilla; lo < lonMax; lo += pasoGrilla) {
      const [x] = toXY(latMin, lo);
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
      ctx.fillText(`${Math.abs(lo).toFixed(2)}°W`, x + 3, height - 4);
    }
    ctx.restore();

    // 7. Sondas y calidad de fondo dentro del encuadre (sin superposición)
    const ocupadas = [];
    const cabe = (x, y, rad) => {
      for (let i = 0; i < ocupadas.length; i++) {
        if (Math.hypot(ocupadas[i][0] - x, ocupadas[i][1] - y) < rad) return false;
      }
      ocupadas.push([x, y]);
      return true;
    };

    ctx.save();
    ctx.textAlign = "center";
    (region.sondas || []).forEach((s) => {
      if (s.lat < latMin || s.lat > latMax || s.lon < lonMin || s.lon > lonMax) return;
      const [x, y] = toXY(s.lat, s.lon);
      if (x < 16 || x > width - 16 || y < 14 || y > height - 14) return;
      if (!cabe(x, y, 22)) return;
      ctx.font = "bold 9px sans-serif";
      ctx.fillStyle = "#1e3a5f";
      ctx.fillText(s.m.toFixed(1), x, y + 3);
    });
    (region.calidad_fondos || []).forEach((f) => {
      if (f.lat < latMin || f.lat > latMax || f.lon < lonMin || f.lon > lonMax) return;
      const [x, y] = toXY(f.lat, f.lon);
      if (x < 24 || x > width - 24 || y < 16 || y > height - 16) return;
      if (!cabe(x, y, 26)) return;
      ctx.font = "italic 8.5px Georgia, serif";
      ctx.fillStyle = "#6b4c1e";
      ctx.fillText(f.codigo_es, x, y + 3);
    });
    ctx.restore();

    // 8. Señales / Boyas dentro del encuadre
    const maxLabels = esVistaGeneral ? 6 : 12;
    let labelsDibujadas = 0;
    (senales || []).forEach((sn) => {
      if (sn.lat < latMin || sn.lat > latMax || sn.lon < lonMin || sn.lon > lonMax) return;
      const [x, y] = toXY(sn.lat, sn.lon);
      let col = "#eab308";
      if (sn.capa === "faros") col = "#0f172a";
      else if (sn.capa === "pecios") col = "#1e293b";
      else if (sn.color?.includes("red") && !sn.color?.includes("green")) col = "#dc2626";
      else if (sn.color?.includes("green")) col = "#16a34a";

      ctx.beginPath();
      ctx.arc(x, y, sn.capa === "faros" ? 4.2 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // Etiquetar faros o boyas clave cerca del borde activo
      if (!esVistaGeneral && labelsDibujadas < maxLabels && (sn.capa === "faros" || sn.capa === "pecios" || sn.tipo?.includes("cardinal") || sn.nombre?.includes("UNEN") || sn.nombre?.includes("Km"))) {
        if (cabe(x, y - 9, 44)) {
          ctx.font = "7.5px sans-serif";
          ctx.fillStyle = "#334155";
          ctx.textAlign = "left";
          ctx.fillText(sn.nombre.slice(0, 22), x + 5, y - 3);
          labelsDibujadas++;
        }
      }
    });

    // 9. Etiquetas de puertos/bancos clave
    ctx.save();
    (region.etiquetas_carta || []).forEach((et) => {
      if (et.lat < latMin || et.lat > latMax || et.lon < lonMin || et.lon > lonMax) return;
      const [x, y] = toXY(et.lat, et.lon);
      ctx.font = et.tipo === "ciudad_mayor" ? "bold 10px sans-serif" : "italic 8.5px Georgia, serif";
      ctx.fillStyle = et.tipo === "banco" ? "#1d4ed8" : "#4a3f2d";
      ctx.textAlign = "center";
      ctx.fillText(et.texto, x, y);
    });
    ctx.restore();

    // 10. Línea directa punteada A -> B (en vista general)
    if (esVistaGeneral) {
      const [ax, ay] = toXY(waypoints[0].lat, waypoints[0].lon);
      const [bx, by] = toXY(waypoints[waypoints.length - 1].lat, waypoints[waypoints.length - 1].lon);
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = "rgba(100, 116, 139, 0.7)";
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.restore();
    }

    // 11. Derrota completa (bordes inactivos más suaves)
    (piernas || []).forEach((p, idx) => {
      const [x1, y1] = toXY(p.desde.lat, p.desde.lon);
      const [x2, y2] = toXY(p.hasta.lat, p.hasta.lon);
      const esActiva = esVistaGeneral || idx === piernaActivaIdx;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = esActiva
        ? (p.usa_motor ? "#d97706" : "#ea580c")
        : "rgba(36, 61, 102, 0.35)";
      ctx.lineWidth = esActiva ? (esVistaGeneral ? 3.2 : 4.2) : 2;
      if (p.usa_motor) ctx.setLineDash([6, 4]);
      ctx.stroke();

      // Flecha direccional en el medio del borde activo
      if (esActiva) {
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const ang = Math.atan2(y2 - y1, x2 - x1);
        ctx.translate(mx, my);
        ctx.rotate(ang);
        ctx.setLineDash([]);
        ctx.fillStyle = "#182a47";
        ctx.beginPath();
        ctx.moveTo(8, 0); ctx.lineTo(-5, -5); ctx.lineTo(-5, 5);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    });

    // 12. Waypoints / Círculos de virada
    waypoints.forEach((wp, idx) => {
      const esDelBorde = esVistaGeneral || idx === piernaActivaIdx || idx === piernaActivaIdx + 1;
      if (!esDelBorde) return;
      const [x, y] = toXY(wp.lat, wp.lon);
      const esExtremo = idx === 0 || idx === waypoints.length - 1;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, esExtremo ? 6.5 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = idx === 0 ? "#16a34a" : (idx === waypoints.length - 1 ? "#dc2626" : "#ffffff");
      ctx.fill();
      ctx.strokeStyle = "#182a47";
      ctx.lineWidth = 2;
      ctx.stroke();

      const lbl = `WP${idx + 1} ${wp.nombre || ""}`.trim().slice(0, 26);
      ctx.font = "bold 9.5px sans-serif";
      const tw = ctx.measureText(lbl).width;
      const lx = Math.min(width - tw - 12, Math.max(8, x + 9));
      const ly = Math.max(16, Math.min(height - 16, y - 6));
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.fillRect(lx - 3, ly - 10, tw + 6, 13);
      ctx.strokeStyle = "rgba(24,42,71,0.35)";
      ctx.lineWidth = 0.8;
      ctx.strokeRect(lx - 3, ly - 10, tw + 6, 13);
      ctx.fillStyle = "#182a47";
      ctx.textAlign = "left";
      ctx.fillText(lbl, lx, ly);
      ctx.restore();
    });

    // 12b. Cancha de regata (si se exporta desde modo Regatas: líneas, boyas y laylines)
    if (regataInfo) {
      if (regataInfo.largada?.comision && regataInfo.largada?.pin) {
        const [x1, y1] = toXY(regataInfo.largada.comision[0], regataInfo.largada.comision[1]);
        const [x2, y2] = toXY(regataInfo.largada.pin[0], regataInfo.largada.pin[1]);
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = "#16a34a";
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.restore();
      }
      if (regataInfo.llegada?.comision && regataInfo.llegada?.pin) {
        const [x1, y1] = toXY(regataInfo.llegada.comision[0], regataInfo.llegada.comision[1]);
        const [x2, y2] = toXY(regataInfo.llegada.pin[0], regataInfo.llegada.pin[1]);
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = "#182a47";
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.restore();
      }
      (regataInfo.marcas || []).forEach((m, i) => {
        const [mx, my] = toXY(m.lat, m.lon);
        if (mx < -10 || mx > width + 10 || my < -10 || my > height + 10) return;
        ctx.save();
        ctx.beginPath();
        ctx.arc(mx, my, 7, 0, Math.PI * 2);
        ctx.fillStyle = "#f97316";
        ctx.fill();
        ctx.strokeStyle = m.dejar_por === "estribor" ? "#16a34a" : "#dc2626";
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.fillStyle = "#fff";
        ctx.font = "bold 8px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(`B${i + 1}`, mx, my + 2.8);
        ctx.restore();
      });
    }

    // 13. HUD de Viento, Corriente, Norte y Escala en la foto del borde
    const refPierna = esVistaGeneral ? piernas[0] : piernas[piernaActivaIdx];
    if (refPierna) {
      // Cartucho superior derecho: Viento + Corriente + Datos del Borde
      const boxW = esVistaGeneral ? 175 : 230;
      const boxH = esVistaGeneral ? 44 : 56;
      ctx.save();
      ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
      ctx.strokeStyle = "#182a47";
      ctx.lineWidth = 1;
      ctx.fillRect(width - boxW - 10, 10, boxW, boxH);
      ctx.strokeRect(width - boxW - 10, 10, boxW, boxH);
      ctx.fillStyle = "#182a47";
      ctx.font = "bold 9.5px sans-serif";
      ctx.textAlign = "left";
      if (!esVistaGeneral) {
        ctx.fillText(
          `BORDE ${piernaActivaIdx + 1}: Rv ${E.formatoGrados(refPierna.rv)} · Rm ${E.formatoGrados(refPierna.rm)} · ${refPierna.distancia_mn} MN`,
          width - boxW - 4,
          24
        );
        ctx.font = "9px sans-serif";
        ctx.fillStyle = "#0369a1";
        ctx.fillText(
          `Viento: ${refPierna.viento.kt} kt del ${E.direccionCardinal(refPierna.viento.dir)} (${E.formatoGrados(refPierna.viento.dir)})`,
          width - boxW - 4,
          38
        );
        ctx.fillStyle = "#c2410c";
        ctx.fillText(
          `Corriente: ${refPierna.corriente.kt} kt → ${E.formatoGrados(refPierna.corriente.dir)} · SOG ${refPierna.sog} kt`,
          width - boxW - 4,
          52
        );
      } else {
        ctx.fillText("CARTA GENERAL DE DERROTA", width - boxW - 4, 24);
        ctx.font = "9px sans-serif";
        ctx.fillStyle = "#0369a1";
        ctx.fillText(`Viento inicial: ${refPierna.viento.kt} kt ${E.direccionCardinal(refPierna.viento.dir)}`, width - boxW - 4, 38);
        ctx.fillStyle = "#475569";
        ctx.fillText(`Datum WGS'84 · Estilo SHN H-118`, width - boxW - 4, 50);
      }
      ctx.restore();
    }

    // Flecha de Norte (arriba izquierda)
    ctx.save();
    ctx.translate(24, 28);
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#9b2c7c"; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = "#9b2c7c";
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(4, 3); ctx.lineTo(0, 0); ctx.lineTo(-4, 3); ctx.closePath(); ctx.fill();
    ctx.font = "bold 8px sans-serif"; ctx.textAlign = "center";
    ctx.fillText("N", 0, 11);
    ctx.restore();

    // Barra de escala gráfica en MN (abajo izquierda)
    const spanMN = (lonMax - lonMin) * cosMid * 60;
    const candidatosEsc = [0.5, 1, 2, 5, 10, 20];
    let mnBarra = 2;
    for (let i = 0; i < candidatosEsc.length; i++) {
      if ((candidatosEsc[i] / spanMN) * width <= 130) mnBarra = candidatosEsc[i];
    }
    const pxBarra = (mnBarra / spanMN) * width;
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fillRect(10, height - 28, pxBarra + 20, 18);
    ctx.strokeStyle = "#182a47";
    ctx.lineWidth = 1;
    ctx.strokeRect(10, height - 28, pxBarra + 20, 18);
    ctx.fillStyle = "#182a47";
    ctx.fillRect(18, height - 17, pxBarra, 3);
    ctx.font = "bold 8.5px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${mnBarra} MN`, 18 + pxBarra / 2, height - 20);
    ctx.restore();

    // Marco cartográfico externo
    ctx.strokeStyle = "#182a47";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, width - 2, height - 2);

    return canvas.toDataURL("image/png");
  }

  window.HorizonteCartaSHN = {
    construirGrillaBatimetrica,
    profundidadEn,
    crearCapaCartaSHN,
    formatoSondaSHN,
    crearHtmlRosaVientos,
    crearHtmlSenalINT1,
    renderSnapshotDataUrl
  };
})();
