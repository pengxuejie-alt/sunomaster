import fs from "fs";
import path from "path";
import { DEFAULT_GEMINI_MODEL } from "./models.js";

export const GEMINI_MODEL = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;

export function readGeminiKey(root) {
  const file = process.env.GEMINI_KEY_FILE || path.join(root, "key.txt");
  try {
    const key = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "").trim();
    if (key) return key;
  } catch {
    /* 服务器上的密钥文件不存在时再看环境变量 */
  }
  return String(process.env.GEMINI_API_KEY || "").trim();
}

export async function geminiComplete({
  apiKey,
  model = GEMINI_MODEL,
  system = "",
  userText = "",
  history = [],
  json = false,
  maxTokens = 8192,
  timeoutMs = 120000,
  thinkingLevel = "high",
}) {
  if (!apiKey) {
    const error = new Error("服务器上没有 Gemini 密钥。请把密钥放进 key.txt。");
    error.status = 400;
    throw error;
  }
  const contents = [];
  for (const item of history || []) {
    const text = String(item?.content || "").trim();
    if (!text || (item.role !== "user" && item.role !== "assistant")) continue;
    contents.push({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: text.slice(0, 8000) }],
    });
  }
  contents.push({ role: "user", parts: [{ text: String(userText || "").slice(0, 30000) }] });
  const generationConfig = {
    maxOutputTokens: maxTokens,
  };
  const level = thinkingLevel === undefined ? "high" : thinkingLevel;
  if (level) generationConfig.thinkingConfig = { thinkingLevel: level };
  if (json) generationConfig.responseMimeType = "application/json";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: system ? { parts: [{ text: system }] } : undefined,
        contents,
        generationConfig,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timedOut = error.name === "TimeoutError" || error.name === "AbortError";
    const wrapped = new Error(timedOut ? "Gemini 响应超时，请再试一次。" : "连不上 Gemini。");
    wrapped.status = 502;
    throw wrapped;
  }
  let body = {};
  try {
    body = await response.json();
  } catch {
    const wrapped = new Error("Gemini 返回的不是 JSON。");
    wrapped.status = 502;
    throw wrapped;
  }
  if (!response.ok) {
    const detail = String(body.error?.message || body.error || "").replace(/\s+/g, " ").trim().slice(0, 240);
    const wrapped = new Error(geminiFault(response.status, detail));
    wrapped.status = response.status === 400 || response.status === 404 ? 400 : response.status === 401 || response.status === 403 ? 401 : 502;
    throw wrapped;
  }
  const parts = body.candidates?.[0]?.content?.parts || [];
  const plain = [];
  const thoughts = [];
  for (const part of parts) {
    const spoken = String(part?.text || "").trim();
    if (!spoken) continue;
    if (part?.thought === true || part?.thought === "true") thoughts.push(spoken);
    else plain.push(spoken);
  }
  const thoughtText = thoughts.join("\n").trim();
  const text = plain.join("\n").trim() || thoughtText;
  if (!text) {
    const reason = body.promptFeedback?.blockReason || body.candidates?.[0]?.finishReason || "";
    const wrapped = new Error(reason ? `这句没写成（${reason}），再发一次。` : "这句没写成，再发一次。");
    wrapped.status = 502;
    throw wrapped;
  }
  return { text, thoughts: thoughtText && text !== thoughtText ? thoughtText : "" };
}

function geminiFault(status, detail) {
  const extra = String(detail || "");
  if (/invalid_grant|invalid_rapt|unauthorized|unauthenticated|api key not valid/i.test(extra)) return "Gemini 这会儿没接住，再发一次。";
  if (/prepayment credits are depleted|billing account|quota exceeded|RESOURCE_EXHAUSTED/i.test(extra)) return "Gemini 的额度用完了，请稍后再试。";
  if (status === 401 || status === 403) return "Gemini 密钥无效，或没有这个模型的权限。";
  if (status === 429) return "Gemini 请求太频繁，请稍后再试。";
  if (status === 404) return "找不到这个 Gemini 模型。";
  if (/[\u4e00-\u9fff]/.test(extra)) return extra.slice(0, 160);
  return "Gemini 这会儿没接住，再发一次。";
}

function pieceOf(body) {
  const parts = body?.candidates?.[0]?.content?.parts || [];
  let thought = "";
  let text = "";
  for (const part of parts) {
    const spoken = String(part?.text || "");
    const marked = part?.thought === true || part?.thought === "true";
    if (!spoken && typeof part?.thought === "string") thought += part.thought;
    else if (marked && !/"reply"\s*:/.test(spoken)) thought += spoken;
    else if (spoken) text += spoken;
  }
  return { thought, text };
}

export async function* geminiStream({
  apiKey,
  model = GEMINI_MODEL,
  system = "",
  userText = "",
  history = [],
  json = false,
  maxTokens = 8192,
  timeoutMs = 120000,
  thinkingLevel = "high",
}) {
  if (!apiKey) {
    const error = new Error("服务器上没有 Gemini 密钥。请把密钥放进 key.txt。");
    error.status = 400;
    throw error;
  }
  const contents = [];
  for (const item of history || []) {
    const text = String(item?.content || "").trim();
    if (!text || (item.role !== "user" && item.role !== "assistant")) continue;
    contents.push({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: text.slice(0, 8000) }],
    });
  }
  contents.push({ role: "user", parts: [{ text: String(userText || "").slice(0, 30000) }] });
  const generationConfig = {
    maxOutputTokens: maxTokens,
    thinkingConfig: { thinkingLevel: thinkingLevel || "high", includeThoughts: true },
  };
  if (json) generationConfig.responseMimeType = "application/json";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: system ? { parts: [{ text: system }] } : undefined,
        contents,
        generationConfig,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timedOut = error.name === "TimeoutError" || error.name === "AbortError";
    const wrapped = new Error(timedOut ? "Gemini 响应超时，请再试一次。" : "连不上 Gemini。");
    wrapped.status = 502;
    throw wrapped;
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = String(body.error?.message || body.error || "").replace(/\s+/g, " ").trim().slice(0, 240);
    const wrapped = new Error(geminiFault(response.status, detail));
    wrapped.status = response.status === 400 || response.status === 404 ? 400 : response.status === 401 || response.status === 403 ? 401 : 502;
    throw wrapped;
  }
  if (!response.body) {
    const wrapped = new Error("Gemini 没有返回思考过程。");
    wrapped.status = 502;
    throw wrapped;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let splitAt = buffer.indexOf("\n\n");
    while (splitAt >= 0) {
      const raw = buffer.slice(0, splitAt);
      buffer = buffer.slice(splitAt + 2);
      const data = raw.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
      if (data && data !== "[DONE]") {
        try {
          const piece = pieceOf(JSON.parse(data));
          if (piece.thought || piece.text) yield piece;
        } catch { /* 半截事件留给下一包 */ }
      }
      splitAt = buffer.indexOf("\n\n");
    }
  }
  const rest = buffer.trim();
  if (rest) {
    const data = rest.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
    if (data && data !== "[DONE]") {
      try {
        const piece = pieceOf(JSON.parse(data));
        if (piece.thought || piece.text) yield piece;
      } catch { /* 最后一包不是完整事件 */ }
    }
  }
}

const IMAGE_MODELS = ["gemini-nano-banana-2.1", "gemini-3.1-flash-lite-image", "gemini-3.1-flash-image"];

function imageModels() {
  const preferred = String(process.env.GEMINI_IMAGE_MODEL || "").trim();
  return [...new Set([preferred, ...IMAGE_MODELS].filter(Boolean))];
}

async function requestImage(apiKey, model, prompt, timeoutMs, withConfig) {
  const generationConfig = { responseModalities: ["IMAGE"] };
  if (withConfig) generationConfig.imageConfig = { aspectRatio: "1:1", imageSize: "1K" };
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timedOut = error.name === "TimeoutError" || error.name === "AbortError";
    const wrapped = new Error(timedOut ? "封面生成超时，请再试一次。" : "连不上 Gemini。");
    wrapped.status = 502;
    throw wrapped;
  }
  let body = {};
  try {
    body = await response.json();
  } catch {
    const wrapped = new Error("封面接口返回的不是 JSON。");
    wrapped.status = 502;
    throw wrapped;
  }
  if (!response.ok) {
    const detail = String(body.error?.message || "").replace(/\s+/g, " ").trim().slice(0, 240);
    const wrapped = new Error(detail || `封面接口返回 ${response.status}`);
    wrapped.status = response.status;
    throw wrapped;
  }
  const parts = body.candidates?.[0]?.content?.parts || [];
  const imagePart = parts.find((part) => part.inlineData?.data || part.inline_data?.data);
  const blob = imagePart?.inlineData || imagePart?.inline_data;
  if (!blob?.data) {
    const reason = body.promptFeedback?.blockReason || body.candidates?.[0]?.finishReason || "";
    const wrapped = new Error(reason ? `没有生成出封面（${reason}）。` : "没有生成出封面。");
    wrapped.status = 502;
    throw wrapped;
  }
  const mimeType = String(blob.mimeType || blob.mime_type || "image/png").toLowerCase();
  if (mimeType !== "image/png" && mimeType !== "image/jpeg") {
    const wrapped = new Error("生成的封面不是 jpg 或 png。");
    wrapped.status = 502;
    throw wrapped;
  }
  return { mimeType, data: Buffer.from(blob.data, "base64") };
}

export async function geminiImage({ apiKey, prompt, timeoutMs = 90000 }) {
  if (!apiKey) {
    const error = new Error("服务器上没有 Gemini 密钥，生成不了封面。");
    error.status = 400;
    throw error;
  }
  let lastError = null;
  for (const model of imageModels()) {
    for (const withConfig of [true, false]) {
      try {
        return await requestImage(apiKey, model, prompt, timeoutMs, withConfig);
      } catch (error) {
        lastError = error;
        if (error.status === 404) break;
        if (withConfig && error.status === 400) continue;
        if (error.status === 404 || error.status === 400) continue;
        throw error;
      }
    }
  }
  throw lastError || new Error("封面模型暂时不可用。");
}
