/* First-party analytics for campaign pages: the same events as components/Tracker.tsx (visits with UTM, time on page,
   clicks, forms), in plain JS because these pages don't load React. No cookies. */
(function () {
  if (navigator.doNotTrack === '1' || navigator.globalPrivacyControl || /bot|crawler|spider|headless/i.test(navigator.userAgent)) return;
  var sid, path = location.pathname, q = new URLSearchParams(location.search), ref = null, ms = 0, since = document.hidden ? 0 : Date.now(), sent = false;
  try { sid = sessionStorage.getItem('bynh_sid'); if (!sid) { sid = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem('bynh_sid', sid); } } catch (e) { sid = 'nosession'; }
  try { path = decodeURIComponent(path); } catch (e) {}
  try { ref = new URL(document.referrer).hostname; if (ref === location.hostname) ref = null; } catch (e) {}
  function send(ev, extra) {
    var body = JSON.stringify(Object.assign({ p: path, s: sid, w: innerWidth, e: [ev] }, extra));
    if (!navigator.sendBeacon || !navigator.sendBeacon('/api/collect/', body)) fetch('/api/collect/', { method: 'POST', body: body, keepalive: true }).catch(function () {});
  }
  function kind(a) {
    var href = a.getAttribute('href') || '', h;
    if (/^tel:/.test(href)) return 'phone';
    if (/^mailto:/.test(href)) return 'email';
    if (!href || href[0] === '#') return null;
    try { h = new URL(href, location.href).hostname; } catch (e) { return null; }
    if (/go\.link$/.test(h) || /apps\.apple\.com|play\.google\.com/.test(h)) return 'app_download';
    if (h === 'wa.me' || /whatsapp/.test(h)) return 'whatsapp';
    if (h === 'client.bynh.app') return 'client_login';
    if (h === 'lawyers.bynh.app') return 'lawyer_signup';
    if (/(x|twitter|facebook|instagram|linkedin|tiktok|snapchat|youtube)\.com$/.test(h)) return 'social';
    return h !== location.hostname ? 'outbound' : 'cta';
  }
  function flush() {
    if (since) { ms += Date.now() - since; since = 0; }
    if (!sent) { sent = true; send({ t: 'engage', v: Math.min(3600, Math.round(ms / 1000)) }); }
  }
  send({ t: 'pageview' }, { ti: document.title.slice(0, 200), r: ref, us: q.get('utm_source'), um: q.get('utm_medium'), uc: q.get('utm_campaign') });
  document.addEventListener('visibilitychange', function () { if (document.hidden) flush(); else { since = Date.now(); sent = false; } });
  addEventListener('pagehide', flush);
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a'), k = a && kind(a);
    if (k) send({ t: 'click', l: k + '|' + ((a.textContent || '').trim() || a.getAttribute('href')).slice(0, 80) });
  }, true);
  document.addEventListener('submit', function (e) { send({ t: 'form', l: (e.target.getAttribute('name') || e.target.id || 'landing').slice(0, 80) }); }, true);
})();
