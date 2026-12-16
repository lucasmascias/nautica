(() => {
  "use strict";

  // ============================================================================
  // Horizonte Náutico — Módulo Interactivo de Derroteros desde CNSI
  // Teoría visual tramo a tramo + Entrenador en 3 modos (tolerancia ±5°)
  // Curso Timonel: solo CNSI → Colonia del Sacramento (Sur / Norte)
  // Curso Patrón: CNSI → Colonia, Montevideo (Buceo) y Punta del Este
  // ============================================================================

  const TOLERANCIA_DEG = 5;

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normDeg(deg) {
    const n = Number(deg);
    if (!Number.isFinite(n)) return 0;
    return ((Math.round(n) % 360) + 360) % 360;
  }

  function pad3(deg) {
    return String(normDeg(deg)).padStart(3, "0");
  }

  function invertDeg(deg) {
    return normDeg(deg + 180);
  }

  function angularDiff(a, b) {
    const d = Math.abs(normDeg(a) - normDeg(b)) % 360;
    return d > 180 ? 360 - d : d;
  }

  function shuffle(arr) {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // ============================================================================
  // BASE DE DERROTEROS REALES DESDE CLUB NÁUTICO SAN ISIDRO (CNSI)
  // Coordenadas WGS'84 (SHN / SOHMA) y Rumbos Verdaderos verificados
  // ============================================================================

  const LEG_EX_COSTANERO = {
    id: "ex-costanero",
    desde: "CNSI (Boca Río Luján · Km 24)",
    hasta: "Aguas Seguras Km 19,3 (Ex Costanero)",
    puntoNotableCorto: "Aguas Seguras Km 19,3",
    rv: 135,
    distMn: 2.2,
    coordDesde: [-34.4485, -58.503],
    coordHasta: [-34.4709, -58.4693],
    referencias: [
      "Pares laterales UnEN Km 24, Km 23 (bifurcación Rivademar), Km 22, Km 21 y último par lateral Km 20,2.",
      "Espeque de Aguas Seguras UnEN Km 19,3 (ex Costanero N° 1) al final del canal."
    ],
    peligros: "Determinante de 1,20 m al cero de San Isidro entre Km 20,2 y Km 19,3. Bancos Oeste y Este muy playos fuera de veriles.",
    recaudos: "Verificar siempre la altura de marea antes de zarpar y mantenerse estrictamente en el eje entre boyas.",
    check: {
      pregunta: "¿Cuál es la determinante al cero de San Isidro del Ex Canal Costanero (entre Km 20,2 y Aguas Seguras Km 19,3)?",
      opciones: [
        "1,20 m al cero — verificar siempre altura de marea",
        "3,50 m al cero — apto para cualquier calado sin marea",
        "0,40 m al cero — solo transitable con sudestada"
      ],
      correcta: 0,
      explicacion: "El Ex Canal Costanero tiene determinante de 1,20 m al cero de San Isidro en su sector más bajo (Km 20,2 a Km 19,3). Sumar siempre la marea."
    }
  };

  const LEG_MITRE_25 = {
    id: "mitre-25",
    desde: "Aguas Seguras Km 19,3",
    hasta: "Canal Emilio Mitre Km 25,2",
    puntoNotableCorto: "Canal Mitre Km 25,2",
    rv: 116,
    distMn: 6.5,
    coordDesde: [-34.4709, -58.4693],
    coordHasta: [-34.5173, -58.3512],
    referencias: [
      "Boya lateral verde Km 25,2 del Canal Mitre (posee flecha indicadora del sentido de la corriente).",
      "A 0,6 mn al Oeste (a medio camino) queda la baliza de peligro aislado del naufragio Norma Mabel."
    ],
    peligros: "Tráfico de buques mercantes de gran porte y fuerte corriente transversal dentro del canal.",
    recaudos: "Compensar deriva consultando tabla de mareas. Encender SIEMPRE el motor antes de cruzar el Mitre y ceder el paso a buques.",
    check: {
      pregunta: "¿Qué precaución es obligatoria antes de cruzar el par del Km 25,2 del Canal Emilio Mitre?",
      opciones: [
        "Encender siempre el motor, verificar buques en ambas direcciones y observar la flecha de corriente",
        "Cruzar únicamente a vela para no generar estela",
        "Navegar longitudinalmente dentro del canal comercial 2 millas hacia el Sur"
      ],
      correcta: 0,
      explicacion: "El Canal Mitre tiene fuerte corriente transversal y buques comerciales de gran porte: se cruza siempre con motor encendido y vigilancia activa."
    }
  };

  const LEG_UNEN_B = {
    id: "unen-b",
    desde: "Canal Emilio Mitre Km 25,2",
    hasta: "Poste UnEN B (Aguas Seguras)",
    puntoNotableCorto: "Poste UnEN B",
    rv: 81,
    distMn: 1.2,
    coordDesde: [-34.5173, -58.3512],
    coordHasta: [-34.5141, -58.3269],
    referencias: [
      "Poste de aguas seguras UnEN B (estructura fija, ya no es boya).",
      "Pilote N° 7 (marca especial amarilla) sobre la banda de estribor."
    ],
    peligros: "Obstrucciones y fondo sucio en el sector comprendido entre el Pilote N° 7 y el cauce del Canal Mitre.",
    recaudos: "Dejar el Pilote N° 7 SÍ O SÍ por estribor saliendo (por babor regresando).",
    check: {
      pregunta: "Saliendo desde el Km 25,2 del Mitre hacia el poste UnEN B, ¿por qué banda debe quedar obligatoriamente el Pilote N° 7?",
      opciones: [
        "Por estribor (saliendo hacia Colonia)",
        "Por babor (pegado al cordón de refulado)",
        "Es indistinto, no hay obstrucciones cerca"
      ],
      correcta: 0,
      explicacion: "El Pilote N° 7 debe quedar siempre por estribor al salir hacia UnEN B debido a obstrucciones y fondo sucio entre el pilote y el Mitre."
    }
  };

  const LEG_UNEN_A = {
    id: "unen-a",
    desde: "Poste UnEN B",
    hasta: "Poste UnEN A (Salida Refulado)",
    puntoNotableCorto: "Poste UnEN A",
    rv: 54,
    distMn: 2.2,
    coordDesde: [-34.5141, -58.3269],
    coordHasta: [-34.4929, -58.2916],
    referencias: [
      "Enfilación segura Paso UnEN B – UnEN A sobre el refulado del Canal Mitre.",
      "Poste de aguas seguras UnEN A marcando el ingreso a aguas abiertas de Playa Honda."
    ],
    peligros: "Cordón de refulado de dragado muy playo (<0,7 m en sectores, vela en bajantes) al Norte y Sur del paso.",
    recaudos: "No hace falta pasar pegado al poste UnEN A, pero darle amplio respeto al refulado manteniéndose sobre el eje del paso.",
    check: {
      pregunta: "¿Qué peligro flanquea el tramo entre Poste UnEN B y Poste UnEN A (Rv 054°)?",
      opciones: [
        "El cordón de refulado del Canal Mitre (muy baja profundidad, puede velar en bajante)",
        "Rocas de granito emergentes (Bajo La Laja)",
        "El gasoducto Buenos Aires–Montevideo"
      ],
      correcta: 0,
      explicacion: "El paso UnEN B–A atraviesa la abertura segura sobre el cordón de refulado del Mitre; salirse del eje implica alto riesgo de varadura."
    }
  };

  const LEG_MITRE_13 = {
    id: "mitre-13",
    desde: "Aguas Seguras Km 19,3",
    hasta: "Canal Mitre Km 13,6 (Pto. Buenos Aires)",
    puntoNotableCorto: "Canal Mitre Km 13,6",
    rv: 127,
    distMn: 13.0,
    coordDesde: [-34.4709, -58.4693],
    coordHasta: [-34.5995, -58.2587],
    referencias: [
      "Costa de Vicente López y CABA a estribor (Oeste); Canal Emilio Mitre a babor (Este).",
      "Tomas de Agua N° 3 y N° 2, Espigones del Puerto de Buenos Aires (cardinales Este) y pares Km 14,0 / Km 13,6."
    ],
    peligros: "Naufragios Norma Mabel (a 2,3 mn), Tida y Don Alejandro (hacia la costa), y Calipso / TN 1601 / TN 1175 en 'Los Pozos'. Intenso tráfico de mercantes y ferries.",
    recaudos: "Sonda sube progresivamente de 1,5 m a 4,0 m al llegar a Km 13,6. Máxima vigilancia visual y escucha VHF 16 / CONTRASE (L2G).",
    check: {
      pregunta: "En el tramo costero hacia Canal Mitre Km 13,6 (Rv 127°), ¿qué peligros aislados se dejan por estribor/costa y en 'Los Pozos'?",
      opciones: [
        "Norma Mabel, Tida, Don Alejandro y el grupo Calipso / TN 1601 / TN 1175",
        "Islas Farallón, San Gabriel y Bajo La Laja",
        "Bajo del Monarca y HMS Agamemnon"
      ],
      correcta: 0,
      explicacion: "A lo largo de las 13 mn hacia el Km 13,6 aparecen Norma Mabel, Tida, Don Alejandro, las Tomas de Agua y, cerca del Km 18,5 ('Los Pozos'), Calipso, TN 1601 y TN 1175."
    }
  };

  const LEG_LA_PANELA = {
    id: "la-panela",
    desde: "Canal Mitre Km 13,6",
    hasta: "Faro La Panela (paso por el Sur)",
    puntoNotableCorto: "Faro La Panela (Sur)",
    rv: 103,
    distMn: 91.5,
    coordDesde: [-34.5995, -58.2587],
    coordHasta: [-34.93, -56.447],
    referencias: [
      "Cruce diagonal Mitre Km 13,6; Canal Barra de Farallón (Km 43,2); Gasoducto BA–MVD (Mareógrafo Pilote Norden al N).",
      "Rada La Plata al Sur (PNA Monte Santiago L5F VHF 16/71); Cardinal Este Banco Ortiz; Faro La Panela (Fl(4)W 10s, 8M)."
    ],
    peligros: "Tráfico de buques rápidos (Buquebus) sobre la derrota; prohibido fondear sobre el gasoducto; Pontón Indio vela al N; cascos Deseado, Asunción, Miura, Tabaré II / Mister Hyde y Biguá (1 mn al W de La Panela).",
    recaudos: "Nota de seguridad (Cibernáutica / Kalfayan): pasar 0,5 a 1 mn al SUR del Faro La Panela (dejándolo a babor) para librar restingas, Biguá y tráfico directo. (Carta CVPB directa traza 102° al N).",
    check: {
      pregunta: "¿Por qué banda recomiendan Cibernáutica y Kalfayan franquear el Faro La Panela rumbo a Montevideo/Punta del Este?",
      opciones: [
        "Pasar 0,5 a 1 mn al SUR del faro (dejándolo a babor) para librar restingas, el casco Biguá y tráfico directo",
        "Pasar pegado a menos de 100 m por el Norte del faro",
        "Fondear sobre el gasoducto BA–MVD a esperar marea"
      ],
      correcta: 0,
      explicacion: "Pasar al Sur de La Panela (dejándola por babor) brinda mayor seguridad respecto de su restinga, el naufragio Biguá al Oeste y la derrota directa de ferries rápidos."
    }
  };

  const LEG_PTA_CARRETAS = {
    id: "pta-carretas",
    desde: "Faro La Panela (Sur)",
    hasta: "Punta Carretas (Sur Emisario)",
    puntoNotableCorto: "Punta Carretas (Emisario)",
    rv: 102,
    distMn: 14.7,
    coordDesde: [-34.93, -56.447],
    coordHasta: [-34.9623, -56.155],
    referencias: [
      "Punta Yeguas y Faro Cerro de Montevideo (Fl(3)W 10s, 19M) al Norte.",
      "Cruce Canal de Acceso a Montevideo (entre Km 4,0 y Km 6,5).",
      "Faro Punta Carretas / Punta Brava (Fl(1)W/R 10s, 18,5M) y boya Cardinal Sur N° 1 del emisario."
    ],
    peligros: "Naufragios DH2 y Admiral Graf Spee al Sur; intenso tráfico portuario en Canal Acceso MVD; difusores submarinos del emisario al Norte de Cardinal Sur N° 1.",
    recaudos: "Comunicar obligatoriamente por VHF Canal 16 a Control Montevideo (CWC 39) antes de cruzar el Canal de Acceso. Respetar siempre por el SUR la Cardinal Sur N° 1.",
    check: {
      pregunta: "¿Qué acción es obligatoria antes de cruzar el Canal de Acceso al Puerto de Montevideo (Km 4,0–6,5)?",
      opciones: [
        "Contactar a Control Montevideo (CWC 39) por VHF Canal 16 anunciando intención de cruce y destino",
        "Cruzar al Norte de la Cardinal Sur N° 1 pegado a Punta Carretas",
        "Llamar a Control Colonia por VHF Canal 11"
      ],
      correcta: 0,
      explicacion: "Control Montevideo (CWC 39, PNN) exige aviso previo por VHF Canal 16 antes de cruzar su canal comercial. Además, el emisario de Punta Carretas se franquea siempre por el Sur de la Cardinal Sur N° 1."
    }
  };

  const ROUTES = [
    {
      id: "colonia",
      nombre: "Colonia del Sacramento",
      tituloLargo: "CNSI → Colonia del Sacramento",
      nivel: "timonel",
      badgeCurso: "Timonel y Patrón",
      dm: 10,
      dmTexto: "~10° W (Rm ≈ Rv + 10°)",
      duracion: "6 a 8 horas (a 5 kt)",
      cartas: "SHN H-118, H-155, H-117 · SOHMA 52",
      determinante: "1,20 m al cero SI (Ex Costanero)",
      resumen: "Clásico cruce del Río de la Plata Superior desde el Club Náutico San Isidro por Paso UnEN B–A, con dos opciones de recalada: por el Sur (más segura) o por el Norte (más corta pero con peligros a ambas bandas).",
      variantes: [
        {
          id: "sur",
          nombre: "Por el Sur (Recomendada)",
          tag: "Más segura · Mayor profundidad",
          distanciaTotal: "34,5 mn",
          nota: "Tiene más tramos pero es la ruta más segura: las islas Farallón y San Gabriel y el casco Viena quedan por babor (Norte), con aguas francas hacia el Sur.",
          tramos: [
            LEG_EX_COSTANERO,
            LEG_MITRE_25,
            LEG_UNEN_B,
            LEG_UNEN_A,
            {
              id: "farallon-60",
              desde: "Poste UnEN A",
              hasta: "Canal Paso del Farallón Km 60,1",
              puntoNotableCorto: "Farallón Km 60,1",
              rv: 93,
              distMn: 17.6,
              coordDesde: [-34.4929, -58.2916],
              coordHasta: [-34.5063, -57.9372],
              referencias: [
                "Travesía a río abierto (compensar ±5° por deriva); al acercarse se avista el Faro de Isla Farallón (Fl(2)W 10s, 9M).",
                "Por babor se ve SIEMPRE el mástil del naufragio Lambaré (2 boyas) y detrás el par Km 62,4."
              ],
              peligros: "Cascos hundidos balizados en ruta (A.V.H.R. N° 4, Don Américo, Louis, Prin Sea), mayor oleaje al acercarse a Uruguay y ferries rápidos en el Canal Uruguayo.",
              recaudos: "Basta cruzar entre Km 60,1 y Km 62,4. Encender SIEMPRE el motor antes de cruzar, chequear buques rápidos y avisar ingreso a Control Colonia (VHF 11 / 16).",
              check: {
                pregunta: "Al aproximarte al Canal Paso del Farallón por el Sur (Km 60,1–62,4), ¿qué naufragio con mástil siempre visible aparece por babor?",
                opciones: [
                  "Lambaré (marcado por 2 boyas, con el par Km 62,4 detrás)",
                  "Ventarrón III (cuyo mástil cayó)",
                  "Admiral Graf Spee"
                ],
                correcta: 0,
                explicacion: "El Lambaré tiene 2 boyas y su mástil se ve siempre por babor antes de cruzar entre el Km 60,1 y el Km 62,4 del Canal Uruguayo."
              }
            },
            {
              id: "viena",
              desde: "Canal Paso del Farallón Km 60,1",
              hasta: "Casco hundido Viena",
              puntoNotableCorto: "Casco hundido Viena",
              rv: 78,
              distMn: 1.5,
              coordDesde: [-34.5063, -57.9372],
              coordHasta: [-34.5008, -57.907],
              referencias: [
                "Boya de peligro aislado del casco hundido Viena (fondeada al SE del casco).",
                "Islas Farallón y San Gabriel claramente visibles por babor."
              ],
              peligros: "Restingas que despiden hacia el SE las islas Farallón (dar 5 cables de respeto) y San Gabriel; baja sonda si uno se pega al Norte.",
              recaudos: "Dejar la boya del Viena por babor y vigilar la ecosonda para no bajar de 1,8 m de profundidad.",
              check: {
                pregunta: "Yendo a Colonia por el Sur, ¿por qué banda se deja la boya del casco hundido Viena y las islas Farallón/San Gabriel?",
                opciones: [
                  "Por babor (al Norte de nuestra derrota), cuidando sonda ≥ 1,8 m",
                  "Por estribor (al Sur de nuestra derrota)",
                  "Se pasa entre Farallón y San Gabriel"
                ],
                correcta: 0,
                explicacion: "En la ruta Sur tanto el Viena como las islas Farallón y San Gabriel quedan por babor, manteniéndose en aguas más profundas al Sur."
              }
            },
            {
              id: "boya-3",
              desde: "Casco hundido Viena",
              hasta: "Boya N° 3 (Canal San Gabriel)",
              puntoNotableCorto: "Boya N° 3 (Enfilación)",
              rv: 67,
              distMn: 2.5,
              coordDesde: [-34.5008, -57.907],
              coordHasta: [-34.4772, -57.8648],
              referencias: [
                "Enfilación visual clave: Antena de TV metálica roja y blanca (84 m) alineada con el Faro de Colonia (Rv 065°–069°).",
                "Boya lateral verde N° 3 del Canal San Gabriel (Fl(1)G 5s)."
              ],
              peligros: "Tráfico de buques rápidos de pasajeros entrando o saliendo del Puerto Comercial de Colonia; corriente de hasta 2 kt.",
              recaudos: "Mantener la enfilación Antena + Faro hasta la Boya N° 3; dejar buen margen a San Gabriel por babor.",
              check: {
                pregunta: "¿Qué enfilación visual guía el tramo entre el casco Viena y la Boya N° 3 (Rv 067°)?",
                opciones: [
                  "La Antena de TV (84 m) enfilada con el Faro de Colonia",
                  "El Faro Farallón enfilado con Islas López",
                  "La Baliza Santa Rita enfilada con Roca Beaumanoir"
                ],
                correcta: 0,
                explicacion: "Alinear la Antena de TV roja y blanca con el Faro de Colonia (Rv 065°–069°) lleva directamente desde el Viena hasta la Boya N° 3."
              }
            },
            {
              id: "santa-rita-sur",
              desde: "Boya N° 3 (San Gabriel)",
              hasta: "Baliza Santa Rita (Pto. de Yates)",
              puntoNotableCorto: "Baliza Santa Rita (Puerto)",
              rv: 45,
              distMn: 0.8,
              coordDesde: [-34.4772, -57.8648],
              coordHasta: [-34.4674, -57.8531],
              referencias: [
                "Boya Cardinal Este → Boya de Aguas Seguras → Baliza roja Santa Rita (Fl(1)R 4,5s) en la punta de la escollera.",
                "Por estribor: Punta San Pedro (Faro Colonia), Punta de Colonia y Punta Santa Rita."
              ],
              peligros: "Por babor: Bajo La Laja (0,6–0,9 m con rocas y casco sin balizar; rompe con vientos del 2° y 3° cuadrante) y Roca Anita (boya roja ciega). Corriente fuerte de hasta 2 kt.",
              recaudos: "Desde la boya de Aguas Seguras enfilar al ingreso del puerto dejando margen con la escollera; preparar amarra y defensas.",
              check: {
                pregunta: "Entre la Boya N° 3 y la Baliza Santa Rita (Rv 045°), ¿qué peligros críticos quedan por babor?",
                opciones: [
                  "Bajo La Laja (0,6–0,9 m con rocas que velan) y Roca Anita",
                  "Roca Beaumanoir e Islas López",
                  "Banco de los Pescadores y Arroyo Riachuelo"
                ],
                correcta: 0,
                explicacion: "En este tramo final Bajo La Laja y Roca Anita quedan por babor (Oeste) y Punta San Pedro por estribor (Este)."
              }
            }
          ]
        },
        {
          id: "norte",
          nombre: "Por el Norte (Corriente fuerte)",
          tag: "Menos tramos · Peligros a ambas bandas",
          distanciaTotal: "33,9 mn",
          nota: "Menos cambios de rumbo pero con peligros rocosos a AMBAS bandas y corrientes de hasta 2 nudos (creciente al WNW, bajante al SE). No hacer con malas condiciones ni gran calado en bajante.",
          tramos: [
            LEG_EX_COSTANERO,
            LEG_MITRE_25,
            LEG_UNEN_B,
            LEG_UNEN_A,
            {
              id: "farallon-64",
              desde: "Poste UnEN A",
              hasta: "Canal Paso del Farallón Km 64,8",
              puntoNotableCorto: "Farallón Km 64,8",
              rv: 84,
              distMn: 17.2,
              coordDesde: [-34.4929, -58.2916],
              coordHasta: [-34.465, -57.945],
              referencias: [
                "Par de boyas laterales Km 64,8 del Canal Paso del Farallón.",
                "Faro de Isla Farallón visible por estribor desde ~8 mn antes."
              ],
              peligros: "Cascos hundidos balizados en Playa Honda (Rocca N° 10, Vizcaíno N° 15, A.V.H.R. N° 4, Barcaza 916-B, Picaflor sin balizar). Corrientes transversales fuertes.",
              recaudos: "Cruzar el Canal Uruguayo con motor encendido, vigilancia de ferries y aviso a Control Colonia por VHF 11 / 16.",
              check: {
                pregunta: "¿Cómo corren las corrientes en el Paso Norte de Colonia (hasta 2 nudos)?",
                opciones: [
                  "Creciente tira al WNW y bajante tira al SE",
                  "No hay corriente significativa en esa zona",
                  "Siempre corren hacia el Norte"
                ],
                correcta: 0,
                explicacion: "En el Paso Norte la corriente es intensa (hasta 2 kt): creciente tira al WNW y bajante al SE. Por eso no se recomienda con mal tiempo."
              }
            },
            {
              id: "paso-norte-colonia",
              desde: "Canal Paso del Farallón Km 64,8",
              hasta: "Baliza Santa Rita (Paso Norte)",
              puntoNotableCorto: "Baliza Santa Rita (Norte)",
              rv: 91,
              distMn: 4.6,
              coordDesde: [-34.465, -57.945],
              coordHasta: [-34.4674, -57.8531],
              referencias: [
                "Apuntar unos grados al sur del tanque de agua blanco al NE del puerto y luego Rv 090°–091° a la boya de Aguas Seguras / Baliza Santa Rita.",
                "Pasillo de ~1 mn de ancho entre Islas López (babor) e Isla San Gabriel (estribor)."
              ],
              peligros: "BABOR (Norte): Roca Beaumanoir (2,1 m, boya ciega), Islas López (piedras de 0,5–1,8 m) y casco Helios. ESTRIBOR (Sur): Farallón (dar 1 mn), San Gabriel (mín. 2 cables), Ventarrón III (palo tumbado, NO se ve), Bajo La Laja (0,6 m) y Roca Anita.",
              recaudos: "Apuntar siempre al NORTE de la boya de Aguas Seguras / Baliza Santa Rita para quedar bien librado de Bajo La Laja y Roca Anita al Sur.",
              check: {
                pregunta: "Navegando el Paso Norte hacia Colonia (Rv 091°), ¿cuál de estos peligros queda por BABOR (Norte) y cuál por ESTRIBOR (Sur)?",
                opciones: [
                  "Babor: Roca Beaumanoir e Islas López (Helios) · Estribor: San Gabriel, Ventarrón III y Bajo La Laja",
                  "Babor: San Gabriel y Bajo La Laja · Estribor: Roca Beaumanoir e Islas López",
                  "No hay peligros por babor en la ruta Norte"
                ],
                correcta: 0,
                explicacion: "En la Ruta Norte hay peligros rocosos a ambas bandas: Beaumanoir, Islas López y Helios por babor; Farallón, San Gabriel, Ventarrón III (sin palo visible), Bajo La Laja y Roca Anita por estribor."
              }
            }
          ]
        }
      ],
      operativo: {
        vhf: [
          { canal: "16", uso: "Llamada, seguridad y EMERGENCIAS (escucha obligatoria)" },
          { canal: "11", uso: "Control Colonia ROU — Operaciones Portuarias (CWC 23)" },
          { canal: "74", uso: "Club Náutico San Isidro (CNSI)" },
          { canal: "71", uso: "Club Yachting y Pesca de Colonia · Canal Emilio Mitre" },
          { canal: "81", uso: "Canal Colonia" },
          { canal: "6 / 8", uso: "Comunicaciones barco a barco" },
          { canal: "9 / 15", uso: "9: PNA Buenos Aires · 15: Avisos meteorológicos" },
          { canal: "68 / 69", uso: "Prefectura Nacional Naval ROU (y 68 PNA San Isidro L5J)" },
          { canal: "70 / 72 / 73", uso: "Clubes Náuticos" }
        ],
        llamadoTipo: "“Control Colonia para [Nombre del barco], matrícula REY [XXXXXX], somos [X] tripulantes y nuestro ETA estimado es a las [HH:MM].”",
        checklistPre: [
          "Rol online en dnau.prefecturanaval.gob.ar: cargar entrada 2–3 días antes; aprobado, cargar salida. Imprimir 4 copias de entrada y 3 de salida.",
          "Revisar nivel de aceite del motor y de la pata del motor, y nivel de gasoil.",
          "Asegurar 3 chalecos/salvavidas en cubierta (pasados por el pasacabo).",
          "Cerrar esclusas de pileta de cocina y baño (en viajes largos pasar el baño a agua de río).",
          "Cazar el popel, preparar cabo con mosquetón para amarre y encender VHF en Canal 16.",
          "Verificar tabla de mareas, pronóstico y llevar siempre traje de agua, protector solar y anteojos."
        ],
        checklistCruce: [
          "Controlar periódicamente posibles pérdidas de aceite del motor y nivel de gasoil (orientativo a motor: ~2.000 rpm ≈ 5 kt; 3 h ≈ media marca).",
          "Revisar sentinas (bajo los pisos) para descartar ingreso de agua.",
          "Llevar bitácora anotando hora, rumbo y sonda en cada punto notable.",
          "Para la vuelta, sumar o restar 180° a cada rumbo y re-evaluar la corriente."
        ],
        amarreTramites: [
          "Boyas al borneo: cuestan la mitad que muelle, pero NO hay servicio de lancha (requiere bote auxiliar / chinchorro).",
          "Muelle / Escollera: contra el muelle no hay suficiente profundidad → amarrar proa a la escollera. Proteger los cabos del roce/ruido por oleaje y dejar margen según amplitud de marea.",
          "Trámite en Colonia: primero abonar amarra y pedir libre deuda; con ese comprobante hacer rol de entrada y salida juntos en Prefectura/Migraciones para evitar demoras al volver.",
          "Teléfonos útiles en Colonia: Prefectura (España 254 · 2688 / 2109) · Migraciones (Gral. Flores · 2126) · Aduanas (3047) · Hidrografía (2008) · Consulado AR (2093)."
        ],
        peligrosArea: {
          farosBalizas: [
            { nombre: "Faro de Colonia del Sacramento", codigo: "Fl(1)R 9s · 34 m · 10,7 M", detalle: "Torre blanca con cúpula a franjas rojas y blancas sobre Punta San Pedro. Su luz roja es difícil de distinguir contra las luces de la ciudad; enfilarlo con la Antena de TV (84 m) al 065°–069°." },
            { nombre: "Faro Isla Farallón", codigo: "Fl(2)W 10s · 26 m · 9 M", detalle: "Torre cilíndrica blanca con cúpula roja y blanca sobre Isla Farallón (3,2 mn al WSW de Colonia). Referencia clave desde ~8 mn antes de cruzar el Canal Uruguayo." },
            { nombre: "Baliza Santa Rita (Escollera)", codigo: "R Fl(1)R 4,5s · 5,5 M", detalle: "Baliza lateral roja en el morro de la escollera exterior del Puerto de Yates. A su pie la boya de Aguas Seguras opera como recalada." },
            { nombre: "Espeques UnEN B / UnEN A y Pilote N° 7", codigo: "Mo(A)W 4s/8s · Y Fl(5)Y 13s", detalle: "UnEN B y A marcan el paso seguro (044°–224°) sobre el refulado del Mitre. Mitre Km 25,2 V (Fl(3)G 12s) tiene flecha de corriente; Pilote N° 7 (amarillo) siempre a estribor saliendo." },
            { nombre: "Boya N° 3 y Canal San Gabriel", codigo: "G Fl(1)G 5s", detalle: "Boya verde lateral de babor en la aproximación Sur, seguida de la Cardinal Este y Aguas Seguras hacia Santa Rita." }
          ],
          piedrasBajos: [
            { nombre: "Bajo La Laja (CRÍTICO)", sonda: "0,6–0,9 m (vela)", detalle: "Bajo de piedra a mitad de camino entre San Gabriel y Punta San Pedro con rocas y un casco sin balizar que velan en bajamar. Rompe con vientos del 2° y 3° cuadrante." },
            { nombre: "Roca Anita", sonda: "4,0 m · Boya roja ciega", detalle: "Entre Bajo La Laja (250 m) y Punta San Pedro (950 m), señalada por boya roja ciega al NE. En Ruta Sur queda a babor; en Ruta Norte al Sur." },
            { nombre: "Roca Beaumanoir", sonda: "2,1 m · Peligro aislado ciega", detalle: "Bajofondo pedregoso 7,5 cables al Este del Canal Farallón (entre Km 64,8 y Km 66,8). Peligro por babor en la Ruta Norte." },
            { nombre: "Islas López y arrecifes", sonda: "0,5–1,8 m (aflora)", detalle: "Islas de piedra sin vegetación rodeadas de rocas emergentes y bajofondos al E, S y SW. Al SW de López Oeste yace el casco encallado del Helios." },
            { nombre: "Restingas de Farallón y San Gabriel", sonda: "Roca / Piedra", detalle: "Dar 5 cables a 1 mn de respeto a Farallón y mínimo 2 cables a San Gabriel (despide restinga NW de 340 m parcialmente sumergida)." },
            { nombre: "Bajo Garnet y Banco de los Pescadores", sonda: "4,4 m / 2,3 m", detalle: "Bajo Garnet (Cardinal Oeste N° 2 al inicio del Canal San Gabriel, 4,4 m). Al Sur de Colonia se extiende el Banco de los Pescadores (arena, varios naufragios)." },
            { nombre: "Refulado del Canal Mitre y Ex Costanero", sonda: "<0,7 m / 1,20 m", detalle: "Cordón de refulado al Norte y Sur de UnEN B–A (vela en bajante) y determinante 1,20 m al cero SI entre Km 20,2 y Km 19,3 del Ex Costanero." }
          ],
          naufragios: [
            { nombre: "Lambaré y Viena (Ruta Sur)", estado: "Balizados BRB", detalle: "Lambaré (2 boyas al W del Farallón Km 62,4, mástil visible SIEMPRE). Viena (peligro aislado al S de Farallón, dejar a babor)." },
            { nombre: "Ventarrón III (Ruta Norte)", estado: "Sin palo visible", detalle: "Velero de madera a 7 cables al 280° del muelle de San Gabriel. Su mástil se tumbó y hoy NO se ve sobre el agua." },
            { nombre: "Zona prohibida Lord Clive", estado: "Boya especial Y", detalle: "Área prohibida de 100 m de radio en proximidades del acceso al Puerto de Yates por tareas sobre el naufragio histórico." },
            { nombre: "Cascos en Playa Honda", estado: "Balizados / Sin balizar", detalle: "Balizados: Norma Mabel, Rocca N° 10, Vizcaíno N° 15, A.V.H.R. N° 4, Don Américo, Barcaza 916-B, Louis, Prin Sea. Sin balizar: Beer (vela mástil), Alfa I Tigra, Picaflor, Evaristo L." }
          ]
        }
      }
    },
    {
      id: "la-plata",
      nombre: "La Plata",
      tituloLargo: "CNSI → Puerto de La Plata (Río Santiago)",
      nivel: "patron",
      badgeCurso: "Exclusivo Patrón",
      dm: 10.5,
      dmTexto: "~10,5° W (Rm ≈ Rv + 11°)",
      duracion: "7 a 9 horas (a 5 kt)",
      cartas: "SHN H-155, H-118, H-113, H-116, H-157",
      determinante: "1,20 m al cero SI (Ex Costanero) · Canal La Plata 8,5 m",
      resumen: "Derrota costera 100% argentina (41,9 mn) desde el CNSI pasando frente a Buenos Aires, Quilmes y Punta Lara hasta Cuatro Bocas / Río Santiago, con especial atención al cruce del Canal de Acceso y las escolleras semisumergidas del Canal La Plata.",
      variantes: [
        {
          id: "costera",
          nombre: "Derrota Costera (Acceso Km 12 → Km 8,0)",
          tag: "Validada SHN / CVPB 2025 · 100% aguas argentinas",
          distanciaTotal: "41,9 mn",
          nota: "Navegación costera con la ribera argentina siempre a estribor. No requiere despacho internacional (solo aviso VHF a PNA Isla Monte Santiago antes de entrar al Canal La Plata).",
          tramos: [
            LEG_EX_COSTANERO,
            {
              id: "acceso-ba-12",
              desde: "Aguas Seguras Km 19,3",
              hasta: "Canal de Acceso Bs. As. Km 12,0",
              puntoNotableCorto: "Canal Acceso Bs. As. Km 12",
              rv: 127,
              distMn: 14.4,
              coordDesde: [-34.4709, -58.4693],
              coordHasta: [-34.6136, -58.236],
              referencias: [
                "Costa de Vicente López y CABA a estribor; Canal Emilio Mitre a babor.",
                "Tomas de Agua N° 3 y N° 2, Espigones (cardinales Este), Los Pozos (Km 18,5) y Boya Cardinal Este en la unión Mitre / Acceso.",
                "Cruce del Canal de Acceso entre boyas verdes Km 11,0 (Oeste) y Km 12,0 (al frente)."
              ],
              peligros: "Naufragios Norma Mabel, Tida, Don Alejandro y grupo Calipso / TN 1601 / TN 1175. Intenso tráfico de mercantes, remolcadores y ferries rápidos.",
              recaudos: "Sonda sube de 1,5 m a 4,0 m. Cruzar el Canal de Acceso con motor listo, máxima vigilancia visual y escucha CONTRASE (L2G, VHF 09 / 16).",
              check: {
                pregunta: "Yendo desde el CNSI hacia Puerto de La Plata (Rv 127°), ¿a qué altura se cruza el Canal de Acceso al Puerto de Buenos Aires?",
                opciones: [
                  "Entre el Km 11,0 y el Km 12,0 (al Sur de la bifurcación con el Canal Mitre, con boya Cardinal Este al Este)",
                  "Por el Km 25,2 del Canal Mitre rumbo a UnEN B",
                  "Por el Km 43,2 del Canal Barra de Farallón"
                ],
                correcta: 0,
                explicacion: "En la derrota a La Plata se cruza el Canal de Acceso entre Km 11,0 y Km 12,0, justo al Sur de su bifurcación con el Canal Mitre."
              }
            },
            {
              id: "laplata-km8",
              desde: "Canal Acceso Bs. As. Km 12,0",
              hasta: "Canal Acceso La Plata Km 8,0",
              puntoNotableCorto: "Recalada La Plata Km 8,0",
              rv: 120,
              distMn: 21.6,
              coordDesde: [-34.6136, -58.236],
              coordHasta: [-34.7945, -57.8588],
              referencias: [
                "Costas de Avellaneda, Quilmes, Bernal, Hudson y Punta Lara a estribor (Sur); Rada La Plata (buques fondeados) al Norte.",
                "Par de balizas laterales del Km 8,000 del Canal La Plata: bases BLANCAS (las del Km 7,700 tienen bases negras)."
              ],
              peligros: "Naufragios Dora y 242-B (al N/NW), vertedero de dragado, Punta Memoria, Contenedor Norte/Sur, gasoducto Cruz del Sur (franja 1 mn con boyas amarillas + Aredelta I) y Don Agustín (dejar al SW antes de embocar Km 8,0).",
              recaudos: "Escuchar VHF Canal 12 (Rada La Plata / Zona Común) por tráfico de buques y lanchas de prácticos. Solicitar autorización de ingreso a PNA Monte Santiago (VHF 16 o 71) ANTES del Km 8,0.",
              check: {
                pregunta: "¿Cómo se distinguen visualmente las balizas del par Km 8,000 del Canal de Acceso a La Plata de las del Km 7,700, y qué canal VHF coordina la Rada?",
                opciones: [
                  "Km 8,000 tiene bases BLANCAS (Km 7,700 bases negras) · Rada La Plata se escucha en VHF 12 y autorización en VHF 16/71",
                  "Km 8,000 son boyas cardinales amarillas · Se avisa a Control Colonia en VHF 11",
                  "No tiene balizamiento exterior · Se ingresa directo sin avisar por radio"
                ],
                correcta: 0,
                explicacion: "Las balizas del Km 8,000 tienen bases blancas (Km 7,700 negras). Antes de ingresar hay que pedir autorización a PNA Isla Monte Santiago por VHF 16 o 71 y monitorear la Rada en VHF 12."
              }
            },
            {
              id: "laplata-cuatro-bocas",
              desde: "Canal Acceso La Plata Km 8,0",
              hasta: "Cuatro Bocas / Río Santiago (Clubes)",
              puntoNotableCorto: "Cuatro Bocas (La Plata)",
              rv: 203,
              distMn: 3.7,
              coordDesde: [-34.7945, -57.8588],
              coordHasta: [-34.8506, -57.8881],
              referencias: [
                "Canal balizado de 12 km con espeques laterales verdes y rojos sobre ambos veriles.",
                "Destacamento PNA Isla Monte Santiago Oeste sobre estribor (Km 3,200) y desembocadura en Cuatro Bocas / Río Santiago (tras Km 1,820)."
              ],
              peligros: "CRÍTICO: Desde Km 8,0 hacia adentro corren DOS ESCOLLERAS DE PIEDRA SEMISUMERGIDAS a ambos lados del canal (viejos postes velan en bajamar) y doble escollera sumergida desde Km 4,540 a estribor hasta Km 3,200. Posibles troncos sumergidos y lanchas de prácticos (casco amarillo).",
              recaudos: "Navegar EXCLUSIVAMENTE a motor (~4 kt de velocidad de seguridad; prohibido navegar a vela dentro del canal) y NUNCA salirse del eje entre balizas. Ingresar SIEMPRE por el par Km 8,0 o antes hacia aguas abiertas.",
              check: {
                pregunta: "Dentro del Canal de Acceso al Puerto de La Plata (desde Km 8,0 a Rv 203°), ¿qué dos reglas son obligatorias por seguridad?",
                opciones: [
                  "Navegar exclusivamente a motor (vela prohibida) y no salir jamás de veriles por las escolleras de piedra semisumergidas",
                  "Acortar por fuera del veril rojo entre Km 6 y Km 4 para evitar olas",
                  "Entrar únicamente a vela a máxima velocidad"
                ],
                correcta: 0,
                explicacion: "Está prohibida la navegación a vela dentro del canal de La Plata y entre Km 8,0 y Km 3,2 hay escolleras de piedra semisumergidas muy peligrosas inmediatamente fuera de los veriles."
              }
            }
          ]
        }
      ],
      operativo: {
        vhf: [
          { canal: "16 / 71", uso: "PNA Isla Monte Santiago (L5F) — autorización obligatoria antes de ingresar al Km 8,0" },
          { canal: "12", uso: "Operaciones Rada La Plata y Canal Zona Común (buques y prácticos)" },
          { canal: "9 / 16", uso: "CONTRASE Buenos Aires (L2G) — cruce Canal de Acceso Km 11–12" },
          { canal: "68 / 74", uso: "PNA San Isidro (L5J · 68) · Club Náutico San Isidro (74)" },
          { canal: "16 / 71", uso: "Club de Regatas La Plata y Club Náutico Ciudad de Berisso" },
          { canal: "16 / 88", uso: "Club Náutico Ensenada (16) · Centro Naval Delegación La Plata (16 y 88)" }
        ],
        llamadoTipo: "“Prefectura Monte Santiago (L5F) para [Nombre del barco], matrícula REY [XXXXXX], estamos en proximidades del Km 8,0, solicitamos autorización para ingresar al Canal de Acceso a motor rumbo a [Club de destino].”",
        checklistPre: [
          "Navegación íntegramente en aguas argentinas (no requiere trámite migratorio ni bandera de cortesía, pero sí rol/despacho si corresponde por distancia/club y consulta previa de amarra de cortesía).",
          "Verificar tabla de mareas (determinante 1,20 m en Ex Costanero) y pronóstico (Sudestada complica el cruce del Acceso y la entrada al Km 8,0).",
          "Revisar motor y combustible: los últimos 3,7 mn dentro del Canal La Plata se recorren OBLIGATORIAMENTE a motor."
        ],
        checklistCruce: [
          "Monitorear CONTRASE (VHF 09/16) al cruzar el Canal de Acceso Bs. As. (Km 11–12) y VHF 12 al acercarse a Rada La Plata.",
          "Identificar la franja de 1 mn del Gasoducto Cruz del Sur (boyas especiales amarillas) y el casco Don Agustín antes de girar al 203°.",
          "Dentro del canal (Km 8,0 → Cuatro Bocas): 4 kt de velocidad de seguridad, vigilancia de lanchas de prácticos (casco amarillo / cabinado blanco) y estrictamente entre balizas."
        ],
        amarreTramites: [
          "Clubes en Cuatro Bocas / Río Santiago (excelente abrigo contra todos los vientos): Club de Regatas La Plata (Arroyo Doña Flora, VHF 16/71), Club Náutico Ensenada (VHF 16), Centro Naval (VHF 16/88) y Club Náutico Berisso (VHF 16/71).",
          "Si se requiere despacho en PNA Delegación Ensenada (Av. Almte. Brown 1925), debe realizarse por vía terrestre ya que el muelle contiguo es de uso comercial exclusivo."
        ],
        peligrosArea: {
          farosBalizas: [
            { nombre: "Par Km 8,000 Canal La Plata", codigo: "Iso(1)R 2s / Iso(1)G 2s AIS", detalle: "Balizas laterales de entrada al tramo entre escolleras. Bases BLANCAS para diferenciarlas del par Km 7,700 (bases negras)." },
            { nombre: "Cardinal Este bifurcación Mitre / Acceso", codigo: "BYB Q(3)W", detalle: "Emplazada en el vértice de unión del Canal Emilio Mitre y el Canal de Acceso al Puerto de Buenos Aires (al Este del cruce Km 11–12)." },
            { nombre: "Boyas especiales Gasoducto Cruz del Sur", codigo: "Y (franja 1 mn)", detalle: "Señalizan la traza submarina del gasoducto que cruza perpendicularmente la derrota; prohibido fondear." },
            { nombre: "Tomas de Agua N° 3 y N° 2 (CABA)", codigo: "W Fl(2)W 8s / 6s", detalle: "Estructuras circulares de hormigón blancas sobre la costa de Palermo/Aeroparque, junto a las cardinales Este de los espigones." }
          ],
          piedrasBajos: [
            { nombre: "Escolleras de piedra semisumergidas (CRÍTICO)", sonda: "Vela en bajamar", detalle: "Limitan ambos lados del Canal La Plata desde Km 8,0 hasta Km 3,2 con viejos postes que afloran en bajamar. Desde Km 4,540 (estribor) nace una doble escollera semisumergida." },
            { nombre: "Vertedero de dragado (Avellaneda/Quilmes)", sonda: "Variable", detalle: "Zona de descarga de sedimentos de dragas al Sur del Canal de Acceso; puede presentar sondas distintas a la carta." },
            { nombre: "Tosca costera (Quilmes / Punta Lara)", sonda: "T / F", detalle: "Fondo duro de tosca hacia la costa (mal tenedero). Mantenerse alejado de la ribera hasta el Km 8,0." },
            { nombre: "Ex Canal Costanero (salida CNSI)", sonda: "1,20 m al cero SI", detalle: "Determinante entre Km 20,2 y Aguas Seguras Km 19,3; bancos Oeste y Este muy playos." }
          ],
          naufragios: [
            { nombre: "Norma Mabel, Tida y Don Alejandro", estado: "Balizados BRB", detalle: "Sobre el tramo costero entre San Isidro y Buenos Aires (Norma Mabel reposicionado por UnEN en 2025)." },
            { nombre: "Calipso, TN 1601 y TN 1175 (Los Pozos)", estado: "Boya BRB + boyarín", detalle: "Comparten balizamiento a la altura del Km 18,5 del Canal Mitre." },
            { nombre: "Dora y Remolcador 242-B", estado: "Balizados BRB", detalle: "A 4,6 y 5,5 mn al SE del Km 12,0, al NW de la derrota." },
            { nombre: "Punta Memoria, Contenedores N/S y Aredelta I", estado: "Balizados BRB", detalle: "Punta Memoria y dos contenedores hundidos al Sur de la derrota; Aredelta I sobre la franja del gasoducto Cruz del Sur." },
            { nombre: "Don Agustín y troncos interiores", estado: "Balizado / Sin balizar", detalle: "Don Agustín (BRB Fl(2)W 8s) al NW del Km 8,0 (dejar al SW al aproximar). Dentro del canal tras Km 3,2 puede haber troncos hundidos." }
          ]
        }
      }
    },
    {
      id: "sauce",
      nombre: "Puerto Sauce (J. Lacaze)",
      tituloLargo: "CNSI → Puerto Sauce (Juan Lacaze)",
      nivel: "patron",
      badgeCurso: "Exclusivo Patrón",
      dm: 10.5,
      dmTexto: "~10,5° W (Rm ≈ Rv + 11°)",
      duracion: "9 a 12 horas (a 5 kt)",
      cartas: "SHN H-154, H-117, H-118, H-130, H-116 · SOHMA 51",
      determinante: "1,20 m al cero SI (Ex Costanero) · Puerto Sauce >2,8 m",
      resumen: "Derrota de 54,4 mn desde el CNSI hasta Puerto José Carbajal 'El Sabalero' (Puerto Sauce, Juan Lacaze): comparte los 5 primeros tramos de Colonia por el Sur hasta el Farallón Km 60,1 y continúa al Este por el Canal del Norte uruguayo librando el Banco de los Pescadores, Rocas de Las Pipas y Punta Artilleros.",
      variantes: [
        {
          id: "canal-norte",
          nombre: "Por UnEN B–A y Canal del Norte (Sur de Colonia)",
          tag: "Validada SHN / CVPB 2025 · 54,4 mn",
          distanciaTotal: "54,4 mn",
          nota: "Idéntica a Colonia por el Sur hasta Farallón Km 60,1; luego bordea Colonia, Riachuelo, Rocas de Las Pipas y Punta Artilleros con excelente vista costera uruguaya hasta Puerto Sauce.",
          tramos: [
            LEG_EX_COSTANERO,
            LEG_MITRE_25,
            LEG_UNEN_B,
            LEG_UNEN_A,
            {
              id: "sauce-farallon-60",
              desde: "Poste UnEN A",
              hasta: "Canal Paso del Farallón Km 60,1",
              puntoNotableCorto: "Farallón Km 60,1",
              rv: 93,
              distMn: 17.4,
              coordDesde: [-34.4929, -58.2916],
              coordHasta: [-34.5063, -57.9372],
              referencias: [
                "Travesía Playa Honda (sonda sube de 2,1 m a 4,6 m); Faro Isla Farallón (Fl(2)W 10s, 9M) a proa y mástiles del Lambaré por babor.",
                "Cruce del Canal Paso del Farallón por el par lateral Km 60,1."
              ],
              peligros: "Cascos Rocca N° 10, A.V.H.R. N° 4, Don Américo, Prin Sea (1,8 mn antes del canal) y cascos sin balizar (Beer, Alfa I Tigra, Mungodes).",
              recaudos: "Cruzar el Canal Uruguayo con motor encendido, vigilar ferries rápidos e informar ingreso a aguas uruguayas por VHF Canal 16 (Control Colonia CWC 23).",
              check: {
                pregunta: "Al cruzar el Canal Paso del Farallón por el Km 60,1 rumbo a Puerto Sauce, ¿qué trámite radial es obligatorio al ingresar a aguas uruguayas?",
                opciones: [
                  "Llamar a la costera uruguaya (Control Colonia CWC 23) por VHF Canal 16 informando matrícula, posición, tripulantes y destino (y llevar bandera de cortesía)",
                  "No hace falta reportarse hasta amarrar en Juan Lacaze",
                  "Llamar por VHF Canal 74 al CNSI"
                ],
                correcta: 0,
                explicacion: "Al ingresar a aguas jurisdiccionales de ROU es obligatorio reportarse por VHF Canal 16, mantener escucha permanente e izar la bandera de cortesía uruguaya."
              }
            },
            {
              id: "sauce-wrecks",
              desde: "Canal Paso del Farallón Km 60,1",
              hasta: "Waypoint Wrecks (Banco Pescadores)",
              puntoNotableCorto: "Wrecks (Sur San Gabriel)",
              rv: 76,
              distMn: 3.5,
              coordDesde: [-34.5063, -57.9372],
              coordHasta: [-34.492, -57.868],
              referencias: [
                "Islas Farallón y San Gabriel al Norte y ciudad de Colonia visible al frente.",
                "Waypoint de seguridad sobre el Banco de los Pescadores (0,8 mn al SSW de Boya N° 5 del Canal San Gabriel)."
              ],
              peligros: "CRÍTICO: Durante 3 mn se intercepta la traza de buques de alta velocidad Bs. As.–Colonia. Casco Viena (0,3 mn al N), Evaristo L (sin balizar, 0,6 mn al N) e Intramar V / Traverso 16 (balizados, 0,3 mn al S).",
              recaudos: "Máxima vigilancia visual y radar/AIS por ferries rápidos a Colonia; pasar limpio entre los naufragios.",
              check: {
                pregunta: "En el tramo Farallón Km 60,1 → Wrecks (Rv 076°), ¿qué tráfico peligroso intercepta nuestra derrota durante ~3 millas?",
                opciones: [
                  "Los buques de alta velocidad (ferries) que unen Buenos Aires con Colonia del Sacramento",
                  "Lanchas de prácticos de Puerto La Plata",
                  "Cruceros rumbo a Isla Gorriti"
                ],
                correcta: 0,
                explicacion: "Los ferries rápidos hacia Colonia cruzan entre Km 58 y Km 60,1 hacia el puerto, interceptando el rumbo 076° durante unas 3 millas."
              }
            },
            {
              id: "sauce-pnegra",
              desde: "Waypoint Wrecks",
              hasta: "Sur de Punta Negra (Colonia)",
              puntoNotableCorto: "Sur de Punta Negra",
              rv: 89,
              distMn: 4.6,
              coordDesde: [-34.492, -57.868],
              coordHasta: [-34.4907, -57.7781],
              referencias: [
                "Canal del Norte con la costa a 1 mn a babor: Faro de Colonia del Sacramento (Fl(1)R 9s, 11M) y luego el Aeropuerto.",
                "A mitad del tramo, por el través al Sur, vela la superestructura del naufragio Tung."
              ],
              peligros: "Bajos costeros al Norte (mantenerse al Sur del waypoint PNegra) y casco Tung al Sur.",
              recaudos: "Corrientes fuertes al Este del Banco de los Pescadores: bajante 1,4 kt al SE, creciente 1,7 kt al W.",
              check: {
                pregunta: "Navegando al Sur de Colonia hacia Punta Negra (Rv 089°), ¿qué naufragio cuya superestructura vela sobre el agua queda al Sur de la derrota?",
                opciones: [
                  "Tung (balizado con peligro aislado)",
                  "Admiral Graf Spee",
                  "HMS Agamemnon"
                ],
                correcta: 0,
                explicacion: "A mitad del tramo Wrecks → Punta Negra se deja por el través hacia el Sur los restos del Tung, cuya superestructura vela sobre la superficie."
              }
            },
            {
              id: "sauce-pipas-artilleros",
              desde: "Sur de Punta Negra",
              hasta: "Sur Rocas de Las Pipas → Sur Punta Artilleros",
              puntoNotableCorto: "Pipas → Pta. Artilleros",
              rv: 87,
              distMn: 11.8,
              coordDesde: [-34.4907, -57.7781],
              coordHasta: [-34.4801, -57.5389],
              referencias: [
                "A medio camino a Pipas: boca del Arroyo Riachuelo (excelente fondeadero alternativo) y Punta Angostura.",
                "A 4,4 mn: Boya Cardinal Sur de Rocas de Las Pipas (Q(6)W+LFl 15s). A 7,4 mn más: Boya lateral roja (Fl(2)R 5s) 1,4 mn al Sur de Punta Artilleros."
              ],
              peligros: "CRÍTICO: Rocas de Las Pipas (1,7 mn de rocas dispersas al Sur de Pta. Mocharile/Puerto Platero) y restingas rocosas de Punta Artilleros al Norte de la boya roja. Gasoducto BA–MVD (prohibido fondear), cascos Areferro 21 y Concorde al N, y frecuentes artes de pesca (tramayos/espineles mal señalizados).",
              recaudos: "Pasar SIEMPRE al Sur de la Cardinal Sur de Las Pipas y al Sur de la boya roja de Punta Artilleros. Vigilancia constante para evitar enredos con redes/boyarines de pesca.",
              check: {
                pregunta: "¿Cómo se deben franquear las Rocas de Las Pipas y la boya roja de Punta Artilleros en el tramo a Rv 087° (11,8 mn)?",
                opciones: [
                  "Pasar SIEMPRE al Sur de la Cardinal Sur de Las Pipas y al Sur de la boya roja de Punta Artilleros (vigilando tramayos/redes)",
                  "Acortar al Norte de la boya roja pegado a Punta Artilleros",
                  "Fondear sobre el gasoducto BA–MVD al pasar Las Pipas"
                ],
                correcta: 0,
                explicacion: "Tanto las Rocas de Las Pipas (Cardinal Sur) como las restingas de Punta Artilleros (boya roja a 1,4 mn al Sur) deben dejarse siempre por babor (al Norte)."
              }
            },
            {
              id: "sauce-recalada",
              desde: "Sur de Punta Artilleros",
              hasta: "Recalada y Puerto Sauce (Juan Lacaze)",
              puntoNotableCorto: "Puerto Sauce (J. Lacaze)",
              rv: 60,
              distMn: 4.8,
              coordDesde: [-34.4801, -57.5389],
              coordHasta: [-34.4392, -57.4525],
              referencias: [
                "Ensenada del Sauce con la ciudad de Juan Lacaze, chimenea de la vieja fábrica Fanapel y Playa Charrúa.",
                "Escollera exterior coronada con Baliza Roja (Fl(1)R 5s) y escollera interior con Baliza Verde."
              ],
              peligros: "Muelle comercial inmediatamente al pie de la escollera exterior (buques de mayor porte); exposición a vientos del Oeste dentro de la bahía.",
              recaudos: "Entrar paralelo a la escollera exterior (dejando baliza roja a estribor y verde a babor) hasta el muelle deportivo público al frente. Confirmar arribo a Control Sauce (CWC 27) por VHF Canal 16.",
              check: {
                pregunta: "Al aproximar a Puerto Sauce desde Punta Artilleros (Rv 060°), ¿qué referencias visuales identifican el puerto y cómo se llama su costera PNN?",
                opciones: [
                  "Ciudad de Juan Lacaze, vieja fábrica Fanapel y baliza roja en escollera exterior · Control Sauce (CWC 27) por VHF 16",
                  "Casapueblo y Baliza Suky · Control Punta del Este por VHF 20",
                  "Faro La Panela · Control Buceo por VHF 71"
                ],
                correcta: 0,
                explicacion: "La vieja fábrica Fanapel y la baliza roja de la escollera exterior marcan Puerto Sauce; la sub-prefectura es Control Sauce (CWC 27, VHF 16)."
              }
            }
          ]
        }
      ],
      operativo: {
        vhf: [
          { canal: "16", uso: "Control Sauce PNN (CWC 27 — Sub-Prefectura Juan Lacaze) y escucha obligatoria" },
          { canal: "16 / 11", uso: "Control Colonia PNN (CWC 23) · Control Riachuelo (VHF 16)" },
          { canal: "74 / 68", uso: "CNSI (74) · PNA San Isidro L5J (16 / 68)" },
          { canal: "9 / 16", uso: "PNA Olivos (L5I) y CONTRASE Buenos Aires (L2G)" }
        ],
        llamadoTipo: "“Control Sauce (CWC 27) para [Nombre del barco], matrícula REY [XXXXXX], bandera argentina, [X] tripulantes, arribando a Puerto Sauce desde San Isidro, solicitamos ingreso.”",
        checklistPre: [
          "Rol online en DNAU (entrada y salida impresas) + bandera de cortesía uruguaya en obenque de estribor.",
          "Evaluar vientos del sector Oeste: Puerto Sauce brinda excelente abrigo del 2° y 3° cuadrante, pero queda expuesto al Oeste.",
          "Corrientes: Playa Honda 0,5–0,8 kt · Este de Farallón y Banco Pescadores hasta 1,4 kt en bajante (SE) y 1,7 kt en creciente (W/NNW)."
        ],
        checklistCruce: [
          "En los tramos 1 a 5 (hasta Farallón Km 60,1) aplicar los mismos recaudos que en Colonia (motor en Mitre y Farallón, Pilote 7 a estribor).",
          "Atención especial al cruce de ferries rápidos entre Km 60,1 y Wrecks, y a los tramayos/espineles entre Punta Negra y Punta Artilleros.",
          "Puertos de abrigo intermedios: Colonia del Sacramento y Arroyo Riachuelo (excelente resguardo de todos los vientos)."
        ],
        amarreTramites: [
          "Puerto Sauce (Juan Lacaze): muelle interno de hormigón al Este (agua potable, 220V 16A/32A, amarre proa o popa a boyas paralelas) y boyas al borneo con servicio de bote. Baños y duchas de Hidrografía muy bien mantenidos.",
          "Colocar defensas en ambas bandas incluso sin barcos vecinos. Abrigo excelente del 2°/3° cuadrante; precauciones con vientos del Oeste.",
          "Trámites: confirmar arribo por VHF 16 a Control Sauce, entregar Rol y hacer migraciones en oficina PNN (Puerto Sauce y Rosario, a 200 m) y abonar amarra en Hidrografía (parque junto al muelle)."
        ],
        peligrosArea: {
          farosBalizas: [
            { nombre: "Faro Isla Farallón", codigo: "Fl(2)W 10s · 26 m · 9 M", detalle: "Torre blanca con cúpula roja y blanca al Norte del tramo hacia Wrecks." },
            { nombre: "Faro de Colonia del Sacramento", codigo: "Fl(1)R 9s · 34 m · 11 M", detalle: "Visible a babor sobre la costa al navegar el Canal del Norte hacia Punta Negra." },
            { nombre: "Cardinal Sur Rocas de Las Pipas", codigo: "YB Q(6)W+LFl 15s", detalle: "Delimita por el Sur el área de piedras dispersas frente a Punta Mocharile y Puerto Platero. Pasar SIEMPRE al Sur." },
            { nombre: "Boya Roja Punta Artilleros", codigo: "R Fl(2)R 5s", detalle: "Boya lateral roja del Canal del Norte fondeada 1,4 mn al Sur de Punta Artilleros; no navegar al Norte por restingas." },
            { nombre: "Balizas de Puerto Sauce", codigo: "R Fl(1)R 5s · G (interior)", detalle: "Baliza roja en el extremo NW de la escollera exterior y baliza verde en la escollera interior." }
          ],
          piedrasBajos: [
            { nombre: "Rocas de Las Pipas (CRÍTICO)", sonda: "1,1 m (roca)", detalle: "Restingas y piedras dispersas ('Pipas de adentro y de afuera') en un área de 1,7 mn al Sur de Punta Mocharile." },
            { nombre: "Restingas de Punta Artilleros", sonda: "Roca / Bajofondos", detalle: "Se desprenden hacia el Sur de Punta Artilleros hasta cercanías de la boya roja (1,4 mn); prohibido acortar por el Norte." },
            { nombre: "Banco de los Pescadores", sonda: "2,3 m (arena)", detalle: "Extenso banco al Sur de Colonia atravesado por el waypoint Wrecks; rodeado de varios naufragios." },
            { nombre: "Gasoducto Buenos Aires–Montevideo", sonda: "Prohibido fondear", detalle: "Se cruza ~1,3 mn al Este de Las Pipas; no restringe navegación pero prohíbe el fondeo." },
            { nombre: "Refulado Mitre y Ex Costanero", sonda: "<0,7 m / 1,20 m", detalle: "Mismos bajos de salida desde CNSI hasta UnEN A." }
          ],
          naufragios: [
            { nombre: "Viena, Intramar V y Traverso 16", estado: "Balizados BRB", detalle: "Sobre el Banco de los Pescadores (Viena al N de Wrecks; Intramar V y Traverso 16 comparten boya al S)." },
            { nombre: "Evaristo L y Obstr15", estado: "Sin balizar", detalle: "Evaristo L (0,6 mn al N de Wrecks) y fondo sucio con posibles caños hundidos cerca del Viena." },
            { nombre: "Tung", estado: "Balizado (vela)", detalle: "A mitad del tramo Wrecks → Punta Negra al Sur de la derrota; su superestructura emerge del agua." },
            { nombre: "Areferro 21 y Concorde", estado: "Balizados BRB", detalle: "Al Norte de la derrota (0,6 mn) entre Las Pipas y Punta Artilleros." },
            { nombre: "Artes de pesca (tramayos y espineles)", estado: "Sin señalizar / bidones", detalle: "Muy frecuentes entre Punta Negra y Punta Artilleros; riesgo de enredo en hélice o timón." }
          ]
        }
      }
    },
    {
      id: "montevideo",
      nombre: "Montevideo (Buceo)",
      tituloLargo: "CNSI → Montevideo (Puerto del Buceo)",
      nivel: "patron",
      badgeCurso: "Exclusivo Patrón",
      dm: 12,
      dmTexto: "~12° W (Rm ≈ Rv + 12°)",
      duracion: "20 a 25 horas (a 5–6 kt)",
      cartas: "SHN H-113, H-116, H-117, H-118, H-130, H-155 · SOHMA 40, 41, 50",
      determinante: "1,20 m al cero SI (Ex Costanero) · >6 m desde La Panela",
      resumen: "Derrota clásica de Patrón desde San Isidro hasta el Puerto del Buceo (Yacht Club Uruguayo): navegación costera hasta Mitre Km 13,6 y travesía de 91,5 mn por el Río de la Plata Medio hasta Faro La Panela, Punta Carretas y Buceo.",
      variantes: [
        {
          id: "directa",
          nombre: "Derrota Clásica (por Sur de La Panela)",
          tag: "Validada SHN / CVPB / Cibernáutica / Kalfayan",
          distanciaTotal: "124,9 mn",
          nota: "Navegación costera hasta Mitre Km 13,6 y tramo largo a Rv 103° pasando 0,5–1 mn al Sur del Faro La Panela (recomendación de seguridad para evitar restingas, Biguá y tráfico directo de ferries rápidos).",
          tramos: [
            LEG_EX_COSTANERO,
            LEG_MITRE_13,
            LEG_LA_PANELA,
            LEG_PTA_CARRETAS,
            {
              id: "buceo",
              desde: "Punta Carretas (Sur Emisario)",
              hasta: "Puerto del Buceo (YCU)",
              puntoNotableCorto: "Puerto del Buceo (YCU)",
              rv: 23,
              distMn: 3.5,
              coordDesde: [-34.9623, -56.155],
              coordHasta: [-34.9091, -56.1271],
              referencias: [
                "Costa de Punta Carretas, Punta Trouville y Playa de Pocitos por babor; boca entre escolleras del Puerto del Buceo a proa.",
                "Boya lateral roja de recalada y balizas verde (escollera Este) y roja (escollera Oeste) del puerto."
              ],
              peligros: "Babor (Oeste): Cardinal Este N° 3 del emisario de Punta Carretas. Estribor (Este, a 1,7 mn): Rocas del Buen Viaje (afloramiento rocoso de 500 m donde rompen permanentemente las olas; boya peligro aislado + cascos Alta Mar y Canta Claro al Sur).",
              recaudos: "Solicitar amarra al Yacht Club Uruguayo por VHF Canal 71 y anunciar ingreso/arribo a Control Buceo (PNN) por VHF Canal 16.",
              check: {
                pregunta: "En el tramo final Punta Carretas → Puerto del Buceo (Rv 023°), ¿por qué banda quedan las peligrosas Rocas del Buen Viaje y por qué canal VHF se pide amarra al YCU?",
                opciones: [
                  "Rocas del Buen Viaje por estribor (Este) · Amarra al YCU por VHF Canal 71",
                  "Rocas del Buen Viaje por babor (Oeste) · Amarra por VHF Canal 20",
                  "No hay peligros rocosos en ese tramo · Amarra por VHF Canal 11"
                ],
                correcta: 0,
                explicacion: "Rumbo 023° hacia el Buceo deja la Cardinal Este N° 3 del emisario por babor y las Rocas del Buen Viaje por estribor. La amarra se pide al YCU por VHF 71."
              }
            }
          ]
        }
      ],
      operativo: {
        vhf: [
          { canal: "16", uso: "Emergencias, escucha obligatoria y contacto inicial con todas las costeras" },
          { canal: "68 / 16", uso: "PNA San Isidro (L5J) · Canal 74 CNSI" },
          { canal: "9 / 12 / 14", uso: "PNA Olivos (L5I) y CONTRASE Buenos Aires (L2G)" },
          { canal: "71 / 16", uso: "PNA La Plata — Isla Monte Santiago (L5F · última costera AR)" },
          { canal: "16 / 12", uso: "Control Montevideo PNN (CWC 39) — obligatorio antes de cruzar Canal Acceso" },
          { canal: "16", uso: "Control Buceo PNN (anunciar ingreso y confirmar amarre)" },
          { canal: "71", uso: "Yacht Club Uruguayo (YCU) — solicitud de amarra en Puerto del Buceo" }
        ],
        llamadoTipo: "“Control Montevideo (CWC 39) para [Nombre del barco], REY [XXXXXX], bandera argentina, [X] tripulantes, solicitamos autorización para cruzar Canal de Acceso entre Km 4 y Km 6,5 rumbo a Puerto del Buceo.”",
        checklistPre: [
          "Planificar ventana meteorológica de 48–72 h (evitar Sudestada y frentes de Pampero en el tramo abierto de 91 mn).",
          "Consultar horarios de buques rápidos Buquebus (la derrota coincide con su corredor).",
          "Corrientes de marea: Los Pozos ~0,9 kt · Zona Común 1,0–1,3 kt · Quebrada Banco Ortiz hasta 1,9 kt en bajante (SE) y 1,5 kt en creciente (NW).",
          "Llevar pabellón argentino en popa, bandera de cortesía uruguaya en obenque de estribor, rol online impreso y equipo de seguridad completo de Patrón."
        ],
        checklistCruce: [
          "Reportar posición y rumbo a cada costera (CONTRASE, Monte Santiago, Control Colonia/Santiago Vázquez, Control Montevideo).",
          "Controlar cambio de sonda sobre el Banco Ortiz y luego el aumento a >6 m llegando a Faro La Panela.",
          "Vigilar tráfico comercial en Acceso Buenos Aires, Barra de Farallón y Acceso Montevideo.",
          "Llevar guardias nocturnas organizadas con arnés/línea de vida y AIS/VHF en escucha permanente en Canal 16."
        ],
        amarreTramites: [
          "Puerto del Buceo (YCU): sin problemas de profundidad; tres muelles al Oeste (220V 16A/32A y agua potable, amarre de proa o popa a boya) y boyas al borneo con servicio de bote del YCU.",
          "Abrigo: buen resguardo general, aunque algo expuesto a vientos fuertes del 2° cuadrante (SE/S).",
          "Trámites: confirmar arribo a Control Buceo (VHF 16), entregar Rol en oficina de PNN, registrar amarra en administración YCU y realizar visado de Migraciones en el Puerto Comercial antes de despachar salida."
        ],
        peligrosArea: {
          farosBalizas: [
            { nombre: "Faro La Panela", codigo: "Fl(4)W 10s · 17,5 m · 8 M", detalle: "Torre cilíndrica de 4 franjas blancas y 3 rojas sobre base de hormigón y granito, 5 mn frente a Punta Castro. Pasar 0,5–1 mn al SUR (a babor) para librar restingas y tráfico." },
            { nombre: "Faro Cerro de Montevideo", codigo: "Fl(3)W 10s · 148 m · 19 M", detalle: "Torre blanca de mampostería sobre la Fortaleza Gral. Artigas (activo desde 1802); primera gran referencia nocturna de Montevideo." },
            { nombre: "Faro Punta Carretas (Pta. Brava)", codigo: "Fl(1)W/R 10s · 20,7 m · 18,5 M", detalle: "Torre de piedra con cúpula a franjas radiales rojas y blancas; intercala un destello blanco y uno rojo cada 10 s." },
            { nombre: "Emisario Punta Carretas (Cardinales 1, 2 y 3)", codigo: "S Q(6)+LFl · W Q(9) · E Q(3)", detalle: "Cardinal Sur N° 1 marca el extremo sur de los difusores (pasar al SUR), Cardinal Oeste N° 2 el límite W y Cardinal Este N° 3 el límite E (dejar a babor rumbo al Buceo)." },
            { nombre: "Cardinal Este Banco Ortiz", codigo: "BYB Q(3)W 10s", detalle: "Marca el extremo Este del Banco Ortiz; tras superarla la sonda aumenta rápidamente hacia La Panela." },
            { nombre: "Balizas Puerto del Buceo", codigo: "R Fl(1)R 5s · G Fl(1)G 5s (9,7M)", detalle: "Boya roja de recalada exterior + baliza verde en escollera Este y baliza roja en escollera Oeste." }
          ],
          piedrasBajos: [
            { nombre: "Rocas del Buen Viaje (CRÍTICO)", sonda: "0,4 m (emerge)", detalle: "Afloramiento rocoso de 500 m de diámetro a 1,2 mn de la costa (1,7 mn al NE de Punta Carretas) donde rompen permanentemente las olas. Señalado con boya peligro aislado al SW y ciega al SE." },
            { nombre: "Zona prohibida Emisario Punta Carretas", sonda: "1,0 m (difusores)", detalle: "Difusores submarinos obstruyen peligrosamente entre la Cardinal Sur N° 1 y la costa." },
            { nombre: "Banco Ortiz y Banco Santa Lucía", sonda: "2,1–2,2 m (sectores N)", detalle: "La derrota roza el borde sur del Banco Ortiz (>3–4 m) hasta su Cardinal Este; Banco Santa Lucía queda al N/NW de La Panela." },
            { nombre: "Banco Chico y Gasoducto BA–MVD", sonda: "2,4 m / Prohibido fondear", detalle: "Banco Chico al Sur de la derrota (Canal Zona Común / Paso Banco Chico). Sobre el gasoducto BA–MVD (5 mn al E de Barra Farallón) está prohibido fondear." }
          ],
          naufragios: [
            { nombre: "Norma Mabel, Tida, Don Alejandro y Los Pozos", estado: "Balizados BRB", detalle: "En el tramo costero hasta Mitre Km 13,6 (Calipso, TN 1601 y TN 1175 comparten boya en Los Pozos)." },
            { nombre: "Deseado, Francis, Arlapla V, Gamma y Cholo", estado: "Francis sin balizar", detalle: "Al Este de Mitre Km 13,6 (entre Km 18–20 del Acceso). Cholo puede tener mástil emergente; Francis no está balizado." },
            { nombre: "Pontón Indio", estado: "Sin balizar (vela)", detalle: "Inmediatamente después del gasoducto BA–MVD, a 0,5 mn al Norte de la derrota; emerge sobre la superficie." },
            { nombre: "Asunción, Miura, Tabaré II / Mister Hyde y Biguá", estado: "Balizados BRB", detalle: "En el cruce hacia Banco Ortiz y La Panela (Biguá a 1 mn al Oeste del Faro La Panela)." },
            { nombre: "DH2, Admiral Graf Spee y Alta Mar / Canta Claro", estado: "Balizados BRB", detalle: "DH2 y Graf Spee al Sur entre La Panela y Acceso MVD (más un naufragio no identificado sobre veril Oeste del Acceso MVD); Alta Mar y Canta Claro al Sur de Rocas del Buen Viaje." }
          ]
        }
      }
    },
    {
      id: "punta-del-este",
      nombre: "Punta del Este",
      tituloLargo: "CNSI → Punta del Este",
      nivel: "patron",
      badgeCurso: "Exclusivo Patrón",
      dm: 12.7,
      dmTexto: "~12,7° W (Rm ≈ Rv + 13°)",
      duracion: "30 a 36 horas (a 5–6 kt)",
      cartas: "SHN H-113, H-116, H-117, H-118, H-130, H-155 · SOHMA",
      determinante: "1,20 m al cero SI (Ex Costanero) · Aguas oceánicas al Este",
      resumen: "Gran travesía de Patrón desde el CNSI hasta la costa atlántica uruguaya (181 mn): comparte la ruta hasta Punta Carretas y continúa al Sur de Isla de Flores, Punta Negra y Punta Ballena con dos entradas alrededor de Isla Gorriti.",
      variantes: [
        {
          id: "norte-gorriti",
          nombre: "Por el Norte de Isla Gorriti (Boca Grande)",
          tag: "Panorámica · +1,9 mn · Playa Mansa a babor",
          distanciaTotal: "181,1 mn",
          nota: "Rodea Isla Gorriti por el Norte disfrutando la vista de la Bahía de Maldonado y Playa Mansa, respetando las cardinales Norte de Bajo del Monarca y Bajo Los Banquitos y las zonas protegidas del HMS Agamemnon.",
          tramos: [
            LEG_EX_COSTANERO,
            LEG_MITRE_13,
            LEG_LA_PANELA,
            LEG_PTA_CARRETAS,
            {
              id: "isla-flores",
              desde: "Punta Carretas (Sur Emisario)",
              hasta: "Sur de Isla de Flores",
              puntoNotableCorto: "Sur de Isla de Flores",
              rv: 90,
              distMn: 10.9,
              coordDesde: [-34.9623, -56.155],
              coordHasta: [-34.9623, -55.9327],
              referencias: [
                "Faro Isla de Flores (Fl(2)W 16s, 18,6M, sirena de niebla) a 0,5–1 mn al Norte.",
                "Aguas libres hacia el Sur con tráfico hacia Piriápolis y chatas."
              ],
              peligros: "Por babor (Norte): Rocas del Buen Viaje (1,7 mn al N) y Bajo Sara (Cardinal Sur). Al Oeste de la isla: Bajo Cumberland; al SSE: naufragio Ramblin Man.",
              recaudos: "Dejar Isla de Flores SIEMPRE por babor pasando 0,5 a 1 mn al Sur. Nunca acortar por el Norte entre la isla y la costa (bajos rocosos: Bajo Sara, Forest King).",
              check: {
                pregunta: "¿Cómo debe franquearse la Isla de Flores rumbo a Punta del Este?",
                opciones: [
                  "Pasando 0,5 a 1 mn al SUR de la isla (dejándola siempre por babor); nunca acortar por el Norte",
                  "Acortando por el Norte entre la isla y la costa para ahorrar distancia",
                  "Pasando 10 millas al Sur sobre el Banco Inglés"
                ],
                correcta: 0,
                explicacion: "Todas las guías (CVPB, Kalfayan, Cibernáutica) coinciden: dejar Isla de Flores por babor pasando 0,5–1 mn al Sur, evitando los bajos peligrosos del canal norte."
              }
            },
            {
              id: "pta-ballena",
              desde: "Sur de Isla de Flores",
              hasta: "Punta Negra → Punta Ballena",
              puntoNotableCorto: "Punta Ballena (Casapueblo)",
              rv: 90,
              distMn: 43.5,
              coordDesde: [-34.9623, -55.9327],
              coordHasta: [-34.9623, -55.0479],
              referencias: [
                "A 33,1 mn: través Sur de Baliza Punta Negra (Fl(1)W 5s, 7,5M) y Piriápolis.",
                "A 10,4 mn más (43,5 mn totales): través Sur de Punta Ballena / Casapueblo. Se divisa Faro Punta del Este (Fl(1)W 8s, 21M), Isla Gorriti e Isla de Lobos (al SE)."
              ],
              peligros: "En Ensenada del Potrero: naufragios Jaguar y La Paloma a 1,5 mn al Norte; naufragio Bandama (peligro aislado) a 2,5 mn al Sur. Cambio a oleaje oceánico.",
              recaudos: "Tramo franco de aguas abiertas (Kalfayan traza 088° directo al Bajo del Monarca). Verificar estado del mar antes de decidir entrada Norte o Sur de Gorriti.",
              check: {
                pregunta: "Entre Isla de Flores y Punta Ballena (Rv 090° · 43,5 mn), ¿qué punto notable costero se pasa a las 33 mn y qué emblemático edificio marca Punta Ballena?",
                opciones: [
                  "Punta Negra / Piriápolis y luego Casapueblo en Punta Ballena",
                  "Colonia del Sacramento y luego Riachuelo",
                  "Punta Espinillo y luego Faro Cerro de Montevideo"
                ],
                correcta: 0,
                explicacion: "A 33,1 mn de Isla de Flores se pasa al Sur de Punta Negra (Piriápolis) y 10,4 mn después al Sur de Punta Ballena (Casapueblo), abriéndose la Bahía de Maldonado."
              }
            },
            {
              id: "gorriti-nw",
              desde: "Punta Ballena (Sur)",
              hasta: "Bajo del Monarca (Gorriti NW)",
              puntoNotableCorto: "Bajo del Monarca (Card. N)",
              rv: 63,
              distMn: 3.2,
              coordDesde: [-34.9623, -55.0479],
              coordHasta: [-34.9382, -54.9903],
              referencias: [
                "Boya Cardinal Norte del Bajo del Monarca (Q(1)W) al NW de Isla Gorriti.",
                "Vista panorámica de Playa Mansa y edificios de Punta del Este por babor."
              ],
              peligros: "Bajo del Monarca (dejar al Sur) y traza del cable submarino Unisur.",
              recaudos: "Prohibido fondear sobre el cable Unisur y en la franja de 200 m entre la escollera y la costa. Anunciar aproximación a Control Punta del Este (CWC 34, VHF 16).",
              check: {
                pregunta: "Entrando por el Norte de Isla Gorriti (Rv 063°), ¿qué marca baliza el Bajo del Monarca y qué restricción rige allí?",
                opciones: [
                  "Boya Cardinal Norte · Prohibido fondear sobre la traza del cable submarino Unisur",
                  "Boya Cardinal Sur · Zona de fondeo recomendada",
                  "Boya de Aguas Seguras · Sin restricciones"
                ],
                correcta: 0,
                explicacion: "El Bajo del Monarca está señalado por una Cardinal Norte y sobre su zona corre el cable submarino Unisur, donde está prohibido fondear."
              }
            },
            {
              id: "gorriti-ne",
              desde: "Bajo del Monarca (Gorriti NW)",
              hasta: "Bajo Los Banquitos (Gorriti NE)",
              puntoNotableCorto: "Bajo Los Banquitos (Card. N)",
              rv: 106,
              distMn: 1.3,
              coordDesde: [-34.9382, -54.9903],
              coordHasta: [-34.9439, -54.9653],
              referencias: [
                "Boya Cardinal Norte del Bajo Los Banquitos (Q(1)W).",
                "Isla Gorriti por estribor; costa de Maldonado / Punta del Este por babor."
              ],
              peligros: "Zona circular de prohibición de navegación, fondeo y buceo (0,45 mn de diámetro) protegiendo los restos históricos del navío británico HMS Agamemnon (1809), más otra área arqueológica al Este de Los Banquitos.",
              recaudos: "Pasar al Norte de la Cardinal Norte Los Banquitos respetando el límite norte del área protegida.",
              check: {
                pregunta: "¿Por qué existe una zona circular prohibida de 0,45 mn de diámetro entre Bajo del Monarca y Bajo Los Banquitos?",
                opciones: [
                  "Protege los restos arqueológicos del buque de línea HMS Agamemnon (1809)",
                  "Es una zona de tiro militar activo",
                  "Es el canal de ingreso exclusivo de buques tanque"
                ],
                correcta: 0,
                explicacion: "Allí descansan los restos históricos del HMS Agamemnon (1809), con prohibición de navegación, fondeo y buceo en 0,45 mn de diámetro."
              }
            },
            {
              id: "suky-norte",
              desde: "Bajo Los Banquitos (Gorriti NE)",
              hasta: "Baliza Suky / Pto. Punta del Este",
              puntoNotableCorto: "Baliza Suky (Pto. PdE)",
              rv: 141,
              distMn: 1.3,
              coordDesde: [-34.9439, -54.9653],
              coordHasta: [-34.9593, -54.9503],
              referencias: [
                "Baliza lateral roja Suky (Fl(1)R 5s, 5,5M) en el extremo Norte de la escollera exterior.",
                "Interior del Puerto de Punta del Este (5 marinas) a rumbo final 153°."
              ],
              peligros: "Intenso tráfico estival de cruceros, tenders, catamaranes a Gorriti/Lobos y embarcaciones deportivas.",
              recaudos: "Contactar a la Dirección Nacional de Hidrografía por VHF Canal 20 para asignación de muelle y confirmar arribo a Control Punta del Este (CWC 34) por VHF Canal 16.",
              check: {
                pregunta: "Llegando a la Baliza roja Suky en Punta del Este, ¿por qué canal VHF se solicita muelle a Hidrografía?",
                opciones: [
                  "VHF Canal 20 (y aviso de ingreso/arribo a Control Punta del Este CWC 34 por VHF 16)",
                  "VHF Canal 74",
                  "VHF Canal 11"
                ],
                correcta: 0,
                explicacion: "La Dirección Nacional de Hidrografía asigna muelles por VHF Canal 20, mientras Prefectura Control Punta del Este (CWC 34) opera en VHF 16 (también 09/71)."
              }
            }
          ]
        },
        {
          id: "sur-gorriti",
          nombre: "Por el Sur de Isla Gorriti (Boca Chica)",
          tag: "1,9 mn más corta · Atención Bajo del Este",
          distanciaTotal: "179,2 mn",
          nota: "Alternativa más directa rodeando Isla Gorriti por el Sur e ingresando por Boca Chica (Canal del Sudeste). Exige máxima atención al Bajo del Este (estribor) y al casco Labrador (babor).",
          tramos: [
            LEG_EX_COSTANERO,
            LEG_MITRE_13,
            LEG_LA_PANELA,
            LEG_PTA_CARRETAS,
            {
              id: "isla-flores-s",
              desde: "Punta Carretas (Sur Emisario)",
              hasta: "Sur de Isla de Flores",
              puntoNotableCorto: "Sur de Isla de Flores",
              rv: 90,
              distMn: 10.9,
              coordDesde: [-34.9623, -56.155],
              coordHasta: [-34.9623, -55.9327],
              referencias: [
                "Faro Isla de Flores (Fl(2)W 16s, 18,6M) a 0,5–1 mn al Norte.",
                "Aguas francas hacia el Sur."
              ],
              peligros: "Rocas del Buen Viaje y Bajo Sara (Cardinal S) al Norte; Bajo Cumberland al Oeste de la isla.",
              recaudos: "Dejar Isla de Flores siempre por babor pasando 0,5–1 mn al Sur; nunca acortar por el Norte.",
              check: {
                pregunta: "¿Por qué banda se deja la Isla de Flores en el tramo desde Punta Carretas (Rv 090°)?",
                opciones: [
                  "Por babor, pasando 0,5 a 1 mn al Sur de la isla",
                  "Por estribor, pasando entre la isla y la costa",
                  "Indistintamente según el viento"
                ],
                correcta: 0,
                explicacion: "Siempre dejar Isla de Flores por babor pasando 0,5–1 mn al Sur para evitar los bajos rocosos entre la isla y la costa."
              }
            },
            {
              id: "pta-ballena-s",
              desde: "Sur de Isla de Flores",
              hasta: "Punta Negra → Punta Ballena",
              puntoNotableCorto: "Punta Ballena (Casapueblo)",
              rv: 90,
              distMn: 43.5,
              coordDesde: [-34.9623, -55.9327],
              coordHasta: [-34.9623, -55.0479],
              referencias: [
                "Baliza Punta Negra (Piriápolis) a 33,1 mn y Casapueblo (Punta Ballena) a 43,5 mn.",
                "Faro Punta del Este (Fl(1)W 8s, 21M) e Isla Gorriti a proa."
              ],
              peligros: "Naufragios Jaguar y La Paloma al Norte; Bandama (peligro aislado) al Sur.",
              recaudos: "Preparar entrada por Boca Chica y verificar que no haya rompiente fuerte del Sur/SW sobre el canal.",
              check: {
                pregunta: "¿Qué características lumínicas distinguen al Faro Punta del Este (visible a 21 mn)?",
                opciones: [
                  "1 destello blanco cada 8 segundos — Fl(1)W 8s 21M",
                  "4 destellos blancos cada 10 segundos (ese es La Panela)",
                  "1 destello rojo cada 9 segundos (ese es Colonia)"
                ],
                correcta: 0,
                explicacion: "El Faro Punta del Este emite 1 destello blanco cada 8 segundos con 21 millas de alcance nominal."
              }
            },
            {
              id: "gorriti-s",
              desde: "Punta Ballena (Sur)",
              hasta: "Sur de Isla Gorriti (Banco Nuevo)",
              puntoNotableCorto: "Sur de Isla Gorriti",
              rv: 93,
              distMn: 3.7,
              coordDesde: [-34.9623, -55.0479],
              coordHasta: [-34.965, -54.9734],
              referencias: [
                "Isla Gorriti al través por babor (Norte) y Faro Punta del Este a proa-estribor.",
                "A proa se identifica la Boya Roja N° 1 lateral de estribor del Canal del Sudeste."
              ],
              peligros: "Restinga rocosa del extremo Sur de la península (Bajo del Este) más al Este.",
              recaudos: "Avisar intención de ingreso por Boca Chica a Control Punta del Este (CWC 34, VHF 16).",
              check: {
                pregunta: "En la entrada corta por el Sur de Isla Gorriti desde Punta Ballena, ¿qué Rumbo Verdadero lleva al punto Sur de Gorriti sobre Banco Nuevo?",
                opciones: [
                  "Rv 093° (3,7 mn)",
                  "Rv 063° (ese lleva al Norte, hacia Bajo del Monarca)",
                  "Rv 141°"
                ],
                correcta: 0,
                explicacion: "Desde Punta Ballena se gobierna Rv 093° (3,7 mn) hasta ubicarse al Sur de Isla Gorriti, a la entrada de Boca Chica."
              }
            },
            {
              id: "boca-chica",
              desde: "Sur de Isla Gorriti",
              hasta: "Boca Chica → Baliza Suky / Puerto",
              puntoNotableCorto: "Boca Chica → Baliza Suky",
              rv: 72,
              distMn: 1.2,
              coordDesde: [-34.965, -54.9734],
              coordHasta: [-34.9593, -54.9503],
              referencias: [
                "Canal del Sudeste (Boca Chica) entre Isla Gorriti (babor) y la península (estribor).",
                "Baliza verde sectorizada en el SE de Gorriti (357°–097°) y Baliza roja Suky en la escollera exterior."
              ],
              peligros: "ESTRIBOR: Boya Roja N° 1 y el muy peligroso Bajo del Este (Cardinal Sur, restinga rocosa que vela en bajamar). BABOR: naufragio Labrador (a 100 m de Gorriti, vela y NO está balizado).",
              recaudos: "Dejar Baliza Suky por estribor y rodear la escollera hacia el Este. Pedir muelle a Hidrografía por VHF Canal 20 y confirmar arribo a PNN en VHF 16.",
              check: {
                pregunta: "Ingresando por Boca Chica (Rv 072°), ¿qué peligro rocoso queda por estribor junto a la Boya Roja N° 1?",
                opciones: [
                  "El Bajo del Este (señalizado con Boya Cardinal Sur, restinga que vela en bajamar)",
                  "El Bajo del Monarca (ese está al NW de Gorriti)",
                  "Las Rocas del Buen Viaje (esas están en Montevideo)"
                ],
                correcta: 0,
                explicacion: "El Bajo del Este es una peligrosa restinga rocosa que se desprende de la península hacia el SW, balizada con una Cardinal Sur al Este de la Boya Roja N° 1."
              }
            }
          ]
        }
      ],
      operativo: {
        vhf: [
          { canal: "16", uso: "Emergencias, escucha obligatoria y contacto con todas las costeras" },
          { canal: "16 / 09 / 71", uso: "Control Punta del Este PNN (CWC 34) — ingreso, salida y fondeo en Gorriti" },
          { canal: "20", uso: "Dirección Nacional de Hidrografía — solicitud de muelle / marina" },
          { canal: "16", uso: "Control Piriápolis PNN (CWC 33) · Control Montevideo (CWC 39)" },
          { canal: "71 / 16", uso: "PNA Monte Santiago (L5F) · CONTRASE (L2G) · PNA San Isidro (L5J 68)" }
        ],
        llamadoTipo: "“Control Punta del Este (CWC 34) para [Nombre del barco], REY [XXXXXX], solicitamos autorización de ingreso al puerto por [Boca Grande / Boca Chica], somos [X] tripulantes.”",
        checklistPre: [
          "Evaluar pronóstico de 72–96 h considerando transición del Río de la Plata al océano Atlántico (ola más larga y corrientes de hasta 1,9 kt en Banco Chico/Ortiz).",
          "Verificar puertos alternativos de abrigo en derrota: Olivos, Dársena Norte, La Plata, Colonia, Riachuelo, Juan Lacaze, Buceo y Piriápolis.",
          "Llevar equipo reglamentario completo de Patrón, VHF en escucha permanente, rol online impreso y bandera de cortesía uruguaya.",
          "Planificar la recalada a Punta del Este preferentemente de día si es la primera vez por Boca Chica."
        ],
        checklistCruce: [
          "Reportar posición a cada costera (CONTRASE, Monte Santiago, Montevideo, Piriápolis, Punta del Este).",
          "Pasar al Sur de La Panela y SIEMPRE al Sur de Isla de Flores (dejándola a babor).",
          "Verificar la declinación magnética creciente hacia el Este (~10° W en Bs. As. → ~12° W en Montevideo → ~12,7° W en Punta del Este).",
          "Para la vuelta, invertir todos los rumbos (+180°) y re-chequear pronóstico de Pampero."
        ],
        amarreTramites: [
          "Puerto de Punta del Este: 5 marinas de hormigón con 220V/380V (16A/32A), agua y combustible, además de boyas al borneo con servicio de bote.",
          "Abrigo: excelente resguardo del sector Este, pero queda expuesto a vientos fuertes del sector Norte.",
          "Trámites al arribar: confirmar amarre por VHF 16 a Control Punta del Este, entregar Rol en Prefectura, pasar por Aduana (edificio contiguo) y abonar amarra en Dirección Nacional de Hidrografía.",
          "Isla Gorriti: se puede fondear en Playa Honda (Oeste) o Puerto Jardín (Norte), siempre pidiendo autorización previa a Prefectura aunque solo se salga a fondear."
        ],
        peligrosArea: {
          farosBalizas: [
            { nombre: "Faro Punta del Este", codigo: "Fl(1)W 8s · 44 m · 21 M", detalle: "Torre cilíndrica de 25 m con cúpula a franjas rojas y blancas en el extremo Sur de la península (desde 1860). Punto notable principal de recalada." },
            { nombre: "Faro Isla de Lobos", codigo: "Fl(1)W 5s · 66 m · 22,7 M", detalle: "A 4,8 mn al SE de Punta del Este; mayor alcance lumínico del área (+ luz auxiliar roja fija F.R 4M, radiofaro y sirena). Referencia clave de noche." },
            { nombre: "Faro Isla de Flores", codigo: "Fl(2)W 16s · 37 m · 18,6 M", detalle: "Torre blanca con cúpula roja y blanca en el extremo SW de la isla (+ radiofaro y sirena de niebla). Pasar SIEMPRE 0,5–1 mn al Sur dejándola a babor." },
            { nombre: "Baliza Punta Negra (Piriápolis)", codigo: "BW Fl(1)W 5s · 17 m · 7,5 M", detalle: "En el extremo Sur de la península de Punta Negra (3,4 mn al Norte de la derrota), fácilmente distinguible de noche." },
            { nombre: "Baliza Suky y Baliza SE Gorriti", codigo: "R Fl(1)R 5s 5,5M · G sector 357°–097°", detalle: "Suky marca el extremo Norte de la escollera exterior de Punta del Este (dejar a estribor). La baliza verde sectorizada en el SE de Gorriti guía el ingreso nocturno por Boca Chica." },
            { nombre: "Cardinales Bahía de Maldonado", codigo: "N Q(1)W · S Q(6)+LFl 15s", detalle: "Cardinales Norte en Bajo del Monarca y Bajo Los Banquitos (Boca Grande); Boya Roja N° 1 (Fl(1)R 5s) y Cardinal Sur Bajo del Este en Boca Chica." }
          ],
          piedrasBajos: [
            { nombre: "Banco Inglés (Río Exterior)", sonda: "Peligro mayor", detalle: "Extenso banco de arena y rocas al Sur de Isla de Flores donde rompe fuerte la ola oceánica; mantenerse al Norte cerca de la derrota de Isla de Flores." },
            { nombre: "Bajo Sara y Bajo Cumberland (Isla de Flores)", sonda: "Cardinal Sur / Roca", detalle: "Bajo Sara (1,7 mn al N) y bajos rocosos (Forest King) hacen muy peligroso acortar al Norte de Isla de Flores. Bajo Cumberland se desprende al Oeste de la isla." },
            { nombre: "Bajo del Este (Boca Chica — CRÍTICO)", sonda: "Vela en bajamar", detalle: "Restinga rocosa que se desprende de la península hacia el SW, al Este de Boya Roja N° 1; balizada con Cardinal Sur a 0,3 mn al Sur de la N° 1." },
            { nombre: "Bajo del Monarca y Bajo Los Banquitos", sonda: "Cardinales Norte", detalle: "Bajos en el acceso Norte a Gorriti. Sobre Bajo del Monarca corre el cable submarino Unisur (prohibido fondear, igual que en 200 m entre escollera y costa)." },
            { nombre: "Bajo La Ballena, Banco Nuevo, Silvia, Ready y Bajo de Lobos", sonda: "Bancos / Restingas", detalle: "Respetar la restinga de Punta Ballena (2,7 mn al Sur) y el Bajo de Lobos al Este de Isla de Lobos." }
          ],
          naufragios: [
            { nombre: "Zonas prohibidas arqueológicas (HMS Agamemnon)", estado: "Prohibido navegar/fondear", detalle: "Dos áreas circulares de 0,45 mn de diámetro al Norte/NE de Gorriti (una sobre el navío británico HMS Agamemnon, 1809, y otra al Este de Los Banquitos)." },
            { nombre: "Labrador (Boca Chica)", estado: "Sin balizar (vela)", detalle: "A 100 m al SSE de la baliza SE de Isla Gorriti; sus restos velan en superficie sin balizamiento." },
            { nombre: "Ramblin Man (Isla de Flores)", estado: "10 m profundidad", detalle: "Pesquero hundido a ~0,5 mn al SSE de la costa Sur de Isla de Flores." },
            { nombre: "Jaguar, La Paloma y Bandama (Ensenada del Potrero)", estado: "Bandama balizado BRB", detalle: "Jaguar y La Paloma a 1,5 mn al Norte de la derrota; Bandama (peligro aislado) a 2,5 mn al Sur." },
            { nombre: "Peligros compartidos hasta Punta Carretas", estado: "Ver Montevideo", detalle: "Incluye La Panela (pasar al Sur), DH2, Graf Spee, Emisario Punta Carretas y Rocas del Buen Viaje." }
          ]
        }
      }
    }
  ];

  // Distractores realistas por ruta para Modo 2 y Modo 3
  const DISTRACTORES_BY_ROUTE = {
    colonia: [
      "Isla Martín García",
      "Faro La Panela",
      "Puerto de Olivos",
      "Arroyo Riachuelo",
      "Canal Mitre Km 13,6",
      "Roca Beaumanoir"
    ],
    "la-plata": [
      "Poste UnEN A",
      "Canal Mitre Km 25,2",
      "Faro La Panela",
      "Baliza Santa Rita (Colonia)",
      "Rocas de Las Pipas",
      "Puerto de Olivos"
    ],
    sauce: [
      "Canal Mitre Km 13,6",
      "Faro La Panela",
      "Puerto de La Plata",
      "Punta Carretas (Emisario)",
      "Baliza Santa Rita (Colonia)",
      "Sur de Isla de Flores"
    ],
    montevideo: [
      "Poste UnEN A",
      "Canal Mitre Km 25,2",
      "Sur de Isla de Flores",
      "Baliza Santa Rita (Colonia)",
      "Puerto de La Plata",
      "Punta Ballena"
    ],
    "punta-del-este": [
      "Puerto del Buceo (YCU)",
      "Poste UnEN B",
      "Canal Mitre Km 25,2",
      "Isla de Lobos",
      "Baliza Santa Rita (Colonia)",
      "Arroyo Riachuelo"
    ]
  };

  // ============================================================================
  // HELPERS DE RUTAS Y ESTADO
  // ============================================================================

  function getCursoActual() {
    const c = window.HorizonteAuth?.getCourse?.();
    return c === "timonel" ? "timonel" : "patron";
  }

  function getRoutesForCourse(curso) {
    if (curso === "timonel") {
      return ROUTES.filter((r) => r.nivel === "timonel");
    }
    return ROUTES;
  }

  function getRouteById(id, curso) {
    const list = getRoutesForCourse(curso);
    return list.find((r) => r.id === id) || list[0];
  }

  function getVariant(route, variantId) {
    return route.variantes.find((v) => v.id === variantId) || route.variantes[0];
  }

  function buildOrientedLegs(variant, sentido) {
    const base = variant.tramos;
    if (sentido !== "vuelta") {
      return base.map((t, i) => ({
        ...t,
        index: i,
        rvTarget: normDeg(t.rv),
        fromLabel: t.desde,
        toLabel: t.hasta,
        toShort: t.puntoNotableCorto,
        fromCoord: t.coordDesde,
        toCoord: t.coordHasta
      }));
    }
    // Invertimos orden y rumbos (+180°) para la vuelta hacia CNSI
    const reversed = [...base].reverse();
    return reversed.map((t, i) => {
      const toShort = i === reversed.length - 1
        ? "CNSI (Boca Río Luján)"
        : (reversed[i + 1]?.puntoNotableCorto || t.desde);
      const prevShort = i === 0 ? t.puntoNotableCorto : (reversed[i - 1]?.desde || t.hasta);
      return {
        ...t,
        index: i,
        rvTarget: invertDeg(t.rv),
        fromLabel: t.hasta,
        toLabel: t.desde,
        toShort: i === reversed.length - 1 ? "CNSI (Puerto San Isidro)" : (t.desde.split("(")[0].trim()),
        fromCoord: t.coordHasta,
        toCoord: t.coordDesde,
        _prevShort: prevShort
      };
    });
  }

  // ============================================================================
  // SVG ESQUEMÁTICO ESTILO CARTA NÁUTICA (DIAGRAMA DE TRAMOS SIN SOLAPAMIENTOS)
  // Espaciado horizontal uniforme + pendiente según rumbo real de cada tramo
  // ============================================================================

  function wrapSvgLabel(text, maxChars = 15) {
    const words = String(text || "").split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = "";
    words.forEach((w) => {
      if (!cur) {
        cur = w;
      } else if ((cur + " " + w).length <= maxChars) {
        cur += " " + w;
      } else {
        lines.push(cur);
        cur = w;
      }
    });
    if (cur) lines.push(cur);
    return lines.slice(0, 2);
  }

  function renderChartSvg(route, variant, legs, opts = {}) {
    const {
      selectedIdx = -1,
      hideBearings = false,
      hideLabels = false,
      statuses = {}, // { idx: "ok" | "bad" | "active" | "locked" }
      visibleUpTo = legs.length,
      interactive = true
    } = opts;

    const n = legs.length;
    const W = 880;
    const H = 285;
    const padX = 68;
    const stepX = n > 0 ? (W - padX * 2) / n : 100;

    // Construimos Y acumulado usando la componente Norte-Sur real del rumbo de cada tramo
    // (cos(rv) > 0 => sube hacia el Norte [y menor]; cos(rv) < 0 => baja hacia el Sur [y mayor])
    const rawY = [0];
    for (let i = 0; i < n; i++) {
      const rad = (legs[i].rvTarget * Math.PI) / 180;
      const dy = -Math.cos(rad) * 34;
      rawY.push(rawY[i] + dy);
    }
    const minY = Math.min(...rawY);
    const maxY = Math.max(...rawY);
    const spanY = Math.max(1, maxY - minY);
    const topBand = 86;
    const botBand = 198;

    const coords = rawY.map((ry, i) => {
      const x = Math.round((padX + i * stepX) * 10) / 10;
      const yNorm = maxY === minY ? 0.5 : (ry - minY) / spanY;
      const y = Math.round((topBand + yNorm * (botBand - topBand)) * 10) / 10;
      return [x, y];
    });

    // Grilla náutica sutil
    const gridLines = [];
    for (let i = 1; i <= 5; i++) {
      const gx = padX + ((W - padX * 2) * i) / 6;
      gridLines.push(`<line x1="${gx}" y1="18" x2="${gx}" y2="${H - 18}" class="dr-svg-grid" />`);
    }
    for (let j = 1; j <= 3; j++) {
      const gy = 38 + ((H - 76) * j) / 4;
      gridLines.push(`<line x1="18" y1="${gy}" x2="${W - 18}" y2="${gy}" class="dr-svg-grid" />`);
    }

    // Tramos (líneas + pastilla de rumbo centrada sobre cada tramo)
    const legEls = legs.map((l, idx) => {
      const [x1, y1] = coords[idx];
      const [x2, y2] = coords[idx + 1];
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const st = statuses[idx] || (idx === selectedIdx ? "active" : "");
      const isHiddenLeg = idx > visibleUpTo;
      const lineCls = `dr-svg-leg ${st ? "is-" + st : ""} ${isHiddenLeg ? "is-locked" : ""}`;

      let badgeText = `${pad3(l.rvTarget)}°`;
      if (hideBearings && st !== "ok" && st !== "bad") badgeText = "???°";
      if (isHiddenLeg) badgeText = "";

      return `
        <g class="dr-svg-leg-group ${interactive ? "is-clickable" : ""}" ${interactive ? `data-leg-idx="${idx}"` : ""}>
          <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="dr-svg-leg-hit" />
          <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${lineCls}" />
          ${badgeText ? `
            <g transform="translate(${mx}, ${my})">
              <rect x="-21" y="-9.5" width="42" height="19" rx="9.5" class="dr-svg-pill ${st ? "is-" + st : ""}" />
              <text x="0" y="3.5" text-anchor="middle" class="dr-svg-pill-txt ${st ? "is-" + st : ""}">${badgeText}</text>
            </g>
          ` : ""}
        </g>
      `;
    }).join("");

    // Nodos / Waypoints con etiquetas alternadas arriba/abajo para 0 solapamiento
    const nodes = [];
    if (legs.length > 0) {
      nodes.push({
        pt: coords[0],
        label: legs[0].fromLabel.split("(")[0].trim(),
        num: "0",
        isOrigin: true,
        legIdx: 0,
        status: "origin"
      });
      legs.forEach((l, idx) => {
        const st = statuses[idx] || (idx === selectedIdx ? "active" : "");
        const hiddenNode = idx > visibleUpTo;
        let lbl = l.toShort;
        if (hideLabels && st !== "ok" && st !== "bad") lbl = `Punto ${idx + 1} (?)`;
        if (hiddenNode) lbl = "?";
        nodes.push({
          pt: coords[idx + 1],
          label: lbl,
          num: String(idx + 1),
          isDest: idx === legs.length - 1,
          legIdx: idx,
          status: hiddenNode ? "locked" : st
        });
      });
    }

    const nodeEls = nodes.map((nd, ni) => {
      const [x, y] = nd.pt;
      const above = ni % 2 === 0;
      const cleanSvgLbl = nd.label.replace(/\s*\([^)]*\)/g, "").trim();
      const lines = wrapSvgLabel(cleanSvgLbl, 14);
      const r = nd.isOrigin || nd.isDest ? 8.5 : 7;
      const baseDy = above ? (lines.length === 2 ? -33 : -21) : 25;
      const lineSpans = lines
        .map((ln, li) => `<tspan x="${x}" dy="${li === 0 ? 0 : 12}">${esc(ln)}</tspan>`)
        .join("");

      return `
        <g class="dr-svg-node ${nd.status ? "is-" + nd.status : ""} ${nd.isOrigin ? "is-origin" : ""} ${nd.isDest ? "is-dest" : ""}" ${interactive && !nd.isOrigin ? `data-leg-idx="${nd.legIdx}"` : ""}>
          <circle cx="${x}" cy="${y}" r="${r}" class="dr-svg-dot" />
          <text x="${x}" y="${y + 3}" text-anchor="middle" class="dr-svg-dot-num">${nd.num}</text>
          <text x="${x}" y="${y + baseDy}" text-anchor="middle" class="dr-svg-node-lbl">${lineSpans}</text>
        </g>
      `;
    }).join("");

    const subtitleWater =
      route.id === "colonia"
        ? "RÍO DE LA PLATA SUPERIOR · ESQUEMA DE TRAMOS"
        : route.id === "la-plata"
        ? "COSTA ARGENTINA · ESQUEMA DE TRAMOS"
        : route.id === "sauce"
        ? "RÍO SUPERIOR → CANAL DEL NORTE (ROU) · ESQUEMA DE TRAMOS"
        : route.id === "montevideo"
        ? "RÍO DE LA PLATA MEDIO · ESQUEMA DE TRAMOS"
        : "RÍO DE LA PLATA EXTERIOR → ATLÁNTICO · ESQUEMA DE TRAMOS";

    return `
      <div class="dr-chart-wrap">
        <svg class="dr-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Esquema náutico del derrotero ${esc(route.tituloLargo)}">
          <defs>
            <linearGradient id="dr-sea-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#e8f3f1" />
              <stop offset="100%" stop-color="#f6f2e7" />
            </linearGradient>
          </defs>
          <rect x="0" y="0" width="${W}" height="${H}" rx="12" fill="url(#dr-sea-grad)" />
          ${gridLines.join("")}
          <text x="20" y="26" class="dr-svg-ctx is-water">${subtitleWater}</text>
          <!-- Rosa de los vientos decorativa -->
          <g transform="translate(${W - 36}, 36)" class="dr-svg-compass" aria-hidden="true">
            <circle cx="0" cy="0" r="17" fill="none" stroke="#163750" stroke-opacity="0.22" stroke-width="1" />
            <polygon points="0,-14 3.5,-2.5 0,-5 -3.5,-2.5" fill="#c96f28" />
            <polygon points="0,14 2.5,2.5 0,5 -2.5,2.5" fill="#163750" fill-opacity="0.45" />
            <line x1="-12" y1="0" x2="12" y2="0" stroke="#163750" stroke-opacity="0.28" stroke-width="1" />
            <text x="0" y="-19" text-anchor="middle" font-size="8" font-weight="800" fill="#163750">N</text>
          </g>
          ${legEls}
          ${nodeEls}
        </svg>
        <div class="dr-chart-legend">
          <span><i class="dr-dot-lg is-origin"></i> Origen</span>
          <span><i class="dr-dot-lg is-dest"></i> Destino</span>
          <span><i class="dr-line-lg"></i> Rumbo Verdadero (Rv) · Dm ${esc(route.dmTexto)}</span>
        </div>
      </div>
    `;
  }

  // ============================================================================
  // ESTADO COMPARTIDO ENTRE TEORÍA Y ENTRENADOR
  // ============================================================================

  const shared = {
    routeId: "colonia",
    variantByRoute: {
      colonia: "sur",
      "la-plata": "costera",
      sauce: "canal-norte",
      montevideo: "directa",
      "punta-del-este": "norte-gorriti"
    },
    sentido: "ida", // "ida" | "vuelta"
    selectedLegIdx: 0,
    opTab: "peligros", // "peligros" | "vhf" | "pre" | "cruce" | "amarre"
    // Entrenador
    practiceMode: "rumbos", // "rumbos" | "puntos" | "completo"
    m1Inputs: {},
    m1Checked: false,
    m2Selects: {},
    m2Options: {},
    m2Checked: false,
    m3Step: 0,
    m3History: [], // { okPunto, okRumbo, okCheck, puntoUser, rumboUser, checkUser, leg }
    m3CurrentOptions: null,
    m3CurrentCheckOrder: null,
    m3LastFeedback: null
  };

  function ensureValidRoute(curso) {
    const avail = getRoutesForCourse(curso);
    if (!avail.some((r) => r.id === shared.routeId)) {
      shared.routeId = avail[0].id;
    }
  }

  function resetPracticeState() {
    shared.m1Inputs = {};
    shared.m1Checked = false;
    shared.m2Selects = {};
    shared.m2Options = {};
    shared.m2Checked = false;
    shared.m3Step = 0;
    shared.m3History = [];
    shared.m3CurrentOptions = null;
    shared.m3CurrentCheckOrder = null;
    shared.m3LastFeedback = null;
  }

  function buildPointOptions(route, legs, correctShort) {
    const legPoints = legs.map((l) => l.toShort);
    const distractors = DISTRACTORES_BY_ROUTE[route.id] || [];
    const pool = Array.from(new Set([...legPoints, ...distractors])).filter((p) => p !== correctShort);
    const picked = shuffle(pool).slice(0, 4);
    return shuffle([correctShort, ...picked]);
  }

  function renderSelectorHeader(curso, route, variant, showSentido = true) {
    const routes = getRoutesForCourse(curso);
    const esTimonel = curso === "timonel";

    return `
      <div class="dr-controls-bar">
        <div class="dr-control-group">
          <span class="dr-control-lbl">Derrotero desde CNSI ${esTimonel ? "(Programa Timonel)" : "(Programa Patrón)"}</span>
          <div class="dr-route-pills" role="tablist" aria-label="Elegir derrotero">
            ${routes.map((r) => `
              <button type="button" class="dr-pill-btn ${r.id === route.id ? "is-active" : ""}" data-dr-route="${r.id}">
                <span>${esc(r.nombre)}</span>
                ${r.nivel === "patron" ? `<span class="dr-pill-tag">Patrón</span>` : ""}
              </button>
            `).join("")}
          </div>
        </div>

        <div class="dr-controls-right">
          ${route.variantes.length > 1 ? `
            <div class="dr-control-group">
              <span class="dr-control-lbl">Variante</span>
              <div class="dr-seg-group">
                ${route.variantes.map((v) => `
                  <button type="button" class="dr-seg-btn ${v.id === variant.id ? "is-active" : ""}" data-dr-variant="${v.id}">
                    ${esc(v.nombre.split("(")[0].trim())}
                  </button>
                `).join("")}
              </div>
            </div>
          ` : ""}

          ${showSentido ? `
            <div class="dr-control-group">
              <span class="dr-control-lbl">Sentido</span>
              <div class="dr-seg-group">
                <button type="button" class="dr-seg-btn ${shared.sentido === "ida" ? "is-active" : ""}" data-dr-sentido="ida">Ida (CNSI →)</button>
                <button type="button" class="dr-seg-btn ${shared.sentido === "vuelta" ? "is-active" : ""}" data-dr-sentido="vuelta">Vuelta (+180°)</button>
              </div>
            </div>
          ` : ""}
        </div>
      </div>
    `;
  }

  // ============================================================================
  // VISTA 1: TEORÍA INTERACTIVA DE DERROTEROS (EN MODO APUNTE)
  // ============================================================================

  function mountTeoria(container, opts = {}) {
    if (!container) return;
    const curso = getCursoActual();
    ensureValidRoute(curso);

    function render() {
      const c = getCursoActual();
      ensureValidRoute(c);
      const route = getRouteById(shared.routeId, c);
      const variantId = shared.variantByRoute[route.id] || route.variantes[0].id;
      const variant = getVariant(route, variantId);
      const legs = buildOrientedLegs(variant, shared.sentido);
      if (shared.selectedLegIdx >= legs.length) shared.selectedLegIdx = 0;
      const selLeg = legs[shared.selectedLegIdx] || legs[0];
      const op = route.operativo;

      const pa = op.peligrosArea || { farosBalizas: [], piedrasBajos: [], naufragios: [] };
      const opBody =
        shared.opTab === "peligros"
          ? `
            <div class="dr-hazards-stack">
              <div class="dr-hz-section">
                <h6 class="dr-hz-title is-light">Faros y balizas clave del área</h6>
                <div class="dr-hz-grid">
                  ${pa.farosBalizas.map((it) => `
                    <div class="dr-hz-card is-light">
                      <div class="dr-hz-head">
                        <strong>${esc(it.nombre)}</strong>
                        <span class="dr-hz-code is-light">${esc(it.codigo)}</span>
                      </div>
                      <p>${esc(it.detalle)}</p>
                    </div>
                  `).join("")}
                </div>
              </div>

              <div class="dr-hz-section">
                <h6 class="dr-hz-title is-rock">Piedras, bancos, restingas y zonas prohibidas</h6>
                <div class="dr-hz-grid">
                  ${pa.piedrasBajos.map((it) => `
                    <div class="dr-hz-card is-rock">
                      <div class="dr-hz-head">
                        <strong>${esc(it.nombre)}</strong>
                        <span class="dr-hz-code is-rock">${esc(it.sonda)}</span>
                      </div>
                      <p>${esc(it.detalle)}</p>
                    </div>
                  `).join("")}
                </div>
              </div>

              <div class="dr-hz-section">
                <h6 class="dr-hz-title is-wreck">Naufragios y obstrucciones</h6>
                <div class="dr-hz-grid">
                  ${pa.naufragios.map((it) => `
                    <div class="dr-hz-card is-wreck">
                      <div class="dr-hz-head">
                        <strong>${esc(it.nombre)}</strong>
                        <span class="dr-hz-code is-wreck">${esc(it.estado)}</span>
                      </div>
                      <p>${esc(it.detalle)}</p>
                    </div>
                  `).join("")}
                </div>
              </div>
            </div>
          `
          : shared.opTab === "vhf"
          ? `
            <div class="dr-vhf-grid">
              ${op.vhf.map((v) => `
                <div class="dr-vhf-item">
                  <span class="dr-vhf-ch">CH ${esc(v.canal)}</span>
                  <span class="dr-vhf-desc">${esc(v.uso)}</span>
                </div>
              `).join("")}
            </div>
            <div class="dr-callout-script">
              <strong>Ejemplo de comunicación VHF:</strong>
              <p>${esc(op.llamadoTipo)}</p>
            </div>
          `
          : shared.opTab === "pre"
          ? `<ul class="dr-op-list">${op.checklistPre.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`
          : shared.opTab === "cruce"
          ? `<ul class="dr-op-list">${op.checklistCruce.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`
          : `<ul class="dr-op-list">${op.amarreTramites.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;

      container.innerHTML = `
        <div class="dr-shell">
          ${renderSelectorHeader(c, route, variant, true)}

          <!-- Ficha resumen del derrotero -->
          <div class="dr-hero-card">
            <div class="dr-hero-top">
              <div>
                <p class="dr-eyebrow">${esc(route.badgeCurso)} · ${esc(variant.tag)}</p>
                <h4 class="dr-hero-title">${esc(shared.sentido === "ida" ? route.tituloLargo : `${route.nombre} → CNSI (Regreso +180°)`)}</h4>
                <p class="dr-hero-desc">${esc(variant.nota)}</p>
              </div>
              <button type="button" class="btn btn-lab-cta dr-go-trainer-btn" id="dr-btn-ir-entrenador">
                ⚡ Evaluar este derrotero →
              </button>
            </div>
            <div class="dr-kpi-row">
              <div class="dr-kpi"><span>Distancia total</span><strong>${esc(variant.distanciaTotal)}</strong></div>
              <div class="dr-kpi"><span>Duración est.</span><strong>${esc(route.duracion)}</strong></div>
              <div class="dr-kpi"><span>Declinación (2026)</span><strong>${esc(route.dmTexto)}</strong></div>
              <div class="dr-kpi"><span>Determinante</span><strong>${esc(route.determinante)}</strong></div>
            </div>
            <p class="dr-cartas-line"><strong>Cartografía oficial:</strong> ${esc(route.cartas)}</p>
          </div>

          <!-- Esquema SVG interactivo -->
          ${renderChartSvg(route, variant, legs, { selectedIdx: shared.selectedLegIdx, interactive: true })}

          <!-- Detalle del tramo seleccionado -->
          <div class="dr-focus-leg" aria-live="polite">
            <div class="dr-focus-head">
              <div>
                <span class="dr-leg-badge">Tramo ${selLeg.index + 1} de ${legs.length}</span>
                <h5>${esc(selLeg.fromLabel)} &rarr; ${esc(selLeg.toLabel)}</h5>
              </div>
              <div class="dr-focus-bearings">
                <div class="dr-bearing-chip is-primary">
                  <span>Rumbo Verdadero (Rv)</span>
                  <strong>${pad3(selLeg.rvTarget)}°</strong>
                </div>
                <div class="dr-bearing-chip">
                  <span>Rm aprox. (compás)</span>
                  <strong>${pad3(selLeg.rvTarget + Math.round(route.dm))}°</strong>
                </div>
                <div class="dr-bearing-chip">
                  <span>Distancia</span>
                  <strong>${selLeg.distMn.toFixed(1).replace(".", ",")} mn</strong>
                </div>
              </div>
            </div>
            <div class="dr-focus-grid">
              <div class="dr-focus-box">
                <h6>Puntos notables y referencias</h6>
                <ul>${selLeg.referencias.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
              </div>
              <div class="dr-focus-box is-warn">
                <h6>Peligros y recaudos obligatorios</h6>
                <p><strong>Peligros:</strong> ${esc(selLeg.peligros)}</p>
                <p><strong>Recaudos:</strong> ${esc(selLeg.recaudos)}</p>
              </div>
            </div>
          </div>

          <!-- Tabla completa tramo por tramo -->
          <div class="dr-table-card">
            <div class="dr-table-head">
              <h5>Hoja de Ruta completa (${shared.sentido === "ida" ? "Ida desde CNSI" : "Vuelta hacia CNSI · +180°"})</h5>
              <span class="dr-table-hint">Hacé clic en cualquier tramo para resaltarlo en el esquema</span>
            </div>
            <div class="dr-table-scroll">
              <table class="dr-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Punto notable destino</th>
                    <th>Rv / Rm</th>
                    <th>Dist.</th>
                    <th>Clave de seguridad</th>
                  </tr>
                </thead>
                <tbody>
                  ${legs.map((l, idx) => `
                    <tr class="dr-tr ${idx === shared.selectedLegIdx ? "is-selected" : ""}" data-leg-idx="${idx}">
                      <td class="dr-td-num">${idx + 1}</td>
                      <td>
                        <strong>${esc(l.toShort)}</strong>
                        <small class="dr-td-sub">Desde: ${esc(l.fromLabel.split("(")[0].trim())}</small>
                      </td>
                      <td class="dr-td-rv">
                        ${pad3(l.rvTarget)}°
                        <small class="dr-td-sub">Rm ~${pad3(l.rvTarget + Math.round(route.dm))}°</small>
                      </td>
                      <td class="dr-td-dist">${l.distMn.toFixed(1).replace(".", ",")} mn</td>
                      <td class="dr-td-note">${esc(l.recaudos)}</td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          </div>

          <!-- Bloque operativo: Piedras/Faros/Balizas, VHF, Pre-zarpada, Durante el cruce, Amarre -->
          <div class="dr-op-card">
            <div class="dr-op-tabs" role="tablist">
              <button type="button" class="dr-op-tab ${shared.opTab === "peligros" ? "is-active" : ""}" data-op-tab="peligros">Piedras, Faros y Balizas</button>
              <button type="button" class="dr-op-tab ${shared.opTab === "vhf" ? "is-active" : ""}" data-op-tab="vhf">Canales VHF</button>
              <button type="button" class="dr-op-tab ${shared.opTab === "pre" ? "is-active" : ""}" data-op-tab="pre">Antes de zarpar</button>
              <button type="button" class="dr-op-tab ${shared.opTab === "cruce" ? "is-active" : ""}" data-op-tab="cruce">Durante el cruce</button>
              <button type="button" class="dr-op-tab ${shared.opTab === "amarre" ? "is-active" : ""}" data-op-tab="amarre">Amarre y trámites</button>
            </div>
            <div class="dr-op-body">
              ${opBody}
            </div>
          </div>
        </div>
      `;

      // Bind eventos
      container.querySelectorAll("[data-dr-route]").forEach((btn) => {
        btn.addEventListener("click", () => {
          shared.routeId = btn.dataset.drRoute;
          shared.selectedLegIdx = 0;
          resetPracticeState();
          render();
        });
      });
      container.querySelectorAll("[data-dr-variant]").forEach((btn) => {
        btn.addEventListener("click", () => {
          shared.variantByRoute[route.id] = btn.dataset.drVariant;
          shared.selectedLegIdx = 0;
          resetPracticeState();
          render();
        });
      });
      container.querySelectorAll("[data-dr-sentido]").forEach((btn) => {
        btn.addEventListener("click", () => {
          shared.sentido = btn.dataset.drSentido;
          shared.selectedLegIdx = 0;
          resetPracticeState();
          render();
        });
      });
      container.querySelectorAll("[data-leg-idx]").forEach((el) => {
        el.addEventListener("click", () => {
          const idx = Number(el.dataset.legIdx);
          if (Number.isFinite(idx)) {
            shared.selectedLegIdx = idx;
            render();
          }
        });
      });
      container.querySelectorAll("[data-op-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          shared.opTab = btn.dataset.opTab;
          render();
        });
      });
      container.querySelector("#dr-btn-ir-entrenador")?.addEventListener("click", () => {
        if (typeof opts.onIrEntrenador === "function") {
          opts.onIrEntrenador();
        }
      });
    }

    render();
  }

  // ============================================================================
  // VISTA 2: ENTRENADOR PRÁCTICO DE DERROTEROS (3 MODOS PROGRESIVOS, ±5°)
  // ============================================================================

  function mountPractica(container, opts = {}) {
    if (!container) return;
    const curso = getCursoActual();
    ensureValidRoute(curso);

    function render() {
      const c = getCursoActual();
      ensureValidRoute(c);
      const route = getRouteById(shared.routeId, c);
      const variantId = shared.variantByRoute[route.id] || route.variantes[0].id;
      const variant = getVariant(route, variantId);
      const legs = buildOrientedLegs(variant, shared.sentido);

      let modeContent = "";
      let chartOpts = { interactive: false };

      // ------------------------------------------------------------------
      // MODO 1: PUNTOS NOTABLES → PONÉS LOS RUMBOS (±5°)
      // ------------------------------------------------------------------
      if (shared.practiceMode === "rumbos") {
        const statuses = {};
        let aciertos = 0;
        if (shared.m1Checked) {
          legs.forEach((l, idx) => {
            const raw = shared.m1Inputs[idx];
            const val = raw !== undefined && raw !== "" ? Number(raw) : NaN;
            if (Number.isFinite(val) && angularDiff(val, l.rvTarget) <= TOLERANCIA_DEG) {
              statuses[idx] = "ok";
              aciertos++;
            } else {
              statuses[idx] = "bad";
            }
          });
        }
        chartOpts = { hideBearings: true, hideLabels: false, statuses, interactive: false };

        modeContent = `
          <div class="dr-mode-intro">
            <h5>Modo 1 · Puntos notables → Escribí los Rumbos Verdaderos (Rv)</h5>
            <p>Ingresá el rumbo verdadero (0° a 359°) para cada tramo. Se acepta una tolerancia de <strong>±${TOLERANCIA_DEG}°</strong> respecto al rumbo real de carta.</p>
          </div>

          ${renderChartSvg(route, variant, legs, chartOpts)}

          <div class="dr-ex-list">
            ${legs.map((l, idx) => {
              const val = shared.m1Inputs[idx] ?? "";
              const numVal = val !== "" ? Number(val) : NaN;
              const diff = Number.isFinite(numVal) ? angularDiff(numVal, l.rvTarget) : 999;
              const ok = shared.m1Checked && diff <= TOLERANCIA_DEG;
              const bad = shared.m1Checked && diff > TOLERANCIA_DEG;
              return `
                <div class="dr-ex-row ${ok ? "is-ok" : bad ? "is-bad" : ""}">
                  <div class="dr-ex-step">${idx + 1}</div>
                  <div class="dr-ex-route">
                    <div class="dr-ex-points">
                      <span class="dr-ex-from">${esc(l.fromLabel)}</span>
                      <span class="dr-ex-arrow">&rarr;</span>
                      <strong class="dr-ex-to">${esc(l.toLabel)}</strong>
                    </div>
                    <p class="dr-ex-meta">Distancia: ${l.distMn.toFixed(1).replace(".", ",")} mn · ${esc(l.referencias[0])}</p>
                    ${shared.m1Checked ? `
                      <p class="dr-ex-fb ${ok ? "is-ok" : "is-bad"}">
                        ${ok
                          ? (diff === 0 ? `✓ Exacto (${pad3(l.rvTarget)}°).` : `✓ Bien — dentro de ±${TOLERANCIA_DEG}° (real: ${pad3(l.rvTarget)}°, desvío ${diff}°).`)
                          : `✗ Rumbo real: <strong>${pad3(l.rvTarget)}°</strong> (aceptado entre ${pad3(l.rvTarget - TOLERANCIA_DEG)}° y ${pad3(l.rvTarget + TOLERANCIA_DEG)}°).`}
                      </p>
                    ` : ""}
                  </div>
                  <div class="dr-ex-input-wrap">
                    <label for="dr-m1-${idx}" class="dr-sr-only">Rumbo tramo ${idx + 1}</label>
                    <input
                      id="dr-m1-${idx}"
                      type="number"
                      min="0"
                      max="360"
                      inputmode="numeric"
                      class="dr-deg-input"
                      placeholder="000"
                      value="${esc(val)}"
                      data-m1-idx="${idx}"
                      ${shared.m1Checked ? "disabled" : ""}
                    />
                    <span class="dr-deg-unit">° Rv</span>
                  </div>
                </div>
              `;
            }).join("")}
          </div>

          <div class="dr-ex-actions">
            ${!shared.m1Checked ? `
              <button type="button" class="btn btn-primary" id="dr-m1-check">Comprobar todos los rumbos</button>
              <button type="button" class="btn btn-outline" id="dr-m1-clear">Limpiar</button>
            ` : `
              <div class="dr-score-banner ${aciertos === legs.length ? "is-perfect" : aciertos >= Math.ceil(legs.length * 0.7) ? "is-good" : "is-low"}">
                <strong>Resultado: ${aciertos} / ${legs.length} tramos correctos</strong> (${Math.round((aciertos / legs.length) * 100)}%)
              </div>
              <button type="button" class="btn btn-primary" id="dr-m1-retry">Reintentar</button>
              <button type="button" class="btn btn-outline" id="dr-go-m2">Seguir con Modo 2 (Puntos notables) →</button>
            `}
          </div>
        `;
      }

      // ------------------------------------------------------------------
      // MODO 2: RUMBOS → MARCÁS LOS PUNTOS NOTABLES
      // ------------------------------------------------------------------
      else if (shared.practiceMode === "puntos") {
        // Inicializar opciones barajadas una vez por tramo
        legs.forEach((l, idx) => {
          if (!shared.m2Options[idx]) {
            shared.m2Options[idx] = buildPointOptions(route, legs, l.toShort);
          }
        });

        const statuses = {};
        let aciertos = 0;
        if (shared.m2Checked) {
          legs.forEach((l, idx) => {
            const ok = shared.m2Selects[idx] === l.toShort;
            statuses[idx] = ok ? "ok" : "bad";
            if (ok) aciertos++;
          });
        }
        chartOpts = { hideBearings: false, hideLabels: true, statuses, interactive: false };

        modeContent = `
          <div class="dr-mode-intro">
            <h5>Modo 2 · Rumbos → Elegí el Punto Notable de cada tramo</h5>
            <p>A partir del rumbo verdadero y la distancia de cada etapa, identificá hacia qué <strong>punto notable</strong> te dirigís en orden desde ${esc(legs[0].fromLabel.split("(")[0].trim())}.</p>
          </div>

          ${renderChartSvg(route, variant, legs, chartOpts)}

          <div class="dr-ex-list">
            ${legs.map((l, idx) => {
              const sel = shared.m2Selects[idx] || "";
              const ok = shared.m2Checked && sel === l.toShort;
              const bad = shared.m2Checked && sel !== l.toShort;
              const opciones = shared.m2Options[idx] || [];
              return `
                <div class="dr-ex-row ${ok ? "is-ok" : bad ? "is-bad" : ""}">
                  <div class="dr-ex-step">${idx + 1}</div>
                  <div class="dr-ex-route">
                    <div class="dr-m2-clue">
                      <span class="dr-m2-rv-badge">Rv ${pad3(l.rvTarget)}°</span>
                      <span class="dr-m2-dist-badge">${l.distMn.toFixed(1).replace(".", ",")} mn</span>
                      <span class="dr-m2-from">desde ${idx === 0 ? esc(l.fromLabel.split("(")[0].trim()) : `Tramo ${idx}`}</span>
                    </div>
                    ${shared.m2Checked ? `
                      <p class="dr-ex-fb ${ok ? "is-ok" : "is-bad"}">
                        ${ok
                          ? `✓ Correcto: <strong>${esc(l.toShort)}</strong>. ${esc(l.recaudos)}`
                          : `✗ Correspondía: <strong>${esc(l.toShort)}</strong> (${esc(l.toLabel)}).`}
                      </p>
                    ` : ""}
                  </div>
                  <div class="dr-ex-select-wrap">
                    <label for="dr-m2-${idx}" class="dr-sr-only">Punto notable tramo ${idx + 1}</label>
                    <select id="dr-m2-${idx}" class="dr-select" data-m2-idx="${idx}" ${shared.m2Checked ? "disabled" : ""}>
                      <option value="">— Elegí punto notable —</option>
                      ${opciones.map((opt) => `<option value="${esc(opt)}" ${sel === opt ? "selected" : ""}>${esc(opt)}</option>`).join("")}
                    </select>
                  </div>
                </div>
              `;
            }).join("")}
          </div>

          <div class="dr-ex-actions">
            ${!shared.m2Checked ? `
              <button type="button" class="btn btn-primary" id="dr-m2-check">Comprobar puntos notables</button>
              <button type="button" class="btn btn-outline" id="dr-m2-clear">Limpiar</button>
            ` : `
              <div class="dr-score-banner ${aciertos === legs.length ? "is-perfect" : aciertos >= Math.ceil(legs.length * 0.7) ? "is-good" : "is-low"}">
                <strong>Resultado: ${aciertos} / ${legs.length} puntos notables correctos</strong> (${Math.round((aciertos / legs.length) * 100)}%)
              </div>
              <button type="button" class="btn btn-primary" id="dr-m2-retry">Reintentar</button>
              <button type="button" class="btn btn-outline" id="dr-go-m3">Ir al Derrotero Completo →</button>
            `}
          </div>
        `;
      }

      // ------------------------------------------------------------------
      // MODO 3: DERROTERO COMPLETO (EVALUACIÓN INTEGRAL TRAMO A TRAMO)
      // ------------------------------------------------------------------
      else {
        const finished = shared.m3Step >= legs.length;
        const statuses = {};
        shared.m3History.forEach((h, i) => {
          statuses[i] = h.okPunto && h.okRumbo && h.okCheck ? "ok" : "bad";
        });
        if (!finished) statuses[shared.m3Step] = "active";

        chartOpts = {
          hideBearings: true,
          hideLabels: true,
          statuses,
          visibleUpTo: finished ? legs.length - 1 : shared.m3Step,
          interactive: false
        };

        if (!finished) {
          const curLeg = legs[shared.m3Step];
          if (!shared.m3CurrentOptions) {
            shared.m3CurrentOptions = buildPointOptions(route, legs, curLeg.toShort);
          }
          if (!shared.m3CurrentCheckOrder) {
            shared.m3CurrentCheckOrder = shuffle(curLeg.check.opciones.map((txt, idx) => ({ txt, isCorrect: idx === curLeg.check.correcta })));
          }
          const fb = shared.m3LastFeedback;

          modeContent = `
            <div class="dr-mode-intro">
              <h5>Modo 3 · Evaluación Completa — Tramo ${shared.m3Step + 1} de ${legs.length}</h5>
              <p>Navegá la travesía sin ayudas: elegí el <strong>próximo punto notable</strong>, ingresá el <strong>rumbo verdadero (±${TOLERANCIA_DEG}°)</strong> y respondé la <strong>decisión crítica de seguridad</strong> del tramo.</p>
            </div>

            ${renderChartSvg(route, variant, legs, chartOpts)}

            <div class="dr-m3-card">
              <div class="dr-m3-pos">
                <span class="dr-leg-badge">Posición actual</span>
                <strong>${esc(curLeg.fromLabel)}</strong>
                <span class="dr-m3-dist-pill">Tramo de ${curLeg.distMn.toFixed(1).replace(".", ",")} mn</span>
              </div>

              ${!fb ? `
                <form id="dr-m3-form" class="dr-m3-form">
                  <div class="dr-m3-field">
                    <label for="dr-m3-punto">1. ¿Hacia qué punto notable ponés proa ahora?</label>
                    <select id="dr-m3-punto" class="dr-select" required>
                      <option value="">— Seleccioná el siguiente punto notable —</option>
                      ${shared.m3CurrentOptions.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join("")}
                    </select>
                  </div>

                  <div class="dr-m3-field">
                    <label for="dr-m3-rumbo">2. ¿Qué Rumbo Verdadero (Rv) tomás? <small>(tolerancia ±${TOLERANCIA_DEG}°)</small></label>
                    <div class="dr-ex-input-wrap is-inline">
                      <input id="dr-m3-rumbo" type="number" min="0" max="360" inputmode="numeric" class="dr-deg-input" placeholder="000" required />
                      <span class="dr-deg-unit">° Rv</span>
                    </div>
                  </div>

                  <div class="dr-m3-field">
                    <span class="dr-m3-q-lbl">3. Decisión clave del tramo: ${esc(curLeg.check.pregunta)}</span>
                    <div class="dr-m3-radios">
                      ${shared.m3CurrentCheckOrder.map((opt, oi) => `
                        <label class="dr-radio-card">
                          <input type="radio" name="dr-m3-check" value="${oi}" required />
                          <span>${esc(opt.txt)}</span>
                        </label>
                      `).join("")}
                    </div>
                  </div>

                  <div class="dr-ex-actions">
                    <button type="submit" class="btn btn-primary">Confirmar tramo ${shared.m3Step + 1} →</button>
                  </div>
                </form>
              ` : `
                <div class="dr-m3-feedback">
                  <div class="dr-m3-fb-item ${fb.okPunto ? "is-ok" : "is-bad"}">
                    <strong>1. Punto notable:</strong> ${fb.okPunto ? `✓ Correcto (${esc(curLeg.toShort)})` : `✗ Elegiste "${esc(fb.puntoUser)}" — era <strong>${esc(curLeg.toShort)}</strong>`}
                  </div>
                  <div class="dr-m3-fb-item ${fb.okRumbo ? "is-ok" : "is-bad"}">
                    <strong>2. Rumbo Verdadero:</strong> ${fb.okRumbo ? `✓ Correcto (${pad3(fb.rumboUser)}°, real ${pad3(curLeg.rvTarget)}°)` : `✗ Pusiste ${pad3(fb.rumboUser)}° — real: <strong>${pad3(curLeg.rvTarget)}°</strong> (±${TOLERANCIA_DEG}°)`}
                  </div>
                  <div class="dr-m3-fb-item ${fb.okCheck ? "is-ok" : "is-bad"}">
                    <strong>3. Seguridad / Decisión:</strong> ${fb.okCheck ? "✓ Correcto." : "✗ Revisar."} ${esc(curLeg.check.explicacion)}
                  </div>
                  <div class="dr-ex-actions">
                    <button type="button" class="btn btn-primary" id="dr-m3-next">
                      ${shared.m3Step + 1 < legs.length ? `Avanzar al tramo ${shared.m3Step + 2} →` : "Ver resultado final de la travesía →"}
                    </button>
                  </div>
                </div>
              `}
            </div>
          `;
        } else {
          // Resumen final Modo 3
          const totalItems = legs.length * 3;
          let scoreItems = 0;
          let perfectLegs = 0;
          shared.m3History.forEach((h) => {
            if (h.okPunto) scoreItems++;
            if (h.okRumbo) scoreItems++;
            if (h.okCheck) scoreItems++;
            if (h.okPunto && h.okRumbo && h.okCheck) perfectLegs++;
          });
          const pct = Math.round((scoreItems / totalItems) * 100);

          modeContent = `
            <div class="dr-mode-intro">
              <h5>Travesía completada · ${esc(route.tituloLargo)} (${shared.sentido === "ida" ? "Ida" : "Vuelta +180°"})</h5>
            </div>

            ${renderChartSvg(route, variant, legs, chartOpts)}

            <div class="dr-m3-summary">
              <div class="dr-score-banner ${pct >= 85 ? "is-perfect" : pct >= 65 ? "is-good" : "is-low"}">
                <strong>Puntaje integral: ${scoreItems} / ${totalItems} (${pct}%)</strong> · ${perfectLegs} de ${legs.length} tramos perfectos
              </div>

              <div class="dr-table-scroll">
                <table class="dr-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Tramo real</th>
                      <th>Punto</th>
                      <th>Rumbo (±${TOLERANCIA_DEG}°)</th>
                      <th>Seguridad</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${shared.m3History.map((h, i) => `
                      <tr>
                        <td class="dr-td-num">${i + 1}</td>
                        <td><strong>${esc(h.leg.toShort)}</strong> <small class="dr-td-sub">Rv ${pad3(h.leg.rvTarget)}°</small></td>
                        <td><span class="dr-tag ${h.okPunto ? "is-ok" : "is-bad"}">${h.okPunto ? "✓ OK" : "✗ " + esc(h.puntoUser)}</span></td>
                        <td><span class="dr-tag ${h.okRumbo ? "is-ok" : "is-bad"}">${h.okRumbo ? `✓ ${pad3(h.rumboUser)}°` : `✗ ${pad3(h.rumboUser)}° (real ${pad3(h.leg.rvTarget)}°)`}</span></td>
                        <td><span class="dr-tag ${h.okCheck ? "is-ok" : "is-bad"}">${h.okCheck ? "✓ OK" : "✗ Revisar"}</span></td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>

              <div class="dr-ex-actions">
                <button type="button" class="btn btn-primary" id="dr-m3-restart">Repetir evaluación</button>
                <button type="button" class="btn btn-outline" id="dr-m3-flip">
                  Practicar ${shared.sentido === "ida" ? "la Vuelta (+180°)" : "la Ida (desde CNSI)"}
                </button>
                <button type="button" class="btn btn-outline" id="dr-back-teoria">← Volver a la teoría</button>
              </div>
            </div>
          `;
        }
      }

      container.innerHTML = `
        <div class="dr-shell">
          ${renderSelectorHeader(c, route, variant, true)}

          <!-- Selector de los 3 modos prácticos -->
          <div class="dr-practice-modes" role="tablist" aria-label="Modo de práctica de derroteros">
            <button type="button" class="dr-pmode-btn ${shared.practiceMode === "rumbos" ? "is-active" : ""}" data-pmode="rumbos">
              <strong>1. Poné los rumbos</strong>
              <small>Te damos los puntos notables</small>
            </button>
            <button type="button" class="dr-pmode-btn ${shared.practiceMode === "puntos" ? "is-active" : ""}" data-pmode="puntos">
              <strong>2. Marcá los puntos</strong>
              <small>Te damos los rumbos (Rv)</small>
            </button>
            <button type="button" class="dr-pmode-btn ${shared.practiceMode === "completo" ? "is-active" : ""}" data-pmode="completo">
              <strong>3. Derrotero completo</strong>
              <small>Puntos + rumbos + seguridad</small>
            </button>
          </div>

          ${modeContent}
        </div>
      `;

      // Bind comunes
      container.querySelectorAll("[data-dr-route]").forEach((btn) => {
        btn.addEventListener("click", () => {
          shared.routeId = btn.dataset.drRoute;
          resetPracticeState();
          render();
        });
      });
      container.querySelectorAll("[data-dr-variant]").forEach((btn) => {
        btn.addEventListener("click", () => {
          shared.variantByRoute[route.id] = btn.dataset.drVariant;
          resetPracticeState();
          render();
        });
      });
      container.querySelectorAll("[data-dr-sentido]").forEach((btn) => {
        btn.addEventListener("click", () => {
          shared.sentido = btn.dataset.drSentido;
          resetPracticeState();
          render();
        });
      });
      container.querySelectorAll("[data-pmode]").forEach((btn) => {
        btn.addEventListener("click", () => {
          shared.practiceMode = btn.dataset.pmode;
          render();
        });
      });

      // Bind Modo 1
      container.querySelectorAll("[data-m1-idx]").forEach((inp) => {
        inp.addEventListener("input", () => {
          shared.m1Inputs[Number(inp.dataset.m1Idx)] = inp.value;
        });
      });
      container.querySelector("#dr-m1-check")?.addEventListener("click", () => {
        shared.m1Checked = true;
        render();
      });
      container.querySelector("#dr-m1-clear")?.addEventListener("click", () => {
        shared.m1Inputs = {};
        render();
      });
      container.querySelector("#dr-m1-retry")?.addEventListener("click", () => {
        shared.m1Inputs = {};
        shared.m1Checked = false;
        render();
      });
      container.querySelector("#dr-go-m2")?.addEventListener("click", () => {
        shared.practiceMode = "puntos";
        render();
      });

      // Bind Modo 2
      container.querySelectorAll("[data-m2-idx]").forEach((sel) => {
        sel.addEventListener("change", () => {
          shared.m2Selects[Number(sel.dataset.m2Idx)] = sel.value;
        });
      });
      container.querySelector("#dr-m2-check")?.addEventListener("click", () => {
        shared.m2Checked = true;
        render();
      });
      container.querySelector("#dr-m2-clear")?.addEventListener("click", () => {
        shared.m2Selects = {};
        render();
      });
      container.querySelector("#dr-m2-retry")?.addEventListener("click", () => {
        shared.m2Selects = {};
        shared.m2Options = {};
        shared.m2Checked = false;
        render();
      });
      container.querySelector("#dr-go-m3")?.addEventListener("click", () => {
        shared.practiceMode = "completo";
        render();
      });

      // Bind Modo 3
      container.querySelector("#dr-m3-form")?.addEventListener("submit", (e) => {
        e.preventDefault();
        const curLeg = legs[shared.m3Step];
        const puntoUser = container.querySelector("#dr-m3-punto")?.value || "";
        const rumboRaw = container.querySelector("#dr-m3-rumbo")?.value || "";
        const rumboUser = Number(rumboRaw);
        const checkedRadio = container.querySelector('input[name="dr-m3-check"]:checked');
        const checkIdx = checkedRadio ? Number(checkedRadio.value) : -1;
        const okPunto = puntoUser === curLeg.toShort;
        const okRumbo = Number.isFinite(rumboUser) && angularDiff(rumboUser, curLeg.rvTarget) <= TOLERANCIA_DEG;
        const okCheck = Boolean(shared.m3CurrentCheckOrder?.[checkIdx]?.isCorrect);

        shared.m3LastFeedback = {
          okPunto,
          okRumbo,
          okCheck,
          puntoUser,
          rumboUser: Number.isFinite(rumboUser) ? rumboUser : 0,
          leg: curLeg
        };
        shared.m3History[shared.m3Step] = shared.m3LastFeedback;
        render();
      });

      container.querySelector("#dr-m3-next")?.addEventListener("click", () => {
        shared.m3Step++;
        shared.m3CurrentOptions = null;
        shared.m3CurrentCheckOrder = null;
        shared.m3LastFeedback = null;
        render();
      });

      container.querySelector("#dr-m3-restart")?.addEventListener("click", () => {
        shared.m3Step = 0;
        shared.m3History = [];
        shared.m3CurrentOptions = null;
        shared.m3CurrentCheckOrder = null;
        shared.m3LastFeedback = null;
        render();
      });

      container.querySelector("#dr-m3-flip")?.addEventListener("click", () => {
        shared.sentido = shared.sentido === "ida" ? "vuelta" : "ida";
        resetPracticeState();
        render();
      });

      container.querySelector("#dr-back-teoria")?.addEventListener("click", () => {
        if (typeof opts.onVolverTeoria === "function") {
          opts.onVolverTeoria();
        }
      });
    }

    render();
  }

  window.HorizonteDerroteros = {
    mountTeoria,
    mountPractica,
    ROUTES
  };
})();
