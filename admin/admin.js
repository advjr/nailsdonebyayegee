/* Nails Done by Ayegee · Studio dashboard (/admin)

   Security notes
   - The password is never stored in this page or in the site's code. It is
     sent once to the Google Apps Script, which checks it against a value only
     the Sheet owner can see, and returns a signed session token.
   - Only that token is kept on this device (localStorage), and it expires.
   - Every piece of customer text is escaped before it is shown. */
(function () {
  "use strict";

  const C = window.BOOKING_CONFIG || {};
  const EP = C.bookingEndpoint;
  const CUR = C.currency || "₱";
  const STATUSES = ["Pending", "Confirmed", "Done", "Cancelled", "No-show"];
  const TOKEN_KEY = "ndba_admin_session";
  const STRIP_DAYS = 14;

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => CUR + Number(n || 0).toLocaleString("en-PH");
  const slug = (s) => String(s).toLowerCase().replace(/[^a-z]+/g, "-");

  /* ---------- Dates ---------- */
  const pad = (n) => String(n).padStart(2, "0");
  const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fromISO = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (iso, n) => { const d = fromISO(iso); d.setDate(d.getDate() + n); return toISO(d); };
  const localToday = () => toISO(new Date());
  const niceDate = (iso, opts) => fromISO(iso).toLocaleDateString("en-PH", opts || { weekday: "short", month: "short", day: "numeric" });
  const niceTime = (t) => {
    if (!/^\d{2}:\d{2}$/.test(t)) return t || "No time";
    const [h, m] = t.split(":").map(Number);
    return `${((h + 11) % 12) + 1}:${pad(m)} ${h >= 12 ? "PM" : "AM"}`;
  };

  /* ---------- State ---------- */
  const state = {
    view: "day",
    date: localToday(),
    today: localToday(),
    counts: {},
    items: { day: [], pending: [], search: [] },
    q: "",
    loading: false
  };

  /* ---------- Session ---------- */
  function getSession() {
    try {
      const s = JSON.parse(localStorage.getItem(TOKEN_KEY) || "null");
      if (s && s.token && s.expires > Date.now()) return s;
    } catch (_) { /* ignore */ }
    localStorage.removeItem(TOKEN_KEY);
    return null;
  }
  const setSession = (token, expires) => localStorage.setItem(TOKEN_KEY, JSON.stringify({ token, expires }));
  const clearSession = () => localStorage.removeItem(TOKEN_KEY);

  /* ---------- API ---------- */
  async function api(payload) {
    if (!EP) { const e = new Error("no_endpoint"); e.code = "no_endpoint"; throw e; }
    let res;
    try {
      res = await fetch(EP, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },   // simple request: no CORS preflight
        body: JSON.stringify(payload),
        cache: "no-store",
        credentials: "omit"
      });
    } catch (_) { const e = new Error("network"); e.code = "network"; throw e; }
    const data = await res.json().catch(() => null);
    if (!data) { const e = new Error("bad_response"); e.code = "bad_response"; throw e; }
    if (!data.ok) { const e = new Error(data.error); e.code = data.error; throw e; }
    return data;
  }
  async function authed(payload) {
    const s = getSession();
    if (!s) { signOut("Please sign in again."); throw Object.assign(new Error("unauthorized"), { code: "unauthorized" }); }
    try {
      return await api({ ...payload, token: s.token });
    } catch (e) {
      if (e.code === "unauthorized") signOut("Your session ended. Please sign in again.");
      throw e;
    }
  }
  const ERRORS = {
    wrong_password: "That password didn't match. Please try again.",
    locked: "Too many tries. Sign-in is paused for 15 minutes.",
    not_configured: "The booking database isn't set up yet. Run setup and add the password first.",
    no_endpoint: "The booking database link is missing. Add it to js/config.js.",
    network: "Can't reach the booking database. Check your connection.",
    bad_response: "The booking database sent an unexpected reply. Try again in a moment.",
    not_found: "That booking was not found. It may have been deleted from the Sheet.",
    server_error: "Something went wrong on the database side. Try again.",
    push_not_configured: "Alerts aren't set up on the server yet: the PUSH_SECRET setting is missing.",
    push_failed: "The alert couldn't be sent. Try again in a moment.",
    invalid_subscription: "This device's alert setup looks broken. Turn alerts off and on again.",
    device_not_found: "This device isn't registered for alerts. Turn alerts off and on again."
  };
  const errText = (e) => ERRORS[e && e.code] || "Something went wrong. Try again.";

  /* ---------- Views: sign in / dashboard ---------- */
  function showLogin(msg) {
    $("#appView").hidden = true;
    $("#loginView").hidden = false;
    const err = $("#loginError");
    err.hidden = !msg;
    err.textContent = msg || "";
    $("#pw").value = "";
    setTimeout(() => $("#pw").focus(), 50);
  }
  function showApp() {
    $("#loginView").hidden = true;
    $("#appView").hidden = false;
    $("#pw").value = "";
    setView(state.view);
    if (typeof renderAlerts === "function") { renderAlerts(); syncAlerts(); }
  }
  function signOut(msg) {
    clearSession();
    state.items = { day: [], pending: [], search: [] };
    ["#dayList", "#pendingList", "#searchList", "#strip", "#daySummary"].forEach((s) => ($(s).innerHTML = ""));
    showLogin(msg);
  }

  $("#pwToggle").addEventListener("click", () => {
    const input = $("#pw"), show = input.type === "password";
    input.type = show ? "text" : "password";
    $("#pwToggle").textContent = show ? "Hide" : "Show";
    $("#pwToggle").setAttribute("aria-pressed", String(show));
    input.focus();
  });

  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pw = $("#pw").value;
    const err = $("#loginError");
    if (!pw) { err.hidden = false; err.textContent = "Enter your password."; return; }
    const btn = $("#loginBtn");
    btn.disabled = true; btn.textContent = "Signing in...";
    err.hidden = true;
    try {
      const data = await api({ action: "login", password: pw });
      setSession(data.token, data.expires);
      $("#pw").type = "password";
      $("#pwToggle").textContent = "Show";
      showApp();
    } catch (ex) {
      err.hidden = false;
      err.textContent = errText(ex);
      $("#pw").select();
    } finally {
      btn.disabled = false; btn.textContent = "See my bookings";
    }
  });
  $("#logoutBtn").addEventListener("click", () => signOut(""));

  /* ---------- Tabs ---------- */
  function setView(view) {
    state.view = view;
    $$(".tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.view === view)));
    $("#dayPanel").hidden = view !== "day";
    $("#pendingPanel").hidden = view !== "pending";
    $("#searchPanel").hidden = view !== "search";
    if (view === "search") { render(); setTimeout(() => $("#q").focus(), 30); }
    else load();
  }
  $$(".tab").forEach((t) => t.addEventListener("click", () => setView(t.dataset.view)));
  $(".tabs").addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const tabs = $$(".tab"), i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
    next.focus(); next.click();
  });

  /* ---------- Loading ---------- */
  let loadSeq = 0;
  async function load(opts = {}) {
    const view = state.view;
    if (view === "search" && state.q.length < 2) return render();
    const seq = ++loadSeq;
    if (!opts.quiet) showSkeleton(view);
    spin(true);
    try {
      const payload = { action: "list", view };
      if (view === "day") payload.date = state.date;
      if (view === "search") payload.q = state.q;
      const data = await authed(payload);
      if (seq !== loadSeq) return;   // a newer request has replaced this one
      state.today = data.today || state.today;
      state.counts = data.counts || {};
      state.items[view] = data.bookings || [];
      setBadge(data.pendingCount || 0);
      if (opts.quiet && hasUnsavedNote()) return;   // don't wipe a note she's still typing
      render({ quiet: opts.quiet });
    } catch (e) {
      if (seq !== loadSeq || e.code === "unauthorized") return;
      listEl(view).innerHTML = emptyHTML("Couldn't load bookings", errText(e));
      toast(errText(e));
    } finally {
      if (seq === loadSeq) spin(false);
    }
  }
  function hasUnsavedNote() {
    return $$(".bk textarea").some((t) => {
      const b = findItem(t.closest(".bk").dataset.ref);
      return document.activeElement === t || (b && t.value !== b.adminNotes);
    });
  }
  const listEl = (view) => $(view === "day" ? "#dayList" : view === "pending" ? "#pendingList" : "#searchList");
  function showSkeleton(view) {
    listEl(view).innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
    if (view === "day") { $("#daySummary").innerHTML = ""; renderDayHeader(); }
  }
  function spin(on) { $("#refreshBtn").classList.toggle("is-spinning", on); }
  function setBadge(n) { const b = $("#pendingBadge"); b.hidden = !n; b.textContent = n; }
  $("#refreshBtn").addEventListener("click", () => load());

  /* ---------- Render ---------- */
  // quiet: a background refresh. Keep her scroll position and skip the entrance animation.
  function render(opts = {}) {
    const y = window.scrollY;
    $(".main").classList.toggle("calm", !!opts.quiet);
    renderView();
    if (opts.quiet) window.scrollTo(0, y);
  }
  function renderView() {
    if (state.view === "day") renderDay();
    if (state.view === "pending") renderGrouped(state.items.pending, "#pendingList",
      ["All caught up", "No bookings are waiting for a deposit check."]);
    if (state.view === "search") {
      if (state.q.length < 2) $("#searchList").innerHTML = emptyHTML("Search all bookings", "Type at least 2 letters of a name, phone number or reference.");
      else renderGrouped(state.items.search, "#searchList", ["No matches", `Nothing found for "${state.q}".`]);
    }
  }

  function renderDayHeader() {
    const d = state.date, t = state.today;
    const rel = d === t ? "Today" : d === addDays(t, 1) ? "Tomorrow" : d === addDays(t, -1) ? "Yesterday" : niceDate(d, { weekday: "long" });
    $("#dayRel").textContent = rel;
    $("#dayLabel").textContent = niceDate(d, { month: "long", day: "numeric", year: "numeric" });
    $("#dayInput").value = d;

    // Two-week strip starting today (or the chosen day if it's in the past)
    const start = d < t ? d : t;
    let html = "";
    for (let i = 0; i < STRIP_DAYS; i++) {
      const iso = addDays(start, i), n = state.counts[iso] || 0, dt = fromISO(iso);
      html += `<button type="button" class="day-chip${n ? " has-bookings" : ""}" data-date="${iso}" aria-pressed="${iso === d}"
        aria-label="${esc(niceDate(iso, { weekday: "long", month: "long", day: "numeric" }))}, ${n} booking${n === 1 ? "" : "s"}">
        <span class="dc-wd">${esc(dt.toLocaleDateString("en-PH", { weekday: "short" }))}</span>
        <span class="dc-d">${dt.getDate()}</span>
        <span class="dc-n">${n ? n + " bkg" : ""}</span></button>`;
    }
    const strip = $("#strip");
    strip.innerHTML = html;
    // Scroll the strip sideways to the chosen day. (Never scrollIntoView: that also scrolls the page.)
    const sel = $('.day-chip[aria-pressed="true"]', strip);
    if (sel) {
      const s = strip.getBoundingClientRect(), c = sel.getBoundingClientRect();
      if (c.left < s.left || c.right > s.right) strip.scrollLeft += c.left - s.left - 8;
    }
  }

  function renderDay() {
    renderDayHeader();
    renderDaySummary();
    const items = state.items.day;
    $("#dayList").innerHTML = items.length
      ? items.map((b, i) => cardHTML(b, i, false)).join("")
      : emptyHTML("No bookings this day", "Enjoy the free time, or use the arrows to check another day.");
  }

  function renderDaySummary() {
    const items = state.items.day;
    const live = items.filter((b) => b.status !== "Cancelled" && b.status !== "No-show");
    const total = live.reduce((t, b) => t + b.total, 0);
    const deposits = live.reduce((t, b) => t + b.deposit, 0);
    const balance = items.filter((b) => b.status === "Confirmed" || b.status === "Pending").reduce((t, b) => t + b.balance, 0);
    $("#daySummary").innerHTML = items.length
      ? `<span><strong>${live.length}</strong>appointment${live.length === 1 ? "" : "s"}</span>
         <span><strong>${money(total)}</strong>est. total</span>
         <span><strong>${money(balance)}</strong>to collect</span>
         <span><strong>${money(deposits)}</strong>deposits</span>`
      : "";
  }

  function renderGrouped(items, sel, empty) {
    if (!items.length) { $(sel).innerHTML = emptyHTML(empty[0], empty[1]); return; }
    let html = "", last = "", i = 0;
    items.forEach((b) => {
      if (b.date !== last) {
        last = b.date;
        html += `<p class="group-date" style="--i:${i++}">${esc(b.date ? niceDate(b.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" }) : "No date")}</p>`;
      }
      html += cardHTML(b, i++, true);
    });
    $(sel).innerHTML = html;
  }

  function cardHTML(b, i, showDate) {
    const s = slug(b.status);
    const digits = b.phone.replace(/[^\d+]/g, "");
    const intl = digits.startsWith("0") ? "+63" + digits.slice(1) : digits;
    const statusBtns = STATUSES.map((st) =>
      `<button type="button" class="st s-${slug(st)}" data-status="${st}" aria-pressed="${st === b.status}">${st}</button>`).join("");
    return `<article class="bk s-${s}" data-ref="${esc(b.reference)}" style="--i:${Math.min(i, 8)}">
      <div class="bk-head">
        <div class="bk-time">${showDate ? `<small>${esc(niceDate(b.date))}</small>` : ""}${esc(niceTime(b.time))}</div>
        <span class="pill s-${s}">${esc(b.status)}</span>
      </div>
      <h3 class="bk-name">${esc(b.name || "No name")}</h3>
      <p class="bk-meta">${esc(b.reference)} · ${b.guests} guest${b.guests === 1 ? "" : "s"}${b.bookedAt ? " · booked " + esc(b.bookedAt) : ""}</p>
      ${b.services ? `<p class="bk-services">${esc(b.services)}</p>` : ""}
      ${b.addons ? `<p class="bk-addons">+ ${esc(b.addons)}</p>` : ""}
      <dl class="bk-money">
        <div><dt>Total</dt><dd>${money(b.total)}</dd></div>
        <div><dt>Deposit</dt><dd>${money(b.deposit)}</dd></div>
        <div><dt>Balance</dt><dd>${money(b.balance)}</dd></div>
      </dl>
      <p class="bk-pay">${esc(b.paymentMethod || "Payment")} ref: <code>${esc(b.paymentRef || "none given")}</code></p>
      ${b.clientNotes ? `<p class="bk-notes"><b>Client note</b>${esc(b.clientNotes)}</p>` : ""}
      <div class="bk-contact">
        ${digits ? `<a href="tel:${esc(intl)}">Call ${esc(b.phone)}</a><a href="sms:${esc(intl)}">Text</a>` : ""}
        <button type="button" data-copy>Copy details</button>
      </div>
      <div class="bk-status">
        <p class="bk-status-label">Status</p>
        <div class="st-row" role="group" aria-label="Set status for ${esc(b.name)}">${statusBtns}</div>
      </div>
      <details class="bk-admin"${b.adminNotes ? " open" : ""}>
        <summary>My private notes</summary>
        <textarea aria-label="Private notes for ${esc(b.name)}" maxlength="1000" placeholder="e.g. paid balance in cash, prefers almond shape">${esc(b.adminNotes)}</textarea>
        <button type="button" class="btn btn-ghost btn-sm" data-save-note>Save note</button>
        ${b.updatedAt ? `<p class="bk-admin-saved">Last updated ${esc(b.updatedAt)}</p>` : ""}
      </details>
    </article>`;
  }
  const emptyHTML = (title, text) => `<div class="empty"><h3>${esc(title)}</h3><p>${esc(text)}</p></div>`;

  /* ---------- Card actions ---------- */
  const findItem = (ref) => {
    for (const k of Object.keys(state.items)) { const b = state.items[k].find((x) => x.reference === ref); if (b) return b; }
    return null;
  };
  function replaceItem(updated) {
    Object.keys(state.items).forEach((k) => {
      state.items[k] = state.items[k].map((x) => (x.reference === updated.reference ? updated : x));
    });
    if (updated.status !== "Pending") state.items.pending = state.items.pending.filter((x) => x.reference !== updated.reference);
  }

  // Redraw one card in place, so the page never jumps. Keeps an unsaved note and focus.
  function patchCard(card, b, opts = {}) {
    if (!card.isConnected) card = $(`.bk[data-ref="${CSS.escape(b.reference)}"]`) || card;
    const tmp = document.createElement("div");
    tmp.innerHTML = cardHTML(b, 0, state.view !== "day");
    const next = tmp.firstElementChild;
    next.classList.add("no-anim");
    if (opts.note !== undefined) {
      $("textarea", next).value = opts.note;
      if (opts.note) $(".bk-admin", next).open = true;
    }
    if ($(".bk-admin", card) && $(".bk-admin", card).open) $(".bk-admin", next).open = true;
    card.replaceWith(next);
    if (opts.focus) { const f = $(opts.focus, next); if (f) f.focus({ preventScroll: true }); }
    if (state.view === "day") {
      const i = state.items.day.findIndex((x) => x.reference === b.reference);
      if (i > -1) state.items.day[i] = b;
      renderDaySummary();
    }
    return next;
  }
  function setSaving(card, on) {
    card.classList.toggle("is-saving", on);
    $$(".st", card).forEach((x) => (x.disabled = on));
  }

  document.addEventListener("click", async (e) => {
    const chip = e.target.closest(".day-chip");
    if (chip) { goToDate(chip.dataset.date); return; }

    const card = e.target.closest(".bk");
    if (!card) return;
    const ref = card.dataset.ref, b = findItem(ref);
    if (!b) return;

    const st = e.target.closest(".st");
    if (st && st.getAttribute("aria-pressed") !== "true") {
      const status = st.dataset.status;
      if ((status === "Cancelled" || status === "No-show") &&
          !confirm(`Mark ${b.name}'s booking (${b.reference}) as ${status}?`)) return;
      // Show the new status straight away; the Sheet catches up in the background
      const before = { ...b };
      const note = $("textarea", card).value;
      let live = patchCard(card, { ...b, status }, { note, focus: `.st[data-status="${status}"]` });
      setSaving(live, true);
      try {
        const data = await authed({ action: "update", reference: ref, status });
        replaceItem(data.booking);
        live = patchCard(live, data.booking, { note: $("textarea", live).value, focus: `.st[data-status="${status}"]` });
        toast(`${b.name}: ${status}`);
        load({ quiet: true });   // refresh day counts and the Pending badge
      } catch (ex) {
        if (ex.code === "unauthorized") return;
        patchCard(live, before, { note: $("textarea", live).value });
        toast(errText(ex) + " The status was not changed.");
      }
      return;
    }

    if (e.target.closest("[data-save-note]")) {
      const btn = e.target.closest("[data-save-note]");
      const note = $("textarea", card).value;
      btn.disabled = true; btn.textContent = "Saving...";
      try {
        const data = await authed({ action: "update", reference: ref, adminNotes: note });
        replaceItem(data.booking);
        patchCard(card, data.booking, { focus: "[data-save-note]" });
        toast("Note saved.");
      } catch (ex) {
        if (ex.code !== "unauthorized") toast(errText(ex));
        btn.disabled = false; btn.textContent = "Save note";
      }
      return;
    }

    if (e.target.closest("[data-copy]")) {
      const text = [
        `${b.reference} · ${b.status}`,
        `${niceDate(b.date, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}, ${niceTime(b.time)}`,
        `${b.name} (${b.phone})`,
        b.services, b.addons ? "+ " + b.addons : "",
        `Total ${money(b.total)} · Deposit ${money(b.deposit)} · Balance ${money(b.balance)}`,
        b.paymentRef ? `${b.paymentMethod} ref ${b.paymentRef}` : ""
      ].filter(Boolean).join("\n");
      try { await navigator.clipboard.writeText(text); toast("Booking copied."); }
      catch (_) { toast("Couldn't copy on this device."); }
    }
  });

  /* ---------- Day navigation ---------- */
  function goToDate(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
    state.date = iso;
    if (state.view !== "day") setView("day"); else load();
  }
  $("#dayPrev").addEventListener("click", () => goToDate(addDays(state.date, -1)));
  $("#dayNext").addEventListener("click", () => goToDate(addDays(state.date, 1)));
  $("#dayInput").addEventListener("change", (e) => goToDate(e.target.value));

  /* ---------- Search ---------- */
  $("#searchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    state.q = $("#q").value.trim();
    load();
  });

  /* ---------- Toast ---------- */
  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 3200);
  }

  /* ---------- Keep it fresh ---------- */
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && getSession() && !$("#appView").hidden) load({ quiet: true });
  });
  setInterval(() => {
    if (!document.hidden && getSession() && !$("#appView").hidden) load({ quiet: true });
  }, 120000);

  /* ---------- Install as an app ----------
     Chrome, Edge and Android offer a one-tap install (beforeinstallprompt).
     iPhone, iPad, Mac Safari and Firefox don't, so we show the steps for that device. */
  const ua = navigator.userAgent;
  const dev = {
    ios: /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
    android: /Android/i.test(ua),
    samsung: /SamsungBrowser/i.test(ua),
    firefox: /Firefox|FxiOS/i.test(ua),
    edge: /Edg(e|A|iOS)?\//.test(ua),
    chromium: /Chrome|Chromium|CriOS/.test(ua)
  };
  dev.iosSafari = dev.ios && !/CriOS|FxiOS|EdgiOS/.test(ua);
  dev.macSafari = !dev.ios && /Macintosh/.test(ua) && /Safari/.test(ua) && !dev.chromium && !dev.firefox;
  const isInstalled = () =>
    matchMedia("(display-mode: standalone)").matches ||
    matchMedia("(display-mode: window-controls-overlay)").matches ||
    navigator.standalone === true;
  let installPrompt = null;

  const showInstall = (on) => $$("[data-install]").forEach((b) => (b.hidden = !on));
  showInstall(!isInstalled());

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();          // use our own button instead of the browser's mini bar
    installPrompt = e;
    showInstall(true);
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    showInstall(false);
    toast("Installed. Open Ayegee Studio from your home screen or apps.");
  });

  $$("[data-install]").forEach((b) => b.addEventListener("click", async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const choice = await installPrompt.userChoice.catch(() => null);
      installPrompt = null;
      if (choice && choice.outcome === "accepted") showInstall(false);
      return;
    }
    openInstallHelp();
  }));

  const SHARE = '<span class="glyph" aria-label="Share"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M12 15V3m0 0L8 7m4-4l4 4M6 11H5v10h14V11h-1"/></svg></span>';
  const DOTS = '<span class="glyph" aria-label="menu">&#8942;</span>';
  const DOTS_H = '<span class="glyph" aria-label="menu">&#8943;</span>';
  const INSTALL = '<span class="glyph" aria-label="install icon"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M4 5h16v11H4zM8 20h8M12 8v5m0 0l-2-2m2 2l2-2"/></svg></span>';

  function installGuide() {
    if (dev.ios) return {
      device: "iPhone and iPad",
      steps: dev.iosSafari
        ? [`Tap the Share button ${SHARE} at the bottom of Safari (top right on iPad).`,
           "Scroll down and tap <strong>Add to Home Screen</strong>.",
           "Tap <strong>Add</strong>. Ayegee Studio appears on your home screen."]
        : [`Tap the Share button ${SHARE} next to the address bar.`,
           "Tap <strong>Add to Home Screen</strong> (you may need to tap <strong>More</strong> first).",
           "Tap <strong>Add</strong>. If you don't see the option, open this page in Safari instead."],
      note: "Opening it from the home screen the first time, you'll sign in once. iPhone keeps the app separate from Safari."
    };
    if (dev.macSafari) return {
      device: "Mac · Safari",
      steps: ["In the menu bar, click <strong>File</strong>.",
              "Click <strong>Add to Dock</strong>.",
              "Click <strong>Add</strong>. Ayegee Studio opens from your Dock like any app."],
      note: "Needs macOS Sonoma or newer. On older Macs, open this page in Chrome or Edge and click Install app."
    };
    if (dev.android && dev.samsung) return {
      device: "Android · Samsung Internet",
      steps: ["Tap the menu <strong>&#8801;</strong> at the bottom right.",
              "Tap <strong>Add page to</strong>, then <strong>Home screen</strong>.",
              "Tap <strong>Add</strong>."]
    };
    if (dev.android) return {
      device: dev.firefox ? "Android · Firefox" : "Android",
      steps: [`Tap the menu ${DOTS} at the top right.`,
              "Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.",
              "Tap <strong>Install</strong>. Ayegee Studio appears with your other apps."]
    };
    if (dev.firefox) return {
      device: "Firefox",
      steps: ["Firefox on computers can't install web apps.",
              "Open <strong>nailsdonebyayegee.vercel.app/admin</strong> in Chrome or Edge.",
              "Click <strong>Install app</strong> at the top of the dashboard."]
    };
    if (dev.edge) return {
      device: "Microsoft Edge",
      steps: [`Click the menu ${DOTS_H} at the top right.`,
              "Choose <strong>Apps</strong>, then <strong>Install this site as an app</strong>.",
              "Click <strong>Install</strong>. It opens in its own window and can be pinned to the taskbar."],
      note: "Don't see it? It may already be installed. Check Apps in the Edge menu."
    };
    return {
      device: "Chrome",
      steps: [`Click the install icon ${INSTALL} at the right end of the address bar.`,
              `Or open the menu ${DOTS}, choose <strong>Cast, save and share</strong>, then <strong>Install page as app</strong>.`,
              "Click <strong>Install</strong>. It opens in its own window and can be pinned to the taskbar or Dock."],
      note: "Don't see it? It may already be installed. Look for Ayegee Studio in your apps."
    };
  }

  const sheet = $("#installSheet");
  function openInstallHelp() {
    const g = installGuide();
    $("#installDevice").textContent = "Install on " + g.device;
    $("#installSteps").innerHTML = g.steps.map((s) => `<li>${s}</li>`).join("");   // fixed text only, no user data
    $("#installNote").hidden = !g.note;
    $("#installNote").textContent = g.note || "";
    if (sheet.showModal) sheet.showModal(); else sheet.setAttribute("open", "");
  }
  const closeSheet = () => (sheet.close ? sheet.close() : sheet.removeAttribute("open"));
  $("#installClose").addEventListener("click", closeSheet);
  sheet.addEventListener("click", (e) => { if (e.target === sheet) closeSheet(); });   // tap outside to close

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/admin/sw.js", { scope: "/admin" }).catch(() => { /* app still works as a website */ });
    });
    // Messages from the service worker: a booking alert arrived, or an alert was tapped
    navigator.serviceWorker.addEventListener("message", (e) => {
      const m = e.data || {};
      if (m.type === "booking" && getSession() && !$("#appView").hidden) { toast(m.title); load({ quiet: true }); }
      if (m.type === "open" && m.url) location.href = m.url;
    });
  }

  /* ---------- Booking alerts (Web Push) ----------
     The browser asks "Allow notifications?" once. Each device that allows it is saved
     in the Sheet's Devices tab, and gets a notification for every new booking. */
  const PUSH_KEY = C.pushPublicKey;
  const LATER_KEY = "ndba_alerts_later";
  const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && !!PUSH_KEY;
  const deviceLabel = () => {
    const ipad = /iPad/.test(ua) || (dev.ios && /Macintosh/.test(ua));
    const os = dev.ios ? (ipad ? "iPad" : "iPhone") : dev.android ? "Android" : /Windows/.test(ua) ? "Windows" : /Macintosh/.test(ua) ? "Mac" : "Computer";
    const br = dev.edge ? "Edge" : dev.samsung ? "Samsung Internet" : dev.firefox ? "Firefox" : (dev.macSafari || dev.iosSafari) ? "Safari" : dev.chromium ? "Chrome" : "";
    return os + (isInstalled() ? " · app" : br ? " · " + br : "");
  };
  const b64ToBytes = (s) => {
    const raw = atob((s + "=".repeat((4 - (s.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
  };
  const sameKey = (sub, key) => {
    const k = sub.options && sub.options.applicationServerKey;
    if (!k) return true;
    const a = new Uint8Array(k);
    return a.length === key.length && a.every((x, i) => x === key[i]);
  };
  function swReg() {
    return navigator.serviceWorker.getRegistration("/admin").then((r) => r || Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, rej) => setTimeout(() => rej(new Error("no_service_worker")), 8000))
    ]));
  }
  async function currentSub() {
    if (!pushSupported()) return null;
    try { const reg = await swReg(); return await reg.pushManager.getSubscription(); } catch (_) { return null; }
  }
  async function alertsState() {
    if (dev.ios && !isInstalled()) return "install";        // Apple: alerts only in the home-screen app
    if (!pushSupported()) return "unsupported";
    if (Notification.permission === "denied") return "blocked";
    if (Notification.permission === "granted" && (await currentSub())) return "on";
    return "off";
  }

  async function renderAlerts() {
    const s = await alertsState();
    const btn = $("#alertsBtn");
    btn.dataset.state = s;
    btn.setAttribute("aria-label", "Booking alerts: " + ({ on: "on", off: "off", blocked: "blocked", install: "install the app first", unsupported: "not available" }[s]));
    const later = Number(localStorage.getItem(LATER_KEY) || 0);
    const showBanner = (s === "off" || s === "install") && Date.now() - later > 7 * 86400000;
    $("#alertsBanner").hidden = !showBanner;
    if (s === "install") {
      $("#alertsBannerTitle").textContent = "Get booking alerts on your iPhone";
      $("#alertsBannerText").textContent = "Install the app first. On iPhone, alerts only work from the home screen app.";
      $("#alertsBannerOn").textContent = "Show me how";
    } else {
      $("#alertsBannerTitle").textContent = "Never miss a booking";
      $("#alertsBannerText").textContent = "Get a notification on this device the moment a client books.";
      $("#alertsBannerOn").textContent = "Turn on alerts";
    }
    return s;
  }

  async function enableAlerts(btn) {
    // requestPermission must run straight from the tap (iPhone requires it)
    const ask = Notification.requestPermission();
    if (btn) { btn.disabled = true; btn.textContent = "Turning on..."; }
    try {
      const perm = await ask;
      if (perm !== "granted") {
        toast(perm === "denied" ? "Notifications were blocked. Tap the bell to see how to allow them." : "Alerts are still off.");
        return;
      }
      const reg = await swReg();
      const key = b64ToBytes(PUSH_KEY);
      let sub = await reg.pushManager.getSubscription();
      if (sub && !sameKey(sub, key)) { await sub.unsubscribe(); sub = null; }
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      await authed({ action: "subscribe", subscription: sub.toJSON(), device: deviceLabel() });
      closeAlerts();
      toast("Booking alerts are on. Sending a test alert...");
      await sendTest(true);
    } catch (e) {
      // Our server errors have a text code; browser errors (DOMException) have a number
      if (e.code === "unauthorized") return;
      toast(typeof e.code === "string" ? errText(e)
        : "This browser couldn't set up alerts. Private or incognito windows can't receive them. Try the installed app.");
    } finally {
      if (btn) btn.disabled = false;
      renderAlerts();
    }
  }

  async function sendTest(quiet) {
    const sub = await currentSub();
    if (!sub) { toast("Alerts are off on this device."); return; }
    try {
      try {
        await authed({ action: "testPush", endpoint: sub.endpoint });
      } catch (e) {
        if (e.code !== "device_not_found") throw e;
        // The Sheet lost this device (e.g. row deleted): save it again and retry once
        await authed({ action: "subscribe", subscription: sub.toJSON(), device: deviceLabel() });
        await authed({ action: "testPush", endpoint: sub.endpoint });
      }
      toast(quiet ? "Alerts are on. A test alert is on its way." : "Test alert sent. It should arrive in a few seconds.");
    } catch (e) {
      if (e.code !== "unauthorized") toast(errText(e));
    }
  }

  async function disableAlerts() {
    const sub = await currentSub();
    try {
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe();
        await authed({ action: "unsubscribe", endpoint }).catch(() => {});
      }
      toast("Booking alerts are off on this device.");
    } finally {
      closeAlerts();
      renderAlerts();
    }
  }

  // Keep the Sheet's copy of this device fresh (browsers sometimes renew subscriptions)
  async function syncAlerts() {
    if ((await alertsState()) !== "on") return;
    const sub = await currentSub();
    if (sub) authed({ action: "subscribe", subscription: sub.toJSON(), device: deviceLabel() }).catch(() => {});
  }

  function blockedSteps() {
    if (dev.ios) return ["Open the iPhone <strong>Settings</strong> app.", "Tap <strong>Notifications</strong>, then <strong>Ayegee Studio</strong>.", "Turn on <strong>Allow Notifications</strong>, then come back here."];
    if (dev.android) return ["Long-press the <strong>Ayegee Studio</strong> icon and tap <strong>App info</strong> (or in the browser: menu, <strong>Settings</strong>, <strong>Site settings</strong>).", "Tap <strong>Notifications</strong> and switch them <strong>on</strong>.", "Come back here and tap <strong>Check again</strong>."];
    if (dev.macSafari) return ["In the menu bar, click <strong>Safari</strong>, then <strong>Settings</strong>.", "Open <strong>Websites</strong>, then <strong>Notifications</strong>.", "Set <strong>nailsdonebyayegee.vercel.app</strong> to <strong>Allow</strong>."];
    return ["Click the site settings icon at the left end of the address bar (or in the app window's title bar).", "Set <strong>Notifications</strong> to <strong>Allow</strong>.", "Reload this page, then tap the bell again."];
  }

  const alertsSheet = $("#alertsSheet");
  async function openAlerts() {
    const s = await renderAlerts();
    const actions = $("#alertsActions");
    actions.innerHTML = "";
    const addBtn = (label, cls, fn) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn " + cls; b.textContent = label;
      b.addEventListener("click", () => fn(b));
      actions.appendChild(b);
    };
    const steps = $("#alertsSteps");
    const setSteps = (list) => { steps.hidden = !list; steps.innerHTML = list ? list.map((x) => `<li>${x}</li>`).join("") : ""; };   // fixed text only
    alertsSheet.dataset.state = s;

    if (s === "on") {
      $("#alertsState").textContent = "On for this device";
      $("#alertsTitle").textContent = "You'll hear about every booking";
      $("#alertsText").textContent = `This ${deviceLabel().split(" · ")[0]} gets a notification the moment a client books. Tap it to open that day.`;
      setSteps(null);
      addBtn("Send a test alert", "btn-dark", (b) => { b.disabled = true; sendTest(false).finally(() => (b.disabled = false)); });
      addBtn("Turn off on this device", "btn-ghost", () => disableAlerts());
    } else if (s === "off") {
      $("#alertsState").textContent = "Off on this device";
      $("#alertsTitle").textContent = "Get notified when a client books";
      $("#alertsText").textContent = "Your device will ask to allow notifications. Tap Allow, and a test alert will arrive to show it works.";
      setSteps(null);
      addBtn("Turn on booking alerts", "btn-dark", (b) => enableAlerts(b));
    } else if (s === "blocked") {
      $("#alertsState").textContent = "Blocked";
      $("#alertsTitle").textContent = "Notifications are blocked here";
      $("#alertsText").textContent = "This device was set to block notifications from Ayegee Studio. To turn them back on:";
      setSteps(blockedSteps());
      addBtn("Check again", "btn-dark", () => openAlerts());
    } else if (s === "install") {
      $("#alertsState").textContent = "iPhone and iPad";
      $("#alertsTitle").textContent = "Install the app to get alerts";
      $("#alertsText").textContent = "Apple only allows booking alerts in the home screen app (iOS 16.4 or newer). It takes a few seconds:";
      setSteps(installGuide().steps.concat(["Open <strong>Ayegee Studio</strong> from your home screen, sign in, tap the bell and turn on alerts."]));
    } else {
      $("#alertsState").textContent = "Not available";
      $("#alertsTitle").textContent = "This browser can't show alerts";
      $("#alertsText").textContent = "Use Chrome or Edge on a computer, Safari on a Mac, or the installed app on your phone.";
      setSteps(null);
    }
    if (alertsSheet.showModal) alertsSheet.showModal(); else alertsSheet.setAttribute("open", "");
  }
  const closeAlerts = () => (alertsSheet.close ? alertsSheet.close() : alertsSheet.removeAttribute("open"));
  $("#alertsClose").addEventListener("click", closeAlerts);
  alertsSheet.addEventListener("click", (e) => { if (e.target === alertsSheet) closeAlerts(); });
  $("#alertsBtn").addEventListener("click", openAlerts);
  $("#alertsBannerOn").addEventListener("click", async (e) => {
    const s = $("#alertsBtn").dataset.state;
    if (s === "off") enableAlerts(e.currentTarget); else openAlerts();
  });
  $("#alertsBannerLater").addEventListener("click", () => {
    localStorage.setItem(LATER_KEY, String(Date.now()));
    $("#alertsBanner").hidden = true;
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("#appView").hidden) renderAlerts(); });

  /* ---------- Start ---------- */
  const params = new URLSearchParams(location.search);
  const startView = params.get("view");   // app shortcuts: ?view=pending
  if (["day", "pending", "search"].includes(startView)) state.view = startView;
  const startDate = params.get("date");   // booking alerts open that day: ?date=2026-12-30
  if (/^\d{4}-\d{2}-\d{2}$/.test(startDate || "")) { state.date = startDate; state.view = "day"; }
  if (getSession()) showApp(); else showLogin(EP ? "" : ERRORS.no_endpoint);
})();
