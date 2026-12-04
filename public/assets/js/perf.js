/* بيّنــه — smooth scrolling on every device. Our own file (not the designer's): it runs after lenis.min.js and before
   scroll.js and the page's script, on every page.

   Capable devices get the full experience. A device that cannot keep up gets a lighter page, marked by the class
   "lite" on <html>: the browser's own scrolling (no gliding wheel), no pinned home hero and no 3D phones, and no
   frosted-glass blur, and the light and dark sections swap colours without the page-wide fade (see app.css).
   The design and the words stay the same.

   How a device is judged:
   1. at once: data saver on, fewer than 4 processor cores or less than 4 GB of memory, or an earlier page already found
      it slow (remembered for 30 days in this browser);
   2. while the visitor scrolls (from a second after the page has loaded, so loading itself is not held against it):
      frames that arrive late (over 34 ms, a dropped frame at 60 Hz) are counted in windows of 60 scrolling frames, over
      the first six windows (a few seconds of scrolling). Two windows with more than a quarter late switch the page to
      lite on the spot (the event "bynh:lite" tells the page's script) and remember it.
   Testing: ?lite forces the light page, ?full the full one (neither is remembered); bynhPerf.stats shows the counts.

   It also stops Lenis from changing <html>'s classes at the start and end of every scroll: each change restyles every
   element on the page (~2,000 on the home page), which alone dropped frames on fast computers. */
(() => {
  'use strict';

  const d = document, html = d.documentElement, nav = navigator, KEY = 'bynh-lite', MONTH = 2592e6;
  const remembered = () => { try { const t = +localStorage.getItem(KEY); return t > 0 && Date.now() - t < MONTH; } catch (e) { return false; } };
  const remember = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch (e) { /* private mode: judged again next page */ } };

  const force = /[?&]full\b/.test(location.search) ? 'full' : /[?&]lite\b/.test(location.search) ? 'lite' : '';
  const hinted = (nav.connection && nav.connection.saveData) || (nav.hardwareConcurrency || 8) < 4 || (nav.deviceMemory || 8) < 4;
  let lite = force ? force === 'lite' : hinted || remembered();

  // Lenis (made in scroll.js): only the classes the stylesheet uses, and a way to stop the glide later
  const Base = window.Lenis;
  let lenis = null;
  if (Base && lite) window.Lenis = undefined;           // scroll.js then leaves scrolling to the browser
  else if (Base) {
    window.Lenis = class extends Base {
      constructor(o) { super(o); lenis = this; }
      updateClassName() { html.classList.add('lenis'); html.classList.toggle('lenis-stopped', !!this.isStopped); }
    };
  }

  const toLite = () => {
    if (lite) return;
    lite = true;
    html.classList.add('lite');
    if (lenis) lenis.options.smoothWheel = false;        // the wheel scrolls natively from now on; links still glide
    if (!force) remember();
    d.dispatchEvent(new Event('bynh:lite'));
  };
  window.bynhPerf = { get lite() { return lite; }, stats: null };   // stats: the watch's counts, for testing
  if (lite) { html.classList.add('lite'); return; }
  if (force) return;

  /* the watch: only while scrolling, only for the first few seconds of it */
  let lastScroll = -1e9, prev = 0, raf = 0, frames = 0, late = 0, windows = 0, bad = 0;
  const stop = () => { removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); raf = 0; };
  const frame = t => {
    raf = 0;
    const scrolling = performance.now() - lastScroll < 200;
    if (prev && scrolling) {
      const dt = t - prev;
      if (dt < 500) { frames++; if (dt > 34) late++; }   // a longer gap is a hidden tab or a pause, not a slow frame
    }
    prev = scrolling ? t : 0;
    window.bynhPerf.stats = { frames, late, windows, bad };
    if (frames >= 60) {
      const share = late / frames;
      if (share > .25 && ++bad >= 2) { stop(); toLite(); return; }
      frames = late = 0;
      if (++windows >= 6) { stop(); return; }           // kept up: the full page stays
    }
    if (scrolling && !d.hidden) raf = requestAnimationFrame(frame);
  };
  const onScroll = () => { lastScroll = performance.now(); if (!raf) raf = requestAnimationFrame(frame); };
  const watch = () => setTimeout(() => addEventListener('scroll', onScroll, { passive: true }), 1000);
  if (d.readyState === 'complete') watch(); else addEventListener('load', watch, { once: true });
})();
