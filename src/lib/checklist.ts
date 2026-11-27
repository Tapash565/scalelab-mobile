// Checklists are plain text, shared with the web: a line starting `- [ ] ` is open, `- [x] ` is done.
// No React Native imports, so `node --test` can run it.

const item = /^(\s*)- \[( |x|X)\] /;

export type Line = { text: string; check: null | boolean };

/** Each line of `content`, with `check` set on checklist items (true when done). */
export function parseLines(content: string): Line[] {
  return content.split('\n').map((line) => {
    const m = item.exec(line);
    return m ? { text: line.slice(m[0].length), check: m[2] !== ' ' } : { text: line, check: null };
  });
}

export function progress(content: string) {
  let done = 0;
  let total = 0;
  for (const l of parseLines(content)) {
    if (l.check === null) continue;
    total++;
    if (l.check) done++;
  }
  return { done, total };
}

/** Ticks or unticks the checklist item on line `index`. Other lines are left alone. */
export function toggleItem(content: string, index: number) {
  const lines = content.split('\n');
  const m = item.exec(lines[index] ?? '');
  if (!m) return content;
  lines[index] = `${m[1]}- [${m[2] === ' ' ? 'x' : ' '}] ${lines[index].slice(m[0].length)}`;
  return lines.join('\n');
}

/**
 * Turns the line holding the cursor into a checklist item, or back into plain text.
 * Returns the new text and where the cursor should go.
 */
export function toggleChecklistLine(content: string, cursor: number) {
  const start = content.lastIndexOf('\n', cursor - 1) + 1;
  const line = content.slice(start);
  const m = item.exec(line);
  if (m) return { content: content.slice(0, start) + m[1] + line.slice(m[0].length), cursor: Math.max(start, cursor - 6) };
  return { content: `${content.slice(0, start)}- [ ] ${line}`, cursor: cursor + 6 };
}

/** One-line preview for cards: checklist markers become ballot boxes. */
export function previewText(content: string) {
  return parseLines(content.trim())
    .map((l) => (l.check === null ? l.text : `${l.check ? '☑' : '☐'} ${l.text}`))
    .join('\n');
}

/**
 * Called on every edit. When the user typed Enter at the end of a checklist item, starts the next item;
 * Enter on an empty item ends the list instead. Returns null when nothing should change.
 */
export function continueList(prev: string, next: string): { content: string; cursor: number } | null {
  if (next.length !== prev.length + 1) return null;
  let at = 0;
  while (at < prev.length && prev[at] === next[at]) at++;
  if (next[at] !== '\n') return null;
  const lineStart = prev.lastIndexOf('\n', at - 1) + 1;
  const m = item.exec(prev.slice(lineStart, at));
  if (!m) return null;
  if (prev.slice(lineStart + m[0].length, at).trim() === '') {
    // Empty item: drop its marker and the new line.
    return { content: prev.slice(0, lineStart) + prev.slice(at), cursor: lineStart };
  }
  const marker = `${m[1]}- [ ] `;
  return { content: next.slice(0, at + 1) + marker + next.slice(at + 1), cursor: at + 1 + marker.length };
}
