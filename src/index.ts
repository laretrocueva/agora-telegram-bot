import {
  fetchMarketNewReleases,
  formatMarketAnnouncement,
  getRegisteredGroups,
  isGroupMuted,
  registerGroup,
  runDailyAnnouncements,
  unregisterGroup,
} from "./announcements";
import {
  LIBRARY_CONFIG,
  fetchLibraryBooks,
  getBookCategories,
  type LibraryBook,
} from "./catalog";
import {
  runPendingMessageCleanup,
  scheduleMessagesForCleanup,
} from "./cleanup";
import {
  generateLiteraryTrivia,
  getDailyLiteraryEphemeris,
  handleGroupReport,
} from "./community";
import {
  answerUserQuestion,
  checkRiddleGuess,
  clearActiveRiddle,
  generateBookRecommendation,
  generateBookSynopsis,
  generateLiteraryDebate,
  generateMicroStory,
  getActiveRiddle,
  getRankingView,
  startBookRiddle,
} from "./fun";
import {
  addBadWord,
  checkGroupMessageFilters,
  cycleRhymeFrequency,
  formatModPanelView,
  getBadWords,
  getGroupModConfig,
  getGroupRules,
  handleCaptchaVerifyCallback,
  handleNewMemberWithCaptcha,
  handleWarnCommand,
  removeBadWord,
  rhymeFrequencyLabel,
  setGroupRules,
  toggleGroupModSetting,
} from "./moderation";
import {
  addCustomRhyme,
  getCustomRhymes,
  maybeReplyWithLiteraryRhyme,
  removeCustomRhyme,
} from "./rhymes";
import {
  formatMonthlyBookPickView,
  getOrCreateMonthlyBookPick,
  runMonthlyBookPickIfFirstOfMonth,
} from "./monthly";
import {
  formatFullNewsView,
  formatSectionNewsView,
  getNewsDigest,
  type NewsSection,
} from "./news";
import {
  formatMorningQuoteMessage,
  generateGoodnightMessage,
  pickNextUniqueQuote,
  runGoodnightIfMidnightMadrid,
  runMorningQuoteIfSevenAmMadrid,
} from "./quotes";
import {
  fetchClassicById,
  searchAllBooks,
  type ClassicBook,
  type UnifiedSearchResult,
} from "./search";
import {
  fetchCityWeatherSummary,
  fetchSpainWeatherSummary,
} from "./weather";
import {
  TelegramClient,
  escapeHtml,
  type InlineKeyboardButton,
  type InlineKeyboardMarkup,
  type TelegramCallbackQuery,
  type TelegramChatMemberUpdated,
  type TelegramMessage,
  type TelegramUpdate,
} from "./telegram";

async function timingSafeStringEqual(expected: string, actual: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [expectedHash, actualHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
    crypto.subtle.digest("SHA-256", encoder.encode(actual)),
  ]);
  return crypto.subtle.timingSafeEqual(expectedHash, actualHash);
}

function mainMenuView(bookCount?: number): { text: string; keyboard: InlineKeyboardMarkup } {
  const countLine =
    typeof bookCount === "number" && bookCount > 0
      ? `\n\n✨ <b>${bookCount} obras</b> disponibles ahora mismo.`
      : "";

  return {
    text: `${LIBRARY_CONFIG.welcomeMessage}${countLine}`,
    keyboard: {
      inline_keyboard: [
        [{ text: "📚 Ver todos los libros", callback_data: "menu:all" }],
        [
          { text: "🔎 Buscar libros", callback_data: "menu:search" },
          { text: "📜 Clásicos gratis", callback_data: "menu:classics" },
        ],
        [
          { text: "🗂️ Por categoría", callback_data: "menu:categories" },
          { text: "🎧 Audiolibros", callback_data: "menu:audio" },
        ],
        [
          { text: "❓ Preguntas frecuentes", callback_data: "menu:faq" },
          { text: "🌐 Redes y contacto", callback_data: "menu:contact" },
        ],
        [
          { text: "👥 Grupo Ágora", callback_data: "menu:agora" },
          { text: "✨ Biblioteca Web", url: LIBRARY_CONFIG.portalUrl },
        ],
        [{ text: "✖️ Cerrar", callback_data: "menu:close" }],
      ],
    },
  };
}

function booksListView(
  title: string,
  subtitle: string,
  books: LibraryBook[],
  backCallback: string,
  sourceTag: string,
): { text: string; keyboard: InlineKeyboardMarkup } {
  if (books.length === 0) {
    return {
      text: `<b>${escapeHtml(title)}</b>\n\nNo se pudieron cargar los libros en este momento. Puedes abrir la biblioteca directamente en la web.`,
      keyboard: {
        inline_keyboard: [
          [{ text: "✨ Abrir Biblioteca Web", url: LIBRARY_CONFIG.portalUrl }],
          [{ text: "🏠 Menú principal", callback_data: "menu:home" }],
        ],
      },
    };
  }

  const rows: InlineKeyboardButton[][] = books.map((book) => {
    const icon = book.hasAudiobook ? "🎧 " : "📖 ";
    return [
      {
        text: `${icon}${book.title}`,
        callback_data: `book:${sourceTag}:${book.id}`.slice(0, 64),
      },
    ];
  });

  const navRow: InlineKeyboardButton[] = [];
  if (backCallback !== "menu:home") {
    navRow.push({ text: "⬅️ Volver", callback_data: backCallback });
  }
  navRow.push({ text: "🏠 Menú", callback_data: "menu:home" });
  navRow.push({ text: "✖️ Cerrar", callback_data: "menu:close" });
  rows.push(navRow);

  return {
    text: `<b>${escapeHtml(title)}</b>\n${escapeHtml(subtitle)}\n\nToca cualquier libro para ver su portada, sinopsis y enlace:`,
    keyboard: { inline_keyboard: rows },
  };
}

function categoriesView(books: LibraryBook[]): {
  text: string;
  keyboard: InlineKeyboardMarkup;
} {
  const categories = getBookCategories(books);
  const rows: InlineKeyboardButton[][] = categories.map((category, index) => {
    const count = books.filter((b) => (b.category?.trim() || "Otros") === category).length;
    return [
      {
        text: `🗂️ ${category} (${count})`,
        callback_data: `cat:${index}`,
      },
    ];
  });

  rows.push([
    { text: "📚 Ver todos", callback_data: "menu:all" },
    { text: "🏠 Menú", callback_data: "menu:home" },
    { text: "✖️ Cerrar", callback_data: "menu:close" },
  ]);

  return {
    text: `🗂️ <b>Categorías de ${escapeHtml(LIBRARY_CONFIG.portalName)}</b>\n\nElige un género para explorar las obras:`,
    keyboard: { inline_keyboard: rows },
  };
}

function bookDetailView(
  book: LibraryBook,
  backCallback: string,
): { text: string; keyboard: InlineKeyboardMarkup } {
  const lines: string[] = [`📖 <b>${escapeHtml(book.title)}</b>`];

  if (book.subtitle) {
    lines.push(`<i>${escapeHtml(book.subtitle)}</i>`);
  }

  const meta: string[] = [];
  if (book.category) meta.push(`🗂️ ${escapeHtml(book.category)}`);
  if (book.hasAudiobook) {
    meta.push(`🎧 ${escapeHtml(book.audiobookLabel || "Audiolibro integrado")}`);
  }
  if (meta.length > 0) {
    lines.push("", meta.join("\n"));
  }

  lines.push("", escapeHtml(book.description));

  if (book.tags && book.tags.length > 0) {
    const hashtags = book.tags
      .slice(0, 5)
      .map((tag) => `#${tag.replace(/[^\p{L}\p{N}]+/gu, "")}`)
      .filter((t) => t.length > 1)
      .join(" ");
    if (hashtags) {
      lines.push("", hashtags);
    }
  }

  // Telegram captions have a 1024-char limit when sent with sendPhoto
  const text = lines.join("\n").slice(0, 1000);

  const ctaLabel = book.hasAudiobook
    ? "📖 Leer / 🎧 Escuchar ahora"
    : "📖 Leer / Abrir ahora";

  const keyboard: InlineKeyboardMarkup = {
    inline_keyboard: [
      [{ text: ctaLabel, url: book.url }],
      [
        { text: "⬅️ Volver", callback_data: backCallback },
        { text: "🏠 Menú", callback_data: "menu:home" },
        { text: "✖️ Cerrar", callback_data: "menu:close" },
      ],
    ],
  };

  return { text, keyboard };
}

function faqListView(): { text: string; keyboard: InlineKeyboardMarkup } {
  const rows: InlineKeyboardButton[][] = LIBRARY_CONFIG.faqs.map((item) => [
    { text: item.question, callback_data: `faq:${item.id}` },
  ]);
  rows.push([
    { text: "🏠 Menú", callback_data: "menu:home" },
    { text: "✖️ Cerrar", callback_data: "menu:close" },
  ]);

  return {
    text: "❓ <b>Preguntas frecuentes</b>\n\nToca una pregunta para ver la respuesta:",
    keyboard: { inline_keyboard: rows },
  };
}

function faqDetailView(faqId: string): {
  text: string;
  keyboard: InlineKeyboardMarkup;
} {
  const faq = LIBRARY_CONFIG.faqs.find((item) => item.id === faqId);
  if (!faq) {
    return faqListView();
  }

  return {
    text: `<b>${escapeHtml(faq.question)}</b>\n\n${escapeHtml(faq.answer)}`,
    keyboard: {
      inline_keyboard: [
        [
          { text: "⬅️ Otras preguntas", callback_data: "menu:faq" },
          { text: "🌐 Redes", callback_data: "menu:contact" },
        ],
        [
          { text: "🏠 Menú", callback_data: "menu:home" },
          { text: "✖️ Cerrar", callback_data: "menu:close" },
        ],
      ],
    },
  };
}

function contactView(): { text: string; keyboard: InlineKeyboardMarkup } {
  const rows: InlineKeyboardButton[][] = LIBRARY_CONFIG.socialLinks.map((link) => [
    { text: link.label, url: link.url },
  ]);
  rows.push([
    { text: "🏠 Menú", callback_data: "menu:home" },
    { text: "✖️ Cerrar", callback_data: "menu:close" },
  ]);

  return {
    text: LIBRARY_CONFIG.contactMessage,
    keyboard: { inline_keyboard: rows },
  };
}

function searchHelpView(): { text: string; keyboard: InlineKeyboardMarkup } {
  return {
    text: [
      "🔎 <b>Buscador de libros</b>",
      "",
      `Puedes buscar tanto en <b>${escapeHtml(LIBRARY_CONFIG.portalName)}</b> como en miles de <b>clásicos gratuitos en español</b> (EPUB y lectura online).`,
      "",
      "• En chat privado: escribe directamente el título, autor o tema (ej. <code>vidrio</code>, <code>crohn</code>, <code>quijote</code>, <code>verne</code>).",
      "• En grupos: usa <code>/buscar palabra</code>.",
    ].join("\n"),
    keyboard: {
      inline_keyboard: [
        [
          { text: "📜 Probar: Quijote", callback_data: "search:quijote" },
          { text: "📜 Probar: Julio Verne", callback_data: "search:verne" },
        ],
        [
          { text: "✨ Probar: Crohn", callback_data: "search:crohn" },
          { text: "✨ Probar: Poesía", callback_data: "search:poesia" },
        ],
        [
          { text: "🏠 Menú", callback_data: "menu:home" },
          { text: "✖️ Cerrar", callback_data: "menu:close" },
        ],
      ],
    },
  };
}

function classicsMenuView(): { text: string; keyboard: InlineKeyboardMarkup } {
  return {
    text: [
      "📜 <b>Clásicos gratuitos en español (Dominio público)</b>",
      "",
      "Descarga gratis en <b>EPUB</b> o lee online obras universales de Project Gutenberg.",
      "",
      "Elige una búsqueda rápida o escribe el título/autor que quieras:",
    ].join("\n"),
    keyboard: {
      inline_keyboard: [
        [
          { text: "⚔️ Cervantes / Quijote", callback_data: "search:cervantes" },
          { text: "🌍 Julio Verne", callback_data: "search:verne" },
        ],
        [
          { text: "🕵️ Sherlock Holmes", callback_data: "search:sherlock" },
          { text: "🌹 Bécquer / Poesía", callback_data: "search:becquer" },
        ],
        [
          { text: "📖 Pérez Galdós", callback_data: "search:galdos" },
          { text: "🦇 Drácula / Terror", callback_data: "search:dracula" },
        ],
        [
          { text: "🏠 Menú", callback_data: "menu:home" },
          { text: "✖️ Cerrar", callback_data: "menu:close" },
        ],
      ],
    },
  };
}

function searchResultsView(result: UnifiedSearchResult): {
  text: string;
  keyboard: InlineKeyboardMarkup;
} {
  const rows: InlineKeyboardButton[][] = [];

  for (const book of result.myBooks.slice(0, 6)) {
    const icon = book.hasAudiobook ? "🎧 " : "✨ ";
    rows.push([
      {
        text: `${icon}${book.title}`,
        callback_data: `book:all:${book.id}`.slice(0, 64),
      },
    ]);
  }

  for (const classic of result.classics.slice(0, 6)) {
    const label = `📜 ${classic.title}`.slice(0, 60);
    rows.push([
      {
        text: label,
        callback_data: `classic:${classic.id}`,
      },
    ]);
  }

  rows.push([
    { text: "🔎 Buscar", callback_data: "menu:search" },
    { text: "🏠 Menú", callback_data: "menu:home" },
    { text: "✖️ Cerrar", callback_data: "menu:close" },
  ]);

  if (result.myBooks.length === 0 && result.classics.length === 0) {
    return {
      text: `🔎 No encontré libros para <b>«${escapeHtml(result.query)}»</b>.\n\nPrueba con otra palabra clave, apellido del autor o un término más corto.`,
      keyboard: { inline_keyboard: rows },
    };
  }

  const summary: string[] = [`🔎 <b>Resultados para «${escapeHtml(result.query)}»</b>`];
  if (result.myBooks.length > 0) {
    summary.push(`✨ <b>${result.myBooks.length}</b> en ${escapeHtml(LIBRARY_CONFIG.portalName)}`);
  }
  if (result.classics.length > 0) {
    summary.push(`📜 <b>${result.classics.length}</b> clásicos gratuitos en español (EPUB / Web)`);
  }
  summary.push("", "Toca un libro para abrirlo o descargarlo:");

  return {
    text: summary.join("\n"),
    keyboard: { inline_keyboard: rows },
  };
}

function classicDetailView(book: ClassicBook): {
  text: string;
  keyboard: InlineKeyboardMarkup;
} {
  const text = [
    `📜 <b>${escapeHtml(book.title)}</b>`,
    `✍️ <b>Autor:</b> ${escapeHtml(book.author)}`,
    "",
    "Obra gratuita de dominio público (Project Gutenberg). Elige cómo quieres leerla o descargarla:",
  ].join("\n");

  return {
    text,
    keyboard: {
      inline_keyboard: [
        [{ text: "📥 Descargar EPUB gratis", url: book.epubUrl }],
        [
          { text: "📖 Leer online", url: book.readOnlineUrl },
          { text: "📚 Más formatos", url: book.pageUrl },
        ],
        [
          { text: "📜 Clásicos", callback_data: "menu:classics" },
          { text: "🏠 Menú", callback_data: "menu:home" },
          { text: "✖️ Cerrar", callback_data: "menu:close" },
        ],
      ],
    },
  };
}

function commandsGuideView(): { text: string; keyboard: InlineKeyboardMarkup } {
  const text = [
    "📋 <b>Comandos disponibles en ÁgoraDeLetras_Bot</b>",
    "",
    "<b>📚 Biblioteca y Libros</b>",
    "• /start — Abre el menú principal interactivo",
    "• /libros — Lista completa de libros en Cloudflare Pages",
    "• /categorias — Explora tus libros por género",
    "• /audiolibros — Filtra los libros con audiolibro integrado",
    "• /buscar <i>texto</i> — Busca en tus libros y clásicos gratis en EPUB",
    "• /clasicos — Accesos rápidos a clásicos gratuitos en español",
    "• /novedades — Muestra la última novedad editorial en venta",
    "• /librodelmes — Lectura recomendada del mes (se publica cada día 1)",
    "",
    "<b>🏛️ Comunidad y Ocio</b>",
    "• /agora — Enlace al grupo Ágora de Letras | Estantería",
    "• /trivia — Lanza un quiz literario interactivo",
    "• /adivina — Adivina el libro por emojis y pista (+10 pts)",
    "• /ranking — Clasificación de lectores del chat",
    "• /recomiendame <i>tema</i> — IA bibliotecaria personalizada",
    "• /sinopsis <i>libro</i> — Ficha rápida sin spoilers de cualquier libro",
    "• /pregunta <i>duda</i> — Asistente IA cultural y general",
    "• /debate — Lanza un tema de debate literario en el grupo",
    "• /microcuento <i>tema</i> (o /cuento) — Crea un cuento completo original",
    "• /efemeride — Un día como hoy en la literatura",
    "• /cita — Genera una cita literaria célebre distinta cada vez",
    "• /noches — Despedida literaria cálida de buenas noches",
    "",
    "<b>🌤️ Día a día</b>",
    "• /tiempo — Resumen del tiempo en España (o <code>/tiempo ciudad</code>)",
    "• /noticias — Resumen diario: España, Mundo y Literatura",
    "",
    "<b>⚙️ Información y Grupos</b>",
    "• /faq — Preguntas frecuentes",
    "• /contacto — Redes sociales y enlaces",
    "• /anuncios — Activa los mensajes diarios automáticos (solo admins)",
    "• /silenciar — Pausa los mensajes automáticos (solo admins)",
    "• /filtros — Captcha Ágora, anti-enlaces, anti-flood y frecuencia de rimas (solo admins)",
    "• /estado — Resumen de estado del bot, anuncios y filtros (solo admins)",
    "• /rima_add, /rima_del, /rimas — Respuestas literarias personalizadas (solo admins)",
    "• /prohibir, /permitir, /palabras — Lista negra de palabras (solo admins)",
    "• /reglas y /setreglas — Normas del grupo (solo admins)",
    "• /cerrar_chat y /abrir_chat — Bloquea o abre el chat (solo admins)",
    "• /warn, /mute, /unmute, /ban — Moderación respondiendo al mensaje (solo admins)",
    "• !reportar o /reportar — Avisa en privado a los admins (responde al mensaje)",
    "• !comandos o /comandos — Muestra esta guía",
  ].join("\n");

  return {
    text,
    keyboard: {
      inline_keyboard: [
        [
          { text: "🏠 Menú principal", callback_data: "menu:home" },
          { text: "✖️ Cerrar", callback_data: "menu:close" },
        ],
      ],
    },
  };
}

function agoraView(): { text: string; keyboard: InlineKeyboardMarkup } {
  return {
    text: `${LIBRARY_CONFIG.agoraGroup.message}\n\n🔗 ${LIBRARY_CONFIG.agoraGroup.url}`,
    keyboard: {
      inline_keyboard: [
        [
          {
            text: LIBRARY_CONFIG.agoraGroup.buttonLabel,
            url: LIBRARY_CONFIG.agoraGroup.url,
          },
        ],
        [
          { text: "🏠 Menú", callback_data: "menu:home" },
          { text: "✖️ Cerrar", callback_data: "menu:close" },
        ],
      ],
    },
  };
}

async function renderTextView(
  telegram: TelegramClient,
  chatId: number,
  message: TelegramMessage | undefined,
  view: { text: string; keyboard: InlineKeyboardMarkup },
): Promise<void> {
  if (message && !message.photo) {
    const edited = await telegram.editMessageText(
      chatId,
      message.message_id,
      view.text,
      view.keyboard,
    );
    if (edited) return;
  }

  if (message?.photo) {
    await telegram.deleteMessage(chatId, message.message_id);
  }
  await telegram.sendMessage(chatId, view.text, view.keyboard);
}

function isGroupChat(chatType: string): boolean {
  return chatType === "group" || chatType === "supergroup";
}

async function handleMyChatMember(
  env: Env,
  event: TelegramChatMemberUpdated,
): Promise<void> {
  if (!isGroupChat(event.chat.type)) return;

  const status = event.new_chat_member.status;
  if (status === "member" || status === "administrator") {
    await registerGroup(env.BOT_STATE, event.chat.id, true);
    console.log(
      JSON.stringify({ message: "group_registered_on_join", chatId: event.chat.id }),
    );
  } else if (status === "left" || status === "kicked") {
    await unregisterGroup(env.BOT_STATE, event.chat.id, false);
    console.log(
      JSON.stringify({ message: "group_unregistered_on_leave", chatId: event.chat.id }),
    );
  }
}

async function handleMessage(
  env: Env,
  ctx: ExecutionContext,
  baseTelegram: TelegramClient,
  message: TelegramMessage,
): Promise<void> {
  const chatId = message.chat.id;
  const inGroup = isGroupChat(message.chat.type);

  if (inGroup) {
    await registerGroup(env.BOT_STATE, chatId, false);

    // 1. Limpieza automática instantánea de mensajes de servicio (entrada/salida)
    if (message.left_chat_member) {
      await baseTelegram.deleteMessage(chatId, message.message_id);
      return;
    }
    if (message.new_chat_members && message.new_chat_members.length > 0) {
      await baseTelegram.deleteMessage(chatId, message.message_id);
      await handleNewMemberWithCaptcha(env, ctx, baseTelegram, message);
      return;
    }

    const moderated = await checkGroupMessageFilters(env, baseTelegram, message);
    if (moderated) {
      return;
    }
  }

  const groupSentIds: number[] = [];
  const telegram = inGroup
    ? new TelegramClient(env.TELEGRAM_BOT_TOKEN, (_cid, mid) => groupSentIds.push(mid))
    : baseTelegram;

  try {
    await dispatchMessageCommand(env, baseTelegram, telegram, message, inGroup);
  } finally {
    if (inGroup && groupSentIds.length > 0) {
      await scheduleMessagesForCleanup(env.BOT_STATE, chatId, groupSentIds);
    }
  }
}

async function dispatchMessageCommand(
  env: Env,
  baseTelegram: TelegramClient,
  telegram: TelegramClient,
  message: TelegramMessage,
  inGroup: boolean,
): Promise<void> {
  const chatId = message.chat.id;

  const rawText = (message.text ?? "").trim();
  const command = rawText.split(/\s+/)[0]?.split("@")[0]?.toLowerCase();

  if (
    command === "!comandos" ||
    command === "!ayuda" ||
    command === "/comandos" ||
    command === "/ayuda" ||
    command === "/help"
  ) {
    const view = commandsGuideView();
    await telegram.sendMessage(chatId, view.text, view.keyboard);
    return;
  }

  if (command === "!reportar" || command === "/reportar") {
    if (!inGroup) {
      await telegram.sendMessage(
        chatId,
        "🚨 El comando <code>!reportar</code> o <code>/reportar</code> se usa dentro de un grupo (respondiendo al mensaje que quieras reportar) para avisar por privado a los administradores.",
      );
      return;
    }
    const reason = rawText.replace(/^[!/]\S+\s*/, "").trim();
    await handleGroupReport(telegram, message, reason);
    return;
  }

  // In groups, check active riddle guesses and optional literary rhymes on non-command messages
  if (inGroup && !command?.startsWith("/")) {
    if (rawText) {
      const solved = await checkRiddleGuess(env, baseTelegram, chatId, message.from, rawText);
      if (!solved) {
        await maybeReplyWithLiteraryRhyme(env, baseTelegram, message);
      }
    }
    return;
  }

  // In private chat, check active riddle first; otherwise treat non-command text as a book search
  if (!inGroup && rawText && !command?.startsWith("/")) {
    const solved = await checkRiddleGuess(env, telegram, chatId, message.from, rawText);
    if (solved) return;
    const result = await searchAllBooks(rawText);
    const view = searchResultsView(result);
    await telegram.sendMessage(chatId, view.text, view.keyboard);
    return;
  }

  switch (command) {
    case "/buscar":
    case "/search": {
      const queryText = rawText.replace(/^\/\S+\s*/, "").trim();
      if (!queryText) {
        const view = searchHelpView();
        await telegram.sendMessage(chatId, view.text, view.keyboard);
        return;
      }
      const result = await searchAllBooks(queryText);
      const view = searchResultsView(result);
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/clasicos":
    case "/clásicos": {
      const view = classicsMenuView();
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/trivia":
    case "/quiz": {
      const trivia = await generateLiteraryTrivia(env);
      await telegram.sendQuizPoll(
        chatId,
        `🏆 ${trivia.question}`,
        trivia.options,
        trivia.correctIndex,
        trivia.explanation,
        false,
      );
      return;
    }
    case "/efemeride":
    case "/efeméride": {
      const text = await getDailyLiteraryEphemeris(env);
      await telegram.sendMessage(chatId, text, {
        inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]],
      });
      return;
    }
    case "/noticias": {
      const arg = rawText
        .replace(/^\/\S+\s*/, "")
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      const digest = await getNewsDigest(env, false);
      const section: NewsSection | null =
        arg === "espana"
          ? "espana"
          : arg === "mundo"
            ? "mundo"
            : arg === "literatura" || arg === "libros"
              ? "literatura"
              : null;
      const view = section
        ? formatSectionNewsView(digest, section)
        : formatFullNewsView(digest);
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/tiempo":
    case "/clima": {
      const cityQuery = rawText.replace(/^\/\S+\s*/, "").trim();
      const weatherText = cityQuery
        ? await fetchCityWeatherSummary(cityQuery)
        : await fetchSpainWeatherSummary(env);
      await telegram.sendMessage(chatId, weatherText);
      return;
    }
    case "/cita": {
      const quote = await pickNextUniqueQuote(env);
      await telegram.sendMessage(chatId, formatMorningQuoteMessage(quote, false));
      return;
    }
    case "/noches": {
      const text = await generateGoodnightMessage(env);
      await telegram.sendMessage(chatId, text);
      return;
    }
    case "/librodelmes": {
      const pick = await getOrCreateMonthlyBookPick(env);
      const view = formatMonthlyBookPickView(pick);
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/novedades": {
      const releases = await fetchMarketNewReleases();
      const latest = releases[0];
      if (!latest) {
        await telegram.sendMessage(
          chatId,
          "No pude consultar las novedades editoriales en este momento. Inténtalo de nuevo en unos minutos.",
        );
        return;
      }
      const card = formatMarketAnnouncement(latest);
      if (latest.cover) {
        const sent = await telegram.sendPhoto(chatId, latest.cover, card.text, card.keyboard);
        if (sent) return;
      }
      await telegram.sendMessage(chatId, card.text, card.keyboard);
      return;
    }
    case "/prohibir": {
      if (!inGroup) return;
      const isAnon = message.sender_chat?.id === chatId;
      const isAdmin =
        isAnon || (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
      if (!isAdmin) {
        await telegram.sendMessage(chatId, "🔒 Solo los administradores pueden gestionar palabras prohibidas.");
        return;
      }
      const word = rawText.replace(/^\/\S+\s*/, "").trim();
      if (word.length < 2) {
        await telegram.sendMessage(chatId, "Uso: <code>/prohibir palabra</code> (mínimo 2 caracteres).");
        return;
      }
      const list = await addBadWord(env.BOT_STATE, chatId, word);
      await telegram.sendMessage(
        chatId,
        `🤬 Palabra añadida a la lista negra. Total bloqueadas: <b>${list.length}</b>.`,
        { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
      );
      return;
    }
    case "/permitir": {
      if (!inGroup) return;
      const isAnon = message.sender_chat?.id === chatId;
      const isAdmin =
        isAnon || (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
      if (!isAdmin) {
        await telegram.sendMessage(chatId, "🔒 Solo los administradores pueden gestionar palabras prohibidas.");
        return;
      }
      const word = rawText.replace(/^\/\S+\s*/, "").trim();
      if (!word) {
        await telegram.sendMessage(chatId, "Uso: <code>/permitir palabra</code>.");
        return;
      }
      const { removed, list } = await removeBadWord(env.BOT_STATE, chatId, word);
      await telegram.sendMessage(
        chatId,
        removed
          ? `✅ Palabra eliminada de la lista negra. Quedan <b>${list.length}</b>.`
          : "ℹ️ Esa palabra no estaba en la lista negra.",
        { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
      );
      return;
    }
    case "/palabras": {
      if (!inGroup) return;
      const isAnon = message.sender_chat?.id === chatId;
      const isAdmin =
        isAnon || (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
      if (!isAdmin) {
        await telegram.sendMessage(chatId, "🔒 Solo los administradores pueden ver la lista negra.");
        return;
      }
      const list = await getBadWords(env.BOT_STATE, chatId);
      await telegram.sendMessage(
        chatId,
        list.length > 0
          ? `🤬 <b>Palabras prohibidas (${list.length}):</b>\n${list.map((w) => `• <code>${escapeHtml(w)}</code>`).join("\n")}\n\nUsa <code>/permitir palabra</code> para quitar una.`
          : "No hay palabras prohibidas configuradas. Usa <code>/prohibir palabra</code> para añadir una.",
        { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
      );
      return;
    }
    case "/reglas":
    case "/rules": {
      if (inGroup) {
        const isAnon = message.sender_chat?.id === chatId;
        const isAdmin =
          isAnon || (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
        if (!isAdmin) {
          await telegram.sendMessage(chatId, "🔒 Solo los administradores pueden publicar las reglas.");
          return;
        }
      }
      const rules = await getGroupRules(env.BOT_STATE, chatId);
      await telegram.sendMessage(chatId, `📋 <b>Normas del grupo</b>\n\n${escapeHtml(rules)}`, {
        inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]],
      });
      return;
    }
    case "/setreglas": {
      if (!inGroup) return;
      const isAnon = message.sender_chat?.id === chatId;
      const isAdmin =
        isAnon || (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
      if (!isAdmin) {
        await telegram.sendMessage(chatId, "🔒 Solo los administradores pueden cambiar las reglas.");
        return;
      }
      const newRules = rawText.replace(/^\/\S+\s*/, "").trim();
      if (newRules.length < 5) {
        await telegram.sendMessage(
          chatId,
          "Uso: <code>/setreglas Escribe aquí las nuevas normas del grupo...</code>",
        );
        return;
      }
      await setGroupRules(env.BOT_STATE, chatId, newRules);
      await telegram.sendMessage(chatId, "✅ Normas del grupo actualizadas. Usa /reglas para verlas.", {
        inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]],
      });
      return;
    }
    case "/cerrar_chat": {
      if (!inGroup) return;
      const isAnon = message.sender_chat?.id === chatId;
      const isAdmin =
        isAnon || (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
      if (!isAdmin) {
        await telegram.sendMessage(chatId, "🔒 Solo los administradores pueden cerrar el chat.");
        return;
      }
      const ok = await telegram.setChatPermissions(chatId, false);
      await telegram.sendMessage(
        chatId,
        ok
          ? "🔒 <b>Chat cerrado temporalmente.</b> Solo los administradores pueden escribir hasta que se use /abrir_chat."
          : "⚠️ No pude cerrar el chat. Comprueba que el bot tenga permisos de administrador para restringir miembros.",
      );
      return;
    }
    case "/abrir_chat": {
      if (!inGroup) return;
      const isAnon = message.sender_chat?.id === chatId;
      const isAdmin =
        isAnon || (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
      if (!isAdmin) {
        await telegram.sendMessage(chatId, "🔒 Solo los administradores pueden abrir el chat.");
        return;
      }
      const ok = await telegram.setChatPermissions(chatId, true);
      await telegram.sendMessage(
        chatId,
        ok
          ? "🔓 <b>¡Chat reabierto!</b> Todos los miembros pueden volver a participar."
          : "⚠️ No pude reabrir el chat. Comprueba los permisos de administrador del bot.",
      );
      return;
    }
    case "/recomiendame":
    case "/recomiéndame": {
      const mood = rawText.replace(/^\/\S+\s*/, "").trim();
      if (!mood) {
        await telegram.sendMessage(
          chatId,
          "🎭 Dime qué te apetece leer, por ejemplo:\n<code>/recomiendame algo corto y emotivo</code>\n<code>/recomiendame fantasía con magia</code>",
        );
        return;
      }
      const view = await generateBookRecommendation(env, mood);
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/adivina": {
      const view = await startBookRiddle(env, chatId);
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/resolver": {
      const guess = rawText.replace(/^\/\S+\s*/, "").trim();
      if (!guess) {
        await telegram.sendMessage(chatId, "Uso: <code>/resolver título del libro</code>.");
        return;
      }
      const solved = await checkRiddleGuess(env, telegram, chatId, message.from, guess);
      if (!solved) {
        await telegram.sendMessage(
          chatId,
          "❌ Todavía no es ese título (o no hay ningún acertijo activo). ¡Sigue intentando o usa /adivina!",
          { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
        );
      }
      return;
    }
    case "/ranking": {
      const view = await getRankingView(env.BOT_STATE, chatId);
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/sinopsis": {
      const bookTitle = rawText.replace(/^\/\S+\s*/, "").trim();
      if (!bookTitle) {
        await telegram.sendMessage(
          chatId,
          "🔍 Dime el título del libro, por ejemplo:\n<code>/sinopsis Cien años de soledad</code>",
        );
        return;
      }
      const view = await generateBookSynopsis(env, bookTitle);
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/pregunta": {
      const question = rawText.replace(/^\/\S+\s*/, "").trim();
      if (!question) {
        await telegram.sendMessage(
          chatId,
          "💬 Escribe tu duda después del comando, por ejemplo:\n<code>/pregunta ¿Qué es el realismo mágico?</code>",
        );
        return;
      }
      const view = await answerUserQuestion(env, question);
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/debate": {
      const view = await generateLiteraryDebate(env);
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/microcuento":
    case "/cuento": {
      const topic = rawText.replace(/^\/\S+\s*/, "").trim();
      const view = await generateMicroStory(env, topic);
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/rima_add": {
      if (!inGroup) return;
      const isAnon = message.sender_chat?.id === chatId;
      const isAdmin =
        isAnon || (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
      if (!isAdmin) {
        await telegram.sendMessage(chatId, "🔒 Solo los administradores pueden añadir rimas personalizadas.");
        return;
      }
      const rest = rawText.replace(/^\/\S+\s*/, "").trim();
      const sep = rest.indexOf("|");
      if (sep === -1) {
        await telegram.sendMessage(
          chatId,
          "Uso: <code>/rima_add palabra | respuesta literaria</code>\nEjemplo: <code>/rima_add cafe | Sin café y sin novela, el alma se desvela.</code>",
        );
        return;
      }
      const trigger = rest.slice(0, sep).trim();
      const reply = rest.slice(sep + 1).trim();
      if (trigger.length < 2 || reply.length < 2) {
        await telegram.sendMessage(chatId, "⚠️ Indica tanto la palabra disparadora como la respuesta separadas por <code>|</code>.");
        return;
      }
      const list = await addCustomRhyme(env.BOT_STATE, chatId, trigger, reply);
      await telegram.sendMessage(
        chatId,
        `🎭 Rima personalizada guardada para <code>${escapeHtml(trigger)}</code> (total: <b>${list.length}</b>).`,
        { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
      );
      return;
    }
    case "/rima_del": {
      if (!inGroup) return;
      const isAnon = message.sender_chat?.id === chatId;
      const isAdmin =
        isAnon || (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
      if (!isAdmin) {
        await telegram.sendMessage(chatId, "🔒 Solo los administradores pueden borrar rimas personalizadas.");
        return;
      }
      const trigger = rawText.replace(/^\/\S+\s*/, "").trim();
      if (!trigger) {
        await telegram.sendMessage(chatId, "Uso: <code>/rima_del palabra</code>.");
        return;
      }
      const { removed, list } = await removeCustomRhyme(env.BOT_STATE, chatId, trigger);
      await telegram.sendMessage(
        chatId,
        removed
          ? `✅ Rima eliminada. Quedan <b>${list.length}</b> personalizadas.`
          : "ℹ️ No encontré ninguna rima personalizada para esa palabra.",
        { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
      );
      return;
    }
    case "/rimas": {
      if (!inGroup) return;
      const isAnon = message.sender_chat?.id === chatId;
      const isAdmin =
        isAnon || (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
      if (!isAdmin) {
        await telegram.sendMessage(chatId, "🔒 Solo los administradores pueden ver la configuración de rimas.");
        return;
      }
      const [config, list] = await Promise.all([
        getGroupModConfig(env.BOT_STATE, chatId),
        getCustomRhymes(env.BOT_STATE, chatId),
      ]);
      const lines = [
        "🎭 <b>Rimas y bromas literarias del grupo</b>",
        `• <b>Frecuencia actual:</b> ${rhymeFrequencyLabel(config.rhymeFrequency)} (cámbiala en /filtros)`,
        "",
      ];
      if (list.length > 0) {
        lines.push(
          `<b>Respuestas personalizadas (${list.length}):</b>`,
          ...list.map((r) => `• <code>${escapeHtml(r.trigger)}</code> → ${escapeHtml(r.reply)}`),
        );
      } else {
        lines.push(
          "No hay disparadores personalizados aún. Añade uno con:\n<code>/rima_add palabra | respuesta</code>",
        );
      }
      await telegram.sendMessage(chatId, lines.join("\n"), {
        inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]],
      });
      return;
    }
    case "/estado": {
      if (inGroup) {
        const isAnon = message.sender_chat?.id === chatId;
        const isAdmin =
          isAnon || (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
        if (!isAdmin) {
          await telegram.sendMessage(
            chatId,
            "🔒 Solo los administradores pueden consultar /estado en el grupo.",
          );
          return;
        }
      }

      const [books, groups, muted, config, badWords, customRhymes] = await Promise.all([
        fetchLibraryBooks(),
        getRegisteredGroups(env.BOT_STATE),
        inGroup ? isGroupMuted(env.BOT_STATE, chatId) : Promise.resolve(false),
        getGroupModConfig(env.BOT_STATE, chatId),
        getBadWords(env.BOT_STATE, chatId),
        getCustomRhymes(env.BOT_STATE, chatId),
      ]);

      const announcementsActive = inGroup && groups.includes(chatId) && !muted;
      const badge = (on: boolean) => (on ? "✅ ON" : "❌ OFF");

      const lines = [
        "📊 <b>Estado de ÁgoraDeLetras_Bot</b>",
        "",
        `📚 <b>Biblioteca Cloudflare Pages:</b> ${books.length} libros sincronizados`,
        `🤖 <b>Workers AI y KV:</b> ✅ Operativos`,
        `🧹 <b>Autolimpieza de comandos:</b> ✅ Cada 5 min (en grupos)`,
      ];

      if (inGroup) {
        lines.push(
          "",
          `📢 <b>Anuncios diarios en este grupo:</b> ${announcementsActive ? "✅ Activados (07:00 · 11:00 · día 1 · 00:00)" : "🔕 Pausados (usa /anuncios)"}`,
          "",
          "<b>🛡️ Moderación y ocio en este grupo:</b>",
          `• Captcha Ágora (25s / 3 intentos): ${badge(config.captcha)}`,
          `• Anti-enlaces: ${badge(config.antiLinks)}`,
          `• Anti-flood: ${badge(config.antiFlood)}`,
          `• Rimas literarias: ${rhymeFrequencyLabel(config.rhymeFrequency)}`,
          `• Palabras prohibidas: <b>${badWords.length}</b>`,
          `• Rimas personalizadas: <b>${customRhymes.length}</b>`,
        );
      } else {
        lines.push(`👥 <b>Grupos registrados para anuncios:</b> ${groups.length}`);
      }

      await telegram.sendMessage(chatId, lines.join("\n"), {
        inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]],
      });
      return;
    }
    case "/filtros": {
      if (!inGroup) {
        await telegram.sendMessage(
          chatId,
          "🛡️ El comando <code>/filtros</code> se usa dentro de un grupo para configurar el Captcha «Ágora», anti-enlaces y anti-flood.",
        );
        return;
      }
      const isAnon = message.sender_chat?.id === chatId;
      const isAdmin =
        isAnon || (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
      if (!isAdmin) {
        await telegram.sendMessage(
          chatId,
          "🔒 Solo los administradores pueden configurar los filtros del grupo.",
        );
        return;
      }
      const config = await getGroupModConfig(env.BOT_STATE, chatId);
      const view = formatModPanelView(config);
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/warn": {
      if (!inGroup) return;
      const isAnon = message.sender_chat?.id === chatId;
      const isAdmin =
        isAnon || (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
      if (!isAdmin) {
        await telegram.sendMessage(chatId, "🔒 Solo los administradores pueden usar /warn.");
        return;
      }
      const reason = rawText.replace(/^\/\S+\s*/, "").trim();
      await handleWarnCommand(env, telegram, message, reason);
      return;
    }
    case "/mute": {
      if (!inGroup) return;
      const isAnon = message.sender_chat?.id === chatId;
      const isAdmin =
        isAnon || (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
      if (!isAdmin) {
        await telegram.sendMessage(chatId, "🔒 Solo los administradores pueden usar /mute.");
        return;
      }
      const target = message.reply_to_message?.from;
      if (!target || target.is_bot) {
        await telegram.sendMessage(
          chatId,
          "⚠️ Responde al mensaje del usuario con <code>/mute [minutos]</code> (por defecto 60 min).",
        );
        return;
      }
      const minsArg = Number(rawText.replace(/^\/\S+\s*/, "").trim());
      const mins = Number.isFinite(minsArg) && minsArg >= 1 && minsArg <= 43200 ? Math.floor(minsArg) : 60;
      const untilUnix = Math.floor(Date.now() / 1000) + mins * 60;
      await telegram.restrictChatMember(chatId, target.id, false, untilUnix);
      await telegram.sendMessage(
        chatId,
        `🔇 <b>${escapeHtml(target.first_name)}</b> ha sido silenciado durante <b>${mins} minutos</b>.`,
      );
      return;
    }
    case "/unmute": {
      if (!inGroup) return;
      const isAnon = message.sender_chat?.id === chatId;
      const isAdmin =
        isAnon || (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
      if (!isAdmin) {
        await telegram.sendMessage(chatId, "🔒 Solo los administradores pueden usar /unmute.");
        return;
      }
      const target = message.reply_to_message?.from;
      if (!target || target.is_bot) {
        await telegram.sendMessage(
          chatId,
          "⚠️ Responde al mensaje del usuario con <code>/unmute</code>.",
        );
        return;
      }
      await telegram.restrictChatMember(chatId, target.id, true);
      await telegram.sendMessage(
        chatId,
        `🔊 <b>${escapeHtml(target.first_name)}</b> ya puede volver a escribir en el grupo.`,
      );
      return;
    }
    case "/ban": {
      if (!inGroup) return;
      const isAnon = message.sender_chat?.id === chatId;
      const isAdmin =
        isAnon || (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
      if (!isAdmin) {
        await telegram.sendMessage(chatId, "🔒 Solo los administradores pueden usar /ban.");
        return;
      }
      const target = message.reply_to_message?.from;
      if (!target || target.is_bot) {
        await telegram.sendMessage(
          chatId,
          "⚠️ Responde al mensaje del usuario que quieres expulsar con <code>/ban</code>.",
        );
        return;
      }
      await telegram.banChatMember(chatId, target.id);
      await telegram.sendMessage(
        chatId,
        `⛔ <b>${escapeHtml(target.first_name)}</b> ha sido expulsado del grupo.`,
      );
      return;
    }
    case "/anuncios": {
      if (!inGroup) {
        await telegram.sendMessage(
          chatId,
          "📢 Los anuncios diarios de libros nuevos se publican automáticamente en los <b>grupos</b> donde añadas este bot (cada día a las 07:00, 11:00 y 00:00 hora España).",
        );
        return;
      }
      const isAnonGroupAdmin = message.sender_chat?.id === chatId;
      const isAdmin =
        isAnonGroupAdmin ||
        (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
      if (!isAdmin) {
        await telegram.sendMessage(
          chatId,
          "🔒 Solo los administradores de este grupo pueden activar o desactivar los anuncios automáticos.",
        );
        return;
      }
      await registerGroup(env.BOT_STATE, chatId, true);
      await telegram.sendMessage(
        chatId,
        `✅ <b>Anuncios diarios activados en este grupo.</b>\n\n• ☀️ <b>07:00 (hora España):</b> Buenos días con una cita literaria nueva y el tiempo en España.\n• 📚 <b>11:00 (hora España):</b> Nuevos libros de ${escapeHtml(LIBRARY_CONFIG.portalName)} y novedad editorial del día.\n• 🌟 <b>Día 1 de cada mes (11:00):</b> Libro recomendado del mes en español.\n• 🌙 <b>00:00 (hora España):</b> Buenas noches con un fragmento literario o texto cálido.\n\nSi alguna vez quieres pausarlos, usa /silenciar.`,
      );
      return;
    }
    case "/silenciar": {
      if (!inGroup) {
        await telegram.sendMessage(
          chatId,
          "Este comando sirve para pausar los anuncios automáticos dentro de un grupo.",
        );
        return;
      }
      const isAnonGroupAdmin = message.sender_chat?.id === chatId;
      const isAdmin =
        isAnonGroupAdmin ||
        (message.from ? await telegram.isGroupAdmin(chatId, message.from.id) : false);
      if (!isAdmin) {
        await telegram.sendMessage(
          chatId,
          "🔒 Solo los administradores de este grupo pueden pausar los anuncios automáticos.",
        );
        return;
      }
      await unregisterGroup(env.BOT_STATE, chatId, true);
      await telegram.sendMessage(
        chatId,
        "🔕 Anuncios diarios pausados en este grupo. Cuando quieras reactivarlos, escribe /anuncios.",
      );
      return;
    }
    case "/libros":
    case "/catalogo": {
      const books = await fetchLibraryBooks();
      const view = booksListView(
        `📚 Todos los libros (${books.length})`,
        "Colección completa en Cloudflare Pages.",
        books,
        "menu:home",
        "all",
      );
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/categorias": {
      const books = await fetchLibraryBooks();
      const view = categoriesView(books);
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/audiolibros": {
      const books = (await fetchLibraryBooks()).filter((b) => b.hasAudiobook);
      const view = booksListView(
        `🎧 Audiolibros (${books.length})`,
        "Obras con narración integrada para escuchar capítulo a capítulo.",
        books,
        "menu:home",
        "audio",
      );
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/faq":
    case "/preguntas": {
      const view = faqListView();
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/agora":
    case "/ágora": {
      const view = agoraView();
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/contacto": {
      const view = contactView();
      await telegram.sendMessage(chatId, view.text, view.keyboard);
      return;
    }
    case "/start":
    case "/menu":
    case "/help":
    default: {
      const books = await fetchLibraryBooks();
      const view = mainMenuView(books.length);
      await telegram.sendMessage(chatId, view.text, view.keyboard);
    }
  }
}

async function handleCallbackQuery(
  env: Env,
  telegram: TelegramClient,
  query: TelegramCallbackQuery,
): Promise<void> {
  const chatId = query.message?.chat.id;
  const data = query.data ?? "";

  if (data.startsWith("verify:")) {
    const targetUserId = Number(data.slice("verify:".length));
    if (Number.isInteger(targetUserId)) {
      await handleCaptchaVerifyCallback(env, telegram, query, targetUserId);
      return;
    }
  }

  if (
    data === "mod:captcha" ||
    data === "mod:antiLinks" ||
    data === "mod:antiFlood" ||
    data === "mod:rhymeFrequency"
  ) {
    if (!chatId) {
      await telegram.answerCallbackQuery(query.id);
      return;
    }
    const isAdmin = await telegram.isGroupAdmin(chatId, query.from.id);
    if (!isAdmin) {
      await telegram.answerCallbackQuery(
        query.id,
        "🔒 Solo los administradores pueden cambiar los filtros.",
      );
      return;
    }
    await telegram.answerCallbackQuery(query.id);
    const updated =
      data === "mod:rhymeFrequency"
        ? await cycleRhymeFrequency(env.BOT_STATE, chatId)
        : await toggleGroupModSetting(
            env.BOT_STATE,
            chatId,
            data.slice("mod:".length) as "captcha" | "antiLinks" | "antiFlood",
          );
    await renderTextView(telegram, chatId, query.message, formatModPanelView(updated));
    return;
  }

  await telegram.answerCallbackQuery(query.id);

  if (!chatId) {
    return;
  }

  if (data === "riddle:hint") {
    const riddle = await getActiveRiddle(env.BOT_STATE, chatId);
    if (!riddle) {
      await telegram.sendMessage(chatId, "No hay ningún acertijo activo ahora. Usa /adivina para empezar uno.");
      return;
    }
    await telegram.sendMessage(
      chatId,
      `💡 <b>Pista extra:</b> ${escapeHtml(riddle.extraHint)}`,
      { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
    );
    return;
  }

  if (data === "riddle:reveal") {
    const riddle = await getActiveRiddle(env.BOT_STATE, chatId);
    if (!riddle) return;
    await clearActiveRiddle(env.BOT_STATE, chatId);
    await telegram.sendMessage(
      chatId,
      `🏳️ <b>La respuesta era:</b> 📖 <b>${escapeHtml(riddle.title)}</b> — ${escapeHtml(riddle.author)}.\n\nUsa /adivina para otro reto.`,
      { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
    );
    return;
  }

  if (data === "menu:close") {
    if (query.message) {
      const deleted = await telegram.deleteMessage(chatId, query.message.message_id);
      if (!deleted && !query.message.photo) {
        await telegram.editMessageText(chatId, query.message.message_id, "<i>Menú cerrado.</i>");
      }
    }
    return;
  }

  if (data === "menu:home") {
    const books = await fetchLibraryBooks();
    await renderTextView(telegram, chatId, query.message, mainMenuView(books.length));
    return;
  }

  if (data === "menu:all") {
    const books = await fetchLibraryBooks();
    const view = booksListView(
      `📚 Todos los libros (${books.length})`,
      "Colección completa en Cloudflare Pages.",
      books,
      "menu:home",
      "all",
    );
    await renderTextView(telegram, chatId, query.message, view);
    return;
  }

  if (data === "menu:categories") {
    const books = await fetchLibraryBooks();
    await renderTextView(telegram, chatId, query.message, categoriesView(books));
    return;
  }

  if (data === "menu:audio") {
    const books = (await fetchLibraryBooks()).filter((b) => b.hasAudiobook);
    const view = booksListView(
      `🎧 Audiolibros (${books.length})`,
      "Obras con narración integrada para escuchar capítulo a capítulo.",
      books,
      "menu:home",
      "audio",
    );
    await renderTextView(telegram, chatId, query.message, view);
    return;
  }

  if (data === "menu:search") {
    await renderTextView(telegram, chatId, query.message, searchHelpView());
    return;
  }

  if (data === "menu:classics") {
    await renderTextView(telegram, chatId, query.message, classicsMenuView());
    return;
  }

  if (data.startsWith("search:")) {
    const queryText = data.slice("search:".length).trim();
    const result = await searchAllBooks(queryText);
    await renderTextView(telegram, chatId, query.message, searchResultsView(result));
    return;
  }

  if (data.startsWith("classic:")) {
    const classicId = data.slice("classic:".length).trim();
    const book = await fetchClassicById(classicId);
    if (!book) {
      await renderTextView(telegram, chatId, query.message, classicsMenuView());
      return;
    }
    const view = classicDetailView(book);
    if (query.message) {
      await telegram.deleteMessage(chatId, query.message.message_id);
    }
    const sent = await telegram.sendPhoto(chatId, book.coverUrl, view.text, view.keyboard);
    if (!sent) {
      await telegram.sendMessage(chatId, view.text, view.keyboard);
    }
    return;
  }

  if (data === "news:all" || data === "news:refresh") {
    const digest = await getNewsDigest(env, data === "news:refresh");
    await renderTextView(telegram, chatId, query.message, formatFullNewsView(digest));
    return;
  }

  if (data === "news:espana" || data === "news:mundo" || data === "news:literatura") {
    const section = data.slice("news:".length) as NewsSection;
    const digest = await getNewsDigest(env, false);
    await renderTextView(
      telegram,
      chatId,
      query.message,
      formatSectionNewsView(digest, section),
    );
    return;
  }

  if (data === "menu:faq") {
    await renderTextView(telegram, chatId, query.message, faqListView());
    return;
  }

  if (data === "menu:agora") {
    await renderTextView(telegram, chatId, query.message, agoraView());
    return;
  }

  if (data === "menu:contact") {
    await renderTextView(telegram, chatId, query.message, contactView());
    return;
  }

  if (data.startsWith("cat:")) {
    const index = Number(data.slice("cat:".length));
    const books = await fetchLibraryBooks();
    const categories = getBookCategories(books);
    const category = Number.isInteger(index) ? categories[index] : undefined;

    if (!category) {
      await renderTextView(telegram, chatId, query.message, categoriesView(books));
      return;
    }

    const filtered = books.filter((b) => (b.category?.trim() || "Otros") === category);
    const view = booksListView(
      `🗂️ ${category} (${filtered.length})`,
      `Libros disponibles en la categoría ${category}.`,
      filtered,
      "menu:categories",
      `c${index}`,
    );
    await renderTextView(telegram, chatId, query.message, view);
    return;
  }

  if (data.startsWith("book:")) {
    const rest = data.slice("book:".length);
    const sep = rest.indexOf(":");
    const sourceTag = sep === -1 ? "all" : rest.slice(0, sep);
    const bookId = sep === -1 ? rest : rest.slice(sep + 1);

    const books = await fetchLibraryBooks();
    const book = books.find((b) => b.id === bookId);

    if (!book) {
      const view = booksListView(
        `📚 Todos los libros (${books.length})`,
        "Colección completa en Cloudflare Pages.",
        books,
        "menu:home",
        "all",
      );
      await renderTextView(telegram, chatId, query.message, view);
      return;
    }

    let backCallback = "menu:all";
    if (sourceTag === "audio") {
      backCallback = "menu:audio";
    } else if (sourceTag.startsWith("c")) {
      backCallback = `cat:${sourceTag.slice(1)}`;
    }

    const view = bookDetailView(book, backCallback);
    if (book.cover) {
      if (query.message) {
        await telegram.deleteMessage(chatId, query.message.message_id);
      }
      const sent = await telegram.sendPhoto(chatId, book.cover, view.text, view.keyboard);
      if (!sent) {
        await telegram.sendMessage(chatId, view.text, view.keyboard);
      }
      return;
    }

    await renderTextView(telegram, chatId, query.message, view);
    return;
  }

  if (data.startsWith("faq:")) {
    const faqId = data.slice("faq:".length);
    await renderTextView(telegram, chatId, query.message, faqDetailView(faqId));
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/") {
      return Response.json({
        status: "ok",
        bot: LIBRARY_CONFIG.portalName,
        source: LIBRARY_CONFIG.booksApiUrl,
      });
    }

    if (request.method !== "POST" || url.pathname !== "/webhook") {
      return new Response("Not Found", { status: 404 });
    }

    if (env.TELEGRAM_WEBHOOK_SECRET) {
      const incomingSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
      const isValid = await timingSafeStringEqual(env.TELEGRAM_WEBHOOK_SECRET, incomingSecret);
      if (!isValid) {
        console.warn(JSON.stringify({ message: "invalid_webhook_secret" }));
        return new Response("Unauthorized", { status: 401 });
      }
    }

    let update: TelegramUpdate;
    try {
      update = (await request.json()) as TelegramUpdate;
    } catch {
      return new Response("Bad Request", { status: 400 });
    }

    const telegram = new TelegramClient(env.TELEGRAM_BOT_TOKEN);

    console.log(
      JSON.stringify({
        message: "telegram_update_received",
        updateId: update.update_id,
        hasMessage: Boolean(update.message),
        hasCallbackQuery: Boolean(update.callback_query),
      }),
    );

    const work = (async () => {
      try {
        if (update.my_chat_member) {
          await handleMyChatMember(env, update.my_chat_member);
        } else if (update.callback_query) {
          await handleCallbackQuery(env, telegram, update.callback_query);
        } else if (update.message) {
          await handleMessage(env, ctx, telegram, update.message);
        }
      } catch (error) {
        console.error(
          JSON.stringify({
            message: "update_handler_failed",
            updateId: update.update_id,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      }
    })();

    ctx.waitUntil(work);
    return new Response("OK", { status: 200 });
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      Promise.all([
        runPendingMessageCleanup(env),
        runMorningQuoteIfSevenAmMadrid(env),
        runDailyAnnouncements(env),
        runMonthlyBookPickIfFirstOfMonth(env),
        runGoodnightIfMidnightMadrid(env),
      ]),
    );
  },
} satisfies ExportedHandler<Env>;
