/* ==========================================================
   RafaqTech — hero laptop and iPhone in 3D
   The laptop starts closed with the Rafaq logo on the lid and
   opens as the visitor scrolls through the hero.
   ========================================================== */
import * as THREE from "/vendor/three/three.module.min.js";
import { RoomEnvironment } from "/vendor/three/RoomEnvironment.js";

const host = document.querySelector(".hero-3d");
if (host) boot().catch((e) => { console.warn("hero3d", e); host.classList.add("is-static"); });

async function boot() {
  const root = document.documentElement;
  const rtl = root.dir === "rtl";
  const lang = root.lang === "ar" ? "ar" : "en";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const canvas = document.createElement("canvas");
  canvas.className = "hero-3d-canvas";
  canvas.setAttribute("aria-hidden", "true");
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch (e) {
    host.classList.add("is-static");
    return;
  }
  const small = innerWidth < 961;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.75 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.85;

  const camera = new THREE.PerspectiveCamera(26, 1, 1, 400);

  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(rtl ? 10 : -10, 60, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  sun.shadow.camera.left = -40; sun.shadow.camera.right = 40;
  sun.shadow.camera.top = 40; sun.shadow.camera.bottom = -40;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 140;
  sun.shadow.radius = 7; sun.shadow.bias = -0.0004;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xdfeaff, 0.5);
  fill.position.set(rtl ? -30 : 30, 18, -10);
  scene.add(fill);

  /* ---------- Textures ---------- */
  const loader = new THREE.TextureLoader();
  const load = (url) => new Promise((res, rej) => loader.load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; res(t); }, undefined, rej));
  const loadImg = (url) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });

  if (document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 900))]);
  // The screens follow the site's mode: light pages in light mode, dark pages in dark mode
  const mode = () => (root.getAttribute("data-theme") === "light" ? "light" : "dark");
  const shots = {};
  const shotsFor = (m) => (shots[m] = shots[m] || Promise.all([
    load(`/assets/hero/laptop-${lang}${m === "light" ? "-light" : ""}.webp?v=2`),
    load(`/assets/hero/phone-${lang}${m === "light" ? "-light" : ""}.webp?v=2`),
  ]));
  const startMode = mode();
  const [logoImg, maskImg, [siteTex, appTex]] = await Promise.all([loadImg("/assets/logo-mark-600.webp"), loadImg("/assets/logo-mask.png"), shotsFor(startMode)]);

  // The logo as a white shape, used to cut the lid logo out of polished metal
  const logoMask = (() => {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 512;
    const g = c.getContext("2d");
    // A clean white silhouette of the R, with no faint edges from the original picture
    const s = 440 / Math.max(maskImg.width, maskImg.height);
    const w = maskImg.width * s, h = maskImg.height * s;
    g.drawImage(maskImg, (512 - w) / 2, (512 - h) / 2, w, h);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 8;
    return t;
  })();

  // Start-up screen: the Rafaq logo and name on navy
  const splash = (w, h, size, light) => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    const bg = g.createRadialGradient(w / 2, h * 0.42, 10, w / 2, h * 0.5, Math.max(w, h) * 0.75);
    if (light) { bg.addColorStop(0, "#ffffff"); bg.addColorStop(0.6, "#f3f7fc"); bg.addColorStop(1, "#e6eef8"); }
    else { bg.addColorStop(0, "#02295e"); bg.addColorStop(0.55, "#011940"); bg.addColorStop(1, "#010714"); }
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const lw = size, lh = size * (logoImg.height / logoImg.width);
    g.drawImage(logoImg, (w - lw) / 2, h * 0.45 - lh / 2 - size * 0.18, lw, lh);
    const fs = Math.round(size * 0.3);
    g.textBaseline = "middle";
    g.font = `800 ${fs}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const a = "Rafaq", b = "Tech";
    g.font = `800 ${fs}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const wa = g.measureText(a).width;
    g.font = `500 ${fs}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const wb = g.measureText(b).width;
    const x0 = (w - wa - wb) / 2, y = h * 0.45 + lh / 2 + size * 0.14;
    g.fillStyle = light ? "#011940" : "#ffffff";
    g.font = `800 ${fs}px "Plus Jakarta Sans", system-ui, sans-serif`;
    g.fillText(a, x0, y);
    g.fillStyle = light ? "#016cf0" : "#9fd8ff";
    g.font = `500 ${fs}px "Plus Jakarta Sans", system-ui, sans-serif`;
    g.fillText(b, x0 + wa, y);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const splashes = {};
  const splashFor = (m) => (splashes[m] = splashes[m] || [splash(1440, 936, 250, m === "light"), splash(600, 1298, 190, m === "light")]);
  const [splashLaptop, splashPhone] = splashFor(startMode);

  /* ---------- Materials ---------- */
  const alu = new THREE.MeshPhysicalMaterial({ color: 0xd2d5da, metalness: 1, roughness: 0.34, clearcoat: 0.25, clearcoatRoughness: 0.4 });
  const aluDark = new THREE.MeshStandardMaterial({ color: 0x8d9096, metalness: 1, roughness: 0.42 });
  const polished = new THREE.MeshPhysicalMaterial({ color: 0xdde0e4, metalness: 1, roughness: 0.06, alphaMap: logoMask, transparent: true });
  const well = new THREE.MeshStandardMaterial({ color: 0x2b2d31, metalness: 0.2, roughness: 0.8 });
  const keyMat = new THREE.MeshStandardMaterial({ color: 0x17181b, metalness: 0.05, roughness: 0.55 });
  const pad = new THREE.MeshPhysicalMaterial({ color: 0xd3d5d9, metalness: 0.9, roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const padEdge = new THREE.MeshStandardMaterial({ color: 0x9a9da3, metalness: 1, roughness: 0.4 });
  const glassBlack = new THREE.MeshPhysicalMaterial({ color: 0x050607, metalness: 0, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  const inkBlack = new THREE.MeshBasicMaterial({ color: 0x020203 });
  const lens = new THREE.MeshPhysicalMaterial({ color: 0x0b1020, metalness: 0.3, roughness: 0.05, clearcoat: 1 });

  const screenMat = (tA, tB) => new THREE.ShaderMaterial({
    uniforms: { tA: { value: tA }, tB: { value: tB }, uA: { value: 0 }, uB: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `
      uniform sampler2D tA; uniform sampler2D tB; uniform float uA; uniform float uB; varying vec2 vUv;
      void main(){
        vec3 c = vec3(0.004, 0.005, 0.008);
        c = mix(c, texture2D(tA, vUv).rgb, uA);
        c = mix(c, texture2D(tB, vUv).rgb, uB);
        float glare = smoothstep(0.35, 1.0, vUv.x * 0.55 + vUv.y * 0.75) * 0.05;
        c += glare * max(uA, uB);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    toneMapped: false,
  });

  /* ---------- Shapes ---------- */
  const rrect = (w, h, r) => {
    const s = new THREE.Shape();
    const x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    return s;
  };
  // A rounded slab lying flat: footprint w x d, thickness t, bottom at y = 0
  const slab = (w, d, t, r, bevel = 0.1, segs = 14) => {
    const b = Math.min(bevel, t / 2.2);
    const g = new THREE.ExtrudeGeometry(rrect(w - 2 * b, d - 2 * b, Math.max(r - b, 0.01)), { depth: t - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 5, curveSegments: segs });
    g.rotateX(-Math.PI / 2);
    g.translate(0, b, 0);
    return g;
  };
  // A flat rounded panel facing up, with 0..1 UVs
  const panel = (w, h, r) => {
    const g = new THREE.ShapeGeometry(rrect(w, h, r), 16);
    const uv = g.attributes.uv, pos = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
    g.rotateX(-Math.PI / 2);
    return g;
  };
  const mesh = (g, m, shadow = true) => { const o = new THREE.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = shadow; return o; };

  /* ---------- Laptop ---------- */
  const W = 30.4, D = 21.4, TB = 0.62, TL = 0.5;
  const laptop = new THREE.Group();
  scene.add(laptop);

  laptop.add(mesh(slab(W, D, TB, 1.05, 0.16), alu));

  const wellMesh = mesh(panel(26.6, 10.6, 0.5), well, false);
  wellMesh.position.set(0, TB + 0.004, -D / 2 + 1.0 + 5.3);
  wellMesh.receiveShadow = true;
  laptop.add(wellMesh);

  // Keys
  const rows = [
    { h: 0.55, k: [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5] },
    { h: 1, k: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2] },
    { h: 1, k: [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5] },
    { h: 1, k: [1.75, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.25] },
    { h: 1, k: [2.25, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.75] },
    { h: 1, k: [1, 1, 1, 1.25, 5, 1.25, 1, 1, 1, 1.5] },
  ];
  const u = 25.9 / 15, gap = 0.2;
  let nKeys = 0;
  rows.forEach((r) => (nKeys += r.k.length));
  const keyGeo = slab(1, 1, 0.14, 0.12, 0.05, 6);
  const keys = new THREE.InstancedMesh(keyGeo, keyMat, nKeys);
  keys.castShadow = false; keys.receiveShadow = true;
  const mtx = new THREE.Matrix4();
  let zi = wellMesh.position.z - 10.6 / 2 + 0.5, idx = 0;
  rows.forEach((r) => {
    const rh = r.h * u;
    let x = -7.5 * u;
    r.k.forEach((kw) => {
      const w = kw * u - gap, d = rh - gap;
      mtx.makeScale(w, 1, d);
      mtx.setPosition(x + (kw * u) / 2, TB + 0.006, zi + rh / 2);
      keys.setMatrixAt(idx++, mtx);
      x += kw * u;
    });
    zi += rh;
  });
  laptop.add(keys);

  // Trackpad with a thin darker edge
  const padZ = D / 2 - 1.0 - 3.8;
  const edge = mesh(panel(12.5, 7.7, 0.62), padEdge, false);
  edge.position.set(0, TB + 0.003, padZ);
  laptop.add(edge);
  const padMesh = mesh(panel(12.4, 7.6, 0.58), pad, false);
  padMesh.position.set(0, TB + 0.006, padZ);
  padMesh.receiveShadow = true;
  laptop.add(padMesh);

  // Hinge
  const hinge = mesh(new THREE.CylinderGeometry(0.3, 0.3, W - 5, 24), aluDark);
  hinge.rotation.z = Math.PI / 2;
  hinge.position.set(0, TB - 0.05, -D / 2 + 0.25);
  laptop.add(hinge);

  // Lid: pivots on the hinge; closed it lies on the base
  const lid = new THREE.Group();
  lid.position.set(0, TB + 0.03, -D / 2 + 0.05);
  laptop.add(lid);
  const DL = D - 0.1;
  const shell = mesh(slab(W, DL, TL, 1.05, 0.14), alu);
  shell.position.z = DL / 2;
  lid.add(shell);

  const bezel = mesh(panel(W - 0.24, DL - 0.24, 0.9), glassBlack, false);
  bezel.rotation.x = Math.PI; // face down (the screen side)
  bezel.position.set(0, -0.004, DL / 2);
  lid.add(bezel);

  const SW = 29.5, SH = SW * (936 / 1440);
  let markDirty = null;
  const lapScreen = screenMat(splashLaptop, siteTex);
  const disp = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), lapScreen);
  disp.rotation.x = Math.PI / 2; // normal down, image top toward the far edge
  disp.position.set(0, -0.012, DL - 0.5 - SH / 2);
  lid.add(disp);

  const notch = new THREE.Mesh(panel(3.3, 0.8, 0.25), inkBlack);
  notch.rotation.x = Math.PI;
  notch.position.set(0, -0.018, DL - 0.5);
  lid.add(notch);
  const cam = new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), lens);
  cam.rotation.x = Math.PI / 2;
  cam.position.set(0, -0.022, DL - 0.32);
  lid.add(cam);

  // Rafaq logo on the outside of the lid, in polished metal of the same colour
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 6.2), polished);
  logo.rotation.x = -Math.PI / 2; // upright when the closed laptop is seen from the front
  logo.position.set(0, TL + 0.006, DL / 2);
  lid.add(logo);

  /* ---------- iPhone ---------- */
  const PW = 7.16, PH = 14.76, PT = 0.83;
  const phone = new THREE.Group();
  scene.add(phone);
  const body = new THREE.Group(); // bottom edge sits on the pivot
  body.position.z = -PH / 2;
  phone.add(body);
  body.add(mesh(slab(PW, PH, PT, 1.18, 0.2, 20), alu));
  const front = mesh(panel(PW - 0.12, PH - 0.12, 1.1), glassBlack, false);
  front.position.y = PT + 0.002;
  body.add(front);
  const phScreen = screenMat(splashPhone, appTex);
  const pd = new THREE.Mesh(panel(PW - 0.56, PH - 0.56, 0.9), phScreen);
  pd.position.y = PT + 0.006;
  body.add(pd);
  const island = new THREE.Mesh(panel(2.05, 0.6, 0.3), inkBlack);
  island.position.set(0, PT + 0.01, -PH / 2 + 0.28 + 0.62);
  body.add(island);
  // Side buttons
  const btn = (len, z, side) => {
    const b = mesh(new THREE.BoxGeometry(0.12, 0.34, len), alu);
    b.position.set(side * (PW / 2 + 0.03), PT / 2, z);
    body.add(b);
  };
  btn(0.55, -PH / 2 + 2.6, -1); btn(1.1, -PH / 2 + 3.9, -1); btn(1.1, -PH / 2 + 5.3, -1); btn(1.6, -PH / 2 + 4.6, 1);
  // Cameras on the back, seen when the phone stands
  const bump = mesh(slab(3.6, 3.6, 0.2, 0.9, 0.08), alu);
  bump.rotation.x = Math.PI;
  bump.position.set(-PW / 2 + 2.15, 0.02, -PH / 2 + 2.15);
  body.add(bump);

  let shown = startMode;
  window.addEventListener("rafaq:theme", async () => {
    const m = mode();
    if (m === shown) return;
    shown = m;
    const [st, at] = await shotsFor(m);
    if (m !== shown) return;
    const [sl, sp] = splashFor(m);
    lapScreen.uniforms.tA.value = sl; lapScreen.uniforms.tB.value = st;
    phScreen.uniforms.tA.value = sp; phScreen.uniforms.tB.value = at;
    if (typeof markDirty === "function") markDirty();
  });

  /* ---------- Floor shadow ---------- */
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: 0.12 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.01;
  floor.receiveShadow = true;
  scene.add(floor);
  const blob = (w, d, o) => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    const gr = g.createRadialGradient(64, 64, 6, 64, 64, 64);
    gr.addColorStop(0, `rgba(0,8,30,${o})`); gr.addColorStop(1, "rgba(0,8,30,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.002;
    return m;
  };
  scene.add(blob(W * 1.35, D * 1.45, 0.42));
  const phoneBlob = blob(PW * 1.7, PH * 1.35, 0.35);
  scene.add(phoneBlob);

  /* ---------- Layout and scroll ---------- */
  const side = rtl ? -1 : 1;
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const lerp = (a, b, t) => a + (b - a) * t;
  const target = new THREE.Vector3();
  const FIT = 0.86, box = new THREE.Box3(), sphere = new THREE.Sphere();
  let progress = reduce ? 1 : 0, px = 0, py = 0, tpx = 0, tpy = 0;

  function place() {
    const p = progress;
    const open = ease(clamp(p / 0.72));
    lid.rotation.x = -1.9 * open;

    const stand = ease(clamp((p - 0.3) / 0.55));
    phone.position.set(side * lerp(20, 15.2, stand), 0, lerp(9.5, 14.2, stand));
    phone.rotation.set(0, 0, 0);
    phone.rotation.y = -side * lerp(0.28, 0.42, stand);
    phone.rotateX(1.36 * stand);
    phoneBlob.position.set(phone.position.x - side * 0.2, 0.002, phone.position.z - lerp(PH / 2, 0.9, stand));
    phoneBlob.rotation.z = phone.rotation.y;
    phoneBlob.scale.set(1, lerp(1, 0.32, stand), 1);

    lapScreen.uniforms.uA.value = clamp((p - 0.28) / 0.14);
    lapScreen.uniforms.uB.value = clamp((p - 0.62) / 0.16);
    phScreen.uniforms.uA.value = 1;
    phScreen.uniforms.uB.value = clamp((p - 0.5) / 0.16);

    const c = ease(clamp(p / 0.9));
    const elev = THREE.MathUtils.degToRad(lerp(62, 17, c) + py * 2.5);
    const az = THREE.MathUtils.degToRad(side * (lerp(-10, -24, c) + px * 4));
    // Frame whatever the devices cover right now, so nothing is cut off mid-turn
    laptop.updateMatrixWorld(true); phone.updateMatrixWorld(true);
    box.makeEmpty().expandByObject(laptop).expandByObject(phone);
    box.getBoundingSphere(sphere);
    target.copy(sphere.center);
    const vHalf = THREE.MathUtils.degToRad(camera.fov / 2);
    const hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
    const r = (sphere.radius / Math.sin(Math.min(vHalf, hHalf))) * FIT;
    camera.position.set(
      target.x + r * Math.cos(elev) * Math.sin(az),
      target.y + r * Math.sin(elev),
      target.z + r * Math.cos(elev) * Math.cos(az)
    );
    camera.lookAt(target);
  }

  let dirty = true;
  markDirty = () => { dirty = true; };
  const render = () => { place(); renderer.render(scene, camera); dirty = false; };
  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
  };
  host.appendChild(canvas);
  resize();
  new ResizeObserver(resize).observe(host);

  let visible = true;
  new IntersectionObserver((e) => { visible = e[0].isIntersecting; }, { rootMargin: "100px" }).observe(host);
  const loop = () => {
    requestAnimationFrame(loop);
    if (!visible) return;
    const nx = px + (tpx - px) * 0.08, ny = py + (tpy - py) * 0.08;
    if (Math.abs(nx - px) > 1e-4 || Math.abs(ny - py) > 1e-4) { px = nx; py = ny; dirty = true; }
    if (dirty) render();
  };
  render();
  host.classList.add("is-ready");
  requestAnimationFrame(loop);

  if (!reduce && matchMedia("(hover: hover) and (pointer: fine)").matches) {
    window.addEventListener("pointermove", (e) => {
      tpx = (e.clientX / innerWidth - 0.5) * 2;
      tpy = (e.clientY / innerHeight - 0.5) * 2;
    }, { passive: true });
  }

  // Scroll: pinned hero on desktop, a plain scrub on smaller screens
  const setP = (v) => { if (Math.abs(v - progress) > 1e-4) { progress = v; dirty = true; } };
  window.__hero3d = { set: (v) => { progress = v; render(); }, get progress() { return progress; } };
  if (reduce) return;
  const waitGsap = () => new Promise((res) => {
    const t0 = performance.now();
    const tick = () => (window.gsap && window.ScrollTrigger && document.documentElement.classList.contains("js") && !document.body.classList.contains("loading")) || performance.now() - t0 > 9000 ? res() : setTimeout(tick, 120);
    tick();
  });
  await waitGsap();
  if (!window.ScrollTrigger) {
    // No scroll library: fall back to a simple scroll listener
    const onScroll = () => { const r = host.getBoundingClientRect(); setP(clamp((innerHeight * 0.85 - r.top) / (innerHeight * 0.7))); };
    addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return;
  }
  const ST = window.ScrollTrigger;
  const hero = host.closest(".hero");
  const mm = window.gsap.matchMedia();
  mm.add("(min-width: 961px)", () => {
    ST.create({ trigger: hero, start: "top top", end: "+=110%", pin: true, scrub: 0.6, refreshPriority: 1, onUpdate: (s) => setP(s.progress) });
  });
  mm.add("(max-width: 960px)", () => {
    ST.create({ trigger: host, start: "top 78%", end: "bottom 35%", scrub: 0.5, onUpdate: (s) => setP(s.progress) });
  });
  if (ST.sort) ST.sort();
  ST.refresh();
  // The pinned hero adds scroll room, so a link like /#booking has to land again
  if (location.hash.length > 1) {
    let el = null;
    try { el = document.querySelector(decodeURIComponent(location.hash)); } catch (e) {}
    if (el && el !== hero) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 90);
  }
}
