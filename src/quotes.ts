import { getRegisteredGroups } from "./announcements";
import { getDailyLiteraryEphemeris } from "./community";
import { refreshDailyNewsDigest } from "./news";
import { TelegramClient, escapeHtml } from "./telegram";
import { fetchSpainWeatherSummary } from "./weather";

export interface LiteraryQuote {
  text: string;
  author: string;
  work?: string;
}

const KV_USED_QUOTES_KEY = "used_quote_indices";
const KV_AI_HISTORY_KEY = "ai_quote_history";
const KV_LAST_MORNING_DATE_KEY = "last_morning_quote_date";
const KV_LAST_NIGHT_DATE_KEY = "last_night_message_date";
const KV_NIGHT_HISTORY_KEY = "ai_night_history";

const LITERARY_THEMES = [
  "literatura clásica española y del Siglo de Oro",
  "literatura latinoamericana y realismo mágico",
  "novela universal del siglo XIX",
  "poesía clásica y moderna en español",
  "literatura europea (francesa, rusa, inglesa o italiana)",
  "literatura contemporánea sobre el amor a los libros y la lectura",
  "ensayo, filosofía y sabiduría sobre la escritura y las bibliotecas",
  "literatura japonesa o asiática clásica y moderna",
  "ciencia ficción, fantasía y mundos imaginarios",
  "cuentos y relatos breves célebres",
];

interface AiQuoteHistory {
  hashes: string[];
  recentAuthors: string[];
}

export const LITERARY_QUOTES: LiteraryQuote[] = [
  {
    text: "En algún lugar de un libro hay una frase esperándonos para darle un sentido a la existencia.",
    author: "Miguel de Cervantes",
  },
  {
    text: "Siempre imaginé que el Paraíso sería algún tipo de biblioteca.",
    author: "Jorge Luis Borges",
  },
  {
    text: "Un lector vive mil vidas antes de morir. Aquel que nunca lee vive solo una.",
    author: "George R. R. Martin",
    work: "Danza de dragones",
  },
  {
    text: "Los libros son espejos: solo se ve en ellos lo que uno ya lleva dentro.",
    author: "Carlos Ruiz Zafón",
    work: "La sombra del viento",
  },
  {
    text: "No hay amigo tan leal como un libro.",
    author: "Ernest Hemingway",
  },
  {
    text: "La lectura es una conversación con los hombres más ilustres de los siglos pasados.",
    author: "René Descartes",
  },
  {
    text: "Lo esencial es invisible a los ojos.",
    author: "Antoine de Saint-Exupéry",
    work: "El principito",
  },
  {
    text: "Un libro abierto es un cerebro que habla; cerrado, un amigo que espera; olvidado, un alma que perdona.",
    author: "Proverbio hindú",
  },
  {
    text: "Leer es soñar con los ojos abiertos.",
    author: "Anónimo",
  },
  {
    text: "La literatura es la prueba de que la vida no basta.",
    author: "Fernando Pessoa",
  },
  {
    text: "Quien lee mucho y anda mucho, ve mucho y sabe mucho.",
    author: "Miguel de Cervantes",
    work: "Don Quijote de la Mancha",
  },
  {
    text: "Uno no es lo que es por lo que escribe, sino por lo que ha leído.",
    author: "Jorge Luis Borges",
  },
  {
    text: "Los libros nos dan consejos que no nos atreveríamos a pedir a nuestros amigos.",
    author: "Víctor Hugo",
  },
  {
    text: "No existen más que dos reglas para escribir: tener algo que decir y decirlo.",
    author: "Oscar Wilde",
  },
  {
    text: "Las palabras nunca alcanzan cuando lo que hay que decir desborda el alma.",
    author: "Julio Cortázar",
  },
  {
    text: "La vida no es la que uno vivió, sino la que uno recuerda y cómo la recuerda para contarla.",
    author: "Gabriel García Márquez",
    work: "Vivir para contarla",
  },
  {
    text: "Cada libro, cada volumen que ves aquí, tiene un alma. El alma de la persona que lo escribió y de aquellos que lo leyeron y vivieron y soñaron con él.",
    author: "Carlos Ruiz Zafón",
    work: "La sombra del viento",
  },
  {
    text: "Para viajar lejos, no hay mejor nave que un libro.",
    author: "Emily Dickinson",
  },
  {
    text: "Un libro debe ser el hacha que rompa el mar helado que hay dentro de nosotros.",
    author: "Franz Kafka",
  },
  {
    text: "Si solo lees los libros que todo el mundo está leyendo, solo puedes pensar lo que todo el mundo está pensando.",
    author: "Haruki Murakami",
    work: "Tokio Blues",
  },
  {
    text: "No hay que quemar libros para destruir una cultura. Basta con hacer que la gente deje de leerlos.",
    author: "Ray Bradbury",
    work: "Fahrenheit 451",
  },
  {
    text: "Una habitación sin libros es como un cuerpo sin alma.",
    author: "Marco Tulio Cicerón",
  },
  {
    text: "Leer nos da un lugar adonde ir cuando tenemos que quedarnos donde estamos.",
    author: "Mason Cooley",
  },
  {
    text: "Hay grandes libros en el mundo, y grandes mundos en los libros.",
    author: "Anónimo",
  },
  {
    text: "Los libros son la magia portátil más única que existe.",
    author: "Stephen King",
    work: "Mientras escribo",
  },
  {
    text: "El que lee sabe; el que no lee, solo cree saber.",
    author: "Arturo Pérez-Reverte",
  },
  {
    text: "Escribir es una manera de hablar sin ser interrumpido.",
    author: "Jules Renard",
  },
  {
    text: "La lectura hace al hombre completo; la conversación, ágil; y el escribir, preciso.",
    author: "Francis Bacon",
  },
  {
    text: "No hay ningún placer como la lectura.",
    author: "Jane Austen",
    work: "Orgullo y prejuicio",
  },
  {
    text: "Un hogar sin libros es como una casa sin ventanas.",
    author: "Heinrich Mann",
  },
  {
    text: "La poesía es algo que anda por las calles. Que se mueve, que pasa a nuestro lado.",
    author: "Federico García Lorca",
  },
  {
    text: "Caminante, no hay camino, se hace camino al andar.",
    author: "Antonio Machado",
    work: "Campos de Castilla",
  },
  {
    text: "Leer un buen libro es un diálogo incesante en que el libro habla y el alma contesta.",
    author: "André Maurois",
  },
  {
    text: "Las historias nos salvan la vida cuando la realidad se queda pequeña.",
    author: "Isabel Allende",
  },
  {
    text: "Los libros son las abejas que llevan el polen de una inteligencia a otra.",
    author: "James Russell Lowell",
  },
  {
    text: "Quien no lee, a los setenta años habrá vivido una sola vida. Quien lee habrá vivido cinco mil años.",
    author: "Umberto Eco",
  },
  {
    text: "No dejes para mañana el libro que puedas empezar hoy.",
    author: "Anónimo",
  },
  {
    text: "Un buen libro no tiene final.",
    author: "R. D. Cumming",
  },
  {
    text: "La imaginación es más importante que el conocimiento, y los libros son su combustible.",
    author: "Albert Einstein",
  },
  {
    text: "Cuando oigo que un hombre tiene el hábito de la lectura, estoy predispuesto a pensar bien de él.",
    author: "Nicolás de Avellaneda",
  },
  {
    text: "Andábamos sin buscarnos, pero sabiendo que andábamos para encontrarnos.",
    author: "Julio Cortázar",
    work: "Rayuela",
  },
  {
    text: "La biblioteca es un templo donde cada estante guarda una voz que nunca muere.",
    author: "Anónimo",
  },
  {
    text: "El libro es fuerza, es valor, es alimento; antorcha del pensamiento y manantial del amor.",
    author: "Rubén Darío",
  },
  {
    text: "Leer es resistir al olvido.",
    author: "Irene Vallejo",
    work: "El infinito en un junco",
  },
  {
    text: "Un libro es un jardín que puedes llevar en el bolsillo.",
    author: "Proverbio árabe",
  },
  {
    text: "Las palabras tienen el poder de sanar y de abrir puertas que parecían cerradas.",
    author: "Virginia Woolf",
  },
  {
    text: "El secreto de la sabiduría, del poder y del conocimiento es la humildad.",
    author: "Ernest Hemingway",
  },
  {
    text: "Todo lo que somos es el resultado de lo que hemos leído y soñado.",
    author: "Anónimo",
  },
  {
    text: "La belleza salvará al mundo.",
    author: "Fiódor Dostoyevski",
    work: "El idiota",
  },
  {
    text: "No hay nada más hermoso que el silencio que queda después de cerrar un gran libro.",
    author: "Anónimo",
  },
  {
    text: "Leemos para saber que no estamos solos.",
    author: "C. S. Lewis",
  },
  {
    text: "Un clásico es un libro que nunca termina de decir lo que tiene que decir.",
    author: "Italo Calvino",
    work: "Por qué leer los clásicos",
  },
  {
    text: "Aprender a leer es encender un fuego; cada sílaba que se deletrea es una chispa.",
    author: "Víctor Hugo",
  },
  {
    text: "El amor a la lectura es el mejor legado que podemos regalarnos cada mañana.",
    author: "Anónimo",
  },
  {
    text: "Hay libros cortos que, para entenderlos como se merecen, se necesita una vida muy larga.",
    author: "Francisco de Quevedo",
  },
  {
    text: "Donde se queman libros, se acaba quemando también personas.",
    author: "Heinrich Heine",
  },
  {
    text: "La lectura es a la mente lo que el ejercicio al cuerpo.",
    author: "Joseph Addison",
  },
  {
    text: "Los libros son el avión, el tren y el camino. Son el destino y el viaje.",
    author: "Anna Quindlen",
  },
  {
    text: "Ningún entretenimiento es tan barato como la lectura, ni ningún placer tan duradero.",
    author: "Mary Wortley Montagu",
  },
  {
    text: "Cada página pasada es una ventana nueva hacia otro horizonte.",
    author: "Anónimo",
  },
];

function secureRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % maxExclusive;
}

function normalizeQuoteKey(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 80);
}

async function readAiHistory(kv: KVNamespace): Promise<AiQuoteHistory> {
  const raw = await kv.get(KV_AI_HISTORY_KEY);
  if (!raw) return { hashes: [], recentAuthors: [] };
  try {
    const parsed = JSON.parse(raw) as Partial<AiQuoteHistory>;
    return {
      hashes: Array.isArray(parsed.hashes) ? parsed.hashes.map(String) : [],
      recentAuthors: Array.isArray(parsed.recentAuthors)
        ? parsed.recentAuthors.map(String)
        : [],
    };
  } catch {
    return { hashes: [], recentAuthors: [] };
  }
}

function extractAiText(result: unknown): string {
  if (typeof result === "string") return result;
  if (result && typeof result === "object" && "response" in result) {
    const val = (result as { response?: unknown }).response;
    if (typeof val === "string") return val;
  }
  return "";
}

function parseQuoteJson(raw: string): LiteraryQuote | null {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as {
      text?: unknown;
      author?: unknown;
      work?: unknown;
    };
    const text = typeof parsed.text === "string" ? parsed.text.trim().replace(/^[«"“]+|[»"”]+$/g, "") : "";
    const author = typeof parsed.author === "string" ? parsed.author.trim() : "";
    const work = typeof parsed.work === "string" ? parsed.work.trim() : "";

    if (text.length < 15 || text.length > 320 || author.length < 2) {
      return null;
    }
    return {
      text,
      author,
      ...(work && work.toLowerCase() !== "null" && work.toLowerCase() !== "ninguna"
        ? { work }
        : {}),
    };
  } catch {
    return null;
  }
}

async function generateInfiniteAiQuote(env: Env): Promise<LiteraryQuote | null> {
  const history = await readAiHistory(env.BOT_STATE);
  const hashSet = new Set(history.hashes);
  const avoidAuthors = history.recentAuthors.slice(-25).join(", ");

  for (let attempt = 0; attempt < 2; attempt++) {
    const theme = LITERARY_THEMES[secureRandomInt(LITERARY_THEMES.length)];
    const userPrompt = [
      `Dame UNA cita célebre real y verificable en español relacionada con libros, lectura, escritura, memoria o literatura, inspirada en: ${theme}.`,
      avoidAuthors ? `Evita repetir estos autores recientes: ${avoidAuthors}.` : "",
      'Responde ÚNICAMENTE con un objeto JSON válido sin texto extra ni markdown, con este formato exacto: {"text":"la cita aquí","author":"Nombre del autor","work":"Título del libro o cadena vacía si no aplica"}',
    ]
      .filter(Boolean)
      .join("\n");

    try {
      const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct-fast", {
        messages: [
          {
            role: "system",
            content:
              "Eres un erudito literario hispanohablante. Solo respondes con JSON válido con citas célebres reales y precisas en español.",
          },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.9,
        max_tokens: 180,
      });

      const quote = parseQuoteJson(extractAiText(response));
      if (!quote) continue;

      const key = normalizeQuoteKey(quote.text);
      if (hashSet.has(key)) continue;

      history.hashes.push(key);
      history.recentAuthors.push(quote.author);
      await env.BOT_STATE.put(
        KV_AI_HISTORY_KEY,
        JSON.stringify({
          hashes: history.hashes.slice(-1000),
          recentAuthors: history.recentAuthors.slice(-40),
        }),
      );
      return quote;
    } catch (error) {
      console.error(
        JSON.stringify({
          message: "ai_quote_generation_failed",
          attempt,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  return null;
}

async function pickFallbackCuratedQuote(kv: KVNamespace): Promise<LiteraryQuote> {
  let used: number[] = [];
  const raw = await kv.get(KV_USED_QUOTES_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        used = parsed.filter((n): n is number => typeof n === "number");
      }
    } catch {
      used = [];
    }
  }

  const usedSet = new Set(used);
  let available = LITERARY_QUOTES.map((_, idx) => idx).filter((idx) => !usedSet.has(idx));

  if (available.length === 0) {
    used = [];
    available = LITERARY_QUOTES.map((_, idx) => idx);
  }

  const chosenIndex = available[secureRandomInt(available.length)];
  used.push(chosenIndex);
  await kv.put(KV_USED_QUOTES_KEY, JSON.stringify(used));

  return LITERARY_QUOTES[chosenIndex];
}

export async function pickNextUniqueQuote(env: Env): Promise<LiteraryQuote> {
  const aiQuote = await generateInfiniteAiQuote(env);
  if (aiQuote) {
    return aiQuote;
  }
  return pickFallbackCuratedQuote(env.BOT_STATE);
}

export function formatMorningQuoteMessage(quote: LiteraryQuote, includeGreeting = true): string {
  const attribution = quote.work
    ? `— <b>${escapeHtml(quote.author)}</b>, <i>${escapeHtml(quote.work)}</i>`
    : `— <b>${escapeHtml(quote.author)}</b>`;

  if (!includeGreeting) {
    return `📖 <i>«${escapeHtml(quote.text)}»</i>\n\n${attribution}`;
  }

  return [
    "☀️ <b>¡Buenos días, lectores!</b>",
    "",
    `📖 <i>«${escapeHtml(quote.text)}»</i>`,
    attribution,
    "",
    "Que tengáis un día lleno de buenas historias. ✨",
  ].join("\n");
}

function getMadridDateAndHour(now: Date): { dateKey: string; hour: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    dateKey: `${get("year")}-${get("month")}-${get("day")}`,
    hour: get("hour"),
  };
}

const FALLBACK_NIGHT_MESSAGES = [
  "Que el silencio de la noche abrace vuestros pensamientos como un buen libro recién cerrado. Mañana nos esperan nuevas páginas por descubrir.",
  "«Y mientras duerme la ciudad, en algún estante un libro guarda intacta la luz del día que vendrá.» Descansad bien, lectores.",
  "Cerramos la jornada con calma: que vuestros sueños tengan el ritmo sereno de un buen capítulo antes de dormir.",
];

export async function generateGoodnightMessage(env: Env): Promise<string> {
  let recent: string[] = [];
  const raw = await env.BOT_STATE.get(KV_NIGHT_HISTORY_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) recent = parsed.map(String);
    } catch {
      recent = [];
    }
  }

  const useClassicExcerpt = secureRandomInt(2) === 0;
  const prompt = useClassicExcerpt
    ? [
        "Escribe una despedida cálida y breve de buenas noches en español para un grupo de amantes de la lectura.",
        "Incluye un fragmento breve y famoso (2 a 4 líneas) de una obra literaria clásica en español o universal traducida al español (indicando autor y obra), seguido de una frase acogedora deseando buen descanso.",
        recent.length > 0 ? `Evita repetir estas referencias recientes: ${recent.slice(-15).join(", ")}.` : "",
        "Máximo 90 palabras. Sin etiquetas HTML ni markdown complejo, solo texto limpio y cálido.",
      ]
        .filter(Boolean)
        .join("\n")
    : [
        "Escribe un pequeño texto original, cálido, poético y relajante de buenas noches en español (3 a 4 líneas) para un grupo de lectores llamado Ágora de Letras.",
        "Habla suavemente sobre cerrar el libro del día, el descanso nocturno, la calma y las historias que esperan mañana.",
        "Máximo 75 palabras. Sin etiquetas HTML ni markdown complejo, solo texto limpio y acogedor.",
      ].join("\n");

  try {
    const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct-fast", {
      messages: [
        {
          role: "system",
          content:
            "Eres el anfitrión cálido y literario de un club de lectura en español. Escribes despedidas nocturnas breves, elegantes y acogedoras.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.9,
      max_tokens: 220,
    });

    const body = extractAiText(response).trim();
    if (body.length >= 25) {
      recent.push(body.slice(0, 40));
      await env.BOT_STATE.put(KV_NIGHT_HISTORY_KEY, JSON.stringify(recent.slice(-25)));
      return `🌙 <b>¡Buenas noches, lectores!</b>\n\n${escapeHtml(body)}\n\n✨ Hasta mañana en el Ágora.`;
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "ai_goodnight_generation_failed",
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }

  const fallback = FALLBACK_NIGHT_MESSAGES[secureRandomInt(FALLBACK_NIGHT_MESSAGES.length)];
  return `🌙 <b>¡Buenas noches, lectores!</b>\n\n${escapeHtml(fallback)}\n\n✨ Hasta mañana en el Ágora.`;
}

export async function runGoodnightIfMidnightMadrid(env: Env): Promise<void> {
  const { dateKey, hour } = getMadridDateAndHour(new Date());

  // Only fire at 00:00 Europe/Madrid (handles CET winter & CEST summer automatically)
  if (hour !== "00") {
    return;
  }

  const lastSentDate = await env.BOT_STATE.get(KV_LAST_NIGHT_DATE_KEY);
  if (lastSentDate === dateKey) {
    return;
  }

  const groups = await getRegisteredGroups(env.BOT_STATE);
  if (groups.length === 0) {
    console.log(JSON.stringify({ message: "goodnight_skipped_no_groups", dateKey }));
    return;
  }

  const text = await generateGoodnightMessage(env);
  const telegram = new TelegramClient(env.TELEGRAM_BOT_TOKEN);

  for (const chatId of groups) {
    await telegram.sendMessage(chatId, text);
  }

  await env.BOT_STATE.put(KV_LAST_NIGHT_DATE_KEY, dateKey);

  console.log(
    JSON.stringify({
      message: "goodnight_message_sent",
      dateKey,
      groupCount: groups.length,
    }),
  );
}

export async function runMorningQuoteIfSevenAmMadrid(env: Env): Promise<void> {
  const { dateKey, hour } = getMadridDateAndHour(new Date());

  // Only fire at 07:00 Europe/Madrid (handles CET winter & CEST summer automatically)
  if (hour !== "07") {
    return;
  }

  const lastSentDate = await env.BOT_STATE.get(KV_LAST_MORNING_DATE_KEY);
  if (lastSentDate === dateKey) {
    return;
  }

  const groups = await getRegisteredGroups(env.BOT_STATE);
  if (groups.length === 0) {
    console.log(JSON.stringify({ message: "morning_quote_skipped_no_groups", dateKey }));
    return;
  }

  const [quote, weatherText] = await Promise.all([
    pickNextUniqueQuote(env),
    fetchSpainWeatherSummary(env),
    refreshDailyNewsDigest(env),
    getDailyLiteraryEphemeris(env),
  ]);
  const text = formatMorningQuoteMessage(quote, true);
  const telegram = new TelegramClient(env.TELEGRAM_BOT_TOKEN);

  for (const chatId of groups) {
    await telegram.sendMessage(chatId, text);
    await telegram.sendMessage(chatId, weatherText);
  }

  await env.BOT_STATE.put(KV_LAST_MORNING_DATE_KEY, dateKey);

  console.log(
    JSON.stringify({
      message: "morning_quote_sent",
      dateKey,
      groupCount: groups.length,
      author: quote.author,
    }),
  );
}
