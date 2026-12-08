/* بينه — fresh version. Plain JavaScript, no dependencies.

   One scroll engine drives the whole page:
   - a fixed, clean backdrop whose colour follows the scroll position, from paper to teal and back
   - the hero holds still while its teal window opens until it fills the screen
   - headlines, cards and visuals are tied to scroll progress, in and out
   Nothing triggers once: scroll back and it all plays in reverse.
   Add ?still to the address to preview the reduced-motion version. */
(() => {
  'use strict';

  const d = document;
  const html = d.documentElement;
  const $ = (s, c = d) => c.querySelector(s);
  const $$ = (s, c = d) => Array.from(c.querySelectorAll(s));
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const ease = t => t * t * (3 - 2 * t);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = matchMedia('(hover: none), (pointer: coarse)');
  const wide = matchMedia('(min-width: 900px)');
  const AR = '٠١٢٣٤٥٦٧٨٩';
  const toAr = n => String(n).replace(/\d/g, x => AR[x]);
  const still = reduce.matches || /[?&]still\b/.test(location.search);

  let lenis = null;   // the smooth-scroll instance (desktop only), taken from scroll.js further down

  /* ---------- hero: the headline number counts up as it appears ----------
     The page carries the final number; with motion welcome it starts from zero and climbs, fast at first
     and settling at the end. Its box is held at the final number's width so nothing around it moves. */
  const heroNum = $('[data-hero-count]');
  if (heroNum && !still) {
    const end = +heroNum.dataset.heroCount, fin = heroNum.textContent;
    const lock = () => {                                   // measure the final number in the current font, in em
      const keep = heroNum.textContent;
      heroNum.style.width = ''; heroNum.textContent = fin;
      const em = heroNum.getBoundingClientRect().width / parseFloat(getComputedStyle(heroNum).fontSize);
      heroNum.textContent = keep;
      if (em > 0) heroNum.style.width = em.toFixed(3) + 'em';
    };
    lock();
    if (d.fonts && d.fonts.ready) d.fonts.ready.then(lock);
    heroNum.textContent = toAr(0);
    const DUR = 2000, WAIT = 280;
    let t0 = 0;
    const climb = t => {
      if (!t0) t0 = t;
      const p = clamp((t - t0 - WAIT) / DUR), e = 1 - Math.pow(1 - p, 4);
      heroNum.textContent = p < 1 ? toAr(Math.round(end * e)) : fin;
      if (p < 1) requestAnimationFrame(climb);
    };
    requestAnimationFrame(climb);
  }

  /* ---------- hero: the 3D phones ----------
     The picture of the phones is what loads first and what stays when 3D is not an option:
     reduced motion, no WebGL 2, data saver. Otherwise the scene is fetched once the page has
     finished loading, and takes over from the picture when it is ready. */
  const SELF = d.currentScript && d.currentScript.src;
  const heroPhones = $('[data-phones]');
  const canGL = () => {
    try {
      const c = d.createElement('canvas'), gl = window.WebGL2RenderingContext && c.getContext('webgl2');
      if (!gl) return false;
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      const gpu = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      if (/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(gpu)) return false;   // no real GPU
      if ((navigator.deviceMemory || 8) < 4 || (navigator.hardwareConcurrency || 8) < 4) return false;   // low-end device
      return true;
    } catch (e) { return false; }
  };
  const saver = navigator.connection && navigator.connection.saveData;
  const isLite = () => html.classList.contains('lite');   // a device that can't keep up (perf.js): no 3D, no pinned hero
  if (heroPhones && SELF && !still && !saver && !isLite() && !/[?&]flat\b/.test(location.search) && canGL()) {
    const go = () => import(new URL('hero3d.js?v=9', SELF).href)
      .then(m => m.init(heroPhones, {
        lite: coarse.matches || !wide.matches,
        poster: /[?&]poster\b/.test(location.search),
        state: () => ({ pin, pinv: PINV, vh: VH }),          // the pinned scene's clock and length, kept by the scroll engine below
        front: new URL('../img/screen-front.jpg?v=1', SELF).href,   // the main (front) phone's screen
        rear: new URL('../img/screen-rear.jpg?v=1', SELF).href      // the second phone's screen
      }))
      .catch(() => {});                                   // any failure: the picture simply stays
    const later = () => { if (!isLite()) go(); };
    const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(later, { timeout: 1500 }) : setTimeout(later, 300));
    if (d.readyState === 'complete') idle(); else addEventListener('load', idle, { once: true });
  }

  /* ---------- mobile menu ---------- */
  const burger = $('.burger');
  const menu = $('#menu');
  let menuOpen = false;
  const setMenu = open => {
    menuOpen = open;
    if (open) menu.hidden = false;
    requestAnimationFrame(() => menu.classList.toggle('is-open', open));
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'إغلاق القائمة' : 'فتح القائمة');
    d.body.style.overflow = open ? 'hidden' : '';
    if (lenis) { if (open) lenis.stop(); else lenis.start(); }
    if (!open) setTimeout(() => { if (!menuOpen) menu.hidden = true; }, 520);
  };
  burger.addEventListener('click', () => setMenu(!menuOpen));
  $$('a', menu).forEach(a => a.addEventListener('click', () => setMenu(false)));
  d.addEventListener('keydown', e => { if (e.key === 'Escape' && menuOpen) { setMenu(false); burger.focus(); } });

  /* ---------- nav: mark the section you are in ---------- */
  const navLinks = $$('.nav__links a[href^="#"]');
  const spy = new IntersectionObserver(es => {
    es.forEach(e => {
      if (!e.isIntersecting) return;
      navLinks.forEach(a => a.classList.toggle('is-here', a.getAttribute('href') === '#' + e.target.id));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  $$('main > section[id]').forEach(s => spy.observe(s));

  /* ---------- statement: split into words (lit by the engine below) ---------- */
  const say = $('[data-words]');
  let words = [];
  if (say) {
    const parts = say.textContent.trim().split(/\s+/);
    say.setAttribute('aria-label', say.textContent.trim());
    say.textContent = '';
    parts.forEach((w, i) => {
      const s = d.createElement('span');
      s.className = 'wd'; s.textContent = w; s.setAttribute('aria-hidden', 'true');
      say.append(s, i < parts.length - 1 ? ' ' : '');
      words.push(s);
    });
    if (still) words.forEach(w => w.classList.add('is-lit'));
  }

  /* ---------- need finder: pick a need, see the matching Bynh service ---------- */
  const finder = $('[data-finder]');
  if (finder) {
    const CONSULT = 'استشارة قانونية', SERVICE = 'خدمة قانونية';
    const C_FEE = 'أسعار الاستشارات تبدأ من 100 ريال، وتختلف حسب تقدير كل محامي لأتعابه.';
    const S_HOW = 'من الصفحة الرئيسية في التطبيق: «الخدمات القانونية»، ثم عبّئ الطلب بالتفاصيل كاملة مع المرفقات، ثم اختر المحامين.';
    const S_FEE = 'يتلقى المحامون الذين تختارهم دعوات لتقديم عروض الأسعار.';
    const NEEDS = {
      text: { kind: CONSULT, icon: 'i-chat', name: 'استشارة عن طريق محادثة نصية', desc: 'تتم الاستشارة عبر الرسائل النصية، مع إمكانية إرسال الصور والمستندات المتعلقة بالقضية، مما يسهل على المحامي فهم التفاصيل وتقديم المشورة التي تحتاجها.', how: 'من الصفحة الرئيسية في التطبيق: «الاستشارات القانونية»، ثم التخصص، ثم المحامي المناسب.', fee: C_FEE },
      instant: { kind: CONSULT, icon: 'i-video', name: 'استشارة صوتية أو مرئية فورية', desc: 'تتم الاستشارة الفورية عبر الصوت والصورة أو عبر الكتابة، مع إمكانية إرسال الصور والمستندات المتعلقة بالقضية، مما يتيح لك الحصول على إجابات سريعة ودقيقة حسب احتياجاتك.', how: 'اختر مدة الاستشارة وصف موضوعها، وسيتم توصيلك بالمحامي المتواجد والمناسب لموضوعك خلال وقت قصير.', fee: C_FEE },
      scheduled: { kind: CONSULT, icon: 'i-calendar', name: 'استشارة مجدولة بموعد مسبق', desc: 'تتيح لك الاستشارة المجدولة تنظيم وقتك والتواصل مع المحامي مباشرة في الموعد المحدد، سواء عبر مكالمة صوتية أو مرئية أو من خلال الرسائل النصية.', how: 'اختر نوع التخصص القانوني، استعرض قائمة المحامين المتاحين، واحجز استشارتك في الموعد الذي تختاره.', fee: C_FEE },
      case: { kind: SERVICE, icon: 'i-case', name: 'دراسة قضية', desc: 'إذا كانت قضيتك معقدة وتحتاج إلى فحص شامل للعقود، الأحكام، والمرفقات للوصول إلى الإجابات الدقيقة.', how: S_HOW, fee: S_FEE },
      attend: { kind: SERVICE, icon: 'i-court', name: 'حضور الجلسات', desc: 'إذا كنت غير قادر على حضور الجلسة لأي سبب، نحن نوفر لك محاميا مختصا للحضور والترافع بالنيابة عنك.', how: S_HOW, fee: S_FEE },
      plead: { kind: SERVICE, icon: 'i-scales', name: 'الترافع والتوكيل', desc: 'توكيل محامي للترافع عنك في القضية حتى صدور الحكم الابتدائي أو القطعي، مع تقديم طلبات التنفيذ عند الحاجة.', how: S_HOW, fee: S_FEE },
      writing: { kind: SERVICE, icon: 'i-pen', name: 'كتابات قانونية', desc: 'صياغة اللوائح، المذكرات، الاعتراضات، و صحائف الدعوى بطريقة قانونية دقيقة واحترافية.', how: S_HOW, fee: S_FEE },
      contract: { kind: SERVICE, icon: 'i-contract', name: 'العقود والاتفاقيات', desc: 'صياغة ومراجعة العقود والاتفاقيات القانونية، مع دراسة إمكانية فسخها أو تعديل شروطها.', how: S_HOW, fee: S_FEE },
      enforce: { kind: SERVICE, icon: 'i-stamp', name: 'طلبات تنفيذ', desc: 'رفع طلبات التنفيذ ومتابعة الإجراءات حتى الانتهاء من كافة الإجراءات أمام محكمة التنفيذ.', how: S_HOW, fee: S_FEE },
      trademark: { kind: SERVICE, icon: 'i-badge', name: 'تسجيل العلامات التجارية', desc: 'إنشاء العلامة التجارية ومراجعة تسجيل العلامات التجارية وغيرها من الإرشادات حول الملكية الفكرية.', how: S_HOW, fee: S_FEE },
      gov: { kind: SERVICE, icon: 'i-gov', name: 'مراجعة الجهات والدوائر الحكومية', desc: 'تقديم الدعم والمساعدة القانونية في مراجعة الإجراءات لدى الوزارات، الشركات، المرور أو أي دائرة حكومية لضمان سير الأمور بشكل قانوني وسليم.', how: S_HOW, fee: S_FEE }
    };
    const card = $('[data-match]', finder);
    const slot = k => $(`[data-m="${k}"]`, card);
    const buttons = $$('.need', finder);
    let swapT = 0;
    const fill = n => {
      slot('kind').textContent = n.kind;
      slot('name').textContent = n.name;
      slot('desc').textContent = n.desc;
      slot('how').textContent = n.how;
      slot('fee').textContent = n.fee;
      slot('icon').setAttribute('href', '#' + n.icon);
    };
    buttons.forEach(b => b.addEventListener('click', () => {
      const n = NEEDS[b.dataset.need];
      if (!n || b.classList.contains('is-on')) return;
      buttons.forEach(x => { const on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', String(on)); });
      clearTimeout(swapT);
      if (still) { fill(n); return; }
      card.classList.add('is-swap');
      swapT = setTimeout(() => { fill(n); card.classList.remove('is-swap'); }, 260);
      if (!wide.matches) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }));
  }

  /* ---------- feature cards and consultation cards: each mockup plays when its card comes into view;
                a light follows the cursor; the call screen's timer counts down while it is on screen ---------- */
  const liveCards = $$('.bento .bcard, .modes__grid .mcard, .finder .needs, .finder .match__card, #lawyers .vp, #lawyers .vsteps');
  if (liveCards.length && !still) {
    const timerEl = $('[data-live-timer]');
    const timerCard = timerEl && timerEl.closest('.mcard');
    const START = 14 * 60 + 50;
    let secs = START, ticking = 0;
    const runTimer = on => {
      clearInterval(ticking); ticking = 0;
      if (!timerEl) return;
      if (!on) { secs = START; timerEl.textContent = '14:50'; return; }
      ticking = setInterval(() => {
        secs = secs > 0 ? secs - 1 : START;
        timerEl.textContent = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
      }, 1000);
    };
    const play = (card, on) => {
      if (card.classList.contains('is-play') === on) return;
      card.classList.toggle('is-play', on);
      if (card === timerCard) runTimer(on);
    };
    if ('IntersectionObserver' in window) {
      const playIO = new IntersectionObserver(es => es.forEach(e => {
        const tall = e.intersectionRatio >= .1 && e.boundingClientRect.height > innerHeight * .7 && e.target.closest('.finder');   // the need finder's cards can be taller than a phone screen: a tenth of one is already a lot
        if (e.intersectionRatio >= .35 || tall) play(e.target, true);         // enough of the card is on screen: run its little scene
        else if (!e.isIntersecting) play(e.target, false);                   // fully gone: reset, so it plays again next time
      }), { threshold: [0, .1, .35] });
      liveCards.forEach(c => playIO.observe(c));
    } else liveCards.forEach(c => play(c, true));
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
      liveCards.forEach(c => {
        let queued = 0, x = 0, y = 0;
        c.addEventListener('pointermove', e => {
          if (e.pointerType !== 'mouse') return;
          const r = c.getBoundingClientRect();
          x = e.clientX - r.left; y = e.clientY - r.top;
          if (!queued) queued = requestAnimationFrame(() => { queued = 0; c.style.setProperty('--mx', x.toFixed(0) + 'px'); c.style.setProperty('--my', y.toFixed(0) + 'px'); });
        }, { passive: true });
      });
    }
  }

  /* ---------- the lawyers' banner: its phone rises in on view and leans toward the pointer ---------- */
  const joinShot = $('[data-join-shot]');
  if (joinShot && !still) {
    const banner = joinShot.closest('.join'), jp = $('.join__phone', joinShot);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(es => es.forEach(e => {
        if (e.intersectionRatio >= .3) joinShot.classList.add('is-in');
        else if (!e.isIntersecting) joinShot.classList.remove('is-in');
      }), { threshold: [0, .3] }).observe(banner);
    } else joinShot.classList.add('is-in');
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
      const g = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 };
      let jRaf = 0;
      const step = () => {                                 // a soft spring toward where the pointer asks
        jRaf = 0;
        g.vx = (g.vx + (g.tx - g.x) * .08) * .8; g.vy = (g.vy + (g.ty - g.y) * .08) * .8;
        g.x += g.vx; g.y += g.vy;
        const busy = Math.abs(g.tx - g.x) + Math.abs(g.ty - g.y) + Math.abs(g.vx) + Math.abs(g.vy) > .01;
        if (!busy) { g.x = g.tx; g.y = g.ty; g.vx = g.vy = 0; }
        jp.style.setProperty('--ry', g.x.toFixed(2) + 'deg'); jp.style.setProperty('--rx', g.y.toFixed(2) + 'deg');
        if (busy) jRaf = requestAnimationFrame(step);
      };
      const kick = () => { if (!jRaf) jRaf = requestAnimationFrame(step); };
      banner.addEventListener('pointermove', e => {
        if (e.pointerType !== 'mouse') return;
        const r = banner.getBoundingClientRect();
        g.tx = clamp((e.clientX - r.left) / r.width - .5, -.5, .5) * 16;
        g.ty = clamp(.5 - (e.clientY - r.top) / r.height, -.5, .5) * 10;
        kick();
      }, { passive: true });
      banner.addEventListener('pointerleave', () => { g.tx = 0; g.ty = 0; kick(); }, { passive: true });
    }
  }

  /* ---------- services: the explorer ----------
     A tab list and a stack of panels (all nine panels are in the page, one shown). A service is
     chosen by click, by arrow keys, by swipe-and-tap on a phone, or by waiting: the bar on the
     chosen tab is a CSS animation, and when it ends the next service is chosen. Pausing that
     animation (pointer over the explorer, keyboard focus inside it, a finger on it, the pause
     button, the section off screen) is what pauses the auto-play. */
  const svx = $('[data-svx]');
  if (svx) {
    const tabsBox = $('.svx__tabs', svx), tabs = $$('.svx__tab', svx), panels = $$('.svx__panel', svx);
    const stage = $('[data-svx-stage]', svx), nowEl = $('[data-svx-now]', svx), pauseBtn = $('[data-svx-pause]', svx);
    const N = tabs.length, row = matchMedia('(max-width: 899px)');
    const two = n => String(n).padStart(2, '0');
    let cur = 0, heldT = 0, numT = 0;

    const hold = ms => { svx.classList.add('is-held'); clearTimeout(heldT); heldT = setTimeout(() => svx.classList.remove('is-held'), ms); };
    const countTo = (el, from, to) => {                    // the big number steps through the places in between
      clearInterval(numT);
      if (still || from === to) { el.textContent = two(to); return; }
      let v = from; const dir = to > from ? 1 : -1, gap = Math.max(34, Math.min(90, 320 / Math.abs(to - from)));
      el.textContent = two(v);
      numT = setInterval(() => { v += dir; el.textContent = two(v); if (v === to) clearInterval(numT); }, gap);
    };
    const select = (k, o = {}) => {
      k = ((k % N) + N) % N;
      if (k === cur && !o.force) return;
      const prev = cur; cur = k;
      tabs.forEach((t, i) => { const on = i === k; t.classList.toggle('is-on', on); t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
      panels.forEach((p, i) => p.classList.toggle('is-on', i === k));
      countTo($('[data-svx-n]', panels[k]), prev + 1, k + 1);
      nowEl.textContent = two(k + 1);
      nowEl.classList.remove('is-tick'); void nowEl.offsetWidth; nowEl.classList.add('is-tick');
      if (row.matches) {                                   // phones: keep the chosen tab in view, without moving the page
        const t = tabs[k].getBoundingClientRect(), c = tabsBox.getBoundingClientRect();
        tabsBox.scrollBy({ left: (t.left + t.width / 2) - (c.left + c.width / 2), behavior: still ? 'auto' : 'smooth' });
      }
    };

    tabs.forEach((t, i) => {
      t.addEventListener('click', () => { select(i); hold(9000); });
      t.addEventListener('keydown', e => {
        const go = { ArrowDown: i + 1, ArrowUp: i - 1, ArrowLeft: i + 1, ArrowRight: i - 1, Home: 0, End: N - 1 }[e.key];   // right to left: the left arrow is "next"
        if (go === undefined) return;
        e.preventDefault();
        const j = ((go % N) + N) % N;
        tabs[j].focus({ preventScroll: true });
        select(j);
      });
    });
    pauseBtn.addEventListener('click', () => {
      const on = !svx.classList.contains('is-paused');
      svx.classList.toggle('is-paused', on);
      pauseBtn.setAttribute('aria-pressed', String(on));
      pauseBtn.setAttribute('aria-label', on ? 'تشغيل التنقل التلقائي بين الخدمات' : 'إيقاف التنقل التلقائي بين الخدمات');
    });
    if (!still) {
      tabsBox.addEventListener('animationend', e => { if (e.animationName === 'svx-fill') select(cur + 1); });
      svx.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') hold(9000); }, { passive: true });
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(es => es.forEach(e => {
          if (e.intersectionRatio >= .25) svx.classList.add('is-play');
          else if (!e.isIntersecting) svx.classList.remove('is-play');
        }), { threshold: [0, .25] }).observe(svx);
      } else svx.classList.add('is-play');
    }

    // on a mouse: a tab tilts toward the pointer and springs back, and a soft light follows the pointer
    if (!still && matchMedia('(hover: hover) and (pointer: fine)').matches) {
      const tilts = [];
      let tRaf = 0;
      const step = () => {
        tRaf = 0;
        let busy = false;
        tilts.forEach(g => {
          g.vx = (g.vx + (g.tx - g.x) * .16) * .72; g.vy = (g.vy + (g.ty - g.y) * .16) * .72;
          g.x += g.vx; g.y += g.vy;
          if (Math.abs(g.tx - g.x) + Math.abs(g.ty - g.y) + Math.abs(g.vx) + Math.abs(g.vy) > .02) busy = true;
          else { g.x = g.tx; g.y = g.ty; g.vx = g.vy = 0; }
          g.el.style.setProperty('--ry', g.x.toFixed(2) + 'deg'); g.el.style.setProperty('--rx', g.y.toFixed(2) + 'deg');
        });
        if (busy) tRaf = requestAnimationFrame(step);
      };
      const kick = () => { if (!tRaf) tRaf = requestAnimationFrame(step); };
      tabs.forEach(t => {
        const g = { el: t, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 };
        tilts.push(g);
        t.addEventListener('pointermove', e => {
          if (e.pointerType !== 'mouse' || row.matches) return;
          const r = t.getBoundingClientRect(), nx = (e.clientX - r.left) / r.width, ny = (e.clientY - r.top) / r.height;
          t.style.setProperty('--gx', (nx * 100).toFixed(1) + '%'); t.style.setProperty('--gy', (ny * 100).toFixed(1) + '%');
          g.tx = (nx - .5) * 7; g.ty = (.5 - ny) * 9;
          kick();
        }, { passive: true });
        t.addEventListener('pointerleave', () => { g.tx = 0; g.ty = 0; kick(); }, { passive: true });
      });
      let sRaf = 0, sx = 0, sy2 = 0;
      stage.addEventListener('pointermove', e => {
        if (e.pointerType !== 'mouse') return;
        const r = stage.getBoundingClientRect(); sx = e.clientX - r.left; sy2 = e.clientY - r.top;
        if (!sRaf) sRaf = requestAnimationFrame(() => { sRaf = 0; stage.style.setProperty('--gx', sx.toFixed(0) + 'px'); stage.style.setProperty('--gy', sy2.toFixed(0) + 'px'); });
      }, { passive: true });
    }
  }

  /* ---------- lawyers: the verification flow ----------
     Four steps, one open at a time. A step can be clicked, reached with the arrow keys, swiped to on
     a phone, and it also gives way to the next on its own: the line beside it is a CSS animation, and
     when that animation ends the next step opens. So pausing (pointer over it, keyboard focus inside
     it, the pause button, a finger on it, the section off screen) is simply pausing that animation.
     The sample profile beside the steps follows whichever step is open. */
  const vf = $('[data-verify]');
  if (vf) {
    const box = $('[data-steps]', vf), list = $('.vsteps__list', vf);
    const vsteps = $$('.vstep', vf), heads = vsteps.map(s => $('.vstep__head', s));
    const vdots = $$('.vsteps__dots button', vf);
    const vcard = $('[data-vp-card]', vf), rowsBox = $('.vp__rows', vf), rows = $$('.vp__rows li', vf);
    const numEl = $('[data-vp-num]', vf), nowEl = $('[data-step-now]', vf), pauseBtn = $('[data-pause]', vf);
    const N = vsteps.length, row = matchMedia('(max-width: 899px)');
    let cur = -1, tickT = 0, shown = 0, numRaf = 0, quiet = 0, heldT = 0;

    const countTo = to => {                                // the ring's number counts up (or down) to its new value
      cancelAnimationFrame(numRaf);
      if (still) { shown = to; numEl.textContent = to; return; }
      const from = shown, t0 = performance.now();
      const run = t => {
        const p = clamp((t - t0) / 720), e = 1 - Math.pow(1 - p, 3);
        shown = Math.round(from + (to - from) * e); numEl.textContent = shown;
        if (p < 1) numRaf = requestAnimationFrame(run);
      };
      numRaf = requestAnimationFrame(run);
    };
    const toSlide = k => {                                 // phones: bring a step's card to the middle of the row
      const s = vsteps[k].getBoundingClientRect(), c = list.getBoundingClientRect();
      quiet = performance.now() + 900;
      list.scrollBy({ left: (s.left + s.width / 2) - (c.left + c.width / 2), behavior: still ? 'auto' : 'smooth' });
    };
    const setActive = (k, o = {}) => {
      k = ((k % N) + N) % N;
      if (k === cur) return;
      cur = k;
      vsteps.forEach((s, i) => {
        s.classList.toggle('is-on', i === k); s.classList.toggle('is-done', i < k);
        heads[i].setAttribute('aria-expanded', String(i === k));
      });
      vdots.forEach((b, i) => { b.classList.toggle('is-on', i === k); if (i === k) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
      nowEl.textContent = '0' + (k + 1);
      // the profile: earlier checks are done, this one is in hand, and a moment later it ticks
      rowsBox.style.setProperty('--kx', k % 2); rowsBox.style.setProperty('--ky', Math.floor(k / 2));   // the highlight slides across, then down
      rows.forEach((r, i) => { r.classList.toggle('is-done', i < k); r.classList.toggle('is-now', i === k); });
      vcard.classList.remove('is-complete');
      vcard.style.setProperty('--pct', k * 25); countTo(k * 25);
      clearTimeout(tickT);
      const tick = () => {
        rows[k].classList.add('is-done');
        vcard.style.setProperty('--pct', (k + 1) * 25); countTo((k + 1) * 25);
        if (k === N - 1) vcard.classList.add('is-complete');
      };
      if (still) tick(); else tickT = setTimeout(tick, 850);
      if (!o.fromScroll && row.matches) toSlide(k);
    };

    heads.forEach((h, i) => {
      h.addEventListener('click', () => setActive(i));
      h.addEventListener('keydown', e => {
        const go = { ArrowDown: i + 1, ArrowUp: i - 1, ArrowLeft: i + 1, ArrowRight: i - 1, Home: 0, End: N - 1 }[e.key];   // right to left: the left arrow is "next"
        if (go === undefined) return;
        e.preventDefault();
        const j = ((go % N) + N) % N;
        heads[j].focus({ preventScroll: row.matches });
        setActive(j);
      });
    });
    vdots.forEach((b, i) => b.addEventListener('click', () => setActive(i)));
    pauseBtn.addEventListener('click', () => {
      const on = !box.classList.contains('is-paused');
      box.classList.toggle('is-paused', on);
      pauseBtn.setAttribute('aria-pressed', String(on));
      pauseBtn.setAttribute('aria-label', on ? 'تشغيل التقدّم التلقائي' : 'إيقاف التقدّم التلقائي');
    });
    if (!still) {
      // the waiting line has filled: on to the next step
      list.addEventListener('animationend', e => { if (e.animationName === 'vs-fill' || e.animationName === 'vs-fill-x') setActive(cur + 1); });
      // a finger on the row holds the flow for a while
      list.addEventListener('pointerdown', e => {
        if (e.pointerType === 'mouse') return;
        box.classList.add('is-held'); clearTimeout(heldT);
        heldT = setTimeout(() => box.classList.remove('is-held'), 8000);
      }, { passive: true });
    }
    // phones: the step nearest the middle of the row is the open one
    let sRaf = 0;
    list.addEventListener('scroll', () => {
      if (!row.matches || sRaf) return;
      sRaf = requestAnimationFrame(() => {
        sRaf = 0;
        if (performance.now() < quiet) return;
        const c = list.getBoundingClientRect(), mid = c.left + c.width / 2;
        let best = 0, bd = 1e9;
        vsteps.forEach((s, i) => { const r = s.getBoundingClientRect(), dd = Math.abs(r.left + r.width / 2 - mid); if (dd < bd) { bd = dd; best = i; } });
        setActive(best, { fromScroll: true });
      });
    }, { passive: true });
    setActive(0, { fromScroll: true });

    // a magnetic pull, on a mouse: each step leans a little toward the pointer and springs back; the profile tilts
    if (!still && matchMedia('(hover: hover) and (pointer: fine)').matches) {
      const mags = [];
      let mRaf = 0;
      const tickM = () => {
        mRaf = 0;
        let busy = false;
        mags.forEach(g => {
          g.vx = (g.vx + (g.tx - g.x) * .14) * .74; g.vy = (g.vy + (g.ty - g.y) * .14) * .74;
          g.x += g.vx; g.y += g.vy;
          if (Math.abs(g.tx - g.x) + Math.abs(g.ty - g.y) + Math.abs(g.vx) + Math.abs(g.vy) > .02) busy = true;
          else { g.x = g.tx; g.y = g.ty; g.vx = g.vy = 0; }
          g.put(g);
        });
        if (busy) mRaf = requestAnimationFrame(tickM);
      };
      const kick = () => { if (!mRaf) mRaf = requestAnimationFrame(tickM); };
      const magnet = (el, zone, sx, sy, put) => {
        const g = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, put };
        mags.push(g);
        zone.addEventListener('pointermove', e => {
          if (e.pointerType !== 'mouse' || row.matches) return;
          const r = zone.getBoundingClientRect();
          g.tx = clamp((e.clientX - r.left) / r.width - .5, -.5, .5) * sx;
          g.ty = clamp((e.clientY - r.top) / r.height - .5, -.5, .5) * sy;
          kick();
        }, { passive: true });
        zone.addEventListener('pointerleave', () => { g.tx = 0; g.ty = 0; kick(); }, { passive: true });
      };
      vsteps.forEach(s => magnet(s, s, 12, 8, g => { s.style.setProperty('--tx', g.x.toFixed(2) + 'px'); s.style.setProperty('--ty', g.y.toFixed(2) + 'px'); }));
      magnet(vcard, $('[data-vp]', vf), 9, -7, g => { vcard.style.setProperty('--ry', g.x.toFixed(2) + 'deg'); vcard.style.setProperty('--rx', g.y.toFixed(2) + 'deg'); });
    }
  }

  /* ---------- FAQ ---------- */
  $$('[data-faq] .q').forEach(q => {
    const b = $('button', q);
    b.addEventListener('click', () => {
      const on = !q.classList.contains('is-open');
      q.classList.toggle('is-open', on);
      b.setAttribute('aria-expanded', String(on));
    });
  });

  /* ---------- magnetic buttons (mouse only; the inner label moves, so scroll motion is untouched) ---------- */
  $$('[data-magnet]').forEach(b => {
    const inner = $('span', b);
    b.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || still) return;
      const r = b.getBoundingClientRect();
      inner.style.transform = `translate(${(((e.clientX - r.left) / r.width - .5) * 10).toFixed(1)}px,${(((e.clientY - r.top) / r.height - .5) * 6).toFixed(1)}px)`;
    });
    b.addEventListener('pointerleave', () => { inner.style.transform = ''; });
  });

  /* ==========================================================
     THE SCROLL ENGINE
     ========================================================== */
  html.classList.add('flow');
  if (still) html.classList.add('flow-still');

  /* ----- the backdrop: one fixed layer for the whole page ----- */
  const world = d.createElement('div');
  world.className = 'world';
  world.setAttribute('aria-hidden', 'true');
  world.innerHTML = '<i class="world__deep"></i><i class="world__grain"></i>';   // a soft fade and a fine grain, both only on the teal sections
  d.body.prepend(world);
  const deep = world.firstChild, grain = world.lastChild;
  deep.style.transition = grain.style.transition = 'none';   // set smoothly every frame below, so no transition to restart each time
  const bgUsers = $$('.svx__steps');

  /* ----- sections and their tones ----- */
  const TONE = { paper: [255, 255, 255], mist: [255, 255, 255], teal: [8, 58, 81], deep: [4, 31, 44] };   // every light section is pure white
  const LIGHT = { paper: 1, mist: 1, teal: 0, deep: 0 };
  const SECT = [
    ['#top', 'paper'], ['#about', 'teal'], ['#why', 'paper'], ['#consult', 'mist'], ['#how', 'teal'], ['#finder', 'paper'],
    ['#services', 'deep'], ['#lawyers', 'paper'], ['#reviews', 'mist'], ['#faq', 'paper'], ['#blog', 'paper'], ['#download', 'deep'], ['.foot', 'deep']
  ].map(([sel, tone]) => ({ el: $(sel), tone, top: 0, h: 0 })).filter(s => s.el);

  /* ----- scroll-tied elements -----
     kind: vis = big visuals, rise = headlines and single items, card = things that come in rows */
  const INSIDE = '.hero, .nav, .menu, .dock';
  const BLOCKS = '.join, .needs, .match, .phone, .bcard, .mcard, .vp, .vsteps, .svx__side, .svx__stage';
  const DEFS = [
    ['.join, .end__phones, .how__vis', 'vis'],
    ['.kicker, .display, .lede, .say__text, .end__icon, .end__h, .end__p, .end__note, [data-end-cta], .head > .btn, .faq__more, .vp, .vsteps, .svx__side, .svx__stage', 'rise'],
    ['.bcard, .mcard, .stats li, .checks li, .needs, .match, .scard, .quote, .q, .post, .foot__grid > *, .foot__social, .foot__base', 'card']
  ];
  const STICKY = '.how__vis';
  const targets = [];
  DEFS.forEach(([sel, kind]) => $$(sel).forEach(el => {
    if (el.closest(INSIDE) || el.classList.contains('sx')) return;
    if (el.parentElement && el.parentElement.closest(BLOCKS)) return;      // lives inside a block that already moves as one
    el.classList.add('sx', 'sx--' + kind);
    targets.push({ el, kind, top: 0, h: 0, e: -1, x: -1, c: -2, live: false, sticky: el.matches(STICKY), count: null });
  }));
  // numbers count with the scroll
  targets.forEach(t => {
    const c = t.el.matches('.stats li') && $('[data-count]', t.el);
    if (c) t.count = { el: c, end: +c.dataset.count, ar: c.hasAttribute('data-ar'), last: -1 };
  });

  const live = new Set();
  const liveIO = new IntersectionObserver(es => {
    es.forEach(e => {
      const t = e.target._sx; if (!t) return;
      t.live = e.isIntersecting;
      t.el.classList.toggle('is-live', t.live);
      if (t.live) live.add(t); else live.delete(t);
      settle(t);                                           // right now, so nothing waits for the next scroll to show
    });
  }, { rootMargin: '30% 0px 30% 0px' });

  /* ----- hero ----- */
  const hero = $('[data-hero]');
  const heroCopy = $('.hero__copy'), stage = $('[data-stage]'), stageImg = $('.stage__bg', stage), phones = $('[data-phones]');
  let pin = false, heroSpan = 1;
  const heroImg = $('img', phones);
  // the pinned hero is as tall as 100vh, which on phones is not always the visible height: measure it
  const vhProbe = d.createElement('i');
  vhProbe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100vh;visibility:hidden;pointer-events:none';
  d.body.appendChild(vhProbe);
  let VH = innerHeight, PINV = 2.5, phTop = 0, phH = 1, lastAway = -1;

  /* ----- how it works ----- */
  const how = $('[data-how]');
  const stepsEl = $('.steps', how);
  const steps = $$('[data-step]', how).map(el => ({ el, mid: 0, a: -1 }));
  const screens = $$('[data-screen]', how);
  const dots = $$('.phone__dots i', how);
  let stepNow = -1, stepsT = 0, stepsH = 1;

  /* ----- state ----- */
  let W = 0, H = 0;
  let sy = scrollY, lastSy = -1, lastBg = '', lastM = -1, inkLight = null;
  let mx = 0, my = 0, tx = 0, ty = 0;
  let sayT = 0, sayH = 1, endT = 0;
  const end = $('[data-end]');

  const measure = () => {
    W = innerWidth; H = innerHeight;
    // the hero is pinned only when its words fit above the window and motion is welcome
    html.classList.remove('pin');
    VH = vhProbe.offsetHeight || H;
    PINV = wide.matches ? 2.5 : 1.6;                      // how many screens of scroll the hero holds for: shorter on phones and tablets
    html.style.setProperty('--pinv', PINV);
    const fits = !still && !isLite() && heroCopy.offsetHeight <= VH * .6 - 76;
    pin = fits;
    html.classList.toggle('pin', pin);
    if (!pin) { stage.style.clipPath = ''; stage.style.opacity = ''; hero.style.visibility = ''; heroImg.style.transform = ''; heroImg.style.opacity = ''; phones.style.removeProperty('--away'); lastAway = -1; }
    else { phones.style.transform = ''; phones.style.opacity = ''; }

    html.classList.add('flow-measure');                  // neutralise transforms while reading positions
    const y0 = scrollY;
    targets.forEach(t => {
      const r = (t.sticky ? t.el.parentElement : t.el).getBoundingClientRect();
      t.top = r.top + y0; t.h = r.height;
    });
    SECT.forEach(s => { const r = s.el.getBoundingClientRect(); s.top = r.top + y0; s.h = r.height; });
    steps.forEach(s => { const r = s.el.getBoundingClientRect(); s.mid = r.top + y0 + r.height / 2; });
    { const r = stepsEl.getBoundingClientRect(); stepsT = r.top + y0; stepsH = r.height; }
    if (say) { const r = say.getBoundingClientRect(); sayT = r.top + y0; sayH = r.height; }
    if (end) endT = end.getBoundingClientRect().top + y0;
    const heroH = hero.offsetHeight;
    phTop = phones.offsetTop; phH = phones.offsetHeight || 1;
    html.classList.remove('flow-measure');

    if (pin) {
      SECT[0].top = 0; SECT[0].h = VH;
      SECT[1].top = VH;                                   // the backdrop turns teal while the window opens, not when the next section arrives
      heroSpan = VH * PINV;
    } else heroSpan = Math.max(1, heroH * .9);

    // things that share a row come in one after another
    const rows = new Map();
    targets.forEach(t => {
      if (t.kind !== 'card') return;
      const key = t.el.parentElement;
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key).push(t);
    });
    rows.forEach(list => {
      let rowTop = -1e9, i = 0;
      list.forEach(t => {
        if (Math.abs(t.top - rowTop) > 6) { rowTop = t.top; i = 0; }
        t.el.style.setProperty('--i', Math.min(i, 4));
        i++;
      });
    });
    lastSy = -1; lastM = -1; lastBg = ''; stepNow = -1;
  };

  /* ----- colour: the backdrop follows the scroll; the ink flips cleanly so text is always readable ----- */
  const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const rgb = c => `rgb(${c[0].toFixed(0)},${c[1].toFixed(0)},${c[2].toFixed(0)})`;
  const rgba = (c, a) => `rgba(${c[0].toFixed(0)},${c[1].toFixed(0)},${c[2].toFixed(0)},${a.toFixed(3)})`;
  const WHITE = [255, 255, 255], INK = [8, 58, 81], SOFT_D = [179, 200, 207], SOFT_L = [78, 115, 129], PALE = [246, 248, 247], CHIP_L = [230, 239, 238];
  const paintTheme = () => {
    let bg = TONE[SECT[0].tone], m = LIGHT[SECT[0].tone];
    for (let j = 1; j < SECT.length; j++) {
      const y = SECT[j].top - sy;                         // where the boundary sits on screen
      const w = 1 - smooth(H * .34, H * .7, y);           // 0 below the fold, 1 once it has risen
      if (w <= 0) break;
      bg = mix3(bg, TONE[SECT[j].tone], w);
      m = lerp(m, LIGHT[SECT[j].tone], w);
    }
    const bgs = rgb(bg);
    if (bgs !== lastBg) {
      lastBg = bgs; world.style.backgroundColor = bgs;
      bgUsers.forEach(el => el.style.setProperty('--bgc', bgs));   // the few things painted in the backdrop's colour
    }
    // the fade and the grain follow the backdrop smoothly: two layers, so this is cheap
    if (Math.abs(m - lastM) > .004) { lastM = m; deep.style.opacity = (1 - m).toFixed(3); grain.style.opacity = (.05 * (1 - m)).toFixed(4); }
    /* Speed: everything else that follows the backdrop lives on the page root, and changing it makes the browser
       restyle every element on the page (~2,000 here: 30 ms on a fast computer, 160 ms on a slow one). So it changes
       only when the ink flips, a few times per page, never on each scroll frame.
       The ink never blends through grey: it flips once the backdrop is clearly light or clearly dark, and CSS fades the flip. */
    const want = inkLight === null ? m > .5 : inkLight ? m > .42 : m > .58;
    if (want === inkLight) return;
    inkLight = want;
    const k = want ? 1 : 0, st = html.style;
    st.setProperty('--m', k);
    st.setProperty('--fg2', rgb(k ? SOFT_L : SOFT_D));
    st.setProperty('--fg', rgb(k ? INK : WHITE));
    st.setProperty('--card', rgba(WHITE, k ? 1 : .07));
    st.setProperty('--chip', k ? rgb(CHIP_L) : rgba(WHITE, .1));
    st.setProperty('--line', k ? rgba(INK, .12) : rgba(WHITE, .14));
    st.setProperty('--btn', rgb(k ? INK : PALE));
    st.setProperty('--btnfg', rgb(k ? WHITE : INK));
    st.setProperty('--navbg', k ? rgba(WHITE, .72) : rgba([6, 45, 62], .6));
    st.setProperty('--hl', k ? 'rgb(23,96,128)' : 'rgb(165,216,230)');   // small labels and marks: deep teal on white, light teal on teal
  };

  /* ----- hero -----
     wide screens: the words lift away, the teal window opens to the edges of the screen,
     the phones rise through it, then the open window dissolves into the backdrop.
     phones and short screens: nothing pins, the layers travel at different speeds. */
  let heroGone = false;
  const paintHero = () => {
    if (pin) {
      /* the pinned scene, with the scroll as its clock (a = screens scrolled, out of PINV):
         the window opens and the words and labels lift away; the phones grow to fill the screen and put the
         app on show; from a = PINV - 1 the next section rises from below while the phones shrink, rise and fade.
         The 3D phones follow the same clock in hero3d.js. The picture below is what moves when 3D is not available. */
      const a = sy / VH, enter = PINV - 1;
      const gone = a >= PINV + .03;
      if (gone !== heroGone) { heroGone = gone; hero.style.visibility = gone ? 'hidden' : ''; }
      if (gone) return;
      const p = ease(clamp((a - .03) / .6));
      const t0 = VH * .66, s0 = Math.max(W * .06, (W - 1180) / 2), r = 36 * (1 - p);
      stage.style.clipPath = `inset(${(t0 * (1 - p)).toFixed(1)}px ${(s0 * (1 - p)).toFixed(1)}px 0 round ${r.toFixed(1)}px ${r.toFixed(1)}px 0 0)`;
      stage.style.opacity = (1 - smooth(PINV - .62, PINV - .06, a)).toFixed(3);     // the open window dissolves into the backdrop under the rising section
      stageImg.style.transform = `translate3d(${(tx * 12).toFixed(1)}px,${(ty * 8).toFixed(1)}px,0) scale(${(1.18 - .16 * p).toFixed(4)})`;
      heroCopy.style.opacity = (1 - smooth(.06, .46, a)).toFixed(3);
      heroCopy.style.transform = `translate3d(0,${(-Math.min(a, 1) * VH * .42).toFixed(1)}px,0) scale(${(1 - Math.min(a, 1) * .12).toFixed(4)})`;
      const away = +smooth(.02, .5, a).toFixed(3);                                  // the labels leave on their own, faster path
      if (away !== lastAway) { lastAway = away; phones.style.setProperty('--away', away); }
      if (!phones.classList.contains('is-3d')) {
        const b1 = wide.matches ? .85 : Math.min(.6, enter);
        const s1 = smooth(.04, b1, a), ex = smooth(enter + .2, enter + .95, a);
        const lx = Math.max(0, a - enter - .2), lift = lx < .16 ? lx * lx / .32 : lx - .08;   // leaving at the page's own speed
        const big = clamp(VH * .8 / phH, 1, 1.9);
        heroImg.style.transform = `translate3d(0,${((VH / 2 - (phTop + phH / 2) + VH * .04) * s1 - VH * lift).toFixed(1)}px,0) scale(${((1 + (big - 1) * s1) * (1 - .5 * ex)).toFixed(4)})`;
        heroImg.style.opacity = (1 - smooth(enter + .5, enter + .92, a)).toFixed(3);
      }
    } else {
      const hp = clamp(sy / heroSpan);
      heroCopy.style.opacity = (1 - smooth(.3, .95, hp)).toFixed(3);
      heroCopy.style.transform = `translate3d(0,${(hp * 46).toFixed(1)}px,0)`;
      phones.style.opacity = '';
      phones.style.transform = `translate3d(0,${(-hp * 34).toFixed(1)}px,0)`;
      if (phones._gl) phones._gl.style.transform = phones.style.transform;         // the 3D canvas sits beside the holder: it takes the same drift
      stageImg.style.transform = `translate3d(0,${(hp * 30).toFixed(1)}px,0) scale(${(1.16 - .1 * hp).toFixed(4)})`;
    }
  };

  /* ----- scroll-tied elements ----- */
  const put = (t, e, x, c) => {
    const s = t.el.style;
    if (e !== t.e) { t.e = e; s.setProperty('--e', e); }
    if (x !== t.x) { t.x = x; s.setProperty('--x', x); }
    if (c !== t.c && t.kind === 'vis') { t.c = c; s.setProperty('--c', c); }
    if (t.count) {
      const v = Math.round(t.count.end * clamp(e * 1.5));
      if (v !== t.count.last) { t.count.last = v; t.count.el.textContent = t.count.ar ? toAr(v) : String(v); }
    }
  };
  const calc = t => {
    const top = t.top - sy, bottom = top + t.h;
    const e = +ease(clamp((H * 1.02 - top) / (H * .36))).toFixed(3);                       // 0 below the fold, 1 once risen a third of the screen
    const x = t.sticky ? 0 : +ease(clamp((H * .16 - bottom) / (H * .2))).toFixed(3);       // 0 until it nears the top, 1 as it leaves
    const c = +clamp((top + t.h / 2 - H / 2) / (H / 2 + t.h / 2), -1, 1).toFixed(3);       // -1 above, 0 centred, 1 below
    return [e, x, c];
  };
  const settle = t => { if (still) return; const [e, x, c] = calc(t); put(t, e, x, c); };
  const paintTargets = () => { live.forEach(t => { const [e, x, c] = calc(t); put(t, e, x, c); }); };
  targets.forEach(t => { t.el._sx = t; liveIO.observe(t.el); });

  /* ----- the smaller scroll-linked details ----- */
  const dock = $('[data-dock]');
  let dockOn = false;
  const paintMisc = () => {
    if (say && !still) {
      const p = clamp((H * .88 - (sayT - sy)) / (sayH + H * .4));
      const lit = Math.round(p * words.length);
      words.forEach((w, i) => w.classList.toggle('is-lit', i < lit));
    }
    // how it works: the step nearest the middle of the screen is the live one, and the phone shows its screen
    const centre = sy + H * .5;
    let best = 0, bestD = 1e9;
    steps.forEach((s, i) => {
      const dist = Math.abs(s.mid - centre);
      if (dist < bestD) { bestD = dist; best = i; }
      const a = still ? 1 : +(1 - smooth(H * .1, H * (wide.matches ? .42 : .6), dist)).toFixed(3);
      if (a !== s.a) { s.a = a; s.el.style.setProperty('--a', a); }
    });
    if (best !== stepNow) {
      stepNow = best;
      steps.forEach((s, i) => s.el.classList.toggle('is-on', still || i === best || (!wide.matches && i < best)));
      screens.forEach((s, i) => s.classList.toggle('is-on', i === best));
      dots.forEach((s, i) => s.classList.toggle('is-on', i === best));
    }
    stepsEl.style.setProperty('--p', clamp((centre - stepsT - H * .08) / Math.max(1, stepsH - H * .16)).toFixed(3));

    const on = sy > heroSpan * .9 && endT - sy > H * .9;
    if (on !== dockOn) {
      dockOn = on; dock.classList.toggle('is-on', on);
      dock.setAttribute('aria-hidden', String(!on));
      $('a', dock).tabIndex = on ? 0 : -1;
    }
  };

  /* ----- smooth inertial scrolling -----
     On desktop (a mouse or trackpad) the wheel no longer moves the page in steps: Lenis glides
     the scroll position toward where the wheel asked, so the page feels heavier and trails the
     input slightly. Phones and tablets keep their native touch scrolling, and reduced motion
     switches it off. The engine below runs Lenis inside its own frame and then reads the
     position it just set, so every scroll-tied animation stays exactly in step with it. */
  // The instance is made in scroll.js, the one place the site's smooth scrolling is set up (the same settings on
  // every page, and the same glide for in-page links). This page asks to advance it itself, inside its own frame.
  if (window.bynhScroll && window.bynhScroll.lenis) lenis = window.bynhScroll.takeFrames();

  /* ----- one loop ----- */
  let raf = 0, prev = 0, idle = 0;
  const frame = time => {
    raf = 0;
    const dt = Math.min(64, time - prev || 16) / 16.67; prev = time;
    if (lenis) lenis.raf(time);                           // advance the glide first, then read where the page is
    const goal = scrollY;
    // the picture follows the scroll with a little glide, so wheel steps never look stepped,
    // but it never trails far behind: after a jump or a fast flick it catches up at once
    const k = still || lenis ? 1 : 1 - Math.pow(coarse.matches ? .62 : .86, dt);   // Lenis already glides: follow it exactly
    const lag = coarse.matches ? 60 : 110;
    if (goal - sy > lag) sy = goal - lag; else if (sy - goal > lag) sy = goal + lag;
    sy += (goal - sy) * k;
    if (Math.abs(goal - sy) < .4) sy = goal;
    tx += (mx - tx) * .06; ty += (my - ty) * .06;

    const moved = sy !== lastSy || Math.abs(mx - tx) > .002 || Math.abs(my - ty) > .002;
    if (moved) {
      paintTheme();
      paintMisc();
      if (!still) { paintHero(); paintTargets(); }
      lastSy = sy; idle = 0;
    } else idle++;
    // the loop rests when nothing is moving and wakes on scroll, pointer or resize
    if (!d.hidden && (lenis || idle < 30)) raf = requestAnimationFrame(frame);
  };
  const wake = () => { idle = 0; if (!raf) { prev = 0; raf = requestAnimationFrame(frame); } };

  const layout = () => { measure(); if (still) sy = scrollY; wake(); };
  // perf.js found this device too slow while scrolling: drop the 3D (its own handler puts the picture back) and unpin the hero
  d.addEventListener('bynh:lite', () => {
    const gl = heroPhones && heroPhones._gl && heroPhones._gl.getContext('webgl2');
    const lose = gl && gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    layout();
  });
  addEventListener('scroll', wake, { passive: true });
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mx = e.clientX / W - .5; my = e.clientY / H - .5; wake(); } }, { passive: true });
  d.addEventListener('visibilitychange', wake);
  let rz = 0;
  const relayout = () => { clearTimeout(rz); rz = setTimeout(layout, 160); };
  addEventListener('resize', relayout);
  addEventListener('load', layout);
  if (d.fonts && d.fonts.ready) d.fonts.ready.then(layout);
  // answers opening and images arriving move things: keep positions fresh
  if ('ResizeObserver' in window) new ResizeObserver(relayout).observe($('main'));
  layout();
})();
