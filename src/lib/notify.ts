/**
 * Digest distribution — opt-in outbound push of a digest to a channel.
 *
 * Currently supports Telegram via the Bot API (curl, no new binary). Config-gated:
 * with no bot token / chat id set in Settings, it is disabled and returns a hint.
 * This is the one place the app sends data outward, and only when the user has
 * explicitly configured a destination.
 */
import { getConfig } from "./appConfig";
import { buildTelegramSend } from "./researchCommands";
import { runCommand } from "./commandRunner";

export interface NotifyResult {
  ok: boolean;
  error?: string;
}

/** Push text (e.g. a digest) to the configured Telegram chat. */
export async function sendTelegram(text: string): Promise<NotifyResult> {
  const { telegramBotToken, telegramChatId } = getConfig();
  if (!telegramBotToken || !telegramChatId) {
    return { ok: false, error: "Telegram not configured — add a bot token and chat id in Settings." };
  }
  const trimmed = (text ?? "").trim();
  if (!trimmed) return { ok: false, error: "Nothing to send." };

  const res = await runCommand(buildTelegramSend(telegramBotToken, telegramChatId, trimmed), {
    timeoutMs: 20_000,
  });
  if (res.notFound) return { ok: false, error: res.error ?? "curl.exe not found." };
  // Telegram replies { "ok": true, ... } on success.
  if (res.success && /"ok"\s*:\s*true/.test(res.stdout)) return { ok: true };
  const detail = (res.stdout || res.stderr || res.error || "send failed").slice(0, 200);
  return { ok: false, error: `Telegram send failed: ${detail}` };
}

/** Whether at least one digest destination is configured. */
export function notifyConfigured(): boolean {
  const c = getConfig();
  return Boolean(c.telegramBotToken && c.telegramChatId);
}
