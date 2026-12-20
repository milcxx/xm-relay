import { setJSON, getJSON } from "../lib/store.mjs";
import { nodeHandler } from "../lib/adapter.mjs";

export default nodeHandler(async () => {
  const out = { ok: true, env: { storeId: !!process.env.BLOB_STORE_ID, rwToken: !!process.env.BLOB_READ_WRITE_TOKEN, oidc: !!process.env.VERCEL_OIDC_TOKEN, upstream: !!process.env.UPSTREAM_BASE_URL, demoCode: process.env.ALLOW_DEMO_CODE === "1" } };
  try {
    const t = Date.now();
    await setJSON("meta", "health", { t });
    const r = await getJSON("meta", "health");
    out.blobWrite = true;
    out.blobRead = !!(r && r.t === t);
  } catch (e) {
    out.blobWrite = false;
    out.err = String(e && e.message || e).slice(0, 300);
  }
  return new Response(JSON.stringify(out), { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
});
