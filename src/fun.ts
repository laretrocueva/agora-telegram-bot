import {
  TelegramClient,
  escapeHtml,
  type InlineKeyboardMarkup,
  type TelegramUser,
} from "./telegram";

export interface BookRiddle {
  emojis: string;
  clue: string;
  extraHint: string;
  title: string;
  author: string;
  acceptedAnswers: string[];
}

interface RankingEntry {
  userId: number;
  name: string;
  points: number;
}

const KV_RIDDLE_PREFIX = "active_riddle_";
const KV_RANKING_PREFIX = "riddle_ranking_";
const KV_DEBATE_HISTORY_KEY = "used_debate_hashes";

const FALLBACK_RIDDLES: BookRiddle[] = [
  {
    emojis: "🌹🦊🪐👑✈️",
    clue: "Un piloto varado en el desierto conoce a un pequeño viajero que cuida una flor única en su asteroide.",
    extraHint: "Escrito por Antoine de Saint-Exupéry.",
    title: "El principito",
    author: "Antoine de Saint-Exupéry",
    acceptedAnswers: ["el principito", "principito"],
  },
  {
    emojis: "🗡️🐴🌬️🏰📖",
    clue: "Un hidalgo enloquece leyendo novelas de caballerías y sale por La Mancha luchando contra molinos.",
    extraHint: "La obra cumbre de Miguel de Cervantes.",
    title: "Don Quijote de la Mancha",
    author: "Miguel de Cervantes",
    acceptedAnswers: ["don quijote", "quijote", "don quijote de la mancha"],
  },
  {
    emojis: "💍🌋🧙‍♂️🧝‍♂️🗡️",
    clue: "Un hobbit emprende un largo viaje para destruir una joya poderosa en el fuego de un volcán.",
    extraHint: "Trilogía épica de J. R. R. Tolkien.",
    title: "El señor de los anillos",
    author: "J. R. R. Tolkien",
    acceptedAnswers: ["el senor de los anillos", "senor de los anillos"],
  },
  {
    emojis: "🔥🚒📚🚫🌡️",
    clue: "En un futuro distópico, los bomberos no apagan incendios: queman libros prohibidos.",
    extraHint: "Clásico de ciencia ficción de Ray Bradbury.",
    title: "Fahrenheit 451",
    author: "Ray Bradbury",
    acceptedAnswers: ["fahrenheit 451", "fahrenheit"],
  },
  {
    emojis: "🧛‍♂️🦇🏰🩸🌙",
    clue: "Un joven abogado viaja a Transilvania y descubre el oscuro secreto nocturno de su anfitrión.",
    extraHint: "Novela gótica de Bram Stoker.",
    title: "Drácula",
    author: "Bram Stoker",
    acceptedAnswers: ["dracula"],
  },
  {
    emojis: "🐋⚓🌊⛵😡",
    clue: "Un capitán obsesionado surca los mares persiguiendo a una gigantesca ballena blanca.",
    extraHint: "Escrita por Herman Melville.",
    title: "Moby Dick",
    author: "Herman Melville",
    acceptedAnswers: ["moby dick", "mobydick"],
  },
];

function secureRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % maxExclusive;
}

function normalize(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractAiText(result: unknown): string {
  if (typeof result === "string") return result;
  if (result && typeof result === "object" && "response" in result) {
    const val = (result as { response?: unknown }).response;
    if (typeof val === "string") return val;
  }
  return "";
}

// 5. /recomiendame <tema o estado de ánimo>
export async function generateBookRecommendation(
  env: Env,
  moodOrTopic: string,
): Promise<{ text: string; keyboard: InlineKeyboardMarkup }> {
  const prompt = [
    `Un lector pide recomendaciones de libros en español con esta petición: "${moodOrTopic}".`,
    "",
    "Recomienda 3 libros reales, muy bien valorados y fáciles de encontrar en español (de autores reconocidos, de cualquier época o país) que encajen perfectamente con esa petición.",
    "Formato limpio en español (máximo 150 palabras en total, sin markdown ni HTML):",
    "1. Título — Autor: breve motivo (1 frase) de por qué encaja.",
    "2. Título — Autor: breve motivo (1 frase).",
    "3. Título — Autor: breve motivo (1 frase).",
  ].join("\n");

  let body = "";
  try {
    const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct-fast", {
      messages: [
        {
          role: "system",
          content:
            "Eres un librero experto en literatura en español y universal. Recomiendas libros reales, variados y acertados de forma cálida y concisa.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.75,
      max_tokens: 280,
    });
    body = extractAiText(response).trim();
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "recommend_ai_failed",
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }

  const text = body
    ? `🎭 <b>Recomendaciones para «${escapeHtml(moodOrTopic)}»</b>\n\n${escapeHtml(body)}`
    : `🎭 <b>Recomendaciones para «${escapeHtml(moodOrTopic)}»</b>\n\nNo pude generar la recomendación en este momento. Inténtalo de nuevo en unos segundos.`;

  return {
    text,
    keyboard: {
      inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]],
    },
  };
}

// 6. /adivina + /ranking
function parseRiddleJson(raw: string): BookRiddle | null {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const p = JSON.parse(match[0]) as {
      emojis?: unknown;
      clue?: unknown;
      extraHint?: unknown;
      title?: unknown;
      author?: unknown;
      acceptedAnswers?: unknown;
    };
    const emojis = typeof p.emojis === "string" ? p.emojis.trim() : "";
    const clue = typeof p.clue === "string" ? p.clue.trim() : "";
    const extraHint = typeof p.extraHint === "string" ? p.extraHint.trim() : "";
    const title = typeof p.title === "string" ? p.title.trim() : "";
    const author = typeof p.author === "string" ? p.author.trim() : "";
    const answers = Array.isArray(p.acceptedAnswers)
      ? p.acceptedAnswers.map((a) => normalize(String(a))).filter((a) => a.length >= 3)
      : [];

    if (!emojis || clue.length < 15 || title.length < 3 || !author) return null;
    const normTitle = normalize(title);
    if (!answers.includes(normTitle)) answers.push(normTitle);

    return {
      emojis,
      clue,
      extraHint: extraHint || `Autor: ${author}.`,
      title,
      author,
      acceptedAnswers: answers,
    };
  } catch {
    return null;
  }
}

export async function startBookRiddle(
  env: Env,
  chatId: number,
): Promise<{ text: string; keyboard: InlineKeyboardMarkup }> {
  let riddle: BookRiddle | null = null;

  try {
    const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct-fast", {
      messages: [
        {
          role: "system",
          content:
            "Creas acertijos divertidos de libros muy famosos en español. Respondes SOLO con JSON válido.",
        },
        {
          role: "user",
          content:
            'Elige un libro MUY famoso (conocido por casi todos en español) y crea un acertijo sin mencionar el título ni el autor en la pista inicial. Responde ÚNICAMENTE con JSON válido: {"emojis":"4 o 5 emojis","clue":"Pista breve de 1 frase sin decir el título","extraHint":"Pista extra con el autor o época","title":"Título oficial en español","author":"Autor","acceptedAnswers":["titulo corto","titulo completo"]}',
        },
      ],
      temperature: 0.95,
      max_tokens: 240,
    });
    riddle = parseRiddleJson(extractAiText(response));
  } catch {
    riddle = null;
  }

  if (!riddle) {
    riddle = FALLBACK_RIDDLES[secureRandomInt(FALLBACK_RIDDLES.length)];
  }

  await env.BOT_STATE.put(`${KV_RIDDLE_PREFIX}${chatId}`, JSON.stringify(riddle), {
    expirationTtl: 60 * 60 * 6,
  });

  const text = [
    "🧩 <b>¡Adivina el libro!</b>",
    "",
    `${riddle.emojis}`,
    "",
    `📝 <b>Pista:</b> ${escapeHtml(riddle.clue)}`,
    "",
    "💬 <i>Escribe el título del libro en el chat (o usa /resolver título) para ganar +10 puntos en el /ranking.</i>",
  ].join("\n");

  const keyboard: InlineKeyboardMarkup = {
    inline_keyboard: [
      [
        { text: "💡 Pista extra", callback_data: "riddle:hint" },
        { text: "🏳️ Revelar respuesta", callback_data: "riddle:reveal" },
      ],
      [{ text: "✖️ Cerrar", callback_data: "menu:close" }],
    ],
  };

  return { text, keyboard };
}

export async function getActiveRiddle(
  kv: KVNamespace,
  chatId: number,
): Promise<BookRiddle | null> {
  const raw = await kv.get(`${KV_RIDDLE_PREFIX}${chatId}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as BookRiddle;
  } catch {
    return null;
  }
}

export async function clearActiveRiddle(kv: KVNamespace, chatId: number): Promise<void> {
  await kv.delete(`${KV_RIDDLE_PREFIX}${chatId}`);
}

export async function checkRiddleGuess(
  env: Env,
  telegram: TelegramClient,
  chatId: number,
  user: TelegramUser | undefined,
  guessText: string,
): Promise<boolean> {
  if (!user || user.is_bot) return false;
  const riddle = await getActiveRiddle(env.BOT_STATE, chatId);
  if (!riddle) return false;

  const normGuess = normalize(guessText);
  if (normGuess.length < 3) return false;

  const isCorrect = riddle.acceptedAnswers.some(
    (ans) => ans.length >= 3 && (normGuess === ans || normGuess.includes(ans)),
  );
  if (!isCorrect) return false;

  await clearActiveRiddle(env.BOT_STATE, chatId);

  // Update ranking in KV
  const rankKey = `${KV_RANKING_PREFIX}${chatId}`;
  let ranking: RankingEntry[] = [];
  const rawRank = await env.BOT_STATE.get(rankKey);
  if (rawRank) {
    try {
      const parsed = JSON.parse(rawRank);
      if (Array.isArray(parsed)) ranking = parsed as RankingEntry[];
    } catch {
      ranking = [];
    }
  }

  const displayName = user.username ? `@${user.username}` : user.first_name;
  const existing = ranking.find((r) => r.userId === user.id);
  if (existing) {
    existing.points += 10;
    existing.name = displayName;
  } else {
    ranking.push({ userId: user.id, name: displayName, points: 10 });
  }
  ranking.sort((a, b) => b.points - a.points);
  await env.BOT_STATE.put(rankKey, JSON.stringify(ranking.slice(0, 50)));

  const totalPoints = existing ? existing.points : 10;
  await telegram.sendMessage(
    chatId,
    [
      `🎉 <b>¡Correcto, ${escapeHtml(user.first_name)}!</b> (+10 puntos · Total: <b>${totalPoints} pts</b>)`,
      "",
      `📖 <b>${escapeHtml(riddle.title)}</b> — ${escapeHtml(riddle.author)}`,
      "",
      "Usa /adivina para otro reto o /ranking para ver la clasificación.",
    ].join("\n"),
    { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
  );

  return true;
}

export async function getRankingView(
  kv: KVNamespace,
  chatId: number,
): Promise<{ text: string; keyboard: InlineKeyboardMarkup }> {
  const raw = await kv.get(`${KV_RANKING_PREFIX}${chatId}`);
  let ranking: RankingEntry[] = [];
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) ranking = parsed as RankingEntry[];
    } catch {
      ranking = [];
    }
  }

  if (ranking.length === 0) {
    return {
      text: "🏆 <b>Ranking de Lectores</b>\n\nAún no hay puntos en este chat. ¡Lanza un reto con /adivina para estrenar el marcador!",
      keyboard: { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
    };
  }

  const medals = ["🥇", "🥈", "🥉"];
  const lines = ranking.slice(0, 10).map((entry, idx) => {
    const medal = medals[idx] ?? `${idx + 1}.`;
    return `${medal} <b>${escapeHtml(entry.name)}</b> — ${entry.points} pts`;
  });

  return {
    text: ["🏆 <b>Ranking de Lectores — Top 10</b>", "", ...lines].join("\n"),
    keyboard: { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
  };
}

// 7. /microcuento <tema> (cuento completo)
export async function generateMicroStory(
  env: Env,
  topic: string,
): Promise<{ text: string; keyboard: InlineKeyboardMarkup }> {
  const chosenTopic = topic.trim() || "una librería secreta que solo abre cuando llueve";
  const prompt = [
    `Escribe un cuento literario COMPLETO en español sobre: "${chosenTopic}".`,
    "Debe tener principio, nudo/desarrollo y un desenlace cerrado, emotivo o sorprendente.",
    "Extensión: 3 a 4 párrafos bien redactados (entre 220 y 340 palabras).",
    "Empieza directamente con la historia (sin repetir el título, sin encabezados ni markdown ni HTML).",
  ].join("\n");

  let story = "";
  try {
    const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct-fast", {
      messages: [
        {
          role: "system",
          content:
            "Eres un narrador literario en español con gran sensibilidad poética. Escribes cuentos completos, redondos y memorables con inicio, desarrollo y final bien cerrado.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.9,
      max_tokens: 750,
    });
    story = extractAiText(response).trim();
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "microstory_ai_failed",
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }

  const body =
    story ||
    "Abrió un libro prestado en una tarde de lluvia y encontró una nota doblada entre las páginas: «Si llegas hasta aquí, mira por la ventana». Al alzar la vista, el sol acababa de romper las nubes justo sobre su calle.";

  return {
    text: `✍️ <b>Cuento — ${escapeHtml(chosenTopic)}</b>\n\n${escapeHtml(body)}`.slice(0, 4000),
    keyboard: { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
  };
}

// 8. /sinopsis <libro>
export async function generateBookSynopsis(
  env: Env,
  bookTitle: string,
): Promise<{ text: string; keyboard: InlineKeyboardMarkup }> {
  const prompt = [
    `Genera una ficha breve y SIN SPOILERS en español sobre el libro: "${bookTitle}".`,
    "Incluye: Autor, Año aproximado, Género, Sinopsis en 2-3 frases sin destripar el final, y en 1 frase a qué tipo de lector le gustará.",
    "Si el título no parece un libro real conocido, dilo con amabilidad.",
    "Sin markdown ni HTML, texto limpio y claro (máximo 160 palabras).",
  ].join("\n");

  let body = "";
  try {
    const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct-fast", {
      messages: [
        {
          role: "system",
          content:
            "Eres un bibliotecario experto en literatura. Das fichas precisas, atractivas y siempre sin spoilers en español.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.4,
      max_tokens: 300,
    });
    body = extractAiText(response).trim();
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "synopsis_ai_failed",
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }

  const text = body
    ? `🔍 <b>Sinopsis — ${escapeHtml(bookTitle)}</b>\n\n${escapeHtml(body)}`
    : `⚠️ No pude generar la sinopsis de <b>«${escapeHtml(bookTitle)}»</b> en este momento. Inténtalo de nuevo en unos segundos.`;

  return {
    text: text.slice(0, 4000),
    keyboard: { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
  };
}

// 9. /pregunta <duda>
export async function answerUserQuestion(
  env: Env,
  question: string,
): Promise<{ text: string; keyboard: InlineKeyboardMarkup }> {
  let answer = "";
  try {
    const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct-fast", {
      messages: [
        {
          role: "system",
          content:
            "Eres el asistente cultural y general de un grupo de lectura en español llamado Ágora de Letras. Respondes con claridad, amabilidad y rigor en un máximo de 140 palabras, sin markdown ni HTML.",
        },
        { role: "user", content: question },
      ],
      temperature: 0.5,
      max_tokens: 280,
    });
    answer = extractAiText(response).trim();
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "question_ai_failed",
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }

  const text = answer
    ? `💬 <b>Pregunta:</b> <i>${escapeHtml(question)}</i>\n\n${escapeHtml(answer)}`
    : "⚠️ No pude responder tu pregunta en este momento. Inténtalo de nuevo en unos segundos.";

  return {
    text: text.slice(0, 4000),
    keyboard: { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
  };
}

// 10. /debate (tema literario para el grupo)
const FALLBACK_DEBATES = [
  "¿Qué libro te gustaría poder olvidar por completo solo para volver a leerlo por primera vez?",
  "¿Prefieres leer en papel, en eReader o escuchar audiolibros? ¿Por qué?",
  "¿Alguna vez abandonaste un libro famoso que a todo el mundo le encantaba? ¿Cuál?",
  "Si pudieras cenar con un personaje de ficción de cualquier novela, ¿a quién elegirías?",
  "¿Un final feliz o un final agridulce e inolvidable? ¿Qué deja más huella?",
];

export async function generateLiteraryDebate(
  env: Env,
): Promise<{ text: string; keyboard: InlineKeyboardMarkup }> {
  let usedHashes: string[] = [];
  const raw = await env.BOT_STATE.get(KV_DEBATE_HISTORY_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) usedHashes = parsed.map(String);
    } catch {
      usedHashes = [];
    }
  }
  const hashSet = new Set(usedHashes);

  let debateText = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct-fast", {
        messages: [
          {
            role: "system",
            content:
              "Eres el dinamizador de un club de lectura en español. Propones preguntas de debate literario originales, divertidas y que inviten a todos a opinar.",
          },
          {
            role: "user",
            content:
              "Propón UNA sola pregunta abierta y entretenida de debate sobre libros, lectura, escritura o adaptaciones al cine para animar un grupo de lectores en español. Añade 1 frase corta invitando a opinar. Máximo 55 palabras, sin markdown ni HTML.",
          },
        ],
        temperature: 0.95,
        max_tokens: 150,
      });
      const candidate = extractAiText(response).trim();
      const key = normalize(candidate).slice(0, 70);
      if (candidate.length >= 20 && !hashSet.has(key)) {
        usedHashes.push(key);
        await env.BOT_STATE.put(
          KV_DEBATE_HISTORY_KEY,
          JSON.stringify(usedHashes.slice(-300)),
        );
        debateText = candidate;
        break;
      }
    } catch (error) {
      console.error(
        JSON.stringify({
          message: "debate_ai_failed",
          attempt,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  if (!debateText) {
    debateText = FALLBACK_DEBATES[secureRandomInt(FALLBACK_DEBATES.length)];
  }

  return {
    text: `🎙️ <b>Debate en el Ágora</b>\n\n${escapeHtml(debateText)}`,
    keyboard: { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
  };
}
