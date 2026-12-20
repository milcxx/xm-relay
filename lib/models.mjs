// 分组（上游线路）：每个模型通过 group 字段归属到一个分组，
// relay 按分组读取对应的上游地址与 Key（见 groupCreds），互不影响。
export const GROUPS = [
  {
    id: "free",
    name: "特价分组",
    badge: "按次",
    rate: "1.0x · 按次",
    desc: "按次计费 · 倍率 1.0x · 由第三方中转站 BazaarLink 提供 · 千问 ¥0.09/次 · DeepSeek ¥0.01/次 · 其他 ¥0.03/次",
  },
  {
    id: "yunshu",
    name: "云枢AI 分组",
    badge: "按量",
    rate: "1.0x · 原价",
    desc: "云枢AI 源站直连 · 倍率 1.0x · 按原本 token 价计费，每次调用立减 ¥0.01（最低 0 元）· 新用户 1 次免费调用",
  },
  {
    id: "guowai",
    name: "国外模型",
    badge: "按量",
    rate: "1.0x · 按量",
    desc: "由第三方中转站 GPTX 提供 · 倍率 1.0x · 按量计费 · GPT / Claude / Grok / Gemini 海外主流模型",
  },
];

// 模型配置：priceIn / priceOut 单位是「元 / 百万 tokens」（0 表示免费）
// id 为对外模型 ID；upstream 为上游实际模型名（不填则与 id 相同）
export const MODELS = [
  {
    id: "qwen/qwen3.7-flash:free", name: "Qwen3.7 Flash", vendor: "通义千问", group: "free",
    upstream: "qwen/qwen3.7-flash:free", context: 1000000,
    billing: "per_call", pricePerCall: 0.09, priceIn: 0, priceOut: 0, tag: "按次",
    desc: "按次计费 ¥0.09 / 次 · 速度快的通用对话模型，100 万上下文",
  },
  {
    id: "deepseek/deepseek-flash-free:free", name: "DeepSeek Flash", vendor: "DeepSeek", group: "free",
    upstream: "deepseek/deepseek-flash-free:free", context: 1000000,
    billing: "per_call", pricePerCall: 0.01, priceIn: 0, priceOut: 0, tag: "按次",
    desc: "按次计费 ¥0.01 / 次 · DeepSeek 轻量高速模型，日常问答与写作",
  },
  {
    id: "nvidia/nemotron-3.5-lightning-free:free", name: "Nemotron 3.5 Lightning", vendor: "NVIDIA", group: "free",
    upstream: "nvidia/nemotron-3.5-lightning-free:free", context: 1000000,
    billing: "per_call", pricePerCall: 0.03, priceIn: 0, priceOut: 0, tag: "按次",
    desc: "按次计费 ¥0.03 / 次 · NVIDIA 开源推理模型，100 万上下文",
  },
  {
    id: "reflection/beam-contributor:free", name: "Beam Contributor", vendor: "Reflection AI", group: "free",
    upstream: "reflection/beam-contributor:free", context: 1000000,
    billing: "per_call", pricePerCall: 0.03, priceIn: 0, priceOut: 0, tag: "按次",
    desc: "按次计费 ¥0.03 / 次 · Reflection AI 开源模型，长上下文",
  },
  // ---------- 云枢AI 分组（349581 源站反代） ----------
  {
    id: "Deepseek-V4-Flash", name: "DeepSeek V4 Flash", vendor: "DeepSeek", group: "yunshu",
    context: null, priceIn: 2.78, priceOut: 10.7, tag: "热门",
    desc: "轻量高速，日常对话与写作首选",
  },
  {
    id: "Deepseek-V4-Pro", name: "DeepSeek V4 Pro", vendor: "DeepSeek", group: "yunshu",
    context: null, priceIn: 8.54, priceOut: 30.86, tag: "深度推理",
    desc: "旗舰级推理与代码能力",
  },
  {
    id: "Deepseek-V4.1-Flash", name: "DeepSeek V4.1 Flash", vendor: "DeepSeek", group: "yunshu",
    context: null, priceIn: 1.77, priceOut: 9.26, tag: "",
    desc: "新版轻量高速模型",
  },
  {
    id: "GLM-5.4", name: "GLM-5.4", vendor: "智谱 AI", group: "yunshu",
    context: null, priceIn: 10.43, priceOut: 41.75, tag: "旗舰",
    desc: "智谱最新一代旗舰模型",
  },
  {
    id: "GLM-5.3", name: "GLM-5.3", vendor: "智谱 AI", group: "yunshu",
    context: null, priceIn: 10.43, priceOut: 41.75, tag: "",
    desc: "智谱旗舰通用模型",
  },
  {
    id: "GLM-5.2", name: "GLM-5.2", vendor: "智谱 AI", group: "yunshu",
    context: null, priceIn: 10.43, priceOut: 35.99, tag: "",
    desc: "智谱通用大模型",
  },
  {
    id: "GLM-5.3-Flash", name: "GLM-5.3 Flash", vendor: "智谱 AI", group: "yunshu",
    context: null, priceIn: 1, priceOut: 3.3, tag: "低价",
    desc: "超低价高速模型",
  },
  {
    id: "Kimi-K3.1-Pro", name: "Kimi K3.1 Pro", vendor: "月之暗面", group: "yunshu",
    context: null, priceIn: 20.87, priceOut: 110.87, tag: "旗舰",
    desc: "Kimi 专业版旗舰",
  },
  {
    id: "Kimi-K3", name: "Kimi K3", vendor: "月之暗面", group: "yunshu",
    context: null, priceIn: 31.67, priceOut: 154.79, tag: "",
    desc: "Kimi 旗舰长文本模型",
  },
  {
    id: "Kimi-K2.8-Preview", name: "Kimi K2.8 Preview", vendor: "月之暗面", group: "yunshu",
    context: null, priceIn: 10.43, priceOut: 41.75, tag: "",
    desc: "Kimi 预览版模型",
  },
  {
    id: "MiniMax-M4", name: "MiniMax M4", vendor: "MiniMax", group: "yunshu",
    context: null, priceIn: 9.35, priceOut: 37.43, tag: "",
    desc: "MiniMax 新一代旗舰",
  },
  {
    id: "MiniMax-M3.1-Flash", name: "MiniMax M3.1 Flash", vendor: "MiniMax", group: "yunshu",
    context: null, priceIn: 1.86, priceOut: 7.19, tag: "",
    desc: "MiniMax 轻量高速版",
  },
  {
    id: "Hy4", name: "Hunyuan 4", vendor: "腾讯混元", group: "yunshu",
    context: null, priceIn: 9.35, priceOut: 18.71, tag: "",
    desc: "腾讯混元 4 代大模型",
  },
  {
    id: "Hy4-Flash", name: "Hunyuan 4 Flash", vendor: "腾讯混元", group: "yunshu",
    context: null, priceIn: 0.93, priceOut: 3.73, tag: "低价",
    desc: "混元轻量高速版",
  },
  {
    id: "MiMo-V2.6-Pro", name: "MiMo V2.6 Pro", vendor: "小米", group: "yunshu",
    context: null, priceIn: 5.61, priceOut: 10.79, tag: "",
    desc: "小米 MiMo 专业版",
  },
  {
    id: "Step-5", name: "Step 5", vendor: "阶跃星辰", group: "yunshu",
    context: null, priceIn: 8.63, priceOut: 23.75, tag: "",
    desc: "阶跃星辰 Step 5 旗舰模型",
  },
  // ---------- 国外模型分组（GPTX 第三方中转） ----------
  {
    id: "gpt-6.3-astra", name: "GPT-6.3 Astra", vendor: "OpenAI", group: "guowai",
    context: null, priceIn: 8, priceOut: 40, tag: "旗舰",
    desc: "GPT 最新旗舰，推理、代码与写作",
  },
  {
    id: "gpt-6.2-astra", name: "GPT-6.2 Astra", vendor: "OpenAI", group: "guowai",
    context: null, priceIn: 8, priceOut: 40, tag: "热门",
    desc: "GPT-6.2 旗舰，复杂推理与编程",
  },
  {
    id: "gpt-6.2-sol", name: "GPT-6.2 Sol", vendor: "OpenAI", group: "guowai",
    context: null, priceIn: 2, priceOut: 10, tag: "性价比",
    desc: "GPT-6.2 高性价比档",
  },
  {
    id: "gpt-6.1-sol", name: "GPT-6.1 Sol", vendor: "OpenAI", group: "guowai",
    context: null, priceIn: 2, priceOut: 10, tag: "",
    desc: "GPT-6.1 高性价比档",
  },
  {
    id: "gpt-6.1-terra", name: "GPT-6.1 Terra", vendor: "OpenAI", group: "guowai",
    context: null, priceIn: 1, priceOut: 5, tag: "低价",
    desc: "GPT-6.1 经济档",
  },
  {
    id: "gpt-6-astra", name: "GPT-6 Astra", vendor: "OpenAI", group: "guowai",
    context: null, priceIn: 10, priceOut: 50, tag: "旗舰",
    desc: "GPT-6 旗舰模型",
  },
  {
    id: "gpt-6-sol", name: "GPT-6 Sol", vendor: "OpenAI", group: "guowai",
    context: null, priceIn: 2, priceOut: 10, tag: "",
    desc: "GPT-6 均衡档",
  },
  {
    id: "gpt-5.6-sol", name: "GPT-5.6 Sol", vendor: "OpenAI", group: "guowai",
    context: null, priceIn: 4, priceOut: 20, tag: "",
    desc: "GPT-5.6 旗舰档",
  },
  {
    id: "gpt-5.6-terra", name: "GPT-5.6 Terra", vendor: "OpenAI", group: "guowai",
    context: null, priceIn: 2, priceOut: 12, tag: "",
    desc: "GPT-5.6 均衡档",
  },
  {
    id: "gpt-5.6-luna", name: "GPT-5.6 Luna", vendor: "OpenAI", group: "guowai",
    context: null, priceIn: 0.2, priceOut: 1.2, tag: "超低价",
    desc: "GPT-5.6 经济档",
  },
  {
    id: "claude-opus-5-5", name: "Claude Opus 5.5", vendor: "Anthropic", group: "guowai",
    context: null, priceIn: 4, priceOut: 20, tag: "旗舰",
    desc: "Claude 最新旗舰",
  },
  {
    id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", vendor: "Anthropic", group: "guowai",
    context: null, priceIn: 2, priceOut: 10, tag: "推荐",
    desc: "Claude 最新均衡模型",
  },
  {
    id: "claude-fable-5-2", name: "Claude Fable 5.2", vendor: "Anthropic", group: "guowai",
    context: null, priceIn: 8, priceOut: 40, tag: "顶配",
    desc: "Claude 顶配最新",
  },
  {
    id: "claude-fable-5-1", name: "Claude Fable 5.1", vendor: "Anthropic", group: "guowai",
    context: null, priceIn: 10, priceOut: 50, tag: "",
    desc: "Claude 顶配档",
  },
  {
    id: "claude-fable-5", name: "Claude Fable 5", vendor: "Anthropic", group: "guowai",
    context: null, priceIn: 10, priceOut: 50, tag: "",
    desc: "Claude 顶配档",
  },
  {
    id: "claude-opus-5", name: "Claude Opus 5", vendor: "Anthropic", group: "guowai",
    context: null, priceIn: 5, priceOut: 25, tag: "",
    desc: "Claude 上代旗舰",
  },
  {
    id: "claude-opus-4-8", name: "Claude Opus 4.8", vendor: "Anthropic", group: "guowai",
    context: null, priceIn: 5, priceOut: 25, tag: "",
    desc: "Claude 4.8 旗舰",
  },
  {
    id: "claude-opus-4-7", name: "Claude Opus 4.7", vendor: "Anthropic", group: "guowai",
    context: null, priceIn: 5, priceOut: 25, tag: "",
    desc: "Claude 4.7 旗舰",
  },
  {
    id: "claude-opus-4-6", name: "Claude Opus 4.6", vendor: "Anthropic", group: "guowai",
    context: null, priceIn: 5, priceOut: 25, tag: "",
    desc: "Claude 4.6 旗舰",
  },
  {
    id: "claude-opus-4-5", name: "Claude Opus 4.5", vendor: "Anthropic", group: "guowai",
    context: null, priceIn: 5, priceOut: 25, tag: "",
    desc: "Claude 4.5 旗舰",
  },
  {
    id: "claude-sonnet-5", name: "Claude Sonnet 5", vendor: "Anthropic", group: "guowai",
    context: null, priceIn: 2, priceOut: 10, tag: "",
    desc: "Claude 上代均衡",
  },
  {
    id: "claude-sonnet-4-6", name: "Claude Sonnet 4.6", vendor: "Anthropic", group: "guowai",
    context: null, priceIn: 3, priceOut: 15, tag: "",
    desc: "Claude 4.6 均衡",
  },
  {
    id: "claude-haiku-4-5", name: "Claude Haiku 4.5", vendor: "Anthropic", group: "guowai",
    context: null, priceIn: 1, priceOut: 5, tag: "低价",
    desc: "Claude 轻量高速",
  },
  {
    id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen", vendor: "Google", group: "guowai",
    context: null, priceIn: 1.5, priceOut: 7.5, tag: "推荐",
    desc: "Gemini 4 高性价比档",
  },
  {
    id: "gemini-3-flash", name: "Gemini 3 Flash", vendor: "Google", group: "guowai",
    context: null, priceIn: 0.5, priceOut: 3, tag: "低价",
    desc: "Gemini 3 轻量高速",
  },
  {
    id: "grok-4.6", name: "Grok 4.6", vendor: "xAI", group: "guowai",
    context: null, priceIn: 2, priceOut: 6, tag: "旗舰",
    desc: "xAI 编程旗舰模型",
  },
];


export function getModel(id) {
  return MODELS.find((m) => m.id === id) || null;
}

export function publicModel(m) {
  const group = GROUPS.find((g) => g.id === (m.group || GROUPS[0].id)) || GROUPS[0];
  return {
    id: m.id,
    name: m.name,
    vendor: m.vendor,
    group: group.id,
    rate: group.rate || "1.0x",
    context: m.context,
    priceIn: m.priceIn,
    priceOut: m.priceOut,
    billing: m.billing || "token",
    pricePerCall: m.pricePerCall || 0,
    tag: m.tag,
    desc: m.desc,
  };
}

// 统一计费函数：返回本次调用消耗（单位：微元，1 元 = 1,000,000 微元）
export function computeCost(model, promptTokens, completionTokens) {
  const pt = Math.max(0, Math.round(promptTokens || 0));
  const ct = Math.max(0, Math.round(completionTokens || 0));
  // 按次计费分组：每次对话固定扣费
  if (model.billing === "per_call") {
    return Math.round(Number(model.pricePerCall || 0) * 1e6);
  }
  let cost = Math.round(pt * model.priceIn + ct * model.priceOut);
  // 云枢AI 分组：按原本 token 价计算后，每次调用立减 0.01 元（最低 0）
  if (model.group === "yunshu") cost = Math.max(0, cost - 10000);
  return cost;
}

// 按分组取上游凭据：凭证只存放在服务端环境变量中，不下发到前端
export function groupCreds(groupId, modelName) {
  if (groupId === "free") {
    return {
      base: (process.env.BAZAAR_BASE_URL || "https://api.bazaarlink.ai/v1").replace(/\/+$/, ""),
      key: process.env.BAZAAR_API_KEY || "",
    };
  }
  if (groupId === "yunshu") {
    return {
      base: (process.env.UPSTREAM_BASE_URL || "https://api.349581.xyz/v1").replace(/\/+$/, ""),
      key: process.env.UPSTREAM_API_KEY || "",
    };
  }
  if (groupId === "guowai") {
    const base = (process.env.GUOWAI_BASE_URL || "https://api.gptx.cc/v1").replace(/\/+$/, "");
    const m = String(modelName || "").toLowerCase();
    let key = process.env.GUOWAI_GPT_KEY || "";
    if (m.startsWith("claude")) key = process.env.GUOWAI_CLAUDE_KEY || "";
    else if (m.startsWith("grok")) key = process.env.GUOWAI_GROK_KEY || "";
    else if (m.startsWith("gemini")) key = process.env.GUOWAI_GEMINI_KEY || "";
    return { base, key };
  }
  return { base: "", key: "" };
}
