/* بينه — the contact page: the copy buttons on the contact cards.
   Each button copies its card's address or number and says "تم النسخ" for a moment.
   The menu and the rise-in of things as they come into view are site.js's, loaded before this. No dependencies. */
(() => {
  'use strict';

  const d = document;
  const copyText = text => (navigator.clipboard && window.isSecureContext)
    ? navigator.clipboard.writeText(text)
    : new Promise((ok, no) => {                                   // older browsers, and pages not served over https
      const t = d.createElement('textarea');
      t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;top:0;opacity:0';
      d.body.appendChild(t); t.select();
      try { d.execCommand('copy') ? ok() : no(); } catch (e) { no(e); }
      t.remove();
    });

  Array.from(d.querySelectorAll('[data-copy]')).forEach(b => {
    const label = b.querySelector('[data-copy-label]'), was = label.textContent;
    let back = 0;
    b.addEventListener('click', () => {
      copyText(b.dataset.copy)
        .then(() => { label.textContent = 'تم النسخ'; b.classList.add('is-done'); }, () => { label.textContent = 'تعذّر النسخ'; })
        .then(() => { clearTimeout(back); back = setTimeout(() => { label.textContent = was; b.classList.remove('is-done'); }, 2200); });
    });
  });
})();
