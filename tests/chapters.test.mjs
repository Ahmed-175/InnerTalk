import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterSections } from '../src/chapters.mjs';

const msgs = (...ids) => ids.map(id => ({ id }));

test('no chapters: single leading section', () => {
  const s = chapterSections(msgs('a', 'b'), []);
  assert.equal(s.length, 1);
  assert.equal(s[0].chapter, null);
  assert.equal(s[0].count, 2);
});

test('chapter at first message: no empty leading section', () => {
  const s = chapterSections(msgs('a', 'b', 'c'), [{ id: 'ch1', start_message_id: 'a', title: 'بداية' }]);
  assert.equal(s.length, 1);
  assert.equal(s[0].chapter.title, 'بداية');
  assert.equal(s[0].count, 3);
});

test('leading unmarked section + two chapters with counts', () => {
  const s = chapterSections(msgs('a', 'b', 'c', 'd', 'e'), [
    { id: 'ch1', start_message_id: 'b', title: 'أول' },
    { id: 'ch2', start_message_id: 'd', title: 'ثانٍ' },
  ]);
  assert.equal(s.length, 3);
  assert.deepEqual(s.map(x => x.count), [1, 2, 2]);
  assert.equal(s[0].chapter, null);
  assert.deepEqual(s[1].messages.map(m => m.id), ['b', 'c']);
  assert.deepEqual(s[2].messages.map(m => m.id), ['d', 'e']);
});

test('chapter for a message not in this branch is ignored', () => {
  const s = chapterSections(msgs('a'), [{ id: 'x', start_message_id: 'zzz', title: 'غريب' }]);
  assert.equal(s.length, 1);
  assert.equal(s[0].chapter, null);
});

test('empty line yields no sections', () => {
  assert.deepEqual(chapterSections([], [{ id: 'x', start_message_id: 'a', title: 't' }]), []);
});
