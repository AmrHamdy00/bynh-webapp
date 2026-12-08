/** The design's script URLs for a page (public/assets/js), with their cache-busting versions. Bump a version when its file changes. */
const V: Record<string, string> = {
  'lenis.min.js': '1.3.29', 'perf.js': '1', 'scroll.js': '1', 'main.js': '31', 'site.js': '5', 'blog.js': '3', 'faq.js': '3', 'contact.js': '2',
};
export const scriptList = (src: string[]) => ['lenis.min.js', 'perf.js', 'scroll.js', ...src].map((f) => `/assets/js/${f}?v=${V[f] || '1'}`);
