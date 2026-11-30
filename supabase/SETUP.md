# Guía paso a paso: Configurar Supabase + Inicio de sesión con Google

Seguí estos pasos para conectar **Horizonte Náutico** con cuentas de Google, perfil editable (**Timonel / Patrón**) y sincronización de progreso en la nube.

---

## Paso 1: Crear el proyecto en Supabase

1. Ingresá a [supabase.com](https://supabase.com/) y creá una cuenta (o iniciá sesión).
2. Hacé clic en **New project**.
3. Elegí un nombre (ej. `horizonte-nautico`), una contraseña segura para la base de datos y la región más cercana (ej. **South America (São Paulo)**).
4. Esperá ~1 minuto hasta que el proyecto termine de crearse.

---

## Paso 2: Crear las tablas y reglas de seguridad (SQL)

1. En el menú izquierdo de Supabase, abrí **SQL Editor**.
2. Hacé clic en **New query**.
3. Copiá todo el contenido del archivo `supabase/schema.sql` de este proyecto y pegalo en el editor.
4. Hacé clic en **Run** (o `Ctrl + Enter`).
5. Verificá en **Table Editor** que aparezcan las tablas `profiles` y `card_progress`.

---

## Paso 3: Crear las credenciales de Google OAuth

1. Abrí [Google Cloud Console](https://console.cloud.google.com/).
2. Creá un proyecto nuevo (ej. `Horizonte Nautico`) o seleccioná uno existente.
3. En el menú lateral andá a **APIs y servicios → Pantalla de consentimiento de OAuth** (o **Google Auth Platform → Branding / Audience**):
   - Tipo de usuario: **Externo**.
   - Nombre de la app: `Horizonte Náutico`.
   - Email de asistencia y contacto: tu email.
   - Guardá los cambios.
4. Andá a **Credenciales** (o **Clients**) → **Crear credenciales → ID de cliente de OAuth**:
   - Tipo de aplicación: **Aplicación web**.
   - Nombre: `Horizonte Nautico Web`.
   - **Orígenes de JavaScript autorizados**:
     - `http://localhost:8000` (para pruebas locales)
     - `https://lucasmascias.github.io` (si publicás en GitHub Pages, o tu dominio propio)
   - **URI de redireccionamiento autorizado** (clave):
     ```text
     https://TU-PROJECT-REF.supabase.co/auth/v1/callback
     ```
     *(Reemplazá `TU-PROJECT-REF` por el ID de tu proyecto de Supabase. Lo ves en Supabase → Authentication → Sign In / Providers → Google → Callback URL).*
5. Hacé clic en **Crear** y copiá el **Client ID** y el **Client Secret**.

---

## Paso 4: Activar solo Google en Supabase Auth

1. En Supabase, andá a **Authentication → Sign In / Providers**.
2. **Desactivá Email** (opcional, pero recomendado para garantizar también del lado del servidor que solo se entre con Google).
3. Abrí **Google**:
   - Activá **Enable Sign in with Google**.
   - Pegá el **Client ID** y el **Client Secret** que te dio Google Cloud.
   - Guardá (**Save**).

---

## Paso 5: Configurar las URLs de redirección en Supabase

1. En Supabase, andá a **Authentication → URL Configuration**.
2. **Site URL**: poné la URL principal de tu web (por ejemplo `http://localhost:8000` mientras desarrollás, y luego `https://lucasmascias.github.io/nautica/` cuando la publiques).
3. **Redirect URLs**: agregá todas las URLs donde vas a abrir la app:
   - `http://localhost:8000`
   - `http://localhost:8000/`
   - `http://localhost:8000/index.html`
   - `https://lucasmascias.github.io/nautica/`
4. Guardá los cambios.

---

## Paso 6: Pegar tus credenciales en el proyecto

1. En Supabase, andá a **Project Settings → API** (o **Data API / API Keys**).
2. Copiá:
   - **Project URL** (`https://xxxxxxxxxxxx.supabase.co`)
   - **anon / public key** (clave pública protegida por las políticas RLS)
3. Abrí el archivo `supabase-config.js` en la raíz del proyecto y reemplazá los placeholders:

```js
window.HORIZONTE_CONFIG = {
  supabaseUrl: "https://xxxxxxxxxxxx.supabase.co",
  supabaseAnonKey: "tu-clave-publica-anon-aqui"
};
```

---

## Paso 7: Probarlo en local

> **Importante:** el inicio de sesión con Google **no funciona** abriendo `index.html` con doble clic (`file://`). Tenés que abrirlo desde un servidor local (`http://localhost:8000`).

En una terminal dentro de la carpeta del proyecto, ejecutá cualquiera de estos comandos:

```powershell
# Con Python (si lo tenés instalado)
python -m http.server 8000

# O con Node.js
npx serve -l 8000 .
```

Después abrí `http://localhost:8000` en el navegador y probá entrar con Google.
