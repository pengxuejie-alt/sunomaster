import { spawn, spawnSync } from "child_process";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { suggestChorusClip } from "./clip.js";
import { libraryAudioPath, listLibrary } from "./publish.js";
import { presentSunomv, sunomvPaid, sunomvPeople, sunomvPlaces, sunomvSong, sunomvStyle, sunomvTool } from "./sunomv.js";

const PHOTO_CAST = {
  "cn-f": "cast-cn-f.jpg",
  "cn-m": "cast-cn-m.jpg",
  "jp-f": "cast-jp-f.jpg",
  "jp-m": "cast-jp-m.jpg",
  "kr-f": "cast-kr-f.jpg",
  "kr-m": "cast-kr-m.jpg",
  "west-f": "cast-west-f.jpg",
  "west-m": "cast-west-m.jpg",
};
const PHOTO_SECONDS = [5, 15, 30, 60];
// Sell at twice Kling Avatar v2 Pro, $0.115 per second. One call, photo plus the song.
const PHOTO_SELL = { 5: 1.15, 15: 3.45, 30: 6.9, 60: 13.8 };
const CREDIT_UNIT = {
  pack: 9.99 / 100,
  basic: 14.9 / 4000,
  pro: 29.9 / 10000,
  max: 129.8 / 50000,
};

function photoCredits(seconds, plan) {
  const sell = PHOTO_SELL[seconds];
  const unit = CREDIT_UNIT[plan] || CREDIT_UNIT.pack;
  if (!sell || !unit) return 0;
  return Math.ceil(sell / unit - 1e-9);
}

function photoRateList(plan) {
  return PHOTO_SECONDS.map((seconds) => ({ seconds, credits: photoCredits(seconds, plan) }));
}

const ASPECTS = new Set(["16:9", "9:16", "1:1"]);

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function clip(value, max) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function klingConfigured() {
  return Boolean(String(process.env.KLING_ACCESS_KEY || "").trim() && String(process.env.KLING_SECRET_KEY || "").trim());
}

function klingToken() {
  const access = String(process.env.KLING_ACCESS_KEY || "").trim();
  const secret = String(process.env.KLING_SECRET_KEY || "").trim();
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({ iss: access, exp: now + 1800, nbf: now - 5 })).toString("base64url");
  const data = `${header}.${payload}`;
  const signature = crypto.createHmac("sha256", secret).update(data).digest("base64url");
  return `${data}.${signature}`;
}

function klingBase() {
  return String(process.env.KLING_API_BASE || "https://api.klingai.com").replace(/\/+$/, "");
}

function jobsFile(rootDir) {
  return path.join(rootDir, "data", "promo-jobs.json");
}

function readJobs(rootDir) {
  try {
    const data = JSON.parse(fs.readFileSync(jobsFile(rootDir), "utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
}

function writeJobs(rootDir, jobs) {
  const entries = Object.entries(jobs).sort((a, b) => (b[1]?.created || 0) - (a[1]?.created || 0));
  const kept = [];
  let other = 0;
  for (const entry of entries) {
    const job = entry[1];
    if (job?.kind === "photo" || job?.status === "running") {
      kept.push(entry);
      continue;
    }
    if (other >= 40) continue;
    other += 1;
    kept.push(entry);
  }
  fs.mkdirSync(path.dirname(jobsFile(rootDir)), { recursive: true });
  fs.writeFileSync(jobsFile(rootDir), `${JSON.stringify(Object.fromEntries(kept), null, 2)}\n`);
}

function pythonBin() {
  const fromEnv = String(process.env.PYTHON || "").trim();
  if (fromEnv) return fromEnv;
  const windows = "D:\\anaconda3\\python.exe";
  if (process.platform === "win32" && fs.existsSync(windows)) return windows;
  return process.platform === "win32" ? "python" : "python3";
}

function photoOut(rootDir, id) {
  return path.join(rootDir, "data", "promo-out", `${id}.mp4`);
}

function photoError(log) {
  const lines = String(log || "").split(/\r?\n/).map((line) => line.trim()).filter((line) => line.startsWith("PHOTO_FAIL"));
  const text = lines.length ? lines[lines.length - 1].replace(/^PHOTO_FAIL\t?/, "") : "";
  return text.replace(/\s+/g, " ").slice(0, 180);
}

function publicPhoto(job) {
  return {
    id: job.id,
    status: job.status,
    seconds: job.seconds,
    credits: job.credits,
    aspect: job.aspect || "9:16",
    created: job.created || 0,
    stage: job.stage || "",
    url: job.status === "done" ? `/api/promo/photo/${job.id}/file` : "",
    error: job.status === "failed" ? (job.error || "出片失败") : "",
  };
}

function userRef(req) {
  return String(req.account?.id || "").trim().toLowerCase();
}

function readBody(req, maxBytes, tooBig) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(fail(tooBig || "文件太大，照片 12MB 以内，歌曲 30MB 以内", 413));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", () => reject(fail("上传中断了", 400)));
  });
}

export function parsePromoUpload(buffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(String(contentType || ""));
  if (!match) throw fail("上传格式不对");
  const boundary = `--${match[1] || match[2]}`;
  const text = buffer.toString("latin1");
  const chunks = text.split(boundary).slice(1, -1);
  const fields = {};
  const files = {};
  for (const chunk of chunks) {
    const raw = chunk.replace(/^\r\n/, "").replace(/\r\n$/, "");
    const splitAt = raw.indexOf("\r\n\r\n");
    if (splitAt < 0) continue;
    const header = raw.slice(0, splitAt);
    const body = Buffer.from(raw.slice(splitAt + 4), "latin1");
    const name = /name="([^"]+)"/.exec(header)?.[1] || "";
    const filename = /filename="([^"]*)"/.exec(header)?.[1] || "";
    if (!name) continue;
    if (filename) files[name] = body;
    else fields[name] = body.toString("utf8");
  }
  return { fields, files };
}

function photoKind(buffer) {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpg";
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return "png";
  if (buffer.length > 12 && buffer.slice(0, 4).toString() === "RIFF" && buffer.slice(8, 12).toString() === "WEBP") return "webp";
  return "";
}

function audioKind(buffer) {
  if (buffer.length > 3 && buffer.slice(0, 3).toString() === "ID3") return "mp3";
  if (buffer.length > 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) return "mp3";
  if (buffer.length > 12 && buffer.slice(0, 4).toString() === "RIFF" && buffer.slice(8, 12).toString() === "WAVE") return "wav";
  if (buffer.length > 12 && buffer.slice(4, 8).toString() === "ftyp") return "m4a";
  return "";
}

function savePromoUpload(rootDir, ext, body) {
  const dir = path.join(rootDir, "data", "promo-in");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${crypto.randomBytes(8).toString("hex")}.${ext}`);
  fs.writeFileSync(file, body);
  return file;
}

async function promoIncoming(req, maxBytes, tooBig) {
  const type = String(req.headers["content-type"] || "");
  if (!type.includes("multipart/form-data")) return { fields: req.body || {}, files: {} };
  const raw = await readBody(req, maxBytes || 40 * 1024 * 1024, tooBig);
  return parsePromoUpload(raw, type);
}

function finishPhoto(rootDir, billing, id, log, fileReady) {
  const jobs = readJobs(rootDir);
  const job = jobs[id];
  if (!job || job.kind !== "photo" || job.status !== "running") return;
  if (fileReady) {
    job.status = "done";
    job.url = `/api/promo/photo/${id}/file`;
    job.error = "";
  } else {
    job.status = "failed";
    job.error = photoError(log) || "出片失败";
    if (!job.refunded) {
      try {
        billing.refundCredits(job.userId, job.credits);
        job.refunded = true;
        job.error = `${job.error}。积分已退回`.replace(/。+/g, "。");
      } catch {
        job.error = "出片失败，退积分没有写成，请联系管理员";
      }
    }
  }
  jobs[id] = job;
  writeJobs(rootDir, jobs);
}

function settlePhotoJobs(rootDir, billing) {
  if (!billing?.refundCredits) return;
  const jobs = readJobs(rootDir);
  let dirty = false;
  for (const job of Object.values(jobs)) {
    if (job?.kind !== "photo" || job.status !== "running") continue;
    if (job.pid) {
      try { process.kill(job.pid); } catch { /* 进程已经不在 */ }
    }
    job.status = "failed";
    job.error = "服务重启了，积分已退回";
    if (!job.refunded) {
      try {
        billing.refundCredits(job.userId, job.credits);
        job.refunded = true;
      } catch {
        job.error = "服务重启了，退积分没有写成，请联系管理员";
      }
    }
    dirty = true;
  }
  if (dirty) writeJobs(rootDir, jobs);
}

function startPhoto(rootDir, billing, job, image, audio) {
  const outDir = path.join(rootDir, "data", "promo-out");
  fs.mkdirSync(outDir, { recursive: true });
  const out = photoOut(rootDir, job.id);
  const script = path.join(rootDir, "automv", "photo_clip.py");
  const args = [script, "--image", image, "--seconds", String(job.seconds), "--aspect", job.aspect || "9:16", "--out", out];
  if (audio) args.push("--audio", audio, "--start", String(job.start || 0));
  let log = "";
  const take = (chunk) => {
    log = `${log}${chunk.toString("utf8")}`.slice(-2000);
    const stage = String(chunk).match(/PHOTO_STAGE\t([a-z]+)/);
    if (!stage) return;
    const jobs = readJobs(rootDir);
    const current = jobs[job.id];
    if (!current || current.status !== "running") return;
    current.stage = stage[1];
    jobs[job.id] = current;
    writeJobs(rootDir, jobs);
  };
  const child = spawn(pythonBin(), args, {
    cwd: path.join(rootDir, "automv"),
    windowsHide: true,
    env: process.env,
  });
  child.stdout.on("data", take);
  child.stderr.on("data", take);
  const timer = setTimeout(() => {
    try { child.kill(); } catch { /* 已经结束 */ }
  }, 90 * 60 * 1000);
  let settled = false;
  const done = (code) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    let ready = false;
    try {
      ready = code === 0 && fs.existsSync(out) && fs.statSync(out).size >= 100000;
    } catch {
      ready = false;
    }
    finishPhoto(rootDir, billing, job.id, log, ready);
  };
  child.on("error", (error) => {
    log = `${log}\nPHOTO_FAIL\t${error.message || "出片进程没有启动"}`;
    setTimeout(() => done(1), 100);
  });
  child.on("exit", (code) => done(code ?? 1));
  const jobs = readJobs(rootDir);
  if (jobs[job.id]) {
    jobs[job.id].pid = child.pid || 0;
    writeJobs(rootDir, jobs);
  }
}

function publicJob(job) {
  return {
    id: job.id,
    orientation: job.orientation,
    label: job.orientation === "9:16" ? "竖屏" : "横屏",
    provider: job.provider,
    status: job.status,
    url: /^https:\/\//.test(job.url || "") ? job.url : "",
    error: job.error || "",
  };
}

function promptOf(body, orientation) {
  const visual = clip(body?.prompt, 600);
  const title = clip(body?.title, 80);
  const lyrics = clip(body?.lyrics, 240);
  const frame = orientation === "9:16" ? "竖屏短视频" : "横屏短视频";
  return [visual, title && `歌曲《${title}》的音乐短片`, lyrics && `画面跟着这几句：${lyrics}`, frame, "电影感，没有字幕，没有文字，没有水印"].filter(Boolean).join("。").slice(0, 1800);
}

async function klingCreate(prompt, orientation) {
  const response = await fetch(`${klingBase()}/v1/videos/text2video`, {
    method: "POST",
    headers: { Authorization: `Bearer ${klingToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model_name: String(process.env.KLING_MODEL || "kling-v1-6").trim() || "kling-v1-6",
      prompt,
      negative_prompt: "字幕, 文字, 水印, logo, 畸形",
      mode: "std",
      aspect_ratio: orientation,
      duration: String(process.env.KLING_DURATION || "5").trim() || "5",
    }),
    signal: AbortSignal.timeout(30000),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok || Number(json.code) !== 0) throw fail(json.message || "可灵没有开始生成短片", 502);
  const taskId = String(json.data?.task_id || "");
  if (!taskId) throw fail("可灵没有返回任务编号", 502);
  return taskId;
}

async function klingStatus(taskId) {
  const response = await fetch(`${klingBase()}/v1/videos/text2video/${encodeURIComponent(taskId)}`, {
    headers: { Authorization: `Bearer ${klingToken()}` },
    signal: AbortSignal.timeout(20000),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok || Number(json.code) !== 0) throw fail(json.message || "可灵还没有返回结果", 502);
  const status = String(json.data?.task_status || "").toLowerCase();
  const url = String(json.data?.task_result?.videos?.[0]?.url || "");
  if (status === "succeed" && /^https:\/\//.test(url)) return { status: "done", url };
  if (status === "failed") return { status: "failed", error: json.data?.task_status_msg || "短片没有生成" };
  return { status: "running", url: "" };
}

function videoTool(tools) {
  return (tools || []).find((tool) => /video|visual/i.test(tool?.name || "") && /create|generat|start/i.test(tool?.name || "")) || null;
}

function sunoArgs(tool, prompt, orientation) {
  const props = tool?.inputSchema?.properties || {};
  const keys = Object.keys(props);
  const wanted = {
    prompt,
    description: prompt,
    aspect_ratio: orientation,
    aspectRatio: orientation,
    orientation: orientation === "9:16" ? "portrait" : "landscape",
    duration: 5,
  };
  if (!keys.length) return { prompt, aspect_ratio: orientation };
  const args = {};
  for (const [key, value] of Object.entries(wanted)) {
    if (keys.includes(key)) args[key] = value;
  }
  if (!Object.keys(args).length) args.prompt = prompt;
  return args;
}

function sunoUrl(value) {
  let found = "";
  const walk = (node, seen = new Set()) => {
    if (!node || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    if (typeof node.video_url === "string" && node.video_url.startsWith("https://")) found = node.video_url;
    if (typeof node.url === "string" && /\.(mp4|webm)(\?|$)/i.test(node.url)) found = node.url;
    if (Array.isArray(node)) node.forEach((item) => walk(item, seen));
    else Object.values(node).forEach((item) => walk(item, seen));
  };
  walk(value);
  return found;
}

async function createWithSuno(suno, userId, prompt, orientation) {
  return suno.withTools(userId, async ({ call, list }) => {
    const tool = videoTool(await list());
    if (!tool) return null;
    const created = await call(tool.name, sunoArgs(tool, prompt, orientation), 60000);
    const url = sunoUrl(created);
    return { upstreamId: "", url, status: url ? "done" : "running", provider: "Suno" };
  });
}

export function mountPromo(app, rootDir, accountsOrSuno, sunoMaybe, billing) {
  const suno = sunoMaybe?.withTools ? sunoMaybe : accountsOrSuno;
  settlePhotoJobs(rootDir, billing);
  app.get("/api/promo/songs", (_req, res) => {
    res.json({ ok: true, songs: listLibrary(rootDir).slice(0, 80).map((song) => ({ id: song.id, name: song.name })) });
  });

  app.post("/api/promo/mv", async (req, res) => {
    try {
      const body = req.body || {};
      const orientations = (Array.isArray(body.orientations) ? body.orientations : ["16:9", "9:16"]).map(String).filter((item) => ASPECTS.has(item));
      const unique = [...new Set(orientations)];
      if (!unique.length) return res.status(400).json({ ok: false, error: "先选横屏或竖屏" });
      if (!clip(body.prompt, 600) && !clip(body.title, 80)) {
        return res.status(400).json({ ok: false, error: "先写画面，或选一首歌" });
      }
      const useKling = klingConfigured();
      if (!useKling && !req.account) {
        return res.status(503).json({ ok: false, error: "短 MV 还没接上。配好可灵的密钥，或先登录并绑定带视频工具的 Suno。" });
      }
      const jobs = readJobs(rootDir);
      const created = [];
      for (const orientation of unique) {
        const prompt = promptOf(body, orientation);
        const id = crypto.randomBytes(8).toString("hex");
        let job = {
          id,
          orientation,
          prompt,
          provider: useKling ? "可灵" : "Suno",
          upstreamId: "",
          status: "running",
          url: "",
          error: "",
          userId: req.account?.id || "",
          created: Date.now(),
        };
        if (useKling) {
          job.upstreamId = await klingCreate(prompt, orientation);
        } else {
          const sunoJob = await createWithSuno(suno, req.account.id, prompt, orientation);
          if (!sunoJob) {
            return res.status(503).json({ ok: false, error: "绑定的 Suno 里还没有短视频工具。横屏和竖屏要配可灵的 Access Key 和 Secret Key。" });
          }
          job = { ...job, ...sunoJob, id, orientation, prompt, userId: req.account.id, created: job.created };
        }
        jobs[id] = job;
        created.push(publicJob(job));
      }
      writeJobs(rootDir, jobs);
      res.json({ ok: true, provider: useKling ? "可灵" : "Suno", jobs: created });
    } catch (error) {
      res.status(error.status || 502).json({ ok: false, error: error.message || "短片没有开始" });
    }
  });

  app.get("/api/promo/mv/:id", async (req, res) => {
    try {
      const jobs = readJobs(rootDir);
      const job = jobs[String(req.params.id || "")];
      if (!job) return res.status(404).json({ ok: false, error: "找不到这条短片" });
      if (job.userId && req.account?.id && job.userId !== req.account.id) {
        return res.status(404).json({ ok: false, error: "找不到这条短片" });
      }
      if (job.status === "running" && job.provider === "可灵" && job.upstreamId) {
        const next = await klingStatus(job.upstreamId);
        job.status = next.status;
        job.url = next.url || job.url;
        job.error = next.error || "";
        jobs[job.id] = job;
        writeJobs(rootDir, jobs);
      }
      res.json({ ok: true, job: publicJob(job) });
    } catch (error) {
      res.status(error.status || 502).json({ ok: false, error: error.message || "短片还没好" });
    }
  });

  app.get("/api/promo/chorus", async (req, res) => {
    const file = libraryAudioPath(rootDir, String(req.query.songId || ""));
    if (!file || !fs.existsSync(file)) return res.status(404).json({ ok: false, error: "曲库里没有这首歌" });
    try {
      const stat = fs.statSync(file);
      const clip = await suggestChorusClip(file, `${file}:${stat.mtimeMs}:${stat.size}`);
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, start: clip.start, duration: clip.duration });
    } catch (error) {
      res.status(400).json({ ok: false, error: error.message || "没找到副歌" });
    }
  });

  app.post("/api/promo/chorus", async (req, res) => {
    let incoming;
    try {
      incoming = await promoIncoming(req);
    } catch (error) {
      return res.status(error.status || 400).json({ ok: false, error: error.message || "歌曲没有传完" });
    }
    const audio = incoming.files?.audio;
    if (!audio?.length) return res.status(400).json({ ok: false, error: "先选一首歌" });
    if (audio.length > 30 * 1024 * 1024) return res.status(400).json({ ok: false, error: "歌曲请小于 30MB" });
    const ext = audioKind(audio);
    if (!ext) return res.status(400).json({ ok: false, error: "歌曲请用 mp3、wav 或 m4a" });
    const file = savePromoUpload(rootDir, ext, audio);
    try {
      const clip = await suggestChorusClip(file, file);
      res.json({ ok: true, start: clip.start, duration: clip.duration });
    } catch (error) {
      res.status(400).json({ ok: false, error: error.message || "没找到副歌" });
    } finally {
      fs.rmSync(file, { force: true });
    }
  });

  app.get("/api/promo/photo-rates", (req, res) => {
    const ref = userRef(req);
    const plan = ref && billing?.planOf ? (billing.planOf(ref) || "pack") : "pack";
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, plan, lengths: photoRateList(plan) });
  });

  app.post("/api/promo/photo", async (req, res) => {
    const ref = userRef(req);
    if (!ref) {
      req.resume();
      return res.status(401).json({ ok: false, error: "请先登录再出片" });
    }
    if (!billing?.spendCredits) {
      req.resume();
      return res.status(503).json({ ok: false, error: "积分服务还没接上" });
    }
    let incoming;
    try {
      incoming = await promoIncoming(req);
    } catch (error) {
      return res.status(error.status || 400).json({ ok: false, error: error.message || "上传没有完成" });
    }
    const fields = incoming.fields || {};
    const uploads = incoming.files || {};
    let image = "";
    const photo = uploads.photo;
    if (photo && photo.length) {
      if (photo.length > 12 * 1024 * 1024) return res.status(400).json({ ok: false, error: "照片请小于 12MB" });
      const ext = photoKind(photo);
      if (!ext) return res.status(400).json({ ok: false, error: "照片请用 jpg、png 或 webp" });
      image = savePromoUpload(rootDir, ext, photo);
    } else {
      const fileName = PHOTO_CAST[String(fields.cast || "")];
      if (!fileName) return res.status(400).json({ ok: false, error: "先上传照片，或选一个数字人" });
      image = path.resolve(rootDir, "public", "promo", "cast", fileName);
      const castDir = path.resolve(rootDir, "public", "promo", "cast");
      if (!image.startsWith(`${castDir}${path.sep}`) || !fs.existsSync(image)) {
        return res.status(400).json({ ok: false, error: "这张肖像不在站上" });
      }
    }
    const aspect = ASPECTS.has(String(fields.aspect || "")) ? String(fields.aspect) : "9:16";
    const seconds = Number(fields.seconds);
    const creditPlan = billing?.planOf?.(ref) || "pack";
    const credits = photoCredits(seconds, creditPlan);
    if (!credits) return res.status(400).json({ ok: false, error: "时长只能是 5、15、30 或 60 秒" });
    const plan = { seconds, credits };
    let audio = "";
    const songFile = uploads.audio;
    const start = Number(fields.start);
    const clipStart = Number.isFinite(start) && start >= 0 && start <= 7200 ? Math.round(start * 10) / 10 : 0;
    const songId = String(fields.songId || "").trim();
    if (songFile && songFile.length) {
      if (songFile.length > 30 * 1024 * 1024) return res.status(400).json({ ok: false, error: "歌曲请小于 30MB" });
      const ext = audioKind(songFile);
      if (!ext) return res.status(400).json({ ok: false, error: "歌曲请用 mp3、wav 或 m4a" });
      audio = savePromoUpload(rootDir, ext, songFile);
    } else if (songId) {
      audio = libraryAudioPath(rootDir, songId);
      if (!audio || !fs.existsSync(audio)) return res.status(400).json({ ok: false, error: "曲库里没有这首歌" });
    }
    const jobs = readJobs(rootDir);
    const busy = Object.values(jobs).some((job) => job?.kind === "photo" && job.userId === ref && job.status === "running");
    if (busy) return res.status(409).json({ ok: false, error: "上一条还在出片，等它结束再开下一条" });
    const script = path.join(rootDir, "automv", "photo_clip.py");
    const checkArgs = [script, "--seconds", String(plan.seconds), "--check"];
    if (audio) checkArgs.push("--audio", audio, "--start", String(clipStart));
    const check = spawnSync(pythonBin(), checkArgs, {
      cwd: path.join(rootDir, "automv"),
      windowsHide: true,
      encoding: "utf8",
      timeout: 20000,
    });
    if (check.status !== 0) {
      const message = photoError(`${check.stderr || ""}\n${check.stdout || ""}`) || check.error?.message || "出片环境还没准备好";
      return res.status(400).json({ ok: false, error: message });
    }
    let creditsLeft;
    try {
      creditsLeft = billing.spendCredits(ref, plan.credits);
    } catch (error) {
      return res.status(error.status || 402).json({ ok: false, error: error.message || "积分不足", credits: billing.balanceOf?.(ref) });
    }
    const id = crypto.randomBytes(8).toString("hex");
    const job = {
      id,
      kind: "photo",
      cast: image.startsWith(path.resolve(rootDir, "data", "promo-in")) ? "upload" : String(fields.cast || ""),
      seconds: plan.seconds,
      aspect,
      credits: plan.credits,
      songId: audio && songFile?.length ? "upload" : songId,
      start: audio ? clipStart : 0,
      provider: "照片",
      status: "running",
      url: "",
      error: "",
      userId: ref,
      refunded: false,
      created: Date.now(),
    };
    jobs[id] = job;
    writeJobs(rootDir, jobs);
    try {
      startPhoto(rootDir, billing, job, image, audio);
    } catch (error) {
      finishPhoto(rootDir, billing, id, `PHOTO_FAIL\t${error.message || "出片进程没有启动"}`, false);
      return res.status(502).json({ ok: false, error: "出片没有开始，积分已退回", credits: billing.balanceOf(ref) });
    }
    res.json({ ok: true, job: publicPhoto(job), credits: creditsLeft });
  });

  app.get("/api/promo/photos", (req, res) => {
    const ref = userRef(req);
    if (!ref) return res.status(401).json({ ok: false, error: "请先登录再出片" });
    const jobs = Object.values(readJobs(rootDir))
      .filter((job) => job?.kind === "photo" && job.userId === ref)
      .sort((a, b) => (b.created || 0) - (a.created || 0))
      .map(publicPhoto);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, jobs });
  });

  app.delete("/api/promo/photo/:id", (req, res) => {
    const ref = userRef(req);
    if (!ref) return res.status(401).json({ ok: false, error: "请先登录再出片" });
    const id = String(req.params.id || "");
    const jobs = readJobs(rootDir);
    const job = jobs[id];
    if (!job || job.kind !== "photo" || job.userId !== ref) {
      return res.status(404).json({ ok: false, error: "找不到这条片子" });
    }
    if (job.status === "running") {
      return res.status(409).json({ ok: false, error: "这条还在出片，等它结束再删" });
    }
    delete jobs[id];
    writeJobs(rootDir, jobs);
    const file = path.resolve(photoOut(rootDir, id));
    const outDir = path.resolve(rootDir, "data", "promo-out");
    if (file.startsWith(`${outDir}${path.sep}`) && fs.existsSync(file)) fs.unlinkSync(file);
    res.json({ ok: true });
  });

  app.get("/api/promo/photo/:id", (req, res) => {
    const ref = userRef(req);
    if (!ref) return res.status(401).json({ ok: false, error: "请先登录再出片" });
    const job = readJobs(rootDir)[String(req.params.id || "")];
    if (!job || job.kind !== "photo" || job.userId !== ref) {
      return res.status(404).json({ ok: false, error: "找不到这条片子" });
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, job: publicPhoto(job), credits: billing.balanceOf(ref) });
  });

  app.get("/api/promo/photo/:id/file", (req, res) => {
    const ref = userRef(req);
    const job = readJobs(rootDir)[String(req.params.id || "")];
    if (!ref || !job || job.kind !== "photo" || job.userId !== ref || job.status !== "done") {
      return res.status(404).end();
    }
    const file = path.resolve(photoOut(rootDir, job.id));
    const outDir = path.resolve(rootDir, "data", "promo-out");
    if (!file.startsWith(`${outDir}${path.sep}`) || !fs.existsSync(file)) return res.status(404).end();
    res.setHeader("Cache-Control", "private, no-store");
    if (String(req.query.download || "") === "1") {
      res.setHeader("Content-Disposition", `attachment; filename="sunomaster-${job.seconds || "mv"}s.mp4"`);
    }
    res.sendFile(file);
  });

  function sunomvUser(req, res) {
    if (userRef(req)) return true;
    res.status(401).json({ ok: false, error: "请先登录再做 Suno MV" });
    return false;
  }

  function sunomvAspect(value) {
    const aspect = String(value || "9:16").trim();
    if (!ASPECTS.has(aspect)) throw fail("画幅用 9:16、16:9 或 1:1");
    return aspect;
  }

  function sendSunomv(res, payload) {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, ...payload });
  }

  function mediaKind(buffer, filename) {
    const name = String(filename || "").toLowerCase();
    const audio = audioKind(buffer);
    if (audio === "m4a") {
      if (name.endsWith(".mp4")) return "mp4";
      if (name.endsWith(".mov")) return "mov";
      return "m4a";
    }
    if (audio) return audio;
    const photo = photoKind(buffer);
    if (photo) return photo;
    if (buffer.length > 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) return "webm";
    return "";
  }

  app.post("/api/promo/sunomv/upload", async (req, res) => {
    if (!sunomvUser(req, res)) return;
    try {
      const incoming = await promoIncoming(req, 80 * 1024 * 1024, "文件太大，80MB 以内");
      const file = incoming.files?.file;
      if (!file?.length) return res.status(400).json({ ok: false, error: "先选一个音频或视频文件" });
      const ext = mediaKind(file, incoming.fields?.name || "");
      if (!ext) return res.status(400).json({ ok: false, error: "请上传 MP3、WAV、M4A、MP4、MOV 或图片" });
      const id = crypto.randomBytes(16).toString("hex");
      const dir = path.join(rootDir, "data", "promo-in");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${id}.${ext}`), file);
      const host = String(req.get("host") || "");
      const reachable = !/^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(host);
      sendSunomv(res, {
        id,
        url: `${req.protocol}://${host}/api/promo/sunomv/media/${id}`,
        reachable,
      });
    } catch (error) {
      res.status(error.status || 400).json({ ok: false, error: error.message || "没有传上去" });
    }
  });

  app.get("/api/promo/sunomv/media/:id", (req, res) => {
    const id = String(req.params.id || "");
    if (!/^[a-f0-9]{32}$/.test(id)) return res.status(404).end();
    const dir = path.resolve(rootDir, "data", "promo-in");
    const types = { mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
    const ext = Object.keys(types).find((item) => fs.existsSync(path.join(dir, `${id}.${item}`)));
    if (!ext) return res.status(404).end();
    const file = path.resolve(dir, `${id}.${ext}`);
    if (!file.startsWith(`${dir}${path.sep}`)) return res.status(404).end();
    res.setHeader("Content-Type", types[ext]);
    res.setHeader("Cache-Control", "private, no-store");
    res.sendFile(file);
  });

  app.post("/api/promo/sunomv/project", async (req, res) => {
    if (!sunomvUser(req, res)) return;
    try {
      const song = sunomvSong(req.body?.song);
      const aspectRatio = sunomvAspect(req.body?.aspectRatio);
      const style = sunomvStyle(req.body?.style);
      const story = clip(req.body?.story, 500);
      const cast = sunomvPeople(req.body?.cast);
      const places = sunomvPlaces(req.body?.places);
      const args = { song, aspectRatio, style };
      if (story) args.story = story;
      if (cast) args.cast = cast;
      if (places) args.scenes = places;
      const data = presentSunomv(await sunomvTool("create_mv_project", args, 15000));
      sendSunomv(res, { step: data.status === "aligning_lyrics" ? "aligning" : "project", ...data });
    } catch (error) {
      if (error.status === 202) {
        return sendSunomv(res, { step: "aligning", status: "aligning_lyrics", message: "歌词还在对齐。" });
      }
      res.status(error.status || 502).json({ ok: false, error: error.message || "这首歌没有读出来" });
    }
  });

  app.get("/api/promo/sunomv/project/:id", async (req, res) => {
    if (!sunomvUser(req, res)) return;
    try {
      const projectId = clip(req.params.id, 80);
      if (!projectId) return res.status(400).json({ ok: false, error: "缺少项目" });
      const data = presentSunomv(await sunomvTool("get_mv_project", { projectId }));
      sendSunomv(res, { step: "project", ...data, projectId: data.projectId || projectId });
    } catch (error) {
      res.status(error.status || 502).json({ ok: false, error: error.message || "项目还没读出来" });
    }
  });

  function idList(value) {
    if (!Array.isArray(value)) return null;
    return [...new Set(value.map(Number).filter((item) => Number.isInteger(item) && item >= 0 && item < 200))].slice(0, 80);
  }

  function agreedCredits(body) {
    return Number.isFinite(Number(body?.maxCredits)) ? Math.max(0, Math.round(Number(body.maxCredits))) : null;
  }

  app.post("/api/promo/sunomv/stills", async (req, res) => {
    if (!sunomvUser(req, res)) return;
    try {
      const projectId = clip(req.body?.projectId, 80);
      if (!projectId) return res.status(400).json({ ok: false, error: "先读取这首歌" });
      const shots = idList(req.body?.shots);
      if (shots && !shots.length) return res.status(400).json({ ok: false, error: "先选要画的句子" });
      const args = shots ? { projectId, shots } : { projectId };
      const data = await sunomvPaid("generate_stills", args, agreedCredits(req.body));
      sendSunomv(res, data);
    } catch (error) {
      res.status(error.status || 502).json({ ok: false, error: error.message || "静帧没有开始", project: error.project || null });
    }
  });

  app.post("/api/promo/sunomv/shoot", async (req, res) => {
    if (!sunomvUser(req, res)) return;
    try {
      const projectId = clip(req.body?.projectId, 80);
      if (!projectId) return res.status(400).json({ ok: false, error: "先看过分镜再拍" });
      const scenes = idList(req.body?.scenes);
      if (scenes && !scenes.length) return res.status(400).json({ ok: false, error: "先选要拍的段落" });
      const args = scenes ? { projectId, scenes } : { projectId };
      const data = await sunomvPaid("shoot_clips", args, agreedCredits(req.body));
      sendSunomv(res, data);
    } catch (error) {
      res.status(error.status || 502).json({ ok: false, error: error.message || "视频没有开拍", project: error.project || null });
    }
  });

  app.post("/api/promo/sunomv/lipsync", async (req, res) => {
    if (!sunomvUser(req, res)) return;
    try {
      const projectId = clip(req.body?.projectId, 80);
      const scenes = idList(req.body?.scenes);
      if (!projectId || !scenes?.length) return res.status(400).json({ ok: false, error: "先选已经拍好的段落" });
      const tier = req.body?.tier === "precise" ? "precise" : "economy";
      const data = await sunomvPaid("lipsync_clips", { projectId, scenes, tier }, agreedCredits(req.body));
      sendSunomv(res, data);
    } catch (error) {
      res.status(error.status || 502).json({ ok: false, error: error.message || "对口型没有开始", project: error.project || null });
    }
  });

  app.post("/api/promo/sunomv/export", async (req, res) => {
    if (!sunomvUser(req, res)) return;
    try {
      const projectId = clip(req.body?.projectId, 80);
      if (!projectId) return res.status(400).json({ ok: false, error: "先读取这首歌" });
      const data = await sunomvPaid("export_mv", { projectId }, agreedCredits(req.body));
      sendSunomv(res, data);
    } catch (error) {
      res.status(error.status || 502).json({ ok: false, error: error.message || "成片没有开始导出", project: error.project || null });
    }
  });

  app.post("/api/promo/sunomv/join", async (req, res) => {
    if (!sunomvUser(req, res)) return;
    try {
      const projectId = clip(req.body?.projectId, 80);
      if (!/^[A-Za-z0-9-]{8,80}$/.test(projectId)) return res.status(400).json({ ok: false, error: "缺少项目" });
      const wanted = idList(req.body?.scenes);
      const project = presentSunomv(await sunomvTool("get_mv_project", { projectId }));
      const scenes = (project.scenes || []).filter((scene) => scene.videoUrl && (!wanted || wanted.includes(scene.index)));
      if (!scenes.length) return res.status(400).json({ ok: false, error: "选中的段落还没有视频" });
      const dir = path.join(rootDir, "data", "promo-out", `sunomv-${projectId}`);
      fs.mkdirSync(dir, { recursive: true });
      const files = [];
      for (const scene of scenes) {
        const remote = new URL(scene.videoUrl);
        if (remote.protocol !== "https:" || !/(^|\.)chatvid\.ai$|(^|\.)suno\.bi$/.test(remote.hostname)) {
          throw fail("视频地址不在 SunoMV");
        }
        const file = path.join(dir, `${scene.index}.mp4`);
        if (!fs.existsSync(file) || fs.statSync(file).size < 1000) {
          const response = await fetch(scene.videoUrl, { signal: AbortSignal.timeout(120000) });
          if (!response.ok) throw fail("有一段视频没有下载下来", 502);
          fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
        }
        files.push(file);
      }
      const out = path.join(rootDir, "data", "promo-out", `sunomv-${projectId}.mp4`);
      const list = path.join(dir, "list.txt");
      fs.writeFileSync(list, `${files.map((file) => `file '${file.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`).join("\n")}\n`);
      const bin = ffmpegBin();
      const copied = spawnSync(bin, ["-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", out], { windowsHide: true });
      if (copied.status !== 0) {
        const encoded = spawnSync(bin, ["-y", "-f", "concat", "-safe", "0", "-i", list, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", out], { windowsHide: true });
        if (encoded.status !== 0) throw fail("几段视频没有接上。先确认 ffmpeg 已经装好。", 502);
      }
      sendSunomv(res, { url: `/api/promo/sunomv/file/${projectId}` });
    } catch (error) {
      res.status(error.status || 502).json({ ok: false, error: error.message || "没有接成一条" });
    }
  });

  app.get("/api/promo/sunomv/file/:id", (req, res) => {
    if (!sunomvUser(req, res)) return;
    const projectId = clip(req.params.id, 80);
    if (!/^[A-Za-z0-9-]{8,80}$/.test(projectId)) return res.status(404).end();
    const file = path.resolve(rootDir, "data", "promo-out", `sunomv-${projectId}.mp4`);
    const outDir = path.resolve(rootDir, "data", "promo-out");
    if (!file.startsWith(`${outDir}${path.sep}`) || !fs.existsSync(file)) return res.status(404).end();
    res.setHeader("Cache-Control", "private, no-store");
    if (String(req.query.download || "") === "1") {
      res.setHeader("Content-Disposition", "attachment; filename=\"sunomv.mp4\"");
    }
    res.sendFile(file);
  });
}

function ffmpegBin() {
  const configured = String(process.env.FFMPEG || "").trim();
  if (configured && fs.existsSync(configured)) return configured;
  const local = process.env.LOCALAPPDATA || "";
  const roots = [
    path.join(local, "Microsoft", "WinGet", "Links"),
    path.join(local, "Microsoft", "WinGet", "Packages"),
  ];
  for (const root of roots) {
    if (!root || !fs.existsSync(root)) continue;
    const stack = [root];
    while (stack.length) {
      const dir = stack.pop();
      let entries = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) stack.push(full);
        else if (/^ffmpeg\.exe$/i.test(entry.name)) return full;
      }
    }
  }
  return "ffmpeg";
}
