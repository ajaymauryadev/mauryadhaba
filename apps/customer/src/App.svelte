<script lang="ts">
  import { onMount, tick } from "svelte";
  import type { Socket } from "socket.io-client";
  import Icon from "../../../packages/design-system/Icon.svelte";
  import Logo from "../../../packages/design-system/Logo.svelte";
  import BowlMark from "../../../packages/design-system/BowlMark.svelte";
  import {
    seedMenu,
    categories,
    categoryHindi,
    money,
    type MenuItem,
    type CartLine,
    type Order,
    type Settings,
  } from "../../../packages/shared/menu";
  const menuOnly = import.meta.env.VITE_MENU_ONLY === "1";
  const cloudflare = import.meta.env.VITE_DEPLOY_CLOUDFLARE === "1";
  type InstallPromptEvent = Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
  };
  let installPrompt = $state<InstallPromptEvent | null>(null);
  let installOffer = $state(false);
  let installed = $state(localStorage.getItem("dhaba-install-completed") === "1" || window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
  let installButton = $state<HTMLButtonElement>();
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
  let menu = $state<MenuItem[]>(seedMenu),
    category = $state("All"),
    hindi = $state(localStorage.getItem("dhaba-language") !== "en"),
    welcome = $state(false);
  let cart = $state<CartLine[]>(
      menuOnly ? [] : JSON.parse(localStorage.getItem("dhaba-cart") || "[]"),
    ),
    selected = $state<Record<string,string>>({}),
    view = $state<"menu" | "order" | "cart" | "checkout" | "confirmed">("menu"),
    search = $state(""),
    sheetItem = $state<MenuItem | null>(null);
  let settings = $state<Settings>({
    ordering: !menuOnly,
    dineIn: true,
    parcel: false,
    tableRequired: false,
    publicUrl: "",
    retentionDays: 30,
  });
  let customer = $state(""),
    mobile = $state(""),
    dining = $state("dine-in"),
    table = $state(""),
    note = $state(""),
    busy = $state(false),
    error = $state(""),
    notice = $state(""),
    online = $state(navigator.onLine),
    connected = $state(false),
    menuLoading = $state(!menuOnly),
    currentOrder = $state<Order | null>(null);
  let requestKey =
    localStorage.getItem("dhaba-request-key") || crypto.randomUUID();
  let dismissButton = $state<HTMLButtonElement>();
  let sheetCloseButton = $state<HTMLButtonElement>();
  let sheetTrigger: HTMLButtonElement | null = null;
  let sheetHistoryEntry = false;
  let socket: Socket;
  let tracker: Socket;
  const variantLabel = (variant: string) =>
    hindi ? ({ Quarter: "चौथाई", Half: "हाफ", Full: "फुल" } as Record<string, string>)[variant] || variant : variant;
  const total = $derived(cart.reduce((s, l) => s + l.price * l.quantity, 0));
  const count = $derived(cart.reduce((s, l) => s + l.quantity, 0));
  const filtered = $derived(
    menu.filter(
      (i) =>
        i.available && i.variants.length > 0 &&
        (category === "All" || i.category === category) &&
        (i.name + " " + i.hindi).toLowerCase().includes(search.trim().toLowerCase()),
    ).sort((a,b) => categories.indexOf(a.category) - categories.indexOf(b.category) || seedMenu.findIndex(i=>i.id===a.id) - seedMenu.findIndex(i=>i.id===b.id)),
  );
  $effect(() => {
    localStorage.setItem("dhaba-cart", JSON.stringify(cart));
  });
  $effect(() => { localStorage.setItem("dhaba-language", hindi ? "hi" : "en"); document.documentElement.lang = hindi ? "hi" : "en"; });
  const portionName = (name: string) => hindi ? (({Quarter:"क्वार्टर",Half:"हाफ",Full:"फुल","Per piece":"प्रति पीस"} as Record<string,string>)[name] || name) : name;
  const chosen = (item: MenuItem) => selected[item.id];
  const itemQuantity = (item: MenuItem) => cart.find(l=>l.itemId === item.id && l.variant === chosen(item))?.quantity || 0;
  function changeItem(item: MenuItem, by: number) {
    const index = cart.findIndex(l=>l.itemId === item.id && l.variant === chosen(item));
    if(by < 0) { if(index >= 0) adjust(index,by); }
    else if(item.available && settings.ordering && chosen(item)) addLine(item,chosen(item),1);
  }
  function openItem(item: MenuItem, trigger: HTMLButtonElement) {
    if (item.variants.length === 1) selected[item.id] = item.variants[0].name;
    sheetTrigger = trigger;
    sheetItem = item;
    history.pushState({ dhabaItemSheet: true }, "", location.href);
    sheetHistoryEntry = true;
    tick().then(() => sheetCloseButton?.focus());
  }
  function closeItem(fromHistory = false) {
    if (!sheetItem) return;
    sheetItem = null;
    const trigger = sheetTrigger;
    sheetTrigger = null;
    tick().then(() => trigger?.focus({ preventScroll: true }));
    if (sheetHistoryEntry && !fromHistory) history.back();
    sheetHistoryEntry = false;
  }
  function dismiss() {
    welcome = false;
    sessionStorage.setItem("dhaba-welcomed", "1");
    offerInstall();
  }
  function offerInstall() {
    if (installed || localStorage.getItem("dhaba-install-shown") === "1" || localStorage.getItem("dhaba-install-dismissed") === "1") return;
    localStorage.setItem("dhaba-install-shown", "1");
    installOffer = true;
    tick().then(() => installButton?.focus());
  }
  function dismissInstall() {
    installOffer = false;
    localStorage.setItem("dhaba-install-dismissed", "1");
  }
  async function installApp() {
    if (!installPrompt) { dismissInstall(); return; }
    const prompt = installPrompt;
    installPrompt = null;
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === "accepted") {
        installed = true;
        localStorage.setItem("dhaba-install-completed", "1");
      }
      dismissInstall();
    } catch {
      installOffer = true;
    }
  }
  async function fetchMenu() {
    try {
      const r = await fetch("/api/menu");
      if (!r.ok) throw new Error();
      const data = await r.json();
      menu = data.items;
      settings = data.settings;
      connected = true;
      localStorage.setItem("dhaba-menu", JSON.stringify(data));
      let changed = false;
      cart = cart.flatMap((line) => {
        const item = menu.find((i) => i.id === line.itemId),
          v = item?.variants.find((v) => v.name === line.variant);
        if (!item?.available || !v) {
          changed = true;
          return [];
        }
        if (v.price !== line.price) changed = true;
        return [
          { ...line, price: v.price, name: item.name, hindi: item.hindi },
        ];
      });
      if (changed) {
        error =
          "The menu has been updated. Please review the new items and total before placing your order.";
        notice = "Menu updated · please review your order";
        setTimeout(() => (notice = ""), 4000);
      }
      dining = "dine-in";
    } catch {
      connected = false;
      const cached = localStorage.getItem("dhaba-menu");
      if (cached) {
        try {
          const data = JSON.parse(cached);
          menu = data.items;
          settings = data.settings;
        } catch {}
      }
    } finally {
      if (menuLoading) {
        menuLoading = false;
        tick().then(() => (welcome ? dismissButton : installOffer ? installButton : null)?.focus());
      }
    }
  }
  function addLine(item: MenuItem, variant: string, amount: number) {
    const found = cart.find(
      (l) => l.itemId === item.id && l.variant === variant,
    );
    if (found) {
      cart = cart.map((l) =>
        l === found ? { ...l, quantity: Math.min(50, l.quantity + amount) } : l,
      );
    } else
      cart = [
        ...cart,
        {
          itemId: item.id,
          variant,
          quantity: amount,
          price: item.variants.find((v) => v.name === variant)!.price,
          name: item.name,
          hindi: item.hindi,
          image: item.image,
        },
      ];
    notice = hindi ? `${item.hindi} जोड़ा गया` : `${item.name} added`;
    setTimeout(() => (notice = ""), 2200);
  }
  function adjust(index: number, by: number) {
    cart = cart
      .map((l, i) =>
        i === index ? { ...l, quantity: Math.min(50, l.quantity + by) } : l,
      )
      .filter((l) => l.quantity > 0);
  }
  $effect(() => {
    document.documentElement.classList.toggle("dialog-open", welcome || installOffer || !!sheetItem);
    return () => document.documentElement.classList.remove("dialog-open");
  });
  function checkout() {
    if (!cart.length) return;
    error = "";
    view = "checkout";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (busy || !online) return;
    busy = true;
    error = "";
    localStorage.setItem("dhaba-request-key", requestKey);
    try {
      const r = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": requestKey,
        },
        body: JSON.stringify({
          name: customer,
          mobile,
          dining,
          table: dining === "dine-in" ? table : "",
          note,
          expectedTotal: total,
          lines: cart.map(({ itemId, variant, quantity }) => ({
            itemId,
            variant,
            quantity,
          })),
        }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      currentOrder = data;
      localStorage.setItem("dhaba-order", data.tracking);
      cart = [];
      requestKey = crypto.randomUUID();
      localStorage.removeItem("dhaba-request-key");
      view = "confirmed";
      track(data.tracking);
      window.scrollTo(0, 0);
    } catch (e) {
      error =
        e instanceof Error
          ? e.message
          : "Could not send order. Please try again.";
      if (error.includes("Prices")) await fetchMenu();
    } finally {
      busy = false;
    }
  }
  async function refreshOrder(token: string) {
    try {
      const r = await fetch("/api/orders/" + token);
      if (r.ok) currentOrder = await r.json();
    } catch {}
  }
  async function track(token: string) {
    if (cloudflare) { void refreshOrder(token); return; }
    const { io } = await import("socket.io-client");
    tracker?.disconnect();
    tracker = io({ auth: { tracking: token } });
    tracker.on("connect", () => refreshOrder(token));
    tracker.on("order:status", (o: Order) => (currentOrder = o));
  }
  onMount(() => {
    let disposed = false;
    if (menuOnly) {
      connected = true;
    } else {
      fetchMenu();
      if (!cloudflare) {
        import("socket.io-client").then(({ io }) => {
          if (disposed) return;
          socket = io();
          socket.on("menu:changed", fetchMenu);
        });
      }
      const token = localStorage.getItem("dhaba-order");
      if (token) {
        refreshOrder(token);
        track(token);
      }
    }
    const onOnline = () => {
      online = navigator.onLine;
      if (online && !menuOnly) fetchMenu();
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOnline);
    const onPopState = () => closeItem(true);
    window.addEventListener("popstate", onPopState);
    const onInstallPrompt = (event: Event) => {
      event.preventDefault();
      installed = false;
      localStorage.removeItem("dhaba-install-completed");
      installPrompt = event as InstallPromptEvent;
      if (!welcome) offerInstall();
    };
    const onInstalled = () => {
      installed = true;
      installOffer = false;
      installPrompt = null;
      localStorage.setItem("dhaba-install-completed", "1");
      localStorage.setItem("dhaba-install-shown", "1");
    };
    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if (welcome) tick().then(() => dismissButton?.focus());
    else offerInstall();
    const poll = setInterval(() => {
      if (cloudflare && online) void fetchMenu();
      if (
        currentOrder &&
        ["pending", "preparing"].includes(currentOrder.status)
      )
        refreshOrder(currentOrder.tracking);
    }, 15000);
    return () => {
      disposed = true;
      socket?.disconnect();
      tracker?.disconnect();
      clearInterval(poll);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOnline);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("beforeinstallprompt", onInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  });
  function welcomeKeys(e: KeyboardEvent) {
    if (sheetItem) {
      if (e.key === "Escape") { e.preventDefault(); closeItem(); }
      if (e.key === "Tab") {
        const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>(".item-sheet button:not(:disabled)"));
        const first = buttons[0], last = buttons.at(-1);
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
      return;
    }
    if (installOffer) {
      if (e.key === "Escape") { e.preventDefault(); dismissInstall(); }
      return;
    }
    if (!welcome) return;
    if (e.key === "Escape") dismiss();
    if (e.key === "Tab") {
      const buttons = Array.from(
        document.querySelectorAll<HTMLButtonElement>(".welcome-card button"),
      );
      const first = buttons[0],
        last = buttons.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    }
  }
</script>

<svelte:window onkeydown={welcomeKeys} />
<div
  class="customer-shell"
  class:inner-screen={view !== "menu"}
  inert={menuLoading || welcome || installOffer || !!sheetItem}
>
  <header class="app-header">
    <div class="header-brand"><BowlMark/><div><strong>Maurya Bhojnalaya</strong><small>घर जैसा स्वाद</small></div></div>
    <div class="header-actions">
      {#if !installed}<button class="install-header-button" onclick={() => (installOffer = true)} aria-label={hindi ? "ऐप इंस्टॉल करें" : "Install app"} title={hindi ? "ऐप इंस्टॉल करें" : "Install app"}><Icon name="download" size={19}/></button>{/if}
      <button class="language-toggle" onclick={()=>hindi=!hindi} aria-label="Change language"><span class:active={hindi}>हिंदी</span><span class:active={!hindi}>EN</span></button>
    </div>
  </header>
  <main class="main-wrap">
    {#if !menuOnly && (!online || !connected)}<div class="connection-note">
        <Icon name="wifi" size={17} />{!online
          ? "You’re offline. Browse the saved menu; reconnect to place an order."
          : "Connecting to the kitchen… Menu browsing is available."}
      </div>{/if}
    {#if currentOrder && view !== "confirmed"}<button
        class="tracking-banner"
        onclick={() => (view = "confirmed")}
      >
        <Icon name="clock" size={18} /><span>
          Your order {currentOrder.token} · {currentOrder.status === "pending"
            ? "Awaiting confirmation"
            : currentOrder.status}
        </span><span>View status <Icon name="chevron" size={15} /></span>
      </button>{/if}
    {#if view === "menu" || view === "order"}
      <div class="dine-banner"><div><strong>♧ {hindi ? "यहीं बैठकर खाने की सुविधा" : "Dine-in only"}</strong><p>♧ {hindi ? "पार्सल सुविधा जल्द आएगी" : "Parcel service coming soon"}</p></div><a href="/" class="price-list-link"><Icon name="back" size={17}/><span>{hindi ? "मूल्य सूची" : "Price list"}</span></a></div>
      {#if view === "menu" && !menuOnly && settings.ordering}<button class="start-order" onclick={()=>{view="order";window.scrollTo(0,0)}}><Icon name="bag" size={21}/><span><strong>{hindi ? "ऑर्डर शुरू करें" : "Start your order"}</strong><small>{hindi ? "साइज़ और मात्रा चुनें" : "Choose sizes and quantities"}</small></span><Icon name="chevron" size={20}/></button>{/if}
      {#if !menuOnly && !settings.ordering}<p class="connection-note" role="status">{hindi ? "अभी ऑनलाइन ऑर्डर बंद हैं। मेन्यू देखें और ऑर्डर के लिए काउंटर पर पूछें।" : "Online ordering is closed. Browse the menu and ask at the counter to order."}</p>{/if}
      {#if menuOnly}<p class="connection-note">{hindi ? "यह मेन्यू देखने के लिए है। कीमत और उपलब्धता की पुष्टि काउंटर पर करें।" : "Browse the menu. Please confirm prices and availability at the counter."}</p>{/if}
      <div class="menu-heading"><h1>{view === "menu" ? (hindi ? "आज का मेन्यू" : "Today's menu") : (hindi ? "अपना ऑर्डर चुनें" : "Choose your order")}</h1><p>{view === "order" ? (hindi ? "जिस खाने को ऑर्डर करना है, उस पर दबाएं।" : "Tap a dish to choose portions and quantity.") : (hindi ? "खाना और कीमतें देखें" : "Explore dishes and prices")}</p></div>
      <label class="menu-search"><Icon name="search" size={18}/><input bind:value={search} placeholder={hindi ? "मेन्यू में खोजें" : "Search menu"} aria-label={hindi ? "मेन्यू में खोजें" : "Search menu"}/></label>
      <nav class="visual-categories" aria-label="Food categories">
        {#each categories as cat}<button class:active={category===cat} aria-pressed={category===cat} onclick={()=>category=cat}>
          <span>{hindi ? (cat === "Dal & Sabji" ? "दाल-सब्जी" : cat === "Drinks" ? "पेय" : categoryHindi[cat]) : cat === "Dal & Sabji" ? "Dal & veg" : cat}</span>
        </button>{/each}
      </nav>
      {#if view === "order" && count > 0}<div class="order-cart-summary"><span>{count} {hindi ? "आइटम" : "items"} · <strong>{money(total)}</strong></span><button onclick={()=>{view="cart";window.scrollTo(0,0)}}>{hindi ? "कार्ट देखें" : "View cart"}<Icon name="chevron" size={17}/></button></div>{/if}
      <section class="food-list" aria-label="Food menu">
        {#each filtered as item}
          <article class="food-card" class:order-card={view === "order"}>
            <img class="food-photo" src={item.image} alt="" width="80" height="80" loading="lazy"/>
            <div class="food-title"><h2>{hindi ? item.hindi : item.name}</h2><p>{hindi ? item.name : item.hindi}</p></div>
            <div class="browse-prices">{#each item.variants as variant}<div><span>{portionName(variant.name)}</span><strong>{money(variant.price)}</strong></div>{/each}</div>
            {#if view === "order"}<div class="order-card-meta">{#if cart.some(l=>l.itemId===item.id)}<span>×{cart.filter(l=>l.itemId===item.id).reduce((sum,l)=>sum+l.quantity,0)}</span>{/if}<Icon name="chevron" size={18}/></div><button class="food-card-hit" aria-label={(hindi ? item.hindi : item.name) + (hindi ? " ऑर्डर करें" : " choose portions")} onclick={(event)=>openItem(item,event.currentTarget)}></button>{/if}
          </article>
        {/each}
        {#if !filtered.length}<p class="empty-order-note">{hindi ? "इस श्रेणी में अभी खाना उपलब्ध नहीं है।" : "No dishes in this category yet."}</p>{/if}
      </section>
    {:else if view === "cart" || view === "checkout"}
      <button class="back-button" onclick={() => (view = view === "checkout" ? "cart" : "order")}>
        <Icon name="back" size={18} /> {view === "checkout" ? (hindi ? "कार्ट पर वापस जाएँ" : "Back to cart") : (hindi ? "ऑर्डर पर वापस जाएँ" : "Back to order")}
      </button>
      <div class="checkout-heading">
        <div class="eyebrow">JUST ONE MORE THING</div>
        <h1>{hindi ? "आपका ऑर्डर" : "Your order"}</h1>
        <p>{view === "cart" ? (hindi ? "चुने हुए साइज़ और मात्रा जाँच लें।" : "Review sizes and quantities.") : (hindi ? "ऑर्डर की जानकारी भरें।" : "Enter your order details.")}</p>
      </div>
      <form class="checkout-layout" onsubmit={submit}>
        <section class="checkout-summary">
          <h2>
            <Icon name="bag" size={22} /> {hindi ? "आपका खाना" : "Your meal"}
            <span>{cart.length} {hindi ? "आइटम" : "items"}</span>
          </h2>
          {#each cart as line, index}<div class="checkout-line">
              <img src={line.image} alt="" width="54" height="54" />
              <div>
                <strong>{hindi ? line.hindi : line.name}</strong><small>
                  {portionName(line.variant)} · {money(line.price)}
                </small>
              </div>
              <div class="line-controls">
                <strong>{money(line.price * line.quantity)}</strong>
                <div class="quantity-control">
                  <button
                    type="button"
                    aria-label={"Decrease " + line.name}
                    onclick={() => adjust(index, -1)}
                  >
                    <Icon name="minus" size={14} />
                  </button><b>{line.quantity}</b><button
                    type="button"
                    aria-label={"Increase " + line.name}
                    onclick={() => adjust(index, 1)}
                  >
                    <Icon name="plus" size={14} />
                  </button>
                </div>
              </div>
            </div>{/each}
          {#if !cart.length}<p class="empty-order-note">
              {hindi ? "आपका कार्ट खाली है।" : "Your cart is empty."} <button
                type="button"
                class="text-button"
                onclick={() => (view = "order")}
              >
                {hindi ? "ऑर्डर चुनें" : "Choose items"}
              </button>
            </p>{/if}
        </section>
        {#if view === "cart"}<button class="wine-button full" type="button" disabled={!cart.length} onclick={()=>{view="checkout";window.scrollTo(0,0)}}>{hindi ? "ऑर्डर की जानकारी भरें" : "Continue to details"} <Icon name="chevron" size={18}/></button>{:else}<section class="checkout-card">
          <h2><Icon name="user" size={21} /> {hindi ? "आपकी जानकारी" : "Order details"}</h2>
          <div class="field-grid">
            <label>
              {hindi ? "आपका नाम" : "Your name"} <em>*</em><input
                bind:value={customer}
                required
                minlength="2"
                maxlength="70"
                autocomplete="name"
                placeholder={hindi ? "यहाँ अपना नाम लिखें" : "Your name"}
              />
            </label><label>
              {hindi ? "मोबाइल नंबर" : "Mobile number"} <em>*</em>
              <div class="phone-input">
                <span>+91</span><input
                  bind:value={mobile}
                  type="tel"
                  required
                  pattern={"[6-9][0-9]{9}"}
                  maxlength="10"
                  inputmode="numeric"
                  autocomplete="tel-national"
                  placeholder={hindi ? "10 अंकों का मोबाइल नंबर" : "10-digit mobile number"}
                />
              </div>
            </label>
          </div>
          <fieldset>
            <legend>{hindi ? "यहीं बैठकर खाएं" : "Dining preference"}</legend>
            <div class="dining-options">
              {#if settings.dineIn}<button
                  type="button"
                  class:chosen={dining === "dine-in"}
                  onclick={() => (dining = "dine-in")}
                >
                  <Icon name="plate" size={25} /><span>
                    <strong>Dine In</strong><small>यहीं खाना है</small>
                  </span><i></i>
                </button>{/if}<button type="button" disabled><Icon name="parcel" size={25}/><span><strong>{hindi ? "पार्सल" : "Parcel"}</strong><small>Coming Soon…</small></span></button>
            </div>
          </fieldset>
          {#if dining === "dine-in"}<label>
              {hindi ? "टेबल / सीट" : "Table / seat"} <span class="optional">
                {settings.tableRequired ? (hindi ? "(ज़रूरी)" : "(required)") : (hindi ? "(वैकल्पिक)" : "(optional)")}
              </span><input
                bind:value={table}
                required={settings.tableRequired}
                maxlength="30"
                placeholder="e.g. Table 3"
              />
            </label>{/if}<label>
            {hindi ? "कोई खास बात" : "Special instructions"} <span class="optional">{hindi ? "(वैकल्पिक)" : "(optional)"}</span><textarea
              bind:value={note}
              maxlength="300"
              rows="2"
              placeholder="e.g. Less spicy · कम मिर्च"></textarea>
          </label>
          <div class="privacy-note">
            <Icon name="heart" size={17} />
            <p>
              {hindi ? `आपकी जानकारी सिर्फ इस ऑर्डर के लिए है। ${settings.retentionDays} दिन बाद हटा दी जाएगी।` : `Your details are used only for this order and removed after ${settings.retentionDays} days.`}
            </p>
          </div>
        </section>
        <aside class="checkout-submit">
          <div class="total-row">
            <span>{hindi ? "कुल राशि" : "Total amount"}</span><strong>{money(total)}</strong>
          </div>
          <div class="pay-counter">
            <Icon name="bag" size={18} /><span>
              Pay at the counter<br /><small>काउंटर पर भुगतान करें</small>
            </span>
          </div>
          {#if error}<p class="error" role="alert">{error}</p>{/if}<button
            class="gold-button full"
            disabled={busy || !cart.length || !online || !settings.ordering}
            type="submit"
          >
            {busy ? (hindi ? "ऑर्डर भेज रहे हैं…" : "Sending…") : (hindi ? "ऑर्डर करें" : "Place order")} · {money(total)}
            <Icon name="check" size={19} />
          </button>
          <p class="payment-note">{hindi ? "आपका ऑर्डर सीधे काउंटर पर जाएगा।" : "Your order goes straight to our counter."}</p>
        </aside>{/if}
      </form>
    {:else if currentOrder}
      <section class="confirmation">
        <div class="confirmation-mark">
          <Icon
            name={currentOrder.status === "rejected" ? "close" : "check"}
            size={40}
          />
        </div>
        <div class="eyebrow">{hindi ? "ऑर्डर करने के लिए धन्यवाद" : "THANK YOU FOR ORDERING WITH US"}</div>
        <h1>
          {currentOrder.status === "pending"
            ? (hindi ? "ऑर्डर भेज दिया गया!" : "Order received!")
            : currentOrder.status === "preparing"
              ? (hindi ? "आपका खाना बन रहा है!" : "We’re cooking for you!")
              : currentOrder.status === "completed"
                ? (hindi ? "आपका खाना तैयार है!" : "Your meal is ready!")
                : (hindi ? "ऑर्डर रद्द हुआ" : "Order cancelled")}
        </h1>
        <p>
          {currentOrder.status === "pending"
            ? (hindi ? "ऑर्डर काउंटर पर पहुँच गया है। पुष्टि का इंतज़ार करें।" : "Your order has been sent to the counter.")
            : currentOrder.status === "preparing"
              ? (hindi ? "आपका खाना बन रहा है।" : "Your meal is being prepared.")
              : currentOrder.status === "completed"
                ? (hindi ? "आपका खाना तैयार है।" : "Your meal is ready.")
                : (hindi ? "कृपया काउंटर पर बात करें।" : "Please speak to the counter.")}
        </p>
        <div class="token-box">
          <span>{hindi ? "आपका ऑर्डर टोकन" : "YOUR ORDER TOKEN"}</span><strong>
            {currentOrder.token}
          </strong><small>
            {currentOrder.dining === "dine-in"
              ? (hindi ? "यहीं खाना" : "Dine In")
              : (hindi ? "पार्सल" : "Parcel")}{currentOrder.table ? " · " + currentOrder.table : ""}
          </small>
        </div>
        {#if currentOrder.status !== "rejected"}<div
            class="status-track"
            aria-label={"Order status: " + currentOrder.status}
          >
            <span class="done">{hindi ? "मिला" : "Received"}</span><i></i><span
              class:done={currentOrder.status === "preparing" ||
                currentOrder.status === "completed"}
            >
              {hindi ? "बन रहा है" : "Preparing"}
            </span><i></i><span
              class:done={currentOrder.status === "completed"}
            >
              {hindi ? "तैयार" : "Ready"}
            </span>
          </div>{:else}<p class="cancelled-status">
            <Icon name="close" size={17} /> Order cancelled · ऑर्डर रद्द हुआ
          </p>{/if}
        <div class="confirmed-summary">
          <h3>{hindi ? "ऑर्डर विवरण" : "Order summary"} <span>{currentOrder.name}</span></h3>
          {#each currentOrder.lines as line}<div>
              <span>
                {hindi ? line.hindi : line.name} <small>({variantLabel(line.variant)}) × {line.quantity}</small>
              </span><strong>{money(line.price * line.quantity)}</strong>
            </div>{/each}
          <div class="total-row">
            <span>{hindi ? "कुल राशि" : "Total amount"}</span><strong>
              {money(currentOrder.total)}
            </strong>
          </div>
        </div>
        <p class="payment-note">{hindi ? "काउंटर पर भुगतान करें" : "Pay at the counter"}</p>
        <button class="wine-button full" onclick={() => (view = "menu")}>
          <Icon name="home" size={19} /> {hindi ? "मेन्यू पर वापस जाएँ" : "Back to menu"}
        </button>
      </section>
    {/if}
  </main>
  <nav class="bottom-nav" aria-label="Main navigation"><button class:active={view==="menu"} onclick={()=>{view="menu";window.scrollTo(0,0);}}><Icon name="bowl" size={22}/>{hindi ? "मेन्यू" : "Menu"}</button><button class:active={view==="order"} onclick={()=>{view="order";window.scrollTo(0,0);}}><Icon name="plus" size={22}/>{hindi ? "ऑर्डर" : "Order"}</button><button class:active={view==="cart" || view==="checkout"} onclick={()=>{view="cart";window.scrollTo(0,0);}}><Icon name="bag" size={22}/>{hindi ? "कार्ट" : "Cart"}{count ? ' ('+count+')' : ""}</button></nav>

</div>
{#if sheetItem}
  {@const item = sheetItem}
  <div class="item-sheet-overlay">
    <button class="item-sheet-scrim" aria-label={hindi ? "आइटम बंद करें" : "Close item"} onclick={()=>closeItem()}></button>
    <div class="item-sheet" role="dialog" aria-modal="true" aria-labelledby="item-sheet-title">
      <div class="item-sheet-handle" aria-hidden="true"></div>
      <div class="item-sheet-content">
        <div class="item-sheet-heading"><img src={item.image} alt="" width="64" height="64"/><div><h2 id="item-sheet-title">{hindi ? item.hindi : item.name}</h2><p>{hindi ? item.name : item.hindi}</p></div><button bind:this={sheetCloseButton} class="item-sheet-close" aria-label={hindi ? "बंद करें" : "Close"} onclick={()=>closeItem()}><Icon name="close" size={18}/></button></div>
        <div class="sheet-section">
          <h3>{item.variants.length === 1 ? (hindi ? "कीमत" : "Price") : (hindi ? "कितना खाना चाहिए?" : "Choose a portion")}</h3>
          {#if item.variants.length > 1}<div class="sheet-portions">{#each item.variants as variant}<button class:selected={chosen(item)===variant.name} aria-pressed={chosen(item)===variant.name} onclick={()=>selected[item.id]=variant.name}><span>{portionName(variant.name)}</span><strong>{money(variant.price)}</strong>{#if cart.find(l=>l.itemId===item.id && l.variant===variant.name)?.quantity}<small>×{cart.find(l=>l.itemId===item.id && l.variant===variant.name)?.quantity}</small>{/if}</button>{/each}</div>
          {:else}<p class="sheet-piece-price">{portionName(item.variants[0].name)} · {money(item.variants[0].price)}</p>{/if}
        </div>
        <div class="sheet-quantity"><div><h3>{hindi ? "मात्रा चुनें" : "Quantity"}</h3><p>{chosen(item) ? `${portionName(chosen(item))} · ${money(item.variants.find(v=>v.name===chosen(item))?.price || 0)}` : (hindi ? "पहले साइज़ चुनें" : "Choose a portion first")}</p></div><div class="sheet-stepper"><button aria-label={hindi ? "मात्रा घटाएं" : "Decrease quantity"} disabled={!chosen(item) || itemQuantity(item)===0} onclick={()=>changeItem(item,-1)}><Icon name="minus" size={21}/></button><strong>{chosen(item) ? itemQuantity(item) : 0}</strong><button aria-label={hindi ? "मात्रा बढ़ाएं" : "Increase quantity"} disabled={!chosen(item) || !settings.ordering} onclick={()=>changeItem(item,1)}><Icon name="plus" size={21}/></button></div></div>
        {#if cart.some(l=>l.itemId===item.id)}<div class="sheet-selected"><h3>{hindi ? "चुने हुए भाग" : "Selected portions"}</h3>{#each cart.filter(l=>l.itemId===item.id) as line}<div><span>{portionName(line.variant)} × {line.quantity}</span><strong>{money(line.price*line.quantity)}</strong></div>{/each}</div>{/if}
      </div>
      <div class="item-sheet-footer"><div><span>{hindi ? "कुल राशि" : "Item total"}</span><strong>{money(cart.filter(l=>l.itemId===item.id).reduce((sum,l)=>sum+l.price*l.quantity,0))}</strong></div><button class="sheet-done" onclick={()=>closeItem()}><Icon name="check" size={18}/>{hindi ? "हो गया" : "Done"}</button></div>
    </div>
  </div>
{/if}
{#if welcome}<div class="welcome-overlay">
    <div
      class="welcome-card"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
    >
      <button
        class="welcome-close"
        aria-label="Close welcome"
        onclick={dismiss}
      >
        <Icon name="close" size={18} />
      </button>
      <div class="welcome-inner">
        <BowlMark />
        <p class="welcome-to">Welcome to</p>
        <h2 id="welcome-title">Maurya Dhaba</h2>
        <p class="welcome-hindi">घर जैसा स्वाद</p>
        <p class="welcome-copy">
          {hindi
            ? "आपका स्वागत है! अपना पसंदीदा खाना चुनें और ताज़ा भोजन का आनंद लें।"
            : "Welcome! Explore our menu and enjoy freshly prepared food."}
        </p>
        <div class="welcome-languages">
          <button class:chosen={hindi} onclick={() => (hindi = true)}>हिंदी</button><button class:chosen={!hindi} onclick={() => (hindi = false)}>English</button>
        </div>
        <button bind:this={dismissButton} class="gold-button" onclick={dismiss}>
          {hindi ? "मेन्यू देखें →" : "View menu →"}
        </button>
      </div>
    </div>
  </div>{/if}
{#if installOffer && !welcome}<div class="install-overlay">
  <div class="install-card" role="dialog" aria-modal="true" aria-labelledby="install-title">
    <button class="install-close" aria-label={hindi ? "बंद करें" : "Close"} onclick={dismissInstall}><Icon name="close" size={18}/></button>
    <img src="/icon-192.png" alt="" width="64" height="64" />
    <h2 id="install-title">{hindi ? "Maurya Bhojnalaya ऐप इंस्टॉल करें" : "Install Maurya Bhojnalaya"}</h2>
    <p>{hindi ? "मेन्यू और ऑर्डर अपने फोन की होम स्क्रीन से खोलें।" : "Open the menu and place orders from your home screen."}</p>
    {#if ios && !installPrompt}<p class="install-instructions">{hindi ? "Safari में Share दबाएँ, फिर ‘Add to Home Screen’ चुनें।" : "In Safari, tap Share, then Add to Home Screen."}</p>
    {:else if !installPrompt}<p class="install-instructions">{hindi ? "ब्राउज़र मेन्यू में ‘Install app’ या ‘Add to Home screen’ चुनें।" : "Use your browser menu and choose Install app or Add to Home screen."}</p>{/if}
    {#if installPrompt}<button bind:this={installButton} class="install-primary" onclick={installApp}>{hindi ? "ऐप इंस्टॉल करें" : "Install app"}</button>
    {:else}<button bind:this={installButton} class="install-primary" onclick={dismissInstall}>{hindi ? "ठीक है" : "Got it"}</button>{/if}
    <button class="install-later" onclick={dismissInstall}>{hindi ? "अभी नहीं" : "Not now"}</button>
  </div>
</div>{/if}
{#if notice}<div class="toast" role="status">
    <Icon name="check" size={18} />{notice}
  </div>{/if}
{#if menuLoading}<div class="customer-loading" role="status" aria-live="polite">
  <div class="customer-loading-spinner" aria-hidden="true"></div>
  <strong>{hindi ? "मेन्यू खुल रहा है…" : "Loading menu…"}</strong>
</div>{/if}
