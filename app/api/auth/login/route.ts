import { NextResponse } from "next/server";
import { createSession, setSessionCookie } from "@/lib/auth";

export async function POST(req: Request) {
  const { password } = await req.json();
  if (!password) {
    return NextResponse.json({ error: "비밀번호 필요" }, { status: 400 });
  }
  if (password !== process.env.ADMIN_PASSWORD) {
    return NextResponse.json({ error: "비밀번호 틀림" }, { status: 401 });
  }
  const token = await createSession();
  await setSessionCookie(token);
  return NextResponse.json({ ok: true });
}
