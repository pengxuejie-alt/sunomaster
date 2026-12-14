/** Shared Gemini / 百炼 chat model catalog for UI and server allowlists. */

export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";
export const DEFAULT_BAILIAN_MODEL = "qwen-plus";

function m(id, label, hint, group) {
  return { id, label, hint, group };
}

/** Gemini generateContent-compatible text models (skip Live / TTS / image / video). */
export const GEMINI_MODELS = [
  m("gemini-4-hydrogen", "Gemini 4 Hydrogen", "性价比", "Gemini 4"),
  m("gemini-4-neon", "Gemini 4 Neon", "更强更快", "Gemini 4"),
  m("gemini-4-carbon", "Gemini 4 Carbon", "最强推理", "Gemini 4"),
  m("gemini-3.8-flash", "Gemini 3.8 Flash", "强闪", "Gemini 3"),
  m("gemini-3.6-flash", "Gemini 3.6 Flash", "均衡", "Gemini 3"),
  m("gemini-3.5-flash-lite", "Gemini 3.5 Flash-Lite", "更省", "Gemini 3"),
  m("gemini-3.1-flash-lite", "Gemini 3.1 Flash-Lite", "更省", "Gemini 3"),
  m("gemini-3.1-pro-preview", "Gemini 3.1 Pro", "预览更强", "Gemini 3"),
  m("gemini-3-flash-preview", "Gemini 3 Flash", "预览", "Gemini 3"),
  m("gemini-2.5-flash-lite", "Gemini 2.5 Flash-Lite", "旧版更省", "Gemini 2.5"),
];

/**
 * 百炼 OpenAI 兼容文本对话模型。
 * 不含图像/视频/语音/向量/OCR 等非对话接口。
 * 三方模型多需在控制台单独开通。
 */
export const BAILIAN_MODELS = [
  // 通义千问
  m("qwen4-max", "通义千问 4 Max", "最新旗舰", "通义千问"),
  m("qwen3.8-max", "通义千问 3.8 Max", "旗舰", "通义千问"),
  m("qwen3.7-max", "通义千问 3.7 Max", "旗舰", "通义千问"),
  m("qwen-max", "通义千问 Max", "旗舰", "通义千问"),
  m("qwen3.7-plus", "通义千问 3.7 Plus", "均衡", "通义千问"),
  m("qwen3.6-plus", "通义千问 3.6 Plus", "均衡", "通义千问"),
  m("qwen3.5-plus", "通义千问 3.5 Plus", "均衡", "通义千问"),
  m("qwen-plus", "通义千问 Plus", "均衡", "通义千问"),
  m("qwen3.8-flash", "通义千问 3.8 Flash", "更快更省", "通义千问"),
  m("qwen3.7-flash", "通义千问 3.7 Flash", "更快更省", "通义千问"),
  m("qwen3.6-flash", "通义千问 3.6 Flash", "更快更省", "通义千问"),
  m("qwen3.5-flash", "通义千问 3.5 Flash", "更快更省", "通义千问"),
  m("qwen-flash", "通义千问 Flash", "更快更省", "通义千问"),
  m("qwen-long", "通义千问 Long", "长文本", "通义千问"),
  m("qwen-plus-character", "通义千问 Plus 角色", "角色扮演", "通义千问"),
  m("qwen-flash-character", "通义千问 Flash 角色", "角色扮演", "通义千问"),
  m("qwen3-coder-flash", "通义千问 Coder Flash", "代码", "通义千问"),

  // DeepSeek（阿里云直供）
  m("deepseek-v4-pro", "DeepSeek V4 Pro", "旗舰", "DeepSeek"),
  m("deepseek-v4-pro-0813", "DeepSeek V4 Pro 0813", "旗舰", "DeepSeek"),
  m("deepseek-v4.1-flash", "DeepSeek V4.1 Flash", "更快更省", "DeepSeek"),
  m("deepseek-v4.1-flash-1017", "DeepSeek V4.1 Flash 1017", "更快更省", "DeepSeek"),
  m("deepseek-v4-flash-0731", "DeepSeek V4 Flash 0731", "更快更省", "DeepSeek"),

  // DeepSeek（万擎 / 硅基流动）
  m("vanchin/deepseek-v4-pro", "DeepSeek V4 Pro · 万擎", "旗舰", "DeepSeek 直供"),
  m("vanchin/deepseek-v4.1-flash", "DeepSeek V4.1 Flash · 万擎", "更快", "DeepSeek 直供"),
  m("vanchin/deepseek-v3.2-think", "DeepSeek V3.2 Think · 万擎", "思考", "DeepSeek 直供"),
  m("vanchin/deepseek-r1", "DeepSeek R1 · 万擎", "推理", "DeepSeek 直供"),
  m("vanchin/deepseek-v3.1-terminus", "DeepSeek V3.1 Terminus · 万擎", "均衡", "DeepSeek 直供"),
  m("vanchin/deepseek-v3", "DeepSeek V3 · 万擎", "均衡", "DeepSeek 直供"),
  m("siliconflow/deepseek-v3.2", "DeepSeek V3.2 · 硅基流动", "均衡", "DeepSeek 直供"),
  m("siliconflow/deepseek-v3.1-terminus", "DeepSeek V3.1 Terminus · 硅基流动", "均衡", "DeepSeek 直供"),
  m("siliconflow/deepseek-r1-0528", "DeepSeek R1 0528 · 硅基流动", "推理", "DeepSeek 直供"),
  m("siliconflow/deepseek-v3-0324", "DeepSeek V3 0324 · 硅基流动", "均衡", "DeepSeek 直供"),

  // Kimi（阿里云托管）
  m("kimi-k3", "Kimi K3", "旗舰", "Kimi"),
  m("kimi-k3.1-pro", "Kimi K3.1 Pro", "更强", "Kimi"),
  m("kimi-k2.7-code", "Kimi K2.7 Code", "代码", "Kimi"),
  m("kimi-k2.6", "Kimi K2.6", "均衡", "Kimi"),
  m("kimi-k2.5", "Kimi K2.5", "更省", "Kimi"),

  // Kimi（月之暗面直供，model id 带 kimi/ 前缀）
  m("kimi/kimi-k3", "Kimi K3 · 月之暗面", "旗舰", "Kimi 直供"),
  m("kimi/kimi-k3.1-pro", "Kimi K3.1 Pro · 月之暗面", "更强", "Kimi 直供"),
  m("kimi/kimi-k3.1-pro-highspeed", "Kimi K3.1 Pro HighSpeed", "更快", "Kimi 直供"),
  m("kimi/kimi-k2.7-code", "Kimi K2.7 Code · 月之暗面", "代码", "Kimi 直供"),
  m("kimi/kimi-k2.7-code-highspeed", "Kimi K2.7 Code HighSpeed", "代码更快", "Kimi 直供"),
  m("kimi/kimi-k2.6", "Kimi K2.6 · 月之暗面", "均衡", "Kimi 直供"),

  // 智谱 GLM（阿里云托管）
  m("glm-5.4", "GLM 5.4", "最新", "智谱 GLM"),
  m("glm-5.3", "GLM 5.3", "旗舰", "智谱 GLM"),
  m("glm-5.2", "GLM 5.2", "均衡", "智谱 GLM"),
  m("glm-5.2-fast-preview", "GLM 5.2 Fast", "更快", "智谱 GLM"),
  m("glm-5.1", "GLM 5.1", "均衡", "智谱 GLM"),
  m("glm-5", "GLM 5", "均衡", "智谱 GLM"),

  // 智谱直供
  m("ZHIPU/GLM-5.4", "GLM 5.4 · 智谱", "最新", "智谱直供"),
  m("ZHIPU/GLM-5.3", "GLM 5.3 · 智谱", "旗舰", "智谱直供"),
  m("ZHIPU/GLM-5.3-Flash", "GLM 5.3 Flash · 智谱", "更快", "智谱直供"),
  m("ZHIPU/GLM-5.3-FlashX", "GLM 5.3 FlashX · 智谱", "更快", "智谱直供"),
  m("ZHIPU/GLM-5.2", "GLM 5.2 · 智谱", "均衡", "智谱直供"),
  m("ZHIPU/GLM-5.1", "GLM 5.1 · 智谱", "均衡", "智谱直供"),
  m("ZHIPU/GLM-5", "GLM 5 · 智谱", "均衡", "智谱直供"),

  // MiniMax
  m("MiniMax/MiniMax-M4", "MiniMax M4", "最新", "MiniMax"),
  m("MiniMax/MiniMax-M3.1-Flash", "MiniMax M3.1 Flash", "更快", "MiniMax"),
  m("MiniMax/MiniMax-M3", "MiniMax M3", "均衡", "MiniMax"),
  m("MiniMax/MiniMax-M2.7", "MiniMax M2.7", "均衡", "MiniMax"),
  m("MiniMax/MiniMax-M2.5", "MiniMax M2.5", "均衡", "MiniMax"),
  m("MiniMax/MiniMax-M2.1", "MiniMax M2.1", "均衡", "MiniMax"),
  m("MiniMax-M2.5", "MiniMax M2.5 · 托管", "均衡", "MiniMax"),
  m("MiniMax-M3.1-Flash", "MiniMax M3.1 Flash · 托管", "更快", "MiniMax"),

  // 小米 / 阶跃 / 其他
  m("xiaomi/mimo-v2.6-pro-ultraspeed", "小米 MiMo V2.6 Pro UltraSpeed", "更快", "其他三方"),
  m("xiaomi/mimo-v2.5-pro", "小米 MiMo V2.5 Pro", "均衡", "其他三方"),
  m("stepfun/step-5", "阶跃 Step 5", "旗舰", "其他三方"),
  m("stepfun/step-5-preview", "阶跃 Step 5 Preview", "预览", "其他三方"),
  m("stepfun/step-3.7-flash", "阶跃 Step 3.7 Flash", "更快", "其他三方"),
  m("antdigital/Ling-3.1-flash", "蚂蚁 Ling 3.1 Flash", "更快", "其他三方"),
  m("antdigital/ling-3.2-air", "蚂蚁 Ling 3.2 Air", "更省", "其他三方"),
  m("Xing/Xing4.1-Preview", "Xing 4.1 Preview", "预览", "其他三方"),
  m("unisound/unisound-u2", "云知声 U2", "均衡", "其他三方"),
];

const GEMINI_IDS = new Set(GEMINI_MODELS.map((item) => item.id));
const BAILIAN_IDS = new Set(BAILIAN_MODELS.map((item) => item.id));

export function isGeminiModel(id) {
  return GEMINI_IDS.has(String(id || "").trim());
}

export function isBailianModel(id) {
  return BAILIAN_IDS.has(String(id || "").trim());
}

export function resolveGeminiModel(requested) {
  const id = String(requested || "").trim();
  return isGeminiModel(id) ? id : DEFAULT_GEMINI_MODEL;
}

export function resolveBailianModel(requested, fallback = DEFAULT_BAILIAN_MODEL) {
  const id = String(requested || "").trim();
  if (!id) return fallback || DEFAULT_BAILIAN_MODEL;
  if (isBailianModel(id)) return id;
  if (/^[a-zA-Z0-9_./:-]{2,80}$/.test(id)) return id;
  return fallback || DEFAULT_BAILIAN_MODEL;
}

export function modelLabel(id) {
  const key = String(id || "").trim();
  const hit = GEMINI_MODELS.find((item) => item.id === key) || BAILIAN_MODELS.find((item) => item.id === key);
  if (!hit) return key || "模型";
  return hit.hint ? `${hit.label} · ${hit.hint}` : hit.label;
}

export function engineCatalog() {
  return {
    defaultProvider: "gemini",
    defaultModel: DEFAULT_GEMINI_MODEL,
    defaultBailianModel: DEFAULT_BAILIAN_MODEL,
    gemini: GEMINI_MODELS,
    bailian: BAILIAN_MODELS,
  };
}
