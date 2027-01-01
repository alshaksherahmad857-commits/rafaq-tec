/* Preview only (redesign/site): the project screenshot settles into its frame as you scroll.
   Loaded after main.js, so GSAP and ScrollTrigger are already on the page. Reduced motion skips it. */
(function () {
  if (!window.gsap || !window.ScrollTrigger) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  gsap.registerPlugin(ScrollTrigger);

  document.querySelectorAll(".project-shot").forEach(function (shot) {
    // Each language and theme has its own picture; the hidden ones are harmless to animate
    var imgs = shot.querySelectorAll("img");
    if (!imgs.length) return;
    gsap.fromTo(imgs, { scale: 1.14, yPercent: -4 }, {
      scale: 1, yPercent: 0, ease: "none",
      scrollTrigger: { trigger: shot, start: "top 85%", end: "bottom 40%", scrub: true }
    });
  });

  // Lazy images change the page height once they load, so measure again
  window.addEventListener("load", function () { ScrollTrigger.refresh(); });
})();
