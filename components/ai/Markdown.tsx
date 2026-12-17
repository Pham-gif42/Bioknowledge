'use client';

import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { itemHref } from '../journal/LinkedItems';
import type { Citation } from '@/lib/ai/client';

/**
 * Small, safe Markdown renderer for AI answers. Builds React elements (no
 * raw HTML), supports headings, lists, tables, code, bold/italic, links
 * and citation markers like [S3] that link to the original item / page.
 */
export function Markdown({ text, citations = [] }: { text: string; citations?: Citation[] }) {
  const blocks: ReactNode[] = [];
  const lines = text.replace(/\r/g, '').split('\n');
  let i = 0;
  let key = 0;
  const k = () => key++;

  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith('```')) {
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].startsWith('```'); i++) code.push(lines[i]);
      i++;
      blocks.push(
        <pre key={k()} className="overflow-x-auto rounded-lg bg-[#1f2a2e] p-3 text-xs text-[#e6ece9]">
          <code>{code.join('\n')}</code>
        </pre>,
      );
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const row = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = row(line);
      const body: string[][] = [];
      for (i += 2; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++) body.push(row(lines[i]));
      blocks.push(
        <div key={k()} className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                {head.map((h, j) => (
                  <th key={j} className="border border-line bg-surface-2 px-2 py-1 text-left font-medium">
                    {inline(h, citations)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, ri) => (
                <tr key={ri}>
                  {r.map((c, j) => (
                    <td key={j} className="border border-line px-2 py-1 align-top">
                      {inline(c, citations)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      const level = h[1].length;
      const cls = level <= 2 ? 'mt-3 font-serif text-lg text-ink' : 'mt-2 text-sm font-semibold text-ink';
      blocks.push(
        <p key={k()} className={cls} role="heading" aria-level={level}>
          {inline(h[2], citations)}
        </p>,
      );
      i++;
      continue;
    }
    if (/^\s*([-*]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*]|\d+[.)])\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*([-*]|\d+[.)])\s+/, ''));
        i++;
      }
      const L = ordered ? 'ol' : 'ul';
      blocks.push(
        <L key={k()} className={ordered ? 'list-decimal space-y-1 pl-5' : 'list-disc space-y-1 pl-5'}>
          {items.map((it, j) => (
            <li key={j}>{inline(it, citations)}</li>
          ))}
        </L>,
      );
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const para: string[] = [line];
    for (i++; i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\s*([-*]|\d+[.)])\s|\s*\|)/.test(lines[i]); i++) para.push(lines[i]);
    blocks.push(<p key={k()}>{inline(para.join(' '), citations)}</p>);
  }
  return <div className="space-y-2 text-sm leading-relaxed text-ink">{blocks}</div>;
}

function inline(text: string, citations: Citation[]): ReactNode {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^)\s]+)\)|\[S\d+(?:\s*[,;]\s*S\d+)*\])/g;
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**')) out.push(<strong key={n++}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('`')) out.push(<code key={n++} className="rounded bg-surface-2 px-1 text-[0.85em]">{t.slice(1, -1)}</code>);
    else if (/^\[S\d/.test(t)) {
      const nums = t.match(/\d+/g)!.map(Number);
      out.push(
        <span key={n++} className="whitespace-nowrap">
          {nums.map((num) => (
            <Cite key={num} n={num} citations={citations} />
          ))}
        </span>,
      );
    } else if (t.startsWith('[')) {
      out.push(
        <a key={n++} href={m[2]} target="_blank" rel="noopener noreferrer nofollow" className="text-accent underline">
          {t.slice(1, t.indexOf(']'))}
        </a>,
      );
    } else out.push(<em key={n++}>{t.slice(1, -1)}</em>);
    last = m.index! + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out.map((x, j) => <Fragment key={j}>{x}</Fragment>);
}

function Cite({ n, citations }: { n: number; citations: Citation[] }) {
  const c = citations.find((x) => x.kind === 'item' && x.n === n);
  if (!c?.itemId) return <sup className="text-[10px] text-muted">[S{n}]</sup>;
  const href = c.type === 'file' && c.page ? `/files/${c.itemId}?page=${c.page}` : itemHref(c.type ?? 'page', c.itemId);
  return (
    <Link
      href={href}
      title={`${c.title}${c.page ? `, p. ${c.page}` : ''}`}
      className="mx-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded bg-accent-soft px-1 align-super text-[10px] font-semibold text-accent no-underline hover:bg-accent hover:text-on-accent"
    >
      S{n}
    </Link>
  );
}
