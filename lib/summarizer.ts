/**
 * 카카오 메시지 → Claude로 요약 생성
 *
 * 입력: 방별로 그룹된 메시지
 * 출력: 마크다운 요약 (스케줄·주요 정보·액션 아이템)
 */

import Anthropic from "@anthropic-ai/sdk";
import { queryAll } from "./db";

export interface MessageRow {
  room_name: string;
  sender: string;
  content: string;
  sent_at: number;
}

export async function fetchMessages(
  windowStart: number,
  windowEnd: number
): Promise<MessageRow[]> {
  return await queryAll<any>(
    `SELECT r.room_name, m.sender, m.content, m.sent_at::bigint AS sent_at
       FROM kakao_message m
       JOIN kakao_room r ON r.id = m.room_id
       WHERE m.sent_at >= $1 AND m.sent_at < $2
       ORDER BY r.room_name, m.sent_at ASC`,
    [windowStart, windowEnd]
  ).then((rows) =>
    rows.map((r) => ({ ...r, sent_at: Number(r.sent_at) }))
  );
}

function formatMessages(messages: MessageRow[]): string {
  // 방별 그룹
  const byRoom: Record<string, MessageRow[]> = {};
  for (const m of messages) {
    if (!byRoom[m.room_name]) byRoom[m.room_name] = [];
    byRoom[m.room_name].push(m);
  }
  const parts: string[] = [];
  for (const [room, msgs] of Object.entries(byRoom)) {
    parts.push(`\n[${room}] (${msgs.length}건)`);
    for (const m of msgs) {
      const t = new Date(m.sent_at).toLocaleTimeString("ko-KR", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      parts.push(`${t} ${m.sender}: ${m.content}`);
    }
  }
  return parts.join("\n");
}

export async function summarize(
  messages: MessageRow[],
  windowLabel: string
): Promise<string> {
  if (messages.length === 0) {
    return `📭 ${windowLabel}\n\n수집된 메시지 없음`;
  }

  const formatted = formatMessages(messages);
  const totalMsg = messages.length;
  const rooms = [...new Set(messages.map((m) => m.room_name))].length;

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return `📋 ${windowLabel}\n\n메시지 ${totalMsg}건 / 방 ${rooms}개\n\n(Claude API 키 미설정 — 원문 일부 발췌)\n\n${formatted.slice(0, 2000)}`;
  }

  const client = new Anthropic({ apiKey });
  const model = process.env.ANTHROPIC_MODEL || "claude-opus-4-7";

  // 회의 방 (env로 변경 가능, 기본값 "부학당화이팅")
  const meetingRoom = process.env.MEETING_ROOM_NAME || "부학당화이팅";

  const prompt = `다음은 한국 사업가 운영진의 카카오톡 단톡방 대화입니다. ${windowLabel}.

${formatted}

위 대화를 정리해서 텔레그램 메시지 형태로 요약해주세요.

## 요구 형식 (마크다운, 텔레그램 호환)

📋 **${windowLabel}**
메시지 N건 / 방 M개

## 🗓️ 주요 스케줄
- (날짜·시간 + 일정 내용. 없으면 "특별한 일정 없음")

## 💡 주요 정보·결정 사항
- (사업 운영 관련 중요 정보, 결정, 합의된 내용. 단톡방별로 묶어서)

## ✅ 액션 아이템 (해야 할 일)
- (담당자 + 해야 할 것)

## ⚠️ 이슈·우려
- (논의된 문제, 리스크. 없으면 생략)

## 📋 금요일 회의 안건 (방: "${meetingRoom}" 메시지 전용)
- "${meetingRoom}" 방에서 나온 대화 중 **금요일 운영진 회의에서 다뤄야 할 주제**들을 안건 형식으로 정리
- 형식: "안건 N — 제목 / 배경 1줄 / 결정 필요 사항 1줄"
- 그 방 메시지가 없으면 "이 윈도우에 안건 후보 없음"
- 이 섹션은 그 방 대화가 없어도 항상 포함 (헤더만이라도)

## 💬 그 외 핵심 대화 (선택)
- (위에 안 들어가지만 운영진이 알아둘 만한 가벼운 이슈)

## 작성 원칙
- 단순 인사·잡담은 제외
- 구체 인용 사용 (누가 무슨 말을 했는지)
- 단톡방이 여러 개면 각 방별로 묶어서
- "${meetingRoom}" 방 메시지는 일반 정리 + 회의 안건 양쪽에 분류 가능 (의도)
- 2000자 이내로 압축
- 텔레그램 Markdown 호환 (* 만 사용, ** 굵게)
- 이모지로 가독성 향상
- 한국어`;

  try {
    const resp = await client.messages.create({
      model,
      max_tokens: 2000,
      messages: [{ role: "user", content: prompt }],
    });
    const block = resp.content.find((b) => b.type === "text");
    return block && "text" in block ? block.text.trim() : "(Claude 응답 비어있음)";
  } catch (e: any) {
    return `📋 ${windowLabel}\n\n메시지 ${totalMsg}건 / 방 ${rooms}개\n\n⚠️ Claude 호출 실패: ${e.message}\n\n원문:\n${formatted.slice(0, 2000)}`;
  }
}
