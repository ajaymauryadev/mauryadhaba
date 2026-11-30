// Isolated UI review fixture; never changes the real local restaurant data.
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomUUID, randomBytes, scryptSync } from "node:crypto";
import { spawn } from "node:child_process";
import { seedMenu } from "../packages/shared/menu";
const dir = await mkdtemp(join(tmpdir(), "dhaba-ui-qa-"));
const password = randomUUID(),
  salt = randomBytes(16).toString("hex");
const state = {
  menu: seedMenu,
  orders: [],
  owner: {
    username: "ui-review",
    salt,
    hash: scryptSync(password, salt, 64).toString("hex"),
  },
  settings: {
    ordering: true,
    dineIn: true,
    parcel: true,
    tableRequired: false,
    publicUrl: "http://127.0.0.1:5183",
    retentionDays: 30,
  },
};
await writeFile(join(dir, "state.json"), JSON.stringify(state));
const api = spawn(
  process.execPath,
  ["--import", "tsx", "apps/api/src/index.ts"],
  {
    env: {
      ...process.env,
      DATA_FILE: join(dir, "state.json"),
      PORT: "3002",
      MONGODB_URI: "",
      NODE_ENV: "test",
      PUBLIC_URL: "http://127.0.0.1:5183",
      OWNER_ORIGIN: "http://127.0.0.1:5184",
    },
    stdio: "inherit",
  },
);
const children = [api];
for (const [app, port] of [
  ["customer", "5183"],
  ["owner", "5184"],
])
  children.push(
    spawn(
      process.execPath,
      [
        "node_modules/vite/bin/vite.js",
        "--config",
        `apps/${app}/vite.config.ts`,
        "--host",
        "127.0.0.1",
        "--port",
        port,
      ],
      {
        env: { ...process.env, API_TARGET: "http://127.0.0.1:3002" },
        stdio: "inherit",
      },
    ),
  );
console.log(
  JSON.stringify({
    testOnly: true,
    username: "ui-review",
    password,
    customer: "http://127.0.0.1:5183",
    owner: "http://127.0.0.1:5184",
  }),
);
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  for (const p of children) p.kill();
  await new Promise((r) => setTimeout(r, 400));
  const safe = resolve(dir);
  if (safe.startsWith(resolve(tmpdir())) && safe.includes("dhaba-ui-qa-"))
    await rm(safe, { recursive: true, force: true });
  process.exit();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
