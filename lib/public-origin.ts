import 'server-only';
import { headers } from 'next/headers';
import { SITE_URL, encPath } from './content';

/**
 * The public site of THIS installation, for "open/view" links in the dashboard. Not SITE_URL: that stays
 * https://bynh.sa on test servers (canonical URLs), where new articles don't exist yet. The dashboard runs on
 * admin.<site>, so the site is the same address without "admin." (admin.bynh.sa → bynh.sa,
 * admin.bynh-stg.baeynh.net → bynh-stg.baeynh.net). Other set-ups (Vercel's separate admin domain) use PUBLIC_ORIGIN.
 */
export async function publicOrigin() {
  const host = ((await headers()).get('host') || '').toLowerCase();
  if (/^admin\.[a-z0-9.-]+(:\d+)?$/.test(host)) {
    const local = /^admin\.localhost(:\d+)?$/.test(host);
    return `${local ? 'http' : 'https'}://${host.slice('admin.'.length)}`;
  }
  return (process.env.PUBLIC_ORIGIN || SITE_URL).replace(/\/$/, '');
}

const decode = (p: string) => { try { return decodeURIComponent(p); } catch { return p; } };
/** Full public URL of a site path ("/مقال/" or already-encoded), Arabic segments encoded once. */
export const publicUrl = (origin: string, path: string) => origin + encPath(decode(path.startsWith('/') ? path : `/${path}`));
