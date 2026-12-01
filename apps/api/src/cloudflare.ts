import { z } from "zod";
import { seedMenu, publicPriceList, type MenuItem, type Order, type Settings } from "../../../packages/shared/menu";
import { orderSchema, priceOrder, totalOf } from "./domain";
import { buildPushPayload, type PushSubscription } from "@block65/webcrypto-web-push";

type Env = { DB: any; SETUP_KEY: string; VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_KEY?: string; VAPID_SUBJECT?: string };
type Owner = { username: string; salt: string; hash: string };
type StoredOrder = Omit<Order, "token" | "status">;
type OrderRow = { sequence: number; data: string; status: Order["status"]; request_hash: string };
const days = 7 * 86400000;

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
const error = (message: string, status = 400) => json({ error: message }, status);
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
const randomHex = (length: number) => hex(crypto.getRandomValues(new Uint8Array(length)));
async function sha256(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}
async function passwordHash(password: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bytes = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256);
  return hex(new Uint8Array(bytes));
}
function equal(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function state<T>(db: any, key: string, fallback: T): Promise<T> {
  const row = await db.prepare("SELECT value FROM app_state WHERE key = ?").bind(key).first() as { value: string } | null;
  return row ? JSON.parse(row.value) : fallback;
}
async function setState(db: any, key: string, value: unknown) {
  await db.prepare("INSERT INTO app_state(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .bind(key, JSON.stringify(value)).run();
}
function settingsFor(origin: string): Settings {
  return { ordering: true, dineIn: true, parcel: false, tableRequired: false, publicUrl: origin, retentionDays: 30 };
}
function orderFromRow(row: OrderRow): Order {
  return { ...JSON.parse(row.data), token: "#" + String(row.sequence).padStart(4, "0"), status: row.status };
}
function publicOrder(order: Order): Order {
  const { mobile: _mobile, ...safe } = order;
  return safe as Order;
}
const itemSchema = z.object({
  id: z.string().min(1).max(80), name: z.string().trim().min(1).max(70),
  hindi: z.string().trim().min(1).max(70),
  category: z.enum(["Dal & Sabji", "Rice", "Roti", "Drinks"]),
  description: z.string().max(200),
  image: z.string().max(600000).refine(v => /^\/images\/[\w.-]+$/.test(v) || /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(v), "Use a valid image upload."),
  available: z.boolean(),
  variants: z.array(z.object({ name: z.string().trim().min(1).max(40), price: z.number().int().min(1).max(1000000) })).max(12),
  badge: z.string().max(40).optional(),
}).refine(i => !i.available || i.variants.length > 0, "Add a price before making this item available.")
  .refine(i => new Set(i.variants.map(v => v.name)).size === i.variants.length, "Portion names must be unique.");

async function body(request: Request) {
  if (Number(request.headers.get("content-length") || 0) > 750000) throw new Error("Request is too large.");
  const raw = await request.text();
  if (raw.length > 750000) throw new Error("Request is too large.");
  return JSON.parse(raw);
}
function cookie(request: Request) {
  return request.headers.get("cookie")?.split(";").map(part => part.trim()).find(part => part.startsWith("dhaba_session="))?.split("=")[1] || "";
}
async function authorized(request: Request, db: any) {
  const token = cookie(request);
  if (!token) return false;
  const hash = await sha256(token);
  const session = await db.prepare("SELECT expires_at FROM sessions WHERE token_hash = ?").bind(hash).first() as { expires_at: number } | null;
  return !!session && session.expires_at > Date.now();
}
const sessionCookie = (token: string) => `dhaba_session=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${7 * 86400}`;
async function allowed(db: any, request: Request, action: string, windowMs: number, limit: number) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const key = await sha256(action + ":" + ip);
  const now = Date.now();
  await db.prepare(`INSERT INTO rate_limits(key,window_start,count) VALUES (?,?,1)
    ON CONFLICT(key) DO UPDATE SET
    count=CASE WHEN window_start < ? THEN 1 ELSE count+1 END,
    window_start=CASE WHEN window_start < ? THEN ? ELSE window_start END`)
    .bind(key, now, now - windowMs, now - windowMs, now).run();
  const row = await db.prepare("SELECT count FROM rate_limits WHERE key=?").bind(key).first() as { count: number };
  return row.count <= limit;
}

async function notifyOwners(db: any, env: Env, token: string, table: string | undefined) {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) return;
  const rows = await db.prepare("SELECT endpoint,subscription FROM push_subscriptions ORDER BY created_at DESC LIMIT 20").all() as { results: { endpoint: string; subscription: string }[] };
  await Promise.allSettled(rows.results.map(async row => {
    const subscription = JSON.parse(row.subscription) as PushSubscription;
    const payload = await buildPushPayload({ data: { token, table: table || "", url: "/admin/?tab=orders" }, options: { ttl: 3600, urgency: "high" } }, subscription, {
      subject: env.VAPID_SUBJECT, publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY,
    });
    const result = await fetch(subscription.endpoint, payload);
    if (result.status === 404 || result.status === 410) await db.prepare("DELETE FROM push_subscriptions WHERE endpoint=?").bind(row.endpoint).run();
    else if (!result.ok) console.error("Push delivery failed", result.status);
  }));
}

export async function handleApi(request: Request, env: Env, waitUntil?: (promise: Promise<unknown>) => void): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  const db = env.DB;
  if (!db) return error("Database binding unavailable.", 503);
  if (method !== "GET" && request.headers.get("origin") && request.headers.get("origin") !== url.origin)
    return error("Origin not allowed.", 403);
  try {
    if (method === "GET" && path === "/api/health") return json({ ok: true, storage: "d1" });
    if (method === "GET" && path === "/api/menu") {
      const [items, settings] = await Promise.all([
        state<MenuItem[]>(db, "menu", seedMenu), state<Settings>(db, "settings", settingsFor(url.origin)),
      ]);
      return json({ items, settings: { ...settings, parcel: false }, mode: "database" });
    }
    if (method === "GET" && path === "/api/price-list") {
      const [items, settings] = await Promise.all([
        state<MenuItem[]>(db, "menu", seedMenu), state<Settings>(db, "settings", settingsFor(url.origin)),
      ]);
      return json(publicPriceList(items, settings));
    }
    if (method === "POST" && path === "/api/orders") {
      if (!(await allowed(db, request, "order", 60000, 10))) return error("Too many orders. Please wait a minute.", 429);
      const input = orderSchema.parse(await body(request));
      const key = z.string().uuid().parse(request.headers.get("idempotency-key"));
      const hash = JSON.stringify(input);
      const previous = await db.prepare("SELECT sequence,data,status,request_hash FROM orders WHERE idempotency=?").bind(key).first() as OrderRow | null;
      if (previous) return previous.request_hash === hash ? json(publicOrder(orderFromRow(previous)), 201) : error("This request key was already used. Refresh and try again.");
      const [menu, settings] = await Promise.all([
        state<MenuItem[]>(db, "menu", seedMenu), state<Settings>(db, "settings", settingsFor(url.origin)),
      ]);
      if (!settings.ordering) return error("Ordering is currently closed. Please ask at the counter.");
      if (!settings.dineIn) return error("This dining option is currently unavailable.");
      if (settings.tableRequired && !input.table) return error("Please select a table.");
      const lines = priceOrder(menu, input.lines);
      const total = totalOf(lines);
      if (total !== input.expectedTotal) return error("Prices have changed. Refresh the menu and review the new total.");
      const order: StoredOrder = {
        id: crypto.randomUUID(), tracking: randomHex(24), name: input.name, mobile: input.mobile,
        dining: input.dining, table: input.table, note: input.note, lines, total, createdAt: new Date().toISOString(),
      };
      try {
        const result = await db.prepare("INSERT INTO orders(id,tracking,idempotency,request_hash,data,status,created_at) VALUES (?,?,?,?,?,'pending',?)")
          .bind(order.id, order.tracking, key, hash, JSON.stringify(order), order.createdAt).run();
        const token = "#" + String(result.meta.last_row_id).padStart(4, "0");
        const push = notifyOwners(db, env, token, order.table).catch(e => console.error("Push delivery failed", e));
        if (waitUntil) waitUntil(push); else await push;
        return json(publicOrder({ ...order, token, status: "pending" }), 201);
      } catch (e) {
        const existing = await db.prepare("SELECT sequence,data,status,request_hash FROM orders WHERE idempotency=?").bind(key).first() as OrderRow | null;
        if (existing && existing.request_hash === hash) return json(publicOrder(orderFromRow(existing)), 201);
        throw e;
      }
    }
    const tracking = path.match(/^\/api\/orders\/([a-f0-9]{48})$/);
    if (method === "GET" && tracking) {
      const row = await db.prepare("SELECT sequence,data,status,request_hash FROM orders WHERE tracking=?").bind(tracking[1]).first() as OrderRow | null;
      return row ? json(publicOrder(orderFromRow(row))) : error("Order not found.", 404);
    }
    if (method === "GET" && path === "/api/owner/session") {
      const owner = await state<Owner | null>(db, "owner", null);
      return json({ setup: !owner, authenticated: await authorized(request, db), local: false });
    }
    if (method === "POST" && path === "/api/owner/login") {
      if (!(await allowed(db, request, "login", 15 * 60000, 10))) return error("Too many sign-in attempts. Please try later.", 429);
      const input = z.object({ username: z.string().trim().min(3).max(60), password: z.string().min(8).max(128), setupKey: z.string().optional() }).parse(await body(request));
      let owner = await state<Owner | null>(db, "owner", null);
      if (!owner) {
        if (!env.SETUP_KEY || !equal(input.setupKey || "", env.SETUP_KEY)) return error("Valid setup key required.");
        owner = { username: input.username, salt: randomHex(16), hash: "" };
        owner.hash = await passwordHash(input.password, owner.salt);
        const result = await db.prepare("INSERT INTO app_state(key,value) VALUES ('owner',?) ON CONFLICT(key) DO NOTHING").bind(JSON.stringify(owner)).run();
        if (!result.meta.changes) return error("Owner account was created. Please sign in.");
      } else if (input.username !== owner.username || !equal(await passwordHash(input.password, owner.salt), owner.hash)) {
        return error("Incorrect username or password.");
      }
      const token = randomHex(32);
      await db.prepare("INSERT INTO sessions(token_hash,expires_at) VALUES (?,?)").bind(await sha256(token), Date.now() + days).run();
      return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(token) });
    }
    if (path.startsWith("/api/owner/") && !(await authorized(request, db))) return error("Please sign in to the counter.", 401);
    if (method === "GET" && path === "/api/owner/push-key") return json({ publicKey: env.VAPID_PUBLIC_KEY || "" });
    if (method === "POST" && path === "/api/owner/push-subscriptions") {
      if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return error("Push notifications are not configured.", 503);
      const subscription = z.object({ endpoint: z.url().refine(v => v.startsWith("https://")), expirationTime: z.number().nullable().optional(), keys: z.object({ p256dh: z.string().min(40), auth: z.string().min(15) }) }).parse(await body(request));
      await db.prepare("INSERT INTO push_subscriptions(endpoint,subscription,created_at) VALUES (?,?,?) ON CONFLICT(endpoint) DO UPDATE SET subscription=excluded.subscription,created_at=excluded.created_at")
        .bind(subscription.endpoint, JSON.stringify(subscription), new Date().toISOString()).run();
      return json({ ok: true });
    }
    if (method === "DELETE" && path === "/api/owner/push-subscriptions") {
      const endpoint = z.object({ endpoint: z.url() }).parse(await body(request)).endpoint;
      await db.prepare("DELETE FROM push_subscriptions WHERE endpoint=?").bind(endpoint).run();
      return json({ ok: true });
    }
    if (method === "POST" && path === "/api/owner/logout") {
      await db.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await sha256(cookie(request))).run();
      return json({ ok: true }, 200, { "Set-Cookie": "dhaba_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0" });
    }
    if (method === "GET" && path === "/api/owner/orders") {
      const settings = await state<Settings>(db, "settings", settingsFor(url.origin));
      const cutoff = new Date(Date.now() - settings.retentionDays * 86400000).toISOString();
      await db.prepare("UPDATE orders SET data=json_remove(json_set(data,'$.name','Guest','$.note',''),'$.mobile'), request_hash='' WHERE created_at < ? AND json_extract(data,'$.mobile') IS NOT NULL")
        .bind(cutoff).run();
      const rows = await db.prepare("SELECT sequence,data,status,request_hash FROM orders ORDER BY sequence DESC LIMIT 1000").all() as { results: OrderRow[] };
      return json(rows.results.map(orderFromRow));
    }
    const orderId = path.match(/^\/api\/owner\/orders\/([a-f0-9-]+)$/);
    if (method === "PATCH" && orderId) {
      const status = z.enum(["preparing", "completed", "rejected"]).parse((await body(request)).status);
      const current = await db.prepare("SELECT status FROM orders WHERE id=?").bind(orderId[1]).first() as { status: string } | null;
      if (!current) return error("Order not found.", 404);
      if (!((current.status === "pending" && ["preparing", "rejected"].includes(status)) || (current.status === "preparing" && ["completed", "rejected"].includes(status))))
        return error("Order has already been updated. Refresh the queue.");
      const result = await db.prepare("UPDATE orders SET status=? WHERE id=? AND status=?").bind(status, orderId[1], current.status).run();
      return result.meta.changes ? json({ ok: true }) : error("Order has already been updated. Refresh the queue.");
    }
    const itemId = path.match(/^\/api\/owner\/menu\/([^/]+)$/);
    if (method === "PUT" && itemId) {
      const item = itemSchema.parse(await body(request));
      if (item.id !== decodeURIComponent(itemId[1])) return error("Item ID mismatch.");
      const menu = await state<MenuItem[]>(db, "menu", seedMenu);
      const index = menu.findIndex(i => i.id === item.id);
      if (index < 0) menu.push(item); else menu[index] = item;
      await setState(db, "menu", menu);
      return json(item);
    }
    if (method === "DELETE" && itemId) {
      const menu = await state<MenuItem[]>(db, "menu", seedMenu);
      await setState(db, "menu", menu.filter(i => i.id !== decodeURIComponent(itemId[1])));
      return json({ ok: true });
    }
    if (method === "PATCH" && path === "/api/owner/settings") {
      const settings = z.object({ ordering: z.boolean(), dineIn: z.boolean(), parcel: z.boolean(), tableRequired: z.boolean(), publicUrl: z.url(), retentionDays: z.number().int().min(1).max(365), digitalMenu:z.object({orderingLink:z.boolean(),showPhotos:z.boolean(),showUnavailable:z.boolean(),welcome:z.boolean(),welcomeMessage:z.string().max(180),displayName:z.string().trim().min(1).max(70),tagline:z.string().trim().max(70)}).optional() }).parse(await body(request));
      await setState(db, "settings", { ...settings, parcel: false });
      return json(settings);
    }
    if (method === "POST" && path === "/api/owner/password") {
      const input = z.object({ current: z.string(), next: z.string().min(8).max(128) }).parse(await body(request));
      const owner = await state<Owner | null>(db, "owner", null);
      if (!owner || !equal(await passwordHash(input.current, owner.salt), owner.hash)) return error("Current password is incorrect.");
      owner.salt = randomHex(16);
      owner.hash = await passwordHash(input.next, owner.salt);
      await setState(db, "owner", owner);
      await db.prepare("DELETE FROM sessions").run();
      return json({ ok: true }, 200, { "Set-Cookie": "dhaba_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0" });
    }
    return error("Not found.", 404);
  } catch (e) {
    return error(e instanceof z.ZodError ? e.issues[0].message : e instanceof Error ? e.message : "Request could not be completed.");
  }
}
