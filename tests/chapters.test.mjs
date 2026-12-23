import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderedChapters, chapterByStartMessage, markerFraction, activeChapterIndex, chapterPosition } from '../src/chapters.mjs';

const msgs = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8'].map(id => ({ id }));
const ch = (id, start, title = id) => ({ id, start_message_id: start, title });

test('outline order follows message order, not creation order', () => {
  const list = [ch('c3', 'm7'), ch('c1', 'm1'), ch('c2', 'm4')];
  assert.deepEqual(orderedChapters(list, msgs).map(c => c.id), ['c1', 'c2', 'c3']);
});

test('chapters anchored outside the message list are dropped (no detached markers)', () => {
  const list = [ch('c1', 'm1'), ch('cx', 'gone'), ch('c2', 'm4')];
  assert.deepEqual(orderedChapters(list, msgs).map(c => c.id), ['c1', 'c2']);
  assert.deepEqual(orderedChapters(undefined, msgs), []);
  assert.deepEqual(orderedChapters(list, undefined), []);
});

test('moving messages re-derives the outline order', () => {
  const list = [ch('c1', 'm1'), ch('c2', 'm4')];
  assert.deepEqual(orderedChapters(list, msgs).map(c => c.id), ['c1', 'c2']);
  const moved = [msgs[3], msgs[0], msgs[1], msgs[2], ...msgs.slice(4)]; // m4 now first
  assert.deepEqual(orderedChapters(list, moved).map(c => c.id), ['c2', 'c1']);
});

test('chapterByStartMessage indexes anchors', () => {
  const map = chapterByStartMessage([ch('c1', 'm1'), ch('c2', 'm4')]);
  assert.equal(map.get('m4').id, 'c2');
  assert.equal(map.get('m2'), undefined);
});

test('markerFraction spans the rail proportionally and clamps', () => {
  assert.equal(markerFraction(0, 8), 0);
  assert.equal(markerFraction(7, 8), 1);
  assert.equal(markerFraction(0, 1), 0);
  assert.equal(markerFraction(0, 0), 0);
  assert.ok(Math.abs(markerFraction(3, 8) - 3 / 7) < 1e-9);
  assert.equal(markerFraction(99, 8), 1);
});

test('activeChapterIndex follows the first visible message', () => {
  const ordered = orderedChapters([ch('c1', 'm1'), ch('c2', 'm4'), ch('c3', 'm7')], msgs);
  assert.equal(activeChapterIndex(ordered, msgs, 0), 0);
  assert.equal(activeChapterIndex(ordered, msgs, 3), 1);
  assert.equal(activeChapterIndex(ordered, msgs, 7), 2);
  const lateOnly = orderedChapters([ch('c9', 'm5')], msgs);
  assert.equal(activeChapterIndex(lateOnly, msgs, 2), -1, 'before first chapter there is no active chapter');
});

test('chapterPosition reports 1-based anchor position', () => {
  assert.deepEqual(chapterPosition(ch('c2', 'm4'), msgs), { index: 4, total: 8 });
  assert.deepEqual(chapterPosition(ch('cx', 'gone'), msgs), { index: 0, total: 8 });
});
