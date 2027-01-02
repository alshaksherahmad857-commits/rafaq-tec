/* ==========================================================
   RafaqTech — interactions & motion
   ========================================================== */
(() => {
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  // Safari before 14 only has addListener on MediaQueryList
  const onMedia = (mq, fn) => (mq.addEventListener ? mq.addEventListener("change", fn) : mq.addListener(fn));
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

  if (hasGSAP && window.ScrollTrigger && !reduce) root.classList.add("js");
  if (finePointer && !reduce && !lite) root.classList.add("has-cursor");
  if (hasGSAP && window.ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

  if ($("#year")) $("#year").textContent = new Date().getFullYear();

  /* ---------------- Language ---------------- */
  const i18nNodes = $$("[data-i18n]");
  i18nNodes.forEach((n) => (n.dataset.en = n.innerHTML));
  // A page with its own Arabic URL names it on the toggle (data-alt-href): the page language wins,
  // so /ar/ stays Arabic and / stays English. A ?lang= link only sends the visitor to the matching page.
  const altHref = ($("#lang-toggle") && $("#lang-toggle").dataset.altHref) || "";
  const urlLang = new URLSearchParams(location.search).get("lang");
  let lang = "en";
  if (altHref) {
    lang = root.lang === "ar" ? "ar" : "en";
    if ((urlLang === "ar" || urlLang === "en") && urlLang !== lang) location.replace(altHref + location.hash);
    try { localStorage.setItem("rafaq-lang", lang); } catch (e) {}
  } else {
    try { lang = localStorage.getItem("rafaq-lang") || "en"; } catch (e) {}
    // A ?lang=ar or ?lang=en link (used by search engines for the Arabic version) wins
    if (urlLang === "ar" || urlLang === "en") lang = urlLang;
  }

  const t = (key) => (I18N[lang] && I18N[lang][key]) || I18N.en[key] || key;
  // Dictionary text, or "" when the key is missing, so a label is never replaced by a raw key
  const tx = (key) => (I18N[lang] && I18N[lang][key]) || (I18N.en && I18N.en[key]) || "";
  // Each page has its own title and description keys: meta.title on the home page, meta.<page>.title elsewhere
  const META = root.dataset.meta ? "meta." + root.dataset.meta : "meta";

  function applyLang(next, animate) {
    lang = next;
    root.lang = next;
    root.dir = next === "ar" ? "rtl" : "ltr";
    i18nNodes.forEach((n) => {
      const ar = I18N.ar[n.dataset.i18n];
      n.innerHTML = next === "ar" && ar ? ar : n.dataset.en;
    });
    document.title = tx(META + ".title") || document.title;
    syncLabels();
    try { localStorage.setItem("rafaq-lang", next); } catch (e) {}
    if (animate && hasGSAP && !reduce) {
      gsap.fromTo("main, .nav-links, .footer", { opacity: 0.2 }, { opacity: 1, duration: 0.6, ease: "power2.out" });
    }
    if (window.ScrollTrigger) requestAnimationFrame(() => ScrollTrigger.refresh());
    resetTyping();
  }

  // Accessible names, privacy links and meta text for the current language
  function syncLabels() {
    $$("[data-i18n-aria]").forEach((n) => {
      const v = tx(n.dataset.i18nAria);
      if (v) n.setAttribute("aria-label", v);
    });
    themeBtn.setAttribute("aria-label", themeLabel());
    const privacyHref = lang === "ar" ? "/privacy.html#arabic" : "/privacy.html";
    $$('a[href^="/privacy.html"]').forEach((a) => a.setAttribute("href", privacyHref));
    const setMeta = (sel, v) => { const el = document.querySelector(sel); if (el && v) el.setAttribute("content", v); };
    const title = tx(META + ".title"), desc = tx(META + ".description");
    setMeta('meta[property="og:title"]', title);
    setMeta('meta[name="twitter:title"]', title);
    setMeta('meta[name="description"]', desc);
    setMeta('meta[property="og:description"]', desc);
    setMeta('meta[name="twitter:description"]', desc);
  }

  $("#lang-toggle").addEventListener("click", () => {
    // Pages with their own Arabic URL switch by going to the other page
    // The target page saves the language itself when it loads, and the hash keeps the section in view
    if (altHref) {
      location.href = altHref + location.hash;
      return;
    }
    applyLang(lang === "en" ? "ar" : "en", true);
  });

  /* ---------------- Light / dark theme ---------------- */
  const themeBtn = $("#theme-toggle");
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const theme = () => root.getAttribute("data-theme") === "light" ? "light" : "dark";
  // The button names the theme it switches to
  function themeLabel() {
    const toDark = theme() === "light";
    return tx(toDark ? "aria.themeDark" : "aria.themeLight") || (toDark ? "Switch to dark mode" : "Switch to light mode");
  }
  function applyTheme(next, save) {
    root.setAttribute("data-theme", next);
    if (save) { try { localStorage.setItem("rafaq-theme", next); } catch (e) {} }
    themeBtn.setAttribute("aria-label", themeLabel());
    if (themeMeta) themeMeta.setAttribute("content", next === "light" ? "#f5f8fc" : "#010714");
    window.dispatchEvent(new CustomEvent("rafaq:theme", { detail: next }));
  }
  themeBtn.addEventListener("click", () => applyTheme(theme() === "light" ? "dark" : "light", true));
  // Light is the default; only the visitor's own choice changes it (the system setting does not)
  applyTheme(theme(), false);

  /* ---------------- Smooth scroll ---------------- */
  let lenis = null;
  if (window.Lenis && !reduce && !lite) {
    lenis = new Lenis({ lerp: 0.09, smoothWheel: true });
    if (hasGSAP) {
      if (hasGSAP && window.ScrollTrigger) lenis.on("scroll", ScrollTrigger.update);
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

  // Links to a section of this same page ("#work", or "/#work" while on the home page) scroll smoothly
  const samePageHash = (a) => {
    const href = a.getAttribute("href") || "";
    if (href.startsWith("#")) return href;
    if (!href.includes("#")) return null;
    const u = new URL(a.href, location.href);
    const here = location.pathname.replace(/index\.html$/, "");
    return u.origin === location.origin && u.pathname.replace(/index\.html$/, "") === here ? u.hash : null;
  };
  $$('a[href*="#"]').forEach((a) => {
    const id = samePageHash(a);
    if (!id) return;
    a.addEventListener("click", (e) => {
      e.preventDefault();
      if (id === "#contact") return;
      const target = id.length > 1 ? $(id) : null;
      if (!target) return;
      goTo(target, id);
      // The skip link moves keyboard focus to the page content, not only the scroll position
      if (id === "#main-content") {
        target.setAttribute("tabindex", "-1");
        target.focus({ preventScroll: true });
      }
    });
  });

  /* ---------------- Nav & menu ---------------- */
  // The navbar stays in view and highlights the section you're reading
  const navLinks = $$(".nav-links > a, .mobile-menu > a:not(.mobile-cta)").filter((a) => samePageHash(a));
  navLinks.forEach((a) => { a.dataset.spy = samePageHash(a); });
  const spySections = [...new Set(navLinks.map((a) => a.dataset.spy))].map((id) => $(id)).filter(Boolean);
  let ticking = false;
  function setActive(id) {
    navLinks.forEach((a) => {
      const on = a.dataset.spy === id;
      a.classList.toggle("is-active", on);
      if (on) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
    });
  }
  function onScroll() {
    const line = innerHeight * 0.35;
    let current = null;
    // A link is active only while its section crosses the reading line, so it turns off again below it
    spySections.forEach((sec) => { const r = sec.getBoundingClientRect(); if (r.top <= line && r.bottom > line) current = "#" + sec.id; });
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
    const hadFocus = mobileMenu.contains(document.activeElement); // read before inert blurs it
    root.classList.toggle("menu-open", open);
    burger.setAttribute("aria-expanded", String(open));
    mobileMenu.setAttribute("aria-hidden", String(!open));
    mobileMenu.inert = !open;
    if (open) { const first = mobileMenu.querySelector("summary, a"); if (first) first.focus(); }
    else if (hadFocus) burger.focus();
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
  onMedia(collapsedNav, placeNavSettings);
  placeNavSettings();

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && root.classList.contains("menu-open")) closeMenu();
  });

  /* ---------------- Services menu ----------------
     Opens on hover (mouse), on click or tap, and from the keyboard (Enter, Space or Arrow Down on the
     button; Escape closes and returns focus). It closes when focus or the pointer leaves it. */
  $$(".nav-drop").forEach((drop) => {
    const btn = drop.querySelector(".nav-drop-btn");
    const panel = drop.querySelector(".nav-drop-panel");
    if (!btn || !panel) return;
    let hoverTimer;
    const items = () => [...panel.querySelectorAll("a")];
    const setOpen = (open) => {
      drop.classList.toggle("is-open", open);
      btn.setAttribute("aria-expanded", String(open));
    };
    btn.addEventListener("click", () => setOpen(btn.getAttribute("aria-expanded") !== "true"));
    btn.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); const f = items()[0]; if (f) f.focus(); }
    });
    panel.addEventListener("keydown", (e) => {
      const list = items(), i = list.indexOf(document.activeElement);
      if (e.key === "ArrowDown") { e.preventDefault(); (list[i + 1] || list[0]).focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); (list[i - 1] || list[list.length - 1]).focus(); }
      else if (e.key === "Home") { e.preventDefault(); list[0].focus(); }
      else if (e.key === "End") { e.preventDefault(); list[list.length - 1].focus(); }
    });
    if (finePointer) {
      drop.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") { clearTimeout(hoverTimer); setOpen(true); } });
      drop.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") { clearTimeout(hoverTimer); hoverTimer = setTimeout(() => setOpen(false), 180); } });
    }
    drop.addEventListener("focusout", (e) => { if (!drop.contains(e.relatedTarget)) setOpen(false); });
    drop.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && drop.classList.contains("is-open")) { setOpen(false); btn.focus(); }
    });
    document.addEventListener("pointerdown", (e) => { if (!drop.contains(e.target)) setOpen(false); });
    panel.addEventListener("click", (e) => { if (e.target.closest("a")) setOpen(false); });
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
    if (!canvas) return;
    const hero = $(".hero");

    // Preferred: a real fluid simulation on the GPU. Tried on a fresh canvas so a
    // failed WebGL attempt never blocks the simple canvas version below.
    if (!reduce && window.RafaqFluid) {
      const glCanvas = canvas.cloneNode(false);
      canvas.after(glCanvas);
      let fluid = null;
      const isLight = () => root.getAttribute("data-theme") === "light";
      // The GPU dropped the context: switch to the 2D canvas ink. A canvas that has had
      // WebGL cannot give a 2D context, so the fallback needs a fresh element.
      const onLost = () => {
        const fresh = canvas.cloneNode(false);
        glCanvas.after(fresh);
        glCanvas.remove();
        canvasInk(fresh);
      };
      try { fluid = window.RafaqFluid(glCanvas, { lite, light: isLight(), onLost }); } catch (e) { fluid = null; }
      if (fluid) {
        canvas.remove();
        const pos = (e) => { const r = glCanvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
        // The canvas sits behind the whole page, so listen everywhere
        addEventListener("pointermove", (e) => { const [x, y] = pos(e); fluid.move(x, y); }, { passive: true });
        addEventListener("pointerdown", (e) => { const [x, y] = pos(e); fluid.move(x, y); }, { passive: true });
        document.documentElement.addEventListener("pointerleave", () => fluid.leave());
        document.addEventListener("visibilitychange", () => fluid.setVisible(!document.hidden));
        addEventListener("rafaq:theme", () => fluid.setTheme(isLight()));
        let rt;
        addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => fluid.resize(), 150); });
        return;
      }
      glCanvas.remove();
    }
    canvasInk(canvas);
  }

  // Soft canvas ink: the fallback for devices without the GPU features above
  function canvasInk(canvas) {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;
    let BG = [1, 7, 20];                                      // site background, swapped for light mode
    let blend = "screen";
    const setThemeColors = () => {
      const light = root.getAttribute("data-theme") === "light";
      BG = light ? [245, 248, 252] : [1, 7, 20];
      blend = "source-over";                              // same ink look in both themes           // on a pale page ink darkens instead of glowing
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
        r: (big ? 12 : 6) + Math.random() * (big ? 10 : 5),
        grow: 1.8 + Math.random() * 1.2,
        life: 0,
        dur: 0.9 + Math.random() * 0.4,                          // seconds: a short, light trail
        a: (blend === "screen" ? 0.16 : 0.08) + Math.random() * 0.08,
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
      ctx.fillStyle = `rgba(${BG},${Math.min(0.2, 5 * dt)})`;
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
      const n = Math.min(lite ? 3 : 5, Math.ceil(dist / 14));
      for (let i = 1; i <= n; i++) drop(prev.x + (dx * i) / n, prev.y + (dy * i) / n, dx / n, dy / n, false);
      prev.x = x; prev.y = y; prev.t = now;
      wake();
    }

    let resizeTimer;
    addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 150); });
    resize();
    if (reduce) return; // reduced motion: keep the calm, dark background only, no pointer ink

    addEventListener("pointermove", move, { passive: true });
    addEventListener("pointerdown", () => { prev.has = false; }, { passive: true });
    document.documentElement.addEventListener("pointerleave", () => { prev.has = false; });

    document.addEventListener("visibilitychange", () => { visible = !document.hidden; });

  }
  heroInk();
  // Reduced motion: also stop the hero's SMIL pulses
  const heroSvg = $(".cx-svg");
  if (reduce && heroSvg && typeof heroSvg.pauseAnimations === "function") heroSvg.pauseAnimations();


  /* About: type once on entry, preserving a complete accessible copy. */
  let typingTimer;
  let aboutVisible = false;
  function resetTyping() {
    const copy = $(".about-copy");
    clearTimeout(typingTimer);
    if (!copy) return;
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
  if ($(".about-terminal")) aboutObserver.observe($(".about-terminal"));

  // The live site has a contact dialog; the booking preview has a #booking form instead.
  // Either way, RafaqOpenContact opens whatever this page has, and does nothing if it has neither.
  const contactDialog = $("#contact-dialog");
  function openContact() {
    closeMenu();
    if (contactDialog) {
      // Browsers before Safari 15.4 have no showModal: send the visitor to email instead
      if (typeof contactDialog.showModal !== "function") { window.location.href = "mailto:info@rafaqtech.com"; return; }
      if (contactDialog.open) return;
      contactDialog.showModal();
      // A modal sits on its own top layer, so the custom cursor has to move inside it to stay visible
      contactDialog.append(...$$("#cursor, #cursor-dot"));
      if (lenis) lenis.stop();
      body.classList.add("contact-modal-open");
      const first = $("#f-name");
      if (first) first.focus();
      return;
    }
    const booking = $("#booking");
    if (booking) {
      goTo(booking, "#booking");
      const field = booking.querySelector("#bk-days button[data-day]") || booking.querySelector("select, input, textarea, button");
      if (field) field.focus({ preventScroll: true });
    }
  }
  window.RafaqOpenContact = openContact;
  $$("[data-contact-open], a[href='#contact']").forEach((el) => el.addEventListener("click", (e) => {
    e.preventDefault();
    openContact();
  }));
  if (contactDialog) {
    const closeBtn = $(".dialog-close");
    const closeDialog = () => { if (typeof contactDialog.close === "function") contactDialog.close(); };
    if (closeBtn) closeBtn.addEventListener("click", closeDialog);
    // Close on a click that both starts and ends on the backdrop. A text selection dragged
    // out of the dialog must not close it.
    let pressedBackdrop = false;
    contactDialog.addEventListener("mousedown", (e) => { pressedBackdrop = e.target === contactDialog; });
    contactDialog.addEventListener("click", (e) => {
      const started = pressedBackdrop;
      pressedBackdrop = false;
      if (!started || e.target !== contactDialog) return;
      const r = contactDialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDialog();
    });
    contactDialog.addEventListener("close", () => {
      body.prepend(...$$("#cursor, #cursor-dot"));
      body.classList.remove("contact-modal-open");
      if (lenis) lenis.start();
    });
  }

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

  /* ---------------- Contact form ---------------- */
  // Messages go to the Worker (/api/contact), which saves each one first and then sends it to the company inbox.
  const CONTACT_ENDPOINT = "/api/contact";
  const CONTACT_TIMEOUT_MS = 15000;

  // Not every page has the form (the booking preview does not): wire it only when all its parts exist
  const form = $("#contact-form");
  const note = $("#form-note");
  const sendBtn = form ? form.querySelector('button[type="submit"]') : null;
  const sendLabel = sendBtn ? sendBtn.querySelector("span") : null;
  const honey = form ? form.querySelector('input[name="_honey"]') : null;
  const contactReady = !!(form && note && sendBtn && sendLabel && honey && $("#f-name") && $("#f-email") && $("#f-msg"));
  function showNote(text, isErr) {
    note.textContent = text;
    note.classList.toggle("err", !!isErr);
    if (hasGSAP && !reduce) gsap.fromTo(note, { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, ease: "expo.out" });
  }
  if (contactReady) {
    form.addEventListener("submit", async (e) => {
      // Stop the native submit before anything else. The no-JS fallback is a mailto action,
      // so visitor data never goes into a URL.
      e.preventDefault();
      if (sendBtn.disabled) return;
      let firstBad = null;
      ["f-name", "f-email", "f-msg"].forEach((id) => {
        const input = $("#" + id);
        const v = input.value.trim();
        // Names and messages need at least 2 characters, the same minimum the server enforces
        const valid = input.type === "email" ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) : v.length >= 2;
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
      // Give up after 15 s, so a stalled connection cannot leave the button disabled
      const ctrl = typeof AbortController === "function" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), CONTACT_TIMEOUT_MS) : null;
      try {
        const res = await fetch(CONTACT_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            name, email, services: services.join(", ") || "-", message, subject,
            website: honey.value,
          }),
          signal: ctrl ? ctrl.signal : undefined,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || String(res.status));
        showNote(t("ct.ok"));
        form.reset();
      } catch (err) {
        // Nothing is lost: the text stays in the form, so the visitor can press Send again.
        // The daily limit gets its own message with the email address.
        showNote(err && err.message === "too_many" ? t("ct.limit") : t("ct.fail"), true);
      } finally {
        if (timer) clearTimeout(timer);
        sendBtn.disabled = false;
        sendBtn.removeAttribute("aria-busy");
        sendLabel.textContent = idle;
      }
    });
  }

  /* ---------------- Counters (fallback without GSAP) ---------------- */
  function setCounters() { $$(".count").forEach((c) => (c.textContent = c.dataset.to)); }

  /* ---------------- Motion ---------------- */
  function heroIntro() {
    if (!$(".hero-title")) return;
    const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
    tl.from(".hero-title .line > span", { yPercent: 115, rotate: 3, duration: 1.4, stagger: 0.12 })
      .to(".intro-fade", { opacity: 1, duration: 1.2, stagger: 0.12 }, 0.35)
      .from(".intro-fade", { y: 26, duration: 1.2, stagger: 0.12 }, 0.35)
      .from(".hero-visual", { y: 40, opacity: 0, duration: 1.6 }, 0.15);
  }

  function scrollMotion() {
    // Hero parallax out
    if ($(".hero-visual") && $(".hero") && !$(".hero-3d")) {
      gsap.to(".hero-visual", { yPercent: 10, ease: "none", scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true } });
    }

    // Generic reveals
    ScrollTrigger.batch(".reveal", {
      start: "top 88%",
      once: true,
      onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, duration: 1.2, ease: "expo.out", stagger: 0.1, overwrite: "auto" }),
    });

    // Groups come in one after another
    ScrollTrigger.batch(".stagger > *", {
      start: "top 90%",
      once: true,
      onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, duration: 1, ease: "expo.out", stagger: 0.09, overwrite: "auto" }),
    });

    // Project stages open up and the devices drift as you scroll
    $$(".proj-stage").forEach((st) => {
      gsap.fromTo(st, { clipPath: "inset(8% 6% 8% 6% round 40px)" }, {
        clipPath: "inset(0% 0% 0% 0% round 30px)", ease: "none",
        scrollTrigger: { trigger: st, start: "top 95%", end: "top 40%", scrub: true },
      });
      const hv = st.querySelector(".hv");
      if (hv) gsap.fromTo(hv, { yPercent: 4 }, { yPercent: -4, ease: "none", scrollTrigger: { trigger: st, start: "top bottom", end: "bottom top", scrub: true } });
    });

    // The line between the steps fills as you scroll
    $$(".svp-steps").forEach((el) => {
      const line = el.querySelector(".svp-line i");
      if (line) gsap.fromTo(line, { "--fill": 0 }, { "--fill": 1, ease: "none", scrollTrigger: { trigger: el, start: "top 80%", end: "bottom 60%", scrub: true } });
    });

    // Section titles slide up word by word feel: a short rise with a fade
    $$(".section-title:not(.reveal)").forEach((t) => {
      gsap.from(t, { y: 40, opacity: 0, duration: 1.1, ease: "expo.out", scrollTrigger: { trigger: t, start: "top 90%", once: true } });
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
    if ($(".footer-giant span")) gsap.from(".footer-giant span", { yPercent: 50, opacity: 0, ease: "none", scrollTrigger: { trigger: ".footer", start: "top bottom", end: "bottom bottom", scrub: true } });
  }

  /* ---------------- Preloader ---------------- */
  function preloader(done) {
    const pre = $("#preloader");
    if (!pre) { done(); return; }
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

  /* ---------------- Contact dock (right edge, every page) ---------------- */
  (function contactDock() {
    if ($(".dock")) return;
    const ar = root.lang === "ar";
    const t = ar
      ? { nav: "تواصل معنا", wa: "واتساب", call: "اتصل بنا", mail: "راسلنا", open: "اعرض واتساب والاتصال والإيميل", close: "إغلاق" }
      : { nav: "Contact us", wa: "WhatsApp", call: "Call us", mail: "Email us", open: "Show WhatsApp, call and email", close: "Close" };
    const ico = {
      wa: '<path d="M12.04 2a9.93 9.93 0 0 0-8.52 15.04L2 22l5.1-1.48A9.95 9.95 0 1 0 12.04 2zm5.8 14.12c-.25.7-1.43 1.33-1.98 1.38-.53.06-1.03.25-3.47-.72-2.92-1.15-4.77-4.15-4.92-4.34-.14-.19-1.17-1.56-1.17-2.97 0-1.42.74-2.12 1.01-2.41.26-.29.57-.36.76-.36h.55c.18 0 .42-.07.65.49.25.58.83 2 .9 2.15.08.14.12.31.03.5-.1.19-.14.31-.29.48l-.43.5c-.14.15-.29.31-.13.6.17.29.74 1.21 1.58 1.96 1.09.97 2 1.27 2.29 1.41.29.15.45.12.62-.07.17-.19.72-.84.91-1.13.19-.29.38-.24.65-.14.26.1 1.68.79 1.97.94.29.14.48.21.55.33.07.12.07.69-.17 1.39z"/>',
      call: '<path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24c1.12.37 2.33.57 3.57.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1.02l-2.2 2.2z"/>',
      mail: '<path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm-.4 4.25-7.07 4.42a1 1 0 0 1-1.06 0L4.4 8.25a.85.85 0 1 1 .9-1.44L12 11l6.7-4.19a.85.85 0 1 1 .9 1.44z"/>',
      chat: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.6c-.5.43-1.3.07-1.3-.6V16A2.5 2.5 0 0 1 4 13.5z"/>',
      x: '<path d="M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6 10.6 12 5 6.4z"/>',
    };
    const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ico[k]}</svg>`;
    const row = (cls, href, k, label, detail, ext) =>
      `<a class="dock-a ${cls}" href="${href}"${ext ? ' target="_blank" rel="noopener"' : ""} aria-label="${label}${ar ? "، " : ", "}${detail}"><span class="dock-t" aria-hidden="true"><b>${label}</b><small dir="ltr">${detail}</small></span><span class="dock-i">${svg(k)}</span></a>`;
    const nav = document.createElement("nav");
    nav.className = "dock";
    nav.setAttribute("aria-label", t.nav);
    nav.innerHTML =
      `<div class="dock-rows" id="dock-rows">` +
      row("dock-wa", "https://wa.me/962796217414?s=p", "wa", t.wa, "+962 79 621 7414", true) +
      row("dock-call", "tel:+962796217414", "call", t.call, "+962 79 621 7414") +
      row("dock-mail", "mailto:info@rafaqtech.com", "mail", t.mail, "info@rafaqtech.com") +
      `</div><button class="dock-toggle" type="button" aria-expanded="false" aria-controls="dock-rows" aria-label="${t.open}"><span class="dock-on">${svg("chat")}</span><span class="dock-off">${svg("x")}</span></button>`;
    body.appendChild(nav);
    const btn = nav.querySelector(".dock-toggle");
    const set = (open) => {
      nav.classList.toggle("is-open", open);
      btn.setAttribute("aria-expanded", String(open));
      btn.setAttribute("aria-label", open ? t.close : t.open);
    };
    btn.addEventListener("click", () => set(!nav.classList.contains("is-open")));
    document.addEventListener("click", (e) => { if (nav.classList.contains("is-open") && !nav.contains(e.target)) set(false); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && nav.classList.contains("is-open")) { set(false); btn.focus(); } });
  })();

  // If the 3D hero cannot start (old browser, blocked script), show the still picture instead
  const h3 = $(".hero-3d");
  if (h3) setTimeout(() => { if (!h3.classList.contains("is-ready")) h3.classList.add("is-static"); }, 9000);

  /* ---------------- Boot ---------------- */
  if (lang !== "en") applyLang(lang, false);
  else syncLabels();

  const start = () => {
    preloader(() => {
      if (hasGSAP && window.ScrollTrigger && !reduce) {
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
