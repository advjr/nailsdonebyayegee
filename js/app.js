/* Nails Done by Ayegee · single-page booking flow
   Step 1  Your set      (one order per person, date, time)
   Step 2  Your details  (name, mobile, notes)
   Step 3  Policy popup  (must agree)
   Step 4  Payment popup (QR open for a limited time)
   Deposit = payment.reservationPercent of the estimated order total;
   the balance is paid after the service. */
(function () {
  "use strict";

  const C = window.BOOKING_CONFIG;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const money = (n) => C.currency + Number(n).toLocaleString("en-PH");
  const PCT = C.payment.reservationPercent;

  /* ---------- State: one order per person ---------- */
  const newPerson = () => ({ service: null, addons: new Set(), cat: C.categories[0].id });
  const state = { step: 1, people: [newPerson()], active: 0, date: null, time: null, name: "", phone: "", notes: "" };
  const cur = () => state.people[state.active];
  const guests = () => state.people.length;
  const personLabel = (i) => (guests() === 1 ? "Your order" : `Person ${i + 1}`);

  /* ---------- Catalogue ---------- */
  const allItems = C.categories.flatMap((c) => c.items.map((it) => ({ ...it, cat: c.id, catName: c.name })));
  const allAddons = C.addons.flatMap((g) => g.items.map((it) => ({ ...it, group: g.group, hideFor: g.hideFor })));
  const priceLabel = (it) => (it.from ? "from " : "") + money(it.price);

  /* ---------- Pricing ---------- */
  const addonsOf = (p) => allAddons.filter((a) => p.addons.has(a.id));
  const personTotal = (p) => (p.service ? p.service.price : 0) + addonsOf(p).reduce((t, a) => t + (a.amount || 0), 0);
  const orderTotal = () => state.people.reduce((t, p) => t + personTotal(p), 0);
  const reservationFee = () => Math.ceil(orderTotal() * PCT / 100);   // deposit (down payment)
  const balanceDue = () => orderTotal() - reservationFee();               // paid after the service

  /* ---------- Dates ---------- */
  const pad = (n) => String(n).padStart(2, "0");
  const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fromISO = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const lastDay = () => { const d = today0(); d.setDate(d.getDate() + C.daysAhead); return d; };
  const niceDate = (iso, long) => fromISO(iso).toLocaleDateString("en-PH", long
    ? { weekday: "short", month: "short", day: "numeric", year: "numeric" }
    : { weekday: "short", month: "short", day: "numeric" });
  const niceTime = (t) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${pad(m)} ${h >= 12 ? "PM" : "AM"}`; };
  const earliest = () => Date.now() + C.minNoticeHours * 3600000;

  // A preferred time is fine unless it is a same-day time sooner than the notice period
  function timeOk(iso, t) {
    if (!iso || !t) return true;
    const [h, m] = t.split(":").map(Number);
    const when = fromISO(iso); when.setHours(h, m, 0, 0);
    return when.getTime() >= earliest();
  }
  function dayOpen(iso) {
    const d = fromISO(iso);
    if (d < today0() || d > lastDay()) return false;
    if (C.closedWeekdays.includes(d.getDay()) || C.blockedDates.includes(iso)) return false;
    const endOfDay = fromISO(iso); endOfDay.setHours(23, 59, 0, 0);
    return endOfDay.getTime() >= earliest();          // today only while there's still time left
  }
  const noticeMsg = () => `For same-day bookings, please choose a time at least ${C.minNoticeHours} hours from now.`;

  /* ---------- Toast ---------- */
  let toastT;
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg; el.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), 3200);
  }

  /* ---------- Person tabs ---------- */
  function renderPersonTabs() {
    const box = $("#personTabs");
    box.innerHTML = "";
    state.people.forEach((p, i) => {
      const tab = document.createElement("div");
      tab.className = "person-tab";
      tab.classList.toggle("is-active", i === state.active);
      tab.classList.toggle("has-set", !!p.service);
      const main = document.createElement("button");
      main.type = "button";
      main.className = "person-main";
      main.setAttribute("role", "tab");
      main.setAttribute("aria-selected", String(i === state.active));
      main.innerHTML = `<b>${esc(personLabel(i))}</b><small>${p.service ? esc(p.service.name) : "Choose a set"}</small>`;
      main.addEventListener("click", () => switchPerson(i));
      tab.appendChild(main);
      if (guests() > 1) {
        const rm = document.createElement("button");
        rm.type = "button";
        rm.className = "person-remove";
        rm.setAttribute("aria-label", `Remove ${personLabel(i)}`);
        rm.textContent = "×";
        rm.addEventListener("click", () => removePerson(i));
        tab.appendChild(rm);
      }
      box.appendChild(tab);
    });
    if (guests() < C.maxGuests) {
      const add = document.createElement("button");
      add.type = "button";
      add.className = "person-add";
      add.textContent = "+ Add person";
      add.addEventListener("click", () => setGuests(guests() + 1, { from: "tabs" }));
      box.appendChild(add);
    }
  }
  function switchPerson(i) {
    state.active = i;
    renderOrderUI();
  }
  function removePerson(i) {
    if (guests() <= 1) return;
    state.people.splice(i, 1);
    if (state.active >= guests()) state.active = guests() - 1;
    else if (state.active > i) state.active -= 1;
    syncGuests();
  }

  /* ---------- Services: category tabs + list (for the active person) ---------- */
  const THUMB_POS = ["72% 8%", "40% 42%", "58% 22%", "30% 70%", "85% 30%", "50% 58%"];
  const THUMB_TINT = ["#F1DCDC", "#EEE3DA", "#EAD3D3", "#F3E5E0", "#E8D5D1", "#F0DFDA"];

  function renderCatTabs() {
    const box = $("#catTabs");
    box.innerHTML = "";
    C.categories.forEach((c) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "cat-tab";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(c.id === cur().cat));
      b.textContent = c.name;
      b.addEventListener("click", () => { cur().cat = c.id; renderCatTabs(); renderServiceList(); });
      box.appendChild(b);
    });
  }

  function renderServiceList() {
    const list = $("#serviceList");
    const ci = C.categories.findIndex((c) => c.id === cur().cat);
    const cat = C.categories[ci];
    list.innerHTML = "";
    cat.items.forEach((s, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "svc";
      b.dataset.id = s.id;
      b.setAttribute("role", "radio");
      b.style.animationDelay = `${i * 0.06}s`;
      const thumbStyle = s.image ? "" : `style="background-position:${THUMB_POS[(i + ci * 2) % 6]};background-color:${THUMB_TINT[(i + ci) % 6]}"`;
      b.innerHTML = `
        <span class="svc-thumb" ${thumbStyle}>${s.image ? `<img src="${esc(s.image)}" alt="${esc(s.name)} by Nails Done by Ayegee" loading="lazy">` : ""}</span>
        <span>
          <span class="svc-name">${esc(s.name)}</span>
          <span class="svc-meta">${esc(s.note || "")}</span>
        </span>
        <span class="svc-price">${s.from ? "<small>from</small>" : ""}${money(s.price)}</span>
        <span class="svc-dot" aria-hidden="true"></span>`;
      b.addEventListener("click", () => selectService(s.id));
      list.appendChild(b);
    });
    paintSelection();
  }

  function paintSelection() {
    const p = cur();
    $("#serviceList").classList.toggle("has-choice", !!p.service && p.service.cat === p.cat);
    $$(".svc").forEach((el) => {
      const on = !!p.service && el.dataset.id === p.service.id;
      el.classList.toggle("is-selected", on);
      el.setAttribute("aria-checked", String(on));
    });
    $$(".cat-tab").forEach((t, i) => t.classList.toggle("has-pick",
      !!p.service && p.service.cat === C.categories[i].id && C.categories[i].id !== p.cat));
  }

  function selectService(id) {
    cur().service = allItems.find((s) => s.id === id) || null;
    paintSelection();
    renderAddons();
    renderPersonTabs();
    updateSummary();
  }

  /* ---------- Add-ons (for the active person) ---------- */
  const groupHidden = (g, p = cur()) => !!(g.hideFor && p.service && p.service.cat === g.hideFor);

  function renderAddons() {
    const p = cur();
    allAddons.forEach((a) => { if (groupHidden(a, p)) p.addons.delete(a.id); });
    const body = $("#addonsBody");
    body.innerHTML = "";
    C.addons.forEach((g) => {
      if (groupHidden(g, p)) return;
      const wrap = document.createElement("div");
      wrap.className = "addon-group";
      wrap.innerHTML = `<p class="addon-group-title">${esc(g.group)}</p><div class="addon-chips"></div>`;
      const chips = $(".addon-chips", wrap);
      g.items.forEach((it) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "addon";
        b.setAttribute("aria-pressed", String(p.addons.has(it.id)));
        b.innerHTML = `${esc(it.name)}<small>${esc(it.price)}</small>`;
        b.addEventListener("click", () => {
          if (p.addons.has(it.id)) p.addons.delete(it.id); else p.addons.add(it.id);
          b.setAttribute("aria-pressed", String(p.addons.has(it.id)));
          updateAddonCount();
          updateSummary();
        });
        chips.appendChild(b);
      });
      body.appendChild(wrap);
    });
    updateAddonCount();
  }
  function updateAddonCount() {
    const n = cur().addons.size;
    $("#addonsCount").textContent = n;
    $("#addonsCount").hidden = n === 0;
  }
  $("#addonsToggle").addEventListener("click", () => {
    const t = $("#addonsToggle");
    const open = t.getAttribute("aria-expanded") !== "true";
    t.setAttribute("aria-expanded", String(open));
    $("#addonsBody").hidden = !open;
  });
  $("#priceNote").textContent = C.priceNote || "";

  function renderOrderUI() {
    renderPersonTabs();
    renderCatTabs();
    renderServiceList();
    renderAddons();
    updateSummary();
  }

  /* ---------- Calendar (Mon first) ---------- */
  let view = new Date(today0().getFullYear(), today0().getMonth(), 1);
  for (let i = 0; i < 3; i++) {             // start on the first month with an open day
    const y = view.getFullYear(), m = view.getMonth(), n = new Date(y, m + 1, 0).getDate();
    let any = false;
    for (let d = 1; d <= n && !any; d++) any = dayOpen(`${y}-${pad(m + 1)}-${pad(d)}`);
    if (any) break;
    view.setMonth(m + 1);
  }

  function renderCalendar() {
    const grid = $("#calGrid");
    const y = view.getFullYear(), m = view.getMonth();
    $("#calTitle").textContent = view.toLocaleDateString("en-PH", { month: "long", year: "numeric" });
    const t = today0(), L = lastDay();
    $("#calPrev").disabled = y === t.getFullYear() && m === t.getMonth();
    $("#calNext").disabled = y > L.getFullYear() || (y === L.getFullYear() && m >= L.getMonth());
    grid.innerHTML = "";
    const lead = (new Date(y, m, 1).getDay() + 6) % 7;
    for (let i = 0; i < lead; i++) grid.insertAdjacentHTML("beforeend", '<span class="cal-day is-empty"></span>');
    const todayISO = toISO(t);
    const days = new Date(y, m + 1, 0).getDate();
    for (let d = 1; d <= days; d++) {
      const iso = `${y}-${pad(m + 1)}-${pad(d)}`;
      const open = dayOpen(iso);
      const b = document.createElement("button");
      b.type = "button";
      b.className = "cal-day";
      b.textContent = d;
      b.disabled = !open;
      b.setAttribute("aria-label", niceDate(iso, true) + (open ? "" : ", unavailable"));
      if (iso === todayISO) b.classList.add("is-today");
      if (iso === state.date) { b.classList.add("is-selected"); b.setAttribute("aria-pressed", "true"); }
      b.addEventListener("click", () => {
        state.date = iso;
        if (state.time && !timeOk(iso, state.time)) {
          toast(noticeMsg());
          state.time = null;
        }
        renderCalendar(); renderTimes(); updateSummary();
      });
      grid.appendChild(b);
    }
  }
  $("#calPrev").addEventListener("click", () => { view.setMonth(view.getMonth() - 1); renderCalendar(); });
  $("#calNext").addEventListener("click", () => { view.setMonth(view.getMonth() + 1); renderCalendar(); });

  /* ---------- Preferred time (free choice) ---------- */
  const timeInput = $("#prefTime");
  function renderTimes() {
    if (timeInput.value !== (state.time || "")) timeInput.value = state.time || "";
    $(".time-field").classList.remove("is-invalid");
    renderChips();
  }
  function renderChips() {
    const box = $("#timeChips");
    const list = C.suggestedTimes || [];
    box.hidden = $("#chipsLabel").hidden = !list.length;
    box.innerHTML = "";
    list.forEach((t) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "time-chip";
      b.textContent = niceTime(t);
      const on = t === state.time;
      b.classList.toggle("is-selected", on);
      b.setAttribute("aria-pressed", String(on));
      b.disabled = !!state.date && !timeOk(state.date, t);
      b.addEventListener("click", () => { timeInput.value = t; readTime(); });
      box.appendChild(b);
    });
  }
  function readTime() {
    const t = timeInput.value;                         // "HH:MM" in 24h, or "" when cleared
    if (t && state.date && !timeOk(state.date, t)) {
      toast(noticeMsg());
      $(".time-field").classList.add("is-invalid");
      state.time = null;
    } else {
      state.time = t || null;
      $(".time-field").classList.remove("is-invalid");
    }
    renderChips();
    updateSummary();
  }
  timeInput.addEventListener("change", readTime);
  timeInput.addEventListener("input", () => { state.time = timeInput.value || null; renderChips(); updateSummary(); });

  /* ---------- Guests: each person gets their own order ---------- */
  $("#maxGuests").textContent = C.maxGuests;
  function setGuests(n, opts = {}) {
    n = Math.max(1, Math.min(C.maxGuests, n));
    const before = guests();
    while (guests() < n) state.people.push(newPerson());
    while (guests() > n) state.people.pop();
    if (n > before) {
      state.active = n - 1;               // jump to the new person's order
      if (opts.from === "stepper") {
        toast(`Person ${n} added. Choose their set.`);
        $("#personTabs").scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "center" });
      }
    }
    if (state.active >= guests()) state.active = guests() - 1;
    syncGuests();
  }
  function syncGuests() {
    $("#guestsOut").textContent = guests();
    $('#stepper [data-step="-1"]').disabled = guests() <= 1;
    $('#stepper [data-step="1"]').disabled = guests() >= C.maxGuests;
    renderOrderUI();
  }
  $("#stepper").addEventListener("click", (e) => {
    const b = e.target.closest("[data-step]");
    if (b) setGuests(guests() + Number(b.dataset.step), { from: "stepper" });
  });

  /* ---------- Summaries ---------- */
  function setSum(key, value, fallback) {
    $$(`[data-sum="${key}"]`).forEach((el) => {
      el.textContent = value || fallback;
      el.classList.toggle("is-empty", !value);
    });
  }
  function orderSumHTML() {
    const rows = state.people.map((p, i) => {
      const adds = addonsOf(p);
      const sub = p.service
        ? esc(p.service.name) + (adds.length ? ` + ${adds.length} add-on${adds.length > 1 ? "s" : ""}` : "")
        : "Choose a set";
      return `<button type="button" class="order-row${p.service ? "" : " is-missing"}" data-person="${i}">
          <span><b>${esc(personLabel(i))}</b><small>${sub}</small></span>
          <span class="amt">${p.service ? money(personTotal(p)) : ""}</span>
        </button>`;
    }).join("");
    return rows +
      `<div class="order-line"><span>Estimated total</span><strong>${money(orderTotal())}</strong></div>` +
      `<div class="order-line fee"><span>Deposit (${PCT}%)</span><strong>${money(reservationFee())}</strong></div>` +
      `<div class="order-line"><span>Balance after service (${100 - PCT}%)</span><strong>${money(balanceDue())}</strong></div>`;
  }
  function reviewHTML() {
    const rows = state.people.map((p, i) => {
      const adds = addonsOf(p);
      const v = p.service
        ? `${esc(p.service.name)} · ${money(personTotal(p))}${adds.length ? `<small>+ ${esc(adds.map((a) => a.name).join(", "))}</small>` : ""}`
        : "Not selected";
      return `<div><dt>${esc(personLabel(i))}</dt><dd>${v}</dd></div>`;
    });
    rows.push(
      `<div><dt>Date</dt><dd>${state.date ? esc(niceDate(state.date)) : "Not selected"}</dd></div>`,
      `<div><dt>Time</dt><dd>${state.time ? esc(niceTime(state.time)) : "Not selected"}</dd></div>`,
      `<div><dt>Estimated total</dt><dd>${money(orderTotal())}</dd></div>`,
      `<div><dt>Balance after service (${100 - PCT}%)</dt><dd>${money(balanceDue())}</dd></div>`,
      `<div class="review-total"><dt>Deposit to pay now (${PCT}%)</dt><dd>${money(reservationFee())}</dd></div>`
    );
    return rows.join("");
  }
  function updateSummary() {
    setSum("date", state.date && niceDate(state.date), "Select a date");
    setSum("time", state.time && niceTime(state.time), "Select a time");
    $("#orderSum").innerHTML = orderSumHTML();
    $$("#orderSum [data-person]").forEach((b) => b.addEventListener("click", () => {
      switchPerson(Number(b.dataset.person));
      $("#personTabs").scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "center" });
    }));
    $("#reviewList").innerHTML = reviewHTML();
    $("#reviewNote").textContent =
      `Pay the ${PCT}% deposit now to lock your slot. The remaining ${100 - PCT}% is paid after your service. Totals use starting prices, so your final price is confirmed at your appointment.`;
    $("#formError").hidden = true;
  }

  /* ---------- Steps / tabs ---------- */
  const allHaveSets = () => state.people.every((p) => p.service);
  const step1Ready = () => allHaveSets() && !!state.date && !!state.time;

  function setTabs(active) {
    $$(".tab").forEach((t) => {
      const n = Number(t.dataset.tab);
      t.classList.toggle("is-active", n === active);
      t.classList.toggle("is-done", n < active);
      if (n === active) t.setAttribute("aria-current", "step"); else t.removeAttribute("aria-current");
      t.disabled = !(n <= 2 && (n === 1 || step1Ready()) && n !== active);   // only steps 1 and 2 open directly
    });
  }

  function showStep(n) {
    state.step = n;
    $$(".panel").forEach((p) => (p.hidden = Number(p.dataset.panel) !== n));
    $("#backBtn").hidden = n === 1;
    $(".foot-actions").classList.toggle("two", n !== 1);
    $("#nextBtn").textContent = n === 1 ? "Continue" : "Continue to Payment";
    $("#footNote").textContent = n === 1
      ? "Nothing is charged until you scan the payment QR."
      : "Next: a quick look at our policy, then your payment QR.";
    $("#formError").hidden = true;
    setTabs(n);
    const card = $("#card");
    if (card.getBoundingClientRect().top < 0) card.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" });
    if (n === 2) setTimeout(() => { if (!state.name) $("#fName").focus({ preventScroll: true }); }, 350);
  }
  $$(".tab").forEach((t) => t.addEventListener("click", () => showStep(Number(t.dataset.tab))));
  $$("[data-goto]").forEach((b) => b.addEventListener("click", () => showStep(Number(b.dataset.goto))));
  $("#backBtn").addEventListener("click", () => showStep(1));

  function showError(msg, target) {
    const err = $("#formError");
    err.textContent = msg;
    err.hidden = false;
    if (target) {
      target.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "center" });
      if (target.tagName === "INPUT") setTimeout(() => target.focus({ preventScroll: true }), 350);
    }
  }
  const listText = (a) => (a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a[0]);

  function validateStep1() {
    const miss = [];
    let first = null;
    const missing = state.people.map((p, i) => (p.service ? -1 : i)).filter((i) => i > -1);
    if (missing.length) {
      miss.push(guests() === 1 ? "a set" : `a set for ${listText(missing.map((i) => `Person ${i + 1}`))}`);
      switchPerson(missing[0]);
      first = $("#personTabs");
    }
    if (!state.date) { miss.push("a date"); first = first || $("#calGrid"); }
    if (state.time && state.date && !timeOk(state.date, state.time)) state.time = null;
    if (!state.time) { miss.push("a time"); first = first || $(".time-field"); $(".time-field").classList.add("is-invalid"); }
    if (miss.length) { showError(`Almost there. Please choose ${listText(miss)}.`, first); return false; }
    return true;
  }
  function validateStep2() {
    state.name = $("#fName").value.trim();
    state.phone = $("#fPhone").value.trim();
    state.notes = $("#fNotes").value.trim();
    const badName = state.name.length < 2;
    const badPhone = state.phone.replace(/\D/g, "").length < 10;
    $("#fName").classList.toggle("is-invalid", badName);
    $("#fPhone").classList.toggle("is-invalid", badPhone);
    const miss = [];
    if (badName) miss.push("your name");
    if (badPhone) miss.push("a valid mobile number");
    if (miss.length) { showError(`Please add ${listText(miss)}.`, badName ? $("#fName") : $("#fPhone")); return false; }
    return true;
  }
  ["fName", "fPhone"].forEach((id) => $("#" + id).addEventListener("input", (e) => e.target.classList.remove("is-invalid")));

  $("#bookingForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (state.step === 1) { if (validateStep1()) showStep(2); return; }
    if (!validateStep2()) return;
    if (!timeOk(state.date, state.time)) {
      toast(noticeMsg());
      state.time = null; renderTimes(); updateSummary(); showStep(1); return;
    }
    openPolicy(false);
  });

  /* ---------- Modals ---------- */
  const stack = [];
  let lastFocus = null;
  function openModal(el) {
    if (!stack.length) lastFocus = document.activeElement;
    $("#toast").hidden = true;
    el.hidden = false;
    stack.push(el);
    document.body.classList.add("modal-open");
    const card = $(".modal-card", el);
    card.scrollTop = 0;
    setTimeout(() => { const f = $("input:not([type=hidden]), button:not([disabled])", card); if (f) f.focus({ preventScroll: true }); }, 60);
  }
  function closeModal(el) {
    el.hidden = true;
    const i = stack.indexOf(el);
    if (i > -1) stack.splice(i, 1);
    if (!stack.length) {
      document.body.classList.remove("modal-open");
      if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    }
  }
  document.addEventListener("keydown", (e) => {
    const top = stack[stack.length - 1];
    if (!top) return;
    if (e.key === "Escape") {
      if (top.id === "policyModal") policyBack();
      else if (top.id === "qrModal") qrBack();
      else finish();
    }
    if (e.key === "Tab") {
      const f = $$("input, textarea, button:not([disabled]), a[href]", top).filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });

  /* ---------- Step 3: Policy ---------- */
  const policyModal = $("#policyModal");
  const agree = $("#policyAgree");
  let policyReadOnly = false;
  $("#policyTitle").textContent = C.policy.title;
  $("#policyIntro").textContent = C.policy.intro;
  $("#policyAgreeLabel").textContent = C.policy.agreeLabel;
  $("#policyList").innerHTML = C.policy.items.map((t) => `<li>${esc(t)}</li>`).join("");
  $("#policyOutro").textContent = C.policy.outro || "";
  $("#policyOutro").hidden = !C.policy.outro;
  $("#policySignoff").textContent = C.policy.signoff || "";
  $("#policySignoff").hidden = !C.policy.signoff;

  function openPolicy(readOnly) {
    policyReadOnly = readOnly;
    $("#policyEyebrow").textContent = readOnly ? "Booking policy" : "Step 3 of 4 · Policy";
    $("#policyTitle").textContent = readOnly ? "Our booking policy" : C.policy.title;
    $("#agreeRow").hidden = readOnly;
    $("#policyContinue").hidden = readOnly;
    $("#policyBack").textContent = readOnly ? "Close" : "Go Back";
    $("#policyModal .modal-actions").classList.toggle("single", readOnly);
    agree.checked = false;
    $("#policyContinue").disabled = true;
    if (!readOnly) setTabs(3);
    openModal(policyModal);
  }
  function policyBack() {
    closeModal(policyModal);
    if (!policyReadOnly) setTabs(2);
  }
  agree.addEventListener("change", () => ($("#policyContinue").disabled = !agree.checked));
  $$("[data-close]", policyModal).forEach((b) => b.addEventListener("click", policyBack));
  $("#navPolicy").addEventListener("click", () => openPolicy(true));
  $("#policyContinue").addEventListener("click", () => {
    if (!agree.checked) return;
    closeModal(policyModal);
    openQR();
  });

  /* ---------- Step 4: QR payment ---------- */
  const qrModal = $("#qrModal");
  const CIRC = 2 * Math.PI * 19;
  const bar = $("#timerBar");
  bar.style.strokeDasharray = CIRC;
  const totalMs = C.payment.windowMinutes * 60000;
  let qrTick = null, expiresAt = 0;

  $("#qrImg").src = C.payment.qrImage;
  $("#qrImg").alt = `${C.payment.method} payment QR code for ${C.businessName}`;
  $("#payMethod").textContent = C.payment.method;
  $("#payAccount").textContent = C.payment.accountName || "";
  if (C.payment.accountNumber) {
    const num = document.createElement("span");
    num.textContent = C.payment.accountNumber;
    $("#payAccount").appendChild(num);
  }

  function openQR() {
    // Amount in the title, so it's seen before the QR on every screen size
    $("#qrTitle").textContent = `Scan to pay your ${money(reservationFee())} deposit`;
    $("#payAmount").textContent = money(reservationFee());
    $("#payNote").textContent = `${PCT}% of ${money(orderTotal())} total. ${money(balanceDue())} balance after service.`;
    $("#payRef").value = "";
    $("#qrWrap").classList.remove("is-expired");
    $("#qrExpired").hidden = true;
    $("#qrTimer").classList.remove("is-low");
    $("#timerLabel").textContent = "QR closes in";
    const btn = $("#qrConfirm");
    btn.disabled = false;
    btn.textContent = "Confirm Payment";
    expiresAt = Date.now() + totalMs;
    setTabs(4);
    openModal(qrModal);
    tick();
    clearInterval(qrTick);
    qrTick = setInterval(tick, 250);
  }
  function tick() {
    const left = Math.max(0, expiresAt - Date.now());
    const s = Math.ceil(left / 1000);
    $("#timerText").textContent = `${Math.floor(s / 60)}:${pad(s % 60)}`;
    bar.style.strokeDashoffset = CIRC * (1 - left / totalMs);
    $("#qrTimer").classList.toggle("is-low", left <= 60000);
    if (left <= 0) expireQR();
  }
  function expireQR() {
    clearInterval(qrTick);
    $("#qrWrap").classList.add("is-expired");
    $("#qrExpired").hidden = false;
    $("#timerText").textContent = "0:00";
    $("#timerLabel").textContent = "QR closed";
    $("#qrConfirm").disabled = true;
    $("#qrBack").focus();
  }
  function qrBack() {
    clearInterval(qrTick);
    closeModal(qrModal);
    setTabs(2);
  }
  $("#qrBack").addEventListener("click", qrBack);
  document.addEventListener("visibilitychange", () => { if (!qrModal.hidden && !document.hidden) tick(); });

  $("#qrConfirm").addEventListener("click", async () => {
    if (Date.now() > expiresAt) return expireQR();
    const btn = $("#qrConfirm");
    btn.disabled = true;
    btn.textContent = "Confirming...";
    const booking = buildBooking();
    try {
      await submitBooking(booking);
      clearInterval(qrTick);
      closeModal(qrModal);
      showDone(booking);
    } catch (err) {
      console.error(err);
      btn.disabled = false;
      btn.textContent = "Confirm Payment";
      toast("We couldn't send your booking. Check your connection and tap again.");
    }
  });

  function makeRef() {
    const d = new Date(), chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let r = "";
    for (let i = 0; i < 4; i++) r += chars[Math.floor(Math.random() * chars.length)];
    return `ND-${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${r}`;
  }
  function buildBooking() {
    return {
      reference: makeRef(),
      people: state.people.map((p, i) => ({
        person: i + 1,
        category: p.service.catName,
        service: p.service.name,
        servicePrice: priceLabel(p.service),
        addons: addonsOf(p).map((a) => ({ name: a.name, price: a.price, amount: a.amount })),
        subtotal: personTotal(p)
      })),
      guests: guests(),
      date: state.date,
      time: state.time,
      dateLabel: niceDate(state.date, true),
      timeLabel: niceTime(state.time),
      name: state.name,
      phone: state.phone,
      notes: state.notes,
      estimatedTotal: orderTotal(),
      reservationPercent: PCT,
      reservationFee: reservationFee(),
      balanceAfterService: balanceDue(),
      paymentMethod: C.payment.method,
      paymentReference: $("#payRef").value.trim(),
      policyAgreed: true,
      status: "pending_verification",
      createdAt: new Date().toISOString()
    };
  }
  async function submitBooking(b) {
    try {
      const saved = JSON.parse(localStorage.getItem("ndba_bookings") || "[]");
      saved.push(b);
      localStorage.setItem("ndba_bookings", JSON.stringify(saved));
    } catch (_) { /* storage unavailable */ }
    if (!C.bookingEndpoint) {
      console.info("[Booking] No bookingEndpoint set in js/config.js. Booking kept in this browser only:", b);
      return;
    }
    // text/plain keeps this a "simple" request, so Google Apps Script accepts it without a CORS preflight
    const res = await fetch(C.bookingEndpoint, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "book", ...b })
    });
    if (!res.ok) throw new Error("Booking endpoint returned " + res.status);
    const data = await res.json().catch(() => null);
    if (!data || !data.ok) throw new Error("Booking not saved: " + ((data && data.error) || "no response"));
    if (data.reference) b.reference = data.reference;   // the Sheet's reference is the one Ayegee will see
  }

  /* ---------- Done ---------- */
  const doneModal = $("#doneModal");
  // "0956 805 5398" becomes tel:+639568055398
  const telHref = C.contact.phone ? "tel:+63" + C.contact.phone.replace(/\D/g, "").replace(/^0/, "") : "";
  const waHref = C.contact.whatsapp ? "https://wa.me/63" + C.contact.whatsapp.replace(/\D/g, "").replace(/^0/, "") : "";
  const contactLink = C.contact.facebook || C.contact.instagram || telHref;
  let lastBooking = null;
  const whoLabel = (b, p) => (b.guests === 1 ? "Your set" : `Person ${p.person}`);

  function showDone(b) {
    lastBooking = b;
    $("#doneRef").textContent = b.reference;
    const rows = b.people.map((p) => [whoLabel(b, p),
      p.service + (p.addons.length ? ` + ${p.addons.length} add-on${p.addons.length > 1 ? "s" : ""}` : "")]);
    rows.push(["When", `${b.dateLabel}, ${b.timeLabel}`],
      ["Estimated total", money(b.estimatedTotal)],
      [`Deposit paid (${b.reservationPercent}%)`, money(b.reservationFee)],
      ["Balance after service", money(b.balanceAfterService)]);
    $("#doneSummary").innerHTML = rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("");
    $("#msgBtn").hidden = !contactLink;
    if (contactLink) $("#msgBtn").href = contactLink;
    $("#msgBtn").textContent = C.contact.facebook ? "Message on Facebook" : "Message Ayegee";
    $("#fastConfirm").hidden = !C.contact.facebook;
    $("#doneContact").hidden = !C.contact.phone;
    if (C.contact.phone) $("#doneContact").innerHTML = `Questions? Call or text <a href="${telHref}">${esc(C.contact.phone)}</a>` +
      (waHref ? `, or <a href="${waHref}" target="_blank" rel="noopener">WhatsApp us</a>.` : ".");
    openModal(doneModal);
  }
  $("#copyBtn").addEventListener("click", async () => {
    if (!lastBooking) return;
    const b = lastBooking;
    const text = [
      `${C.businessName} booking`,
      `Ref: ${b.reference}`,
      `When: ${b.dateLabel}, ${b.timeLabel}`,
      ...b.people.map((p) => `${whoLabel(b, p)}: ${p.service} (${p.servicePrice})` +
        (p.addons.length ? ` + ${p.addons.map((a) => `${a.name} ${a.price}`).join(", ")}` : "")),
      `Estimated total: ${money(b.estimatedTotal)}`,
      `Deposit paid (${b.reservationPercent}%): ${money(b.reservationFee)} via ${b.paymentMethod}${b.paymentReference ? " (ref " + b.paymentReference + ")" : ""}`,
      `Balance after service: ${money(b.balanceAfterService)}`,
      `Name: ${b.name} (${b.phone})`
    ].join("\n");
    try { await navigator.clipboard.writeText(text); toast("Booking details copied."); }
    catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); toast("Booking details copied."); } catch (e) { toast("Please take a screenshot instead."); }
      ta.remove();
    }
  });
  function finish() {
    closeModal(doneModal);
    Object.assign(state, { people: [newPerson()], active: 0, date: null, time: null, name: "", phone: "", notes: "" });
    $("#bookingForm").reset();
    $("#addonsToggle").setAttribute("aria-expanded", "false");
    $("#addonsBody").hidden = true;
    syncGuests();
    renderCalendar(); renderTimes();
    showStep(1);
    window.scrollTo({ top: 0, behavior: reduced() ? "auto" : "smooth" });
  }
  $("#doneBtn").addEventListener("click", finish);

  /* ---------- Page bits ---------- */
  if (C.backgroundImage) $("#stageBg").style.backgroundImage = `url("${C.backgroundImage}")`;

  /* ---------- Intro scroll effect ----------
     As the page scrolls: the title band fades and lifts away, the photo
     moves slower than the page and eases out of a slight zoom, and the
     booking card rises into place over it. Transform and opacity only. */
  (function introScroll() {
    if (reduced()) return;
    const band = $("#titleband"), bg = $("#stageBg"), inner = $("#stageInner"), stage = $("#stage");
    let ticking = false;
    function frame() {
      ticking = false;
      const mobile = innerWidth < 768;
      const y = Math.max(0, scrollY);
      const bandH = band.offsetHeight || 1;
      const p = Math.min(1, y / bandH);
      band.style.opacity = String(1 - p * 0.95);
      band.style.transform = `translate3d(0, ${(Math.min(y, bandH) * 0.35).toFixed(1)}px, 0)`;
      const maxShift = stage.offsetHeight * 0.18;
      const shift = Math.min(maxShift, y * (mobile ? 0.22 : 0.4));
      const scale = 1.12 - 0.12 * p;
      bg.style.transform = `translate3d(0, ${shift.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`;
      inner.style.transform = `translate3d(0, ${((1 - p) * (mobile ? 28 : 56)).toFixed(1)}px, 0)`;
    }
    const request = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };
    addEventListener("scroll", request, { passive: true });
    addEventListener("resize", request, { passive: true });
    frame();
  })();
  if (C.contact.facebook) {
    $("#footFacebook").href = C.contact.facebook; $("#footFacebook").hidden = false;
  }
  if (C.contact.phone) {
    $("#footPhone").href = telHref; $("#footPhone").hidden = false;
    $("#footPhoneText").textContent = `Call ${C.contact.phone}`;
  }
  if (waHref) {
    $("#footWhatsapp").href = waHref; $("#footWhatsapp").hidden = false;
    $("#footWhatsappText").textContent = `WhatsApp ${C.contact.whatsapp}`;
  }
  $("#year").textContent = new Date().getFullYear();
  $$('a[href="#card"]').forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    $("#card").scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" });
    $("#card").focus({ preventScroll: true });
  }));

  /* ---------- Init ---------- */
  syncGuests();
  renderCalendar();
  renderTimes();
  showStep(1);
})();
