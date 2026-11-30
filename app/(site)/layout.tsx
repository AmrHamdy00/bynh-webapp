import { Sprite } from '@/components/Chrome';
import Tracker from '@/components/Tracker';

/**
 * Public site: the new design's stylesheet and font (public/assets), the icon sprite and first-party analytics.
 * The homepage adds the design's scroll engine; inner pages add their own styles and behaviours ((inner)/layout).
 */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <link rel="preload" href="/assets/fonts/thmanyahseriftext-Black.woff2" as="font" type="font/woff2" crossOrigin="" />
      <link rel="preload" href="/assets/fonts/thmanyahseriftext-Regular.woff2" as="font" type="font/woff2" crossOrigin="" />
      <link rel="stylesheet" href="/assets/css/main.css?v=38" precedence="base" />
      <Sprite />
      {children}
      <Tracker />
    </>
  );
}
