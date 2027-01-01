<div align="center">
  <img src="assets/agora-bot-avatar.png" alt="Ágora de Letras Bot" width="140" />

  <h1>🏛️ Ágora Telegram Bot</h1>

  <p>
    <strong>Bot literario, catálogo interactivo y moderador inteligente de grupos en Telegram</strong><br />
    Serverless 24/7 sobre Cloudflare Workers, Workers AI y Cloudflare KV.
  </p>

  <p>
    <img src="https://img.shields.io/badge/Cloudflare%20Workers-F38020?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Cloudflare Workers" />
    <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Telegram%20Bot%20API-26A5E4?style=for-the-badge&logo=telegram&logoColor=white" alt="Telegram Bot API" />
    <img src="https://img.shields.io/badge/Workers%20AI-Llama%203.1-blueviolet?style=for-the-badge" alt="Workers AI" />
    <img src="https://img.shields.io/badge/License-MIT-green?style=for-the-badge" alt="MIT License" />
  </p>
</div>

---

## ✨ Qué ofrece

**Ágora Telegram Bot** convierte cualquier chat o grupo literario de Telegram en una comunidad viva, ordenada y automatizada sin necesidad de mantener un servidor encendido:

- **📚 Catálogo en vivo y búsqueda unificada:** sincroniza automáticamente tus libros publicados en Cloudflare Pages y permite buscar en segundos tanto en tu biblioteca como en miles de **clásicos gratuitos en español** (descarga directa en EPUB y lectura online vía Project Gutenberg).
- **⏰ Rutinas automáticas (horario `Europe/Madrid`):** citas literarias infinitas por la mañana, parte del tiempo en España, resumen diario de noticias, avisos de nuevos libros, libro recomendado del mes cada día 1 y despedida cálida a medianoche.
- **🤖 Ocio impulsado por Cloudflare Workers AI:** quiz literario interactivo (`/trivia`), acertijos con emojis y ranking (`/adivina`, `/ranking`), cuentos completos originales (`/cuento`), sinopsis sin spoilers (`/sinopsis`), recomendaciones personalizadas (`/recomiendame`), debates (`/debate`) y rimas literarias automáticas con frecuencia regulable.
- **🛡️ Moderación y seguridad avanzada para grupos:** Captcha de entrada con cuenta atrás en vivo de 25 s (expulsión en intentos 1 y 2, baneo permanente al 3.er fallo), anti-enlaces, anti-flood, lista negra de palabras, limpieza instantánea de mensajes de servicio, reportes privados a administradores (`!reportar`) y autolimpieza de comandos cada 5 minutos.

---

## 🏗️ Arquitectura

```mermaid
flowchart LR
    TG["Telegram Bot API\n(Webhook + Inline Buttons)"] <--> W["Cloudflare Worker\n(src/index.ts)"]
    CRON["Cron Trigger\n*/5 * * * *"] --> W
    W --> KV["Cloudflare KV\n(Estado, filtros, ranking, caché)"]
    W --> AI["Cloudflare Workers AI\n(Llama 3.1 8B Fast)"]
    W --> PAGES["Cloudflare Pages\n(/api/books)"]
    W --> EXT["APIs Públicas\n(Project Gutenberg · Open-Meteo · RSS · Apple Books)"]
```

---

## 📋 Comandos disponibles

### 📚 Biblioteca y Búsqueda
| Comando | Descripción |
| :--- | :--- |
| `/start` | Abre el menú principal interactivo con botones |
| `/libros` | Lista completa de obras sincronizadas desde Cloudflare Pages |
| `/categorias` | Explora los libros agrupados por categoría |
| `/audiolibros` | Filtra las obras que cuentan con audiolibro integrado |
| `/buscar <texto>` | Búsqueda unificada en tu catálogo y clásicos gratis en EPUB *(en privado basta escribir el texto)* |
| `/clasicos` | Accesos rápidos a clásicos gratuitos de dominio público en español |
| `/novedades` | Última novedad editorial en venta en España |
| `/librodelmes` | Lectura recomendada del mes *(se publica automáticamente cada día 1)* |

### 🎭 Ocio, Cultura e IA
| Comando | Descripción |
| :--- | :--- |
| `/trivia` | Quiz literario nativo de Telegram con 4 opciones y explicación |
| `/adivina` · `/ranking` | Acertijo de libros con emojis y clasificación de lectores (`+10 pts`) |
| `/recomiendame <tema>` | Recomendaciones personalizadas de libros en español |
| `/sinopsis <libro>` | Ficha rápida y sin spoilers de cualquier libro |
| `/pregunta <duda>` | Asistente cultural y general en el chat |
| `/debate` | Pregunta abierta para animar el debate literario en el grupo |
| `/cuento <tema>` · `/microcuento` | Genera un cuento completo original (3–4 párrafos) |
| `/efemeride` | Hitos literarios de un día como hoy |
| `/cita` · `/noches` | Cita literaria célebre infinita y despedida nocturna |

### 🌤️ Día a día y Comunidad
| Comando | Descripción |
| :--- | :--- |
| `/tiempo [ciudad]` | Parte completo del tiempo en España o previsión a 3 días de cualquier localidad |
| `/noticias [sección]` | Resumen diario con IA y titulares de España, Mundo y Literatura |
| `/agora` | Enlace e invitación al grupo de lectura |
| `/faq` · `/contacto` | Preguntas frecuentes, redes sociales y enlaces |
| `!comandos` · `/comandos` | Guía completa de comandos disponibles |
| `!reportar` · `/reportar` | Avisa en privado a todos los administradores respondiendo a un mensaje |

### 🛡️ Moderación y Administración *(solo admins en grupos)*
| Comando | Descripción |
| :--- | :--- |
| `/filtros` | Panel interactivo: Captcha Ágora (25 s), Anti-enlaces, Anti-flood y frecuencia de rimas |
| `/estado` | Diagnóstico completo del bot, anuncios diarios, filtros y libros cargados |
| `/anuncios` · `/silenciar` | Activa o pausa las publicaciones automáticas diarias en el grupo |
| `/prohibir` · `/permitir` · `/palabras` | Gestiona la lista negra de palabras bloqueadas |
| `/reglas` · `/setreglas <texto>` | Muestra o actualiza las normas del grupo |
| `/cerrar_chat` · `/abrir_chat` | Bloquea o reabre el chat completo del grupo al instante |
| `/warn` · `/mute` · `/unmute` · `/ban` | Acciones rápidas de moderación respondiendo al mensaje |
| `/rima_add` · `/rima_del` · `/rimas` | Configura disparadores de respuestas literarias personalizadas |

---

## ⏰ Rutina automática (horario `Europe/Madrid`)

| Hora España | Acción automática |
| :--- | :--- |
| **Cada 5 min** | Limpieza automática de respuestas del bot a comandos en grupos |
| **07:00** | Buenos días con cita literaria infinita + parte del tiempo en España + pre-carga de noticias y efeméride |
| **11:00** | Detección de nuevos libros en Cloudflare Pages + novedad editorial diaria |
| **Día 1 · 11:00** | Publicación del **Libro recomendado del mes** |
| **00:00** | Despedida cálida de buenas noches con fragmento literario o microtexto IA |

---

## 📁 Estructura del proyecto

```text
├── assets/
│   └── agora-bot-avatar.png     # Avatar optimizado 1024x1024 para Telegram
├── scripts/
│   └── set-webhook.mjs          # Registro de webhook y menú de comandos
├── src/
│   ├── index.ts                 # Router principal de webhook, callbacks y cron
│   ├── catalog.example.ts       # Plantilla de configuración (copiar a src/catalog.ts)
│   ├── telegram.ts              # Cliente ligero para Telegram Bot API (zero-deps)
│   ├── search.ts                # Buscador unificado (Cloudflare Pages + Project Gutenberg)
│   ├── announcements.ts         # Anuncios diarios de libros y novedades editoriales
│   ├── quotes.ts                # Citas infinitas (07:00) y buenas noches (00:00)
│   ├── monthly.ts               # Libro recomendado del mes (día 1)
│   ├── weather.ts               # Tiempo en España y por ciudad (Open-Meteo)
│   ├── news.ts                  # Resumen de noticias con IA y RSS en tiempo real
│   ├── community.ts             # /trivia, /efemeride y !reportar
│   ├── fun.ts                   # /recomiendame, /adivina, /ranking, /cuento, /sinopsis, /pregunta, /debate
│   ├── moderation.ts            # Captcha 25s, anti-enlaces, anti-flood, /warn, /mute, /ban, /reglas
│   ├── rhymes.ts                # Rimas literarias automáticas con frecuencia ajustable
│   └── cleanup.ts               # Autolimpieza cada 5 minutos en grupos
├── wrangler.example.jsonc       # Plantilla de Cloudflare Workers (copiar a wrangler.jsonc)
└── .dev.vars.example            # Plantilla de variables locales (copiar a .dev.vars)
```

---

## 🚀 Instalación y despliegue

### 1. Clonar e instalar dependencias
```bash
git clone https://github.com/laretrocueva/agora-telegram-bot.git
cd agora-telegram-bot
npm install
```

### 2. Preparar configuración local *(excluida de Git por seguridad)*
```bash
cp wrangler.example.jsonc wrangler.jsonc
cp src/catalog.example.ts src/catalog.ts
cp .dev.vars.example .dev.vars
```
- Crea tu namespace KV y pega su `id` en `wrangler.jsonc`:
  ```bash
  npx wrangler login
  npx wrangler kv namespace create BOT_STATE
  ```
- Personaliza tus enlaces y textos en `src/catalog.ts`.

### 3. Configurar secretos y desplegar
```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
npm run deploy
```

### 4. Conectar Telegram con tu Worker
```bash
node scripts/set-webhook.mjs https://tu-worker.workers.dev
```

---

## 🔒 Seguridad
- Verificación del webhook mediante `X-Telegram-Bot-Api-Secret-Token` con comparación en tiempo constante (`crypto.subtle.timingSafeEqual`).
- Los archivos sensibles (`.dev.vars`, `wrangler.jsonc` y `src/catalog.ts`) están excluidos en `.gitignore`.
- Todos los comandos de administración y botones de configuración verifican permisos en tiempo real con `getChatMember`.

---

## 📄 Licencia
Distribuido bajo licencia **MIT**. Consulta el archivo [LICENSE](LICENSE) para más detalles.
