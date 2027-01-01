export interface LibraryBook {
  id: string;
  title: string;
  subtitle?: string;
  author?: string;
  description: string;
  cover?: string;
  category?: string;
  tags?: string[];
  hasAudiobook?: boolean;
  audiobookLabel?: string;
  url: string;
}

interface BooksApiResponse {
  books?: LibraryBook[];
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface SocialLink {
  label: string;
  url: string;
}

/**
 * Copia este archivo como `src/catalog.ts` y rellena tus propios datos y enlaces.
 */
export const LIBRARY_CONFIG = {
  portalName: "Mi Biblioteca",
  portalUrl: "https://tu-biblioteca.pages.dev",
  booksApiUrl: "https://tu-biblioteca.pages.dev/api/books",
  welcomeMessage:
    "📚 <b>Mi Biblioteca — Universo Literario</b>\n\nDescubre todas las novelas, poemarios, cuentos ilustrados y audiolibros interactivos disponibles online.\n\nUsa los botones de abajo para explorar el catálogo:",
  contactMessage:
    "🌐 <b>Contacto y Redes</b>\n\nSigue los nuevos lanzamientos, comparte tus reseñas o visita el portal completo:",
  agoraGroup: {
    url: "https://t.me/+REEMPLAZA_CON_TU_ENLACE_DE_GRUPO",
    buttonLabel: "🏛️ Unirme al grupo de lectura",
    message: "🏛️ <b>Grupo de Lectura</b>\n\nÚnete a nuestra comunidad:",
  },
  socialLinks: [
    {
      label: "🏛️ Grupo de Telegram",
      url: "https://t.me/+REEMPLAZA_CON_TU_ENLACE_DE_GRUPO",
    },
    {
      label: "📚 Portal Biblioteca Web",
      url: "https://tu-biblioteca.pages.dev",
    },
    { label: "📸 Instagram", url: "https://www.instagram.com/tu_usuario/" },
  ] satisfies SocialLink[],
  faqs: [
    {
      id: "como-leer",
      question: "📖 ¿Cómo puedo leer o escuchar los libros?",
      answer:
        "Todos los libros se abren directamente en tu navegador desde el botón «Leer / Escuchar ahora». No necesitas registrarte ni instalar programas.",
    },
    {
      id: "audiolibros",
      question: "🎧 ¿Qué libros tienen audiolibro?",
      answer:
        "Toca «🎧 Audiolibros» en el menú principal para ver la lista filtrada de obras con narración integrada.",
    },
    {
      id: "app-offline",
      question: "📱 ¿Se pueden instalar como app o descargar?",
      answer:
        "Varios títulos funcionan como app web instalable (PWA) y muchos incluyen descarga directa en formato EPUB o PDF desde su propia página.",
    },
  ] satisfies FaqItem[],
};

export async function fetchLibraryBooks(): Promise<LibraryBook[]> {
  try {
    const response = await fetch(LIBRARY_CONFIG.booksApiUrl, {
      cf: { cacheTtl: 300, cacheEverything: true },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = (await response.json()) as BooksApiResponse;
    if (Array.isArray(data.books)) {
      return data.books.filter((book) => Boolean(book?.id && book?.title && book?.url));
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "library_books_fetch_failed",
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }
  return [];
}

export function getBookCategories(books: LibraryBook[]): string[] {
  const seen = new Set<string>();
  for (const book of books) {
    const category = book.category?.trim() || "Otros";
    seen.add(category);
  }
  return [...seen];
}
