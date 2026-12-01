import type { Metadata, Viewport } from 'next';
import { SITE_URL } from '@/lib/content';


export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  icons: { icon: '/img/mark.png', apple: '/img/mark.png' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#083A51' };

/** Shared root: language and direction (the public site loads its own font from /assets; the admin, IBM Plex). The public site and the admin each add their own chrome. */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
