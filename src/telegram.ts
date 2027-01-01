export interface InlineKeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][];
}

export interface TelegramUser {
  id: number;
  is_bot?: boolean;
  first_name: string;
  username?: string;
}

export interface TelegramChat {
  id: number;
  type: string;
  title?: string;
}

export interface TelegramMessageEntity {
  type: string;
  offset: number;
  length: number;
  url?: string;
}

export interface TelegramMessage {
  message_id: number;
  chat: TelegramChat;
  from?: TelegramUser;
  sender_chat?: TelegramChat;
  text?: string;
  caption?: string;
  entities?: TelegramMessageEntity[];
  caption_entities?: TelegramMessageEntity[];
  photo?: unknown[];
  new_chat_members?: TelegramUser[];
  left_chat_member?: TelegramUser;
  reply_to_message?: TelegramMessage;
}

export interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  message?: TelegramMessage;
  data?: string;
}

export interface TelegramChatMember {
  status: "creator" | "administrator" | "member" | "restricted" | "left" | "kicked";
  user: TelegramUser;
}

export interface TelegramChatMemberUpdated {
  chat: TelegramChat;
  from: TelegramUser;
  old_chat_member: TelegramChatMember;
  new_chat_member: TelegramChatMember;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
  my_chat_member?: TelegramChatMemberUpdated;
}

export class TelegramClient {
  private readonly apiBase: string;
  private readonly onMessageSent?: (chatId: number, messageId: number) => void;

  constructor(
    botToken: string,
    onMessageSent?: (chatId: number, messageId: number) => void,
  ) {
    this.apiBase = `https://api.telegram.org/bot${botToken}`;
    this.onMessageSent = onMessageSent;
  }

  private async call(method: string, payload: Record<string, unknown>): Promise<boolean> {
    const response = await fetch(`${this.apiBase}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(
        JSON.stringify({
          message: "telegram_api_error",
          method,
          status: response.status,
          error: errorText,
        }),
      );
      return false;
    }

    if (
      this.onMessageSent &&
      (method === "sendMessage" || method === "sendPhoto" || method === "sendPoll")
    ) {
      try {
        const data = (await response.json()) as {
          ok?: boolean;
          result?: { message_id?: number; chat?: { id?: number } };
        };
        const messageId = data.result?.message_id;
        const chatId = data.result?.chat?.id ?? (payload.chat_id as number | undefined);
        if (data.ok && typeof messageId === "number" && typeof chatId === "number") {
          this.onMessageSent(chatId, messageId);
        }
      } catch {
        // ignore JSON parse errors
      }
    }

    return true;
  }

  async sendMessage(
    chatId: number,
    text: string,
    replyMarkup?: InlineKeyboardMarkup,
    replyToMessageId?: number,
  ): Promise<boolean> {
    return this.call("sendMessage", {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      ...(replyToMessageId ? { reply_parameters: { message_id: replyToMessageId } } : {}),
    });
  }

  async sendMessageReturningId(
    chatId: number,
    text: string,
    replyMarkup?: InlineKeyboardMarkup,
  ): Promise<number | null> {
    try {
      const response = await fetch(`${this.apiBase}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: "HTML",
          disable_web_page_preview: true,
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        }),
      });
      if (!response.ok) return null;
      const data = (await response.json()) as {
        ok?: boolean;
        result?: { message_id?: number };
      };
      return data.ok && typeof data.result?.message_id === "number"
        ? data.result.message_id
        : null;
    } catch {
      return null;
    }
  }

  async sendPhoto(
    chatId: number,
    photoUrl: string,
    caption: string,
    replyMarkup?: InlineKeyboardMarkup,
  ): Promise<boolean> {
    return this.call("sendPhoto", {
      chat_id: chatId,
      photo: photoUrl,
      caption,
      parse_mode: "HTML",
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  }

  async editMessageText(
    chatId: number,
    messageId: number,
    text: string,
    replyMarkup?: InlineKeyboardMarkup,
  ): Promise<boolean> {
    return this.call("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  }

  async deleteMessage(chatId: number, messageId: number): Promise<boolean> {
    return this.call("deleteMessage", {
      chat_id: chatId,
      message_id: messageId,
    });
  }

  async answerCallbackQuery(callbackQueryId: string, text?: string): Promise<boolean> {
    return this.call("answerCallbackQuery", {
      callback_query_id: callbackQueryId,
      ...(text ? { text } : {}),
    });
  }

  async isGroupAdmin(chatId: number, userId: number): Promise<boolean> {
    try {
      const response = await fetch(`${this.apiBase}/getChatMember`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, user_id: userId }),
      });
      if (!response.ok) return false;
      const data = (await response.json()) as {
        ok?: boolean;
        result?: { status?: string };
      };
      const status = data.result?.status;
      return Boolean(data.ok && (status === "creator" || status === "administrator"));
    } catch {
      return false;
    }
  }

  async getChatAdministrators(chatId: number): Promise<TelegramUser[]> {
    try {
      const response = await fetch(`${this.apiBase}/getChatAdministrators`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId }),
      });
      if (!response.ok) return [];
      const data = (await response.json()) as {
        ok?: boolean;
        result?: Array<{ user?: TelegramUser }>;
      };
      if (!data.ok || !Array.isArray(data.result)) return [];
      return data.result
        .map((member) => member.user)
        .filter((user): user is TelegramUser => Boolean(user && !user.is_bot));
    } catch {
      return [];
    }
  }

  async restrictChatMember(
    chatId: number,
    userId: number,
    canSend: boolean,
    untilDateUnix?: number,
  ): Promise<boolean> {
    return this.call("restrictChatMember", {
      chat_id: chatId,
      user_id: userId,
      permissions: {
        can_send_messages: canSend,
        can_send_audios: canSend,
        can_send_documents: canSend,
        can_send_photos: canSend,
        can_send_videos: canSend,
        can_send_video_notes: canSend,
        can_send_voice_notes: canSend,
        can_send_polls: canSend,
        can_send_other_messages: canSend,
        can_add_web_page_previews: canSend,
      },
      ...(untilDateUnix ? { until_date: untilDateUnix } : {}),
    });
  }

  async banChatMember(chatId: number, userId: number): Promise<boolean> {
    return this.call("banChatMember", {
      chat_id: chatId,
      user_id: userId,
    });
  }

  async unbanChatMember(chatId: number, userId: number): Promise<boolean> {
    return this.call("unbanChatMember", {
      chat_id: chatId,
      user_id: userId,
      only_if_banned: true,
    });
  }

  async setChatPermissions(chatId: number, canSend: boolean): Promise<boolean> {
    return this.call("setChatPermissions", {
      chat_id: chatId,
      permissions: {
        can_send_messages: canSend,
        can_send_audios: canSend,
        can_send_documents: canSend,
        can_send_photos: canSend,
        can_send_videos: canSend,
        can_send_video_notes: canSend,
        can_send_voice_notes: canSend,
        can_send_polls: canSend,
        can_send_other_messages: canSend,
        can_add_web_page_previews: canSend,
      },
    });
  }

  async sendQuizPoll(
    chatId: number,
    question: string,
    options: string[],
    correctOptionId: number,
    explanation: string,
    isAnonymous = false,
  ): Promise<boolean> {
    return this.call("sendPoll", {
      chat_id: chatId,
      question: question.slice(0, 300),
      options: options.slice(0, 10).map((text) => ({ text: text.slice(0, 100) })),
      type: "quiz",
      correct_option_id: correctOptionId,
      explanation: explanation.slice(0, 200),
      is_anonymous: isAnonymous,
    });
  }
}

export function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
