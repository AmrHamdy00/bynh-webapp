/** The design's hand-written pages, at their live bynh.sa addresses (copy and markup from components/design/markup.ts). */
import Frame from './Frame';
import PageJsonLd from '@/components/PageJsonLd';
import { ABOUT, JOIN, CONTACT, FAQ, MAIN_ATTRS } from './markup';
import type { PagePath } from '@/lib/seo';

const attrs = (s: string) => Object.fromEntries([...s.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map((m) => [m[1], m[2] ?? '']));

const PAGES = {
  '/about-us/': { html: ABOUT, scripts: ['site.js'], main: '' },
  '/طلب-تسجيل-محامي/': { html: JOIN, scripts: ['site.js'], main: '' },
  '/contact-us/': { html: CONTACT, scripts: ['site.js', 'contact.js'], main: '' },
  '/الأسئلة-الشائعة/': { html: FAQ, scripts: ['site.js', 'faq.js'], main: MAIN_ATTRS.FAQ },
} as const;
export type DesignPath = keyof typeof PAGES;
export const isDesignPage = (p: string): p is DesignPath => p in PAGES;

export default function DesignPage({ path }: { path: DesignPath }) {
  const p = PAGES[path];
  return <Frame current={path} html={p.html} scripts={[...p.scripts]} mainProps={attrs(p.main)} before={<PageJsonLd path={path as PagePath} />} />;
}
