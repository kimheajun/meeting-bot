import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { queryAll } from "@/lib/db";

export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "로그인 필요" }, { status: 401 });
  }

  const rooms = await queryAll<{
    id: string;
    room_name: string;
    msg_count: string;
    last_msg: string | null;
    first_msg: string | null;
  }>(
    `SELECT r.id::text, r.room_name,
            COUNT(m.id)::text AS msg_count,
            MAX(m.sent_at)::text AS last_msg,
            MIN(m.sent_at)::text AS first_msg
       FROM kakao_room r
       LEFT JOIN kakao_message m ON m.room_id = r.id
       WHERE r.active = TRUE
       GROUP BY r.id, r.room_name
       ORDER BY MAX(m.sent_at) DESC NULLS LAST`
  );

  const recent = await queryAll<{
    id: string;
    room_name: string;
    sender: string;
    content: string;
    sent_at: string;
  }>(
    `SELECT m.id::text, r.room_name, m.sender, m.content, m.sent_at::text
       FROM kakao_message m
       JOIN kakao_room r ON r.id = m.room_id
       ORDER BY m.received_at DESC
       LIMIT 30`
  );

  return NextResponse.json({
    rooms: rooms.map((r) => ({
      id: r.id,
      room_name: r.room_name,
      msg_count: parseInt(r.msg_count, 10),
      last_msg: r.last_msg ? Number(r.last_msg) : null,
      first_msg: r.first_msg ? Number(r.first_msg) : null,
    })),
    recent: recent.map((r) => ({
      id: r.id,
      room_name: r.room_name,
      sender: r.sender,
      content: r.content,
      sent_at: Number(r.sent_at),
    })),
  });
}
