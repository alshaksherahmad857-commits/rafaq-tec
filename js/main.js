/* ==========================================================
   RafaqTech — interactions & motion
   ========================================================== */
(() => {
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const root = document.documentElement;
  const body = document.body;
  const hasGSAP = !!window.gsap;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const I18N = window.RAFAQ_I18N || { ar: {}, en: {}, agent: { en: [], ar: [] } };

  // Lite mode: phones, weak CPUs, low memory or data-saver get lighter effects
  const conn = navigator.connection || {};
  let lite =
    !finePointer ||
    (navigator.hardwareConcurrency || 8) <= 4 ||
    (navigator.deviceMemory || 8) <= 4 ||
    !!conn.saveData ||
    /(^|-)2g/.test(conn.effectiveType || "");
  if (lite) root.classList.add("lite");

  // Failsafe: never leave the page hidden if a script or CDN fails
  const revealAll = () => {
    root.classList.remove("js");
    const pre = $("#preloader");
    if (pre) pre.remove();
    body.classList.remove("loading");
  };
  window.addEventListener("error", (e) => { if (!e.filename || /main\.js|gsap|ScrollTrigger|lenis/i.test(e.filename)) revealAll(); });
  setTimeout(() => { if ($("#preloader")) revealAll(); }, 6000);

  if (hasGSAP && !reduce) root.classList.add("js");
  if (finePointer && !reduce && !lite) root.classList.add("has-cursor");
  if (hasGSAP && window.ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

  $("#year").textContent = new Date().getFullYear();

  /* ---------------- Booking link ---------------- */
  // The public booking page (Cal.com or Calendly), e.g. "https://cal.com/rafaqtech/30min".
  // While it is empty, the popup falls back to the message form, exactly as before.
  const BOOKING_LINK = "";
  // ?preview=booking shows the booking flow with Cal.com's public demo calendar, for checking the design before the real link is set
  const BOOKING_URL = BOOKING_LINK || (new URLSearchParams(location.search).get("preview") === "booking" ? "https://cal.com/rick/get-rick-rolled" : "");
  window.RafaqBookingOn = !!BOOKING_URL;
  if (!BOOKING_URL) {
    // Booking buttons go back to their old labels, and booking-only blocks stay hidden
    $$("[data-off-i18n]").forEach((b) => { b.dataset.i18n = b.dataset.offI18n; b.textContent = b.dataset.offEn; });
    $("#book-view").hidden = true;
    $("#msg-view").hidden = false;
    $$(".book-only").forEach((el) => (el.hidden = true));
    $("#contact-dialog").setAttribute("aria-labelledby", "contact-dialog-msg-title");
  }

  /* ---------------- Language ---------------- */
  const i18nNodes = $$("[data-i18n]");
  i18nNodes.forEach((n) => (n.dataset.en = n.innerHTML));
  let lang = "en";
  try { lang = localStorage.getItem("rafaq-lang") || "en"; } catch (e) {}
  // A ?lang=ar or ?lang=en link (used by search engines for the Arabic version) wins
  const urlLang = new URLSearchParams(location.search).get("lang");
  if (urlLang === "ar" || urlLang === "en") lang = urlLang;

  const t = (key) => (I18N[lang] && I18N[lang][key]) || I18N.en[key] || key;

  function applyLang(next, animate) {
    lang = next;
    root.lang = next;
    root.dir = next === "ar" ? "rtl" : "ltr";
    i18nNodes.forEach((n) => {
      const ar = I18N.ar[n.dataset.i18n];
      n.innerHTML = next === "ar" && ar ? ar : n.dataset.en;
    });
    document.title = next === "ar" ? "رفق تك | مواقع وتطبيقات وذكاء اصطناعي وتصميم UI/UX" : "RafaqTech | Websites, Mobile Apps, AI & UI/UX Design";
    try { localStorage.setItem("rafaq-lang", next); } catch (e) {}
    if (animate && hasGSAP && !reduce) {
      gsap.fromTo("main, .nav-links, .footer", { opacity: 0.2 }, { opacity: 1, duration: 0.6, ease: "power2.out" });
    }
    if (window.ScrollTrigger) requestAnimationFrame(() => ScrollTrigger.refresh());
    quiz.refresh();
    resetTyping();
    refreshBooking();
  }

  $("#lang-toggle").addEventListener("click", () => applyLang(lang === "en" ? "ar" : "en", true));

  /* ---------------- Light / dark theme ---------------- */
  const themeBtn = $("#theme-toggle");
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const theme = () => root.getAttribute("data-theme") === "light" ? "light" : "dark";
  function applyTheme(next, save) {
    root.setAttribute("data-theme", next);
    if (save) { try { localStorage.setItem("rafaq-theme", next); } catch (e) {} }
    themeBtn.setAttribute("aria-label", next === "light" ? "Switch to dark mode" : "Switch to light mode");
    if (themeMeta) themeMeta.setAttribute("content", next === "light" ? "#e8f0fa" : "#010714");
    window.dispatchEvent(new CustomEvent("rafaq:theme", { detail: next }));
  }
  themeBtn.addEventListener("click", () => applyTheme(theme() === "light" ? "dark" : "light", true));
  // Follow the system setting until the visitor picks a theme themselves
  matchMedia("(prefers-color-scheme: light)").addEventListener("change", (e) => {
    let saved = null;
    try { saved = localStorage.getItem("rafaq-theme"); } catch (err) {}
    if (!saved) applyTheme(e.matches ? "light" : "dark", false);
  });
  applyTheme(theme(), false);

  /* ---------------- Smooth scroll ---------------- */
  let lenis = null;
  if (window.Lenis && !reduce && !lite) {
    lenis = new Lenis({ lerp: 0.09, smoothWheel: true });
    if (hasGSAP) {
      lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.add((time) => lenis && lenis.raf(time * 1000));
      gsap.ticker.lagSmoothing(0);
    } else {
      const raf = (time) => { if (lenis) { lenis.raf(time); requestAnimationFrame(raf); } };
      requestAnimationFrame(raf);
    }
  }

  function goTo(target, id) {
    closeMenu();
    if (lenis) lenis.scrollTo(target, { offset: id === "#home" ? 0 : -90, duration: 1.4 });
    else target.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
  }

  $$('a[href^="#"]').forEach((a) => {
    a.addEventListener("click", (e) => {
      const id = a.getAttribute("href");
      e.preventDefault();
      if (id === "#contact") return;
      const target = id.length > 1 ? $(id) : null;
      if (!target) return;
      goTo(target, id);
    });
  });

  /* ---------------- Nav & menu ---------------- */
  // The navbar stays in view and highlights the section you're reading
  const navLinks = $$('.nav-links a[href^="#"], .mobile-menu a[href^="#"]:not(.mobile-cta)');
  const spySections = [...new Set(navLinks.map((a) => a.getAttribute("href")))].map((id) => $(id)).filter(Boolean);
  let ticking = false;
  function setActive(id) {
    navLinks.forEach((a) => {
      const on = a.getAttribute("href") === id;
      a.classList.toggle("is-active", on);
      if (on) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
    });
  }
  function onScroll() {
    const line = innerHeight * 0.35;
    let current = null;
    spySections.forEach((sec) => { if (sec.getBoundingClientRect().top <= line) current = "#" + sec.id; });
    // At the very bottom, the last section is the one in view even if it's short
    if (innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4 && spySections.length) current = "#" + spySections[spySections.length - 1].id;
    setActive(current);
    ticking = false;
  }
  addEventListener("scroll", () => {
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  }, { passive: true });
  addEventListener("load", onScroll);
  onScroll();

  const burger = $("#burger");
  const mobileMenu = $("#mobile-menu");
  function setMenu(open) {
    root.classList.toggle("menu-open", open);
    burger.setAttribute("aria-expanded", String(open));
    mobileMenu.setAttribute("aria-hidden", String(!open));
    mobileMenu.inert = !open;
  }
  function closeMenu() { setMenu(false); }
  burger.addEventListener("click", () => setMenu(!root.classList.contains("menu-open")));
  // Move the same controls at the navigation breakpoint, preserving their state.
  const collapsedNav = matchMedia("(max-width: 960px)");
  const navActions = $(".nav-actions");
  const languageBtn = $("#lang-toggle");
  function placeNavSettings() {
    closeMenu();
    if (collapsedNav.matches) {
      $("#menu-theme-slot").append(themeBtn);
      $("#menu-lang-slot").append(languageBtn);
    } else {
      navActions.prepend(themeBtn, languageBtn);
    }
  }
  collapsedNav.addEventListener("change", placeNavSettings);
  placeNavSettings();

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && root.classList.contains("menu-open")) closeMenu();
  });

  /* ---------------- Custom cursor ---------------- */
  if (root.classList.contains("has-cursor")) {
    const cur = $("#cursor");
    const dot = $("#cursor-dot");
    const label = $("#cursor-label");
    let mx = innerWidth / 2, my = innerHeight / 2, cx = mx, cy = my;
    addEventListener("mousemove", (e) => {
      mx = e.clientX; my = e.clientY;
      dot.style.transform = `translate(${mx}px, ${my}px)`;
    });
    (function loop() {
      cx += (mx - cx) * 0.16;
      cy += (my - cy) * 0.16;
      cur.style.transform = `translate(${cx}px, ${cy}px)`;
      requestAnimationFrame(loop);
    })();
    document.addEventListener("mouseover", (e) => {
      const labelled = e.target.closest("[data-cursor]");
      const hover = e.target.closest("a, button, [data-tilt], .chips label, input, textarea");
      cur.classList.toggle("is-label", !!labelled);
      cur.classList.toggle("is-hover", !labelled && !!hover);
      if (labelled) label.textContent = t("cursor.view");
    });
    document.addEventListener("mouseleave", () => { cur.style.opacity = 0; dot.style.opacity = 0; });
    document.addEventListener("mouseenter", () => { cur.style.opacity = 1; dot.style.opacity = 1; });
  }

  /* ---------------- Magnetic buttons ---------------- */
  if (hasGSAP && finePointer && !reduce && !lite) {
    $$(".magnetic").forEach((el) => {
      el.addEventListener("mousemove", (e) => {
        const r = el.getBoundingClientRect();
        const x = e.clientX - r.left - r.width / 2;
        const y = e.clientY - r.top - r.height / 2;
        gsap.to(el, { x: x * 0.3, y: y * 0.4, duration: 0.5, ease: "power3.out" });
      });
      el.addEventListener("mouseleave", () => gsap.to(el, { x: 0, y: 0, duration: 0.6, ease: "power4.out" }));
    });
  }

  /* ---------------- Spotlight + tilt cards ---------------- */
  $$("[data-tilt]").forEach((card) => {
    card.addEventListener("mousemove", (e) => {
      const r = card.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      card.style.setProperty("--x", `${px * 100}%`);
      card.style.setProperty("--y", `${py * 100}%`);
      if (hasGSAP && !reduce && !lite) {
        gsap.to(card, { rotateY: (px - 0.5) * 10, rotateX: (0.5 - py) * 10, transformPerspective: 900, duration: 0.6, ease: "power3.out" });
      }
    });
    card.addEventListener("mouseleave", () => {
      if (hasGSAP && !reduce && !lite) gsap.to(card, { rotateY: 0, rotateX: 0, duration: 0.9, ease: "power3.out" });
    });
  });

  /* ---------------- Hero ink ----------------
     A dark, still background. Moving the cursor (or a finger) drops ink
     in the logo colours: it blooms, curls like ink in water, and fades
     over a few seconds. Nothing runs while nobody is moving. */
  function heroInk() {
    let canvas = $("#hero-canvas");
    const hero = $(".hero");

    // Preferred: a real fluid simulation on the GPU. Tried on a fresh canvas so a
    // failed WebGL attempt never blocks the simple canvas version below.
    if (!reduce && window.RafaqFluid) {
      const glCanvas = canvas.cloneNode(false);
      canvas.after(glCanvas);
      let fluid = null;
      const isLight = () => root.getAttribute("data-theme") === "light";
      try { fluid = window.RafaqFluid(glCanvas, { lite, light: isLight() }); } catch (e) { fluid = null; }
      if (fluid) {
        canvas.remove();
        const pos = (e) => { const r = glCanvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
        // The canvas sits behind the whole page, so listen everywhere
        addEventListener("pointermove", (e) => { const [x, y] = pos(e); fluid.move(x, y); }, { passive: true });
        addEventListener("pointerdown", (e) => { const [x, y] = pos(e); fluid.burst(x, y); fluid.move(x, y); }, { passive: true });
        document.documentElement.addEventListener("pointerleave", () => fluid.leave());
        document.addEventListener("visibilitychange", () => fluid.setVisible(!document.hidden));
        addEventListener("rafaq:theme", () => fluid.setTheme(isLight()));
        let rt;
        addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => fluid.resize(), 150); });
        // A single drop of ink by the logo once the page has loaded, as a hint
        setTimeout(() => {
          const mark = $("#hero-visual"), r = glCanvas.getBoundingClientRect();
          if (!mark || !r.width) return;
          const m = mark.getBoundingClientRect();
          fluid.burst(m.left + m.width / 2 - r.left, m.top + m.height / 2 - r.top);
        }, 1600);
        return;
      }
      glCanvas.remove();
    }

    // Fallback: soft canvas ink for devices without the GPU features above
    const ctx = canvas.getContext("2d", { alpha: false });
    let BG = [1, 7, 20];                                      // site background, swapped for light mode
    let blend = "screen";
    const setThemeColors = () => {
      const light = root.getAttribute("data-theme") === "light";
      BG = light ? [232, 240, 250] : [1, 7, 20];
      blend = light ? "source-over" : "screen";           // on a pale page ink darkens instead of glowing
    };
    setThemeColors();
    addEventListener("rafaq:theme", () => { setThemeColors(); paintBg(); });
    const PALETTE = [[84, 239, 228], [9, 221, 236], [1, 108, 240], [1, 95, 179], [1, 65, 136]];
    const MAX = lite ? 220 : 600;
    const RES = lite ? 0.35 : 0.5;                            // canvas pixels per CSS pixel

    // A few irregular, cloudy "ink" sprites per colour, built once and reused
    const sprites = PALETTE.map((c) => Array.from({ length: 3 }, () => {
      const s = document.createElement("canvas");
      s.width = s.height = 96;
      const g = s.getContext("2d");
      for (let k = 0; k < 9; k++) {
        const a = Math.random() * Math.PI * 2, d = Math.random() * 18;
        const x = 48 + Math.cos(a) * d, y = 48 + Math.sin(a) * d, r = 16 + Math.random() * 26;
        const grd = g.createRadialGradient(x, y, 0, x, y, r);
        grd.addColorStop(0, `rgba(${c},.34)`);
        grd.addColorStop(0.5, `rgba(${c},.14)`);
        grd.addColorStop(1, `rgba(${c},0)`);
        g.fillStyle = grd;
        g.fillRect(0, 0, 96, 96);
      }
      return s;
    }));

    let w = 1, h = 1, running = false, visible = true, quiet = 0, last = 0;
    const drops = [];
    const prev = { x: 0, y: 0, t: 0, has: false };

    function paintBg() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.fillStyle = `rgb(${BG})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    function resize() {
      w = canvas.clientWidth || innerWidth;
      h = canvas.clientHeight || innerHeight;
      canvas.width = Math.max(2, Math.round(w * RES));
      canvas.height = Math.max(2, Math.round(h * RES));
      paintBg();
    }

    // Colour slowly travels along the logo gradient as you move
    let hue = Math.random() * PALETTE.length;
    function drop(x, y, vx, vy, big) {
      if (drops.length >= MAX) drops.shift();
      hue = (hue + 0.035) % PALETTE.length;
      const ci = Math.floor((hue + (Math.random() - 0.5) * 0.8 + PALETTE.length) % PALETTE.length);
      // Spread a little to the side of the stroke so it billows instead of drawing a line
      const len = Math.hypot(vx, vy) || 1, nx = -vy / len, ny = vx / len;
      const side = (Math.random() - 0.5) * (big ? 30 : 16);
      drops.push({
        x: x + nx * side, y: y + ny * side,
        vx: vx * 0.1 + nx * side * 0.05 + (Math.random() - 0.5) * 1.2,
        vy: vy * 0.1 + ny * side * 0.05 + (Math.random() - 0.5) * 1.2,
        r: (big ? 26 : 12) + Math.random() * (big ? 24 : 12),
        grow: 2.4 + Math.random() * 2,
        life: 0,
        dur: 2.2 + Math.random() * 0.8,                          // seconds: a gentle lingering trail
        a: 0.18 + Math.random() * 0.14,
        rot: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 1.2,
        s: sprites[ci][(Math.random() * 3) | 0],
        seed: Math.random() * 100,
      });
    }

    function step(dt, t) {
      // Fade what was drawn before: this is what leaves the soft ink trails
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.fillStyle = `rgba(${BG},${Math.min(0.12, 2.5 * dt)})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.setTransform(RES, 0, 0, RES, 0, 0);
      ctx.globalCompositeOperation = blend;               // screen never burns out to white
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.life += dt / d.dur;
        if (d.life >= 1) { drops.splice(i, 1); continue; }
        // A gentle swirling current makes the ink curl instead of moving in straight lines
        const ang = Math.sin(d.x * 0.011 + t * 0.7 + d.seed) * Math.cos(d.y * 0.013 - t * 0.5) * Math.PI * 2;
        d.vx = d.vx * 0.93 + Math.cos(ang) * 0.35;
        d.vy = d.vy * 0.93 + Math.sin(ang) * 0.35 - 0.05;       // ink rises a touch, like warm water
        d.rot += d.spin * dt;
        d.x += d.vx * dt * 60;
        d.y += d.vy * dt * 60;
        const e = 1 - Math.pow(1 - d.life, 3);                   // blooms fast, then settles
        const r = d.r * (1 + (d.grow - 1) * e);
        ctx.globalAlpha = d.a * Math.min(1, d.life * 6) * Math.pow(1 - d.life, 1.8);
        ctx.translate(d.x, d.y); ctx.rotate(d.rot);
        ctx.drawImage(d.s, -r, -r, r * 2, r * 2);
        ctx.setTransform(RES, 0, 0, RES, 0, 0);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }

    function frame(now) {
      if (!running) return;
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      step(dt, now / 1000);
      // Once the ink has faded, stop completely until the next movement
      quiet = drops.length ? 0 : quiet + dt;
      if (quiet > 1.2 || !visible) { running = false; last = 0; paintBg(); return; }
      requestAnimationFrame(frame);
    }
    function wake() {
      if (running || !visible) return;
      running = true; quiet = 0;
      requestAnimationFrame(frame);
    }

    function move(e) {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const now = performance.now();
      if (!prev.has || now - prev.t > 120) { prev.x = x; prev.y = y; prev.t = now; prev.has = true; return; }
      const dx = x - prev.x, dy = y - prev.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 2) return;
      // More ink for faster strokes, laid along the path so it stays continuous
      const n = Math.min(lite ? 4 : 8, Math.ceil(dist / 10));
      for (let i = 1; i <= n; i++) drop(prev.x + (dx * i) / n, prev.y + (dy * i) / n, dx / n, dy / n, false);
      prev.x = x; prev.y = y; prev.t = now;
      wake();
    }
    function burst(x, y) {
      const n = lite ? 8 : 14;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
        drop(x + Math.cos(a) * 8, y + Math.sin(a) * 8, Math.cos(a) * 18, Math.sin(a) * 18, i % 2 === 0);
      }
      wake();
    }

    addEventListener("pointermove", move, { passive: true });
    addEventListener("pointerdown", (e) => {
      const r = canvas.getBoundingClientRect();
      burst(e.clientX - r.left, e.clientY - r.top);
      prev.has = false;
    }, { passive: true });
    document.documentElement.addEventListener("pointerleave", () => { prev.has = false; });

    let resizeTimer;
    addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 150); });
    resize();
    if (reduce) return; // reduced motion: keep the calm, dark background only

    document.addEventListener("visibilitychange", () => { visible = !document.hidden; });

    // A single drop of ink by the logo once the page has loaded, as a hint
    setTimeout(() => {
      const mark = $("#hero-visual");
      const r = canvas.getBoundingClientRect();
      if (!mark || !r.width) return;
      const m = mark.getBoundingClientRect();
      burst(m.left + m.width / 2 - r.left, m.top + m.height / 2 - r.top);
    }, 1600);
  }
  heroInk();


  /* About: type once on entry, preserving a complete accessible copy. */
  let typingTimer;
  let aboutVisible = false;
  function resetTyping() {
    const copy = $(".about-copy");
    clearTimeout(typingTimer);
    const old = $(".typing-copy");
    if (old) old.remove();
    copy.classList.remove("typing-source");
    if (!aboutVisible || reduce) return;
    const text = copy.textContent;
    const visual = document.createElement("p");
    visual.className = "about-copy typing-copy";
    visual.setAttribute("aria-hidden", "true");
    copy.classList.add("typing-source");
    copy.after(visual);
    let i = 0;
    function type() {
      visual.textContent = text.slice(0, i += 3);
      if (i < text.length) typingTimer = setTimeout(type, 24);
      else visual.classList.add("typed");
    }
    type();
  }
  const aboutObserver = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      aboutVisible = true;
      resetTyping();
      aboutObserver.disconnect();
    }
  }, { threshold: 0.2 });
  aboutObserver.observe($(".about-terminal"));

  const contactDialog = $("#contact-dialog");
  const bookView = $("#book-view");
  const msgView = $("#msg-view");
  const bookFrame = $("#book-frame");

  // Cal.com colours, matched to the site so the calendar looks like part of the page
  const CAL_VARS = {
    dark: {
      "cal-bg": "#010714", "cal-bg-muted": "#011940", "cal-bg-subtle": "#012B62", "cal-bg-emphasis": "#014188",
      "cal-border": "#12305a", "cal-border-subtle": "#0c2447", "cal-border-booker": "#12305a",
      "cal-text": "#FBFBFB", "cal-text-emphasis": "#FBFBFB", "cal-text-subtle": "#94a3c2", "cal-text-muted": "#6f80a3",
      "cal-brand": "#09DDEC", "cal-brand-emphasis": "#54EFE4", "cal-brand-text": "#011940",
    },
    light: {
      "cal-bg": "#e8f0fa", "cal-bg-muted": "#dde8f6", "cal-bg-subtle": "#d3e2f5", "cal-bg-emphasis": "#c3d7f1",
      "cal-border": "#c3d4ea", "cal-border-subtle": "#d3e0f0", "cal-border-booker": "#c3d4ea",
      "cal-text": "#011940", "cal-text-emphasis": "#011940", "cal-text-subtle": "#4a5b7a", "cal-text-muted": "#6b7a96",
      "cal-brand": "#016CF0", "cal-brand-emphasis": "#015FB3", "cal-brand-text": "#ffffff",
    },
  };
  const isCal = () => /(^|\.)cal\.com$/.test(new URL(BOOKING_URL).hostname);
  // Cal.com's own loader: it queues calls until embed.js arrives
  function calApi() {
    if (!window.Cal) {
      (function (C, A, L) { const p = (a, ar) => a.q.push(ar); const d = C.document; C.Cal = C.Cal || function () { const cal = C.Cal; const ar = arguments; if (!cal.loaded) { cal.ns = {}; cal.q = cal.q || []; d.head.appendChild(d.createElement("script")).src = A; cal.loaded = true; } if (ar[0] === L) { const api = function () { p(api, arguments); }; const namespace = ar[1]; api.q = api.q || []; if (typeof namespace === "string") { cal.ns[namespace] = cal.ns[namespace] || api; p(cal.ns[namespace], ar); p(cal, ["initNamespace", namespace]); } else p(cal, ar); return; } p(cal, ar); }; })(window, "https://app.cal.com/embed/embed.js", "init");
    }
    return window.Cal;
  }
  let calCount = 0;
  let bookedKey = "";
  // The calendar loads only when someone opens the popup, so the page itself stays light
  function loadBooking() {
    if (!BOOKING_URL) return;
    const dark = root.getAttribute("data-theme") !== "light";
    const key = (dark ? "dark" : "light") + lang;
    if (bookedKey === key && bookFrame.querySelector("iframe")) return;
    bookedKey = key;
    bookFrame.classList.remove("is-ready");
    bookFrame.querySelectorAll("iframe, cal-inline").forEach((n) => n.remove());
    const u = new URL(BOOKING_URL);
    if (isCal()) {
      const Cal = calApi();
      const ns = "rafaq" + ++calCount;
      const slot = document.createElement("div");
      slot.className = "book-slot";
      bookFrame.querySelectorAll(".book-slot").forEach((n) => n.remove());
      bookFrame.append(slot);
      Cal("init", ns, { origin: u.origin });
      Cal.ns[ns]("inline", { elementOrSelector: slot, calLink: u.pathname.replace(/^\//, ""), config: { layout: "month_view", theme: dark ? "dark" : "light" } });
      Cal.ns[ns]("ui", { theme: dark ? "dark" : "light", cssVarsPerTheme: CAL_VARS, hideEventTypeDetails: false, layout: "month_view" });
      Cal.ns[ns]("on", { action: "linkReady", callback: () => bookFrame.classList.add("is-ready") });
      Cal.ns[ns]("on", { action: "bookingSuccessfulV2", callback: showBooked });
      Cal.ns[ns]("on", { action: "bookingSuccessful", callback: showBooked });
      setTimeout(() => bookFrame.classList.add("is-ready"), 8000);
    } else {
      // Calendly or any other booking page, as a plain frame
      if (/calendly\.com$/.test(u.hostname)) {
        u.searchParams.set("embed_domain", location.hostname || "rafaqtech.com");
        u.searchParams.set("embed_type", "Inline");
        u.searchParams.set("hide_gdpr_banner", "1");
      }
      const frame = document.createElement("iframe");
      frame.title = t("bk.frame");
      frame.addEventListener("load", () => bookFrame.classList.add("is-ready"));
      frame.src = u.toString();
      bookFrame.append(frame);
    }
  }
  // Our own "you're booked" moment, shown the instant the calendar confirms a booking
  const bookDone = $("#book-done");
  function showBooked() {
    if (!bookDone.hidden) return;
    bookFrame.classList.add("is-booked");
    const burst = $(".book-burst", bookDone);
    burst.textContent = "";
    if (!reduce) {
      const colors = ["#54EFE4", "#09DDEC", "#016CF0", "#014188", "#ffffff"];
      for (let i = 0; i < 36; i++) {
        const p = document.createElement("i");
        const a = (i / 36) * Math.PI * 2 + Math.random() * 0.4;
        const d = 90 + Math.random() * 120;
        p.style.setProperty("--tx", Math.cos(a) * d + "px");
        p.style.setProperty("--ty", Math.sin(a) * d - 30 + "px");
        p.style.setProperty("--r", Math.round(Math.random() * 540 - 270) + "deg");
        p.style.setProperty("--delay", Math.random() * 0.15 + "s");
        p.style.background = colors[i % colors.length];
        if (i % 3 === 0) p.className = "dot";
        burst.append(p);
      }
    }
    bookDone.hidden = false;
    $(".book-done-title", bookDone).focus({ preventScroll: true });
  }
  addEventListener("message", (e) => {
    if (e.data && e.data.event === "calendly.event_scheduled") showBooked();
  });
  $(".book-done-close").addEventListener("click", () => contactDialog.close());
  if (BOOKING_URL && !BOOKING_LINK) window.RafaqPreviewBooked = showBooked;

  function refreshBooking() {
    if (!BOOKING_URL) return;
    if (contactDialog.open && !bookView.hidden) loadBooking();
    else bookedKey = "";
  }
  addEventListener("rafaq:theme", refreshBooking);

  function showView(which) {
    const book = which === "book" && !!BOOKING_URL;
    bookView.hidden = !book;
    msgView.hidden = book;
    contactDialog.classList.toggle("is-booking", book);
    contactDialog.setAttribute("aria-labelledby", book ? "contact-dialog-title" : "contact-dialog-msg-title");
    if (book) loadBooking();
  }
  $$("[data-view]", contactDialog).forEach((b) => b.addEventListener("click", () => {
    showView(b.dataset.view);
    (b.dataset.view === "msg" ? $("#f-name") : $(".dialog-close")).focus();
  }));

  function openContact(view) {
    closeMenu();
    if (contactDialog.open) return;
    showView(view || (BOOKING_URL ? "book" : "msg"));
    contactDialog.showModal();
    // A modal sits on its own top layer, so the custom cursor has to move inside it to stay visible
    contactDialog.append(...$$("#cursor, #cursor-dot"));
    if (lenis) lenis.stop();
    body.classList.add("contact-modal-open");
    if (!msgView.hidden) $("#f-name").focus();
  }
  window.RafaqOpenContact = openContact;

  /* ---------------- Booking bar on phones: shows once the hero is scrolled past ---------------- */
  const mbar = $("#mbar");
  if (mbar && "IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      const on = !entry.isIntersecting;
      mbar.classList.toggle("is-on", on);
      mbar.setAttribute("aria-hidden", String(!on));
      body.classList.toggle("mbar-on", on);
    }, { threshold: 0 }).observe($(".hero-actions"));
  }
  $$("[data-contact-open], a[href='#contact']").forEach((el) => el.addEventListener("click", (e) => {
    e.preventDefault();
    openContact();
  }));
  $(".dialog-close").addEventListener("click", () => contactDialog.close());
  contactDialog.addEventListener("click", (e) => { if (e.target === contactDialog) {
    const r = contactDialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) contactDialog.close();
  } });
  contactDialog.addEventListener("close", () => {
    if (!bookDone.hidden) { bookDone.hidden = true; bookFrame.classList.remove("is-booked"); bookedKey = ""; }
    body.prepend(...$$("#cursor, #cursor-dot"));
    body.classList.remove("contact-modal-open");
    if (lenis) lenis.start();
  });

  /* ---------------- "I want something like this" -> contact ---------------- */
  $$(".project-like").forEach((card) => {
    card.addEventListener("click", (e) => {
      e.preventDefault();
      const name = card.dataset.project || "";
      const msg = $("#f-msg");
      if (msg && !msg.value.trim()) msg.value = t("work.interest").replace("{name}", name);
      openContact();
    });
  });

  /* ---------------- Service-fit quiz ---------------- */
  const quiz = (() => {
    const card = $("#quiz-card");
    if (!card) return { refresh() {} };
    const steps = $$(".quiz-step", card);
    const resultEl = $(".quiz-result", card);
    const fill = $("#quiz-progress-fill");
    const answers = {};
    let stepIndex = 0;

    const ICON_UIUX = '<rect x="6" y="8" width="36" height="26" rx="4"/><path d="M6 16h36M16 40h16M24 34v6"/><circle cx="18" cy="25" r="3"/><path d="M26 22h10M26 27h6"/>';
    const ICON_WEB = '<path d="M17 14L7 24l10 10M31 14l10 10-10 10M27 10l-6 28"/>';
    const ICON_MOBILE = '<rect x="13" y="5" width="22" height="38" rx="5"/><path d="M21 10h6M22 37h4"/>';
    const ICON_AI = '<rect x="10" y="14" width="28" height="22" rx="6"/><circle cx="19" cy="25" r="2.5"/><circle cx="29" cy="25" r="2.5"/><path d="M24 14V8M20 8h8M5 22v6M43 22v6M19 31h10"/>';
    const ICON_COMPASS = '<circle cx="24" cy="24" r="18"/><path d="M31 17 21 21l-4 10 10-4 4-10Z"/>';

    const SERVICE = {
      uiux: { key: "svc.1.t", desc: "quiz.result.desc.uiux", icon: ICON_UIUX, chip: "uiux" },
      web: { key: "svc.2.t", desc: "quiz.result.desc.web", icon: ICON_WEB, chip: "web" },
      mobile: { key: "svc.3.t", desc: "quiz.result.desc.mobile", icon: ICON_MOBILE, chip: "mobile" },
      ai: { key: "svc.4.t", desc: "quiz.result.desc.ai", icon: ICON_AI, chip: "ai" },
      unsure: { key: "quiz.result.discoveryTitle", desc: "quiz.result.discoveryDesc", icon: ICON_COMPASS, chip: "uiux" },
    };

    function showStep(i) {
      steps.forEach((s, idx) => (s.hidden = idx !== i));
      resultEl.hidden = i < steps.length;
      fill.style.transform = `scaleX(${Math.min(i, steps.length) / steps.length})`;
    }

    function renderResult() {
      const conf = SERVICE[answers.service ? answers.service.value : "unsure"];
      $("#quiz-result-icon").innerHTML = `<svg viewBox="0 0 48 48">${conf.icon}</svg>`;
      $("#quiz-result-service").textContent = t(conf.key);
      $("#quiz-result-desc").textContent = t(conf.desc);
    }

    $$(".quiz-opt", card).forEach((btn) => {
      btn.addEventListener("click", () => {
        const group = btn.closest(".quiz-options");
        $$(".quiz-opt", group).forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
        answers[group.dataset.q] = { value: btn.dataset.value, label: btn.textContent.trim() };
        setTimeout(() => {
          if (stepIndex < steps.length - 1) { stepIndex++; showStep(stepIndex); }
          else { renderResult(); stepIndex = steps.length; showStep(stepIndex); }
        }, 260);
      });
    });

    $$(".quiz-back", card).forEach((btn) => {
      btn.addEventListener("click", () => { if (stepIndex > 0) { stepIndex--; showStep(stepIndex); } });
    });

    $("#quiz-restart").addEventListener("click", () => {
      answers.service = answers.timeline = answers.budget = null;
      $$(".quiz-opt", card).forEach((b) => b.classList.remove("is-active"));
      stepIndex = 0;
      showStep(0);
    });

    $("#quiz-cta").addEventListener("click", () => {
      const conf = SERVICE[answers.service ? answers.service.value : "unsure"];
      const chip = $(`.chips input[value="${conf.chip}"]`);
      if (chip) chip.checked = true;
      const msg = $("#f-msg");
      if (msg && !msg.value.trim()) {
        msg.value = t("quiz.summary")
          .replace("{service}", t(conf.key))
          .replace("{timeline}", answers.timeline ? answers.timeline.label : "—")
          .replace("{budget}", answers.budget ? answers.budget.label : "—");
      }
      openContact();
    });

    showStep(0);
    return { refresh: () => { if (!resultEl.hidden) renderResult(); } };
  })();

  /* ---------------- Contact form ---------------- */
  // Messages go to the Worker (/api/contact), which saves each one first and then sends it to the company inbox.
  const CONTACT_ENDPOINT = "/api/contact";

  const form = $("#contact-form");
  const note = $("#form-note");
  const sendBtn = form.querySelector('button[type="submit"]');
  const sendLabel = sendBtn.querySelector("span");
  function showNote(text, isErr) {
    note.textContent = text;
    note.classList.toggle("err", !!isErr);
    if (hasGSAP && !reduce) gsap.fromTo(note, { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, ease: "expo.out" });
  }
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (sendBtn.disabled) return;
    let firstBad = null;
    ["f-name", "f-email", "f-msg"].forEach((id) => {
      const input = $("#" + id);
      const valid = !!input.value.trim() && (input.type !== "email" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim()));
      input.parentElement.classList.toggle("invalid", !valid);
      input.setAttribute("aria-invalid", String(!valid));
      if (!valid && !firstBad) firstBad = input;
    });
    if (firstBad) { showNote(t("ct.err"), true); firstBad.focus(); return; }

    const name = $("#f-name").value.trim();
    const email = $("#f-email").value.trim();
    const message = $("#f-msg").value.trim();
    const services = $$('#contact-form input[name="svc"]:checked').map((c) => c.nextElementSibling.textContent.trim());
    const subject = t("ct.subject").replace("{name}", name);

    sendBtn.disabled = true;
    sendBtn.setAttribute("aria-busy", "true");
    const idle = sendLabel.textContent;
    sendLabel.textContent = t("ct.sending");
    try {
      const res = await fetch(CONTACT_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          name, email, services: services.join(", ") || "-", message, subject,
          website: form.querySelector('input[name="_honey"]').value,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || res.status);
      showNote(t("ct.ok"));
      form.reset();
    } catch (err) {
      // Nothing is lost: the text stays in the form, so the visitor can press Send again.
      showNote(t("ct.fail"), true);
    } finally {
      sendBtn.disabled = false;
      sendBtn.removeAttribute("aria-busy");
      sendLabel.textContent = idle;
    }
  });

  /* ---------------- Counters (fallback without GSAP) ---------------- */
  function setCounters() { $$(".count").forEach((c) => (c.textContent = c.dataset.to)); }

  /* ---------------- Motion ---------------- */
  function heroIntro() {
    const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
    tl.from(".hero-title .line > span", { yPercent: 115, rotate: 3, duration: 1.4, stagger: 0.12 })
      .to(".intro-fade", { opacity: 1, duration: 1.2, stagger: 0.12 }, 0.35)
      .from(".intro-fade", { y: 26, duration: 1.2, stagger: 0.12 }, 0.35)
      .from(".hero-visual", { scale: 0.7, opacity: 0, duration: 1.8 }, 0)
      .from(".nav", { opacity: 0, duration: 1 }, 0.2);
  }

  function scrollMotion() {
    // Hero parallax out
    gsap.to(".hero-copy", { yPercent: -18, opacity: 0.2, ease: "none", scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true } });
    gsap.to(".hero-visual", { yPercent: 25, ease: "none", scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true } });

    // Generic reveals
    ScrollTrigger.batch(".reveal", {
      start: "top 88%",
      once: true,
      onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, duration: 1.2, ease: "expo.out", stagger: 0.1, overwrite: "auto" }),
    });

    // Counters
    $$(".count").forEach((el) => {
      const obj = { v: 0 };
      ScrollTrigger.create({
        trigger: el, start: "top 90%", once: true,
        onEnter: () => gsap.to(obj, { v: +el.dataset.to, duration: 2.2, ease: "power3.out", onUpdate: () => (el.textContent = Math.round(obj.v)) }),
      });
    });

    // The project screenshot opens up as it enters
    $$(".project-shot").forEach((v) => {
      gsap.fromTo(v, { clipPath: "inset(12% 12% 12% 12% round 26px)" }, {
        clipPath: "inset(0% 0% 0% 0% round 26px)", ease: "none",
        scrollTrigger: { trigger: v, start: "top 95%", end: "top 45%", scrub: true },
      });
    });


    // Footer giant wordmark rises
    gsap.from(".footer-giant span", { yPercent: 50, opacity: 0, ease: "none", scrollTrigger: { trigger: ".footer", start: "top bottom", end: "bottom bottom", scrub: true } });
  }

  /* ---------------- Preloader ---------------- */
  function preloader(done) {
    const pre = $("#preloader");
    if (!hasGSAP || reduce) { pre.remove(); done(); return; }
    body.classList.add("loading");
    if (lenis) lenis.stop();
    const num = $("#pre-num");
    const counter = { v: 0 };
    gsap.set(".pre-mark", { scale: 0.6, y: -30, opacity: 0, transformOrigin: "50% 50%" });
    gsap.set(".pre-word span", { yPercent: 110 });

    const tl = gsap.timeline();
    tl.timeScale(lite ? 2.2 : 1.5); // keep the intro short so nobody waits
    tl
      .to(".pre-mark", { scale: 1, y: 0, opacity: 1, duration: 1.3, ease: "expo.out" })
      .to(counter, { v: 100, duration: 1.7, ease: "power2.inOut", onUpdate: () => (num.textContent = Math.round(counter.v)) }, 0)
      .to(".pre-word span", { yPercent: 0, duration: 0.9, ease: "expo.out", stagger: 0.08 }, 0.55)
      .to(".pre-mark", { scale: 1.2, duration: 0.25, ease: "power2.in" }, 1.55)
      .to(".pre-mark", { scale: 1, duration: 0.5, ease: "power3.out" })
      .to(".pre-curtain", { scaleY: 1, duration: 0.8, ease: "expo.inOut" }, "-=.35")
      .add(() => {
        gsap.set([".pre-mark", ".pre-word", ".pre-count"], { opacity: 0 });
        pre.style.background = "transparent";
        done();
      })
      .set(".pre-curtain", { transformOrigin: "50% 0%" })
      .to(".pre-curtain", { scaleY: 0, duration: 0.9, ease: "expo.inOut" })
      .add(() => {
        pre.remove();
        body.classList.remove("loading");
        if (lenis) lenis.start();
      });
  }

  /* ---------------- Boot ---------------- */
  if (lang !== "en") applyLang(lang, false);

  const start = () => {
    preloader(() => {
      if (hasGSAP && !reduce) {
        heroIntro();
        scrollMotion();
        ScrollTrigger.refresh();
      } else {
        setCounters();
      }
    });
  };
  if (document.fonts && document.fonts.ready) {
    Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 800))]).then(start);
  } else {
    start();
  }
})();
