/** Tracking tools a campaign page can carry: the admin types the id, the page gets the tool's official snippet. */
import type { Tracking } from './db/schema';

type Tool = { key: keyof Tracking; label: string; hint: string; re: RegExp };
/** `re` also keeps anything but a plain id out of the snippets below. */
export const TOOLS: Tool[] = [
  { key: 'gtm', label: 'Google Tag Manager', hint: 'GTM-XXXXXXX', re: /^GTM-[A-Z0-9]{4,12}$/ },
  { key: 'ga4', label: 'Google Analytics 4', hint: 'G-XXXXXXXXXX', re: /^G-[A-Z0-9]{6,14}$/ },
  { key: 'gads', label: 'Google Ads', hint: 'AW-123456789', re: /^AW-\d{8,13}$/ },
  { key: 'meta', label: 'Meta Pixel (Facebook / Instagram)', hint: '123456789012345', re: /^\d{10,20}$/ },
  { key: 'tiktok', label: 'TikTok Pixel', hint: 'C4XXXXXXXXXXXXXXXXXX', re: /^[A-Z0-9]{16,24}$/ },
  { key: 'snapchat', label: 'Snapchat Pixel', hint: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', re: /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i },
  { key: 'x', label: 'X (Twitter) Pixel', hint: 'o1abc', re: /^[a-z0-9]{4,8}$/ },
  { key: 'linkedin', label: 'LinkedIn Insight', hint: '1234567', re: /^\d{4,10}$/ },
];

const noscriptImg = (src: string) => `<noscript><img height="1" width="1" style="display:none" alt="" src="${src}"></noscript>`;

/** `head` goes right after <head> (as Google asks for GTM), `body` right after <body>. */
export function trackingCode(t: Tracking): { head: string; body: string } {
  const head: string[] = [], body: string[] = [];
  if (t.gtm) {
    head.push(`<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${t.gtm}');</script>`);
    body.push(`<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${t.gtm}" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>`);
  }
  const google = [t.ga4, t.gads].filter(Boolean);
  if (google.length)
    head.push(`<script async src="https://www.googletagmanager.com/gtag/js?id=${google[0]}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());${google.map((i) => `gtag('config','${i}');`).join('')}</script>`);
  if (t.meta) {
    head.push(`<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${t.meta}');fbq('track','PageView');</script>`);
    body.push(noscriptImg(`https://www.facebook.com/tr?id=${t.meta}&amp;ev=PageView&amp;noscript=1`));
  }
  if (t.tiktok)
    head.push(`<script>!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=r;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};var o=d.createElement("script");o.type="text/javascript";o.async=!0;o.src=r+"?sdkid="+e+"&lib="+t;var a=d.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};ttq.load('${t.tiktok}');ttq.page();}(window,document,'ttq');</script>`);
  if (t.snapchat)
    head.push(`<script>(function(e,t,n){if(e.snaptr)return;var a=e.snaptr=function(){a.handleRequest?a.handleRequest.apply(a,arguments):a.queue.push(arguments)};a.queue=[];var s='script';var r=t.createElement(s);r.async=!0;r.src=n;var u=t.getElementsByTagName(s)[0];u.parentNode.insertBefore(r,u);})(window,document,'https://sc-static.net/scevent.min.js');snaptr('init','${t.snapchat}');snaptr('track','PAGE_VIEW');</script>`);
  if (t.x)
    head.push(`<script>!function(e,t,n,s,u,a){e.twq||(s=e.twq=function(){s.exe?s.exe.apply(s,arguments):s.queue.push(arguments);},s.version='1.1',s.queue=[],u=t.createElement(n),u.async=!0,u.src='https://static.ads-twitter.com/uwt.js',a=t.getElementsByTagName(n)[0],a.parentNode.insertBefore(u,a))}(window,document,'script');twq('config','${t.x}');</script>`);
  if (t.linkedin) {
    head.push(`<script>_linkedin_partner_id="${t.linkedin}";window._linkedin_data_partner_ids=window._linkedin_data_partner_ids||[];window._linkedin_data_partner_ids.push(_linkedin_partner_id);(function(l){if(!l){window.lintrk=function(a,b){window.lintrk.q.push([a,b])};window.lintrk.q=[]}var s=document.getElementsByTagName("script")[0];var b=document.createElement("script");b.type="text/javascript";b.async=true;b.src="https://snap.licdn.com/li.lms-analytics/insight.min.js";s.parentNode.insertBefore(b,s);})(window.lintrk);</script>`);
    body.push(noscriptImg(`https://px.ads.linkedin.com/collect/?pid=${t.linkedin}&amp;fmt=gif`));
  }
  return { head: head.join('\n'), body: body.join('\n') };
}
