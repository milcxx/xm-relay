import { put, list, del, get } from "@vercel/blob";
import fs from "node:fs";
import path from "node:path";

// 本地开发（无 BLOB_READ_WRITE_TOKEN）时落盘到 /tmp，线上用 Vercel Blob
const LOCAL = process.env.XM_LOCAL_DB === "1" ||
  (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID);
const LOCAL_DIR = process.env.XM_LOCAL_DB || "/tmp/xm-local-db";

const enc = (k) => encodeURIComponent(k);
// Vercel Blob 同路径覆盖后，CDN 缓存最多要 60 秒才会更新（文档明确说明），
// 所以读用户/会话/令牌这类会被覆盖的数据时，必须用 get(..., { useCache: false }) 回源读最新版本。
async function readBlobText(url) {
  try {
    const r = await get(url, { access: "public", useCache: false });
    if (!r || r.statusCode !== 200 || !r.stream) return null;
    return await new Response(r.stream).text();
  } catch (e) {
    console.error("blob read failed", e && e.message);
    return null;
  }
}
const fullPath = (ns, key) => `${ns}/${enc(key)}.json`;
const localFile = (ns, key) => path.join(LOCAL_DIR, ns, enc(key) + ".json");

export async function setJSON(ns, key, obj) {
  const text = JSON.stringify(obj);
  if (LOCAL) {
    const f = localFile(ns, key);
    await fs.promises.mkdir(path.dirname(f), { recursive: true });
    await fs.promises.writeFile(f, text);
    return;
  }
  await put(fullPath(ns, key), text, {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json; charset=utf-8",
  });
}

export async function setText(ns, key, text) {
  if (LOCAL) {
    const f = localFile(ns, key);
    await fs.promises.mkdir(path.dirname(f), { recursive: true });
    await fs.promises.writeFile(f, String(text));
    return;
  }
  await put(fullPath(ns, key), String(text), {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "text/plain; charset=utf-8",
  });
}

async function findBlob(ns, key) {
  const target = fullPath(ns, key);
  const r = await list({ prefix: target, limit: 1 });
  return (r.blobs || []).find((b) => b.pathname === target) || null;
}

export async function getJSON(ns, key) {
  if (LOCAL) {
    try {
      return JSON.parse(await fs.promises.readFile(localFile(ns, key), "utf8"));
    } catch {
      return null;
    }
  }
  try {
    const b = await findBlob(ns, key);
    if (!b) return null;
    const text = await readBlobText(b.url);
    if (text == null) return null;
    return JSON.parse(text);
  } catch (e) {
    console.error("blob getJSON failed", ns, e && e.message);
    return null;
  }
}

export async function getText(ns, key) {
  if (LOCAL) {
    try {
      return await fs.promises.readFile(localFile(ns, key), "utf8");
    } catch {
      return null;
    }
  }
  try {
    const b = await findBlob(ns, key);
    if (!b) return null;
    return await readBlobText(b.url);
  } catch (e) {
    console.error("blob getText failed", ns, e && e.message);
    return null;
  }
}

export async function delKey(ns, key) {
  if (LOCAL) {
    try { await fs.promises.unlink(localFile(ns, key)); } catch {}
    return;
  }
  try {
    const b = await findBlob(ns, key);
    if (b) await del(b.url);
  } catch (e) {
    console.error("blob del failed", ns, e && e.message);
  }
}

// 返回 [{ key, value }]，value 为已解析的 JSON
export async function listJSON(ns, prefix) {
  const out = [];
  if (LOCAL) {
    const dir = path.join(LOCAL_DIR, ns);
    let files = [];
    try { files = await fs.promises.readdir(dir); } catch { return out; }
    for (const f of files) {
      if (!f.endsWith(".json")) continue;
      const key = decodeURIComponent(f.slice(0, -5));
      if (!key.startsWith(prefix)) continue;
      try {
        out.push({ key, value: JSON.parse(await fs.promises.readFile(path.join(dir, f), "utf8")) });
      } catch {}
    }
    return out;
  }
  let cursor;
  const pre = `${ns}/${enc(prefix)}`;
  for (let i = 0; i < 20; i++) {
    const r = await list({ prefix: pre, limit: 1000, cursor });
    for (const b of r.blobs || []) {
      const rel = b.pathname.slice(ns.length + 1);
      if (!rel.endsWith(".json")) continue;
      let key;
      try { key = decodeURIComponent(rel.slice(0, -5)); } catch { continue; }
      if (!key.startsWith(prefix)) continue;
      try {
        const text = await readBlobText(b.url);
        if (text != null) out.push({ key, value: JSON.parse(text) });
      } catch {}
    }
    if (!r.hasMore || !r.cursor) break;
    cursor = r.cursor;
  }
  return out;
}