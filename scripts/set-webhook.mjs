/**
 * Registra el webhook de Telegram apuntando a tu Cloudflare Worker
 * y configura los comandos visibles en el menú del bot.
 *
 * Lee TELEGRAM_BOT_TOKEN y TELEGRAM_WEBHOOK_SECRET desde variables de entorno
 * o automáticamente desde `.dev.vars` en la raíz del proyecto.
 *
 * Uso:
 *   node scripts/set-webhook.mjs https://telegram-catalog-bot.<tu-subdominio>.workers.dev
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

function loadDevVars() {
  const devVarsPath = resolve(import.meta.dirname, "..", ".dev.vars");
  if (!existsSync(devVarsPath)) return {};
  const vars = {};
  for (const line of readFileSync(devVarsPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    vars[key] = value;
  }
  return vars;
}

const fileVars = loadDevVars();
const botToken = process.env.TELEGRAM_BOT_TOKEN || fileVars.TELEGRAM_BOT_TOKEN;
const webhookSecret =
  process.env.TELEGRAM_WEBHOOK_SECRET || fileVars.TELEGRAM_WEBHOOK_SECRET;
const workerUrl = (process.argv[2] || process.env.WORKER_URL || "").replace(
  /\/+$/,
  "",
);

if (!botToken || !workerUrl) {
  console.error(
    "Faltan datos: asegúrate de tener TELEGRAM_BOT_TOKEN (en .dev.vars o env) y pasar la URL del Worker como argumento.",
  );
  process.exit(1);
}

const apiBase = `https://api.telegram.org/bot${botToken}`;

const meRes = await fetch(`${apiBase}/getMe`);
const meData = await meRes.json();
console.log(
  "getMe:",
  meData.ok
    ? { ok: true, username: `@${meData.result.username}`, name: meData.result.first_name }
    : meData,
);

const webhookPayload = {
  url: `${workerUrl}/webhook`,
  allowed_updates: ["message", "callback_query", "my_chat_member"],
  ...(webhookSecret ? { secret_token: webhookSecret } : {}),
};

const webhookRes = await fetch(`${apiBase}/setWebhook`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(webhookPayload),
});
console.log("setWebhook:", await webhookRes.json());

const commandsRes = await fetch(`${apiBase}/setMyCommands`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    commands: [
      { command: "start", description: "Abrir menú de la Biblioteca" },
      { command: "libros", description: "Ver todos los libros" },
      { command: "buscar", description: "Buscar en mis libros y clásicos gratis" },
      { command: "clasicos", description: "Clásicos gratuitos en EPUB" },
      { command: "categorias", description: "Explorar libros por categoría" },
      { command: "audiolibros", description: "Ver libros con audiolibro" },
      { command: "novedades", description: "Ver última novedad editorial en venta" },
      { command: "librodelmes", description: "Ver el libro recomendado del mes" },
      { command: "cita", description: "Recibir una cita literaria célebre" },
      { command: "noches", description: "Despedida literaria de buenas noches" },
      { command: "tiempo", description: "El tiempo en España (o /tiempo ciudad)" },
      { command: "noticias", description: "Resumen diario: España, Mundo y Literatura" },
      { command: "trivia", description: "Jugar un quiz literario interactivo" },
      { command: "adivina", description: "Adivina el libro por emojis (+10 pts)" },
      { command: "ranking", description: "Ver ranking de lectores" },
      { command: "recomiendame", description: "Recomendación personalizada con IA" },
      { command: "sinopsis", description: "Sinopsis sin spoilers de un libro" },
      { command: "pregunta", description: "Preguntar cualquier duda a la IA" },
      { command: "debate", description: "Lanzar un debate literario" },
      { command: "microcuento", description: "Generar un cuento completo" },
      { command: "efemeride", description: "Un día como hoy en la literatura" },
      { command: "agora", description: "Unirse al grupo Ágora en Telegram" },
      { command: "anuncios", description: "Activar anuncios diarios en este grupo" },
      { command: "faq", description: "Preguntas frecuentes" },
      { command: "contacto", description: "Redes y contacto" },
      { command: "reportar", description: "Reportar spam o conducta a admins" },
      { command: "filtros", description: "Configurar Captcha Ágora y filtros (admins)" },
      { command: "estado", description: "Ver estado del bot y filtros (admins)" },
      { command: "comandos", description: "Ver todos los comandos disponibles" },
    ],
  }),
});
console.log("setMyCommands:", await commandsRes.json());
