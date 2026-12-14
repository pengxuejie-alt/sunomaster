import { spawn } from "child_process";
import crypto from "crypto";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createAccounts } from "./lib/accounts.js";
import { createOAuth } from "./lib/oauth.js";
import { createSuno } from "./lib/suno.js";
import { createBilling } from "./lib/billing.js";
import { hikoonConfigured } from "./lib/hikoon.js";
import { mountPublish } from "./lib/publish.js";
import { GEMINI_MODEL, geminiComplete, readGeminiKey } from "./lib/gemini.js";
import {
  DEFAULT_BAILIAN_MODEL,
  engineCatalog,
  resolveBailianModel,
  resolveGeminiModel,
} from "./lib/models.js";
import { createDemo, refreshDemo, downloadClip } from "./lib/demo.js";
import { maestroTurn, composeHum, humInstruction, writerFrom, toSunoTags } from "./lib/maestro.js";
import { mountPromo } from "./lib/promo.js";
import { publicPrompts, rememberPrompt, sanitizePrompt } from "./lib/prompts.js";
import { hotSnapshotJson, loadChartBoard, loadDispatch, startDispatchSchedule } from "./lib/dispatch.js";
import { findLyrics } from "./lib/lyrics.js";
import { pingTrend } from "./lib/trend.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3800;
const HOST = process.env.HOST || "127.0.0.1";
const HINT_DIR = process.env.HINT_DIR || "D:\\hint";
const LYRIC_DIR = process.env.LYRIC_DIR || "D:\\lyricmaster\\web";
const HINT_PORT = Number(process.env.HINT_PORT) || 3781;
const LYRIC_PORT = Number(process.env.LYRIC_PORT) || 8766;
const INTERNAL_TOKEN = crypto.randomBytes(24).toString("hex");
const geminiKey = readGeminiKey(__dirname);
const VISIT_FILE = path.join(__dirname, "data", "visits.json");
const VISIT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function wholeCount(value, fallback) {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}

function loadVisits() {
  try {
    const data = JSON.parse(fs.readFileSync(VISIT_FILE, "utf8"));
    const ids = Array.isArray(data.ids) ? data.ids : [];
    const people = new Set(ids.map((id) => String(id).toLowerCase()).filter((id) => VISIT_ID.test(id)));
    return {
      ids: people,
      uses: wholeCount(data.uses, people.size),
      songs: wholeCount(data.songs, 0),
    };
  } catch {
    return { ids: new Set(), uses: 0, songs: 0 };
  }
}

const visits = loadVisits();

function saveVisits() {
  try {
    fs.mkdirSync(path.dirname(VISIT_FILE), { recursive: true });
    const payload = `${JSON.stringify({
      count: visits.ids.size,
      uses: visits.uses,
      songs: visits.songs,
      ids: [...visits.ids],
    })}\n`;
    const tmp = `${VISIT_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, payload);
    try {
      fs.renameSync(tmp, VISIT_FILE);
    } catch {
      fs.copyFileSync(tmp, VISIT_FILE);
      fs.unlinkSync(tmp);
    }
  } catch (error) {
    console.warn(`[sunomaster] 访客计数没写上：${error.message}`);
  }
}

function visitSnapshot() {
  return {
    people: visits.ids.size,
    uses: visits.uses,
    songs: visits.songs,
    count: visits.ids.size,
  };
}

function recordSongs(count) {
  const added = wholeCount(count, 0);
  if (!added) return visits.songs;
  visits.songs += added;
  saveVisits();
  return visits.songs;
}

function loadEnv(file) {
  let text = "";
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return;
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index < 1) continue;
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnv(path.join(__dirname, ".env"));
loadEnv(process.env.TREND_ENV || "C:\\Users\\XIAO KA\\trend\\.env.local");

const billing = createBilling(__dirname);
const accounts = createAccounts(__dirname);
const oauth = createOAuth(__dirname, accounts.signInProvider);
const suno = createSuno(__dirname, accounts.sessionUser);

function withAccount(handler) {
  return (req, res) => {
    req.account = accounts.sessionUser(req);
    return handler(req, res);
  };
}
const children = [];

function startEngine(name, command, args, cwd, env) {
  if (!fs.existsSync(cwd)) {
    console.warn(`[sunomaster] ${name} 目录不存在：${cwd}`);
    return null;
  }
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const prefix = `[${name}] `;
  child.stdout.on("data", (chunk) => process.stdout.write(prefix + chunk.toString()));
  child.stderr.on("data", (chunk) => process.stderr.write(prefix + chunk.toString()));
  child.on("exit", (code) => console.warn(`[sunomaster] ${name} 退出 ${code}`));
  children.push(child);
  return child;
}

startEngine("hint", process.execPath, ["server.js"], HINT_DIR, {
  PORT: String(HINT_PORT),
  HOST: "127.0.0.1",
  BASE_PATH: "",
});
startEngine("lyric", process.env.PYTHON || (process.platform === "win32" ? "python" : "python3"), ["server.py"], LYRIC_DIR, {
  PORT: String(LYRIC_PORT),
  HOST: "127.0.0.1",
  PYTHONUNBUFFERED: "1",
  PYTHONIOENCODING: "utf-8",
});

function stopChildren() {
  for (const child of children) {
    if (!child.killed) child.kill();
  }
}
process.on("exit", stopChildren);
process.on("SIGINT", () => { stopChildren(); process.exit(0); });
process.on("SIGTERM", () => { stopChildren(); process.exit(0); });

function wantsBailian(body) {
  const engine = String(body?.engine || body?.provider || "gemini").toLowerCase();
  return engine === "bailian" || engine === "qwen" || engine === "dashscope";
}

function bailianConfig() {
  return {
    key: String(process.env.BAILIAN_API_KEY || "").trim(),
    base: String(process.env.BAILIAN_API_BASE || "").trim(),
    model: String(process.env.BAILIAN_MODEL || DEFAULT_BAILIAN_MODEL).trim() || DEFAULT_BAILIAN_MODEL,
  };
}

function clientBailianKey(body) {
  const api = body?.api && typeof body.api === "object" ? body.api : null;
  return String(body?.apiKey || api?.key || "").trim();
}

function fillServerBailian(body) {
  if (clientBailianKey(body)) {
    const api = body?.api && typeof body.api === "object" ? body.api : null;
    const model = resolveBailianModel(body?.model || api?.model, bailianConfig().model);
    body.model = model;
    if (api) body.api = { ...api, model };
    return;
  }
  const saved = bailianConfig();
  if (!saved.key || !saved.base) {
    const error = new Error("服务器还没配百炼密钥。");
    error.status = 503;
    throw error;
  }
  const model = resolveBailianModel(body?.model || body?.api?.model, saved.model);
  body.provider = "bailian";
  body.apiBase = saved.base;
  body.apiKey = saved.key;
  body.model = model;
  body.api = { base: saved.base, model, key: saved.key };
}

async function forward(port, targetPath, req, res, timeoutMs) {
  const url = `http://127.0.0.1:${port}${targetPath}`;
  try {
    const response = await fetch(url, {
      method: req.method,
      headers: { "Content-Type": "application/json" },
      body: req.method === "GET" || req.method === "HEAD" ? undefined : JSON.stringify(req.body || {}),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await response.text();
    res.status(response.status);
    res.type(response.headers.get("content-type") || "application/json");
    res.send(text);
  } catch (error) {
    const down = error?.cause?.code === "ECONNREFUSED" || error?.name === "TimeoutError";
    res.status(down ? 503 : 502).json({
      error: down ? "这个模块还在启动，请稍后再试。" : (error.message || "转发失败"),
    });
  }
}

async function forwardJson(port, targetPath, req, timeoutMs) {
  const url = `http://127.0.0.1:${port}${targetPath}`;
  try {
    const response = await fetch(url, {
      method: req.method,
      headers: { "Content-Type": "application/json" },
      body: req.method === "GET" || req.method === "HEAD" ? undefined : JSON.stringify(req.body || {}),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, data };
  } catch (error) {
    const down = error?.cause?.code === "ECONNREFUSED" || error?.name === "TimeoutError";
    const wrapped = new Error(down ? "这个模块还在启动，请稍后再试。" : (error.message || "转发失败"));
    wrapped.status = down ? 503 : 502;
    throw wrapped;
  }
}

const FEATURE_CREDITS = 10;
const LYRIC_PAID = new Set(["/chat", "/expand"]);

function accountRef(req) {
  return String(req.account?.id || "").trim().toLowerCase();
}

function chargeAccount(req, amount, emptyMessage, shortMessage) {
  const ref = accountRef(req);
  if (!ref) {
    const error = new Error(emptyMessage);
    error.status = 401;
    throw error;
  }
  try {
    const credits = billing.spendCredits(ref, amount);
    return { ref, amount, credits };
  } catch (error) {
    if (error.status === 402) error.message = shortMessage;
    throw error;
  }
}

function refundCharge(charge) {
  if (!charge?.ref || !charge?.amount) return null;
  try {
    return billing.refundCredits(charge.ref, charge.amount);
  } catch {
    return null;
  }
}

const app = express();
app.post("/api/stripe/webhook", express.raw({ type: "application/json" }), billing.webhook);
app.use(express.json({ limit: "40mb" }));
app.use(express.urlencoded({ extended: false }));

app.post("/api/stripe/checkout", withAccount(billing.checkout));
app.post("/api/stripe/portal", withAccount(billing.portal));
app.get("/api/stripe/status", withAccount(billing.status));
app.get("/api/stripe/catalog", billing.catalog);
app.post("/api/stripe/invoices", billing.createInvoice);
app.post("/api/auth/register", accounts.register);
app.post("/api/auth/login", accounts.login);
app.post("/api/auth/logout", accounts.logout);
app.get("/api/auth/me", withAccount(accounts.me));
app.get("/api/auth/oauth/:provider", oauth.start);
app.get("/api/auth/oauth/:provider/callback", oauth.callback);
app.post("/api/auth/oauth/:provider/callback", oauth.callback);
app.get("/oauth/suno-client.json", suno.clientMetadata);
app.get("/api/suno/status", withAccount(suno.status));
app.post("/api/suno/unbind", withAccount(suno.unbind));
app.get("/api/suno/oauth/start", suno.start);
app.get("/api/suno/oauth/callback", suno.callback);

app.get("/api/health", async (_req, res) => {
  const probe = async (url) => {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      return response.ok;
    } catch {
      return false;
    }
  };
  const [trendResult, hint, lyric] = await Promise.all([
    pingTrend()
      .then((result) => ({ ok: result.ok, error: "" }))
      .catch((error) => ({ ok: false, error: error.message || "数据库连不上" })),
    probe(`http://127.0.0.1:${HINT_PORT}/api/health`),
    probe(`http://127.0.0.1:${LYRIC_PORT}/api/tongues`),
  ]);
  res.json({
    ok: true,
    hint,
    lyric,
    trend: trendResult.ok,
    trendError: trendResult.error,
    engine: "gemini",
    model: GEMINI_MODEL,
    gemini: Boolean(geminiKey),
    bailian: Boolean(bailianConfig().key),
    stripe: Boolean(process.env.STRIPE_SECRET_KEY),
    hikoon: hikoonConfigured(),
  });
});

app.post("/api/visit", (req, res) => {
  const id = String(req.body?.id || "").trim().toLowerCase();
  res.setHeader("Cache-Control", "no-store");
  if (VISIT_ID.test(id)) {
    if (!visits.ids.has(id)) visits.ids.add(id);
    visits.uses += 1;
    saveVisits();
  }
  res.json(visitSnapshot());
});

app.get("/api/engine", (_req, res) => {
  const catalog = engineCatalog();
  res.json({
    ...catalog,
    model: resolveGeminiModel(process.env.GEMINI_MODEL || catalog.defaultModel),
    geminiReady: Boolean(geminiKey),
    bailianReady: Boolean(bailianConfig().key),
    bailianModel: bailianConfig().model,
  });
});

app.get("/api/charts", (_req, res) => {
  res.setHeader("Cache-Control", "public, max-age=1800");
  try {
    const data = loadDispatch();
    res.json(data || { ok: false, pending: true });
  } catch (error) {
    res.status(502).json({ ok: false, error: error.message || "读不到榜单。" });
  }
});

app.get("/api/chart", async (req, res) => {
  try {
    const data = await loadChartBoard(String(req.query.platform || ""), String(req.query.code || ""));
    res.json(data);
  } catch (error) {
    res.status(400).json({ ok: false, error: error.message || "读不到这张榜。" });
  }
});

function lyricApi(model) {
  return {
    base: `http://127.0.0.1:${PORT}/compat/v1`,
    model: resolveGeminiModel(model),
    key: INTERNAL_TOKEN,
  };
}

function bailianApi(model) {
  const saved = bailianConfig();
  if (!saved.key || !saved.base) {
    const error = new Error("服务器还没配百炼密钥。");
    error.status = 503;
    throw error;
  }
  return { base: saved.base, model: resolveBailianModel(model, saved.model), key: saved.key };
}

function useRequestedEngine(body) {
  if (!wantsBailian(body)) {
    body.provider = "gemini";
    body.apiKey = geminiKey;
    body.model = resolveGeminiModel(body.model);
    return;
  }
  fillServerBailian(body);
}

async function generateFromHint(body) {
  const payload = {
    song: body.song,
    artist: body.artist,
    direction: body.direction,
    lyrics: body.lyrics || "",
  };
  const audioData = String(body.audio?.data || "").replace(/^data:[^,]+,/, "").replace(/\s/g, "");
  if (audioData) {
    payload.audio = {
      mimeType: String(body.audio.mimeType || body.audio.mime || "audio/mpeg"),
      data: audioData,
    };
  }
  if (audioData || !wantsBailian(body)) {
    payload.provider = "gemini";
    payload.apiKey = geminiKey;
    payload.model = resolveGeminiModel(body.model);
  } else {
    payload.model = body.model;
    fillServerBailian(payload);
  }
  const response = await fetch(`http://127.0.0.1:${HINT_PORT}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(200000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.result) {
    const error = new Error(data.error || "作曲没写成");
    error.status = response.status || 502;
    throw error;
  }
  return data.result;
}

function sameName(left, right) {
  return String(left || "").replace(/\s/g, "").toLowerCase() === String(right || "").replace(/\s/g, "").toLowerCase();
}

async function writeWithLyricist({ lyricist, theme, tongue, vocal, mood, engine, model, rhythm }) {
  const listed = await fetch(`http://127.0.0.1:${LYRIC_PORT}/api/skills`, { signal: AbortSignal.timeout(8000) });
  const skills = listed.ok ? await listed.json() : [];
  const rows = Array.isArray(skills) ? skills : [];
  const name = String(lyricist || "").replace(/\s/g, "").toLowerCase();
  const skill = rows.find((item) => sameName(item.name, lyricist))
    || rows.find((item) => {
      const label = String(item.name || "").replace(/\s/g, "").toLowerCase();
      return label && (label.includes(name) || name.includes(label));
    });
  if (!skill) {
    const error = new Error("没有这位词人");
    error.status = 404;
    throw error;
  }
  if (skill.status !== "ready" || !skill.styles?.length) {
    const error = new Error("写法还没提炼完");
    error.status = 400;
    throw error;
  }
  const span = Math.round(Number(rhythm) || 0);
  const message = [
    `请用${skill.name}的笔法写一首完整的歌。`,
    theme ? `主题：${theme}。` : "",
    vocal ? `人声：${vocal}。` : "",
    mood ? `情绪：${mood}。` : "",
    tongue === "yue" ? "用粤语写。" : tongue === "en" ? "用英语写。" : "用国语写。",
    span >= 8 ? `已经有一段约 ${span} 秒的哼唱。句子和气口按这个长度写，让词能顺着哼唱唱完。` : "主歌、副歌和桥段都要写全，不要只写一段。",
    "不要用铁血丹心、依稀往梦、杀敌献青春、射雕英雄传这些字眼。",
  ].filter(Boolean).join("");
  const response = await fetch(`http://127.0.0.1:${LYRIC_PORT}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      skillId: skill.id,
      message,
      lyric: "",
      history: [],
      tongue: tongue === "yue" ? "yue" : "cmn",
      theme: theme || "",
      scheme: "chorus",
      structure: "standard",
      length: "mid",
      tightness: "wide",
      register: "written",
      api: wantsBailian({ engine }) ? bailianApi(model) : lyricApi(model),
    }),
    signal: AbortSignal.timeout(170000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) {
    const error = new Error(data.error || "作词没写成");
    error.status = response.status || 502;
    throw error;
  }
  const banned = /铁血丹心|依稀往梦|杀敌献青春|射雕英雄传/g;
  return {
    lyrics: String(data.lyric || "").replace(banned, ""),
    title: String(data.title || "").replace(banned, ""),
    note: String(data.reply || "").replace(banned, ""),
  };
}

function lyricSheet(data) {
  const direct = String(data?.lyric || data?.lyrics || "").trim();
  if (direct) return { lyrics: direct, title: String(data?.title || "").trim() };
  const reply = String(data?.reply || "");
  const match = reply.match(/(\[(?:Intro|Verse|Pre-Chorus|Chorus|Bridge|Outro|主歌|副歌|桥段)[^\]]*\][\s\S]+)/i);
  if (!match) return { lyrics: "", title: "" };
  return { lyrics: match[1].trim(), title: String(data?.title || "").trim() };
}

function coverTongue(style, notes) {
  const text = `${style || ""} ${notes || ""}`;
  if (/cantonese|粤语|粵語/i.test(text)) return "yue";
  if (/\benglish\b|sung in english/i.test(text)) return "en";
  return "cmn";
}

async function writePlainLyric({ theme, tongue, vocal, mood, style, notes, engine, model }) {
  const message = [
    "请写一首完整的新歌歌词，直接给出整首，段名用方括号单独成行。",
    "参考的是一首成品歌，不是一段哼唱。听感可以靠近它，句子、意象和歌名都要新写，不要复述原词，也不要沿用原歌名。",
    style ? `曲风：${String(style).slice(0, 1000)}` : "",
    notes ? `听感：${String(notes).slice(0, 400)}` : "",
    theme ? `主题：${theme}。` : "",
    vocal ? `人声：${vocal}。` : "",
    mood ? `情绪：${mood}。` : "",
    tongue === "yue" ? "用粤语写。" : tongue === "en" ? "用英语写。" : "用国语写。",
    "主歌和副歌都要有，长度够唱大约三到四分钟。",
  ].filter(Boolean).join("");
  let response;
  try {
    response = await fetch(`http://127.0.0.1:${LYRIC_PORT}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        skillId: "",
        message,
        lyric: "",
        history: [],
        tongue: tongue === "yue" ? "yue" : "cmn",
        theme: theme || "",
        scheme: "chorus",
        structure: "standard",
        length: "mid",
        tightness: "wide",
        register: "written",
        api: wantsBailian({ engine }) ? bailianApi(model) : lyricApi(model),
      }),
      signal: AbortSignal.timeout(170000),
    });
  } catch (error) {
    const down = error?.cause?.code === "ECONNREFUSED" || error?.name === "TimeoutError";
    const wrapped = new Error(down ? "作词还在启动，请稍后再试。" : "作词没写成");
    wrapped.status = down ? 503 : 502;
    throw wrapped;
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) {
    const error = new Error(data.error || "作词没写成");
    error.status = response.status || 502;
    throw error;
  }
  const sheet = lyricSheet(data);
  return { lyrics: sheet.lyrics, title: sheet.title, note: data.reply || "" };
}

app.get("/api/maestro/prompts", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, ...publicPrompts() });
});

const MAESTRO_CHAT_CREDITS = 1;
const MAESTRO_MAKE_CREDITS = 10;

function maestroBill(req) {
  const ref = String(req.account?.id || "").trim().toLowerCase();
  const loggedIn = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ref);
  let spent = 0;
  let credits = null;
  let sawChat = false;
  async function onBill(kind) {
    if (!loggedIn) {
      const error = new Error("请先登录。问榜不扣积分，对话每句 1 积分，做成一首 10 积分。");
      error.status = 401;
      throw error;
    }
    const amount = kind === "make" ? (sawChat ? MAESTRO_MAKE_CREDITS - MAESTRO_CHAT_CREDITS : MAESTRO_MAKE_CREDITS) : MAESTRO_CHAT_CREDITS;
    try {
      credits = billing.spendCredits(ref, amount);
    } catch (error) {
      if (error.status === 402) {
        error.message = kind === "make" ? "积分不足，做成一首需要 10 积分。" : "积分不足，这句对话需要 1 积分。";
      }
      throw error;
    }
    spent += amount;
    if (kind === "chat") sawChat = true;
  }
  function refund() {
    if (spent > 0) {
      credits = billing.refundCredits(ref, spent);
      spent = 0;
    }
    return credits;
  }
  return { onBill, refund, credits: () => credits };
}

app.post("/api/maestro", async (req, res) => {
  req.account = accounts.sessionUser(req);
  const bill = maestroBill(req);
  const shown = rememberPrompt(req.body?.message);
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
  const send = (event, data) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  try {
    const bailian = wantsBailian(req.body);
    const model = bailian
      ? resolveBailianModel(req.body?.model, bailianConfig().model)
      : resolveGeminiModel(req.body?.model);
    const data = await maestroTurn({
      apiKey: geminiKey,
      model: bailian ? resolveGeminiModel() : model,
      message: req.body?.message,
      history: req.body?.history,
      brief: req.body?.brief,
      askCount: req.body?.askCount,
      generate: (body) => generateFromHint({ ...body, engine: bailian ? "bailian" : "gemini", model }),
      writeLyric: (input) => writeWithLyricist({ ...input, engine: bailian ? "bailian" : "gemini", model }),
      humSeconds: Number(req.body?.humSeconds) || 0,
      onBill: bill.onBill,
      onTrace: (item) => send(item?.type === "thought" ? "thought" : "note", { text: String(item?.text || "") }),
    });
    console.log(`[maestro] ${data.action} ${shown || sanitizePrompt(req.body?.message) || "(未收录)"}`);
    const credits = bill.credits();
    send("done", { ok: true, ...data, ...(credits == null ? {} : { credits }) });
  } catch (error) {
    let credits = null;
    try { credits = bill.refund(); } catch { /* 退回失败时仍返回原来的原因 */ }
    const raw = String(error?.message || "");
    const down = error?.cause?.code === "ECONNREFUSED" || error?.name === "TimeoutError";
    const shown = down
      ? "作曲或作词还在启动，请稍后再试。"
      : (/[\u4e00-\u9fff]/.test(raw) ? raw : "这句没答上来，再发一次。");
    if (raw && raw !== shown) console.error(`[maestro] ${raw.slice(0, 200)}`);
    send("error", {
      error: shown,
      ...(credits == null ? {} : { credits }),
    });
  }
  res.end();
});

app.get("/api/lyrics", async (req, res) => {
  try {
    const data = await findLyrics(req.query.song, req.query.artist);
    res.json({ ok: true, lyrics: data.lyrics, matched: data.matched });
  } catch (error) {
    res.status(502).json({ ok: false, error: error.message || "原词没搜到" });
  }
});

app.post("/api/generate", async (req, res) => {
  req.account = accounts.sessionUser(req);
  const body = req.body || {};
  let charge = null;
  try {
    charge = chargeAccount(
      req,
      FEATURE_CREDITS,
      "请先登录后再生成。注册就有 50 积分，登录后积分和会员跟着账号走。",
      "积分不足，生成配方需要 10 积分。",
    );
    useRequestedEngine(body);
    req.body = body;
    const result = await forwardJson(HINT_PORT, "/api/generate", req, 200000);
    if (!result.ok) {
      const credits = refundCharge(charge) ?? billing.balanceOf(charge.ref);
      return res.status(result.status).json({ ...result.data, error: result.data.error || "生成失败", credits });
    }
    return res.status(result.status).json({ ...result.data, credits: charge.credits });
  } catch (error) {
    const credits = charge ? (refundCharge(charge) ?? billing.balanceOf(charge.ref)) : null;
    return res.status(error.status || 502).json({
      error: error.message || "生成失败",
      ...(credits == null ? {} : { credits }),
    });
  }
});

app.post("/api/ping", (req, res) => {
  const body = req.body || {};
  try {
    useRequestedEngine(body);
  } catch (error) {
    return res.status(error.status || 503).json({ error: error.message || "百炼还没配好" });
  }
  req.body = body;
  return forward(HINT_PORT, "/api/ping", req, res, 35000);
});

app.post("/compat/v1/chat/completions", async (req, res) => {
  const header = String(req.headers.authorization || "");
  if (header !== `Bearer ${INTERNAL_TOKEN}`) {
    return res.status(404).json({ error: { message: "not found" } });
  }
  try {
    const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const system = messages.filter((item) => item.role === "system").map((item) => String(item.content || "")).join("\n\n");
    const dialog = messages.filter((item) => item.role === "user" || item.role === "assistant");
    const last = dialog.pop();
    const result = await geminiComplete({
      apiKey: geminiKey,
      model: resolveGeminiModel(req.body?.model),
      system,
      userText: String(last?.content || ""),
      history: dialog,
      json: req.body?.response_format?.type === "json_object",
      maxTokens: 8192,
      thinkingLevel: req.body?.thinking_level || "high",
    });
    res.json({
      choices: [{
        message: {
          role: "assistant",
          content: result.text,
          reasoning_content: result.thoughts || "",
        },
      }],
    });
  } catch (error) {
    res.status(error.status || 502).json({ error: { message: error.message || "Gemini 失败" } });
  }
});

app.use((req, _res, next) => {
  req.account = accounts.sessionUser(req);
  next();
});

mountPublish(app, __dirname);
mountPromo(app, __dirname, accounts, suno, billing);

function demoAsk(body) {
  const lyrics = String(body?.lyrics || "");
  if (/[\r\n]/.test(lyrics) || /^\s*\[/.test(lyrics)) return String(body?.idea || "").trim();
  return [body?.idea, body?.lyrics].map((item) => String(item || "").trim()).filter(Boolean).join("，");
}

function sheetOf(body) {
  const sheet = body?.sheet;
  if (!sheet || typeof sheet !== "object") return null;
  const style = String(sheet.style || "").trim().slice(0, 1600);
  const lyrics = String(sheet.lyrics || "").trim().slice(0, 5000);
  if (!style || !lyrics) return null;
  return {
    title: String(sheet.title || "").trim().slice(0, 40),
    style,
    lyrics,
  };
}

function ownLyrics(body) {
  const lyrics = String(body?.lyrics || "");
  return /[\r\n]/.test(lyrics) || /^\s*\[/.test(lyrics);
}

function asksRewrite(ask) {
  return /重写|再写|换词|另写|重新写/.test(String(ask || ""));
}

function humLine(body) {
  if (!body?.hum?.data) return "";
  const seconds = Math.round(Number(body.hum.seconds) || 0);
  const clock = seconds >= 1 ? `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, "0")}` : "";
  const role = body.humRole === "band" ? "伴奏跟着这段哼唱" : "人声跟着这段哼唱";
  return clock ? `${role} ${clock}` : role;
}

function singableLyrics(text) {
  const kept = String(text || "").split("\n").filter((line) => {
    const row = line.trim();
    if (!row || /^\[/.test(row)) return true;
    return !(row.length > 36 && /人声设定|语种|编曲|Suno|BPM|配器|推测|乐器型号/.test(row));
  });
  return kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function referenceOf(body) {
  const ref = body?.reference;
  if (!ref || typeof ref !== "object") return null;
  const data = String(ref.data || "").replace(/^data:[^,]+,/, "").replace(/\s/g, "");
  if (!data) return null;
  if (data.length > 26_000_000) {
    const error = new Error("歌曲请小于 18MB");
    error.status = 400;
    throw error;
  }
  const mime = String(ref.mime || ref.mimeType || "audio/mpeg").toLowerCase().split(";")[0].trim();
  const allowed = new Set(["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/flac", "audio/ogg", "audio/webm", "audio/aac"]);
  if (!allowed.has(mime)) {
    const error = new Error("参考歌只收 mp3、wav、m4a、flac、ogg");
    error.status = 400;
    throw error;
  }
  const normalized = mime === "audio/mp3" ? "audio/mpeg" : mime === "audio/x-wav" ? "audio/wav" : (mime === "audio/m4a" || mime === "audio/x-m4a" ? "audio/mp4" : mime);
  return {
    title: String(ref.title || "").replace(/\u0000/g, "").trim().slice(0, 80),
    artist: String(ref.artist || "").replace(/\u0000/g, "").trim().slice(0, 80),
    mime: normalized,
    data,
  };
}

function lyricsFileOf(used) {
  const text = String(used?.lyrics || "").trim();
  if (!text) return null;
  const title = String(used.title || "歌词").replace(/[\\/:*?"<>|\r\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "歌词";
  return { name: `${title}.txt`, text };
}

app.post("/api/maestro/demo", async (req, res) => {
  if (!req.account) return res.status(401).json({ error: "请先登录，并在账号页绑定 Suno" });
  const bill = maestroBill(req);
  try {
    const body = { ...(req.body || {}) };
    const reference = referenceOf(body);
    delete body.reference;
    const ask = demoAsk(body);
    const fromSong = Boolean(reference) && !body.preferSheet && body.rhythm !== "hum";
    const bailian = wantsBailian(body);
    const engine = bailian ? "bailian" : "gemini";
    const model = bailian
      ? resolveBailianModel(body.model, bailianConfig().model)
      : resolveGeminiModel(body.model);
    const listenModel = resolveGeminiModel(body.model);
    if (/哼/.test(ask) && !body?.hum?.data) {
      const error = new Error("这句话要用麦克风哼一段。成品歌不能代替哼唱。");
      error.status = 400;
      throw error;
    }
    const sheet = sheetOf(body);
    let caption = "";
    let composed = false;
    const followHum = body.rhythm === "hum" && body?.hum?.data && !ownLyrics(body);
    const keepSheet = Boolean(sheet && !ownLyrics(body) && !asksRewrite(ask) && !followHum && !fromSong);
    if (fromSong) {
      await bill.onBill("make");
      const generated = await generateFromHint({
        song: reference.title || "原创",
        artist: reference.artist,
        direction: "这是一首成品歌，不是哼唱。只按听到的编曲、人声和制作写提示词。这是给 cover 用的听感，不要写歌手名或原歌名。",
        lyrics: "",
        audio: { mimeType: reference.mime, data: reference.data },
        engine: "gemini",
        model: listenModel,
      });
      if (!generated?.style) {
        const error = new Error("作曲没有写成提示词");
        error.status = 502;
        throw error;
      }
      const kept = ownLyrics(body) ? singableLyrics(body.lyrics) : "";
      let lyrics = kept;
      let title = String(body.title || "").trim();
      const writer = writerFrom(ask);
      if (!lyrics) {
        const tongue = coverTongue(generated.style, generated.notes);
        const vocal = /female|女声/i.test(generated.style) ? "女声" : (/male|男声/i.test(generated.style) ? "男声" : "");
        const theme = String(ask || "").trim().slice(0, 80) || "按参考曲的情绪写一首新歌";
        const written = writer
          ? await writeWithLyricist({ lyricist: writer, theme, tongue, vocal, mood: "", engine, model, rhythm: 0 })
          : await writePlainLyric({ theme, tongue, vocal, mood: "", style: generated.style, notes: generated.notes, engine, model });
        lyrics = singableLyrics(toSunoTags(written?.lyrics || ""));
        if (written?.title) title = written.title;
        if (!lyrics) {
          const error = new Error("作词没有写成");
          error.status = 502;
          throw error;
        }
      }
      if (!title) {
        const line = lyrics.split("\n").map((row) => row.trim()).find((row) => row && !row.startsWith("["));
        title = String(line || "Cover").slice(0, 40);
      }
      body.idea = generated.style;
      body.lyrics = lyrics;
      body.title = title;
      body.fitHum = false;
      composed = true;
      const who = reference.title ? `成品歌《${reference.title}》` : "这首成品歌";
      const word = kept ? "歌词用你给的这一段" : (writer ? `歌词来自作词大师，按${writer}` : "歌词来自作词大师");
      const hummed = body.hum?.data ? "你哼的那段旋律会交给 Suno" : "原曲不传给 Suno";
      caption = [`按${who}做成 cover`, "提示词来自作曲大师", word, hummed].join("，");
    } else if (followHum || ((asksRewrite(ask) || humInstruction(ask)) && !ownLyrics(body) && !keepSheet)) {
      const crafted = await composeHum({
        message: ask || (sheet?.title ? `按《${sheet.title}》的主题，顺着哼唱重写歌词` : "顺着这段哼唱写词"),
        generate: (item) => generateFromHint({ ...item, engine, model }),
        writeLyric: (input) => writeWithLyricist({ ...input, engine, model }),
        humSeconds: Number(body?.hum?.seconds) || 0,
        onBill: bill.onBill,
      });
      body.idea = crafted.style;
      body.lyrics = singableLyrics(crafted.lyrics);
      body.title = crafted.title;
      if (body.hum && body.humRole !== "band") body.humRole = "vocal";
      if (body.hum?.data) body.fitHum = true;
      composed = true;
      const bits = [];
      if (body.hum?.data) bits.push("词顺着这段哼唱写");
      if (crafted.referenceSong) bits.push(`曲风参照《${crafted.referenceSong}》`);
      if (crafted.lyricist) bits.push(`词按${crafted.lyricist}`);
      caption = bits.join("，");
    } else if (keepSheet || (sheet && !ownLyrics(body))) {
      body.idea = sheet.style;
      body.lyrics = singableLyrics(sheet.lyrics);
      body.title = sheet.title || body.title;
      if (body.hum && body.humRole !== "band") body.humRole = "vocal";
      caption = sheet.title ? `曲词用《${sheet.title}》` : "曲词用对话里这份";
    }
    if (body.lyrics) body.lyrics = singableLyrics(body.lyrics) || body.lyrics;
    caption = [humLine(body), caption].filter(Boolean).join("。");
    const data = await createDemo(suno, req.account.id, body);
    const songs = recordSongs(Array.isArray(data.clips) ? data.clips.length : 0);
    const used = body.lyrics ? { title: body.title || data.title || "", style: body.idea || "", lyrics: body.lyrics } : null;
    const lyricsFile = lyricsFileOf(used);
    const credits = bill.credits();
    res.json({
      ok: true,
      ...data,
      caption,
      composed,
      used,
      songs,
      ...(lyricsFile ? { lyricsFile } : {}),
      ...(credits == null ? {} : { credits }),
    });
  } catch (error) {
    let credits = null;
    try { credits = bill.refund(); } catch { /* 退回失败时仍返回原来的原因 */ }
    const expired = error.code === "expired";
    res.status(error.status || (expired ? 401 : 502)).json({
      error: error.message || "demo 没有生成",
      ...(credits == null ? {} : { credits }),
    });
  }
});

app.post("/api/maestro/download", async (req, res) => {
  if (!req.account) return res.status(401).json({ error: "请先登录，并在账号页绑定 Suno" });
  try {
    const data = await downloadClip(suno, req.account.id, req.body?.id, Boolean(req.body?.confirm));
    res.json({ ok: true, ...data });
  } catch (error) {
    const expired = error.code === "expired";
    res.status(error.status || (expired ? 401 : 502)).json({ error: error.message || "下载没有完成" });
  }
});

app.get("/api/maestro/demo", async (req, res) => {
  if (!req.account) return res.status(401).json({ error: "请先登录" });
  try {
    const data = await refreshDemo(suno, req.account.id, req.query.id);
    res.json({ ok: true, ...data });
  } catch (error) {
    res.status(error.status || 502).json({ error: error.message || "demo 还没好" });
  }
});

app.use("/api/lyric", async (req, res) => {
  req.account = accounts.sessionUser(req);
  const lyricPath = String(req.url || "").split("?")[0];
  const paid = req.method !== "GET" && req.method !== "HEAD" && LYRIC_PAID.has(lyricPath);
  let charge = null;
  if (paid) {
    try {
      charge = chargeAccount(
        req,
        FEATURE_CREDITS,
        "请先登录后再使用作词。注册就有 50 积分，登录后积分和会员跟着账号走。",
        "积分不足，这次作词需要 10 积分。",
      );
    } catch (error) {
      let credits = null;
      if (error.status === 402) {
        try { credits = billing.balanceOf(accountRef(req)); } catch { /* 未登录时没有余额 */ }
      }
      return res.status(error.status || 401).json({
        error: error.message || "请先登录",
        ...(credits == null ? {} : { credits }),
      });
    }
  }
  if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) {
    try {
      if (!wantsBailian(req.body)) {
        req.body.api = lyricApi(req.body.model);
      } else {
        fillServerBailian(req.body);
      }
    } catch (error) {
      if (charge) refundCharge(charge);
      return res.status(error.status || 503).json({
        error: error.message || "百炼还没配好",
        ...(charge ? { credits: billing.balanceOf(charge.ref) } : {}),
      });
    }
  }
  const target = `/api${req.url.startsWith("/") ? req.url : `/${req.url}`}`;
  if (!charge) return forward(LYRIC_PORT, target, req, res, 180000);
  try {
    const result = await forwardJson(LYRIC_PORT, target, req, 180000);
    if (!result.ok || result.data?.error) {
      const credits = refundCharge(charge) ?? billing.balanceOf(charge.ref);
      return res.status(result.status || 502).json({
        ...result.data,
        error: result.data?.error || "作词接口失败",
        credits,
      });
    }
    return res.status(result.status).json({ ...result.data, credits: charge.credits });
  } catch (error) {
    const credits = refundCharge(charge) ?? billing.balanceOf(charge.ref);
    return res.status(error.status || 502).json({
      error: error.message || "作词接口失败",
      credits,
    });
  }
});

function sendHome(_req, res) {
  const file = path.join(__dirname, "public", "index.html");
  const html = fs.readFileSync(file, "utf8").replace("/*HOT_SNAPSHOT*/", `window.__hotSnapshot=${hotSnapshotJson()};`);
  res.setHeader("Cache-Control", "no-cache");
  res.type("html").send(html);
}

app.get(["/", "/account", "/login", "/pricing"], sendHome);

app.use(express.static(path.join(__dirname, "public"), {
  index: false,
  setHeaders(res, filePath) {
    const cacheable = filePath.endsWith(`${path.sep}hot.json`);
    res.setHeader("Cache-Control", cacheable ? "public, max-age=1800" : "no-cache");
  },
}));

app.listen(PORT, HOST, () => {
  console.log(`[sunomaster] http://${HOST}:${PORT}`);
  console.log(`[sunomaster] engine=gemini model=${GEMINI_MODEL} key=${geminiKey ? "yes" : "missing"}`);
  startDispatchSchedule();
});
