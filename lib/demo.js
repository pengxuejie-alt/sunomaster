import crypto from "crypto";

const AUDIO_MIME = new Set(["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/webm", "audio/ogg"]);

function clipText(value, max) {
  return String(value || "").replace(/\u0000/g, "").trim().slice(0, max);
}

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function decodeHum(hum) {
  if (!hum || typeof hum !== "object") return null;
  const mime = clipText(hum.mime, 80).toLowerCase().split(";")[0].trim();
  const name = clipText(hum.name, 80) || "hum.webm";
  const raw = String(hum.data || "").replace(/^data:[^,]+,/, "").replace(/\s/g, "");
  if (!raw) return null;
  if (mime && !AUDIO_MIME.has(mime)) throw fail("哼唱只收 mp3、wav、m4a、webm");
  let buffer;
  try {
    buffer = Buffer.from(raw, "base64");
  } catch {
    throw fail("这段哼唱读不出来");
  }
  if (!buffer.length) return null;
  if (buffer.length > 8 * 1024 * 1024) throw fail("哼唱不超过 8MB");
  return { name, mime: mime || "application/octet-stream", buffer };
}

function directionOf(value) {
  const raw = String(value || "");
  if (/[\r\n]/.test(raw)) return "";
  const line = clipText(raw, 80);
  if (!line) return "";
  if (/风格|生成|demo|哼|参考|类似|做成|做一首/.test(line)) return line;
  return "";
}

function lyricsOf(value) {
  const text = clipText(value, 4000);
  if (!text) return "";
  if (/^\s*\[/.test(text)) return text;
  return `[Chorus]\n${text}`;
}

function styleOf(idea, hum) {
  const text = clipText(idea, 1600);
  if (text) return text;
  if (hum) return "follow the hummed melody closely, contemporary pop, clear lead vocal, demo arrangement";
  return "contemporary pop, clear lead vocal, demo arrangement";
}

function titleOf(idea, lyrics, hum) {
  const line = clipText(idea, 40) || clipText(String(lyrics || "").split("\n").find((row) => row && !row.startsWith("[")), 40);
  return line || (hum ? "哼唱参考" : "未命名 demo");
}

function vocalOf(idea) {
  if (/女声|女声唱|女生|female/i.test(idea)) return "female";
  if (/男声|男声唱|男生|male vocal/i.test(idea)) return "male";
  return "";
}

function spanOf(body, lyrics) {
  const raw = Number(body?.hum?.seconds);
  const fromHum = Number.isFinite(raw) && raw >= 8 ? Math.ceil(raw) : 0;
  if (body?.fitHum && fromHum) return Math.min(240, fromHum);
  const sections = (String(lyrics || "").match(/\[(?:intro|verse|pre-chorus|chorus|bridge|outro|hook)/gi) || []).length;
  const floor = sections >= 2 ? 150 : (fromHum || 30);
  return Math.min(240, Math.max(fromHum, floor));
}

function walk(value, visit, seen = new Set()) {
  if (!value || typeof value !== "object") return;
  if (seen.has(value)) return;
  seen.add(value);
  visit(value);
  if (Array.isArray(value)) {
    for (const item of value) walk(item, visit, seen);
    return;
  }
  for (const child of Object.values(value)) walk(child, visit, seen);
}

function directAudio(url, kind = "") {
  const value = String(url || "");
  if (!/^https:\/\//.test(value)) return "";
  if (/suno\.com\/(song|embed|create)\b/i.test(value)) return "";
  if (/\/api\/forbidden\b|audiopipe\.suno\.ai/i.test(value)) return "";
  if (/\.(mp3|m4a|wav|ogg|webm)(\?|$)/i.test(value)) return value;
  if (/mpeg|mp3|m4a|wav|ogg|webm|audio\//i.test(kind) && !/json|html/i.test(kind)) return value;
  return "";
}

function audioUrlOf(node) {
  const found = [];
  const push = (url, kind) => {
    const value = directAudio(url, kind);
    if (value) found.push(value);
  };
  if (Array.isArray(node.media_urls)) {
    for (const item of node.media_urls) {
      if (typeof item === "string") push(item, "");
      else if (item && typeof item === "object") push(item.url, item.content_type || item.type || "");
    }
  }
  push(node.audio_url, "audio");
  push(node.audioUrl, "audio");
  push(node.mp3_url, "mp3");
  return found[0] || "";
}

function embedOf(id) {
  return /^[A-Za-z0-9_-]{8,80}$/.test(id) ? `https://suno.com/embed/${id}` : "";
}

function collectClips(value) {
  const rows = [];
  walk(value, (node) => {
    if (Array.isArray(node)) return;
    if (Array.isArray(node.clip_ids)) {
      for (const id of node.clip_ids) rows.push({ id: String(id || ""), url: "", status: "", title: "" });
    }
    const id = node.clip_id || node.id;
    const url = audioUrlOf(node);
    const status = String(node.status || node.state || "");
    if (!id) return;
    if (!url && !/processing|complete|playable|error|fail|streaming|queued|submitted|running/i.test(status)) return;
    rows.push({
      id: String(id),
      url: /^https:\/\//.test(url) ? String(url) : "",
      status,
      title: clipText(node.title, 80),
    });
  });
  const byId = new Map();
  for (const row of rows) {
    if (!row.id) continue;
    const prev = byId.get(row.id);
    if (!prev || (row.url && !prev.url)) byId.set(row.id, { ...prev, ...row, url: row.url || prev?.url || "" });
  }
  return [...byId.values()];
}

function idsOf(value) {
  return collectClips(value).map((clip) => clip.id).filter(Boolean);
}

function settled(clip, until) {
  const status = String(clip?.status || "").toLowerCase();
  if (/error|fail/.test(status)) return "failed";
  if (clip?.url && until !== "complete") return "ready";
  if (until === "complete") return status === "complete" ? "ready" : "wait";
  if (!status) return clip?.url ? "ready" : "wait";
  if (/playable|complete|streaming|success/.test(status)) return "ready";
  return "wait";
}

async function untilReady(call, ids, until, rounds) {
  let latest = ids.map((id) => ({ id, url: "", status: "", title: "" }));
  for (let round = 0; round < rounds; round += 1) {
    const waited = await call("audio-wait", ids.length === 1 ? { id: ids[0], until } : { ids, until }, 70000);
    const found = collectClips(waited);
    latest = ids.map((id) => found.find((clip) => clip.id === id) || latest.find((clip) => clip.id === id) || { id, url: "", status: "", title: "" });
    if (latest.some((clip) => settled(clip, until) === "failed")) throw fail("这段 demo 没有生成成功", 502);
    if (latest.every((clip) => settled(clip, until) === "ready")) return latest;
  }
  return latest;
}

async function hydrate(call, clips) {
  const out = [];
  for (const clip of clips) {
    if (clip.url) {
      out.push(clip);
      continue;
    }
    try {
      const detail = await call("audio-retrieve", { id: clip.id }, 30000);
      const found = collectClips(detail).find((item) => item.id === clip.id) || collectClips(detail)[0];
      out.push(found?.url ? { ...clip, url: found.url, status: found.status || clip.status, title: found.title || clip.title } : clip);
    } catch {
      out.push(clip);
    }
  }
  return out;
}

function sessionOf(value) {
  const root = value?.data && typeof value.data === "object" ? value.data : value;
  const session = root?.session && typeof root.session === "object" ? root.session : root;
  return {
    id: String(session?.upload_session_id || session?.session_id || session?.upload_id || session?.id || ""),
    uploadUrl: String(session?.upload_url || root?.upload_url || ""),
    clipId: String(root?.clip_id || ""),
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function notReadyDelay(error) {
  const text = String(error?.message || "");
  if (!/not_ready|still finishing/i.test(text)) return 0;
  const match = text.match(/retry_after_seconds"\s*:\s*(\d+(?:\.\d+)?)/);
  const seconds = Math.min(15, Math.max(1, Number(match?.[1]) || 2));
  return seconds * 1000;
}

async function whenSourceReady(run) {
  let last;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      const delay = notReadyDelay(error);
      if (!delay || attempt === 7) {
        if (delay) throw fail("哼唱还在 Suno 上处理，请稍后再生成一次", 503);
        throw error;
      }
      last = error;
      await sleep(delay);
    }
  }
  throw last;
}

async function uploadHum(call, hum) {
  const raw = await call("audio-upload-create", { title: hum.name.replace(/\.[^.]+$/, "").slice(0, 80) || "哼唱" });
  const session = sessionOf(raw);
  if (!session.id || !session.uploadUrl.startsWith("https://")) throw fail("哼唱没有传上 Suno", 502);
  let put;
  try {
    put = await fetch(session.uploadUrl, {
      method: "PUT",
      body: hum.buffer,
      redirect: "error",
      signal: AbortSignal.timeout(120000),
    });
  } catch {
    throw fail("哼唱没有传上 Suno", 502);
  }
  if (!put.ok) throw fail("哼唱没有传上 Suno", 502);
  const completed = await call("audio-upload-complete", { id: session.id, title: hum.name.slice(0, 80) }, 60000);
  const clipId = collectClips(completed)[0]?.id || session.clipId;
  if (!clipId) throw fail("哼唱传上去了，但还没有得到音频编号", 502);
  const ready = await untilReady(call, [clipId], "complete", 4);
  if (settled(ready[0], "complete") === "failed") throw fail("这段哼唱没有处理成功", 502);
  return ready[0]?.id || clipId;
}

async function coverHum(call, clipId, { lyrics, style, title, key, duration, instrumental = false }) {
  const body = {
    id: clipId,
    style,
    title,
    duration,
    idempotency_key: key,
    controls: { audio_influence: instrumental ? 0.8 : 0.78 },
  };
  if (instrumental) body.instrumental = true;
  else if (lyrics) body.lyrics = lyrics;
  try {
    return await call("audio-covers-create", body, 60000);
  } catch (error) {
    if (!/influence|advanced|403|grant|instrumental/i.test(error.message || "")) throw error;
    delete body.controls;
    delete body.instrumental;
    body.idempotency_key = `${key}-plain`;
    return call("audio-covers-create", body, 60000);
  }
}

function vocalDescription(idea) {
  const ask = clipText(idea, 1600);
  const lead = ask ? `${ask}。` : "";
  return `${lead}参考音频是人声哼出来的旋律。请写成有人声的歌，主唱跟着这段哼唱的音高走。伴奏只托着人声，不要把这段旋律只交给乐器。`;
}

function fileOf(clip) {
  const direct = directAudio(clip.url);
  if (direct) return direct;
  if (!/complete|success/i.test(String(clip.status || ""))) return "";
  return /^[A-Za-z0-9_-]{8,80}$/.test(clip.id) ? `https://cdn1.suno.ai/${clip.id}.mp3` : "";
}

function publishClip(clip, title) {
  return {
    id: clip.id,
    url: fileOf(clip),
    embed: embedOf(clip.id),
    status: clip.status,
    title: clip.title || title,
  };
}

export async function createDemo(suno, userId, body) {
  const typed = clipText(body?.idea, 1600);
  const directed = typed ? "" : directionOf(body?.lyrics);
  const idea = typed || directed;
  const lyrics = directed ? "" : lyricsOf(body?.lyrics);
  const hum = decodeHum(body?.hum);
  const role = body?.humRole === "band" ? "band" : "vocal";
  if (!idea && !lyrics && !hum) throw fail("先写一个想法，贴几句歌词，或用麦克风哼一段");
  const title = clipText(body?.title, 40) || titleOf(idea, body?.lyrics, hum);
  const style = styleOf(idea, hum);
  const duration = spanOf(body, lyrics);
  const vocal = vocalOf(idea);
  const stamp = crypto.createHash("sha1").update(`${idea}\n${lyrics}\n${role}\n${hum ? crypto.createHash("sha1").update(hum.buffer).digest("hex") : ""}`).digest("hex").slice(0, 24);
  return suno.withTools(userId, async ({ call }) => {
    let created;
    if (hum && role === "band") {
      const clipId = await uploadHum(call, hum);
      created = await whenSourceReady(() => coverHum(call, clipId, {
        style: `${style}, instrumental, the hummed melody is played by the accompaniment`,
        title,
        duration,
        key: `hum-${stamp}`,
        instrumental: true,
      }));
    } else if (hum && lyrics) {
      const clipId = await uploadHum(call, hum);
      created = await whenSourceReady(() => coverHum(call, clipId, {
        lyrics,
        style: `${style}, lead vocal sings the hummed melody, instruments only accompany`,
        title,
        duration,
        key: `hum-${stamp}`,
      }));
    } else if (hum) {
      const clipId = await uploadHum(call, hum);
      try {
        created = await whenSourceReady(() => call("audio-create", {
          description: vocalDescription(idea),
          reference_audio_ids: [clipId],
          title,
          duration,
          idempotency_key: `hum-${stamp}`,
        }, 60000));
      } catch (error) {
        if (!/reference|unknown|invalid|unrecognized|400/i.test(error.message || "")) throw error;
        created = await whenSourceReady(() => coverHum(call, clipId, {
          lyrics: "[Chorus]\n主唱唱出这段旋律\n声音跟着哼唱走",
          style: `${style}, lead vocal sings the hummed melody, instruments only accompany`,
          title,
          duration,
          key: `hum-${stamp}-vocal`,
        }));
      }
    } else if (lyrics) {
      const payload = {
        lyrics,
        style,
        title,
        duration,
        idempotency_key: `lyric-${stamp}`,
      };
      if (vocal) payload.vocal_gender = vocal;
      created = await call("audio-create", payload, 60000);
    } else {
      created = await call("audio-create", {
        description: idea,
        title,
        duration,
        idempotency_key: `idea-${stamp}`,
      }, 60000);
    }
    const ids = idsOf(created);
    if (!ids.length) throw fail("Suno 没有返回 demo", 502);
    let clips = await untilReady(call, ids, "complete", 4);
    clips = await hydrate(call, clips);
    const published = clips.map((clip) => publishClip(clip, title));
    return {
      title,
      clips: published,
      pending: published.some((clip) => !clip.url),
    };
  });
}

export async function refreshDemo(suno, userId, id) {
  const clipId = clipText(id, 80);
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(clipId)) throw fail("这段 demo 的编号不对");
  return suno.withTools(userId, async ({ call }) => {
    const waited = await untilReady(call, [clipId], "playable", 1);
    const clips = await hydrate(call, waited);
    return {
      clips: clips.map((clip) => publishClip(clip, clip.title)),
      pending: clips.some((clip) => !clip.url),
    };
  });
}

function downloadUrl(value) {
  const found = [];
  walk(value, (node) => {
    for (const key of ["url", "download_url", "audio_url", "href"]) {
      const url = String(node[key] || "");
      if (/^https:\/\//.test(url) && !/suno\.com\/(song|embed|create)\b/i.test(url)) found.push(url);
    }
  });
  return found.find((url) => /\.(mp3|wav|m4a)(\?|$)/i.test(url)) || found[0] || "";
}

function needsDownloadCredit(value, message) {
  const text = `${JSON.stringify(value || {})} ${message || ""}`;
  return /requires_credit|download credit/i.test(text);
}

export async function downloadClip(suno, userId, id, confirm) {
  const clipId = clipText(id, 80);
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(clipId)) throw fail("这段 demo 的编号不对");
  return suno.withTools(userId, async ({ call }) => {
    const ask = async () => call("audio-download", {
      id: clipId,
      format: "mp3",
      ...(confirm ? { confirm: true } : {}),
    }, 60000);
    let payload;
    try {
      payload = await ask();
    } catch (error) {
      if (needsDownloadCredit({}, error.message)) return { needsCredit: true };
      throw error;
    }
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const url = downloadUrl(payload);
      if (url) return { url, name: `${clipText(payload?.title, 40) || "demo"}.mp3` };
      if (needsDownloadCredit(payload)) return { needsCredit: true };
      const status = String(payload?.status || payload?.state || "");
      if (!/process|pending|wait/i.test(status) && attempt > 0) break;
      await sleep(2000);
      try {
        payload = await ask();
      } catch (error) {
        if (needsDownloadCredit({}, error.message)) return { needsCredit: true };
        throw error;
      }
    }
    throw fail("下载还没准备好，请再试一次", 503);
  });
}
