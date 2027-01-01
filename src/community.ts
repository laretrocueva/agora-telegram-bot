import { LIBRARY_CONFIG } from "./catalog";
import {
  TelegramClient,
  escapeHtml,
  type InlineKeyboardMarkup,
  type TelegramMessage,
  type TelegramUser,
} from "./telegram";

export interface LiteraryTrivia {
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
}

const KV_TRIVIA_HISTORY_KEY = "used_trivia_hashes";
const KV_EFEMERIDE_PREFIX = "daily_efemeride_";

const TRIVIA_TOPICS = [
  "clásicos de la literatura española (Cervantes, Lorca, Quevedo, Galdós, Bécquer)",
  "literatura latinoamericana (Borges, García Márquez, Cortázar, Isabel Allende, Rulfo)",
  "grandes novelas universales del siglo XIX y XX",
  "poesía universal y autores célebres",
  "ciencia ficción, fantasía y terror clásico (Verne, Mary Shelley, Tolkien, Bradbury)",
  "premios Nobel de Literatura y curiosidades sobre libros famosos",
];

const FALLBACK_TRIVIAS: LiteraryTrivia[] = [
  {
    question: "¿En qué año se publicó la primera parte de «Don Quijote de la Mancha»?",
    options: ["1605", "1615", "1598", "1621"],
    correctIndex: 0,
    explanation: "Miguel de Cervantes publicó la primera parte en 1605 y la segunda diez años después, en 1615.",
  },
  {
    question: "¿Cómo se llama el pueblo ficticio donde transcurre «Cien años de soledad»?",
    options: ["Comala", "Macondo", "Vetusta", "Santa María"],
    correctIndex: 1,
    explanation: "Macondo es el mítico pueblo fundado por la familia Buendía en la obra maestra de Gabriel García Márquez.",
  },
  {
    question: "¿Quién escribió la novela «La sombra del viento»?",
    options: ["Arturo Pérez-Reverte", "Carlos Ruiz Zafón", "Javier Marías", "Eduardo Mendoza"],
    correctIndex: 1,
    explanation: "Carlos Ruiz Zafón publicó «La sombra del viento» en 2001, iniciando la tetralogía del Cementerio de los Libros Olvidados.",
  },
  {
    question: "¿Qué autora creó al famoso monstruo de «Frankenstein»?",
    options: ["Jane Austen", "Emily Brontë", "Mary Shelley", "Virginia Woolf"],
    correctIndex: 2,
    explanation: "Mary Shelley comenzó a escribir «Frankenstein» con solo 18 años durante el verano de 1816.",
  },
  {
    question: "¿Qué novela de Ray Bradbury imagina un futuro donde los bomberos queman libros?",
    options: ["1984", "Un mundo feliz", "Fahrenheit 451", "Crónicas marcianas"],
    correctIndex: 2,
    explanation: "«Fahrenheit 451» (1953) toma su título de la temperatura aproximada a la que arde el papel.",
  },
];

function secureRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % maxExclusive;
}

function extractAiText(result: unknown): string {
  if (typeof result === "string") return result;
  if (result && typeof result === "object" && "response" in result) {
    const val = (result as { response?: unknown }).response;
    if (typeof val === "string") return val;
  }
  return "";
}

function normalizeHash(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 80);
}

// 1. Bienvenida automática a nuevos miembros en grupos
export async function handleNewChatMembers(
  telegram: TelegramClient,
  message: TelegramMessage,
): Promise<void> {
  const newMembers = (message.new_chat_members ?? []).filter((u) => !u.is_bot);
  if (newMembers.length === 0) return;

  const names = newMembers
    .map((u: TelegramUser) =>
      u.username
        ? `<b>${escapeHtml(u.first_name)}</b> (@${escapeHtml(u.username)})`
        : `<b>${escapeHtml(u.first_name)}</b>`,
    )
    .join(", ");

  const groupTitle = message.chat.title
    ? escapeHtml(message.chat.title)
    : "Ágora de Letras | Estantería";

  const plural = newMembers.length > 1;
  const text = [
    `👋 ${plural ? "¡Bienvenidos" : "¡Bienvenido/a"}, ${names}!`,
    "",
    `Nos alegra mucho tenerte en <b>${groupTitle}</b>, nuestra comunidad de lectores.`,
    "",
    "🏛️ También tienes las puertas abiertas de nuestra Biblioteca sagrada: <b>Ágora de Letras | Estantería</b> (usa /agora o el botón de abajo para entrar).",
    "",
    "Aquí puedes descubrir novelas, cuentos ilustrados y audiolibros, buscar clásicos gratis en EPUB (/buscar), jugar al /trivia literario o consultar /noticias y /tiempo.",
  ].join("\n");

  const keyboard: InlineKeyboardMarkup = {
    inline_keyboard: [
      [
        {
          text: LIBRARY_CONFIG.agoraGroup.buttonLabel,
          url: LIBRARY_CONFIG.agoraGroup.url,
        },
      ],
      [
        { text: "📚 Ver catálogo de libros", callback_data: "menu:all" },
        { text: "✨ Biblioteca Web", url: LIBRARY_CONFIG.portalUrl },
      ],
      [
        { text: "🔎 Buscar libros", callback_data: "menu:search" },
        { text: "✖️ Cerrar", callback_data: "menu:close" },
      ],
    ],
  };

  await telegram.sendMessage(message.chat.id, text, keyboard);
}

// 2. Quiz literario interactivo (/trivia)
function parseTriviaJson(raw: string): LiteraryTrivia | null {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as {
      question?: unknown;
      options?: unknown;
      correctIndex?: unknown;
      explanation?: unknown;
    };
    const question = typeof parsed.question === "string" ? parsed.question.trim() : "";
    const explanation = typeof parsed.explanation === "string" ? parsed.explanation.trim() : "";
    const correctIndex = typeof parsed.correctIndex === "number" ? parsed.correctIndex : -1;
    const options = Array.isArray(parsed.options)
      ? parsed.options.map((o) => String(o).trim()).filter(Boolean)
      : [];

    if (
      question.length < 15 ||
      question.length > 290 ||
      options.length !== 4 ||
      !Number.isInteger(correctIndex) ||
      correctIndex < 0 ||
      correctIndex > 3
    ) {
      return null;
    }

    return {
      question,
      options: [options[0], options[1], options[2], options[3]],
      correctIndex,
      explanation: explanation || "Respuesta verificada del reto literario.",
    };
  } catch {
    return null;
  }
}

export async function generateLiteraryTrivia(env: Env): Promise<LiteraryTrivia> {
  let usedHashes: string[] = [];
  const rawHistory = await env.BOT_STATE.get(KV_TRIVIA_HISTORY_KEY);
  if (rawHistory) {
    try {
      const parsed = JSON.parse(rawHistory);
      if (Array.isArray(parsed)) usedHashes = parsed.map(String);
    } catch {
      usedHashes = [];
    }
  }
  const hashSet = new Set(usedHashes);

  for (let attempt = 0; attempt < 2; attempt++) {
    const topic = TRIVIA_TOPICS[secureRandomInt(TRIVIA_TOPICS.length)];
    const prompt = [
      `Crea UNA pregunta de trivia literaria interesante, clara y 100% verídica en español sobre: ${topic}.`,
      "Debe tener exactamente 4 opciones breves (1 correcta y 3 plausibles pero incorrectas) y una explicación corta (máximo 160 caracteres).",
      'Responde ÚNICAMENTE con JSON válido sin markdown ni texto extra: {"question":"...","options":["A","B","C","D"],"correctIndex":0,"explanation":"..."}',
    ].join("\n");

    try {
      const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct-fast", {
        messages: [
          {
            role: "system",
            content:
              "Eres un experto en literatura universal y española que diseña preguntas tipo test exactas y verificables en JSON válido.",
          },
          { role: "user", content: prompt },
        ],
        temperature: 0.85,
        max_tokens: 260,
      });

      const trivia = parseTriviaJson(extractAiText(response));
      if (!trivia) continue;

      const hash = normalizeHash(trivia.question);
      if (hashSet.has(hash)) continue;

      usedHashes.push(hash);
      await env.BOT_STATE.put(
        KV_TRIVIA_HISTORY_KEY,
        JSON.stringify(usedHashes.slice(-500)),
      );
      return trivia;
    } catch (error) {
      console.error(
        JSON.stringify({
          message: "trivia_ai_generation_failed",
          attempt,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  return FALLBACK_TRIVIAS[secureRandomInt(FALLBACK_TRIVIAS.length)];
}

// 3. Efeméride literaria del día (/efemeride)
function getSpainDateParts(now: Date): { key: string; label: string } {
  const keyParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => keyParts.find((p) => p.type === type)?.value ?? "";
  const key = `${get("year")}-${get("month")}-${get("day")}`;

  const label = new Intl.DateTimeFormat("es-ES", {
    timeZone: "Europe/Madrid",
    day: "numeric",
    month: "long",
  }).format(now);

  return { key, label };
}

export async function getDailyLiteraryEphemeris(env: Env): Promise<string> {
  const { key, label } = getSpainDateParts(new Date());
  const kvKey = `${KV_EFEMERIDE_PREFIX}${key}`;

  const cached = await env.BOT_STATE.get(kvKey);
  if (cached) {
    return cached;
  }

  const prompt = [
    `Escribe la efeméride literaria de un día como hoy, ${label}, en español.`,
    "Menciona 2 o 3 hechos literarios reales e interesantes ocurridos un " + label + " (nacimiento o fallecimiento de escritores célebres, publicación de obras importantes o hitos culturales).",
    "Usa viñetas limpias con el año en negrita visual sin HTML ni markdown (por ejemplo: • 1818 — Mary Shelley publica...). Máximo 140 palabras en total.",
  ].join("\n");

  try {
    const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct-fast", {
      messages: [
        {
          role: "system",
          content:
            "Eres un historiador literario riguroso en español. Solo incluyes efemérides reales y conocidas sin inventar fechas.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.4,
      max_tokens: 280,
    });

    const body = extractAiText(response).trim();
    if (body.length >= 30) {
      const formatted = [
        `🗓️ <b>Un día como hoy en la literatura (${escapeHtml(label)})</b>`,
        "",
        escapeHtml(body),
      ].join("\n");

      await env.BOT_STATE.put(kvKey, formatted, { expirationTtl: 60 * 60 * 36 });
      return formatted;
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "efemeride_ai_generation_failed",
        dateKey: key,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }

  return `🗓️ <b>Un día como hoy en la literatura (${escapeHtml(label)})</b>\n\nCada jornada en la historia de los libros nos recuerda que una gran historia nunca pasa de moda. Prueba /cita o /trivia para seguir celebrando la lectura.`;
}

function formatUserLabel(user: TelegramUser | undefined): string {
  if (!user) return "Usuario desconocido";
  const name = escapeHtml(user.first_name);
  return user.username
    ? `<b>${name}</b> (@${escapeHtml(user.username)})`
    : `<b>${name}</b> (ID: <code>${user.id}</code>)`;
}

function buildSupergroupMessageLink(chatId: number, messageId: number): string | null {
  const idStr = String(chatId);
  if (idStr.startsWith("-100")) {
    return `https://t.me/c/${idStr.slice(4)}/${messageId}`;
  }
  return null;
}

// 4. Reporte de spam / mala conducta a administradores en privado (!reportar / /reportar)
export async function handleGroupReport(
  telegram: TelegramClient,
  message: TelegramMessage,
  reason: string,
): Promise<void> {
  const chatId = message.chat.id;
  const groupTitle = message.chat.title ? escapeHtml(message.chat.title) : "Grupo";
  const targetMsg = message.reply_to_message;

  const admins = await telegram.getChatAdministrators(chatId);
  if (admins.length === 0) {
    await telegram.sendMessage(
      chatId,
      "⚠️ No pude obtener la lista de administradores de este grupo.",
    );
    return;
  }

  const lines: string[] = [
    `🚨 <b>Nuevo reporte en «${groupTitle}»</b>`,
    "",
    `👤 <b>Reportado por:</b> ${formatUserLabel(message.from)}`,
  ];

  if (targetMsg) {
    lines.push(`⚠️ <b>Usuario reportado:</b> ${formatUserLabel(targetMsg.from)}`);
    const snippet = (targetMsg.text ?? targetMsg.caption ?? "").trim();
    if (snippet) {
      lines.push(`💬 <b>Mensaje:</b> <i>${escapeHtml(snippet.slice(0, 300))}</i>`);
    } else {
      lines.push("💬 <b>Mensaje:</b> <i>(archivo multimedia o sin texto)</i>");
    }
  }

  lines.push(
    `📝 <b>Motivo:</b> ${reason ? escapeHtml(reason.slice(0, 250)) : "Sin motivo especificado"}`,
  );

  const linkMessageId = targetMsg?.message_id ?? message.message_id;
  const jumpUrl = buildSupergroupMessageLink(chatId, linkMessageId);
  const adminKeyboard: InlineKeyboardMarkup | undefined = jumpUrl
    ? {
        inline_keyboard: [[{ text: "📍 Ir al mensaje", url: jumpUrl }]],
      }
    : undefined;

  const alertText = lines.join("\n");
  let deliveredCount = 0;

  for (const admin of admins) {
    const ok = await telegram.sendMessage(admin.id, alertText, adminKeyboard);
    if (ok) deliveredCount++;
  }

  if (deliveredCount > 0) {
    await telegram.sendMessage(
      chatId,
      "✅ <b>Reporte recibido.</b> Se ha enviado un aviso en privado a los administradores para que lo revisen.",
      {
        inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]],
      },
    );
  } else {
    await telegram.sendMessage(
      chatId,
      "⚠️ No pude entregar el aviso por privado porque ningún administrador ha iniciado aún un chat privado con este bot (/start).",
      {
        inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]],
      },
    );
  }
}
