'use client';
/**
 * Loads the design's own scripts (public/assets/js) in order, once React has hydrated: they rewrite parts of the
 * page (split words, add classes), so running them earlier would make React's hydration fail.
 */
import { useEffect } from 'react';

const V: Record<string, string> = {
  'lenis.min.js': '1.3.29', 'scroll.js': '1', 'main.js': '28', 'site.js': '5', 'blog.js': '3', 'faq.js': '3', 'contact.js': '2',
};

export default function DesignScripts({ src }: { src: string[] }) {
  useEffect(() => {
    const w = window as unknown as { __bynhDesign?: boolean };
    if (w.__bynhDesign) return;                     // once per page load (strict mode runs effects twice)
    w.__bynhDesign = true;
    const list = ['lenis.min.js', 'scroll.js', ...src];
    const load = (i: number) => {
      if (i >= list.length) return;
      const s = document.createElement('script');
      s.src = `/assets/js/${list[i]}?v=${V[list[i]] || '1'}`;
      s.onload = s.onerror = () => load(i + 1);
      document.body.appendChild(s);
    };
    load(0);
  }, []);
  return null;
}
