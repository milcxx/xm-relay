// 模型配置：priceIn / priceOut 单位是「元 / 百万 tokens」
// id 必须与上游接口 /v1/models 返回的模型 id 一致
export const MODELS = [
  { id: "Deepseek-V4-Flash", name: "DeepSeek V4 Flash", vendor: "DeepSeek", context: null, priceIn: 2.78, priceOut: 10.7, tag: "热门", desc: "轻量高速，日常对话与写作首选" },
  { id: "Deepseek-V4-Pro", name: "DeepSeek V4 Pro", vendor: "DeepSeek", context: null, priceIn: 8.54, priceOut: 30.86, tag: "深度推理", desc: "旗舰级推理与代码能力" },
  { id: "Deepseek-V4.1-Flash", name: "DeepSeek V4.1 Flash", vendor: "DeepSeek", context: null, priceIn: 1.77, priceOut: 9.26, tag: "", desc: "新版轻量高速模型" },
  { id: "GLM-5.4", name: "GLM-5.4", vendor: "智谱 AI", context: null, priceIn: 10.43, priceOut: 41.75, tag: "旗舰", desc: "智谱最新一代旗舰模型" },
  { id: "GLM-5.3", name: "GLM-5.3", vendor: "智谱 AI", context: null, priceIn: 10.43, priceOut: 41.75, tag: "", desc: "智谱旗舰通用模型" },
  { id: "GLM-5.2", name: "GLM-5.2", vendor: "智谱 AI", context: null, priceIn: 10.43, priceOut: 35.99, tag: "", desc: "智谱通用大模型" },
  { id: "GLM-5.3-Flash", name: "GLM-5.3 Flash", vendor: "智谱 AI", context: null, priceIn: 1, priceOut: 3.3, tag: "低价", desc: "超低价高速模型" },
  { id: "Kimi-K3.1-Pro", name: "Kimi K3.1 Pro", vendor: "月之暗面", context: null, priceIn: 20.87, priceOut: 110.87, tag: "旗舰", desc: "Kimi 专业版旗舰" },
  { id: "Kimi-K3", name: "Kimi K3", vendor: "月之暗面", context: null, priceIn: 31.67, priceOut: 154.79, tag: "", desc: "Kimi 旗舰长文本模型" },
  { id: "Kimi-K2.8-Preview", name: "Kimi K2.8 Preview", vendor: "月之暗面", context: null, priceIn: 10.43, priceOut: 41.75, tag: "", desc: "Kimi 预览版模型" },
  { id: "MiniMax-M4", name: "MiniMax M4", vendor: "MiniMax", context: null, priceIn: 9.35, priceOut: 37.43, tag: "", desc: "MiniMax 新一代旗舰" },
  { id: "MiniMax-M3.1-Flash", name: "MiniMax M3.1 Flash", vendor: "MiniMax", context: null, priceIn: 1.86, priceOut: 7.19, tag: "", desc: "MiniMax 轻量高速版" },
  { id: "Hy4", name: "Hunyuan 4", vendor: "腾讯混元", context: null, priceIn: 9.35, priceOut: 18.71, tag: "", desc: "腾讯混元 4 代大模型" },
  { id: "Hy4-Flash", name: "Hunyuan 4 Flash", vendor: "腾讯混元", context: null, priceIn: 0.93, priceOut: 3.73, tag: "低价", desc: "混元轻量高速版" },
  { id: "MiMo-V2.6-Pro", name: "MiMo V2.6 Pro", vendor: "小米", context: null, priceIn: 5.61, priceOut: 10.79, tag: "", desc: "小米 MiMo 专业版" },
  { id: "Step-5", name: "Step 5", vendor: "阶跃星辰", context: null, priceIn: 8.63, priceOut: 23.75, tag: "", desc: "阶跃星辰 Step 5 旗舰模型" },
];

export function getModel(id) {
  return MODELS.find((m) => m.id === id) || null;
}

export function publicModel(m) {
  return {
    id: m.id,
    name: m.name,
    vendor: m.vendor,
    context: m.context,
    priceIn: m.priceIn,
    priceOut: m.priceOut,
    tag: m.tag,
    desc: m.desc,
  };
}