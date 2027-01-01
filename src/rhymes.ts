import { getGroupModConfig, type RhymeFrequency } from "./moderation";
import { TelegramClient, escapeHtml, type TelegramMessage } from "./telegram";

export interface CustomRhymeTrigger {
  trigger: string;
  reply: string;
}

const KV_CUSTOM_RHYMES_PREFIX = "group_rhymes_";
const KV_RHYME_COOLDOWN_PREFIX = "group_rhyme_cd_";
const COOLDOWN_MS = 2 * 60 * 1000; // Minimum 2 minutes between automatic rhymes per group

const PROBABILITY_BY_LEVEL: Record<RhymeFrequency, number> = {
  off: 0,
  low: 0.05,
  medium: 0.15,
  high: 0.3,
};

function normalize(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function secureRandomFloat(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 0x100000000;
}

function extractAiText(result: unknown): string {
  if (typeof result === "string") return result;
  if (result && typeof result === "object" && "response" in result) {
    const val = (result as { response?: unknown }).response;
    if (typeof val === "string") return val;
  }
  return "";
}

export async function getCustomRhymes(
  kv: KVNamespace,
  chatId: number,
): Promise<CustomRhymeTrigger[]> {
  const raw = await kv.get(`${KV_CUSTOM_RHYMES_PREFIX}${chatId}`);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CustomRhymeTrigger[]) : [];
  } catch {
    return [];
  }
}

export async function addCustomRhyme(
  kv: KVNamespace,
  chatId: number,
  trigger: string,
  reply: string,
): Promise<CustomRhymeTrigger[]> {
  const normTrigger = normalize(trigger);
  const cleanReply = reply.trim().slice(0, 300);
  const list = await getCustomRhymes(kv, chatId);
  const filtered = list.filter((item) => item.trigger !== normTrigger);
  filtered.push({ trigger: normTrigger, reply: cleanReply });
  await kv.put(`${KV_CUSTOM_RHYMES_PREFIX}${chatId}`, JSON.stringify(filtered.slice(-50)));
  return filtered;
}

export async function removeCustomRhyme(
  kv: KVNamespace,
  chatId: number,
  trigger: string,
): Promise<{ removed: boolean; list: CustomRhymeTrigger[] }> {
  const normTrigger = normalize(trigger);
  const list = await getCustomRhymes(kv, chatId);
  const next = list.filter((item) => item.trigger !== normTrigger);
  if (next.length !== list.length) {
    await kv.put(`${KV_CUSTOM_RHYMES_PREFIX}${chatId}`, JSON.stringify(next));
    return { removed: true, list: next };
  }
  return { removed: false, list };
}

export async function maybeReplyWithLiteraryRhyme(
  env: Env,
  telegram: TelegramClient,
  message: TelegramMessage,
): Promise<void> {
  if (!message.from || message.from.is_bot) return;
  const text = (message.text ?? "").trim();
  if (text.length < 10 || text.startsWith("/") || text.startsWith("!")) return;

  const chatId = message.chat.id;
  const config = await getGroupModConfig(env.BOT_STATE, chatId);
  const chance = PROBABILITY_BY_LEVEL[config.rhymeFrequency];
  if (chance <= 0) return;

  // Enforce cooldown so the bot never feels spammy
  const cdKey = `${KV_RHYME_COOLDOWN_PREFIX}${chatId}`;
  const lastAtRaw = await env.BOT_STATE.get(cdKey);
  if (lastAtRaw && Date.now() - Number(lastAtRaw) < COOLDOWN_MS) {
    return;
  }

  // 1. Check custom admin triggers first (higher priority when matched)
  const customTriggers = await getCustomRhymes(env.BOT_STATE, chatId);
  const normMsg = normalize(text);
  const customMatch = customTriggers.find(
    (item) => item.trigger.length >= 2 && normMsg.includes(item.trigger),
  );

  if (customMatch) {
    await env.BOT_STATE.put(cdKey, String(Date.now()), { expirationTtl: 180 });
    await telegram.sendMessage(
      chatId,
      `🎭 ${escapeHtml(customMatch.reply)}`,
      undefined,
      message.message_id,
    );
    return;
  }

  // 2. Random chance based on configured frequency
  if (secureRandomFloat() > chance) {
    return;
  }

  // 3. Context-aware literary rhyme / witty joke via Cloudflare Workers AI
  const userName = message.from.first_name;
  const prompt = [
    `En un grupo de lectores en español, ${userName} acaba de escribir este mensaje: "${text.slice(0, 220)}"`,
    "Responde con una broma ingeniosa o un pareado/rima breve de estilo literario (2 a 3 líneas máximo) que tenga pleno sentido con lo que acaba de decir.",
    "Tono: simpático, culto, ligero y respetuoso (nunca ofensivo ni grosero). Sin explicaciones extra, sin markdown ni HTML.",
  ].join("\n");

  try {
    const response = await env.AI.run("@cf/meta/llama-3.1-8b-instruct-fast", {
      messages: [
        {
          role: "system",
          content:
            "Eres un poeta ingenioso al estilo de Quevedo amable dentro de un club de lectura en español. Respondes con pareados o bromas literarias muy breves, elegantes y con sentido.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.9,
      max_tokens: 110,
    });

    const rhyme = extractAiText(response).trim();
    if (rhyme.length >= 12 && rhyme.length <= 280) {
      await env.BOT_STATE.put(cdKey, String(Date.now()), { expirationTtl: 180 });
      await telegram.sendMessage(
        chatId,
        `🎭 <i>${escapeHtml(rhyme)}</i>`,
        undefined,
        message.message_id,
      );
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "literary_rhyme_ai_failed",
        chatId,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }
}
