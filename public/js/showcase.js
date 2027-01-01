/* ==========================================================
   RafaqTech: the hero device showcase (home page).
   A laptop and a phone show our live work. The screens scroll on their own (CSS), the two projects
   take turns every few seconds, the dots switch them by hand, and the devices lean towards the pointer.
   Reduced motion: no turns, no lean, no scrolling (the CSS stops it).
   ========================================================== */
(() => {
  "use strict";
  const hv = document.querySelector(".hero .hv");
  if (!hv) return;
  const stage = hv.querySelector(".hv-stage");
  const laptop = [...hv.querySelectorAll(".hv-laptop .hv-shot")];
  const phone = [...hv.querySelectorAll(".hv-phone .hv-shot")];
  const dots = [...hv.querySelectorAll(".hv-dots button")];
  const url = hv.querySelector(".hv-url");
  const urls = (hv.dataset.urls || "").split(",");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const TURN_MS = 9000;
  let cur = 0, timer = 0, inView = true;

  function show(i) {
    cur = i;
    laptop.forEach((img, k) => img.classList.toggle("is-on", k === i));
    // The phone shows the other project, so both stores are always on screen
    phone.forEach((img, k) => img.classList.toggle("is-on", k === i));
    dots.forEach((d, k) => d.setAttribute("aria-pressed", String(k === i)));
    if (url && urls[i]) {
      url.style.opacity = "0";
      setTimeout(() => { url.textContent = urls[i]; url.style.opacity = "1"; }, 200);
    }
    // Restart the scroll from the top of the page that just came in
    [laptop[i], phone[i]].forEach((img) => {
      if (!img) return;
      img.style.animation = "none";
      void img.offsetWidth;
      img.style.animation = "";
    });
  }
  function schedule() {
    clearTimeout(timer);
    if (reduce || !inView || document.hidden || laptop.length < 2) return;
    timer = setTimeout(() => { show((cur + 1) % laptop.length); schedule(); }, TURN_MS);
  }
  dots.forEach((d, k) => d.addEventListener("click", () => { show(k); schedule(); }));

  // Only run while the hero is on screen and the tab is visible
  new IntersectionObserver((entries) => {
    inView = entries.some((e) => e.isIntersecting);
    hv.classList.toggle("is-paused", !inView);
    schedule();
  }, { threshold: 0.1 }).observe(hv);
  document.addEventListener("visibilitychange", schedule);

  // Lean towards the pointer, a few degrees at most
  if (!reduce && matchMedia("(hover: hover) and (pointer: fine)").matches) {
    const hero = document.querySelector(".hero");
    let raf = 0;
    hero.addEventListener("pointermove", (e) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = hv.getBoundingClientRect();
        const x = (e.clientX - (r.left + r.width / 2)) / r.width;
        const y = (e.clientY - (r.top + r.height / 2)) / r.height;
        stage.style.setProperty("--ry", (Math.max(-1, Math.min(1, x)) * 7).toFixed(2) + "deg");
        stage.style.setProperty("--rx", (Math.max(-1, Math.min(1, -y)) * 5).toFixed(2) + "deg");
      });
    });
    hero.addEventListener("pointerleave", () => {
      stage.style.setProperty("--ry", "0deg");
      stage.style.setProperty("--rx", "0deg");
    });
  }
  schedule();
})();
