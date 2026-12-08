import type { Metadata } from 'next';
import { IBM_Plex_Sans_Arabic } from 'next/font/google';
import './admin.css';

// the dashboard's font, self-hosted at build time by next/font (no runtime call to Google); loaded only in the admin
const plex = IBM_Plex_Sans_Arabic({ subsets: ['arabic', 'latin'], weight: ['400', '500', '600', '700'], display: 'swap', variable: '--plex' });

export const metadata: Metadata = {
  title: { default: 'لوحة التحكم | بيّنــه', template: '%s | لوحة التحكم' },
  robots: { index: false, follow: false, nocache: true, noarchive: true, nosnippet: true, noimageindex: true, googleBot: { index: false, follow: false, noimageindex: true } },
  referrer: 'same-origin',
};
export const dynamic = 'force-dynamic';

export default function AdminRoot({ children }: { children: React.ReactNode }) {
  return <div className={`${plex.variable} admin-root`} style={{ display: 'contents' }}>{children}</div>;
}
