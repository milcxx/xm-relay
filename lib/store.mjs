import { put, list, del } from "@vercel/blob";
import fs from "node:fs";
import path from "node:path";

// 本地开发（无 BLOB_READ_WRITE_TOKEN）时落盘到 /tmp，线上用 Vercel Blob
const LOCAL = process.env.XM_LOCAL_DB === "1" ||
  (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID);
const LOCAL_DIR = process.env.XM_LOCAL_DB || "/tmp/xm-local-db";

const enc = (k) => encodeURIComponent(k);
// Vercel Blob 的同路径覆盖是“原地覆盖”，公共 URL 会被 CDN 缓存，紧跟其后的读取可能拿到旧内容。
// 读的时候带一个随机查询参数 + no-cache，强制回源拿到最新一份。
const bust = (u) => u + (u.indexOf("?") >= 0 ? "&" : "?") + "_xm=" + Date.now() + Math.random().toString(36).slice(2, 8);
const NO_CACHE = { cache: "no-store", headers: { "cache-control": "no-cache, no-store, max-age=0" } };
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
    const res = await fetch(bust(b.url), NO_CACHE);
    if (!res.ok) return null;
    return await res.json();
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
    const res = await fetch(bust(b.url), NO_CACHE);
    if (!res.ok) return null;
    return await res.text();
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
        const res = await fetch(bust(b.url), NO_CACHE);
        if (res.ok) out.push({ key, value: await res.json() });
      } catch {}
    }
    if (!r.hasMore || !r.cursor) break;
    cursor = r.cursor;
  }
  return out;
}