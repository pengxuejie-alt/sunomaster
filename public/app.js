const $ = (id) => document.getElementById(id);
const CLASHES = {
  更原声: ["更电子"],
  更电子: ["更原声"],
  速度更快: ["速度更慢"],
  速度更慢: ["速度更快"],
  纯器乐: ["人声更靠前"],
  人声更靠前: ["纯器乐"],
};
const SAMPLE = {
  title: "晚风信箱",
  style: "Mandarin vocals, sung in Mandarin, gentle male, nostalgic Chinese pop ballad, heartfelt storytelling, fingerpicking acoustic guitar, felt piano, cinematic emotional strings, warm fretless bass, mellow brushed drums, breathy, reflective, 76 bpm",
  exclude: "EDM drops, trap hi-hats, heavy autotune, distorted guitars, choir stacks",
  simple: "Mandarin pop ballad, close male vocal, acoustic guitar and piano, soft strings, 76 BPM, warm and nearby.",
  lyrics: "[Intro]\n[Warm acoustic piano melody, subtle acoustic guitar]\n\n[Verse 1]\n信箱里还留着去年的风\n我把它折好 没有寄出\n\n[Chorus]\n[Soft drums and fretless bass, strings lift]\n晚风替我送一封信\n不写名字 只写星辰\n\n[Outro]\n[End]",
  notes: "这是格式示例。Style 贴风格框，Lyrics 里单独成行的方括号是段落和伴奏，方括号外面才是要唱的词。",
};

const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";
const DEFAULT_BAILIAN_MODEL = "qwen-plus";
/** 完整列表由 /api/engine 下发；这里只作首屏回退。 */
const ENGINE_MODELS = {
  gemini: [
    { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", hint: "性价比", group: "Gemini 4" },
    { id: "gemini-4-neon", label: "Gemini 4 Neon", hint: "更强更快", group: "Gemini 4" },
    { id: "gemini-4-carbon", label: "Gemini 4 Carbon", hint: "最强推理", group: "Gemini 4" },
  ],
  bailian: [
    { id: "qwen-plus", label: "通义千问 Plus", hint: "均衡", group: "通义千问" },
    { id: "qwen-max", label: "通义千问 Max", hint: "旗舰", group: "通义千问" },
    { id: "qwen-flash", label: "通义千问 Flash", hint: "更快更省", group: "通义千问" },
    { id: "kimi-k3", label: "Kimi K3", hint: "旗舰", group: "Kimi" },
    { id: "deepseek-v4-pro", label: "DeepSeek V4 Pro", hint: "旗舰", group: "DeepSeek" },
    { id: "glm-5.4", label: "GLM 5.4", hint: "最新", group: "智谱 GLM" },
  ],
};
const MODEL_SELECT_IDS = ["maestro-model", "composer-model", "lyric-model", "settings-model"];

const settings = loadSettings();
const PLAN_NAMES = { basic: "基础版", pro: "专业版", max: "Max" };
const userState = { credits: 0 };
let accountUser = null;
let accountMode = "login";
let accountResolved = false;
let billingSnapshot = { subscriptionStatus: "none", plan: "", billingInterval: "" };
let priceCatalog = null;
let currentWorkspace = "hot";
const WORKSPACE_KEY = "sunomaster-workspace";
const TAG_MEMORY_KEY = "sunomaster-composer-tags";
const LEFT_WORKSPACES = new Set(["all", "hot", "composer", "lyric", "publish"]);
const selectedTags = new Set();
let styleSource = "tags";
const lyricPair = { source: "", next: "", sourceEdited: false, note: "", state: "" };
let composerLyricKey = "";
let lyricLookupSeq = 0;
let lyricLookupTimer = 0;
let lyricDeskTimer = 0;
let lyricDeskSeq = 0;
const lyricCache = new Map();
let lyricView = "next";
const PROMPT_LIMITS = [
  ["style-text-content", "style-count", 1000],
  ["exclude-text-content", "exclude-count", 1000],
  ["simple-mode-content", "simple-count", 200],
];
let composerMode = "hybrid";
let audioPayload = null;
let audioReading = false;
let referenceAudioUrl = "";
let referenceAudio = null;
let curation = { songs: [], charts: [], platforms: [] };
const HOT_COPY = {
  new: "近七日才出现在歌曲榜上的歌。已经在热歌榜或 TOP500 上的不列入。优先看多平台同时新上，以及近七日第一次出现的。",
  rising: "同一平台内，近七日名次升幅最大的歌。升幅大、覆盖榜多、现在名次更靠前的排前面。",
  potential: "已经有扩散、但还没进入热歌前 10。按新歌未破、指数先涨、歌单渗透、抖音领先、多平台露头计分，命中越多越靠前。",
  heat: "先按平台看新上和上升，再看各张榜的更新时间。",
};
let filter = { platform: "all", chart: "all" };
const songMap = new Map();
let lyricState = { skills: [], chartLyricists: [], written: {}, expandedLyricists: new Set(), lyricistQuery: "", controls: null, tongues: [], tongue: "cmn", tightness: "wide", register: "written", skillId: "", golden: "", history: [], versions: [], revisionCursor: 0, lyricMode: "edit", committed: "", editTimer: 0, brought: false, draft: false, busyAction: "" };
let audioCtx = null;
let currentSynthInterval = null;
let busy = false;

const AUTH_ERRORS = {
  google_unconfigured: "Google 登录还没配好。需要 Google Cloud 里的客户端 ID 和密钥。",
  wechat_unconfigured: "微信登录还没配好。需要微信开放平台网站应用的 AppID 和 AppSecret。",
  denied: "你取消了这次登录",
  state: "登录状态过期了，请再点一次",
  failed: "第三方登录没有完成，请稍后再试",
};

const SUNO_ERRORS = {
  login: "请先登录本站账号，再绑定 Suno",
  denied: "你取消了 Suno 登录",
  state: "Suno 登录状态过期了，请再点一次绑定",
  failed: "Suno 绑定没有完成，请稍后再试",
  redirect: "当前网站地址不能用来绑定 Suno。线上需要 https 的 PUBLIC_URL",
  rate: "绑定试得太频繁，请稍后再来",
};

function bind() {
  document.querySelectorAll(".nav-btn, .m-nav-btn[data-workspace]").forEach((btn) => btn.addEventListener("click", () => switchWorkspace(btn.dataset.workspace)));
  document.querySelectorAll("[data-login-guide]").forEach((button) => {
    button.addEventListener("click", () => requireAccount("请先登录后再使用。注册就有 50 积分，登录后积分和会员跟着账号走。"));
  });
  $("maestro-form").addEventListener("submit", (event) => {
    event.preventDefault();
    submitMaestroComposer();
  });
  $("maestro-input").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submitMaestroComposer();
    }
  });
  $("maestro-input").addEventListener("input", resizeMaestroInput);
  $("maestro-mic")?.addEventListener("click", toggleMaestroMic);
  $("maestro-hum-role")?.addEventListener("click", toggleHumRole);
  $("maestro-song")?.addEventListener("change", onMaestroSong);
  $("maestro-hum-clear")?.addEventListener("click", clearMaestroHum);
  $("maestro-song-clear")?.addEventListener("click", clearMaestroSong);
  $("maestro-demo")?.addEventListener("click", sendMaestroDemo);
  $("maestro-new").addEventListener("click", newMaestroChat);
  $("maestro-history-toggle").addEventListener("click", () => $("maestro-history").classList.toggle("is-open"));
  $("maestro-backdrop").addEventListener("click", () => $("maestro-history").classList.remove("is-open"));
  $("maestro-history-list").addEventListener("click", onMaestroHistory);
  $("maestro-thread").addEventListener("click", onMaestroThread);
  $("maestro-prompts").addEventListener("click", (event) => {
    const button = event.target.closest("[data-maestro-prompt]");
    if (!button || maestroBusy) return;
    $("maestro-input").value = button.dataset.maestroPrompt;
    resizeMaestroInput();
    submitMaestroComposer();
  });
  document.querySelectorAll(".lyric-mtab").forEach((btn) => btn.addEventListener("click", () => switchLyricTab(btn.dataset.lyricTab)));
  $("mobile-account").addEventListener("click", () => switchWorkspace("account"));
  $("open-account").addEventListener("click", () => switchWorkspace("account"));
  $("account-form").addEventListener("submit", submitAccount);
  $("account-switch-mode").addEventListener("click", () => setAccountMode(accountMode === "login" ? "register" : "login"));
  $("account-logout").addEventListener("click", logoutAccount);
  $("suno-bind").addEventListener("click", startSunoBind);
  $("suno-check").addEventListener("click", () => loadSunoBinding(true));
  $("suno-unbind").addEventListener("click", unbindSuno);
  $("account-open-settings").addEventListener("click", openSettings);
  window.addEventListener("popstate", () => {
    const onAccount = location.pathname === "/account" || location.pathname === "/login" || location.pathname === "/pricing";
    switchWorkspace(onAccount ? "account" : (history.state?.workspace || savedWorkspace() || "hot"), { silent: true });
  });
  $("charge-btn").addEventListener("click", () => startCheckout("credits"));
  document.querySelectorAll("[data-vip-interval]").forEach((button) => {
    button.addEventListener("click", () => setVipInterval(button.dataset.vipInterval));
  });
  document.querySelectorAll("[data-vip-plan]").forEach((button) => {
    button.addEventListener("click", () => startCheckout("subscription", {
      plan: button.dataset.vipPlan,
      interval: vipInterval,
      button,
    }));
  });
  $("manage-billing")?.addEventListener("click", openBillingPortal);
  $("open-settings").addEventListener("click", openSettings);
  $("close-settings").addEventListener("click", () => $("settings-modal").classList.add("hidden"));
  $("provider-gemini").addEventListener("click", () => setProvider("gemini"));
  $("provider-bailian").addEventListener("click", () => setProvider("bailian"));
  $("save-engine").addEventListener("click", saveSettings);
  $("test-engine").addEventListener("click", testEngine);
  $("bailian-file").addEventListener("change", onKeyFile);
  MODEL_SELECT_IDS.forEach((id) => {
    $(id)?.addEventListener("change", (event) => {
      applyModelChoice(event.target.value, { persist: id !== "settings-model" });
    });
  });
  fillModelSelects();
  $("song-search").addEventListener("input", renderDispatch);
  $("btn-toggle-search").addEventListener("click", () => setSearchOpen(!searchOpen));
  $("btn-view-list").addEventListener("click", () => setHotView("list"));
  $("btn-view-grid").addEventListener("click", () => setHotView("grid"));
  document.querySelectorAll(".mode-btn").forEach((btn) => btn.addEventListener("click", () => switchComposerMode(btn.dataset.mode)));
  document.querySelectorAll("[data-tag]").forEach((btn) => btn.addEventListener("click", () => toggleTag(btn)));
  document.querySelectorAll("[data-direction]").forEach((btn) => btn.addEventListener("click", () => toggleDirection(btn)));
  restoreComposerTags();
  document.querySelectorAll("[data-tag].active").forEach((btn) => selectedTags.add(tagText(btn)));
  $("audio-file").addEventListener("change", onAudio);
  $("compose-btn").addEventListener("click", generatePackage);
  $("analyze-song").addEventListener("click", analyzeReferenceSong);
  $("analyze-song-side").addEventListener("click", analyzeReferenceSong);
  $("ref-song").addEventListener("input", () => {
    refreshAnalyzeHint();
    scheduleSourceLyrics();
  });
  $("ref-artist").addEventListener("input", scheduleSourceLyrics);
  $("lyric-title-input").addEventListener("input", scheduleLyricDeskLyrics);
  $("lyric-artist-input").addEventListener("input", scheduleLyricDeskLyrics);
  $("show-sample").addEventListener("click", () => showPackage(SAMPLE));
  $("handoff-lyric").addEventListener("click", handoffToLyric);
  $("lyric-rollback").addEventListener("click", rollbackLyric);
  $("lyric-main-editor").addEventListener("input", onLyricInput);
  $("open-suno-composer").addEventListener("click", () => openSuno($("style-text-content").value, newLyricText()));
  $("open-suno-lyric").addEventListener("click", () => openSuno($("style-text-content").value, $("lyric-main-editor").value));
  $("close-suno").addEventListener("click", () => $("suno-modal").classList.add("hidden"));
  document.querySelectorAll("[data-copy]").forEach((btn) => btn.addEventListener("click", () => copyField(btn.dataset.copy)));
  $("simple-mode-content").addEventListener("input", updatePromptCounts);
  $("style-text-content").addEventListener("input", updatePromptCounts);
  $("exclude-text-content").addEventListener("input", updatePromptCounts);
  $("composer-lyrics-rich").addEventListener("input", () => {
    lyricPair.next = $("composer-lyrics-rich").value;
    updateLyricCount();
  });
  $("composer-source-view").addEventListener("input", () => {
    lyricPair.source = $("composer-source-view").value;
    lyricPair.sourceEdited = true;
  });
  $("rewrite-lyric").addEventListener("click", rewriteNextLyric);
  document.querySelectorAll("[data-meta]").forEach((btn) => btn.addEventListener("click", () => appendMetatag(btn.dataset.meta)));
  $("lyric-tongue").addEventListener("change", () => applyTongue($("lyric-tongue").value));
  $("lyric-tightness").addEventListener("change", () => {
    lyricState.tightness = $("lyric-tightness").value === "strict" ? "strict" : "wide";
    paintCraft(false);
  });
  $("lyric-register").addEventListener("change", () => {
    lyricState.register = $("lyric-register").value === "spoken" ? "spoken" : "written";
    paintCraft(false);
  });
  $("format-lyric").addEventListener("click", formatLyric);
  $("lyric-golden").addEventListener("input", () => {
    lyricState.golden = $("lyric-golden").value.trim();
    syncGoldenDraft(lyricState.golden, false);
  });
  $("lyric-golden-roll").addEventListener("click", rollGolden);
  $("lyric-expand-section").addEventListener("click", expandSection);
  $("lyric-expand-song").addEventListener("click", expandSong);
  paintSpark();
  $("lyric-mode-edit").addEventListener("click", () => setLyricMode("edit"));
  $("lyric-mode-diff").addEventListener("click", () => setLyricMode("diff"));
  $("lyric-revision-older").addEventListener("click", () => stepRevision(-1));
  $("lyric-revision-newer").addEventListener("click", () => stepRevision(1));
  $("lyric-revision-restore").addEventListener("click", restoreViewedLyric);
  $("ai-send").addEventListener("click", sendLyricChat);
  $("ai-command-input").addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    if (event.ctrlKey) {
      event.preventDefault();
      sendLyricChat();
    }
  });
  $("stop-audition").addEventListener("click", stopAllAuditions);
  document.body.addEventListener("click", (event) => {
    const audition = event.target.closest("[data-audition], [data-play-file]");
    if (audition) {
      event.preventDefault();
      if (audition.dataset.playFile === "reference") playReferenceAudition(audition);
      else toggleAudioAudition(audition, audition.dataset.audition, audition.dataset.style || "chill");
      return;
    }
    const fill = event.target.closest("[data-fill]");
    if (fill) sendHotToComposer(fill.dataset.fill);
    const lyricSong = event.target.closest("[data-lyric-song]");
    if (lyricSong) sendHotToLyricDesk(lyricSong.dataset.lyricSong);
    const fav = event.target.closest("[data-fav]");
    if (fav) toggleFavorite(fav.dataset.fav);
    const jump = event.target.closest("[data-jump-song]");
    if (jump) jumpToSong(jump.dataset.jumpSong);
    const opener = event.target.closest("[data-open-chart]");
    if (opener) openChartBoard(opener.dataset.openChart, opener.dataset.chartCode, opener.dataset.chartName);
    const closer = event.target.closest("[data-close-chart]");
    if (closer) closeChart();
    const more = event.target.closest("[data-chart-more]");
    if (more) {
      chartExpanded = true;
      renderDispatch();
    }
    const restyle = event.target.closest("[data-restyle]");
    if (restyle) restyleWithSkill(restyle.dataset.restyle);
    const moreSongs = event.target.closest("[data-lyricist-more]");
    if (moreSongs) {
      const name = moreSongs.dataset.lyricistMore;
      if (lyricState.expandedLyricists.has(name)) lyricState.expandedLyricists.delete(name);
      else lyricState.expandedLyricists.add(name);
      renderLyricists(false);
    }
    const pick = event.target.closest("[data-pick-skill]");
    if (pick && !event.target.closest("[data-restyle]") && !event.target.closest("[data-lyricist-more]") && !event.target.closest("[data-audition]")) {
      selectSkill(pick.dataset.pickSkill, false);
    }
  });
  $("lyricist-search")?.addEventListener("input", () => {
    lyricState.lyricistQuery = $("lyricist-search").value;
    renderLyricists(true);
  });
  syncStyleFromTags();
  reflectEngine();
  updateCreditsUI();
  armAudition(document);
}

function newVisitorId() {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch { /* http 页面上没有 randomUUID */ }
  const hex = () => Math.floor(Math.random() * 16).toString(16);
  const part = (n) => Array.from({ length: n }, hex).join("");
  return `${part(8)}-${part(4)}-4${part(3)}-a${part(3)}-${part(12)}`;
}

function getCustomerRef() {
  const key = "sm-visitor";
  let id = "";
  try { id = localStorage.getItem(key) || ""; } catch { id = ""; }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    id = newVisitorId();
    try { localStorage.setItem(key, id); } catch { /* 记不住就只用于当前页面 */ }
  }
  return id;
}

function paintVisitCount(data) {
  const text = (value) => Number(value).toLocaleString("zh-CN");
  const people = $("visit-people");
  const uses = $("visit-uses");
  const songs = $("visit-songs");
  const peopleCount = data?.people ?? data?.count;
  if (people && Number.isFinite(Number(peopleCount))) people.textContent = text(peopleCount);
  if (uses && Number.isFinite(Number(data?.uses))) uses.textContent = text(data.uses);
  if (songs && Number.isFinite(Number(data?.songs))) songs.textContent = text(data.songs);
}

async function loadVisitCount() {
  if (!$("visit-people") && !$("visit-uses") && !$("visit-songs")) return;
  const id = getCustomerRef();
  try {
    const data = await fetch("/api/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).then((r) => r.json());
    paintVisitCount(data);
  } catch { /* 接口没起来时保持横线 */ }
}

async function boot() {
  loadVisitCount();
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) renderAccount();
  });
  window.addEventListener("storage", (event) => {
    if (event.key !== "sm-checkout-event") return;
    sessionStorage.setItem("sm-checkout-pending", "1");
    location.reload();
  });
  const params = new URLSearchParams(location.search);
  const checkoutResult = params.get("checkout");
  const authError = params.get("auth_error");
  if (sessionStorage.getItem("sm-checkout-pending")) {
    sessionStorage.removeItem("sm-checkout-pending");
    toast("付款已完成，正在确认到账");
    [1500, 3500, 7000].forEach((delay) => setTimeout(syncBillingStatus, delay));
  } else if (checkoutResult === "success") {
    localStorage.setItem("sm-checkout-event", String(Date.now()));
    toast("付款已完成，正在确认到账");
    [1500, 3500, 7000].forEach((delay) => setTimeout(syncBillingStatus, delay));
  } else if (checkoutResult === "cancelled") {
    toast("已取消付款");
  }
  if (params.get("auth") === "ok") toast("已登录");
  renderAccount();
  if (checkoutResult || authError || params.get("auth") || location.pathname === "/account" || location.pathname === "/login" || location.pathname === "/pricing") {
    if (checkoutResult || authError || params.get("auth")) history.replaceState({ workspace: "account" }, "", "/account");
    switchWorkspace("account", { silent: true });
  } else {
    const saved = LEFT_WORKSPACES.has(history.state?.workspace) ? history.state.workspace : savedWorkspace();
    if (saved && saved !== "hot") switchWorkspace(saved, { silent: true });
  }
  if (authError) setAccountError(AUTH_ERRORS[authError] || AUTH_ERRORS.failed);
  const sunoError = params.get("suno_error");
  const sunoConnected = params.get("suno") === "connected";
  if (sunoError || sunoConnected) {
    history.replaceState({ workspace: "account" }, "", "/account");
    switchWorkspace("account", { silent: true });
    if (sunoConnected) toast("已绑定 Suno");
    if (sunoError) toast(SUNO_ERRORS[sunoError] || SUNO_ERRORS.failed);
  }
  loadCharts();
  const healthPromise = fetch("/api/health").then((r) => r.json()).catch(() => null);
  const enginePromise = refreshEngineCatalog();
  loadCatalog();
  await loadAccount();
  await enginePromise;
  const health = await healthPromise;
  if (health && !health.gemini) toast("服务器没有读到 Gemini 密钥");
  loadLyric();
  if (health && !health.lyric) {
    const timer = setInterval(async () => {
      const next = await fetch("/api/health").then((r) => r.json()).catch(() => null);
      if (next?.lyric) {
        clearInterval(timer);
        loadLyric();
      }
    }, 2000);
  }
}

let hotPlatform = "all";
let hotView = "list";
let searchOpen = false;
let focusSongId = "";
let openChart = null;
let chartBoard = null;
let chartToken = 0;
let chartExpanded = false;
const favKey = "sunomaster-favs";
function loadFavs() {
  try { return new Set(JSON.parse(localStorage.getItem(favKey) || "[]")); } catch { return new Set(); }
}
let favorites = loadFavs();
const HOT_CACHE_KEY = "sunomaster-hot-v1";
let hotRendered = "";

function potentialBare(data) {
  const picks = data?.potential || [];
  return picks.length > 0 && !picks.some((song) => song.sourceUrl);
}

function readHotCache() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(HOT_CACHE_KEY) || "null");
    if (saved && saved.ok && saved.insight && !potentialBare(saved)) return saved;
  } catch { /* 隐私模式或旧数据 */ }
  return null;
}

function writeHotCache(data) {
  try {
    const copy = { ...data };
    delete copy.refreshing;
    sessionStorage.setItem(HOT_CACHE_KEY, JSON.stringify(copy));
  } catch { /* 配额不够就下次再存 */ }
}

function hotStamp(data) {
  const pack = (list) => (list || []).map((song) => `${song.id}:${song.coverUrl ? 1 : 0}:${song.sourceUrl ? 1 : 0}`).join(",");
  const groups = (data.groups || []).map((group) => `${group.platform}:${(group.charts || []).length}`).join(",");
  return [data.updatedAt || "", data.insight?.headline || "", pack(data.newSongs), pack(data.risingSongs), pack(data.potential), groups].join("|");
}

function showHot(data) {
  const stamp = hotStamp(data);
  const same = stamp === hotRendered;
  curation = data;
  if (!same) {
    songMap.clear();
    for (const song of [...(data.newSongs || []), ...(data.risingSongs || []), ...(data.potential || [])]) {
      songMap.set(song.id, song);
    }
    hotRendered = stamp;
    renderDispatch();
  }
  const when = (data.updatedAt || "").replace("T", " ").slice(0, 16);
  $("hot-lead").textContent = when
    ? `榜单更新到 ${when}。约每 30 分钟刷新一次。官方试听打开原平台。`
    : "近七日榜单。约每 30 分钟刷新一次。";
}

function readEmbeddedHot() {
  const data = window.__hotSnapshot;
  if (data && data.ok && data.insight && !potentialBare(data)) return data;
  return null;
}

async function loadCharts() {
  const embedded = readEmbeddedHot();
  if (embedded) {
    showHot(embedded);
    writeHotCache(embedded);
    return;
  }
  if (!curation.insight) {
    const cached = readHotCache();
    if (cached) showHot(cached);
  }
  try {
    const response = await fetch("/hot.json");
    const data = await response.json();
    if (!response.ok || !data?.ok) throw new Error(data?.error || "榜单读取失败");
    showHot(data);
    writeHotCache(data);
  } catch (error) {
    if (!curation.insight) $("hot-lead").textContent = error.message || "榜单读取失败";
  }
}

function songOnPlatform(song, platform) {
  if (platform === "all") return true;
  if (song.platform === platform) return true;
  return (song.platforms || []).some((item) => {
    if (item === platform) return true;
    if (item && item.platform === platform) return true;
    return Array.isArray(item && item.platforms) && item.platforms.includes(platform);
  });
}

function setSearchOpen(open) {
  searchOpen = open;
  $("song-search-row").classList.toggle("hidden", !open);
  const button = $("btn-toggle-search");
  button.setAttribute("aria-expanded", open ? "true" : "false");
  button.className = open
    ? "shrink-0 rounded-xl bg-slate-900 px-3 py-2 text-sm font-bold text-white"
    : "shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-600";
  if (open) $("song-search").focus();
  if (!open && $("song-search").value) {
    $("song-search").value = "";
    renderDispatch();
  }
}

function plainName(value) {
  return String(value || "").replace(/\s/g, "").toLowerCase();
}

function songsNamed(name) {
  const key = plainName(name);
  return [...songMap.values()].filter((song) => plainName(song.songName) === key);
}

function linkMentions(text) {
  return String(text || "").split(/(《[^》]+》)/g).map((part) => {
    const match = part.match(/^《([^》]+)》$/);
    if (!match) return esc(part);
    const hits = songsNamed(match[1]);
    const song = (/升/.test(text) ? hits.find((item) => item.maxDelta != null) : null) || hits[0];
    if (!song) return esc(part);
    return `<button type="button" data-jump-song="${esc(song.id)}" class="font-semibold text-orange-700 underline decoration-orange-200 underline-offset-4 hover:decoration-orange-500">《${esc(song.songName)}》</button>`;
  }).join("");
}

function jumpToSong(id) {
  if (!songMap.has(id)) return;
  closeChart(false);
  hotPlatform = "all";
  focusSongId = id;
  if ($("song-search").value) $("song-search").value = "";
  renderDispatch();
  const node = document.querySelector(`[data-song-card="${CSS.escape(id)}"]`);
  if (node) node.scrollIntoView({ behavior: "smooth", block: "center" });
}

function isPlaylistChart(chart) {
  const code = String(chart.chartCode || "").toLowerCase();
  const name = String(chart.chartName || "");
  return code === "haikuiplaylist" || code === "hotsearch" || code === "myplaylist" || code === "热门搜索" || name.includes("海葵") || name.includes("热门搜索");
}

function closeChart(redraw = true) {
  chartToken += 1;
  openChart = null;
  chartBoard = null;
  chartExpanded = false;
  if (redraw) renderDispatch();
}

async function openChartBoard(platform, code, name) {
  const token = ++chartToken;
  openChart = { platform, code, name: name || code };
  chartBoard = null;
  chartExpanded = false;
  focusSongId = "";
  renderDispatch();
  if (!(platform === "douyin" && code === "music")) {
    $("chart-board")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  try {
    const data = await fetch(`/api/chart?platform=${encodeURIComponent(platform)}&code=${encodeURIComponent(code)}`).then(async (r) => {
      const body = await r.json();
      if (!r.ok) throw new Error(body.error || "读不到这张榜");
      return body;
    });
    if (token !== chartToken) return;
    chartBoard = data;
    for (const song of data.songs || []) songMap.set(song.id, song);
    if (platform === "douyin" && code === "music") {
      const pages = new Map((data.songs || []).filter((song) => song.sourceUrl).map((song) => [song.songName, song.sourceUrl]));
      const covers = new Map((data.songs || []).filter((song) => song.coverUrl).map((song) => [song.songName, song.coverUrl]));
      for (const song of songMap.values()) {
        if (!song.sourceUrl && pages.has(song.songName)) song.sourceUrl = pages.get(song.songName);
        if (!song.coverUrl && covers.has(song.songName)) song.coverUrl = covers.get(song.songName);
      }
    }
    renderDispatch();
  } catch (error) {
    if (token !== chartToken) return;
    chartBoard = { error: error.message || "读不到这张榜" };
    renderDispatch();
  }
}

function setHotView(view) {
  hotView = view;
  $("module-hot").classList.toggle("view-grid", view === "grid");
  $("btn-view-list").className = `px-3 py-1.5 rounded-lg text-sm font-bold ${view === "list" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`;
  $("btn-view-grid").className = `px-3 py-1.5 rounded-lg text-sm font-bold ${view === "grid" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`;
}

function renderDispatch() {
  const tabs = [
    { id: "all", label: "全部热点" },
    { id: "qq", label: "QQ音乐" },
    { id: "netease", label: "网易云" },
    { id: "kugou", label: "酷狗" },
    { id: "douyin", label: "抖音" },
    { id: "qishui", label: "汽水" },
    { id: "fanqie", label: "番茄" },
  ];
  $("hot-platform-tabs").innerHTML = tabs.map((tab) => `<button type="button" data-hot-platform="${tab.id}" class="px-3.5 py-1.5 rounded-lg whitespace-nowrap ${hotPlatform === tab.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}">${tab.label}</button>`).join("");
  $("hot-platform-tabs").querySelectorAll("[data-hot-platform]").forEach((btn) => {
    btn.addEventListener("click", () => {
      hotPlatform = btn.dataset.hotPlatform;
      if (openChart && openChart.platform !== hotPlatform) closeChart(false);
      if (hotPlatform === "douyin" && (!openChart || openChart.platform !== "douyin")) {
        openChartBoard("douyin", "music", "音乐榜");
        return;
      }
      renderDispatch();
    });
  });
  const q = $("song-search").value.trim().toLowerCase();
  const match = (song) => songOnPlatform(song, hotPlatform) && (!q || `${song.songName} ${song.singerName}`.toLowerCase().includes(q));
  const songEntries = (list) => (list || []).filter((song) => !isChallengeListing(song));
  const freshAll = songEntries(curation.newSongs);
  const risingAll = songEntries(curation.risingSongs);
  const fresh = freshAll.filter(match);
  const rising = risingAll.filter(match);
  const picksAll = (curation.potential || []).filter((song) => !isThemeSong(song) && !isChallengeListing(song));
  if (hotPlatform === "douyin") {
    for (const song of chartBoard?.songs || []) if (song?.id) songMap.set(song.id, song);
  }
  $("insight-panel").innerHTML = insightBox(hotPlatform === "all"
    ? allInsight()
    : platformConclusion(
      hotPlatform,
      freshAll.filter((song) => songOnPlatform(song, hotPlatform)),
      risingAll.filter((song) => songOnPlatform(song, hotPlatform)),
      picksAll.filter((song) => songOnPlatform(song, hotPlatform)),
    ));
  const douyinMusic = hotPlatform === "douyin" && (!openChart || openChart.code === "music");
  $("block-lists").className = douyinMusic ? "grid grid-cols-1 gap-8" : "grid grid-cols-1 xl:grid-cols-2 gap-8";
  const platformLabel = HOT_PLATFORM_LABEL[hotPlatform] || "";
  const newCopy = hotPlatform === "all" ? (curation.copy?.new || HOT_COPY.new) : `近七日才出现在${platformLabel}歌曲榜上的歌。已经在热歌榜上的不列入。`;
  const risingCopy = hotPlatform === "all" ? (curation.copy?.rising || HOT_COPY.rising) : `${platformLabel}近七日名次变化最大的歌。`;
  const potentialCopy = hotPlatform === "all"
    ? (curation.copy?.potential || HOT_COPY.potential)
    : hotPlatform === "douyin"
      ? "还没进热歌前十的歌。挑战话题不进这一池。"
      : `还没进${platformLabel}热歌前十的歌。`;
  $("block-lists").innerHTML = douyinMusic
    ? douyinMusicBlock(chartBoard)
    : `
    ${listBlock("新上榜", newCopy, fresh, freshAll.length, (song) => newCard(song))}
    ${listBlock("上升最快", risingCopy, rising, risingAll.length, (song) => risingCard(song))}`;
  const picks = picksAll.filter(match);
  $("block-potential").innerHTML = `
    <div class="mb-4">
      <h3 class="text-xl font-black text-slate-900 sm:text-2xl">潜力池</h3>
      <p class="mt-2 max-w-3xl text-sm leading-6 text-slate-500">${esc(potentialCopy)}</p>
    </div>
    <div class="grid gap-3">${picks.map((song) => potentialCard(song)).join("") || `<p class="text-base text-slate-500">${hotPlatform === "douyin" ? "抖音音乐榜在上面。挑战话题不进潜力池。" : "这一池按五条信号计分，曲库结果随后补上。"}</p>`}</div>`;
  const pulses = (curation.pulses || []).length ? curation.pulses : [
    { label: "QQ音乐", chartCount: "—", newCount: "—", risingCount: "—" },
    { label: "网易云", chartCount: "—", newCount: "—", risingCount: "—" },
    { label: "酷狗", chartCount: "—", newCount: "—", risingCount: "—" },
    { label: "抖音", chartCount: "—", newCount: "—", risingCount: "—" },
    { label: "汽水", chartCount: "—", newCount: "—", risingCount: "—" },
    { label: "番茄", chartCount: "—", newCount: "—", risingCount: "—" },
  ];
  const groups = (curation.groups || []).map((group) => ({
    ...group,
    charts: group.platform === "douyin"
      ? DOUYIN_HOT_CHARTS
      : (group.charts || []).filter((chart) => !isPlaylistChart(chart)),
  }));
  const shownPulses = hotPlatform === "all" ? pulses : pulses.filter((pulse) => pulse.platform === hotPlatform || pulse.label === HOT_PLATFORM_LABEL[hotPlatform]);
  const shownGroups = hotPlatform === "all" ? groups : groups.filter((group) => group.platform === hotPlatform);
  const heatTitle = hotPlatform === "all" ? "平台热度" : `${HOT_PLATFORM_LABEL[hotPlatform] || ""}的榜`;
  const heatCopy = hotPlatform === "all" ? (curation.copy?.heat || HOT_COPY.heat) : "点进某张榜，看这个平台当期的歌。";
  $("block-heat").innerHTML = `
    <div class="mb-4">
      <h3 class="text-xl font-black text-slate-900 sm:text-2xl">${esc(heatTitle)}</h3>
      <p class="mt-2 max-w-3xl text-sm leading-6 text-slate-500">${esc(heatCopy)}</p>
    </div>
    <div class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
      ${shownPulses.map((pulse) => `<div class="studio-box px-3 py-3 sm:px-5 sm:py-4"><div class="text-sm text-slate-500">${esc(pulse.label)}</div><div class="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">${pulse.chartCount} 榜</div><div class="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate-600"><span>新上 ${pulse.newCount}</span><span>上升 ${pulse.risingCount}</span></div></div>`).join("")}
    </div>
    <div class="grid gap-5">${shownGroups.map((group) => `<div><div class="mb-2 text-lg font-bold text-slate-900">${esc(group.label)}</div><div class="flex flex-wrap gap-2">${(group.charts || []).map((chart) => {
      const on = openChart && openChart.platform === group.platform && openChart.code === chart.chartCode;
      return `<button type="button" data-open-chart="${esc(group.platform)}" data-chart-code="${esc(chart.chartCode)}" data-chart-name="${esc(chart.chartName)}" class="chart-pill rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 ${on ? "is-on" : ""}">${esc(chart.chartName)}</button>`;
    }).join("")}</div></div>`).join("")}</div>`;
  renderChartBoard();
}

function songTitles(songs, count = 3) {
  return songs.slice(0, count).map((song) => `《${song.songName}》`).join("、");
}

function allInsight() {
  const insight = curation.insight || {};
  const counts = insight.counts || {};
  return {
    kicker: "热点速递",
    headline: insight.headline || "正在归纳",
    note: insight.note || "",
    today: insight.today,
    windowLabel: insight.windowLabel,
    brief: insight.brief || "",
    bullets: insight.bullets || [],
    stats: [
      ["新上榜", counts.newSongs],
      ["七日首现", counts.debuts],
      ["跨平台", counts.multi],
      ["上升最快", counts.rising],
    ],
  };
}

function riseLine(song) {
  const delta = Number(song?.maxDelta) || 0;
  const now = song?.bestRankToday;
  if (delta > 0) return `升 ${delta} 位，现最好名次第 ${now}`;
  if (song?.bestRankOldest != null && Number(song.bestRankOldest) > Number(now)) {
    return `名次从第 ${song.bestRankOldest} 到第 ${now}`;
  }
  const charts = Number(song?.chartCount) || 0;
  if (charts > 1) return `现最好名次第 ${now}，同平台 ${charts} 张榜`;
  return `现最好名次第 ${now}`;
}

function platformConclusion(platform, fresh, rising, picks) {
  const label = HOT_PLATFORM_LABEL[platform] || platform;
  const meta = curation.insight || {};
  if (platform === "douyin" && (!openChart || openChart.code === "music")) return douyinConclusion(picks, meta);
  const debuts = fresh.filter((song) => (song.platforms || []).some((item) => item.platform === platform && item.isDebut));
  const fastest = rising.reduce((best, song) => (Number(song.maxDelta) > Number(best?.maxDelta || 0) ? song : best), null);
  const leadRise = Number(fastest?.maxDelta) > 0 ? fastest : rising[0];
  const spread = rising.find((song) => song.chartCount >= 2 && song.id !== leadRise?.id);
  let headline = `${label}今天这一栏暂时没有歌`;
  if (leadRise) headline = `${label}上升最快：《${leadRise.songName}》，${riseLine(leadRise)}`;
  else if (fresh[0]) headline = `${label}新上榜：《${fresh[0].songName}》`;
  else if (picks[0]) headline = `${label}潜力：《${picks[0].songName}》`;
  const bullets = [];
  if (fresh.length) bullets.push(`新上榜 ${fresh.length} 首${debuts.length ? `，近七日首次出现 ${debuts.length} 首` : ""}。先看${songTitles(fresh)}。`);
  if (leadRise) {
    bullets.push(Number(leadRise.maxDelta) > 0
      ? `升幅最大是《${leadRise.songName}》，${riseLine(leadRise)}。`
      : `上升里排最前的是《${leadRise.songName}》，${riseLine(leadRise)}。`);
  }
  if (spread) bullets.push(`同平台跨榜可看《${spread.songName}》，覆盖 ${spread.chartCount} 张榜。`);
  if (picks[0]) bullets.push(`潜力池里先看${songTitles(picks, 2)}，还没进热歌前十。`);
  if (!bullets.length) bullets.push(`${label}近七日没有新上榜，也没有算出明显升幅。`);
  return {
    kicker: label,
    headline,
    note: `只看${label}。`,
    today: meta.today,
    windowLabel: meta.windowLabel,
    brief: `${label}近七日歌曲榜。新上榜 ${fresh.length} 首，上升 ${rising.length} 首，潜力 ${picks.length} 首。`,
    bullets,
    stats: [
      ["新上榜", fresh.length],
      ["七日首现", debuts.length],
      ["上升最快", rising.length],
      ["潜力", picks.length],
    ],
  };
}

function douyinConclusion(picks, meta) {
  const songs = (chartBoard?.songs || []).filter((song) => song.kind !== "theme");
  const top = songs[0];
  const climbers = songs.filter((song) => Number(song.delta) > 0).sort((a, b) => Number(b.delta) - Number(a.delta));
  const fastest = climbers[0];
  const fresh = songs.filter((song) => song.isNew);
  let headline = "正在读抖音音乐榜";
  if (chartBoard?.error) headline = "抖音音乐榜暂时读不到";
  else if (chartBoard && top) headline = `抖音音乐榜第一：《${top.songName}》`;
  else if (chartBoard) headline = "抖音今天还没有音乐榜";
  const bullets = [];
  if (top) bullets.push(`当期第一是《${top.songName}》${top.singerName ? `，${top.singerName}` : ""}。`);
  if (fastest) bullets.push(`升得最多的是《${fastest.songName}》，升 ${fastest.delta} 位，现第 ${fastest.rank}。`);
  if (fresh.length) bullets.push(`新上这张榜 ${fresh.length} 首。先看${songTitles(fresh)}。`);
  if (picks[0]) bullets.push(`潜力池里先看${songTitles(picks, 2)}，还没进热歌前十。`);
  return {
    kicker: "抖音",
    headline,
    note: "只看抖音音乐榜上的歌。",
    today: meta.today,
    windowLabel: meta.windowLabel,
    brief: songs.length ? `抖音音乐榜当期 ${songs.length} 首。新上 ${fresh.length} 首，名次上升 ${climbers.length} 首。` : "",
    bullets,
    stats: [
      ["音乐榜", songs.length || (chartBoard ? 0 : "—")],
      ["新上榜", songs.length ? fresh.length : "—"],
      ["名次上升", songs.length ? climbers.length : "—"],
      ["潜力", picks.length],
    ],
  };
}

function insightBox(digest) {
  const meta = [digest.today, digest.windowLabel].filter(Boolean).join(" · ");
  const stats = (digest.stats || []).map(([label, value]) => stat(label, value)).join("");
  const bullets = (digest.bullets || []).filter(Boolean).map((item) => `<li class="rounded-xl bg-slate-50 border border-slate-100 px-4 py-3 text-sm leading-6 text-slate-700">${linkMentions(item)}</li>`).join("");
  return `
    <div class="studio-box p-4 sm:p-6">
      <p class="text-sm font-semibold text-orange-600">${esc(digest.kicker || "")}</p>
      <h3 class="mt-2 text-xl font-bold text-slate-900 leading-snug sm:text-2xl">${linkMentions(digest.headline || "正在归纳")}</h3>
      ${digest.note ? `<p class="mt-2 text-sm text-slate-500">${esc(digest.note)}</p>` : ""}
      ${meta ? `<p class="mt-1 text-sm text-slate-400">${esc(meta)}</p>` : ""}
      <div class="mt-5 grid grid-cols-2 md:grid-cols-4 gap-3">${stats}</div>
      ${digest.brief ? `<p class="mt-4 text-base leading-7 text-slate-700">${esc(digest.brief)}</p>` : ""}
      ${bullets ? `<ul class="mt-4 grid gap-2 sm:grid-cols-2">${bullets}</ul>` : ""}
    </div>`;
}

function stat(label, value) {
  return `<div class="rounded-2xl bg-slate-50 border border-slate-100 px-3 py-3 text-left sm:px-4"><div class="text-sm text-slate-500">${label}</div><div class="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">${value ?? "—"}</div></div>`;
}

function shownSongs(songs) {
  const head = songs.slice(0, 8);
  if (!focusSongId || head.some((song) => song.id === focusSongId)) return head;
  const extra = songs.find((song) => song.id === focusSongId);
  return extra ? [extra, ...head] : head;
}

function douyinMusicBlock(board) {
  const songs = (board?.songs || []).filter((song) => song.kind !== "theme");
  const waiting = !board ? "正在读取抖音音乐榜…" : board.error ? board.error : "";
  const cards = songs.slice(0, 20).map((song) => chartTrackCard(song)).join("");
  return `<div><div class="mb-3 sm:mb-4"><div class="flex items-baseline justify-between gap-3"><h3 class="text-xl font-black text-slate-900 sm:text-2xl">抖音音乐榜</h3><span class="shrink-0 text-sm text-slate-400">全部 ${songs.length}</span></div><p class="mt-1.5 text-sm leading-6 text-slate-500">抖音当天的音乐热榜。这些是歌，有歌手。名次按平台顺序，热度是平台热度值。新上榜和上升最快按酷狗、QQ 的七日名次算，抖音不走那一栏。</p></div><div class="song-stack grid gap-3">${cards || `<p class="text-base text-slate-500">${esc(waiting || "今天还没有音乐榜。")}</p>`}</div></div>`;
}

function listBlock(title, copy, songs, total, render) {
  const empty = hotPlatform === "all" ? "歌曲名单还在传。" : "这个平台这一栏暂时没有歌。";
  const count = hotPlatform === "all" ? (total ?? songs.length) : songs.length;
  return `<div><div class="mb-3 sm:mb-4"><div class="flex items-baseline justify-between gap-3"><h3 class="text-xl font-black text-slate-900 sm:text-2xl">${title}</h3><span class="shrink-0 text-sm text-slate-400">全部 ${count}</span></div><p class="mt-1.5 text-sm leading-6 text-slate-500">${esc(copy || "")}</p></div><div class="song-stack grid gap-3">${shownSongs(songs).map(render).join("") || `<p class="text-base text-slate-500">${empty}</p>`}</div></div>`;
}

const HOT_PLATFORM_LABEL = { qq: "QQ音乐", netease: "网易云", kugou: "酷狗", douyin: "抖音", qishui: "汽水", fanqie: "番茄" };
const DOUYIN_HOT_CHARTS = [
  { chartCode: "music", chartName: "音乐榜" },
  { chartCode: "hot_search", chartName: "热搜榜" },
  { chartCode: "rising", chartName: "上升热点" },
  { chartCode: "topics", chartName: "话题热榜" },
  { chartCode: "searches", chartName: "热门搜索词" },
];
const DOUYIN_HOT_CODES = new Set(DOUYIN_HOT_CHARTS.map((chart) => chart.chartCode));

function renderChartBoard() {
  const board = $("chart-board");
  const inlineMusic = hotPlatform === "douyin" && openChart?.code === "music";
  if (!openChart || inlineMusic) {
    board.classList.add("hidden");
    board.innerHTML = "";
    return;
  }
  for (const song of chartBoard?.songs || []) songMap.set(song.id, song);
  board.classList.remove("hidden");
  const title = `${HOT_PLATFORM_LABEL[openChart.platform] || openChart.platform} · ${openChart.name || ""}`;
  if (!chartBoard) {
    board.innerHTML = `<div class="studio-box p-5"><button type="button" data-close-chart class="text-sm font-semibold text-slate-500 hover:text-slate-900">← 返回选歌</button><h3 class="mt-3 text-xl font-black text-slate-900">${esc(title)}</h3><p class="mt-2 text-sm text-slate-500">正在打开这张榜…</p></div>`;
    return;
  }
  if (chartBoard.error) {
    board.innerHTML = `<div class="studio-box p-5"><button type="button" data-close-chart class="text-sm font-semibold text-slate-500 hover:text-slate-900">← 返回选歌</button><h3 class="mt-3 text-xl font-black text-slate-900">${esc(title)}</h3><p class="mt-2 text-sm text-slate-500">${esc(chartBoard.error)}</p></div>`;
    return;
  }
  const songs = chartBoard.songs || [];
  const douyinHot = openChart.platform === "douyin" && DOUYIN_HOT_CODES.has(openChart.code);
  const themeBoard = songs.some((song) => song.kind === "theme") || openChart.code === "challenge";
  const unit = douyinHot ? (openChart.code === "music" ? "首" : "条") : themeBoard ? "个话题" : "首";
  const visible = chartExpanded ? songs : songs.slice(0, 20);
  const more = songs.length > visible.length
    ? `<button type="button" data-chart-more class="rounded-xl bg-slate-100 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-200">展开全部 ${songs.length} ${unit}</button>`
    : "";
  board.innerHTML = `
    <div class="space-y-4">
      <div>
        <button type="button" data-close-chart class="text-sm font-semibold text-slate-500 hover:text-slate-900">← 返回选歌</button>
        <h3 class="mt-2 text-xl font-black text-slate-900 sm:text-2xl">${esc(chartBoard.platformLabel || "")} · ${esc(chartBoard.chartName || openChart.name || "")}</h3>
        <p class="mt-1.5 text-sm text-slate-500">${douyinHot ? `当期 ${songs.length} ${unit}。这是当天写入数据库的抖音热榜，打开页面不会重新请求接口。` : themeBoard ? `当期 ${songs.length} 个话题。抖音挑战榜是话题，不是歌，数字是使用人数。` : `当期 ${songs.length} 首。点歌可以试听，或带去作曲、对标写词。`}</p>
      </div>
      <div class="song-stack grid gap-3">${visible.map((song) => chartTrackCard(song)).join("") || `<p class="text-base text-slate-500">${douyinHot ? "今天还没有这张榜的每日快照。" : themeBoard ? "这张榜暂时没有话题。" : "这张榜暂时没有歌。"}</p>`}</div>
      ${more}
    </div>`;
}

function isUsageLabel(value) {
  const raw = String(value || "").trim();
  return /^\d+$/.test(raw) || /^使用\s*\d+$/.test(raw);
}

function usageNumber(value) {
  const raw = String(value || "").trim();
  if (/^\d+$/.test(raw)) return Number(raw);
  const match = raw.match(/^使用\s*(\d+)$/);
  return match ? Number(match[1]) : 0;
}

function isChallengeListing(song) {
  if (song?.kind === "theme" || song?.chartCode === "challenge") return true;
  const charts = [
    ...(song?.charts || []),
    ...(song?.platforms || []).flatMap((item) => item.charts || []),
  ];
  return charts.some((chart) => chart?.chartCode === "challenge" || chart?.chartName === "挑战榜");
}

function isThemeSong(song) {
  return song?.kind === "theme" || song?.chartCode === "challenge" || song?.chartName === "挑战榜" || isUsageLabel(song?.singerName);
}

function creditedArtist(song) {
  if (isThemeSong(song)) return "";
  const name = String(song?.singerName || "").trim();
  if (!name || isUsageLabel(name) || name === "未知歌手" || name === "抖音" || name === "歌手待补") return "";
  return name;
}

function songCredit(song) {
  const artist = creditedArtist(song);
  if (artist) return artist;
  const count = Number(song?.useCount) || usageNumber(song?.singerName);
  if (count > 0) return `${count} 人使用`;
  if (isThemeSong(song)) return "挑战话题";
  return "歌手待补";
}

function coverSrc(url) {
  const text = String(url || "");
  if (/^https?:\/\//i.test(text) || text.startsWith("/covers/")) return text;
  return "";
}

function coverHtml(song) {
  const box = "song-cover shrink-0 rounded-2xl bg-slate-100";
  const src = coverSrc(song.coverUrl);
  if (!src) {
    return `<div class="${box} flex items-center justify-center text-xs text-slate-400">封面</div>`;
  }
  return `<img src="${esc(src)}" alt="" loading="lazy" decoding="async" class="${box} object-cover">`;
}

function chartLine(song) {
  const bits = [];
  for (const item of song.platforms || []) {
    if (hotPlatform !== "all" && item.platform !== hotPlatform) continue;
    for (const chart of item.charts || []) bits.push(`${item.label} ${chart.chartName} #${chart.rank}`);
  }
  if (hotPlatform === "all" || song.platform === hotPlatform) {
    for (const chart of song.charts || []) bits.push(`${song.platformLabel || ""} ${chart.chartName} #${chart.rank}`.trim());
  }
  return bits.slice(0, 3).join(" · ");
}

function listenLink(song) {
  const icon = `<svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"></path></svg>`;
  if (!song.sourceUrl) {
    return `<span class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-semibold text-slate-400">${icon}官方试听</span>`;
  }
  return `<a href="${esc(song.sourceUrl)}" target="_blank" rel="noreferrer" class="btn-audition">${icon}官方试听</a>`;
}

function fillButton(song) {
  return `<button type="button" data-fill="${esc(song.id)}" class="whitespace-nowrap rounded-xl bg-slate-100 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-200">填入作曲大师 →</button>`;
}

function favButton(song) {
  const loved = favorites.has(song.id);
  return `<button type="button" data-fav="${esc(song.id)}" aria-label="收藏" class="mt-0.5 h-9 w-9 shrink-0 rounded-full text-base leading-none ${loved ? "bg-rose-50 text-rose-500" : "bg-slate-50 text-slate-300"}">♥</button>`;
}

function songActions(song) {
  return `<div class="song-actions mt-1 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
    ${fillButton(song)}
    <button type="button" data-lyric-song="${esc(song.id)}" class="whitespace-nowrap rounded-xl bg-slate-100 px-3 py-2.5 text-sm font-bold text-slate-700 hover:bg-orange-50 hover:text-orange-600">对标写词</button>
  </div>`;
}

function songShell(song, opts) {
  const extra = opts.extra ? `<p class="mt-1 line-clamp-2 text-sm leading-5 text-slate-500">${esc(opts.extra)}</p>` : "";
  const sub = opts.rankSub ? `<div class="mt-1 text-sm text-slate-400">${opts.rankSub}</div>` : "";
  const focus = song.id === focusSongId ? " is-focus" : "";
  return `<article class="song-card studio-box${focus}" data-song-card="${esc(song.id)}"><div class="song-layout">
    ${coverHtml(song)}
    <div class="song-body min-w-0">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap gap-1.5">${opts.badges}</div>
          <h3 class="mt-1 truncate text-lg font-bold text-slate-900 sm:text-xl">${esc(song.songName)}</h3>
          <p class="truncate text-sm text-slate-500 sm:text-base">${esc(songCredit(song))}</p>
        </div>
        <div class="flex shrink-0 items-start gap-1.5">
          <div class="rank-compact text-right leading-none">
            <div class="text-[10px] text-slate-400">${opts.rankLabel}</div>
            <div class="mt-1 text-lg font-bold text-slate-900">${opts.rankValue}</div>
          </div>
          ${favButton(song)}
        </div>
      </div>
      ${extra}
      <div class="mt-2.5">${listenLink(song)}</div>
    </div>
    <div class="song-rank text-right">
      <div class="text-sm text-slate-400">${opts.rankLabel}</div>
      <div class="text-4xl font-bold leading-none text-slate-900">${opts.rankValue}</div>
      ${sub}
    </div>
    ${songActions(song)}
  </div></article>`;
}

function newCard(song) {
  const platforms = (song.platforms || []).filter((item) => hotPlatform === "all" || item.platform === hotPlatform);
  const badges = [
    hotPlatform === "all" && song.isMultiPlatform ? `<span class="rounded-full bg-amber-100 px-2 py-0.5 text-sm text-amber-800">多平台</span>` : "",
    song.isDebut ? `<span class="rounded-full bg-emerald-100 px-2 py-0.5 text-sm text-emerald-800">七日首现</span>` : "",
    ...platforms.map((item) => `<span class="rounded-full bg-slate-100 px-2 py-0.5 text-sm text-slate-600">${esc(item.label)}</span>`),
  ].join("");
  return songShell(song, { badges, rankLabel: "最好名次", rankValue: esc(song.bestRank), extra: chartLine(song) });
}

function risingCard(song) {
  const badges = `<span class="rounded-full bg-slate-100 px-2 py-0.5 text-sm text-slate-600">${esc(song.platformLabel)}</span><span class="font-semibold text-emerald-700">↑${esc(song.maxDelta)}</span>${song.chartCount > 1 ? `<span class="text-sm text-slate-500">同平台 ${esc(song.chartCount)} 榜</span>` : ""}`;
  const rankSub = song.bestRankOldest != null ? `七日前 #${esc(song.bestRankOldest)}` : "";
  return songShell(song, { badges, rankLabel: "现排名", rankValue: `#${esc(song.bestRankToday)}`, rankSub, extra: chartLine(song) });
}

function chartTrackCard(song) {
  const move = song.delta > 0
    ? `<span class="font-semibold text-emerald-700">↑${esc(song.delta)}</span>`
    : song.delta < 0
      ? `<span class="font-semibold text-rose-600">↓${esc(Math.abs(song.delta))}</span>`
      : "";
  const badges = `<span class="rounded-full bg-slate-100 px-2 py-0.5 text-sm text-slate-600">${esc(song.platformLabel || "")}</span>${song.isNew ? `<span class="rounded-full bg-emerald-100 px-2 py-0.5 text-sm text-emerald-800">新上榜</span>` : ""}${move}`;
  const heat = Number(song.heat);
  const heatLabel = Number.isFinite(heat) && heat > 0 ? `热度 ${heat.toLocaleString("zh-CN")}` : "";
  const rankSub = [heatLabel, song.prevRank != null ? `上期 #${esc(song.prevRank)}` : ""].filter(Boolean).join(" · ");
  return songShell(song, { badges, rankLabel: "名次", rankValue: `#${esc(song.rank)}`, rankSub });
}

function potentialCard(song) {
  const badges = (song.reasons || []).map((reason) => `<span class="rounded-full bg-amber-100 px-2 py-0.5 text-sm text-amber-800">${esc(reason)}</span>`).join("");
  return songShell(song, { badges, rankLabel: "潜力分", rankValue: esc(Math.round(song.score || 0)), extra: song.detail || "" });
}

async function sendHotToLyricDesk(id) {
  const song = songMap.get(id);
  if (!song) return;
  clearTimeout(lyricDeskTimer);
  const seq = ++lyricDeskSeq;
  $("lyric-title-input").value = song.songName;
  $("lyric-artist-input").value = creditedArtist(song);
  if (!$("lyric-theme-input").value.trim()) $("lyric-theme-input").value = song.songName;
  switchWorkspace("lyric");
  switchLyricTab("editor");
  showLyricSource("", "正在搜索原词…");
  const found = await requestLyrics(song.songName, creditedArtist(song));
  if (seq !== lyricDeskSeq) return;
  showLyricSource(found.lyrics, found.lyrics ? "原词来自网络搜索。" : "没搜到这首歌的原词。");
  if (!found.lyrics) {
    toast(`没搜到《${song.songName}》的原词`);
    return;
  }
  rememberComposerLyrics(song.songName, creditedArtist(song), found.lyrics);
  const filled = adoptOriginalLyric(found.lyrics);
  toast(filled ? `已带《${song.songName}》的原词，仍保持原词作者风格` : `已显示《${song.songName}》的原词`);
}

function toggleFavorite(id) {
  if (favorites.has(id)) favorites.delete(id);
  else favorites.add(id);
  localStorage.setItem(favKey, JSON.stringify([...favorites]));
  renderDispatch();
  toast(favorites.has(id) ? "已加入收藏" : "已取消收藏");
}

function sendHotToComposer(id) {
  const song = songMap.get(id);
  if (!song) return;
  $("ref-song").value = song.songName;
  $("ref-artist").value = creditedArtist(song);
  scheduleSourceLyrics();
  switchWorkspace("composer");
  refreshAnalyzeHint();
  markAnalyzePending();
  toast(`已带入《${song.songName}》。点「分析这首歌的提示词」重写右边`);
}

function refreshAnalyzeHint() {
  const song = $("ref-song").value.trim();
  const artist = $("ref-artist").value.trim();
  if (audioPayload && composerMode !== "tags") {
    const name = song ? `《${song}》` : "这段录音";
    const who = artist ? `${name} · ${artist}` : name;
    $("analyze-hint").textContent = `已改成上传的文件：${who}。分析和试听都按这个文件。`;
    return;
  }
  $("analyze-hint").textContent = song
    ? `已填入《${song}》。右边 Style 还是默认标签，点上面按这首歌重写。`
    : "从选歌带入后点这里。按这首歌重写右边 Style，不沿用左边默认标签。";
}

function markAnalyzePending() {
  $("analyze-song").classList.add("attn");
  $("analyze-song-side").classList.add("attn");
}

function clearAnalyzePending() {
  $("analyze-song").classList.remove("attn");
  $("analyze-song-side").classList.remove("attn");
}

async function analyzeReferenceSong() {
  if (audioReading) {
    toast("录音还在读取");
    return;
  }
  const hasAudio = composerMode !== "tags" && Boolean(audioPayload);
  const song = $("ref-song").value.trim();
  if (!song && !hasAudio) {
    toast("先从选歌大师带入一首歌，或上传录音");
    switchWorkspace("composer");
    $("ref-song").focus();
    return;
  }
  const directions = [...document.querySelectorAll("[data-direction].active")].map((btn) => btn.dataset.direction);
  const basis = hasAudio
    ? "只按上传录音里实际听到的声音写提示词，不要改用同名原曲的印象，也不要套用页面上预先点亮的默认标签"
    : "只按这首参考歌本身的公开听感写提示词，不要套用页面上预先点亮的默认标签";
  await runGenerate({
    song,
    artist: $("ref-artist").value.trim(),
    direction: [...directions, basis].join("，"),
    lyrics: $("keep-lyrics").checked ? newLyricText() : "",
    audio: hasAudio ? audioPayload : undefined,
    clearStyle: true,
    buttons: [$("analyze-song"), $("analyze-song-side")],
    busyLabel: "分析中",
    idleLabel: "分析这首歌的提示词",
    working: hasAudio ? `正在听上传的${song ? `《${song}》` : "录音"}…` : `正在按《${song}》的听感写提示词…`,
    done: hasAudio ? "已按上传的录音写好提示词" : "已按这首歌写好右边的提示词",
  });
}

function switchComposerMode(mode) {
  composerMode = mode;
  document.querySelectorAll(".mode-btn").forEach((btn) => {
    const on = btn.dataset.mode === mode;
    btn.className = `mode-btn rounded-md px-1 py-1.5 text-center sm:px-2.5 sm:py-1 ${on ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`;
  });
  $("section-audio-upload").classList.toggle("hidden", mode === "tags");
  $("section-tag-matrix").classList.toggle("hidden", mode === "audio");
  refreshAnalyzeHint();
}

function tagText(btn) {
  return btn.textContent.replace(/\s+/g, " ").trim();
}

function toggleTag(btn) {
  const tag = tagText(btn);
  if (selectedTags.has(tag)) {
    selectedTags.delete(tag);
    btn.classList.remove("active");
  } else {
    selectedTags.add(tag);
    btn.classList.add("active");
  }
  if (styleSource === "model") toast("已改回标签拼装");
  styleSource = "tags";
  syncStyleFromTags();
  persistComposerTags();
}

function syncStyleFromTags() {
  if (styleSource !== "tags") return;
  $("style-text-content").value = [...selectedTags].join(", ");
  updatePromptCounts();
}

function clearComposerStyle() {
  styleSource = "model";
  $("style-text-content").value = "";
  updatePromptCounts();
  const song = $("ref-song").value.trim();
  $("analyze-hint").textContent = song
    ? `正在按《${song}》重写 Style。右边先清空，避免把默认标签当成这首歌。`
    : "右边 Style 已清空。";
}

function toggleDirection(btn) {
  const value = btn.dataset.direction;
  const on = !btn.classList.contains("active");
  btn.classList.toggle("active", on);
  if (on) {
    for (const other of CLASHES[value] || []) {
      const node = document.querySelector(`[data-direction="${other}"]`);
      if (node) node.classList.remove("active");
    }
  }
  persistComposerTags();
}

function persistComposerTags() {
  const tags = {};
  for (const group of ["genre", "vocal", "instruments", "mood"]) {
    const host = document.querySelector(`#section-tag-matrix [data-tags="${group}"]`);
    tags[group] = host ? [...host.querySelectorAll("[data-tag].active")].map((btn) => tagText(btn)) : [];
  }
  const directions = [...document.querySelectorAll("[data-direction].active")].map((btn) => btn.dataset.direction);
  try { localStorage.setItem(TAG_MEMORY_KEY, JSON.stringify({ tags, directions })); } catch { /* 隐私模式写不进去 */ }
}

function restoreComposerTags() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(TAG_MEMORY_KEY) || "null"); } catch { saved = null; }
  if (!saved || !saved.tags || typeof saved.tags !== "object") return;
  document.querySelectorAll("[data-tag]").forEach((btn) => btn.classList.remove("active"));
  for (const group of ["genre", "vocal", "instruments", "mood"]) {
    for (const label of cleanTagList(saved.tags[group])) {
      const btn = ensureTagChip(group, label);
      if (btn) btn.classList.add("active");
    }
  }
  if (!Array.isArray(saved.directions)) return;
  document.querySelectorAll("[data-direction]").forEach((btn) => btn.classList.remove("active"));
  for (const value of saved.directions) {
    const btn = [...document.querySelectorAll("[data-direction]")].find((node) => node.dataset.direction === value);
    if (!btn) continue;
    btn.classList.add("active");
    for (const other of CLASHES[value] || []) {
      const node = [...document.querySelectorAll("[data-direction]")].find((item) => item.dataset.direction === other);
      if (node) node.classList.remove("active");
    }
  }
}

async function onAudio() {
  const file = $("audio-file").files && $("audio-file").files[0];
  if (!file) return;
  if (file.size > 18 * 1024 * 1024) {
    toast("录音请小于 18MB");
    $("audio-file").value = "";
    return;
  }
  if (settings.provider === "bailian") {
    toast("听录音只能用 Gemini，已切回 Gemini");
    applyModelChoice(settings.geminiModel || DEFAULT_GEMINI_MODEL, { persist: true });
  }
  stopAllAuditions();
  audioPayload = null;
  audioReading = true;
  $("audio-label").textContent = "正在读取录音…";
  $("audio-result-pill").classList.add("hidden");
  try {
    const tags = await readTrackTags(file);
    $("ref-song").value = tags.title;
    $("ref-artist").value = tags.artist;
    audioPayload = await readAudioFile(file);
    scheduleSourceLyrics();
    if (referenceAudioUrl) URL.revokeObjectURL(referenceAudioUrl);
    referenceAudioUrl = URL.createObjectURL(file);
    $("audio-label").textContent = `${file.name} · ${Math.ceil(file.size / 1024)} KB`;
    $("audio-file-name").textContent = [tags.title, tags.artist].filter(Boolean).join(" · ") || file.name;
    $("audio-detected").textContent = tags.fromTags
      ? "歌名和歌手已按文件标签更新。试听播放的就是这个文件，分析也只听这段录音。"
      : "这个文件没有标签，歌名用了文件名，原来的歌手已清掉。试听播放的就是这个文件。";
    $("audio-result-pill").classList.remove("hidden");
    refreshAnalyzeHint();
  } catch (error) {
    audioPayload = null;
    toast(error.message || "读不了这个音频");
  } finally {
    audioReading = false;
  }
}

async function generatePackage() {
  if (audioReading) {
    toast("录音还在读取");
    return;
  }
  const song = $("ref-song").value.trim();
  const fileMode = composerMode !== "tags";
  if (fileMode && composerMode === "audio" && !audioPayload) {
    toast("纯音频需要先上传录音");
    return;
  }
  if (!song && !audioPayload) {
    $("ref-song").value = "原创";
  }
  const direction = [
    ...[...document.querySelectorAll("[data-direction].active")].map((btn) => btn.dataset.direction),
    ...selectedTags,
  ].join("，");
  await runGenerate({
    song: $("ref-song").value.trim(),
    artist: $("ref-artist").value.trim(),
    direction,
    lyrics: $("keep-lyrics").checked ? newLyricText() : "",
    audio: fileMode ? audioPayload || undefined : undefined,
    buttons: [$("compose-btn")],
    busyLabel: "生成中",
    idleLabel: "生成灵感配方",
    working: fileMode && audioPayload ? "正在听上传的录音，请稍候…" : "正在听编制、语种和动态，请稍候…",
    done: fileMode && audioPayload ? "已按上传的录音写好配方" : "配方已生成",
  });
}

async function runGenerate({ song, artist, direction, lyrics, audio, buttons, busyLabel, idleLabel, working, done, clearStyle, fromAssistant, keepTitle }) {
  if (busy && !fromAssistant) return;
  await ensureComposerLyrics();
  if (!fromAssistant && !checkAndDeduct(10)) return;
  if (clearStyle) clearComposerStyle();
  if (!fromAssistant) busy = true;
  clearAnalyzePending();
  const lock = [$("compose-btn"), $("analyze-song"), $("analyze-song-side")];
  for (const button of lock) button.disabled = true;
  for (const button of buttons) button.textContent = busyLabel;
  $("compose-working").textContent = working;
  $("compose-working").classList.remove("hidden");
  let syncedCredits = false;
  try {
    const response = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        song,
        artist,
        direction,
        lyrics,
        audio,
        knownLyrics: lyricPair.source,
        ...enginePayload(),
      }),
    });
    const data = await response.json();
    if (Number.isFinite(Number(data.credits))) {
      applyServerCredits(data.credits);
      syncedCredits = true;
    }
    if (!response.ok) {
      const err = new Error(data.error || "生成失败");
      err.status = response.status;
      throw err;
    }
    showPackage(data.result, { keepTitle });
    highlightTags(data.result);
    refreshAnalyzeHint();
    if (audio) $("analyze-hint").textContent = song ? `已按上传的《${song}》写好提示词。` : "已按上传的录音写好提示词。";
    else $("analyze-hint").textContent = song ? `已按《${song}》写好右边的提示词。` : "配方已写入右边。";
    toast(done);
  } catch (error) {
    if (!fromAssistant && !syncedCredits) refund(10);
    if (/请先登录/.test(String(error?.message || ""))) requireAccount(error.message);
    else toast(error.message || "生成失败");
    if (fromAssistant) throw error;
  } finally {
    if (!fromAssistant) busy = false;
    for (const button of buttons) button.textContent = idleLabel;
    for (const button of [$("compose-btn"), $("analyze-song"), $("analyze-song-side")]) button.disabled = false;
    $("compose-working").classList.add("hidden");
    $("compose-working").textContent = "正在听编制、语种和动态，请稍候…";
  }
}

function showPackage(result, options = {}) {
  styleSource = "model";
  $("package-title").textContent = result.title || "未命名";
  $("style-text-content").value = result.style || "";
  $("exclude-text-content").value = result.exclude || "";
  $("simple-mode-content").value = result.simple || "";
  lyricPair.next = result.lyrics || "";
  paintLyricView("next");
  $("composer-notes").textContent = result.notes || "";
  if (result.title && !options.keepTitle) $("lyric-title-input").value = result.title;
  updatePromptCounts();
}

async function rewriteNextLyric() {
  if (busy) return;
  await ensureComposerLyrics();
  lyricPair.next = $("composer-lyrics-rich").value;
  const style = $("style-text-content").value.trim();
  const source = String(lyricPair.source || "").trim();
  if (!style && !source) {
    toast("先分析这首歌");
    return;
  }
  if (!checkAndDeduct(10)) return;
  busy = true;
  const button = $("rewrite-lyric");
  button.disabled = true;
  button.textContent = "写作中";
  $("compose-working").textContent = "正在按曲风和原词再写一版…";
  $("compose-working").classList.remove("hidden");
  let syncedCredits = false;
  try {
    const response = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lyricOnly: true,
        song: $("ref-song").value.trim(),
        direction: [...document.querySelectorAll("[data-direction].active")].map((btn) => btn.dataset.direction).join("，"),
        style,
        exclude: $("exclude-text-content").value.trim(),
        sourceLyrics: source,
        previous: lyricPair.next,
        ...enginePayload(),
      }),
    });
    const data = await response.json();
    if (Number.isFinite(Number(data.credits))) {
      applyServerCredits(data.credits);
      syncedCredits = true;
    }
    if (!response.ok) throw new Error(data.error || "没有写成");
    lyricPair.next = data.result?.lyrics || "";
    if (!lyricPair.next) throw new Error("没有写成");
    paintLyricView("next");
    toast("已换一版新词");
  } catch (error) {
    if (!syncedCredits) refund(10);
    if (/请先登录/.test(String(error?.message || ""))) requireAccount(error.message);
    else toast(error.message || "没有写成");
  } finally {
    busy = false;
    button.disabled = false;
    button.textContent = "换一首";
    $("compose-working").classList.add("hidden");
    $("compose-working").textContent = "正在听编制、语种和动态，请稍候…";
  }
}

function newLyricText() {
  lyricPair.next = $("composer-lyrics-rich").value;
  return String(lyricPair.next || "").trim();
}

function paintComposerSource() {
  const box = $("composer-source-box");
  const view = $("composer-source-view");
  const note = $("composer-source-note");
  if (!box || !view) return;
  const song = $("ref-song").value.trim();
  const show = Boolean(lyricPair.source) || lyricPair.state === "loading" || lyricPair.state === "miss" || (song && song !== "原创");
  box.classList.toggle("hidden", !show);
  if (document.activeElement !== view) view.value = lyricPair.source || "";
  if (note) note.textContent = sourceHint();
}

function paintLyricView() {
  lyricView = "next";
  const field = $("composer-lyrics-rich");
  if (field && document.activeElement !== field) field.value = lyricPair.next || "";
  paintComposerSource();
  const hint = $("lyric-view-hint");
  if (hint) hint.textContent = "新词按完整一首来写，大约三到四分钟。原词在上面。";
  updateLyricCount();
}

function sourceHint() {
  if (lyricPair.state === "loading" && !lyricPair.source) return "正在搜索原词…";
  if (lyricPair.source) return lyricPair.note || "原词来自网络搜索，用来对照。";
  if (lyricPair.state === "miss") return lyricPair.note || "没搜到这首歌的原词。";
  return "填入歌名和歌手后，这里显示搜到的原词。";
}

function scheduleSourceLyrics() {
  const song = $("ref-song").value.trim();
  const artist = $("ref-artist").value.trim();
  const key = `${song}\n${artist}`;
  if (key !== composerLyricKey) {
    composerLyricKey = key;
    lyricPair.sourceEdited = false;
    lyricPair.source = "";
    lyricPair.note = "";
    lyricPair.state = song && song !== "原创" ? "loading" : "";
    paintComposerSource();
  }
  clearTimeout(lyricLookupTimer);
  lyricLookupTimer = setTimeout(() => { loadComposerLyrics(); }, 400);
}

async function ensureComposerLyrics() {
  clearTimeout(lyricLookupTimer);
  await loadComposerLyrics();
}

async function loadComposerLyrics() {
  const song = $("ref-song").value.trim();
  const artist = $("ref-artist").value.trim();
  const key = `${song}\n${artist}`;
  composerLyricKey = key;
  if (!song || song === "原创") {
    lyricPair.state = "";
    if (!lyricPair.sourceEdited) {
      lyricPair.source = "";
      lyricPair.note = "";
    }
    paintComposerSource();
    return;
  }
  const seq = ++lyricLookupSeq;
  if (!lyricPair.sourceEdited) lyricPair.state = lyricPair.source ? lyricPair.state : "loading";
  try {
    const found = await requestLyrics(song, artist);
    if (seq !== lyricLookupSeq || composerLyricKey !== key || lyricPair.sourceEdited) return;
    lyricPair.source = found.lyrics;
    lyricPair.state = found.lyrics ? "ready" : "miss";
    lyricPair.note = found.lyrics ? "原词来自网络搜索，用来对照。" : "没搜到这首歌的原词。";
    paintLyricView();
  } catch {
    if (seq !== lyricLookupSeq || composerLyricKey !== key) return;
    lyricPair.state = "miss";
    lyricPair.note = "原词搜索失败，请再试一次。";
    paintComposerSource();
  }
}

function rememberComposerLyrics(song, artist, lyrics) {
  const key = `${String(song || "").trim()}\n${String(artist || "").trim()}`;
  composerLyricKey = key;
  lyricPair.sourceEdited = false;
  lyricPair.source = lyrics;
  lyricPair.state = "ready";
  lyricPair.note = "原词来自网络搜索，用来对照。";
  paintComposerSource();
}

function scheduleLyricDeskLyrics() {
  clearTimeout(lyricDeskTimer);
  lyricDeskTimer = setTimeout(() => { loadLyricDeskLyrics(); }, 400);
}

async function loadLyricDeskLyrics() {
  const song = $("lyric-title-input").value.trim();
  const artist = $("lyric-artist-input").value.trim();
  if (!song) {
    showLyricSource("", "");
    return;
  }
  const seq = ++lyricDeskSeq;
  showLyricSource("", "正在搜索原词…");
  $("lyric-source-box").classList.remove("hidden");
  try {
    const found = await requestLyrics(song, artist);
    if (seq !== lyricDeskSeq) return;
    if ($("lyric-title-input").value.trim() !== song || $("lyric-artist-input").value.trim() !== artist) return;
    showLyricSource(found.lyrics, found.lyrics ? "原词来自网络搜索。" : "没搜到这首歌的原词。");
  } catch {
    if (seq !== lyricDeskSeq) return;
    showLyricSource("", "原词搜索失败，请再试一次。");
  }
}

function showLyricSource(text, note) {
  const box = $("lyric-source-box");
  const view = $("lyric-source-view");
  if (!box || !view) return;
  view.value = text || "";
  const noteNode = $("lyric-source-note");
  if (noteNode) noteNode.textContent = text || note ? (note || "") : "";
  box.classList.toggle("hidden", !text && !note);
}

function adoptOriginalLyric(text) {
  const editor = $("lyric-main-editor");
  if (editor.value.trim()) return false;
  editor.value = text;
  lyricState.committed = text;
  lyricState.brought = sungLines(text).length > 0;
  lyricState.draft = false;
  paintSpark();
  paintRollback();
  return true;
}

async function requestLyrics(song, artist) {
  const key = `${String(song || "").trim()}\n${String(artist || "").trim()}`;
  if (lyricCache.has(key)) return lyricCache.get(key);
  const response = await fetch(`/api/lyrics?song=${encodeURIComponent(song)}&artist=${encodeURIComponent(artist)}`);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "原词没搜到");
  const found = { lyrics: String(data.lyrics || "").trim(), matched: String(data.matched || "").trim() };
  lyricCache.set(key, found);
  if (lyricCache.size > 30) lyricCache.delete(lyricCache.keys().next().value);
  return found;
}

function highlightTags(result) {
  const style = typeof result === "string" ? result : (result?.style || "");
  const fromModel = tagsFromResult(typeof result === "object" && result ? result : null);
  const fromStyle = tagsFromStyle(style);
  const grouped = {};
  for (const group of ["genre", "vocal", "instruments", "mood"]) {
    grouped[group] = fromModel[group].length ? fromModel[group] : fromStyle[group];
  }
  selectedTags.clear();
  document.querySelectorAll("[data-tag]").forEach((btn) => btn.classList.remove("active"));
  for (const group of ["genre", "vocal", "instruments", "mood"]) {
    for (const label of grouped[group]) {
      const btn = ensureTagChip(group, label);
      if (!btn) continue;
      btn.classList.add("active");
      selectedTags.add(tagText(btn));
    }
  }
  persistComposerTags();
}

function tagsFromResult(result) {
  const raw = result?.tags;
  const empty = { genre: [], vocal: [], instruments: [], mood: [] };
  if (!raw || typeof raw !== "object") return empty;
  return {
    genre: cleanTagList(raw.genre),
    vocal: cleanTagList(raw.vocal),
    instruments: cleanTagList(raw.instruments || raw.instrument),
    mood: cleanTagList(raw.mood),
  };
}

function tagsFromStyle(style) {
  const grouped = { genre: [], vocal: [], instruments: [], mood: [] };
  for (const part of String(style || "").split(/[,，]/)) {
    const text = part.replace(/\s+/g, " ").trim();
    if (!text) continue;
    const group = classifyStylePhrase(text);
    if (!grouped[group].some((item) => item.toLowerCase() === text.toLowerCase())) {
      grouped[group].push(text);
    }
  }
  for (const group of Object.keys(grouped)) grouped[group] = grouped[group].slice(0, 8);
  return grouped;
}

function classifyStylePhrase(text) {
  const scores = { genre: 0, vocal: 0, instruments: 0, mood: 0 };
  if (/\b\d+\s*bpm\b/i.test(text)) scores.mood += 4;
  if (/(guitar|piano|keys|keyboard|drum|bass|string|violin|cello|viola|guzheng|erhu|pipa|flute|dizi|sax|synth|organ|percussion|snare|hi-hat|brass|trumpet|horn|harp|ukulele|rhodes|pad\b|shaker|guqin|suona|yangqin|banjo|accordion|harmonica|marimba|kalimba|oud|sitar)/i.test(text)) scores.instruments += 3;
  if (/(vocal|vocals|voice|sung|singing|male|female|choir|raspy|breathy|falsetto|tenor|alto|soprano|baritone|whisper|harmony|vibrato|belting|singer)/i.test(text)) scores.vocal += 3;
  if (/(pop|ballad|r&b|rnb|rock|jazz|folk|hip[\s-]?hop|trap|edm|house|cantopop|mandopop|soul|funk|disco|indie|electronic|blues|country|metal|punk|reggae|bossa|latin|k-pop|j-pop|ambient|orchestral|cinematic|future bass|synthwave|boom bap|gospel|phonk|afrobeats|reggaeton|techno|trance|dubstep|lo-fi|lofi|dancehall)/i.test(text)) scores.genre += 3;
  if (/(nostalgic|heartfelt|melanchol|dreamy|intimate|reflective|warm|dark|bright|emotional|uplifting|somber|bittersweet|groovy|laid-back|tender|longing|wistful|mellow|energetic|sparse|lush|raw|polished|vintage|tape|studio|wide|gentle|soft)/i.test(text)) scores.mood += 2;
  let best = "mood";
  let bestScore = 0;
  for (const group of ["instruments", "vocal", "genre", "mood"]) {
    if (scores[group] > bestScore) {
      best = group;
      bestScore = scores[group];
    }
  }
  return best;
}

function cleanTagList(value) {
  const list = Array.isArray(value) ? value : String(value || "").split(/[,，]/);
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const text = String(item || "").replace(/\s+/g, " ").trim();
    if (!text || text.length > 48 || text.split(" ").length > 8) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= 8) break;
  }
  return out;
}

function ensureTagChip(group, label) {
  const text = String(label || "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 48 || text.split(" ").length > 8) return null;
  const found = [...document.querySelectorAll("[data-tag]")].find((btn) => tagText(btn).toLowerCase() === text.toLowerCase());
  if (found) return found;
  const host = document.querySelector(`#section-tag-matrix [data-tags="${group}"]`);
  if (!host) return null;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "tag-chip";
  btn.dataset.tag = "";
  btn.textContent = text;
  btn.addEventListener("click", () => toggleTag(btn));
  host.appendChild(btn);
  return btn;
}

function handoffToLyric() {
  const text = newLyricText();
  if (text) {
    clearTimeout(lyricState.editTimer);
    const editor = $("lyric-main-editor");
    if (editor.value !== text) {
      flushLyricHistory();
      rememberRevision(editor.value);
      editor.value = text;
      lyricState.committed = text;
    }
    lyricState.brought = sungLines(text).length > 0;
    lyricState.draft = false;
  }
  const title = $("package-title").textContent.trim();
  if (title && title !== "还没有生成") $("lyric-title-input").value = title;
  paintRollback();
  paintSpark();
  clearTimeout(lyricDeskTimer);
  lyricDeskSeq += 1;
  if (lyricPair.source) showLyricSource(lyricPair.source, "原词来自网络搜索，用来对照。");
  switchWorkspace("lyric");
  switchLyricTab("editor");
  setLyricMode("edit");
  toast(text ? "歌词已带到作词大师" : "已打开作词大师");
}

function pushLyricToComposer() {
  const text = $("lyric-main-editor").value;
  lyricPair.next = text;
  $("composer-lyrics-rich").value = text;
  const title = $("lyric-title-input").value.trim();
  if (title) $("package-title").textContent = title;
}

function onLyricInput() {
  const lines = sungLines($("lyric-main-editor").value);
  if (!lines.length) {
    lyricState.brought = false;
    lyricState.draft = false;
  } else if (lyricState.draft && !isGoldenDraft()) lyricState.draft = false;
  paintSpark();
  pushLyricToComposer();
  clearTimeout(lyricState.editTimer);
  lyricState.editTimer = setTimeout(() => {
    flushLyricHistory();
    paintRollback();
  }, 700);
  paintRollback();
}

function flushLyricHistory() {
  const current = $("lyric-main-editor").value;
  if (current === lyricState.committed) return false;
  rememberRevision(lyricState.committed);
  lyricState.committed = current;
  return true;
}

function paintRollback() {
  const button = $("lyric-rollback");
  if (!button) return;
  const pending = $("lyric-main-editor").value !== lyricState.committed;
  button.disabled = !lyricState.versions.length && !pending;
}

async function loadLyric() {
  try {
    const [skills, controls, tongues, chart, written] = await Promise.all([
      fetch("/api/lyric/skills").then((r) => r.json()),
      fetch("/api/lyric/controls").then((r) => r.json()),
      fetch("/api/lyric/tongues").then((r) => r.json()).catch(() => null),
      fetch("/chart-lyricists.json").then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/lyric-written.json").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    if (skills.error) throw new Error(skills.error);
    lyricState.skills = Array.isArray(skills) ? skills : [];
    lyricState.chartLyricists = Array.isArray(chart?.list) ? chart.list : [];
    lyricState.written = written?.byName && typeof written.byName === "object" ? written.byName : {};
    lyricState.controls = controls;
    lyricState.tongues = Array.isArray(tongues) ? tongues : [];
    lyricState.skillId = "";
    fillOriginalControls();
    renderLyricists();
  } catch (error) {
    $("lyricist-list").innerHTML = `<p class="text-[11px] text-slate-400 px-1">${esc(error.message || "词库还在加载")}</p>`;
  }
}

function tongueChoices() {
  const loaded = lyricState.tongues.filter((item) => item && (item.id === "cmn" || item.id === "yue"));
  return loaded.length ? loaded : [
    { id: "cmn", name: "国语" },
    { id: "yue", name: "粤语" },
  ];
}

function skillTongue(skill) {
  if (skill && (skill.tongue === "yue" || skill.tongue === "cmn")) return skill.tongue;
  if (skill && String(skill.group || "").includes("粤")) return "yue";
  return "cmn";
}

function defaultTightness(id) {
  return id === "yue" ? "strict" : "wide";
}

function craftHint() {
  const tongue = lyricState.tongue === "yue" ? "yue" : "cmn";
  const strict = lyricState.tightness === "strict";
  const skill = lyricState.skills.find((item) => item.id === lyricState.skillId);
  const native = skill ? skillTongue(skill) : "";
  const lead = skill && native !== tongue
    ? `${skill.name}惯写${native === "yue" ? "粤语" : "国语"}。这首按${tongue === "yue" ? "粤语" : "国语"}押。`
    : "";
  const rule = tongue === "yue"
    ? (strict
      ? "粤语按粤音韵母押严：韵腹和韵尾都要一致，-m、-n、-ng 各押各的。"
      : "粤语按粤音韵母押宽：韵尾相同即可，韵腹长短可以通。")
    : (strict
      ? "国语押严：韵母要一致。in 不跟 en，ang 不跟 eng。"
      : "国语按十三辙押宽：同辙即可。心和深都算人辰。");
  const spoken = lyricState.register === "spoken";
  const voice = spoken && tongue === "yue"
    ? "语体是口语：可以写唔、咗、佢、嘅、啲、冇、喺。"
    : spoken
      ? "语体是口语：用普通话白话，像说话。"
      : tongue === "yue"
        ? "语体是书面：不要写唔、咗、佢、嘅、啲、冇、喺。"
        : "语体是书面：用能唱的书面语。";
  return lead + rule + voice;
}

function paintCraft(resetRhyme) {
  const tongue = lyricState.tongue === "yue" ? "yue" : "cmn";
  lyricState.tongue = tongue;
  if (lyricState.tightness !== "strict" && lyricState.tightness !== "wide") {
    lyricState.tightness = defaultTightness(tongue);
  }
  if (lyricState.register !== "spoken" && lyricState.register !== "written") {
    lyricState.register = "written";
  }
  const tightness = lyricState.controls?.tightness?.length
    ? lyricState.controls.tightness
    : [{ id: "wide", name: "宽" }, { id: "strict", name: "严" }];
  const named = lyricState.controls?.registers || [];
  const registers = [
    { id: "spoken", name: "口语" },
    { id: "written", name: "书面" },
  ].map((item) => named.find((row) => row.id === item.id) || item);
  $("lyric-tongue").innerHTML = tongueChoices().map((item) => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join("");
  $("lyric-tongue").value = tongue;
  $("lyric-tightness").innerHTML = tightness.map((item) => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join("");
  $("lyric-tightness").value = lyricState.tightness;
  $("lyric-register").innerHTML = registers.map((item) => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join("");
  $("lyric-register").value = lyricState.register;
  const rhymes = lyricState.controls?.rhymes?.[tongue] || [];
  const rhyme = $("lyric-rhyme");
  const previous = resetRhyme ? "follow" : (rhyme.value || "follow");
  rhyme.innerHTML = rhymes.map((item) => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join("");
  rhyme.value = rhymes.some((item) => item.id === previous) ? previous : (rhymes[0]?.id || "");
  $("rhyme-label").textContent = tongue === "yue" ? "粤语韵脚" : "十三辙韵脚";
  $("lyric-tongue-hint").textContent = craftHint();
}

function applyTongue(id) {
  lyricState.tongue = id === "yue" ? "yue" : "cmn";
  lyricState.tightness = defaultTightness(lyricState.tongue);
  paintCraft(true);
}

function adoptCraft(data) {
  if (!data) return;
  if (data.tongue === "yue" || data.tongue === "cmn") lyricState.tongue = data.tongue;
  if (data.tightness === "strict" || data.tightness === "wide") lyricState.tightness = data.tightness;
  if (data.register === "spoken" || data.register === "written") lyricState.register = data.register;
  paintCraft(false);
  if (data.skillId && data.skillId !== lyricState.skillId) {
    const skill = lyricState.skills.find((item) => item.id === data.skillId);
    if (skill) {
      lyricState.skillId = skill.id;
      fillSkillStyles(skill.styles, data.styleId);
      renderLyricists();
    }
  }
  if (data.rhymeId && [...$("lyric-rhyme").options].some((item) => item.value === data.rhymeId)) {
    $("lyric-rhyme").value = data.rhymeId;
  }
}

function fillOriginalControls() {
  $("lyric-style").innerHTML = `<option value="">原词曲风</option>`;
  paintCraft(false);
}

function selectSkill(id, announce) {
  if (!id || id === "original") {
    lyricState.skillId = "";
    fillOriginalControls();
    renderLyricists();
    if (announce) toast("已回到原词作者风格");
    return;
  }
  const skill = lyricState.skills.find((item) => item.id === id);
  if (!skill) return;
  const changed = lyricState.skillId !== id;
  lyricState.skillId = id;
  fillSkillStyles(skill.styles, "all");
  if (changed) applyTongue(skillTongue(skill));
  else paintCraft(false);
  renderLyricists();
  if (announce) toast(`已选定${skill.name}`);
}

function styleRows(styles) {
  const rows = Array.isArray(styles) ? styles.filter((item) => item && item.id) : [];
  if (rows.length && !rows.some((item) => item.id === "all")) {
    rows.unshift({ id: "all", name: "全部风格" });
  }
  return rows;
}

function fillSkillStyles(styles, preferred) {
  const rows = styleRows(styles);
  const select = $("lyric-style");
  select.innerHTML = rows.map((style) => `<option value="${esc(style.id)}">${esc(style.name)}</option>`).join("");
  const want = preferred && rows.some((item) => item.id === preferred) ? preferred : "all";
  if ([...select.options].some((item) => item.value === want)) select.value = want;
}

function foldFind(value) {
  return String(value || "").toLowerCase().replace(/\s+/g, "");
}

function markHit(value, query) {
  const text = String(value || "");
  const needle = String(query || "").trim();
  const safe = esc(text);
  if (!needle) return safe;
  const at = text.toLowerCase().indexOf(needle.toLowerCase());
  if (at < 0) return safe;
  return `${esc(text.slice(0, at))}<mark>${esc(text.slice(at, at + needle.length))}</mark>${esc(text.slice(at + needle.length))}`;
}

function skillByName(name) {
  const key = foldFind(name);
  return lyricState.skills.find((skill) => foldFind(skill.name) === key) || null;
}

function writtenCount(name, fallback) {
  const stored = lyricState.written?.[name];
  return stored || fallback || 0;
}

function lyricistRoster() {
  const seen = new Set();
  const rows = lyricState.chartLyricists.map((person) => {
    const songs = person.songs || [];
    seen.add(foldFind(person.name));
    return {
      person: { ...person, count: writtenCount(person.name, person.count || songs.length) },
      songs,
    };
  });
  for (const skill of lyricState.skills) {
    const key = foldFind(skill.name);
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      person: { name: skill.name, count: writtenCount(skill.name, skill.corpusCount || 0), songs: [] },
      songs: [],
    });
  }
  rows.sort((a, b) => (b.person.count - a.person.count) || String(a.person.name).localeCompare(String(b.person.name), "zh"));
  return rows;
}

function visibleLyricists() {
  const roster = lyricistRoster();
  const needle = foldFind(lyricState.lyricistQuery);
  if (!needle) return roster;
  const rows = [];
  for (const row of roster) {
    const songs = row.songs || [];
    if (foldFind(row.person.name).includes(needle)) {
      rows.push(row);
      continue;
    }
    const matched = songs.filter((song) => foldFind(song.title).includes(needle));
    if (matched.length) rows.push({ person: row.person, songs: matched });
  }
  return rows;
}

function lyricistSongsHtml(name, songs, query) {
  const all = songs || [];
  if (!all.length) return "";
  const open = lyricState.expandedLyricists.has(name);
  const shown = open ? all : all.slice(0, 3);
  const songHtml = shown.map((song) => `<p class="lyricist-song">${markHit(song.title, query)} · ${esc(song.artist || "")}</p>`).join("");
  const toggle = all.length > 3
    ? `<button type="button" data-lyricist-more="${esc(name)}" class="lyricist-more">${open ? "收起" : "展开全部"}</button>`
    : "";
  return `<div class="lyricist-songs">${songHtml}${toggle}</div>`;
}

function renderLyricists(resetScroll) {
  const list = $("lyricist-list");
  const scroll = resetScroll ? 0 : list.scrollTop;
  const query = String(lyricState.lyricistQuery || "").trim();
  const original = `<div class="lyricist-card px-2.5 py-1.5 rounded-lg ${lyricState.skillId ? "" : "active"}" data-pick-skill="original">
      <span class="text-[13px] font-bold text-slate-900 leading-tight">原词作者风格</span>
      <p class="lyricist-summary text-xs text-slate-500 leading-snug mt-0.5">不换词人。改词时保持这首歌现在的口吻。</p>
    </div>`;
  if (!lyricState.chartLyricists.length) {
    const count = $("lyricist-count");
    if (count) count.textContent = lyricState.skills.length ? `${lyricState.skills.length} 位已提炼写法` : "";
    list.innerHTML = original + lyricState.skills.map((skill) => {
      const ready = skill.status === "ready" && skill.styles?.length;
      const active = skill.id === lyricState.skillId ? "active" : "";
      return `<div class="lyricist-card px-2.5 py-1.5 rounded-lg ${active}" data-pick-skill="${esc(skill.id)}">
        <span class="text-[13px] font-bold text-slate-900 leading-tight">${esc(skill.name)}</span>
        <p class="lyricist-summary text-xs text-slate-500 leading-snug mt-0.5">${esc(skill.summary || skill.group || "")}</p>
        ${ready ? `<button type="button" data-restyle="${esc(skill.id)}" class="mt-0.5 text-xs text-orange-600 font-bold leading-tight hover:underline">按此词人风格重构 →</button>` : `<p class="mt-0.5 text-xs text-slate-400 leading-tight">写法还没提炼完</p>`}
      </div>`;
    }).join("");
    list.scrollTop = scroll;
    return;
  }
  const rows = visibleLyricists();
  const count = $("lyricist-count");
  if (count) {
    count.textContent = query
      ? `找到 ${rows.length} 位`
      : `${lyricistRoster().length} 位，按做词歌曲数`;
  }
  const cards = rows.map(({ person, songs }) => {
    const skill = skillByName(person.name);
    const ready = skill && skill.status === "ready" && skill.styles?.length;
    const active = skill && skill.id === lyricState.skillId ? "active" : "";
    const pick = skill ? ` data-pick-skill="${esc(skill.id)}"` : "";
    return `<div class="lyricist-card${skill ? "" : " catalog"} px-2.5 py-1.5 rounded-lg ${active}"${pick}>
      <div class="flex items-baseline justify-between gap-2">
        <span class="text-[13px] font-bold text-slate-900 leading-tight">${markHit(person.name, query)}</span>
        <span class="shrink-0 text-[11px] text-slate-400">${person.count || songs.length} 首</span>
      </div>
      ${skill?.summary ? `<p class="lyricist-summary text-xs text-slate-500 leading-snug mt-0.5">${esc(skill.summary)}</p>` : ""}
      ${lyricistSongsHtml(person.name, songs, query)}
      ${ready ? `<button type="button" data-restyle="${esc(skill.id)}" class="mt-0.5 text-xs text-orange-600 font-bold leading-tight hover:underline">按此词人风格重构 →</button>` : ""}
    </div>`;
  }).join("");
  const empty = query && !rows.length ? `<p class="text-[11px] text-slate-400 px-1">没有这位词作者，也没有这首歌。</p>` : "";
  list.innerHTML = original + cards + empty;
  list.scrollTop = scroll;
}

async function restyleWithSkill(id) {
  selectSkill(id, false);
  if (busy) return;
  if (!checkAndDeduct(10)) return;
  const skill = lyricState.skills.find((item) => item.id === id);
  const name = skill?.name || "这位词作者";
  const current = $("lyric-main-editor").value.trim();
  const message = current ? `用${name}的笔法改左边这首。` : `用${name}的笔法写一首。`;
  busy = true;
  pushChat("user", `按${name}的风格重构`);
  lyricState.history.push({ role: "user", content: message });
  const pending = pushChat("assistant", "正在写。");
  try {
    const data = await lyricPost("/api/lyric/chat", craftPayload({
      message,
      lyric: toLyricMaster(current),
      history: lyricState.history.slice(-8),
    }));
    adoptCraft(data);
    if (data.lyric) applyLyric(data);
    const reply = data.reply || "";
    fillChat(pending, reply);
    lyricState.history.push({ role: "assistant", content: reply });
  } catch (error) {
    refundUnlessSynced(error);
    fillChat(pending, error.message || "重构失败");
  } finally {
    busy = false;
  }
}

async function sendLyricChat() {
  const input = $("ai-command-input");
  const message = input.value.trim();
  if (!message || busy) return;
  if (!checkAndDeduct(10)) return;
  busy = true;
  input.value = "";
  pushChat("user", message);
  lyricState.history.push({ role: "user", content: message });
  const pending = pushChat("assistant", "正在写。");
  try {
    const data = await lyricPost("/api/lyric/chat", craftPayload({
      message,
      lyric: toLyricMaster($("lyric-main-editor").value),
      history: lyricState.history.slice(-8),
    }));
    adoptCraft(data);
    if (data.lyric) applyLyric(data);
    let reply = data.reply || "";
    if (data.analyze?.song) {
      fillChat(pending, `正在分析《${data.analyze.song}》的曲风。`);
      try {
        await runGenerate({
          song: data.analyze.song,
          artist: data.analyze.artist || "",
          direction: "只按这首参考歌本身的公开听感写提示词，不要套用页面上预先点亮的默认标签",
          lyrics: "",
          clearStyle: true,
          buttons: [],
          busyLabel: "分析中",
          idleLabel: "分析这首歌的提示词",
          working: `正在按《${data.analyze.song}》的听感写提示词…`,
          done: `已按《${data.analyze.song}》写好曲风`,
          fromAssistant: true,
          keepTitle: Boolean(data.lyric),
        });
        const style = $("style-text-content").value.trim();
        const notes = $("composer-notes").textContent.trim();
        const heard = [`《${data.analyze.song}》的曲风已经写进作曲大师。`, style, notes].filter(Boolean).join("\n");
        reply = [reply, heard].filter(Boolean).join("\n\n");
      } catch (error) {
        reply = [reply, error.message || "曲风没分析成。"].filter(Boolean).join("\n");
      }
    }
    fillChat(pending, reply);
    lyricState.history.push({ role: "assistant", content: reply });
  } catch (error) {
    refundUnlessSynced(error);
    fillChat(pending, error.message || "改词失败");
  } finally {
    busy = false;
  }
}

function craftPayload(extra) {
  return {
    skillId: lyricState.skillId,
    tongue: lyricState.tongue === "yue" ? "yue" : "cmn",
    scheme: "chorus",
    structure: "standard",
    length: "mid",
    tightness: lyricState.tightness === "strict" ? "strict" : "wide",
    register: lyricState.register === "spoken" ? "spoken" : "written",
    rhymeId: $("lyric-rhyme").value || "follow",
    hook: "head",
    person: "any",
    when: "any",
    theme: $("lyric-theme-input").value.trim(),
    styleId: $("lyric-style").value,
    techniqueIds: [],
    golden: lyricState.golden || "",
    seed: Date.now(),
    engine: settings.provider,
    model: settings.model,
    api: settings.provider === "bailian" ? bailianApi() : undefined,
    ...extra,
  };
}

async function lyricPost(path, body) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  const synced = Number.isFinite(Number(data.credits));
  if (synced) applyServerCredits(data.credits);
  if (!response.ok || data.error) {
    const error = new Error(data.error || "作词接口失败");
    error.status = response.status;
    error.syncedCredits = synced;
    if (/请先登录/.test(error.message)) requireAccount(error.message);
    throw error;
  }
  return data;
}

function refundUnlessSynced(error, amount = 10) {
  if (error?.syncedCredits) return;
  refund(amount);
}

function sungLines(text) {
  return String(text || "").split("\n").map((line) => line.trim()).filter((line) => line && !/^\[[^\]]+\]$/.test(line) && !/^《.+》$/.test(line));
}

function isGoldenDraft() {
  const lines = sungLines($("lyric-main-editor").value);
  const golden = $("lyric-golden").value.trim();
  return lines.length === 1 && Boolean(golden) && lines[0] === golden;
}

function lyricBrought() {
  return lyricState.brought && sungLines($("lyric-main-editor").value).length > 0;
}

function paintSpark() {
  const spark = $("lyric-spark");
  if (!spark) return;
  const show = !lyricBrought();
  spark.classList.toggle("hidden", !show);
  $("lyric-main-editor").placeholder = show
    ? "歌词框是空的。先出一句，再扩写一段或扩写整首。"
    : "这首是从作曲大师带过来的。要改词，直接跟右边助手说。";
  paintSparkBusy();
}

function paintSparkBusy() {
  const roll = $("lyric-golden-roll");
  const section = $("lyric-expand-section");
  const song = $("lyric-expand-song");
  if (!roll || !section || !song) return;
  roll.disabled = busy;
  section.disabled = busy;
  song.disabled = busy;
  roll.textContent = busy && lyricState.busyAction === "golden" ? "在写…" : "出一句";
  section.textContent = busy && lyricState.busyAction === "section" ? "在扩…" : "扩写一段";
  song.textContent = busy && lyricState.busyAction === "song" ? "在铺…" : "扩写整首";
}

function requireLyricist() {
  if (!lyricState.skillId) {
    toast("先点一位词人");
    return false;
  }
  const skill = lyricState.skills.find((item) => item.id === lyricState.skillId);
  if (!skill || skill.status !== "ready" || !skill.styles?.length) {
    toast("这位词人的写法还没提炼完");
    return false;
  }
  return true;
}

function currentStyleId() {
  const select = $("lyric-style");
  if (select.value) return select.value;
  const option = [...select.options].find((item) => item.value);
  if (!option) return "";
  select.value = option.value;
  return option.value;
}

function syncGoldenDraft(line, flash) {
  if (lyricBrought()) return;
  const text = String(line || "").trim();
  const editor = $("lyric-main-editor");
  const existing = sungLines(editor.value);
  const editable = !existing.length || (lyricState.draft && existing.length === 1);
  if (!editable) return;
  if (!text) {
    if (!existing.length) return;
    editor.value = "";
    lyricState.committed = "";
    lyricState.draft = false;
    pushLyricToComposer();
    paintSpark();
    return;
  }
  const next = `[Chorus]\n${text}\n`;
  if (editor.value === next) {
    lyricState.draft = true;
    return;
  }
  editor.value = next;
  lyricState.committed = next;
  lyricState.draft = true;
  lyricState.brought = false;
  pushLyricToComposer();
  paintRollback();
  if (flash) {
    editor.classList.remove("lyric-flash");
    void editor.offsetWidth;
    editor.classList.add("lyric-flash");
  }
  setLyricMode("edit");
  paintSpark();
}

function sectionKindFromTag(tag) {
  const name = String(tag || "").replace(/[\[\]]/g, "");
  if (/chorus|副歌/i.test(name)) return "副歌";
  if (/bridge|桥/i.test(name)) return "桥段";
  if (/verse|主歌|pre-chorus/i.test(name)) return "主歌";
  return "";
}

function sunoTag(kind) {
  if (kind === "主歌") return "[Verse]";
  if (kind === "桥段") return "[Bridge]";
  return "[Chorus]";
}

function lyricBlocks(text) {
  const blocks = [];
  let current = null;
  String(text || "").split("\n").forEach((line) => {
    if (/^\s*\[[^\]]+\]\s*$/.test(line)) {
      current = { tag: line.trim(), lines: [] };
      blocks.push(current);
      return;
    }
    if (!current) {
      if (!line.trim()) return;
      current = { tag: "[Chorus]", lines: [line] };
      blocks.push(current);
      return;
    }
    current.lines.push(line);
  });
  return blocks;
}

function blockIndexAtCursor(text, cursor) {
  const lines = String(text || "").split("\n");
  let at = 0;
  let lineNo = 0;
  for (let i = 0; i < lines.length; i += 1) {
    at += lines[i].length + 1;
    lineNo = i;
    if (cursor <= at) break;
  }
  let block = -1;
  for (let i = 0; i <= lineNo && i < lines.length; i += 1) {
    if (/^\s*\[[^\]]+\]\s*$/.test(lines[i])) block += 1;
  }
  return block;
}

function blocksToText(blocks) {
  const body = blocks.map((block) => {
    const lines = block.lines.join("\n").replace(/\s+$/, "");
    return `${block.tag}\n${lines}`.trimEnd();
  }).filter(Boolean).join("\n\n");
  return body ? `${body}\n` : "";
}

function takeSectionLines(lyric, kind, golden) {
  const blocks = lyricBlocks(toSuno(String(lyric || "")));
  const matches = blocks.filter((block) => sectionKindFromTag(block.tag) === kind);
  const pool = matches.length ? matches : blocks;
  const hit = pool.find((block) => golden && block.lines.some((line) => line.trim() === golden)) || pool[0];
  if (!hit) return [];
  const lines = hit.lines.map((line) => line.trim()).filter((line) => line && !/^\[[^\]]+\]$/.test(line));
  if (kind === "副歌" && golden && !lines.includes(golden)) lines.unshift(golden);
  return lines;
}

function writeEditor(next) {
  const editor = $("lyric-main-editor");
  if (next === editor.value) return false;
  clearTimeout(lyricState.editTimer);
  flushLyricHistory();
  rememberRevision(editor.value);
  editor.value = next;
  lyricState.committed = next;
  lyricState.draft = isGoldenDraft();
  pushLyricToComposer();
  paintRollback();
  renderRevision();
  editor.classList.remove("lyric-flash");
  void editor.offsetWidth;
  editor.classList.add("lyric-flash");
  setLyricMode("edit");
  paintSpark();
  return true;
}

async function rollGolden() {
  if (busy) return;
  if (!requireLyricist()) return;
  const current = $("lyric-golden").value.trim();
  lyricState.golden = current;
  busy = true;
  lyricState.busyAction = "golden";
  paintSparkBusy();
  try {
    const data = await lyricPost("/api/lyric/golden", craftPayload({ golden: current }));
    const line = String(data.line || "").trim();
    if (!line) throw new Error("没有写出金句");
    $("lyric-golden").value = line;
    lyricState.golden = line;
    $("lyric-golden-sense").textContent = String(data.sense || "").split("\n").find((row) => row.trim()) || "";
    if (data.styleId && [...$("lyric-style").options].some((item) => item.value === data.styleId)) {
      $("lyric-style").value = data.styleId;
    }
    syncGoldenDraft(line, true);
    toast("已出一句金句");
  } catch (error) {
    toast(error.message || "金句没写成");
  } finally {
    busy = false;
    lyricState.busyAction = "";
    paintSparkBusy();
  }
}

async function expandSection() {
  if (busy) return;
  if (!requireLyricist()) return;
  const golden = $("lyric-golden").value.trim();
  const editor = $("lyric-main-editor");
  const source = editor.value;
  const hasSong = sungLines(source).length > 0 && !isGoldenDraft();
  let kind = "副歌";
  if (hasSong) {
    const blocks = lyricBlocks(source);
    const index = blockIndexAtCursor(source, editor.selectionStart || 0);
    kind = sectionKindFromTag(blocks[index]?.tag) || "副歌";
  }
  if (!hasSong && !golden) {
    toast("先出一句，或自己写一句");
    return;
  }
  if (!checkAndDeduct(10)) return;
  if (!hasSong && golden) syncGoldenDraft(golden, false);
  const message = [
    `只扩写${kind}这一段，写成四句。`,
    golden && kind === "副歌" ? `其中一句必须原样保留：「${golden}」。` : "已有的句子保留，不够的补上。",
    "不要改其他段落，也不要新增段落。",
    "新句接着这一段往下写。",
  ].join("");
  busy = true;
  lyricState.busyAction = "section";
  paintSparkBusy();
  pushChat("user", `扩写${kind}`);
  lyricState.history.push({ role: "user", content: message });
  const pending = pushChat("assistant", "正在扩这一段。");
  try {
    const data = await lyricPost("/api/lyric/chat", craftPayload({
      message,
      lyric: toLyricMaster($("lyric-main-editor").value),
      history: lyricState.history.slice(-8),
      golden,
    }));
    const lines = takeSectionLines(data.lyric, kind, kind === "副歌" ? golden : "");
    if (lines.length < 2) throw new Error(data.reply || "这段没有扩开");
    const blocks = lyricBlocks($("lyric-main-editor").value);
    let index = hasSong ? blockIndexAtCursor(source, editor.selectionStart || 0) : 0;
    if (index < 0 || sectionKindFromTag(blocks[index]?.tag) !== kind) {
      index = blocks.findIndex((block) => sectionKindFromTag(block.tag) === kind);
    }
    if (index < 0) blocks.push({ tag: sunoTag(kind), lines });
    else blocks[index] = { tag: blocks[index].tag || sunoTag(kind), lines };
    writeEditor(blocksToText(blocks));
    lyricState.draft = false;
    const reply = data.reply || `已把${kind}扩成一段。`;
    fillChat(pending, reply);
    lyricState.history.push({ role: "assistant", content: reply });
    toast(`已扩写${kind}`);
  } catch (error) {
    refundUnlessSynced(error);
    fillChat(pending, error.message || "这段没扩开");
  } finally {
    busy = false;
    lyricState.busyAction = "";
    paintSparkBusy();
  }
}

async function expandSong() {
  if (busy) return;
  if (!requireLyricist()) return;
  const golden = $("lyric-golden").value.trim();
  if (!golden) {
    toast("先出一句，或自己写一句");
    return;
  }
  const styleId = currentStyleId() || "all";
  if (!checkAndDeduct(10)) return;
  busy = true;
  lyricState.busyAction = "song";
  paintSparkBusy();
  try {
    const data = await lyricPost("/api/lyric/expand", craftPayload({ golden, styleId }));
    lyricState.draft = false;
    lyricState.brought = false;
    adoptCraft(data);
    applyLyric(data);
    if (data.reply) {
      pushChat("assistant", data.reply);
      lyricState.history.push({ role: "assistant", content: data.reply });
    }
    toast("已扩成整首");
  } catch (error) {
    refundUnlessSynced(error);
    toast(error.message || "整首没写成");
  } finally {
    busy = false;
    lyricState.busyAction = "";
    paintSparkBusy();
  }
}

function applyLyric(data) {
  if (data.golden) {
    lyricState.golden = data.golden;
    $("lyric-golden").value = data.golden;
  }
  let body = String(data.lyric || "");
  const titleMatch = body.match(/^《([^》]+)》\s*/);
  let title = data.title || "";
  if (titleMatch) {
    title = title || titleMatch[1];
    body = body.slice(titleMatch[0].length).trim();
  }
  if (title) $("lyric-title-input").value = title;
  if (body) {
    const editor = $("lyric-main-editor");
    const before = editor.value;
    const next = toSuno(body);
    if (next !== before) {
      clearTimeout(lyricState.editTimer);
      flushLyricHistory();
      rememberRevision(editor.value);
      editor.value = next;
      lyricState.committed = next;
      pushLyricToComposer();
      paintRollback();
      renderRevision();
      editor.classList.remove("lyric-flash");
      void editor.offsetWidth;
      editor.classList.add("lyric-flash");
      setLyricMode("edit");
    }
    lyricState.draft = isGoldenDraft();
    if (!sungLines(editor.value).length) lyricState.brought = false;
    paintSpark();
  }
}

function rememberRevision(before) {
  if (lyricState.versions[lyricState.versions.length - 1] === before) {
    lyricState.revisionCursor = lyricState.versions.length - 1;
    return;
  }
  lyricState.versions.push(before);
  if (lyricState.versions.length > 20) lyricState.versions.shift();
  lyricState.revisionCursor = lyricState.versions.length - 1;
}

function rollbackLyric() {
  clearTimeout(lyricState.editTimer);
  flushLyricHistory();
  const editor = $("lyric-main-editor");
  if (!lyricState.versions.length) {
    paintRollback();
    toast("没有上一版");
    return;
  }
  const previous = lyricState.versions.pop();
  editor.value = previous;
  lyricState.committed = previous;
  lyricState.revisionCursor = Math.max(0, lyricState.versions.length - 1);
  if (!sungLines(previous).length) lyricState.brought = false;
  lyricState.draft = isGoldenDraft();
  pushLyricToComposer();
  renderRevision();
  setLyricMode("edit");
  paintRollback();
  paintSpark();
  toast("已回到上一版");
}

function revisionPair() {
  const versions = lyricState.versions;
  if (!versions.length) return null;
  const cursor = Math.max(0, Math.min(lyricState.revisionCursor, versions.length - 1));
  lyricState.revisionCursor = cursor;
  const before = versions[cursor];
  const after = cursor === versions.length - 1 ? $("lyric-main-editor").value : versions[cursor + 1];
  return { before, after, cursor, latest: cursor === versions.length - 1 };
}

function lineDiff(before, after) {
  const oldLines = String(before || "").split(/\n/);
  const newLines = String(after || "").split(/\n/);
  const rows = oldLines.length;
  const cols = newLines.length;
  const next = Array.from({ length: rows + 1 }, () => Array(cols + 1).fill(0));
  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = cols - 1; j >= 0; j -= 1) {
      next[i][j] = oldLines[i] === newLines[j] ? next[i + 1][j + 1] + 1 : Math.max(next[i + 1][j], next[i][j + 1]);
    }
  }
  const out = [];
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (oldLines[i] === newLines[j]) {
      out.push({ type: "same", text: oldLines[i] });
      i += 1;
      j += 1;
    } else if (next[i + 1][j] >= next[i][j + 1]) {
      out.push({ type: "del", text: oldLines[i] });
      i += 1;
    } else {
      out.push({ type: "add", text: newLines[j] });
      j += 1;
    }
  }
  while (i < rows) out.push({ type: "del", text: oldLines[i++] });
  while (j < cols) out.push({ type: "add", text: newLines[j++] });
  return out;
}

function renderRevision() {
  const hint = $("lyric-revision-hint");
  const bar = $("lyric-revision-bar");
  const note = $("lyric-revision-note");
  const pane = $("lyric-revision");
  const pair = revisionPair();
  if (!pair) {
    hint.classList.add("hidden");
    bar.classList.add("hidden");
    pane.replaceChildren();
    const empty = document.createElement("p");
    empty.className = "px-3 text-sm text-slate-400";
    empty.textContent = "助手改完词之后，这里会标出删掉和新增的句子。";
    pane.appendChild(empty);
    return;
  }
  const diff = lineDiff(pair.before, pair.after);
  const removed = diff.filter((line) => line.type === "del" && line.text.trim()).length;
  const added = diff.filter((line) => line.type === "add" && line.text.trim()).length;
  const where = pair.latest ? "最近一次修改" : `第 ${pair.cursor + 1} 版`;
  hint.classList.remove("hidden");
  hint.textContent = "";
  const hintText = document.createTextNode(`${where}：删了 ${removed} 句，新增 ${added} 句。`);
  const look = document.createElement("button");
  look.type = "button";
  look.className = "ml-1 font-semibold text-slate-800 hover:underline";
  look.textContent = "看修订";
  look.addEventListener("click", () => setLyricMode("diff"));
  hint.append(hintText, look);
  bar.classList.remove("hidden");
  note.textContent = pair.latest ? "左边划掉的是改前，绿色是现在这版。" : "正在看更早的一版。恢复后会换回编辑台。";
  $("lyric-revision-older").disabled = pair.cursor === 0;
  $("lyric-revision-newer").disabled = pair.latest;
  $("lyric-revision-older").classList.toggle("opacity-40", pair.cursor === 0);
  $("lyric-revision-newer").classList.toggle("opacity-40", pair.latest);
  $("lyric-revision-restore").textContent = pair.latest ? "恢复改前" : "恢复这一版";
  pane.replaceChildren();
  diff.forEach((line) => {
    const row = document.createElement("div");
    row.className = `rev-line rev-${line.type}`;
    row.textContent = line.text.length ? line.text : " ";
    pane.appendChild(row);
  });
}

function setLyricMode(mode) {
  lyricState.lyricMode = mode === "diff" ? "diff" : "edit";
  const diff = lyricState.lyricMode === "diff";
  $("lyric-main-editor").classList.toggle("hidden", diff);
  $("lyric-revision").classList.toggle("hidden", !diff);
  $("lyric-mode-edit").classList.toggle("active", !diff);
  $("lyric-mode-diff").classList.toggle("active", diff);
  if (diff) renderRevision();
}

function stepRevision(step) {
  if (!lyricState.versions.length) return;
  lyricState.revisionCursor = Math.max(0, Math.min(lyricState.versions.length - 1, lyricState.revisionCursor + step));
  setLyricMode("diff");
}

function restoreViewedLyric() {
  const pair = revisionPair();
  if (!pair) return;
  const target = pair.latest ? pair.before : pair.after;
  const editor = $("lyric-main-editor");
  if (editor.value === target) return;
  clearTimeout(lyricState.editTimer);
  flushLyricHistory();
  rememberRevision(editor.value);
  editor.value = target;
  lyricState.committed = target;
  lyricState.revisionCursor = lyricState.versions.length - 1;
  if (!sungLines(target).length) lyricState.brought = false;
  lyricState.draft = isGoldenDraft();
  pushLyricToComposer();
  paintRollback();
  renderRevision();
  setLyricMode("edit");
  paintSpark();
  toast(pair.latest ? "已恢复改前的一版" : "已恢复这一版");
}

function toSuno(text) {
  let verse = 0;
  return text
    .replace(/\[主歌\]/g, () => `[Verse ${++verse}]`)
    .replace(/\[副歌\]/g, "[Chorus]")
    .replace(/\[桥段\]/g, "[Bridge]");
}

function toLyricMaster(text) {
  return text
    .replace(/\[Verse(?:\s*\d+)?\]/gi, "[主歌]")
    .replace(/\[Pre-Chorus\]/gi, "[主歌]")
    .replace(/\[Chorus(?:\s*\d+)?\]/gi, "[副歌]")
    .replace(/\[Bridge\]/gi, "[桥段]");
}

function appendMetatag(tag) {
  const editor = $("lyric-main-editor");
  clearTimeout(lyricState.editTimer);
  flushLyricHistory();
  const at = editor.selectionStart || editor.value.length;
  const next = `${editor.value.slice(0, at)}\n${tag}\n${editor.value.slice(at)}`;
  if (next !== editor.value) {
    rememberRevision(editor.value);
    editor.value = next;
    lyricState.committed = next;
    pushLyricToComposer();
    paintRollback();
  }
  editor.focus();
}

function formatLyric() {
  const editor = $("lyric-main-editor");
  clearTimeout(lyricState.editTimer);
  flushLyricHistory();
  const next = editor.value.replace(/\n\s*\n\s*\n/g, "\n\n").trim();
  if (next !== editor.value) {
    rememberRevision(editor.value);
    editor.value = next;
    lyricState.committed = next;
    pushLyricToComposer();
    paintRollback();
  }
  toast("排版已收好");
}

function pushChat(role, text, thinking) {
  const node = document.createElement("div");
  node.className = role === "user"
    ? "p-2 rounded-lg bg-slate-100 text-slate-800 text-sm"
    : "p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 text-sm";
  fillChat(node, text, thinking, role);
  $("ai-chat-history").appendChild(node);
  $("ai-chat-history").scrollTop = $("ai-chat-history").scrollHeight;
  return node;
}

function fillChat(node, text, thinking) {
  node.replaceChildren();
  const steps = Array.isArray(thinking) ? thinking.map((line) => String(line || "").trim()).filter(Boolean) : [];
  if (steps.length) {
    const details = document.createElement("details");
    details.className = "think-block";
    details.open = true;
    const summary = document.createElement("summary");
    summary.textContent = "思考";
    details.appendChild(summary);
    const list = document.createElement("ul");
    steps.forEach((line) => {
      const item = document.createElement("li");
      item.textContent = line;
      list.appendChild(item);
    });
    details.appendChild(list);
    node.appendChild(details);
  }
  const body = document.createElement("div");
  body.textContent = text || "";
  node.appendChild(body);
}

function isGeminiModelId(id) {
  const key = String(id || "").trim();
  if (!key) return false;
  if (ENGINE_MODELS.gemini.some((item) => item.id === key)) return true;
  return /^gemini[-_]/.test(key);
}

function isBailianModelId(id) {
  const key = String(id || "").trim();
  if (!key || isGeminiModelId(key)) return false;
  return ENGINE_MODELS.bailian.some((item) => item.id === key) || /^[a-zA-Z0-9_./:-]{2,80}$/.test(key);
}

async function refreshEngineCatalog() {
  try {
    const data = await fetch("/api/engine").then((response) => response.json());
    if (Array.isArray(data.gemini) && data.gemini.length) ENGINE_MODELS.gemini = data.gemini;
    if (Array.isArray(data.bailian) && data.bailian.length) ENGINE_MODELS.bailian = data.bailian;
    fillModelSelects();
    reflectEngine();
  } catch {
    /* 用本地回退列表 */
  }
}

function modelOptionLabel(item) {
  return item.hint ? `${item.label} · ${item.hint}` : item.label;
}

function currentModelLabel() {
  const id = settings.model;
  const hit = [...ENGINE_MODELS.gemini, ...ENGINE_MODELS.bailian].find((item) => item.id === id);
  if (hit) return modelOptionLabel(hit);
  if (settings.provider === "bailian") return id || "百炼";
  return id || "Gemini";
}

function fillModelSelects() {
  const groups = new Map();
  for (const item of [...ENGINE_MODELS.gemini, ...ENGINE_MODELS.bailian]) {
    const group = item.group || "其他";
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(item);
  }
  const markup = [...groups.entries()].map(([group, items]) => (
    `<optgroup label="${group}">${items.map((item) => `<option value="${item.id}">${modelOptionLabel(item)}</option>`).join("")}</optgroup>`
  )).join("");
  MODEL_SELECT_IDS.forEach((id) => {
    const node = $(id);
    if (!node) return;
    node.innerHTML = markup;
  });
  syncModelSelects();
}

function syncModelSelects() {
  const value = settings.model;
  MODEL_SELECT_IDS.forEach((id) => {
    const node = $(id);
    if (!node) return;
    if (![...node.options].some((option) => option.value === value)) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      node.appendChild(option);
    }
    node.value = value;
  });
}

function applyModelChoice(rawId, { persist = false } = {}) {
  const id = String(rawId || "").trim();
  if (!id) return;
  if (isGeminiModelId(id)) {
    settings.provider = "gemini";
    settings.model = id;
    settings.geminiModel = id;
  } else {
    settings.provider = "bailian";
    settings.model = id;
    settings.bailianModel = id;
  }
  paintProviderToggle();
  syncModelSelects();
  reflectEngine();
  if (persist) localStorage.setItem("sunomaster-settings", JSON.stringify(settings));
}

function paintProviderToggle() {
  const gemini = settings.provider === "gemini";
  $("provider-gemini").className = `px-3 py-1 rounded-md ${gemini ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`;
  $("provider-bailian").className = `px-3 py-1 rounded-md ${gemini ? "text-slate-500" : "bg-white text-slate-900 shadow-sm"}`;
  $("bailian-fields").classList.toggle("hidden", gemini);
}

function enginePayload() {
  if (settings.provider !== "bailian") {
    return { provider: "gemini", engine: "gemini", model: settings.model || DEFAULT_GEMINI_MODEL };
  }
  if (!settings.apiKey) {
    return { provider: "bailian", engine: "bailian", model: settings.model || DEFAULT_BAILIAN_MODEL };
  }
  return {
    provider: "bailian",
    engine: "bailian",
    apiBase: settings.apiBase,
    apiKey: settings.apiKey,
    model: settings.model || DEFAULT_BAILIAN_MODEL,
  };
}

function bailianApi() {
  if (!settings.apiKey) return undefined;
  return { base: settings.apiBase, model: settings.model || DEFAULT_BAILIAN_MODEL, key: settings.apiKey };
}

function openSettings() {
  setProvider(settings.provider || "gemini");
  const own = Boolean(settings.apiKey);
  $("bailian-base").value = own ? settings.apiBase : "";
  $("bailian-model").value = own && settings.customBailianModel ? settings.customBailianModel : "";
  $("bailian-key").value = settings.apiKey || "";
  $("settings-note").textContent = "";
  syncModelSelects();
  $("settings-modal").classList.remove("hidden");
}

function setProvider(provider) {
  const next = provider === "bailian" ? "bailian" : "gemini";
  if (next === "gemini") {
    applyModelChoice(settings.geminiModel || DEFAULT_GEMINI_MODEL);
  } else {
    applyModelChoice(settings.bailianModel || DEFAULT_BAILIAN_MODEL);
  }
}

function saveSettings() {
  applyModelChoice($("settings-model")?.value || settings.model);
  if (settings.provider === "bailian") {
    settings.apiBase = $("bailian-base").value.trim();
    settings.apiKey = $("bailian-key").value.trim();
    const customModel = $("bailian-model").value.trim();
    settings.customBailianModel = customModel;
    if (customModel) {
      settings.model = customModel;
      settings.bailianModel = customModel;
    }
    const custom = settings.apiBase || customModel || settings.apiKey;
    if (custom && (!settings.apiBase || !settings.model || !settings.apiKey)) {
      $("settings-note").textContent = "自己的密钥要同时填地址、模型和密钥。三个都留空就用服务器上的。";
      $("settings-note").className = "text-[11px] text-red-600";
      return;
    }
  } else {
    settings.apiBase = settings.apiBase || "https://dashscope.aliyuncs.com/compatible-mode/v1";
    settings.apiKey = "";
    settings.customBailianModel = "";
  }
  localStorage.setItem("sunomaster-settings", JSON.stringify(settings));
  syncModelSelects();
  reflectEngine();
  $("settings-modal").classList.add("hidden");
  toast(settings.provider === "gemini" ? `已使用 ${currentModelLabel()}` : (settings.apiKey ? "已改用你自己的百炼密钥" : `已改用服务器百炼 · ${currentModelLabel()}`));
}

async function testEngine() {
  $("settings-note").textContent = "测试中…";
  $("settings-note").className = "text-[11px] text-slate-500";
  applyModelChoice($("settings-model")?.value || settings.model);
  const ownKey = $("bailian-key").value.trim();
  const customModel = $("bailian-model").value.trim();
  const payload = settings.provider !== "bailian"
    ? { provider: "gemini", model: settings.model || DEFAULT_GEMINI_MODEL }
    : ownKey
      ? {
        provider: "bailian",
        apiBase: $("bailian-base").value.trim(),
        apiKey: ownKey,
        model: customModel || settings.model || DEFAULT_BAILIAN_MODEL,
      }
      : { provider: "bailian", model: settings.model || DEFAULT_BAILIAN_MODEL };
  try {
    const response = await fetch("/api/ping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "连接失败");
    $("settings-note").textContent = "连接成功。";
    $("settings-note").className = "text-[11px] text-emerald-700";
  } catch (error) {
    $("settings-note").textContent = error.message || "连接失败";
    $("settings-note").className = "text-[11px] text-red-600";
  }
}

async function onKeyFile(event) {
  const file = event.target.files && event.target.files[0];
  event.target.value = "";
  if (!file) return;
  const fields = parseKeyFile(await file.text());
  const base = fields.openAiCompatible || fields.openaiCompatible || fields.base_url || fields.baseUrl || fields.apiHost || "";
  const key = fields.apiKey || fields.api_key || fields.apikey || "";
  if (base) $("bailian-base").value = /aliyuncs\.com/i.test(base) && !/compatible-mode/i.test(base) ? "https://dashscope.aliyuncs.com/compatible-mode/v1" : base;
  if (key) $("bailian-key").value = key;
  if (!$("bailian-model").value.trim()) $("bailian-model").value = settings.bailianModel || DEFAULT_BAILIAN_MODEL;
  applyModelChoice(settings.bailianModel || DEFAULT_BAILIAN_MODEL);
  $("settings-note").textContent = "已读入密钥文件，确认后保存。";
  $("settings-note").className = "text-[11px] text-emerald-700";
}

function parseKeyFile(text) {
  const source = String(text || "").replace(/^\uFEFF/, "").trim();
  if (!source) return {};
  if (source.startsWith("{")) return JSON.parse(source);
  const fields = {};
  for (const line of source.split(/\r?\n/)) {
    const comma = line.indexOf(",");
    const equals = line.indexOf("=");
    const splitAt = comma === -1 ? equals : equals === -1 ? comma : Math.min(comma, equals);
    if (splitAt <= 0) continue;
    const name = line.slice(0, splitAt).trim().replace(/^"|"$/g, "");
    const value = line.slice(splitAt + 1).trim().replace(/^"|"$/g, "");
    if (name && !(name in fields)) fields[name] = value;
  }
  return fields;
}

function loadSettings() {
  const blank = {
    provider: "gemini",
    apiBase: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: DEFAULT_GEMINI_MODEL,
    geminiModel: DEFAULT_GEMINI_MODEL,
    bailianModel: DEFAULT_BAILIAN_MODEL,
    customBailianModel: "",
    apiKey: "",
  };
  try {
    const saved = JSON.parse(localStorage.getItem("sunomaster-settings") || "{}");
    const provider = saved.provider === "bailian" ? "bailian" : "gemini";
    let model = String(saved.model || "").trim();
    let geminiModel = String(saved.geminiModel || "").trim();
    let bailianModel = String(saved.bailianModel || "").trim();
    if (!isGeminiModelId(geminiModel)) {
      geminiModel = isGeminiModelId(model) ? model : DEFAULT_GEMINI_MODEL;
    }
    if (!bailianModel) {
      bailianModel = (!isGeminiModelId(model) && model) ? model : DEFAULT_BAILIAN_MODEL;
    }
    if (provider === "gemini") {
      if (!isGeminiModelId(model)) model = geminiModel;
    } else if (!model) {
      model = bailianModel;
    }
    return {
      provider,
      apiBase: saved.apiBase || blank.apiBase,
      model,
      geminiModel,
      bailianModel,
      customBailianModel: String(saved.customBailianModel || "").trim(),
      apiKey: saved.apiKey || "",
    };
  } catch {
    return blank;
  }
}

function reflectEngine() {
  const short = settings.provider === "bailian" ? "百炼" : "Gemini";
  $("engine-label").textContent = short;
  $("account-engine-label").textContent = short;
  if ($("package-engine")) $("package-engine").textContent = currentModelLabel();
  syncModelSelects();
  paintProviderToggle();
}

function openSuno(style, lyrics) {
  $("suno-style-preview").textContent = style || "（还没有 Style）";
  $("suno-exclude-preview").textContent = $("exclude-text-content").value.trim() || "（还没有 Exclude）";
  $("suno-lyric-preview").textContent = lyrics || "（还没有歌词）";
  $("suno-modal").classList.remove("hidden");
}

const MAESTRO_PROMPTS = [
  "最近哪首歌上升最快？",
  "最近抖音有什么热歌？",
  "按《告白气球》的感觉写一首，男声，国语",
  "有哪些潜力歌还没进热歌前十？",
  "做完这首要发行，还差什么？",
  "做一首风格类似《晴天》的歌，女声",
  "模仿方文山写一首关于夏天的词，女声",
  "用林夕的笔法写一首粤语歌，主题是离别",
];
let maestroCommunity = [];
let maestroPromptsAt = 0;

function maestroKey() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function blankMaestroChat() {
  return { id: maestroKey(), title: "新对话", updated: Date.now(), messages: [], brief: {}, askCount: 0 };
}

function loadMaestro() {
  try {
    const saved = JSON.parse(localStorage.getItem("sunomaster-maestro") || "");
    if (saved && Array.isArray(saved.chats) && saved.chats.length) {
      const chats = saved.chats.slice(0, 40).map((chat) => ({
        id: String(chat.id || maestroKey()),
        title: String(chat.title || "新对话").slice(0, 24),
        updated: Number(chat.updated) || Date.now(),
        messages: Array.isArray(chat.messages) ? chat.messages.filter((item) => !item.pending).slice(-40).map((item) => (
          item?.hum ? { ...item, hum: humNote(item.hum) } : item
        )) : [],
        brief: chat.brief && typeof chat.brief === "object" ? chat.brief : {},
        askCount: Number(chat.askCount) || 0,
        hum: humNote(chat.hum),
        song: songNote(chat.song),
      }));
      const activeId = chats.some((chat) => chat.id === saved.activeId) ? saved.activeId : chats[0].id;
      return { activeId, chats };
    }
  } catch { /* 旧记录读不出来就重新开 */ }
  const chat = blankMaestroChat();
  return { activeId: chat.id, chats: [chat] };
}

let maestro = loadMaestro();
let maestroBusy = false;
let maestroHum = null;
let maestroSong = null;
let maestroHumRole = "vocal";
let maestroRecorder = null;
let maestroRecordChunks = [];
let maestroRecordTimer = 0;
let maestroRecordStarted = 0;
let maestroHumUrl = "";
let maestroSongUrl = "";
let maestroMicDiscard = false;
const MAESTRO_HUM_LIMIT = 90;

function activeMaestro() {
  return maestro.chats.find((chat) => chat.id === maestro.activeId) || maestro.chats[0];
}

function saveMaestro() {
  try {
    const chats = maestro.chats.slice(0, 40).map((chat) => ({
      ...chat,
      hum: humNote(chat.hum),
      song: songNote(chat.song),
      messages: chat.messages.filter((item) => !item.pending).slice(-40).map((item) => {
        const next = item?.hum ? { ...item, hum: humNote(item.hum) } : { ...item };
        const thinking = String(next.thinking || "").trim().slice(0, 2000);
        if (thinking) next.thinking = thinking;
        else delete next.thinking;
        delete next.started;
        delete next.thinkKind;
        return next;
      }),
    }));
    localStorage.setItem("sunomaster-maestro", JSON.stringify({ activeId: maestro.activeId, chats }));
  } catch { /* 隐私模式写不进去 */ }
}

function maestroGroup(ts) {
  const day = new Date(ts).toDateString();
  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - 86400000).toDateString();
  if (day === today) return "今天";
  if (day === yesterday) return "昨天";
  return "更早";
}

function looksLikeLyrics(text) {
  return /[\r\n]/.test(text) || /^\s*\[/.test(text);
}

function isChartQuestion(text) {
  return /榜|热歌|上升|潜力|排第|名次|发行/.test(text) && !/配词|写一首|做一首|曲风|笔法|写法/.test(text);
}

function textMakesDemo(text) {
  return Boolean(maestroHum && text && !isChartQuestion(text) && (looksLikeLyrics(text) || humInstructionClient(text, "")));
}

function songLabel() {
  if (!maestroSong) return "";
  const title = String(maestroSong.title || "").trim();
  return title ? `成品歌《${title}》` : "已上传成品歌";
}

function demoReady(text) {
  const sheet = latestMaestroSheet(activeMaestro());
  if (isChartQuestion(text)) return Boolean(maestroHum || maestroSong || sheet);
  return Boolean(text || maestroHum || maestroSong || sheet);
}

function maestroPlanText(text) {
  const refBit = songLabel();
  const clock = maestroHum?.seconds ? humClock(maestroHum.seconds) : "";
  const role = maestroHumRole === "band" ? "伴奏" : "人声";
  const humBit = maestroHum ? `哼唱${clock ? ` ${clock}` : ""}，${role}旋律` : "";
  if (/哼/.test(text) && !maestroHum) return "这句话要用哼唱。请用麦克风哼一段。成品歌不能代替哼唱，这次不会生成。";
  if (refBit && humBit) return `${refBit}是整首成品，用来写提示词和新词。${humBit}是你哼的，会交给 Suno。点生成 demo。`;
  if (refBit) {
    if (looksLikeLyrics(text)) return `${refBit}。歌词用输入框里这一段，曲风按这首成品歌写。点生成 demo。`;
    if (text && isChartQuestion(text)) return "这句是问榜，点发送。成品歌还在，出歌用生成 demo。";
    if (text && !isChartQuestion(text)) return `${refBit}。这句会一起交给作词。点生成 demo，按整首写提示词和新词，再做成 cover。`;
    return `${refBit}。点生成 demo，会按整首写提示词和新词，再交给 Suno 做 cover。原曲不会传过去。`;
  }
  const sheet = latestMaestroSheet(activeMaestro());
  if (looksLikeLyrics(text)) return [humBit, "歌词用输入框里这一段"].filter(Boolean).join("。") + (maestroHum ? "。词是另贴的，生成前会让你选。" : "。点生成 demo。");
  if (sheet && !asksRewrite(text)) {
    const name = sheet.title ? `《${sheet.title}》` : "上面这份曲词";
    return [humBit, `曲词用${name}`].filter(Boolean).join("。") + (lyricsFollowHum(sheet) || !maestroHum ? "。点生成 demo。" : "。词和哼唱不是一起配的，生成前会让你选。");
  }
  if (text && !isChartQuestion(text) && humInstructionClient(text, "")) {
    return [humBit, "按这句写词再出歌"].filter(Boolean).join("。") + (maestroHum ? "。词会顺着这段哼唱写。直接点发送。" : "。点生成 demo。");
  }
  if (maestroHum && text) return `${humBit}。这句先发给全能大师，不直接出歌。`;
  if (maestroHum) return `${humBit}。写一句要求，或点生成 demo。`;
  if (text && isChartQuestion(text)) return "这句是问榜，点发送。";
  if (text) return "点发送会先做成曲词。要出能听的歌，点生成 demo。";
  return "麦克风哼一段，或上传一首成品歌。问榜用发送。出歌用生成 demo。";
}

function submitMaestroComposer() {
  if (textMakesDemo($("maestro-input").value.trim())) sendMaestroDemo();
  else sendMaestro();
}

function resizeMaestroInput() {
  const input = $("maestro-input");
  if (!input) return;
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
  const text = input.value.trim();
  const makesDemo = textMakesDemo(text);
  const button = $("maestro-send");
  if (button) {
    button.disabled = maestroBusy || !text;
    button.textContent = makesDemo ? "生成" : "↑";
    button.classList.toggle("is-go", makesDemo);
    button.setAttribute("aria-label", makesDemo ? "按这句生成 demo" : "发送");
  }
  const demo = $("maestro-demo");
  if (demo) demo.disabled = maestroBusy || maestroRecorder?.state === "recording" || !demoReady(text);
  const plan = $("maestro-plan");
  if (plan) plan.textContent = maestroPlanText(text);
}

function ownMaestroPrompts() {
  const own = new Set();
  for (const chat of maestro.chats) {
    for (const message of chat.messages || []) {
      if (message.role === "user") own.add(String(message.content || "").trim());
    }
  }
  return own;
}

function renderMaestroPrompts() {
  const box = $("maestro-prompts");
  if (!box) return;
  const own = ownMaestroPrompts();
  const builtin = new Set(MAESTRO_PROMPTS);
  const extra = maestroCommunity.filter((text) => text && !own.has(text) && !builtin.has(text)).slice(0, 4);
  box.innerHTML = [...MAESTRO_PROMPTS, ...extra].map((text) => `<button type="button" data-maestro-prompt="${esc(text)}">${esc(text)}</button>`).join("");
  $("maestro-prompt-note")?.classList.toggle("hidden", !extra.length);
}

function refreshMaestroPrompts() {
  if (Date.now() - maestroPromptsAt < 20000) return;
  maestroPromptsAt = Date.now();
  fetch("/api/maestro/prompts")
    .then((response) => response.json())
    .then((data) => {
      if (!Array.isArray(data?.community)) return;
      maestroCommunity = data.community.map((text) => String(text || "").trim()).filter(Boolean).slice(0, 4);
      if ($("maestro-prompts") && !$("maestro-prompts").classList.contains("hidden")) renderMaestroPrompts();
    })
    .catch(() => { maestroPromptsAt = 0; });
}

function renderMaestro() {
  const chat = activeMaestro();
  const list = $("maestro-history-list");
  const groups = ["今天", "昨天", "更早"];
  const rows = maestro.chats
    .filter((item) => item.messages.some((message) => message.role === "user"))
    .sort((a, b) => b.updated - a.updated);
  list.innerHTML = groups.map((group) => {
    const items = rows.filter((item) => maestroGroup(item.updated) === group);
    if (!items.length) return "";
    return `<div class="maestro-group">${group}</div>${items.map((item) => `<div class="maestro-chat-row${item.id === chat.id ? " is-on" : ""}">
      <button type="button" class="maestro-chat" data-maestro-open-chat="${esc(item.id)}">${esc(item.title)}</button>
      <button type="button" class="maestro-delete" data-maestro-delete-chat="${esc(item.id)}" aria-label="删除对话">×</button>
    </div>`).join("")}`;
  }).join("");
  const thread = $("maestro-thread");
  thread.innerHTML = chat.messages.map((message, index) => {
    if (message.role === "user") {
      const humLine = message.hum && !/哼唱/.test(message.content || "") ? humContextLine(message.hum) : "";
      const text = [message.content, humLine].filter(Boolean).join("\n");
      return `<div class="maestro-row user"><div class="maestro-user">${esc(text)}</div></div>`;
    }
    const choices = index === chat.messages.length - 1 ? maestroChoicesHtml(message) : "";
    const body = message.pending && message.thinking ? "" : esc(message.content);
    const clock = message.pending && !message.thinking ? `<span data-maestro-wait-clock></span>` : "";
    return `<div class="maestro-row"><div class="maestro-assistant${message.pending ? " maestro-pending" : ""}">${maestroThinkHtml(message)}${body}${clock}</div>${choices}${maestroRhythmHtml(message, index)}${maestroPackageHtml(message, index)}${maestroDemoHtml(message, index)}${maestroSongsHtml(message, index)}</div>`;
  }).join("");
  const empty = !chat.messages.length;
  $("maestro-empty").classList.toggle("hidden", !empty);
  $("maestro-prompts").classList.toggle("hidden", !empty);
  document.querySelectorAll(".maestro-hint").forEach((node) => node.classList.toggle("hidden", !empty));
  if (empty) refreshMaestroPrompts();
  document.querySelector(".maestro-main").classList.toggle("is-empty", empty);
  $("maestro-top-title").textContent = empty ? "全能大师" : chat.title;
  renderMaestroPrompts();
  resizeMaestroInput();
  const scroller = $("maestro-scroll");
  if (!empty) scroller.scrollTop = scroller.scrollHeight;
}

function maestroThinkHtml(message) {
  const text = String(message?.thinking || "").trim();
  if (!text) return "";
  const label = message.pending ? "正在想" : "思考";
  return `<details class="maestro-think"${message.pending ? " open" : ""}><summary data-maestro-think-label>${label}</summary><pre data-maestro-think>${esc(text)}</pre></details>`;
}

let maestroClock = 0;

function stopMaestroClock() {
  if (maestroClock) clearInterval(maestroClock);
  maestroClock = 0;
}

function paintMaestroClock() {
  const pending = [...activeMaestro().messages].reverse().find((item) => item.pending);
  if (!pending?.started) return;
  const sec = Math.max(1, Math.round((Date.now() - pending.started) / 1000));
  const label = document.querySelector("[data-maestro-think-label]");
  if (label) label.textContent = `正在想 · ${sec} 秒`;
  const clock = document.querySelector("[data-maestro-wait-clock]");
  if (clock) clock.textContent = ` · ${sec} 秒`;
}

function startMaestroClock() {
  stopMaestroClock();
  paintMaestroClock();
  maestroClock = setInterval(paintMaestroClock, 1000);
}

function appendMaestroTrace(pending, text, kind) {
  const piece = String(text || "");
  if (!piece) return;
  const current = String(pending.thinking || "");
  if (current.length > 8000) return;
  if (kind === "note") {
    if (current.split("\n").includes(piece)) return;
    pending.thinking = current ? `${current.replace(/\s*$/, "")}\n${piece}` : piece;
    pending.thinkKind = "note";
  } else {
    const gap = pending.thinkKind === "note" && current && !current.endsWith("\n") ? "\n" : "";
    pending.thinking = `${current}${gap}${piece}`;
    pending.thinkKind = "thought";
  }
  const node = document.querySelector("[data-maestro-think]");
  if (node) {
    node.textContent = pending.thinking;
    const scroller = $("maestro-scroll");
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
    return;
  }
  renderMaestro();
}

async function readMaestroStream(response, onEvent) {
  const type = response.headers.get("content-type") || "";
  if (!type.includes("text/event-stream")) {
    const raw = await response.text();
    if (raw.trim().startsWith("<")) throw new Error("服务刚才没接住，这句话已经放回输入框。");
    let data = {};
    try {
      data = raw ? JSON.parse(raw) : {};
    } catch {
      throw new Error("服务刚才没接住，这句话已经放回输入框。");
    }
    if (!response.ok || data.error) throw new Error(data.error || "没答上来，请再试一次。");
    return data;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let donePayload = null;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() || "";
    for (const chunk of chunks) {
      let event = "message";
      const dataLines = [];
      for (const line of chunk.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
      }
      if (!dataLines.length) continue;
      let data = {};
      try {
        data = JSON.parse(dataLines.join("\n"));
      } catch {
        continue;
      }
      if (event === "error") {
        const error = new Error(data.error || "没答上来");
        error.credits = data.credits;
        throw error;
      }
      if (event === "done") donePayload = data;
      else if (onEvent) onEvent(event, data);
    }
  }
  if (!donePayload) throw new Error("没答上来，请再试一次。");
  return donePayload;
}

function toggleHumRole() {
  maestroHumRole = maestroHumRole === "band" ? "vocal" : "band";
  const button = $("maestro-hum-role");
  if (!button) return;
  const vocal = maestroHumRole === "vocal";
  button.textContent = vocal ? "人声旋律" : "伴奏旋律";
  button.classList.toggle("is-on", vocal);
  button.setAttribute("aria-pressed", vocal ? "true" : "false");
  if (maestroHum) writeHumRecord(maestroHum);
  resizeMaestroInput();
  renderMaestro();
}

function embedFromClip(clip) {
  const embed = String(clip?.embed || "");
  if (/^https:\/\/suno\.com\/embed\/[A-Za-z0-9_-]{8,80}$/.test(embed)) return embed;
  const page = String(clip?.url || "").match(/suno\.com\/(?:song|embed)\/([A-Za-z0-9_-]{8,80})/);
  if (page) return `https://suno.com/embed/${page[1]}`;
  const id = String(clip?.id || "");
  if (/^[A-Za-z0-9_-]{8,80}$/.test(id)) return `https://suno.com/embed/${id}`;
  return "";
}

function directAudio(url) {
  const value = String(url || "");
  if (!/^https:\/\//.test(value)) return "";
  if (/suno\.com\/(song|embed|create)\b/i.test(value)) return "";
  if (/\/api\/forbidden\b|audiopipe\.suno\.ai/i.test(value)) return "";
  if (/\.(mp3|m4a|wav|ogg|webm)(\?|$)/i.test(value)) return value;
  return "";
}

function songPage(clip) {
  const id = String(clip?.id || "");
  return /^[A-Za-z0-9_-]{8,80}$/.test(id) ? `https://suno.com/song/${id}` : "";
}

function lyricFileOf(message) {
  const file = message?.lyricFile;
  if (file?.lyrics) return { title: file.title || "歌词", lyrics: file.lyrics };
  if (message?.package?.lyrics && Array.isArray(message.demo) && message.demo.length) {
    return { title: message.package.title || "歌词", lyrics: message.package.lyrics };
  }
  return null;
}

function maestroDemoHtml(message, index) {
  const clips = Array.isArray(message?.demo) ? message.demo : [];
  const blocks = clips.map((clip) => {
    const embed = embedFromClip(clip);
    const page = songPage(clip);
    const frame = embed ? `<iframe class="maestro-demo-frame" src="${esc(embed)}" title="${esc(clip?.title || "试听 demo")}" allow="autoplay; encrypted-media; fullscreen"></iframe>` : "";
    const link = page ? `<a class="maestro-demo-open" href="${esc(page)}" target="_blank" rel="noopener">在 Suno 打开</a>` : "";
    const save = clip?.id ? `<button type="button" data-maestro-download="${esc(clip.id)}">下载</button>` : "";
    if (!frame && !link && !save) return "";
    return `<div class="maestro-demo-item">${frame}<div class="maestro-demo-actions">${link}${save}</div></div>`;
  }).filter(Boolean);
  const file = lyricFileOf(message);
  const lyrics = file
    ? `<div class="maestro-demo-actions"><button type="button" data-maestro-lyric-copy="${index}">复制歌词</button><button type="button" data-maestro-lyric-save="${index}">下载歌词.txt</button></div>`
    : "";
  if (!blocks.length && !lyrics) return "";
  return `<div class="maestro-demo-card">${lyrics}${blocks.join("")}</div>`;
}

function maestroRhythmHtml(message, index) {
  if (!message?.rhythm) return "";
  return `<div class="maestro-choices"><button type="button" data-maestro-rhythm="hum" data-maestro-rhythm-at="${index}">根据哼唱重新配词</button><button type="button" data-maestro-rhythm="lyrics" data-maestro-rhythm-at="${index}">按词来</button></div>`;
}

function maestroChoicesHtml(message) {
  const choices = Array.isArray(message.choices) ? message.choices.filter((item) => String(item || "").trim()).slice(0, 5) : [];
  if (!choices.length || message.pending) return "";
  return `<div class="maestro-choices">${choices.map((choice) => `<button type="button" data-maestro-choice="${esc(choice)}">${esc(choice)}</button>`).join("")}</div>`;
}

function maestroSongsHtml(message, index) {
  const songs = message.songs || [];
  if (!songs.length) return "";
  const lanes = {
    window: "几个平台一起新上",
    potential: "潜力真歌",
    tail: "升幅大，名次仍靠后",
    rising: "名次靠前的上升",
    new: "新上榜",
    hot: "抖音热歌",
    mix: "各平台热歌",
    theme: "挑战话题",
  };
  const lane = songs.every((song) => song.lane && song.lane === songs[0].lane) ? songs[0].lane : "";
  const theme = songs.every((song) => isThemeSong(song));
  const hot = songs.every((song) => song.chartName === "抖音热歌榜");
  const label = lanes[lane] || (theme ? "挑战话题" : hot ? "抖音热歌" : "");
  return `<div class="maestro-songs">${label ? `<div class="maestro-song-label">${label}</div>` : ""}${songs.map((song, songIndex) => {
    const who = isThemeSong(song) ? songCredit(song) : creditedArtist(song);
    const why = (song.reasons || []).filter(Boolean).join("、");
    const meta = [who, why, song.platformLabel, song.chartName, song.rank ? `第 ${song.rank} 名` : "", song.maxDelta ? `升 ${song.maxDelta} 位` : ""].filter(Boolean).join(" · ");
    const listen = song.sourceUrl ? `<button type="button" class="ghost" data-maestro-listen="${index}:${songIndex}">试听</button>` : "";
    const action = isThemeSong(song) ? "按这个话题做" : "按这首做";
    return `<div class="maestro-song"><div><b>${esc(song.songName)}</b><span>${esc(meta)}</span></div><div class="maestro-song-actions">${listen}<button type="button" data-maestro-make="${index}:${songIndex}">${action}</button></div></div>`;
  }).join("")}</div>`;
}

function maestroPackageHtml(message, index) {
  const packed = message.package;
  if (!packed) return "";
  return `<div class="maestro-sheet">
    <h3>${esc(packed.title || "未命名")}</h3>
    <div class="maestro-label">STYLE</div>
    <pre>${esc(packed.style || "")}</pre>
    <div class="maestro-label">LYRICS</div>
    <pre>${esc(packed.lyrics || "")}</pre>
    ${packed.notes ? `<p class="maestro-notes">${esc(packed.notes)}</p>` : ""}
    <div class="maestro-actions">
      <button type="button" class="is-next" data-maestro-demo="${index}">${maestroHum ? (maestroHumRole === "band" ? "让伴奏跟着这段哼唱" : "让人声跟着这段哼唱") : "用这份生成 demo"}</button>
      <button type="button" data-maestro-copy="${index}:style">复制 Style</button>
      <button type="button" data-maestro-copy="${index}:lyrics">复制歌词</button>
      <button type="button" class="ghost" data-maestro-open="composer:${index}">带到作曲大师</button>
      <button type="button" class="ghost" data-maestro-open="lyric:${index}">带到作词大师</button>
      <button type="button" class="ghost" data-maestro-open="suno:${index}">在 Suno 打开</button>
    </div>
  </div>`;
}

function newMaestroChat() {
  if (maestroBusy) return;
  const current = activeMaestro();
  if (!current.messages.length) {
    $("maestro-input").focus();
    return;
  }
  const chat = blankMaestroChat();
  maestro.chats.unshift(chat);
  maestro.activeId = chat.id;
  saveMaestro();
  $("maestro-history").classList.remove("is-open");
  showChatHum();
  $("maestro-input").focus();
}

function onMaestroHistory(event) {
  const remove = event.target.closest("[data-maestro-delete-chat]");
  if (remove) {
    event.stopPropagation();
    const id = remove.dataset.maestroDeleteChat;
    writeHumBlob(id, null);
    maestro.chats = maestro.chats.filter((chat) => chat.id !== id);
    if (!maestro.chats.length) maestro.chats.push(blankMaestroChat());
    if (!maestro.chats.some((chat) => chat.id === maestro.activeId)) maestro.activeId = maestro.chats[0].id;
    saveMaestro();
    $("maestro-history").classList.remove("is-open");
    showChatHum();
    return;
  }
  const open = event.target.closest("[data-maestro-open-chat]");
  if (!open || maestroBusy) return;
  maestro.activeId = open.dataset.maestroOpenChat;
  saveMaestro();
  $("maestro-history").classList.remove("is-open");
  showChatHum();
}

function downloadLyricFile(file) {
  const text = String(file?.lyrics || "").trim();
  if (!text) return;
  const title = String(file.title || "歌词").replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "歌词";
  const blob = new Blob([`\uFEFF${text}\n`], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${title}.txt`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function copyMaestroText(text) {
  const value = String(text || "").trim();
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const area = document.createElement("textarea");
    area.value = value;
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
  toast("已复制");
}

function openMaestroPackage(packed, where) {
  showPackage({
    title: packed.title,
    style: packed.style,
    exclude: packed.exclude,
    simple: packed.simple,
    lyrics: packed.lyrics,
    notes: packed.notes,
  });
  if (packed.referenceSong) $("ref-song").value = packed.referenceSong;
  if (packed.referenceArtist) $("ref-artist").value = packed.referenceArtist;
  if (where === "lyric") {
    handoffToLyric();
    return;
  }
  if (where === "suno") {
    openSuno(packed.style, packed.lyrics);
    return;
  }
  switchWorkspace("composer");
  toast("曲和词已经放进作曲大师");
}

function maestroAudioUrl(url) {
  return /\.(mp3|m4a|aac)(\?|$)/i.test(url || "") || /douyinstatic\.com/i.test(url || "");
}

function playMaestroSong(song, button) {
  const url = String(song?.sourceUrl || "");
  if (!url) return;
  if (!maestroAudioUrl(url)) {
    window.open(url, "_blank", "noopener");
    return;
  }
  const playing = button.classList.contains("is-on");
  stopAllAuditions();
  if (playing) return;
  referenceAudio = new Audio(url);
  referenceAudio.onended = () => stopAllAuditions();
  button.classList.add("is-on");
  button.textContent = "暂停";
  $("player-track-name").textContent = [song.songName, creditedArtist(song)].filter(Boolean).join(" · ") || "试听";
  $("global-player-bar").classList.remove("translate-y-full");
  document.body.classList.add("player-open");
  referenceAudio.play().catch(() => {
    stopAllAuditions();
    window.open(url, "_blank", "noopener");
  });
}

async function downloadMaestroClip(button) {
  const id = button?.dataset?.maestroDownload || "";
  if (!id || button.dataset.busy === "1") return;
  button.dataset.busy = "1";
  const confirm = button.dataset.confirm === "1";
  button.textContent = confirm ? "正在下载" : "下载";
  try {
    const response = await fetch("/api/maestro/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, confirm }),
    });
    const data = await response.json();
    if (!response.ok || data.error) throw new Error(data.error || "下载没有完成");
    if (data.needsCredit) {
      button.dataset.confirm = "1";
      button.textContent = "确认下载，用一次额度";
      return;
    }
    if (!data.url) throw new Error("下载没有完成");
    const link = document.createElement("a");
    link.href = data.url;
    link.download = data.name || "demo.mp3";
    link.target = "_blank";
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    button.textContent = "下载";
  } catch (error) {
    button.textContent = "下载";
    toast(error.message || "下载没有完成");
  } finally {
    button.dataset.busy = "";
  }
}

function onMaestroThread(event) {
  const lyricCopy = event.target.closest("[data-maestro-lyric-copy]");
  if (lyricCopy) {
    const file = lyricFileOf(activeMaestro().messages[Number(lyricCopy.dataset.maestroLyricCopy)]);
    if (file) copyMaestroText(file.lyrics);
    return;
  }
  const lyricSave = event.target.closest("[data-maestro-lyric-save]");
  if (lyricSave) {
    const file = lyricFileOf(activeMaestro().messages[Number(lyricSave.dataset.maestroLyricSave)]);
    if (file) downloadLyricFile(file);
    return;
  }
  const download = event.target.closest("[data-maestro-download]");
  if (download) {
    downloadMaestroClip(download);
    return;
  }
  const rhythmBtn = event.target.closest("[data-maestro-rhythm]");
  if (rhythmBtn) {
    const saved = activeMaestro().messages[Number(rhythmBtn.dataset.maestroRhythmAt)]?.rhythm;
    if (!saved || maestroBusy) return;
    const choice = rhythmBtn.dataset.maestroRhythm === "hum" ? "hum" : "lyrics";
    sendMaestroDemo({
      rhythm: choice,
      preferSheet: choice === "lyrics" ? Boolean(saved.preferSheet) : false,
      sheet: saved.sheet,
      idea: choice === "hum" ? (saved.idea || "") : "",
      lyrics: choice === "hum" ? "" : (saved.lyrics || ""),
    });
    return;
  }
  const listen = event.target.closest("[data-maestro-listen]");
  if (listen) {
    const [messageIndex, songIndex] = listen.dataset.maestroListen.split(":").map(Number);
    const song = activeMaestro().messages[messageIndex]?.songs?.[songIndex];
    if (song) playMaestroSong(song, listen);
    return;
  }
  const choice = event.target.closest("[data-maestro-choice]");
  if (choice) {
    if (maestroBusy) return;
    $("maestro-input").value = choice.dataset.maestroChoice || "";
    resizeMaestroInput();
    sendMaestro();
    return;
  }
  const make = event.target.closest("[data-maestro-make]");
  if (make) {
    const [messageIndex, songIndex] = make.dataset.maestroMake.split(":").map(Number);
    const song = activeMaestro().messages[messageIndex]?.songs?.[songIndex];
    if (!song || maestroBusy) return;
    if (isThemeSong(song)) {
      $("maestro-input").value = `按话题「${song.songName}」做一首`;
    } else {
      const artist = creditedArtist(song) ? `，歌手是${creditedArtist(song)}` : "";
      $("maestro-input").value = `按《${song.songName}》的风格做一首${artist}`;
    }
    resizeMaestroInput();
    sendMaestro();
    return;
  }
  const copy = event.target.closest("[data-maestro-copy]");
  if (copy) {
    const [messageIndex, field] = copy.dataset.maestroCopy.split(":");
    const packed = activeMaestro().messages[Number(messageIndex)]?.package;
    if (packed) copyMaestroText(field === "lyrics" ? packed.lyrics : packed.style);
    return;
  }
  const useSheet = event.target.closest("[data-maestro-demo]");
  if (useSheet) {
    const packed = activeMaestro().messages[Number(useSheet.dataset.maestroDemo)]?.package;
    if (!packed || maestroBusy) return;
    sendMaestroDemo({
      preferSheet: true,
      sheet: { title: packed.title || "", style: packed.style || "", lyrics: packed.lyrics || "", forHum: Number(packed.forHum) || 0 },
    });
    return;
  }
  const open = event.target.closest("[data-maestro-open]");
  if (!open) return;
  const [where, messageIndex] = open.dataset.maestroOpen.split(":");
  const packed = activeMaestro().messages[Number(messageIndex)]?.package;
  if (packed) openMaestroPackage(packed, where);
}

function humClock(seconds) {
  const value = Math.max(0, Math.min(MAESTRO_HUM_LIMIT, seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}

function paintMaestroHum() {
  const mic = $("maestro-mic");
  const preview = $("maestro-hum-preview");
  const songPreview = $("maestro-song-preview");
  const recording = maestroRecorder?.state === "recording";
  if (mic) {
    mic.classList.toggle("is-live", recording);
    mic.classList.toggle("is-on", !recording && Boolean(maestroHum));
    mic.textContent = recording
      ? `录音中 ${humClock(Math.floor((Date.now() - maestroRecordStarted) / 1000))} · 再点结束`
      : (maestroHum ? "已哼一段" : "麦克风哼唱");
  }
  const songLabelNode = $("maestro-song-label");
  const songText = songLabelNode?.querySelector("span");
  if (songLabelNode) songLabelNode.classList.toggle("is-on", Boolean(maestroSong));
  if (songText) songText.textContent = maestroSong ? (maestroSong.title || maestroSong.name || "成品歌") : "上传成品歌";
  if (preview) {
    preview.classList.toggle("hidden", !maestroHumUrl);
    if (maestroHumUrl && preview.src !== maestroHumUrl) preview.src = maestroHumUrl;
  }
  if (songPreview) {
    songPreview.classList.toggle("hidden", !maestroSongUrl);
    if (maestroSongUrl && songPreview.src !== maestroSongUrl) songPreview.src = maestroSongUrl;
  }
  $("maestro-hum-clear")?.classList.toggle("hidden", !maestroHum && !recording);
  $("maestro-song-clear")?.classList.toggle("hidden", !maestroSong);
  resizeMaestroInput();
}

function releaseMaestroHumUrl() {
  if (!maestroHumUrl) return;
  URL.revokeObjectURL(maestroHumUrl);
  maestroHumUrl = "";
  const preview = $("maestro-hum-preview");
  if (preview) preview.removeAttribute("src");
}

function releaseMaestroSongUrl() {
  if (!maestroSongUrl) return;
  URL.revokeObjectURL(maestroSongUrl);
  maestroSongUrl = "";
  const preview = $("maestro-song-preview");
  if (preview) preview.removeAttribute("src");
}

function songNote(record) {
  if (!record || typeof record !== "object") return null;
  const name = String(record.name || "").trim();
  const title = String(record.title || "").trim();
  if (!name && !title) return null;
  return {
    name: (name || title || "歌曲").slice(0, 80),
    mime: String(record.mime || "audio/mpeg").split(";")[0].slice(0, 80),
    title: title.slice(0, 80),
    artist: String(record.artist || "").trim().slice(0, 80),
    seconds: Math.round(Number(record.seconds) || 0),
  };
}

function humStore() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("sunomaster-hum", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("hum");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function humNote(record, role) {
  if (!record || typeof record !== "object") return null;
  const name = String(record.name || "").trim();
  const seconds = Math.round(Number(record.seconds) || 0);
  if (!name && !seconds) return null;
  const picked = role || record.role;
  return {
    name: (name || "哼唱.webm").slice(0, 80),
    mime: String(record.mime || "audio/webm").split(";")[0].slice(0, 80),
    source: record.source === "file" ? "file" : "mic",
    seconds,
    role: picked === "band" ? "band" : "vocal",
    ...(Math.round(Number(record.addedAt) || 0) ? { addedAt: Math.round(Number(record.addedAt)) } : {}),
  };
}

function humContextLine(hum) {
  const note = humNote(hum);
  if (!note) return "";
  const clock = note.seconds ? humClock(note.seconds) : "";
  const role = note.role === "band" ? "伴奏旋律" : "人声旋律";
  return [clock && `哼唱 ${clock}`, role].filter(Boolean).join("，");
}

function readHumBlob(db, key) {
  return new Promise((resolve) => {
    const request = db.transaction("hum", "readonly").objectStore("hum").get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => resolve(null);
  });
}

function writeHumBlob(key, record) {
  if (!key) return;
  humStore().then((db) => {
    const tx = db.transaction("hum", "readwrite");
    const store = tx.objectStore("hum");
    if (record?.data) store.put({
      name: record.name || "哼唱.webm",
      mime: record.mime || "audio/webm",
      data: record.data,
      source: record.source === "file" ? "file" : "mic",
      seconds: Math.round(Number(record.seconds) || 0),
      role: record.role === "band" ? "band" : "vocal",
      addedAt: Math.round(Number(record.addedAt) || 0),
    }, key);
    else store.delete(key);
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  }).catch(() => {});
}

function pinHumToChat() {
  const chat = activeMaestro();
  if (!maestroHum?.data) {
    chat.hum = null;
    writeHumBlob(chat.id, null);
    writeHumBlob("current", null);
    return null;
  }
  const note = humNote(maestroHum, maestroHumRole);
  chat.hum = note;
  writeHumBlob(chat.id, { ...maestroHum, role: note.role });
  writeHumBlob("current", null);
  return note;
}

function writeSongBlob(chatId, record) {
  if (!chatId) return;
  humStore().then((db) => {
    const tx = db.transaction("hum", "readwrite");
    const store = tx.objectStore("hum");
    const key = `song:${chatId}`;
    if (record?.data) store.put({
      name: record.name || "歌曲",
      mime: record.mime || "audio/mpeg",
      data: record.data,
      title: record.title || "",
      artist: record.artist || "",
      seconds: Math.round(Number(record.seconds) || 0),
    }, key);
    else store.delete(key);
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  }).catch(() => {});
}

function writeSongRecord() {
  const chat = activeMaestro();
  if (!maestroSong?.data) {
    chat.song = null;
    writeSongBlob(chat.id, null);
  } else {
    chat.song = songNote(maestroSong);
    writeSongBlob(chat.id, maestroSong);
  }
  saveMaestro();
}

function writeHumRecord() {
  pinHumToChat();
  saveMaestro();
}

function applyStoredHum(record) {
  if (!record?.data) return;
  try {
    releaseMaestroHumUrl();
    maestroHum = {
      name: record.name || "哼唱.webm",
      mime: record.mime || "audio/webm",
      data: record.data,
      source: record.source || "mic",
      seconds: Number(record.seconds) || 0,
      addedAt: Number(record.addedAt) || Date.now(),
    };
    maestroHumRole = record.role === "band" ? "band" : "vocal";
    const binary = atob(record.data);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    maestroHumUrl = URL.createObjectURL(new Blob([bytes], { type: maestroHum.mime }));
    const button = $("maestro-hum-role");
    if (button) {
      const vocal = maestroHumRole !== "band";
      button.textContent = vocal ? "人声旋律" : "伴奏旋律";
      button.classList.toggle("is-on", vocal);
      button.setAttribute("aria-pressed", vocal ? "true" : "false");
    }
    activeMaestro().hum = humNote(maestroHum, maestroHumRole);
    if (!record.addedAt) writeHumRecord();
    paintMaestroHum();
    resizeMaestroInput();
    renderMaestro();
  } catch { /* 这段音频读不出来就当没有 */ }
}

function audioUrlFromRecord(record) {
  const binary = atob(record.data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return URL.createObjectURL(new Blob([bytes], { type: record.mime || "audio/mpeg" }));
}

function applyStoredSong(record) {
  if (!record?.data) return;
  try {
    releaseMaestroSongUrl();
    maestroSong = {
      name: record.name || "歌曲",
      mime: record.mime || "audio/mpeg",
      data: record.data,
      title: record.title || "",
      artist: record.artist || "",
      seconds: Number(record.seconds) || 0,
    };
    maestroSongUrl = audioUrlFromRecord(maestroSong);
    activeMaestro().song = songNote(maestroSong);
    paintMaestroHum();
    resizeMaestroInput();
    renderMaestro();
  } catch { /* 这首读不出来就当没有 */ }
}

function showChatHum() {
  const chatId = activeMaestro().id;
  releaseMaestroHumUrl();
  releaseMaestroSongUrl();
  maestroHum = null;
  maestroSong = null;
  paintMaestroHum();
  resizeMaestroInput();
  renderMaestro();
  humStore().then(async (db) => {
    let record = await readHumBlob(db, chatId);
    if (!record?.data && !maestro.chats.some((chat) => chat.hum)) {
      const legacy = await readHumBlob(db, "current");
      if (legacy?.data) {
        record = legacy;
        writeHumBlob(chatId, legacy);
        writeHumBlob("current", null);
      }
    }
    const song = await readHumBlob(db, `song:${chatId}`);
    db.close();
    if (activeMaestro().id !== chatId) return;
    if (record?.data) applyStoredHum(record);
    if (song?.data) applyStoredSong(song);
    saveMaestro();
  }).catch(() => {});
}

function clearMaestroHum() {
  if (maestroRecorder?.state === "recording") {
    maestroMicDiscard = true;
    window.clearInterval(maestroRecordTimer);
    maestroRecorder.stop();
    return;
  }
  maestroHum = null;
  writeHumRecord(null);
  releaseMaestroHumUrl();
  paintMaestroHum();
  renderMaestro();
}

function clearMaestroSong() {
  maestroSong = null;
  writeSongRecord();
  const input = $("maestro-song");
  if (input) input.value = "";
  releaseMaestroSongUrl();
  paintMaestroHum();
  renderMaestro();
}

function applyMaestroHum(blob, name, source, seconds = 0) {
  if (blob.size > 8 * 1024 * 1024) {
    toast("哼唱不超过 8MB");
    paintMaestroHum();
    return;
  }
  if (blob.size < 800) {
    toast("哼得太短了，再录一段");
    paintMaestroHum();
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const raw = String(reader.result || "");
    const data = raw.slice(raw.indexOf(",") + 1);
    const mime = String(blob.type || "audio/webm").split(";")[0] || "audio/webm";
    maestroHum = { name, mime, data, source, seconds: Math.round(Number(seconds) || 0), addedAt: Date.now() };
    writeHumRecord(maestroHum);
    releaseMaestroHumUrl();
    maestroHumUrl = URL.createObjectURL(blob);
    const input = $("maestro-hum");
    if (source === "mic" && input) input.value = "";
    const preview = $("maestro-hum-preview");
    if (preview) {
      const remember = () => {
        if (maestroHum && Number.isFinite(preview.duration) && preview.duration > 1) {
          maestroHum.seconds = Math.round(preview.duration);
          writeHumRecord(maestroHum);
        }
      };
      preview.addEventListener("loadedmetadata", remember, { once: true });
    }
    paintMaestroHum();
    renderMaestro();
  };
  reader.readAsDataURL(blob);
}

async function onMaestroSong() {
  const input = $("maestro-song");
  const file = input?.files?.[0];
  if (!file) return;
  if (file.size > 18 * 1024 * 1024) {
    toast("歌曲请小于 18MB");
    input.value = "";
    return;
  }
  if (settings.provider === "bailian") {
    toast("听歌曲用 Gemini。提示词按 Gemini，歌词仍可用百炼。");
  }
  try {
    const tags = await readTrackTags(file);
    const audio = await readAudioFile(file);
    releaseMaestroSongUrl();
    maestroSong = {
      name: (file.name || "歌曲").slice(0, 80),
      mime: audio.mimeType,
      data: audio.data,
      title: tags.title || "",
      artist: tags.artist || "",
      seconds: 0,
    };
    writeSongRecord();
    maestroSongUrl = URL.createObjectURL(file);
    const preview = $("maestro-song-preview");
    if (preview) {
      const song = maestroSong;
      preview.addEventListener("loadedmetadata", () => {
        if (maestroSong === song && Number.isFinite(preview.duration) && preview.duration > 1) {
          song.seconds = Math.round(preview.duration);
          writeSongRecord();
        }
      }, { once: true });
    }
    paintMaestroHum();
    renderMaestro();
    const title = tags.title ? `《${tags.title}》` : "这首成品歌";
    toast(`已放上${title}。会按整首写提示词和新词，再做成 cover。原曲不会传给 Suno。`);
  } catch (error) {
    toast(error.message || "读不了这首歌");
  } finally {
    if (input) input.value = "";
  }
}

async function toggleMaestroMic() {
  if (maestroRecorder?.state === "recording") {
    maestroRecorder.stop();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    toast("这个浏览器用不了麦克风");
    return;
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch {
    toast("没有拿到麦克风。允许浏览器使用麦克风后再哼。");
    return;
  }
  const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((type) => MediaRecorder.isTypeSupported(type)) || "";
  let recorder;
  try {
    recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  } catch {
    stream.getTracks().forEach((track) => track.stop());
    toast("这个浏览器录不了这段哼唱");
    return;
  }
  maestroRecordChunks = [];
  maestroMicDiscard = false;
  recorder.ondataavailable = (event) => {
    if (event.data?.size) maestroRecordChunks.push(event.data);
  };
  recorder.onstop = () => {
    stream.getTracks().forEach((track) => track.stop());
    window.clearInterval(maestroRecordTimer);
    const chunks = maestroRecordChunks;
    const type = recorder.mimeType || mime || "audio/webm";
    maestroRecordChunks = [];
    maestroRecorder = null;
    if (maestroMicDiscard) {
      maestroMicDiscard = false;
      paintMaestroHum();
      return;
    }
    const ext = type.includes("mp4") ? "m4a" : "webm";
    const seconds = Math.max(1, Math.round((Date.now() - maestroRecordStarted) / 1000));
    applyMaestroHum(new Blob(chunks, { type }), `哼唱.${ext}`, "mic", seconds);
  };
  try {
    recorder.start();
  } catch {
    stream.getTracks().forEach((track) => track.stop());
    toast("麦克风没有开始录");
    return;
  }
  maestroRecorder = recorder;
  maestroRecordStarted = Date.now();
  paintMaestroHum();
  maestroRecordTimer = window.setInterval(() => {
    const seconds = Math.floor((Date.now() - maestroRecordStarted) / 1000);
    paintMaestroHum();
    if (seconds >= MAESTRO_HUM_LIMIT && maestroRecorder?.state === "recording") maestroRecorder.stop();
  }, 250);
}

function takeMaestroCredits(data) {
  const credits = Number(data?.credits);
  if (Number.isFinite(credits)) applyServerCredits(credits);
}

function showMaestroBilling(error) {
  const message = String(error?.message || "");
  if (/请先登录/.test(message)) requireAccount(message);
  else if (/积分不足/.test(message)) {
    toast(message);
    openAccount();
  }
}

async function readApi(response) {
  const text = await response.text();
  const trimmed = text.trim();
  if (!trimmed || trimmed.startsWith("<")) {
    if (response.status === 413) throw new Error("文件太大了，请换短一点的");
    if (response.status === 401) throw new Error("请先登录，并在账号页绑定 Suno");
    throw new Error("生成没有完成，请再试一次");
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    throw new Error("生成没有完成，请再试一次");
  }
}

function humInstructionClient(idea, lyrics) {
  return /配词|配一段歌词|随便配|你来写|写一段词|写一首|做一首|做成|作词人|词人|笔法|写法|曲风|《/.test(`${idea || ""} ${lyrics || ""}`);
}

function asksRewrite(text) {
  return /重写|再写|换词|另写|重新写/.test(String(text || ""));
}

function lyricsFollowHum(sheet) {
  return Boolean(maestroHum?.addedAt) && Number(sheet?.forHum) === Number(maestroHum.addedAt);
}

function rhythmMismatch(sheet, pasted) {
  if (!maestroHum?.data) return false;
  if (pasted) return true;
  if (!(sheet?.style && sheet?.lyrics)) return false;
  return !lyricsFollowHum(sheet);
}

function latestMaestroSheet(chat) {
  const messages = Array.isArray(chat?.messages) ? chat.messages : [];
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const packed = messages[index]?.package;
    if (packed?.style && packed?.lyrics) {
      return { title: packed.title || "", style: packed.style, lyrics: packed.lyrics, forHum: Number(packed.forHum) || 0 };
    }
  }
  return null;
}

async function sendMaestroDemo(options = {}) {
  if (!ensureAccount("请先登录，并在账号页绑定 Suno。生成 demo 需要登录账号。")) return;
  const rhythm = options.rhythm === "hum" || options.rhythm === "lyrics" ? options.rhythm : "";
  const preferSheet = Boolean(options.preferSheet);
  let text = rhythm || preferSheet ? "" : $("maestro-input").value.trim();
  if (isChartQuestion(text)) text = "";
  const pasted = rhythm === "lyrics" ? Boolean(options.lyrics) : looksLikeLyrics(text);
  const idea = rhythm === "hum" ? String(options.idea || "") : (pasted ? "" : text);
  const lyrics = rhythm === "hum" ? "" : (rhythm === "lyrics" ? String(options.lyrics || "") : (pasted ? text : ""));
  if (maestroRecorder?.state === "recording") {
    toast("先点一次麦克风，结束这段哼唱");
    return;
  }
  const chat = activeMaestro();
  const typed = rhythm || preferSheet ? "" : $("maestro-input").value.trim();
  const useReference = Boolean(maestroSong?.data) && !preferSheet && rhythm !== "hum";
  if (/哼/.test(typed) && !maestroHum) {
    toast("这句话要用哼唱。请用麦克风哼一段。成品歌不能代替哼唱。");
    return;
  }
  const sheet = options.sheet || latestMaestroSheet(chat);
  const rewrite = asksRewrite(typed);
  if (!useReference && !rhythm && !rewrite && rhythmMismatch(sheet, pasted)) {
    chat.messages.push({
      role: "assistant",
      content: "词和这段哼唱的节奏对不上。",
      rhythm: {
        idea: pasted ? "" : text,
        lyrics: pasted ? text : "",
        sheet,
        preferSheet: Boolean(sheet?.style && sheet?.lyrics) && !pasted,
      },
    });
    chat.updated = Date.now();
    saveMaestro();
    renderMaestro();
    return;
  }
  const useSheet = rhythm === "hum" ? false : (preferSheet || (Boolean(sheet?.style && sheet?.lyrics) && !pasted && !rewrite && !useReference));
  const writable = rhythm === "hum" || Boolean(idea && humInstructionClient(idea, "") && !useSheet && !useReference);
  if ((!idea && !lyrics && !maestroHum && !useReference && !(sheet?.style && sheet?.lyrics)) || maestroBusy) {
    if ($("maestro-input").value.trim()) toast("问榜用发送。生成 demo 用麦克风哼唱、一首成品歌、上面的曲词，或一句做歌的要求。");
    return;
  }
  const clock = maestroHum?.seconds ? humClock(maestroHum.seconds) : "";
  const roleLabel = maestroHum ? (maestroHumRole === "band" ? "伴奏旋律" : "人声旋律") : "";
  const lines = [];
  if (useReference) lines.push(songLabel() ? `${songLabel()}，按整首做 cover` : "成品歌，按整首做 cover");
  if (maestroHum) lines.push([clock && `哼唱 ${clock}`, roleLabel].filter(Boolean).join("，"));
  if (lyrics) lines.push("歌词用我贴的这一段");
  else if (useReference && idea) lines.push(idea);
  else if (writable) lines.push(idea);
  else if (!useReference && sheet?.style && sheet?.lyrics) lines.push(sheet.title ? `用《${sheet.title}》的曲风和歌词` : "用上面这份曲风和歌词");
  else if (idea) lines.push(idea);
  const note = lines.join("\n");
  maestroBusy = true;
  resizeMaestroInput();
  if (chat.title === "新对话") chat.title = (idea || (useReference ? maestroSong.title : "") || sheet?.title || "哼唱参考").slice(0, 18);
  chat.updated = Date.now();
  chat.messages.push({ role: "user", content: note, hum: humNote(maestroHum, maestroHumRole) });
  const pendingText = useReference
    ? `正在听这首成品歌。作曲大师写提示词，作词大师写歌词，然后交给 Suno 做 cover。${maestroHum ? "你哼的那段会一起交过去。" : ""}`
    : (rhythm === "hum" || ((rewrite || writable) && maestroHum)
    ? "正在按这段哼唱的节奏配词，再交给 Suno。"
    : (rewrite || writable)
    ? "正在按这句写词，再交给 Suno。"
    : (sheet?.style && sheet?.lyrics
      ? `正在用${sheet.title ? `《${sheet.title}》` : "这份曲词"}生成${maestroHum ? "，人声跟着这段哼唱" : ""}。`
      : (maestroHum ? "正在把这段哼唱交给 Suno。" : "正在做成一段 demo。")));
  const pending = { role: "assistant", content: pendingText, pending: true, started: Date.now() };
  chat.messages.push(pending);
  renderMaestro();
  startMaestroClock();
  const hum = maestroHum;
  try {
    const response = await fetch("/api/maestro/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...enginePayload(),
        idea: useSheet ? "" : idea,
        lyrics: useSheet ? "" : lyrics,
        hum,
        humRole: maestroHumRole,
        sheet,
        preferSheet: useSheet,
        rhythm,
        fitHum: rhythm === "hum" || (useSheet && lyricsFollowHum(sheet)),
        reference: useReference ? {
          name: maestroSong.name,
          mime: maestroSong.mime,
          data: maestroSong.data,
          title: maestroSong.title || "",
          artist: maestroSong.artist || "",
        } : undefined,
      }),
    });
    const data = await readApi(response);
    takeMaestroCredits(data);
    if (!response.ok || data.error) throw new Error(data.error || "demo 没有生成");
    paintVisitCount(data);
    pending.pending = false;
    pending.content = [data.caption, "下面是 Suno 的嵌入页"].filter(Boolean).join("。") + "。";
    pending.demo = data.clips || [];
    if (data.used?.lyrics) {
      pending.lyricFile = { title: data.used.title || "歌词", lyrics: data.used.lyrics };
    }
    if (data.composed && data.used?.lyrics) {
      pending.package = {
        title: data.used.title || "",
        style: data.used.style || "",
        lyrics: data.used.lyrics,
        forHum: useReference ? 0 : (maestroHum?.addedAt || 0),
      };
    }
    if (!preferSheet && !rhythm) $("maestro-input").value = "";
  } catch (error) {
    pending.pending = false;
    pending.content = error.message || "demo 没有生成";
    pending.demo = [];
    showMaestroBilling(error);
  } finally {
    stopMaestroClock();
    maestroBusy = false;
    chat.updated = Date.now();
    saveMaestro();
    renderMaestro();
    $("maestro-input").focus();
  }
}

async function sendMaestro() {
  const input = $("maestro-input");
  const message = input.value.trim();
  if (!message || maestroBusy) return;
  const chat = activeMaestro();
  maestroBusy = true;
  input.value = "";
  resizeMaestroInput();
  if (chat.title === "新对话") chat.title = message.slice(0, 18);
  chat.updated = Date.now();
  const attached = humNote(maestroHum, maestroHumRole);
  const songLine = songLabel();
  const spoken = [
    message,
    songLine ? `${songLine}是成品歌。生成时按整首写提示词和新词，原曲不传给 Suno。` : "",
    attached && !/哼唱/.test(message) ? humContextLine(attached) : "",
  ].filter(Boolean).join("\n");
  chat.messages.push({ role: "user", content: spoken, hum: attached });
  const pending = { role: "assistant", content: "", thinking: "正在看这句。", pending: true, started: Date.now() };
  chat.messages.push(pending);
  renderMaestro();
  startMaestroClock();
  try {
    const response = await fetch("/api/maestro", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({
        ...enginePayload(),
        message: spoken,
        history: chat.messages.filter((item) => !item.pending && item !== pending && !/没有返回正文|这句没写成|Failed to fetch|Unexpected token|is not valid JSON|服务刚才没接住|连接断了|invalid_grant/i.test(item.content || "") && (item.role !== "assistant" || /[\u4e00-\u9fff]/.test(item.content || ""))).slice(0, -1).slice(-12).map((item) => ({
          role: item.role,
          content: [
            item.package ? `${item.content}\n（已经做成《${item.package.title || "这首"}》。）` : item.content,
            item.hum && !/哼唱/.test(item.content || "") ? humContextLine(item.hum) : "",
          ].filter(Boolean).join("\n"),
        })),
        brief: chat.brief,
        askCount: chat.askCount,
        humSeconds: maestroHum?.seconds || 0,
      }),
    });
    const data = await readMaestroStream(response, (event, payload) => {
      appendMaestroTrace(pending, payload.text, event === "thought" ? "thought" : "note");
    });
    takeMaestroCredits(data);
    pending.pending = false;
    if (pending.thinkKind !== "thought") delete pending.thinking;
    pending.content = data.reply || "好。";
    if (data.package && maestroHum?.addedAt) data.package.forHum = maestroHum.addedAt;
    pending.songs = data.songs || [];
    pending.package = data.package || null;
    pending.choices = Array.isArray(data.choices) ? data.choices : [];
    if (data.package && maestroHum) {
      const clock = maestroHum.seconds ? humClock(maestroHum.seconds) : "";
      const role = maestroHumRole === "band" ? "伴奏" : "人声";
      pending.content += `\n这段哼唱${clock ? ` ${clock}` : ""}还在。点「让${role}跟着这段哼唱」，就用这份曲词生成。`;
    }
    chat.brief = data.brief || chat.brief;
    chat.askCount = Number(data.askCount) || 0;
    if (data.package) {
      showPackage({
        title: data.package.title,
        style: data.package.style,
        exclude: data.package.exclude,
        simple: data.package.simple,
        lyrics: data.package.lyrics,
        notes: data.package.notes,
      }, { keepTitle: true });
      if (data.package.referenceSong) $("ref-song").value = data.package.referenceSong;
      if (data.package.referenceArtist) $("ref-artist").value = data.package.referenceArtist;
    }
  } catch (error) {
    pending.pending = false;
    const failed = String(error?.message || "");
    pending.content = /Failed to fetch|NetworkError|Load failed|Unexpected token|not valid JSON|<html|invalid_grant/i.test(failed) || (failed && !/[\u4e00-\u9fff]/.test(failed))
      ? "这句没答上来，再发一次。这句话已经放回输入框。"
      : (failed || "没答上来，请再试一次。");
    if (pending.thinkKind !== "thought") delete pending.thinking;
    if (!input.value.trim()) input.value = message;
    resizeMaestroInput();
    pending.songs = [];
    pending.package = null;
    takeMaestroCredits(error);
    showMaestroBilling(error);
  } finally {
    stopMaestroClock();
    maestroBusy = false;
    chat.updated = Date.now();
    saveMaestro();
    renderMaestro();
    input.focus();
  }
}

function switchLyricTab(tab) {
  $("module-lyric").dataset.lyricTab = tab;
  document.querySelectorAll(".lyric-mtab").forEach((btn) => {
    const on = btn.dataset.lyricTab === tab;
    btn.className = `lyric-mtab flex-1 rounded-lg py-2 text-center text-xs font-bold ${on ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`;
  });
}

function savedWorkspace() {
  try {
    const value = localStorage.getItem(WORKSPACE_KEY) || "";
    return LEFT_WORKSPACES.has(value) ? value : "";
  } catch {
    return "";
  }
}

function rememberWorkspace(moduleKey) {
  if (!LEFT_WORKSPACES.has(moduleKey)) return;
  try { localStorage.setItem(WORKSPACE_KEY, moduleKey); } catch { /* 隐私模式写不进去 */ }
}

function switchWorkspace(moduleKey, options = {}) {
  if (!LEFT_WORKSPACES.has(moduleKey) && moduleKey !== "account") moduleKey = "hot";
  document.documentElement.removeAttribute("data-workspace");
  const previous = currentWorkspace;
  currentWorkspace = moduleKey;
  rememberWorkspace(moduleKey);
  const enteringLyric = moduleKey === "lyric" && $("module-lyric").classList.contains("hidden");
  document.body.classList.toggle("maestro-on", moduleKey === "all");
  if (moduleKey !== "all") $("maestro-history")?.classList.remove("is-open");
  ["all", "hot", "composer", "lyric", "promo", "publish", "account"].forEach((key) => {
    const module = $("module-" + key);
    if (module) module.classList.toggle("hidden", key !== moduleKey || key === "promo");
    const on = key === moduleKey;
    const nav = $("nav-btn-" + key);
    if (nav) nav.className = `nav-btn${key === "promo" ? " hidden" : ""} w-full flex items-center gap-3.5 px-4 py-3 rounded-xl text-sm font-semibold transition-all ${on ? "bg-slate-900 text-white shadow-sm" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`;
    const mobile = $("m-nav-" + key);
    if (mobile) mobile.className = `m-nav-btn${key === "promo" ? " hidden" : ""} flex-1 py-2 ${on ? "text-orange-600" : "text-slate-400"}`;
  });
  $("open-account")?.classList.toggle("is-on", moduleKey === "account");
  if (enteringLyric) switchLyricTab("editor");
  if (moduleKey === "all") renderMaestro();
  if (moduleKey === "promo") {
    if (window.bootPromo) window.bootPromo();
    else {
      document.addEventListener("DOMContentLoaded", () => {
        if (currentWorkspace === "promo" && window.bootPromo) window.bootPromo();
      }, { once: true });
    }
  }
  if (moduleKey === "publish") {
    if (window.bootPublish) window.bootPublish();
    else {
      document.addEventListener("DOMContentLoaded", () => {
        if (currentWorkspace === "publish" && window.bootPublish) window.bootPublish();
      }, { once: true });
    }
  }
  if (!options.silent) {
    const accountPaths = ["/account", "/login", "/pricing"];
    const onAccountPath = accountPaths.includes(location.pathname);
    if (moduleKey === "account" && !onAccountPath) {
      history.replaceState({ workspace: previous }, "", `${location.pathname}${location.search}`);
      history.pushState({ workspace: "account" }, "", "/account");
    } else if (moduleKey !== "account" && onAccountPath) {
      history.pushState({ workspace: moduleKey }, "", "/");
    } else if (LEFT_WORKSPACES.has(moduleKey)) {
      history.replaceState({ workspace: moduleKey }, "", `${location.pathname}${location.search}`);
    }
  }
  window.scrollTo(0, 0);
  if (moduleKey === "account" && location.pathname === "/pricing") {
    requestAnimationFrame(() => $("account-plans")?.scrollIntoView({ block: "start" }));
  }
}

function openAccount() {
  switchWorkspace("account");
  if (!accountUser) setAccountError("请先登录。登录后可以购买积分，或开通会员。");
}

function renderLoginGuides() {
  const show = accountResolved && !accountUser;
  $("composer-login-guide")?.classList.toggle("hidden", !show);
  $("lyric-login-guide")?.classList.toggle("hidden", !show);
}

function ensureAccount(message) {
  if (!accountResolved) {
    toast("正在确认登录状态…");
    return false;
  }
  if (!accountUser) {
    requireAccount(message || "请先登录后再使用。注册就有 50 积分，登录后积分和会员跟着账号走。");
    return false;
  }
  return true;
}

async function billingRequest(path, body) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "支付服务暂时不可用");
  return data;
}

let vipInterval = "month";

function setVipInterval(interval) {
  vipInterval = interval === "year" ? "year" : "month";
  applyBillingSelectors();
}

function applyBillingSelectors() {
  document.querySelectorAll("[data-vip-interval]").forEach((button) => {
    const on = button.dataset.vipInterval === vipInterval;
    button.classList.toggle("bg-slate-900", on);
    button.classList.toggle("text-white", on);
    button.classList.toggle("text-slate-600", !on);
  });
  document.querySelectorAll(".vip-price").forEach((node) => {
    node.textContent = node.dataset[vipInterval] || node.dataset.month;
  });
  document.querySelectorAll(".vip-period").forEach((node) => {
    node.textContent = vipInterval === "year" ? "/ 年" : "/ 月";
  });
  const note = $("vip-interval-note");
  if (note) {
    note.textContent = vipInterval === "year"
      ? "按年价格，一次付清 12 个月。积分仍每个月重置为该档额度。"
      : "按月价格，开通后有效一个月，积分当月到账。";
  }
  const credits = priceCatalog?.credits;
  if ($("credit-pack-copy") && credits?.amount) {
    $("credit-pack-copy").textContent = `一次性 ${credits.credits} 积分，${formatMoney(credits.amount, credits.currency || "usd")}。买完就到账，不按月重置。`;
  }
  if ($("charge-btn") && credits?.amount) {
    $("charge-btn").textContent = `购买 100 积分 · ${formatMoney(credits.amount, credits.currency || "usd")}`;
  }
  renderAccount();
}

function subscriptionLive() {
  return ["active", "past_due", "trialing", "incomplete"].includes(billingSnapshot.subscriptionStatus);
}

function subscriptionLabel() {
  if (!accountUser) return accountResolved ? "登录后开通会员" : "未订阅";
  const planName = PLAN_NAMES[billingSnapshot.plan] || "会员";
  const intervalName = billingSnapshot.billingInterval === "year" ? "按年" : "按月";
  const labels = {
    active: `${planName} · ${intervalName}，已生效`,
    past_due: `${planName} 扣款失败，请更新付款方式`,
    canceled: "订阅已取消，可以重新开通",
    trialing: `${planName} 试用中`,
    incomplete: "这笔订阅还没付完",
  };
  return labels[billingSnapshot.subscriptionStatus] || "未订阅";
}

function readAccountHint() {
  try {
    const hint = JSON.parse(localStorage.getItem("sm-account-hint") || "null");
    if (!hint || typeof hint.name !== "string" || !hint.name) return null;
    return hint;
  } catch {
    return null;
  }
}

function writeAccountHint(user) {
  try {
    if (!user) localStorage.removeItem("sm-account-hint");
    else localStorage.setItem("sm-account-hint", JSON.stringify({ name: user.name || "", email: user.email || "" }));
  } catch { /* 隐私模式记不住这次显示 */ }
}

function renderIdentity() {
  const hint = !accountUser && !accountResolved ? readAccountHint() : null;
  if (!accountUser && !accountResolved && !hint) return;
  const name = accountUser?.name || hint?.name || "登录账号";
  const avatar = $("account-avatar");
  if (avatar) avatar.textContent = accountUser || hint ? (Array.from(name)[0] || "创") : "登";
  const display = $("account-display-name");
  if (display) display.textContent = name;
  const planName = PLAN_NAMES[billingSnapshot.plan] || "";
  const active = Boolean(accountUser && billingSnapshot.subscriptionStatus === "active" && planName);
  const meta = $("account-meta");
  if (meta) meta.textContent = accountUser ? `${active ? `${planName} · ` : ""}${userState.credits} 积分` : "登录后使用会员";
  const action = $("account-side-action");
  if (action) {
    if (!accountUser && !hint) action.textContent = "登录";
    else if (!accountUser) action.textContent = "登录";
    else if (active) action.textContent = planName;
    else if (billingSnapshot.subscriptionStatus === "trialing") action.textContent = "试用中";
    else action.textContent = "未订阅";
  }
  if ($("mobile-credits")) $("mobile-credits").textContent = accountUser ? String(userState.credits) : "登录";
  if ($("account-credits")) $("account-credits").textContent = String(accountUser ? userState.credits : 0);
  renderLoginGuides();
}

function formatMoney(cents, currency = "usd") {
  const code = String(currency || "usd").toUpperCase();
  return (Number(cents) / 100).toLocaleString(code === "CNY" ? "zh-CN" : "en-US", { style: "currency", currency: code });
}

async function loadCatalog() {
  try {
    const response = await fetch("/api/stripe/catalog", { cache: "no-store" });
    if (!response.ok) return;
    const data = await response.json();
    priceCatalog = data;
    for (const plan of data.plans || []) {
      const price = document.querySelector(`[data-plan-card="${plan.id}"] .vip-price`);
      if (!price || !plan.month || !plan.year) continue;
      price.dataset.month = formatMoney(plan.month, plan.currency);
      price.dataset.year = formatMoney(plan.year, plan.currency);
    }
    applyBillingSelectors();
    const note = $("pay-live-note");
    if (note && !data.livemode) note.textContent = "当前是测试付款。确认后进入 Stripe 结账页，不会产生真实扣款。";
    renderAccount();
  } catch { /* 接口没起来时保留页面上的价格 */ }
}

function renderAccount() {
  const loggedIn = Boolean(accountUser);
  const hint = !loggedIn && !accountResolved ? readAccountHint() : null;
  $("account-gate")?.classList.toggle("hidden", !accountResolved || loggedIn);
  $("account-profile")?.classList.toggle("hidden", !loggedIn && !hint);
  if (loggedIn || hint) {
    const name = loggedIn ? accountUser.name : hint.name;
    $("account-profile-name").textContent = name;
    if (loggedIn || hint.email) $("account-profile-email").textContent = loggedIn ? accountUser.email : hint.email;
    $("account-profile-avatar").textContent = Array.from(name || "")[0] || "创";
  }
  const status = $("subscription-status");
  if (status) status.textContent = subscriptionLabel();
  const subscribed = loggedIn && subscriptionLive();
  $("manage-billing")?.classList.toggle("hidden", !subscribed);
  if ($("charge-btn")) {
    $("charge-btn").disabled = !accountResolved || priceCatalog?.credits?.ready === false;
  }
  document.querySelectorAll("[data-plan-card]").forEach((card) => {
    const plan = card.dataset.planCard;
    const current = loggedIn && billingSnapshot.subscriptionStatus === "active" && billingSnapshot.plan === plan;
    card.classList.toggle("current", current);
    const button = card.querySelector("[data-vip-plan]");
    if (!button) return;
    const listed = priceCatalog?.plans?.find((item) => item.id === plan);
    const ready = listed?.ready;
    if (!accountResolved) {
      button.disabled = true;
      if (loggedIn || hint) button.textContent = `开通${PLAN_NAMES[plan] || "会员"}`;
      return;
    }
    if (listed && ready === false) {
      button.disabled = true;
      button.textContent = "价格未就绪";
      return;
    }
    button.disabled = current;
    if (!loggedIn) button.textContent = "登录后开通";
    else if (current) button.textContent = "当前方案";
    else if (subscribed && billingSnapshot.billingSource !== "prepaid") button.textContent = "到账单里更换";
    else button.textContent = `开通${PLAN_NAMES[plan] || "会员"}`;
  });
  renderIdentity();
}

function setAccountError(message) {
  const node = $("account-form-error");
  if (!node) return;
  node.textContent = message || "";
  node.classList.toggle("hidden", !message);
}

function setAccountMode(mode) {
  accountMode = mode === "register" ? "register" : "login";
  const register = accountMode === "register";
  $("account-name-field")?.classList.toggle("hidden", !register);
  $("account-password-2-field")?.classList.toggle("hidden", !register);
  if ($("account-submit")) $("account-submit").textContent = register ? "注册并登录" : "登录";
  if ($("account-switch-mode")) $("account-switch-mode").textContent = register ? "已有账号？去登录" : "没有账号？注册";
  if ($("account-form-title")) $("account-form-title").textContent = register ? "注册账号" : "账号登录";
  if ($("account-password")) $("account-password").autocomplete = register ? "new-password" : "current-password";
  setAccountError("");
}

let sunoBinding = { connected: false, status: "login" };

function renderSunoBinding() {
  const status = $("suno-binding-status");
  const copy = $("suno-binding-copy");
  const bind = $("suno-bind");
  const check = $("suno-check");
  const unbind = $("suno-unbind");
  if (!status || !bind) return;
  const loggedIn = Boolean(accountUser);
  const connected = loggedIn && sunoBinding.connected && sunoBinding.status !== "expired";
  bind.classList.toggle("hidden", connected);
  check.classList.toggle("hidden", !loggedIn || sunoBinding.status === "disconnected" || sunoBinding.status === "login");
  unbind.classList.toggle("hidden", !loggedIn || sunoBinding.status === "disconnected" || sunoBinding.status === "login");
  bind.disabled = false;
  if (!loggedIn) {
    status.textContent = "未绑定";
    status.className = "mt-2 text-sm font-semibold text-slate-700";
    if (copy) copy.textContent = "登录本站账号后，绑定你自己的 Suno。每个本站账号单独保存，不会全站共用同一个 Suno。";
    return;
  }
  const mine = accountUser.email || accountUser.name || "当前账号";
  if (sunoBinding.status === "connected") {
    const who = sunoBinding.name || sunoBinding.email || "Suno 账号";
    status.textContent = `已连接 · ${who} · 属于 ${mine}`;
    status.className = "mt-2 text-sm font-semibold text-emerald-700";
    if (copy) copy.textContent = `Suno 只记在本站账号 ${mine} 上。换一个本站账号要各自再绑，不会共用这一个 Suno。积分从你的 Suno 里扣。`;
    return;
  }
  if (sunoBinding.status === "unknown") {
    const who = sunoBinding.name || sunoBinding.email || "Suno 账号";
    status.textContent = `已绑定 · ${who} · 属于 ${mine} · 暂时没法向 Suno 确认`;
    status.className = "mt-2 text-sm font-semibold text-amber-700";
    if (copy) copy.textContent = `这条绑定只属于本站账号 ${mine}。`;
    return;
  }
  if (sunoBinding.status === "expired") {
    status.textContent = `授权过期了 · ${mine} 需要重新绑定`;
    status.className = "mt-2 text-sm font-semibold text-red-600";
    if (copy) copy.textContent = `本站账号 ${mine} 的 Suno 授权过期了。重新绑定一次即可，仍然只属于这个账号。`;
    return;
  }
  status.textContent = `未绑定 · ${mine}`;
  status.className = "mt-2 text-sm font-semibold text-slate-700";
  if (copy) copy.textContent = `用你的 Suno 登录并授权。绑定只记在本站账号 ${mine} 上，别的账号看不到，也不会拿去生成。`;
}

function startSunoBind() {
  if (!accountUser) {
    requireAccount("请先登录本站账号，再绑定 Suno");
    return;
  }
  location.href = "/api/suno/oauth/start";
}

async function loadSunoBinding(live) {
  if (!accountUser) {
    sunoBinding = { connected: false, status: "login" };
    renderSunoBinding();
    return;
  }
  const check = $("suno-check");
  if (live && check) check.disabled = true;
  try {
    const response = await fetch(`/api/suno/status${live ? "?live=1" : ""}`, { cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    sunoBinding = data && typeof data === "object" ? data : { connected: false, status: "disconnected" };
    if (live) toast(sunoBinding.status === "connected" ? "Suno 连接正常" : (sunoBinding.status === "expired" ? "Suno 授权已过期" : "暂时没法确认 Suno 连接"));
  } catch {
    if (sunoBinding.connected) sunoBinding = { ...sunoBinding, status: "unknown" };
  } finally {
    if (check) check.disabled = false;
    renderSunoBinding();
  }
}

async function unbindSuno() {
  const button = $("suno-unbind");
  if (button) button.disabled = true;
  try {
    const response = await fetch("/api/suno/unbind", { method: "POST" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "没有解除");
    sunoBinding = { connected: false, status: "disconnected" };
    toast("已解除 Suno 绑定");
  } catch (error) {
    toast(error.message || "没有解除");
  } finally {
    if (button) button.disabled = false;
    renderSunoBinding();
  }
}

function applyAccountUser(user) {
  accountResolved = true;
  accountUser = user || null;
  writeAccountHint(accountUser);
  if (!accountUser) {
    sunoBinding = { connected: false, status: "login" };
    renderSunoBinding();
    userState.credits = 0;
    try { localStorage.removeItem("sm-credits"); } catch { /* 隐私模式清不掉也没关系 */ }
    billingSnapshot = { subscriptionStatus: "none", plan: "", billingInterval: "" };
    updateCreditsUI();
    renderAccount();
    renderLoginGuides();
    return;
  }
  updateCreditsUI();
  renderAccount();
  renderLoginGuides();
  syncBillingStatus();
  loadSunoBinding(false);
}

async function loadAccount() {
  try {
    const response = await fetch("/api/auth/me", { cache: "no-store" });
    const data = await response.json();
    applyAccountUser(data.user || null);
  } catch {
    applyAccountUser(null);
  }
}

async function submitAccount(event) {
  event.preventDefault();
  const email = $("account-email").value.trim();
  const password = $("account-password").value;
  const name = $("account-name").value.trim();
  if (!email || !password) {
    setAccountError("请填写邮箱和密码");
    return;
  }
  if (accountMode === "register" && password !== $("account-password-2").value) {
    setAccountError("两次密码不一致");
    return;
  }
  const button = $("account-submit");
  button.disabled = true;
  try {
    const response = await fetch(accountMode === "register" ? "/api/auth/register" : "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, name }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "没有完成");
    $("account-password").value = "";
    $("account-password-2").value = "";
    setAccountError("");
    applyAccountUser(data.user);
    toast(accountMode === "register" ? "账号已创建" : "已登录");
  } catch (error) {
    setAccountError(error.message);
  } finally {
    button.disabled = false;
  }
}

async function logoutAccount() {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } catch { /* 本地先退出，下次打开会再对一下 */ }
  $("account-password").value = "";
  applyAccountUser(null);
  setAccountMode("login");
  toast("已退出");
}

function requireAccount(message) {
  switchWorkspace("account");
  setAccountMode("login");
  setAccountError(message);
  $("account-email")?.focus();
}

async function startCheckout(kind, extra = {}) {
  if (!accountUser) {
    requireAccount(kind === "subscription" ? "先登录，再开通会员。" : "先登录，再购买积分。");
    return;
  }
  if (kind === "subscription" && subscriptionLive() && billingSnapshot.billingSource !== "prepaid") {
    if (billingSnapshot.subscriptionStatus === "active" && billingSnapshot.plan === extra.plan) return;
    return openBillingPortal();
  }
  const checkoutTab = window.open("", "_blank");
  const button = extra.button || (kind === "credits" ? $("charge-btn") : null);
  if (button) button.disabled = true;
  try {
    const data = await billingRequest("/api/stripe/checkout", {
      kind,
      ...(extra.plan ? { plan: extra.plan, interval: extra.interval || vipInterval } : {}),
    });
    if (checkoutTab && !checkoutTab.closed) {
      checkoutTab.location.href = data.url;
      checkoutTab.focus();
    } else {
      location.href = data.url;
    }
  } catch (error) {
    if (checkoutTab && !checkoutTab.closed) checkoutTab.close();
    toast(error.message);
  } finally {
    if (button) button.disabled = false;
  }
}

async function openBillingPortal() {
  if (!accountUser) {
    requireAccount("先登录，再管理账单。");
    return;
  }
  try {
    const data = await billingRequest("/api/stripe/portal", {});
    location.href = data.url;
  } catch (error) {
    toast(error.message);
  }
}

async function syncBillingStatus() {
  if (!accountUser) return;
  try {
    const response = await fetch("/api/stripe/status", { cache: "no-store" });
    if (response.status === 401) {
      applyAccountUser(null);
      return;
    }
    if (!response.ok) return;
    const data = await response.json();
    billingSnapshot = data;
    if (Number.isFinite(data.credits)) userState.credits = data.credits;
    updateCreditsUI();
    renderAccount();
  } catch { /* 离线时保持当前显示 */ }
}

function checkAndDeduct(amount) {
  if (!ensureAccount("请先登录后再使用。注册就有 50 积分，登录后积分和会员跟着账号走。")) return false;
  if (userState.credits < amount) {
    toast(`积分不足，需要 ${amount}`);
    openAccount();
    return false;
  }
  userState.credits -= amount;
  updateCreditsUI();
  return true;
}

function refund(amount) {
  if (!accountUser) return;
  userState.credits += amount;
  updateCreditsUI();
}

function updateCreditsUI() {
  renderIdentity();
}

function applyServerCredits(credits) {
  const next = Number(credits);
  if (!Number.isFinite(next)) return;
  userState.credits = next;
  updateCreditsUI();
}

window.applyServerCredits = applyServerCredits;
window.openAccount = openAccount;
window.requireAccount = requireAccount;
window.ensureAccount = ensureAccount;

function updateLyricCount() {
  const node = $("lyric-count");
  const field = $("composer-lyrics-rich");
  if (!node || !field) return;
  const length = field.value.length;
  node.textContent = `${length}/5000`;
  node.classList.toggle("text-red-600", length > 5000);
  node.classList.toggle("text-slate-400", length <= 5000);
}

function updatePromptCounts() {
  updateLyricCount();
  for (const [field, count, limit] of PROMPT_LIMITS) {
    const node = $(count);
    if (!node || !$(field)) continue;
    const length = $(field).value.length;
    node.textContent = `${length}/${limit}`;
    node.classList.toggle("text-red-600", length > limit);
    node.classList.toggle("text-slate-400", length <= limit);
  }
}

async function copyField(id) {
  const node = $(id);
  const text = (node.value !== undefined ? node.value : node.textContent).trim();
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
  toast("已复制");
}

function readTrackTags(file) {
  const stem = file.name.replace(/\.[^.]+$/, "").trim();
  return file.slice(0, Math.min(file.size, 1024 * 1024)).arrayBuffer().then(async (headBuf) => {
    let head = new Uint8Array(headBuf);
    const declared = id3v2DeclaredSize(head);
    if (declared > head.length && declared <= 8 * 1024 * 1024) {
      head = new Uint8Array(await file.slice(0, declared).arrayBuffer());
    }
    const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 128)).arrayBuffer());
    const tags = parseId3(head, tail);
    let title = tags.title || "";
    let artist = tags.artist || "";
    if (!title && !artist && stem) {
      const parts = stem.split(/\s+[-–—]\s+/);
      if (parts.length === 2 && parts[0] && parts[1]) {
        title = parts[0];
        artist = parts[1];
      } else title = stem;
    } else if (!title) title = stem;
    return { title: title.slice(0, 80), artist: artist.slice(0, 80), fromTags: Boolean(tags.title || tags.artist) };
  });
}

function id3v2DeclaredSize(bytes) {
  if (bytes.length < 10 || asciiAt(bytes, 0, 3) !== "ID3") return 0;
  return synchsafe(bytes, 6) + 10;
}

function parseId3(head, tail) {
  const found = readId3v2(head);
  if (!found.title || !found.artist) {
    const v1 = readId3v1(tail);
    if (v1) {
      if (!found.title && v1.title) found.title = v1.title;
      if (!found.artist && v1.artist) found.artist = v1.artist;
    }
  }
  return found;
}

function readId3v2(bytes) {
  const empty = { title: "", artist: "" };
  if (bytes.length < 10 || asciiAt(bytes, 0, 3) !== "ID3") return empty;
  const major = bytes[3];
  if (major < 2 || major > 4) return empty;
  const flags = bytes[5];
  const size = synchsafe(bytes, 6);
  let body = bytes.subarray(10, Math.min(bytes.length, 10 + size));
  if (flags & 0x80) body = deunsync(body);
  let offset = 0;
  if (flags & 0x40) {
    if (major === 3) {
      if (offset + 4 > body.length) return empty;
      offset += 4 + u32(body, offset);
    } else if (major >= 4) {
      if (offset + 4 > body.length) return empty;
      offset += synchsafe(body, offset);
    }
  }
  const out = { title: "", artist: "" };
  if (major === 2) {
    while (offset + 6 <= body.length) {
      if (body[offset] === 0) break;
      const id = asciiAt(body, offset, 3);
      const frameSize = (body[offset + 3] << 16) | (body[offset + 4] << 8) | body[offset + 5];
      offset += 6;
      if (frameSize <= 0 || offset + frameSize > body.length) break;
      const text = decodeId3Text(body.subarray(offset, offset + frameSize));
      offset += frameSize;
      if (id === "TT2" && text) out.title = text;
      if (id === "TP1" && text) out.artist = text;
    }
    return out;
  }
  while (offset + 10 <= body.length) {
    if (body[offset] === 0) break;
    const id = asciiAt(body, offset, 4);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const frameSize = major === 4 ? synchsafe(body, offset + 4) : u32(body, offset + 4);
    const format = body[offset + 9];
    offset += 10;
    if (frameSize <= 0 || offset + frameSize > body.length) break;
    let data = body.subarray(offset, offset + frameSize);
    offset += frameSize;
    if (major === 4) {
      if (format & 0x08 || format & 0x04) continue;
      if (format & 0x40 && data.length) data = data.subarray(1);
      if (format & 0x01 && data.length >= 4) data = data.subarray(4);
      if (format & 0x02) data = deunsync(data);
    } else if (format & 0x80 || format & 0x40) continue;
    else if (format & 0x20 && data.length) data = data.subarray(1);
    const text = decodeId3Text(data);
    if (id === "TIT2" && text) out.title = text;
    if (id === "TPE1" && text) out.artist = text;
  }
  return out;
}

function readId3v1(bytes) {
  if (bytes.length < 128 || asciiAt(bytes, bytes.length - 128, 3) !== "TAG") return null;
  const start = bytes.length - 128;
  return {
    title: decodeLegacy(bytes.subarray(start + 3, start + 33)),
    artist: decodeLegacy(bytes.subarray(start + 33, start + 63)),
  };
}

function decodeId3Text(data) {
  if (!data || data.length < 2) return "";
  const encoding = data[0];
  const body = data.subarray(1);
  let text = "";
  try {
    if (encoding === 0) text = decodeLegacy(body);
    else if (encoding === 1) text = decodeUtf16(body);
    else if (encoding === 2) text = new TextDecoder("utf-16be").decode(body);
    else text = new TextDecoder("utf-8").decode(body);
  } catch {
    return "";
  }
  return text.replace(/^\uFEFF/, "").split("\0").map((part) => part.trim()).find(Boolean) || "";
}

function decodeUtf16(body) {
  if (body.length >= 2 && body[0] === 0xFF && body[1] === 0xFE) return new TextDecoder("utf-16le").decode(body.subarray(2));
  if (body.length >= 2 && body[0] === 0xFE && body[1] === 0xFF) return new TextDecoder("utf-16be").decode(body.subarray(2));
  return new TextDecoder("utf-16le").decode(body);
}

function decodeLegacy(bytes) {
  let end = bytes.length;
  while (end > 0 && (bytes[end - 1] === 0 || bytes[end - 1] === 0x20)) end -= 1;
  const slice = bytes.subarray(0, end);
  if (!slice.length) return "";
  if (slice.some((value) => value >= 0x80)) {
    try { return new TextDecoder("gbk").decode(slice).trim(); } catch { /* use latin1 */ }
  }
  return new TextDecoder("iso-8859-1").decode(slice).trim();
}

function deunsync(bytes) {
  const out = [];
  for (let i = 0; i < bytes.length; i += 1) {
    out.push(bytes[i]);
    if (bytes[i] === 0xFF && bytes[i + 1] === 0x00) i += 1;
  }
  return Uint8Array.from(out);
}

function synchsafe(bytes, offset) {
  return ((bytes[offset] & 0x7f) << 21)
    | ((bytes[offset + 1] & 0x7f) << 14)
    | ((bytes[offset + 2] & 0x7f) << 7)
    | (bytes[offset + 3] & 0x7f);
}

function u32(bytes, offset) {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function asciiAt(bytes, offset, length) {
  let text = "";
  for (let i = 0; i < length; i += 1) text += String.fromCharCode(bytes[offset + i]);
  return text;
}

function readAudioFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || "");
      const comma = raw.indexOf(",");
      resolve({ mimeType: audioMime(file), data: raw.slice(comma + 1) });
    };
    reader.onerror = () => reject(new Error("读不了这个音频"));
    reader.readAsDataURL(file);
  });
}

function audioMime(file) {
  const type = (file.type || "").toLowerCase();
  if (type.startsWith("audio/")) return type === "audio/mp3" ? "audio/mpeg" : type === "audio/x-wav" ? "audio/wav" : type;
  const ext = file.name.split(".").pop().toLowerCase();
  return { mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", flac: "audio/flac", ogg: "audio/ogg" }[ext] || "audio/mpeg";
}

function initAudioContext() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
}

function playSyntheticChords(styleType) {
  initAudioContext();
  if (audioCtx.state === "suspended") audioCtx.resume();
  const chordNotes = {
    chill: [261.63, 329.63, 392, 523.25],
    guzheng: [261.63, 293.66, 329.63, 392],
    acoustic: [196, 246.94, 293.66, 392],
  };
  const notes = chordNotes[styleType] || chordNotes.chill;
  let noteIndex = 0;
  currentSynthInterval = setInterval(() => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = styleType === "guzheng" ? "triangle" : "sine";
    osc.frequency.setValueAtTime(notes[noteIndex % notes.length], audioCtx.currentTime);
    gain.gain.setValueAtTime(0.05, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.5);
    noteIndex += 1;
  }, 280);
}

function playReferenceAudition(btn) {
  const playing = btn.classList.contains("playing");
  stopAllAuditions();
  if (playing || !referenceAudioUrl) return;
  referenceAudio = new Audio(referenceAudioUrl);
  referenceAudio.onended = () => stopAllAuditions();
  btn.classList.add("playing");
  const text = btn.querySelector(".btn-text");
  const wave = btn.querySelector(".soundwave-box");
  if (text) text.textContent = "暂停";
  if (wave) wave.classList.remove("hidden");
  const song = $("ref-song").value.trim();
  const artist = $("ref-artist").value.trim();
  $("player-track-name").textContent = [song, artist].filter(Boolean).join(" · ") || "上传的录音";
  $("global-player-bar").classList.remove("translate-y-full");
  document.body.classList.add("player-open");
  referenceAudio.play().catch(() => {
    stopAllAuditions();
    toast("这段录音播不了");
  });
}

function toggleAudioAudition(btn, trackName, styleType) {
  const playing = btn.classList.contains("playing");
  stopAllAuditions();
  if (playing) return;
  btn.classList.add("playing");
  const text = btn.querySelector(".btn-text");
  const wave = btn.querySelector(".soundwave-box");
  if (text) text.textContent = "暂停";
  if (wave) wave.classList.remove("hidden");
  playSyntheticChords(styleType);
  $("player-track-name").textContent = `${trackName} · 节奏示意`;
  $("global-player-bar").classList.remove("translate-y-full");
  document.body.classList.add("player-open");
}

function stopAllAuditions() {
  if (referenceAudio) {
    referenceAudio.onended = null;
    referenceAudio.pause();
    referenceAudio = null;
  }
  if (currentSynthInterval) {
    clearInterval(currentSynthInterval);
    currentSynthInterval = null;
  }
  document.querySelectorAll(".btn-audition").forEach((btn) => {
    btn.classList.remove("playing");
    const text = btn.querySelector(".btn-text");
    const wave = btn.querySelector(".soundwave-box");
    if (text) text.textContent = text.dataset.default || "试听";
    if (wave) wave.classList.add("hidden");
  });
  document.querySelectorAll("[data-maestro-listen].is-on").forEach((btn) => {
    btn.classList.remove("is-on");
    btn.textContent = "试听";
  });
  $("global-player-bar").classList.add("translate-y-full");
  document.body.classList.remove("player-open");
}

function armAudition(root) {
  root.querySelectorAll(".btn-audition .btn-text").forEach((node) => {
    if (!node.dataset.default) node.dataset.default = node.textContent;
  });
}

function chip(label, active, attrs) {
  return `<button type="button" ${attrs} class="tag-chip${active ? " active" : ""}">${esc(label)}</button>`;
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));
}

function toast(message) {
  const node = $("toast");
  node.textContent = message;
  node.classList.remove("translate-y-16", "opacity-0");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.add("translate-y-16", "opacity-0"), 2200);
}

bind();
boot();
showChatHum();
