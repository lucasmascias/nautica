(() => {
  "use strict";

  const STORAGE_KEY = "horizonte_nautico_dominadas_v1";

  const ICONOS = {
    lifebuoy: `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10"></circle>
        <circle cx="12" cy="12" r="4"></circle>
        <line x1="4.93" y1="4.93" x2="9.17" y2="9.17"></line>
        <line x1="14.83" y1="14.83" x2="19.07" y2="19.07"></line>
        <line x1="14.83" y1="9.17" x2="19.07" y2="4.93"></line>
        <line x1="4.93" y1="19.07" x2="9.17" y2="14.83"></line>
      </svg>`,
    beacon: `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M9 18h6"></path>
        <path d="M10 22h4"></path>
        <path d="M12 2v2"></path>
        <path d="M4.93 4.93l1.41 1.41"></path>
        <path d="M19.07 4.93l-1.41 1.41"></path>
        <path d="M12 6a5 5 0 0 0-3 9v3h6v-3a5 5 0 0 0-3-9z"></path>
      </svg>`,
    compass: `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10"></circle>
        <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon>
      </svg>`,
    wind: `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M9.59 4.59A2 2 0 1 1 11 8H2"></path>
        <path d="M12.59 19.41A2 2 0 1 0 14 16H2"></path>
        <path d="M17.73 7.73A2.5 2.5 0 1 1 19.5 12H2"></path>
      </svg>`
  };

  // Respaldo sincronizado con datos.json únicamente para apertura directa con file://
  const DATOS_RESPALDO_LOCAL = {
    tituloApp: "Horizonte Náutico — Guía de Estudio",
    temas: [
      {
        id: "seguridad",
        titulo: "Seguridad",
        subtitulo: "Elementos obligatorios, emergencias y comunicaciones VHF",
        icono: "lifebuoy",
        etiqueta: "Fundamentos",
        teoria: {
          introduccion:
            "La seguridad a bordo comienza antes de soltar amarras. Conocer el equipamiento reglamentario, las maniobras de emergencia y el uso correcto de la radio VHF reduce drásticamente el riesgo ante imprevistos en el agua.",
          secciones: [
            {
              titulo: "Equipamiento obligatorio y prevención",
              puntos: [
                "Chalecos salvavidas (DAF): debe haber uno aprobado por cada tripulante a bordo, de talle adecuado, en buen estado y de acceso inmediato (nunca encerrados bajo llave).",
                "Salvavidas circular: con cabo flotante de al menos 27,5 metros listo para ser lanzado en caso de Hombre al Agua.",
                "Matafuegos: tipo ABC vigente y con manómetro en zona verde, ubicado cerca de la zona de motor o cocina, lejos del foco de incendio potencial.",
                "Elementos de achique y fondeo: balde o bomba de achique operativa, ancla con cadena y cabo proporcional a la eslora y profundidad de la zona.",
                "Señales pirotécnicas: bengalas de mano rojas y/o señales fumígenas vigentes, guardadas en un contenedor estanco."
              ]
            },
            {
              titulo: "Maniobra de Hombre al Agua (MOB)",
              puntos: [
                "Dar la voz de alarma inmediata: gritar '¡Hombre al agua por babor/estribor!' para alertar a toda la tripulación.",
                "Lanzar de inmediato el salvavidas circular y cualquier elemento flotante para marcar la posición.",
                "Designar a una persona para señalar continuamente al náufrago sin quitarle jamás la vista de encima.",
                "Aproximarse siempre con la proa hacia el viento o la corriente, controlando la velocidad y colocando la embarcación a sotavento (o en posición segura según condiciones) con motor en punto muerto al recogerlo."
              ]
            },
            {
              titulo: "Comunicaciones VHF de emergencia",
              puntos: [
                "Canal 16 (156,8 MHz): canal internacional de socorro, urgencia, seguridad y llamada. Debe mantenerse en escucha permanente.",
                "MAYDAY (x3): peligro grave e inminente para la vida humana o la embarcación; requiere auxilio inmediato.",
                "PAN-PAN (x3): llamada de urgencia (problema serio sin riesgo inmediato de vida, como avería de motor o tripulante lesionado leve).",
                "SECURITÉ (x3): aviso de seguridad a la navegación (objetos a la deriva, alertas meteorológicas)."
              ]
            }
          ],
          mnemotecnias: [
            {
              regla: "M-P-S (Mayday · Pan-Pan · Securité)",
              significado:
                "Orden de prioridad en VHF de mayor a menor gravedad: Muerte/peligro inminente (Mayday), Problema urgente (Pan-Pan), Seguridad informativa (Securité)."
            },
            {
              regla: "Gritar · Tirar · Señalar · Maniobrar",
              significado:
                "Los 4 pasos inmediatos ante un Hombre al Agua (MOB) para no perder contacto visual ni tiempo valioso."
            },
            {
              regla: "Antes de zarpar: C-A-M-P-O",
              significado:
                "Chequeo rápido previo: Combustible, Agua/Achique, Meteorología, Planilla/Despacho y Otros elementos (chalecos y VHF)."
            }
          ]
        },
        preguntas: [
          {
            id: "seg-1",
            pregunta:
              "¿Cuál es el canal internacional de VHF destinado a socorro, urgencia, seguridad y llamada?",
            respuesta:
              "El Canal 16 (156,8 MHz). Debe mantenerse en escucha permanente mientras se navega y usarse solo para emergencias o para establecer contacto inicial antes de pasar a un canal de trabajo."
          },
          {
            id: "seg-2",
            pregunta: "¿Qué diferencia existe entre una llamada MAYDAY y una llamada PAN-PAN?",
            respuesta:
              "MAYDAY indica peligro grave e inminente para la vida humana o la embarcación (requiere auxilio inmediato). PAN-PAN indica una situación de urgencia seria, pero sin riesgo inminente de pérdida de vidas o hundimiento."
          },
          {
            id: "seg-3",
            pregunta: "¿Cuáles son las tres acciones inmediatas al caer una persona al agua?",
            respuesta:
              "1) Gritar '¡Hombre al agua!' indicando la banda. 2) Lanzar el salvavidas circular y elementos flotantes. 3) Asignar a un tripulante para señalar al náufrago sin perderlo jamás de vista mientras se inicia la maniobra de rescate."
          },
          {
            id: "seg-4",
            pregunta:
              "¿Por qué al recoger a un náufrago se debe poner el motor en punto muerto al acercarse a él?",
            respuesta:
              "Para evitar cualquier riesgo de golpearlo o lastimarlo gravemente con la hélice en movimiento durante la maniobra de izado a bordo."
          }
        ]
      },
      {
        id: "ripa-luces",
        titulo: "Luces y Señales (RIPA)",
        subtitulo: "Luces de navegación, identificación nocturna y señales acústicas",
        icono: "beacon",
        etiqueta: "Reglamento",
        teoria: {
          introduccion:
            "El Reglamento Internacional para Prevenir los Abordajes (RIPA) establece las luces, marcas diurnas y señales acústicas que permiten identificar el tipo de buque, su rumbo aproximado y si está limitado para maniobrar.",
          secciones: [
            {
              titulo: "Luces básicas de navegación (de puesta a salida del sol)",
              puntos: [
                "Luz de costado de Babor (izquierda): Roja, cubre un arco de 112,5° desde proa hacia babor.",
                "Luz de costado de Estribor (derecha): Verde, cubre un arco de 112,5° desde proa hacia estribor.",
                "Luz de Alcance (popa): Blanca, visible hacia popa en un arco de 135°.",
                "Luz de Tope: Blanca, ubicada en el eje longitudinal y visible hacia proa en un arco de 225°. Es obligatoria en buques de propulsión mecánica (los de 50 m o más llevan dos luces de tope, la de popa más alta)."
              ]
            },
            {
              titulo: "Combinaciones características (luces todo horizonte en vertical)",
              puntos: [
                "Sin Gobierno (NUC): dos luces rojas en línea vertical.",
                "Capacidad de Maniobra Restringida (RAM): roja – blanca – roja en línea vertical.",
                "Restringido por su calado: tres luces rojas en línea vertical.",
                "Pesca de arrastre: verde sobre blanca. Pesca que no sea de arrastre: roja sobre blanca.",
                "Práctico a bordo: blanca sobre roja.",
                "Buque fondeado: una luz blanca todo horizonte (en esloras de 50 m o más, una en proa y otra más baja en popa)."
              ]
            },
            {
              titulo: "Señales acústicas de maniobra y advertencia",
              puntos: [
                "1 pitada corta (≈ 1 s): 'Caigo a estribor'.",
                "2 pitadas cortas: 'Caigo a babor'.",
                "3 pitadas cortas: 'Estoy dando atrás'.",
                "5 o más pitadas cortas y rápidas: duda sobre las intenciones del otro buque o advertencia de peligro de abordaje.",
                "1 pitada larga (4 a 6 s): aproximación a un recodo con visibilidad obstruida o señal de niebla de buque mecánico con arrancada (cada 2 minutos)."
              ]
            }
          ],
          mnemotecnias: [
            {
              regla: "Babor = Vino Tinto (Rojo) · Estribor = Verde",
              significado:
                "Babor (izquierda) tiene 5 letras igual que 'Rojo' en inglés ('Port' = 4, 'Left' = 4, 'Red' = 3) y se asocia al vino Oporto rojo. Estribor es verde."
            },
            {
              regla: "Rojo sobre Blanco, barco pescando · Blanco sobre Rojo, práctico a bordo",
              significado:
                "Permite distinguir instantáneamente de noche un pesquero (no arrastre) de una embarcación de práctico."
            },
            {
              regla: "Rojo sobre Rojo, capitán con enojo (Sin Gobierno)",
              significado:
                "Dos luces rojas verticales indican un buque Sin Gobierno, incapaz de maniobrar por una avería excepcional."
            },
            {
              regla: "Verde sobre Blanco, arrastrero pescando",
              significado:
                "La luz verde arriba de la blanca identifica a un buque dedicado a la pesca de arrastre."
            }
          ]
        },
        preguntas: [
          {
            id: "luces-1",
            pregunta:
              "Si navegando de noche ves de frente una luz roja a la izquierda y una verde a la derecha, debajo de una luz blanca, ¿qué embarcación tenés delante y hacia dónde va?",
            respuesta:
              "Es un buque de propulsión mecánica que viene de frente hacia vos (situación de vuelta encontrada), ya que estás viendo ambas luces de costado y su luz de tope blanca."
          },
          {
            id: "luces-2",
            pregunta:
              "¿Qué indica un buque que exhibe de noche una luz blanca sobre una luz roja (todo horizonte) en vertical?",
            respuesta:
              "Indica una embarcación en servicio de práctico ('Blanco sobre rojo, práctico a bordo')."
          },
          {
            id: "luces-3",
            pregunta: "¿Qué significa escuchar 3 pitadas cortas de otra embarcación a la vista?",
            respuesta: "Significa 'Estoy dando atrás' (máquina en reversa)."
          },
          {
            id: "luces-4",
            pregunta:
              "¿Cuál es la configuración de luces verticales de un buque con Capacidad de Maniobra Restringida (por ejemplo, una draga o cablero)?",
            respuesta:
              "Tres luces todo horizonte en línea vertical: Roja – Blanca – Roja (además de sus luces de navegación si tiene arrancada)."
          }
        ]
      },
      {
        id: "derecho-de-paso",
        titulo: "Derecho de Paso",
        subtitulo: "Reglas de rumbo y gobierno, cruces, alcances y jerarquía de buques",
        icono: "compass",
        etiqueta: "Maniobra",
        teoria: {
          introduccion:
            "El RIPA define claramente qué buque debe maniobrar ('buque que cede el paso') y cuál debe mantener su rumbo y velocidad ('buque que sigue a rumbo'). Toda maniobra evasiva debe ser franca, amplia y con suficiente antelación.",
          secciones: [
            {
              titulo: "Situaciones entre buques de propulsión mecánica",
              puntos: [
                "Vuelta encontrada (de proa): ambos buques deben caer a ESTRIBOR para pasarse babor con babor.",
                "Situación de cruce: el buque que ve al otro por su banda de ESTRIBOR (le ve su luz roja) debe ceder el paso y evitar cruzar por su proa.",
                "Buque que alcanza: todo buque que alcanza a otro (aproximándose desde más de 22,5° a popa del través, sector de luz de alcance) debe mantenerse apartado, sea a vela o a motor."
              ]
            },
            {
              titulo: "Prioridad entre embarcaciones a vela",
              puntos: [
                "Amuras distintas: el velero que recibe el viento por babor (amura a babor) cede el paso al que recibe el viento por estribor (amura a estribor).",
                "Misma amura: el velero de barlovento (más cerca de donde viene el viento) cede el paso al de sotavento.",
                "Si el velero amurado a babor ve otro a barlovento y no puede determinar con certeza su amura, deberá mantenerse apartado."
              ]
            },
            {
              titulo: "Jerarquía de responsabilidades (de mayor a menor prioridad)",
              puntos: [
                "1. Buque Sin Gobierno (NUC).",
                "2. Buque con Capacidad de Maniobra Restringida (RAM).",
                "3. Buque Restringido por su Calado (los demás deben evitar estorbar su tránsito seguro).",
                "4. Buque dedicado a la Pesca.",
                "5. Buque de Vela (solo cuando navega exclusivamente a vela; si usa motor, es buque mecánico).",
                "6. Buque de Propulsión Mecánica.",
                "7. Hidroavión / Nave de vuelo rasante."
              ]
            }
          ],
          mnemotecnias: [
            {
              regla: "Si ves ROJO, cedés paso · Si ves VERDE, seguís a rumbo",
              significado:
                "En un cruce nocturno (como un semáforo): si ves la luz roja de babor del otro barco por tu estribor, frenás o caés a estribor para darle paso."
            },
            {
              regla: "Si Caminas Rápido Puedes Ver Mucho Horizonte",
              significado:
                "Jerarquía de prioridad: Sin gobierno · Capacidad restringida · Restringido por calado · Pesca · Vela · Mecánica · Hidroavión."
            },
            {
              regla: "Quien alcanza, aparta — siempre",
              significado:
                "No importa si el que alcanza es un velero y el alcanzado es un barco a motor: el buque que alcanza siempre tiene la obligación de mantenerse apartado hasta pasar y quedar franco."
            }
          ]
        },
        preguntas: [
          {
            id: "paso-1",
            pregunta:
              "Dos embarcaciones a motor navegan en rumbo de colisión en situación de cruce. ¿Cuál debe ceder el paso?",
            respuesta:
              "Debe ceder el paso la embarcación que tiene a la otra por su banda de estribor (es decir, quien le ve el costado de babor / luz roja al otro buque), evitando cruzarle por la proa."
          },
          {
            id: "paso-2",
            pregunta:
              "¿Qué deben hacer dos buques de propulsión mecánica que se encuentran de vuelta encontrada (proa con proa)?",
            respuesta:
              "Ambos deben caer a estribor de manera franca y anticipada, de modo que cada uno pase por la banda de babor del otro."
          },
          {
            id: "paso-3",
            pregunta:
              "Un velero navega más rápido que una lancha a motor y la está alcanzando por la popa. ¿Quién tiene prioridad?",
            respuesta:
              "Tiene prioridad la lancha a motor. En situación de alcance, el buque que alcanza (en este caso el velero) siempre debe mantenerse apartado hasta superar completamente al buque alcanzado."
          },
          {
            id: "paso-4",
            pregunta:
              "Entre dos veleros que reciben el viento por la misma banda (misma amura), ¿cuál debe ceder el paso?",
            respuesta:
              "Debe ceder el paso el velero que está a barlovento (más cerca de donde sopla el viento), dejando libre al velero de sotavento."
          }
        ]
      },
      {
        id: "meteorologia",
        titulo: "Meteorología",
        subtitulo: "Presión atmosférica, frentes, vientos locales y nubes de tormenta",
        icono: "wind",
        etiqueta: "Entorno",
        teoria: {
          introduccion:
            "Interpretar la presión barométrica, las nubes y los vientos característicos de tu zona de navegación permite anticipar cambios bruscos del tiempo y decidir a tiempo si regresar a puerto.",
          secciones: [
            {
              titulo: "Presión atmosférica y barómetro",
              puntos: [
                "Presión normal a nivel del mar: 1013,2 hPa (hectopascales).",
                "Descenso rápido de presión (> 2 a 3 hPa en 3 horas): fuerte indicio de aproximación de un frente frío, tormenta o vientos intensos.",
                "Ascenso sostenido de presión: generalmente anuncia mejora del tiempo, aire más seco y rotación del viento.",
                "Ley de Buys-Ballot (Hemisferio Sur): poniéndote de cara al viento, el centro de baja presión (mal tiempo) se encuentra a tu izquierda y ligeramente hacia atrás."
              ]
            },
            {
              titulo: "Vientos característicos (Río de la Plata y litoral)",
              puntos: [
                "Pampero: viento frío, seco y arrachado proveniente del Sudoeste (SW). Llega tras el paso de un frente frío, suele provocar bajante marcada del río y despeja el cielo luego de la tormenta inicial.",
                "Sudestada: viento persistente y húmedo del Sudeste (SE) acompañado de lloviznas o lluvias. Impide el desagüe natural del Río de la Plata generando crecidas importantes y oleaje incómodo.",
                "Viento Norte / Noreste: aire cálido y húmedo que suele preceder una caída de presión y el posterior ingreso de un frente frío (Pampero)."
              ]
            },
            {
              titulo: "Nubes y señales de alerta visual",
              puntos: [
                "Cumulonimbus (Cb): nubes de gran desarrollo vertical con forma de yunque en su cima. Indican tormenta eléctrica, ráfagas violentas, lluvia intensa y posible granizo.",
                "Cirrus (Ci): nubes altas y fibrosas ('colas de caballo'); cuando aumentan y se espesan en cirrostratos suelen anticipar un cambio de tiempo en 12 a 24 horas.",
                "Rolo o arco de tormenta (nube de frente de ráfaga): señal visual inequívoca de viento inminente muy fuerte; hay que rizar velas o buscar resguardo de inmediato."
              ]
            }
          ],
          mnemotecnias: [
            {
              regla: "Presión que baja rápido, viento que sube rápido",
              significado:
                "Lo más importante del barómetro no es solo el valor absoluto, sino la velocidad con la que cae la presión."
            },
            {
              regla: "Sudestada = Sube el agua · Pampero = Pone seco y baja el río",
              significado:
                "Fácil recordatorio del efecto hídrico en el Río de la Plata: el SE empuja agua hacia la costa (crecida), el SW la retira (bajante)."
            },
            {
              regla: "Nube con yunque (Cb) = Buscá refugio",
              significado:
                "Un Cumulonimbus desarrollado siempre implica riesgo de ráfagas intensas y descargas eléctricas."
            }
          ]
        },
        preguntas: [
          {
            id: "met-1",
            pregunta:
              "¿Qué indica una caída brusca y sostenida de la presión atmosférica en el barómetro de a bordo?",
            respuesta:
              "Indica la aproximación de un sistema de baja presión o frente frío, anticipando empeoramiento del tiempo, aumento de la intensidad del viento y posibles tormentas."
          },
          {
            id: "met-2",
            pregunta:
              "¿Qué diferencia principal hay entre una Sudestada y un Pampero en el Río de la Plata?",
            respuesta:
              "La Sudestada sopla del Sudeste (SE), es húmeda, persistente y provoca crecidas importantes del río. El Pampero sopla del Sudoeste (SW), es frío, seco y arrachado, y suele generar bajantes marcadas tras limpiar la atmósfera."
          },
          {
            id: "met-3",
            pregunta:
              "¿Qué tipo de nube se reconoce por su gran desarrollo vertical y forma de yunque, y qué peligro conlleva?",
            respuesta:
              "El Cumulonimbus (Cb). Conlleva peligro de ráfagas de viento muy fuertes, cambios bruscos de dirección, lluvias intensas, granizo y actividad eléctrica."
          },
          {
            id: "met-4",
            pregunta: "¿Cuál es la presión atmosférica estándar a nivel del mar?",
            respuesta: "1013,2 hPa (hectopascales o milibares)."
          }
        ]
      }
    ]
  };

  // Estado global de la aplicación
  const state = {
    temas: [],
    temaActivoId: null,
    modoActivo: "apunte", // "apunte" | "practica"
    mazos: new Map(), // temaId -> array de preguntas (puede mezclarse)
    indiceTarjeta: new Map(), // temaId -> índice actual
    tarjetaVolteada: false,
    dominadas: new Set(),
    timerRespuesta: null
  };

  // Referencias al DOM
  const dom = {
    navTemas: document.getElementById("nav-temas"),
    temasGrid: document.getElementById("temas-grid"),
    avisoLocal: document.getElementById("aviso-local"),
    cerrarAviso: document.getElementById("cerrar-aviso"),
    estadoCarga: document.getElementById("estado-carga"),
    workspace: document.getElementById("workspace-estudio"),
    temaEtiqueta: document.getElementById("tema-etiqueta"),
    temaTitulo: document.getElementById("tema-titulo"),
    temaSubtitulo: document.getElementById("tema-subtitulo"),
    tabApunte: document.getElementById("tab-apunte"),
    tabPractica: document.getElementById("tab-practica"),
    vistaApunte: document.getElementById("vista-apunte"),
    vistaPractica: document.getElementById("vista-practica"),
    apunteIntro: document.getElementById("apunte-intro"),
    apunteSecciones: document.getElementById("apunte-secciones"),
    apunteMnemotecnias: document.getElementById("apunte-mnemotecnias"),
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
      // Si localStorage no está disponible, se mantiene en memoria.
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
      const response = await fetch("datos.json", { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`No se pudo cargar datos.json (HTTP ${response.status})`);
      }
      const data = await response.json();
      return { data, desdeRespaldo: false };
    } catch (error) {
      if (window.location.protocol === "file:") {
        return { data: DATOS_RESPALDO_LOCAL, desdeRespaldo: true };
      }
      throw error;
    }
  }

  function obtenerTemaActivo() {
    return state.temas.find((t) => t.id === state.temaActivoId) || null;
  }

  function contarDominadasTema(tema) {
    return tema.preguntas.reduce(
      (acc, pregunta) => acc + (state.dominadas.has(pregunta.id) ? 1 : 0),
      0
    );
  }

  function renderNavegacion() {
    dom.navTemas.innerHTML = "";
    state.temas.forEach((tema) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "nav-tema-btn";
      btn.textContent = tema.titulo;
      btn.dataset.temaId = tema.id;
      if (tema.id === state.temaActivoId) {
        btn.classList.add("is-active");
        btn.setAttribute("aria-current", "true");
      }
      btn.addEventListener("click", () => seleccionarTema(tema.id, true));
      li.appendChild(btn);
      dom.navTemas.appendChild(li);
    });
  }

  function renderTarjetasTemas() {
    dom.temasGrid.innerHTML = "";

    state.temas.forEach((tema) => {
      const dominadas = contarDominadasTema(tema);
      const total = tema.preguntas.length;
      const esActivo = tema.id === state.temaActivoId;

      const card = document.createElement("button");
      card.type = "button";
      card.className = `tema-card${esActivo ? " is-active" : ""}`;
      card.setAttribute("role", "listitem");
      card.setAttribute("aria-pressed", String(esActivo));

      const iconoHtml = ICONOS[tema.icono] || ICONOS.compass;
      card.innerHTML = `
        <div class="tema-card-top">
          <span class="tema-icono">${iconoHtml}</span>
          <span class="tema-tag"></span>
        </div>
        <h3 class="tema-card-titulo"></h3>
        <p class="tema-card-subtitulo"></p>
        <div class="tema-card-meta">
          <span>${tema.teoria.secciones.length} bloques de apunte</span>
          <span class="tema-meta-progreso">${dominadas}/${total} tarjetas sabidas</span>
        </div>
      `;

      card.querySelector(".tema-tag").textContent = tema.etiqueta || "Módulo";
      card.querySelector(".tema-card-titulo").textContent = tema.titulo;
      card.querySelector(".tema-card-subtitulo").textContent = tema.subtitulo;

      card.addEventListener("click", () => seleccionarTema(tema.id, true));
      dom.temasGrid.appendChild(card);
    });
  }

  function renderApunte(tema) {
    dom.apunteIntro.textContent = tema.teoria.introduccion;

    dom.apunteSecciones.innerHTML = "";
    tema.teoria.secciones.forEach((seccion, idx) => {
      const article = document.createElement("article");
      article.className = "apunte-bloque";

      const heading = document.createElement("h3");
      heading.className = "apunte-bloque-titulo";
      heading.innerHTML = `<span class="apunte-numero">0${idx + 1}</span>`;
      const textoTitulo = document.createElement("span");
      textoTitulo.textContent = seccion.titulo;
      heading.appendChild(textoTitulo);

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

    dom.apunteMnemotecnias.innerHTML = "";
    tema.teoria.mnemotecnias.forEach((item) => {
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
  }

  function actualizarEstadoVolteo(volteada) {
    state.tarjetaVolteada = volteada;
    dom.flashcard.classList.toggle("is-flipped", volteada);
    dom.flashcard.setAttribute("aria-pressed", String(volteada));
    dom.btnVoltear.textContent = volteada ? "Ver pregunta" : "Dar vuelta";
  }

  function renderPractica(tema, animarCambio = false) {
    const mazo = state.mazos.get(tema.id) || [];
    const total = mazo.length;
    if (total === 0) return;

    const indice = state.indiceTarjeta.get(tema.id) || 0;
    const tarjetaActual = mazo[indice];
    const dominadasCount = contarDominadasTema(tema);
    const esDominada = state.dominadas.has(tarjetaActual.id);

    dom.flashcardContador.textContent = `Tarjeta ${indice + 1} de ${total}`;
    dom.flashcardDominadas.textContent = `Dominadas: ${dominadasCount} / ${total}`;

    const porcentaje = Math.round((dominadasCount / total) * 100);
    dom.progresoFill.style.width = `${porcentaje}%`;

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

    renderIndicadores(tema, mazo, indice);
  }

  function renderIndicadores(tema, mazo, indiceActivo) {
    dom.indicadores.innerHTML = "";
    mazo.forEach((pregunta, idx) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "indicador-btn";
      if (idx === indiceActivo) dot.classList.add("is-current");
      if (state.dominadas.has(pregunta.id)) dot.classList.add("is-mastered");
      dot.setAttribute("aria-label", `Ir a la tarjeta ${idx + 1}`);
      dot.textContent = String(idx + 1);
      dot.addEventListener("click", () => {
        state.indiceTarjeta.set(tema.id, idx);
        renderPractica(tema, true);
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

    const tema = obtenerTemaActivo();
    if (!esApunte && tema) {
      renderPractica(tema, false);
    }
  }

  function seleccionarTema(temaId, hacerScroll = false) {
    const tema = state.temas.find((t) => t.id === temaId);
    if (!tema) return;

    state.temaActivoId = tema.id;
    dom.temaEtiqueta.textContent = tema.etiqueta || "Módulo";
    dom.temaTitulo.textContent = tema.titulo;
    dom.temaSubtitulo.textContent = tema.subtitulo;

    renderNavegacion();
    renderTarjetasTemas();
    renderApunte(tema);
    renderPractica(tema, false);

    if (hacerScroll) {
      const panel = document.getElementById("estudio-panel");
      if (panel) {
        panel.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }

  function cambiarTarjeta(delta) {
    const tema = obtenerTemaActivo();
    if (!tema) return;
    const mazo = state.mazos.get(tema.id) || [];
    if (mazo.length <= 1) return;

    const actual = state.indiceTarjeta.get(tema.id) || 0;
    const siguiente = (actual + delta + mazo.length) % mazo.length;
    state.indiceTarjeta.set(tema.id, siguiente);
    renderPractica(tema, true);
  }

  function alternarDominada() {
    const tema = obtenerTemaActivo();
    if (!tema) return;
    const mazo = state.mazos.get(tema.id) || [];
    const indice = state.indiceTarjeta.get(tema.id) || 0;
    const tarjeta = mazo[indice];
    if (!tarjeta) return;

    if (state.dominadas.has(tarjeta.id)) {
      state.dominadas.delete(tarjeta.id);
    } else {
      state.dominadas.add(tarjeta.id);
    }

    guardarProgreso();

    const dominadasCount = contarDominadasTema(tema);
    const total = mazo.length;
    dom.flashcardDominadas.textContent = `Dominadas: ${dominadasCount} / ${total}`;
    dom.progresoFill.style.width = `${Math.round((dominadasCount / total) * 100)}%`;

    const esDominada = state.dominadas.has(tarjeta.id);
    dom.btnDominada.textContent = esDominada ? "✓ Sabida (quitar)" : "Marcar como sabida";
    dom.btnDominada.classList.toggle("is-marked", esDominada);

    renderIndicadores(tema, mazo, indice);
    renderTarjetasTemas();
  }

  function mezclarMazoActivo() {
    const tema = obtenerTemaActivo();
    if (!tema) return;
    const copia = [...(state.mazos.get(tema.id) || tema.preguntas)];
    for (let i = copia.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copia[i], copia[j]] = [copia[j], copia[i]];
    }
    state.mazos.set(tema.id, copia);
    state.indiceTarjeta.set(tema.id, 0);
    renderPractica(tema, true);
  }

  function reiniciarTemaActivo() {
    const tema = obtenerTemaActivo();
    if (!tema) return;
    tema.preguntas.forEach((p) => state.dominadas.delete(p.id));
    guardarProgreso();
    state.mazos.set(tema.id, [...tema.preguntas]);
    state.indiceTarjeta.set(tema.id, 0);
    renderTarjetasTemas();
    renderPractica(tema, true);
  }

  function registrarEventos() {
    dom.tabApunte.addEventListener("click", () => cambiarModo("apunte"));
    dom.tabPractica.addEventListener("click", () => cambiarModo("practica"));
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
    dom.btnReiniciar.addEventListener("click", reiniciarTemaActivo);

    if (dom.cerrarAviso) {
      dom.cerrarAviso.addEventListener("click", () => {
        dom.avisoLocal.hidden = true;
      });
    }

    document.addEventListener("keydown", (event) => {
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
    cargarProgresoGuardado();
    registrarEventos();

    try {
      const { data, desdeRespaldo } = await cargarDatos();
      if (!data || !Array.isArray(data.temas) || data.temas.length === 0) {
        throw new Error("El archivo datos.json no contiene temas válidos.");
      }

      if (desdeRespaldo && dom.avisoLocal) {
        dom.avisoLocal.hidden = false;
      }

      state.temas = data.temas;
      state.temas.forEach((tema) => {
        state.mazos.set(tema.id, [...tema.preguntas]);
        state.indiceTarjeta.set(tema.id, 0);
      });

      dom.estadoCarga.hidden = true;
      dom.workspace.hidden = false;

      seleccionarTema(state.temas[0].id, false);
      cambiarModo("apunte");
    } catch (error) {
      dom.estadoCarga.classList.add("es-error");
      dom.estadoCarga.textContent = `Error al cargar el contenido: ${error.message}`;
    }
  }

  iniciar();
})();
