// 分组（上游线路）：每个模型通过 group 字段归属到一个分组，
// relay 按分组读取对应的上游地址与 Key（见 groupCreds），互不影响。
export const GROUPS = [
  {
    id: "free",
    name: "免费分组",
    badge: "免费",
    desc: "免费体验模型 · 由第三方中转站 BazaarLink 提供 · 每日公共额度有限，先到先得",
  },
];

// 模型配置：priceIn / priceOut 单位是「元 / 百万 tokens」（0 表示免费）
// id 为对外模型 ID；upstream 为上游实际模型名（不填则与 id 相同）
export const MODELS = [
  {
    id: "qwen/qwen3.7-flash:free", name: "Qwen3.7 Flash", vendor: "通义千问", group: "free",
    upstream: "qwen/qwen3.7-flash:free", context: 1000000, priceIn: 0, priceOut: 0, tag: "免费",
    desc: "免费 · 速度快的通用对话模型，100 万上下文",
  },
  {
    id: "deepseek/deepseek-flash-free:free", name: "DeepSeek Flash Free", vendor: "DeepSeek", group: "free",
    upstream: "deepseek/deepseek-flash-free:free", context: 1000000, priceIn: 0, priceOut: 0, tag: "免费",
    desc: "免费 · DeepSeek 轻量高速模型，日常问答与写作",
  },
  {
    id: "nvidia/nemotron-3.5-lightning-free:free", name: "Nemotron 3.5 Lightning", vendor: "NVIDIA", group: "free",
    upstream: "nvidia/nemotron-3.5-lightning-free:free", context: 1000000, priceIn: 0, priceOut: 0, tag: "免费",
    desc: "免费 · NVIDIA 开源推理模型，100 万上下文",
  },
  {
    id: "reflection/beam-contributor:free", name: "Beam Contributor", vendor: "Reflection AI", group: "free",
    upstream: "reflection/beam-contributor:free", context: 1000000, priceIn: 0, priceOut: 0, tag: "免费",
    desc: "免费 · Reflection AI 开源模型，长上下文",
  },
];

export function getModel(id) {
  return MODELS.find((m) => m.id === id) || null;
}

export function publicModel(m) {
  return {
    id: m.id,
    name: m.name,
    vendor: m.vendor,
    group: m.group || GROUPS[0].id,
    context: m.context,
    priceIn: m.priceIn,
    priceOut: m.priceOut,
    tag: m.tag,
    desc: m.desc,
  };
}

// 按分组取上游凭据：凭证只存放在服务端环境变量中，不下发到前端
export function groupCreds(groupId) {
  if (groupId === "free") {
    return {
      base: (process.env.BAZAAR_BASE_URL || "https://api.bazaarlink.ai/v1").replace(/\/+$/, ""),
      key: process.env.BAZAAR_API_KEY || "",
    };
  }
  return { base: "", key: "" };
}
