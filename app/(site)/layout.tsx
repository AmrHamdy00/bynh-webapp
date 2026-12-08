import { Sprite, SiteCss } from '@/components/Chrome';
import Tracker from '@/components/Tracker';
import TrustSeal from '@/components/TrustSeal';

/** Public site: the design's stylesheets and font (public/assets), the icon set, first-party analytics and the Saudi Business Center seal. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteCss />
      <Sprite />
      {children}
      <Tracker />
      <TrustSeal />
    </>
  );
}
