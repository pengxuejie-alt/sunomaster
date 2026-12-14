let promoBooted = false;
let promoMode = "";
let promoCast = "";
let promoSeconds = 15;
let promoAspect = "9:16";
let promoStart = 0;
let promoStartTouched = false;
let promoClipToken = 0;
let promoSongSeconds = 0;
let promoClipUrl = "";
let promoBusy = false;
let promoPoll = 0;
let sunomvAspect = "9:16";
let sunomvSource = "link";
let sunomvSongUrl = "";
let sunomvUploadReachable = true;
let sunomvExportable = false;
let sunomvCastUrl = "";
let sunomvPlaceUrl = "";
let sunomvQuotedShots = null;
let sunomvShootRest = false;
let sunomvFinishKind = "";
let sunomvFinishCredits = null;
let sunomvPreparedFor = "";
let sunomvStyleReady = false;
let sunomvProjectId = "";
let sunomvShots = [];
let sunomvScenes = [];
let sunomvPicked = new Set();
let sunomvStillsCredits = null;
let sunomvShootCredits = null;
let sunomvToken = 0;
let sunomvBusy = false;

const PROMO_CAST = [
  { id: "cn-f", name: "周晚宁", region: "中国", photo: "promo/cast/cast-cn-f.jpg?v=4" },
  { id: "cn-m", name: "陈予舟", region: "中国", photo: "promo/cast/cast-cn-m.jpg?v=4" },
  { id: "jp-f", name: "佐藤美月", region: "日本", photo: "promo/cast/cast-jp-f.jpg?v=4" },
  { id: "jp-m", name: "高桥莲", region: "日本", photo: "promo/cast/cast-jp-m.jpg?v=4" },
  { id: "kr-f", name: "韩书雅", region: "韩国", photo: "promo/cast/cast-kr-f.jpg?v=4" },
  { id: "kr-m", name: "郑宇辰", region: "韩国", photo: "promo/cast/cast-kr-m.jpg?v=4" },
  { id: "west-f", name: "Elena", region: "欧美", photo: "promo/cast/cast-west-f.jpg?v=4" },
  { id: "west-m", name: "Marcus", region: "欧美", photo: "promo/cast/cast-west-m.jpg?v=4" },
];

// Pack rate, $9.99 / 100 credits, priced at twice the fal cost. Members get their own counts from the server.
let promoRates = [
  { seconds: 5, credits: 12 },
  { seconds: 15, credits: 35 },
  { seconds: 30, credits: 70 },
  { seconds: 60, credits: 139 },
];

function promo(id) {
  return document.getElementById(id);
}

function promoEsc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));
}

function promoPlan() {
  return promoRates.find((item) => item.seconds === promoSeconds) || promoRates[1];
}

function promoAspectName() {
  if (promoAspect === "16:9") return "横屏";
  if (promoAspect === "1:1") return "方形";
  return "竖屏";
}

function guessChorusStart() {
  const room = Math.max(0, promoSongSeconds - promoPlan().seconds);
  return Math.min(room, Math.max(0, promoSongSeconds * 0.42));
}

function promoClock(value) {
  const total = Math.max(0, Math.floor(Number(value) || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function paintPromoClip() {
  const box = promo("promo-clip");
  const slider = promo("promo-clip-start");
  const label = promo("promo-clip-label");
  const audioFile = promo("promo-audio")?.files?.[0];
  const songId = promo("promo-song")?.value || "";
  const hasSong = Boolean(audioFile || songId);
  box?.classList.toggle("hidden", !hasSong);
  if (!hasSong) return;
  const plan = promoPlan();
  const room = Math.max(0, promoSongSeconds - plan.seconds);
  const tooShort = promoSongSeconds > 0 && promoSongSeconds + 0.2 < plan.seconds;
  if (slider) {
    slider.max = String(tooShort ? 0 : room);
    slider.disabled = tooShort;
    if (promoStart > room) promoStart = room;
    slider.value = String(promoStart);
  }
  if (!label) return;
  if (tooShort) {
    label.textContent = `这首歌只有 ${promoClock(promoSongSeconds)}，不够 ${plan.seconds} 秒。`;
    return;
  }
  if (!promoSongSeconds) {
    label.textContent = "正在读歌曲长度。";
    return;
  }
  const where = promoStartTouched ? "这一句" : "副歌";
  label.textContent = `从 ${promoClock(promoStart)} 唱到 ${promoClock(promoStart + plan.seconds)}，默认是${where}。`;
}

async function refineChorus(token) {
  const file = promo("promo-audio")?.files?.[0];
  const songId = promoSongId();
  try {
    let response;
    if (file) {
      const body = new FormData();
      body.append("audio", file);
      response = await fetch("/api/promo/chorus", { method: "POST", body });
    } else if (songId) {
      response = await fetch(`/api/promo/chorus?songId=${encodeURIComponent(songId)}`);
    } else return;
    const data = await response.json().catch(() => ({}));
    if (token !== promoClipToken || promoStartTouched || !response.ok) return;
    const room = Math.max(0, promoSongSeconds - promoPlan().seconds);
    const start = Number(data.start);
    if (!Number.isFinite(start)) return;
    promoStart = Math.min(room, Math.max(0, start));
    const audio = promo("promo-clip-audio");
    if (audio && Number.isFinite(audio.duration)) audio.currentTime = promoStart;
    paintPromoClip();
    paintPromoQuote();
  } catch { /* 用歌曲中段 */ }
}

function showPersonInFrame() {
  const person = promoPerson();
  const img = promo("promo-photo-preview");
  const label = promo("promo-photo")?.closest("label");
  if (promo("promo-photo")?.files?.[0] || !person || !img) return;
  img.src = person.photo;
  img.classList.remove("hidden");
  label?.classList.add("is-filled");
}

function setPromoClipSource(url) {
  const audio = promo("promo-clip-audio");
  if (promoClipUrl.startsWith("blob:")) URL.revokeObjectURL(promoClipUrl);
  promoClipUrl = url || "";
  promoSongSeconds = 0;
  promoStart = 0;
  promoStartTouched = false;
  promoClipToken += 1;
  if (!audio) return;
  if (!url) {
    audio.removeAttribute("src");
    audio.load();
  } else {
    audio.src = url;
  }
  paintPromoClip();
}

function promoPerson() {
  return PROMO_CAST.find((item) => item.id === promoCast) || null;
}

function showPromoPage() {
  promo("promo-panel-sunomv")?.classList.remove("hidden");
  promo("promo-panel-photo")?.classList.add("hidden");
  promo("promo-panel-studio")?.classList.add("hidden");
  document.querySelectorAll("#promo-panel-photo video, #promo-panel-studio video").forEach((video) => video.pause());
}

function paintPromoQuote() {
  const plan = promoPlan();
  const photoFile = promo("promo-photo")?.files?.[0];
  const audioFile = promo("promo-audio")?.files?.[0];
  const song = promo("promo-song");
  const library = song?.value ? (song.selectedOptions?.[0]?.textContent || "曲库里的歌") : "";
  const person = promoPerson();
  const who = photoFile ? "你的照片" : person?.name;
  const quote = promo("promo-quote");
  const button = promo("promo-make");
  const track = audioFile ? "你上传的歌" : library;
  if (quote) {
    const span = track && promoSongSeconds ? `从 ${promoClock(promoStart)} 起` : "";
    const wait = track ? "一次对口型，一般三分钟左右。" : "";
    if (!who) quote.textContent = `先上传照片，或点一位数字人。${plan.seconds} 秒，${plan.credits} 积分。`;
    else if (track) quote.textContent = `${who}对着口型唱${track}${span ? `，${span}` : ""}，${plan.seconds} 秒，${plan.credits} 积分。${wait}`;
    else quote.textContent = `${who}出 ${plan.seconds} 秒画面，${plan.credits} 积分。`;
  }
  paintPromoClip();
  if (button) button.textContent = `支付 ${plan.credits} 积分，做 ${plan.seconds} 秒${promoAspectName()}`;
}

function paintPromoCast() {
  const box = promo("promo-cast");
  if (!box || box.dataset.ready === "1") {
    box?.querySelectorAll("[data-cast]").forEach((button) => {
      button.classList.toggle("is-on", button.dataset.cast === promoCast);
    });
    return;
  }
  box.innerHTML = PROMO_CAST.map((person) => `
    <button type="button" data-cast="${promoEsc(person.id)}" class="promo-cast rounded-xl text-left ${person.id === promoCast ? "is-on" : ""}">
      <img src="${promoEsc(person.photo)}" alt="${promoEsc(person.name)}" class="aspect-[9/16] w-full rounded-xl object-cover object-top bg-slate-100">
      <span class="mt-1 block truncate text-xs font-bold text-slate-800">${promoEsc(person.name)}</span>
      <span class="block text-[10px] text-slate-400">${promoEsc(person.region)}</span>
    </button>
  `).join("");
  box.dataset.ready = "1";
}

function paintPromoLengths() {
  const box = promo("promo-lengths");
  if (!box) return;
  box.innerHTML = promoRates.map((plan) => `
    <button type="button" data-seconds="${plan.seconds}" class="promo-length ${plan.seconds === promoSeconds ? "is-on" : ""}">
      <span class="promo-length-sec">${plan.seconds} 秒</span>
      <span class="promo-length-price">${plan.credits} 积分</span>
    </button>
  `).join("");
}

async function loadPromoRates() {
  try {
    const response = await fetch("/api/promo/photo-rates");
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !Array.isArray(data.lengths) || !data.lengths.length) return;
    promoRates = data.lengths.map((item) => ({
      seconds: Number(item.seconds),
      credits: Number(item.credits),
    })).filter((item) => item.seconds > 0 && item.credits > 0);
    if (!promoRates.some((item) => item.seconds === promoSeconds)) promoSeconds = promoRates[1]?.seconds || promoRates[0].seconds;
    paintPromoLengths();
    paintPromoQuote();
  } catch { /* 用加油包标价 */ }
}

function promoSongId() {
  return promo("promo-song")?.value || "";
}

function promoWhen(ms) {
  const date = new Date(Number(ms) || 0);
  if (!Number.isFinite(date.getTime()) || !ms) return "";
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function promoElapsed(created) {
  const start = Number(created || 0);
  if (!start) return "";
  const elapsed = Math.max(0, Math.round((Date.now() - start) / 1000));
  const clock = elapsed >= 60 ? `${Math.floor(elapsed / 60)} 分 ${String(elapsed % 60).padStart(2, "0")} 秒` : `${elapsed} 秒`;
  return `已经等了 ${clock}`;
}

function promoRunningText(job) {
  const waited = promoElapsed(job?.created);
  if (job?.stage === "sing") return `正在对口型。${waited}`;
  if (job?.stage === "fit") return `正在准备照片。${waited}`;
  return `正在出片。${waited}`;
}

function paintPromoLibrary(jobs) {
  const box = promo("promo-library");
  if (!box) return;
  if (!jobs.length) {
    box.innerHTML = `<p class="text-sm text-slate-500">还没有片子。</p>`;
    return;
  }
  box.innerHTML = jobs.map((job) => {
    const when = promoWhen(job.created);
    const meta = `${job.seconds || ""} 秒${when ? ` · ${when}` : ""}`;
    const frame = job.aspect === "16:9" ? "is-land" : (job.aspect === "1:1" ? "is-square" : "");
    if (job.status === "done" && job.url) {
      return `
        <article class="promo-clip ${frame}">
          <video controls playsinline preload="metadata" src="${promoEsc(job.url)}"></video>
          <div class="mt-1.5 text-xs font-bold text-slate-700">${promoEsc(meta)}</div>
          <div class="promo-clip-actions">
            <a href="${promoEsc(job.url)}?download=1">下载</a>
            <button type="button" data-promo-delete="${promoEsc(job.id)}">删除</button>
          </div>
        </article>`;
    }
    const note = job.status === "running" ? promoRunningText(job) : (job.error || "出片失败");
    const remove = job.status === "running" ? "" : `<button type="button" data-promo-delete="${promoEsc(job.id)}">删除</button>`;
    return `
      <article class="promo-clip ${frame}">
        <div class="promo-clip-hold">${promoEsc(note)}</div>
        <div class="mt-1.5 text-xs font-bold text-slate-700">${promoEsc(meta)}</div>
        <div class="promo-clip-actions">${remove}</div>
      </article>`;
  }).join("");
}

async function loadPromoLibrary() {
  const box = promo("promo-library");
  if (!box) return;
  try {
    const response = await fetch("/api/promo/photos");
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      box.innerHTML = `<p class="text-sm text-slate-500">登录后，生成的片子会留在这里。</p>`;
      return;
    }
    if (!response.ok) return;
    const jobs = Array.isArray(data.jobs) ? data.jobs : [];
    paintPromoLibrary(jobs);
    const running = jobs.some((job) => job.status === "running");
    if (running && !promoPoll) watchPromoLibrary();
    if (!running && promoPoll) {
      window.clearInterval(promoPoll);
      promoPoll = 0;
      setPromoBusy(false);
    }
  } catch { /* 下次再读 */ }
}

function watchPromoLibrary() {
  window.clearInterval(promoPoll);
  let ticks = 0;
  promoPoll = window.setInterval(async () => {
    ticks += 1;
    if (ticks > 675) {
      window.clearInterval(promoPoll);
      promoPoll = 0;
      setPromoBusy(false);
      return;
    }
    await loadPromoLibrary();
  }, 8000);
}

function setPromoBusy(busy) {
  promoBusy = busy;
  const button = promo("promo-make");
  if (button) button.disabled = busy;
}

async function loadPromoSongs() {
  const select = promo("promo-song");
  if (!select || select.dataset.ready === "1") return;
  try {
    const response = await fetch("/api/promo/songs");
    if (!response.ok) return;
    const data = await response.json();
    for (const song of data.songs || []) {
      const option = document.createElement("option");
      option.value = song.id;
      option.textContent = song.name || "未命名";
      select.appendChild(option);
    }
    select.dataset.ready = "1";
  } catch { /* 曲库读不到就只出画面 */ }
}

function watchPromoJob(id) {
  const status = promo("promo-status");
  window.clearInterval(promoPoll);
  let ticks = 0;
  promoPoll = window.setInterval(async () => {
    ticks += 1;
    if (ticks > 675) {
      window.clearInterval(promoPoll);
      promoPoll = 0;
      setPromoBusy(false);
      if (status) status.textContent = "等得太久了。片子仍留在下面，刷新后可以再看。";
      loadPromoLibrary();
      return;
    }
    try {
      const response = await fetch(`/api/promo/photo/${id}`);
      const data = await response.json().catch(() => ({}));
      if (Number.isFinite(data.credits) && window.applyServerCredits) window.applyServerCredits(data.credits);
      const job = data.job || {};
      if (job.status === "running" && status) status.textContent = promoRunningText(job);
      if (job.status === "done" && job.url) {
        window.clearInterval(promoPoll);
        promoPoll = 0;
        setPromoBusy(false);
        if (status) status.textContent = "片子好了，已经留在下面。";
        loadPromoLibrary();
        return;
      }
      if (job.status === "failed" || !response.ok) {
        window.clearInterval(promoPoll);
        promoPoll = 0;
        setPromoBusy(false);
        if (status) status.textContent = job.error || data.error || "出片失败，积分已退回";
        loadPromoLibrary();
      }
    } catch { /* 下一轮再问 */ }
  }, 8000);
}

async function startPromoPhoto() {
  if (promoBusy) return;
  if (window.ensureAccount && !window.ensureAccount("请先登录再出片。积分只从登录账户里扣。")) return;
  const plan = promoPlan();
  const person = promoPerson();
  const status = promo("promo-status");
  setPromoBusy(true);
  const photoFile = promo("promo-photo")?.files?.[0];
  const audioFile = promo("promo-audio")?.files?.[0];
  if (photoFile && photoFile.size > 12 * 1024 * 1024) {
    setPromoBusy(false);
    if (status) status.textContent = "照片请小于 12MB。";
    return;
  }
  if (audioFile && audioFile.size > 30 * 1024 * 1024) {
    setPromoBusy(false);
    if (status) status.textContent = "歌曲请小于 30MB。";
    return;
  }
  if (!photoFile && !person) {
    setPromoBusy(false);
    if (status) status.textContent = "先上传一张照片，或点一位数字人。";
    return;
  }
  if ((audioFile || promoSongId()) && promoSongSeconds > 0 && promoSongSeconds + 0.2 < plan.seconds) {
    setPromoBusy(false);
    if (status) status.textContent = `这首歌只有 ${promoClock(promoSongSeconds)}，不够 ${plan.seconds} 秒。`;
    return;
  }
  const who = photoFile ? "这张照片" : person.name;
  if (status) status.textContent = `正在上传，并扣 ${plan.credits} 积分，让${who}出片。`;
  try {
    const body = new FormData();
    body.append("cast", person ? person.id : "");
    body.append("seconds", String(plan.seconds));
    body.append("aspect", promoAspect);
    body.append("songId", promoSongId());
    body.append("start", String(promoStart || 0));
    if (photoFile) body.append("photo", photoFile);
    if (audioFile) body.append("audio", audioFile);
    const response = await fetch("/api/promo/photo", { method: "POST", body });
    const data = await response.json().catch(() => ({}));
    if (Number.isFinite(data.credits) && window.applyServerCredits) window.applyServerCredits(data.credits);
    if (response.status === 401) {
      setPromoBusy(false);
      if (status) status.textContent = "请先登录再出片。积分只从登录账户里扣。";
      if (window.requireAccount) window.requireAccount("请先登录再出片。积分只从登录账户里扣。");
      return;
    }
    if (response.status === 402) {
      setPromoBusy(false);
      if (status) status.textContent = data.error || "积分不足";
      if (window.openAccount) window.openAccount();
      return;
    }
    if (!response.ok || !data.job?.id) {
      setPromoBusy(false);
      if (status) status.textContent = data.error || "没有开始出片";
      return;
    }
    if (status) status.textContent = `已扣 ${plan.credits} 积分。正在对口型，一般三分钟左右。刷新后仍会留在下面。`;
    loadPromoLibrary();
    watchPromoJob(data.job.id);
  } catch {
    setPromoBusy(false);
    if (status) status.textContent = "没有连上出片服务。这次没有扣积分。";
  }
}

function sunomvStatus(text) {
  const status = promo("sunomv-status");
  if (status) status.textContent = text || "";
}

function paintSunomvGenerate() {
  const button = promo("sunomv-start");
  if (!button) return;
  button.textContent = Number.isFinite(sunomvStillsCredits)
    ? (sunomvStillsCredits > 0 ? `确认画静帧，最多 ${sunomvStillsCredits} 积分` : "确认画静帧")
    : "给选中的句子报价";
}

function clearSunomvQuote() {
  sunomvStillsCredits = null;
  sunomvQuotedShots = null;
  sunomvShootRest = false;
  sunomvFinishKind = "";
  promo("sunomv-quote")?.classList.add("hidden");
  promo("sunomv-confirm-finish")?.classList.add("hidden");
  paintSunomvGenerate();
}

function sunomvBrief() {
  const story = promo("sunomv-story")?.value.trim() || "";
  const brief = { song: currentSunomvSong(), aspectRatio: sunomvAspect, style: promo("sunomv-style")?.value || "", story };
  if (sunomvCastUrl && sunomvUploadReachable) {
    brief.cast = [{ name: "主角", photos: [sunomvCastUrl], role: "lead" }];
  }
  if (sunomvPlaceUrl && sunomvUploadReachable) {
    brief.places = [{ name: "主场景", image: sunomvPlaceUrl }];
  }
  return brief;
}

function sunomvLinkOk(value) {
  try {
    const url = new URL(String(value || "").trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    const host = url.hostname.replace(/^www\./, "");
    return host === "suno.com" || host.endsWith(".suno.com")
      || host === "suno.bi" || host.endsWith(".suno.bi")
      || host === "bilibili.com" || host.endsWith(".bilibili.com") || host === "b23.tv"
      || host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtu.be";
  } catch {
    return false;
  }
}

function currentSunomvSong() {
  if (sunomvSource === "upload") return sunomvSongUrl;
  return promo("sunomv-song")?.value.trim() || "";
}

function sunomvSourceReady() {
  if (sunomvSource === "upload") return Boolean(sunomvSongUrl);
  return sunomvLinkOk(currentSunomvSong());
}

function showSunomvSource(mode) {
  sunomvSource = mode === "upload" ? "upload" : "link";
  document.querySelectorAll("[data-sunomv-source]").forEach((button) => {
    button.classList.toggle("is-on", button.dataset.sunomvSource === sunomvSource);
  });
  promo("sunomv-link-box")?.classList.toggle("hidden", sunomvSource !== "link");
  promo("sunomv-upload-box")?.classList.toggle("hidden", sunomvSource !== "upload");
  promo("sunomv-setup")?.classList.toggle("hidden", !sunomvSourceReady());
  const same = currentSunomvSong() && currentSunomvSong() === sunomvPreparedFor && sunomvShots.length;
  promo("sunomv-board")?.classList.toggle("hidden", !same);
  if (!sunomvSourceReady()) sunomvStatus("");
}

function sunomvAspectClass() {
  if (sunomvAspect === "16:9") return "is-land";
  if (sunomvAspect === "1:1") return "is-square";
  return "";
}

function paintSunomvLink(url) {
  const link = promo("sunomv-project");
  if (!link) return;
  if (!url) {
    link.classList.add("hidden");
    link.removeAttribute("href");
    return;
  }
  link.href = url;
  link.classList.remove("hidden");
}

function sunomvEnd(time) {
  const match = String(time || "").match(/(\d+):(\d+)\s*-\s*(\d+):(\d+)/);
  if (!match) return null;
  return Number(match[3]) * 60 + Number(match[4]);
}

function rememberSunomv(data) {
  if (Array.isArray(data?.shots) && data.shots.length) sunomvShots = data.shots;
  if (Array.isArray(data?.scenes)) sunomvScenes = data.scenes;
  if (typeof data?.exportable === "boolean") sunomvExportable = data.exportable;
}

function pickSunomv(mode) {
  const opening = (sunomvScenes.find((scene) => scene.index === 0) || sunomvScenes[0])?.shots || [];
  sunomvPicked = new Set();
  for (const shot of sunomvShots) {
    const end = sunomvEnd(shot.time);
    const inOpening = opening.includes(shot.index);
    if (mode === "all" || (mode === "open" && (inOpening || (!opening.length && sunomvShots.indexOf(shot) < 2))) || (mode === "30" && (end == null || end <= 31))) {
      sunomvPicked.add(shot.index);
    }
  }
  paintSunomvLines();
}

function paintSunomvLines() {
  const board = promo("sunomv-board");
  const box = promo("sunomv-lines");
  if (!box) return;
  if (!sunomvShots.length) {
    board?.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  board?.classList.remove("hidden");
  box.innerHTML = sunomvShots.map((shot) => {
    const on = sunomvPicked.has(shot.index) ? " is-on" : "";
    const picture = shot.imageUrl
      ? `<img src="${promoEsc(shot.imageUrl)}" alt="">`
      : `<span class="sunomv-hold">还没画</span>`;
    return `<button type="button" class="sunomv-line${on}" data-shot="${shot.index}">${picture}<time>${promoEsc(shot.time || "")}</time><span>${promoEsc(shot.lyric || "这一句")}</span></button>`;
  }).join("");
}

function paintSunomvShots(shots) {
  const box = promo("sunomv-stills");
  if (!box) return;
  box.className = `sunomv-stills ${sunomvAspectClass()}`.trim();
  const ready = (shots || []).filter((shot) => sunomvPicked.has(shot.index) && shot.imageUrl);
  if (!ready.length) {
    box.innerHTML = "";
    return;
  }
  box.innerHTML = ready.map((shot) => {
    const lyric = promoEsc(shot.lyric || "这一句");
    return `<figure class="sunomv-still"><img src="${promoEsc(shot.imageUrl)}" alt="${lyric}"><figcaption>${promoEsc(shot.time || "")} ${lyric}</figcaption></figure>`;
  }).join("");
  if (ready.length) promo("sunomv-shoot")?.classList.remove("hidden");
}

function paintSunomvClips() {
  const box = promo("sunomv-clips");
  if (!box) return;
  const clips = sunomvScenes.filter((scene) => scene.videoUrl && (scene.shots || []).some((index) => sunomvPicked.has(index)));
  box.innerHTML = clips.map((scene) => `<video controls playsinline preload="metadata" src="${promoEsc(scene.videoUrl)}"></video>`).join("");
  promo("sunomv-join-row")?.classList.toggle("hidden", clips.length < 1);
  promo("sunomv-finish")?.classList.toggle("hidden", clips.length < 1);
  const exportButton = promo("sunomv-export");
  if (exportButton) exportButton.disabled = !sunomvExportable;
  paintSunomvLoop();
}

function paintSunomvLoop() {
  const box = promo("sunomv-loop");
  const video = promo("sunomv-loop-video");
  const note = promo("sunomv-loop-note");
  const opening = sunomvScenes.find((scene) => scene.index === 0 && scene.videoUrl) || sunomvScenes.find((scene) => scene.videoUrl);
  if (!box || !video || !opening) {
    box?.classList.add("hidden");
    return;
  }
  if (video.dataset.src !== opening.videoUrl) {
    video.src = opening.videoUrl;
    video.dataset.src = opening.videoUrl;
  }
  box.classList.remove("hidden");
  const later = sunomvShots.filter((shot) => !(opening.shots || []).includes(shot.index)).map((shot) => shot.lyric).filter(Boolean).slice(0, 4);
  if (note) note.textContent = later.length ? `后面这些词预览时循环这段：${later.join(" / ")}` : "开头这段循环播放。";
}

function selectedShotIds() {
  return sunomvShots.map((shot) => shot.index).filter((index) => sunomvPicked.has(index));
}

function selectedSceneIds() {
  return sunomvScenes
    .filter((scene) => (scene.shots || []).some((index) => sunomvPicked.has(index)))
    .map((scene) => scene.index);
}

function sunomvQuoteLine(quote, noun, charged) {
  if (!quote) return "";
  const price = quote.totalCredits > 0 ? `最多 ${quote.totalCredits} 积分。` : "这一步不另扣积分。";
  const actual = charged === 0 ? "刚才这一步返回的实扣是 0。" : "";
  const skipped = quote.skipped?.length ? `有 ${quote.skipped.length} 项这次不做。` : "";
  return `${noun}${price}${actual}${skipped}确认之后才会开始，扣的是 SunoMV 账户里的积分。`;
}

async function sunomvFetch(url, options) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) data.error = data.error || "请先登录再做 Suno MV";
  if (!response.ok || data.ok === false) {
    const error = new Error(data.error || "Suno MV 这一步没有完成");
    error.project = data.project || null;
    throw error;
  }
  return data;
}

async function sunomvPause(ms, token) {
  await new Promise((resolve) => setTimeout(resolve, ms));
  return token === sunomvToken;
}

async function sunomvRefresh(token) {
  if (!sunomvProjectId) return null;
  const data = await sunomvFetch(`/api/promo/sunomv/project/${encodeURIComponent(sunomvProjectId)}`);
  if (token !== sunomvToken) return null;
  rememberSunomv(data);
  paintSunomvLink(data.projectUrl);
  paintSunomvLines();
  paintSunomvShots(sunomvShots);
  paintSunomvClips();
  return data;
}

async function sunomvWatchStills(token) {
  const wanted = selectedShotIds();
  for (let i = 0; i < 18; i += 1) {
    if (!await sunomvPause(10000, token)) return;
    const data = await sunomvRefresh(token);
    if (!data) return;
    const drawing = Number(data.progress?.stillsDrawing || 0);
    const pending = sunomvShots.filter((shot) => wanted.includes(shot.index) && !shot.imageUrl);
    if (!drawing && !pending.length && sunomvShots.some((shot) => wanted.includes(shot.index) && shot.imageUrl)) {
      sunomvStatus("静帧好了。看过再决定要不要拍视频。");
      return;
    }
    sunomvStatus("正在画选中的静帧。");
  }
  sunomvStatus("静帧还在画。项目页上也能看。");
}

async function sunomvWatchClips(token) {
  const wanted = selectedSceneIds();
  for (let i = 0; i < 20; i += 1) {
    if (!await sunomvPause(10000, token)) return;
    const data = await sunomvRefresh(token);
    if (!data) return;
    const shooting = Number(data.progress?.scenesShooting || 0);
    const pending = sunomvScenes.filter((scene) => wanted.includes(scene.index) && scene.videoStatus !== "completed");
    if (!shooting && !pending.length) {
      sunomvStatus("视频好了。可以分段看，也可以接成一条。");
      return;
    }
    sunomvStatus("正在拍选中的段落。");
  }
  sunomvStatus("视频还在拍。项目页上也能看。");
}

async function prepareSunomv() {
  if (sunomvBusy) return;
  const song = currentSunomvSong();
  const style = promo("sunomv-style")?.value || "";
  if (!song || !style) return;
  if (sunomvSource === "upload" && !sunomvUploadReachable) {
    sunomvStatus("文件已收下。SunoMV 打不开本机地址，请改用歌曲链接。");
    return;
  }
  if (sunomvSource === "link" && !sunomvLinkOk(song)) {
    sunomvStatus("贴一条 Suno、B站或 YouTube 链接。");
    return;
  }
  const token = ++sunomvToken;
  sunomvBusy = true;
  sunomvStillsCredits = null;
  sunomvShootCredits = null;
  sunomvPicked = new Set();
  sunomvShots = [];
  sunomvScenes = [];
  promo("sunomv-quote")?.classList.add("hidden");
  promo("sunomv-confirm-shoot")?.classList.add("hidden");
  promo("sunomv-board")?.classList.add("hidden");
  const shootText = promo("sunomv-shoot-text");
  if (shootText) shootText.textContent = "";
  paintSunomvGenerate();
  sunomvStatus("正在读取歌词和分镜。");
  try {
    let project = await sunomvFetch("/api/promo/sunomv/project", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sunomvBrief()),
    });
    let tries = 0;
    while (token === sunomvToken && project.status === "aligning_lyrics" && tries < 20) {
      sunomvStatus("歌词还在对齐。");
      if (!await sunomvPause(3000, token)) return;
      const projectId = project.projectId || sunomvProjectId;
      project = projectId
        ? await sunomvFetch(`/api/promo/sunomv/project/${encodeURIComponent(projectId)}`)
        : await sunomvFetch("/api/promo/sunomv/project", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(sunomvBrief()),
        });
      tries += 1;
    }
    if (token !== sunomvToken) return;
    sunomvProjectId = project.projectId || "";
    sunomvPreparedFor = song;
    sunomvStyleReady = true;
    paintSunomvLink(project.projectUrl);
    paintSunomvShots(project.shots);
    if (!sunomvProjectId) {
      sunomvStatus(project.message || "这首歌还没有分镜。过一会儿再选一次风格。");
      return;
    }
    if (project.status === "aligning_lyrics") {
      sunomvStatus("歌词还在对齐。再点一次报价。");
      return;
    }
    await sunomvRefresh(token);
    if (!sunomvPicked.size) pickSunomv("open");
    else paintSunomvLines();
    sunomvStatus("歌词对齐好了，这一步不另扣积分。默认勾了开头一段。看过分镜再报价画静帧。");
  } catch (error) {
    sunomvStatus(error.message || "这首歌没有读出来。这次没有扣积分。");
  } finally {
    sunomvBusy = false;
  }
}

async function uploadSunomvFile() {
  const file = promo("sunomv-file")?.files?.[0];
  if (!file || sunomvBusy) return;
  if (file.size > 80 * 1024 * 1024) {
    sunomvStatus("文件太大，80MB 以内。");
    return;
  }
  sunomvBusy = true;
  sunomvStatus("正在上传。");
  try {
    const body = new FormData();
    body.append("file", file);
    body.append("name", file.name);
    const data = await sunomvFetch("/api/promo/sunomv/upload", { method: "POST", body });
    sunomvSongUrl = data.url || "";
    sunomvUploadReachable = data.reachable !== false;
    sunomvPreparedFor = "";
    sunomvProjectId = "";
    const name = promo("sunomv-file-name");
    if (name) name.textContent = file.name;
    promo("sunomv-setup")?.classList.remove("hidden");
    promo("sunomv-board")?.classList.add("hidden");
    clearSunomvQuote();
    if (!sunomvUploadReachable) {
      sunomvStatus("文件已收下。SunoMV 打不开本机地址，请改用歌曲链接。");
      return;
    }
    sunomvStatus(promo("sunomv-style")?.value ? "" : "选一个画面风格。");
  } catch (error) {
    sunomvStatus(error.message || "没有传上去。");
  } finally {
    sunomvBusy = false;
  }
  if (sunomvSongUrl && sunomvUploadReachable && promo("sunomv-style")?.value) await prepareSunomv();
}

async function generateSunomv() {
  if (sunomvBusy) return;
  if (!sunomvSourceReady()) {
    sunomvStatus(sunomvSource === "upload" ? "先上传一个音频或视频。" : "先粘贴一条 Suno、B站或 YouTube 链接。");
    return;
  }
  if (!promo("sunomv-style")?.value) {
    sunomvStatus("先选一个画面风格。");
    return;
  }
  if (!sunomvProjectId || sunomvPreparedFor !== currentSunomvSong()) {
    await prepareSunomv();
    return;
  }
  if (!selectedShotIds().length) {
    sunomvStatus("先节选要做的片段。");
    return;
  }
  if (!Number.isFinite(sunomvStillsCredits)) {
    await quoteSunomvStills();
    return;
  }
  await confirmSunomvStills();
}

async function quoteSunomvStills() {
  if (sunomvBusy || !sunomvProjectId) return;
  const shots = selectedShotIds();
    if (!shots.length) {
      sunomvStatus("先节选要做的片段。");
      return;
    }
  sunomvBusy = true;
  sunomvStatus("正在给选中的句子报价。还没有画。");
  try {
    const quote = await sunomvFetch("/api/promo/sunomv/stills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId: sunomvProjectId, shots }),
    });
    if (!quote.quote) {
      sunomvStatus(quote.message || "SunoMV 没有给出静帧报价。这次没有扣积分。");
      return;
    }
    sunomvQuotedShots = shots.slice();
    sunomvStillsCredits = Number(quote.quote.totalCredits);
    const quoteText = promo("sunomv-quote-text");
    if (quoteText) quoteText.textContent = sunomvQuoteLine(quote.quote, "选中的片段：", quote.creditsCharged);
    promo("sunomv-quote")?.classList.remove("hidden");
    paintSunomvGenerate();
    sunomvStatus(quote.quote.skipped?.length && !sunomvStillsCredits
      ? "这几句还在写分镜，过一会儿再生成。"
      : "报价是上限。确认之后才画静帧，现在还没有开拍。");
  } catch (error) {
    sunomvStatus(error.message || "静帧没有报价。这次没有扣积分。");
  } finally {
    sunomvBusy = false;
  }
}

async function confirmSunomvStills() {
  if (sunomvBusy || !sunomvProjectId || !Number.isFinite(sunomvStillsCredits)) return;
  const shots = Array.isArray(sunomvQuotedShots) ? sunomvQuotedShots : selectedShotIds();
  if (!shots.length) return;
  const token = ++sunomvToken;
  sunomvBusy = true;
  sunomvStatus("正在画静帧。画完先给你看，不会自己开拍。");
  try {
    const started = await sunomvFetch("/api/promo/sunomv/stills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId: sunomvProjectId, shots, maxCredits: sunomvStillsCredits }),
    });
    if (started.creditsCharged === 0) sunomvStatus("已经开始画。这次返回的实扣是 0。");
    promo("sunomv-quote")?.classList.add("hidden");
    clearSunomvQuote();
    await sunomvWatchStills(token);
  } catch (error) {
    if (error.project?.quote) {
      sunomvStillsCredits = Number(error.project.quote.totalCredits);
      const quoteText = promo("sunomv-quote-text");
      if (quoteText) quoteText.textContent = sunomvQuoteLine(error.project.quote, "报价变了。选中的静帧：");
    }
    sunomvStatus(error.message || "静帧没有开始。");
  } finally {
    sunomvBusy = false;
  }
}

async function quoteSunomvShoot(rest) {
  if (sunomvBusy || !sunomvProjectId) return;
  sunomvBusy = true;
  sunomvShootRest = Boolean(rest);
  sunomvStatus("正在给拍视频报价。还没有开拍。");
  try {
    const scenes = rest ? null : selectedSceneIds();
    if (!rest && !scenes.length) {
      sunomvStatus("选中的句子还没有可拍的段落。");
      sunomvBusy = false;
      return;
    }
    const body = { projectId: sunomvProjectId };
    if (!rest) body.scenes = scenes;
    const quote = await sunomvFetch("/api/promo/sunomv/shoot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    sunomvShootCredits = Number(quote.quote?.totalCredits);
    const text = promo("sunomv-shoot-text");
    if (text) text.textContent = sunomvQuoteLine(quote.quote, "拍视频：", quote.creditsCharged);
    const button = promo("sunomv-confirm-shoot");
    if (button) {
      button.classList.remove("hidden");
      button.textContent = Number.isFinite(sunomvShootCredits) && sunomvShootCredits > 0
        ? `确认开拍，最多 ${sunomvShootCredits} 积分`
        : "确认开拍";
    }
    sunomvStatus("报价在下面。确认之后才开拍。");
  } catch (error) {
    sunomvStatus(error.message || "视频没有报价。这次没有开拍。");
  } finally {
    sunomvBusy = false;
  }
}

async function confirmSunomvShoot() {
  if (sunomvBusy || !sunomvProjectId || !Number.isFinite(sunomvShootCredits)) return;
  const scenes = sunomvShootRest ? null : selectedSceneIds();
  if (!sunomvShootRest && !scenes.length) return;
  const token = ++sunomvToken;
  sunomvBusy = true;
  sunomvStatus("正在拍视频。");
  try {
    const body = { projectId: sunomvProjectId, maxCredits: sunomvShootCredits };
    if (scenes) body.scenes = scenes;
    const started = await sunomvFetch("/api/promo/sunomv/shoot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    promo("sunomv-confirm-shoot")?.classList.add("hidden");
    if (started.creditsCharged === 0) sunomvStatus("已经开拍。这次返回的实扣是 0。");
    await sunomvWatchClips(token);
  } catch (error) {
    if (error.project?.quote) {
      sunomvShootCredits = Number(error.project.quote.totalCredits);
      const text = promo("sunomv-shoot-text");
      if (text) text.textContent = sunomvQuoteLine(error.project.quote, "报价变了。拍视频：", null);
    }
    sunomvStatus(error.message || "视频没有开拍。");
  } finally {
    sunomvBusy = false;
  }
}

async function quoteSunomvRestStills() {
  const missing = sunomvShots.filter((shot) => !shot.imageUrl).map((shot) => shot.index);
  if (!missing.length) {
    sunomvStatus("静帧都有了。可以报价开拍。");
    return;
  }
  sunomvPicked = new Set(missing);
  paintSunomvLines();
  await quoteSunomvStills();
}

async function quoteSunomvFinish(kind) {
  if (sunomvBusy || !sunomvProjectId) return;
  const scenes = selectedSceneIds();
  if (kind === "lipsync" && !scenes.length) {
    sunomvStatus("先勾已经拍好的段落。");
    return;
  }
  if (kind === "export" && !sunomvExportable) {
    sunomvStatus("还有画面没齐，SunoMV 还没允许导出。画完静帧再来。");
    return;
  }
  sunomvFinishKind = kind;
  sunomvBusy = true;
  sunomvStatus(kind === "lipsync" ? "正在给对口型报价。" : "正在给成片导出报价。");
  try {
    const path = kind === "lipsync" ? "/api/promo/sunomv/lipsync" : "/api/promo/sunomv/export";
    const body = { projectId: sunomvProjectId };
    if (kind === "lipsync") {
      body.scenes = scenes;
      body.tier = promo("sunomv-lipsync-tier")?.value || "economy";
    }
    const quote = await sunomvFetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const note = [quote.message, quote.nextStep].filter(Boolean).join(" ");
    const already = !quote.quote && /started|render|email|导出/i.test(note);
    const nothing = quote.quote && quote.quote.totalCredits === 0;
    sunomvFinishCredits = Number(quote.quote?.totalCredits);
    const text = promo("sunomv-finish-text");
    const button = promo("sunomv-confirm-finish");
    if (already) {
      sunomvFinishCredits = null;
      if (text) text.textContent = "成片已经开始导出。这一步没有另扣积分，好了会发到 SunoMV 的邮箱。";
      button?.classList.add("hidden");
      sunomvStatus("导出已经开始，不用再确认一次。");
      return;
    }
    if (!quote.quote || nothing) {
      sunomvFinishCredits = null;
      if (text) text.textContent = quote.quote?.skipped?.length
        ? `这次做不了。${quote.quote.skipped.join(" ")}`
        : (note || "这一步现在没有可做的。");
      button?.classList.add("hidden");
      sunomvStatus(kind === "lipsync" ? "这几段现在对不了口型。" : "现在还不能导出。");
      return;
    }
    if (text) text.textContent = sunomvQuoteLine(quote.quote, kind === "lipsync" ? "对口型：" : "导出成片：", quote.creditsCharged);
    if (button) {
      button.classList.remove("hidden");
      button.textContent = `确认，最多 ${sunomvFinishCredits} 积分`;
    }
    sunomvStatus("报价在下面。确认之后才开始。");
  } catch (error) {
    sunomvStatus(error.message || "这一步没有报价。");
  } finally {
    sunomvBusy = false;
  }
}

async function confirmSunomvFinish() {
  if (sunomvBusy || !sunomvProjectId || !sunomvFinishKind || !Number.isFinite(sunomvFinishCredits)) return;
  const kind = sunomvFinishKind;
  const path = kind === "lipsync" ? "/api/promo/sunomv/lipsync" : "/api/promo/sunomv/export";
  const body = { projectId: sunomvProjectId, maxCredits: sunomvFinishCredits };
  if (kind === "lipsync") {
    body.scenes = selectedSceneIds();
    body.tier = promo("sunomv-lipsync-tier")?.value || "economy";
    if (!body.scenes.length) return;
  }
  sunomvBusy = true;
  sunomvStatus(kind === "lipsync" ? "正在对口型。" : "正在导出成片。好了会发到 SunoMV 账号的邮箱。");
  try {
    const started = await sunomvFetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    promo("sunomv-confirm-finish")?.classList.add("hidden");
    sunomvStatus(started.message || (kind === "export" ? "成片在导出。好了会发到邮箱，项目页上也能看。" : "对口型已经开始。"));
    if (kind === "lipsync") await sunomvWatchClips(++sunomvToken);
  } catch (error) {
    sunomvStatus(error.message || "这一步没有开始。");
  } finally {
    sunomvBusy = false;
  }
}

async function uploadSunomvImage(inputId, labelId, assign) {
  const file = promo(inputId)?.files?.[0];
  if (!file || sunomvBusy) return;
  sunomvBusy = true;
  sunomvStatus("正在上传照片。");
  try {
    const body = new FormData();
    body.append("file", file);
    body.append("name", file.name);
    const data = await sunomvFetch("/api/promo/sunomv/upload", { method: "POST", body });
    const label = promo(labelId);
    if (label) label.textContent = file.name;
    if (data.reachable === false) {
      assign("");
      sunomvStatus("照片已收下。本机地址 SunoMV 打不开。");
      return;
    }
    assign(data.url || "");
    sunomvStatus("照片好了。选风格后会一起交出去。");
  } catch (error) {
    sunomvStatus(error.message || "照片没有传上去。");
  } finally {
    sunomvBusy = false;
  }
}

async function joinSunomv() {
  if (sunomvBusy || !sunomvProjectId) return;
  const scenes = selectedSceneIds();
  sunomvBusy = true;
  sunomvStatus("正在把选中的段落接成一条。");
  try {
    const data = await sunomvFetch("/api/promo/sunomv/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId: sunomvProjectId, scenes }),
    });
    const video = promo("sunomv-cut");
    const download = promo("sunomv-download");
    if (video && data.url) {
      video.src = data.url;
      video.classList.remove("hidden");
    }
    if (download && data.url) {
      download.href = `${data.url}?download=1`;
      download.classList.remove("hidden");
    }
    sunomvStatus("接好了，可以在下面播放或下载。");
  } catch (error) {
    sunomvStatus(error.message || "没有接成一条。");
  } finally {
    sunomvBusy = false;
  }
}

function bootPromo() {
  if (promoBooted) return;
  promoBooted = true;
  paintPromoCast();
  paintPromoLengths();
  showPromoPage();
  paintPromoQuote();
  loadPromoRates();
  loadPromoSongs();
  promo("sunomv-aspects")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-sunomv-aspect]");
    if (!button) return;
    sunomvAspect = button.dataset.sunomvAspect || "9:16";
    document.querySelectorAll("#sunomv-aspects [data-sunomv-aspect]").forEach((item) => {
      item.classList.toggle("is-on", item.dataset.sunomvAspect === sunomvAspect);
    });
    promo("sunomv-stills")?.classList.toggle("is-land", sunomvAspect === "16:9");
    promo("sunomv-stills")?.classList.toggle("is-square", sunomvAspect === "1:1");
    if (promo("sunomv-style")?.value && sunomvSourceReady()) prepareSunomv();
  });
  promo("sunomv-source")?.addEventListener("click", (event) => {
    const source = event.target.closest("[data-sunomv-source]");
    if (!source) return;
    showSunomvSource(source.dataset.sunomvSource);
  });
  promo("sunomv-song")?.addEventListener("input", () => {
    promo("sunomv-setup")?.classList.toggle("hidden", !sunomvSourceReady());
    if (currentSunomvSong() !== sunomvPreparedFor) {
      sunomvProjectId = "";
      promo("sunomv-board")?.classList.add("hidden");
      clearSunomvQuote();
    }
  });
  promo("sunomv-style")?.addEventListener("change", () => {
    if (promo("sunomv-style")?.value && sunomvSourceReady()) prepareSunomv();
  });
  promo("sunomv-file")?.addEventListener("change", () => { uploadSunomvFile(); });
  promo("sunomv-start")?.addEventListener("click", () => { generateSunomv(); });
  promo("sunomv-lines")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-shot]");
    if (!button) return;
    const index = Number(button.dataset.shot);
    if (sunomvPicked.has(index)) sunomvPicked.delete(index);
    else sunomvPicked.add(index);
    clearSunomvQuote();
    paintSunomvLines();
    paintSunomvShots(sunomvShots);
    paintSunomvClips();
  });
  promo("sunomv-pick-open")?.addEventListener("click", () => { clearSunomvQuote(); pickSunomv("open"); });
  promo("sunomv-pick-30")?.addEventListener("click", () => { clearSunomvQuote(); pickSunomv("30"); });
  promo("sunomv-pick-all")?.addEventListener("click", () => { clearSunomvQuote(); pickSunomv("all"); });
  promo("sunomv-rest-stills")?.addEventListener("click", () => { quoteSunomvRestStills(); });
  promo("sunomv-rest-shoot")?.addEventListener("click", () => { quoteSunomvShoot(true); });
  promo("sunomv-lipsync")?.addEventListener("click", () => { quoteSunomvFinish("lipsync"); });
  promo("sunomv-export")?.addEventListener("click", () => { quoteSunomvFinish("export"); });
  promo("sunomv-confirm-finish")?.addEventListener("click", () => { confirmSunomvFinish(); });
  promo("sunomv-cast-file")?.addEventListener("change", () => {
    uploadSunomvImage("sunomv-cast-file", "sunomv-cast-label", (url) => { sunomvCastUrl = url; });
  });
  promo("sunomv-place-file")?.addEventListener("change", () => {
    uploadSunomvImage("sunomv-place-file", "sunomv-place-label", (url) => { sunomvPlaceUrl = url; });
  });
  promo("sunomv-join")?.addEventListener("click", () => { joinSunomv(); });
  promo("sunomv-quote-shoot")?.addEventListener("click", () => { quoteSunomvShoot(false); });
  promo("sunomv-confirm-shoot")?.addEventListener("click", () => { confirmSunomvShoot(); });
  promo("promo-cast")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-cast]");
    if (!button) return;
    promoCast = button.dataset.cast === promoCast ? "" : button.dataset.cast;
    const input = promo("promo-photo");
    if (input) input.value = "";
    paintPromoCast();
    const img = promo("promo-photo-preview");
    const label = input?.closest("label");
    if (!promoCast) {
      img?.classList.add("hidden");
      label?.classList.remove("is-filled");
    } else {
      showPersonInFrame();
    }
    paintPromoQuote();
  });
  promo("promo-aspects")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-aspect]");
    if (!button) return;
    promoAspect = button.dataset.aspect || "9:16";
    document.querySelectorAll("#promo-aspects [data-aspect]").forEach((item) => {
      item.classList.toggle("is-on", item.dataset.aspect === promoAspect);
    });
    paintPromoQuote();
  });
  promo("promo-lengths")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-seconds]");
    if (!button) return;
    promoSeconds = Number(button.dataset.seconds);
    paintPromoLengths();
    paintPromoQuote();
  });
  promo("promo-song")?.addEventListener("change", () => {
    const file = promo("promo-audio");
    if (file) file.value = "";
    const name = promo("promo-audio-name");
    if (name) name.textContent = "点这里上传歌曲";
    const id = promoSongId();
    setPromoClipSource(id ? `/api/publish/audio/${encodeURIComponent(id)}` : "");
    paintPromoQuote();
  });
  promo("promo-clip-audio")?.addEventListener("loadedmetadata", () => {
    const audio = promo("promo-clip-audio");
    promoSongSeconds = Number(audio?.duration) || 0;
    if (!promoStartTouched) promoStart = guessChorusStart();
    paintPromoClip();
    paintPromoQuote();
    refineChorus(promoClipToken);
  });
  promo("promo-clip-start")?.addEventListener("input", () => {
    promoStartTouched = true;
    promoStart = Number(promo("promo-clip-start")?.value) || 0;
    paintPromoClip();
    paintPromoQuote();
  });
  promo("promo-clip-hear")?.addEventListener("click", () => {
    const audio = promo("promo-clip-audio");
    if (!audio?.src) return;
    audio.dataset.clip = "1";
    audio.currentTime = promoStart;
    audio.play().catch(() => {});
  });
  promo("promo-clip-audio")?.addEventListener("timeupdate", () => {
    const audio = promo("promo-clip-audio");
    if (!audio || audio.dataset.clip !== "1") return;
    if (audio.currentTime >= promoStart + promoPlan().seconds) {
      audio.pause();
      audio.dataset.clip = "";
    }
  });
  promo("promo-photo")?.addEventListener("change", () => {
    const file = promo("promo-photo")?.files?.[0];
    const img = promo("promo-photo-preview");
    const label = promo("promo-photo")?.closest("label");
    if (!img) return;
    if (!file) {
      img.removeAttribute("src");
      img.classList.add("hidden");
      label?.classList.remove("is-filled");
    } else {
      img.src = URL.createObjectURL(file);
      img.classList.remove("hidden");
      label?.classList.add("is-filled");
    }
    paintPromoQuote();
  });
  promo("promo-audio")?.addEventListener("change", () => {
    const file = promo("promo-audio")?.files?.[0];
    const name = promo("promo-audio-name");
    if (name) name.textContent = file ? file.name : "点这里上传歌曲";
    if (file) {
      promoCast = "";
      paintPromoCast();
      const song = promo("promo-song");
      if (song) song.value = "";
      setPromoClipSource(URL.createObjectURL(file));
    } else if (!promoSongId()) {
      setPromoClipSource("");
    }
    paintPromoQuote();
  });
  promo("promo-make")?.addEventListener("click", () => {
    startPromoPhoto();
  });
  promo("promo-library")?.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-promo-delete]");
    if (!button) return;
    const response = await fetch(`/api/promo/photo/${button.dataset.promoDelete}`, { method: "DELETE" });
    const data = await response.json().catch(() => ({}));
    const status = promo("promo-status");
    if (!response.ok) {
      if (status) status.textContent = data.error || "没有删掉";
      return;
    }
    if (status) status.textContent = "已删除。";
    loadPromoLibrary();
  });
  document.querySelectorAll(".promo-stage").forEach((stage) => {
    const video = stage.querySelector("video");
    const button = stage.querySelector(".promo-play");
    if (!video || !button) return;
    const show = () => button.classList.remove("is-off");
    button.addEventListener("click", () => {
      document.querySelectorAll(".promo-stage video").forEach((other) => {
        if (other !== video) other.pause();
      });
      video.controls = true;
      video.play().catch(show);
    });
    video.addEventListener("play", () => button.classList.add("is-off"));
    video.addEventListener("pause", show);
    video.addEventListener("ended", show);
  });
}

window.bootPromo = bootPromo;
