import { TelegramClient } from "./telegram";

interface PendingDelete {
  chatId: number;
  messageId: number;
  deleteAt: number;
}

const KV_PENDING_DELETES_KEY = "pending_command_deletes";
const CLEANUP_DELAY_MS = 5 * 60 * 1000; // 5 minutes

async function readPendingDeletes(kv: KVNamespace): Promise<PendingDelete[]> {
  const raw = await kv.get(KV_PENDING_DELETES_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingDelete[]) : [];
  } catch {
    return [];
  }
}

export async function scheduleMessagesForCleanup(
  kv: KVNamespace,
  chatId: number,
  messageIds: number[],
): Promise<void> {
  if (messageIds.length === 0) return;

  const current = await readPendingDeletes(kv);
  const deleteAt = Date.now() + CLEANUP_DELAY_MS;

  for (const messageId of messageIds) {
    current.push({ chatId, messageId, deleteAt });
  }

  // Keep bounded to the most recent 200 entries
  await kv.put(KV_PENDING_DELETES_KEY, JSON.stringify(current.slice(-200)));
}

export async function runPendingMessageCleanup(env: Env): Promise<void> {
  const pending = await readPendingDeletes(env.BOT_STATE);
  if (pending.length === 0) return;

  const now = Date.now();
  const due: PendingDelete[] = [];
  const remaining: PendingDelete[] = [];

  for (const item of pending) {
    if (item.deleteAt <= now) {
      due.push(item);
    } else {
      remaining.push(item);
    }
  }

  if (due.length === 0) return;

  const telegram = new TelegramClient(env.TELEGRAM_BOT_TOKEN);
  for (const item of due) {
    await telegram.deleteMessage(item.chatId, item.messageId);
  }

  await env.BOT_STATE.put(KV_PENDING_DELETES_KEY, JSON.stringify(remaining));
  console.log(
    JSON.stringify({
      message: "group_command_messages_cleaned",
      deletedCount: due.length,
      remainingCount: remaining.length,
    }),
  );
}
