import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectSlash, filterFocusItems, applyFocusItem, applySlash } from '../src/focusEdit.mjs';

test('slash detection: at line start, with query, mid-text rejected', () => {
  assert.deepEqual(detectSlash('/', 1), { query: '', start: 0 });
  const t = 'سطر أول\n/h';
  assert.deepEqual(detectSlash(t, t.length), { query: 'h', start: 8 });
  assert.equal(detectSlash('hello /wor', 10), null, 'slash mid-line does not trigger');
  assert.equal(detectSlash('/h rest', 7), null, 'caret past query end does not trigger');
  assert.equal(detectSlash('text', 4), null);
});

test('slash filtering matches Arabic, English and hints', () => {
  assert.ok(filterFocusItems('').length >= 10);
  assert.ok(filterFocusItems('جدول').some(i => i.key === 'table'));
  assert.ok(filterFocusItems('math').some(i => i.key === 'math'));
  assert.ok(filterFocusItems('مهام').some(i => i.key === 'checklist'));
  assert.equal(filterFocusItems('zzzzz').length, 0);
});

test('applySlash replaces /query with snippet', () => {
  const r = applySlash('/h2', 3, { query: 'h2', start: 0 }, 'h2');
  assert.equal(r.text, '## ');
  const t = 'before\n/li';
  const r2 = applySlash(t, t.length, detectSlash(t, t.length), 'checklist');
  assert.equal(r2.text, 'before\n- [ ] ');
});

test('wrap: bold wraps selection, placeholder selected when empty', () => {
  const sel = applyFocusItem('hello world', 0, 5, 'bold');
  assert.equal(sel.text, '**hello** world');
  assert.equal(sel.caret, 2); assert.equal(sel.selEnd, 7);
  const empty = applyFocusItem('x ', 2, 2, 'italic');
  assert.equal(empty.text, 'x *نص مائل*'); // italic uses single *
  assert.equal(empty.text.slice(empty.caret, empty.selEnd), 'نص مائل');
});

test('prefix-lines: bullet applies per line, toggles off single line', () => {
  const one = applyFocusItem('سطر', 0, 0, 'bullet');
  assert.equal(one.text, '- سطر');
  const off = applyFocusItem('- سطر', 2, 2, 'checklist'); // different prefix, adds
  assert.equal(off.text, '- [ ] - سطر');
  const multi = applyFocusItem('a\nb', 0, 3, 'numbered');
  assert.equal(multi.text, '1. a\n2. b');
  const quote = applyFocusItem('اقتباس', 0, 0, 'quote');
  assert.equal(quote.text, '> اقتباس');
});

test('insert blocks: code fence, math, table, divider land at caret', () => {
  const code = applyFocusItem('', 0, 0, 'code');
  assert.ok(code.text.includes('```'));
  const math = applyFocusItem('', 0, 0, 'math');
  assert.ok(math.text.startsWith('\n$$'));
  const table = applyFocusItem('x', 1, 1, 'table');
  assert.ok(table.text.includes('| --- | --- |'));
  const div = applyFocusItem('x', 1, 1, 'divider');
  assert.ok(div.text.includes('---'));
});
