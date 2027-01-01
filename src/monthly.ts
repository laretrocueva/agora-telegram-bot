import { getRegisteredGroups } from "./announcements";
import { TelegramClient, escapeHtml, type InlineKeyboardMarkup } from "./telegram";

export interface MonthlyBookPick {
  monthKey: string;
  monthLabel: string;
  title: string;
  author: string;
  genre: string;
  synopsis: string;
  whyRead: string;
}

const KV_MONTHLY_HISTORY_KEY = "monthly_pick_history";
const KV_MONTHLY_PICK_PREFIX = "monthly_pick_";
const KV_LAST_MONTHLY_SENT_KEY = "last_monthly_pick_sent";

const GENRE_ROTATION = [
  "novela contemporánea amena y emotiva",
  "misterio o thriller adictivo y fácil de leer",
  "humor inteligente y ligero",
  "realismo mágico o fantasía accesible",
  "ficción histórica apasionante y fluida",
  "aventura o viajes",
  "novela corta inolvidable",
  "relatos breves o cuentos célebres",
];

const FALLBACK_PICKS: Array<Omit<MonthlyBookPick, "monthKey" | "monthLabel">> = [
  {
    title: "Sin noticias de Gurb",
    author: "Eduardo Mendoza",
    genre: "Humor",
    synopsis:
      "Un extraterrestre busca a su compañero desaparecido por la Barcelona preolímpica, adoptando distintas apariencias y comentando las costumbres humanas con una ironía desternillante.",
    whyRead:
      "Corto, divertidísimo y con capítulos en formato diario que se leen casi de una sentada.",
  },
  {
    title: "La sombra del viento",
    author: "Carlos Ruiz Zafón",
    genre: "Misterio y ficción histórica",
    synopsis:
      "En la Barcelona de 1945, un niño descubre un libro maldito en el Cementerio de los Libros Olvidados que cambiará su vida para siempre.",
    whyRead:
      "Adictivo desde la primera página, con una prosa cuidada pero muy fluida y llena de intriga.",
  },
  {
    title: "Como agua para chocolate",
    author: "Laura Esquivel",
    genre: "Realismo mágico",
    synopsis:
      "Tita expresa sus emociones más profundas a través de las recetas que cocina, contagiando sus sentimientos a todo aquel que prueba sus platos.",
    whyRead:
      "Ágil, entrañable y dividido en doce capítulos mensuales, ideal para disfrutar sin prisa.",
  },
  {
    title: "Relato de un náufrago",
    author: "Gabriel García Márquez",
    genre: "Aventura / Crónica real",
    synopsis:
      "La historia real de un marinero colombiano que sobrevivió diez días a la deriva en una balsa sin comida ni agua.",
    whyRead:
      "Muy breve, vibrante y escrito con un ritmo periodístico que atrapa desde el primer párrafo.",
  },
];

function secureRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % maxExclusive;
}

function getSpainMonthInfo(now: Date): {
  monthKey: string;
  day: string;
  hour: string;
  monthLabel: string;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const monthKey = `${get("year")}-${get("month")}`;
  const day = get("day");
  const hour = get("hour");

  const rawLabel = new Intl.DateTimeFormat("es-ES", {
    timeZone: "Europe/Madrid",
    month: "long",
    year: "numeric",
  }).format(now);
  const monthLabel = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);

  return { monthKey, day, hour, monthLabel };
}

function extractAiText(result: unknown): string {
  if (typeof result === "string") return result;
  if (result && typeof result === "object" && "response" in result) {
    const val = (result as { response?: unknown }).response;
    if (typeof val === "string") return val;
  }
  return "";
}

function parseMonthlyJson(
  raw: string,
  monthKey: string,
  monthLabel: string,
): MonthlyBookPick | null {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as {
      title?: unknown;
      author?: unknown;
      genre?: unknown;
      synopsis?: unknown;
      whyRead?: unknown;
    };
    const title = typeof parsed.title === "string" ? parsed.title.trim() : "";
    const author = typeof parsed.author === "string" ? parsed.author.trim() : "";
    const genre = typeof parsed.genre === "string" ? parsed.genre.trim() : "Ficción";
    const synopsis = typeof parsed.synopsis === "string" ? parsed.synopsis.trim() : "";
    const whyRead = typeof parsed.whyRead === "string" ? parsed.whyRead.trim() : "";

    if (title.length < 2 || author.length < 2 || synopsis.length < 20) {
      return null;
    }

    return {
      monthKey,
      monthLabel,
      title,
      author,
      genre,
      synopsis,
      whyRead:
        whyRead ||
        "Una lectura amena, muy bien valorada y fácil de conseguir en librerías y bibliotecas.",
    };
  } catch {
    return null;
  }
}

export async function getOrCreateMonthlyBookPick(env: Env): Promise<MonthlyBookPick> {
  const { monthKey, monthLabel } = getSpainMonthInfo(new Date());
  const pickKey = `${KV_MONTHLY_PICK_PREFIX}${monthKey}`;

  const cachedRaw = await env.BOT_STATE.get(pickKey);
  if (cachedRaw) {
    try {
      return JSON.parse(cachedRaw) as MonthlyBookPick;
    } catch {
      // regenerate
    }
  }

  let history: string[] = [];
  const rawHistory = await env.BOT_STATE.get(KV_MONTHLY_HISTORY_KEY);
  if (rawHistory) {
    try {
      const parsed = JSON.parse(rawHistory);
      if (Array.isArray(parsed)) history = parsed.map(String);
    } catch {
      history = [];
    }
  }

  const genreHint = GENRE_ROTATION[secureRandomInt(GENRE_ROTATION.length)];
  const prompt = [
    `Recomienda UN libro real, famoso, muy bien valorado, de fácil lectura y fácil acceso en español (disponible en cualquier librería o biblioteca) para la lectura recomendada de ${monthLabel}.`,
    `Género sugerido para variar: ${genreHint}.`,
    history.length > 0 ? `No repitas ninguno de estos títulos ya recomendados: ${history.slice(-36).join(", ")}.` : "",
    'Responde ÚNICAMENTE con JSON válido sin markdown ni texto extra: {"title":"Título en español","author":"Autor","genre":"Género","synopsis":"Sinopsis atractiva de 2 frases sin spoilers","whyRead":"1 frase explicando por qué es fácil y agradable de leer"}',
  ]
    .filter(Boolean)
    .join("\n");

  let pick: MonthlyBookPick | null = null;

  try {
    const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct-fast", {
      messages: [
        {
          role: "system",
          content:
            "Eres un librero experto en español. Recomiendas libros reales, accesibles y muy disfrutables en JSON válido.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.85,
      max_tokens: 300,
    });
    pick = parseMonthlyJson(extractAiText(response), monthKey, monthLabel);
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "monthly_pick_ai_failed",
        monthKey,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }

  if (!pick) {
    const fallback = FALLBACK_PICKS[secureRandomInt(FALLBACK_PICKS.length)];
    pick = { monthKey, monthLabel, ...fallback };
  }

  history.push(pick.title);
  await Promise.all([
    env.BOT_STATE.put(pickKey, JSON.stringify(pick)),
    env.BOT_STATE.put(KV_MONTHLY_HISTORY_KEY, JSON.stringify(history.slice(-60))),
  ]);

  return pick;
}

export function formatMonthlyBookPickView(pick: MonthlyBookPick): {
  text: string;
  keyboard: InlineKeyboardMarkup;
} {
  const searchQuery = encodeURIComponent(`${pick.title} ${pick.author} libro`);
  const text = [
    `🌟 <b>Lectura recomendada del mes — ${escapeHtml(pick.monthLabel)}</b>`,
    "",
    `📖 <b>${escapeHtml(pick.title)}</b>`,
    `✍️ <b>Autor:</b> ${escapeHtml(pick.author)}`,
    `🗂️ <b>Género:</b> ${escapeHtml(pick.genre)}`,
    "",
    escapeHtml(pick.synopsis),
    "",
    `💡 <b>Por qué leerlo:</b> ${escapeHtml(pick.whyRead)}`,
  ].join("\n");

  const keyboard: InlineKeyboardMarkup = {
    inline_keyboard: [
      [
        {
          text: "🔍 Buscar dónde leerlo / conseguirlo",
          url: `https://www.google.com/search?q=${searchQuery}`,
        },
      ],
      [{ text: "✖️ Cerrar", callback_data: "menu:close" }],
    ],
  };

  return { text, keyboard };
}

export async function runMonthlyBookPickIfFirstOfMonth(env: Env): Promise<void> {
  const { monthKey, day, hour } = getSpainMonthInfo(new Date());
  if (day !== "01" || hour !== "11") {
    return;
  }

  const lastSent = await env.BOT_STATE.get(KV_LAST_MONTHLY_SENT_KEY);
  if (lastSent === monthKey) {
    return;
  }

  const groups = await getRegisteredGroups(env.BOT_STATE);
  if (groups.length === 0) {
    console.log(JSON.stringify({ message: "monthly_pick_skipped_no_groups", monthKey }));
    return;
  }

  const pick = await getOrCreateMonthlyBookPick(env);
  const view = formatMonthlyBookPickView(pick);
  const telegram = new TelegramClient(env.TELEGRAM_BOT_TOKEN);

  for (const chatId of groups) {
    await telegram.sendMessage(chatId, view.text, view.keyboard);
  }

  await env.BOT_STATE.put(KV_LAST_MONTHLY_SENT_KEY, monthKey);
  console.log(
    JSON.stringify({
      message: "monthly_pick_sent",
      monthKey,
      groupCount: groups.length,
      title: pick.title,
    }),
  );
}
