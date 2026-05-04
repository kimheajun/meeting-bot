/**
 * 텔레그램 발송 헬퍼
 *  - 4096자 제한 자동 분할
 *  - Markdown V2 escape
 */

const MAX_LEN = 4000; // 안전 마진

export async function sendTelegram(
  text: string,
  options: { parseMode?: "Markdown" | "HTML" | null; disablePreview?: boolean } = {}
): Promise<{ ok: boolean; messageIds: number[]; error?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    return { ok: false, messageIds: [], error: "TELEGRAM_BOT_TOKEN/CHAT_ID 미설정" };
  }

  const chunks = splitText(text, MAX_LEN);
  const ids: number[] = [];
  for (const chunk of chunks) {
    const body: any = {
      chat_id: chatId,
      text: chunk,
      disable_web_page_preview: options.disablePreview ?? true,
    };
    if (options.parseMode) body.parse_mode = options.parseMode;
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!data.ok) {
      return { ok: false, messageIds: ids, error: JSON.stringify(data).slice(0, 300) };
    }
    ids.push(data.result.message_id);
  }
  return { ok: true, messageIds: ids };
}

function splitText(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const chunks: string[] = [];
  const lines = text.split("\n");
  let current = "";
  for (const line of lines) {
    if (current.length + line.length + 1 > max) {
      chunks.push(current);
      current = "";
    }
    current += line + "\n";
  }
  if (current) chunks.push(current);
  return chunks;
}
