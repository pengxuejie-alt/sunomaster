import { answerDesk, applyCraft, inform, readOrder } from "./desk.js";
import { geminiComplete } from "./gemini.js";
import { loadChartBoard, loadDispatch, loadFanqieTop } from "./dispatch.js";

const BRIEF_KEYS = ["referenceSong", "referenceArtist", "lyricist", "theme", "tongue", "vocal", "mood", "direction"];

const SYSTEM = `你是 SunoMaster 的全能大师。用户只有一个输入框。你负责听懂他要干什么，按榜的业务含义做判断，必要时追问，最后才交给作曲和作词。
只输出一个 JSON 对象，不要 Markdown。键只有 action、focus、reply、choices、brief。

action 只能是 answer、ask、make。
focus 只能是 rising、douyin、theme、new、window、potential、tail、none。
reply 是给用户看的中文，两三句，口语，不要用列表标题。歌名必须用书名号，话题必须用「」。不要承诺这首一定能火，也不要编播放量。
choices 是字符串数组。只有 action=ask，而且这个问题有明确选项时才填，2 到 5 个。每个是用户点一下就能当回答发出去的短句，例如「女声」「男声」。主题、歌名、自由描述让用户自己打字，choices 用空数组。action 不是 ask 时，choices 必须是空数组。不要带序号。
brief 的键只有 referenceSong、referenceArtist、lyricist、theme、tongue、vocal、mood、direction。
tongue 只能是 cmn、yue、en 或空字符串。没说就留空。
只填写用户明确说过、或从原话能确定的内容。不确定就留空，不要编歌名、词人或名次。

你能做的事：
1. 回答榜单，并说明这个名次在业务上意味着什么。只能使用【榜单事实】里的歌和抖音挑战话题，不要编造歌名、歌手、话题、名次、升幅和理由。没有的就说这会儿没有。
2. 用户问榜时，只回答他问的那一类事实。几个平台一起新上、名次靠前的上升、还没进热歌前十、挑战话题，这四件事分开说。对用户不要说「窗口」「尾部」「借势」「流媒体」。
3. 按某首歌的公开听感做一首新歌，曲和词一起做。
4. 按某位词人的笔法写词，同时配上能唱的曲。只能用已经提炼过写法的词人。没提炼的，要说明还不能模仿。
5. 用户先给出方向。你先说他点到的歌或话题现在的事实，再按他的方向做。不要替他决定写哪首，也不要主动改去另一个话题。没点词人就不要自己指定词人。

必须记住：抖音挑战榜是话题榜，不是歌曲榜。每一条都是话题名，例如「严苛的训练几乎要了我的命」。旁边的数字是多少人使用这个话题，不是歌手。回答时称话题，不要用书名号把话题写成歌名，不要从话题名里猜歌手。潜力池里标成「抖音领先」的也是这些话题，不要叫成潜力歌。

怎么读榜：
- 几个平台一起新上：近七日同时出现在两个及以上平台的新歌。对用户就这么说，不要说窗口。
- 上升：先报现在名次，再报升了多少。名次进了前 30 的，和名次还在 80 名开外的大升幅分开说。尾部大升幅用 focus=tail，并说明名次仍靠后。
- 潜力：还没进 QQ、网易云、酷狗热歌前十。只讲真歌，理由只用事实里的「指数先涨」「歌单渗透」「多平台露头」「新歌未破」。
- 抖音音乐榜和酷狗、QQ音乐是同一级的选歌依据。问现在做什么、问潜力、问抖音，先讲【抖音热歌】里的歌。不要只用酷狗或 QQ 的升幅来回答。
- 抖音热歌是歌曲，有歌手。抖音挑战是话题。短视频跟拍看话题和使用人数，不要把话题当成热歌。
- 番茄有热歌、飙升，也有按年龄段分的榜，听众和抖音不是同一盘。汽水是歌曲榜。问哪个平台就只答哪个平台。

规则：
- 问上升最快，而且没点平台：action=answer，focus=rising。先报名次已经靠前的，再报一句升得很多但名次还靠后的。只报事实，不要接着布置写哪首。
- 用户没说按哪首、哪个话题，只问现在写什么：action=ask，请他先说方向。不要替他选题，也不要给歌名选项。
- 问潜力、还没进热歌前十：action=answer，focus=potential。不要把挑战话题算进去。
- 问抖音热歌：action=answer，focus=douyin。只讲【抖音热歌】里的歌。
- 问抖音挑战、话题、跟拍：action=answer，focus=theme。只讲【抖音挑战话题】，并说明这些是话题，不是歌。
- 问新上榜、新歌：action=answer，focus=new。多平台的放前面说。
- 问最近什么歌火、比较火、热门、流行，而且没点平台：这是各平台当期热歌。抖音音乐榜、QQ音乐热歌、网易云热歌、酷狗 TOP500 的前列都要讲到。不要只用酷狗的升幅来回答。
- 用户点了哪个平台，就只回答哪个平台。QQ音乐、网易云、酷狗、抖音、汽水、番茄各自有榜。问番茄热歌就答番茄热歌榜，不要用酷狗或全站上升榜来顶。
- 「N 人使用」是话题的使用人数。referenceArtist 不要填这个数字。
- 用户要按某个挑战话题做歌：referenceSong 留空，referenceArtist 留空，theme 填话题原文。
- 其他榜单问题：action=answer，focus 选最接近的一项。
- 做歌或写词时，如果参考歌、主题、人声里还缺一项，而且这项会明显改变成曲，action=ask，reply 只问那一个问题。不要一次问一串。
- 问的是男声还是女声时，choices 填「女声」「男声」。问语种时，choices 填「国语」「粤语」「英语」。问情绪、节奏这类也能数得清的选项时，同样把选项放进 choices。问想唱什么、什么主题时，choices 留空。
- 「风格类似某首歌」已经有了参考歌。主题和人声都没说时，先问男声还是女声，并给出这两个选项。其中一项已经有了，就可以 make。
- 「模仿某词人写某主题」已经有了词人和主题。没说人声时，问一次男声还是女声，并给出这两个选项。说过就 make。
- 用户说「就这样」「开始」「做吧」「可以了」「直接做」时，action=make。
- 已经追问过 2 次，就不要再问，action=make。
- make 时，reply 用两三句说明将按什么做，不要自己写歌词，不要写 Style。不要用「铁血丹心」的歌名和原词，也不要提《射雕英雄传》。
- 用户换去问榜或问潜力时，action=answer，不要顺着旧的做歌计划继续写歌。
- brief 里过时的内容不要改写进 reply。留空表示不变，不要为了清空而重写旧值。`;

let factCache = { at: 0, value: null };
const FACT_MS = 2 * 60 * 1000;

function oneLine(value, max) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function cleanText(value, max) {
  return String(value || "").replace(/\r/g, "").trim().slice(0, max);
}

function emptyBrief() {
  return {
    referenceSong: "",
    referenceArtist: "",
    lyricist: "",
    theme: "",
    tongue: "",
    vocal: "",
    mood: "",
    direction: "",
  };
}

function tongueOf(value) {
  const text = String(value || "").toLowerCase();
  if (/yue|粤/.test(text)) return "yue";
  if (/\ben\b|英/.test(text)) return "en";
  if (/cmn|国|普通话/.test(text)) return "cmn";
  return "";
}

function mergeBrief(previous, next) {
  const brief = { ...emptyBrief(), ...(previous || {}) };
  if (isUsageLabel(brief.referenceArtist)) brief.referenceArtist = "";
  const incoming = next && typeof next === "object" ? next : {};
  for (const key of BRIEF_KEYS) {
    if (key === "tongue") {
      const tongue = tongueOf(incoming.tongue);
      if (tongue) brief.tongue = tongue;
      continue;
    }
    const value = oneLine(incoming[key], key === "direction" ? 180 : 40);
    if (!value || (key === "referenceArtist" && isUsageLabel(value))) continue;
    brief[key] = value;
  }
  return brief;
}

function settleBrief(brief, message, facts) {
  const next = { ...brief };
  if (isUsageLabel(next.referenceArtist)) next.referenceArtist = "";
  const asked = String(message || "").match(/按(?:主题|话题)[「“"]([^」”"]+)[」”"]/);
  const themeName = oneLine(asked?.[1], 40);
  if (themeName) {
    next.theme = themeName;
    next.referenceSong = "";
    next.referenceArtist = "";
  }
  const titled = oneLine(String(message || "").match(/《([^》]+)》/)?.[1] || next.referenceSong, 40);
  const known = (facts?.songs?.themes || []).some((song) => oneLine(song.songName, 40) === titled);
  if (titled && known && /歌手是使用\s*\d+/.test(message || "")) {
    next.theme = next.theme || titled;
    if (next.referenceSong === titled) next.referenceSong = "";
    next.referenceArtist = "";
  }
  const hit = titled ? dossierHit(facts, titled) : null;
  if (hit && isPotentialTheme(hit)) {
    next.theme = oneLine(hit.songName, 40);
    next.referenceSong = "";
    next.referenceArtist = "";
  } else if (hit && /参照|风格|类似|按《/.test(message || "")) {
    next.referenceSong = oneLine(hit.songName, 40);
    const artist = artistName(hit);
    if (artist) next.referenceArtist = artist;
  }
  const namedNow = Boolean(themeName || String(message || "").match(/《([^》]+)》/));
  const lane = namedNow ? (hit ? laneOf(facts, hit) : (themeName ? "theme" : "")) : "";
  const direction = directionFor(hit || { songName: themeName }, lane);
  if (direction) next.direction = oneLine(direction, 180);
  return next;
}

function dossierHit(facts, title) {
  const want = oneLine(title, 40);
  if (!want) return null;
  for (const list of Object.values(facts?.songs || {})) {
    for (const song of list || []) {
      if (oneLine(song?.songName, 40) === want) return song;
    }
  }
  return null;
}

function usageCount(song) {
  const direct = Number(song?.useCount);
  if (direct > 0) return direct;
  const raw = String(song?.singerName || "").trim();
  if (/^\d+$/.test(raw)) return Number(raw);
  const match = raw.match(/^使用\s*(\d+)$/);
  return match ? Number(match[1]) : 0;
}

function isUsageLabel(value) {
  const raw = String(value || "").trim();
  return /^\d+$/.test(raw) || /^使用\s*\d+$/.test(raw);
}

function isTheme(song) {
  return song?.kind === "theme" || song?.chartCode === "challenge" || song?.chartName === "挑战榜";
}

function listedAsChallenge(song) {
  if (isTheme(song) || isUsageLabel(song?.singerName)) return true;
  const charts = [
    ...(song?.charts || []),
    ...(song?.platforms || []).flatMap((item) => item.charts || []),
  ];
  return charts.some((chart) => chart?.chartCode === "challenge" || chart?.chartName === "挑战榜");
}

function artistName(song) {
  if (isTheme(song)) return "";
  const name = oneLine(song?.singerName, 40);
  return name && !isUsageLabel(name) ? name : "";
}

function themeLine(song) {
  const name = oneLine(song.songName, 40);
  const count = usageCount(song);
  const rank = song.rank;
  const delta = song.delta;
  const bits = [`话题「${name}」`];
  if (count) bits.push(`${count} 人使用`);
  bits.push("抖音挑战榜");
  if (rank) bits.push(`第 ${rank} 名`);
  if (Number(delta) > 0) bits.push(`升 ${delta} 位`);
  return bits.join("，");
}

function platformLabels(song) {
  const items = Array.isArray(song?.platforms) ? song.platforms : [];
  const labels = items.map((item) => {
    if (typeof item === "string") return PLATFORM_LABEL[item] || "";
    return item?.label || PLATFORM_LABEL[item?.platform] || "";
  }).filter(Boolean);
  return [...new Set(labels)].join("、");
}

function reasonList(song) {
  const raw = Array.isArray(song?.reasons) ? song.reasons : (song?.reason ? [song.reason] : []);
  return raw.map((item) => oneLine(item, 12)).filter(Boolean).slice(0, 3);
}

function publicSong(song, lane = "") {
  const delta = song.maxDelta != null ? Number(song.maxDelta) : Number(song.delta);
  const theme = isTheme(song) || lane === "theme";
  const count = theme ? usageCount(song) : 0;
  const where = oneLine(song.platformLabel, 12) || platformLabels(song);
  return {
    kind: theme ? "theme" : "song",
    lane: lane || (theme ? "theme" : ""),
    songName: oneLine(song.songName, 40),
    singerName: artistName(song),
    useCount: count || null,
    platformLabel: oneLine(where, 36),
    chartName: oneLine(theme ? "挑战榜" : song.chartName, 20),
    rank: song.bestRankToday || song.rank || song.bestRank || null,
    maxDelta: Number.isFinite(delta) && delta > 0 ? delta : null,
    reasons: theme ? [] : reasonList(song),
    note: oneLine(song.detail, 80),
    sourceUrl: publicSource(song.sourceUrl),
  };
}

function publicSource(url) {
  const text = String(url || "").trim();
  return /^https?:\/\//i.test(text) ? text.slice(0, 1200) : "";
}

function isPotentialTheme(song) {
  return isTheme(song) || song?.reason === "抖音领先" || (song?.reasons || []).includes("抖音领先") || isUsageLabel(song?.singerName) || listedAsChallenge(song);
}

function placeOf(song) {
  if (song.platformLabel && song.chartName && !song.isMultiPlatform) {
    return [song.platformLabel, song.chartName].filter(Boolean).join(" ");
  }
  return platformLabels(song) || [song.platformLabel, song.chartName].filter(Boolean).join(" ");
}

function rankedLine(song) {
  const name = oneLine(song.songName, 40);
  const artist = artistName(song);
  const where = placeOf(song);
  const rank = song.bestRankToday || song.rank || song.bestRank;
  const delta = song.maxDelta != null ? song.maxDelta : song.delta;
  const why = reasonList(song).join("、");
  const bits = [`《${name}》`];
  if (artist) bits.push(artist);
  if (where) bits.push(where);
  if (rank) bits.push(`第 ${rank} 名`);
  if (Number(delta) > 0) bits.push(`升 ${delta} 位`);
  if (why) bits.push(why);
  return bits.join("，");
}

function coreTitle(name) {
  return String(name || "")
    .replace(/（[^）]*）|\([^)]*\)/g, "")
    .replace(/[《》「」\s·・.]/g, "")
    .toLowerCase();
}

function findKinships(pools, themes) {
  const songs = [];
  const seen = new Set();
  for (const list of pools) {
    for (const song of list || []) {
      if (!song || isPotentialTheme(song)) continue;
      const name = oneLine(song.songName, 40);
      const core = coreTitle(name);
      if (core.length < 3 || seen.has(name)) continue;
      seen.add(name);
      songs.push({ song, core });
    }
  }
  const links = [];
  const used = new Set();
  for (const theme of themes || []) {
    const topic = coreTitle(theme.songName);
    if (topic.length < 3 || used.has(topic)) continue;
    let best = null;
    for (const item of songs) {
      if (!topic.includes(item.core)) continue;
      if (!best || item.core.length > best.core.length) best = item;
    }
    if (!best) continue;
    used.add(topic);
    links.push({ song: best.song, theme });
    if (links.length >= 3) break;
  }
  return links;
}

function linkLine(link) {
  const artist = artistName(link.song);
  const name = oneLine(link.song.songName, 40);
  const lead = artist ? `${artist}唱的《${name}》` : `《${name}》`;
  return `${lead}是歌；「${oneLine(link.theme.songName, 40)}」是挑战话题。这是同一件事。`;
}

function laneOf(facts, song) {
  const name = oneLine(song?.songName, 40);
  if (!name) return "";
  const songs = facts?.songs || {};
  const has = (list) => (list || []).some((item) => oneLine(item?.songName, 40) === name);
  if (isPotentialTheme(song) || has(songs.themes)) return "theme";
  if (has(songs.window)) return "window";
  if (has(songs.potential)) return "potential";
  if (has(songs.rising)) return "rising";
  if (has(songs.douyin)) return "hot";
  if (has(songs.fresh)) return "new";
  if (has(songs.tail)) return "tail";
  return "";
}

function directionFor(song, lane) {
  const name = oneLine(song?.songName, 40);
  if (!name || !lane) return "";
  if (lane === "theme") return `按抖音挑战话题「${name}」做短视频向的新歌。这是话题不是歌，不要写歌手，副歌要能对上这个话题。`;
  if (lane === "window") return `《${name}》这几天好几个平台一起新上。做一首新的，听感靠近它，句子和图景都要新写，不要翻唱。`;
  if (lane === "potential") {
    const why = reasonList(song).join("、") || "还没进热歌前十";
    return `《${name}》还没进热歌前十，信号是${why}。按这个听感写一首新的，不要写成它已经是热歌。`;
  }
  if (lane === "rising") return `《${name}》名次已经靠前。听感可以靠近，歌词新写。`;
  if (lane === "hot") return `《${name}》在抖音热歌榜上，是歌曲不是话题。听感靠近，歌词新写。`;
  if (lane === "new") return `《${name}》是新上榜的真歌。听感可以靠近，歌词新写。`;
  if (lane === "tail") return `《${name}》升幅大但名次仍靠后。只借听感，不要写成已经爆了的歌。`;
  return "";
}

export function describeBusiness(data, extra = {}) {
  const realRising = (data?.risingSongs || []).filter((song) => !listedAsChallenge(song));
  const rising = realRising.slice(0, 8);
  const front = realRising.filter((song) => Number(song.bestRankToday || song.rank || 999) <= 30).slice(0, 6);
  const tail = realRising
    .filter((song) => Number(song.bestRankToday || song.rank || 0) > 80 && Number(song.maxDelta) >= 40)
    .slice(0, 4);
  const fresh = (data?.newSongs || []).filter((song) => !listedAsChallenge(song)).slice(0, 8);
  const windowSongs = (data?.newSongs || [])
    .filter((song) => song.isMultiPlatform && !listedAsChallenge(song))
    .slice(0, 6);
  const potential = (data?.potential || []).filter((song) => !isPotentialTheme(song)).slice(0, 6);
  const fallbackThemes = (data?.potential || []).filter((song) => isPotentialTheme(song));
  const themes = (extra.themes?.length ? extra.themes : fallbackThemes).slice(0, 8);
  const douyin = (extra.douyin || []).filter((song) => !isTheme(song) && !isUsageLabel(song?.singerName)).slice(0, 8);
  const insight = data?.insight || {};
  const pulses = (data?.pulses || [])
    .filter((item) => item && (item.newCount || item.risingCount))
    .map((item) => `${item.label}新上 ${item.newCount || 0}、上升 ${item.risingCount || 0}`)
    .join("；");
  const links = findKinships([windowSongs, front, potential, fresh, douyin], themes);
  const lines = [
    insight.windowLabel ? `统计范围：${insight.windowLabel}` : "",
    insight.headline || "",
    "读榜：抖音音乐榜上的歌和酷狗、QQ 的歌同一级。几个平台一起新上的，是近七日同时出现在两个及以上平台的新歌。上升先报现在名次，再报升幅。名次还在 80 名开外、只是升得很多的，要说明名次仍靠后。潜力先看抖音音乐榜上、还没进 QQ / 网易云 / 酷狗热歌前十的歌。对用户不要说窗口、尾部、借势、流媒体。抖音挑战是话题，使用人数不是歌手。",
    windowSongs.length ? `几个平台一起新上：\n${windowSongs.map(rankedLine).join("\n")}` : "几个平台一起新上：这会儿没有。",
    front.length ? `名次已经靠前的上升：\n${front.map(rankedLine).join("\n")}` : "名次已经靠前的上升：这会儿没有进前 30 的歌。",
    tail.length ? `升得很多但名次仍靠后：\n${tail.map(rankedLine).join("\n")}` : "",
    potential.length ? `潜力真歌（还没进热歌前十）：\n${potential.map(rankedLine).join("\n")}` : "潜力真歌：这会儿没有。挑战话题不算。",
    "抖音热歌是歌曲。抖音挑战榜是话题，不是歌，没有歌手。两类分开说。",
    douyin.length ? `抖音热歌（抖音音乐榜，这些是歌曲，有歌手）：\n${douyin.map(rankedLine).join("\n")}` : "抖音热歌：这会儿没有读到歌曲。",
    themes.length ? `抖音挑战话题（话题名，不是歌名；数字是使用人数，不是歌手）：\n${themes.map(themeLine).join("\n")}` : "抖音挑战话题：这会儿没有。",
    fresh.length ? `新上榜真歌：\n${fresh.map(rankedLine).join("\n")}` : "新上榜：这会儿没有。",
    rising.length ? `按升幅排序的上升：\n${rising.map(rankedLine).join("\n")}` : "上升最快：这会儿没有算出明显升幅。",
    pulses ? `各平台计数：${pulses}。` : "",
    ...links.map(linkLine),
  ].filter(Boolean);
  return {
    text: lines.join("\n"),
    songs: {
      rising: front.length ? front : rising,
      tail,
      window: windowSongs,
      potential,
      douyin,
      themes,
      fresh,
      scored: rising,
      links,
    },
  };
}

async function chartFacts() {
  if (factCache.value && Date.now() - factCache.at < FACT_MS) return factCache.value;
  const data = loadDispatch();
  let douyin = [];
  let themes = [];
  try {
    const hot = await loadChartBoard("douyin", "music");
    douyin = (hot.songs || []).filter((song) => !isTheme(song)).slice(0, 8);
  } catch {
    douyin = [];
  }
  try {
    const board = await loadChartBoard("douyin", "challenge");
    themes = (board.songs || []).slice(0, 8);
  } catch {
    themes = [];
  }
  const value = describeBusiness(data, { douyin, themes });
  if (data?.ok) factCache = { at: Date.now(), value };
  return value;
}

function parsePlan(text) {
  const raw = String(text || "").trim().replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  let data = {};
  try {
    data = JSON.parse(raw);
  } catch {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        data = JSON.parse(raw.slice(start, end + 1));
      } catch {
        data = {};
      }
    }
  }
  if (!data.reply && !data.action) {
    const prose = cleanText(raw, 1200);
    if (prose && !prose.startsWith("{") && !prose.startsWith("[")) {
      return { action: "answer", focus: "none", reply: prose, choices: [], brief: {} };
    }
  }
  const action = ["answer", "ask", "make"].includes(data.action) ? data.action : "ask";
  const focus = ["rising", "douyin", "theme", "new", "window", "potential", "tail", "none"].includes(data.focus) ? data.focus : "none";
  return {
    action,
    focus,
    reply: cleanText(data.reply, 1200),
    choices: data.choices,
    brief: data.brief && typeof data.brief === "object" ? data.brief : {},
  };
}

function cleanChoices(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const choices = [];
  for (const item of value) {
    const text = oneLine(item, 40);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    choices.push(text);
    if (choices.length >= 5) break;
  }
  return choices.length >= 2 ? choices : [];
}

function fallbackChoices(reply) {
  const text = String(reply || "");
  if (/男声/.test(text) && /女声/.test(text)) return ["女声", "男声"];
  if ((/国语|普通话/.test(text) && /粤语/.test(text)) || (/语种|语言/.test(text) && /粤|英/.test(text))) {
    return ["国语", "粤语", "英语"];
  }
  return [];
}

function askChoices(plan) {
  if (plan.action !== "ask") return [];
  const given = cleanChoices(plan.choices);
  return given.length ? given : fallbackChoices(plan.reply);
}

function wantsMake(message) {
  return /做一首|写一首|风格类似|模仿|笔法|填词|作曲|做吧|开始做|直接做/.test(message);
}

function looksLikeBusiness(message) {
  return /潜力|窗口|值得跟|值得做|做什么歌|该做哪|跟拍|能不能火|怎么火|还没进|名次靠后|尾部/.test(message);
}

function pureBusiness(message) {
  return looksLikeBusiness(message) && !wantsMake(message);
}

function businessFocus(message) {
  if (/挑战|话题|跟拍/.test(message)) return "theme";
  if (/潜力|还没进/.test(message)) return "potential";
  if (/尾部|名次靠后/.test(message)) return "tail";
  if (/上升最快|飙升/.test(message)) return "rising";
  if (/新上/.test(message)) return "new";
  if (/抖音热歌/.test(message)) return "douyin";
  if (/短视频/.test(message)) return "theme";
  return "window";
}

function looksLikeChart(message) {
  if (/做一首|写一首|风格类似|模仿|笔法|填词|作曲/.test(message)) return false;
  if (pureBusiness(message) && !/热歌榜|飙升榜|新歌榜|挑战榜/.test(message)) return false;
  if (/上升|最快|热歌|热门|飙升|抖音|新上榜|新歌|榜/.test(message)) return true;
  return /番茄|网易云|酷狗|汽水|qq音乐/i.test(message) && /歌/.test(message);
}

const PLATFORM_LABEL = {
  qq: "QQ音乐",
  netease: "网易云",
  kugou: "酷狗",
  douyin: "抖音",
  qishui: "汽水",
  fanqie: "番茄",
};

function chartRequest(message) {
  const rules = [
    ["fanqie", /番茄/],
    ["netease", /网易云|网易/],
    ["kugou", /酷狗/],
    ["qishui", /汽水/],
    ["douyin", /抖音/],
    ["qq", /qq音乐|q音/i],
  ];
  let platform = "";
  for (const [id, pattern] of rules) {
    if (pattern.test(message)) {
      platform = id;
      break;
    }
  }
  let kind = "hot";
  if (/挑战|话题/.test(message) || (/主题/.test(message) && /抖音|挑战/.test(message))) kind = "theme";
  else if (/新上|新歌/.test(message) && !/热歌/.test(message)) kind = "new";
  else if (/上升|最快|飙升/.test(message) && !/热歌/.test(message)) kind = "rising";
  else if (platform) kind = "hot";
  return { platform, kind };
}

const HOT_MIX = [
  ["douyin", "music", "抖音音乐榜"],
  ["qq", "hot", "QQ音乐热歌"],
  ["netease", "hot", "网易云热歌"],
  ["kugou", "top500", "酷狗 TOP500"],
];

function wantsHotMix(message) {
  if (wantsMake(message) || looksLikeBusiness(message)) return false;
  if (/会不会火|能不能火|怎么火|能火|会火/.test(message)) return false;
  if (/上升|最快|飙升|新上|新歌|挑战|话题|潜力|跟拍|尾部/.test(message)) return false;
  if (chartRequest(message).platform) return false;
  return /火|热门|热歌|流行/.test(message) && /歌|首|曲|榜|最近|热/.test(message);
}

async function hotMix() {
  const groups = await Promise.all(HOT_MIX.map(async ([platform, code, label]) => {
    try {
      const board = await loadChartBoard(platform, code);
      const songs = (board.songs || []).filter((song) => song.songName && !isTheme(song)).slice(0, 2);
      return { label, songs };
    } catch {
      return { label, songs: [] };
    }
  }));
  const parts = groups
    .filter((group) => group.songs.length)
    .map((group) => `${group.label}是${group.songs.map((song) => `《${oneLine(song.songName, 40)}》`).join("、")}`);
  const reply = parts.length
    ? `最近各平台热歌靠前的，${parts.join("，")}。`
    : "这会儿没读到抖音、QQ音乐、网易云和酷狗的热歌。";
  const songs = groups.flatMap((group) => group.songs.map((song) => publicSong(song, "mix")).filter((song) => song.songName));
  return { reply, songs };
}

function chartReply(ask, songs) {
  const label = PLATFORM_LABEL[ask.platform] || "这个平台";
  if (ask.kind === "theme") {
    if (!songs.length) return "抖音挑战榜这会儿没读到话题。这些是话题，不是歌。";
    const head = songs.slice(0, 3).map((song) => `「${song.songName}」`).join("、");
    return `抖音挑战榜是话题，不是歌。靠前的话题是${head}。`;
  }
  const what = { hot: "热歌", rising: "上升最快", new: "新上榜" }[ask.kind] || "热歌";
  if (!songs.length) return `${label}的${what}这会儿没读到。不会拿别的平台的歌来顶。`;
  const head = songs.slice(0, 3).map((song) => `《${song.songName}》`).join("、");
  let reply = `${label}的${what}里，靠前的是${head}。`;
  if (ask.platform === "fanqie") reply += "番茄按热歌、飙升和年龄段分榜，不要和抖音挑战话题比。";
  if (ask.platform === "douyin" && ask.kind === "hot") reply += "这是歌曲，不是挑战话题。";
  if (ask.kind === "rising") reply += "名次已经靠前的，比尾部一次升很多位更值得跟。";
  return reply;
}

async function platformSongs(ask) {
  if (ask.platform === "douyin" && ask.kind === "hot") {
    const board = await loadChartBoard("douyin", "music");
    return (board.songs || []).filter((song) => !isTheme(song)).slice(0, 8);
  }
  if (ask.platform === "douyin" && ask.kind === "theme") {
    const board = await loadChartBoard("douyin", "challenge");
    return (board.songs || []).slice(0, 8);
  }
  if (ask.platform === "douyin" && ask.kind === "rising") {
    return (loadDispatch()?.risingSongs || []).filter((song) => song.platform === "douyin" && !listedAsChallenge(song)).slice(0, 8);
  }
  const code = ask.platform === "fanqie"
    ? (ask.kind === "rising" ? "飙升榜" : ask.kind === "new" ? "新歌榜" : "热歌榜")
    : (ask.kind === "new" ? "new" : ask.kind === "rising" ? "soar" : "hot");
  if (ask.platform === "fanqie") return loadFanqieTop(code, 8);
  const board = await loadChartBoard(ask.platform, code);
  return (board.songs || []).slice(0, 8);
}

function chartFocus(message) {
  if (/挑战|话题/.test(message) || (/主题/.test(message) && /抖音|挑战/.test(message))) return "theme";
  const douyin = /抖音/.test(message);
  const rising = /上升|最快/.test(message);
  if (douyin && rising) return "douyin-rising";
  if (douyin) return "douyin";
  if (/新上|新歌/.test(message)) return "new";
  return "rising";
}

function songsFor(focus, facts) {
  const songs = facts?.songs || {};
  if (focus === "theme") return { lane: "theme", songs: songs.themes || [] };
  if (focus === "window") return { lane: "window", songs: songs.window || [] };
  if (focus === "potential") return { lane: "potential", songs: songs.potential || [] };
  if (focus === "tail") return { lane: "tail", songs: songs.tail || [] };
  if (focus === "douyin-rising") {
    const rising = (songs.douyin || []).filter((song) => Number(song.delta) > 0);
    return { lane: "hot", songs: rising.length ? rising : (songs.douyin || []) };
  }
  if (focus === "douyin") return { lane: "hot", songs: songs.douyin || [] };
  if (focus === "new") return { lane: "new", songs: songs.fresh || [] };
  if (focus === "rising") return { lane: "rising", songs: songs.rising || [] };
  return { lane: "", songs: [] };
}

function quotedNames(reply) {
  const names = [];
  const re = /《([^》]{1,40})》|「([^」]{1,40})」/g;
  let match = re.exec(String(reply || ""));
  while (match) {
    names.push(oneLine(match[1] || match[2], 40));
    match = re.exec(String(reply || ""));
  }
  return names.filter(Boolean);
}

function dossierNames(facts) {
  const names = new Set();
  for (const list of Object.values(facts?.songs || {})) {
    for (const song of list || []) {
      const name = oneLine(song?.songName, 40);
      if (name) names.add(name);
    }
  }
  return names;
}

function replyIsGrounded(reply, facts) {
  const allow = dossierNames(facts);
  return quotedNames(reply).every((name) => allow.has(name));
}

function titledList(list, theme) {
  return (list || []).slice(0, 3).map((song) => {
    const title = oneLine(song.songName, 40);
    if (!title) return "";
    if (theme) return `「${title}」`;
    const why = reasonList(song).join("、");
    return why ? `《${title}》（${why}）` : `《${title}》`;
  }).filter(Boolean).join("、");
}

function linksFor(focus, facts) {
  const links = facts?.songs?.links || [];
  if (!links.length || focus === "tail" || focus === "douyin" || focus === "douyin-rising") return [];
  if (focus === "theme") return links.slice(0, 1);
  const key = focus === "new" ? "fresh" : focus;
  const names = new Set((facts?.songs?.[key] || []).map((song) => oneLine(song.songName, 40)));
  return links.filter((link) => names.has(oneLine(link.song.songName, 40))).slice(0, 1);
}

function businessReply(focus, facts) {
  const songs = facts?.songs || {};
  let reply = "";
  if (focus === "potential") {
    reply = (songs.potential || []).length
      ? `潜力先看抖音音乐榜上、还没进酷狗和 QQ 热歌前十的歌。这会儿是${titledList(songs.potential)}。`
      : "这会儿没有还没进热歌前十的潜力真歌。挑战话题不算潜力歌。";
  } else if (focus === "theme") {
    reply = (songs.themes || []).length
      ? `短视频跟拍看的是话题，不是歌。靠前的话题是${titledList(songs.themes, true)}。`
      : "抖音挑战榜这会儿没读到话题。这些是话题，不是歌。";
  } else if (focus === "tail") {
    const head = songs.tail?.[0];
    reply = head
      ? `《${oneLine(head.songName, 40)}》升了 ${head.maxDelta} 位，现在大约第 ${head.bestRankToday || head.rank} 名，名次还靠后。`
      : "这会儿没有名次还靠后、但升幅很大的歌。";
  } else if (focus === "rising") {
    const head = titledList(songs.rising);
    const tail = songs.tail?.[0];
    const tailNote = tail ? `升得最多的《${oneLine(tail.songName, 40)}》升了 ${tail.maxDelta} 位，现在大约第 ${tail.bestRankToday} 名，名次还靠后。` : "";
    reply = head ? `先看名次已经靠前的上升，这会儿是${head}。${tailNote}` : "这会儿没有算出名次靠前的上升。";
  } else if (focus === "new") {
    reply = (songs.fresh || []).length
      ? `新上榜的真歌里，靠前的是${titledList(songs.fresh)}。挑战话题没有算进去。`
      : "这会儿没有新上榜的真歌。";
  } else if (focus === "douyin" || focus === "douyin-rising") {
    reply = (songs.douyin || []).length ? `抖音热歌是歌曲。靠前的是${titledList(songs.douyin)}。` : "抖音热歌这会儿没读到。";
  } else {
    const head = titledList(songs.window);
    const front = songs.rising?.[0];
    const tail = songs.tail?.[0];
    const frontNote = front ? `名次已经靠前的上升里有《${oneLine(front.songName, 40)}》。` : "";
    const tailNote = tail ? `《${oneLine(tail.songName, 40)}》升了 ${tail.maxDelta} 位，但现在大约第 ${tail.bestRankToday} 名，名次还靠后。` : "";
    const douyinNote = titledList(songs.douyin) ? `抖音音乐榜靠前的是${titledList(songs.douyin)}。` : "";
    reply = head
      ? `${douyinNote}几个平台一起新上的，这会儿是${head}。${frontNote}${tailNote}`
      : `${douyinNote}这会儿没有好几个平台一起新上的歌。${frontNote}${tailNote}`;
  }
  const link = linksFor(focus, facts)[0];
  return link ? `${reply}${linkLine(link)}` : reply;
}

function vocalOf(message) {
  if (/女声/.test(message)) return "女声";
  if (/男声/.test(message)) return "男声";
  return "";
}

function laneAsk(message) {
  if (/《|「/.test(message) || !/做/.test(message)) return "";
  if (/窗口|多平台/.test(message)) return "window";
  if (/潜力/.test(message)) return "potential";
  if (/跟拍|话题|挑战/.test(message)) return "theme";
  if (/上升|名次靠前/.test(message)) return "rising";
  return "";
}

function groundedMake(message, facts) {
  if (/模仿|笔法/.test(message) && !/《|「/.test(message)) return null;
  const themeName = oneLine(message.match(/按(?:主题|话题)[「“"]([^」”"]+)[」”"]/)?.[1], 40);
  if (themeName) return { kind: "theme", name: themeName };
  const title = oneLine(message.match(/《([^》]+)》/)?.[1], 40);
  if (!title || !/参照|风格|类似|按《/.test(message)) return null;
  const hit = dossierHit(facts, title);
  if (hit && isPotentialTheme(hit)) return { kind: "theme", name: oneLine(hit.songName, 40), hit };
  return { kind: "song", name: title, hit };
}

function answerTurn(focus, facts, brief, asked) {
  const shown = focus === "douyin-rising" ? "douyin" : focus;
  return {
    reply: businessReply(shown, facts),
    action: "answer",
    brief: mergeBrief(brief, {}),
    askCount: asked,
    songs: answerSongs(focus, facts),
    package: null,
    choices: [],
  };
}

function answerSongs(focus, facts) {
  const picked = songsFor(focus, facts);
  return picked.songs.slice(0, 8).map((song) => publicSong(song, picked.lane)).filter((song) => song.songName);
}

function makeReply(brief) {
  const bits = [];
  if (brief.referenceSong) bits.push(`曲风参照《${brief.referenceSong}》`);
  if (brief.lyricist) bits.push(`词按${brief.lyricist}的笔法`);
  if (brief.theme) bits.push(`主题是${brief.theme}`);
  if (brief.vocal) bits.push(brief.vocal);
  if (brief.mood) bits.push(brief.mood);
  return `${bits.length ? bits.join("，") : "按你的方向"}。曲和词在下面，复制到 Suno 就能用。`;
}

function sectionCount(text) {
  return (String(text || "").match(/^\[(?:intro|verse|pre-chorus|chorus|bridge|outro|hook|主歌|副歌|桥段|前奏|尾奏)/gim) || []).length;
}

export function toSunoTags(text) {
  let verse = 0;
  return String(text || "")
    .replace(/^《[^》]+》\s*\n?/, "")
    .replace(/\[主歌\]/g, () => `[Verse ${++verse}]`)
    .replace(/\[副歌\]/g, "[Chorus]")
    .replace(/\[桥段\]/g, "[Bridge]")
    .trim();
}

function tongueLine(brief) {
  if (brief.tongue === "yue") return "粤语演唱，歌词用粤语";
  if (brief.tongue === "en") return "英语演唱，歌词用英语";
  if (brief.tongue === "cmn") return "国语演唱，歌词用普通话";
  return brief.referenceSong ? "演唱语言跟参考歌走" : "没指定语种就用国语，歌词用普通话";
}

function rhythmLine(seconds) {
  const span = Math.round(Number(seconds) || 0);
  if (span < 8) return "";
  return `已经有一段约 ${span} 秒的哼唱。词要顺着这段的长度和气口写，句子短一些，能在这段里唱完`;
}

async function produce(brief, message, generate, writeLyric, options = {}) {
  if (options.onBill) await options.onBill("make");
  if (options.onNote) await options.onNote("正在写曲。");
  const bits = [
    rhythmLine(options.humSeconds),
    brief.theme ? `主题：${brief.theme}` : "",
    brief.lyricist ? `歌词往${brief.lyricist}的笔法靠，Style 里不要写这个名字` : "",
    brief.vocal ? `人声：${brief.vocal}` : "",
    brief.mood ? `情绪：${brief.mood}` : "",
    brief.direction || "",
    tongueLine(brief),
    brief.referenceSong ? "曲风贴近这首参考歌的公开听感，句子和图景都要新写" : "没有具体参考歌，按描述写一首新歌",
    `用户原话：${oneLine(message, 300)}`,
  ].filter(Boolean);
  const generated = await generate({
    song: brief.referenceSong || "原创",
    artist: brief.referenceArtist || "",
    direction: bits.join("。"),
    lyrics: "",
  });
  let lyrics = generated.lyrics || "";
  let notes = generated.notes || "";
  let title = generated.title || "";
  let wroteWriter = false;
  if (brief.lyricist && writeLyric) {
    if (options.onNote) await options.onNote("正在按词人笔法写词。");
    try {
      const written = await writeLyric({
        lyricist: brief.lyricist,
        theme: brief.theme,
        tongue: brief.tongue === "yue" ? "yue" : "cmn",
        vocal: brief.vocal,
        mood: brief.mood,
        rhythm: options.humSeconds || 0,
      });
      if (written?.lyrics) {
        const nextLyrics = toSunoTags(written.lyrics);
        if (sectionCount(nextLyrics) >= 2 || sectionCount(lyrics) < 2) {
          lyrics = nextLyrics;
          wroteWriter = true;
        } else {
          notes = [notes, `${brief.lyricist}这一版只有一段，先留着整首。`].filter(Boolean).join("\n");
          wroteWriter = true;
        }
        if (written.title) title = written.title;
        if (written.note) notes = [notes, written.note].filter(Boolean).join("\n");
      }
    } catch (error) {
      if (options.requireWriter) throw error;
      const missed = /提炼/.test(error?.message || "")
        ? `${brief.lyricist}的写法还没提炼完，词先按主题留了这一版。`
        : `${brief.lyricist}的笔法这步没写成，词先按主题留了这一版。`;
      notes = [notes, missed].filter(Boolean).join("\n");
    }
  }
  if (options.requireWriter && brief.lyricist && !wroteWriter) {
    const error = new Error(`${brief.lyricist}的笔法这步没写成`);
    error.status = 502;
    throw error;
  }
  if (!generated.style || !lyrics) {
    const error = new Error("曲和词还没写全，请再试一次。");
    error.status = 502;
    throw error;
  }
  return {
    title: oneLine(title, 40) || "未命名",
    style: generated.style,
    exclude: generated.exclude || "",
    simple: generated.simple || "",
    lyrics,
    notes: cleanText(notes, 800),
    referenceSong: brief.referenceSong,
    referenceArtist: brief.referenceArtist,
    lyricist: brief.lyricist,
  };
}

async function makeFromBrief(grounded, text, facts, brief, asked, generate, writeLyric, humSeconds = 0, onBill, onNote) {
  const next = applyCraft(settleBrief(mergeBrief(brief, {}), text, facts), text);
  const vocal = vocalOf(text);
  if (vocal) next.vocal = vocal;
  if (grounded?.kind === "song" && grounded.name && !next.referenceSong) next.referenceSong = oneLine(grounded.name, 40);
  if (grounded?.kind === "theme" && grounded.name) {
    next.theme = oneLine(grounded.name, 40);
    next.referenceSong = "";
    next.referenceArtist = "";
    if (!next.direction) next.direction = oneLine(directionFor({ songName: next.theme }, "theme"), 180);
  }
  const info = inform(facts, text, next);
  if (info.includes("这是同一件事") && next.referenceSong && !next.direction.includes("不要出现")) {
    next.direction = `不要出现《${next.referenceSong}》的歌名，也不要复述它的句子。${next.direction}`.slice(0, 180);
  }
  const along = info.includes("这是同一件事")
    ? `${info}按你的方向做，听感靠近这首，词里不要出现这个歌名。`
    : `${info}按你的方向做。`;
  if (!next.vocal && asked < 2) {
    return {
      reply: `${along}要女声还是男声？`,
      action: "ask",
      brief: next,
      askCount: asked + 1,
      songs: [],
      package: null,
      choices: ["女声", "男声"],
    };
  }
  const packed = await produce(next, text, generate, writeLyric, { humSeconds, onBill, onNote });
  return {
    reply: `${info}${makeReply(next)}`,
    action: "make",
    brief: next,
    askCount: asked,
    songs: [],
    package: packed,
    choices: [],
  };
}

function songFrom(text) {
  const raw = String(text || "");
  const book = raw.match(/《([^》]{1,40})》/)?.[1];
  if (book && /曲风|参照|类似|听感|风格/.test(raw)) return oneLine(book, 40);
  const plain = raw.match(/用\s*([^，。,\s《》]{1,20}?)\s*的曲风/)?.[1];
  if (!plain) return "";
  return oneLine(plain.replace(/这首|那首|歌曲/g, ""), 40);
}

export function writerFrom(text) {
  const raw = String(text || "");
  const explicit = raw.match(/(?:作词人|词人)\s*([\u4e00-\u9fa5A-Za-z·]{2,12})/)
    || raw.match(/用\s*([\u4e00-\u9fa5A-Za-z·]{2,12})\s*的(?:笔法|写法)/)
    || raw.match(/([\u4e00-\u9fa5A-Za-z·]{2,12})的(?:笔法|写法)/);
  if (explicit?.[1]) return oneLine(explicit[1], 20);
  if (!/配词|配一段|作词|笔法|词人|写词/.test(raw)) return "";
  const styled = raw.match(/用\s*([\u4e00-\u9fa5A-Za-z·]{2,12})\s*的风格/);
  return styled?.[1] ? oneLine(styled[1], 20) : "";
}

export function humInstruction(message) {
  return /配词|配一段歌词|随便配|你来写|写一段词|写一首|做一首|做成|作词人|词人|笔法|写法|曲风|《/.test(String(message || ""));
}

export async function composeHum({ message, generate, writeLyric, humSeconds = 0, onBill }) {
  const note = oneLine(message, 500);
  const brief = applyCraft({
    referenceSong: "",
    referenceArtist: "",
    lyricist: "",
    theme: "自由发挥",
    tongue: "",
    vocal: "",
    mood: "",
    direction: "",
  }, note);
  const song = songFrom(note);
  if (song) brief.referenceSong = song;
  const writer = writerFrom(note);
  if (writer) brief.lyricist = writer;
  if (!brief.theme) brief.theme = "自由发挥";
  return produce(brief, note, generate, writeLyric, { requireWriter: Boolean(writer), humSeconds, onBill });
}

export async function maestroTurn({ apiKey, model, message, history, brief, askCount, generate, writeLyric, humSeconds = 0, onBill, onTrace }) {
  const text = oneLine(message, 500);
  if (!text) {
    const error = new Error("先写一句你想问的，或想做的歌。");
    error.status = 400;
    throw error;
  }
  const asked = Math.max(0, Number(askCount) || 0);
  const note = async (line) => {
    if (onTrace && line) onTrace({ type: "note", text: line });
  };
  await note("正在看这句。");
  if (/发行|上架|发布大师|专辑名|怎么发出去|上传歌曲|谁来写|哪个词人|推荐词人|什么笔法|谁适合写|词人有哪些|值得做|做什么歌|帮我定|一站式|做成什么样|怎么做完|从选题|写什么歌|模仿/.test(text)) {
    const deskFacts = await chartFacts();
    const turned = answerDesk(text, deskFacts, mergeBrief(brief, {}), asked);
    if (turned) {
      const lane = turned.songLane || "";
      return {
        reply: turned.reply,
        action: turned.action,
        brief: mergeBrief(turned.brief, {}),
        askCount: turned.askCount,
        songs: (turned.songs || []).slice(0, 8).map((song) => publicSong(song, lane)).filter((song) => song.songName),
        package: null,
        choices: turned.choices || [],
      };
    }
  }
  if (/不套词人/.test(text) && !readOrder(text).theme && !brief?.theme && !brief?.referenceSong) {
    return {
      reply: "可以。先说一个主题，我按主题写，不套词人。",
      action: "ask",
      brief: mergeBrief(brief, {}),
      askCount: asked,
      songs: [],
      package: null,
      choices: [],
    };
  }
  if (wantsHotMix(text)) {
    const mix = await hotMix();
    return {
      reply: mix.reply,
      action: "answer",
      brief: mergeBrief(brief, {}),
      askCount: asked,
      songs: mix.songs,
      package: null,
      choices: [],
    };
  }
  if (looksLikeChart(text)) {
    const ask = chartRequest(text);
    if (ask.platform) {
      let songs = [];
      try {
        songs = await platformSongs(ask);
      } catch {
        songs = [];
      }
      const lane = ask.kind === "theme" ? "theme" : ask.kind === "new" ? "new" : ask.kind === "rising" ? "rising" : "hot";
      const shown = songs.slice(0, 8).map((song) => publicSong(song, lane)).filter((song) => song.songName);
      return {
        reply: chartReply(ask, songs),
        action: "answer",
        brief: mergeBrief(brief, {}),
        askCount: asked,
        songs: shown,
        package: null,
        choices: [],
      };
    }
    const chartFactsNow = await chartFacts();
    return answerTurn(chartFocus(text), chartFactsNow, brief, asked);
  }
  const facts = await chartFacts();
  if (pureBusiness(text)) return answerTurn(businessFocus(text), facts, brief, asked);
  const pickedLane = laneAsk(text);
  if (pickedLane) {
    const next = mergeBrief(brief, {});
    const vocal = vocalOf(text);
    if (vocal) next.vocal = vocal;
    return {
      reply: `${businessReply(pickedLane, facts)}你说具体哪一首，我按那首做。`,
      action: "answer",
      brief: next,
      askCount: asked,
      songs: answerSongs(pickedLane, facts),
      package: null,
      choices: [],
    };
  }
  if (readOrder(text).make || groundedMake(text, facts)) {
    return makeFromBrief(groundedMake(text, facts) || { kind: "song", name: readOrder(text).song }, text, facts, brief, asked, generate, writeLyric, humSeconds, onBill, note);
  }
  if (/^(女声|男声)$/.test(text) && (brief?.referenceSong || brief?.theme)) {
    return makeFromBrief(
      { kind: brief.theme && !brief.referenceSong ? "theme" : "song", name: brief.referenceSong || brief.theme },
      text,
      facts,
      brief,
      asked,
      generate,
      writeLyric,
      humSeconds,
      onBill,
      note,
    );
  }
  if (/^(就这样|开始|做吧|可以了|直接做)$/.test(text) && (brief?.referenceSong || brief?.theme || brief?.lyricist)) {
    return makeFromBrief(
      { kind: brief.theme && !brief.referenceSong ? "theme" : "song", name: brief.referenceSong || brief.theme || "" },
      text,
      facts,
      brief,
      asked,
      generate,
      writeLyric,
      humSeconds,
      onBill,
      note,
    );
  }
  const dialog = (Array.isArray(history) ? history : []).slice(-12).map((item) => ({
    role: item?.role === "assistant" ? "assistant" : "user",
    content: cleanText(item?.content, 2000),
  })).filter((item) => item.content && !/没有返回正文|这句没写成|Failed to fetch|Unexpected token|is not valid JSON|服务刚才没接住|连接断了|invalid_grant/i.test(item.content) && (item.role !== "assistant" || /[\u4e00-\u9fff]/.test(item.content)));
  const userText = [
    "【榜单事实】",
    facts.text,
    "",
    "【已经确定的细节】",
    JSON.stringify(mergeBrief(brief, {})),
    "",
    `已经追问过 ${asked} 次。`,
    "",
    `用户这句：${text}`,
  ].join("\n");
  if (onBill) await onBill("chat");
  await note("正在想。");
  const again = await geminiComplete({
    apiKey,
    model,
    system: SYSTEM,
    userText,
    history: dialog,
    json: true,
    maxTokens: 8192,
    timeoutMs: 70000,
    thinkingLevel: "",
  });
  const planned = again.text;
  const plan = parsePlan(planned);
  if (plan.action === "ask" && asked >= 2) {
    plan.action = "make";
  } else if (plan.action === "answer" && plan.focus !== "none" && !replyIsGrounded(plan.reply, facts)) {
    plan.reply = businessReply(plan.focus, facts);
  }
  const settled = settleBrief(mergeBrief(brief, plan.brief), text, facts);
  const nextBrief = plan.action === "make" || readOrder(text).make ? applyCraft(settled, text) : settled;
  if (plan.action === "make") {
    const packed = await produce(nextBrief, text, generate, writeLyric, { humSeconds, onBill, onNote: note });
    return {
      reply: plan.reply || makeReply(nextBrief),
      action: "make",
      brief: nextBrief,
      askCount: asked,
      songs: [],
      package: packed,
      choices: [],
    };
  }
  const charting = plan.action === "answer" && plan.focus !== "none";
  return {
    reply: plan.reply || (plan.action === "ask" ? "还差一件事，说一下我就开始做。" : "好，按这句来。"),
    action: plan.action,
    brief: nextBrief,
    askCount: plan.action === "ask" ? asked + 1 : asked,
    songs: charting ? answerSongs(plan.focus, facts) : [],
    package: null,
    choices: askChoices(plan),
  };
}
