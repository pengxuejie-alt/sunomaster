import { geminiComplete } from "../lib/gemini.js";
import { maestroTurn } from "../lib/maestro.js";

const failures = [];

function check(name, ok) {
  if (ok) console.log(`ok ${name}`);
  else {
    failures.push(name);
    console.error(`fail ${name}`);
  }
}

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const plan = {
  action: "make",
  focus: "none",
  reply: "按《烽煙同途》的曲风来，歌词新写，不沿用原词。",
  choices: [],
  brief: { referenceSong: "烽煙同途" },
};

let calls = [];
globalThis.fetch = async (url, options) => {
  const href = String(url);
  const body = JSON.parse(options.body);
  calls.push({ href, body });
  if (href.includes("streamGenerateContent") || body.generationConfig?.thinkingConfig?.includeThoughts) {
    return jsonResponse(500, { error: { message: "thought stream should not be used" } });
  }
  if (href.includes("grant")) return jsonResponse(400, { error: "invalid_grant" });
  if (href.includes("thought")) {
    return jsonResponse(200, {
      candidates: [{
        content: {
          parts: [{ thought: true, text: JSON.stringify(plan) }],
        },
      }],
    });
  }
  if (href.includes("empty")) {
    return jsonResponse(200, { candidates: [{ content: { parts: [] }, finishReason: "MAX_TOKENS" }] });
  }
  return jsonResponse(200, {
    candidates: [{ content: { parts: [{ text: JSON.stringify(plan) }] } }],
  });
};

const originalModel = process.env.GEMINI_MODEL;
process.env.GEMINI_MODEL = "gemini-3.8-flash";

const denied = await geminiComplete({
  apiKey: "test",
  model: "gemini-3.8-flash/grant",
  userText: "用《烽煙同途》的曲风和歌词",
  json: true,
  thinkingLevel: "",
}).catch((error) => error);
check("invalid_grant 不原样抛出", denied instanceof Error && denied.message === "Gemini 这会儿没接住，再发一次。" && !/invalid_grant/.test(denied.message));

const thoughtOnly = await geminiComplete({
  apiKey: "test",
  model: "gemini-3.8-flash/thought",
  userText: "用《烽煙同途》的曲风和歌词",
  json: true,
  thinkingLevel: "",
});
check("标成思考的正文仍可用", thoughtOnly.text.includes("烽煙同途") && thoughtOnly.text.includes("曲风"));

const empty = await geminiComplete({
  apiKey: "test",
  model: "gemini-3.8-flash/empty",
  userText: "用《烽煙同途》的曲风和歌词",
  json: true,
  thinkingLevel: "",
}).catch((error) => error);
check("空正文有中文说明", empty instanceof Error && /这句没写成/.test(empty.message) && !/没有返回正文/.test(empty.message));

calls = [];
const turned = await maestroTurn({
  apiKey: "test",
  model: "gemini-3.8-flash",
  message: "用《烽煙同途》的曲风和歌词",
  history: [
    { role: "assistant", content: "invalid_grant" },
    { role: "assistant", content: "Gemini 没有返回正文。" },
    { role: "user", content: "先做一首粤语歌" },
  ],
  brief: {},
  askCount: 0,
  generate: async (body) => ({
    title: "同途",
    style: "Cantonese male vocals",
    exclude: "Mandarin",
    simple: "Cantonese ballad",
    lyrics: "[Verse 1]\n新写的一句\n[Chorus]\n另一句",
    notes: "新写",
  }),
  writeLyric: async () => ({ lyrics: "", title: "", note: "" }),
  onBill: async () => {},
  onTrace: () => {},
});
check("这句能做成回复", /烽煙同途/.test(turned.reply) && /曲风/.test(turned.reply));
check("回复里没有原始报错", !/invalid_grant|没有返回正文|Failed to fetch|Unexpected token/.test(turned.reply));
check("没有走思考流", calls.length === 1 && calls[0].href.includes(":generateContent") && !calls[0].href.includes("streamGenerateContent") && !calls[0].body.generationConfig.thinkingConfig);
check("做出了曲和词", Boolean(turned.package?.style && turned.package?.lyrics));
const sent = JSON.stringify(calls[0].body.contents || []);
check("历史报错没有送回模型", !sent.includes("invalid_grant") && !sent.includes("没有返回正文") && sent.includes("先做一首粤语歌"));

if (originalModel == null) delete process.env.GEMINI_MODEL;
else process.env.GEMINI_MODEL = originalModel;

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("all passed");
process.exit(0);
