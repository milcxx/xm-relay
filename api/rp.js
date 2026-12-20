import { handleProxy } from "../lib/proxy.mjs";
import { nodeHandler } from "../lib/adapter.mjs";

export const config = { maxDuration: 60 };

// 反向代理入口：/api/rp?to=/models 或 /api/rp?to=/chat/completions
export default nodeHandler(async (req) => {
  const u = new URL(req.url);
  let to = u.searchParams.get("to") || "";
  if (to !== "/models" && to !== "/chat/completions") to = "/chat/completions";
  return handleProxy(req, to);
});
