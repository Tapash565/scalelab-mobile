// Checklists and bullets are plain text, shared with the web: a line starting `- [ ] ` is an open item, `- [x] ` a done one,
// and any other line starting `- ` is a bullet. No React Native imports, so `node --test` can run it.

const item = /^(\s*)- \[( |x|X)\] /;
const bullet = /^(\s*)- /;

/** `marker` is the raw `- [ ] ` or `- ` prefix with its indentation, empty on plain lines. */
export type Line = { text: string; check: null | boolean; bullet: boolean; marker: string };

/** Each line of `content`, with `check` set on checklist items (true when done) and `bullet` on bullets. */
export function parseLines(content: string): Line[] {
  return content.split('\n').map((line) => {
    const m = item.exec(line);
    if (m) return { text: line.slice(m[0].length), check: m[2] !== ' ', bullet: false, marker: m[0] };
    const b = bullet.exec(line);
    if (b) return { text: line.slice(b[0].length), check: null, bullet: true, marker: b[0] };
    return { text: line, check: null, bullet: false, marker: '' };
  });
}

export const kindOf = (l: Line) => (l.check !== null ? 'item' : l.bullet ? 'bullet' : 'text');

/** What the editor draws: each checklist item and bullet on its own row, runs of plain lines in one field. `start` is the first line. */
export type Block =
  | { kind: 'text'; start: number; text: string }
  | { kind: 'item'; start: number; text: string; check: boolean; marker: string }
  | { kind: 'bullet'; start: number; text: string; marker: string };

export function blocks(content: string): Block[] {
  const out: Block[] = [];
  parseLines(content).forEach((l, i) => {
    const last = out[out.length - 1];
    if (l.check !== null) out.push({ kind: 'item', start: i, text: l.text, check: l.check, marker: l.marker });
    else if (l.bullet) out.push({ kind: 'bullet', start: i, text: l.text, marker: l.marker });
    else if (last?.kind === 'text') last.text += `\n${l.text}`;
    else out.push({ kind: 'text', start: i, text: l.text });
  });
  return out;
}

/** Swaps `count` lines from `start` for `text` (which may hold several lines), or removes them when `text` is missing. */
export function replaceLines(content: string, start: number, count: number, text?: string) {
  const lines = content.split('\n');
  lines.splice(start, count, ...(text === undefined ? [] : text.split('\n')));
  return lines.join('\n');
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

/** Turns line `index` into a checklist item (a bullet keeps its text), or an item back into plain text. Indentation stays. */
export function toggleLine(content: string, index: number) {
  const lines = content.split('\n');
  const line = lines[index] ?? '';
  const m = item.exec(line);
  const b = bullet.exec(line);
  lines[index] = m ? m[1] + line.slice(m[0].length) : b ? `${b[1]}- [ ] ${line.slice(b[0].length)}` : `- [ ] ${line}`;
  return lines.join('\n');
}

/**
 * Enter in the item or bullet on line `index`, `col` characters into its text: the rest moves to a new line of the same
 * kind below (a new item starts unticked). Enter on an empty one ends the list instead.
 */
export function splitItem(content: string, index: number, col: number) {
  const lines = content.split('\n');
  const [l] = parseLines(lines[index] ?? '');
  if (!l.marker) return content;
  if (!l.text.trim()) lines[index] = '';
  else {
    const indent = l.marker.slice(0, l.marker.indexOf('-'));
    lines.splice(index, 1, l.marker + l.text.slice(0, col), `${indent}${l.bullet ? '- ' : '- [ ] '}${l.text.slice(col)}`);
  }
  return lines.join('\n');
}

/** One-line preview for cards: checklist markers become ballot boxes and bullets dots. */
export function previewText(content: string) {
  // Trim after parsing: trimming first strips the space an empty last item needs to parse as an item.
  return parseLines(content)
    .map((l) => (l.check !== null ? `${l.check ? '☑' : '☐'} ${l.text}` : l.bullet ? `• ${l.text}` : l.text))
    .join('\n')
    .trim();
}
