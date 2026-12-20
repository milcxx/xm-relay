import nodemailer from "nodemailer";
import crypto from "node:crypto";
import { MODELS, GROUPS, publicModel } from "./models.mjs";
import { setJSON, getJSON, setText, getText, delKey, listJSON, claimOnce } from "./store.mjs";

// ---------- 基础工具 ----------
export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

export const ok = (data = {}) => json({ ok: true, ...data });
export const fail = (message, status = 400, extra = {}) => json({ ok: false, error: message, ...extra }, status);

export const randomHex = (bytes = 16) => crypto.randomBytes(bytes).toString("hex");
export const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
export const USERNAME_RE = /^[a-zA-Z0-9_\u4e00-\u9fa5]{2,20}$/;

export function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), Buffer.from(salt, "hex"), 64).toString("hex");
}
export function verifyPassword(password, salt, hash) {
  const got = Buffer.from(hashPassword(password, salt), "hex");
  const want = Buffer.from(hash, "hex");
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

// ---------- 数据访问 ----------
const NS = { users: "users", keys: "keys", codes: "codes", sessions: "sessions", usage: "usage" };

async function getUserByEmail(email) {
  return getJSON(NS.users, `u:${email}`);
}
export async function getUserById(id) {
  const email = await getText(NS.users, `uid:${id}`);
  if (!email) return null;
  return getUserByEmail(email);
}
export async function saveUser(user) {
  await setJSON(NS.users, `u:${user.email}`, user);
}
export function publicUser(user, keyCount) {
  const freeTotal = user.freeTotal == null ? FREE_CALLS : user.freeTotal;
  const freeUsed = user.freeUsed || 0;
  const local = String(user.email || "").endsWith("@xm.local");
  const freeLeft = Math.max(0, freeTotal - freeUsed);
  return {
    id: user.id, email: local ? "" : user.email, username: user.username,
    balance: user.balance || 0, used: user.used || 0,
    freeTotal, freeUsed, freeLeft,
    lastCheckin: user.lastCheckin || null, checkedToday: user.lastCheckin === todayCST(),
    createdAt: user.createdAt, keyCount,
  };
}

export async function getKeyRec(uid, kid) {
  return getJSON(NS.keys, `k:${uid}:${kid}`);
}
export async function saveKeyRec(rec) {
  await setJSON(NS.keys, `k:${rec.userId}:${rec.id}`, rec);
}
export async function getKeyByToken(token) {
  return getJSON(NS.keys, `by:${token}`);
}
export async function saveKeyIndex(token, obj) {
  await setJSON(NS.keys, `by:${token}`, obj);
}
export async function deleteKeyAll(userId, kid, token) {
  await delKey(NS.keys, `k:${userId}:${kid}`);
  if (token) await delKey(NS.keys, `by:${token}`);
}
export async function listKeysOf(userId) {
  const rows = await listJSON(NS.keys, `k:${userId}:`);
  const out = rows.filter((r) => r.value && !r.value.revoked).map((r) => r.value);
  out.sort((a, b) => a.createdAt - b.createdAt);
  return out;
}

function parseCookies(req) {
  const raw = req.headers.get("cookie") || "";
  const out = {};
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > -1) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
export async function createSession(userId, email) {
  const sid = randomHex(24);
  const exp = Date.now() + 30 * 24 * 3600 * 1000;
  await setJSON(NS.sessions, sid, { uid: userId, email, exp });
  const cookie = `xm_sid=${sid}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 24 * 3600}`;
  return { sid, cookie };
}
export function clearCookie() {
  return "xm_sid=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
}
export async function getSessionUser(req) {
  const cookies = parseCookies(req);
  const sid = cookies.xm_sid;
  if (!sid) return null;
  const sess = await getJSON(NS.sessions, sid);
  if (!sess || sess.exp < Date.now()) return null;
  const user = await getUserByEmail(sess.email);
  if (!user) return null;
  return { user, sid };
}
export async function deleteSession(sid) {
  await delKey(NS.sessions, sid);
}

// 额度单位：1 元 = 1,000,000 micro（微元）
export const YUAN = 1_000_000;
// 新用户免费调用次数
export const FREE_CALLS = 5;
// 每日签到奖励：0.2 元
export const CHECKIN_REWARD = 200_000;
// 北京时间的日期字符串 YYYY-MM-DD（签到按自然日计算）
export function todayCST() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

// ---------- 邮件 ----------
async function sendCodeMail(email, code) {
  const debugOn = process.env.EMAIL_DEBUG === "1" || process.env.CONTEXT === "dev";
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) {
    if (debugOn) {
      console.log(`[EMAIL_DEBUG] verification code for ${email}: ${code}`);
      return { debug: true };
    }
    if (process.env.ALLOW_DEMO_CODE === "1") {
      return { demo: true, code };
    }
    throw new Error("SMTP_NOT_CONFIGURED");
  }
  const port = Number(process.env.SMTP_PORT || 465);
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.qq.com",
    port,
    secure: port === 465,
    auth: { user, pass },
  });
  await transporter.sendMail({
    from: `"XM API 中转站" <${user}>`,
    to: email,
    subject: `【XM API】注册验证码 ${code}`,
    html: `
      <div style="max-width:520px;margin:0 auto;font-family:-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;color:#1f2937">
        <div style="background:#0b1220;border-radius:16px 16px 0 0;padding:26px 28px;color:#fff">
          <div style="font-size:20px;font-weight:700;letter-spacing:1px">XM API · AI 中转站</div>
          <div style="font-size:13px;color:#9ca3af;margin-top:6px">注册验证码</div>
        </div>
        <div style="border:1px solid #e5e7eb;border-top:none;border-radius:0 0 16px 16px;padding:28px">
          <p style="margin:0 0 14px">你好，你正在注册 XM API 账号，本次邮箱验证码为：</p>
          <div style="font-size:34px;font-weight:800;letter-spacing:10px;color:#2563eb;padding:14px 0;text-align:center;background:#f3f6ff;border-radius:12px">${code}</div>
          <p style="margin:18px 0 0;font-size:13px;color:#6b7280">验证码 10 分钟内有效，请勿泄露给他人。如非本人操作，请忽略此邮件。</p>
        </div>
      </div>`,
  });
  return { debug: false };
}

async function readJson(req) {
  try { return await req.json(); } catch { return null; }
}

// ---------- /api/* 路由 ----------
// route 由入口文件显式传入（如 "/auth/login"），避免依赖平台重写后的路径
export async function handleApi(req, route) {
  const p = route || (new URL(req.url).pathname.replace(/^\/api/, "") || "/");
  const method = (req.method || "GET").toUpperCase();

  try {
    if (method === "POST" && p === "/auth/send-code") {
      const body = (await readJson(req)) || {};
      const email = String(body.email || "").trim().toLowerCase();
      if (!EMAIL_RE.test(email)) return fail("请输入正确的邮箱地址");

      const existing = await getUserByEmail(email);
      if (existing) return fail("该邮箱已注册，请直接登录");

      const rec = await getJSON(NS.codes, `c:${email}`);
      const now = Date.now();
      if (rec && now - rec.sentAt < 60 * 1000) {
        return fail(`发送太频繁，请 ${Math.ceil((60 * 1000 - (now - rec.sentAt)) / 1000)} 秒后再试`, 429);
      }
      const today = new Date().toISOString().slice(0, 10);
      if (rec && rec.day === today && rec.dayCount >= 10) {
        return fail("今日验证码发送次数已达上限，请明天再试");
      }

      const code = String(Math.floor(100000 + Math.random() * 900000));
      await setJSON(NS.codes, `c:${email}`, {
        code,
        exp: now + 10 * 60 * 1000,
        sentAt: now,
        tries: 0,
        day: today,
        dayCount: rec && rec.day === today ? (rec.dayCount || 0) + 1 : 1,
      });

      try {
        const r = await sendCodeMail(email, code);
        if (r.demo) {
          return ok({ message: `邮箱服务未配置（临时模式），本次验证码：${r.code}`, debug: true, devCode: r.code });
        }
        return ok({ message: "验证码已发送，请查收邮箱", debug: !!r.debug });
      } catch (e) {
        if (String(e.message) === "SMTP_NOT_CONFIGURED") {
          return fail("邮件服务尚未配置，请联系站长", 503);
        }
        console.error("send mail failed:", e);
        return fail("验证码发送失败，请稍后重试", 502);
      }
    }

    if (method === "POST" && p === "/auth/register") {
      // 用户名 + 密码 直接注册（已取消邮箱验证码注册）
      const body = (await readJson(req)) || {};
      const username = String(body.username || "").trim();
      const password = String(body.password || "");

      if (!USERNAME_RE.test(username)) return fail("用户名需为 2～20 位中文、字母、数字或下划线");
      if (password.length < 6 || password.length > 64) return fail("密码长度需为 6～64 位");

      const unameKey = username.toLowerCase();
      if (await getText(NS.users, `uname:${unameKey}`)) return fail("用户名已被占用，换一个试试");
      const email = `${unameKey}@xm.local`;
      if (await getUserByEmail(email)) return fail("用户名已被占用，换一个试试");

      const salt = randomHex(16);
      const id = "u" + randomHex(6);
      const user = {
        id, email, username, salt,
        passHash: hashPassword(password, salt),
        balance: 0, used: 0,
        freeTotal: FREE_CALLS, freeUsed: 0,
        lastCheckin: null, createdAt: Date.now(),
      };
      await saveUser(user);
      await setText(NS.users, `uname:${unameKey}`, email);
      await setText(NS.users, `uid:${id}`, email);

      const kid = randomHex(5);
      const keyRec = {
        id: kid, userId: id, name: "默认令牌",
        key: "sk-" + randomHex(24),
        createdAt: Date.now(), lastUsedAt: null, calls: 0,
      };
      await saveKeyRec(keyRec);
      await saveKeyIndex(keyRec.key, { uid: id, kid });

      const { cookie } = await createSession(id, email);
      return json({ ok: true, user: publicUser(user, 1) }, 200, { "set-cookie": cookie });
    }

    if (method === "POST" && p === "/auth/login") {
      const body = (await readJson(req)) || {};
      const identifier = String(body.identifier || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (!identifier || !password) return fail("请输入账号和密码");

      let email = null;
      if (identifier.includes("@")) email = identifier;
      else email = await getText(NS.users, `uname:${identifier}`);

      const user = email ? await getUserByEmail(email) : null;
      if (!user || !verifyPassword(password, user.salt, user.passHash)) {
        return fail("账号或密码错误", 401);
      }
      const { cookie } = await createSession(user.id, user.email);
      const keys = await listKeysOf(user.id);
      return json({ ok: true, user: publicUser(user, keys.length) }, 200, { "set-cookie": cookie });
    }

    if (method === "POST" && p === "/auth/logout") {
      const sess = await getSessionUser(req);
      if (sess) await deleteSession(sess.sid);
      return json({ ok: true }, 200, { "set-cookie": clearCookie() });
    }

    if (method === "GET" && p === "/models") {
      return ok({ groups: GROUPS, models: MODELS.map(publicModel) });
    }

    // ---------- 需要登录 ----------
    const sess = await getSessionUser(req);
    if (!sess) return fail("请先登录", 401);
    const user = sess.user;

    if (method === "GET" && p === "/me") {
      const keys = await listKeysOf(user.id);
      return ok({ user: publicUser(user, keys.length) });
    }

    if (method === "GET" && p === "/keys") {
      const keys = await listKeysOf(user.id);
      return ok({
        keys: keys.map((k) => ({
          id: k.id, name: k.name, key: k.key, createdAt: k.createdAt,
          lastUsedAt: k.lastUsedAt, calls: k.calls || 0,
        })),
      });
    }

    if (method === "POST" && p === "/keys") {
      const body = (await readJson(req)) || {};
      const name = String(body.name || "").trim().slice(0, 30) || "我的令牌";
      const keys = await listKeysOf(user.id);
      if (keys.length >= 10) return fail("最多只能创建 10 个令牌");
      const kid = randomHex(5);
      const rec = {
        id: kid, userId: user.id, name,
        key: "sk-" + randomHex(24),
        createdAt: Date.now(), lastUsedAt: null, calls: 0,
      };
      await saveKeyRec(rec);
      await saveKeyIndex(rec.key, { uid: user.id, kid });
      return ok({
        key: { id: rec.id, name: rec.name, key: rec.key, createdAt: rec.createdAt, lastUsedAt: null, calls: 0 },
      });
    }

    if (method === "DELETE" && p.startsWith("/keys/")) {
      const kid = p.slice("/keys/".length);
      const rec = await getKeyRec(user.id, kid);
      if (!rec) return fail("令牌不存在", 404);
      await deleteKeyAll(user.id, kid, rec.key);
      return ok();
    }

    if (method === "POST" && p === "/usage") {
      // 每日签到：每天一次，奖励 0.2 元余额
      const today = todayCST();
      if (user.lastCheckin === today) {
        return fail("今天已经签到过了，明天再来", 400, { code: "already_checked_in" });
      }
      // 原子占用标记：即使 Blob 列表/用户记录有短暂缓存延迟或并发请求，同一天也只能成功签到一次
      const claimed = await claimOnce(`claims/checkin/${user.id}/${today}.json`, JSON.stringify({ uid: user.id, day: today, ts: Date.now() }));
      if (!claimed) {
        return fail("今天已经签到过了，明天再来", 400, { code: "already_checked_in" });
      }
      user.balance = (user.balance || 0) + CHECKIN_REWARD;
      user.lastCheckin = today;
      await saveUser(user);
      const keysNow = await listKeysOf(user.id);
      return ok({ reward: CHECKIN_REWARD, checkedToday: true, user: publicUser(user, keysNow.length) });
    }

    if (method === "GET" && p === "/usage") {
      const rows = await listJSON(NS.usage, `${user.id}|`);
      const items = rows.map((r) => r.value).filter(Boolean);
      items.sort((a, b) => b.ts - a.ts);
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      const todayTs = startOfToday.getTime();
      let todayCalls = 0, todayTokens = 0, todayCost = 0;
      for (const it of items) {
        if (it.ts >= todayTs) {
          todayCalls++;
          todayTokens += it.totalTokens || 0;
          todayCost += it.cost || 0;
        }
      }
      return ok({
        items: items.slice(0, 100).map((it) => ({
          ts: it.ts, model: it.model, promptTokens: it.promptTokens,
          completionTokens: it.completionTokens, totalTokens: it.totalTokens,
          cost: it.cost, free: !!it.free, keyName: it.keyName || "",
        })),
        totalCalls: items.length,
        todayCalls, todayTokens, todayCost,
      });
    }

    return fail("接口不存在", 404);
  } catch (e) {
    console.error("api error:", e);
    return fail("服务器开小差了，请稍后重试", 500);
  }
}

export { MODELS, GROUPS, getModel } from "./models.mjs";
export { NS };