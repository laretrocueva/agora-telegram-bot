# Ágora Telegram Bot (Cloudflare Workers)

Bot literario y de moderación de grupos para Telegram corriendo 24/7 en **Cloudflare Workers** + **Cloudflare KV** + **Cloudflare Workers AI**.

## Funciones principales
- **Catálogo en vivo** sincronizado con Cloudflare Pages (`/libros`, `/categorias`, `/audiolibros`, `/buscar`).
- **Clásicos gratuitos en español** en EPUB y lectura web (Project Gutenberg OPDS, `/clasicos`, `/buscar`).
- **Rutinas automáticas (horario `Europe/Madrid`):**
  - `07:00`: Buenos días con cita literaria infinita (Workers AI) + parte del tiempo en España (`/tiempo`).
  - `11:00`: Aviso de nuevos libros publicados y novedad editorial diaria (`/novedades`).
  - `Día 1 de cada mes (11:00)`: Libro recomendado del mes (`/librodelmes`).
  - `00:00`: Despedida cálida de buenas noches (`/noches`).
  - `Cada 5 min`: Autolimpieza de respuestas a comandos en grupos.
- **Ocio y IA:** `/trivia`, `/adivina` + `/ranking`, `/recomiendame`, `/sinopsis`, `/pregunta`, `/debate`, `/cuento` (`/microcuento`), `/efemeride`, `/noticias`, rimas literarias automáticas con frecuencia ajustable (`/filtros`, `/rima_add`).
- **Seguridad y moderación (admins):** Captcha de 25s con cuenta atrás y baneo permanente al 3.er fallo, anti-enlaces, anti-flood, lista negra de palabras (`/prohibir`), limpieza instantánea de avisos de entrada/salida, `/reglas`, `/setreglas`, `/cerrar_chat`, `/abrir_chat`, `/warn`, `/mute`, `/unmute`, `/ban`, `!reportar` y `/estado`.

## Configuración y despliegue

1. Instala dependencias:
   ```bash
   npm install
   ```
2. Copia los archivos de ejemplo y rellena tus datos:
   - `wrangler.example.jsonc` → `wrangler.jsonc` (crea tu KV con `npx wrangler kv namespace create BOT_STATE` y pega el ID).
   - `src/catalog.example.ts` → `src/catalog.ts` (tus enlaces de biblioteca, grupo y redes).
   - `.dev.vars.example` → `.dev.vars` (solo para pruebas locales; nunca se sube a git).
3. Configura los secretos en Cloudflare:
   ```bash
   npx wrangler login
   npx wrangler secret put TELEGRAM_BOT_TOKEN
   npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
   ```
4. Despliega el Worker:
   ```bash
   npm run deploy
   ```
5. Registra el webhook y comandos en Telegram:
   ```bash
   node scripts/set-webhook.mjs https://tu-worker.workers.dev
   ```
