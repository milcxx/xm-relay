import { MODELS, getModel } from "./models.mjs";
import {
  NS, randomHex, getUserById, saveUser, FREE_CALLS,
  getKeyRec, saveKeyRec, getKeyByToken,
} from "./core.mjs";
import { setJSON } from "./store.mjs";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type, x-api-key",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};

const errJson = (message, status, type = "invalid_request_error", code = null) =>
  new Response(JSON.stringify({ error: { message, type, code } }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...CORS },
  });

function estimateTokens(text) {
  if (!text) return 0;
  let ascii = 0, other = 0;
  for (const ch of text) {
    if (ch.charCodeAt(0) < 128) ascii++;
    else other++;
  }
  return Math.max(1, Math.round(ascii / 4 + other * 0.7));
}

async function recordUsage({ uid, kid, keyName, model, promptTokens, completionTokens, free }) {
  const pt = Math.max(0, Math.round(promptTokens || 0));
  const ct = Math.max(0, Math.round(completionTokens || 0));
  const cost = Math.round(pt * model.priceIn + ct * model.priceOut); // 微元
  try {
    const user = await getUserById(uid);
    if (user) {
      if (free) {
        // 免费调用：不扣余额，消耗一次免费次数
        user.freeUsed = (user.freeUsed || 0) + 1;
      } else {
        user.balance = Math.max(0, (user.balance || 0) - cost);
        user.used = (user.used || 0) + cost;
      }
      await saveUser(user);
    }
    const rec = await getKeyRec(uid, kid);
    if (rec) {
      rec.lastUsedAt = Date.now();
      rec.calls = (rec.calls || 0) + 1;
      await saveKeyRec(rec);
    }
    const ts = Date.now();
    const key = `${uid}|${String(ts).padStart(15, "0")}|${randomHex(3)}`;
    await setJSON(NS.usage, key, {
      ts, model: model.id, promptTokens: pt, completionTokens: ct,
      totalTokens: pt + ct, cost: free ? 0 : cost, free: !!free, keyName: keyName || "",
    });
  } catch (e) {
    console.error("recordUsage failed:", e);
  }
}

// route: "/models" 或 "/chat/completions"
export async function handleRelay(req, route) {
  const method = (req.method || "GET").toUpperCase();
  if (method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const p = route;

  try {
    // ---------- 鉴权：API Key ----------
    const auth = req.headers.get("authorization") || "";
    let token = auth.replace(/^Bearer\s+/i, "").trim();
    if (!token) token = (req.headers.get("x-api-key") || "").trim();
    if (!token) return errJson("缺少 API Key，请在 Authorization 头中传入：Bearer sk-xxx", 401, "authentication_error", "missing_api_key");

    const idx = await getKeyByToken(token);
    if (!idx) return errJson("API Key 无效或已被删除", 401, "authentication_error", "invalid_api_key");
    const keyRec = await getKeyRec(idx.uid, idx.kid);
    const user = await getUserById(idx.uid);
    if (!keyRec || !user) return errJson("API Key 无效或已被删除", 401, "authentication_error", "invalid_api_key");

    // ---------- GET /models ----------
    if (method === "GET" && p === "/models") {
      return new Response(JSON.stringify({
        object: "list",
        data: MODELS.map((m) => ({ id: m.id, object: "model", created: 0, owned_by: m.vendor })),
      }), { status: 200, headers: { "content-type": "application/json; charset=utf-8", ...CORS } });
    }

    // ---------- POST /chat/completions ----------
    if (method === "POST" && p === "/chat/completions") {
      let body;
      try { body = await req.json(); } catch { return errJson("请求体不是合法的 JSON", 400); }

      const model = getModel(body.model);
      if (!model) return errJson(`模型 ${body.model} 不存在，请访问 /v1/models 查看可用模型`, 404, "invalid_request_error", "model_not_found");

      // 免费调用：每个账号终身 5 次，未用完时不扣余额；用完后需要余额 > 0
      const freeTotal = user.freeTotal == null ? FREE_CALLS : user.freeTotal;
      const freeLeft = Math.max(0, freeTotal - (user.freeUsed || 0));
      const useFree = freeLeft > 0;
      if (!useFree && (user.balance || 0) <= 0) {
        return errJson("免费调用次数已用完，余额不足：每日签到可领 ¥0.2，或微信扫码充值后再试", 402, "insufficient_quota", "insufficient_quota");
      }

      const realBase = (process.env.UPSTREAM_BASE_URL || "").replace(/\/+$/, "");
      const upKey = process.env.UPSTREAM_API_KEY || "";
      if (!realBase || !upKey) {
        return errJson("上游 AI 接口尚未配置，请联系站长", 503, "api_error", "upstream_not_configured");
      }
      // 模型来源全部走本站的反向代理层 /api/rp（服务端注入真实上游 Key 后转发到上游）
      const origin = process.env.RELAY_ORIGIN || new URL(req.url).origin;
      const rp = process.env.RELAY_UPSTREAM_PROXY || (origin + "/api/rp");
      const base = rp + "?to=" + encodeURIComponent("/chat/completions");

      const payload = { ...body, model: model.upstream || model.id };
      if (body.stream) {
        payload.stream_options = { ...(body.stream_options || {}), include_usage: true };
      }

      let up;
      try {
        up = await fetch(base, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${upKey}` },
          body: JSON.stringify(payload),
        });
      } catch (e) {
        console.error("upstream fetch failed:", e);
        return errJson("上游接口连接失败，请稍后重试", 502, "api_error", "upstream_unreachable");
      }

      if (!up.ok) {
        let text = "";
        try { text = await up.text(); } catch {}
        let parsed = null;
        try { parsed = JSON.parse(text); } catch {}
        if (parsed && parsed.error) {
          return new Response(JSON.stringify(parsed), {
            status: up.status,
            headers: { "content-type": "application/json; charset=utf-8", ...CORS },
          });
        }
        console.error("upstream error:", up.status, text.slice(0, 500));
        return errJson(`上游接口返回错误（${up.status}）`, up.status >= 400 && up.status < 600 ? up.status : 502, "api_error", "upstream_error");
      }

      const promptText = JSON.stringify(body.messages || []);
      const promptEst = estimateTokens(promptText);

      // ---------- 流式 ----------
      if (body.stream && up.body) {
        const reader = up.body.getReader();
        const decoder = new TextDecoder();
        let usage = null;
        let contentText = "";
        const stream = new ReadableStream({
          async start(controller) {
            let buf = "";
            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                controller.enqueue(value);
                buf += decoder.decode(value, { stream: true });
                let i;
                while ((i = buf.indexOf("\n")) >= 0) {
                  const line = buf.slice(0, i).trim();
                  buf = buf.slice(i + 1);
                  if (!line.startsWith("data:")) continue;
                  const dataStr = line.slice(5).trim();
                  if (!dataStr || dataStr === "[DONE]") continue;
                  try {
                    const j = JSON.parse(dataStr);
                    if (j.usage) usage = j.usage;
                    const d = j.choices && j.choices[0] && j.choices[0].delta;
                    if (d && d.content) contentText += d.content;
                  } catch {}
                }
              }
            } catch (e) {
              console.error("stream read error:", e);
            } finally {
              controller.close();
              const pt = usage ? usage.prompt_tokens : promptEst;
              const ct = usage ? usage.completion_tokens : estimateTokens(contentText);
              await recordUsage({ uid: idx.uid, kid: idx.kid, keyName: keyRec.name, model, promptTokens: pt, completionTokens: ct, free: useFree });
            }
          },
        });
        return new Response(stream, {
          status: 200,
          headers: {
            "content-type": "text/event-stream; charset=utf-8",
            "cache-control": "no-cache, no-transform",
            "x-accel-buffering": "no",
            ...CORS,
          },
        });
      }

      // ---------- 非流式 ----------
      let data;
      try { data = await up.json(); } catch { return errJson("上游返回内容无法解析", 502, "api_error", "upstream_bad_response"); }
      const u = data.usage || {};
      const pt = u.prompt_tokens || promptEst;
      const ct = u.completion_tokens || estimateTokens(
        (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || ""
      );
      await recordUsage({ uid: idx.uid, kid: idx.kid, keyName: keyRec.name, model, promptTokens: pt, completionTokens: ct, free: useFree });
      return new Response(JSON.stringify(data), {
        status: 200,
        headers: { "content-type": "application/json; charset=utf-8", ...CORS },
      });
    }

    return errJson("接口不存在，可用接口：GET /v1/models、POST /v1/chat/completions", 404, "invalid_request_error", "not_found");
  } catch (e) {
    console.error("relay error:", e);
    return errJson("中转服务内部错误，请稍后重试", 500, "api_error", "internal_error");
  }
}