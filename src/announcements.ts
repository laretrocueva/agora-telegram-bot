import { LIBRARY_CONFIG, fetchLibraryBooks, type LibraryBook } from "./catalog";
import { refreshDailyNewsDigest } from "./news";
import { TelegramClient, escapeHtml, type InlineKeyboardMarkup } from "./telegram";

export interface MarketBook {
  id: string;
  title: string;
  author: string;
  releaseDate: string;
  genres: string[];
  cover?: string;
  url: string;
}

interface AppleBooksFeedResponse {
  feed?: {
    results?: Array<{
      id?: string;
      name?: string;
      artistName?: string;
      releaseDate?: string;
      artworkUrl100?: string;
      url?: string;
      genres?: Array<{ name?: string }>;
    }>;
  };
}

const KV_GROUPS_KEY = "registered_groups";
const KV_MUTED_GROUPS_KEY = "muted_groups";
const KV_LIBRARY_IDS_KEY = "announced_library_ids";
const KV_MARKET_IDS_KEY = "announced_market_ids";
const KV_LAST_DAILY_BOOKS_DATE_KEY = "last_daily_books_date";
const APPLE_BOOKS_FEED_URL =
  "https://rss.marketingtools.apple.com/api/v2/es/books/top-paid/25/books.json";

async function readJsonArray<T>(kv: KVNamespace, key: string): Promise<T[] | null> {
  const raw = await kv.get(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : null;
  } catch {
    return null;
  }
}

export async function getRegisteredGroups(kv: KVNamespace): Promise<number[]> {
  return (await readJsonArray<number>(kv, KV_GROUPS_KEY)) ?? [];
}

export async function isGroupMuted(kv: KVNamespace, chatId: number): Promise<boolean> {
  const muted = (await readJsonArray<number>(kv, KV_MUTED_GROUPS_KEY)) ?? [];
  return muted.includes(chatId);
}

export async function registerGroup(
  kv: KVNamespace,
  chatId: number,
  forceUnmute = false,
): Promise<boolean> {
  if (forceUnmute) {
    const muted = (await readJsonArray<number>(kv, KV_MUTED_GROUPS_KEY)) ?? [];
    if (muted.includes(chatId)) {
      await kv.put(KV_MUTED_GROUPS_KEY, JSON.stringify(muted.filter((id) => id !== chatId)));
    }
  } else if (await isGroupMuted(kv, chatId)) {
    return false;
  }

  const groups = await getRegisteredGroups(kv);
  if (!groups.includes(chatId)) {
    groups.push(chatId);
    await kv.put(KV_GROUPS_KEY, JSON.stringify(groups));
    return true;
  }
  return false;
}

export async function unregisterGroup(
  kv: KVNamespace,
  chatId: number,
  markMuted = false,
): Promise<void> {
  const groups = await getRegisteredGroups(kv);
  if (groups.includes(chatId)) {
    await kv.put(KV_GROUPS_KEY, JSON.stringify(groups.filter((id) => id !== chatId)));
  }

  if (markMuted) {
    const muted = (await readJsonArray<number>(kv, KV_MUTED_GROUPS_KEY)) ?? [];
    if (!muted.includes(chatId)) {
      muted.push(chatId);
      await kv.put(KV_MUTED_GROUPS_KEY, JSON.stringify(muted));
    }
  }
}

export async function fetchMarketNewReleases(): Promise<MarketBook[]> {
  try {
    const response = await fetch(APPLE_BOOKS_FEED_URL, {
      cf: { cacheTtl: 1800, cacheEverything: true },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = (await response.json()) as AppleBooksFeedResponse;
    const items = data.feed?.results ?? [];

    return items
      .filter((item) => Boolean(item.id && item.name && item.url))
      .map((item) => {
        const highResCover = item.artworkUrl100
          ? item.artworkUrl100.replace(/\/\d+x\d+bb\.\w+$/, "/600x900bb.jpg")
          : undefined;
        return {
          id: String(item.id),
          title: item.name ?? "",
          author: item.artistName ?? "Autor desconocido",
          releaseDate: item.releaseDate ?? "",
          genres: (item.genres ?? [])
            .map((g) => g.name ?? "")
            .filter((name) => Boolean(name && name.toLowerCase() !== "libros")),
          cover: highResCover,
          url: item.url ?? "",
        };
      })
      .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "market_books_fetch_failed",
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return [];
  }
}

export function formatLibraryAnnouncement(book: LibraryBook): {
  text: string;
  keyboard: InlineKeyboardMarkup;
} {
  const lines = [
    `🎉 <b>¡Nuevo libro en ${escapeHtml(LIBRARY_CONFIG.portalName)}!</b>`,
    "",
    `📖 <b>${escapeHtml(book.title)}</b>`,
  ];
  if (book.subtitle) {
    lines.push(`<i>${escapeHtml(book.subtitle)}</i>`);
  }
  if (book.category) {
    lines.push("", `🗂️ ${escapeHtml(book.category)}`);
  }
  if (book.hasAudiobook) {
    lines.push(`🎧 ${escapeHtml(book.audiobookLabel || "Audiolibro integrado")}`);
  }
  lines.push("", escapeHtml(book.description));

  return {
    text: lines.join("\n").slice(0, 1000),
    keyboard: {
      inline_keyboard: [
        [
          {
            text: book.hasAudiobook ? "📖 Leer / 🎧 Escuchar ahora" : "📖 Leer ahora",
            url: book.url,
          },
        ],
      ],
    },
  };
}

export function formatMarketAnnouncement(book: MarketBook): {
  text: string;
  keyboard: InlineKeyboardMarkup;
} {
  const lines = [
    "🆕 <b>Novedad literaria en venta</b>",
    "",
    `📖 <b>${escapeHtml(book.title)}</b>`,
    `✍️ <b>Autor:</b> ${escapeHtml(book.author)}`,
  ];
  if (book.genres.length > 0) {
    lines.push(`🗂️ <b>Género:</b> ${escapeHtml(book.genres.slice(0, 2).join(" · "))}`);
  }
  if (book.releaseDate) {
    lines.push(`📅 <b>Publicación:</b> ${escapeHtml(book.releaseDate)}`);
  }

  return {
    text: lines.join("\n").slice(0, 1000),
    keyboard: {
      inline_keyboard: [[{ text: "🛒 Ver libro / Dónde conseguirlo", url: book.url }]],
    },
  };
}

async function sendBookCard(
  telegram: TelegramClient,
  chatId: number,
  cover: string | undefined,
  text: string,
  keyboard: InlineKeyboardMarkup,
): Promise<void> {
  if (cover) {
    const sent = await telegram.sendPhoto(chatId, cover, text, keyboard);
    if (sent) return;
  }
  await telegram.sendMessage(chatId, text, keyboard);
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

export async function runDailyAnnouncements(env: Env): Promise<void> {
  const { dateKey, hour } = getMadridDateAndHour(new Date());
  if (hour !== "11") {
    return;
  }

  const kv = env.BOT_STATE;
  const lastDate = await kv.get(KV_LAST_DAILY_BOOKS_DATE_KEY);
  if (lastDate === dateKey) {
    return;
  }
  await kv.put(KV_LAST_DAILY_BOOKS_DATE_KEY, dateKey);

  const telegram = new TelegramClient(env.TELEGRAM_BOT_TOKEN);

  const [groups, libraryBooks, marketBooks] = await Promise.all([
    getRegisteredGroups(kv),
    fetchLibraryBooks(),
    fetchMarketNewReleases(),
    refreshDailyNewsDigest(env),
  ]);

  // 1. Check new books in the configured Cloudflare Pages library
  const knownLibraryIds = await readJsonArray<string>(kv, KV_LIBRARY_IDS_KEY);
  const newLibraryBooks: LibraryBook[] = [];

  if (knownLibraryIds === null) {
    // First run: seed existing books so we don't flood the group with old titles
    if (libraryBooks.length > 0) {
      await kv.put(
        KV_LIBRARY_IDS_KEY,
        JSON.stringify(libraryBooks.map((book) => book.id)),
      );
    }
  } else {
    const knownSet = new Set(knownLibraryIds);
    for (const book of libraryBooks) {
      if (!knownSet.has(book.id)) {
        newLibraryBooks.push(book);
        knownSet.add(book.id);
      }
    }
    if (newLibraryBooks.length > 0) {
      await kv.put(KV_LIBRARY_IDS_KEY, JSON.stringify([...knownSet]));
    }
  }

  // 2. Pick 1 fresh general book release on sale in Spain
  const announcedMarketIds = (await readJsonArray<string>(kv, KV_MARKET_IDS_KEY)) ?? [];
  const marketSet = new Set(announcedMarketIds);
  const nextMarketBook = marketBooks.find((book) => !marketSet.has(book.id));

  if (groups.length === 0) {
    console.log(
      JSON.stringify({
        message: "daily_announcements_skipped_no_groups",
        newLibraryCount: newLibraryBooks.length,
        hasMarketBook: Boolean(nextMarketBook),
      }),
    );
    return;
  }

  for (const book of newLibraryBooks) {
    const card = formatLibraryAnnouncement(book);
    for (const chatId of groups) {
      await sendBookCard(telegram, chatId, book.cover, card.text, card.keyboard);
    }
  }

  if (nextMarketBook) {
    const card = formatMarketAnnouncement(nextMarketBook);
    for (const chatId of groups) {
      await sendBookCard(telegram, chatId, nextMarketBook.cover, card.text, card.keyboard);
    }
    announcedMarketIds.push(nextMarketBook.id);
    await kv.put(KV_MARKET_IDS_KEY, JSON.stringify(announcedMarketIds.slice(-300)));
  }

  console.log(
    JSON.stringify({
      message: "daily_announcements_completed",
      groupCount: groups.length,
      libraryAnnounced: newLibraryBooks.map((b) => b.id),
      marketAnnounced: nextMarketBook?.id ?? null,
    }),
  );
}
