"use client";

import { useEffect, useState } from "react";

interface Room {
  id: string;
  room_name: string;
  msg_count: number;
  last_msg: number | null;
  first_msg: number | null;
}

interface Msg {
  id: string;
  room_name: string;
  sender: string;
  content: string;
  sent_at: number;
}

export default function Home() {
  const [needLogin, setNeedLogin] = useState(true);
  const [password, setPassword] = useState("");
  const [loginErr, setLoginErr] = useState<string | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [recent, setRecent] = useState<Msg[]>([]);

  async function refresh() {
    const r = await fetch("/api/stats");
    if (r.status === 401) {
      setNeedLogin(true);
      return;
    }
    const d = await r.json();
    setRooms(d.rooms || []);
    setRecent(d.recent || []);
    setNeedLogin(false);
  }

  useEffect(() => { refresh(); }, []);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setLoginErr(null);
    const r = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    const d = await r.json();
    if (!r.ok) { setLoginErr(d.error || "로그인 실패"); return; }
    setPassword("");
    refresh();
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setNeedLogin(true);
    setRooms([]);
    setRecent([]);
  }

  if (needLogin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <form onSubmit={login} className="w-full max-w-sm bg-white rounded-lg border border-gray-200 p-6 shadow-sm space-y-4">
          <h1 className="text-xl font-bold text-gray-900">운영회의 봇 어드민</h1>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="관리자 비밀번호" required
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-gray-900 focus:outline-none" />
          <button type="submit" className="w-full bg-gray-900 hover:bg-gray-800 text-white font-semibold py-2 rounded-md text-sm">로그인</button>
          {loginErr && <div className="text-sm text-red-600">{loginErr}</div>}
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-gray-900 text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex items-center h-14">
          <div className="flex items-center gap-2 font-bold text-lg">
            <span className="bg-amber-500 text-white px-2 py-0.5 rounded text-xs font-mono">μ</span>
            운영회의 봇
          </div>
          <div className="ml-auto flex gap-3 text-sm">
            <button onClick={refresh} className="text-gray-300 hover:text-white">새로고침</button>
            <button onClick={logout} className="text-gray-400 hover:text-white text-xs">로그아웃</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-8 space-y-6">
        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-3">단톡방별 누적</h2>
          {rooms.length === 0 ? (
            <div className="bg-white rounded-lg border border-dashed border-gray-300 p-8 text-center text-gray-400 text-sm">
              아직 수집된 메시지가 없습니다. 안드로이드 봇이 메시지를 보내면 여기에 표시됩니다.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {rooms.map((r) => (
                <div key={r.id} className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
                  <div className="font-semibold text-gray-900 truncate">{r.room_name}</div>
                  <div className="text-2xl font-bold text-amber-600 mt-1">{r.msg_count.toLocaleString()}</div>
                  <div className="text-xs text-gray-500 mt-1">메시지</div>
                  <div className="text-xs text-gray-400 mt-2">
                    마지막: {r.last_msg ? new Date(r.last_msg).toLocaleString() : "—"}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-3">최근 메시지 30개</h2>
          <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="text-left px-3 py-2">시간</th>
                  <th className="text-left px-3 py-2">방</th>
                  <th className="text-left px-3 py-2">발신</th>
                  <th className="text-left px-3 py-2">내용</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {recent.length === 0 && (
                  <tr><td colSpan={4} className="px-3 py-6 text-center text-gray-400">메시지 없음</td></tr>
                )}
                {recent.map((m) => (
                  <tr key={m.id} className="hover:bg-gray-50">
                    <td className="px-3 py-2 text-xs text-gray-500 whitespace-nowrap">{new Date(m.sent_at).toLocaleString()}</td>
                    <td className="px-3 py-2 text-xs text-gray-700 whitespace-nowrap">{m.room_name}</td>
                    <td className="px-3 py-2 font-medium text-gray-900 whitespace-nowrap">{m.sender}</td>
                    <td className="px-3 py-2 text-gray-700">{m.content}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="text-xs text-gray-500 leading-relaxed">
          📱 봇 webhook: <code className="bg-gray-100 px-1 py-0.5 rounded">POST /api/kakao/webhook</code>
          <br />🔑 헤더: <code className="bg-gray-100 px-1 py-0.5 rounded">X-Bot-Token</code>
          <br />📦 Body: <code className="bg-gray-100 px-1 py-0.5 rounded">{`{"room":"...","sender":"...","content":"..."}`}</code>
        </section>
      </main>
    </div>
  );
}
