/**
 * Site chrome from the design (components/design/markup.ts, public/assets/css/main.css): stylesheets, icon set,
 * header + mobile menu and footer. Pages built from the design use components/design/Frame; the remaining coded
 * pages (consultations, services, registration, legal pages, 404) use Nav/Footer here, so every page wears the same.
 */
import { SPRITE, FOOT } from './design/markup';
import { top } from './design/Frame';

export const CSS_V = '48';
export function SiteCss() {
  return (
    <>
      <link rel="preload" href="/assets/fonts/thmanyahseriftext-Black.woff2" as="font" type="font/woff2" crossOrigin="" />
      <link rel="preload" href="/assets/fonts/thmanyahseriftext-Regular.woff2" as="font" type="font/woff2" crossOrigin="" />
      <link rel="stylesheet" href={`/assets/css/main.css?v=${CSS_V}`} precedence="base" />
      <link rel="stylesheet" href={`/assets/css/app.css?v=${CSS_V}`} precedence="base" />
    </>
  );
}

/* symbols the inner pages use that the new set doesn't draw (same stroke style) */
const EXTRA = `
<symbol id="i-doc" viewBox="0 0 24 24"><path d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7z"/><path d="M14 3v4h4M9 12.5h6M9 16h4"/></symbol>
<symbol id="i-docok" viewBox="0 0 24 24"><path d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7z"/><path d="M14 3v4h4"/><path d="m9.5 14 1.8 1.8 3.4-3.6"/></symbol>
<symbol id="i-docup" viewBox="0 0 24 24"><path d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7z"/><path d="M14 3v4h4M12 17v-6M9.5 13.5 12 11l2.5 2.5"/></symbol>
<symbol id="i-docpen" viewBox="0 0 24 24"><path d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7z"/><path d="M14 3v4h4M9 16l4.5-4.5 1.5 1.5L10.5 17.5H9z"/></symbol>
<symbol id="i-docfwd" viewBox="0 0 24 24"><path d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7z"/><path d="M14 3v4h4M15 14H9M11.5 11.5 9 14l2.5 2.5"/></symbol>
<symbol id="i-cal" viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/></symbol>
<symbol id="i-user" viewBox="0 0 24 24"><path d="M12 4.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z"/><path d="M5 20a7 7 0 0 1 14 0"/></symbol>
<symbol id="i-img" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.4"/><path d="m3 16 5-5 4 4 3-3 6 6"/></symbol>
<symbol id="i-dl" viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M4 17v1.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V17"/></symbol>
<symbol id="i-users" viewBox="0 0 24 24"><path d="M9 4.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5a3 3 0 0 1 0 6M18 14.5a5.5 5.5 0 0 1 3.5 5.5"/></symbol>`;

export function Sprite() {
  return <svg className="sprite" aria-hidden="true" dangerouslySetInnerHTML={{ __html: SPRITE + EXTRA }} />;
}

export function Nav({ current }: { current?: string }) {
  return <div style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: top(current) }} />;
}

export function Footer() {
  return <div style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: FOOT }} />;
}
