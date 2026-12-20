import { GROUPS, groupCreds } from "./models.mjs";

// 反向代理层：对外暴露 /api/rp?to=/chat/completions&g=<分组>，由服务端注入对应分组的上游 Key 后转发
// 只允许中继服务自身调用（用该分组的上游 Key 作为内部凭据校验，不暴露给用户）
export async function handleProxy(req, targetPath, groupId, modelName) {
  const gid = GROUPS.some((g) => g.id === groupId) ? groupId : GROUPS[0].id;
  const { base, key } = groupCreds(gid, modelName);
  const auth = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!key || auth !== key) {
    return new Response(JSON.stringify({ error: { message: "forbidden", type: "api_error", code: "forbidden" } }), {
      status: 401, headers: { "content-type": "application/json; charset=utf-8" },
    });
  }
  if (!base) {
    return new Response(JSON.stringify({ error: { message: "upstream_not_configured", type: "api_error" } }), {
      status: 503, headers: { "content-type": "application/json; charset=utf-8" },
    });
  }
  const method = (req.method || "GET").toUpperCase();
  const headers = { authorization: `Bearer ${key}` };
  const ct = req.headers.get("content-type");
  if (ct) headers["content-type"] = ct;
  headers["accept"] = req.headers.get("accept") || "*/*";
  let body;
  if (method !== "GET" && method !== "HEAD") {
    body = await req.arrayBuffer();
  }
  try {
    const up = await fetch(base + targetPath, { method, headers, body });
    return new Response(up.body, {
      status: up.status,
      headers: {
        "content-type": up.headers.get("content-type") || "application/json; charset=utf-8",
        "cache-control": "no-cache, no-transform",
      },
    });
  } catch (e) {
    console.error("proxy fetch failed:", e);
    return new Response(JSON.stringify({ error: { message: "reverse proxy upstream unreachable", type: "api_error" } }), {
      status: 502, headers: { "content-type": "application/json; charset=utf-8" },
    });
  }
}
