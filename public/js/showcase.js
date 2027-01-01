/* ==========================================================
   RafaqTech: the hero studio (home page).
   A browser window builds a website, then an online store, then a dashboard, block by block,
   while a phone, a code card and the team card float around it.
   Reduced motion: the first scene stays and nothing moves (the CSS stops the floating).
   ========================================================== */
(() => {
  "use strict";
  const hs = document.querySelector(".hero .hs");
  if (!hs) return;
  const scenes = [...hs.querySelectorAll(".hs-scene")];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const TURN_MS = 4200;
  let cur = 0, timer = 0, inView = true;

  function show(i) {
    cur = i;
    scenes.forEach((s, k) => s.classList.toggle("is-on", k === i));
  }
  function schedule() {
    clearTimeout(timer);
    if (reduce || !inView || document.hidden || scenes.length < 2) return;
    timer = setTimeout(() => { show((cur + 1) % scenes.length); schedule(); }, TURN_MS);
  }

  // Only run while the hero is on screen and the tab is visible
  new IntersectionObserver((entries) => {
    inView = entries.some((e) => e.isIntersecting);
    hs.classList.toggle("is-paused", !inView);
    schedule();
  }, { threshold: 0.1 }).observe(hs);
  document.addEventListener("visibilitychange", schedule);

  // On desktop the window and the phone lean gently away from each other as the pointer moves
  if (!reduce && matchMedia("(hover: hover) and (pointer: fine)").matches) {
    const hero = hs.closest(".hero");
    let raf = 0;
    hero.addEventListener("pointermove", (e) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = hero.getBoundingClientRect();
        hs.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
        hs.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
      });
    });
    hero.addEventListener("pointerleave", () => { hs.style.setProperty("--px", 0); hs.style.setProperty("--py", 0); });
  }

  schedule();
})();
