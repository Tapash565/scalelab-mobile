import assert from 'node:assert/strict';
import { test } from 'node:test';

import { continueList, parseLines, previewText, progress, toggleChecklistLine, toggleItem } from './checklist.ts';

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

test('turns the cursor line into an item and back', () => {
  const on = toggleChecklistLine('a\nbuy milk', 5);
  assert.deepEqual(on, { content: 'a\n- [ ] buy milk', cursor: 11 });
  assert.deepEqual(toggleChecklistLine(on.content, on.cursor), { content: 'a\nbuy milk', cursor: 5 });
  assert.deepEqual(toggleChecklistLine('', 0), { content: '- [ ] ', cursor: 6 });
});

test('previews items as ballot boxes', () => {
  assert.equal(previewText(note), 'Groceries\n☐ milk\n☑ eggs\n☐ bread');
});

test('Enter continues a checklist and ends it on an empty item', () => {
  assert.deepEqual(continueList('- [ ] milk', '- [ ] milk\n'), { content: '- [ ] milk\n- [ ] ', cursor: 17 });
  assert.deepEqual(continueList('a\n- [ ] ', 'a\n- [ ] \n'), { content: 'a\n', cursor: 2 });
  assert.equal(continueList('plain', 'plain\n'), null);
  assert.equal(continueList('- [ ] milk', '- [ ] milks'), null);
});
