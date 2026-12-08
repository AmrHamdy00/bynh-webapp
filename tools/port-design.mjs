#!/usr/bin/env node
/**
 * Ports the hand-built site design (static HTML/CSS/JS, the "bynh-website" handover) into the app.
 *   node tools/port-design.mjs <path to the design's site/ folder>
 *
 * - copies the design's CSS, scripts, fonts and pictures to public/assets/ (not the sample blog pictures)
 * - writes components/design/markup.ts: the icon set, header + mobile menu, footer, dock, and the <main> of the
 *   home, about, FAQ, contact and join-lawyer pages, as HTML strings rendered unchanged (the design's own scripts
 *   animate them directly). The blog list and post pages are React components that print the same markup.
 *
 * On the way it:
 * - re-points the design's links (../about/, https://bynh.sa/…) to this site's addresses (the live bynh.sa URLs)
 * - keeps every page's h1 exactly as on live bynh.sa (SEO): the design's big headline becomes a styled <p class="h1">
 *   where the words differ, and the live h1 takes the kicker's place; main.css learns `.h1` wherever it styles `h1`
 * - teaches blog.js this site's addresses (posts at /<slug>/, the list at /posts.json, pictures from the database)
 */
import { readFileSync, writeFileSync, mkdirSync, cpSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const SITE = process.argv[2];
if (!SITE) { console.error('usage: node tools/port-design.mjs <site dir>'); process.exit(1); }
const read = (f) => readFileSync(join(SITE, f), 'utf8');

/* ---------------------------------------------------------------- assets */
for (const d of ['fonts', 'js']) cpSync(join(SITE, 'assets', d), join('public/assets', d), { recursive: true });
mkdirSync('public/assets/img', { recursive: true });
for (const f of readdirSync(join(SITE, 'assets/img'))) {
  if (f === 'blog' || /^blog-\d+\./.test(f)) continue;          // sample card pictures: the site uses the posts' own
  cpSync(join(SITE, 'assets/img', f), join('public/assets/img', f));
}

// every rule the design writes for a hero `h1` also styles `.h1` (the design's headline, kept as a <p> where the live h1 differs);
// a kicker promoted to h1 keeps the kicker's look
const css = read('assets/css/main.css').replace(/([^{}]*)\{/g, (m, sel) =>
  /(^|[\s,>])h1\b/.test(sel) && !/^\s*h1,h2/.test(sel) && !sel.includes('@')
    ? sel.replace(/(^|[\s>])h1\b/g, '$1:is(h1:not(.kicker),.h1)') + '{'
    : m);
writeFileSync('public/assets/css/main.css', css);

// blog.js: list from /posts.json (data-src), posts at /<slug>/ (data-root), card pictures straight from the database
let blog = read('assets/js/blog.js');
const swap = (from, to) => { if (!blog.includes(from)) throw new Error(`blog.js changed: ${from}`); blog = blog.replace(from, to); };
swap("fetch('posts.json')", "fetch(grid.dataset.src || 'posts.json')");
swap(`href="' + esc(p.slug) + '/"`, `href="' + esc((grid.dataset.root || '') + p.slug) + '/"`);
swap(`(p.avif && p.img
        ? '<picture><source type="image/avif" srcset="../assets/img/blog/' + p.avif + '.avif"><img src="' + esc(p.img) + '" width="' + p.w + '" height="' + p.h + '" alt="" loading="lazy" decoding="async"></picture>'`,
`(p.img
        ? '<img src="' + esc(p.img) + '" width="' + p.w + '" height="' + p.h + '" alt="" loading="lazy" decoding="async">'`);
swap(`'</time><span>' + readTime(p.min) + '</span></p>`, `'</time>' + (p.min ? '<span>' + readTime(p.min) + '</span>' : '') + '</p>`);
writeFileSync('public/assets/js/blog.js', blog);

// main.js: the 3D hero only on devices that can draw it smoothly. On a software renderer (no GPU driver: VMs, old PCs)
// or a low-end phone the scene renders on the CPU and freezes the page for seconds; the design's own still picture stays.
let mainJs = read('assets/js/main.js');
const glFrom = `      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      return true;`;
if (!mainJs.includes(glFrom)) throw new Error('main.js changed: canGL');
mainJs = mainJs.replace(glFrom, `      const info = gl.getExtension('WEBGL_debug_renderer_info');
      const gpu = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      if (/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(gpu)) return false;   // no real GPU
      if ((navigator.deviceMemory || 8) < 4 || (navigator.hardwareConcurrency || 8) < 4) return false;   // low-end device
      return true;`);
// main.js, speed (Dec 2026): the backdrop's colours change on the page root only when the ink flips (each change restyles
// the whole page), and the light page for slow devices (js/perf.js) gets no 3D and no pinned hero. Exact text swaps,
// kept in tools/main-js-speed.json; a design change that moves this code stops the port so it can be redone by hand.
for (const [from, to] of JSON.parse(readFileSync('tools/main-js-speed.json', 'utf8'))) {
  if (!mainJs.includes(from)) throw new Error(`main.js changed (speed patch): ${from.slice(0, 80)}`);
  mainJs = mainJs.replace(from, to);
}
// …and the owner's copy changes that also live in main.js (the need finder's texts): entries marked "main.js" in tools/copy-edits.json
const COPY_EDITS = JSON.parse(readFileSync('tools/copy-edits.json', 'utf8'));
for (const [k, from, to, all] of COPY_EDITS.filter((e) => e[0] === 'main.js')) {
  const n = mainJs.split(from).length - 1;
  if (!n || (!all && n > 1)) throw new Error(`copy edit main.js: found ${n}× ${from.slice(0, 80)}`);
  mainJs = mainJs.split(from).join(to);
}
writeFileSync('public/assets/js/main.js', mainJs);

/* ---------------------------------------------------------------- markup */
const between = (html, a, b, keep = false) => {
  const i = html.indexOf(a), j = html.indexOf(b, i + a.length);
  if (i < 0 || j < 0) throw new Error(`markers not found: ${a} … ${b}`);
  return keep ? html.slice(i, j + b.length) : html.slice(i + a.length, j);
};
const enc = (p) => p.split('/').map((s) => encodeURIComponent(s)).join('/');
const ROUTES = {
  '': '/', 'about/': '/about-us/', 'faq/': '/الأسئلة-الشائعة/', 'contact/': '/contact-us/',
  'join-lawyer/': '/طلب-تسجيل-محامي/', 'blog/': '/المدونة/',
};
const fix = (s) => s
  .replace(/(src|href|srcset)="(?:\.\.\/)*assets\//g, '$1="/assets/')
  .replace(/href="https:\/\/bynh\.sa(\/[^"]*)"/g, (m, p) => `href="${decodeURIComponent(p)}"`)
  .replace(/href="(?:\.\.\/|\.\/)+([^"#]*)(#[^"]*)?"/g, (m, p, h = '') => {
    if (!(p in ROUTES)) throw new Error(`unknown design link: ${m}`);
    return `href="${ROUTES[p]}${h}"`;
  })
  .replace(/href="(about|faq|contact|join-lawyer|blog)\/(#[^"]*)?"/g, (m, p, h = '') => `href="${ROUTES[p + '/']}${h}"`)
  .replace(/<!--[\s\S]*?-->\n?/g, '')
  .trim();
const must = (s, from, to) => { if (!s.includes(from)) throw new Error(`not found: ${from.slice(0, 80)}`); return s.replace(from, to); };
const mainOf = (f) => fix(read(f).replace(/^[\s\S]*?<main id="main"[^>]*>/, '').replace(/<\/main>[\s\S]*$/, ''));

const home = read('index.html');
const join_ = read('join-lawyer/index.html');

// icons: the home set, plus the ones the blog builder adds and the ones this app's older pages use
const BLOG_ICONS = readFileSync(join(SITE, '../tools/blog_pages.py'), 'utf8').match(/EXTRA_ICONS = '''([\s\S]*?)'''/)[1];
let sprite = between(home, '<svg class="sprite" aria-hidden="true">', '</svg>\n\n<a class="skip"');
// …and every symbol the other pages define in their own sprite (contact: mail, copy, social icons; about: eye, target…)
const pageSprites = ['about/index.html', 'faq/index.html', 'contact/index.html', 'join-lawyer/index.html']
  .map((f) => between(read(f), '<svg class="sprite"', '</svg>')).join('\n');
for (const sym of (BLOG_ICONS + pageSprites).match(/<symbol[\s\S]*?<\/symbol>/g)) if (!sprite.includes(`id="${sym.match(/id="([^"]+)"/)[1]}"`)) sprite += '\n  ' + sym;

for (const f of ['index.html', 'about/index.html', 'faq/index.html', 'contact/index.html', 'join-lawyer/index.html']) {
  const missing = [...new Set([...read(f).matchAll(/href="#(i-[\w-]+)"/g)].map((m) => m[1]))].filter((id) => !sprite.includes(`id="${id}"`));
  if (missing.length) throw new Error(`${f} uses icons missing from the set: ${missing.join(' ')}`);
}

const top = fix(between(join_, '<a class="skip"', '<main id="main">', false).replace(/^/, '<a class="skip"'))
  .replace(/ aria-current="page"/g, '');
let foot = fix(between(join_, '<footer', '</footer>', true));
foot = must(foot, '<a href="/terms-and-conditions/">الشروط والأحكام</a>',
  '<a href="/terms-and-conditions/">الشروط والأحكام</a><span aria-hidden="true"> · </span><a href="/service-provider-agreement/">اتفاقية الاستخدام (مزود الخدمة)</a>');
const dock = fix(between(home, '<div class="dock"', '</div>\n', true));

// home: the live h1 ("تحتاج استشـــارة أو خدمة قانونـــية؟") inside the line under the big number, which becomes a <p>
const homeMain = fix(between(home, '<main id="main">', '</main>'))
  .replace(/<h1 class="hero__h"([^>]*)>([\s\S]*?)<\/h1>/, '<p class="hero__h"$1>$2</p>')
  .replace(/<p class="hero__p"([^>]*)>تحتاج استشارة أو خدمة قانونية؟([\s\S]*?)<\/p>/, '<div class="hero__p"$1><h1 class="hero__h1">تحتاج استشـــارة أو خدمة قانونـــية؟</h1>$2</div>');
if (!homeMain.includes('hero__h1')) throw new Error('home h1 not placed');
const blogAt = homeMain.indexOf('<section class="blog" id="blog">');
const endAt = homeMain.indexOf('</section>', blogAt) + '</section>'.length;

// inner pages: the live h1 wording on each
const kickerToH1 = (s, kicker, h1) => must(s, `<p class="kicker rv"><i class="dm" aria-hidden="true"></i>${kicker}</p>`,
  `<h1 class="kicker rv"><i class="dm" aria-hidden="true"></i>${h1}</h1>`);
const headlineToP = (s) => s.replace(/<h1 ([^>]*?)class="([^"]*)"([^>]*)>([\s\S]*?)<\/h1>/, (m, a, c, b, inner) => `<p ${a}class="h1 ${c}"${b}>${inner}</p>`);

let about = mainOf('about/index.html');
about = kickerToH1(headlineToP(about), 'من نحن', 'من نحن');
let joinMain = mainOf('join-lawyer/index.html');
joinMain = kickerToH1(headlineToP(joinMain), 'للمحامين', 'طــلب تسجيــل محــامي');
let contact = mainOf('contact/index.html');
contact = must(contact, '<h1 class="rv" style="--d:1">تواصل <span>معنا.</span></h1>', '<h1 class="rv" style="--d:1">تواصـــل <span class="dot">معنا</span></h1>');
let faq = mainOf('faq/index.html');
faq = must(faq, '>الأسئلة <span>الشائعة.</span></h1>', '>الأسئلة <span class="dot">الشائعة</span></h1>');

const parts = {
  SPRITE: sprite.trim(), TOP: top, FOOT: foot, DOCK: dock,
  HOME_BEFORE_BLOG: homeMain.slice(0, blogAt), HOME_AFTER_BLOG: homeMain.slice(endAt),
  ABOUT: about, JOIN: joinMain, CONTACT: contact, FAQ: faq,
};
// the brand is written بيّنــه in visible text (same rule as lib/brand.ts)
for (const k of Object.keys(parts)) parts[k] = parts[k].replace(/(^|[^\u0621-\u064A])([بل]?)بيّ?نـ*ه(?![\u0621-\u064A])/g, '$1$2بيّنــه');
// copy changes the owner asked for after the design was delivered: [part, from, to, all?] in tools/copy-edits.json.
// A design change that moves one of these texts stops the port so the edit can be redone by hand.
for (const [k, from, to, all] of COPY_EDITS.filter((e) => e[0] !== 'main.js')) {
  const n = parts[k].split(from).length - 1;
  if (!n || (!all && n > 1)) throw new Error(`copy edit ${k}: found ${n}× ${from.slice(0, 80)}`);
  parts[k] = parts[k].split(from).join(to);
}
for (const [k, v] of Object.entries(parts)) {
  if (v.includes('`') || v.includes('${')) throw new Error(`${k} contains a backtick or \${`);
  if (/href="(\.\.\/|https:\/\/bynh\.sa)/.test(v)) throw new Error(`${k} still links to the design's own pages`);
}
// the FAQ page's data-faq-page flag sits on <main>; markup.ts keeps the attributes each page sets there
const mainAttrs = { FAQ: (read('faq/index.html').match(/<main id="main"([^>]*)>/) || [])[1]?.trim() || '' };

mkdirSync('components/design', { recursive: true });
writeFileSync('components/design/markup.ts', `/* Generated by tools/port-design.mjs from the site design (bynh-website/site). Re-run the tool rather than editing.
   Rendered as-is (dangerouslySetInnerHTML): the design's scripts in public/assets/js animate these elements directly. */
${Object.entries(parts).map(([k, v]) => `export const ${k} = String.raw\`\n${v}\n\`;`).join('\n\n')}

export const MAIN_ATTRS = ${JSON.stringify(mainAttrs)};
`);
console.log('wrote components/design/markup.ts', Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, v.length])));
