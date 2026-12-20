// Vercel Node.js 函数适配器：把 (req,res) 转成 Web Request/Response 风格
export function nodeHandler(webHandler) {
  return async (req, res) => {
    try {
      const host = req.headers.host || "localhost";
      const url = new URL(req.url, `https://${host}`);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers || {})) {
        if (v === undefined) continue;
        try { headers.set(k, Array.isArray(v) ? v.join(", ") : String(v)); } catch {}
      }
      let body;
      const method = (req.method || "GET").toUpperCase();
      if (method !== "GET" && method !== "HEAD") {
        const chunks = [];
        for await (const c of req) chunks.push(typeof c === "string" ? Buffer.from(c) : c);
        if (chunks.length) body = Buffer.concat(chunks);
      }
      const webReq = new Request(url.toString(), { method, headers, body });
      const webRes = await webHandler(webReq);

      res.statusCode = webRes.status || 200;
      let setCookies = [];
      if (typeof webRes.headers.getSetCookie === "function") setCookies = webRes.headers.getSetCookie();
      else if (webRes.headers.get("set-cookie")) setCookies = [webRes.headers.get("set-cookie")];
      webRes.headers.forEach((v, k) => {
        if (k.toLowerCase() !== "set-cookie") res.setHeader(k, v);
      });
      if (setCookies.length) res.setHeader("set-cookie", setCookies);

      if (!webRes.body) { res.end(); return; }
      const reader = webRes.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
      res.end();
    } catch (e) {
      console.error("nodeHandler error:", e);
      try {
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader("content-type", "application/json; charset=utf-8");
        }
        res.end(JSON.stringify({ ok: false, error: "服务器内部错误" }));
      } catch {}
    }
  };
}