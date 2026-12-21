import { test } from 'node:test';
import assert from 'node:assert/strict';
import { branchDisplayTitle } from '../src/branchTitle.mjs';

test('custom or preset title wins', () => {
  assert.equal(branchDisplayTitle({ title: 'لماذا قد تكون خاطئة؟', messages: [{ content: 'أي شيء' }] }), 'لماذا قد تكون خاطئة؟');
  assert.equal(branchDisplayTitle({ title: 'عنواني الخاص', messages: [] }), 'عنواني الخاص');
});

test('default/empty title generates from first meaningful words of first message', () => {
  const b = { title: 'فرع جديد', messages: [{ content: 'الاستمرارية أهم من الموهبة لأنها تبني ببطء' }] };
  assert.equal(branchDisplayTitle(b), 'الاستمرارية أهم الموهبة لأنها');
});

test('generation strips markdown and short words', () => {
  const b = { title: '', messages: [{ content: '## هل أنا حر؟\nفي **الحقيقة** أم أتوهم ذلك' }] };
  const t = branchDisplayTitle(b);
  assert.ok(!t.includes('#') && !t.includes('*'), `clean title: ${t}`);
  assert.ok(t.startsWith('أنا الحقيقة'), `starts with meaningful words: ${t}`);
});

test('empty branch falls back', () => {
  assert.equal(branchDisplayTitle({ title: 'فرع جديد', messages: [] }), 'تفريعة جديدة');
  assert.equal(branchDisplayTitle({ title: '', messages: [{ content: '   ' }] }), 'تفريعة جديدة');
  assert.equal(branchDisplayTitle({ title: 'New branch', messages: [] }, true), 'New branch');
});

test('english generation', () => {
  const b = { title: 'New branch', messages: [{ content: 'Is freedom a real choice or an illusion we tell ourselves' }] };
  assert.equal(branchDisplayTitle(b, true), 'freedom real choice illusion');
});
