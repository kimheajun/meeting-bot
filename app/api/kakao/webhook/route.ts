/**
 * POST /api/kakao/webhook
 *
 * 안드로이드 봇이 단톡방 메시지 수신 시 호출.
 * 인증: X-Bot-Token 헤더 (env BOT_WEBHOOK_TOKEN)
 *
 * 단건: { room, sender, content, sent_at? }
 * 배치: { messages: [...] }
 */

import { NextResponse } from "next/server";
import { queryOne, exec, execReturning } from "@/lib/db";
import { detectUrgency } from "@/lib/urgency";
import { sendTelegram } from "@/lib/telegram";

interface IncomingMessage {
  room: string;
  sender: string;
  content: string;
  sent_at?: number;
}

export async function POST(req: Request) {
  const token = req.headers.get("x-bot-token");
  const expected = process.env.BOT_WEBHOOK_TOKEN;
  if (!expected || token !== expected) {
    return NextResponse.json({ error: "인증 실패" }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON 파싱 실패" }, { status: 400 });
  }

  const messages: IncomingMessage[] = Array.isArray(body.messages)
    ? body.messages
    : [body];

  let saved = 0;
  for (const m of messages) {
    if (!m.room || !m.sender || !m.content) continue;
    if (m.content.length > 5000) m.content = m.content.slice(0, 5000);

    let room = await queryOne<{ id: number }>(
      "SELECT id FROM kakao_room WHERE room_name = $1",
      [m.room]
    );
    if (!room) {
      room = await execReturning<{ id: number }>(
        "INSERT INTO kakao_room (room_name, created_at) VALUES ($1, $2) RETURNING id",
        [m.room, Date.now()]
      );
    }

    await exec(
      "INSERT INTO kakao_message (room_id, sender, content, sent_at, received_at) VALUES ($1, $2, $3, $4, $5)",
      [room.id, m.sender, m.content, m.sent_at || Date.now(), Date.now()]
    );
    saved++;

    // 긴급 메시지 판정 + 즉시 텔레그램 발송 (단건만)
    if (messages.length === 1) {
      try {
        const u = await detectUrgency(m.room, m.sender, m.content);
        if (u.urgent) {
          const t = new Date(m.sent_at || Date.now()).toLocaleTimeString("ko-KR", {
            hour: "2-digit", minute: "2-digit", hour12: false,
          });
          const alert = `🚨 긴급 메시지\n\n[${m.room}] ${t}\n${m.sender}: ${m.content}\n\n📌 사유: ${u.reason}`;
          await sendTelegram(alert);
        }
      } catch (e) {
        console.error("[urgency] 판정/알림 실패:", e);
      }
    }
  }

  return NextResponse.json({ ok: true, saved });
}

export async function GET(req: Request) {
  const url = new URL(req.url);

  // query string에 token 있으면 그걸 우선 (MacroDroid 무료 버전 호환)
  const queryToken = url.searchParams.get("token");
  const headerToken = req.headers.get("x-bot-token");
  const token = queryToken || headerToken;
  if (token !== process.env.BOT_WEBHOOK_TOKEN) {
    return NextResponse.json({ error: "인증 실패" }, { status: 401 });
  }

  // query string에 메시지 데이터가 있으면 메시지 저장 (POST 우회)
  const room = url.searchParams.get("room");
  const sender = url.searchParams.get("sender");
  const content = url.searchParams.get("content");

  if (room && sender && content) {
    let r = await queryOne<{ id: number }>(
      "SELECT id FROM kakao_room WHERE room_name = $1",
      [room]
    );
    if (!r) {
      r = await execReturning<{ id: number }>(
        "INSERT INTO kakao_room (room_name, created_at) VALUES ($1, $2) RETURNING id",
        [room, Date.now()]
      );
    }
    await exec(
      "INSERT INTO kakao_message (room_id, sender, content, sent_at, received_at) VALUES ($1, $2, $3, $4, $5)",
      [r.id, sender, content.slice(0, 5000), Date.now(), Date.now()]
    );
    return NextResponse.json({ ok: true, saved: 1, via: "GET-query" });
  }

  // 헬스체크
  return NextResponse.json({ ok: true, timestamp: Date.now() });
}
