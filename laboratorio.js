(() => {
  "use strict";

  // ============================================================================
  // Horizonte Náutico — Módulo de Laboratorios Interactivos
  // 100% vanilla JS + SVG + Web Audio API (sin dependencias externas)
  // ============================================================================

  const LAB_BY_SUB = {
    "luces-marcas-diurnas": "luces",
    "senales-acusticas-canales": "acusticas",
    "balizamiento-iala-b": "boyas",
    "ripa-derechos-paso": "ripa",
    "declinacion-conversion-rumbos": "cartografia",
    "posicionamiento-costero": "cartografia",
    "abatimiento-deriva-estima": "cartografia",
    "mareas-profundidades": "cartografia",
    "presion-tendencia-barometrica": "meteo",
    "masas-frentes-escalas": "meteo",
    "comunicaciones-vhf-socorro": "vhf",
    "derroteros": "derroteros"
  };

  let activeCleanup = null;

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function pickRandom(arr, excludeId = null) {
    const pool = excludeId ? arr.filter((x) => x.id !== excludeId) : arr;
    const list = pool.length ? pool : arr;
    return list[Math.floor(Math.random() * list.length)];
  }

  function shuffle(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function pad3(n) {
    const mod = ((Math.round(n) % 360) + 360) % 360;
    return String(mod).padStart(3, "0");
  }

  function unmount() {
    if (typeof activeCleanup === "function") {
      try {
        activeCleanup();
      } catch {}
    }
    activeCleanup = null;
  }

  // ============================================================================
  // LAB 1: LUCES Y MARCAS — VISOR 360° + CONSTRUCTOR ("ARMÁ EL BARCO")
  // ============================================================================
  // Colores: "" (apagada), "W" (blanca), "R" (roja), "G" (verde), "Y" (amarilla)
  // Marcas diurnas: "" | "ball" | "diamond" | "cylinder" | "cone_down" | "hourglass"
  const VESSELS = [
    {
      id: "mec-menor50",
      nombre: "Mecánico < 50 m",
      grupo: "Motor y Vela",
      arrancadaToggle: false,
      mast: ["W", "", ""],
      aftMast: false,
      sides: true,
      stern: "W",
      towYellow: false,
      anchorLight: false,
      dayShapes: ["", "", ""],
      nota: "Una sola luz blanca de tope hacia proa (225°), luces de costado verde/roja y luz blanca de alcance en popa. De día no lleva marca."
    },
    {
      id: "mec-mayor50",
      nombre: "Mecánico ≥ 50 m",
      grupo: "Motor y Vela",
      arrancadaToggle: false,
      mast: ["W", "", ""],
      aftMast: true,
      sides: true,
      stern: "W",
      towYellow: false,
      anchorLight: false,
      dayShapes: ["", "", ""],
      nota: "Dos luces blancas de tope: la de proa más baja y la de popa más alta (de proa se ven dos blancas verticales), más costado y alcance."
    },
    {
      id: "velero",
      nombre: "Velero (a vela)",
      grupo: "Motor y Vela",
      arrancadaToggle: false,
      mast: ["", "", ""],
      aftMast: false,
      sides: true,
      stern: "W",
      towYellow: false,
      anchorLight: false,
      dayShapes: ["", "", ""],
      nota: "Nunca lleva luz blanca de tope: solo muestra luces de costado (verde y roja) y luz blanca de alcance en popa."
    },
    {
      id: "velero-tope",
      nombre: "Velero (roja/verde tope)",
      grupo: "Motor y Vela",
      arrancadaToggle: false,
      mast: ["R", "G", ""],
      aftMast: false,
      sides: true,
      stern: "W",
      towYellow: false,
      anchorLight: false,
      dayShapes: ["", "", ""],
      nota: "Combinación opcional exclusiva de veleros a vela: Roja sobre Verde todo horizonte en el tope ('Roja sobre verde, vela se pierde'), más costado y alcance."
    },
    {
      id: "velero-motor",
      nombre: "Velero a vela y motor",
      grupo: "Motor y Vela",
      arrancadaToggle: false,
      mast: ["W", "", ""],
      aftMast: false,
      sides: true,
      stern: "W",
      towYellow: false,
      anchorLight: false,
      dayShapes: ["cone_down", "", ""],
      nota: "Cuenta como buque a motor: de noche enciende luz blanca de tope (como mecánico < 50 m) y de día iza un cono negro con el vértice hacia abajo."
    },
    {
      id: "nuc",
      nombre: "Sin Gobierno (NUC)",
      grupo: "Especiales",
      arrancadaToggle: true,
      mast: ["R", "R", ""],
      aftMast: false,
      sides: true,
      stern: "W",
      towYellow: false,
      anchorLight: false,
      dayShapes: ["ball", "ball", ""],
      nota: "Dos luces rojas verticales todo horizonte (de día: 2 esferas negras). Enciende luces de costado y alcance ÚNICAMENTE cuando tiene arrancada."
    },
    {
      id: "ram",
      nombre: "Maniobra Restringida (RAM)",
      grupo: "Especiales",
      arrancadaToggle: true,
      mast: ["R", "W", "R"],
      aftMast: false,
      sides: true,
      stern: "W",
      towYellow: false,
      anchorLight: false,
      dayShapes: ["ball", "diamond", "ball"],
      nota: "Roja – Blanca – Roja todo horizonte (de día: Esfera – Rombo – Esfera). Muestra luces de costado y alcance solo cuando tiene arrancada."
    },
    {
      id: "cbd",
      nombre: "Restringido por Calado (CBD)",
      grupo: "Especiales",
      arrancadaToggle: false,
      mast: ["R", "R", "R"],
      aftMast: false,
      sides: true,
      stern: "W",
      towYellow: false,
      anchorLight: false,
      dayShapes: ["cylinder", "", ""],
      nota: "Tres luces rojas verticales todo horizonte (de día: 1 cilindro negro), además de sus luces de navegación de buque a motor."
    },
    {
      id: "pesca-arrastre",
      nombre: "Pesca de arrastre (< 50 m)",
      grupo: "Especiales",
      arrancadaToggle: true,
      mast: ["G", "W", ""],
      aftMast: false,
      sides: true,
      stern: "W",
      towYellow: false,
      anchorLight: false,
      dayShapes: ["hourglass", "", ""],
      nota: "Verde sobre Blanca todo horizonte (de día: dos conos unidos por sus vértices). Solo muestra costado y alcance si tiene arrancada."
    },
    {
      id: "pesca-no-arrastre",
      nombre: "Pesca no arrastre",
      grupo: "Especiales",
      arrancadaToggle: true,
      mast: ["R", "W", ""],
      aftMast: false,
      sides: true,
      stern: "W",
      towYellow: false,
      anchorLight: false,
      dayShapes: ["hourglass", "", ""],
      nota: "Roja sobre Blanca todo horizonte (al revés del Práctico). De día: dos conos negros unidos por los vértices. Costado/alcance solo con arrancada."
    },
    {
      id: "remolque-corto",
      nombre: "Remolcador ≤ 200 m",
      grupo: "Remolque y Práctico",
      arrancadaToggle: false,
      mast: ["W", "W", ""],
      aftMast: false,
      sides: true,
      stern: "W",
      towYellow: true,
      anchorLight: false,
      dayShapes: ["", "", ""],
      nota: "Dos topes blancos verticales (225°), luces de costado y en popa luz AMARILLA de remolque por encima de la blanca de alcance."
    },
    {
      id: "remolque-largo",
      nombre: "Remolcador > 200 m",
      grupo: "Remolque y Práctico",
      arrancadaToggle: false,
      mast: ["W", "W", "W"],
      aftMast: false,
      sides: true,
      stern: "W",
      towYellow: true,
      anchorLight: false,
      dayShapes: ["diamond", "", ""],
      nota: "Tres topes blancos verticales + costado + amarilla sobre blanca en popa. De día: 1 rombo negro en el remolcador y otro en el remolcado."
    },
    {
      id: "practico",
      nombre: "Práctico en servicio",
      grupo: "Remolque y Práctico",
      arrancadaToggle: false,
      mast: ["W", "R", ""],
      aftMast: false,
      sides: true,
      stern: "W",
      towYellow: false,
      anchorLight: false,
      dayShapes: ["", "", ""],
      nota: "Blanca sobre Roja todo horizonte ('sombrero blanco, cara roja'), más costado y alcance. Mantiene Blanca sobre Roja incluso si fondea."
    },
    {
      id: "fondeado",
      nombre: "Fondeado (< 50 m)",
      grupo: "Fondeo y Varadura",
      arrancadaToggle: false,
      mast: ["W", "", ""],
      aftMast: false,
      sides: false,
      stern: "",
      towYellow: false,
      anchorLight: true,
      dayShapes: ["ball", "", ""],
      nota: "Una única luz blanca todo horizonte (360°) sin luces de costado. De día: 1 esfera negra en proa."
    },
    {
      id: "varado",
      nombre: "Buque Varado",
      grupo: "Fondeo y Varadura",
      arrancadaToggle: false,
      mast: ["R", "R", "W"],
      aftMast: false,
      sides: false,
      stern: "",
      towYellow: false,
      anchorLight: true,
      dayShapes: ["ball", "ball", "ball"],
      nota: "Dos luces rojas verticales + luz blanca de fondeo (sin luces de costado). De día: 3 esferas negras verticales."
    }
  ];

  // Builder challenges (hands-on!)
  const LIGHT_CHALLENGES = [
    {
      id: "ch-mec50",
      mode: "night_bow",
      titulo: "Buque a motor menor de 50 m viniendo de proa",
      pista: "Recordá qué ves en el palo y a qué lado queda la verde y la roja cuando viene hacia vos.",
      expected: { m0: "W", m1: "", m2: "", left: "G", right: "R" },
      exp: "De proa ves 1 luz blanca de tope arriba, su estribor VERDE a tu izquierda y su babor ROJA a tu derecha."
    },
    {
      id: "ch-nuc-arr",
      mode: "night_bow",
      titulo: "Buque Sin Gobierno (NUC) CON arrancada viniendo de proa",
      pista: "Sin gobierno lleva dos luces rojas verticales, y como tiene arrancada enciende sus luces de costado.",
      expected: { m0: "R", m1: "R", m2: "", left: "G", right: "R" },
      exp: "NUC con arrancada: 2 rojas verticales en el palo + verde a tu izquierda + roja a tu derecha."
    },
    {
      id: "ch-nuc-parado",
      mode: "night_bow",
      titulo: "Buque Sin Gobierno (NUC) SIN arrancada (parado)",
      pista: "Cuando un buque NUC está parado sobre el agua, ¿qué luces apaga?",
      expected: { m0: "R", m1: "R", m2: "", left: "", right: "" },
      exp: "NUC sin arrancada muestra ÚNICAMENTE las 2 luces rojas verticales (apaga las luces de costado y alcance)."
    },
    {
      id: "ch-ram-arr",
      mode: "night_bow",
      titulo: "Buque con Maniobra Restringida (RAM) CON arrancada de proa",
      pista: "Combinación vertical de 3 colores simétricos + luces de costado.",
      expected: { m0: "R", m1: "W", m2: "R", left: "G", right: "R" },
      exp: "RAM con arrancada: Roja–Blanca–Roja verticales + luces de costado (verde a tu izquierda, roja a tu derecha)."
    },
    {
      id: "ch-velero-comun",
      mode: "night_bow",
      titulo: "Velero navegando solo a vela (sin luces opcionales) de proa",
      pista: "¿Un velero a vela lleva luz blanca de tope?",
      expected: { m0: "", m1: "", m2: "", left: "G", right: "R" },
      exp: "Un velero a vela nunca lleva luz blanca de tope: de proa solo ves verde a tu izquierda y roja a tu derecha."
    },
    {
      id: "ch-velero-rv",
      mode: "night_bow",
      titulo: "Velero con luces opcionales en el tope viniendo de proa",
      pista: "'Roja sobre verde, vela se pierde'.",
      expected: { m0: "R", m1: "G", m2: "", left: "G", right: "R" },
      exp: "Velero con luces opcionales: Roja arriba y Verde debajo en el tope + luces de costado."
    },
    {
      id: "ch-pesca-arr",
      mode: "night_bow",
      titulo: "Pesquero de ARRASTRE (< 50 m) CON arrancada de proa",
      pista: "'Verde sobre blanca, pesca de arrastre'.",
      expected: { m0: "G", m1: "W", m2: "", left: "G", right: "R" },
      exp: "Pesca de arrastre con arrancada: Verde sobre Blanca verticales + luces de costado."
    },
    {
      id: "ch-pesca-noarr",
      mode: "night_bow",
      titulo: "Pesquero NO de arrastre SIN arrancada",
      pista: "Roja sobre blanca, y al no tener arrancada apaga costado.",
      expected: { m0: "R", m1: "W", m2: "", left: "", right: "" },
      exp: "Pesquero no de arrastre sin arrancada: Roja sobre Blanca verticales, sin luces de costado."
    },
    {
      id: "ch-practico",
      mode: "night_bow",
      titulo: "Embarcación de Práctico en servicio viniendo de proa",
      pista: "'Sombrero blanco, cara roja' + luces de costado.",
      expected: { m0: "W", m1: "R", m2: "", left: "G", right: "R" },
      exp: "Práctico en navegación: Blanca sobre Roja verticales + verde a tu izquierda y roja a tu derecha."
    },
    {
      id: "ch-rem-200",
      mode: "night_bow",
      titulo: "Remolcador con remolque MAYOR a 200 m viniendo de proa",
      pista: "Más de 200 m lleva 3 luces blancas verticales en el palo.",
      expected: { m0: "W", m1: "W", m2: "W", left: "G", right: "R" },
      exp: "Remolcador > 200 m de proa: 3 luces blancas de tope verticales + luces de costado."
    },
    {
      id: "ch-fondeado",
      mode: "night_bow",
      titulo: "Buque FONDEADO menor de 50 m de noche",
      pista: "Solo lleva una luz blanca todo horizonte y ninguna de costado.",
      expected: { m0: "W", m1: "", m2: "", left: "", right: "" },
      exp: "Fondeado < 50 m: 1 luz blanca todo horizonte (sin luces de costado)."
    },
    {
      id: "ch-day-nuc",
      mode: "day",
      titulo: "Marca diurna de Buque Sin Gobierno (NUC)",
      pista: "Escalera de esferas: 1 fondeado, 2 sin gobierno, 3 varado.",
      expected: { d0: "ball", d1: "ball", d2: "" },
      exp: "De día, un buque Sin Gobierno (NUC) exhibe 2 esferas negras verticales."
    },
    {
      id: "ch-day-ram",
      mode: "day",
      titulo: "Marca diurna de Buque de Maniobra Restringida (RAM)",
      pista: "Equivalente diurno de Roja – Blanca – Roja.",
      expected: { d0: "ball", d1: "diamond", d2: "ball" },
      exp: "RAM de día: Esfera – Rombo – Esfera en línea vertical."
    },
    {
      id: "ch-day-varado",
      mode: "day",
      titulo: "Marca diurna de Buque VARADO",
      pista: "Es la máxima cantidad de esferas en línea vertical.",
      expected: { d0: "ball", d1: "ball", d2: "ball" },
      exp: "Buque varado de día: 3 esferas negras en línea vertical."
    },
    {
      id: "ch-day-cbd",
      mode: "day",
      titulo: "Marca diurna de Buque Restringido por su Calado (CBD)",
      pista: "Una sola figura negra alargada vertical.",
      expected: { d0: "cylinder", d1: "", d2: "" },
      exp: "Buque Restringido por su Calado (CBD): 1 cilindro negro vertical."
    },
    {
      id: "ch-day-velamotor",
      mode: "day",
      titulo: "Marca diurna de Velero navegando a VELA y MOTOR",
      pista: "Figura triangular apuntando hacia el agua.",
      expected: { d0: "cone_down", d1: "", d2: "" },
      exp: "Velero usando su motor con velas izadas: 1 cono negro con el vértice hacia abajo."
    },
    {
      id: "ch-day-pesca",
      mode: "day",
      titulo: "Marca diurna de Buque dedicado a la PESCA",
      pista: "Forma de reloj de arena.",
      expected: { d0: "hourglass", d1: "", d2: "" },
      exp: "Buque dedicado a la pesca en faena activa: dos conos negros unidos por sus vértices (reloj de arena)."
    }
  ];

  function lightSvgDot(cx, cy, color) {
    if (!color) return "";
    const map = { W: "glowW", R: "glowR", G: "glowG", Y: "glowY" };
    return `<circle cx="${cx}" cy="${cy}" r="14" fill="url(#${map[color]})"/><circle cx="${cx}" cy="${cy}" r="4.8" fill="#ffffff" opacity="0.96"/>`;
  }

  function dayShapeSvg(cx, cy, shape) {
    if (!shape) return "";
    if (shape === "ball") return `<circle cx="${cx}" cy="${cy}" r="12" fill="#0f172a"/>`;
    if (shape === "diamond") return `<polygon points="${cx},${cy - 14} ${cx + 12},${cy} ${cx},${cy + 14} ${cx - 12},${cy}" fill="#0f172a"/>`;
    if (shape === "cylinder") return `<rect x="${cx - 9}" y="${cy - 16}" width="18" height="32" rx="2" fill="#0f172a"/>`;
    if (shape === "cone_down") return `<polygon points="${cx - 13},${cy - 12} ${cx + 13},${cy - 12} ${cx},${cy + 13}" fill="#0f172a"/>`;
    if (shape === "hourglass") {
      return `<polygon points="${cx - 12},${cy - 15} ${cx + 12},${cy - 15} ${cx},${cy}" fill="#0f172a"/><polygon points="${cx - 12},${cy + 15} ${cx + 12},${cy + 15} ${cx},${cy}" fill="#0f172a"/>`;
    }
    return "";
  }

  function renderExploreVesselSvg(v, view, isDay, conArrancada) {
    const showSides = v.sides && (!v.arrancadaToggle || conArrancada);
    const showStern = Boolean(v.stern) && (!v.arrancadaToggle || conArrancada);
    const defs = `
      <defs>
        <linearGradient id="lsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#040b1d"/><stop offset="65%" stop-color="#0d214a"/><stop offset="100%" stop-color="#193b75"/></linearGradient>
        <linearGradient id="lsea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#071836"/><stop offset="100%" stop-color="#020814"/></linearGradient>
        <linearGradient id="dsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#bae6fd"/><stop offset="100%" stop-color="#e0f2fe"/></linearGradient>
        <linearGradient id="dsea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#0284c7"/></linearGradient>
        <radialGradient id="glowR"><stop offset="0%" stop-color="#fff0f0"/><stop offset="32%" stop-color="#ff2a2a"/><stop offset="68%" stop-color="#ff1a1a" stop-opacity="0.45"/><stop offset="100%" stop-color="#ff0000" stop-opacity="0"/></radialGradient>
        <radialGradient id="glowG"><stop offset="0%" stop-color="#ecfff3"/><stop offset="32%" stop-color="#18eb6b"/><stop offset="68%" stop-color="#00d856" stop-opacity="0.45"/><stop offset="100%" stop-color="#00c853" stop-opacity="0"/></radialGradient>
        <radialGradient id="glowW"><stop offset="0%" stop-color="#ffffff"/><stop offset="36%" stop-color="#fffbe6"/><stop offset="70%" stop-color="#ffe9a3" stop-opacity="0.45"/><stop offset="100%" stop-color="#ffd54f" stop-opacity="0"/></radialGradient>
        <radialGradient id="glowY"><stop offset="0%" stop-color="#fffbe0"/><stop offset="36%" stop-color="#ffd000"/><stop offset="70%" stop-color="#ffaa00" stop-opacity="0.48"/><stop offset="100%" stop-color="#ff9900" stop-opacity="0"/></radialGradient>
      </defs>`;

    const bg = isDay
      ? `<rect width="520" height="218" fill="url(#dsky)"/><rect y="218" width="520" height="62" fill="url(#dsea)"/>`
      : `<rect width="520" height="218" fill="url(#lsky)"/><g fill="#dbeafe" opacity="0.65"><circle cx="48" cy="30" r="1.2"/><circle cx="150" cy="46" r="1"/><circle cx="370" cy="28" r="1.3"/><circle cx="465" cy="44" r="1.1"/></g><rect y="218" width="520" height="62" fill="url(#lsea)"/>`;

    const hullFill = isDay ? "#334155" : "#060d1c";
    const hullStroke = isDay ? "#0f172a" : "#1e3a5f";
    const mastStroke = isDay ? "#0f172a" : "#142749";

    let silhouette = "";
    let elements = "";

    if (view === "bow" || view === "stern") {
      silhouette = `
        <g fill="${hullFill}" stroke="${hullStroke}" stroke-width="1.2">
          <path d="M212,220 L220,186 L232,172 L288,172 L300,186 L308,220 Z"/>
          <rect x="234" y="148" width="52" height="24" rx="3"/>
          <line x1="260" y1="148" x2="260" y2="48" stroke="${mastStroke}" stroke-width="4"/>
        </g>`;

      if (isDay) {
        const ys = [66, 100, 134];
        v.dayShapes.forEach((sh, idx) => {
          elements += dayShapeSvg(260, ys[idx], sh);
        });
      } else {
        // Masthead / vertical all-round lights
        const isAllRoundMast = !["mec-menor50", "mec-mayor50", "velero-motor", "remolque-corto", "remolque-largo"].includes(v.id);
        const ys = [64, 96, 128];
        if (view === "bow") {
          if (v.aftMast) {
            elements += lightSvgDot(260, 62, "W");
            elements += lightSvgDot(260, 102, "W");
          } else {
            v.mast.forEach((col, i) => {
              elements += lightSvgDot(260, ys[i], col);
            });
          }
          if (showSides) {
            // Coming toward observer: boat's Starboard (GREEN) is on observer's LEFT; Port (RED) on observer's RIGHT
            elements += lightSvgDot(216, 188, "G");
            elements += lightSvgDot(304, 188, "R");
          }
        } else {
          // Stern view
          if (isAllRoundMast) {
            v.mast.forEach((col, i) => {
              elements += lightSvgDot(260, ys[i], col);
            });
          }
          if (v.towYellow) {
            elements += lightSvgDot(260, 168, "Y");
            elements += lightSvgDot(260, 198, "W");
          } else if (showStern) {
            elements += lightSvgDot(260, 194, v.stern);
          }
        }
      }
    } else {
      // Side views: starboard (bow facing RIGHT) or port (bow facing LEFT)
      const facingRight = view === "starboard";
      const path = facingRight
        ? "M115,220 L125,188 L372,188 L402,176 L385,220 Z"
        : "M405,220 L395,188 L148,188 L118,176 L135,220 Z";
      const cabinX = facingRight ? 210 : 230;
      const mastX = facingRight ? 260 : 260;
      const aftMastX = facingRight ? 185 : 335;

      silhouette = `
        <g fill="${hullFill}" stroke="${hullStroke}" stroke-width="1.2">
          <path d="${path}"/>
          <rect x="${cabinX}" y="154" width="80" height="34" rx="3"/>
          <line x1="${mastX}" y1="154" x2="${mastX}" y2="48" stroke="${mastStroke}" stroke-width="4"/>
          ${v.aftMast ? `<line x1="${aftMastX}" y1="188" x2="${aftMastX}" y2="40" stroke="${mastStroke}" stroke-width="3.5"/>` : ""}
        </g>`;

      if (isDay) {
        const ys = [66, 100, 134];
        v.dayShapes.forEach((sh, idx) => {
          elements += dayShapeSvg(mastX, ys[idx], sh);
        });
      } else {
        const ys = [64, 96, 128];
        if (v.aftMast) {
          elements += lightSvgDot(mastX, 92, "W");
          elements += lightSvgDot(aftMastX, 54, "W");
        } else {
          v.mast.forEach((col, i) => {
            elements += lightSvgDot(mastX, ys[i], col);
          });
        }
        if (showSides) {
          const sideX = facingRight ? 360 : 160;
          elements += lightSvgDot(sideX, 194, facingRight ? "G" : "R");
        }
      }
    }

    const viewLabels = {
      bow: "VISTA DE PROA (viene hacia vos)",
      starboard: "VISTA DE ESTRIBOR (cruza hacia tu derecha →)",
      port: "VISTA DE BABOR (← cruza hacia tu izquierda)",
      stern: "VISTA DE POPA (se aleja de vos)"
    };
    const txtColor = isDay ? "#0f2942" : "#93c5fd";

    return `<svg class="lab-vessel-svg" viewBox="0 0 520 280" role="img">
      ${defs}
      ${bg}
      ${silhouette}
      ${elements}
      <text x="260" y="254" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="800" fill="${txtColor}" letter-spacing="0.8">${viewLabels[view]}</text>
    </svg>`;
  }

  function mountLucesLab(container) {
    let tab = "explorar"; // "explorar" | "desafio"
    let vesselId = VESSELS[0].id;
    let view = "bow";
    let isDay = false;
    let conArrancada = true;

    // Challenge state
    let challenge = pickRandom(LIGHT_CHALLENGES);
    let userSlots = {};
    let activeBrush = "W";
    let streak = 0;
    let checked = false;
    let lastOk = false;

    function resetChallenge(newOne = true) {
      if (newOne) challenge = pickRandom(LIGHT_CHALLENGES, challenge?.id);
      userSlots = challenge.mode === "day" ? { d0: "", d1: "", d2: "" } : { m0: "", m1: "", m2: "", left: "", right: "" };
      activeBrush = challenge.mode === "day" ? "ball" : "W";
      checked = false;
      lastOk = false;
    }
    resetChallenge(false);

    function render() {
      const v = VESSELS.find((x) => x.id === vesselId) || VESSELS[0];

      if (tab === "explorar") {
        container.innerHTML = `
          <div class="lab-shell">
            <div class="lab-top">
              <div>
                <h4 class="lab-title">Visor 360° y Constructor de Luces y Marcas</h4>
                <p class="lab-sub">Rotá cualquier embarcación en las 4 vistas y alterná Noche/Día, o pasá al modo Desafío para armar las luces vos mismo.</p>
              </div>
              <div class="lab-mode-switch" role="tablist">
                <button type="button" class="lab-seg is-active" data-ltab="explorar">Explorar 360°</button>
                <button type="button" class="lab-seg" data-ltab="desafio">Desafío: Armá el barco</button>
              </div>
            </div>

            <div class="lab-controls-row">
              <label class="lab-select-wrap">
                <span>Embarcación</span>
                <select id="lab-vessel-select" class="lab-select">
                  ${VESSELS.map((it) => `<option value="${it.id}" ${it.id === vesselId ? "selected" : ""}>${esc(it.nombre)}</option>`).join("")}
                </select>
              </label>

              <div class="lab-btn-group" role="group" aria-label="Momento del día">
                <button type="button" class="lab-pill ${!isDay ? "is-active" : ""}" data-lday="night">🌙 Noche</button>
                <button type="button" class="lab-pill ${isDay ? "is-active" : ""}" data-lday="day">☀️ Día</button>
              </div>

              ${
                v.arrancadaToggle && !isDay
                  ? `<div class="lab-btn-group" role="group" aria-label="Arrancada">
                       <button type="button" class="lab-pill ${conArrancada ? "is-active" : ""}" data-larr="1">Con arrancada</button>
                       <button type="button" class="lab-pill ${!conArrancada ? "is-active" : ""}" data-larr="0">Sin arrancada</button>
                     </div>`
                  : ""
              }
            </div>

            <div class="lab-stage">
              ${renderExploreVesselSvg(v, view, isDay, conArrancada)}
            </div>

            <div class="lab-views-bar" role="group" aria-label="Ángulo de visión">
              ${[
                { k: "bow", l: "Proa" },
                { k: "starboard", l: "Estribor" },
                { k: "port", l: "Babor" },
                { k: "stern", l: "Popa" }
              ]
                .map((vw) => `<button type="button" class="lab-view-btn ${view === vw.k ? "is-active" : ""}" data-lview="${vw.k}">${vw.l}</button>`)
                .join("")}
            </div>

            <div class="lab-explain-box">
              <strong>${esc(v.nombre)}:</strong> ${esc(v.nota)}
              ${isDay && v.dayShapes.every((s) => !s) ? "<br><em>Esta embarcación no exhibe marca diurna especial.</em>" : ""}
            </div>
          </div>
        `;

        container.querySelectorAll("[data-ltab]").forEach((b) =>
          b.addEventListener("click", () => {
            tab = b.dataset.ltab;
            render();
          })
        );
        container.querySelector("#lab-vessel-select")?.addEventListener("change", (e) => {
          vesselId = e.target.value;
          conArrancada = true;
          render();
        });
        container.querySelectorAll("[data-lday]").forEach((b) =>
          b.addEventListener("click", () => {
            isDay = b.dataset.lday === "day";
            render();
          })
        );
        container.querySelectorAll("[data-larr]").forEach((b) =>
          b.addEventListener("click", () => {
            conArrancada = b.dataset.larr === "1";
            render();
          })
        );
        container.querySelectorAll("[data-lview]").forEach((b) =>
          b.addEventListener("click", () => {
            view = b.dataset.lview;
            render();
          })
        );
        return;
      }

      // ---- MODO DESAFÍO ("ARMÁ EL BARCO") ----
      const isDayChallenge = challenge.mode === "day";
      const brushes = isDayChallenge
        ? [
            { k: "ball", lbl: "● Esfera" },
            { k: "diamond", lbl: "◆ Rombo" },
            { k: "cylinder", lbl: "▮ Cilindro" },
            { k: "cone_down", lbl: "▼ Cono abajo" },
            { k: "hourglass", lbl: "⧗ 2 Conos" },
            { k: "", lbl: "✕ Quitar" }
          ]
        : [
            { k: "W", lbl: "⚪ Blanca" },
            { k: "R", lbl: "🔴 Roja" },
            { k: "G", lbl: "🟢 Verde" },
            { k: "", lbl: "✕ Apagar" }
          ];

      const defs = `
        <defs>
          <linearGradient id="bsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${isDayChallenge ? "#bae6fd" : "#040b1d"}"/><stop offset="100%" stop-color="${isDayChallenge ? "#e0f2fe" : "#193b75"}"/></linearGradient>
          <linearGradient id="bsea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${isDayChallenge ? "#38bdf8" : "#071836"}"/><stop offset="100%" stop-color="${isDayChallenge ? "#0284c7" : "#020814"}"/></linearGradient>
          <radialGradient id="glowR"><stop offset="0%" stop-color="#fff0f0"/><stop offset="32%" stop-color="#ff2a2a"/><stop offset="68%" stop-color="#ff1a1a" stop-opacity="0.45"/><stop offset="100%" stop-color="#ff0000" stop-opacity="0"/></radialGradient>
          <radialGradient id="glowG"><stop offset="0%" stop-color="#ecfff3"/><stop offset="32%" stop-color="#18eb6b"/><stop offset="68%" stop-color="#00d856" stop-opacity="0.45"/><stop offset="100%" stop-color="#00c853" stop-opacity="0"/></radialGradient>
          <radialGradient id="glowW"><stop offset="0%" stop-color="#ffffff"/><stop offset="36%" stop-color="#fffbe6"/><stop offset="70%" stop-color="#ffe9a3" stop-opacity="0.45"/><stop offset="100%" stop-color="#ffd54f" stop-opacity="0"/></radialGradient>
        </defs>`;

      const slotsMeta = isDayChallenge
        ? [
            { key: "d0", cx: 260, cy: 64, label: "Posición 1 (arriba)" },
            { key: "d1", cx: 260, cy: 102, label: "Posición 2 (medio)" },
            { key: "d2", cx: 260, cy: 140, label: "Posición 3 (abajo)" }
          ]
        : [
            { key: "m0", cx: 260, cy: 62, label: "Palo arriba" },
            { key: "m1", cx: 260, cy: 96, label: "Palo medio" },
            { key: "m2", cx: 260, cy: 130, label: "Palo abajo" },
            { key: "left", cx: 214, cy: 188, label: "Costado izquierdo (estribor del barco)" },
            { key: "right", cx: 306, cy: 188, label: "Costado derecho (babor del barco)" }
          ];

      const slotsSvg = slotsMeta
        .map((s) => {
          const val = userSlots[s.key] || "";
          const ringColor = checked
            ? val === challenge.expected[s.key]
              ? "#22c55e"
              : "#ef4444"
            : isDayChallenge
              ? "#0f2942"
              : "#60a5fa";
          const inner = isDayChallenge ? dayShapeSvg(s.cx, s.cy, val) : lightSvgDot(s.cx, s.cy, val);
          return `
            <g class="lab-slot" data-slot="${s.key}" role="button" tabindex="0" aria-label="${s.label}">
              <circle cx="${s.cx}" cy="${s.cy}" r="18" fill="${isDayChallenge ? "rgba(255,255,255,0.5)" : "rgba(15,41,66,0.55)"}" stroke="${ringColor}" stroke-width="${checked ? 2.5 : 1.5}" stroke-dasharray="${val ? "none" : "4,3"}"/>
              ${inner}
            </g>`;
        })
        .join("");

      container.innerHTML = `
        <div class="lab-shell">
          <div class="lab-top">
            <div>
              <h4 class="lab-title">Desafío: Armá el barco</h4>
              <p class="lab-sub">Elegí un color o marca abajo y tocá los círculos sobre la silueta del barco para configurarlo.</p>
            </div>
            <div class="lab-mode-switch" role="tablist">
              <button type="button" class="lab-seg" data-ltab="explorar">Explorar 360°</button>
              <button type="button" class="lab-seg is-active" data-ltab="desafio">Desafío: Armá el barco</button>
            </div>
          </div>

          <div class="lab-challenge-head">
            <div>
              <span class="lab-badge">${isDayChallenge ? "☀️ Marca diurna" : "🌙 Luces de noche · Vista de Proa"}</span>
              <p class="lab-challenge-prompt">${esc(challenge.titulo)}</p>
            </div>
            <span class="lab-streak">🔥 Racha: ${streak}</span>
          </div>

          <div class="lab-palette" role="group" aria-label="Pincel de luces o marcas">
            ${brushes
              .map(
                (br) =>
                  `<button type="button" class="lab-brush ${activeBrush === br.k ? "is-active" : ""}" data-brush="${br.k}">${br.lbl}</button>`
              )
              .join("")}
          </div>

          <div class="lab-stage">
            <svg class="lab-vessel-svg" viewBox="0 0 520 280" role="img">
              ${defs}
              <rect width="520" height="218" fill="url(#bsky)"/>
              <rect y="218" width="520" height="62" fill="url(#bsea)"/>
              <g fill="${isDayChallenge ? "#334155" : "#060d1c"}" stroke="${isDayChallenge ? "#0f172a" : "#1e3a5f"}" stroke-width="1.2">
                <path d="M212,220 L220,186 L232,172 L288,172 L300,186 L308,220 Z"/>
                <rect x="234" y="148" width="52" height="24" rx="3"/>
                <line x1="260" y1="148" x2="260" y2="44" stroke="${isDayChallenge ? "#0f172a" : "#142749"}" stroke-width="4"/>
              </g>
              ${slotsSvg}
              <text x="260" y="254" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="700" fill="${isDayChallenge ? "#0f2942" : "#93c5fd"}">Tocá los círculos en la silueta para colocar o quitar</text>
            </svg>
          </div>

          <div class="lab-actions-row">
            ${
              !checked
                ? `<button type="button" id="lab-check-btn" class="btn btn-primary">Verificar armado &#10003;</button>
                   <button type="button" id="lab-clear-btn" class="btn btn-outline">Limpiar</button>`
                : `<button type="button" id="lab-next-btn" class="btn btn-primary">Siguiente desafío &rarr;</button>
                   ${!lastOk ? `<button type="button" id="lab-sol-btn" class="btn btn-outline">Ver solución correcta</button>` : ""}`
            }
          </div>

          ${
            checked
              ? `<div class="quiz-feedback ${lastOk ? "is-correct" : "is-wrong"}" style="margin-top:0.9rem;">
                   <p class="quiz-feedback-titulo">${lastOk ? "✓ ¡Armado perfecto!" : "✕ Faltó o sobró algún elemento (los círculos rojos marcan la diferencia)"}</p>
                   <p class="quiz-feedback-texto">${esc(challenge.exp)}</p>
                 </div>`
              : `<p class="lab-hint">💡 Pista: ${esc(challenge.pista)}</p>`
          }
        </div>
      `;

      container.querySelectorAll("[data-ltab]").forEach((b) =>
        b.addEventListener("click", () => {
          tab = b.dataset.ltab;
          render();
        })
      );
      container.querySelectorAll("[data-brush]").forEach((b) =>
        b.addEventListener("click", () => {
          activeBrush = b.dataset.brush;
          render();
        })
      );
      container.querySelectorAll("[data-slot]").forEach((g) => {
        const applySlot = () => {
          if (checked) return;
          const k = g.dataset.slot;
          userSlots[k] = userSlots[k] === activeBrush ? "" : activeBrush;
          render();
        };
        g.addEventListener("click", applySlot);
        g.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            applySlot();
          }
        });
      });

      container.querySelector("#lab-clear-btn")?.addEventListener("click", () => {
        resetChallenge(false);
        render();
      });
      container.querySelector("#lab-check-btn")?.addEventListener("click", () => {
        // Normalize vertical order equivalence for 1 or 2 identical lights on mast? Keep exact top-down or allow flexible mast slots if same sequence!
        const keys = Object.keys(challenge.expected);
        let ok = keys.every((k) => (userSlots[k] || "") === challenge.expected[k]);
        // Also accept vertically shifted mast lights/shapes as long as the exact non-empty sequence matches top-to-bottom!
        if (!ok && challenge.mode === "day") {
          const uSeq = [userSlots.d0, userSlots.d1, userSlots.d2].filter(Boolean).join("|");
          const eSeq = [challenge.expected.d0, challenge.expected.d1, challenge.expected.d2].filter(Boolean).join("|");
          ok = uSeq === eSeq;
        } else if (!ok && challenge.mode === "night_bow") {
          const uSeq = [userSlots.m0, userSlots.m1, userSlots.m2].filter(Boolean).join("|");
          const eSeq = [challenge.expected.m0, challenge.expected.m1, challenge.expected.m2].filter(Boolean).join("|");
          ok = uSeq === eSeq && (userSlots.left || "") === challenge.expected.left && (userSlots.right || "") === challenge.expected.right;
        }
        checked = true;
        lastOk = ok;
        streak = ok ? streak + 1 : 0;
        render();
      });
      container.querySelector("#lab-sol-btn")?.addEventListener("click", () => {
        userSlots = { ...challenge.expected };
        render();
      });
      container.querySelector("#lab-next-btn")?.addEventListener("click", () => {
        resetChallenge(true);
        render();
      });
    }

    render();
    activeCleanup = () => {};
  }

  // ============================================================================
  // LAB 2: SEÑALES ACÚSTICAS — AUDIO REAL WEB AUDIO API + QUIZ DE OÍDO
  // ============================================================================
  const SOUND_SIGNALS = [
    { id: "s-est", grupo: "Maniobra a la vista", nombre: "Caigo a estribor", patron: "· (1 corta)", seq: ["S"], exp: "Regla 34(a): 1 pitada corta (~1 s) indica 'Caigo a estribor'." },
    { id: "s-bab", grupo: "Maniobra a la vista", nombre: "Caigo a babor", patron: "· · (2 cortas)", seq: ["S", "S"], exp: "Regla 34(a): 2 pitadas cortas indican 'Caigo a babor'." },
    { id: "s-atras", grupo: "Maniobra a la vista", nombre: "Estoy dando atrás", patron: "· · · (3 cortas)", seq: ["S", "S", "S"], exp: "Regla 34(a): 3 pitadas cortas indican 'Estoy dando atrás'." },
    { id: "s-duda", grupo: "Maniobra a la vista", nombre: "Duda / peligro de abordaje", patron: "· · · · · (5 cortas rápidas)", seq: ["S", "S", "S", "S", "S"], exp: "Regla 34(d): 5 o más pitadas cortas y rápidas advierten duda sobre la maniobra o peligro de choque." },
    { id: "s-recodo", grupo: "Canal angosto", nombre: "Recodo sin visibilidad", patron: "— (1 larga)", seq: ["L"], exp: "Regla 34(e): al acercarse a un recodo sin visibilidad se toca 1 pitada larga (4–6 s), contestada con otra larga." },
    { id: "s-adel-est", grupo: "Canal angosto", nombre: "Sobrepaso por estribor", patron: "— — · (2 largas + 1 corta)", seq: ["L", "L", "S"], exp: "Regla 34(c): 2 largas + 1 corta = 'Pretendo alcanzarlo por su banda de estribor'." },
    { id: "s-adel-bab", grupo: "Canal angosto", nombre: "Sobrepaso por babor", patron: "— — · · (2 largas + 2 cortas)", seq: ["L", "L", "S", "S"], exp: "Regla 34(c): 2 largas + 2 cortas = 'Pretendo alcanzarlo por su banda de babor'." },
    { id: "s-conf", grupo: "Canal angosto", nombre: "Conformidad de sobrepaso (C)", patron: "— · — · (larga-corta-larga-corta)", seq: ["L", "S", "L", "S"], exp: "Regla 34(c): el buque alcanzado responde con la letra C en Morse (— · — ·) confirmando que es seguro pasar." },
    { id: "s-niebla-mec", grupo: "Visibilidad reducida", nombre: "Mecánico con arrancada (niebla)", patron: "— (1 larga cada ≤ 2 min)", seq: ["L"], exp: "Regla 35(a): buque a motor en navegación con arrancada emite 1 pitada larga cada ≤ 2 min." },
    { id: "s-niebla-parado", grupo: "Visibilidad reducida", nombre: "Mecánico parado sin arrancada", patron: "— — (2 largas cada ≤ 2 min)", seq: ["L", "L"], exp: "Regla 35(b): buque a motor en navegación pero parado sin arrancada emite 2 pitadas largas seguidas cada ≤ 2 min." },
    { id: "s-niebla-esp", grupo: "Visibilidad reducida", nombre: "Vela / Pesca / NUC / RAM / CBD / Remolcador", patron: "— · · (1 larga + 2 cortas)", seq: ["L", "S", "S"], exp: "Regla 35(c): 1 pitada larga + 2 cortas cada ≤ 2 min corresponde a veleros, pesqueros, remolcadores, NUC, RAM y CBD." },
    { id: "s-niebla-rem", grupo: "Visibilidad reducida", nombre: "Buque remolcado (en niebla)", patron: "— · · · (1 larga + 3 cortas)", seq: ["L", "S", "S", "S"], exp: "Regla 35(e): el remolcado tripulado contesta enseguida después del remolcador con 1 larga + 3 cortas." },
    { id: "s-niebla-fond", grupo: "Visibilidad reducida", nombre: "Buque fondeado < 100 m (niebla)", patron: "🔔 Repique rápido de campana (~5 s)", seq: ["BELL"], exp: "Regla 35(g): repique rápido de campana durante ~5 segundos cada ≤ 1 minuto." },
    { id: "s-niebla-var", grupo: "Visibilidad reducida", nombre: "Buque varado (niebla)", patron: "🔔🔔🔔 + Repique + 🔔🔔🔔", seq: ["B3", "BELL", "B3"], exp: "Regla 35(h): 3 golpes claros de campana antes y 3 después del repique rápido." },
    { id: "s-niebla-prac", grupo: "Visibilidad reducida", nombre: "Identificación de Práctico (niebla)", patron: "· · · · (4 cortas)", seq: ["S", "S", "S", "S"], exp: "Regla 35(k): una embarcación de práctico puede sumar 4 pitadas cortas de identificación." }
  ];

  function createHornEngine() {
    let ctx = null;
    let timers = [];
    let activeNodes = [];

    function ensureCtx() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) ctx = new AC();
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      return ctx;
    }

    function stopAll() {
      timers.forEach((t) => window.clearTimeout(t));
      timers = [];
      activeNodes.forEach((n) => {
        try {
          n.stop();
        } catch {}
      });
      activeNodes = [];
    }

    function playHornTone(durSec) {
      const c = ensureCtx();
      if (!c) return;
      const now = c.currentTime;
      const gain = c.createGain();
      const filter = c.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(520, now);

      const o1 = c.createOscillator();
      const o2 = c.createOscillator();
      o1.type = "sawtooth";
      o2.type = "triangle";
      o1.frequency.setValueAtTime(185, now);
      o2.frequency.setValueAtTime(233, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.04);
      gain.gain.setValueAtTime(0.22, now + Math.max(0.06, durSec - 0.06));
      gain.gain.exponentialRampToValueAtTime(0.001, now + durSec);

      o1.connect(filter);
      o2.connect(filter);
      filter.connect(gain);
      gain.connect(c.destination);
      o1.start(now);
      o2.start(now);
      o1.stop(now + durSec + 0.02);
      o2.stop(now + durSec + 0.02);
      activeNodes.push(o1, o2);
    }

    function playBellHit(delaySec = 0, vol = 0.18) {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime + delaySec;
      const freqs = [880, 1345, 2110];
      freqs.forEach((f, idx) => {
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(vol / (idx + 1), t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.45);
        osc.connect(g);
        g.connect(c.destination);
        osc.start(t);
        osc.stop(t + 0.48);
        activeNodes.push(osc);
      });
    }

    function playSequence(seq, onStep, onDone) {
      stopAll();
      let offsetMs = 0;
      seq.forEach((token, idx) => {
        const startAt = offsetMs;
        let durMs = 450;
        if (token === "S") durMs = 460;
        else if (token === "L") durMs = 1550;
        else if (token === "BELL") durMs = 1750;
        else if (token === "B3") durMs = 1050;

        timers.push(
          window.setTimeout(() => {
            if (onStep) onStep(idx, token);
            if (token === "S") playHornTone(0.42);
            else if (token === "L") playHornTone(1.48);
            else if (token === "BELL") {
              for (let k = 0; k < 10; k++) playBellHit(k * 0.16, 0.16);
            } else if (token === "B3") {
              playBellHit(0, 0.24);
              playBellHit(0.35, 0.24);
              playBellHit(0.7, 0.24);
            }
          }, startAt)
        );
        offsetMs += durMs + 260;
      });
      timers.push(
        window.setTimeout(() => {
          if (onDone) onDone();
        }, offsetMs)
      );
    }

    return { playSequence, stopAll };
  }

  function mountAcusticasLab(container) {
    const engine = createHornEngine();
    let tab = "biblioteca"; // "biblioteca" | "quiz"
    let playingId = null;
    let activeStep = -1;

    // Quiz state (avoid ambiguity between s-recodo and s-niebla-mec which share 1 long blast!)
    const quizPool = SOUND_SIGNALS.filter((s) => s.id !== "s-recodo");
    let quizTarget = pickRandom(quizPool);
    let quizOptions = [];
    let quizChoice = null;
    let quizStreak = 0;

    function buildQuizRound() {
      quizTarget = pickRandom(quizPool, quizTarget?.id);
      const others = shuffle(quizPool.filter((s) => s.id !== quizTarget.id)).slice(0, 3);
      quizOptions = shuffle([quizTarget, ...others]);
      quizChoice = null;
      activeStep = -1;
    }
    buildQuizRound();

    function renderVisualizer(seq) {
      return `<div class="lab-sound-viz">
        ${seq
          .map((tk, idx) => {
            const cls = `lab-pulse ${tk === "L" || tk === "BELL" ? "is-long" : ""} ${idx === activeStep ? "is-lit" : ""}`;
            const sym = tk === "S" ? "•" : tk === "L" ? "—" : tk === "BELL" ? "🔔~" : "🔔🔔🔔";
            return `<span class="${cls}">${sym}</span>`;
          })
          .join("")}
      </div>`;
    }

    function render() {
      if (tab === "biblioteca") {
        container.innerHTML = `
          <div class="lab-shell">
            <div class="lab-top">
              <div>
                <h4 class="lab-title">Bocina y Campana Reales + Quiz Auditivo</h4>
                <p class="lab-sub">Tocá cualquier señal para escucharla con audio sintetizado en vivo (pitadas escaladas para practicar ágil; reglamentariamente corta = ~1 s, larga = 4–6 s).</p>
              </div>
              <div class="lab-mode-switch" role="tablist">
                <button type="button" class="lab-seg is-active" data-atab="biblioteca">🔊 Biblioteca sonora</button>
                <button type="button" class="lab-seg" data-atab="quiz">🎧 Quiz de oído</button>
              </div>
            </div>

            <div class="lab-sound-grid">
              ${SOUND_SIGNALS.map((s) => {
                const isPl = playingId === s.id;
                return `<div class="lab-sound-card ${isPl ? "is-playing" : ""}">
                  <div class="lab-sound-meta">
                    <span class="lab-badge">${esc(s.grupo)}</span>
                    <strong>${esc(s.nombre)}</strong>
                    <small>${esc(s.patron)}</small>
                  </div>
                  ${isPl ? renderVisualizer(s.seq) : ""}
                  <button type="button" class="lab-play-btn" data-play="${s.id}">
                    ${isPl ? "■ Detener" : "▶ Escuchar"}
                  </button>
                </div>`;
              }).join("")}
            </div>
          </div>
        `;

        container.querySelectorAll("[data-atab]").forEach((b) =>
          b.addEventListener("click", () => {
            engine.stopAll();
            playingId = null;
            tab = b.dataset.atab;
            render();
          })
        );
        container.querySelectorAll("[data-play]").forEach((b) =>
          b.addEventListener("click", () => {
            const id = b.dataset.play;
            if (playingId === id) {
              engine.stopAll();
              playingId = null;
              activeStep = -1;
              render();
              return;
            }
            const sig = SOUND_SIGNALS.find((x) => x.id === id);
            if (!sig) return;
            playingId = id;
            activeStep = 0;
            render();
            engine.playSequence(
              sig.seq,
              (stepIdx) => {
                activeStep = stepIdx;
                render();
              },
              () => {
                playingId = null;
                activeStep = -1;
                render();
              }
            );
          })
        );
        return;
      }

      // ---- QUIZ DE OÍDO ----
      const answered = quizChoice !== null;
      const isCorrect = answered && quizChoice === quizTarget.id;

      container.innerHTML = `
        <div class="lab-shell">
          <div class="lab-top">
            <div>
              <h4 class="lab-title">Quiz de Oído — Señales Acústicas</h4>
              <p class="lab-sub">Reproducí la señal oculta y elegí qué maniobra o buque la emite.</p>
            </div>
            <div class="lab-mode-switch" role="tablist">
              <button type="button" class="lab-seg" data-atab="biblioteca">🔊 Biblioteca sonora</button>
              <button type="button" class="lab-seg is-active" data-atab="quiz">🎧 Quiz de oído</button>
            </div>
          </div>

          <div class="lab-challenge-head">
            <span class="lab-badge">Contexto: ${esc(quizTarget.grupo)}</span>
            <span class="lab-streak">🔥 Racha: ${quizStreak}</span>
          </div>

          <div class="lab-audio-player-box">
            <button type="button" id="lab-quiz-play" class="btn btn-primary">
              ${playingId === "quiz" ? "🔊 Sonando..." : "▶ Reproducir señal misteriosa"}
            </button>
            ${playingId === "quiz" || answered ? renderVisualizer(quizTarget.seq) : `<p class="lab-hint" style="margin:0.6rem 0 0;">Tocá reproducir las veces que necesites para reconocer el ritmo.</p>`}
          </div>

          <div class="lab-quiz-opts">
            ${quizOptions
              .map((op) => {
                let cls = "quiz-opcion-btn";
                if (answered) {
                  if (op.id === quizTarget.id) cls += " is-correct";
                  else if (op.id === quizChoice) cls += " is-wrong";
                  else cls += " is-dimmed";
                }
                return `<button type="button" class="${cls}" data-qopt="${op.id}" ${answered ? "disabled" : ""}>
                  <span class="quiz-opcion-text">${esc(op.nombre)}</span>
                </button>`;
              })
              .join("")}
          </div>

          ${
            answered
              ? `<div class="quiz-feedback ${isCorrect ? "is-correct" : "is-wrong"}" style="margin-top:0.9rem;">
                   <p class="quiz-feedback-titulo">${isCorrect ? "✓ ¡Oído afinado!" : `✕ Era: ${esc(quizTarget.nombre)} (${esc(quizTarget.patron)})`}</p>
                   <p class="quiz-feedback-texto">${esc(quizTarget.exp)}</p>
                 </div>
                 <div class="lab-actions-row">
                   <button type="button" id="lab-quiz-next" class="btn btn-primary">Siguiente señal &rarr;</button>
                 </div>`
              : ""
          }
        </div>
      `;

      container.querySelectorAll("[data-atab]").forEach((b) =>
        b.addEventListener("click", () => {
          engine.stopAll();
          playingId = null;
          tab = b.dataset.atab;
          render();
        })
      );
      container.querySelector("#lab-quiz-play")?.addEventListener("click", () => {
        playingId = "quiz";
        activeStep = 0;
        render();
        engine.playSequence(
          quizTarget.seq,
          (stepIdx) => {
            activeStep = stepIdx;
            render();
          },
          () => {
            playingId = null;
            activeStep = -1;
            render();
          }
        );
      });
      container.querySelectorAll("[data-qopt]").forEach((b) =>
        b.addEventListener("click", () => {
          if (answered) return;
          quizChoice = b.dataset.qopt;
          quizStreak = quizChoice === quizTarget.id ? quizStreak + 1 : 0;
          render();
        })
      );
      container.querySelector("#lab-quiz-next")?.addEventListener("click", () => {
        engine.stopAll();
        playingId = null;
        buildQuizRound();
        render();
      });
    }

    render();
    activeCleanup = () => engine.stopAll();
  }

  // ============================================================================
  // LAB 3: BALIZAMIENTO IALA B — BOYAS DESTELLANDO EN VIVO
  // ============================================================================
  // pattern: array of [colorOrEmpty, durationMs]
  const BUOYS = [
    {
      id: "lat-est",
      nombre: "Lateral de Estribor (IALA B)",
      ritmo: "Fl R (roja destellante)",
      img: "assets/boyas/boya-01-estribor.svg",
      pattern: [["R", 450], ["", 1450]],
      accionEntrando: "Dejarla a tu ESTRIBOR (derecha)",
      accionSaliendo: "Dejarla a tu BABOR (izquierda)",
      usaSentido: true,
      exp: "En IALA Región B (Argentina), las boyas rojas (cónicas, número par) se dejan a estribor entrando desde el mar, y a babor saliendo."
    },
    {
      id: "lat-bab",
      nombre: "Lateral de Babor (IALA B)",
      ritmo: "Fl G (verde destellante)",
      img: "assets/boyas/boya-02-babor.svg",
      pattern: [["G", 450], ["", 1450]],
      accionEntrando: "Dejarla a tu BABOR (izquierda)",
      accionSaliendo: "Dejarla a tu ESTRIBOR (derecha)",
      usaSentido: true,
      exp: "En IALA B, las boyas verdes (cilíndricas, número impar) se dejan a babor entrando desde el mar, y a estribor saliendo."
    },
    {
      id: "bif-bab",
      nombre: "Bifurcación · Canal preferido a Babor",
      ritmo: "Fl(2+1) R (roja 2+1)",
      img: "assets/boyas/boya-03-bifurcacion-babor.svg",
      pattern: [["R", 280], ["", 260], ["R", 280], ["", 780], ["R", 280], ["", 1400]],
      accionEntrando: "Canal principal a BABOR (dejar boya a estribor)",
      accionSaliendo: "Dejar boya a babor para seguir el principal",
      usaSentido: true,
      exp: "Roja con franja verde y luz roja Fl(2+1): entrando la dejás a estribor (como roja), así que el canal preferido queda a tu BABOR."
    },
    {
      id: "bif-est",
      nombre: "Bifurcación · Canal preferido a Estribor",
      ritmo: "Fl(2+1) G (verde 2+1)",
      img: "assets/boyas/boya-04-bifurcacion-estribor.svg",
      pattern: [["G", 280], ["", 260], ["G", 280], ["", 780], ["G", 280], ["", 1400]],
      accionEntrando: "Canal principal a ESTRIBOR (dejar boya a babor)",
      accionSaliendo: "Dejar boya a estribor para seguir el principal",
      usaSentido: true,
      exp: "Verde con franja roja y luz verde Fl(2+1): entrando la dejás a babor (como verde), así que el canal preferido queda a tu ESTRIBOR."
    },
    {
      id: "card-n",
      nombre: "Cardinal Norte",
      ritmo: "Q W (blanca rápida continua)",
      img: "assets/boyas/boya-05-cardinal-norte.svg",
      pattern: [["W", 220], ["", 240]],
      accionEntrando: "Pasar por el NORTE de la boya",
      usaSentido: false,
      exp: "Cardinal Norte: luz blanca centelleante continua sin pausa. Las aguas seguras están al Norte."
    },
    {
      id: "card-e",
      nombre: "Cardinal Este",
      ritmo: "Q(3) W (3 destellos blancos)",
      img: "assets/boyas/boya-06-cardinal-este.svg",
      pattern: [["W", 220], ["", 210], ["W", 220], ["", 210], ["W", 220], ["", 1450]],
      accionEntrando: "Pasar por el ESTE de la boya",
      usaSentido: false,
      exp: "Cardinal Este: grupos de 3 destellos blancos (como las 3 en el reloj). Las aguas seguras están al Este."
    },
    {
      id: "card-s",
      nombre: "Cardinal Sur",
      ritmo: "Q(6)+LFl W (6 rápidos + 1 largo)",
      img: "assets/boyas/boya-07-cardinal-sur.svg",
      pattern: [
        ["W", 180], ["", 170], ["W", 180], ["", 170], ["W", 180], ["", 170],
        ["W", 180], ["", 170], ["W", 180], ["", 170], ["W", 180], ["", 200],
        ["W", 950], ["", 1400]
      ],
      accionEntrando: "Pasar por el SUR de la boya",
      usaSentido: false,
      exp: "Cardinal Sur: 6 destellos rápidos + 1 destello largo blanco (las 6 del reloj + largo). Pasar por el Sur."
    },
    {
      id: "card-o",
      nombre: "Cardinal Oeste",
      ritmo: "Q(9) W (9 destellos blancos)",
      img: "assets/boyas/boya-08-cardinal-oeste.svg",
      pattern: [
        ["W", 160], ["", 150], ["W", 160], ["", 150], ["W", 160], ["", 150],
        ["W", 160], ["", 150], ["W", 160], ["", 150], ["W", 160], ["", 150],
        ["W", 160], ["", 150], ["W", 160], ["", 150], ["W", 160], ["", 1450]
      ],
      accionEntrando: "Pasar por el OESTE de la boya",
      usaSentido: false,
      exp: "Cardinal Oeste: grupos de 9 destellos rápidos blancos (como las 9 del reloj). Pasar por el Oeste."
    },
    {
      id: "pel-ais",
      nombre: "Peligro Aislado",
      ritmo: "Fl(2) W (2 destellos blancos)",
      img: "assets/boyas/boya-09-peligro-aislado.svg",
      pattern: [["W", 300], ["", 300], ["W", 300], ["", 1600]],
      accionEntrando: "Peligro puntual debajo · pasar bien abierto",
      usaSentido: false,
      exp: "Peligro Aislado: 2 destellos blancos Fl(2)W (igual que sus 2 esferas negras). Rodeada de aguas navegables."
    },
    {
      id: "aguas-seg",
      nombre: "Aguas Seguras (Recalada)",
      ritmo: "Mo(A) W (Morse 'A': · —)",
      img: "assets/boyas/boya-10-aguas-seguras.svg",
      pattern: [["W", 280], ["", 280], ["W", 950], ["", 1500]],
      accionEntrando: "Aguas navegables alrededor (recalada / eje)",
      usaSentido: false,
      exp: "Aguas Seguras: luz blanca Isofase, Ocultación, Destello Largo o letra 'A' en Morse (corto–largo)."
    },
    {
      id: "especial",
      nombre: "Marca Especial",
      ritmo: "Fl Y (amarilla destellante)",
      img: "assets/boyas/boya-11-especial.svg",
      pattern: [["Y", 420], ["", 1280]],
      accionEntrando: "Consultar la carta (regatas, cables, tomas)",
      usaSentido: false,
      exp: "Marca Especial: cuerpo amarillo, tope en X y luz amarilla. Indica un área especial detallada en la carta."
    },
    {
      id: "nuevo-pel",
      nombre: "Nuevo Peligro (Emergencia)",
      ritmo: "Al B/Y (azul y amarilla alterna 1 s)",
      img: "assets/boyas/boya-12-nuevo-peligro.svg",
      pattern: [["B", 650], ["", 250], ["Y", 650], ["", 250]],
      accionEntrando: "Obstáculo recién hundido sin cartografiar",
      usaSentido: false,
      exp: "Boya de Nuevo Peligro: luz alterna azul y amarilla cada 1 segundo (franjas verticales azules y amarillas)."
    }
  ];

  function mountBoyasLab(container) {
    let tab = "explorar"; // "explorar" | "quiz"
    let selectedId = BUOYS[4].id; // Start on Cardinal Norte (super visual!)
    let showDay = false;
    let timerId = null;

    // Quiz
    let target = pickRandom(BUOYS);
    let entrando = true;
    let options = [];
    let choice = null;
    let streak = 0;

    function stopFlash() {
      if (timerId) {
        window.clearTimeout(timerId);
        timerId = null;
      }
    }

    function startFlash(buoy, lampEl) {
      stopFlash();
      if (!buoy || !lampEl) return;
      let idx = 0;
      function tick() {
        if (!document.body.contains(lampEl)) {
          stopFlash();
          return;
        }
        const [color, dur] = buoy.pattern[idx];
        lampEl.dataset.color = color || "off";
        idx = (idx + 1) % buoy.pattern.length;
        timerId = window.setTimeout(tick, dur);
      }
      tick();
    }

    function buildQuiz() {
      target = pickRandom(BUOYS, target?.id);
      entrando = Math.random() < 0.65;
      const distractors = shuffle(BUOYS.filter((b) => b.id !== target.id)).slice(0, 3);
      options = shuffle([target, ...distractors]);
      choice = null;
    }
    buildQuiz();

    function render() {
      stopFlash();
      if (tab === "explorar") {
        const b = BUOYS.find((x) => x.id === selectedId) || BUOYS[0];
        container.innerHTML = `
          <div class="lab-shell">
            <div class="lab-top">
              <div>
                <h4 class="lab-title">Simulador Nocturno de Boyas IALA Región B</h4>
                <p class="lab-sub">Mirá el ritmo real de destellos en vivo en la oscuridad, o pasá al Quiz nocturno para entrenar reconocimiento real.</p>
              </div>
              <div class="lab-mode-switch" role="tablist">
                <button type="button" class="lab-seg is-active" data-btab="explorar">💡 Ver destellos</button>
                <button type="button" class="lab-seg" data-btab="quiz">🌙 Quiz nocturno</button>
              </div>
            </div>

            <div class="lab-controls-row">
              <label class="lab-select-wrap">
                <span>Boya IALA B</span>
                <select id="lab-buoy-select" class="lab-select">
                  ${BUOYS.map((it) => `<option value="${it.id}" ${it.id === selectedId ? "selected" : ""}>${esc(it.nombre)}</option>`).join("")}
                </select>
              </label>
              <button type="button" id="lab-buoy-day" class="lab-pill ${showDay ? "is-active" : ""}">
                ${showDay ? "☀️ Ocultar dibujo diurno" : "☀️ Ver boya de día"}
              </button>
            </div>

            <div class="lab-buoy-stage">
              <div class="lab-buoy-night-box">
                <div id="lab-buoy-lamp" class="lab-buoy-lamp" data-color="off" aria-label="Luz de boya destellando"></div>
                <div class="lab-buoy-silhouette"></div>
                <span class="lab-buoy-ritmo-tag">${esc(b.ritmo)}</span>
              </div>
              ${
                showDay
                  ? `<div class="lab-buoy-day-box"><img src="${esc(b.img)}" alt="${esc(b.nombre)}"></div>`
                  : ""
              }
            </div>

            <div class="lab-explain-box">
              <strong>${esc(b.nombre)}:</strong> ${esc(b.exp)}
              <br><strong>Entrando:</strong> ${esc(b.accionEntrando)}${b.usaSentido ? ` &middot; <strong>Saliendo:</strong> ${esc(b.accionSaliendo)}` : ""}
            </div>
          </div>
        `;

        startFlash(b, container.querySelector("#lab-buoy-lamp"));
        container.querySelectorAll("[data-btab]").forEach((btn) =>
          btn.addEventListener("click", () => {
            tab = btn.dataset.btab;
            render();
          })
        );
        container.querySelector("#lab-buoy-select")?.addEventListener("change", (e) => {
          selectedId = e.target.value;
          render();
        });
        container.querySelector("#lab-buoy-day")?.addEventListener("click", () => {
          showDay = !showDay;
          render();
        });
        return;
      }

      // ---- QUIZ NOCTURNO ----
      const answered = choice !== null;
      const ok = answered && choice === target.id;
      const sentidoTxt = target.usaSentido
        ? entrando
          ? "Estás ENTRANDO desde el mar hacia puerto"
          : "Estás SALIENDO desde puerto hacia el mar"
        : "Observá el color y contá los destellos en el horizonte";

      container.innerHTML = `
        <div class="lab-shell">
          <div class="lab-top">
            <div>
              <h4 class="lab-title">Quiz Nocturno de Balizamiento IALA B</h4>
              <p class="lab-sub">Identificá la boya únicamente por su luz y su ritmo de destellos en vivo.</p>
            </div>
            <div class="lab-mode-switch" role="tablist">
              <button type="button" class="lab-seg" data-btab="explorar">💡 Ver destellos</button>
              <button type="button" class="lab-seg is-active" data-btab="quiz">🌙 Quiz nocturno</button>
            </div>
          </div>

          <div class="lab-challenge-head">
            <span class="lab-badge">${esc(sentidoTxt)}</span>
            <span class="lab-streak">🔥 Racha: ${streak}</span>
          </div>

          <div class="lab-buoy-stage">
            <div class="lab-buoy-night-box">
              <div id="lab-buoy-lamp" class="lab-buoy-lamp" data-color="off"></div>
              <div class="lab-buoy-silhouette"></div>
              <span class="lab-buoy-ritmo-tag">${answered ? esc(target.ritmo) : "Contá los destellos..."}</span>
            </div>
            ${answered ? `<div class="lab-buoy-day-box"><img src="${esc(target.img)}" alt="${esc(target.nombre)}"></div>` : ""}
          </div>

          <div class="lab-quiz-opts">
            ${options
              .map((op) => {
                let cls = "quiz-opcion-btn";
                if (answered) {
                  if (op.id === target.id) cls += " is-correct";
                  else if (op.id === choice) cls += " is-wrong";
                  else cls += " is-dimmed";
                }
                const accion = op.usaSentido && !entrando ? op.accionSaliendo : op.accionEntrando;
                return `<button type="button" class="${cls}" data-bopt="${op.id}" ${answered ? "disabled" : ""}>
                  <span class="quiz-opcion-text"><strong>${esc(op.nombre)}</strong><br><small style="opacity:0.85;">${esc(accion)}</small></span>
                </button>`;
              })
              .join("")}
          </div>

          ${
            answered
              ? `<div class="quiz-feedback ${ok ? "is-correct" : "is-wrong"}" style="margin-top:0.9rem;">
                   <p class="quiz-feedback-titulo">${ok ? "✓ ¡Correcto!" : `✕ Era ${esc(target.nombre)} (${esc(target.ritmo)})`}</p>
                   <p class="quiz-feedback-texto">${esc(target.exp)}</p>
                 </div>
                 <div class="lab-actions-row">
                   <button type="button" id="lab-buoy-next" class="btn btn-primary">Siguiente boya &rarr;</button>
                 </div>`
              : ""
          }
        </div>
      `;

      startFlash(target, container.querySelector("#lab-buoy-lamp"));
      container.querySelectorAll("[data-btab]").forEach((btn) =>
        btn.addEventListener("click", () => {
          tab = btn.dataset.btab;
          render();
        })
      );
      container.querySelectorAll("[data-bopt]").forEach((btn) =>
        btn.addEventListener("click", () => {
          if (answered) return;
          choice = btn.dataset.bopt;
          streak = choice === target.id ? streak + 1 : 0;
          render();
        })
      );
      container.querySelector("#lab-buoy-next")?.addEventListener("click", () => {
        buildQuiz();
        render();
      });
    }

    render();
    activeCleanup = stopFlash;
  }

  // ============================================================================
  // LAB 4: RIPA — ENTRENADOR DE REFLEJO RÁPIDO (DERECHOS DE PASO)
  // ============================================================================
  const RIPA_DRILLS = [
    { id: "r1", img: "assets/ripa/sit-01-vuelta-encontrada.svg", prompt: "Dos barcos a motor de vuelta encontrada.", ans: "ESTRIBOR", exp: "Regla 14: de proa entre buques mecánicos, ambos caen a estribor para pasarse babor con babor." },
    { id: "r2", img: "assets/ripa/sit-02-cruce-motor.svg", prompt: "Dos barcos a motor se cruzan.", ans: "B", exp: "Regla 15: A ve a B por su banda de estribor, así que A cede y tiene paso B." },
    { id: "r3", img: "assets/ripa/sit-03-vela-vs-motor.svg", prompt: "Motor (A) frente a Velero (B).", ans: "B", exp: "Regla 18: un barco a motor siempre cede el paso a un velero que navega solo a vela." },
    { id: "r4", img: "assets/ripa/sit-04-vela-distinta-amura-cenida.svg", prompt: "Dos veleros en ceñida con distinta amura.", ans: "B", exp: "Regla 12: B recibe el viento por estribor (vela a babor) y A por babor → pasa B." },
    { id: "r5", img: "assets/ripa/sit-05-vela-misma-amura.svg", prompt: "Dos veleros en la misma amura.", ans: "B", exp: "Regla 12: en la misma amura cede el de barlovento (A) y tiene paso el de sotavento (B)." },
    { id: "r6", img: "assets/ripa/sit-06-vela-distinta-amura-popa.svg", prompt: "Dos veleros en popa/aleta (mirá de qué lado llevan la vela).", ans: "B", exp: "Regla 12: B lleva la vela sobre su babor → recibe el viento por estribor → tiene paso B." },
    { id: "r7", img: "assets/ripa/sit-07-buque-alcanza.svg", prompt: "El velero A alcanza por la popa al motor B.", ans: "B", exp: "Regla 13: todo barco que alcanza por popa cede, incluso un velero alcanzando a una lancha a motor." },
    { id: "r8", img: "assets/ripa/sit-08-vela-vs-nuc.svg", prompt: "Velero A frente a barco B con 2 esferas negras.", ans: "B", exp: "Regla 18: 2 esferas negras = Sin Gobierno (NUC), tiene paso sobre el velero A." },
    { id: "r9", img: "assets/ripa/sit-09-vela-vs-cbd.svg", prompt: "Velero A frente a barco B con 1 cilindro negro.", ans: "B", exp: "Regla 18: 1 cilindro negro = Restringido por su Calado (CBD), el velero A no debe estorbarlo." },
    { id: "r10", img: "assets/ripa/sit-10-vela-vs-remolque.svg", prompt: "Velero A frente a convoy de remolque B.", ans: "B", exp: "Un remolque con maniobra restringida tiene paso sobre el velero A (nunca cruzar entre remolcador y remolcado)." },
    { id: "r11", img: "assets/ripa/sit-11-vela-vs-pesca.svg", prompt: "Velero A frente a barco B con dos conos por sus puntas.", ans: "B", exp: "Regla 18: dos conos por sus vértices = Pesca en faena, tiene paso sobre el velero A." },
    { id: "r12", img: "assets/ripa/sit-12-canal-angosto.svg", prompt: "Velero A intenta cruzar un canal angosto con mercante B.", ans: "B", exp: "Regla 9: veleros y menores de 20 m nunca deben estorbar a un buque restringido al canal." },
    { id: "r13", img: "assets/ripa/sit-13-vela-motor-vs-vela.svg", prompt: "Barco A con velas y cono invertido frente a velero B.", ans: "B", exp: "El cono invertido indica que A usa motor (cuenta como mecánico) → debe ceder al velero B." },
    { id: "r14", img: "assets/ripa/sit-14-cruce-motor-invertido.svg", prompt: "Dos barcos a motor A y B se cruzan.", ans: "A", exp: "Regla 15: B navega hacia arriba y tiene a A por su estribor → B cede y tiene paso A." },
    { id: "r15", img: "assets/ripa/sit-15-vela-misma-amura-aleta.svg", prompt: "Viento desde la izquierda: dos veleros en misma amura.", ans: "A", exp: "Regla 12: ambos amurados a estribor; B está a barlovento (más cerca del viento) → cede B y pasa A (sotavento)." },
    { id: "r16", img: "assets/ripa/sit-16-pesca-vs-ram.svg", prompt: "Pesquero A (2 conos) frente a barco B (esfera-rombo-esfera).", ans: "B", exp: "Regla 18: Maniobra Restringida (RAM) tiene prioridad sobre Pesca → tiene paso B." }
  ];

  function mountRipaLab(container) {
    let deck = shuffle(RIPA_DRILLS);
    let idx = 0;
    let choice = null;
    let streak = 0;
    let best = 0;

    function render() {
      const item = deck[idx];
      const answered = choice !== null;
      const ok = answered && choice === item.ans;

      container.innerHTML = `
        <div class="lab-shell">
          <div class="lab-top">
            <div>
              <h4 class="lab-title">Reflejo Rápido: ¿Quién tiene paso?</h4>
              <p class="lab-sub">Las 16 situaciones visuales mezcladas al azar con respuesta directa sin pistas.</p>
            </div>
            <div class="lab-streak-group">
              <span class="lab-streak">🔥 Racha: ${streak}</span>
              <span class="lab-badge">Mejor: ${best}</span>
            </div>
          </div>

          <div class="lab-ripa-stage">
            <img src="${esc(item.img)}" alt="${esc(item.prompt)}">
          </div>
          <p class="lab-challenge-prompt" style="text-align:center;margin:0.65rem 0 0.9rem;">${esc(item.prompt)}</p>

          <div class="lab-ripa-btns">
            ${[
              { k: "A", lbl: "Tiene paso A" },
              { k: "B", lbl: "Tiene paso B" },
              { k: "ESTRIBOR", lbl: "Ambos caen a estribor" }
            ]
              .map((bt) => {
                let cls = "lab-big-choice";
                if (answered) {
                  if (bt.k === item.ans) cls += " is-correct";
                  else if (bt.k === choice) cls += " is-wrong";
                  else cls += " is-dimmed";
                }
                return `<button type="button" class="${cls}" data-rans="${bt.k}" ${answered ? "disabled" : ""}>${bt.lbl}</button>`;
              })
              .join("")}
          </div>

          ${
            answered
              ? `<div class="quiz-feedback ${ok ? "is-correct" : "is-wrong"}" style="margin-top:0.9rem;">
                   <p class="quiz-feedback-titulo">${ok ? "✓ ¡Correcto!" : "✕ Revisá la regla:"}</p>
                   <p class="quiz-feedback-texto">${esc(item.exp)}</p>
                 </div>
                 <div class="lab-actions-row">
                   <button type="button" id="lab-ripa-next" class="btn btn-primary">Siguiente situación &rarr;</button>
                 </div>`
              : ""
          }
        </div>
      `;

      container.querySelectorAll("[data-rans]").forEach((btn) =>
        btn.addEventListener("click", () => {
          if (answered) return;
          choice = btn.dataset.rans;
          if (choice === item.ans) {
            streak += 1;
            if (streak > best) best = streak;
          } else {
            streak = 0;
          }
          render();
        })
      );
      container.querySelector("#lab-ripa-next")?.addEventListener("click", () => {
        idx += 1;
        if (idx >= deck.length) {
          deck = shuffle(RIPA_DRILLS);
          idx = 0;
        }
        choice = null;
        render();
      });
    }

    render();
    activeCleanup = () => {};
  }

  // ============================================================================
  // LAB 5: CARTOGRAFÍA Y MAREAS — GENERADOR INFINITO DE EJERCICIOS
  // ============================================================================
  function genRumbosProblem() {
    const dir = Math.random() < 0.5 ? "RvToRc" : "RcToRv";
    const base = Math.floor(Math.random() * 72) * 5; // 0..355 step 5
    const dmMag = 4 + Math.floor(Math.random() * 11); // 4..14
    const dmSign = Math.random() < 0.7 ? -1 : 1; // mostly W like Argentina
    const desvMag = 1 + Math.floor(Math.random() * 5); // 1..5
    const desvSign = Math.random() < 0.5 ? -1 : 1;
    const dm = dmMag * dmSign;
    const desv = desvMag * desvSign;
    const vt = dm + desv;

    const fmtAngle = (v) => `${Math.abs(v)}° ${v < 0 ? "W" : "E"} (${v < 0 ? "−" : "+"}${Math.abs(v)}°)`;

    if (dir === "RvToRc") {
      const ans = ((base - vt) % 360 + 360) % 360;
      return {
        badge: "Conversión Rv → Rc",
        prompt: `Trazás en la carta un Rumbo Verdadero Rv = ${pad3(base)}°, con Dm = ${fmtAngle(dm)} y Desvío = ${fmtAngle(desv)}. ¿Qué Rumbo de Compás (Rc) debés gobernar?`,
        unit: "° (grados)",
        placeholder: "Ej.: 102",
        answer: ans,
        tolerance: 0.5,
        steps: `1) Variación Total: Vt = Dm + Desv = (${dm}) + (${desv}) = ${vt >= 0 ? "+" : ""}${vt}°.\n2) De carta a compás se resta Vt: Rc = ${pad3(base)}° − (${vt}°) = ${base - vt}° → ${pad3(ans)}°.`
      };
    }
    const ans = ((base + vt) % 360 + 360) % 360;
    return {
      badge: "Conversión Rc → Rv",
      prompt: `Gobernás un Rumbo de Compás Rc = ${pad3(base)}°, con Dm = ${fmtAngle(dm)} y Desvío = ${fmtAngle(desv)}. ¿Cuál es tu Rumbo Verdadero (Rv) para trazar en la carta?`,
      unit: "° (grados)",
      placeholder: "Ej.: 232",
      answer: ans,
      tolerance: 0.5,
      steps: `1) Variación Total: Vt = Dm + Desv = (${dm}) + (${desv}) = ${vt >= 0 ? "+" : ""}${vt}°.\n2) De compás a carta se suma Vt: Rv = ${pad3(base)}° + (${vt}°) = ${base + vt}° → ${pad3(ans)}°.`
    };
  }

  function genOpuestaProblem() {
    const mm = Math.floor(Math.random() * 72) * 5;
    const dmMag = 5 + Math.floor(Math.random() * 9);
    const dmSign = Math.random() < 0.75 ? -1 : 1;
    const dm = dmMag * dmSign;
    const mv = ((mm + dm) % 360 + 360) % 360;
    const op = (mv + 180) % 360;
    return {
      badge: "Marcación → Opuesta (Carta)",
      prompt: `Con la pínula tomás una marcación magnética Mm = ${pad3(mm)}° a un faro en una carta con Dm = ${dmMag}° ${dmSign < 0 ? "W" : "E"}. ¿Qué ángulo OPUESTO verdadero trazás desde el faro en la carta?`,
      unit: "° (grados)",
      placeholder: "Ej.: 210",
      answer: op,
      tolerance: 0.5,
      steps: `1) Pasamos a Marcación Verdadera: Mv = ${pad3(mm)}° ${dm < 0 ? "−" : "+"} ${dmMag}° = ${pad3(mv)}°.\n2) Buscamos la opuesta (±180°) para trazar desde el faro: ${pad3(mv)}° ${mv < 180 ? "+ 180°" : "− 180°"} = ${pad3(op)}°.`
    };
  }

  function genEstimaProblem() {
    const kind = Math.floor(Math.random() * 3);
    if (kind === 0) {
      const rv = (2 + Math.floor(Math.random() * 68)) * 5;
      const ab = 2 + Math.floor(Math.random() * 6);
      const babor = Math.random() < 0.5;
      const rs = ((rv + (babor ? ab : -ab)) % 360 + 360) % 360;
      return {
        badge: "Abatimiento (Rv → Rs)",
        prompt: `Navegás a Rv = ${pad3(rv)}° con viento por ${babor ? "BABOR" : "ESTRIBOR"} que genera ${ab}° de abatimiento. ¿Cuál es tu Rumbo de Superficie (Rs)?`,
        unit: "° (grados)",
        placeholder: "Ej.: 196",
        answer: rs,
        tolerance: 0.5,
        steps: `Viento por ${babor ? "babor empuja hacia estribor (+Ab)" : "estribor empuja hacia babor (−Ab)"}: Rs = ${pad3(rv)}° ${babor ? "+" : "−"} ${ab}° = ${pad3(rs)}°.`
      };
    }
    if (kind === 1) {
      const v = 4 + Math.floor(Math.random() * 7); // 4..10 kt
      const minsList = [15, 30, 45, 60, 90, 120];
      const t = minsList[Math.floor(Math.random() * minsList.length)];
      const d = Number(((v * t) / 60).toFixed(2));
      return {
        badge: "Distancia navegada",
        prompt: `Navegás durante ${t} minutos a una velocidad efectiva constante de ${v} nudos. ¿Cuántas millas náuticas recorrés?`,
        unit: "MN",
        placeholder: "Ej.: 6",
        answer: d,
        tolerance: 0.1,
        steps: `D = (Velocidad × Tiempo en min) ÷ 60 = (${v} × ${t}) ÷ 60 = ${d} millas náuticas.`
      };
    }
    const v = [4, 5, 6, 8, 10][Math.floor(Math.random() * 5)];
    const d = [3, 4, 6, 8, 9, 10, 12][Math.floor(Math.random() * 7)];
    const mins = Math.round((d * 60) / v);
    return {
      badge: "Tiempo de navegación",
      prompt: `¿Cuántos MINUTOS tardás en recorrer ${d} millas náuticas a una velocidad efectiva de ${v} nudos?`,
      unit: "minutos",
      placeholder: "Ej.: 90",
      answer: mins,
      tolerance: 1,
      steps: `T = (Distancia × 60) ÷ Velocidad = (${d} × 60) ÷ ${v} = ${mins} minutos.`
    };
  }

  function genMareasProblem() {
    const kind = Math.floor(Math.random() * 3);
    if (kind === 0) {
      // Profundidad real y UKC (con o sin marea negativa)
      const sc = Number((1.4 + Math.floor(Math.random() * 14) * 0.1).toFixed(1));
      const hm = Math.random() < 0.3
        ? Number((-0.2 - Math.floor(Math.random() * 5) * 0.1).toFixed(1))
        : Number((0.4 + Math.floor(Math.random() * 12) * 0.1).toFixed(1));
      const calado = Number((1.0 + Math.floor(Math.random() * 7) * 0.1).toFixed(1));
      const pr = Number((sc + hm).toFixed(2));
      const ukc = Number((pr - calado).toFixed(2));
      if (ukc < 0.1) {
        return {
          badge: "Profundidad Real (Pr)",
          prompt: `La carta marca sondaje Sc = ${sc.toFixed(1)} m y la altura de marea en el hidrómetro es ${hm >= 0 ? "+" : ""}${hm.toFixed(1)} m. ¿Cuál es la Profundidad Real (Pr) en metros?`,
          unit: "metros",
          placeholder: "Ej.: 2,4",
          answer: pr,
          tolerance: 0.05,
          steps: `Pr = Sc + Hm = ${sc.toFixed(1)} + (${hm >= 0 ? "+" : ""}${hm.toFixed(1)}) = ${pr.toFixed(2)} m.`
        };
      }
      return {
        badge: "Agua bajo la quilla (UKC)",
        prompt: `La carta indica sondaje de ${sc.toFixed(1)} m, la altura de marea es ${hm >= 0 ? "+" : ""}${hm.toFixed(1)} m y tu barco cala ${calado.toFixed(1)} m. ¿Cuánta agua (en metros) te queda bajo la quilla?`,
        unit: "metros",
        placeholder: "Ej.: 1,2",
        answer: ukc,
        tolerance: 0.05,
        steps: `1) Profundidad Real: Pr = ${sc.toFixed(1)} ${hm >= 0 ? "+" : "−"} ${Math.abs(hm).toFixed(1)} = ${pr.toFixed(2)} m.\n2) Agua bajo la quilla: UKC = ${pr.toFixed(2)} − ${calado.toFixed(1)} = ${ukc.toFixed(2)} m.`
      };
    }
    if (kind === 1) {
      // Sondaje subrayado
      const subVal = Number((0.2 + Math.floor(Math.random() * 5) * 0.1).toFixed(1));
      const hm = Number((1.4 + Math.floor(Math.random() * 10) * 0.1).toFixed(1));
      const pr = Number((hm - subVal).toFixed(2));
      return {
        badge: "Sondaje Subrayado",
        prompt: `En la carta ves un banco con sondaje SUBRAYADO de ${subVal.toFixed(1)} m y la altura de marea actual es +${hm.toFixed(1)} m. ¿Cuál es la Profundidad Real sobre el banco?`,
        unit: "metros",
        placeholder: "Ej.: 1,5",
        answer: pr,
        tolerance: 0.05,
        steps: `Un sondaje subrayado queda POR ENCIMA del Plano de Reducción, así que siempre se RESTA a la marea: Pr = ${hm.toFixed(1)} − ${subVal.toFixed(1)} = ${pr.toFixed(2)} m.`
      };
    }
    // Regla de los duodécimos
    const amp = [1.2, 1.8, 2.4][Math.floor(Math.random() * 3)];
    const bm = Number((0.3 + Math.floor(Math.random() * 5) * 0.1).toFixed(1));
    const pm = Number((bm + amp).toFixed(1));
    const hora = [1, 2, 3, 4][Math.floor(Math.random() * 4)];
    const duos = [0, 1, 3, 6, 9][hora];
    const subiendo = Math.random() < 0.6;
    const delta = Number(((amp * duos) / 12).toFixed(2));
    const ans = subiendo ? Number((bm + delta).toFixed(2)) : Number((pm - delta).toFixed(2));
    return {
      badge: "Regla de los Duodécimos",
      prompt: `Bajamar = ${bm.toFixed(1)} m y Pleamar = ${pm.toFixed(1)} m (amplitud ${amp.toFixed(1)} m en 6 h). ¿Qué altura de marea habrá pasadas exactamente ${hora} horas desde ${subiendo ? "la BAJAMAR (subiendo)" : "la PLEAMAR (bajando)"}?`,
      unit: "metros",
      placeholder: "Ej.: 1,5",
      answer: ans,
      tolerance: 0.05,
      steps: `En las primeras ${hora} horas cambia ${duos}/12 de la amplitud: (${duos}/12) × ${amp.toFixed(1)} m = ${delta.toFixed(2)} m.\nComo está ${subiendo ? "subiendo desde bajamar" : "bajando desde pleamar"}: ${subiendo ? bm.toFixed(1) : pm.toFixed(1)} ${subiendo ? "+" : "−"} ${delta.toFixed(2)} = ${ans.toFixed(2)} m.`
    };
  }

  function mountCartografiaLab(container, subId) {
    const mapDefault = {
      "declinacion-conversion-rumbos": "rumbos",
      "posicionamiento-costero": "opuesta",
      "abatimiento-deriva-estima": "estima",
      "mareas-profundidades": "mareas"
    };
    let topic = mapDefault[subId] || "rumbos";
    let prob = null;
    let userVal = "";
    let checked = false;
    let isOk = false;
    let streak = 0;

    function nextProblem() {
      if (topic === "rumbos") prob = genRumbosProblem();
      else if (topic === "opuesta") prob = genOpuestaProblem();
      else if (topic === "estima") prob = genEstimaProblem();
      else prob = genMareasProblem();
      userVal = "";
      checked = false;
      isOk = false;
    }
    nextProblem();

    function render() {
      container.innerHTML = `
        <div class="lab-shell">
          <div class="lab-top">
            <div>
              <h4 class="lab-title">Generador Infinito de Cuentas de Examen</h4>
              <p class="lab-sub">Cada ejercicio genera números nuevos para entrenar el método real sin memorizar resultados.</p>
            </div>
            <span class="lab-streak">🔥 Racha: ${streak}</span>
          </div>

          <div class="lab-btn-group" style="margin-bottom:1rem;" role="tablist">
            ${[
              { k: "rumbos", l: "Rv ↔ Rc" },
              { k: "opuesta", l: "Marcación → Opuesta" },
              { k: "estima", l: "Estima y Abatimiento" },
              { k: "mareas", l: "Mareas y Duodécimos" }
            ]
              .map((t) => `<button type="button" class="lab-pill ${topic === t.k ? "is-active" : ""}" data-ctop="${t.k}">${t.l}</button>`)
              .join("")}
          </div>

          <div class="lab-calc-card">
            <span class="lab-badge">${esc(prob.badge)}</span>
            <p class="lab-challenge-prompt">${esc(prob.prompt)}</p>

            <form id="lab-calc-form" class="lab-calc-form">
              <div class="lab-calc-input-row">
                <input
                  id="lab-calc-input"
                  type="text"
                  inputmode="decimal"
                  autocomplete="off"
                  class="lab-calc-input"
                  placeholder="${esc(prob.placeholder)}"
                  value="${esc(userVal)}"
                  ${checked ? "disabled" : ""}
                />
                <span class="lab-calc-unit">${esc(prob.unit)}</span>
              </div>
              <div class="lab-actions-row">
                ${
                  !checked
                    ? `<button type="submit" class="btn btn-primary">Comprobar resultado &#10003;</button>
                       <button type="button" id="lab-calc-skip" class="btn btn-outline">Otro ejercicio</button>`
                    : `<button type="button" id="lab-calc-next" class="btn btn-primary">Nuevo ejercicio &rarr;</button>`
                }
              </div>
            </form>

            ${
              checked
                ? `<div class="quiz-feedback ${isOk ? "is-correct" : "is-wrong"}" style="margin-top:0.9rem;">
                     <p class="quiz-feedback-titulo">${isOk ? "✓ ¡Exacto!" : `✕ Resultado correcto: ${prob.unit.startsWith("°") ? pad3(prob.answer) + "°" : prob.answer + " " + prob.unit}`}</p>
                     <p class="quiz-feedback-texto" style="white-space:pre-line;">${esc(prob.steps)}</p>
                   </div>`
                : ""
            }
          </div>
        </div>
      `;

      container.querySelectorAll("[data-ctop]").forEach((b) =>
        b.addEventListener("click", () => {
          topic = b.dataset.ctop;
          nextProblem();
          render();
        })
      );
      const inp = container.querySelector("#lab-calc-input");
      if (inp && !checked) inp.focus();
      container.querySelector("#lab-calc-form")?.addEventListener("submit", (e) => {
        e.preventDefault();
        if (checked) return;
        userVal = (inp?.value || "").trim();
        const cleaned = userVal.replace(",", ".").replace(/[^\d.-]/g, "");
        const num = Number(cleaned);
        if (!cleaned || !Number.isFinite(num)) {
          inp?.focus();
          return;
        }
        // Handle 0° == 360° for compass answers
        let diff = Math.abs(num - prob.answer);
        if (prob.unit.startsWith("°")) {
          const norm = ((num % 360) + 360) % 360;
          diff = Math.min(Math.abs(norm - prob.answer), 360 - Math.abs(norm - prob.answer));
        }
        isOk = diff <= prob.tolerance;
        checked = true;
        streak = isOk ? streak + 1 : 0;
        render();
      });
      container.querySelector("#lab-calc-skip")?.addEventListener("click", () => {
        nextProblem();
        render();
      });
      container.querySelector("#lab-calc-next")?.addEventListener("click", () => {
        nextProblem();
        render();
      });
    }

    render();
    activeCleanup = () => {};
  }

  // ============================================================================
  // LAB 6: METEOROLOGÍA — ROSA BUYS-BALLOT + PLUMAS DE VIENTO SINÓPTICAS
  // ============================================================================
  const COMPASS_8 = [
    { id: "N", deg: 0, lbl: "N" },
    { id: "NE", deg: 45, lbl: "NE" },
    { id: "E", deg: 90, lbl: "E" },
    { id: "SE", deg: 135, lbl: "SE" },
    { id: "S", deg: 180, lbl: "S" },
    { id: "SW", deg: 225, lbl: "SW" },
    { id: "W", deg: 270, lbl: "W" },
    { id: "NW", deg: 315, lbl: "NW" }
  ];

  function renderWindBarbSvg(knots) {
    // Draw horizontal staff pointing left-to-right with barbs on top-left (Southern Hemisphere standard)
    let rem = knots;
    const tris = Math.floor(rem / 50);
    rem -= tris * 50;
    const longs = Math.floor(rem / 10);
    rem -= longs * 10;
    const shorts = rem >= 5 ? 1 : 0;

    let x = 75;
    let marks = "";
    for (let i = 0; i < tris; i++) {
      marks += `<polygon points="${x},80 ${x + 18},80 ${x + 9},42" fill="#0f2942"/>`;
      x += 24;
    }
    for (let i = 0; i < longs; i++) {
      marks += `<line x1="${x}" y1="80" x2="${x - 8}" y2="42" stroke="#0f2942" stroke-width="4" stroke-linecap="round"/>`;
      x += 16;
    }
    if (shorts) {
      if (tris === 0 && longs === 0) x += 14;
      marks += `<line x1="${x}" y1="80" x2="${x - 4}" y2="60" stroke="#0f2942" stroke-width="4" stroke-linecap="round"/>`;
    }

    return `<svg class="lab-barb-svg" viewBox="0 0 320 130" role="img" aria-label="Pluma de viento sinóptica">
      <rect width="320" height="130" rx="12" fill="#f8fafc" stroke="#cbd5e1"/>
      <line x1="70" y1="80" x2="245" y2="80" stroke="#0f2942" stroke-width="4" stroke-linecap="round"/>
      <circle cx="248" cy="80" r="8" fill="#ffffff" stroke="#0f2942" stroke-width="3.5"/>
      ${marks}
      <text x="160" y="114" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10.5" font-weight="700" fill="#64748b">▲ 50 kt · Pluma larga = 10 kt · Corta = 5 kt</text>
    </svg>`;
  }

  function mountMeteoLab(container, subId) {
    let tab = subId === "masas-frentes-escalas" ? "plumas" : "buys";
    let windIdx = Math.floor(Math.random() * 8);
    let buysChoice = null;
    let buysStreak = 0;

    let barbKnots = 25;
    let barbInput = "";
    let barbChecked = false;
    let barbOk = false;
    let barbStreak = 0;

    function nextBarb() {
      const vals = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75];
      barbKnots = pickRandom(vals, barbKnots);
      barbInput = "";
      barbChecked = false;
      barbOk = false;
    }
    nextBarb();

    function render() {
      if (tab === "buys") {
        const w = COMPASS_8[windIdx];
        // Facing the wind in Southern Hemisphere: Low pressure is 90° to your LEFT (= -90° = +270°, i.e. idx - 2 mod 8)
        const expectedIdx = (windIdx + 6) % 8;
        const expectedDir = COMPASS_8[expectedIdx];
        const answered = buysChoice !== null;
        const ok = answered && buysChoice === expectedDir.id;

        const arrowRot = w.deg; // Wind blowing FROM w.deg toward center!
        const sectorsSvg = COMPASS_8.map((c) => {
          const rad = ((c.deg - 90) * Math.PI) / 180;
          const bx = 140 + Math.cos(rad) * 96;
          const by = 140 + Math.sin(rad) * 96;
          let fill = "#ffffff";
          let stroke = "#94a3b8";
          let textFill = "#0f2942";
          if (answered && c.id === expectedDir.id) {
            fill = "#16a34a";
            stroke = "#15803d";
            textFill = "#ffffff";
          } else if (answered && c.id === buysChoice && !ok) {
            fill = "#dc2626";
            stroke = "#b91c1c";
            textFill = "#ffffff";
          }
          return `<g class="lab-compass-btn" data-bdir="${c.id}" role="button" tabindex="0" aria-label="Elegir ${c.lbl}">
            <circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="22" fill="${fill}" stroke="${stroke}" stroke-width="2.2"/>
            <text x="${bx.toFixed(1)}" y="${(by + 5).toFixed(1)}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13" font-weight="800" fill="${textFill}">${c.lbl}</text>
          </g>`;
        }).join("");

        container.innerHTML = `
          <div class="lab-shell">
            <div class="lab-top">
              <div>
                <h4 class="lab-title">Entrenador Meteorológico</h4>
                <p class="lab-sub">Practicá la Ley de Buys-Ballot (Hemisferio Sur) y la lectura de plumas de viento en cartas sinópticas.</p>
              </div>
              <div class="lab-mode-switch" role="tablist">
                <button type="button" class="lab-seg is-active" data-mtab="buys">🧭 Rosa Buys-Ballot</button>
                <button type="button" class="lab-seg" data-mtab="plumas">💨 Plumas sinópticas</button>
              </div>
            </div>

            <div class="lab-challenge-head">
              <p class="lab-challenge-prompt" style="margin:0;">Sopla viento del sector <strong>${w.lbl}</strong> (Hemisferio Sur). Tocá en la rosa hacia dónde está la <strong>Baja Presión</strong>:</p>
              <span class="lab-streak">🔥 Racha: ${buysStreak}</span>
            </div>

            <div class="lab-compass-wrap">
              <svg class="lab-compass-svg" viewBox="0 0 280 280" role="img">
                <circle cx="140" cy="140" r="126" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="2"/>
                <circle cx="140" cy="140" r="64" fill="#ffffff" stroke="#e2e8f0" stroke-width="1.5"/>
                <!-- Wind arrow blowing FROM w.deg toward center -->
                <g transform="translate(140,140) rotate(${arrowRot})">
                  <line x1="0" y1="-56" x2="0" y2="34" stroke="#0284c7" stroke-width="5" stroke-linecap="round"/>
                  <polygon points="0,46 -11,26 11,26" fill="#0284c7"/>
                  <text x="0" y="-60" text-anchor="middle" font-family="system-ui,sans-serif" font-size="9" font-weight="800" fill="#0369a1">VIENTO</text>
                </g>
                ${sectorsSvg}
              </svg>
            </div>

            ${
              answered
                ? `<div class="quiz-feedback ${ok ? "is-correct" : "is-wrong"}" style="margin-top:0.85rem;">
                     <p class="quiz-feedback-titulo">${ok ? `✓ ¡Bien! La Baja está hacia el ${expectedDir.lbl}` : `✕ Con viento del ${w.lbl}, la Baja está hacia el ${expectedDir.lbl}`}</p>
                     <p class="quiz-feedback-texto">En el Hemisferio Sur, si te parás mirando de frente al viento (mirando hacia el ${w.lbl}), tu izquierda apunta 90° en sentido antihorario → hacia el ${expectedDir.lbl} (y ligeramente hacia atrás).</p>
                   </div>
                   <div class="lab-actions-row">
                     <button type="button" id="lab-buys-next" class="btn btn-primary">Girar viento al azar &rarr;</button>
                   </div>`
                : `<p class="lab-hint" style="text-align:center;">💡 Parate de cara al origen del viento (${w.lbl}) y señalá hacia tu IZQUIERDA (90°).</p>`
            }
          </div>
        `;

        container.querySelectorAll("[data-mtab]").forEach((b) =>
          b.addEventListener("click", () => {
            tab = b.dataset.mtab;
            render();
          })
        );
        container.querySelectorAll("[data-bdir]").forEach((g) => {
          const pick = () => {
            if (answered) return;
            buysChoice = g.dataset.bdir;
            buysStreak = buysChoice === expectedDir.id ? buysStreak + 1 : 0;
            render();
          };
          g.addEventListener("click", pick);
          g.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              pick();
            }
          });
        });
        container.querySelector("#lab-buys-next")?.addEventListener("click", () => {
          windIdx = (windIdx + 1 + Math.floor(Math.random() * 7)) % 8;
          buysChoice = null;
          render();
        });
        return;
      }

      // ---- PLUMAS SINÓPTICAS ----
      const bft =
        barbKnots <= 6 ? "F2" : barbKnots <= 10 ? "F3" : barbKnots <= 16 ? "F4" : barbKnots <= 21 ? "F5" :
        barbKnots <= 27 ? "F6" : barbKnots <= 33 ? "F7" : barbKnots <= 40 ? "F8" : barbKnots <= 47 ? "F9" :
        barbKnots <= 55 ? "F10" : barbKnots <= 63 ? "F11" : "F12";

      container.innerHTML = `
        <div class="lab-shell">
          <div class="lab-top">
            <div>
              <h4 class="lab-title">Lector de Plumas de Viento (Cartas Sinópticas)</h4>
              <p class="lab-sub">Sumá triángulos (50 kt), plumas largas (10 kt) y plumas cortas (5 kt) para leer la intensidad al instante.</p>
            </div>
            <div class="lab-mode-switch" role="tablist">
              <button type="button" class="lab-seg" data-mtab="buys">🧭 Rosa Buys-Ballot</button>
              <button type="button" class="lab-seg is-active" data-mtab="plumas">💨 Plumas sinópticas</button>
            </div>
          </div>

          <div class="lab-challenge-head">
            <span class="lab-badge">Carta sinóptica · Patrón</span>
            <span class="lab-streak">🔥 Racha: ${barbStreak}</span>
          </div>

          <div class="lab-barb-wrap">${renderWindBarbSvg(barbKnots)}</div>

          <form id="lab-barb-form" class="lab-calc-form">
            <div class="lab-calc-input-row">
              <input id="lab-barb-input" type="text" inputmode="numeric" class="lab-calc-input" placeholder="Ej.: 25" value="${esc(barbInput)}" ${barbChecked ? "disabled" : ""}/>
              <span class="lab-calc-unit">nudos (kt)</span>
            </div>
            <div class="lab-actions-row">
              ${
                !barbChecked
                  ? `<button type="submit" class="btn btn-primary">Comprobar &#10003;</button>`
                  : `<button type="button" id="lab-barb-next" class="btn btn-primary">Siguiente vector &rarr;</button>`
              }
            </div>
          </form>

          ${
            barbChecked
              ? `<div class="quiz-feedback ${barbOk ? "is-correct" : "is-wrong"}" style="margin-top:0.85rem;">
                   <p class="quiz-feedback-titulo">${barbOk ? `✓ ¡Correcto! ${barbKnots} nudos (${bft} Beaufort)` : `✕ Indica ${barbKnots} nudos (${bft} Beaufort)`}</p>
                   <p class="quiz-feedback-texto">Desglose: ${Math.floor(barbKnots / 50)} triángulo(s) de 50 kt + ${Math.floor((barbKnots % 50) / 10)} pluma(s) larga(s) de 10 kt + ${barbKnots % 10 >= 5 ? 1 : 0} pluma(s) corta(s) de 5 kt = ${barbKnots} kt.</p>
                 </div>`
              : ""
          }
        </div>
      `;

      container.querySelectorAll("[data-mtab]").forEach((b) =>
        b.addEventListener("click", () => {
          tab = b.dataset.mtab;
          render();
        })
      );
      const binp = container.querySelector("#lab-barb-input");
      if (binp && !barbChecked) binp.focus();
      container.querySelector("#lab-barb-form")?.addEventListener("submit", (e) => {
        e.preventDefault();
        if (barbChecked) return;
        barbInput = (binp?.value || "").trim();
        const val = Number(barbInput.replace(/[^\d]/g, ""));
        if (!barbInput || !Number.isFinite(val)) return;
        barbOk = val === barbKnots;
        barbChecked = true;
        barbStreak = barbOk ? barbStreak + 1 : 0;
        render();
      });
      container.querySelector("#lab-barb-next")?.addEventListener("click", () => {
        nextBarb();
        render();
      });
    }

    render();
    activeCleanup = () => {};
  }

  // ============================================================================
  // LAB 7: COMUNICACIONES VHF — ARMADOR DE MAYDAY + ESCENARIOS
  // ============================================================================
  const MAYDAY_STEPS = [
    { id: "m1", text: "1. 'MAYDAY, MAYDAY, MAYDAY' (en Canal 16 · 25 W)" },
    { id: "m2", text: "2. 'Aquí [Nombre del barco x3] · Matrícula / MMSI'" },
    { id: "m3", text: "3. 'MAYDAY [Nombre del barco]'" },
    { id: "m4", text: "4. 'Mi posición es [Lat/Lon o referencia clara]'" },
    { id: "m5", text: "5. 'Naturaleza del peligro' (ej. vía de agua / incendio)" },
    { id: "m6", text: "6. 'Auxilio requerido y cantidad de personas a bordo'" },
    { id: "m7", text: "7. 'CAMBIO' (soltar PTT y escuchar)" }
  ];

  const VHF_SCENARIOS = [
    {
      id: "v1",
      sit: "Tenés un incendio en la cabina que no lográs controlar y el humo obliga a preparar el abandono.",
      ans: "MAYDAY",
      exp: "Peligro grave e inminente para las vidas o el barco → MAYDAY (x3) en Canal 16 en alta potencia (25 W)."
    },
    {
      id: "v2",
      sit: "Se te cortó el cable del timón en aguas abiertas con buen clima; no corrés peligro de hundimiento pero necesitás remolque.",
      ans: "PAN-PAN",
      exp: "Urgencia seria sin riesgo mortal inmediato → PAN-PAN (x3) en Canal 16."
    },
    {
      id: "v3",
      sit: "Avistás un contenedor semi-sumergido a la deriva en el medio del Canal Mitre y querés advertir a otros barcos.",
      ans: "SECURITÉ",
      exp: "Aviso importante de seguridad a la navegación para terceros → SECURITÉ (x3) en Canal 16."
    },
    {
      id: "v4",
      sit: "Un tripulante cayó al agua con ola fuerte y lo perdiste de vista.",
      ans: "MAYDAY",
      exp: "Hombre al agua sin recuperación inmediata pone en peligro inminente una vida → MAYDAY (x3) en Canal 16 (25 W)."
    },
    {
      id: "v5",
      sit: "Querés preguntarle a un barco amigo que navega cerca a qué hora amarran en Colonia.",
      ans: "TRABAJO",
      exp: "Se llama brevemente en Canal 16 (1 W si está cerca) y enseguida se pasa a un canal de trabajo deportivo (68, 69, 71, 72 o 77)."
    },
    {
      id: "v6",
      sit: "Un tripulante se fracturó un brazo, está consciente y estable, y necesitás asesoramiento médico o traslado prioritario.",
      ans: "PAN-PAN",
      exp: "Urgencia médica estable sin peligro inminente de vida → PAN-PAN (x3) en Canal 16."
    }
  ];

  function mountVhfLab(container) {
    let tab = "mayday"; // "mayday" | "escenarios"
    let pool = shuffle(MAYDAY_STEPS.map((s) => ({ id: s.id, label: s.text.replace(/^\d+\.\s*/, "") })));
    let picked = [];
    let checked = false;
    let maydayOk = false;

    let sc = pickRandom(VHF_SCENARIOS);
    let scChoice = null;
    let scStreak = 0;

    function resetMayday() {
      pool = shuffle(MAYDAY_STEPS.map((s) => ({ id: s.id, label: s.text.replace(/^\d+\.\s*/, "") })));
      picked = [];
      checked = false;
      maydayOk = false;
    }

    function render() {
      if (tab === "mayday") {
        const remaining = pool.filter((it) => !picked.includes(it.id));
        container.innerHTML = `
          <div class="lab-shell">
            <div class="lab-top">
              <div>
                <h4 class="lab-title">Simulador de Comunicaciones VHF</h4>
                <p class="lab-sub">Tocá los bloques en el orden oficial para armar una llamada de socorro MAYDAY sin dudar.</p>
              </div>
              <div class="lab-mode-switch" role="tablist">
                <button type="button" class="lab-seg is-active" data-vtab="mayday">📻 Armar MAYDAY</button>
                <button type="button" class="lab-seg" data-vtab="escenarios">⚡ Escenarios VHF</button>
              </div>
            </div>

            <div class="lab-vhf-slots">
              <p class="lab-vhf-label">Tu secuencia armada (${picked.length} / ${MAYDAY_STEPS.length}):</p>
              ${
                picked.length === 0
                  ? `<p class="lab-hint" style="margin:0;">Tocá los bloques de abajo en orden del 1 al 7...</p>`
                  : `<ol class="lab-vhf-list">
                      ${picked
                        .map((id, i) => {
                          const item = pool.find((x) => x.id === id);
                          const right = MAYDAY_STEPS[i]?.id === id;
                          const cls = checked ? (right ? "is-ok" : "is-err") : "";
                          return `<li class="${cls}"><span>${esc(item?.label || "")}</span>${!checked ? `<button type="button" class="lab-mini-x" data-vrem="${id}" aria-label="Quitar">&times;</button>` : ""}</li>`;
                        })
                        .join("")}
                    </ol>`
              }
            </div>

            ${
              remaining.length > 0 && !checked
                ? `<div class="lab-vhf-pool">
                    ${remaining
                      .map((it) => `<button type="button" class="lab-vhf-chip" data-vadd="${it.id}">${esc(it.label)}</button>`)
                      .join("")}
                  </div>`
                : ""
            }

            <div class="lab-actions-row">
              ${
                !checked
                  ? `<button type="button" id="lab-vhf-check" class="btn btn-primary" ${picked.length < MAYDAY_STEPS.length ? "disabled" : ""}>Verificar secuencia &#10003;</button>
                     <button type="button" id="lab-vhf-reset" class="btn btn-outline">Reiniciar</button>`
                  : `<button type="button" id="lab-vhf-reset" class="btn btn-primary">Volver a mezclar</button>`
              }
            </div>

            ${
              checked
                ? `<div class="quiz-feedback ${maydayOk ? "is-correct" : "is-wrong"}" style="margin-top:0.9rem;">
                     <p class="quiz-feedback-titulo">${maydayOk ? "✓ ¡Protocolo MAYDAY impecable!" : "✕ Revisá el orden de los pasos en rojo"}</p>
                     <p class="quiz-feedback-texto">Orden reglamentario: MAYDAY (x3) → Nombre/Matrícula (x3) → MAYDAY [Nombre] → Posición → Naturaleza del peligro → Auxilio requerido y personas a bordo → CAMBIO.</p>
                   </div>`
                : ""
            }
          </div>
        `;

        container.querySelectorAll("[data-vtab]").forEach((b) =>
          b.addEventListener("click", () => {
            tab = b.dataset.vtab;
            render();
          })
        );
        container.querySelectorAll("[data-vadd]").forEach((b) =>
          b.addEventListener("click", () => {
            picked.push(b.dataset.vadd);
            render();
          })
        );
        container.querySelectorAll("[data-vrem]").forEach((b) =>
          b.addEventListener("click", () => {
            picked = picked.filter((x) => x !== b.dataset.vrem);
            render();
          })
        );
        container.querySelector("#lab-vhf-check")?.addEventListener("click", () => {
          maydayOk = MAYDAY_STEPS.every((s, i) => picked[i] === s.id);
          checked = true;
          render();
        });
        container.querySelector("#lab-vhf-reset")?.addEventListener("click", () => {
          resetMayday();
          render();
        });
        return;
      }

      // ---- ESCENARIOS VHF ----
      const answered = scChoice !== null;
      const ok = answered && scChoice === sc.ans;
      container.innerHTML = `
        <div class="lab-shell">
          <div class="lab-top">
            <div>
              <h4 class="lab-title">Escenarios Reales de Prioridad VHF</h4>
              <p class="lab-sub">Elegí la llamada correcta para cada situación en el agua.</p>
            </div>
            <div class="lab-mode-switch" role="tablist">
              <button type="button" class="lab-seg" data-vtab="mayday">📻 Armar MAYDAY</button>
              <button type="button" class="lab-seg is-active" data-vtab="escenarios">⚡ Escenarios VHF</button>
            </div>
          </div>

          <div class="lab-challenge-head">
            <span class="lab-badge">Situación en el agua</span>
            <span class="lab-streak">🔥 Racha: ${scStreak}</span>
          </div>

          <div class="lab-calc-card">
            <p class="lab-challenge-prompt">${esc(sc.sit)}</p>
            <div class="lab-quiz-opts">
              ${[
                { k: "MAYDAY", l: "MAYDAY (Socorro · Canal 16 · 25 W)" },
                { k: "PAN-PAN", l: "PAN-PAN (Urgencia · Canal 16)" },
                { k: "SECURITÉ", l: "SECURITÉ (Aviso de seguridad · Canal 16)" },
                { k: "TRABAJO", l: "Enlace en C16 y pasar a canal de trabajo (68/69/71/72/77)" }
              ]
                .map((op) => {
                  let cls = "quiz-opcion-btn";
                  if (answered) {
                    if (op.k === sc.ans) cls += " is-correct";
                    else if (op.k === scChoice) cls += " is-wrong";
                    else cls += " is-dimmed";
                  }
                  return `<button type="button" class="${cls}" data-vsopt="${op.k}" ${answered ? "disabled" : ""}>
                    <span class="quiz-opcion-text">${op.l}</span>
                  </button>`;
                })
                .join("")}
            </div>

            ${
              answered
                ? `<div class="quiz-feedback ${ok ? "is-correct" : "is-wrong"}" style="margin-top:0.9rem;">
                     <p class="quiz-feedback-titulo">${ok ? "✓ ¡Decisión correcta!" : `✕ Correspondía: ${sc.ans}`}</p>
                     <p class="quiz-feedback-texto">${esc(sc.exp)}</p>
                   </div>
                   <div class="lab-actions-row">
                     <button type="button" id="lab-vs-next" class="btn btn-primary">Siguiente escenario &rarr;</button>
                   </div>`
                : ""
            }
          </div>
        </div>
      `;

      container.querySelectorAll("[data-vtab]").forEach((b) =>
        b.addEventListener("click", () => {
          tab = b.dataset.vtab;
          render();
        })
      );
      container.querySelectorAll("[data-vsopt]").forEach((b) =>
        b.addEventListener("click", () => {
          if (answered) return;
          scChoice = b.dataset.vsopt;
          scStreak = scChoice === sc.ans ? scStreak + 1 : 0;
          render();
        })
      );
      container.querySelector("#lab-vs-next")?.addEventListener("click", () => {
        sc = pickRandom(VHF_SCENARIOS, sc.id);
        scChoice = null;
        render();
      });
    }

    render();
    activeCleanup = () => {};
  }

  // ============================================================================
  // API PÚBLICA
  // ============================================================================
  function hasLab(subId) {
    return Boolean(subId && LAB_BY_SUB[subId]);
  }

  function mount(container, sub) {
    unmount();
    if (!container || !sub) return;
    const type = LAB_BY_SUB[sub.id];
    if (!type) {
      container.innerHTML = "";
      return;
    }
    if (type === "luces") mountLucesLab(container);
    else if (type === "acusticas") mountAcusticasLab(container);
    else if (type === "boyas") mountBoyasLab(container);
    else if (type === "ripa") mountRipaLab(container);
    else if (type === "cartografia") mountCartografiaLab(container, sub.id);
    else if (type === "meteo") mountMeteoLab(container, sub.id);
    else if (type === "vhf") mountVhfLab(container);
    else if (type === "derroteros") {
      window.HorizonteDerroteros?.mountPractica?.(container, {
        onVolverTeoria: () => document.getElementById("tab-apunte")?.click()
      });
    }
  }

  window.HorizonteLab = {
    hasLab,
    mount,
    unmount
  };
})();
