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
  const saved = boot(db).analysis[0];
  assert.equal(saved.scope_id, m1);
  assert.equal(saved.provider, 'manual');
});

test('no AI integration remains in source code', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.join(__dirname, '..');
  const banned = ['requestAnalysis', 'ai_endpoint', 'ai_model', 'ai_api_key', 'ANALYSIS_PROMPTS', 'chat/completions', 'openai'];
  for (const rel of ['electron/main.cjs', 'electron/preload.cjs', 'src/api.ts', 'src/App.tsx', 'src/Conversation.tsx']) {
    const srcText = fs.readFileSync(path.join(root, rel), 'utf8').toLowerCase();
    for (const b of banned) assert.ok(!srcText.includes(b), `${rel} must not contain ${b}`);
  }
  // db.cjs may name the legacy ai_* settings keys only inside the purge DELETE.
  const dbSrc = fs.readFileSync(path.join(root, 'electron/db.cjs'), 'utf8');
  assert.ok(!/requestAnalysis|ANALYSIS_PROMPTS|chat\/completions|fetch\(/i.test(dbSrc), 'db.cjs has no AI calls');
  assert.ok(dbSrc.includes("DELETE FROM settings WHERE key IN ('ai_endpoint','ai_model','ai_api_key')"), 'db.cjs purges legacy AI settings');
  const { METHODS } = require('../electron/db.cjs');
  assert.ok(!METHODS.some(m => /analysis/i.test(m) && /request|generate|ai/i.test(m)), 'no AI analysis method exposed');
});

test('legacy AI settings are purged on init', async () => {
  const db = await freshDb();
  db.setSetting({ key: 'ai_endpoint', value: 'http://localhost:11434/v1' });
  assert.equal(boot(db).settings.ai_endpoint, 'http://localhost:11434/v1');
  db.seedDefaults();
  assert.equal(boot(db).settings.ai_endpoint, undefined);
});

test('new conversation: without topic persists after reopen and is not a journal entry', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const file = path.join(dir, 't.sqlite');
  const db = new InnerTalkDB(file);
  await db.init();
  const id = db.createConversation({ title: 'محادثة مستقلة', topicId: null });
  const j = db.getOrCreateJournal({ date: '2026-12-21' });
  assert.notEqual(id, j);

  const db2 = new InnerTalkDB(file);
  await db2.init();
  const c = conv(db2, id);
  assert.ok(c, 'conversation still exists after reopen');
  assert.equal(c.title, 'محادثة مستقلة');
  assert.equal(c.topic_id, null);
  assert.ok(!c.is_journal, 'regular conversation is separate from the journal');
  assert.equal(mainOf(c).kind, 'main');
});

test('new conversation: with topic keeps its topic after reopen', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const file = path.join(dir, 't.sqlite');
  const db = new InnerTalkDB(file);
  await db.init();
  const topicId = boot(db).topics[0].id;
  const id = db.createConversation({ title: 'موضوعية', topicId });
  const db2 = new InnerTalkDB(file);
  await db2.init();
  assert.equal(conv(db2, id).topic_id, topicId);
});

test('annotation add/remove persists after reopen', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const file = path.join(dir, 't.sqlite');
  const db = new InnerTalkDB(file);
  await db.init();
  const b = boot(db);
  const id = db.createConversation({ title: 'ثبات التصنيفات' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'رسالة مُصنّفة' });
  const a1 = b.annotations.find(a => a.name === 'Brilliant');
  const a2 = b.annotations.find(a => a.name === 'Question');
  db.toggleMessageAnnotation({ messageId: m1, annotationId: a1.id });
  db.toggleMessageAnnotation({ messageId: m1, annotationId: a2.id });

  const db2 = new InnerTalkDB(file);
  await db2.init();
  let msg = conv(db2, id).branches[0].messages[0];
  assert.deepEqual(new Set(msg.annotationIds), new Set([a1.id, a2.id]), 'both labels survive restart');

  db2.toggleMessageAnnotation({ messageId: m1, annotationId: a1.id }); // remove one
  const db3 = new InnerTalkDB(file);
  await db3.init();
  msg = conv(db3, id).branches[0].messages[0];
  assert.deepEqual(msg.annotationIds, [a2.id], 'removal survives restart');
});

test('sidebar_collapsed preference persists after reopen', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const file = path.join(dir, 't.sqlite');
  const db = new InnerTalkDB(file);
  await db.init();
  db.setSetting({ key: 'sidebar_collapsed', value: '1' });
  const db2 = new InnerTalkDB(file);
  await db2.init();
  assert.equal(boot(db2).settings.sidebar_collapsed, '1');
  db2.setSetting({ key: 'sidebar_collapsed', value: '0' });
  const db3 = new InnerTalkDB(file);
  await db3.init();
  assert.equal(boot(db3).settings.sidebar_collapsed, '0');
});

test('attachments: image-only message, persistence, cascade delete', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const file = path.join(dir, 't.sqlite');
  const db = new InnerTalkDB(file);
  await db.init();
  const id = db.createConversation({ title: 'مرفقات' });
  const main = mainOf(conv(db, id));
  const att = { kind: 'image', filename: 'photo.png', stored_name: 'abc-123.png', mime: 'image/png', size_bytes: 2048 };
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: '', attachments: [att] });
  assert.throws(() => db.addMessage({ branchId: main.id, sender: 'me', content: '  ' }), /فارغة/);

  const db2 = new InnerTalkDB(file);
  await db2.init();
  let msg = conv(db2, id).branches[0].messages.find(m => m.id === m1);
  assert.equal(msg.attachments.length, 1);
  assert.equal(msg.attachments[0].stored_name, 'abc-123.png');
  assert.equal(msg.attachments[0].kind, 'image');
  assert.equal(db2.getBootstrap().attachments.length, 1);

  // stored_name path traversal is stripped to a basename
  const m2 = db2.addMessage({ branchId: main.id, sender: 'me', content: 'x', attachments: [{ kind: 'pdf', filename: '../../etc/passwd', stored_name: '../../evil.pdf', mime: 'application/pdf', size_bytes: 10 }] });
  msg = conv(db2, id).branches[0].messages.find(m => m.id === m2);
  assert.equal(msg.attachments[0].stored_name, 'evil.pdf');

  db2.deleteMessage({ id: m1 });
  assert.equal(boot(db2).attachments.some(a => a.message_id === m1), false, 'attachment rows cascade with message');
});

test('attachments survive export/import round-trip (metadata)', async () => {
  const db = await freshDb();
  const id = db.createConversation({ title: 'تصدير مرفقات' });
  const main = mainOf(conv(db, id));
  db.addMessage({ branchId: main.id, sender: 'me', content: 'مع مرفق', attachments: [{ kind: 'pdf', filename: 'doc.pdf', stored_name: 'x1.pdf', mime: 'application/pdf', size_bytes: 99 }] });
  const exported = db.exportAll();
  assert.equal(exported.attachments.length, 1);
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const db2 = new InnerTalkDB(path.join(dir2, 't.sqlite'));
  await db2.init();
  db2.importAll(exported);
  assert.equal(conv(db2, id).branches[0].messages[0].attachments[0].filename, 'doc.pdf');
});

test('replies: link persists, same-branch only, deletion nulls the reference', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const file = path.join(dir, 't.sqlite');
  const db = new InnerTalkDB(file);
  await db.init();
  const id = db.createConversation({ title: 'ردود' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'السؤال الأصلي' });
  const m2 = db.addMessage({ branchId: main.id, sender: 'myself', content: 'ردّي عليه', replyToId: m1 });
  assert.equal(conv(db, id).branches[0].messages.find(m => m.id === m2).reply_to_id, m1);

  // Replying is NOT branching: the reply stays in the same line, no new branch.
  assert.equal(conv(db, id).branches.length, 1);

  // Cross-branch replies are rejected.
  const br = db.createBranch({ conversationId: id, originMessageId: m1, title: 'فرع' });
  assert.throws(() => db.addMessage({ branchId: br, sender: 'me', content: 'خارج الخط', replyToId: m2 }), /نفس الخط/);
  const bm = db.addMessage({ branchId: br, sender: 'me', content: 'داخل الفرع', replyToId: null });
  assert.equal(conv(db, id).branches.find(b => b.id === br).messages.find(m => m.id === bm).reply_to_id, null);

  const db2 = new InnerTalkDB(file);
  await db2.init();
  assert.equal(conv(db2, id).branches[0].messages.find(m => m.id === m2).reply_to_id, m1, 'reply link survives reopen');

  db2.deleteMessage({ id: m1 });
  assert.equal(conv(db2, id).branches[0].messages.find(m => m.id === m2).reply_to_id, null, 'deleting original nulls the reference');
});

test('migration: old database without reply_to_id gains the column', async () => {
  const initSqlJs = require('sql.js');
  const SQL = await initSqlJs({ locateFile: () => path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm') });
  const raw = new SQL.Database();
  raw.exec(`CREATE TABLE messages (
    id TEXT PRIMARY KEY, branch_id TEXT,
    sender TEXT NOT NULL, content TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL);`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const file = path.join(dir, 'old.sqlite');
  fs.writeFileSync(file, Buffer.from(raw.export()));

  const db = new InnerTalkDB(file);
  await db.init();
  const cols = db.q("PRAGMA table_info(messages)").map(c => c.name);
  assert.ok(cols.includes('reply_to_id'), 'reply_to_id column added by migration');
  const id = db.createConversation({ title: 'بعد الترقية' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'أول' });
  const m2 = db.addMessage({ branchId: main.id, sender: 'myself', content: 'ثانٍ', replyToId: m1 });
  assert.equal(conv(db, id).branches[0].messages.find(m => m.id === m2).reply_to_id, m1);
});

test('every default annotation has an Arabic definition; custom descriptions persist', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const file = path.join(dir, 't.sqlite');
  const db = new InnerTalkDB(file);
  await db.init();
  const defaults = boot(db).annotations.filter(a => a.is_default || a.isDefault);
  assert.equal(defaults.length, 16);
  for (const a of defaults) {
    assert.ok(a.description && a.description.trim().length >= 10, `${a.id} has a definition`);
    assert.ok(a.icon, `${a.id} keeps its icon`);
  }
  const customId = db.createAnnotation({ name: 'تأملي الخاص', color: '#123456', description: 'وصف يكتبه المستخدم بنفسه' });
  assert.equal(boot(db).annotations.find(a => a.id === customId).description, 'وصف يكتبه المستخدم بنفسه');
  db.updateAnnotation({ id: customId, description: 'وصف معدّل' });
  const db2 = new InnerTalkDB(file);
  await db2.init();
  assert.equal(boot(db2).annotations.find(a => a.id === customId).description, 'وصف معدّل', 'description survives reopen');
});

test('migration: annotations table without description column gains it and backfills definitions', async () => {
  const initSqlJs = require('sql.js');
  const SQL = await initSqlJs({ locateFile: () => path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm') });
  const raw = new SQL.Database();
  raw.exec(`CREATE TABLE annotations (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, name_ar TEXT, color TEXT NOT NULL DEFAULT '#6b7250',
    icon TEXT, is_default INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
    INSERT INTO annotations(id,name,name_ar,color,icon,is_default,created_at) VALUES('ann-brilliant','Brilliant','رائع','#2a9d8f','chess/brilliant.webp',1,'2026-01-01');`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const file = path.join(dir, 'old.sqlite');
  fs.writeFileSync(file, Buffer.from(raw.export()));
  const db = new InnerTalkDB(file);
  await db.init();
  const cols = db.q("PRAGMA table_info(annotations)").map(c => c.name);
  assert.ok(cols.includes('description'));
  const a = boot(db).annotations.find(x => x.id === 'ann-brilliant');
  assert.ok(a.description && a.description.length >= 10, 'definition backfilled on old DB');
});

test('sparks: toggle persists across reopen, independent of content edits', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const file = path.join(dir, 't.sqlite');
  const db = new InnerTalkDB(file);
  await db.init();
  const id = db.createConversation({ title: 'شرارات' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'فكرة تستحق العودة' });
  const m2 = db.addMessage({ branchId: main.id, sender: 'myself', content: 'عادية' });
  assert.equal(db.toggleSpark({ messageId: m1 }), true);
  assert.equal(db.toggleSpark({ messageId: m2 }), true);
  assert.equal(db.toggleSpark({ messageId: m2 }), false);

  const db2 = new InnerTalkDB(file);
  await db2.init();
  let msgs = conv(db2, id).branches[0].messages;
  assert.equal(msgs.find(m => m.id === m1).isSpark, true, 'spark survives restart');
  assert.equal(msgs.find(m => m.id === m2).isSpark, false);
  // Editing the message text keeps its ID, position, and Spark.
  db2.updateMessage({ id: m1, content: 'فكرة معدّلة تستحق العودة أكثر' });
  msgs = conv(db2, id).branches[0].messages;
  assert.equal(msgs[0].id, m1);
  assert.equal(msgs[0].isSpark, true);
  assert.throws(() => db2.toggleSpark({ messageId: 'missing' }), /غير موجودة/);
});

test('comments: CRUD, survive message edits, cascade with their message only', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const file = path.join(dir, 't.sqlite');
  const db = new InnerTalkDB(file);
  await db.init();
  const id = db.createConversation({ title: 'تعليقات' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'رسالة في المنتصف' });
  const m2 = db.addMessage({ branchId: main.id, sender: 'myself', content: 'تالية' });
  const c1 = db.createComment({ messageId: m1, content: 'لاحظت تناقضًا هنا' });
  const c2 = db.createComment({ messageId: m1, content: 'أرجع لهذا لاحقًا' });
  assert.throws(() => db.createComment({ messageId: m1, content: '   ' }), /فارغ/);
  assert.throws(() => db.createComment({ messageId: 'missing', content: 'x' }), /غير موجودة/);

  const db2 = new InnerTalkDB(file);
  await db2.init();
  let msg = conv(db2, id).branches[0].messages.find(m => m.id === m1);
  assert.deepEqual(msg.comments.map(c => c.id), [c1, c2], 'comments survive restart, in order');
  assert.equal(boot(db2).comments.length, 2);

  // Editing the message itself must not touch its comments.
  db2.updateMessage({ id: m1, content: 'رسالة معدّلة في المنتصف' });
  msg = conv(db2, id).branches[0].messages.find(m => m.id === m1);
  assert.equal(msg.comments.length, 2);
  assert.equal(msg.comments[0].content, 'لاحظت تناقضًا هنا');

  db2.updateComment({ id: c1, content: 'تناقض واضح هنا' });
  db2.deleteComment({ id: c2 });
  msg = conv(db2, id).branches[0].messages.find(m => m.id === m2);
  assert.equal(msg.comments.length, 0, 'other message unaffected');
  msg = conv(db2, id).branches[0].messages.find(m => m.id === m1);
  assert.deepEqual(msg.comments.map(c => c.content), ['تناقض واضح هنا']);

  db2.deleteMessage({ id: m1 });
  assert.equal(boot(db2).comments.length, 0, 'comments cascade with their message');
});

test('chapters: create/rename/delete, per-branch independence, boundaries by message order', async () => {
  const db = await freshDb();
  const id = db.createConversation({ title: 'فصول' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: '١' });
  const m2 = db.addMessage({ branchId: main.id, sender: 'myself', content: '٢' });
  const m3 = db.addMessage({ branchId: main.id, sender: 'me', content: '٣' });
  const m4 = db.addMessage({ branchId: main.id, sender: 'myself', content: '٤' });

  const ch2 = db.createChapter({ branchId: main.id, startMessageId: m3, title: 'Understanding the Problem' });
  const ch1 = db.createChapter({ branchId: main.id, startMessageId: m1, title: 'Introduction' });
  // Outline order is message order (Introduction 1..2, Understanding 3..4).
  assert.deepEqual(mainOf(conv(db, id)).chapters.map(c => c.id), [ch1, ch2]);
  assert.throws(() => db.createChapter({ branchId: main.id, startMessageId: m1, title: 'مكرر' }), /بداية فصل بالفعل/);
  assert.throws(() => db.createChapter({ branchId: main.id, startMessageId: m2, title: '  ' }), /عنوانًا/);

  db.renameChapter({ id: ch2, title: 'الفهم العميق' });
  assert.equal(mainOf(conv(db, id)).chapters.find(c => c.id === ch2).title, 'الفهم العميق');

  // A branch keeps its own independent outline.
  const br = db.createBranch({ conversationId: id, originMessageId: m1, title: 'فرع مستقل' });
  const bm = db.addMessage({ branchId: br, sender: 'me', content: 'داخل الفرع' });
  const bch = db.createChapter({ branchId: br, startMessageId: bm, title: 'فصل الفرع' });
  const after = conv(db, id);
  assert.deepEqual(after.branches.find(b => b.id === br).chapters.map(c => c.id), [bch]);
  assert.deepEqual(mainOf(after).chapters.map(c => c.id), [ch1, ch2], 'main outline untouched by branch chapter');
  // A chapter cannot anchor to a message of another branch.
  assert.throws(() => db.createChapter({ branchId: main.id, startMessageId: bm, title: 'عابر' }), /نفس الخط/);

  // Moving the anchor message reorders the outline (no detached markers).
  db.moveMessage({ id: m3, direction: 'up' });
  db.moveMessage({ id: m3, direction: 'up' });
  assert.deepEqual(mainOf(conv(db, id)).chapters.map(c => c.id), [ch2, ch1]);

  // Deleting only the marker leaves the messages intact.
  db.deleteChapter({ id: ch1 });
  assert.equal(mainOf(conv(db, id)).messages.length, 4);
  assert.deepEqual(mainOf(conv(db, id)).chapters.map(c => c.id), [ch2]);

  // Deleting the anchor message removes its marker — never a dangling outline entry.
  db.deleteMessage({ id: m3 });
  assert.deepEqual(mainOf(conv(db, id)).chapters, []);
});

test('chapters/comments/sparks survive export-import; old v1 backups import with defaults', async () => {
  const db = await freshDb();
  const id = db.createConversation({ title: 'تصدير جديد' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'أولى' });
  const m2 = db.addMessage({ branchId: main.id, sender: 'myself', content: 'ثانية' });
  db.toggleSpark({ messageId: m2 });
  db.createComment({ messageId: m1, content: 'تعليق مهم' });
  db.createChapter({ branchId: main.id, startMessageId: m2, title: 'الثانية' });
  const exported = db.exportAll();
  assert.equal(exported.comments.length, 1);
  assert.equal(exported.chapters.length, 1);

  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const db2 = new InnerTalkDB(path.join(dir2, 't.sqlite'));
  await db2.init();
  db2.importAll(exported);
  const c = conv(db2, id);
  assert.equal(c.branches[0].messages.find(m => m.id === m2).isSpark, true);
  assert.equal(c.branches[0].messages.find(m => m.id === m1).comments[0].content, 'تعليق مهم');
  assert.equal(c.branches[0].chapters[0].title, 'الثانية');

  // v1-shaped backup: messages without is_spark, no comments/chapters keys.
  const v1 = JSON.parse(JSON.stringify(exported));
  delete v1.comments; delete v1.chapters;
  for (const m of v1.messages) delete m.is_spark;
  const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const db3 = new InnerTalkDB(path.join(dir3, 't.sqlite'));
  await db3.init();
  db3.importAll(v1);
  const c3 = conv(db3, id);
  assert.equal(c3.branches[0].messages.length, 2);
  assert.ok(c3.branches[0].messages.every(m => !m.isSpark), 'missing is_spark defaults to off');
  assert.deepEqual(c3.branches[0].chapters, []);
});

test('migration: old database without is_spark/comments/chapters gains them', async () => {
  const initSqlJs = require('sql.js');
  const SQL = await initSqlJs({ locateFile: () => path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm') });
  const raw = new SQL.Database();
  // Minimal old-shaped core tables only (SCHEMA creates the rest on open).
  raw.exec(`CREATE TABLE messages (
    id TEXT PRIMARY KEY, branch_id TEXT,
    sender TEXT NOT NULL, content TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL);`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const file = path.join(dir, 'old.sqlite');
  fs.writeFileSync(file, Buffer.from(raw.export()));

  const db = new InnerTalkDB(file);
  await db.init();
  const cols = db.q("PRAGMA table_info(messages)").map(c => c.name);
  assert.ok(cols.includes('is_spark'), 'is_spark column added by migration');
  assert.ok(cols.includes('reply_to_id'), 'reply_to_id still added by migration');
  const id = db.createConversation({ title: 'بعد ترقية الشرارات' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'أول' });
  db.toggleSpark({ messageId: m1 });
  db.createComment({ messageId: m1, content: 'تعليق بعد الترقية' });
  db.createChapter({ branchId: main.id, startMessageId: m1, title: 'البداية' });

  const db2 = new InnerTalkDB(file);
  await db2.init();
  const msg = conv(db2, id).branches[0].messages[0];
  assert.equal(msg.isSpark, true);
  assert.equal(msg.comments.length, 1);
  assert.equal(conv(db2, id).branches[0].chapters[0].title, 'البداية');
});

test('deleting a branch cascades its chapters/comments/sparks but never the main line', async () => {
  const db = await freshDb();
  const id = db.createConversation({ title: 'حذف فرع' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'رئيسية' });
  db.toggleSpark({ messageId: m1 });
  const br = db.createBranch({ conversationId: id, originMessageId: m1, title: 'فرع' });
  const bm = db.addMessage({ branchId: br, sender: 'me', content: 'فرعية' });
  db.toggleSpark({ messageId: bm });
  db.createComment({ messageId: bm, content: 'تعليق فرعي' });
  db.createChapter({ branchId: br, startMessageId: bm, title: 'فصل فرعي' });
  db.deleteBranch({ id: br });
  const b = boot(db);
  assert.equal(b.chapters.length, 0);
  assert.equal(b.comments.length, 0);
  assert.deepEqual(b.conversations[0].branches.map(x => x.id), [main.id]);
  assert.equal(mainOf(b.conversations[0]).messages[0].isSpark, true, 'main spark untouched');
});

test('clearAll wipes user data but reseeds defaults', async () => {
  const db = await freshDb();
  db.createConversation({ title: 'سيمسح' });
  db.clearAll();
  const b = boot(db);
  assert.equal(b.conversations.length, 0);
  assert.ok(b.annotations.length >= 16);
  assert.ok(b.topics.length >= 1);
  assert.equal(b.speakers.length, 2, 'the two primary speakers are reseeded');
});

/* ---------------- Focus Mode: speakers & commit/edit ---------------- */

test('two primary speakers seeded; up to five total, with identity and color preserved', async () => {
  const db = await freshDb();
  const b = boot(db);
  assert.equal(b.speakers.length, 2);
  assert.deepEqual(b.speakers.map(s => s.id), ['me', 'myself']);
  assert.equal(b.speakers[0].name, 'Me');
  assert.equal(b.speakers[1].name, 'Myself');
  const s3 = db.createSpeaker({ name: 'Critic', color: '#7ba0c4' });
  const s4 = db.createSpeaker({ name: 'Future', color: '#b4658a' });
  const s5 = db.createSpeaker({ name: 'Witness', color: '#4f7a7d' });
  assert.throws(() => db.createSpeaker({ name: 'Sixth' }), /خمسة/);
  db.updateSpeaker({ id: 'me', name: 'Me' });
  assert.throws(() => db.deleteSpeaker({ id: 'me' }), /أساسيين/);
  // Primaries keep their identity; custom colors/names persist across reopen.
  db.updateSpeaker({ id: s3, name: 'Inner Critic', color: '#123456' });
  const db2 = new InnerTalkDB(db.filePath);
  await db2.init();
  const sp = boot(db2).speakers;
  assert.equal(sp.length, 5);
  assert.equal(sp[0].name, 'Me');
  assert.equal(sp[1].name, 'Myself');
  assert.equal(sp.find(s => s.id === s3).name, 'Inner Critic');
  assert.equal(sp.find(s => s.id === s3).color, '#123456');
  assert.equal(sp.find(s => s.id === s4).color, '#b4658a');
  assert.equal(sp.find(s => s.id === s5).color, '#4f7a7d');
  assert.throws(() => db2.deleteSpeaker({ id: 'me' }), /أساسيين/);
});

test('Commit associates the selected speaker and preserves Markdown; Edit updates in place', async () => {
  const db = await freshDb();
  const id = db.createConversation({ title: 'Focus commit' });
  const main = mainOf(conv(db, id));
  const critic = db.createSpeaker({ name: 'Critic', color: '#7ba0c4' });
  const content = '# فكرة\n\nالمعادلة $$x^2 + 1 = 0$$\n\n```js\nconst a = 1;\n```\n\n| أ | ب |\n| --- | --- |\n| 1 | 2 |';
  const mid = db.addMessage({ branchId: main.id, speakerId: critic, content });
  const reply = db.addMessage({ branchId: main.id, speakerId: 'myself', content: 'ردّ على النقد', replyToId: mid });
  db.toggleSpark({ messageId: mid });
  db.createComment({ messageId: mid, content: 'ملاحظة مستقلة' });
  const br = db.createBranch({ conversationId: id, originMessageId: mid, title: 'تفرّع' });
  db.addMessage({ branchId: br, speakerId: 'me', content: 'داخل الفرع' });

  // Editing the committed message must keep its id, position, branch, speaker,
  // reply, spark, comments and branches intact.
  db.updateMessage({ id: mid, content: content + '\n\nتحديث', speakerId: critic });
  const after = conv(db, id);
  const m = mainOf(after).messages.find(x => x.id === mid);
  assert.equal(m.content, content + '\n\nتحديث', 'formatting preserved');
  assert.equal(m.speaker_id, critic, 'speaker preserved');
  assert.equal(m.sender, 'me', 'legacy sender stays compatible');
  assert.equal(m.position, 1);
  assert.equal(after.branches.length, 2, 'branch relationships preserved');
  assert.equal(after.branches.find(x => x.id === br).origin_message_id, mid);
  assert.equal(m.isSpark, true);
  assert.equal(m.comments.length, 1);
  assert.equal(after.branches.find(x => x.id === main.id).messages.find(x => x.id === reply).reply_to_id, mid);
  assert.ok(!mainOf(after).messages.some(x => x.content === 'داخل الفرع'), 'branch isolation intact');
});

test('export/import and old databases carry speakers and speakerId', async () => {
  const db = await freshDb();
  const id = db.createConversation({ title: 'تصدير المتحدثين' });
  const main = mainOf(conv(db, id));
  const s = db.createSpeaker({ name: 'Observer', color: '#4f7a7d' });
  db.addMessage({ branchId: main.id, speakerId: s, content: 'ملاحظة' });
  const exported = db.exportAll();
  assert.equal(exported.speakers.length, 3);

  const db2 = await freshDb();
  db2.importAll(exported);
  const b2 = boot(db2);
  assert.equal(b2.speakers.length, 3);
  assert.equal(b2.conversations[0].branches[0].messages[0].speakerId, s);

  // Old export without speakers or speaker_id imports with primaries + sender fallback.
  const legacy = { ...exported, speakers: undefined, messages: exported.messages.map(m => ({ ...m, speaker_id: undefined })) };
  const db3 = await freshDb();
  db3.importAll(legacy);
  const b3 = boot(db3);
  assert.equal(b3.speakers.length, 2);
  assert.equal(b3.conversations[0].branches[0].messages[0].speakerId, 'me');
});
