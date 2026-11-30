/* بينه — the blog.
   On the blog page: search, the year chips and "load more", all over posts.json (written by tools/build-blog.py).
   On a post page: the reading bar, the contents list that follows the scroll, and the share buttons.
   The menu and the rise-in of things as they come into view are site.js's, loaded before this. No dependencies. */
(() => {
  'use strict';

  const d = document;
  const $ = (s, c = d) => c.querySelector(s);
  const $$ = (s, c = d) => Array.from(c.querySelectorAll(s));
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || /[?&]still\b/.test(location.search);
  const ar = n => String(n).replace(/\d/g, c => '٠١٢٣٤٥٦٧٨٩'[c]);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const niceDate = iso => { const p = iso.split('-'); return ar(+p[2]) + ' ' + MONTHS[p[1] - 1] + ' ' + ar(p[0]); };
  const readTime = n => n <= 1 ? 'دقيقة واحدة قراءة' : n === 2 ? 'دقيقتان قراءة' : ar(n) + (n <= 10 ? ' دقائق' : ' دقيقة') + ' قراءة';
  const countPosts = n => n === 0 ? 'لا توجد مقالات' : n === 1 ? 'مقال واحد' : n === 2 ? 'مقالان' : ar(n) + (n % 100 >= 3 && n % 100 <= 10 ? ' مقالات' : ' مقالاً');
  // Arabic spelling variants folded together, so a search finds a word however its alef, ya or ta is written
  const fold = s => s.replace(/[ً-ْٰـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').toLowerCase();

  /* ================= the blog page ================= */
  const grid = $('[data-posts]');
  if (grid) {
    const per = +grid.dataset.per || 12, firstSlug = grid.dataset.first;
    const featured = $('[data-featured]'), form = $('[data-search]'), input = $('input', form), clear = $('[data-clear]', form);
    const chips = $$('[data-year]'), countEl = $('[data-count]'), empty = $('[data-empty]');
    const more = $('[data-more]'), moreBtn = $('button', more), shownEl = $('[data-shown]', more);
    let data = null, loading = null, q = '', year = '', shown = per, list = null, turn = 0;

    // posts.json: one short row per post -> an object, plus a folded "key" to search in
    const load = () => loading || (loading = fetch(grid.dataset.src || 'posts.json')
      .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(j => {
        data = j.posts.map(r => ({
          slug: r[0], title: r[1], excerpt: r[2], date: r[3], min: r[4], avif: r[5],
          img: r[6] ? (/^https?:/.test(r[6]) ? r[6] : j.base + r[6]) : '', w: r[7], h: r[8], cat: r[9], key: fold(r[1] + ' ' + r[2])
        }));
        if (!list) list = data.filter(p => p.slug !== firstSlug);
        return data;
      })
      .catch(e => { loading = null; throw e; }));

    // the same card tools/blog_pages.py writes
    const card = (p, i) => '<li class="bl-item is-new" style="--i:' + Math.min(i, 11) + '"><a class="bl-card" href="' + esc((grid.dataset.root || '') + p.slug) + '/"><div class="bl-card__img">' +
      (p.img
        ? '<img src="' + esc(p.img) + '" width="' + p.w + '" height="' + p.h + '" alt="" loading="lazy" decoding="async">'
        : '<span class="bl-noimg" aria-hidden="true"></span>') +
      '</div><div class="bl-card__body">' + (p.cat ? '<span class="bl-tag">' + esc(p.cat) + '</span>' : '') +
      '<h3>' + esc(p.title) + '</h3><p>' + esc(p.excerpt) + '</p><p class="bl-meta"><time datetime="' + p.date + '">' + niceDate(p.date) + '</time>' + (p.min ? '<span>' + readTime(p.min) + '</span>' : '') + '</p></div></a></li>';

    const tell = () => {
      const filtering = !!(q || year), n = list ? list.length : Math.max(0, (+grid.dataset.total || 0) - 1);
      more.hidden = shown >= n;
      shownEl.textContent = 'عرض ' + ar(Math.min(shown, n)) + ' من ' + ar(n);
      countEl.textContent = filtering && n ? countPosts(n) + (year ? ' في ' + ar(year) : '') + (q ? ' لبحث «' + q + '»' : '') : '';
      empty.hidden = n > 0;
      grid.hidden = n === 0;
    };
    const paint = from => {
      const rows = list.slice(from, shown).map(card).join('');
      if (from) grid.insertAdjacentHTML('beforeend', rows); else grid.innerHTML = rows;
      tell();
    };
    const apply = () => {
      const mine = ++turn;
      return load().then(() => {
        if (mine !== turn) return;                         // a newer search or chip has taken over
        const words = fold(q).split(/\s+/).filter(Boolean), filtering = !!(words.length || year);
        list = data.filter(p => (!year || p.date.slice(0, 4) === year) && words.every(w => p.key.includes(w)) && (filtering || p.slug !== firstSlug));
        featured.hidden = filtering;
        shown = per;
        if (still) { paint(0); return; }
        grid.classList.add('is-swap');                     // the old cards dip out, the new ones rise in one after another
        setTimeout(() => { if (mine === turn) { paint(0); grid.classList.remove('is-swap'); } }, 200);
      }).catch(() => { countEl.textContent = 'تعذّر تحميل المقالات. حاول مرة أخرى.'; });
    };

    let wait = 0;
    input.addEventListener('input', () => {
      clear.hidden = !input.value;
      clearTimeout(wait);
      wait = setTimeout(() => { q = input.value.trim(); apply(); }, 170);
    });
    form.addEventListener('submit', e => { e.preventDefault(); clearTimeout(wait); q = input.value.trim(); apply(); });
    const wipe = () => { input.value = ''; clear.hidden = true; q = ''; };
    clear.addEventListener('click', () => { wipe(); apply(); input.focus(); });
    input.addEventListener('keydown', e => { if (e.key === 'Escape' && input.value) { wipe(); apply(); } });

    const pick = y => { year = y; chips.forEach(c => c.setAttribute('aria-pressed', String(c.dataset.year === y))); };
    chips.forEach(c => c.addEventListener('click', () => { if (c.dataset.year !== year) { pick(c.dataset.year); apply(); } }));
    $('[data-reset]', empty).addEventListener('click', () => { wipe(); pick(''); apply(); });

    moreBtn.addEventListener('click', () => {
      moreBtn.disabled = true;
      load().then(() => { const from = shown; shown += per; paint(from); })
        .catch(() => { shownEl.textContent = 'تعذّر تحميل المقالات. حاول مرة أخرى.'; })
        .then(() => { moreBtn.disabled = false; });
    });

    tell();
    // fetch the list quietly once the page has settled, so the first search is instant
    ('requestIdleCallback' in window ? requestIdleCallback : f => setTimeout(f, 1200))(() => { load().catch(() => {}); });
  }

  /* ================= a post page ================= */
  const art = $('[data-article]');
  if (art) {
    const body = $('[data-body]', art), bar = $('[data-progress]'), toc = $('[data-toc]');
    const narrow = matchMedia('(max-width: 1080px)');
    const links = toc ? $$('a', toc) : [], heads = links.map(a => d.getElementById(a.getAttribute('href').slice(1)));
    let live = -1, raf = 0;

    // the same glide as the rest of the site (scroll.js); the browser's own scroll where that is off
    const glide = el => window.bynhScroll ? window.bynhScroll.to(el) : el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    if (toc) {
      // a contents list too long for the screen scrolls by itself: mark it so the wheel over it moves the list, not the page
      const own = () => toc.toggleAttribute('data-lenis-prevent', !narrow.matches && toc.scrollHeight > toc.clientHeight + 1);
      own(); addEventListener('resize', own); addEventListener('load', own);
      if (narrow.matches) toc.open = false;                // on a phone the contents list starts closed, above the writing
      links.forEach((a, i) => a.addEventListener('click', e => {
        if (!heads[i]) return;
        e.preventDefault();
        if (narrow.matches) toc.open = false;
        glide(heads[i]);
        history.replaceState(null, '', a.getAttribute('href'));
      }));
    }

    const frame = () => {
      raf = 0;
      // the reading bar: from the top of the post to the moment the end of the writing reaches the bottom of the screen
      const done = -art.getBoundingClientRect().top, left = body.getBoundingClientRect().bottom - innerHeight;
      if (bar) bar.style.transform = 'scaleX(' + Math.min(1, Math.max(0, done / Math.max(1, done + left))).toFixed(4) + ')';
      // the contents list: the last heading that has passed the top of the screen is the one being read
      if (!links.length) return;
      let now = -1;
      // 220: a heading reached from the contents list comes to rest about 208px down (the page's own top margin
      // for jumps), so the line sits just below that and the heading you clicked is the one marked
      heads.forEach((h, i) => { if (h && h.getBoundingClientRect().top <= 220) now = i; });
      if (now === live) return;
      if (links[live]) links[live].removeAttribute('aria-current');
      live = now;
      if (!links[now]) return;
      links[now].setAttribute('aria-current', 'true');
      if (!narrow.matches && toc.scrollHeight > toc.clientHeight) {     // keep it in view inside a long list
        const top = links[now].offsetTop;
        if (top < toc.scrollTop + 60 || top > toc.scrollTop + toc.clientHeight - 90) toc.scrollTo({ top: top - toc.clientHeight / 2, behavior: still ? 'auto' : 'smooth' });
      }
    };
    const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
    addEventListener('scroll', wake, { passive: true });
    addEventListener('resize', wake);
    wake();

    // share: copy the link, or send it on WhatsApp with the post's title
    const url = location.href.split('#')[0], title = $('h1', art).textContent.trim();
    const copyText = text => (navigator.clipboard && window.isSecureContext)
      ? navigator.clipboard.writeText(text)
      : new Promise((ok, no) => {
        const t = d.createElement('textarea');
        t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;top:0;opacity:0';
        d.body.appendChild(t); t.select();
        try { d.execCommand('copy') ? ok() : no(); } catch (e) { no(e); }
        t.remove();
      });
    $$('[data-share]').forEach(box => {
      const wa = $('[data-wa]', box), copy = $('[data-copy]', box), label = $('[data-copy-label]', box);
      if (wa) wa.href = 'https://wa.me/?text=' + encodeURIComponent(title + '\n' + url);
      if (!copy) return;
      const was = label.textContent;
      let back = 0;
      copy.addEventListener('click', () => {
        copyText(url).then(() => { label.textContent = 'تم نسخ الرابط'; copy.classList.add('is-done'); }, () => { label.textContent = 'تعذّر النسخ'; })
          .then(() => { clearTimeout(back); back = setTimeout(() => { label.textContent = was; copy.classList.remove('is-done'); }, 2400); });
      });
    });
  }
})();
