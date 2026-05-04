/**
 * Postgres (Neon) 클라이언트
 *  - meeting-bot 전용 테이블 (kakao_*, meeting_*)
 *  - microkeyword와 동일한 Neon DB 인스턴스 재사용 (테이블 분리)
 */

import { Pool } from "pg";

let _pool: Pool | null = null;
let _migrated = false;

function makePool(): Pool {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL 환경변수 없음");
  return new Pool({
    connectionString: url,
    ssl: url.includes("localhost") ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30_000,
  });
}

export function getPool(): Pool {
  if (!_pool) _pool = makePool();
  return _pool;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS kakao_room (
  id BIGSERIAL PRIMARY KEY,
  room_name TEXT UNIQUE NOT NULL,
  description TEXT,
  active BOOLEAN DEFAULT TRUE,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS kakao_message (
  id BIGSERIAL PRIMARY KEY,
  room_id BIGINT REFERENCES kakao_room(id) ON DELETE CASCADE,
  sender TEXT NOT NULL,
  content TEXT NOT NULL,
  sent_at BIGINT NOT NULL,
  received_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_kakao_msg_room_date ON kakao_message(room_id, sent_at);
CREATE INDEX IF NOT EXISTS idx_kakao_msg_received ON kakao_message(received_at);

CREATE TABLE IF NOT EXISTS meeting_minutes (
  id BIGSERIAL PRIMARY KEY,
  room_id BIGINT REFERENCES kakao_room(id) ON DELETE SET NULL,
  week_start BIGINT NOT NULL,
  week_end BIGINT NOT NULL,
  topics_json TEXT,
  agent_drafts_json TEXT,
  final_md TEXT,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_minutes_room_week ON meeting_minutes(room_id, week_start);

-- 일일 요약 로그
CREATE TABLE IF NOT EXISTS summary_log (
  id BIGSERIAL PRIMARY KEY,
  period TEXT NOT NULL,         -- 'morning' | 'evening' | 'manual'
  window_start BIGINT NOT NULL,
  window_end BIGINT NOT NULL,
  msg_count INTEGER NOT NULL,
  summary_md TEXT,
  telegram_msg_id BIGINT,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_summary_created ON summary_log(created_at);
`;

export async function ensureMigrated() {
  if (_migrated) return;
  await getPool().query(SCHEMA_SQL);
  _migrated = true;
}

export async function queryOne<T = any>(sql: string, params: any[] = []): Promise<T | null> {
  await ensureMigrated();
  const r = await getPool().query(sql, params);
  return (r.rows[0] as T) ?? null;
}

export async function queryAll<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  await ensureMigrated();
  const r = await getPool().query(sql, params);
  return r.rows as T[];
}

export async function exec(sql: string, params: any[] = []): Promise<void> {
  await ensureMigrated();
  await getPool().query(sql, params);
}

export async function execReturning<T = any>(sql: string, params: any[] = []): Promise<T> {
  await ensureMigrated();
  const r = await getPool().query(sql, params);
  return r.rows[0] as T;
}
