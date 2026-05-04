/**
 * 긴급 메시지 판정 (Claude Haiku)
 *  - 1차 키워드 필터 (빠름, 무료)
 *  - 2차 Claude 검증 (정확)
 *
 * 긴급 기준:
 *  - "지금 / 당장 / 급함 / 긴급 / 오늘까지 / 내일까지 / 취소 / 연기 / 문제 / 장애" 등
 *  - 의사결정 즉시 필요
 *  - 기한 임박
 *  - 단순 인사·잡담은 제외
 */

import Anthropic from "@anthropic-ai/sdk";

const URGENT_KEYWORDS = [
  "긴급", "급함", "급해", "지금", "당장", "ASAP", "asap",
  "오늘까지", "내일까지", "마감",
  "취소", "연기", "변경",
  "문제", "장애", "에러", "이슈",
  "확인 부탁", "확인부탁", "확인좀",
  "도와", "도와줘",
  "결제", "환불",
  "사고", "응급",
  "출근", "지각",
  "전화", "콜", "연락",
];

function keywordHit(content: string): boolean {
  const lower = content.toLowerCase();
  return URGENT_KEYWORDS.some((k) => lower.includes(k.toLowerCase()));
}

export interface UrgencyResult {
  urgent: boolean;
  reason: string;
  source: "keyword-skip" | "claude" | "fallback";
}

/**
 * 메시지 1건의 긴급도 판정
 * 키워드 필터 통과 못 하면 즉시 false
 * 통과하면 Claude로 정확도 검증
 */
export async function detectUrgency(
  room: string,
  sender: string,
  content: string
): Promise<UrgencyResult> {
  // 1차: 키워드 필터
  if (!keywordHit(content)) {
    return { urgent: false, reason: "키워드 매칭 안 됨", source: "keyword-skip" };
  }

  // 2차: Claude (오탐 방지)
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    // Claude 키 없으면 키워드만으로 판단 (보수적: 긴급으로 처리)
    return { urgent: true, reason: "키워드 매칭 (Claude 미설정)", source: "fallback" };
  }

  const client = new Anthropic({ apiKey });
  const model = "claude-haiku-4-5-20251001"; // 빠르고 저렴

  const prompt = `다음은 한국 사업가 운영진의 카카오톡 메시지입니다.

방: ${room}
발신: ${sender}
내용: ${content}

이 메시지가 **운영자에게 즉시 알림이 갈 만한 긴급한 메시지**인지 판정해주세요.

긴급 = 다음 중 하나
- 지금/당장 의사결정 필요
- 기한 임박 (오늘/내일까지)
- 사고·장애·문제 발생
- 일정 취소·연기·변경
- 결제/환불/사고/응급 상황
- 운영진이 못 보면 손해 발생할 일

긴급 X
- 단순 인사·잡담
- 일반 정보 공유
- 칭찬·격려
- 농담

JSON만 출력 (다른 텍스트 없이):
{"urgent": true|false, "reason": "한 줄 사유"}`;

  try {
    const resp = await client.messages.create({
      model,
      max_tokens: 100,
      messages: [{ role: "user", content: prompt }],
    });
    const block = resp.content.find((b) => b.type === "text");
    const text = block && "text" in block ? block.text.trim() : "";
    const cleaned = text.replace(/```json\n?|```/g, "").trim();
    const data = JSON.parse(cleaned);
    return {
      urgent: !!data.urgent,
      reason: data.reason || "",
      source: "claude",
    };
  } catch {
    // 실패 시 보수적: 키워드 매칭됐으니 긴급으로
    return { urgent: true, reason: "키워드 매칭 (Claude 호출 실패)", source: "fallback" };
  }
}
