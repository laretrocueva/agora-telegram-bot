import { LIBRARY_CONFIG } from "./catalog";
import {
  TelegramClient,
  escapeHtml,
  type InlineKeyboardMarkup,
  type TelegramCallbackQuery,
  type TelegramMessage,
  type TelegramUser,
} from "./telegram";

export type RhymeFrequency = "off" | "low" | "medium" | "high";

export interface GroupModConfig {
  captcha: boolean;
  antiLinks: boolean;
  antiFlood: boolean;
  rhymeFrequency: RhymeFrequency;
}

const DEFAULT_MOD_CONFIG: GroupModConfig = {
  captcha: true,
  antiLinks: true,
  antiFlood: true,
  rhymeFrequency: "low",
};

const KV_MOD_CONFIG_PREFIX = "group_mod_";
const KV_WARN_PREFIX = "group_warn_";
const KV_FLOOD_PREFIX = "group_flood_";
const KV_BADWORDS_PREFIX = "group_badwords_";
const KV_RULES_PREFIX = "group_rules_";
const KV_CAPTCHA_PENDING_PREFIX = "captcha_pending_";
const KV_CAPTCHA_FAILS_PREFIX = "captcha_fails_";
const CAPTCHA_TIMEOUT_MS = 25_000;
const CAPTCHA_MAX_ATTEMPTS = 3;

const DEFAULT_GROUP_RULES = [
  "1️⃣ Respeto ante todo hacia todos los lectores y autores.",
  "2️⃣ Prohibido el spam, la autopromoción no autorizada y los enlaces externos.",
  "3️⃣ Mantén un ambiente agradable, constructivo y libre de spoilers sin avisar.",
  "4️⃣ Usa !reportar respondiendo a un mensaje si detectas spam o mala conducta.",
].join("\n");

export async function getGroupModConfig(
  kv: KVNamespace,
  chatId: number,
): Promise<GroupModConfig> {
  const raw = await kv.get(`${KV_MOD_CONFIG_PREFIX}${chatId}`);
  if (!raw) return { ...DEFAULT_MOD_CONFIG };
  try {
    const parsed = JSON.parse(raw) as Partial<GroupModConfig>;
    return {
      captcha: parsed.captcha ?? DEFAULT_MOD_CONFIG.captcha,
      antiLinks: parsed.antiLinks ?? DEFAULT_MOD_CONFIG.antiLinks,
      antiFlood: parsed.antiFlood ?? DEFAULT_MOD_CONFIG.antiFlood,
      rhymeFrequency:
        parsed.rhymeFrequency === "off" ||
        parsed.rhymeFrequency === "low" ||
        parsed.rhymeFrequency === "medium" ||
        parsed.rhymeFrequency === "high"
          ? parsed.rhymeFrequency
          : DEFAULT_MOD_CONFIG.rhymeFrequency,
    };
  } catch {
    return { ...DEFAULT_MOD_CONFIG };
  }
}

export async function toggleGroupModSetting(
  kv: KVNamespace,
  chatId: number,
  setting: "captcha" | "antiLinks" | "antiFlood",
): Promise<GroupModConfig> {
  const current = await getGroupModConfig(kv, chatId);
  const updated: GroupModConfig = {
    ...current,
    [setting]: !current[setting],
  };
  await kv.put(`${KV_MOD_CONFIG_PREFIX}${chatId}`, JSON.stringify(updated));
  return updated;
}

export async function cycleRhymeFrequency(
  kv: KVNamespace,
  chatId: number,
): Promise<GroupModConfig> {
  const order: RhymeFrequency[] = ["off", "low", "medium", "high"];
  const current = await getGroupModConfig(kv, chatId);
  const nextIndex = (order.indexOf(current.rhymeFrequency) + 1) % order.length;
  const updated: GroupModConfig = {
    ...current,
    rhymeFrequency: order[nextIndex],
  };
  await kv.put(`${KV_MOD_CONFIG_PREFIX}${chatId}`, JSON.stringify(updated));
  return updated;
}

export function rhymeFrequencyLabel(freq: RhymeFrequency): string {
  switch (freq) {
    case "off":
      return "❌ Desactivado";
    case "low":
      return "🟢 Baja (~5%)";
    case "medium":
      return "🟡 Media (~15%)";
    case "high":
      return "🔴 Alta (~30%)";
  }
}

export function formatModPanelView(config: GroupModConfig): {
  text: string;
  keyboard: InlineKeyboardMarkup;
} {
  const badge = (on: boolean) => (on ? "✅ Activado" : "❌ Desactivado");
  const text = [
    "🛡️ <b>Filtros y Moderación del Grupo</b>",
    "",
    `• <b>Captcha de entrada (botón Ágora):</b> ${badge(config.captcha)}`,
    `• <b>Anti-enlaces (no admins):</b> ${badge(config.antiLinks)}`,
    `• <b>Anti-flood (spam rápido):</b> ${badge(config.antiFlood)}`,
    `• <b>Rimas/bromas literarias:</b> ${rhymeFrequencyLabel(config.rhymeFrequency)}`,
    "",
    "<i>Los administradores siempre están exentos de los filtros. Toca un botón para cambiarlo:</i>",
  ].join("\n");

  const keyboard: InlineKeyboardMarkup = {
    inline_keyboard: [
      [
        {
          text: `🏛️ Captcha: ${config.captcha ? "ON" : "OFF"}`,
          callback_data: "mod:captcha",
        },
      ],
      [
        {
          text: `🔗 Anti-enlaces: ${config.antiLinks ? "ON" : "OFF"}`,
          callback_data: "mod:antiLinks",
        },
        {
          text: `⚡ Anti-flood: ${config.antiFlood ? "ON" : "OFF"}`,
          callback_data: "mod:antiFlood",
        },
      ],
      [
        {
          text: `🎭 Rimas literarias: ${rhymeFrequencyLabel(config.rhymeFrequency)}`,
          callback_data: "mod:rhymeFrequency",
        },
      ],
      [{ text: "✖️ Cerrar", callback_data: "menu:close" }],
    ],
  };

  return { text, keyboard };
}

function formatWelcomeBody(names: string, groupTitle: string, plural: boolean): {
  text: string;
  keyboard: InlineKeyboardMarkup;
} {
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

  return { text, keyboard };
}

function formatUserMention(user: TelegramUser): string {
  return user.username
    ? `<b>${escapeHtml(user.first_name)}</b> (@${escapeHtml(user.username)})`
    : `<b>${escapeHtml(user.first_name)}</b>`;
}

function formatCaptchaPrompt(
  mention: string,
  groupTitle: string,
  attemptNumber: number,
  secondsLeft: number,
): string {
  const totalSeconds = Math.floor(CAPTCHA_TIMEOUT_MS / 1000);
  const totalBlocks = 5;
  const filled = Math.max(
    0,
    Math.min(totalBlocks, Math.round((secondsLeft / totalSeconds) * totalBlocks)),
  );
  const bar = `${"🟩".repeat(filled)}${"⬜".repeat(totalBlocks - filled)}`;

  return [
    `👋 ¡Hola, ${mention}!`,
    "",
    `Antes de escribir en <b>${groupTitle}</b>, confirma que eres humano pulsando el botón <b>🏛️ Ágora</b> de abajo.`,
    "",
    `⏱️ Tiempo restante: <b>${secondsLeft}s</b>  (intento <b>${attemptNumber}/${CAPTCHA_MAX_ATTEMPTS}</b>)`,
    bar,
  ].join("\n");
}

export async function handleNewMemberWithCaptcha(
  env: Env,
  ctx: ExecutionContext,
  telegram: TelegramClient,
  message: TelegramMessage,
): Promise<void> {
  const newMembers = (message.new_chat_members ?? []).filter((u) => !u.is_bot);
  if (newMembers.length === 0) return;

  const chatId = message.chat.id;
  const config = await getGroupModConfig(env.BOT_STATE, chatId);
  const groupTitle = message.chat.title
    ? escapeHtml(message.chat.title)
    : "Ágora de Letras | Estantería";

  if (!config.captcha) {
    const names = newMembers.map(formatUserMention).join(", ");
    const view = formatWelcomeBody(names, groupTitle, newMembers.length > 1);
    await telegram.sendMessage(chatId, view.text, view.keyboard);
    return;
  }

  for (const member of newMembers) {
    await telegram.restrictChatMember(chatId, member.id, false);

    const failsKey = `${KV_CAPTCHA_FAILS_PREFIX}${chatId}_${member.id}`;
    const priorFails = Number((await env.BOT_STATE.get(failsKey)) ?? "0") || 0;
    const attemptNumber = priorFails + 1;

    const mention = formatUserMention(member);
    const totalSeconds = Math.floor(CAPTCHA_TIMEOUT_MS / 1000);
    const keyboard: InlineKeyboardMarkup = {
      inline_keyboard: [
        [{ text: "🏛️ Ágora", callback_data: `verify:${member.id}` }],
      ],
    };

    const promptMessageId = await telegram.sendMessageReturningId(
      chatId,
      formatCaptchaPrompt(mention, groupTitle, attemptNumber, totalSeconds),
      keyboard,
    );
    const pendingKey = `${KV_CAPTCHA_PENDING_PREFIX}${chatId}_${member.id}`;
    const token = crypto.randomUUID();
    await env.BOT_STATE.put(
      pendingKey,
      JSON.stringify({ token, messageId: promptMessageId }),
      { expirationTtl: 120 },
    );

    const timerWork = (async () => {
      const stepSeconds = 5;
      for (let remaining = totalSeconds - stepSeconds; remaining > 0; remaining -= stepSeconds) {
        await new Promise((resolve) => setTimeout(resolve, stepSeconds * 1000));

        const pendingRaw = await env.BOT_STATE.get(pendingKey);
        if (!pendingRaw) {
          return; // User already verified in time
        }
        try {
          const parsed = JSON.parse(pendingRaw) as { token?: string };
          if (parsed.token !== token) return;
        } catch {
          return;
        }

        if (promptMessageId) {
          await telegram.editMessageText(
            chatId,
            promptMessageId,
            formatCaptchaPrompt(mention, groupTitle, attemptNumber, remaining),
            keyboard,
          );
        }
      }

      // Final 5-second wait before expiration
      await new Promise((resolve) => setTimeout(resolve, stepSeconds * 1000));

      const currentPendingRaw = await env.BOT_STATE.get(pendingKey);
      if (!currentPendingRaw) {
        return; // User already verified in time
      }

      try {
        const parsed = JSON.parse(currentPendingRaw) as { token?: string; messageId?: number | null };
        if (parsed.token !== token) {
          return; // Superseded by a newer join attempt
        }
        if (parsed.messageId) {
          await telegram.deleteMessage(chatId, parsed.messageId);
        }
      } catch {
        // continue with timeout enforcement
      }

      await env.BOT_STATE.delete(pendingKey);

      const latestFails = (Number((await env.BOT_STATE.get(failsKey)) ?? "0") || 0) + 1;

      if (latestFails >= CAPTCHA_MAX_ATTEMPTS) {
        await telegram.banChatMember(chatId, member.id);
        await env.BOT_STATE.put(failsKey, String(latestFails));
        await telegram.sendMessage(
          chatId,
          `⛔ ${mention} no resolvió el captcha <b>Ágora</b> en su 3.er intento y ha sido <b>baneado permanentemente</b>.`,
          { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
        );
        console.log(
          JSON.stringify({
            message: "captcha_permanent_ban",
            chatId,
            userId: member.id,
            fails: latestFails,
          }),
        );
      } else {
        await env.BOT_STATE.put(failsKey, String(latestFails));
        // Kick with permission to rejoin: ban then immediately unban
        await telegram.banChatMember(chatId, member.id);
        await telegram.unbanChatMember(chatId, member.id);
        await telegram.sendMessage(
          chatId,
          `⏱️ ${mention} no pulsó el botón <b>Ágora</b> en 25 segundos y fue expulsado (intento <b>${latestFails}/${CAPTCHA_MAX_ATTEMPTS}</b>). Puede volver a entrar e intentarlo de nuevo.`,
          { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
        );
        console.log(
          JSON.stringify({
            message: "captcha_kick_allow_rejoin",
            chatId,
            userId: member.id,
            fails: latestFails,
          }),
        );
      }
    })();

    ctx.waitUntil(timerWork);
  }
}

export async function handleCaptchaVerifyCallback(
  env: Env,
  telegram: TelegramClient,
  query: TelegramCallbackQuery,
  targetUserId: number,
): Promise<void> {
  const chatId = query.message?.chat.id;
  if (!chatId || !query.message) {
    await telegram.answerCallbackQuery(query.id);
    return;
  }

  if (query.from.id !== targetUserId) {
    await telegram.answerCallbackQuery(
      query.id,
      "Este botón es solo para el nuevo miembro.",
    );
    return;
  }

  const unlocked = await telegram.restrictChatMember(chatId, targetUserId, true);
  if (!unlocked) {
    await telegram.answerCallbackQuery(
      query.id,
      "No pude activar tus permisos. Asegúrate de que el bot sea administrador.",
    );
    return;
  }

  await Promise.all([
    env.BOT_STATE.delete(`${KV_CAPTCHA_PENDING_PREFIX}${chatId}_${targetUserId}`),
    env.BOT_STATE.delete(`${KV_CAPTCHA_FAILS_PREFIX}${chatId}_${targetUserId}`),
  ]);

  await telegram.answerCallbackQuery(query.id, "✅ ¡Verificado! Ya puedes participar.");

  const groupTitle = query.message.chat.title
    ? escapeHtml(query.message.chat.title)
    : "Ágora de Letras | Estantería";
  const view = formatWelcomeBody(formatUserMention(query.from), groupTitle, false);
  await telegram.editMessageText(
    chatId,
    query.message.message_id,
    `✅ <b>Verificación completada.</b>\n\n${view.text}`,
    view.keyboard,
  );
}

function messageContainsLink(message: TelegramMessage): boolean {
  const entities = [...(message.entities ?? []), ...(message.caption_entities ?? [])];
  for (const entity of entities) {
    if (entity.type === "url" || entity.type === "text_link") {
      return true;
    }
  }
  const text = `${message.text ?? ""} ${message.caption ?? ""}`;
  return /(https?:\/\/|www\.|t\.me\/|telegram\.me\/)/i.test(text);
}

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export async function getBadWords(kv: KVNamespace, chatId: number): Promise<string[]> {
  const raw = await kv.get(`${KV_BADWORDS_PREFIX}${chatId}`);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export async function addBadWord(
  kv: KVNamespace,
  chatId: number,
  word: string,
): Promise<string[]> {
  const cleaned = normalizeText(word).trim();
  const list = await getBadWords(kv, chatId);
  if (cleaned && !list.includes(cleaned)) {
    list.push(cleaned);
    await kv.put(`${KV_BADWORDS_PREFIX}${chatId}`, JSON.stringify(list));
  }
  return list;
}

export async function removeBadWord(
  kv: KVNamespace,
  chatId: number,
  word: string,
): Promise<{ removed: boolean; list: string[] }> {
  const cleaned = normalizeText(word).trim();
  const list = await getBadWords(kv, chatId);
  const next = list.filter((w) => w !== cleaned);
  if (next.length !== list.length) {
    await kv.put(`${KV_BADWORDS_PREFIX}${chatId}`, JSON.stringify(next));
    return { removed: true, list: next };
  }
  return { removed: false, list };
}

export async function getGroupRules(kv: KVNamespace, chatId: number): Promise<string> {
  return (await kv.get(`${KV_RULES_PREFIX}${chatId}`)) ?? DEFAULT_GROUP_RULES;
}

export async function setGroupRules(
  kv: KVNamespace,
  chatId: number,
  rulesText: string,
): Promise<void> {
  await kv.put(`${KV_RULES_PREFIX}${chatId}`, rulesText.trim().slice(0, 3000));
}

/**
 * Checks bad words, anti-links, and anti-flood for non-admin group messages.
 * Returns true if the message was moderated (deleted) and should not be processed further.
 */
export async function checkGroupMessageFilters(
  env: Env,
  telegram: TelegramClient,
  message: TelegramMessage,
): Promise<boolean> {
  if (!message.from || message.from.is_bot) return false;
  const chatId = message.chat.id;
  if (message.sender_chat?.id === chatId) return false;

  const [config, badWords] = await Promise.all([
    getGroupModConfig(env.BOT_STATE, chatId),
    getBadWords(env.BOT_STATE, chatId),
  ]);
  if (!config.antiLinks && !config.antiFlood && badWords.length === 0) return false;

  const isAdmin = await telegram.isGroupAdmin(chatId, message.from.id);
  if (isAdmin) return false;

  // 0. Bad words blacklist
  if (badWords.length > 0) {
    const normalizedContent = normalizeText(`${message.text ?? ""} ${message.caption ?? ""}`);
    const matched = badWords.find((w) => w.length >= 2 && normalizedContent.includes(w));
    if (matched) {
      await telegram.deleteMessage(chatId, message.message_id);
      await telegram.sendMessage(
        chatId,
        `🤬 ${formatUserMention(message.from)}, tu mensaje fue eliminado por contener una palabra no permitida en este grupo.`,
        { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
      );
      return true;
    }
  }

  // 1. Anti-links
  if (config.antiLinks && messageContainsLink(message)) {
    await telegram.deleteMessage(chatId, message.message_id);
    await telegram.sendMessage(
      chatId,
      `🚫 ${formatUserMention(message.from)}, los enlaces externos están desactivados en este grupo.`,
      { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
    );
    return true;
  }

  // 2. Anti-flood (5+ messages in 8 seconds -> delete + 5 min mute)
  if (config.antiFlood) {
    const floodKey = `${KV_FLOOD_PREFIX}${chatId}_${message.from.id}`;
    const now = Date.now();
    let timestamps: number[] = [];
    const raw = await env.BOT_STATE.get(floodKey);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          timestamps = parsed.filter((t): t is number => typeof t === "number" && now - t < 8000);
        }
      } catch {
        timestamps = [];
      }
    }
    timestamps.push(now);
    await env.BOT_STATE.put(floodKey, JSON.stringify(timestamps), { expirationTtl: 60 });

    if (timestamps.length >= 5) {
      await telegram.deleteMessage(chatId, message.message_id);
      const untilUnix = Math.floor(Date.now() / 1000) + 5 * 60;
      await telegram.restrictChatMember(chatId, message.from.id, false, untilUnix);
      await telegram.sendMessage(
        chatId,
        `⚡ ${formatUserMention(message.from)} ha sido silenciado 5 minutos por enviar demasiados mensajes seguidos (anti-flood).`,
        { inline_keyboard: [[{ text: "✖️ Cerrar", callback_data: "menu:close" }]] },
      );
      return true;
    }
  }

  return false;
}

export async function handleWarnCommand(
  env: Env,
  telegram: TelegramClient,
  message: TelegramMessage,
  reason: string,
): Promise<void> {
  const chatId = message.chat.id;
  const target = message.reply_to_message?.from;
  if (!target || target.is_bot) {
    await telegram.sendMessage(
      chatId,
      "⚠️ Responde al mensaje del usuario que quieres advertir con <code>/warn [motivo]</code>.",
    );
    return;
  }

  const warnKey = `${KV_WARN_PREFIX}${chatId}_${target.id}`;
  const current = Number((await env.BOT_STATE.get(warnKey)) ?? "0") || 0;
  const next = current + 1;

  if (next >= 3) {
    const untilUnix = Math.floor(Date.now() / 1000) + 24 * 60 * 60;
    await telegram.restrictChatMember(chatId, target.id, false, untilUnix);
    await env.BOT_STATE.delete(warnKey);
    await telegram.sendMessage(
      chatId,
      `🔇 ${formatUserMention(target)} ha acumulado <b>3/3 avisos</b> y ha sido silenciado durante <b>24 horas</b>.${reason ? `\n📝 Motivo: ${escapeHtml(reason)}` : ""}`,
    );
    return;
  }

  await env.BOT_STATE.put(warnKey, String(next));
  await telegram.sendMessage(
    chatId,
    `⚠️ ${formatUserMention(target)} ha recibido un aviso (<b>${next}/3</b>).${reason ? `\n📝 Motivo: ${escapeHtml(reason)}` : ""}\n<i>Al tercer aviso será silenciado 24 horas automáticamente.</i>`,
  );
}
