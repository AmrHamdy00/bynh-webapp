/* بينه — the site's smooth scrolling. This is the ONE place it is set up.

   Every page loads this file (after lenis.min.js, before its own script), so the heavy, gliding scroll is the
   same everywhere and cannot drift apart between pages: change SETTINGS here and every page changes with it.

   What it does, on a computer with a mouse or trackpad:
     the wheel no longer moves the page in steps. Lenis glides the scroll position toward where the wheel
     asked, so the page feels heavier and trails the input slightly.
   Where it stays off, and the browser scrolls natively:
     phones and tablets (touch), "reduce motion" in the system settings, and the ?still test address.

   Lenis moves the real scroll position (it does not move the page with transforms), so sticky elements,
   scroll listeners, the reading bar and the contents list all keep working as they are.

   For the pages' own scripts it leaves one small object, window.bynhScroll:
     .to(target)      glide to an element or a pixel position (falls back to the browser's own scroll)
     .stop() .start() hold the page still and release it (the mobile menu uses these)
     .lenis           the Lenis instance, or null where smooth scrolling is off
     .takeFrames()    for a page that draws its own animation frames (the home page): it calls lenis.raf()
                      itself, in step with its drawing, and this file stops calling it */
(() => {
  'use strict';

  const d = document;
  const SETTINGS = { lerp: .08, smoothWheel: true, syncTouch: false, wheelMultiplier: 1, autoRaf: false };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || /[?&]still\b/.test(location.search);
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');

  let lenis = null, taken = false;
  if (window.Lenis && !still && finePointer.matches) {
    lenis = new window.Lenis(SETTINGS);

    // in-page links glide to their section instead of jumping (the browser's own smooth jump is off while Lenis drives)
    d.addEventListener('click', e => {
      const a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const id = a.getAttribute('href').slice(1);
      const target = id ? d.getElementById(id) : null;
      if (!target) return;
      e.preventDefault();
      if (id === 'top') lenis.scrollTo(0); else lenis.scrollTo(target);   // Lenis already leaves the page's scroll-padding-top above the section
      history.pushState(null, '', '#' + id);
      if (id === 'main') { target.setAttribute('tabindex', '-1'); target.focus({ preventScroll: true }); }
    });

    // the glide advances once a frame, unless the page has said it will do that itself (takeFrames)
    const loop = time => { if (taken) return; lenis.raf(time); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  window.bynhScroll = {
    lenis,
    takeFrames() { taken = true; return lenis; },
    to(target) {
      if (lenis) lenis.scrollTo(target);
      else if (typeof target === 'number') window.scrollTo({ top: target, behavior: still ? 'auto' : 'smooth' });
      else target.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    },
    stop() { if (lenis) lenis.stop(); },
    start() { if (lenis) lenis.start(); }
  };
})();
