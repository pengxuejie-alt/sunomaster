import fs from "fs";
import path from "path";

const SKILL_DIR = process.env.LYRIC_SKILL_DIR || "D:\\lyricmaster\\.cursor\\skills";
let craftCache = { at: 0, rows: [] };

function oneLine(value, max) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function loadCrafts() {
  let stamp = 0;
  try {
    stamp = fs.statSync(SKILL_DIR).mtimeMs;
  } catch {
    return [];
  }
  if (craftCache.rows.length && craftCache.at === stamp) return craftCache.rows;
  const rows = [];
  let entries = [];
  try {
    entries = fs.readdirSync(SKILL_DIR, { withFileTypes: true });
  } catch {
    return [];
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      const data = JSON.parse(fs.readFileSync(path.join(SKILL_DIR, entry.name, "skill.json"), "utf8"));
      const styles = (data.styles || []).map((item) => oneLine(item.name, 12)).filter(Boolean);
      if (data.status !== "ready" || !data.name || !styles.length) continue;
      rows.push({
        name: oneLine(data.name, 20),
        tongue: data.tongue === "yue" ? "yue" : "cmn",
        group: oneLine(data.group, 12),
        summary: oneLine(data.summary, 42),
        styles,
      });
    } catch {
      /* 这一位的写法文件读不到就跳过 */
    }
  }
  craftCache = { at: stamp, rows };
  return rows;
}

export function findCraft(name) {
  const want = String(name || "").replace(/\s/g, "");
  if (!want) return null;
  const rows = loadCrafts().filter((craft) => want.includes(craft.name.replace(/\s/g, "")) || craft.name.replace(/\s/g, "").includes(want));
  rows.sort((a, b) => b.name.length - a.name.length);
  return rows[0] || null;
}

function byName(name) {
  return loadCrafts().find((craft) => craft.name === name) || null;
}

function craftLine(craft) {
  if (!craft) return "";
  return `${craft.name}（${craft.styles.slice(0, 3).join("、")}）`;
}

export function jobOf(brief, message) {
  const text = String(message || "");
  const yue = brief?.tongue === "yue" || /粤/.test(text);
  const named = findCraft(text);
  const bare = /不套词人|不要词人|不用笔法/.test(text);
  const hook = /跟拍|短视频/.test(text) || (/话题|挑战/.test(text) && !/热歌/.test(text));
  if (hook && !/完整/.test(text)) {
    return {
      use: "短视频跟拍",
      structure: "前两句对上主题，副歌两句以内",
      tempo: "偏快",
      writer: Boolean(named) && !bare,
      tongue: yue ? "yue" : (brief?.tongue || "cmn"),
    };
  }
  if (/借势/.test(text)) {
    return { use: "按这首的势头写一首新歌", structure: "完整主歌和副歌", tempo: "中速", writer: !bare, tongue: yue ? "yue" : "cmn" };
  }
  if (/国风|古风|中国风|武侠/.test(text)) {
    return { use: "国风新歌", structure: "完整主歌和副歌", tempo: "中速", writer: !bare, tongue: "cmn" };
  }
  if (/说唱|嘻哈|饶舌/.test(text)) {
    return { use: "说唱", structure: "主歌铺名词，副歌收成一句态度", tempo: "偏快", writer: !bare, tongue: "cmn" };
  }
  if (/摇滚/.test(text)) {
    return { use: "摇滚", structure: "完整主歌和副歌", tempo: "偏快", writer: !bare, tongue: yue ? "yue" : "cmn" };
  }
  return {
    use: yue ? "粤语新歌" : "完整的新歌",
    structure: "完整主歌和副歌",
    tempo: "中速",
    writer: !bare,
    tongue: yue ? "yue" : (brief?.tongue || "cmn"),
  };
}

export function suggestCraft(job, message) {
  if (!job?.writer) return null;
  const named = findCraft(message);
  if (named) return named;
  const text = String(message || "");
  if (job.use === "国风新歌") return byName("方文山");
  if (job.use === "说唱") return byName("方文山");
  if (job.use === "摇滚") return job.tongue === "yue" ? byName("黄家驹") : byName("汪峰");
  if (job.tongue === "yue") {
    if (/自嘲|都市/.test(text)) return byName("黄伟文");
    if (/豪情|江湖|作别/.test(text)) return byName("黄霑");
    if (/理想|光辉/.test(text)) return byName("黄家驹");
    return byName("林夕");
  }
  if (/夜里|人生|中年|代价/.test(text)) return byName("李宗盛");
  if (/故乡|民谣|城里/.test(text)) return byName("赵雷");
  if (/一杯|小事|一天/.test(text)) return byName("毛不易");
  return byName("姚若龙");
}

export function readOrder(message) {
  const text = String(message || "");
  const song = oneLine(text.match(/《([^》]{1,40})》/)?.[1], 40);
  const theme = oneLine(
    text.match(/「([^」]{1,40})」/)?.[1]
      || text.match(/主题是([^，。,！?]{1,16})/)?.[1]
      || text.match(/关于([^，。,！?]{1,16})/)?.[1],
    40,
  );
  const writer = findCraft(text);
  const make = /做一首|写一首|跟拍|做窗口|借势|风格类似|按《|按话题|做窗口歌/.test(text)
    || (/模仿|笔法/.test(text) && /写|做/.test(text));
  return { song, theme, writer, make };
}

function unmetWriter(message) {
  const named = String(message || "").match(/(?:模仿|用)([\u4e00-\u9fa5A-Za-z.·]{2,12})的笔法/)
    || String(message || "").match(/模仿([\u4e00-\u9fa5A-Za-z.·]{2,12})写/);
  const name = oneLine(named?.[1], 12);
  if (!name || findCraft(name)) return "";
  return name;
}

export function applyCraft(brief, message) {
  const next = brief;
  const order = readOrder(message);
  if (order.song && !next.referenceSong) next.referenceSong = order.song;
  if (order.theme && (/跟拍|话题|主题|关于/.test(message) || !next.theme)) next.theme = order.theme;
  const avoid = oneLine(String(message || "").match(/别再唱《([^》]{1,40})》/)?.[1], 40);
  if (/跟拍/.test(message) || avoid) {
    next.referenceSong = "";
    next.referenceArtist = "";
  }
  const job = jobOf(next, message);
  const unmet = unmetWriter(message);
  const named = unmet ? null : findCraft(message);
  const craft = !job.writer || unmet ? null : (named || findCraft(next.lyricist));
  if (craft) next.lyricist = craft.name;
  else next.lyricist = "";
  if (/粤/.test(message) || named?.tongue === "yue") next.tongue = "yue";
  else if (!next.tongue) next.tongue = job.tongue;
  const bits = [
    `用途：${job.use}`,
    `结构：${job.structure}`,
    `速度：${job.tempo}`,
    next.vocal ? `人声：${next.vocal}` : "",
    craft ? `词按${craft.name}，笔法是${craft.styles.slice(0, 3).join("、")}。Style 不要写这个名字` : "词按主题写，不套词人笔法",
    next.referenceSong ? `听感参照《${next.referenceSong}》，歌词新写，不要翻唱` : "",
    next.theme ? `主题：${next.theme}` : "",
    avoid ? `不要出现《${avoid}》的歌名，也不要复述它的句子` : "",
    unmet ? `${unmet}的写法还没提炼，所以没按他的笔法` : "",
  ].filter(Boolean);
  next.direction = bits.join("。").slice(0, 180);
  return next;
}

export function moveChoice(song, lane) {
  const name = oneLine(song?.songName, 24);
  if (!name) return "";
  if (lane === "theme") {
    const text = `跟拍「${name}」`;
    return text.length <= 48 ? text : "";
  }
  if (lane === "window") {
    const text = `按《${name}》写一首新歌`;
    return text.length <= 48 ? text : "";
  }
  if (lane === "potential") {
    const text = `跟着《${name}》写一首新歌`;
    return text.length <= 48 ? text : "";
  }
  const text = `参照《${name}》做一首`;
  return text.length <= 48 ? text : "";
}

function songCards(focus, facts) {
  const songs = facts?.songs || {};
  const key = { window: "window", potential: "potential", rising: "rising", new: "fresh", theme: "themes", douyin: "douyin" }[focus] || "window";
  return songs[key] || [];
}

export function answerDesk(message, facts, brief, asked) {
  const text = String(message || "");
  const unmet = unmetWriter(text);
  if (unmet && /模仿|笔法/.test(text)) {
    return {
      reply: `${unmet}的写法还没提炼，还不能按这个笔法写。你换一位已经提炼过的词人，或者不套词人，按主题写。`,
      action: "ask",
      brief: { ...(brief || {}) },
      askCount: asked,
      songs: [],
      package: null,
      choices: ["不套词人，按主题写"],
    };
  }
  if (/跟拍「|做窗口歌《|借势《/.test(text)) return null;
  if (/做一首|写一首/.test(text) && /《|「|模仿|笔法|关于|主题/.test(text)) return null;
  if (/发行|上架|发布大师|专辑名|怎么发出去|上传歌曲/.test(text)) {
    return {
      reply: "发行不在这一步完成。这里交出去的是 Suno 用的 Style 和歌词，还没有音频。成曲要从 Suno 生成并下载。然后到发布大师：先上传 mp3、wav 或 m4a，再填专辑名、艺人、语种、地区和流派，接着是发行授权和签署协议。参考歌的歌手不能填成你的艺人。",
      action: "answer",
      brief: { ...(brief || {}) },
      askCount: asked,
      songs: [],
      package: null,
      choices: [],
    };
  }
  if (/谁来写|哪个词人|推荐词人|什么笔法|谁适合写|词人有哪些/.test(text)) {
    const job = jobOf(brief || {}, text);
    const picked = suggestCraft({ ...job, writer: true }, text);
    const names = job.tongue === "yue" ? ["林夕", "黄伟文", "黄霑", "黄家驹"] : ["姚若龙", "方文山", "李宗盛", "毛不易"];
    const pool = names.map(byName).filter((craft) => craft && craft.name !== picked?.name).slice(0, 2);
    const rows = [picked, ...pool].filter(Boolean);
    const reply = rows.length
      ? `能按笔法写的，只有已经提炼过的词人。${job.tongue === "yue" ? "这首按粤语看，" : "这首按国语看，"}可以先用${rows.map(craftLine).join("，")}。榜上有署名、但写法还没提炼的，这里还不能模仿。`
      : "这会儿没有读到已经提炼好的词人。可以先不套笔法，按主题写。";
    return {
      reply,
      action: "answer",
      brief: { ...(brief || {}) },
      askCount: asked,
      songs: [],
      package: null,
      choices: rows.slice(0, 3).map((craft) => `用${craft.name}的笔法写`).filter((item) => item.length <= 48),
    };
  }
  if (/值得做|做什么歌|帮我定|一站式|做成什么样|怎么做完|从选题|写什么歌|写什么/.test(text) && !/《|「/.test(text)) {
    return {
      reply: "先说你的方向。比如按哪首歌的听感写，或按哪个话题写。我告诉你它现在的情况，再按你的方向做。",
      action: "answer",
      brief: { ...(brief || {}) },
      askCount: asked,
      songs: [],
      package: null,
      choices: [],
    };
  }
  return null;
}

export function inform(facts, message, brief) {
  const text = String(message || "");
  const songName = oneLine(text.match(/《([^》]{1,40})》/)?.[1] || brief?.referenceSong, 40);
  const themeName = oneLine(text.match(/「([^」]{1,40})」/)?.[1] || brief?.theme, 40);
  const links = facts?.songs?.links || [];
  const lines = [];
  if (songName && !/别再唱《/.test(text)) {
    const link = links.find((item) => sameTitle(item?.song?.songName, songName));
    if (link) {
      const who = person(link.song);
      lines.push(`${who ? `${who}的` : ""}《${songName}》正在上升。抖音挑战榜上还有话题「${oneLine(link.theme.songName, 40)}」。这是同一件事，不是另一首歌。`);
    } else {
      const song = findNamed(facts, songName);
      if (song) lines.push(songFact(song));
    }
  }
  if (themeName) {
    const link = links.find((item) => {
      const topic = oneLine(item?.theme?.songName, 40);
      return topic === themeName || (themeName.length >= 4 && topic.includes(themeName));
    });
    if (link) {
      const who = person(link.song);
      const title = oneLine(link.song.songName, 40);
      if (!lines.some((line) => line.includes(`《${title}》`))) {
        lines.push(`「${themeName}」是话题，不是歌。对应的是${who ? `${who}的` : ""}《${title}》。`);
      }
    } else if (!songName) {
      lines.push(`「${themeName}」是话题，不是歌。`);
    }
  }
  return lines.join("");
}

function sameTitle(left, right) {
  const clean = (value) => oneLine(value, 40).replace(/\s*[（(].*$/, "").trim();
  const a = clean(left);
  const b = clean(right);
  return Boolean(a) && a === b;
}

function findNamed(facts, title) {
  const want = oneLine(title, 40);
  if (!want) return null;
  for (const list of Object.values(facts?.songs || {})) {
    if (!Array.isArray(list)) continue;
    for (const song of list) {
      if (!sameTitle(song?.songName, want)) continue;
      if (song?.kind === "theme" || song?.chartName === "挑战榜" || /^使用/.test(String(song?.singerName || ""))) continue;
      return song;
    }
  }
  return null;
}

function songFact(song) {
  const name = oneLine(song.songName, 40);
  const who = person(song);
  const where = placesOf(song);
  const rank = song.bestRankToday || song.rank || song.bestRank;
  const lead = who ? `${who}的《${name}》` : `《${name}》`;
  if (where.length >= 2) return `${lead}这几天同时在${where.join("、")}。`;
  if (rank) return `${lead}现在大约第 ${rank} 名。`;
  return `${lead}在当前榜上。`;
}

function person(song) {
  const name = oneLine(song?.singerName, 20);
  if (!name || /^\d+$/.test(name) || /^使用/.test(name)) return "";
  return name.split(/[、,，]/)[0];
}

function placesOf(song) {
  const labels = (song?.platforms || []).map((item) => item?.label || "").filter(Boolean);
  return [...new Set(labels)].slice(0, 3);
}

