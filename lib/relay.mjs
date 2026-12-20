import { MODELS, getModel, groupCreds, computeCost } from "./models.mjs";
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


// ================= 联网搜索（可选，web_search: true） =================
// 上游模型接口本身不带联网能力：这里在服务端先实时检索网页（Bing RSS 为主，DuckDuckGo 为备），
// 再把结果作为系统上下文注入到对话里，由模型结合资料作答。
const SEARCH_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function decodeEntities(s) {
  return String(s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return m; } })
    .replace(/&#(\d+);/g, (m, d) => { try { return String.fromCodePoint(+d); } catch { return m; } })
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();
}

async function fetchWithTimeout(url, opts = {}, ms = 9000) {
  try {
    return await fetch(url, { ...opts, signal: AbortSignal.timeout(ms) });
  } catch (e) {
    console.error("web search fetch failed:", e && e.message);
    return null;
  }
}

function cleanSearchResults(list, max = 6) {
  const seen = new Set();
  const out = [];
  for (const r of list) {
    if (!r || !r.title || !r.url) continue;
    if (!/^https?:\/\//i.test(r.url)) continue;
    let host = "";
    try { host = new URL(r.url).hostname; } catch { continue; }
    if (/(^|\.)(bing\.com|microsoft\.com|duckduckgo\.com|bing\.net)$/i.test(host)) continue;
    const key = r.url.split("#")[0];
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      title: r.title.slice(0, 140),
      url: r.url.slice(0, 400),
      snippet: (r.snippet || "").slice(0, 320),
    });
    if (out.length >= max) break;
  }
  return out;
}

async function bingRssSearch(q) {
  const r = await fetchWithTimeout(
    "https://www.bing.com/search?format=rss&setlang=zh-Hans&mkt=zh-CN&q=" + encodeURIComponent(q),
    {
      headers: {
        "user-agent": SEARCH_UA,
        accept: "application/rss+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5",
        "accept-language": "zh-CN,zh;q=0.9,en;q=0.7",
      },
    }
  );
  if (!r || !r.ok) return [];
  const xml = await r.text();
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
  const list = items.map((it) => ({
    title: decodeEntities((it.match(/<title>([\s\S]*?)<\/title>/) || [])[1]),
    url: decodeEntities((it.match(/<link>([\s\S]*?)<\/link>/) || [])[1]),
    snippet: decodeEntities((it.match(/<description>([\s\S]*?)<\/description>/) || [])[1]),
  }));
  return cleanSearchResults(list);
}

async function ddgHtmlSearch(q) {
  const r = await fetchWithTimeout("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(q), {
    headers: { "user-agent": SEARCH_UA, accept: "text/html", "accept-language": "zh-CN,zh;q=0.9,en;q=0.7" },
  });
  if (!r || !r.ok) return [];
  const html = await r.text();
  const list = [];
  const re = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(html))) {
    let url = decodeEntities(m[1]);
    const ud = url.match(/[?&]uddg=([^&]+)/);
    if (ud) { try { url = decodeURIComponent(ud[1]); } catch {} }
    list.push({ title: decodeEntities(m[2]), url, snippet: "" });
  }
  const snips = [...html.matchAll(/class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|span)>/g)].map((x) => decodeEntities(x[1]));
  list.forEach((it, i) => { it.snippet = snips[i] || ""; });
  return cleanSearchResults(list);
}

async function wikiSearch(q) {
  const r = await fetchWithTimeout(
    "https://zh.wikipedia.org/w/api.php?action=query&list=search&srlimit=5&format=json&origin=*&srsearch=" + encodeURIComponent(q),
    { headers: { "user-agent": SEARCH_UA, accept: "application/json" } }
  );
  if (!r || !r.ok) return [];
  const data = await r.json();
  const arr = (data && data.query && data.query.search) || [];
  const list = arr.map((x) => ({
    title: x.title,
    url: "https://zh.wikipedia.org/wiki/" + encodeURIComponent(String(x.title || "").replace(/ /g, "_")),
    snippet: String(x.snippet || "").replace(/<[^>]+>/g, " "),
  }));
  return cleanSearchResults(list);
}

async function wikiEnSearch(q) {
  const r = await fetchWithTimeout(
    "https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=5&format=json&origin=*&srsearch=" + encodeURIComponent(q),
    { headers: { "user-agent": SEARCH_UA, accept: "application/json" } }
  );
  if (!r || !r.ok) return [];
  const data = await r.json();
  const arr = (data && data.query && data.query.search) || [];
  const list = arr.map((x) => ({
    title: x.title,
    url: "https://en.wikipedia.org/wiki/" + encodeURIComponent(String(x.title || "").replace(/ /g, "_")),
    snippet: String(x.snippet || "").replace(/<[^>]+>/g, " "),
  }));
  return cleanSearchResults(list);
}

async function ddgLiteSearch(q) {
  const r = await fetchWithTimeout("https://lite.duckduckgo.com/lite/?q=" + encodeURIComponent(q), {
    headers: { "user-agent": SEARCH_UA, accept: "text/html", "accept-language": "zh-CN,zh;q=0.9,en;q=0.7" },
  });
  if (!r || !r.ok) return [];
  const html = await r.text();
  const list = [];
  const re = /<a[^>]*class="[^"]*result-link[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(html))) {
    let url = decodeEntities(m[1]);
    const ud = url.match(/[?&]uddg=([^&]+)/);
    if (ud) { try { url = decodeURIComponent(ud[1]); } catch {} }
    list.push({ title: decodeEntities(m[2]), url, snippet: "" });
  }
  const snips = [...html.matchAll(/class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/g)].map((x) => decodeEntities(x[1]));
  list.forEach((it, i) => { it.snippet = snips[i] || ""; });
  return cleanSearchResults(list);
}

// 把用户的口语化长句压缩成更适合搜索引擎的关键词（去掉“请/帮我/介绍一下/并给出来源”等指令性成分）
function toSearchQuery(text) {
  let q = String(text || "").split("【附件文件：")[0];
  q = q.replace(/```[\s\S]*?```/g, " ").replace(/[`*#>_]/g, " ");
  q = q.split(/\n+/).map((x) => x.trim()).filter(Boolean).slice(0, 2).join(" ");
  const cut = q.search(/[？?。！!\n]/);
  if (cut > 0) q = q.slice(0, cut);
  q = q.replace(/^(请|麻烦|帮我|帮忙|我想知道|请问|能不能|可以|你能|能否)+/g, "");
  q = q.replace(/^(你)?(帮我)?(介绍一下|介绍下|介绍|搜索一下|搜一下|搜索|查一下|查询一下|查查|告诉我|说说|讲讲|讲一下|写一下|生成|总结一下|总结)+/g, "");
  q = q.replace(/[，,；;：:、]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80).trim();
  return q || String(text || "").replace(/\s+/g, " ").trim().slice(0, 80);
}

async function webSearch(query) {
  const q = toSearchQuery(query);
  if (!q) return [];
  for (const fn of [bingRssSearch, ddgHtmlSearch, ddgLiteSearch, wikiSearch, wikiEnSearch]) {
    try {
      const res = await fn(q);
      if (res && res.length) return res;
    } catch (e) {
      console.error("web search source error:", e && e.message);
    }
  }
  return [];
}

function lastUserQuery(messages) {
  if (!Array.isArray(messages)) return "";
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m || m.role !== "user") continue;
    if (typeof m.content === "string") return m.content;
    if (Array.isArray(m.content)) {
      return m.content.filter((p) => p && p.type === "text" && p.text).map((p) => p.text).join("\n");
    }
  }
  return "";
}

async function recordUsage({ uid, kid, keyName, model, promptTokens, completionTokens, free, freeModel }) {
  const pt = Math.max(0, Math.round(promptTokens || 0));
  const ct = Math.max(0, Math.round(completionTokens || 0));
  const cost = computeCost(model, pt, ct); // 微元
  try {
    const user = await getUserById(uid);
    if (user) {
      if (free) {
        // 免费调用：不扣余额，消耗一次免费次数
        user.freeUsed = (user.freeUsed || 0) + 1;
      } else if (!freeModel) {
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
      totalTokens: pt + ct, cost: free || freeModel ? 0 : cost, free: !!(free || freeModel), keyName: keyName || "",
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

      // 完全免费的模型（仅限按 token 计费且单价为 0）：不消耗免费次数、不扣余额、余额为 0 也可调用
      // 注意：按次计费的模型即使 priceIn/priceOut 为 0 也照常计费，不算免费模型
      const isFreeModel = model.billing !== "per_call" && Number(model.priceIn) === 0 && Number(model.priceOut) === 0;
      // 付费模型：每个账号终身 1 次免费，未用完时不扣余额；用完后需要余额 > 0
      const freeTotal = user.freeTotal == null ? FREE_CALLS : user.freeTotal;
      const freeLeft = Math.max(0, freeTotal - (user.freeUsed || 0));
      const useFree = !isFreeModel && freeLeft > 0;
      if (!isFreeModel && !useFree && (user.balance || 0) <= 0) {
        return errJson("免费调用次数已用完，余额不足：每日签到可领 ¥0.2，或微信扫码充值后再试", 402, "insufficient_quota", "insufficient_quota");
      }

      // 按模型所属分组选择上游线路（服务端环境变量中读取对应分组的地址与 Key）
      const groupId = model.group || "free";
      const upModel = model.upstream || model.id;
      const creds = groupCreds(groupId, upModel);
      const upKey = creds.key;
      if (!creds.base || !upKey) {
        return errJson("该分组的上游 AI 接口尚未配置，请联系站长", 503, "api_error", "upstream_not_configured");
      }
      // 模型来源全部走本站的反向代理层 /api/rp（服务端注入对应分组的上游 Key 后转发）
      const origin = process.env.RELAY_ORIGIN || new URL(req.url).origin;
      const rp = process.env.RELAY_UPSTREAM_PROXY || (origin + "/api/rp");
      const base = rp + "?to=" + encodeURIComponent("/chat/completions") + "&g=" + encodeURIComponent(groupId) + "&m=" + encodeURIComponent(upModel);

      const payload = { ...body, model: upModel };
      delete payload.web_search;
      delete payload.enable_web_search;
      delete payload.websearch;
      if (body.stream) {
        payload.stream_options = { ...(body.stream_options || {}), include_usage: true };
      }

      // 联网搜索：开关来自请求体 web_search:true；先在服务端检索网页，再把资料注入为系统上下文
      const wantsSearch = body.web_search === true || body.web_search === "true" || body.web_search === 1 || body.enable_web_search === true;
      if (wantsSearch) {
        const q = lastUserQuery(body.messages || []);
        if (q) {
          const results = await webSearch(q);
          if (!results.length) {
            return errJson("联网搜索暂时没有返回结果，请稍后重试，或关闭「联网搜索」后再发送", 502, "api_error", "web_search_failed");
          }
          let nowStr = "";
          try { nowStr = new Date().toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false }); } catch { nowStr = new Date().toISOString(); }
          const lines = results.map((r, i) => `[${i + 1}] ${r.title}\n摘要：${r.snippet || "（无摘要）"}\n链接：${r.url}`).join("\n\n");
          const ctx = `【联网搜索结果】以下是为回答用户最新问题实时检索到的网页资料（检索时间：${nowStr} 北京时间，共 ${results.length} 条）：\n\n${lines}\n\n请优先依据以上资料回答用户问题；资料不足时结合你自己的知识补充并说明。引用资料时在句末用 [编号] 标注，并在回答末尾列出参考链接。不要编造链接或资料中没有的信息。`;
          // 注意：部分上游会忽略 system 消息，因此把资料直接附到最后一条用户消息里，确保模型能看到
          const msgs = Array.isArray(payload.messages) ? payload.messages.slice() : [];
          let li = -1;
          for (let k = msgs.length - 1; k >= 0; k--) { if (msgs[k] && msgs[k].role === "user") { li = k; break; } }
          if (li >= 0) {
            const um = msgs[li];
            if (Array.isArray(um.content)) {
              msgs[li] = { ...um, content: [...um.content, { type: "text", text: "\n\n" + ctx }] };
            } else {
              msgs[li] = { ...um, content: String(um.content || "") + "\n\n" + ctx };
            }
          }
          payload.messages = msgs;
        }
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

      const promptText = JSON.stringify(payload.messages || body.messages || []);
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
              // 先等待用量写入完成再关闭流，避免 Serverless 函数在写入前被回收导致流式调用漏记
              try {
                const pt = usage ? usage.prompt_tokens : promptEst;
                const ct = usage ? usage.completion_tokens : estimateTokens(contentText);
                await recordUsage({ uid: idx.uid, kid: idx.kid, keyName: keyRec.name, model, promptTokens: pt, completionTokens: ct, free: useFree, freeModel: isFreeModel });
              } catch (e) {
                console.error("recordUsage failed:", e && e.message);
              }
              controller.close();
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
      await recordUsage({ uid: idx.uid, kid: idx.kid, keyName: keyRec.name, model, promptTokens: pt, completionTokens: ct, free: useFree, freeModel: isFreeModel });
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