/* بينه — the questions page: search as you type (with the matches marked), the topic chips, the accordion
   (one answer open at a time), and a link to each question. The menu and the rise-in of things as they come
   into view are site.js's, loaded before this. No dependencies. */
(() => {
  'use strict';

  const d = document;
  const $ = (s, c = d) => c.querySelector(s);
  const $$ = (s, c = d) => Array.from(c.querySelectorAll(s));
  const root = $('[data-faq-page]');
  if (!root) return;

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || /[?&]still\b/.test(location.search);
  const ar = n => String(n).replace(/\d/g, c => '٠١٢٣٤٥٦٧٨٩'[c]);
  const countQ = n => n === 1 ? 'سؤال واحد' : n === 2 ? 'سؤالان' : ar(n) + (n % 100 >= 3 && n % 100 <= 10 ? ' أسئلة' : ' سؤالاً');

  const list = $('.fq-list', root), items = $$('.fq-item', list);
  const form = $('[data-search]'), input = $('input', form), clear = $('[data-clear]', form);
  // only the chip buttons: the question rows carry data-cat too (their topic), and must never act as chips
  const chips = $$('.bl-chips button[data-cat]', root), countEl = $('[data-count]', root), empty = $('[data-empty]', root);
  // each question's untouched words are kept, so the marks of one search can be wiped before the next
  const parts = items.map(it => {
    const q = $('.fq-q button > span', it), a = $('.fq-a', it);
    return { it, btn: $('.fq-q button', it), q, a, hint: $('.fq-hint', it), qHtml: q.innerHTML, aHtml: a.innerHTML, text: q.textContent + ' ' + a.textContent, cat: it.dataset.cat };
  });

  /* ---------- the accordion: one open at a time ---------- */
  const openOne = (it, say) => {
    parts.forEach(p => {
      const on = p.it === it;
      p.it.classList.toggle('is-open', on);
      p.btn.setAttribute('aria-expanded', String(on));
    });
    if (say) history.replaceState(null, '', it ? '#' + it.id : location.pathname + location.search);   // the address names the open question
  };
  const seen = () => parts.filter(p => !p.it.hidden);
  parts.forEach(p => {
    p.btn.addEventListener('click', () => openOne(p.it.classList.contains('is-open') ? null : p.it, true));
    p.btn.addEventListener('keydown', e => {                       // arrows, Home and End walk the questions
      const row = seen(), i = row.indexOf(p);
      const to = e.key === 'ArrowDown' ? row[i + 1] : e.key === 'ArrowUp' ? row[i - 1] : e.key === 'Home' ? row[0] : e.key === 'End' ? row[row.length - 1] : null;
      if (to) { e.preventDefault(); to.btn.focus(); }
    });
  });

  /* ---------- a link to each question ---------- */
  const fromHash = scroll => {
    let id = '';
    try { id = decodeURIComponent(location.hash.slice(1)); } catch (e) { /* a broken address opens nothing */ }
    const it = id && d.getElementById(id);
    // a question the current chip or search has filtered out stays out: only a chip click changes the filter
    if (!it || !it.classList.contains('fq-item') || it.hidden) return false;
    openOne(it, false);
    if (scroll) {
      // the same glide as the rest of the site (scroll.js). Once more when the answers have finished opening and
      // closing, because that moves the question: the second call lands it exactly (and does nothing if it is there).
      const go = () => window.bynhScroll ? window.bynhScroll.to(it) : it.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
      requestAnimationFrame(go);
      if (!still) setTimeout(go, 650);
    }
    return true;
  };
  const copyText = text => (navigator.clipboard && window.isSecureContext)
    ? navigator.clipboard.writeText(text)
    : new Promise((ok, no) => {
      const t = d.createElement('textarea');
      t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;top:0;opacity:0';
      d.body.appendChild(t); t.select();
      try { d.execCommand('copy') ? ok() : no(); } catch (e) { no(e); }
      t.remove();
    });
  list.addEventListener('click', e => {
    const b = e.target.closest('[data-link]');
    if (!b) return;
    const label = $('span', b), was = b.dataset.was || (b.dataset.was = label.textContent);
    copyText(location.origin + location.pathname + '#' + b.closest('.fq-item').id)
      .then(() => { label.textContent = 'تم نسخ الرابط'; b.classList.add('is-done'); }, () => { label.textContent = 'تعذّر النسخ'; })
      .then(() => setTimeout(() => { label.textContent = was; b.classList.remove('is-done'); }, 2400));
  });

  /* ---------- search and chips ---------- */
  // one pattern per typed word: it finds the word however its alef, ya or ta is written, with or without marks
  const MARKS = '[ً-ْٰـ]*';
  const SAME = { 'ا': '[اأإآ]', 'أ': '[اأإآ]', 'إ': '[اأإآ]', 'آ': '[اأإآ]', 'ي': '[يى]', 'ى': '[يى]', 'ه': '[هة]', 'ة': '[هة]' };
  const pattern = w => Array.from(w.replace(/[ً-ْٰـ]/g, '')).map(c => SAME[c] || c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(MARKS);
  const mark = (el, re) => {
    const walk = d.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [];
    while (walk.nextNode()) nodes.push(walk.currentNode);
    let hits = 0;
    nodes.forEach(n => {
      const t = n.nodeValue;
      let m, last = 0, frag = null;
      re.lastIndex = 0;
      while ((m = re.exec(t))) {
        if (!m[0]) { re.lastIndex++; continue; }
        frag = frag || d.createDocumentFragment();
        frag.append(t.slice(last, m.index));
        const k = d.createElement('mark');
        k.textContent = m[0];
        frag.append(k);
        last = m.index + m[0].length;
        hits++;
      }
      if (frag) { frag.append(t.slice(last)); n.replaceWith(frag); }
    });
    return hits;
  };

  let q = '', cat = '', turn = 0;
  const show = () => {
    const words = q.split(/\s+/).filter(Boolean).map(pattern).filter(Boolean);
    const each = words.map(w => new RegExp(w, 'i')), all = words.length ? new RegExp(words.join('|'), 'gi') : null;
    let n = 0, first = null;
    parts.forEach(p => p.it.classList.remove('is-new'));
    void list.offsetWidth;                                        // so the rise-in plays again for every row that stays
    parts.forEach(p => {
      const on = (!cat || p.cat === cat) && each.every(r => r.test(p.text));
      p.it.hidden = !on;
      p.q.innerHTML = p.qHtml; p.a.innerHTML = p.aHtml;
      let inQ = 0, inA = 0;
      if (on && all) { inQ = mark(p.q, all); inA = mark(p.a, all); }
      p.hint.hidden = !(on && all && !inQ && inA);            // the word is only in the answer: say so on the closed row
      if (on) { p.it.style.setProperty('--i', n); if (!still) p.it.classList.add('is-new'); n++; first = first || p; }
    });
    const open = parts.find(p => p.it.classList.contains('is-open'));
    if (first && (all || !open || open.it.hidden)) openOne(first.it, false);   // a search opens its first match
    list.hidden = n === 0;
    empty.hidden = n > 0;
    countEl.textContent = n ? countQ(n) + (q ? ' لبحث «' + q + '»' : '') : '';
  };
  const apply = () => {
    const mine = ++turn;
    if (still) { show(); return; }
    list.classList.add('is-swap');                               // the list dips out, then the matches rise in one after another
    setTimeout(() => { if (mine === turn) { show(); list.classList.remove('is-swap'); } }, 190);
  };
  const pick = c => { cat = c; chips.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cat === c))); };
  const wipe = () => { input.value = ''; clear.hidden = true; q = ''; };
  function reset() { wipe(); pick(''); turn++; show(); }

  let wait = 0;
  input.addEventListener('input', () => {
    clear.hidden = !input.value;
    clearTimeout(wait);
    wait = setTimeout(() => { q = input.value.trim(); apply(); }, 140);
  });
  form.addEventListener('submit', e => { e.preventDefault(); clearTimeout(wait); q = input.value.trim(); apply(); });
  clear.addEventListener('click', () => { wipe(); apply(); input.focus(); });
  input.addEventListener('keydown', e => { if (e.key === 'Escape' && input.value) { wipe(); apply(); } });
  chips.forEach(b => b.addEventListener('click', () => { if (b.dataset.cat !== cat) { pick(b.dataset.cat); apply(); } }));
  $('[data-reset]', empty).addEventListener('click', () => { reset(); input.focus(); });

  /* ---------- start: the question named in the address, else the first one ---------- */
  parts.forEach(p => p.it.classList.remove('is-new'));
  list.classList.add('is-init');                     // the first closing of the answers is instant, not animated
  if (!fromHash(true)) openOne(items[0], false);
  requestAnimationFrame(() => requestAnimationFrame(() => list.classList.remove('is-init')));
  countEl.textContent = countQ(items.length);
  addEventListener('hashchange', () => fromHash(true));
})();
