/**
 * GET/POST /api/cron/daily-summary?period=morning|evening
 *
 * Vercel Cron이 호출. 또는 수동 호출 (X-Cron-Secret 헤더).
 *  - period=evening: 오늘 오전 10시 ~ 밤 10시 (KST)
 *  - period=morning: 어제 밤 10시 ~ 오늘 아침 9시 (KST)
 *  - period=manual&hours=N: 최근 N시간
 */

import { NextResponse } from "next/server";
import { fetchMessages, summarize } from "@/lib/summarizer";
import { sendTelegram } from "@/lib/telegram";
import { exec } from "@/lib/db";

export const maxDuration = 60;

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function nowKst(): Date {
  return new Date(Date.now() + KST_OFFSET_MS);
}

function kstAt(year: number, month: number, day: number, hour: number): number {
  // KST 시각을 UTC ms epoch로 변환
  return Date.UTC(year, month - 1, day, hour - 9, 0, 0);
}

function getWindow(period: string, hoursOverride?: number): { start: number; end: number; label: string } {
  const nowMs = Date.now();
  const kst = nowKst();
  const y = kst.getUTCFullYear();
  const m = kst.getUTCMonth() + 1;
  const d = kst.getUTCDate();

  if (period === "evening") {
    // 오늘 KST 10:00 ~ 22:00
    const start = kstAt(y, m, d, 10);
    const end = kstAt(y, m, d, 22);
    return { start, end: Math.min(end, nowMs), label: `🌙 저녁 정리 — 오늘 10:00~22:00` };
  }
  if (period === "morning") {
    // 어제 KST 22:00 ~ 오늘 09:00
    const yesterday = new Date(Date.UTC(y, m - 1, d) - 24 * 60 * 60 * 1000);
    const yy = yesterday.getUTCFullYear();
    const ym = yesterday.getUTCMonth() + 1;
    const yd = yesterday.getUTCDate();
    const start = kstAt(yy, ym, yd, 22);
    const end = kstAt(y, m, d, 9);
    return { start, end: Math.min(end, nowMs), label: `☀️ 아침 정리 — 어제 22:00~오늘 09:00` };
  }
  // manual: 최근 N시간
  const hours = hoursOverride ?? 12;
  return {
    start: nowMs - hours * 3600 * 1000,
    end: nowMs,
    label: `📋 수동 정리 — 최근 ${hours}시간`,
  };
}

async function handle(req: Request) {
  const url = new URL(req.url);
  const period = url.searchParams.get("period") || "manual";
  const hours = parseInt(url.searchParams.get("hours") || "12", 10);

  // Vercel Cron 인증 (Authorization: Bearer ${CRON_SECRET})
  // 또는 X-Cron-Secret 헤더 (수동 호출)
  const auth = req.headers.get("authorization") || "";
  const xSecret = req.headers.get("x-cron-secret") || "";
  const expected = process.env.CRON_SECRET;
  if (expected) {
    const ok = auth === `Bearer ${expected}` || xSecret === expected;
    if (!ok) {
      return NextResponse.json({ error: "인증 실패" }, { status: 401 });
    }
  }

  const win = getWindow(period, hours);
  const messages = await fetchMessages(win.start, win.end);
  const summary = await summarize(messages, win.label);

  const tg = await sendTelegram(summary, { disablePreview: true });

  await exec(
    `INSERT INTO summary_log (period, window_start, window_end, msg_count, summary_md, telegram_msg_id, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      period,
      win.start,
      win.end,
      messages.length,
      summary,
      tg.messageIds[0] || null,
      Date.now(),
    ]
  );

  return NextResponse.json({
    ok: tg.ok,
    period,
    window: { start: win.start, end: win.end, label: win.label },
    msgCount: messages.length,
    telegramMsgIds: tg.messageIds,
    error: tg.error,
  });
}

export async function GET(req: Request) {
  return handle(req);
}

export async function POST(req: Request) {
  return handle(req);
}
