/**
 * The design's page frame: header + mobile menu, <main>, footer (components/design/markup.ts), and its scripts.
 * `current` marks the matching header link (aria-current), as the design does on each page.
 */
import { TOP, FOOT } from './markup';
import DesignScripts from './Scripts';
import { scriptList } from './script-list';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const top = (current?: string) =>
  current ? TOP.replace(new RegExp(`href="${esc(current)}"`, 'g'), `href="${current}" aria-current="page"`) : TOP;

export default function Frame({ current, html, children, scripts = [], mainProps = {}, before, after }: {
  current?: string; html?: string; children?: React.ReactNode; scripts?: string[];
  mainProps?: Record<string, string>; before?: React.ReactNode; after?: React.ReactNode;
}) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
      {scriptList(scripts).map((u) => <link key={u} rel="preload" as="script" href={u} />)}
      {before}
      <div style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: top(current) }} />
      {html != null
        ? <main id="main" {...mainProps} dangerouslySetInnerHTML={{ __html: html }} />
        : <main id="main" {...mainProps}>{children}</main>}
      <div style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: FOOT }} />
      {after}
      <DesignScripts src={scripts} />
    </>
  );
}
