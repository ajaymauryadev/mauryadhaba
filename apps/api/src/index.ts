import "dotenv/config";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { createServer } from "node:http";
import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  randomUUID,
} from "node:crypto";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { z } from "zod";
import {
  seedMenu,
  publicPriceList,
  type MenuItem,
  type Order,
  type Settings,
} from "../../../packages/shared/menu";
import { orderSchema, priceOrder, totalOf } from "./domain";

const production = process.env.NODE_ENV === "production";
const dataFile = process.env.DATA_FILE || "data/local.json";
if (
  production &&
  (!process.env.MONGODB_URI ||
    !process.env.SETUP_KEY ||
    !process.env.PUBLIC_URL?.startsWith("https://"))
)
  throw new Error(
    "Production requires MONGODB_URI, SETUP_KEY and HTTPS PUBLIC_URL.",
  );
type Owner = { username: string; salt: string; hash: string };
type State = {
  menu: MenuItem[];
  orders: (Order & { idempotency: string; requestHash?: string })[];
  owner: Owner | null;
  settings: Settings;
};
let state: State = {
  menu: structuredClone(seedMenu),
  orders: [],
  owner: null,
  settings: {
    ordering: true,
    dineIn: true,
    parcel: false,
    tableRequired: false,
    publicUrl: process.env.PUBLIC_URL || "http://localhost:5173",
    retentionDays: 30,
  },
};
const dbModels: Record<
  string,
  mongoose.Model<any, any, any, any, any, any, any>
> = {};
if (process.env.MONGODB_URI) {
  await mongoose.connect(process.env.MONGODB_URI);
  for (const name of ["MenuItem", "Order", "Owner", "RestaurantSettings"]) {
    const schema = new mongoose.Schema(
      { id: { type: String, unique: true } },
      { strict: false },
    );
    if (name === "Order") {
      schema.index({ tracking: 1 }, { unique: true });
      schema.index({ idempotency: 1 }, { unique: true });
      schema.index({ status: 1, createdAt: 1 });
    }
    dbModels[name] = mongoose.model<any>(name, schema);
  }
  const [menu, orders, owner, settings] = await Promise.all([
    dbModels.MenuItem.find({ id: { $type: "string" } }).lean(),
    dbModels.Order.find({
      id: { $type: "string" },
      tracking: { $type: "string" },
    }).lean(),
    dbModels.Owner.findOne({ id: "owner" }).lean(),
    dbModels.RestaurantSettings.findOne({ id: "settings" }).lean(),
  ]);
  if (menu.length) state.menu = menu as unknown as MenuItem[];
  state.orders = orders as unknown as State["orders"];
  if (owner) state.owner = owner as unknown as Owner;
  if (settings) state.settings = settings as unknown as Settings;
} else {
  try {
    state = JSON.parse(await readFile(dataFile, "utf8"));
  } catch {}
  console.log(
    "Local demonstration mode: persistent file store. Configure MongoDB for production.",
  );
}
async function persist() {
  if (process.env.MONGODB_URI) {
    await dbModels.MenuItem.bulkWrite(
      state.menu.map((i) => ({
        replaceOne: { filter: { id: i.id }, replacement: i, upsert: true },
      })),
    );
    await dbModels.MenuItem.deleteMany({
      id: { $type: "string", $nin: state.menu.map((i) => i.id) },
    });
    if (state.orders.length)
      await dbModels.Order.bulkWrite(
        state.orders.map((i) => ({
          replaceOne: { filter: { id: i.id }, replacement: i, upsert: true },
        })),
      );
    if (state.owner)
      await dbModels.Owner.replaceOne(
        { id: "owner" },
        { ...state.owner, id: "owner" },
        { upsert: true },
      );
    await dbModels.RestaurantSettings.replaceOne(
      { id: "settings" },
      { ...state.settings, id: "settings" },
      { upsert: true },
    );
  } else {
    await mkdir((await import("node:path")).dirname(dataFile), {
      recursive: true,
    });
    await writeFile(dataFile + ".tmp", JSON.stringify(state, null, 2));
    await rename(dataFile + ".tmp", dataFile);
  }
}
let writes = Promise.resolve();
function atomic<T>(fn: () => Promise<T>): Promise<T> {
  const next = writes.then(async () => {
    const snapshot = structuredClone(state);
    try {
      return await fn();
    } catch (e) {
      state = snapshot;
      throw e;
    }
  });
  writes = next.then(
    () => {},
    () => {},
  );
  return next;
}
const app = express(),
  server = createServer(app),
  io = new Server(server, {
    cors: {
      origin: [
        process.env.PUBLIC_URL || "http://localhost:5173",
        process.env.OWNER_ORIGIN || "http://localhost:5174",
      ],
      credentials: true,
    },
  });
app.disable("x-powered-by");
app.use(helmet());
app.use(express.json({ limit: "750kb" }));
app.use(
  "/api",
  rateLimit({
    windowMs: 60000,
    limit: 120,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  }),
);
app.use("/api", (req, res, next) => {
  if (req.method !== "GET" && req.headers.origin) {
    const origin = req.headers.origin;
    const allowed = [
      process.env.PUBLIC_URL || "http://localhost:5173",
      process.env.OWNER_ORIGIN || "http://localhost:5174",
      "http://127.0.0.1:5173",
      "http://127.0.0.1:5174",
    ];
    if (!allowed.includes(origin))
      return res.status(403).json({ error: "Origin not allowed" });
  }
  next();
});
const sessions = new Map<string, number>();
function sessionToken(cookie = "") {
  return (
    cookie
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("dhaba_session="))
      ?.split("=")[1] || ""
  );
}
const validSession = (token: string) => (sessions.get(token) || 0) > Date.now();
function auth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  if (!validSession(sessionToken(req.headers.cookie)))
    return res.status(401).json({ error: "Please sign in to the counter." });
  next();
}
const publicOrder = (order: Order) => ({
  id: order.id,
  token: order.token,
  tracking: order.tracking,
  name: order.name,
  dining: order.dining,
  table: order.table,
  note: order.note,
  lines: order.lines,
  total: order.total,
  status: order.status,
  createdAt: order.createdAt,
});
const fail = (res: express.Response, e: unknown) =>
  res.status(400).json({
    error:
      e instanceof z.ZodError
        ? e.issues[0].message
        : e instanceof Error
          ? e.message
          : "Request could not be completed.",
  });
app.get("/api/menu", (_req, res) =>
  res.set("Cache-Control", "no-store").json({
    items: state.menu,
    settings: { ...state.settings, parcel: false },
    mode: process.env.MONGODB_URI ? "database" : "local-demo",
  }),
);
app.get("/api/price-list", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(publicPriceList(state.menu, state.settings));
});
app.get("/api/health", (_req, res) =>
  res.json({
    ok: true,
    storage: process.env.MONGODB_URI ? "mongodb" : "local-demo",
  }),
);
app.post(
  "/api/orders",
  rateLimit({ windowMs: 60000, limit: 10 }),
  async (req, res) => {
    try {
      const input = orderSchema.parse(req.body);
      const key = z.string().uuid().parse(req.headers["idempotency-key"]);
      const result = await atomic(async () => {
        const existing = state.orders.find((o) => o.idempotency === key);
        if (existing) {
          if (existing.requestHash !== JSON.stringify(input))
            throw new Error(
              "This request key was already used. Refresh and try again.",
            );
          return existing;
        }
        if (!state.settings.ordering)
          throw new Error(
            "Ordering is currently closed. Please ask at the counter.",
          );
        if (!state.settings.dineIn)
          throw new Error("This dining option is currently unavailable.");
        if (
          state.settings.tableRequired &&
          input.dining === "dine-in" &&
          !input.table
        )
          throw new Error("Please select a table.");
        const lines = priceOrder(state.menu, input.lines);
        const total = totalOf(lines);
        if (total !== input.expectedTotal)
          throw new Error(
            "Prices have changed. Refresh the menu and review the new total.",
          );
        const order = {
          id: randomUUID(),
          tracking: randomBytes(24).toString("hex"),
          token: "#" + String(state.orders.length + 1).padStart(4, "0"),
          name: input.name,
          mobile: input.mobile,
          dining: input.dining,
          table: input.table,
          note: input.note,
          lines,
          total,
          status: "pending" as const,
          createdAt: new Date().toISOString(),
          idempotency: key,
          requestHash: JSON.stringify(input),
        };
        state.orders.push(order);
        await persist();
        io.to("owner").emit("order:new", order);
        return order;
      });
      res.status(201).json(publicOrder(result));
    } catch (e) {
      fail(res, e);
    }
  },
);
app.get("/api/orders/:tracking", (req, res) => {
  const order = state.orders.find((o) => o.tracking === req.params.tracking);
  if (!order) return res.status(404).json({ error: "Order not found" });
  res.setHeader("Cache-Control", "no-store");
  res.json(publicOrder(order));
});
app.get("/api/owner/session", (req, res) =>
  res.json({
    setup: !state.owner,
    authenticated: validSession(sessionToken(req.headers.cookie)),
    local: !production,
  }),
);
const loginLimiter = rateLimit({ windowMs: 15 * 60000, limit: 10 });
app.post("/api/owner/login", loginLimiter, async (req, res) => {
  try {
    const body = z
      .object({
        username: z.string().trim().min(3).max(60),
        password: z.string().min(8).max(128),
        setupKey: z.string().optional(),
      })
      .parse(req.body);
    await atomic(async () => {
      if (!state.owner) {
        if (production && body.setupKey !== process.env.SETUP_KEY)
          throw new Error("Valid setup key required.");
        const salt = randomBytes(16).toString("hex");
        state.owner = {
          username: body.username,
          salt,
          hash: scryptSync(body.password, salt, 64).toString("hex"),
        };
        await persist();
      } else {
        const hash = scryptSync(body.password, state.owner.salt, 64);
        if (
          body.username !== state.owner.username ||
          !timingSafeEqual(hash, Buffer.from(state.owner.hash, "hex"))
        )
          throw new Error("Incorrect username or password.");
      }
    });
    const token = randomBytes(32).toString("hex");
    sessions.set(token, Date.now() + 7 * 86400000);
    res.cookie("dhaba_session", token, {
      httpOnly: true,
      sameSite: "strict",
      secure: production,
      maxAge: 7 * 86400000,
      path: "/",
    });
    res.json({ ok: true });
  } catch (e) {
    fail(res, e);
  }
});
app.post("/api/owner/logout", auth, (req, res) => {
  const token = sessionToken(req.headers.cookie);
  sessions.delete(token);
  for (const socket of io.sockets.sockets.values())
    if (socket.data.session === token) socket.disconnect(true);
  res.clearCookie("dhaba_session", { path: "/" });
  res.json({ ok: true });
});
app.get("/api/owner/orders", auth, (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json(state.orders.map(({ idempotency, requestHash, ...o }) => o));
});
app.patch("/api/owner/orders/:id", auth, async (req, res) => {
  try {
    const status = z
      .enum(["preparing", "completed", "rejected"])
      .parse(req.body.status);
    const order = await atomic(async () => {
      const order = state.orders.find((o) => o.id === req.params.id);
      if (!order) throw new Error("Order not found");
      if (!(
        (order.status === "pending" &&
          ["preparing", "rejected"].includes(status)) ||
        (order.status === "preparing" &&
          ["completed", "rejected"].includes(status))
      ))
        throw new Error("Order has already been updated. Refresh the queue.");
      order.status = status;
      await persist();
      return order;
    });
    io.to("track:" + order.tracking).emit("order:status", publicOrder(order));
    io.to("owner").emit("orders:changed");
    res.json({ ok: true });
  } catch (e) {
    fail(res, e);
  }
});
const itemSchema = z
  .object({
    id: z.string().min(1).max(80),
    name: z.string().trim().min(1).max(70),
    hindi: z.string().trim().min(1).max(70),
    category: z.enum(["Dal & Sabji", "Rice", "Roti", "Drinks"]),
    description: z.string().max(200),
    image: z
      .string()
      .max(600000)
      .refine(
        (v) =>
          /^\/images\/[\w.-]+$/.test(v) ||
          /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(v),
        "Use a valid image upload.",
      ),
    available: z.boolean(),
    variants: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(40),
          price: z.number().int().min(1).max(1000000),
        }),
      )
      .max(12),
    badge: z.string().max(40).optional(),
  })
  .refine(
    (i) => !i.available || i.variants.length > 0,
    "Add a price before making this item available.",
  )
  .refine(
    (i) => new Set(i.variants.map((v) => v.name)).size === i.variants.length,
    "Portion names must be unique.",
  );
app.put("/api/owner/menu/:id", auth, async (req, res) => {
  try {
    const item = itemSchema.parse(req.body);
    if (item.id !== req.params.id) throw new Error("Item ID mismatch");
    await atomic(async () => {
      const index = state.menu.findIndex((i) => i.id === item.id);
      if (index >= 0) state.menu[index] = item;
      else state.menu.push(item);
      await persist();
    });
    io.emit("menu:changed");
    res.json(item);
  } catch (e) {
    fail(res, e);
  }
});
app.delete("/api/owner/menu/:id", auth, async (req, res) => {
  await atomic(async () => {
    state.menu = state.menu.filter((i) => i.id !== req.params.id);
    await persist();
  });
  io.emit("menu:changed");
  res.json({ ok: true });
});
app.patch("/api/owner/settings", auth, async (req, res) => {
  try {
    const settings = z
      .object({
        ordering: z.boolean(),
        dineIn: z.boolean(),
        parcel: z.boolean(),
        tableRequired: z.boolean(),
        publicUrl: z.url(),
        retentionDays: z.number().int().min(1).max(365),
        digitalMenu: z.object({orderingLink:z.boolean(),showPhotos:z.boolean(),showUnavailable:z.boolean(),welcome:z.boolean(),welcomeMessage:z.string().max(180),displayName:z.string().trim().min(1).max(70),tagline:z.string().trim().max(70)}).optional(),
      })
      .parse(req.body);
    await atomic(async () => {
      state.settings = { ...settings, parcel: false };
      await persist();
    });
    io.emit("menu:changed");
    res.json(settings);
  } catch (e) {
    fail(res, e);
  }
});
app.post("/api/owner/password", auth, async (req, res) => {
  try {
    const input = z
      .object({ current: z.string(), next: z.string().min(8).max(128) })
      .parse(req.body);
    await atomic(async () => {
      if (
        !state.owner ||
        !timingSafeEqual(
          scryptSync(input.current, state.owner.salt, 64),
          Buffer.from(state.owner.hash, "hex"),
        )
      )
        throw new Error("Current password is incorrect.");
      state.owner.salt = randomBytes(16).toString("hex");
      state.owner.hash = scryptSync(input.next, state.owner.salt, 64).toString(
        "hex",
      );
      await persist();
    });
    sessions.clear();
    res.clearCookie("dhaba_session", { path: "/" });
    res.json({ ok: true });
  } catch (e) {
    fail(res, e);
  }
});
io.use((socket, next) => {
  if (socket.handshake.auth.owner) {
    const token = sessionToken(socket.handshake.headers.cookie);
    if (!validSession(token)) return next(new Error("Unauthorized"));
    socket.data.session = token;
    socket.join("owner");
  } else if (
    typeof socket.handshake.auth.tracking === "string" &&
    state.orders.some((o) => o.tracking === socket.handshake.auth.tracking)
  )
    socket.join("track:" + socket.handshake.auth.tracking);
  next();
});
setInterval(() => {
  for (const [token, expiry] of sessions)
    if (expiry < Date.now()) sessions.delete(token);
  void atomic(async () => {
    let changed = false;
    for (const order of state.orders)
      if (
        Date.parse(order.createdAt) <
          Date.now() - state.settings.retentionDays * 86400000 &&
        order.mobile
      ) {
        delete order.mobile;
        order.name = "Guest";
        order.note = "";
        order.requestHash = "";
        changed = true;
      }
    if (changed) await persist();
  }).catch(console.error);
}, 3600000).unref();
server.listen(Number(process.env.PORT) || 3001, "127.0.0.1", () =>
  console.log(
    "Maurya Dhaba API: http://127.0.0.1:" + (process.env.PORT || 3001),
  ),
);
