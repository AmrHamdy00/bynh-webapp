/* بينه — the script for the inner pages (every page except the home page, which has its own: main.js).
   Small and plain: the mobile menu, things rising in as they come into view, the figures counting up,
   the registration steps on the lawyers' page (a line that fills with the scroll, a sample screen on a loop),
   and the about page's hero, which drifts a little with the scroll.
   No dependencies. */
(() => {
  'use strict';

  const d = document;
  const $ = (s, c = d) => c.querySelector(s);
  const $$ = (s, c = d) => Array.from(c.querySelectorAll(s));
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || /[?&]still\b/.test(location.search);

  /* ---------- mobile menu ---------- */
  const burger = $('.burger'), menu = $('#menu');
  if (burger && menu) {
    let open = false;
    const setMenu = on => {
      open = on;
      if (on) menu.hidden = false;
      requestAnimationFrame(() => menu.classList.toggle('is-open', on));
      burger.setAttribute('aria-expanded', String(on));
      burger.setAttribute('aria-label', on ? 'إغلاق القائمة' : 'فتح القائمة');
      d.body.style.overflow = on ? 'hidden' : '';
      if (window.bynhScroll) { if (on) window.bynhScroll.stop(); else window.bynhScroll.start(); }   // the smooth scroll rests while the menu covers the page
      if (!on) setTimeout(() => { if (!open) menu.hidden = true; }, 520);
    };
    burger.addEventListener('click', () => setMenu(!open));
    $$('a', menu).forEach(a => a.addEventListener('click', () => setMenu(false)));
    d.addEventListener('keydown', e => { if (e.key === 'Escape' && open) { setMenu(false); burger.focus(); } });
  }

  /* ---------- things rise in as they come into view ---------- */
  const rising = $$('.rv');
  if (still || !('IntersectionObserver' in window)) rising.forEach(el => el.classList.add('is-in'));
  else {
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-in');
      io.unobserve(e.target);
    }), { rootMargin: '0px 0px -8% 0px', threshold: .06 });
    rising.forEach(el => io.observe(el));
  }

  /* ---------- figures count up when they are first seen (Arabic-Indic digits, as written in the page) ---------- */
  const fmt = (n, group) => { try { return new Intl.NumberFormat('ar-SA', { useGrouping: group }).format(n).replace(/\u066C/g, ','); } catch (e) { return String(n); } };
  const figures = $$('[data-count]');
  if (!still && figures.length && 'IntersectionObserver' in window) {
    const run = el => {
      const end = +el.dataset.count, fin = el.textContent, t0 = performance.now();
      const group = el.dataset.group !== 'off';   // data-group="off": no thousands mark, for a figure written without one
      const step = t => {
        const p = Math.min(1, (t - t0) / 1800), e = 1 - Math.pow(1 - p, 4);
        el.textContent = p < 1 ? fmt(Math.round(end * e), group) : fin;
        if (p < 1) requestAnimationFrame(step);
      };
      el.textContent = fmt(0, group);
      requestAnimationFrame(step);
    };
    const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { seen.unobserve(e.target); run(e.target); } }), { threshold: .5 });
    figures.forEach(el => seen.observe(el));
  }

  /* ---------- registration steps: the line fills as the page scrolls ----------
     The "pen" sits 64% of the way down the screen. As the list passes it, the line fills from the first step's
     point to the last one's and each step lights up when the pen reaches it; scrolling back undoes it. */
  const reg = $('[data-reg]');
  if (reg) {
    const rail = $('.pg-reg__rail', reg), fill = $('.pg-reg__fill', reg), pen = $('.pg-reg__pen', reg);
    const steps = $$('.pg-reg__step', reg), last = Math.max(1, steps.length - 1);
    if (still) {
      steps.forEach(s => s.classList.add('is-on'));
      fill.style.transform = 'none';
    } else {
      let cur = 0, raf = 0;
      const frame = () => {
        raf = 0;
        const r = rail.getBoundingClientRect(), len = r.height || 1;
        const raw = (innerHeight * .64 - r.top) / len, goal = Math.min(1, Math.max(0, raw));
        cur += (goal - cur) * .16;
        if (Math.abs(goal - cur) < .0015) cur = goal;
        fill.style.transform = 'scaleY(' + cur.toFixed(4) + ')';
        pen.style.transform = 'translate3d(0,' + (cur * len).toFixed(1) + 'px,0)';
        pen.style.opacity = cur > .004 && cur < .996 ? '1' : '0';
        steps.forEach((s, i) => s.classList.toggle('is-on', i ? cur >= i / last - .04 : raw >= -.04));
        if (cur !== goal) raf = requestAnimationFrame(frame);
      };
      const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
      addEventListener('scroll', wake, { passive: true });
      addEventListener('resize', wake);
      wake();

      // hover: a soft light follows the pointer across the card, and the step's icon draws itself again
      if (matchMedia('(hover: hover) and (pointer: fine)').matches) steps.forEach(s => {
        const card = $('.pg-reg__card', s);
        s.addEventListener('pointermove', e => {
          const b = card.getBoundingClientRect();
          card.style.setProperty('--mx', (e.clientX - b.left).toFixed(0) + 'px');
          card.style.setProperty('--my', (e.clientY - b.top).toFixed(0) + 'px');
        });
        s.addEventListener('pointerenter', () => {
          if (!s.classList.contains('is-on') || !s.getAnimations) return;
          $$('.d', s).forEach(d => d.getAnimations().forEach(a => { a.cancel(); a.play(); }));
        });
      });
    }
  }

  /* ---------- the sample screen beside the steps ----------
     Plays on a loop while it is on screen: the number is typed, checked, confirmed, then the details fill in.
     The page is written with the finished screen, which is what shows with reduced motion or off screen. */
  const mock = $('[data-mock]');
  if (mock && !still && 'IntersectionObserver' in window) {
    const done = ['is-typed', 'is-ok', 'is-filled'];
    let timers = [];
    const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    const stop = () => { timers.forEach(clearTimeout); timers = []; };
    const rest = () => { stop(); mock.classList.remove('is-checking', 'is-out'); mock.classList.add(...done); };
    const play = () => {
      stop();
      mock.classList.remove('is-checking', 'is-out', ...done);
      at(600, () => mock.classList.add('is-typed'));
      at(2200, () => mock.classList.add('is-checking'));
      at(3300, () => { mock.classList.remove('is-checking'); mock.classList.add('is-ok'); });
      at(4400, () => mock.classList.add('is-filled'));
      at(8600, () => mock.classList.add('is-out'));
      at(9100, play);
    };
    new IntersectionObserver(es => es.forEach(e => (e.isIntersecting ? play : rest)()), { threshold: .3 }).observe(mock);
  }
  /* ---------- a hero that drifts a little as the page scrolls (about page) ----------
     Sets --sy (0 at the top of the page, 1 once the hero has scrolled away) and, with a mouse, --mx / --my
     (-1 to 1 across the hero). The stylesheet turns them into small moves of the picture and the words. */
  const hero = $('[data-parallax]');
  if (hero && !still) {
    const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
    let sy = 0, mx = 0, my = 0, gx = 0, gy = 0, raf = 0;
    const frame = () => {
      raf = 0;
      const r = hero.getBoundingClientRect();
      const goal = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height)));
      sy += (goal - sy) * .14; mx += (gx - mx) * .08; my += (gy - my) * .08;
      const rest = Math.abs(goal - sy) < .001 && Math.abs(gx - mx) < .002 && Math.abs(gy - my) < .002;
      if (rest) { sy = goal; mx = gx; my = gy; }
      hero.style.setProperty('--sy', sy.toFixed(4));
      hero.style.setProperty('--mx', mx.toFixed(3));
      hero.style.setProperty('--my', my.toFixed(3));
      if (!rest && r.bottom > -200) raf = requestAnimationFrame(frame);
    };
    const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
    addEventListener('scroll', wake, { passive: true });
    addEventListener('resize', wake);
    if (fine) {
      hero.addEventListener('pointermove', e => {
        const r = hero.getBoundingClientRect();
        gx = ((e.clientX - r.left) / r.width - .5) * 2; gy = ((e.clientY - r.top) / r.height - .5) * 2;
        wake();
      });
      hero.addEventListener('pointerleave', () => { gx = gy = 0; wake(); });
    }
    wake();
  }
})();
