const ENDPOINT = "https://suno.bi/api/mcp";

const STYLES = new Set([
  "modern-cinematic",
  "cyberpunk",
  "realistic-photo",
  "makoto-shinkai",
  "painterly-neon",
  "pixar-3d",
  "ghibli",
  "cozy-healing",
  "watercolor-splash",
  "painterly-3d",
  "tranquil-east",
  "chinese-ink",
  "oil-painting",
  "kinetic-poster",
  "constructivist-poster",
  "gouache-editorial",
  "quiet-surreal",
  "editorial-studio",
  "claymation",
]);

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function apiKey() {
  const key = String(process.env.SUNOMV_API_KEY || "").trim();
  if (!key) throw fail("Suno MV 还没配好密钥", 503);
  return key;
}

function parseBody(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  if (raw.startsWith("{") || raw.startsWith("[")) return JSON.parse(raw);
  const chunks = [];
  for (const line of raw.split(/\r?\n/)) {
    if (line.startsWith("data:")) chunks.push(line.slice(5).trim());
  }
  if (!chunks.length) return null;
  return JSON.parse(chunks[chunks.length - 1]);
}

function toolPayload(result) {
  const blocks = Array.isArray(result?.content) ? result.content : [];
  const text = blocks.map((block) => block?.text || "").join("\n").trim();
  if (text) {
    try {
      return JSON.parse(text);
    } catch {
      return { message: text.slice(0, 500) };
    }
  }
  if (result?.structuredContent && typeof result.structuredContent === "object") return result.structuredContent;
  return {};
}

let rpcId = 1;

function rpcFromBuffer(buffer) {
  const raw = String(buffer || "");
  const direct = raw.trim();
  if (direct.startsWith("{")) {
    try {
      const payload = JSON.parse(direct);
      if (payload.result || payload.error) return payload;
    } catch {
      /* still streaming */
    }
  }
  const events = raw.split(/\r?\n\r?\n/);
  events.pop();
  for (const event of events) {
    const data = event.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("");
    if (!data) continue;
    try {
      const payload = JSON.parse(data);
      if (payload.result || payload.error) return payload;
    } catch {
      /* wait for a complete event */
    }
  }
  return null;
}

function toolResult(payload) {
  if (!payload) throw fail("SunoMV 没有回应", 502);
  if (payload.error) throw fail(String(payload.error.message || "SunoMV 拒绝了这一步").slice(0, 300), 502);
  const result = payload.result || {};
  if (result.isError) {
    const message = toolPayload(result).message || "SunoMV 这一步失败";
    throw fail(String(message).slice(0, 300), 502);
  }
  return toolPayload(result);
}

export async function sunomvTool(name, args, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey()}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: rpcId++,
        method: "tools/call",
        params: { name, arguments: args || {} },
      }),
      signal: controller.signal,
    });
    if (!response.ok || !response.body) throw fail("SunoMV 没有回应", 502);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (value) buffer += decoder.decode(value, { stream: !done });
      const payload = rpcFromBuffer(buffer);
      if (payload) {
        await reader.cancel().catch(() => {});
        return toolResult(payload);
      }
      if (done) return toolResult(parseBody(buffer));
    }
  } catch (error) {
    if (error.status) throw error;
    const message = String(error?.message || "");
    if (error?.name === "AbortError" || error?.name === "TimeoutError" || /aborted|timeout/i.test(message)) {
      throw fail("歌词还在对齐。", 202);
    }
    throw fail("没有连上 SunoMV", 502);
  } finally {
    clearTimeout(timer);
  }
}

export function sunomvStyle(value) {
  const style = String(value || "modern-cinematic").trim();
  if (!STYLES.has(style)) throw fail("这个风格还不支持");
  return style;
}

export function sunomvSong(value) {
  let url;
  try {
    url = new URL(String(value || "").trim());
  } catch {
    throw fail("贴一条 Suno、B站或 YouTube 链接");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw fail("链接要以 http 开头");
  const host = url.hostname.replace(/^www\./, "");
  const known = host === "suno.com" || host.endsWith(".suno.com")
    || host === "suno.bi" || host.endsWith(".suno.bi")
    || host === "bilibili.com" || host.endsWith(".bilibili.com") || host === "b23.tv"
    || host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtu.be";
  const uploaded = /^\/api\/promo\/sunomv\/media\/[a-f0-9]{32}$/.test(url.pathname);
  if (!known && !uploaded) throw fail("请贴 Suno、B站或 YouTube 的链接");
  return url.toString();
}

export function sunomvAsset(value) {
  let url;
  try {
    url = new URL(String(value || "").trim());
  } catch {
    throw fail("照片要是一条链接");
  }
  const host = url.hostname.replace(/^www\./, "");
  const uploaded = /^\/api\/promo\/sunomv\/media\/[a-f0-9]{32}$/.test(url.pathname);
  const local = host === "localhost" || host.startsWith("127.") || host === "::1";
  if (uploaded && !local && (url.protocol === "https:" || url.protocol === "http:")) return url.toString();
  if (url.protocol === "https:" && !local) return url.toString();
  throw fail("照片要放在 SunoMV 能打开的地址上");
}

export function sunomvPeople(value) {
  if (!Array.isArray(value) || !value.length) return null;
  const people = value.slice(0, 8).map((item) => {
    const name = firstString(item?.name).slice(0, 60);
    const photos = (Array.isArray(item?.photos) ? item.photos : []).slice(0, 4).map((photo) => sunomvAsset(photo));
    if (!name || !photos.length) return null;
    return { name, photos, role: item?.role === "cameo" ? "cameo" : "lead" };
  }).filter(Boolean);
  return people.length ? people : null;
}

export function sunomvPlaces(value) {
  if (!Array.isArray(value) || !value.length) return null;
  const places = value.slice(0, 5).map((item) => {
    const name = firstString(item?.name).slice(0, 60);
    if (!name) return null;
    const place = { name };
    const image = firstString(item?.image);
    if (image) place.image = sunomvAsset(image);
    return place;
  }).filter(Boolean);
  return places.length ? places : null;
}

function firstString(...values) {
  for (const value of values) {
    const text = String(value || "").trim();
    if (text) return text;
  }
  return "";
}

function pickQuote(data) {
  const quote = data?.quote && typeof data.quote === "object" ? data.quote : null;
  if (!quote) return null;
  const total = Number(quote.totalCredits ?? quote.credits ?? quote.total);
  if (!Number.isFinite(total) || total < 0) return null;
  const skipped = Array.isArray(quote.skipped) ? quote.skipped.slice(0, 8).map((item) => {
    if (typeof item === "string") return item.slice(0, 160);
    return firstString(item?.reason, item?.message, item?.why).slice(0, 160);
  }).filter(Boolean) : [];
  return { totalCredits: Math.round(total), skipped };
}

function shotImage(shot) {
  return firstString(shot?.imageUrl, shot?.image, shot?.stillUrl, shot?.still?.url);
}

function presentShots(data) {
  const source = Array.isArray(data?.shots) ? data.shots : Array.isArray(data?.project?.shots) ? data.project.shots : [];
  return source.slice(0, 80).map((shot, index) => ({
    index: Number.isFinite(Number(shot?.index)) ? Number(shot.index) : index,
    time: firstString(shot?.time).slice(0, 24),
    lyric: firstString(shot?.lyric, shot?.lyrics, shot?.text, shot?.line).slice(0, 180),
    imageUrl: shotImage(shot),
    status: firstString(shot?.still?.status, shot?.status, shot?.stillStatus),
  }));
}

function presentScenes(data) {
  const source = Array.isArray(data?.scenes) ? data.scenes : Array.isArray(data?.project?.scenes) ? data.project.scenes : [];
  return source.slice(0, 40).map((scene, index) => ({
    index: Number.isFinite(Number(scene?.index)) ? Number(scene.index) : index,
    label: firstString(scene?.label).slice(0, 12),
    time: firstString(scene?.time).slice(0, 24),
    shots: Array.isArray(scene?.shots) ? scene.shots.map(Number).filter((item) => Number.isInteger(item) && item >= 0).slice(0, 12) : [],
    videoUrl: firstString(scene?.video?.url, scene?.videoUrl),
    videoStatus: firstString(scene?.video?.status, scene?.videoStatus),
  }));
}

export function presentSunomv(data) {
  const source = data && typeof data === "object" ? data : {};
  const project = source.project && typeof source.project === "object" ? source.project : source;
  const progress = project.progress && typeof project.progress === "object" ? project.progress : null;
  return {
    projectId: firstString(source.projectId, project.projectId, project.id),
    projectUrl: firstString(source.projectUrl, project.projectUrl, project.url),
    status: firstString(source.status, project.status, firstString(project.stage) === "aligning_lyrics" ? project.stage : ""),
    title: firstString(source.title, project.title).slice(0, 120),
    nextStep: firstString(source.nextStep, project.nextStep),
    exportable: source.exportable === true || project.exportable === true,
    message: firstString(source.message, source.text).slice(0, 400),
    progress: progress ? {
      stillsDrawing: Number(progress.stillsDrawing || 0),
      stillsDone: Number(progress.stillsDone || progress.stills || 0),
      scenesShooting: Number(progress.scenesShooting || 0),
      scenesShot: Number(progress.scenesShot || 0),
    } : null,
    creditsCharged: Number.isFinite(Number(source.creditsCharged)) ? Number(source.creditsCharged) : null,
    quote: pickQuote(source) || pickQuote(project),
    shots: presentShots(source).length ? presentShots(source) : presentShots(project),
    scenes: presentScenes(source).length ? presentScenes(source) : presentScenes(project),
  };
}

export async function sunomvPaid(name, args, maxCredits) {
  const quoted = presentSunomv(await sunomvTool(name, args));
  if (maxCredits == null) return { step: "quote", ...quoted };
  if (!quoted.quote) throw fail("SunoMV 没有给出报价，这次没有扣积分", 502);
  if (quoted.quote.totalCredits > maxCredits) {
    const error = fail(`报价变成 ${quoted.quote.totalCredits} 积分了，比刚才高，请再确认一次`, 409);
    error.project = { step: "quote", ...quoted };
    throw error;
  }
  const started = presentSunomv(await sunomvTool(name, { ...args, max_credits: quoted.quote.totalCredits }));
  return {
    step: "started",
    ...started,
    projectId: started.projectId || quoted.projectId,
    projectUrl: started.projectUrl || quoted.projectUrl,
    quote: started.quote || quoted.quote,
  };
}
