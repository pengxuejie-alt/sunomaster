import crypto from "crypto";
import { execFileSync } from "child_process";
import { getPool } from "./trend.js";

export const DOUYIN_HOT_BOARDS = [
  { code: "music", name: "音乐榜" },
  { code: "hot_search", name: "热搜榜" },
  { code: "rising", name: "上升热点" },
  { code: "topics", name: "话题热榜" },
  { code: "searches", name: "热门搜索词" },
];

const DAILY = new Set(["music"]);

function shanghaiParts(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value || "00";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}:${get("second")}`,
  };
}

export function shanghaiStamp(iso) {
  const { date, time } = shanghaiParts(iso ? new Date(iso) : new Date());
  return `${date} ${time}`;
}

function apiKey() {
  const current = String(process.env.DATAXAPI_API_KEY || "").trim();
  if (current.startsWith("dx_")) return current;
  if (process.platform !== "win32") return "";
  try {
    const value = execFileSync(
      "powershell",
      ["-NoProfile", "-Command", "[Environment]::GetEnvironmentVariable('DATAXAPI_API_KEY','User')"],
      { encoding: "utf8" },
    ).trim();
    if (value.startsWith("dx_")) {
      process.env.DATAXAPI_API_KEY = value;
      return value;
    }
  } catch {
    /* 用户环境里还没有 Key */
  }
  return "";
}

async function hasSnapshotToday(code) {
  const pool = getPool();
  const day = shanghaiParts(new Date()).date;
  const start = `${day} 00:00:00`;
  const [rows] = await pool.query(
    `
    SELECT 1 AS ok
    FROM music_trend_snapshot
    WHERE platform = 'douyin' AND chart_code = ?
      AND snapshot_date >= ? AND snapshot_date < DATE_ADD(?, INTERVAL 1 DAY)
    LIMIT 1
    `,
    [code, start, start],
  );
  return Boolean(rows[0]);
}

export async function saveDouyinTrend(code, payload) {
  const board = DOUYIN_HOT_BOARDS.find((item) => item.code === code);
  if (!board) throw new Error("没有这张抖音热榜。");
  const items = Array.isArray(payload?.data?.items) ? payload.data.items : [];
  if (!items.length) throw new Error("这张榜是空的，没有写入。");
  const stamp = shanghaiStamp(payload?.meta?.fetched_at);
  const pool = getPool();
  const [prevRows] = await pool.query(
    `
    SELECT platform_song_id, rank_no
    FROM music_trend_snapshot
    WHERE platform = 'douyin' AND chart_code = ? AND snapshot_date = (
      SELECT MAX(snapshot_date) FROM music_trend_snapshot
      WHERE platform = 'douyin' AND chart_code = ? AND snapshot_date < ?
    )
    `,
    [code, code, stamp],
  );
  const prev = new Map(prevRows.map((row) => [String(row.platform_song_id), Number(row.rank_no)]));
  const values = items.map((item, index) => {
    const rank = Number(item.rank) > 0 ? Number(item.rank) : index + 1;
    const id = String(item.id || item.name || rank).slice(0, 128);
    const prevRank = prev.has(id) ? prev.get(id) : null;
    return [
      "douyin",
      code,
      board.name,
      stamp,
      rank,
      id,
      String(item.name || "").slice(0, 256),
      item.ext?.artist ? String(item.ext.artist).slice(0, 256) : null,
      item.heat == null ? null : Number(item.heat),
      item.ext?.views == null ? null : Number(item.ext.views),
      stamp,
      "dataxapi",
      prevRank,
      prevRank == null ? null : prevRank - rank,
      prev.size && !prev.has(id) ? 1 : 0,
      0,
    ];
  });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      "DELETE FROM music_trend_snapshot WHERE platform = 'douyin' AND chart_code = ? AND snapshot_date = ?",
      [code, stamp],
    );
    await conn.query(
      `
      INSERT INTO music_trend_snapshot
        (platform, chart_code, chart_name, snapshot_date, rank_no, platform_song_id,
         song_name, singer_name, raw_metric, play_count, collected_at, collector_version,
         prev_rank_no, rank_delta, new_on_chart, trend_score)
      VALUES ?
      `,
      [values],
    );
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
  return { code, name: board.name, count: values.length, snapshotAt: stamp };
}

async function fetchBoard(code, key) {
  const url = new URL("https://api.dataxapi.com/v1/douyin/trends/list");
  url.searchParams.set("board", code);
  url.searchParams.set("view", "full");
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${key}`,
      "Idempotency-Key": crypto.randomUUID(),
      "X-Max-Price": "0.002",
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.code !== "ok") {
    const message = body.message_zh || body.message || `HTTP ${response.status}`;
    console.log(`[douyin-trends] ${code} ${message}`);
    if (body.top_up_url) console.log(`[douyin-trends] top up ${body.top_up_url}`);
    return null;
  }
  return body;
}

export async function refreshDouyinTrendsDaily() {
  const missing = [];
  for (const board of DOUYIN_HOT_BOARDS) {
    if (!DAILY.has(board.code)) continue;
    if (await hasSnapshotToday(board.code)) {
      console.log(`[douyin-trends] ${board.code} already stored today`);
      continue;
    }
    missing.push(board);
  }
  if (!missing.length) return;
  const key = apiKey();
  if (!key) {
    console.log("[douyin-trends] DATAXAPI_API_KEY missing, skip daily fetch");
    return;
  }
  for (const board of missing) {
    const body = await fetchBoard(board.code, key);
    if (!body) continue;
    const saved = await saveDouyinTrend(board.code, body);
    const amount = body.meta?.billing?.amount || "0.002";
    console.log(`[douyin-trends] stored ${saved.count} ${saved.name} charged $${amount}`);
  }
}

function msUntilNextShanghai(hour, minute) {
  const now = shanghaiParts(new Date());
  const [year, month, day] = now.date.split("-").map(Number);
  const [hh, mm, ss] = now.time.split(":").map(Number);
  const nowMs = Date.UTC(year, month - 1, day, hh, mm, ss);
  let target = Date.UTC(year, month - 1, day, hour, minute, 0);
  if (target <= nowMs) target += 24 * 60 * 60 * 1000;
  return target - nowMs;
}

export function startDouyinTrendSchedule() {
  refreshDouyinTrendsDaily().catch((error) => console.log(`[douyin-trends] ${error.message}`));
  const wait = msUntilNextShanghai(0, 10);
  setTimeout(() => {
    refreshDouyinTrendsDaily().catch((error) => console.log(`[douyin-trends] ${error.message}`));
    setInterval(() => {
      refreshDouyinTrendsDaily().catch((error) => console.log(`[douyin-trends] ${error.message}`));
    }, 24 * 60 * 60 * 1000);
  }, wait);
  console.log(`[douyin-trends] daily music chart, next fetch in ${Math.round(wait / 1000)}s`);
}
