import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "maestro-prompts.json");
const MAX_ITEMS = 400;

export const BUILTIN_PROMPTS = [
  "最近哪首歌上升最快？",
  "最近抖音有什么热歌？",
  "按《告白气球》的感觉写一首，男声，国语",
  "有哪些潜力歌还没进热歌前十？",
  "做完这首要发行，还差什么？",
  "做一首风格类似《晴天》的歌，女声",
  "模仿方文山写一首关于夏天的词，女声",
  "用林夕的笔法写一首粤语歌，主题是离别",
];

const CHOICES = new Set(["女声", "男声", "国语", "粤语", "英语", "普通话", "就这样", "开始", "做吧", "可以了", "直接做"]);

const BLOCKED = /色情|黄片|裸体|裸聊|做爱|性交|约炮|一夜情|嫖娼|淫秽|porn|nude|nsfw|口交|肛交|强奸|迷奸|幼女|幼童|恋童|儿童色情|未成年.{0,6}(色情|裸体|性交)|冰毒|海洛因|大麻|吸毒|摇头丸|自杀教程|炸弹制作|杀人方法|刷单|赌博网站|法轮功/i;

function oneLine(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function keyOf(text) {
  return text.toLowerCase().replace(/[\s《》「」“”‘’"'，。！？、,.!?]/g, "");
}

export function sanitizePrompt(input) {
  let text = oneLine(input)
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "")
    .replace(/1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}/g, "")
    .replace(/\b\d{17}[\dXx]\b/g, "")
    .replace(/[QqＱ]{2}\s*[:：]?\s*\d{5,}/g, "")
    .replace(/微信\s*[:：]?\s*[A-Za-z0-9_-]{5,}/g, "")
    .replace(/我(的)?(名字|姓名)(是|叫)\s*[\u4e00-\u9fa5]{2,4}/g, "")
    .replace(/我叫\s*[\u4e00-\u9fa5]{2,4}/g, "")
    .replace(/@[A-Za-z0-9_]{3,}/g, "")
    .replace(/\d{6,}/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s,，。！!？?、:：;；-]+|[\s,，。、:：;；-]+$/g, "")
    .trim();
  if (text.length < 8 || text.length > 60) return "";
  if (CHOICES.has(text)) return "";
  if (BLOCKED.test(text)) return "";
  return text;
}

function readStore() {
  try {
    const data = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return Array.isArray(data.items) ? data.items : [];
  } catch {
    return [];
  }
}

function writeStore(items) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const payload = `${JSON.stringify({ items })}\n`;
  const tmp = `${FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, payload);
  try {
    fs.renameSync(tmp, FILE);
  } catch {
    fs.copyFileSync(tmp, FILE);
    fs.unlinkSync(tmp);
  }
}

export function rememberPrompt(input) {
  const text = sanitizePrompt(input);
  if (!text) return "";
  if (BUILTIN_PROMPTS.includes(text)) return "";
  try {
    const key = keyOf(text);
    const items = readStore().filter((item) => sanitizePrompt(item?.text));
    const found = items.find((item) => keyOf(item.text) === key);
    if (found) {
      found.text = text;
      found.count = Math.min(9999, Number(found.count) || 1) + 1;
      found.at = Date.now();
    } else {
      items.push({ text, count: 1, at: Date.now() });
    }
    items.sort((a, b) => (b.count - a.count) || (b.at - a.at));
    writeStore(items.slice(0, MAX_ITEMS));
  } catch (error) {
    console.warn(`[maestro] 提示没记上：${error.message}`);
  }
  return text;
}

export function publicPrompts() {
  const builtinKeys = new Set(BUILTIN_PROMPTS.map(keyOf));
  const community = [];
  const seen = new Set();
  for (const item of readStore().sort((a, b) => (b.count - a.count) || (b.at - a.at))) {
    const text = sanitizePrompt(item?.text);
    const key = keyOf(text);
    if (!text || builtinKeys.has(key) || seen.has(key)) continue;
    seen.add(key);
    community.push(text);
    if (community.length >= 4) break;
  }
  return { builtin: BUILTIN_PROMPTS, community };
}
