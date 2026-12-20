import { put, list, del } from "@vercel/blob";
import fs from "node:fs";
import path from "node:path";

// 本地开发（无 BLOB_READ_WRITE_TOKEN / BLOB_STORE_ID）时落盘到 /tmp，线上用 Vercel Blob
const LOCAL = process.env.XM_LOCAL_DB === "1" ||
  (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID);
const LOCAL_DIR = process.env.XM_LOCAL_DB || "/tmp/xm-local-db";

const enc = (k) => encodeURIComponent(k);
const SEP = "~";
const localFile = (ns, key) => path.join(LOCAL_DIR, ns, enc(key) + ".json");

// ⚠️ Vercel Blob 的“同路径覆盖”是最终一致的：覆盖后公共 URL 可能最多 60 秒还读到旧版本。
// 所以线上每次写入都写到【全新路径】（key~时间戳~随机.json，内容不可变），
// 读取时用 list(prefix) 找到该 key 时间戳最大的那一份再下载，这样写后立刻读就是最新数据。
function verPath(ns, key) {
  const ts = String(Date.now()).padStart(15, "0");
  const rand = Math.random().toString(36).slice(2, 8);
  return `${ns}/${enc(key)}${SEP}${ts}${SEP}${rand}.json`;
}
function parseVer(ns, pathname) {
  let rel = String(pathname || "").slice(ns.length + 1);
  if (!rel.endsWith(".json")) return null;
  rel = rel.slice(0, -5);
  const parts = rel.split(SEP);
  if (parts.length < 3) return null;
  let key;
  try { key = decodeURIComponent(parts[0]); } catch { return null; }
  return { key, ts: Number(parts[1]) || 0 };
}

async function listAll(prefix) {
  const out = [];
  let cursor;
  for (let i = 0; i < 15; i++) {
    const r = await list({ prefix, limit: 1000, cursor });
    for (const b of r.blobs || []) out.push(b);
    if (!r.hasMore || !r.cursor) break;
    cursor = r.cursor;
  }
  return out;
}

async function fetchText(url) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) return null;
  return await res.text();
}

export async function setJSON(ns, key, obj) {
  const text = JSON.stringify(obj);
  if (LOCAL) {
    const f = localFile(ns, key);
    await fs.promises.mkdir(path.dirname(f), { recursive: true });
    await fs.promises.writeFile(f, text);
    return;
  }
  await put(verPath(ns, key), text, {
    access: "public",
    addRandomSuffix: false,
    contentType: "application/json; charset=utf-8",
  });
}

// 一次性占用标记：同一路径第二次写入必失败，用于防止并发/缓存导致的重复签到等
export async function claimOnce(pathname, text) {
  if (LOCAL) {
    const f = path.join(LOCAL_DIR, "claims", enc(pathname) + ".json");
    await fs.promises.mkdir(path.dirname(f), { recursive: true });
    try {
      await fs.promises.writeFile(f, String(text), { flag: "wx" });
      return true;
    } catch (e) {
      if (e && e.code === "EEXIST") return false;
      throw e;
    }
  }
  try {
    await put(pathname, String(text), {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: "application/json; charset=utf-8",
    });
    return true;
  } catch (e) {
    const msg = String((e && e.message) || "");
    if ((e && (e.status === 409 || e.statusCode === 409)) || /already exists|already exist|blob.*exist/i.test(msg)) return false;
    throw e;
  }
}

export async function setText(ns, key, text) {
  if (LOCAL) {
    const f = localFile(ns, key);
    await fs.promises.mkdir(path.dirname(f), { recursive: true });
    await fs.promises.writeFile(f, String(text));
    return;
  }
  await put(verPath(ns, key), String(text), {
    access: "public",
    addRandomSuffix: false,
    contentType: "text/plain; charset=utf-8",
  });
}

// 找到某个 key 最新一版 blob
async function latestBlob(ns, key) {
  const blobs = await listAll(`${ns}/${enc(key)}${SEP}`);
  let best = null;
  for (const b of blobs) {
    const p = parseVer(ns, b.pathname);
    if (!p || p.key !== key) continue;
    if (!best || p.ts >= best.ts) best = { ts: p.ts, blob: b };
  }
  return best ? best.blob : null;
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
    const b = await latestBlob(ns, key);
    if (!b) return null;
    const text = await fetchText(b.url);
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
    const b = await latestBlob(ns, key);
    if (!b) return null;
    return await fetchText(b.url);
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
    const blobs = await listAll(`${ns}/${enc(key)}${SEP}`);
    const urls = [];
    for (const b of blobs) {
      const p = parseVer(ns, b.pathname);
      if (p && p.key === key) urls.push(b.url);
    }
    if (urls.length) await del(urls);
  } catch (e) {
    console.error("blob del failed", ns, e && e.message);
  }
}

// 返回 [{ key, value }]，value 为已解析的 JSON（每个 key 取最新一版）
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
  try {
    const blobs = await listAll(`${ns}/${enc(prefix)}`);
    const latest = new Map();
    for (const b of blobs) {
      const p = parseVer(ns, b.pathname);
      if (!p || !p.key.startsWith(prefix)) continue;
      const cur = latest.get(p.key);
      if (!cur || p.ts >= cur.ts) latest.set(p.key, { ts: p.ts, url: b.url });
    }
    for (const [key, info] of latest) {
      try {
        const text = await fetchText(info.url);
        if (text != null) out.push({ key, value: JSON.parse(text) });
      } catch {}
    }
  } catch (e) {
    console.error("blob listJSON failed", ns, e && e.message);
  }
  return out;
}
