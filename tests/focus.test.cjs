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

test('chapters: create/rename/delete marker, messages never deleted, persists after reopen', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const file = path.join(dir, 't.sqlite');
  const db = new InnerTalkDB(file); await db.init();
  const id = db.createConversation({ title: 'فصول' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'تمهيد' });
  const m2 = db.addMessage({ branchId: main.id, sender: 'myself', content: 'بداية الفصل' });
  const m3 = db.addMessage({ branchId: main.id, sender: 'me', content: 'داخل الفصل' });
  const chId = db.createChapter({ conversationId: id, branchId: main.id, startMessageId: m2, title: 'الفصل الأول' });
  let c = conv(db, id);
  assert.equal(c.chapters.length, 1);
  assert.equal(c.chapters[0].id, chId);
  assert.equal(c.chapters[0].start_message_id, m2);
  assert.equal(c.chapters[0].branch_id, main.id);

  db.renameChapter({ id: chId, title: 'الفصل الأول — بداية' });

  const db2 = new InnerTalkDB(file); await db2.init();
  c = conv(db2, id);
  assert.equal(c.chapters[0].title, 'الفصل الأول — بداية', 'rename survives reopen');
  assert.equal(boot(db2).chapters.length, 1);

  db2.deleteChapter({ id: chId });
  c = conv(db2, id);
  assert.equal(c.chapters.length, 0, 'marker removed');
  assert.equal(mainOf(c).messages.length, 3, 'no message deleted with the chapter');
  assert.ok(mainOf(c).messages.some(m => m.id === m3));
});

test('chapters: validation — same branch only, one chapter per start message, title required', async () => {
  const db = await freshDb();
  const id = db.createConversation({ title: 'تحقق' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'أصل' });
  const br = db.createBranch({ conversationId: id, originMessageId: m1, title: 'فرع' });
  const bm = db.addMessage({ branchId: br, sender: 'me', content: 'رسالة فرع' });
  // start message must live in the named branch
  assert.throws(() => db.createChapter({ conversationId: id, branchId: main.id, startMessageId: bm, title: 'خطأ' }), /نفس الخط/);
  assert.throws(() => db.createChapter({ conversationId: id, branchId: main.id, startMessageId: m1, title: '  ' }), /عنوانًا/);
  const ch = db.createChapter({ conversationId: id, branchId: main.id, startMessageId: m1, title: 'البداية' });
  assert.throws(() => db.createChapter({ conversationId: id, branchId: main.id, startMessageId: m1, title: 'مكرر' }), /بداية فصل بالفعل/);
  assert.throws(() => db.renameChapter({ id: ch, title: '' }), /عنوانًا/);
});

test('chapters work in journals too (journal is a conversation)', async () => {
  const db = await freshDb();
  const jid = db.getOrCreateJournal({ date: '2026-12-22' });
  const main = mainOf(conv(db, jid));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'يوم جديد' });
  db.createChapter({ conversationId: jid, branchId: main.id, startMessageId: m1, title: 'صباح' });
  assert.equal(conv(db, jid).chapters.length, 1);
});

test('deleting a chapter-start message removes only the marker', async () => {
  const db = await freshDb();
  const id = db.createConversation({ title: 'حذف بداية' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'بداية' });
  const m2 = db.addMessage({ branchId: main.id, sender: 'myself', content: 'يليها' });
  db.createChapter({ conversationId: id, branchId: main.id, startMessageId: m1, title: 'فصل' });
  db.deleteMessage({ id: m1 });
  const c = conv(db, id);
  assert.equal(c.chapters.length, 0);
  assert.deepEqual(mainOf(c).messages.map(m => m.id), [m2]);
});

test('sparks: toggle on/off persists after reopen, content untouched', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const file = path.join(dir, 't.sqlite');
  const db = new InnerTalkDB(file); await db.init();
  const id = db.createConversation({ title: 'شرارات' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: '**مهم** $x^2$' });
  assert.equal(mainOf(conv(db, id)).messages[0].is_spark, 0);
  assert.equal(db.toggleSpark({ messageId: m1 }), true);
  const db2 = new InnerTalkDB(file); await db2.init();
  let msg = conv(db2, id).branches[0].messages[0];
  assert.equal(msg.is_spark, 1, 'spark survives reopen');
  assert.equal(msg.content, '**مهم** $x^2$', 'content byte-identical');
  assert.equal(db2.toggleSpark({ messageId: m1 }), false);
  msg = conv(db2, id).branches[0].messages[0];
  assert.equal(msg.is_spark, 0);
});

test('chapters+sparks survive export/import; old backups without them still import', async () => {
  const db = await freshDb();
  const id = db.createConversation({ title: 'تصدير' });
  const main = mainOf(conv(db, id));
  const m1 = db.addMessage({ branchId: main.id, sender: 'me', content: 'سطر' });
  db.toggleSpark({ messageId: m1 });
  db.createChapter({ conversationId: id, branchId: main.id, startMessageId: m1, title: 'فصل التصدير' });
  const exported = db.exportAll();
  assert.equal(exported.chapters.length, 1);

  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const db2 = new InnerTalkDB(path.join(dir2, 't.sqlite')); await db2.init();
  db2.importAll(exported);
  const c = conv(db2, id);
  assert.equal(c.chapters[0].title, 'فصل التصدير');
  assert.equal(c.branches[0].messages[0].is_spark, 1);

  // Old backup shape: messages without is_spark, no chapters key at all.
  const old = JSON.parse(JSON.stringify(exported));
  delete old.chapters;
  for (const m of old.messages) delete m.is_spark;
  const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), 'innertalk-test-'));
  const db3 = new InnerTalkDB(path.join(dir3, 't.sqlite')); await db3.init();
  db3.importAll(old);
  assert.equal(conv(db3, id).branches[0].messages[0].is_spark, 0, 'missing spark defaults to 0, import succeeds');
  assert.equal(conv(db3, id).chapters.length, 0);
});

test('migration: old database gains is_spark + chapters table', async () => {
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
  const db = new InnerTalkDB(file); await db.init();
  const cols = db.q("PRAGMA table_info(messages)").map(c => c.name);
  assert.ok(cols.includes('is_spark'), 'is_spark column added');
  assert.ok(db.one("SELECT name FROM sqlite_master WHERE type='table' AND name='chapters'"), 'chapters table created');
});
