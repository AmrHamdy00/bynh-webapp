/**
 * Paragraph-level comparison of two article bodies, for the editor reviewing an AI edit: the text is cut into blocks
 * (headings, paragraphs, list items, table rows, images) and compared with a longest-common-subsequence diff.
 */
export type DiffPart = { op: 'same' | 'add' | 'del'; text: string };

export function blocks(html: string): string[] {
  return html
    .replace(/<img\b[^>]*\balt="([^"]*)"[^>]*>/gi, '\n[صورة: $1]\n').replace(/<img\b[^>]*>/gi, '\n[صورة]\n')
    .replace(/<\/(p|h[1-6]|li|tr|blockquote|figcaption|div|section|pre)>|<br\s*\/?>/gi, '\n')
    .replace(/<(h[1-6])[^>]*>/gi, '\n## ')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

export function diffBlocks(a: string[], b: string[]): DiffPart[] {
  const n = a.length, m = b.length;
  if (n * m > 4_000_000) return [...a.map((text) => ({ op: 'del' as const, text })), ...b.map((text) => ({ op: 'add' as const, text }))];
  const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: DiffPart[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push({ op: 'same', text: a[i] }); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) out.push({ op: 'del', text: a[i++] });
    else out.push({ op: 'add', text: b[j++] });
  }
  while (i < n) out.push({ op: 'del', text: a[i++] });
  while (j < m) out.push({ op: 'add', text: b[j++] });
  return out;
}
