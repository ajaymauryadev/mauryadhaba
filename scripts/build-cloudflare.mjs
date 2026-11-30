import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";

const env = { ...process.env, VITE_DEPLOY_CLOUDFLARE: "1", VITE_MENU_ONLY: "0" };
const command = process.platform === "win32" ? "cmd.exe" : "npm";
const args = process.platform === "win32" ? ["/d", "/s", "/c", "npm run build"] : ["run", "build"];
execFileSync(command, args, { stdio: "inherit", env });
await mkdir("dist/customer/admin", { recursive: true });
await cp("dist/owner", "dist/customer/admin", { recursive: true, force: true });
const index = await readFile("dist/customer/admin/index.html", "utf8");
await writeFile("dist/customer/admin/index.html", index.replace(/href="\.\/icon\.svg"/, 'href="/admin/icon.svg"').replace(/href="\.\/manifest\.webmanifest"/, 'href="/admin/manifest.webmanifest"'));
