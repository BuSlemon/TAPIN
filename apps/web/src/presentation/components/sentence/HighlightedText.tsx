import type { ReactNode } from 'react';

/**
 * 在整句中高亮目标词：语境题题干与反馈例句共用。
 * 只做文本切分，不使用 innerHTML，避免词条内容被当作标记解析。
 */
export function HighlightedText({ text, highlight }: { text: string; highlight?: string }) {
  const target = (highlight || '').trim();
  if (!text) return null;
  if (!target || !text.includes(target)) return <>{text}</>;

  const pieces: ReactNode[] = [];
  let cursor = 0;
  let index = 0;
  let at = text.indexOf(target, cursor);
  while (at >= 0) {
    if (at > cursor) pieces.push(text.slice(cursor, at));
    pieces.push(
      <mark key={`hl-${index}`} className="hl-mark">
        {target}
      </mark>
    );
    index += 1;
    cursor = at + target.length;
    at = text.indexOf(target, cursor);
  }
  if (cursor < text.length) pieces.push(text.slice(cursor));
  return <>{pieces}</>;
}
