/* ==========================================================
   بينه — the hero's 3D phones
   Two phones built in code (no model file): a metal frame, a glass front and back,
   the real app screens as textures. At rest the front phone sways on its own and now and
   then makes one slow turn; while its back is to the viewer the two phones trade screens.
   Both lean toward the pointer or the finger.

   When the hero is pinned, the scroll is the clock: the phones leave their place, grow
   to fill the screen and turn to put one app screen on show, then the other, and at the
   end shrink, rise and fade as the next section comes up from below. Scroll back and it
   all runs in reverse.

   This file is loaded only when it can be used (WebGL 2, motion welcome). Until it is
   ready, and whenever it cannot run, the page shows the ordinary picture of the phones.
   ========================================================== */
import * as THREE from './three.module.min.js';

const PI = Math.PI;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOut = t => 1 - Math.pow(1 - clamp(t), 3);
const easeInOut = t => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const sstep = (a, b, x) => { const t = clamp((x - a) / Math.max(1e-6, b - a)); return t * t * (3 - 2 * t); };

/* ----- shapes ----- */
function roundedRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -PI / 2, 0, false);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, PI / 2, false);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, PI / 2, PI, false);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, PI, PI * 1.5, false);
  return s;
}
// a flat rounded plate whose texture runs edge to edge
function plate(w, h, r, seg) {
  const g = new THREE.ShapeGeometry(roundedRect(w, h, r), seg);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5);
  return g;
}
function slab(w, h, r, depth, bevel, seg, bevelSeg) {
  const g = new THREE.ExtrudeGeometry(roundedRect(w - 2 * bevel, h - 2 * bevel, Math.max(.001, r - bevel)), {
    depth: depth - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: bevelSeg, curveSegments: seg
  });
  g.center();
  return g;
}

/* ----- soft studio light, made in code: a dark room with a few glowing panels, used for the reflections ----- */
function studio(renderer) {
  const s = new THREE.Scene(), made = [];
  const add = (geo, color, k, pos) => {
    const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    mat.color.multiplyScalar(k);
    const m = new THREE.Mesh(geo, mat);
    if (pos) { m.position.set(pos[0], pos[1], pos[2]); m.lookAt(0, 0, 0); }
    s.add(m); made.push(geo, mat);
  };
  add(new THREE.BoxGeometry(24, 24, 24), 0x06222E, 1);                    // the room: deep teal, so dark reflections stay in the brand's colour
  add(new THREE.PlaneGeometry(14, 7), 0xFFFFFF, 3.6, [0, 9, 3]);          // a wide soft light from above
  add(new THREE.PlaneGeometry(5, 11), 0xE8F6FA, 2.3, [-9, 2, 5]);         // the key light, from the left
  add(new THREE.PlaneGeometry(3, 10), 0x8FD0E2, 1.7, [9, 1, -2]);         // a light teal rim, from the right
  add(new THREE.PlaneGeometry(11, 6), 0xFFFFFF, .8, [0, -1, 10]);        // a gentle fill from the viewer's side
  add(new THREE.PlaneGeometry(9, 5), 0x5FA3B8, 1, [0, -9, 0]);          // a faint teal bounce from below
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(s, .04).texture;
  pm.dispose();
  made.forEach(o => o.dispose());
  return tex;
}

/* ----- one phone ----- */
const W = 1, H = 2.064, D = .092, R = .152;                               // the screen inside is 9 : 19.5, like the app screenshots
function buildPhone(mat, map, lite) {
  const g = new THREE.Group();
  const seg = lite ? 10 : 22;
  g.add(new THREE.Mesh(slab(W, H, R, D, .014, seg, lite ? 3 : 5), mat.frame));                        // the metal frame
  const front = new THREE.Mesh(plate(W - .03, H - .03, R - .015, seg), mat.glassBlack);               // the black glass face
  front.position.z = D / 2 + .0008; g.add(front);

  const sw = W - .088, sh = H - .088, sr = R - .044;
  const base = new THREE.Mesh(plate(sw, sh, sr, seg), new THREE.MeshBasicMaterial({ map, color: 0xF1F1F1, toneMapped: false }));   // a touch under full white, so the reflection never washes out the app's light greys
  base.position.z = D / 2 + .0016; g.add(base);
  const over = new THREE.Mesh(base.geometry, new THREE.MeshBasicMaterial({ map, color: 0xF1F1F1, toneMapped: false, transparent: true, opacity: 0, depthWrite: false }));
  over.position.z = D / 2 + .0022; over.visible = false; g.add(over);                                 // used only while one screen fades into another
  // the camera pill at the top of the screen (a screenshot of the app does not include it)
  const isle = new THREE.Mesh(plate(sw * .3, sh * .04, sh * .02 - .0004, lite ? 8 : 14), mat.isle);
  isle.position.set(0, sh / 2 - sh * .0325, D / 2 + .0026); g.add(isle);
  const eye = new THREE.Mesh(new THREE.CircleGeometry(sh * .0085, lite ? 12 : 20), mat.eye);
  eye.position.set(sw * .095, isle.position.y, D / 2 + .0028); g.add(eye);
  if (!lite) {                                                                                         // the glass over the screen: only its reflections
    const shine = new THREE.Mesh(front.geometry, mat.shine);
    shine.position.z = D / 2 + .003; g.add(shine);
  }

  const back = new THREE.Mesh(plate(W - .03, H - .03, R - .015, seg), mat.glassTeal);                 // the frosted glass back
  back.position.z = -(D / 2 + .0008); back.rotation.y = PI; g.add(back);
  const bump = new THREE.Mesh(slab(.38, .38, .11, .024, .007, lite ? 6 : 12, 3), mat.glassTeal2);     // the camera island
  bump.position.set(W / 2 - .26, H / 2 - .26, -(D / 2 + .01)); g.add(bump);
  const lensGeo = new THREE.CylinderGeometry(.07, .07, .014, lite ? 20 : 36), ringGeo = new THREE.CylinderGeometry(.084, .084, .01, lite ? 20 : 36);
  [[-.082, .082], [.082, -.082]].forEach(([dx, dy]) => {
    const ring = new THREE.Mesh(ringGeo, mat.frame), lens = new THREE.Mesh(lensGeo, mat.lens);
    ring.rotation.x = lens.rotation.x = PI / 2;
    ring.position.set(bump.position.x + dx, bump.position.y + dy, -(D / 2 + .024));
    lens.position.set(bump.position.x + dx, bump.position.y + dy, -(D / 2 + .029));
    g.add(ring, lens);
  });
  const key = (x, y, h) => { const k = new THREE.Mesh(new THREE.BoxGeometry(.016, h, .03), mat.frame); k.position.set(x, y, 0); g.add(k); };
  key(W / 2 + .004, .3, .3); key(-(W / 2 + .004), .46, .17); key(-(W / 2 + .004), .24, .17);          // side buttons

  return { g, base, over, fade: 0, next: null };
}

/* ----- the scene ----- */
export function init(holder, opts = {}) {
  const lite = !!opts.lite;
  const poster = !!opts.poster;                                          // one still frame at rest, 1918 x 1250: open the page with ?poster to remake the fallback picture
  const img = holder.querySelector('img');
  const canvas = document.createElement('canvas');
  canvas.className = 'hero__gl';
  canvas.setAttribute('aria-hidden', 'true');

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: poster });
  } catch (e) { return Promise.resolve(false); }
  if (!renderer.capabilities.isWebGL2) { renderer.dispose(); return Promise.resolve(false); }
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  const maxDpr = lite ? 1.5 : 2;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 1, .1, 50);
  const key = new THREE.DirectionalLight(0xFFFFFF, .8); key.position.set(-3, 4, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9FD8E8, .5); rim.position.set(4, 2, -3); scene.add(rim);

  const mat = {
    // a soft, satin finish: enough reflection to read as metal and glass, never a mirror
    frame: new THREE.MeshStandardMaterial({ color: 0x8FAAB4, metalness: 1, roughness: .44, envMapIntensity: .85 }),                       // brushed metal with a teal cast
    glassBlack: new THREE.MeshPhysicalMaterial({ color: 0x03080B, metalness: 0, roughness: .32, clearcoat: .45, clearcoatRoughness: .3, envMapIntensity: .45 }),
    glassTeal: new THREE.MeshPhysicalMaterial({ color: 0x0B4A65, metalness: .15, roughness: .56, clearcoat: .35, clearcoatRoughness: .45, envMapIntensity: .6 }),
    glassTeal2: new THREE.MeshPhysicalMaterial({ color: 0x0D5573, metalness: .2, roughness: .4, clearcoat: .5, clearcoatRoughness: .3, envMapIntensity: .65 }),
    lens: new THREE.MeshPhysicalMaterial({ color: 0x010405, metalness: 0, roughness: .16, clearcoat: .7, clearcoatRoughness: .15, envMapIntensity: .5 }),
    isle: new THREE.MeshBasicMaterial({ color: 0x020405, toneMapped: false }),
    eye: new THREE.MeshBasicMaterial({ color: 0x0B2533, toneMapped: false }),
    shine: new THREE.MeshPhysicalMaterial({ color: 0x000000, metalness: 0, roughness: .26, ior: 1.4, specularIntensity: .5, envMapIntensity: .1, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })   // the glass over the screen: a whisper of reflection, so the app stays readable
  };

  // a soft blob of shade behind each phone (cheaper and softer than real shadows)
  const blobTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(2,20,29,.95)'); gr.addColorStop(.45, 'rgba(2,20,29,.5)'); gr.addColorStop(1, 'rgba(2,20,29,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const blob = (w, h, o) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: o, depthWrite: false, toneMapped: false }));

  const loader = new THREE.TextureLoader();
  const load = url => new Promise((ok, no) => loader.load(url, t => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    ok(t);
  }, undefined, no));

  return Promise.all([load(opts.front), load(opts.rear)]).then(([texF, texR]) => {
    // The studio is handed to each material as its own reflection map. (Set on the scene instead, three.js would
    // ignore every material's own strength and reflect at full power, which is what made the screens glare.)
    const env = studio(renderer);
    Object.values(mat).forEach(m => { if ('envMapIntensity' in m) { m.envMap = env; m.needsUpdate = true; } });

    const root = new THREE.Group(); scene.add(root);
    const front = buildPhone(mat, texF, lite), rear = buildPhone(mat, texR, lite);
    // where the two phones sit in the old picture, in units of one phone width (the holder is two wide)
    const F = { x: .4, y: -.47, z: .22, yaw: -.3 }, B = { x: -.45, y: -.11, z: -.5, yaw: .27 };
    root.add(front.g, rear.g);
    const shadeF = blob(2.3, 3.4, .5), shadeB = blob(2.3, 3.4, .42);
    root.add(shadeF, shadeB);
    let screens = [texF, texR];                                         // [front, rear]

    /* place and size
       Normal layout: the canvas is a box around the holder, wider and taller than it, so the phones have room to turn.
       Pinned hero: the canvas covers the whole screen, and the phones start exactly where the holder is. */
    const show = holder.parentElement;
    const getState = opts.state || (() => ({ pin: false, pinv: 1, vh: innerHeight }));
    let vw = 0, vh = 0, unit = 1, worldW = 4, worldH = 2.6, baseX = 0, baseY = 0, pinNow = null, dirty = true;
    const size = () => {
      const st = getState();
      if (!dirty && st.pin === pinNow) return;
      const hw = holder.offsetWidth, hh = holder.offsetHeight, hl = holder.offsetLeft, ht = holder.offsetTop;
      if (!hw || !hh) return;
      dirty = false; pinNow = st.pin;
      let cl = hl - hw * .5, ct = ht - hh * .15, cw = hw * 2, ch = hh * 1.25, bw = cw, bh = ch;      // box on the page, and the drawing size
      if (poster) { bw = 1918; bh = 1250; }
      else if (pinNow) { cl = 0; ct = 0; cw = bw = show.clientWidth; ch = bh = show.clientHeight; }
      const s = canvas.style;
      s.left = cl + 'px'; s.top = ct + 'px'; s.width = cw + 'px'; s.height = ch + 'px';
      if (pinNow) s.transform = '';
      if (bw !== vw || bh !== vh) {
        vw = bw; vh = bh;
        const cap = lite ? 2.2e6 : 4.6e6;                                // never more pixels than this, however large the screen
        renderer.setPixelRatio(poster ? 1 : Math.min(devicePixelRatio || 1, maxDpr, Math.sqrt(cap / (bw * bh))));
        renderer.setSize(bw, bh, false);
      }
      unit = 2 / hw * (cw / bw);                                         // the holder is two phone widths wide
      worldW = bw * unit; worldH = bh * unit;
      camera.aspect = bw / bh;
      camera.position.set(0, 0, (worldH / 2) / Math.tan(camera.fov * PI / 360));
      camera.updateProjectionMatrix();
      baseX = (hl + hw / 2 - cl - cw / 2) * (2 / hw);                    // where the holder's centre sits, measured from the canvas centre
      baseY = -(ht + hh / 2 - ct - ch / 2) * (2 / hw);
    };

    /* input */
    let px = 0, py = 0, tx = 0, ty = 0;
    const onMove = e => { tx = clamp(e.clientX / innerWidth * 2 - 1, -1, 1); ty = clamp(e.clientY / innerHeight * 2 - 1, -1, 1); };
    const onRest = e => { if (!e || e.pointerType !== 'mouse') { tx = 0; ty = 0; } };
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('pointerup', onRest, { passive: true });
    addEventListener('pointercancel', onRest, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { tx = 0; ty = 0; }, { passive: true });

    /* time */
    let t = 0, last = 0, raf = 0, seen = true, alive = true;
    let born = -1, turnAt = 5.2, turning = -1, traded = false;
    const TURN = 2.7, EVERY = 9.5;
    const fadeTo = (p, tex) => { p.over.material.map = tex; p.over.material.opacity = 0; p.over.visible = true; p.fade = .0001; p.next = tex; };
    let lastHx = 9, lastHy = 9, lastOp = -1, as = -1, settled = false;

    const frame = now => {
      raf = 0;
      if (!alive) return;
      const dt = Math.min(.05, (now - last) / 1000 || 0); last = now;
      t += dt;
      size();
      if (born < 0) born = t;
      const age = t - born;
      const k = 1 - Math.exp(-dt * 4.5);
      px += (tx - px) * k; py += (ty - py) * k;

      /* the scroll clock. Pinned: how many screens have been scrolled. On touch screens it is eased a little,
         since there is no smooth scrolling there to do it. */
      const st = getState(), on = st.pin && !poster;
      const raw = on ? scrollY / st.vh : 0;
      as = as < 0 || !lite ? raw : as + (raw - as) * (1 - Math.exp(-dt * 14));
      if (Math.abs(raw - as) < .0005) as = raw;
      const a = as;
      const sp = st.pin ? 0 : clamp(scrollY / (innerHeight * 1.1));       // not pinned: only a slight turn as the hero scrolls away
      const enter = st.pinv - 1;                                          // from here the next section is rising into view
      const b1 = lite ? Math.min(.6, enter) : .85;
      const s1 = on ? sstep(.04, b1, a) : 0;                              // rest → the front phone's screen on show
      const s2 = on && !lite ? sstep(b1 + .1, enter - .02, a) : 0;        // → the rear phone's screen on show (larger screens only)
      const ex = on ? sstep(enter + .2, enter + .95, a) : 0;              // → shrinking, turning away, fading
      // leaving, the phones rise at the page's own speed, so the next section follows them up at a steady distance
      const lx = on ? Math.max(0, a - enter - .2) : 0, lift = lx < .16 ? lx * lx / .32 : lx - .08;

      // at rest, the front phone's slow turn; halfway round, with its back to us, the phones trade screens
      let spin = 0;
      if (turning < 0 && age > turnAt && !poster && a < .05) { turning = t; traded = false; }
      if (turning >= 0) {
        const p = (t - turning) / TURN;
        spin = easeInOut(p) * PI * 2;
        if (!traded && p >= .5) {
          traded = true; screens = [screens[1], screens[0]];
          front.base.material.map = screens[0];
          fadeTo(rear, screens[1]);
        }
        if (p >= 1) { turning = -1; turnAt = age + EVERY; spin = 0; }
      }
      [front, rear].forEach(p => {
        if (!p.fade) return;
        p.fade = Math.min(1, p.fade + dt / .9);
        p.over.material.opacity = easeInOut(p.fade);
        if (p.fade >= 1) { p.base.material.map = p.next; p.over.visible = false; p.over.material.opacity = 0; p.fade = 0; }
      });

      const inF = easeOut(age / 1.7), inB = easeOut((age - .18) / 1.7);   // the entrance: both rise and settle, the rear one a beat later

      // the pair as a whole: from the holder's place to the middle of the screen and up to size, then up and away
      const big = clamp(Math.min(.76 * worldH / H, lite ? .88 * worldW / 1.25 : .8 * worldW / 2.7), 1, 2);
      root.scale.setScalar((1 + (big - 1) * s1) * (1 - .5 * ex));
      const cx1 = (lite ? -.3 : -.2) * big, cy1 = .42 * big - .05, cx2 = .2 * big, cy2 = .38 * big - .05;
      root.position.set(
        baseX + (cx1 - baseX) * s1 + (cx2 - cx1) * s2,
        baseY + (cy1 - baseY) * s1 + (cy2 - cy1) * s2 + worldH * lift,
        0);
      root.rotation.y = px * .17 + sp * .22 - .1 * s1 + .22 * s2 + .3 * ex;
      root.rotation.x = py * .09 - sp * .1 - .05 * s1 + .05 * s2;

      // each phone: rest → front screen on show → rear screen on show → leaving
      const calm = 1 - .65 * Math.max(s1, ex);                            // less sway while a screen is on show
      const fx = F.x + (.3 - F.x) * s1 + .5 * s2 + .1 * ex, fy = F.y + (-.4 - F.y) * s1 - .04 * s2, fz = F.z + (.3 - F.z) * s1 - .28 * s2;
      const fyaw = F.yaw + (-.1 - F.yaw) * s1 - .56 * s2 - .5 * ex;
      const bx = B.x + (-.64 - B.x) * s1 + .34 * s2 - .1 * ex, by = B.y + (-.2 - B.y) * s1 - .18 * s2, bz = B.z + (-.8 - B.z) * s1 + .68 * s2;
      const byaw = B.yaw + (.5 - B.yaw) * s1 - .45 * s2 + .55 * ex;
      const fg = front.g, rg = rear.g;
      fg.position.set(fx + px * .07, fy + Math.sin(t * .8) * .028 * calm + py * -.035 - (1 - inF) * 1.5 + sp * .1, fz);
      fg.rotation.set(.05 * (1 - s1) + Math.sin(t * .6 + 1) * .03 * calm + (1 - inF) * .35, fyaw + Math.sin(t * .45) * (lite ? .09 : .13) * calm + spin - (1 - inF) * 1.15 + sp * .45, (-.03 + Math.sin(t * .5) * .012) * calm);
      rg.position.set(bx + px * .03, by + Math.sin(t * .66 + 2.2) * .045 * calm + py * -.015 - (1 - inB) * 1.3 - sp * .06, bz);
      rg.rotation.set(.03 + Math.sin(t * .52 + 2) * .035 * calm + (1 - inB) * .3, byaw + Math.sin(t * .38 + 1.3) * .085 * calm + (1 - inB) * .95 - sp * .32, (.035 + Math.sin(t * .44 + .6) * .014) * calm);
      shadeF.position.set(fg.position.x + .1 - px * .05, fg.position.y - .2, fz - .56);
      shadeB.position.set(rg.position.x + .1 - px * .03, rg.position.y - .2, bz - .55);
      shadeF.material.opacity = .5 * inF * (1 - ex); shadeB.material.opacity = .42 * inB * (1 - ex);
      if (poster) {                                                      // the still: both phones at rest, no shade (the page gives the picture its own shadow)
        root.rotation.set(0, 0, 0);
        fg.position.set(F.x, F.y, F.z); fg.rotation.set(.05, F.yaw, -.03);
        rg.position.set(B.x, B.y, B.z); rg.rotation.set(.03, B.yaw, .035);
        shadeF.visible = shadeB.visible = false;
      }

      // the whole scene fades as it leaves
      if (!settled && age > 1.2) { settled = true; canvas.style.transition = 'none'; }
      const op = on ? +(1 - sstep(enter + .5, enter + .92, a)).toFixed(2) : 1;
      if (op !== lastOp) { lastOp = op; canvas.style.opacity = op < 1 ? op : ''; }

      // the label chips drift with the same pointer
      const hx = +px.toFixed(3), hy = +py.toFixed(3);
      if (hx !== lastHx || hy !== lastHy) { lastHx = hx; lastHy = hy; holder.style.setProperty('--hx', hx); holder.style.setProperty('--hy', hy); }

      renderer.render(scene, camera);
      if (poster) { holder.dataset.poster = 'ready'; return; }
      if (seen && !document.hidden && !gone()) raf = requestAnimationFrame(frame);
    };
    // the hero is fully scrolled away (when pinned it is still there, hidden behind the page)
    const gone = () => { const st = getState(); return st.pin ? scrollY > (st.pinv + .06) * st.vh : scrollY > innerHeight * 1.6; };
    const wake = () => { if (alive && seen && !document.hidden && !raf && !gone()) { last = performance.now(); raf = requestAnimationFrame(frame); } };

    /* run only while the hero can be seen */
    const io = new IntersectionObserver(es => { seen = es[0].isIntersecting; wake(); }, { rootMargin: '10% 0px' });
    io.observe(holder);
    document.addEventListener('visibilitychange', wake);
    addEventListener('scroll', wake, { passive: true });
    const again = () => { dirty = true; wake(); };
    if ('ResizeObserver' in window) { const ro = new ResizeObserver(again); ro.observe(holder); ro.observe(show); }
    addEventListener('resize', again, { passive: true });

    /* hand over from the picture to the scene */
    show.insertBefore(canvas, holder);                                   // beside the holder, not inside it: the scene is not tied to the holder's box
    holder._gl = canvas;
    size();
    renderer.compile(scene, camera);
    let out = null;
    const showPicture = () => { if (out) { out.cancel(); out = null; } if (img) img.style.visibility = ''; holder.classList.remove('is-3d'); canvas.classList.remove('is-on'); };
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); alive = false; cancelAnimationFrame(raf); raf = 0; showPicture(); });
    requestAnimationFrame(() => {
      holder.classList.add('is-3d'); canvas.classList.add('is-on');
      if (img && img.animate) {
        out = img.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 520, easing: 'ease', fill: 'forwards' });
        out.onfinish = () => { if (alive) img.style.visibility = 'hidden'; };
      } else if (img) img.style.visibility = 'hidden';
      wake();
    });
    return true;
  }).catch(() => { renderer.dispose(); return false; });
}
