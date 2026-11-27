// Draws the app icons into assets/: a note sheet with three lines, the same shapes as the Flutter app's
// adaptive icon (108-unit canvas, art inside the 66-unit safe circle). No dependencies: shapes are rounded
// rectangles, sampled 4x4 per pixel for anti-aliasing, written as RGBA PNGs.
// Run: node scripts/make-icons.mjs
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const ink = [0x30, 0x39, 0x46]; // --primary (light)
const paper = [0xf7, 0xf9, 0xfc]; // --on-primary (light)

// [x0, y0, x1, y1, radius] in the 108-unit canvas.
const sheet = [34, 30, 74, 78, 6];
const lines = [
  [39, 42, 69, 46, 2],
  [39, 52, 69, 56, 2],
  [39, 62, 59, 66, 2],
];
const plate = [0, 0, 108, 108, 24]; // Splash only: the icon as a rounded tile.

function inside([x0, y0, x1, y1, r], x, y) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

/** `paint(x, y)` returns [r, g, b, a] or null (transparent) at a point of the 108-unit canvas. */
function draw(file, size, paint) {
  const rgba = Buffer.alloc(size * size * 4);
  const n = 4;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const acc = [0, 0, 0, 0];
      for (let sy = 0; sy < n; sy++) {
        for (let sx = 0; sx < n; sx++) {
          const c = paint(((px + (sx + 0.5) / n) * 108) / size, ((py + (sy + 0.5) / n) * 108) / size);
          if (!c) continue;
          const a = c[3] ?? 255;
          for (let i = 0; i < 3; i++) acc[i] += c[i] * a;
          acc[3] += a;
        }
      }
      const o = (py * size + px) * 4;
      for (let i = 0; i < 3; i++) rgba[o + i] = acc[3] ? Math.round(acc[i] / acc[3]) : 0;
      rgba[o + 3] = Math.round(acc[3] / (n * n));
    }
  }
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(new URL(`../assets/${file}`, import.meta.url), png);
  console.log(`assets/${file}`);
}

const art = (x, y) => (lines.some((l) => inside(l, x, y)) ? ink : inside(sheet, x, y) ? paper : null);

draw('icon.png', 1024, (x, y) => art(x, y) ?? ink); // iOS and legacy Android: full bleed.
draw('android-icon-foreground.png', 1024, art); // Adaptive icon; app.json sets the background color.
// Android 13 themed icon: one color, the system tints it. The lines are cut out of the sheet.
draw('android-icon-monochrome.png', 1024, (x, y) => (lines.some((l) => inside(l, x, y)) ? null : inside(sheet, x, y) ? paper : null));
// Splash: the tile reads on both the light and the dark launch background.
draw('splash-icon.png', 512, (x, y) => (inside(plate, x, y) ? (art(x, y) ?? ink) : null));

// Home-screen shortcuts (long-press the app icon): paper glyphs; app.json sets the ink background.
// Drawn smaller than the app icon: launchers show shortcut art inside a tighter circle.
const plus = [
  [50, 38, 58, 70, 4],
  [38, 50, 70, 58, 4],
];
draw('shortcut-new.png', 432, (x, y) => (plus.some((r) => inside(r, x, y)) ? paper : null));

/** Distance from (x, y) to the segment (ax, ay)-(bx, by). */
function toSegment(x, y, ax, ay, bx, by) {
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  return Math.hypot(x - (ax + t * (bx - ax)), y - (ay + t * (by - ay)));
}
draw('shortcut-search.png', 432, (x, y) => {
  const r = Math.hypot(x - 50, y - 50);
  return (r >= 9 && r <= 14) || toSegment(x, y, 60, 60, 69, 69) <= 3.5 ? paper : null;
});
