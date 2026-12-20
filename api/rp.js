import { handleProxy } from "../lib/proxy.mjs";
import { GROUPS } from "../lib/models.mjs";
import { nodeHandler } from "../lib/adapter.mjs";

export const config = { maxDuration: 60 };

// 反向代理入口：/api/rp?to=/models 或 /api/rp?to=/chat/completions
export default nodeHandler(async (req) => {
  const u = new URL(req.url);
  let to = u.searchParams.get("to") || "";
  if (to !== "/models" && to !== "/chat/completions") to = "/chat/completions";
  let g = u.searchParams.get("g") || GROUPS[0].id;
  if (!GROUPS.some((x) => x.id === g)) g = GROUPS[0].id;
  const m = u.searchParams.get("m") || "";
  return handleProxy(req, to, g, m);
});
