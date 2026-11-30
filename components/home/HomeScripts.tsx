'use client';
/**
 * Loads the homepage design's scripts (Lenis, then the scroll engine main.js, which fetches the 3D hero itself)
 * once React has hydrated — main.js rewrites the DOM (adds the backdrop, splits words), so it must run after.
 */
import { useEffect } from 'react';

const SRC = ['/assets/js/lenis.min.js?v=1.3.29', '/assets/js/main.js?v=27'];

export default function HomeScripts() {
  useEffect(() => {
    if ((window as unknown as { __bynhHome?: boolean }).__bynhHome) return;   // once per page load (strict mode runs effects twice)
    (window as unknown as { __bynhHome?: boolean }).__bynhHome = true;
    const load = (i: number) => {
      if (i >= SRC.length) return;
      const s = document.createElement('script');
      s.src = SRC[i];
      s.onload = s.onerror = () => load(i + 1);
      document.body.appendChild(s);
    };
    load(0);
  }, []);
  return null;
}
