import { Sprite, SiteCss } from '@/components/Chrome';
import Tracker from '@/components/Tracker';

/** Public site: the design's stylesheets and font (public/assets), the icon set and first-party analytics. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteCss />
      <Sprite />
      {children}
      <Tracker />
    </>
  );
}
