// A tiny XML builder shared by the UBL and CII writers: empty elements are dropped.

export interface XNode {
  name: string;
  attrs?: Record<string, string | undefined>;
  text?: string;
  children?: XNode[];
}
// Falsy children ('' and 0 come from `cond && el(...)`) are skipped.
export type Child = XNode | null | undefined | false | '' | 0;

export function el(name: string, content?: string | number | Child[] | null, attrs?: Record<string, string | undefined>): XNode | null {
  if (content === undefined || content === null || content === '') return null;
  if (Array.isArray(content)) {
    const children = content.filter((c): c is XNode => !!c);
    return children.length ? { name, attrs, children } : null;
  }
  return { name, attrs, text: String(content) };
}

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function serialise(node: XNode, depth = 0): string {
  const pad = '  '.repeat(depth);
  const attrs = Object.entries(node.attrs ?? {})
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => ` ${k}="${esc(v!)}"`)
    .join('');
  if (node.text !== undefined) return `${pad}<${node.name}${attrs}>${esc(node.text)}</${node.name}>`;
  if (!node.children?.length) return `${pad}<${node.name}${attrs}/>`;
  return `${pad}<${node.name}${attrs}>\n${node.children!.map((c) => serialise(c, depth + 1)).join('\n')}\n${pad}</${node.name}>`;
}
