import { fetchLibraryBooks, type LibraryBook } from "./catalog";

export interface ClassicBook {
  id: string;
  title: string;
  author: string;
  coverUrl: string;
  epubUrl: string;
  readOnlineUrl: string;
  pageUrl: string;
}

export interface UnifiedSearchResult {
  query: string;
  myBooks: LibraryBook[];
  classics: ClassicBook[];
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function decodeXmlEntities(text: string): string {
  return text
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&apos;", "'");
}

function buildClassicFromId(id: string, title: string, author: string): ClassicBook {
  return {
    id,
    title: title.replace(/\s*\(Spanish\)\s*$/i, "").trim(),
    author: author.trim() || "Dominio público",
    coverUrl: `https://www.gutenberg.org/cache/epub/${id}/pg${id}.cover.medium.jpg`,
    epubUrl: `https://www.gutenberg.org/ebooks/${id}.epub3.images`,
    readOnlineUrl: `https://www.gutenberg.org/ebooks/${id}.html.images`,
    pageUrl: `https://www.gutenberg.org/ebooks/${id}`,
  };
}

function parseOpdsEntries(xml: string, limit: number): ClassicBook[] {
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
  const results: ClassicBook[] = [];

  for (const entry of entries) {
    const idMatch = entry.match(/\/ebooks\/(\d+)\.opds/);
    const titleMatch = entry.match(/<title[^>]*>([\s\S]*?)<\/title>/);
    if (!idMatch || !titleMatch) continue;

    const contentMatch = entry.match(/<content[^>]*>([\s\S]*?)<\/content>/);
    const id = idMatch[1];
    const title = decodeXmlEntities(titleMatch[1].trim());
    const author = contentMatch ? decodeXmlEntities(contentMatch[1].trim()) : "Dominio público";

    results.push(buildClassicFromId(id, title, author));
    if (results.length >= limit) break;
  }

  return results;
}

export async function searchSpanishClassics(query: string, limit = 6): Promise<ClassicBook[]> {
  const cleaned = query.trim();
  if (!cleaned) return [];

  const encoded = encodeURIComponent(`${cleaned} l.es`);
  const url = `https://www.gutenberg.org/ebooks/search.opds/?query=${encoded}`;

  try {
    const response = await fetch(url, {
      cf: { cacheTtl: 1800, cacheEverything: true },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const xml = await response.text();
    return parseOpdsEntries(xml, limit);
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "gutenberg_search_failed",
        query: cleaned,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return [];
  }
}

export async function fetchClassicById(id: string): Promise<ClassicBook | null> {
  if (!/^\d+$/.test(id)) return null;
  const url = `https://www.gutenberg.org/ebooks/${id}.opds`;
  try {
    const response = await fetch(url, {
      cf: { cacheTtl: 86400, cacheEverything: true },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      return buildClassicFromId(id, `Libro clásico #${id}`, "Project Gutenberg");
    }
    const xml = await response.text();
    const titleMatch = xml.match(/<title[^>]*>([\s\S]*?)<\/title>/);
    const authorMatch = xml.match(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/);
    const title = titleMatch ? decodeXmlEntities(titleMatch[1].trim()) : `Libro clásico #${id}`;
    const author = authorMatch ? decodeXmlEntities(authorMatch[1].trim()) : "Dominio público";
    return buildClassicFromId(id, title, author);
  } catch {
    return buildClassicFromId(id, `Libro clásico #${id}`, "Project Gutenberg");
  }
}

export async function searchAllBooks(query: string): Promise<UnifiedSearchResult> {
  const cleaned = query.trim();
  const normQuery = normalize(cleaned);
  const terms = normQuery.split(/\s+/).filter((t) => t.length >= 2);

  const [libraryBooks, classics] = await Promise.all([
    fetchLibraryBooks(),
    searchSpanishClassics(cleaned, 6),
  ]);

  const myBooks = libraryBooks.filter((book) => {
    const haystack = normalize(
      [
        book.title,
        book.subtitle ?? "",
        book.description,
        book.category ?? "",
        book.author ?? "",
        ...(book.tags ?? []),
      ].join(" "),
    );
    if (haystack.includes(normQuery)) return true;
    return terms.length > 0 && terms.every((term) => haystack.includes(term));
  });

  return { query: cleaned, myBooks, classics };
}
