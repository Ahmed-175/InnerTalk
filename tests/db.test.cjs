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

test('clearAll wipes user data but reseeds defaults', async () => {
  const db = await freshDb();
  db.createConversation({ title: 'سيمسح' });
  db.clearAll();
  const b = boot(db);
  assert.equal(b.conversations.length, 0);
  assert.ok(b.annotations.length >= 16);
  assert.ok(b.topics.length >= 1);
});
