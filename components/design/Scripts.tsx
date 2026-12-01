'use client';
/**
 * Loads the design's own scripts (public/assets/js) once React has hydrated: they rewrite parts of the page (split
 * words, add classes), so running them earlier would make React's hydration fail. The files are already downloading
 * by then (Frame puts <link rel="preload"> in the page), and they're added together with async=false: fetched in
 * parallel, run in order.
 */
import { useEffect } from 'react';

import { scriptList } from './script-list';

export default function DesignScripts({ src }: { src: string[] }) {
  useEffect(() => {
    const w = window as unknown as { __bynhDesign?: boolean };
    if (w.__bynhDesign) return;                     // once per page load (strict mode runs effects twice)
    w.__bynhDesign = true;
    for (const url of scriptList(src)) {
      const s = document.createElement('script');
      s.src = url;
      s.async = false;                              // keep execution order (lenis → scroll.js → page scripts)
      document.body.appendChild(s);
    }
  }, []);
  return null;
}
