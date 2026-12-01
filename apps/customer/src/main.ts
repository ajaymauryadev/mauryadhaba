import { mount } from "svelte";

async function start() {
  const path = location.pathname;
  const target = document.getElementById("app")!;
  if (path === "/display") {
    const [{ default: App }] = await Promise.all([import("./DigitalDisplay.svelte"), import("./digital-menu.css")]);
    mount(App, { target });
  } else if (path === "/order" || path.startsWith("/order/") || path === "/track" || path.startsWith("/track/")) {
    const [{ default: App }] = await Promise.all([import("./App.svelte"), import("../../../packages/design-system/styles.css"), import("./customer.css")]);
    mount(App, { target });
  } else {
    const [{ default: App }] = await Promise.all([import("./DigitalMenu.svelte"), import("./digital-menu.css")]);
    mount(App, { target });
  }
  requestAnimationFrame(() => document.getElementById("boot")?.remove());
}

start().catch(() => {
  const boot = document.getElementById("boot");
  if (boot) boot.innerHTML = '<div class="boot-card">Menu could not load. <button onclick="location.reload()">Retry</button></div>';
});

if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
