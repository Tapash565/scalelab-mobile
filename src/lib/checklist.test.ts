import assert from 'node:assert/strict';
import { test } from 'node:test';

import { blocks, parseLines, previewText, progress, replaceLines, splitItem, toggleItem, toggleLine } from './checklist.ts';

const note = 'Groceries\n- [ ] milk\n- [x] eggs\n  - [ ] bread';

test('parses items and counts progress', () => {
  assert.deepEqual(parseLines(note).map((l) => l.check), [null, false, true, false]);
  assert.deepEqual(progress(note), { done: 1, total: 3 });
  assert.deepEqual(progress('no items'), { done: 0, total: 0 });
});

test('toggles one item and keeps indentation', () => {
  assert.equal(toggleItem(note, 1), 'Groceries\n- [x] milk\n- [x] eggs\n  - [ ] bread');
  assert.equal(toggleItem(note, 3), 'Groceries\n- [ ] milk\n- [x] eggs\n  - [x] bread');
  assert.equal(toggleItem(note, 0), note, 'plain lines are left alone');
});

test('turns a line into an item and back, keeping indentation', () => {
  assert.equal(toggleLine('a\nbuy milk', 1), 'a\n- [ ] buy milk');
  assert.equal(toggleLine('a\n  - [x] buy milk', 1), 'a\n  buy milk');
  assert.equal(toggleLine('', 0), '- [ ] ');
});

test('a line starting "- " is a bullet, not an item', () => {
  const lines = parseLines('- milk\n- [ ] eggs\n  - bread\n-no space');
  assert.deepEqual(lines.map((l) => [l.bullet, l.check, l.text]), [
    [true, null, 'milk'],
    [false, false, 'eggs'],
    [true, null, 'bread'],
    [false, null, '-no space'],
  ]);
  assert.deepEqual(progress('- milk'), { done: 0, total: 0 });
});

test('Enter continues a bullet list and ends it on an empty bullet', () => {
  assert.equal(splitItem('- milkshake', 0, 4), '- milk\n- shake');
  assert.equal(splitItem('  - milk', 0, 4), '  - milk\n  - ');
  assert.equal(splitItem('a\n- ', 1, 0), 'a\n');
});

test('the checklist button turns a bullet into an item', () => {
  assert.equal(toggleLine('  - milk', 0), '  - [ ] milk');
});

test('previews items as ballot boxes', () => {
  assert.equal(previewText('- milk\n- [x] eggs'), '• milk\n☑ eggs');
  assert.equal(previewText(note), 'Groceries\n☐ milk\n☑ eggs\n☐ bread');
  assert.equal(previewText('\n- [ ] '), '☐', 'an empty item is still a box');
});

test('groups runs of plain lines and single items into editor blocks', () => {
  assert.deepEqual(blocks('a\nb\n- [ ] milk\n  - [x] eggs\n- tea\nc'), [
    { kind: 'text', start: 0, text: 'a\nb' },
    { kind: 'item', start: 2, text: 'milk', check: false, marker: '- [ ] ' },
    { kind: 'item', start: 3, text: 'eggs', check: true, marker: '  - [x] ' },
    { kind: 'bullet', start: 4, text: 'tea', marker: '- ' },
    { kind: 'text', start: 5, text: 'c' },
  ]);
  assert.deepEqual(blocks(''), [{ kind: 'text', start: 0, text: '' }]);
});

test('replaces or removes a run of lines', () => {
  assert.equal(replaceLines('a\nb\nc', 1, 1, 'x\ny'), 'a\nx\ny\nc');
  assert.equal(replaceLines('a\nb\nc', 1, 1), 'a\nc');
});

test('Enter splits an item at the cursor and ends the list on an empty one', () => {
  assert.equal(splitItem('- [x] milkshake', 0, 4), '- [x] milk\n- [ ] shake');
  assert.equal(splitItem('- [ ] milk', 0, 4), '- [ ] milk\n- [ ] ');
  assert.equal(splitItem('a\n  - [ ] ', 1, 0), 'a\n');
  assert.equal(splitItem('plain', 0, 2), 'plain');
});
