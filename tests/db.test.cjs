'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { InnerTalkDB } = require('../electron/db.cjs');

async function freshDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const db = new InnerTalkDB(path.join(dir, 'test.sqlite'));
  await db.init();
  return db;
}
const boot = db => db.getBootstrap();
const conv = (db, id) => boot(db).conversations.find(c => c.id === id);
const mainOf = c => c.branches.find(b => b.kind === 'main');

test('conversation is created with an empty main line', async () => {
  const db = await freshDb();
  const id = db.createConversation({ title: 'أول محادثة' });
  const c = conv(db, id);
  assert.equal(mainOf(c).messages.length, 0);
  assert.equal(c.branches.length, 1);
});

test('CRITICAL: branch messages never appear in or modify the main line', async () => {
  const db = await freshDb();
  const id = db.createConversation({ title: 'Main line test' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'الفكرة الرئيسية' });
  const before = JSON.stringify(mainOf(conv(db, id)).messages);

  const branchId = db.createBranch({ conversationId: id, parentBranchId: main.id, originMessageId: m1, title: 'لماذا قد تكون خاطئة؟', preset: 'why-wrong' });
  db.addMessage({ branchId, sender: 'myself', content: 'فرع فقط — يجب ألا يظهر في الرئيسي' });
  db.addMessage({ branchId, sender: 'me', content: 'داخل الفرع أيضًا' });

  const after = conv(db, id);
  assert.equal(JSON.stringify(mainOf(after).messages), before, 'main line must be byte-identical');
  assert.equal(mainOf(after).messages.length, 1);
  const br = after.branches.find(b => b.id === branchId);
  assert.equal(br.messages.length, 2);
  assert.equal(br.origin_message_id, m1);
  assert.equal(br.parent_branch_id, main.id);
});

test('unlimited nested branches keep independent ordering and content', async () => {
  const db = await freshDb();
  const id = db.createConversation({ title: 'Nested' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'سؤال أول' });
  const b1 = db.createBranch({ conversationId: id, parentBranchId: main.id, originMessageId: m1, title: 'فرع ١' });
  const bm1 = db.addMessage({ branchId: b1, sender: 'myself', content: 'داخل ١' });
  const b2 = db.createBranch({ conversationId: id, parentBranchId: b1, originMessageId: bm1, title: 'فرع ٢' });
  const b3 = db.createBranch({ conversationId: id, parentBranchId: b2, originMessageId: null, title: 'فرع ٣' });
  db.addMessage({ branchId: b3, sender: 'me', content: 'عميق جدًا' });
  db.addMessage({ branchId: b2, sender: 'me', content: 'في الثاني' });

  const c = conv(db, id);
  assert.equal(c.branches.find(b => b.id === b3).messages[0].content, 'عميق جدًا');
  assert.equal(c.branches.find(b => b.id === b2).messages.length, 1);
  assert.equal(mainOf(c).messages.length, 1);
});

test('main line cannot be deleted; deleting a branch cascades only that subtree', async () => {
  const db = await freshDb();
  const id = db.createConversation({ title: 'Delete test' });
  const main = mainOf(conv(db, id));
  assert.throws(() => db.deleteBranch({ id: main.id }), /الخط الرئيسي/);
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'ثابت' });
  const b1 = db.createBranch({ conversationId: id, originMessageId: m1, title: 'يُحذف' });
  db.addMessage({ branchId: b1, sender: 'me', content: 'داخل الفرع المحذوف' });
  db.deleteBranch({ id: b1 });
  const c = conv(db, id);
  assert.equal(c.branches.length, 1);
  assert.equal(mainOf(c).messages.length, 1);
});

test('deleting the origin message keeps the branch (origin reference nulled)', async () => {
  const db = await freshDb();
  const id = db.createConversation({ title: 'Origin' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'الأصل' });
  const b1 = db.createBranch({ conversationId: id, originMessageId: m1, title: 'فرع' });
  db.addMessage({ branchId: b1, sender: 'me', content: 'يبقى' });
  db.deleteMessage({ id: m1 });
  const c = conv(db, id);
  const br = c.branches.find(b => b.id === b1);
  assert.ok(br, 'branch survives');
  assert.equal(br.origin_message_id, null);
  assert.equal(br.messages[0].content, 'يبقى');
});

test('journal: one entry per date, no duplicates', async () => {
  const db = await freshDb();
  const a = db.getOrCreateJournal({ date: '2026-12-21' });
  const b = db.getOrCreateJournal({ date: '2026-12-21' });
  assert.equal(a, b);
  assert.equal(boot(db).journalEntries.filter(j => j.date === '2026-12-21').length, 1);
  const c = db.getOrCreateJournal({ date: '2026-12-22' });
  assert.notEqual(c, a);
  assert.equal(conv(db, a).is_journal, 1);
});

test('multiple annotations per message; defaults seeded with chess icons', async () => {
  const db = await freshDb();
  const b = boot(db);
  assert.ok(b.annotations.length >= 16, '16 default labels seeded');
  const defaults = b.annotations.filter(a => a.is_default || a.isDefault);
  assert.ok(defaults.every(a => a.icon), 'every default label has an icon (no dot-only fallbacks)');
  for (const key of ['brilliant', 'great', 'best', 'book', 'missed', 'blunder', 'inaccuracy', 'mistake']) {
    assert.ok(b.annotations.some(a => a.id === `ann-${key}`), `default ${key} seeded`);
  }
  const withIcon = b.annotations.filter(a => a.icon);
  assert.ok(withIcon.length >= 16, 'chess icons attached to all defaults');
  const id = db.createConversation({ title: 'Ann' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'رسالة مهمة وغامضة' });
  const imp = b.annotations.find(a => a.name === 'Important');
  const unc = b.annotations.find(a => a.name === 'Unclear');
  assert.equal(db.toggleMessageAnnotation({ messageId: m1, annotationId: imp.id }), true);
  assert.equal(db.toggleMessageAnnotation({ messageId: m1, annotationId: unc.id }), true);
  let msg = conv(db, id).branches[0].messages[0];
  assert.deepEqual(new Set(msg.annotationIds), new Set([imp.id, unc.id]));
  db.toggleMessageAnnotation({ messageId: m1, annotationId: imp.id });
  msg = conv(db, id).branches[0].messages[0];
  assert.deepEqual(msg.annotationIds, [unc.id]);
});

test('custom annotation CRUD', async () => {
  const db = await freshDb();
  const id = db.createAnnotation({ name: 'تأمّلي', color: '#123456' });
  db.updateAnnotation({ id, name: 'تأمّل عميق', color: '#654321' });
  const a = boot(db).annotations.find(x => x.id === id);
  assert.equal(a.name, 'تأمّل عميق');
  assert.equal(a.color, '#654321');
  db.deleteAnnotation({ id });
  assert.ok(!boot(db).annotations.some(x => x.id === id));
});

test('persistence survives reopen; export/import round-trips', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const file = path.join(dir, 't.sqlite');
  const db = new InnerTalkDB(file);
  await db.init();
  const id = db.createConversation({ title: 'ثابت' });
  const main = mainOf(conv(db, id));
  db.addMessage({ branchId: main.id, sender: 'me', content: 'بيانات لا تضيع' });
  const exported = db.exportAll();

  const db2 = new InnerTalkDB(file);
  await db2.init();
  assert.equal(conv(db2, id).branches[0].messages[0].content, 'بيانات لا تضيع');

  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const db3 = new InnerTalkDB(path.join(dir2, 't.sqlite'));
  await db3.init();
  db3.importAll(exported);
  assert.equal(conv(db3, id).title, 'ثابت');
});

test('search finds messages, branches, journals and respects annotation filter', async () => {
  const db = await freshDb();
  const id = db.createConversation({ title: 'بحث' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'الحرية قرار يومي' });
  db.addMessage({ branchId: main.id, sender: 'myself', content: 'شيء آخر تمامًا' });
  const b1 = db.createBranch({ conversationId: id, originMessageId: m1, title: 'هل الحرية حقيقية؟' });
  const j = db.getOrCreateJournal({ date: '2026-12-20' });

  let hits = db.search({ q: 'الحرية' });
  assert.ok(hits.some(h => h.type === 'message'), 'message hit');
  assert.ok(hits.some(h => h.type === 'branch'), 'branch hit');

  const ann = boot(db).annotations.find(a => a.name === 'Important');
  db.toggleMessageAnnotation({ messageId: m1, annotationId: ann.id });
  hits = db.search({ q: '', annotationId: ann.id });
  assert.equal(hits.filter(h => h.type === 'message').length, 1);

  hits = db.search({ q: '2026-12-20' });
  assert.ok(hits.some(h => h.type === 'journal' && h.conversationId === j));
});

test('analysis is stored independently and never touches messages', async () => {
  const db = await freshDb();
  const id = db.createConversation({ title: 'Analysis' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'أظن أن…' });
  const before = JSON.stringify(conv(db, id).branches[0].messages);
  db.createAnalysis({ scopeType: 'message', scopeId: m1, content: 'تحليل مكتوب', provider: 'manual' });
  assert.equal(JSON.stringify(conv(db, id).branches[0].messages), before);
  assert.equal(boot(db).analysis.length, 1);
  const ctx = db.getAnalysisContext('message', m1);
  assert.equal(ctx.messages[0].content, 'أظن أن…');
});

test('clearAll wipes user data but reseeds defaults', async () => {
  const db = await freshDb();
  db.createConversation({ title: 'سيمسح' });
  db.clearAll();
  const b = boot(db);
  assert.equal(b.conversations.length, 0);
  assert.ok(b.annotations.length >= 16);
  assert.ok(b.topics.length >= 1);
});
