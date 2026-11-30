import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { io } from "socket.io-client";
import { randomUUID } from "node:crypto";
import {createServer,type AddressInfo} from 'node:net';
test(
  "API saves orders once, enforces prices/auth, and emits persisted updates",
  { timeout: 20000 },
  async () => {
    const dir = await mkdtemp(join(tmpdir(), "dhaba-api-test-")),
      file = join(dir, "state.json");
    const reservation=createServer();
    await new Promise<void>(resolve=>reservation.listen(0,'127.0.0.1',resolve));
    const port=(reservation.address() as AddressInfo).port;
    await new Promise<void>((resolve,reject)=>reservation.close(error=>error?reject(error):resolve()));
    const child = spawn(
      process.execPath,
      ["--import", "tsx", "apps/api/src/index.ts"],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          DATA_FILE: file,
          MONGODB_URI: "",
          NODE_ENV: "test",
        },
        stdio: "pipe",
      },
    );
    let logs = "";
    child.stdout?.on("data", (d) => (logs += d));
    child.stderr?.on("data", (d) => (logs += d));
    const base = 'http://127.0.0.1:'+port;
    let cookie = "";
    const call = (path: string, method = "GET", body?: unknown, key?: string) =>
      fetch(base + "/api" + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(cookie ? { cookie } : {}),
          ...(key ? { "Idempotency-Key": key } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    let ownerSocket: ReturnType<typeof io> | undefined,
      trackingSocket: ReturnType<typeof io> | undefined;
    try {
      let ready = false;
      for (let i = 0; i < 80; i++) {
        try {
          if ((await call("/health")).ok) {
            ready = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.ok(ready, logs);
      assert.equal((await call("/owner/orders")).status, 401);
      const login = await call("/owner/login", "POST", {
        username: "test-owner",
        password: randomUUID(),
      });
      assert.equal(login.status, 200);
      cookie = login.headers.get("set-cookie")!.split(";")[0];
      ownerSocket = io(base, {
        auth: { owner: true },
        extraHeaders: { cookie },
      });
      await new Promise<void>((res, rej) => {
        ownerSocket!.on("connect", res);
        ownerSocket!.on("connect_error", rej);
      });
      const key = randomUUID(),
        body = {
          name: "Test Guest",
          mobile: "9000000000",
          dining: "dine-in",
          table: "Test",
          note: "Integration test",
          expectedTotal: 6200,
          lines: [
            { itemId: "dal-fry", variant: "Half", quantity: 1 },
            { itemId: "tawa-roti", variant: "Per piece", quantity: 2 },
          ],
        };
      const event = new Promise<any>((res) =>
        ownerSocket!.once("order:new", res),
      );
      const r = await call("/orders", "POST", body, key);
      assert.equal(r.status, 201);
      const order = await r.json();
      assert.equal(order.total, 6200);
      assert.equal(order.mobile, undefined);
      assert.equal((await event).id, order.id);
      const saved = JSON.parse(await readFile(file, "utf8"));
      assert.equal(saved.orders.length, 1);
      const retry = await (await call("/orders", "POST", body, key)).json();
      assert.equal(retry.id, order.id);
      const mismatch = await call(
        "/orders",
        "POST",
        { ...body, name: "Someone else" },
        key,
      );
      assert.equal(mismatch.status, 400);
      const stale = await call(
        "/orders",
        "POST",
        { ...body, expectedTotal: 1 },
        randomUUID(),
      );
      assert.equal(stale.status, 400);
      const unavailable = await call(
        "/orders",
        "POST",
        {
          ...body,
          lines: [{ itemId: "water", variant: "Bottle", quantity: 1 }],
        },
        randomUUID(),
      );
      assert.equal(unavailable.status, 400);
      trackingSocket = io(base, { auth: { tracking: order.tracking } });
      await new Promise<void>((res) => trackingSocket!.on("connect", res));
      const update = new Promise<any>((res) =>
        trackingSocket!.once("order:status", res),
      );
      assert.equal(
        (
          await call("/owner/orders/" + order.id, "PATCH", {
            status: "preparing",
          })
        ).status,
        200,
      );
      assert.equal((await update).status, "preparing");
      assert.equal(
        (
          await call("/owner/orders/" + order.id, "PATCH", {
            status: "preparing",
          })
        ).status,
        400,
      );
      const tracked = await (await call("/orders/" + order.tracking)).json();
      assert.equal(tracked.status, "preparing");
      assert.equal(tracked.mobile, undefined);
      assert.equal((await call("/orders/" + order.token)).status, 404);
      const disconnected = new Promise<void>((res) =>
        ownerSocket!.on("disconnect", () => res()),
      );
      assert.equal((await call("/owner/logout", "POST")).status, 200);
      await disconnected;
      assert.equal((await call("/owner/orders")).status, 401);
    } finally {
      ownerSocket?.disconnect();
      trackingSocket?.disconnect();
      child.kill();
      await new Promise((r) => child.once("exit", r));
      const safe = resolve(dir);
      assert.ok(
        safe.startsWith(resolve(tmpdir()) + join("/")) ||
          safe.startsWith(resolve(tmpdir()) + "\\"),
      );
      assert.ok(safe.includes("dhaba-api-test-"));
      await rm(safe, { recursive: true, force: true });
    }
  },
);
