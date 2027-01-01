/* ==========================================================
   RafaqTech: consultation booking (section #booking)
   GET  /api/availability?date=YYYY-MM-DD  -> {date, open, slots}
   POST /api/bookings                       -> 201 {ok, booking:{id,date,time}}
   The form asks only for name, email and phone, then a human check: Google reCAPTCHA ("I'm not a robot")
   when #bk-captcha has a data-recaptcha site key, otherwise Cloudflare Turnstile (data-turnstile).
   Same-origin calls only. Every message comes from window.RAFAQ_I18N (bk.* keys),
   read with the page language on <html lang>. main.js sets that attribute and
   changes it when the visitor switches language; this file follows the change.
   ========================================================== */
(() => {
  "use strict";

  const form = document.getElementById("bk-form");
  const dayBox = document.getElementById("bk-days");
  const timeBox = document.getElementById("bk-times");
  if (!form || !dayBox || !timeBox) return;

  const DAY_MS = 86400000;
  const DAYS_SHOWN = 14; // the next 14 open days, starting tomorrow (UTC)
  const FRIDAY = 5; // getUTCDay(): 5 is Friday, the one closed day
  const SATURDAY_2024 = Date.UTC(2024, 0, 6); // a Saturday; names the weekday columns, Saturday to Friday
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const NATIONAL_RE = /^\d{6,12}$/; // the same rule as the server (worker/index.js)
  const TIME_RE = /^\d{2}:\d{2}$/;
  const LONG_FMT = { weekday: "long", day: "numeric", month: "long", year: "numeric" };
  const ARROW_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];

  // Fields the server can refuse, mapped to the message shown under each one
  const FIELD_MSG = {
    name: "bk.errName",
    email: "bk.errEmail",
    country: "bk.errCountry",
    phone: "bk.errPhone",
  };
  const FIELDS = Object.keys(FIELD_MSG);

  const DICT = window.RAFAQ_I18N || { ar: {}, en: {} };
  const $ = (id) => document.getElementById(id);
  const timeMsg = $("bk-times-msg");
  const statusEl = $("bk-status");
  const sendBtn = $("bk-send");
  const website = $("bk-website");

  let selDay = ""; // "YYYY-MM-DD"
  let selTime = ""; // "HH:MM"
  let timesSeq = 0; // a late availability reply must not overwrite a newer one
  let timesMsg = { key: "bk.pickDay", err: false };
  let formMsg = { key: "", err: false, vars: null };
  let sending = false;
  /* ---------- Human check ----------
     reCAPTCHA when a site key is set, otherwise Turnstile. The script loads only when the form comes near
     the screen, so it costs nothing for visitors who never scroll to it. A token works once, so the widget
     is reset after every attempt. */
  const capBox = $("bk-captcha");
  // The reCAPTCHA site key is used only once the server says it can verify reCAPTCHA (its secret is set)
  let RC_KEY = capBox ? (capBox.dataset.recaptcha || "").trim() : "";
  const TS_KEY = capBox ? (capBox.dataset.turnstile || "").trim() : "";
  let rcId = null;
  let capLoaded = false;
  const darkTheme = () => document.documentElement.getAttribute("data-theme") === "dark";
  function renderRecaptcha() {
    if (!capBox || !window.grecaptcha || typeof window.grecaptcha.render !== "function") return;
    const slot = document.createElement("div");
    capBox.replaceChildren(slot);
    rcId = window.grecaptcha.render(slot, {
      sitekey: RC_KEY,
      theme: darkTheme() ? "dark" : "light",
      callback: () => { if (formMsg.key === "bk.errCaptcha2") setFormMsg(""); },
    });
  }
  window.rafaqRecaptchaReady = renderRecaptcha;
  async function loadCaptcha() {
    if (capLoaded || !capBox) return;
    capLoaded = true;
    if (RC_KEY) {
      try {
        const cfg = await (await fetch("/api/booking-config", { headers: { Accept: "application/json" } })).json();
        if (!cfg.recaptcha) RC_KEY = "";
      } catch { RC_KEY = ""; }
    }
    const s = document.createElement("script");
    s.async = true;
    if (RC_KEY) {
      s.src = "https://www.google.com/recaptcha/api.js?onload=rafaqRecaptchaReady&render=explicit&hl=" + lang();
    } else if (TS_KEY) {
      const w = document.createElement("div");
      w.className = "cf-turnstile";
      w.dataset.sitekey = TS_KEY;
      w.dataset.theme = darkTheme() ? "dark" : "light";
      capBox.replaceChildren(w);
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
    } else return;
    document.head.append(s);
  }
  const captchaToken = () => {
    if (RC_KEY) return rcId !== null && window.grecaptcha ? window.grecaptcha.getResponse(rcId) : "";
    const field = document.querySelector('#bk-form [name="cf-turnstile-response"]');
    return field ? field.value : "";
  };
  const resetCaptcha = () => {
    if (RC_KEY) { if (rcId !== null && window.grecaptcha) window.grecaptcha.reset(rcId); return; }
    if (window.turnstile && typeof window.turnstile.reset === "function") window.turnstile.reset();
  };
  // reCAPTCHA cannot change its theme once drawn, so it is drawn again, unless the box is already ticked
  addEventListener("rafaq:theme", () => { if (RC_KEY && rcId !== null && !captchaToken()) renderRecaptcha(); });
  if (capBox) {
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) { io.disconnect(); loadCaptcha(); }
      }, { rootMargin: "600px 0px" });
      io.observe(form);
    } else loadCaptcha();
    form.addEventListener("focusin", loadCaptcha, { once: true });
  }
  let winFirst = ""; // "YYYY-MM-DD": first open day shown in the calendar
  let winLast = ""; // "YYYY-MM-DD": last open day shown in the calendar

  const lang = () => (document.documentElement.lang === "ar" ? "ar" : "en");
  const t = (key) => {
    const cur = DICT[lang()] || {};
    return cur[key] || (DICT.en || {})[key] || key;
  };
  const fill = (text, vars) =>
    Object.keys(vars).reduce((s, k) => s.split("{" + k + "}").join(vars[k]), text);
  const locale = () => (lang() === "ar" ? "ar" : "en-GB");
  const ymd = (ms) => new Date(ms).toISOString().slice(0, 10);
  // The same rule as the server (see PHONE_NOISE and nationalNumber in worker/index.js).
  const PHONE_NOISE = /[\s\-().\u0000-\u001f\u007f\u2010-\u2015\u2212\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;
  const asciiDigits = (s) =>
    s
      .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      .replace(/[\uff10-\uff19]/g, (d) => String(d.charCodeAt(0) - 0xff10));
  // The number without separators and without the trunk 0. Null when it is not usable.
  // A number typed with + or 00 is refused, because the country code belongs in the dropdown.
  const nationalNumber = (raw, country) => {
    const digits = asciiDigits(raw).replace(PHONE_NOISE, "");
    if (digits.startsWith("+") || digits.startsWith("00")) return null;
    const national = digits.startsWith("0") ? digits.slice(1) : digits;
    // A dial code typed in front of the number belongs in the dropdown, so it is refused.
    if (country && national.startsWith(country)) return null;
    return NATIONAL_RE.test(national) ? national : null;
  };
  const parseYmd = (value) => {
    const [y, m, d] = value.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };

  // Dates are calendar dates, so they are formatted in UTC: the day number always matches the value
  function fmtDate(value, opts) {
    const [y, m, d] = value.split("-").map(Number);
    return new Intl.DateTimeFormat(locale(), Object.assign({ timeZone: "UTC" }, opts)).format(
      new Date(Date.UTC(y, m - 1, d))
    );
  }

  function focusFirst(container) {
    const first = container.querySelector("button:not([disabled])");
    if (first) first.focus();
  }

  /* ---------- Days: the next 14 open days from tomorrow (UTC), Friday skipped ----------
     Shown as a month-style grid: one row per week, columns Saturday to Friday. Cells before the
     first open day and after the last one are blank. A Friday inside the window is shown but closed. */
  function openWindow() {
    const now = new Date();
    let ms = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) + DAY_MS;
    const days = [];
    while (days.length < DAYS_SHOWN) {
      if (new Date(ms).getUTCDay() !== FRIDAY) days.push(ms);
      ms += DAY_MS;
    }
    return days;
  }

  function dayCell(ms) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "bk-day";
    b.dataset.date = ymd(ms);
    if (new Date(ms).getUTCDay() === FRIDAY) {
      b.disabled = true; // closed: shown, not bookable
    } else {
      b.dataset.day = ymd(ms);
      b.setAttribute("aria-pressed", "false");
    }
    return b;
  }

  function buildDays() {
    const days = openWindow();
    const first = days[0];
    const last = days[days.length - 1];
    winFirst = ymd(first);
    winLast = ymd(last);

    const head = document.createElement("tr");
    for (let col = 0; col < 7; col += 1) {
      const th = document.createElement("th");
      th.scope = "col";
      head.append(th);
    }
    const thead = document.createElement("thead");
    thead.append(head);

    // Rows start on the Saturday on or before the first open day, and run until the week of the last one
    const lead = (new Date(first).getUTCDay() + 1) % 7; // Saturday = 0 ... Friday = 6
    const tbody = document.createElement("tbody");
    for (let week = first - lead * DAY_MS; week <= last; week += 7 * DAY_MS) {
      const tr = document.createElement("tr");
      for (let col = 0; col < 7; col += 1) {
        const ms = week + col * DAY_MS;
        const td = document.createElement("td");
        if (ms < first || ms > last) td.className = "bk-cal-blank";
        else td.append(dayCell(ms));
        tr.append(td);
      }
      tbody.append(tr);
    }

    const caption = document.createElement("caption");
    caption.className = "bk-cal-caption";
    const table = document.createElement("table");
    table.className = "bk-cal";
    table.append(caption, thead, tbody);
    dayBox.replaceChildren(table);
    renderDays();
  }

  // Labels, numbers and the selected state, in the current language. Runs on build, on a day
  // choice and on a language switch; it changes text and attributes only, so focus stays put.
  function renderDays() {
    const table = dayBox.querySelector("table");
    if (!table || !winFirst) return;

    // Month caption above the grid: one month, or both when the window crosses into the next month
    const month = { month: "long", year: "numeric" };
    const from = fmtDate(winFirst, month);
    const to = fmtDate(winLast, month);
    table.querySelector("caption").textContent =
      winFirst.slice(0, 7) === winLast.slice(0, 7) ? from : from + " – " + to;

    // Column headers, Saturday to Friday. Arabic uses the one-letter form: the short names are too wide.
    const headStyle = lang() === "ar" ? "narrow" : "short";
    table.querySelectorAll("th").forEach((th, col) => {
      const day = ymd(SATURDAY_2024 + col * DAY_MS);
      th.textContent = fmtDate(day, { weekday: headStyle });
      th.setAttribute("aria-label", fmtDate(day, { weekday: "long" }));
    });

    table.querySelectorAll("button[data-date]").forEach((b) => {
      const date = b.dataset.date;
      const full = fmtDate(date, LONG_FMT);
      b.textContent = fmtDate(date, { day: "numeric" });
      if (b.dataset.day) {
        b.setAttribute("aria-label", full);
        b.setAttribute("aria-pressed", String(date === selDay));
      } else {
        b.setAttribute("aria-label", full + ". " + t("bk.closed"));
        b.title = t("bk.closed");
      }
    });
  }

  /* ---------- The chosen slot, shown above the form, and the step numbers ---------- */
  const sumBox = $("bk-summary");
  const sumText = $("bk-sum-text");
  function renderSummary() {
    if (!sumBox || !sumText) return;
    let text = t("bk.sumEmpty");
    if (selDay && selTime) text = fill(t("bk.sumFull"), { date: fmtDate(selDay, LONG_FMT), time: selTime });
    else if (selDay) text = fill(t("bk.sumDay"), { date: fmtDate(selDay, LONG_FMT) });
    sumText.textContent = text;
    sumBox.classList.toggle("is-empty", !(selDay && selTime));
    const mark = (id, on) => { const el = $(id); if (el) el.classList.toggle("is-done", on); };
    mark("bk-step-day", !!selDay);
    mark("bk-step-time", !!selTime);
  }

  /* ---------- Times for the chosen day ---------- */
  function setTimesMsg(key, err) {
    timesMsg = { key: key || "", err: !!err };
    renderTimesMsg();
  }

  function renderTimesMsg() {
    timeMsg.textContent = timesMsg.key ? t(timesMsg.key) : "";
    timeMsg.classList.toggle("err", timesMsg.err);
  }

  function clearTimes() {
    timesSeq += 1; // any reply still on its way is now out of date
    selTime = "";
    timeBox.replaceChildren();
    renderSummary();
  }

  function makeTimeButton(value) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "bk-choice";
    b.dataset.time = value;
    b.textContent = value;
    b.setAttribute("aria-pressed", "false");
    return b;
  }

  async function loadTimes(day) {
    clearTimes();
    const seq = timesSeq;
    setTimesMsg("bk.loading");
    try {
      const res = await fetch("/api/availability?date=" + encodeURIComponent(day), {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error("availability " + res.status);
      const data = await res.json();
      if (seq !== timesSeq) return;
      if (!data || !data.open) return setTimesMsg("bk.closed");
      const slots = Array.isArray(data.slots)
        ? data.slots.filter((s) => typeof s === "string" && TIME_RE.test(s))
        : [];
      if (slots.length === 0) return setTimesMsg("bk.full");
      timeBox.replaceChildren(...slots.map(makeTimeButton));
      setTimesMsg("");
    } catch (err) {
      if (seq === timesSeq) setTimesMsg("bk.loadFail", true);
    }
  }

  /* ---------- Form messages and field errors ---------- */
  function setFormMsg(key, opts) {
    formMsg = { key, err: !!(opts && opts.err), vars: (opts && opts.vars) || null };
    renderFormMsg();
  }

  function renderFormMsg() {
    const v = formMsg.vars;
    const vars = v ? { date: fmtDate(v.date, LONG_FMT), time: v.time } : {};
    statusEl.textContent = formMsg.key ? fill(t(formMsg.key), vars) : "";
    statusEl.classList.toggle("err", formMsg.err);
    statusEl.classList.toggle("ok", formMsg.key === "bk.done");
  }

  function fieldError(name, key) {
    const input = $("bk-" + name);
    const msg = $("bk-err-" + name);
    if (!input || !msg) return;
    input.setAttribute("aria-invalid", String(!!key));
    if (key) input.setAttribute("aria-describedby", msg.id);
    else input.removeAttribute("aria-describedby");
    msg.dataset.key = key || "";
    msg.hidden = !key;
    msg.textContent = key ? t(key) : "";
  }

  function clearFieldErrors() {
    FIELDS.forEach((name) => fieldError(name, ""));
  }

  function renderFieldErrors() {
    form.querySelectorAll(".bk-error").forEach((msg) => {
      if (msg.dataset.key) msg.textContent = t(msg.dataset.key);
    });
  }

  /* ---------- Submit ---------- */
  async function submitBooking() {
    if (sending) return;
    clearFieldErrors();

    const date = selDay;
    const time = selTime;
    if (!date) {
      setFormMsg("bk.errDay", { err: true });
      focusFirst(dayBox);
      return;
    }
    if (!time) {
      setFormMsg("bk.errTime", { err: true });
      focusFirst(timeBox);
      return;
    }

    const v = {
      name: $("bk-name").value.trim(),
      email: $("bk-email").value.trim(),
      country: $("bk-country").value,
      phone: $("bk-phone").value.trim(),
    };
    const problems = [];
    const nameLength = [...v.name].length; // counts characters, as the server does
    if (nameLength < 2 || nameLength > 60) problems.push(["name", "bk.errName"]);
    if (!EMAIL.test(v.email)) problems.push(["email", "bk.errEmail"]);
    if (!v.country) problems.push(["country", "bk.errCountry"]);
    if (nationalNumber(v.phone, v.country) === null) problems.push(["phone", "bk.errPhone"]);
    if (problems.length > 0) {
      problems.forEach(([name, key]) => fieldError(name, key));
      setFormMsg("bk.checkFields", { err: true });
      $("bk-" + problems[0][0]).focus();
      return;
    }

    if (!captchaToken()) {
      loadCaptcha();
      setFormMsg("bk.errCaptcha2", { err: true });
      if (capBox) capBox.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    hideCelebration();
    sending = true;
    sendBtn.disabled = true;
    sendBtn.setAttribute("aria-busy", "true");
    setFormMsg("bk.sending");

    let res = null;
    let data = null;
    try {
      res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          name: v.name,
          email: v.email,
          country: v.country,
          phone: v.phone,
          date,
          time,
          website: website.value, // honeypot: people never see it, so it stays empty
          captchaToken: RC_KEY ? captchaToken() : undefined,
          turnstileToken: RC_KEY ? undefined : captchaToken(),
        }),
      });
      data = await res.json().catch(() => null);
    } catch (err) {
      res = null;
    }
    sending = false;
    sendBtn.disabled = false;
    resetCaptcha();
    sendBtn.removeAttribute("aria-busy");

    if (!res) {
      setFormMsg("bk.fail", { err: true });
      return;
    }
    if (res.status === 403 && data && data.error === "captcha") {
      setFormMsg("bk.errCaptcha2", { err: true });
      return;
    }
    switch (res.status) {
      case 201:
        booked(data && data.booking, date, time);
        return;
      case 400:
        refused(data && data.field, date);
        return;
      case 409:
        setFormMsg("bk.taken", { err: true });
        if (selDay === date) loadTimes(date);
        return;
      case 429:
        setFormMsg("bk.limit", { err: true });
        return;
      default: // 403, 500 and anything unexpected
        setFormMsg("bk.fail", { err: true });
    }
  }

  // A short dancing GIF after a booking goes through. Visitors who ask for less motion do not get it.
  const reduceMotion = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  function showCelebration() {
    if (reduceMotion()) return;
    let img = $("bk-dance");
    if (!img) {
      img = document.createElement("img");
      img.id = "bk-dance";
      img.className = "bk-dance";
      img.width = 160;
      img.height = 120;
      img.src = "/assets/dance.gif";
      statusEl.insertAdjacentElement("afterend", img);
    }
    img.alt = t("bk.danceAlt");
    img.hidden = false;
  }
  function hideCelebration() {
    const img = $("bk-dance");
    if (img) img.hidden = true;
  }

  function booked(b, date, time) {
    form.reset();
    clearFieldErrors();
    const d = b && DATE_RE.test(b.date) ? b.date : date;
    const tm = b && TIME_RE.test(b.time) ? b.time : time;
    setFormMsg("bk.done", { vars: { date: d, time: tm } });
    showCelebration();
    // The booked time drops off the list, so reload the same day's times
    if (selDay === date) loadTimes(date);
  }

  function refused(field, date) {
    if (FIELDS.indexOf(field) !== -1) {
      fieldError(field, FIELD_MSG[field]);
      $("bk-" + field).focus();
      setFormMsg("bk.checkFields", { err: true });
      return;
    }
    if (field === "date") {
      // The day list may be out of date (for example, the day rolled over), so rebuild it
      selDay = "";
      buildDays();
      clearTimes();
      setTimesMsg("bk.pickDay");
      setFormMsg("bk.badDate", { err: true });
      return;
    }
    if (field === "time") {
      setFormMsg("bk.badTime", { err: true });
      if (selDay === date) loadTimes(date);
      return;
    }
    setFormMsg("bk.checkFields", { err: true });
  }

  /* ---------- Wiring ---------- */
  dayBox.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-day]");
    if (!b) return;
    selDay = b.dataset.day;
    renderDays();
    loadTimes(selDay);
    renderSummary();
  });

  // Arrow keys move focus between open days; Tab still reaches each one. Left and right step to the
  // previous or next open day (swapped in RTL, where the week runs right to left); up and down step a week.
  dayBox.addEventListener("keydown", (e) => {
    const from = e.target.closest("button[data-day]");
    if (!from || ARROW_KEYS.indexOf(e.key) === -1) return;
    const days = [...dayBox.querySelectorAll("button[data-day]")];
    const cur = parseYmd(from.dataset.day);
    let target = null;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      const rtl = getComputedStyle(dayBox).direction === "rtl";
      const forward = (e.key === "ArrowRight") !== rtl;
      target = days[days.indexOf(from) + (forward ? 1 : -1)] || null;
    } else {
      const down = e.key === "ArrowDown";
      days.forEach((b) => {
        const gap = (parseYmd(b.dataset.day) - cur) / DAY_MS;
        if (down && gap >= 7 && !target) target = b; // the first open day a week or more ahead
        if (!down && gap <= -7) target = b; // the latest open day a week or more back
      });
    }
    if (!target) return;
    e.preventDefault();
    target.focus();
  });

  timeBox.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-time]");
    if (!b) return;
    selTime = b.dataset.time;
    timeBox.querySelectorAll("button").forEach((x) => {
      x.setAttribute("aria-pressed", String(x === b));
    });
    renderSummary();
    // On a phone the form is below the calendar: bring it into view once the slot is chosen
    if (matchMedia("(max-width: 960px)").matches) {
      const sum = $("bk-summary");
      if (sum) sum.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    submitBooking();
  });

  // Follow the site's language switch: the labels and messages are re-rendered in the new language
  new MutationObserver(() => {
    renderDays();
    renderSummary();
    renderTimesMsg();
    renderFormMsg();
    renderFieldErrors();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });

  buildDays();
  renderTimesMsg();
  renderSummary();
})();
