<script lang="ts">
  import { onMount } from "svelte";
  import { modal } from "../../../packages/design-system/modal";
  import type { Socket } from "socket.io-client";
  import { defaultDigitalMenu } from "../../../packages/shared/menu";
  import Icon from "../../../packages/design-system/Icon.svelte";
  import Logo from "../../../packages/design-system/Logo.svelte";
  import {
    categories,
    categoryHindi,
    money,
    type MenuItem,
    type Order,
    type Settings,
  } from "../../../packages/shared/menu";
  const cloudflare = import.meta.env.VITE_DEPLOY_CLOUDFLARE === "1";
  let authenticated = $state(false),
    loading = $state(true),
    ready = $state(false),
    setup = $state(false),
    username = $state(""),
    password = $state(""),
    setupKey = $state(""),
    error = $state(""),
    busy = $state(false),
    tab = $state(new URLSearchParams(location.search).get("tab") === "orders" ? "orders" : "dashboard"),
    hindi = $state(localStorage.getItem("dhaba-owner-language") !== "en"),
    settingsSection = $state("general"),
    filter = $state("pending"),
    menu = $state<MenuItem[]>([]),
    orders = $state<Order[]>([]),
    settings = $state<Settings>({
      ordering: true,
      dineIn: true,
      parcel: false,
      tableRequired: false,
      publicUrl: cloudflare ? location.origin : "http://localhost:5173",
      retentionDays: 30,
      digitalMenu: {...defaultDigitalMenu},
    }),
    menuFilter = $state("All"),
    menuSearch = $state(""),
    search = $state(""),
    date = $state(""),
    toast = $state(""),
    editing = $state<MenuItem | null>(null),
    cancelOrder = $state<Order | null>(null),
    deleteItem = $state<MenuItem | null>(null),
    online = $state(navigator.onLine),
    qr = $state(""),
    detail = $state<Order | null>(null),
    currentPassword = $state(""),
    nextPassword = $state("");
  let alert = $state<Order | null>(null),
    countdown = $state(0),
    soundEnabled = $state(false),
    sound = $state(localStorage.getItem("counter-sound") || "Classic Bell"),
    volume = $state(Number(localStorage.getItem("counter-volume") || 0.5)),
    duration = $state(Number(localStorage.getItem("counter-duration") || 30)),
    vibration = $state(true),
    customAudio = $state(""),
    pushEnabled = $state(false),
    pushBusy = $state(false),
    pushMessage = $state(""),
    socket: Socket,
    ctx: AudioContext | undefined,
    timer: ReturnType<typeof setInterval> | undefined,
    ringTimer: ReturnType<typeof setInterval> | undefined,
    previewTimer: ReturnType<typeof setTimeout> | undefined,
    audio: HTMLAudioElement | undefined;
  const seen = new Set<string>();
  const statusLabel = (status: Order["status"]) =>
    hindi
      ? ({ pending: "नया", preparing: "बन रहा है", completed: "पूरा हुआ", rejected: "रद्द हुआ" })[status]
      : ({ pending: "Pending", preparing: "Preparing", completed: "Completed", rejected: "Rejected" })[status];
  const variantLabel = (variant: string) =>
    hindi ? ({ Quarter: "चौथाई", Half: "हाफ", Full: "फुल" } as Record<string, string>)[variant] || variant : variant;
  const counts = $derived({
    pending: orders.filter((o) => o.status === "pending").length,
    preparing: orders.filter((o) => o.status === "preparing").length,
    completed: orders.filter((o) => o.status === "completed").length,
  });
  const todaySales = $derived(orders.filter(o => o.status === "completed" && new Date(o.createdAt).toDateString() === new Date().toDateString()).reduce((sum,o)=>sum+o.total,0));
  const managedItems = $derived(menu.filter(i => (menuFilter === "All" || i.category === menuFilter) && (i.name + " " + i.hindi).toLowerCase().includes(menuSearch.trim().toLowerCase())));
  $effect(() => { localStorage.setItem("dhaba-owner-language", hindi ? "hi" : "en"); });
  const queue = $derived(
    orders
      .filter((o) => o.status === filter)
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
  );
  const history = $derived(
    orders
      .filter(
        (o) =>
          (o.token + " " + o.name)
            .toLowerCase()
            .includes(search.toLowerCase()) &&
          (!date || o.createdAt.slice(0, 10) === date),
      )
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
  );
  async function api(path: string, method = "GET", body?: unknown) {
    const r = await fetch("/api" + path, {
      method,
      headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await r.json();
    if (r.status === 401) {
      authenticated = false;
      ready = false;
      socket?.disconnect();
    }
    if (!r.ok) throw new Error(data.error || "Please try again.");
    return data;
  }
  const tell = (text: string) => {
    toast = text;
    setTimeout(() => (toast = ""), 3000);
  };
  async function load(notify = false, refreshSettings = true) {
    try {
      const [data, list] = await Promise.all([
        api("/menu"),
        api("/owner/orders"),
      ]);
      menu = data.items;
      if (refreshSettings && tab !== "settings") settings = {...data.settings,digitalMenu:{...defaultDigitalMenu,...data.settings.digitalMenu}};
      orders = list;
      ready = true;
      if (notify) {
        const fresh = (list as Order[]).filter(o => o.status === "pending" && !seen.has(o.id));
        for (const order of fresh) {
          seen.add(order.id);
          if (!alert) {
            alert = order;
            countdown = Math.min(30, Math.max(5, duration));
            if (soundEnabled) startRing();
            clearInterval(timer);
            timer = setInterval(() => {
              countdown--;
              if (countdown <= 0) { stopRing(); clearInterval(timer); }
            }, 1000);
          } else if (soundEnabled) {
            beep();
          }
        }
      }
    } catch (e) {
      error = String(e);
    }
  }
  async function login(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = "";
    try {
      await api("/owner/login", "POST", { username, password, setupKey });
      password = "";
      ready = false;
      loading = true;
      authenticated = true;
      await connect();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
      loading = false;
    }
  }
  async function connect() {
    await load();
    orders.forEach(o => seen.add(o.id));
    void refreshPushStatus();
    if (cloudflare) return;
    const { io } = await import("socket.io-client");
    socket?.disconnect();
    socket = io({ auth: { owner: true } });
    socket.on("connect", load);
    socket.on("orders:changed", load);
    socket.on("menu:changed", load);
    socket.on("order:new", (order: Order) => {
      if (seen.has(order.id)) return;
      seen.add(order.id);
      void load();
      if (!alert) {
        alert = order;
        countdown = Math.min(30, Math.max(5, duration));
        if (soundEnabled) startRing();
        clearInterval(timer);
        timer = setInterval(() => {
          countdown--;
          if (countdown <= 0) {
            stopRing();
            clearInterval(timer);
          }
        }, 1000);
      } else if (soundEnabled) {
        beep();
      }
    });
  }
  function beep() {
    if (!ctx || !soundEnabled) return;
    const oscillator = ctx.createOscillator(),
      gain = ctx.createGain();
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(
      sound === "Digital Beep" ? 880 : sound === "Restaurant Chime" ? 523 : 659,
      ctx.currentTime,
    );
    oscillator.frequency.exponentialRampToValueAtTime(
      440,
      ctx.currentTime + 0.45,
    );
    gain.gain.setValueAtTime(volume * 0.4, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
    oscillator.start();
    oscillator.stop(ctx.currentTime + 0.8);
  }
  async function enableSound() {
    ctx ??= new AudioContext();
    await ctx.resume();
    soundEnabled = true;
    beep();
    tell("आवाज़ चालू है · Sound enabled");
  }
  function startRing() {
    stopRing();
    if (sound === "Custom audio" && customAudio) {
      audio = new Audio(customAudio);
      audio.loop = true;
      audio.volume = volume;
      void audio
        .play()
        .catch(() => tell("Tap Enable Sound to allow playback."));
    } else {
      beep();
      ringTimer = setInterval(beep, 1800);
    }
    if (vibration) navigator.vibrate?.([150, 80, 150]);
  }
  function stopRing() {
    clearInterval(ringTimer);
    audio?.pause();
    audio = undefined;
    clearTimeout(previewTimer);
  }
  async function preview() {
    await enableSound();
    startRing();
    previewTimer = setTimeout(
      stopRing,
      Math.min(30, Math.max(5, duration)) * 1000,
    );
  }
  async function updateOrder(order: Order, status: string) {
    try {
      await api("/owner/orders/" + order.id, "PATCH", { status });
      if (alert?.id === order.id) {
        alert = null;
        countdown = 0;
        clearInterval(timer);
        stopRing();
      }
      cancelOrder = null;
      await load();
      tell(
        status === "preparing"
          ? "ऑर्डर स्वीकार किया गया"
          : status === "completed"
            ? "ऑर्डर पूरा हुआ"
            : "ऑर्डर रद्द किया गया",
      );
    } catch (e) {
      tell(String(e));
    }
  }
  async function toggleItem(item: MenuItem) {
    try {
      await api("/owner/menu/" + item.id, "PUT", {
        ...item,
        available: !item.available,
      });
      await load();
    } catch (e) {
      tell(String(e));
    }
  }
  function edit(item?: MenuItem) {
    error = "";
    editing = item
      ? structuredClone($state.snapshot(item))
      : {
          id: crypto.randomUUID(),
          name: "",
          hindi: "",
          category: "Dal & Sabji",
          description: "",
          image: "/images/dal.jpg",
          available: false,
          variants: [],
        };
  }
  async function saveItem(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = "";
    try {
      if (editing) {
        await api("/owner/menu/" + editing.id, "PUT", editing);
        editing = null;
        await load();
        tell("मेन्यू सहेजा गया");
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }
  async function uploadImage(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 5e6
    ) {
      error = "Choose JPG, PNG or WebP under 5 MB.";
      return;
    }
    const bitmap = await createImageBitmap(file),
      canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 320;
    const context = canvas.getContext("2d")!;
    const side = Math.min(bitmap.width, bitmap.height);
    context.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      320,
      320,
    );
    if (editing) editing.image = canvas.toDataURL("image/webp", 0.8);
    bitmap.close();
  }
  async function removeItem() {
    if (!deleteItem) return;
    try {
      await api("/owner/menu/" + deleteItem.id, "DELETE");
      deleteItem = null;
      await load();
      tell("आइटम हटाया गया");
    } catch (e) {
      tell(String(e));
    }
  }
  async function saveSettings(e: SubmitEvent) {
    e.preventDefault();
    try {
      await api("/owner/settings", "PATCH", settings);
      localStorage.setItem("counter-sound", sound);
      localStorage.setItem("counter-volume", String(volume));
      localStorage.setItem("counter-duration", String(duration));
      await generateQr();
      tell("सेटिंग्स सहेजी गईं");
    } catch (e) {
      tell(String(e));
    }
  }
  async function generateQr() {
    try {
      const QRCode = (await import("qrcode")).default;
      qr = await QRCode.toDataURL(new URL("/",settings.publicUrl).href, {
        width: 960,
        margin: 4,
        color: { dark: "#000000", light: "#ffffff" },
        errorCorrectionLevel: "M",
      });
    } catch {
      qr = "";
    }
  }
  function downloadQr(){
    if(!qr)return;
    const a=document.createElement("a");a.href=qr;a.download="Maurya-Bhojnalaya-Menu-QR.png";a.click();
  }
  async function downloadQrSvg(){
    const QRCode = (await import("qrcode")).default;
    const svg=await QRCode.toString(new URL("/",settings.publicUrl).href,{type:"svg",margin:4,color:{dark:"#000000",light:"#ffffff"},errorCorrectionLevel:"M"});
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml"}));a.download="Maurya-Bhojnalaya-Menu-QR.svg";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  function printStandee(){
    const page=window.open("","_blank");if(!page||!qr)return;
    page.document.write(`<!doctype html><html lang="hi"><meta charset="utf-8"><title>Maurya Bhojnalaya QR</title><style>@page{margin:12mm}body{font-family:Arial,sans-serif;text-align:center;color:#064e3b}h1{font-size:27px;margin:15px 0 0}h2{font-size:20px}img{width:9cm;height:9cm;max-width:100%;object-fit:contain}p{margin:10px}small{color:#222}</style><h1>Maurya Bhojnalaya</h1><p>घर जैसा स्वाद</p><h2>खाने की मूल्य सूची</h2><img src="${qr}" alt="QR code"><h2>स्कैन करें, मेन्यू देखें</h2><p>1. कैमरा खोलें। 2. QR कोड स्कैन करें। 3. लिंक पर दबाएँ।</p><p>स्कैन नहीं हो रहा? यह वेबसाइट खोलें:<br><b>mauryadhaba.pages.dev</b></p><small>सहायता के लिए काउंटर पर संपर्क करें।</small></html>`);
    page.document.close();page.onload=()=>page.print();
  }
  async function downloadPoster() {
    await generateQr();
    if (!qr) return;
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 1600;
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, 1200, 1600);
    c.strokeStyle = "#064e3b";
    c.lineWidth = 5;
    c.strokeRect(45, 45, 1110, 1510);
    c.fillStyle = "#064e3b";
    c.textAlign = "center";
    c.font = "bold 88px Georgia";
    c.fillText("Maurya Bhojnalaya", 600, 210);
    c.font = "44px sans-serif";
    c.fillText("घर जैसा स्वाद", 600, 290);
    c.font = "38px sans-serif";
    c.fillText("खाने की मूल्य सूची", 600, 400);
    const img = new Image();
    img.src = qr;
    await img.decode();
    c.drawImage(img, 250, 470, 700, 700);
    c.font = "34px sans-serif";
    c.fillText("स्कैन करें, मेन्यू देखें", 600, 1280);
    c.font = "26px sans-serif";
    c.fillText("mauryadhaba.pages.dev", 600, 1390);
    const a = document.createElement("a");
    a.download = "Maurya-Dhaba-QR-Poster.png";
    a.href = canvas.toDataURL("image/png");
    a.click();
  }
  async function changePassword(e: SubmitEvent) {
    e.preventDefault();
    try {
      await api("/owner/password", "POST", {
        current: currentPassword,
        next: nextPassword,
      });
      authenticated = false;
      ready = false;
      socket?.disconnect();
      currentPassword = "";
      nextPassword = "";
      tell("Password changed. Please sign in again.");
    } catch (e) {
      tell(String(e));
    }
  }
  async function logout() {
    await api("/owner/logout", "POST");
    authenticated = false;
    ready = false;
    socket?.disconnect();
    stopRing();
  }
  const pushSupported = "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
  async function refreshPushStatus() {
    if (!pushSupported || Notification.permission !== "granted") { pushEnabled = false; return; }
    try { pushEnabled = !!(await (await navigator.serviceWorker.ready).pushManager.getSubscription()); }
    catch { pushEnabled = false; }
  }
  function vapidBytes(value: string) {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
    return Uint8Array.from(atob(padded), char => char.charCodeAt(0));
  }
  async function enablePush() {
    pushMessage = "";
    if (!pushSupported) { pushMessage = "यह फ़ोन या ब्राउज़र Web Push नहीं चला सकता।"; return; }
    pushBusy = true;
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("फ़ोन की notification permission चालू करें।");
      const { publicKey } = await api("/owner/push-key");
      if (!publicKey) throw new Error("Server पर push notifications उपलब्ध नहीं हैं।");
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidBytes(publicKey) });
      await api("/owner/push-subscriptions", "POST", subscription.toJSON());
      pushEnabled = true;
      pushMessage = "चालू है। ऐप बंद और फ़ोन लॉक होने पर भी नए ऑर्डर की notification आएगी।";
    } catch (e) { pushMessage = e instanceof Error ? e.message : "Notification चालू नहीं हो पाई।"; }
    finally { pushBusy = false; }
  }
  async function disablePush() {
    pushBusy = true;
    try {
      const subscription = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (subscription) { await api("/owner/push-subscriptions", "DELETE", { endpoint: subscription.endpoint }); await subscription.unsubscribe(); }
      pushEnabled = false;
      pushMessage = "इस फ़ोन पर order notifications बंद हैं।";
    } catch (e) { pushMessage = e instanceof Error ? e.message : "Notification बंद नहीं हो पाई।"; }
    finally { pushBusy = false; }
  }
  onMount(() => {
    const suppressInstallPrompt = (event: Event) => event.preventDefault();
    window.addEventListener("beforeinstallprompt", suppressInstallPrompt);
    const openOrders = (event: MessageEvent) => { if (event.data?.type === "open-orders") tab = "orders"; };
    navigator.serviceWorker?.addEventListener("message", openOrders);
    api("/owner/session")
      .then(async (s) => {
        setup = s.setup;
        authenticated = s.authenticated;
        if (authenticated) await connect();
      })
      .catch(
        () =>
          (error = "Counter API unavailable. Start the development server."),
      )
      .finally(() => (loading = false));
    const update = () => {
      online = navigator.onLine;
      if (online && authenticated) load(false, tab !== "settings");
    };
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    const poll = setInterval(() => {
      if (authenticated && online) load(cloudflare, tab !== "settings");
    }, cloudflare ? 5000 : 20000);
    return () => {
      socket?.disconnect();
      clearInterval(timer);
      clearInterval(poll);
      stopRing();
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      window.removeEventListener("beforeinstallprompt", suppressInstallPrompt);
      navigator.serviceWorker?.removeEventListener("message", openOrders);
    };
  });
</script>

{#if loading || (authenticated && !ready)}<main class="owner-loading" role="status" aria-live="polite">
    <div class="owner-loading-spinner" aria-hidden="true"></div>
    <strong>{hindi ? "काउंटर खुल रहा है…" : "Opening counter…"}</strong>
    {#if error && !loading}<p>{hindi ? "डेटा नहीं आ पाया। इंटरनेट जाँचकर फिर कोशिश करें।" : "Could not load data. Check your connection and retry."}</p><button onclick={() => {error = ""; loading = true; void connect().finally(() => (loading = false));}}>{hindi ? "दोबारा कोशिश करें" : "Retry"}</button>{/if}
  </main>
{:else if !authenticated}<main class="login-screen">
    <div class="login-brand">
      <Logo />
      <p>COUNTER & KITCHEN · काउंटर पैनल</p>
    </div>
    <section class="login-card">
      <div class="eyebrow">WELCOME TO YOUR COUNTER</div>
      <h1>
        {setup ? "अपना काउंटर शुरू करें" : "फिर से स्वागत है"}
      </h1>
      <p>
        {setup
          ? "Create your owner account to start receiving orders."
          : "Sign in to manage your dhaba, one good meal at a time."}
      </p>
      <form class="owner-form" onsubmit={login}>
        <label>
          Username<input
            bind:value={username}
            required
            minlength="3"
            autocomplete="username"
            placeholder={cloudflare ? "Admin email" : "Your counter username"}
          />
        </label><label>
          Password<input
            type="password"
            bind:value={password}
            required
            minlength="8"
            autocomplete={setup ? "new-password" : "current-password"}
            placeholder="At least 8 characters"
          />
        </label>{#if setup}<label>
            Setup key <span class="optional">
              (required on hosted server)
            </span><input
              bind:value={setupKey}
              type="password"
              placeholder="From your server configuration"
            />
          </label>{/if}{#if error}<p class="error" role="alert">
            {error}
          </p>{/if}<button class="gold-button full" disabled={busy || loading}>
          {busy
            ? "Please wait…"
            : setup
              ? "Create owner account"
              : "काउंटर खोलें · Sign in"}
        </button>
      </form>
      <a href={cloudflare ? location.origin : "http://localhost:5173"} class="back-button">
        <Icon name="back" size={16} /> Customer menu
      </a>
    </section>
    <p class="login-footer">Maurya Dhaba · घर जैसा स्वाद</p>
  </main>
{:else}<div
    class="counter-app"
    inert={!!editing || !!cancelOrder || !!deleteItem || !!detail || !!alert}
  >
    <aside class="counter-sidebar">
      <Logo compact /><span class="counter-subtitle">
        YOUR DHABA. YOUR COUNTER.
      </span>
      <div class="sidebar-divider"></div>
      <nav>
        {#each [{ id: "dashboard", name: "डैशबोर्ड", mobile: "होम", en: "Dashboard", enMobile: "Home", icon: "grid" }, { id: "orders", name: "ऑर्डर", mobile: "ऑर्डर", en: "Order queue", enMobile: "Orders", icon: "bag" }, { id: "menu", name: "मेन्यू", mobile: "मेन्यू", en: "Manage menu", enMobile: "Menu", icon: "bowl" }, { id: "history", name: "हिस्ट्री", mobile: "हिस्ट्री", en: "Order history", enMobile: "History", icon: "history" }, { id: "settings", name: "सेटिंग्स", mobile: "सेटिंग", en: "Settings & QR", enMobile: "Settings", icon: "settings" }] as item}<button
            class:active={tab === item.id}
            onclick={() => {
              tab = item.id;
              error = "";
              if (tab === "settings") generateQr();
            }}
          >
            <Icon name={item.icon} size={21} /><span>
              <strong class="nav-long">{hindi ? item.name : item.en}</strong><strong class="nav-short">{hindi ? item.mobile : item.enMobile}</strong><small>{item.en}</small>
            </span>{#if item.id === "orders" && counts.pending}<b>
                {counts.pending}
              </b>{/if}
          </button>{/each}
      </nav>
      <div class="sidebar-bottom">
        <div class="counter-connection" class:offline={!online}>
          <i></i>{online ? "काउंटर ऑनलाइन है" : "इंटरनेट नहीं है"}
        </div>
        <button class="sidebar-logout" onclick={logout}>
          <Icon name="logout" size={18} /> लॉग आउट
        </button>
      </div>
    </aside>
    <div class="counter-body">
      <header class="counter-topbar">
        <div class="counter-header-brand">
          <Logo compact /><span>काउंटर</span>
        </div>
        <div>
          <button class="owner-language" onclick={()=>hindi=!hindi} aria-label="Change language"><span class:active={hindi}>हिंदी</span><span class:active={!hindi}>EN</span></button>
          <span class="open-badge" class:closed={!settings.ordering}>
            {settings.ordering ? (hindi ? "ऑर्डर चालू" : "Open") : (hindi ? "ऑर्डर बंद" : "Closed")}
          </span><button
            class="sound-enable"
            onclick={enableSound}
            aria-label={soundEnabled ? "आवाज़ चालू है" : "आवाज़ चालू करें"}
          >
            <Icon name="sound" size={19} /><span>
              {soundEnabled ? "आवाज़ चालू" : "आवाज़ चालू करें"}
            </span>
          </button>
        </div>
      </header>
      <main class="counter-main">
        <div class="counter-page-heading">
          <div>
            <h1>
              {tab === "dashboard" ? (hindi ? "डैशबोर्ड" : "Dashboard") : tab === "orders"
                ? "ऑर्डर काउंटर"
                : tab === "menu"
                  ? "हमारा मेन्यू"
                  : tab === "history"
                    ? "पिछले ऑर्डर"
                    : "सेटिंग्स और QR"}
            </h1>
            <p>
              {tab === "dashboard" ? (hindi ? "आज का काम एक नज़र में।" : "Today's activity at a glance.") : tab === "orders"
                ? "पहले आया ऑर्डर, पहले तैयार करें।"
                : tab === "menu"
                  ? "दाम और उपलब्धता यहीं से बदलें।"
                  : tab === "history"
                    ? "पुराने ऑर्डर और पूरी हुई बिक्री देखें।"
                    : "ढाबे, घंटी और QR की सेटिंग्स।"}
            </p>
          </div>
          {#if tab === "menu"}<button
              class="gold-button"
              onclick={() => edit()}
            >
              <Icon name="plus" size={18} /> नया आइटम
            </button>{/if}
        </div>
        {#if !online}<div class="connection-note">
            Offline · Reconnect to receive or update orders.
          </div>{/if}
        {#if error}<p class="error" role="alert">{error}</p>{/if}
        {#if tab === "dashboard"}<section class="dashboard-view"><div class="dashboard-stats"><div><small>{hindi ? "नए ऑर्डर" : "New orders"}</small><strong>{counts.pending}</strong></div><div><small>{hindi ? "बन रहे हैं" : "In progress"}</small><strong>{counts.preparing}</strong></div><div><small>{hindi ? "पूरे हुए" : "Completed"}</small><strong>{counts.completed}</strong></div><div><small>{hindi ? "आज की बिक्री" : "Today's sales"}</small><strong>{money(todaySales)}</strong></div></div><h2>{hindi ? "जल्दी करें" : "Quick actions"}</h2><div class="dashboard-actions"><button onclick={()=>tab="orders"}><Icon name="bag" size={20}/>{hindi ? "ऑर्डर देखें" : "View orders"}</button><button onclick={()=>tab="menu"}><Icon name="bowl" size={20}/>{hindi ? "मेन्यू अपडेट" : "Update menu"}</button><button onclick={()=>{tab="settings";settingsSection="qr";generateQr()}}><Icon name="grid" size={20}/>QR</button><button onclick={()=>tab="history"}><Icon name="history" size={20}/>{hindi ? "हिस्ट्री" : "History"}</button></div><h2>{hindi ? "हाल के ऑर्डर" : "Recent orders"}</h2>{#each [...orders].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).slice(0,5) as order}<button class="recent-order" onclick={()=>{tab="orders";filter=order.status}}><strong>{order.token}</strong><span>{order.table || order.name}</span><b>{money(order.total)}</b></button>{/each}{#if !orders.length}<p class="dashboard-empty">{hindi ? "अभी कोई ऑर्डर नहीं है।" : "No orders yet."}</p>{/if}</section>
        {:else if tab === "orders"}<div class="queue-stats">
            {#each [{ label: "नए ऑर्डर", en: "Pending", value: counts.pending, icon: "bell" }, { label: "बन रहे हैं", en: "Preparing", value: counts.preparing, icon: "bowl" }, { label: "पूरे हुए", en: "Completed", value: counts.completed, icon: "check" }] as stat}<div>
                <span class="stat-icon">
                  <Icon name={stat.icon} size={24} />
                </span>
                <div>
                  <span>{stat.label} <small>{stat.en}</small></span><strong>
                    {stat.value.toString().padStart(2, "0")}
                  </strong>
                </div>
              </div>{/each}
          </div>
          <div class="queue-toolbar">
            <div class="category-tabs">
              {#each ["pending", "preparing", "completed"] as status}<button
                  class:active={filter === status}
                  onclick={() => (filter = status)}
                >
                  {status === "pending"
                    ? "नए ऑर्डर"
                    : status === "preparing"
                      ? "बन रहे हैं"
                      : "पूरे हुए"} ({orders.filter((o) => o.status === status)
                    .length})
                </button>{/each}
            </div>
            <span>
              <Icon name="clock" size={14} /> First come, first served
            </span>
          </div>
          <div class="queue-grid">
            {#each queue as order}<article class="queue-card">
                <div class="queue-card-top">
                  <h2>{order.token}</h2>
                  <span>
                    {new Date(order.createdAt).toLocaleTimeString("en-IN", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                <div class="order-dining">
                  <Icon
                    name={order.dining === "dine-in" ? "plate" : "parcel"}
                    size={17}
                  /><strong>
                    {order.dining === "dine-in" ? "Dine In" : "Parcel"}
                  </strong>{#if order.table}<span>· {order.table}</span>{/if}
                </div>
                <div class="queue-customer">
                  <span>{order.name}</span>{#if order.mobile}<a
                      href={"tel:+91" + order.mobile}
                    >
                      <Icon name="phone" size={12} />{order.mobile}
                    </a>{/if}
                </div>
                <div class="queue-items">
                  {#each order.lines as line}<div>
                      <span>
                        {line.name} <small>({line.variant})</small>
                      </span><b>×{line.quantity}</b>
                    </div>{/each}
                </div>
                {#if order.note}<p class="order-note">“{order.note}”</p>{/if}
                <div class="queue-total">
                  <small>Pay at counter</small><strong>
                    {money(order.total)}
                  </strong>
                </div>
                {#if order.status === "pending"}<div class="queue-actions">
                    <button
                      class="wine-button"
                      onclick={() => updateOrder(order, "preparing")}
                    >
                      <Icon name="check" size={16} /> स्वीकार करें
                    </button><button
                      class="reject-button"
                      onclick={() => (cancelOrder = order)}
                    >
                      रद्द करें
                    </button>
                  </div>{:else if order.status === "preparing"}<button
                    class="wine-button full"
                    onclick={() => updateOrder(order, "completed")}
                  >
                    <Icon name="check" size={17} /> ऑर्डर पूरा हुआ
                  </button>{:else}<div class="completed-note">
                    <Icon name="check" size={16} /> Served with love · पूरा हुआ
                  </div>{/if}
              </article>{/each}
          </div>
          {#if !queue.length}<div class="counter-empty">
              <Icon name="bowl" size={65} stroke={1} />
              <h2>
                {filter === "pending"
                  ? "अभी कोई नया ऑर्डर नहीं"
                  : "यहाँ कोई ऑर्डर नहीं है"}
              </h2>
              <p>
                {filter === "pending"
                  ? (hindi ? "ग्राहक का नया ऑर्डर यहाँ दिखेगा।" : "New customer orders will appear here.")
                  : (hindi ? "इस स्थिति के ऑर्डर यहाँ दिखेंगे।" : "Orders with this status will appear here.")}
              </p>
              <span>{hindi ? "नया ऑर्डर आते ही यहाँ दिखेगा।" : "New orders will appear here as they arrive."}</span>
            </div>{/if}
        {:else if tab === "menu"}<label class="owner-menu-search"><Icon name="search" size={18}/><input bind:value={menuSearch} placeholder={hindi ? "मेन्यू आइटम खोजें" : "Search menu items"} aria-label={hindi ? "मेन्यू आइटम खोजें" : "Search menu items"}/></label><div class="category-tabs owner-categories">
            {#each categories as cat}<button
                class:active={menuFilter === cat}
                onclick={() => (menuFilter = cat)}
              >
                {hindi ? categoryHindi[cat] : cat}
              </button>{/each}
          </div>
          <div class="management-table">
            <div class="management-head">
              <span>मेन्यू आइटम / Item</span><span>कीमत / Price</span><span>
                उपलब्ध
              </span><span></span>
            </div>
            {#each managedItems as item}<div
                class="management-row"
              >
                <div class="management-name">
                  <img src={item.image} alt="" width="48" height="48" />
                  <div>
                    <strong>{hindi ? item.hindi : item.name}</strong><small>{hindi ? item.name : item.hindi}</small>
                  </div>
                </div>
                <div class="management-prices">
                  {#if item.variants.length}{#each item.variants as v}<span>
                        <small>{v.name}</small>{money(v.price)}
                      </span>{/each}{:else}<small>Price not set</small>{/if}
                </div>
                <button
                  class="switch"
                  class:on={item.available}
                  role="switch"
                  aria-checked={item.available}
                  aria-label={"Availability of " + item.name}
                  onclick={() => toggleItem(item)}
                >
                  <i></i>
                </button>
                <div class="management-actions">
                  <button
                    class="icon-button"
                    aria-label={"Edit " + item.name}
                    onclick={() => edit(item)}
                  >
                    <Icon name="edit" size={17} />
                  </button><button
                    class="icon-button delete-button"
                    aria-label={"Delete " + item.name}
                    onclick={() => (deleteItem = item)}
                  >
                    <Icon name="trash" size={17} />
                  </button>
                </div>
              </div>{/each}
            {#if !managedItems.length}<p class="management-empty">{hindi ? "कोई मेन्यू आइटम नहीं मिला।" : "No menu items found."}</p>{/if}
          </div>
          <p class="management-note">
            <Icon name="check" size={15} /> Changes appear on the customer menu immediately.
            Your QR stays the same.
          </p>
        {:else if tab === "history"}<div class="history-total">
            <Icon name="check" size={24} />
            <div>
              <small>{hindi ? "पूरे हुए ऑर्डर का मूल्य" : "COMPLETED ORDER VALUE"}</small>
              <h2>
                {money(
                  history
                    .filter((o) => o.status === "completed")
                    .reduce((s, o) => s + o.total, 0),
                )}
              </h2>
            </div>
            <span>{hindi ? "यह ऑर्डर का मूल्य है, जमा भुगतान का रिकॉर्ड नहीं।" : "Order value, not a record of payments collected."}</span>
          </div>
          <div class="history-filters">
            <label class="search-field">
              <Icon name="search" size={18} /><input
                bind:value={search}
                placeholder={hindi ? "टोकन या ग्राहक खोजें" : "Search token or customer name"}
                aria-label={hindi ? "ऑर्डर इतिहास खोजें" : "Search order history"}
              />
            </label><input
              type="date"
              aria-label="Filter by date"
              bind:value={date}
            />
          </div>
          <div class="history-list">
            {#each history as order}<button onclick={() => (detail = order)}>
                <strong>{order.token}</strong><span>
                  {order.name}<small>
                    {new Date(order.createdAt).toLocaleString("en-IN")}
                  </small>
                </span><span class={"status-badge " + order.status}>
                  {statusLabel(order.status)}
                </span><b>{money(order.total)}</b><Icon
                  name="chevron"
                  size={17}
                />
              </button>{/each}{#if !history.length}<div class="counter-empty">
                <Icon name="history" size={45} />
                <h2>{hindi ? "कोई ऑर्डर नहीं मिला" : "No orders found"}</h2>
                <p>{hindi ? "पुराने ऑर्डर यहाँ दिखेंगे।" : "Your order history will appear here."}</p>
              </div>{/if}
          </div>
        {:else}<div
            class="settings-tabbar"
            role="group"
            aria-label="Settings sections"
          >
            {#each [{ id: "general", label: "ढाबा", icon: "home" }, { id: "digital", label: "डिजिटल मेन्यू", icon: "bowl" }, { id: "sound", label: "आवाज़", icon: "bell" }, { id: "qr", label: "QR कोड", icon: "grid" }, { id: "account", label: "खाता", icon: "user" }] as section}<button
                class:active={settingsSection === section.id}
                aria-pressed={settingsSection === section.id}
                onclick={() => (settingsSection = section.id)}
              >
                <Icon name={section.icon} size={18} />{section.label}
              </button>{/each}
          </div>
          <div class="settings-grid">
            <form class="settings-form" onsubmit={saveSettings}>
              <section
                class="settings-card"
                hidden={settingsSection !== "general"}
              >
                <h2><Icon name="settings" size={21} /> ढाबे की सेटिंग्स</h2>
                {#each [{ key: "ordering", name: "ऑर्डर लेना चालू है", en: "Accept new orders" }, { key: "dineIn", name: "यहीं खाना", en: "Allow dine in" }, { key: "tableRequired", name: "टेबल नंबर ज़रूरी है", en: "Require a table number" }] as option}<div
                    class="setting-toggle"
                  >
                    <span>
                      <strong>{option.name}</strong><small>{option.en}</small>
                    </span><button
                      type="button"
                      class="switch"
                      class:on={settings[option.key as "ordering"]}
                      role="switch"
                      aria-label={option.en}
                      aria-checked={settings[option.key as "ordering"]}
                      onclick={() =>
                        (settings = {
                          ...settings,
                          [option.key]: !settings[option.key as "ordering"],
                        })}
                    >
                      <i></i>
                    </button>
                  </div>{/each}<p class="settings-intro">पार्सल · Coming Soon…</p><label class="setting-field">
                  Public customer menu URL<input
                    bind:value={settings.publicUrl}
                    required
                    type="url"
                  />
                </label><label class="setting-field">
                  Delete customer personal details after (days)<input
                    bind:value={settings.retentionDays}
                    required
                    type="number"
                    min="1"
                    max="365"
                  />
                </label>
              </section>
              <section class="settings-card" hidden={settingsSection !== "digital"}>
                <h2>डिजिटल मेन्यू / Digital Menu</h2>
                <p><a href="/" target="_blank" rel="noopener">मेन्यू खोलें / Preview Digital Menu ↗</a> · <a href="/display" target="_blank" rel="noopener">Digital Display ↗</a></p>
                <p class="settings-intro">Public URL: {settings.publicUrl}</p>
                {#each [{key:"orderingLink",label:"ऑनलाइन ऑर्डर लिंक दिखाएँ"},{key:"showPhotos",label:"खाने की तस्वीरें दिखाएँ"},{key:"showUnavailable",label:"अनुपलब्ध आइटम दिखाएँ"},{key:"welcome",label:"स्वागत पॉपअप दिखाएँ"}] as option}
                  <div class="setting-toggle"><strong>{option.label}</strong><button type="button" class="switch" class:on={(settings.digitalMenu||defaultDigitalMenu)[option.key as "welcome"]} role="switch" aria-label={option.label} aria-checked={(settings.digitalMenu||defaultDigitalMenu)[option.key as "welcome"]} onclick={()=>(settings={...settings,digitalMenu:{...defaultDigitalMenu,...settings.digitalMenu,[option.key]:!(settings.digitalMenu||defaultDigitalMenu)[option.key as "welcome"]}})}><i></i></button></div>
                {/each}
                <label class="setting-field">Restaurant display name<input value={(settings.digitalMenu||defaultDigitalMenu).displayName} oninput={e=>settings={...settings,digitalMenu:{...defaultDigitalMenu,...settings.digitalMenu,displayName:e.currentTarget.value}}} maxlength="70"/></label>
                <label class="setting-field">Tagline<input value={(settings.digitalMenu||defaultDigitalMenu).tagline} oninput={e=>settings={...settings,digitalMenu:{...defaultDigitalMenu,...settings.digitalMenu,tagline:e.currentTarget.value}}} maxlength="70"/></label>
                <label class="setting-field">Welcome message<input value={(settings.digitalMenu||defaultDigitalMenu).welcomeMessage} oninput={e=>settings={...settings,digitalMenu:{...defaultDigitalMenu,...settings.digitalMenu,welcomeMessage:e.currentTarget.value}}} maxlength="180"/></label>
                <p><a href="/?print=1" target="_blank" rel="noopener">Print food price list ↗</a></p>
              </section>
              <section
                class="settings-card"
                hidden={settingsSection !== "sound"}
              >
                <h2><Icon name="bell" size={21} /> आवाज़ और नोटिफिकेशन</h2>
                <p class="settings-intro">काउंटर खोलने पर एक बार आवाज़ चालू करें।</p>
                <button type="button" class="wine-button" onclick={enableSound}>
                  <Icon name="sound" size={18} />{soundEnabled
                    ? "आवाज़ चालू है"
                    : "आवाज़ चालू करें"}
                </button><label class="setting-field">
                  घंटी की आवाज़<select bind:value={sound}>
                    <option>Classic Bell</option><option>
                      Digital Beep
                    </option><option>Restaurant Chime</option><option>
                      Custom audio
                    </option>
                  </select>
                </label>{#if sound === "Custom audio"}<label
                    class="setting-field"
                  >
                    Audio file (MP3/WAV, up to 5 MB)<input
                      type="file"
                      accept="audio/mpeg,audio/wav,audio/ogg"
                      onchange={(e) => {
                        const f = e.currentTarget.files?.[0];
                        if (
                          f &&
                          f.size <= 5e6 &&
                          [
                            "audio/mpeg",
                            "audio/wav",
                            "audio/ogg",
                            "audio/x-wav",
                          ].includes(f.type)
                        ) {
                          if (customAudio) URL.revokeObjectURL(customAudio);
                          customAudio = URL.createObjectURL(f);
                        } else
                          tell("Choose a supported audio file under 5 MB.");
                      }}
                    />
                  </label>
                  <p class="settings-intro">
                    Custom audio is used on this device for this session.
                  </p>{/if}<label class="setting-field">
                  आवाज़ का स्तर<input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    bind:value={volume}
                  />
                </label><label class="setting-field">
                  घंटी बजने का समय (सेकंड)<input
                    type="number"
                    min="5"
                    max="30"
                    bind:value={duration}
                  />
                </label>
                <div class="setting-toggle">
                  <span>
                    <strong>वाइब्रेशन</strong><small>
                      अगर आपके फ़ोन में उपलब्ध हो
                    </small>
                  </span><button type="button" class="switch" class:on={vibration} role="switch" aria-label="Vibration" aria-checked={vibration} onclick={()=>vibration=!vibration}><i></i></button>
                </div>
                <div class="sound-test">
                  <button
                    type="button"
                    class="outline-button"
                    onclick={preview}
                  >
                    आवाज़ सुनें
                  </button><button
                    type="button"
                    class="outline-button"
                    onclick={stopRing}
                  >
                    बंद करें
                  </button>
                </div>
                <div class="push-setting"><strong>फ़ोन लॉक होने पर ऑर्डर notification</strong><p class="settings-intro">इसे इस फ़ोन पर एक बार चालू करें। फ़ोन की notification अनुमति ज़रूरी है। आवाज़ और vibration फ़ोन की सेटिंग पर निर्भर हैं।</p>
                  <button type="button" class="wine-button" disabled={pushBusy || !pushSupported} onclick={pushEnabled ? disablePush : enablePush}>{pushBusy ? "कृपया रुकें…" : pushEnabled ? "इस फ़ोन पर बंद करें" : "इस फ़ोन पर चालू करें"}</button>
                  {#if pushMessage}<p class="settings-intro" role="status">{pushMessage}</p>{/if}
                  <div class="push-tone-help"><strong>Samsung पर अलग ऑर्डर घंटी</strong><p>नीचे दी गई घंटी डाउनलोड करें। फिर फ़ोन में Settings → Notifications → Advanced settings → Manage notification categories for each app चालू करें। App notifications → Maurya Dhaba Counter (या Chrome) → Notification categories → Sound में यह घंटी चुनें। अगर file न दिखे, उसे My Files से Notifications folder में रखें।</p><a href="/admin/order-bell.wav" download="Maurya-Order-Bell.wav">ऑर्डर की घंटी डाउनलोड करें</a><small>यह वही Classic Bell धुन है। फ़ोन लॉक होने पर इसे बजाने के लिए Samsung की sound setting में चुनना ज़रूरी है।</small></div>
                </div>
              </section>
              <button
                class="gold-button full"
                type="submit"
                hidden={!["general", "digital", "sound"].includes(settingsSection)}
              >
                <Icon name="check" size={18} /> सेटिंग्स सहेजें
              </button>
            </form>
            <div>
              <section
                class="settings-card qr-card"
                hidden={settingsSection !== "qr"}
              >
                <div class="eyebrow">ONE QR. EVERY TABLE.</div>
                <h2>आपके ढाबे का QR कोड</h2>
                <p>मेन्यू देखने और ऑर्डर करने के लिए स्कैन करें।</p>
                {#if qr}<img
                    src={qr}
                    alt="Scannable customer menu QR code"
                    width="240"
                    height="240"
                  />{/if}<button
                  class="wine-button full"
                  onclick={downloadPoster}
                >
                  <Icon name="download" size={18} /> QR पोस्टर डाउनलोड करें
                </button>
                <button type="button" onclick={downloadQr}>Download QR PNG</button>
                <button type="button" onclick={downloadQrSvg}>Download QR SVG</button>
                <button type="button" onclick={printStandee}>Print QR standee</button>
                <p class="settings-intro">
                  Set the final public HTTPS menu URL, save settings, then print
                  your poster.
                </p>
              </section>
              <form
                class="settings-card settings-form"
                hidden={settingsSection !== "account"}
                onsubmit={changePassword}
              >
                <h2><Icon name="user" size={20} /> पासवर्ड बदलें</h2>
                <label class="setting-field">
                  मौजूदा पासवर्ड<input
                    type="password"
                    bind:value={currentPassword}
                    required
                    autocomplete="current-password"
                  />
                </label><label class="setting-field">
                  नया पासवर्ड<input
                    type="password"
                    bind:value={nextPassword}
                    required
                    minlength="8"
                    autocomplete="new-password"
                  />
                </label><button class="outline-button full" type="submit">
                  पासवर्ड बदलें
                </button>
              </form>
              <button
                class="outline-button full"
                onclick={logout}
                hidden={settingsSection !== "account"}
              >
                <Icon name="logout" size={18} /> लॉग आउट · Sign out
              </button>
            </div>
          </div>{/if}
      </main>
      <footer class="counter-footer">
        Maurya Dhaba Counter <span>
          घर जैसा स्वाद · Made for the way you work.
        </span>
      </footer>
    </div>
  </div>{/if}

{#if editing}<div class="owner-modal-backdrop">
    <div
      class="owner-modal"
      use:modal={() => (editing = null)}
      role="dialog"
      aria-modal="true"
      aria-labelledby="editor-title"
      tabindex="-1"
    >
      <button
        class="sheet-close icon-button"
        aria-label="Close editor"
        onclick={() => (editing = null)}
      >
        <Icon name="close" />
      </button>
      <div class="eyebrow">YOUR MENU, YOUR WAY</div>
      <h2 id="editor-title">
        {menu.some((i) => i.id === editing?.id) ? "आइटम बदलें" : "नया आइटम जोड़ें"}
      </h2>
      <form class="owner-form" onsubmit={saveItem}>
        <div class="editor-photo">
          <img
            src={editing.image}
            alt="Item preview"
            width="80"
            height="80"
          /><label>
            Food photo<input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onchange={uploadImage}
            /><small>JPG, PNG or WebP · up to 5 MB</small>
          </label>
        </div>
        <div class="field-grid">
          <label>
            English name<input
              bind:value={editing.name}
              required
              maxlength="70"
            />
          </label><label>
            हिंदी नाम<input bind:value={editing.hindi} required maxlength="70" />
          </label>
        </div>
        <label>
          Category<select bind:value={editing.category}>
            {#each categories.filter((c) => c !== "All") as cat}<option>
                {cat}
              </option>{/each}
          </select>
        </label><label>
          Description<textarea
            bind:value={editing.description}
            maxlength="200"
            rows="2"></textarea>
        </label>
        <div class="variant-title">
          <strong>Portions & prices (₹)</strong><button
            type="button"
            class="text-button"
            onclick={() =>
              editing &&
              (editing.variants = [
                ...editing.variants,
                { name: "", price: 0 },
              ])}
          >
            <Icon name="plus" size={15} /> Add portion
          </button>
        </div>
        {#each editing.variants as variant, index}<div class="variant-editor">
            <input
              aria-label="Portion name"
              bind:value={variant.name}
              placeholder="e.g. Half"
              required
            /><input
              aria-label="Portion price in rupees"
              type="number"
              min="1"
              step="0.01"
              value={variant.price / 100}
              oninput={(e) =>
                (variant.price = Math.round(
                  Number(e.currentTarget.value) * 100,
                ))}
              required
            /><button
              type="button"
              class="icon-button delete-button"
              aria-label="Remove portion"
              onclick={() =>
                editing &&
                (editing.variants = editing.variants.filter(
                  (_, i) => i !== index,
                ))}
            >
              <Icon name="trash" size={17} />
            </button>
          </div>{/each}<label class="editor-available">
          <input type="checkbox" bind:checked={editing.available} /> Available for
          ordering
        </label>{#if error}<p class="error" role="alert">{error}</p>{/if}<button
          class="gold-button full"
          disabled={busy}
        >
          मेन्यू सहेजें · Save item
        </button>
      </form>
    </div>
  </div>{/if}
{#if cancelOrder || deleteItem}<div class="owner-modal-backdrop">
    <div
      class="owner-modal confirm-delete"
      use:modal={() => {
        cancelOrder = null;
        deleteItem = null;
      }}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
      tabindex="-1"
    >
      <Icon name="trash" size={30} />
      <h2 id="confirm-title">
        {cancelOrder ? "यह ऑर्डर रद्द करें?" : "यह आइटम हटाएं?"}
      </h2>
      <p>
        {cancelOrder
          ? `${cancelOrder.token} · ${cancelOrder.name}`
          : deleteItem?.name}
      </p>
      <p>
        {cancelOrder
          ? "This order will be cancelled."
          : "Previous orders will keep their original item details."}
      </p>
      <div class="sound-test">
        <button
          class="outline-button"
          onclick={() => {
            cancelOrder = null;
            deleteItem = null;
          }}
        >
          वापस जाएं
        </button><button
          class="wine-button"
          onclick={() =>
            cancelOrder ? updateOrder(cancelOrder, "rejected") : removeItem()}
        >
          हाँ, {cancelOrder ? "रद्द करें" : "हटाएं"}
        </button>
      </div>
    </div>
  </div>{/if}
{#if detail}<div class="owner-modal-backdrop">
    <div
      class="owner-modal"
      use:modal={() => (detail = null)}
      role="dialog"
      aria-modal="true"
      aria-label="Order details"
      tabindex="-1"
    >
      <button
        class="sheet-close icon-button"
        aria-label="Close order details"
        onclick={() => (detail = null)}
      >
        <Icon name="close" />
      </button>
      <h2>{hindi ? "ऑर्डर" : "Order"} {detail.token}</h2>
      <p>{detail.name} · {detail.dining === "dine-in" ? (hindi ? "यहीं खाना" : "Dine In") : (hindi ? "पार्सल" : "Parcel")}{detail.table ? " · " + detail.table : ""}</p>
      {#if detail.mobile}<p>{detail.mobile}</p>{/if}
      <div class="queue-items">
        {#each detail.lines as line}<div>
            <span>{hindi ? line.hindi : line.name} ({variantLabel(line.variant)}) × {line.quantity}</span><strong>
              {money(line.price * line.quantity)}
            </strong>
          </div>{/each}
      </div>
      {#if detail.note}<p>{detail.note}</p>{/if}
      <div class="total-row">
        <span>{hindi ? "कुल राशि" : "Total"}</span><strong>{money(detail.total)}</strong>
      </div>
      <span class={"status-badge " + detail.status}>{statusLabel(detail.status)}</span>
    </div>
  </div>{/if}
{#if alert}<div class="incoming-backdrop">
    <div
      class="incoming-alert"
      inert={!!cancelOrder}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="incoming-title"
      tabindex="-1"
      use:modal={() => {
        stopRing();
        clearInterval(timer);
        alert = null;
      }}
    >
      <div class="incoming-icon"><Icon name="bell" size={42} /></div>
      <h2 id="incoming-title">नया ऑर्डर आया है!</h2>
      <p class="incoming-subtitle">New order received</p>
      <div class="ring-countdown">
        <Icon name="bell" size={19} /><span>
          {countdown > 0
            ? soundEnabled
              ? "घंटी बज रही है"
              : "नया ऑर्डर"
            : "ऑर्डर बाकी है"}
        </span><strong>
          00:{String(Math.max(0, countdown)).padStart(2, "0")}
        </strong>
      </div>
      <div class="incoming-summary">
        <div class="incoming-token">
          <strong>{alert.token}</strong><span>
            {alert.dining === "dine-in" ? "यहीं खाना" : "पार्सल"}{alert.table
              ? " · " + alert.table
              : ""}
          </span>
        </div>
        <p>{alert.name}</p>
        <div class="incoming-items">
          {#each alert.lines as line}<div>
              <span>{line.name} <small>({line.variant})</small></span><b>
                ×{line.quantity}
              </b>
            </div>{/each}
        </div>
        <div class="incoming-total">
          <span>कुल राशि</span><strong>{money(alert.total)}</strong>
        </div>
      </div>
      <div class="incoming-buttons">
        <button
          class="gold-button"
          onclick={() => alert && updateOrder(alert, "preparing")}
        >
          <Icon name="check" size={20} /> स्वीकार करें
        </button><button
          class="outline-button"
          onclick={() => {
            stopRing();
            countdown = 0;
            clearInterval(timer);
          }}
        >
          <Icon name="bell" size={19} /> घंटी बंद करें
        </button><button
          class="text-button"
          onclick={() => {
            cancelOrder = alert;
          }}
        >
          <Icon name="close" size={20} /> रद्द करें
        </button><button
          class="text-button"
          onclick={() => {
            stopRing();
            clearInterval(timer);
            alert = null;
          }}
        >
          ऑर्डर सूची में देखें{counts.pending > 1
            ? " · " + (counts.pending - 1) + " और बाकी"
            : ""}
        </button>
      </div>
    </div>
  </div>{/if}
{#if toast}<div class="toast" role="status">
    <Icon name="check" size={18} />{toast}
  </div>{/if}

