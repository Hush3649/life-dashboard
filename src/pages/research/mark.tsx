/** Light formatting for text blocks: # heading, - bullet, 1. number, **bold**, *italic*, `code` and links. */
import type { ComponentChildren } from 'preact';
import { safeUrl } from '../../core/ui';

const INLINE = /\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<]*[^\s<.,;:!?'")\]])/g;
const inline = (s: string): ComponentChildren[] => {
  const out: ComponentChildren[] = [];
  let at = 0;
  for (const m of s.matchAll(INLINE)) {
    if (m.index > at) out.push(s.slice(at, m.index));
    const url = m[5] ?? m[6];
    const href = url && safeUrl(url);
    out.push(
      m[1] ? <strong>{m[1]}</strong> : m[2] ? <em>{m[2]}</em> : m[3] ? <code>{m[3]}</code>
        : href ? <a href={href} target="_blank" rel="noopener noreferrer">{m[4] ?? m[6]}</a> : m[0],
    );
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push(s.slice(at));
  return out;
};
export type Chunk = { type: 'h' | 'sub' | 'p' | 'ul' | 'ol'; lines: string[] };
export const chunks = (text: string): Chunk[] => {
  const out: Chunk[] = [];
  let open = false;
  for (const line of text.split('\n')) {
    const m = /^(?:(#)\s+|(#{2,})\s+|([-*])\s+|(\d+[.)])\s+)(.*)$/.exec(line);
    const type = !m ? 'p' : m[1] ? 'h' : m[2] ? 'sub' : m[3] ? 'ul' : 'ol';
    const body = m ? m[5] : line;
    if (!line.trim()) { open = false; continue; }
    const last = out.at(-1);
    if (open && last && last.type === type && type !== 'h' && type !== 'sub') last.lines.push(body);
    else out.push({ type, lines: [body] });
    open = true;
  }
  return out;
};
export const Marked = ({ text }: { text: string }) => (
  <div class="rs-md">
    {chunks(text).map(c =>
      c.type === 'h' ? <h3>{inline(c.lines[0])}</h3>
        : c.type === 'sub' ? <h4>{inline(c.lines[0])}</h4>
          : c.type === 'p' ? <p>{c.lines.map((l, i) => <>{i > 0 && <br />}{inline(l)}</>)}</p>
            : c.type === 'ul' ? <ul>{c.lines.map(l => <li>{inline(l)}</li>)}</ul>
              : <ol>{c.lines.map(l => <li>{inline(l)}</li>)}</ol>)}
  </div>
);
