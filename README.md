# Horizonte Náutico

Guía interactiva de estudio y práctica para las habilitaciones náutico-deportivas de **Timonel de Yate** y **Patrón de Yate** (Prefectura Naval Argentina — REGINAVE 2025/2026 y Ordenanza Marítima 1/18).

## Qué incluye
- **5 áreas oficiales y 31 temas** en **Modo Apunte** (teoría clara, diagramas SVG, tablas, fórmulas y reglas mnemotécnicas) y **Modo Práctica** (**439 preguntas** entre multiple choice, verdadero/falso y etiquetado visual).
- **Simulacro de examen** (20, 30, 40 o 50 preguntas balanceadas por área, con temporizador opcional, nota final y revisión de errores y aciertos con explicación).
- **Repaso de falladas y repaso espaciado**, buscador global (`Ctrl+K` o `/`) y exportación de apuntes en PDF.
- **Asistente meteorológico** y **Planificador náutico** para práctica de derrotas.
- **Inicio de sesión con Google** (sincronización en la nube vía Supabase) y **Modo invitado** (sin guardar progreso).

## Estructura del proyecto
- `index.html`, `styles.css`, `app.js` — Aplicación web estática (HTML/CSS/JS puro, sin dependencias de build).
- `datos.json` — Banco completo de apuntes y flashcards.
- `auth.js`, `supabase-config.js`, `supabase/` — Autenticación con Google, esquema SQL, planificador y hardening RLS.
- `exportador-apuntes.js` — Generador dinámico de apuntes en PDF.
- `meteo-asistente.js`, `planificador/` — Asistente meteorológico y planificador de derrotas.
- `privacidad.html` — Política de privacidad y descargo de responsabilidad náutica.

## Configuración y despliegue
Seguí la guía paso a paso en [`supabase/SETUP.md`](supabase/SETUP.md). Para pruebas locales, serví la carpeta desde un servidor HTTP local (por ejemplo `http://localhost:8000`) ya que el inicio de sesión con Google y la carga de `datos.json` requieren HTTP/HTTPS.

> **Aviso:** Material estrictamente educativo. No reemplaza cartas oficiales del SHN, partes meteorológicos oficiales ni la normativa vigente de la Prefectura Naval Argentina.
