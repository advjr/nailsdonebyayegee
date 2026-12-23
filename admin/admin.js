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
    server_error: "Something went wrong on the database side. Try again."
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

  /* ---------- Start ---------- */
  if (getSession()) showApp(); else showLogin(EP ? "" : ERRORS.no_endpoint);
})();
