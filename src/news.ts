import { escapeHtml, type InlineKeyboardMarkup } from "./telegram";

export type NewsSection = "espana" | "mundo" | "literatura";

export interface NewsItem {
  title: string;
  link: string;
  source: string;
}

export interface DailyNewsDigest {
  fetchedAt: string;
  summary: string;
  espana: NewsItem[];
  mundo: NewsItem[];
  literatura: NewsItem[];
}

const KV_NEWS_DIGEST_KEY = "daily_news_digest";
const CACHE_MAX_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours

const NEWS_FEEDS: Record<NewsSection, string> = {
  espana: "https://news.google.com/rss/headlines/section/geo/Spain?hl=es&gl=ES&ceid=ES:es",
  mundo: "https://news.google.com/rss/headlines/section/topic/WORLD?hl=es&gl=ES&ceid=ES:es",
  literatura:
    "https://news.google.com/rss/search?q=literatura+OR+libros+OR+novela+when:7d&hl=es&gl=ES&ceid=ES:es",
};

function decodeXml(input: string): string {
  return input
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, "$1")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&apos;", "'")
    .trim();
}

function parseRssItems(xml: string, limit: number): NewsItem[] {
  const matches = xml.matchAll(/<item>([\s\S]*?)<\/item>/g);
  const items: NewsItem[] = [];
  const seen = new Set<string>();

  for (const match of matches) {
    const block = match[1];
    const rawTitle = block.match(/<title>([\s\S]*?)<\/title>/)?.[1];
    const rawLink = block.match(/<link>([\s\S]*?)<\/link>/)?.[1];
    const rawSource = block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1];

    if (!rawTitle || !rawLink) continue;

    const source = rawSource ? decodeXml(rawSource) : "";
    let title = decodeXml(rawTitle);
    if (source && title.endsWith(` - ${source}`)) {
      title = title.slice(0, -(` - ${source}`.length)).trim();
    }

    const dedupeKey = title.toLowerCase().slice(0, 60);
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    items.push({
      title,
      link: decodeXml(rawLink),
      source,
    });

    if (items.length >= limit) break;
  }

  return items;
}

async function fetchFeed(section: NewsSection, limit = 6): Promise<NewsItem[]> {
  try {
    const res = await fetch(NEWS_FEEDS[section], {
      cf: { cacheTtl: 900, cacheEverything: true },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const xml = await res.text();
    return parseRssItems(xml, limit);
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "news_feed_fetch_failed",
        section,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return [];
  }
}

async function summarizeHeadlinesWithAi(
  env: Env,
  espana: NewsItem[],
  mundo: NewsItem[],
  literatura: NewsItem[],
): Promise<string> {
  const prompt = [
    "Resume en 3 viñetas muy breves y neutrales en español (máximo 1 frase por bloque) las claves informativas del día a partir de estos titulares:",
    "",
    "ESPAÑA:",
    ...espana.slice(0, 4).map((i) => `- ${i.title}`),
    "",
    "MUNDO:",
    ...mundo.slice(0, 4).map((i) => `- ${i.title}`),
    "",
    "LITERATURA:",
    ...literatura.slice(0, 4).map((i) => `- ${i.title}`),
    "",
    "Formato exacto (sin introducción ni despedida, sin HTML ni markdown):",
    "🇪🇸 España: ...",
    "🌍 Mundo: ...",
    "📚 Literatura: ...",
  ].join("\n");

  try {
    const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct-fast", {
      messages: [
        {
          role: "system",
          content:
            "Eres un editor periodístico conciso y objetivo en español. Resumes titulares con claridad y sin inventar datos.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.3,
      max_tokens: 220,
    });

    const text =
      typeof response === "string"
        ? response
        : response && typeof response === "object" && "response" in response
          ? String((response as { response?: unknown }).response ?? "")
          : "";

    const cleaned = text.trim();
    if (cleaned.length >= 40) {
      return cleaned;
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "news_ai_summary_failed",
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }

  return "";
}

export async function refreshDailyNewsDigest(env: Env): Promise<DailyNewsDigest> {
  const [espana, mundo, literatura] = await Promise.all([
    fetchFeed("espana", 6),
    fetchFeed("mundo", 6),
    fetchFeed("literatura", 6),
  ]);

  const summary = await summarizeHeadlinesWithAi(env, espana, mundo, literatura);
  const digest: DailyNewsDigest = {
    fetchedAt: new Date().toISOString(),
    summary,
    espana,
    mundo,
    literatura,
  };

  if (espana.length > 0 || mundo.length > 0 || literatura.length > 0) {
    await env.BOT_STATE.put(KV_NEWS_DIGEST_KEY, JSON.stringify(digest));
  }

  return digest;
}

export async function getNewsDigest(env: Env, forceRefresh = false): Promise<DailyNewsDigest> {
  if (!forceRefresh) {
    const raw = await env.BOT_STATE.get(KV_NEWS_DIGEST_KEY);
    if (raw) {
      try {
        const cached = JSON.parse(raw) as DailyNewsDigest;
        const ageMs = Date.now() - Date.parse(cached.fetchedAt);
        if (Number.isFinite(ageMs) && ageMs < CACHE_MAX_AGE_MS) {
          return cached;
        }
      } catch {
        // fall through to refresh
      }
    }
  }

  return refreshDailyNewsDigest(env);
}

function formatSpainTimestamp(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("es-ES", {
    timeZone: "Europe/Madrid",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatBulletList(items: NewsItem[], count: number): string[] {
  return items.slice(0, count).map((item) => {
    const sourceTag = item.source ? ` <i>(${escapeHtml(item.source)})</i>` : "";
    return `• <a href="${escapeHtml(item.link)}">${escapeHtml(item.title)}</a>${sourceTag}`;
  });
}

function newsKeyboard(active: "all" | NewsSection): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [
        {
          text: active === "espana" ? "• 🇪🇸 España •" : "🇪🇸 España",
          callback_data: "news:espana",
        },
        {
          text: active === "mundo" ? "• 🌍 Mundo •" : "🌍 Mundo",
          callback_data: "news:mundo",
        },
        {
          text: active === "literatura" ? "• 📚 Literatura •" : "📚 Literatura",
          callback_data: "news:literatura",
        },
      ],
      [
        ...(active !== "all"
          ? [{ text: "📰 Resumen", callback_data: "news:all" }]
          : []),
        { text: "🔄 Actualizar", callback_data: "news:refresh" },
        { text: "🏠 Menú", callback_data: "menu:home" },
        { text: "✖️ Cerrar", callback_data: "menu:close" },
      ],
    ],
  };
}

export function formatFullNewsView(digest: DailyNewsDigest): {
  text: string;
  keyboard: InlineKeyboardMarkup;
} {
  const lines: string[] = [
    `📰 <b>Resumen de Noticias — ${escapeHtml(formatSpainTimestamp(digest.fetchedAt))}</b>`,
  ];

  if (digest.summary) {
    lines.push("", escapeHtml(digest.summary));
  }

  if (digest.espana.length > 0) {
    lines.push("", "<b>🇪🇸 España</b>", ...formatBulletList(digest.espana, 3));
  }
  if (digest.mundo.length > 0) {
    lines.push("", "<b>🌍 Mundo</b>", ...formatBulletList(digest.mundo, 3));
  }
  if (digest.literatura.length > 0) {
    lines.push("", "<b>📚 Literatura y Libros</b>", ...formatBulletList(digest.literatura, 3));
  }

  if (lines.length === 1) {
    lines.push("", "No pude recopilar titulares en este momento. Pulsa 🔄 Actualizar en unos minutos.");
  }

  return {
    text: lines.join("\n").slice(0, 4000),
    keyboard: newsKeyboard("all"),
  };
}

export function formatSectionNewsView(
  digest: DailyNewsDigest,
  section: NewsSection,
): { text: string; keyboard: InlineKeyboardMarkup } {
  const labels: Record<NewsSection, string> = {
    espana: "🇪🇸 Noticias de España",
    mundo: "🌍 Noticias del Mundo",
    literatura: "📚 Noticias de Literatura y Libros",
  };
  const items = digest[section];
  const lines: string[] = [
    `<b>${labels[section]}</b> · <i>${escapeHtml(formatSpainTimestamp(digest.fetchedAt))}</i>`,
    "",
  ];

  if (items.length === 0) {
    lines.push("No hay titulares disponibles en esta sección ahora mismo.");
  } else {
    lines.push(...formatBulletList(items, 6));
  }

  return {
    text: lines.join("\n").slice(0, 4000),
    keyboard: newsKeyboard(section),
  };
}
