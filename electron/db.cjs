'use strict';
/**
 * InnerTalk data layer — SQLite (sql.js/WASM, bundled locally, fully offline).
 * The database file lives in the user's app-data folder and is rewritten
 * atomically after every mutation.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

const DEFAULT_ANNOTATIONS = [
  { key: 'brilliant',   name: 'Brilliant',   nameAr: 'رائع',      color: '#2a9d8f', icon: 'chess/brilliant.webp', desc: 'لحظة إلهام نادرة: فكرة ذكية تقلب طريقة نظرك للموضوع كليًا' },
  { key: 'great',       name: 'Great',       nameAr: 'عظيم',      color: '#7ba0c4', icon: 'chess/great.gif', desc: 'فكرة قوية ومُحكمة ترفع مستوى التفكير بوضوح' },
  { key: 'best',        name: 'Best',        nameAr: 'الأفضل',    color: '#7cb342', icon: 'chess/best.webp', desc: 'أقوى اختيار ممكن في هذا الموضع — الفكرة الأصوب بين البدائل' },
  { key: 'excellent',   name: 'Excellent',   nameAr: 'ممتاز',     color: '#43a37c', icon: 'chess/excellent.svg', desc: 'فكرة ممتازة وصائبة، تقترب من الأفضل الممكن' },
  { key: 'good',        name: 'Good',        nameAr: 'جيد',       color: '#7fb069', icon: 'chess/good.svg', desc: 'فكرة سليمة ومعقولة تحافظ على الاتجاه الصحيح دون تميّز خاص' },
  { key: 'book',        name: 'Book Move',   nameAr: 'نقلة نظرية', color: '#a0815c', icon: 'chess/book.webp', desc: 'فكرة معروفة ومجرّبة وسليمة — لست أول من يفكر هكذا' },
  { key: 'interesting', name: 'Interesting', nameAr: 'مثير للاهتمام', color: '#7d8aa0', icon: 'chess/interesting.svg', desc: 'فكرة تستحق التوقف عندها والتأمل، دون حكم نهائي عليها بعد' },
  { key: 'important',   name: 'Important',   nameAr: 'مهم',       color: '#bd8438', icon: 'chess/important.svg', desc: 'نقطة جوهرية: لو تغيّرت لتغيّرت الصورة كلها' },
  { key: 'inaccuracy',  name: 'Inaccuracy',  nameAr: 'عدم دقة',   color: '#e8b93e', icon: 'chess/inaccuracy.webp', desc: 'في الاتجاه الصحيح، لكن فيها غموض أو نقص يحتاج ضبطًا' },
  { key: 'mistake',     name: 'Mistake',     nameAr: 'خطأ',       color: '#f2a154', icon: 'chess/mistake.webp', desc: 'فكرة خاطئة بوضوح، لكنها مفهومة ومتوقعة' },
  { key: 'missed',      name: 'Missed Move', nameAr: 'فرصة ضائعة', color: '#e07a5f', icon: 'chess/missed.webp', desc: 'كان هناك خيار أفضل بكثير وفُوّت دون ملاحظته' },
  { key: 'blunder',     name: 'Blunder',     nameAr: 'خطأ جسيم',  color: '#d64541', icon: 'chess/blunder.webp', desc: 'زلة كبيرة تناقض ما تعرفه حقًا وتُضعف الفكرة كلها' },
  { key: 'question',    name: 'Question',    nameAr: 'سؤال',      color: '#6d7f9e', icon: 'chess/question.svg', desc: 'نقطة تحتاج إجابة، أو ادعاء لم يُبرهَن عليه بعد' },
  { key: 'contradiction', name: 'Contradiction', nameAr: 'تناقض', color: '#9e5b72', icon: 'chess/contradiction.svg', desc: 'فكرتان هنا لا تتفقان معًا — واحدة منهما تحتاج مراجعة' },
  { key: 'unclear',     name: 'Unclear',     nameAr: 'غير واضح',  color: '#8d8578', icon: 'chess/unclear.svg', desc: 'الكلام غامض؛ المعنى نفسه غير مستقر بعد' },
  { key: 'to-explore',  name: 'To Explore',  nameAr: 'للاستكشاف', color: '#4f7a7d', icon: 'chess/explore.svg', desc: 'موضوع يستحق البحث والتعمق فيه لاحقًا' },
];

/** Speakers: the two primary voices plus up to three custom ones (5 total).
 *  The primary ids match the legacy `messages.sender` values ('me'/'myself')
 *  so old rows keep working; custom speakers live in `messages.speaker_id`
 *  while `sender` stays a derived legacy classification for alignment. */
const MAX_SPEAKERS = 5;
const DEFAULT_SPEAKERS = [
  { id: 'me', name: 'Me', nameAr: 'أنا', color: '#66704c', sortOrder: 0 },
  { id: 'myself', name: 'Myself', nameAr: 'ذاتي', color: '#97744a', sortOrder: 1 },
];
const SPEAKER_COLORS = ['#66704c', '#97744a', '#7ba0c4', '#b4658a', '#4f7a7d'];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS topics (
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, color TEXT NOT NULL DEFAULT '#6b7250', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, topic_id TEXT REFERENCES topics(id) ON DELETE SET NULL,
  is_journal INTEGER NOT NULL DEFAULT 0, journal_date TEXT UNIQUE,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  parent_branch_id TEXT REFERENCES branches(id) ON DELETE CASCADE,
  origin_message_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
  title TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'branch', preset TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS speakers (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, name_ar TEXT, color TEXT NOT NULL DEFAULT '#66704c',
  is_primary INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  sender TEXT NOT NULL CHECK (sender IN ('me','myself')),
  speaker_id TEXT REFERENCES speakers(id) ON DELETE SET NULL,
  content TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0,
  reply_to_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
  is_spark INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS message_comments (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chapters (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  start_message_id TEXT NOT NULL UNIQUE REFERENCES messages(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS annotations (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, name_ar TEXT, color TEXT NOT NULL DEFAULT '#6b7250',
  icon TEXT, description TEXT, is_default INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS message_annotations (
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  annotation_id TEXT NOT NULL REFERENCES annotations(id) ON DELETE CASCADE,
  PRIMARY KEY (message_id, annotation_id)
);
CREATE TABLE IF NOT EXISTS analysis_results (
  id TEXT PRIMARY KEY, scope_type TEXT NOT NULL CHECK (scope_type IN ('message','branch','conversation')),
  scope_id TEXT NOT NULL, provider TEXT NOT NULL DEFAULT 'manual', content TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS journal_entries (
  date TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL UNIQUE REFERENCES conversations(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'file',
  filename TEXT NOT NULL, stored_name TEXT NOT NULL,
  mime TEXT NOT NULL DEFAULT 'application/octet-stream', size_bytes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_branch ON messages(branch_id, position);
CREATE INDEX IF NOT EXISTS idx_comments_message ON message_comments(message_id, created_at);
CREATE INDEX IF NOT EXISTS idx_chapters_branch ON chapters(branch_id, created_at);
CREATE INDEX IF NOT EXISTS idx_branches_conv ON branches(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_analysis_scope ON analysis_results(scope_type, scope_id);
CREATE INDEX IF NOT EXISTS idx_attachments_message ON attachments(message_id, created_at);
`;

class InnerTalkDB {
  constructor(filePath) {
    this.filePath = filePath;
    this.db = null;
    this.ready = null;
  }

  async init() {
    const initSqlJs = require('sql.js');
    let wasmPath = path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm');
    // In the packaged app the wasm ships unpacked from the asar archive.
    if (wasmPath.includes('.asar') && !wasmPath.includes('.asar.unpacked')) {
      const unpacked = wasmPath.replace('.asar', '.asar.unpacked');
      if (fs.existsSync(unpacked)) wasmPath = unpacked;
    }
    const SQL = await initSqlJs({ locateFile: () => wasmPath });
    let data = null;
    if (this.filePath && fs.existsSync(this.filePath)) {
      data = fs.readFileSync(this.filePath);
      if (data.length === 0) data = null;
    }
    this.db = new SQL.Database(data);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec(SCHEMA);
    // Migration for databases created before message replies existed.
    const cols = this.q("PRAGMA table_info(messages)").map(c => c.name);
    if (!cols.includes('reply_to_id')) {
      this.run('ALTER TABLE messages ADD COLUMN reply_to_id TEXT REFERENCES messages(id) ON DELETE SET NULL');
    }
    // Migration for databases created before annotation definitions existed.
    const annCols = this.q("PRAGMA table_info(annotations)").map(c => c.name);
    if (!annCols.includes('description')) {
      this.run('ALTER TABLE annotations ADD COLUMN description TEXT');
    }
    // Migration for databases created before Sparks existed. (Databases from
    // the stopped Focus Mode experiment already carry is_spark/chapters with
    // this same shape, so their sparks and chapters simply become live.)
    if (!cols.includes('is_spark')) {
      this.run('ALTER TABLE messages ADD COLUMN is_spark INTEGER NOT NULL DEFAULT 0');
    }
    // Migration for databases created before custom speakers existed.
    if (!cols.includes('speaker_id')) {
      this.run('ALTER TABLE messages ADD COLUMN speaker_id TEXT REFERENCES speakers(id) ON DELETE SET NULL');
    }
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_messages_spark ON messages(is_spark);');
    this.seedDefaults();
    this.persist();
    return this;
  }

  persist() {
    if (!this.filePath || !this.db) return;
    const bytes = this.db.export();
    const tmp = `${this.filePath}.tmp`;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(tmp, Buffer.from(bytes));
    fs.renameSync(tmp, this.filePath);
  }

  q(sql, params = []) {
    const stmt = this.db.prepare(sql);
    const rows = [];
    try {
      stmt.bind(params);
      while (stmt.step()) rows.push(stmt.getAsObject());
    } finally { stmt.free(); }
    return rows;
  }

  run(sql, params = []) {
    const stmt = this.db.prepare(sql);
    try { stmt.run(params); } finally { stmt.free(); }
  }

  one(sql, params = []) { return this.q(sql, params)[0] || null; }

  touchConversation(id) {
    if (id) this.run('UPDATE conversations SET updated_at=? WHERE id=?', [now(), id]);
  }

  seedDefaults() {
    // InnerTalk has no AI: purge any legacy AI settings from older databases.
    this.run("DELETE FROM settings WHERE key IN ('ai_endpoint','ai_model','ai_api_key')");
    // Idempotent: insert any missing defaults, and backfill an icon only where
    // a default has none yet. User renames/recolors of defaults are preserved.
    const t = now();
    for (const a of DEFAULT_ANNOTATIONS) {
      const id = `ann-${a.key}`;
      const existing = this.one('SELECT * FROM annotations WHERE id=?', [id]);
      if (!existing) {
        this.run('INSERT INTO annotations(id,name,name_ar,color,icon,description,is_default,created_at) VALUES(?,?,?,?,?,?,1,?)',
          [id, a.name, a.nameAr, a.color, a.icon, a.desc, t]);
      } else {
        if (!existing.icon && a.icon) this.run('UPDATE annotations SET icon=? WHERE id=?', [a.icon, id]);
        if (!existing.description && a.desc) this.run('UPDATE annotations SET description=? WHERE id=?', [a.desc, id]);
      }
    }
    // Idempotent: seed the two primary speakers when missing.
    for (const s of DEFAULT_SPEAKERS) {
      this.run('INSERT OR IGNORE INTO speakers(id,name,name_ar,color,is_primary,sort_order,created_at) VALUES(?,?,?,?,1,?,?)',
        [s.id, s.name, s.nameAr, s.color, s.sortOrder, t]);
    }
    const defaultTopics = ['فلسفة', 'تطوير الذات', 'الجامعة', 'العلاقات', 'علم النفس', 'خطط مستقبلية', 'أفكار عابرة'];
    const tc = this.one('SELECT COUNT(*) AS c FROM topics').c;
    if (tc === 0) {
      const t = now();
      for (const name of defaultTopics) this.run('INSERT INTO topics(id,name,color,created_at) VALUES(?,?,?,?)', [uid(), name, '#6b7250', t]);
    }
  }

  /* ---------------- bootstrap ---------------- */
  getBootstrap() {
    const topics = this.q('SELECT * FROM topics ORDER BY created_at, name');
    const annotations = this.q('SELECT * FROM annotations ORDER BY is_default DESC, created_at, name')
      .map(a => ({ ...a, isDefault: !!a.is_default, nameAr: a.name_ar }));
    const conversations = this.q('SELECT * FROM conversations ORDER BY updated_at DESC');
    const branches = this.q('SELECT * FROM branches ORDER BY created_at');
    const messages = this.q('SELECT * FROM messages ORDER BY branch_id, position, created_at');
    const links = this.q('SELECT * FROM message_annotations');
    const byMessage = new Map();
    for (const l of links) {
      if (!byMessage.has(l.message_id)) byMessage.set(l.message_id, []);
      byMessage.get(l.message_id).push(l.annotation_id);
    }
    const attByMessage = new Map();
    for (const a of this.q('SELECT * FROM attachments ORDER BY created_at')) {
      if (!attByMessage.has(a.message_id)) attByMessage.set(a.message_id, []);
      attByMessage.get(a.message_id).push(a);
    }
    const commentRows = this.q('SELECT * FROM message_comments ORDER BY message_id, created_at');
    const commentsByMessage = new Map();
    for (const c of commentRows) {
      if (!commentsByMessage.has(c.message_id)) commentsByMessage.set(c.message_id, []);
      commentsByMessage.get(c.message_id).push(c);
    }
    const msgMap = new Map(messages.map(m => [m.id, {
      ...m,
      speakerId: m.speaker_id || null,
      isSpark: !!m.is_spark,
      annotationIds: byMessage.get(m.id) || [],
      attachments: attByMessage.get(m.id) || [],
      comments: commentsByMessage.get(m.id) || [],
    }]));
    const chapterRows = this.q('SELECT * FROM chapters ORDER BY created_at');
    const msgPos = new Map(messages.map(m => [m.id, m.position]));
    const chaptersByBranch = new Map();
    for (const ch of chapterRows) {
      if (!chaptersByBranch.has(ch.branch_id)) chaptersByBranch.set(ch.branch_id, []);
      chaptersByBranch.get(ch.branch_id).push(ch);
    }
    for (const list of chaptersByBranch.values()) {
      list.sort((a, b2) => (msgPos.get(a.start_message_id) ?? 0) - (msgPos.get(b2.start_message_id) ?? 0));
    }
    const branchMap = new Map(branches.map(b => [b.id, { ...b, messages: [], chapters: chaptersByBranch.get(b.id) || [] }]));
    for (const m of messages) {
      const b = branchMap.get(m.branch_id);
      if (b) b.messages.push(msgMap.get(m.id));
    }
    const convs = conversations.map(c => ({
      ...c,
      isJournal: !!c.is_journal,
      branches: branches.filter(b => b.conversation_id === c.id).map(b => branchMap.get(b.id)),
    }));
    const settings = {};
    for (const s of this.q('SELECT * FROM settings')) settings[s.key] = s.value;
    return {
      topics, annotations, conversations: convs, settings,
      speakers: this.q('SELECT * FROM speakers ORDER BY sort_order, created_at').map(s => ({ ...s, isPrimary: !!s.is_primary })),
      journalEntries: this.q('SELECT * FROM journal_entries ORDER BY date DESC'),
      analysis: this.q('SELECT * FROM analysis_results ORDER BY created_at DESC'),
      attachments: this.q('SELECT * FROM attachments ORDER BY created_at'),
      comments: commentRows,
      chapters: chapterRows,
    };
  }

  /* ---------------- conversations ---------------- */
  createConversation({ title, topicId = null, isJournal = 0, journalDate = null }) {
    const id = uid(), t = now();
    this.run('INSERT INTO conversations(id,title,topic_id,is_journal,journal_date,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',
      [id, title || 'محادثة جديدة', topicId, isJournal ? 1 : 0, journalDate, t, t]);
    this.run("INSERT INTO branches(id,conversation_id,parent_branch_id,origin_message_id,title,kind,created_at) VALUES(?,?,NULL,NULL,'الخط الرئيسي','main',?)",
      [uid(), id, t]);
    if (isJournal && journalDate) this.run('INSERT INTO journal_entries(date,conversation_id) VALUES(?,?)', [journalDate, id]);
    this.persist();
    return id;
  }

  updateConversation({ id, title, topicId }) {
    const c = this.one('SELECT * FROM conversations WHERE id=?', [id]);
    if (!c) throw new Error('المحادثة غير موجودة');
    this.run('UPDATE conversations SET title=?, topic_id=?, updated_at=? WHERE id=?',
      [title ?? c.title, topicId !== undefined ? topicId : c.topic_id, now(), id]);
    this.persist(); return id;
  }

  deleteConversation({ id }) {
    this.run('DELETE FROM conversations WHERE id=?', [id]);
    this.persist(); return id;
  }

  /* ---------------- journal ---------------- */
  getOrCreateJournal({ date }) {
    const existing = this.one('SELECT * FROM journal_entries WHERE date=?', [date]);
    if (existing) return existing.conversation_id;
    const byConv = this.one('SELECT id FROM conversations WHERE journal_date=?', [date]);
    if (byConv) {
      this.run('INSERT OR IGNORE INTO journal_entries(date,conversation_id) VALUES(?,?)', [date, byConv.id]);
      this.persist();
      return byConv.id;
    }
    return this.createConversation({ title: `يوميات ${date}`, isJournal: 1, journalDate: date });
  }

  /* ---------------- topics ---------------- */
  createTopic({ name, color = '#6b7250' }) {
    const id = uid();
    this.run('INSERT INTO topics(id,name,color,created_at) VALUES(?,?,?,?)', [id, name.trim(), color, now()]);
    this.persist(); return id;
  }
  updateTopic({ id, name, color }) {
    const t = this.one('SELECT * FROM topics WHERE id=?', [id]);
    if (!t) throw new Error('الموضوع غير موجود');
    this.run('UPDATE topics SET name=?, color=? WHERE id=?', [name ?? t.name, color ?? t.color, id]);
    this.persist(); return id;
  }
  deleteTopic({ id }) { this.run('DELETE FROM topics WHERE id=?', [id]); this.persist(); return id; }

  /* ---------------- branches ---------------- */
  createBranch({ conversationId, parentBranchId, originMessageId, title, preset = null }) {
    const conv = this.one('SELECT id FROM conversations WHERE id=?', [conversationId]);
    if (!conv) throw new Error('المحادثة غير موجودة');
    let parent = parentBranchId || null;
    if (!parent && originMessageId) {
      const m = this.one('SELECT branch_id FROM messages WHERE id=?', [originMessageId]);
      if (m) parent = m.branch_id;
    }
    const id = uid();
    this.run('INSERT INTO branches(id,conversation_id,parent_branch_id,origin_message_id,title,kind,preset,created_at) VALUES(?,?,?,?,?,?,?,?)',
      [id, conversationId, parent, originMessageId || null, title || 'فرع جديد', 'branch', preset, now()]);
    this.touchConversation(conversationId);
    this.persist(); return id;
  }

  renameBranch({ id, title }) {
    this.run('UPDATE branches SET title=? WHERE id=?', [title, id]);
    this.persist(); return id;
  }

  deleteBranch({ id }) {
    const b = this.one('SELECT * FROM branches WHERE id=?', [id]);
    if (!b) throw new Error('الفرع غير موجود');
    if (b.kind === 'main') throw new Error('لا يمكن حذف الخط الرئيسي');
    // FK cascades remove nested branches + their messages; origin refs are nulled.
    this.run('DELETE FROM branches WHERE id=?', [id]);
    this.touchConversation(b.conversation_id);
    this.persist(); return id;
  }

  /* ---------------- speakers (up to five voices) ---------------- */
  resolveSpeaker(speakerId, sender) {
    if (speakerId) {
      const s = this.one('SELECT * FROM speakers WHERE id=?', [speakerId]);
      if (!s) throw new Error('المتحدث غير موجود');
      return s;
    }
    const key = sender === 'myself' ? 'myself' : 'me';
    return this.one('SELECT * FROM speakers WHERE id=?', [key]);
  }
  legacySenderFor(speaker) { return speaker && speaker.id === 'myself' ? 'myself' : 'me'; }

  createSpeaker({ name, nameAr = null, color = null }) {
    const cleaned = String(name || '').trim();
    if (!cleaned) throw new Error('أعطِ المتحدث اسمًا أولًا');
    const count = this.one('SELECT COUNT(*) AS c FROM speakers').c;
    if (count >= MAX_SPEAKERS) throw new Error('لا يمكن إضافة أكثر من خمسة متحدثين');
    const maxOrder = this.one('SELECT COALESCE(MAX(sort_order),-1) AS m FROM speakers').m;
    const hex = /^#[0-9a-f]{6}$/i.test(String(color || '')) ? color : SPEAKER_COLORS[count % SPEAKER_COLORS.length];
    const id = uid();
    this.run('INSERT INTO speakers(id,name,name_ar,color,is_primary,sort_order,created_at) VALUES(?,?,?,?,0,?,?)',
      [id, cleaned, nameAr && String(nameAr).trim() ? String(nameAr).trim() : cleaned, hex, maxOrder + 1, now()]);
    this.persist(); return id;
  }

  updateSpeaker({ id, name, nameAr, color }) {
    const s = this.one('SELECT * FROM speakers WHERE id=?', [id]);
    if (!s) throw new Error('المتحدث غير موجود');
    this.run('UPDATE speakers SET name=?, name_ar=?, color=? WHERE id=?',
      [name !== undefined && String(name).trim() ? String(name).trim() : s.name,
       nameAr !== undefined ? (String(nameAr).trim() || null) : s.name_ar,
       color && /^#[0-9a-f]{6}$/i.test(color) ? color : s.color, id]);
    this.persist(); return id;
  }

  deleteSpeaker({ id }) {
    const s = this.one('SELECT * FROM speakers WHERE id=?', [id]);
    if (!s) throw new Error('المتحدث غير موجود');
    if (s.is_primary) throw new Error('لا يمكن حذف المتحدثين الأساسيين');
    const used = this.one('SELECT COUNT(*) AS c FROM messages WHERE speaker_id=?', [id]).c;
    if (used > 0) throw new Error('هذا المتحدث مستخدم في رسائل قائمة ولا يمكن حذفه');
    this.run('DELETE FROM speakers WHERE id=?', [id]);
    this.persist(); return id;
  }

  /* ---------------- messages ---------------- */
  addMessage({ branchId, sender, speakerId = null, content, attachments = [], replyToId = null }) {
    const b = this.one('SELECT * FROM branches WHERE id=?', [branchId]);
    if (!b) throw new Error('الفرع غير موجود');
    // A reply is a contextual reference inside the SAME branch — unlike a
    // branch, it never leaves the current line.
    let replyId = null;
    if (replyToId) {
      const orig = this.one('SELECT * FROM messages WHERE id=?', [replyToId]);
      if (!orig) throw new Error('الرسالة الأصلية غير موجودة');
      if (orig.branch_id !== branchId) throw new Error('لا يمكن الرد إلا على رسالة داخل نفس الخط');
      replyId = orig.id;
    }
    const text = (content || '').trim();
    const atts = Array.isArray(attachments) ? attachments : [];
    if (!text && atts.length === 0) throw new Error('الرسالة فارغة');
    const max = this.one('SELECT COALESCE(MAX(position),0) AS m FROM messages WHERE branch_id=?', [branchId]).m;
    const speaker = this.resolveSpeaker(speakerId, sender);
    const id = uid(), t = now();
    this.run('INSERT INTO messages(id,branch_id,sender,speaker_id,content,position,reply_to_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',
      [id, branchId, this.legacySenderFor(speaker), speaker ? speaker.id : null, text, max + 1, replyId, t, t]);
    for (const a of atts) {
      // Binary content lives in userData/attachments (managed by main process);
      // the DB stores only a safe stored_name reference.
      const stored = String(a.stored_name || '').split(/[\\/]/).pop();
      if (!stored) continue;
      this.run('INSERT INTO attachments(id,message_id,kind,filename,stored_name,mime,size_bytes,created_at) VALUES(?,?,?,?,?,?,?,?)',
        [uid(), id, a.kind || 'file', String(a.filename || stored), stored, a.mime || 'application/octet-stream', Number(a.size_bytes) || 0, t]);
    }
    this.touchConversation(b.conversation_id);
    this.persist(); return id;
  }

  updateMessage({ id, content, sender, speakerId }) {
    const m = this.one('SELECT * FROM messages WHERE id=?', [id]);
    if (!m) throw new Error('الرسالة غير موجودة');
    // Only content/speaker change here — id, branch, position, reply link,
    // annotations, Spark and comments are untouched by construction.
    let nextSender = m.sender, nextSpeakerId = m.speaker_id || null;
    if (speakerId !== undefined && speakerId !== null) {
      const speaker = this.resolveSpeaker(speakerId, sender);
      nextSpeakerId = speaker ? speaker.id : null;
      nextSender = this.legacySenderFor(speaker);
    } else if (sender !== undefined) {
      const speaker = this.resolveSpeaker(null, sender);
      nextSpeakerId = speaker ? speaker.id : null;
      nextSender = this.legacySenderFor(speaker);
    }
    this.run('UPDATE messages SET content=?, sender=?, speaker_id=?, updated_at=? WHERE id=?',
      [content ?? m.content, nextSender, nextSpeakerId, now(), id]);
    this.persist(); return id;
  }

  deleteMessage({ id }) {
    this.run('DELETE FROM messages WHERE id=?', [id]);
    this.persist(); return id;
  }

  moveMessage({ id, direction }) {
    const m = this.one('SELECT * FROM messages WHERE id=?', [id]);
    if (!m) return id;
    const rows = this.q('SELECT id,position FROM messages WHERE branch_id=? ORDER BY position, created_at', [m.branch_id]);
    const i = rows.findIndex(r => r.id === id);
    const j = direction === 'up' ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= rows.length) return id;
    this.run('UPDATE messages SET position=? WHERE id=?', [rows[j].position, id]);
    this.run('UPDATE messages SET position=? WHERE id=?', [rows[i].position, rows[j].id]);
    this.persist(); return id;
  }

  /* ---------------- sparks ---------------- */
  toggleSpark({ messageId }) {
    const m = this.one('SELECT is_spark FROM messages WHERE id=?', [messageId]);
    if (!m) throw new Error('الرسالة غير موجودة');
    const next = m.is_spark ? 0 : 1;
    this.run('UPDATE messages SET is_spark=? WHERE id=?', [next, messageId]);
    this.persist(); return !!next;
  }

  /* ---------------- message comments ----------------
   * Comments annotate a message without changing it: they live in their own
   * table, survive message edits, and cascade away only with their message. */
  createComment({ messageId, content }) {
    const m = this.one('SELECT id FROM messages WHERE id=?', [messageId]);
    if (!m) throw new Error('الرسالة غير موجودة');
    const text = String(content || '').trim();
    if (!text) throw new Error('التعليق فارغ');
    const id = uid(), t = now();
    this.run('INSERT INTO message_comments(id,message_id,content,created_at,updated_at) VALUES(?,?,?,?,?)',
      [id, messageId, text, t, t]);
    this.persist(); return id;
  }

  updateComment({ id, content }) {
    const c = this.one('SELECT * FROM message_comments WHERE id=?', [id]);
    if (!c) throw new Error('التعليق غير موجود');
    const text = String(content ?? c.content).trim();
    if (!text) throw new Error('التعليق فارغ');
    this.run('UPDATE message_comments SET content=?, updated_at=? WHERE id=?', [text, now(), id]);
    this.persist(); return id;
  }

  deleteComment({ id }) {
    this.run('DELETE FROM message_comments WHERE id=?', [id]);
    this.persist(); return id;
  }

  /* ---------------- conversation outline (chapters) ----------------
   * A chapter is an outline marker anchored at its first message inside one
   * branch. Ordering is always derived from message position, so moving
   * messages reorders the outline and deleting the anchor removes only the
   * marker — markers can never detach from their message. */
  createChapter({ branchId, startMessageId, title, conversationId = null }) {
    const br = this.one('SELECT * FROM branches WHERE id=?', [branchId]);
    if (!br) throw new Error('الفرع غير موجود');
    if (conversationId && br.conversation_id !== conversationId) throw new Error('الفرع لا ينتمي إلى هذه المحادثة');
    const msg = this.one('SELECT * FROM messages WHERE id=?', [startMessageId]);
    if (!msg) throw new Error('الرسالة غير موجودة');
    if (msg.branch_id !== branchId) throw new Error('يجب أن يبدأ الفصل من رسالة داخل نفس الخط');
    const cleaned = String(title || '').trim();
    if (!cleaned) throw new Error('أعطِ الفصل عنوانًا أولًا');
    const existing = this.one('SELECT id FROM chapters WHERE start_message_id=?', [startMessageId]);
    if (existing) throw new Error('هذه الرسالة بداية فصل بالفعل');
    const id = uid(), t = now();
    this.run('INSERT INTO chapters(id,conversation_id,branch_id,start_message_id,title,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',
      [id, br.conversation_id, branchId, startMessageId, cleaned, t, t]);
    this.touchConversation(br.conversation_id);
    this.persist(); return id;
  }

  renameChapter({ id, title }) {
    const ch = this.one('SELECT * FROM chapters WHERE id=?', [id]);
    if (!ch) throw new Error('الفصل غير موجود');
    const cleaned = String(title ?? ch.title).trim();
    if (!cleaned) throw new Error('أعطِ الفصل عنوانًا أولًا');
    this.run('UPDATE chapters SET title=?, updated_at=? WHERE id=?', [cleaned, now(), id]);
    this.touchConversation(ch.conversation_id);
    this.persist(); return id;
  }

  deleteChapter({ id }) {
    const ch = this.one('SELECT * FROM chapters WHERE id=?', [id]);
    if (!ch) throw new Error('الفصل غير موجود');
    // Only the marker is removed — messages are never deleted with a chapter.
    this.run('DELETE FROM chapters WHERE id=?', [id]);
    this.touchConversation(ch.conversation_id);
    this.persist(); return id;
  }

  /* ---------------- annotations ---------------- */
  createAnnotation({ name, color = '#6b7250', icon = null, description = null }) {
    const id = uid();
    const desc = description && String(description).trim() ? String(description).trim() : null;
    this.run('INSERT INTO annotations(id,name,name_ar,color,icon,description,is_default,created_at) VALUES(?,?,?,?,?,?,0,?)',
      [id, name.trim(), null, color, icon, desc, now()]);
    this.persist(); return id;
  }
  updateAnnotation({ id, name, color, nameAr, description }) {
    const a = this.one('SELECT * FROM annotations WHERE id=?', [id]);
    if (!a) throw new Error('التصنيف غير موجود');
    this.run('UPDATE annotations SET name=?, color=?, name_ar=?, description=? WHERE id=?',
      [name ?? a.name, color ?? a.color, nameAr !== undefined ? nameAr : a.name_ar,
       description !== undefined ? (description && String(description).trim() ? String(description).trim() : null) : a.description, id]);
    this.persist(); return id;
  }
  deleteAnnotation({ id }) { this.run('DELETE FROM annotations WHERE id=?', [id]); this.persist(); return id; }

  toggleMessageAnnotation({ messageId, annotationId }) {
    const ex = this.one('SELECT 1 AS x FROM message_annotations WHERE message_id=? AND annotation_id=?', [messageId, annotationId]);
    if (ex) this.run('DELETE FROM message_annotations WHERE message_id=? AND annotation_id=?', [messageId, annotationId]);
    else this.run('INSERT INTO message_annotations(message_id,annotation_id) VALUES(?,?)', [messageId, annotationId]);
    this.persist(); return !ex;
  }

  /* ---------------- analysis ---------------- */
  createAnalysis({ scopeType, scopeId, content, provider = 'manual' }) {
    const id = uid();
    this.run('INSERT INTO analysis_results(id,scope_type,scope_id,provider,content,created_at) VALUES(?,?,?,?,?,?)',
      [id, scopeType, scopeId, provider, content, now()]);
    this.persist(); return id;
  }
  deleteAnalysis({ id }) { this.run('DELETE FROM analysis_results WHERE id=?', [id]); this.persist(); return id; }

  /* ---------------- settings ---------------- */
  setSetting({ key, value }) {
    this.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [key, String(value)]);
    this.persist(); return key;
  }

  /* ---------------- search ---------------- */
  search({ q = '', topicId = null, annotationId = null, from = null, to = null }) {
    const like = `%${q}%`;
    const results = [];
    const convs = this.q('SELECT * FROM conversations WHERE title LIKE ?', [like]);
    for (const c of convs) results.push({ type: 'conversation', id: c.id, title: c.title, conversationId: c.id });

    let msgSql = `SELECT m.*, c.id AS conversation_id, c.title AS conversation_title, b.title AS branch_title, b.id AS branch_id
      FROM messages m JOIN branches b ON b.id=m.branch_id JOIN conversations c ON c.id=b.conversation_id WHERE m.content LIKE ?`;
    const params = [like];
    if (topicId) { msgSql += ' AND c.topic_id=?'; params.push(topicId); }
    if (from) { msgSql += ' AND date(m.created_at)>=date(?)'; params.push(from); }
    if (to) { msgSql += ' AND date(m.created_at)<=date(?)'; params.push(to); }
    if (annotationId) {
      msgSql += ' AND EXISTS (SELECT 1 FROM message_annotations ma WHERE ma.message_id=m.id AND ma.annotation_id=?)';
      params.push(annotationId);
    }
    msgSql += ' ORDER BY m.created_at DESC LIMIT 200';
    for (const m of this.q(msgSql, params)) {
      results.push({ type: 'message', id: m.id, content: m.content, conversationId: m.conversation_id, conversationTitle: m.conversation_title, branchId: m.branch_id, branchTitle: m.branch_title, createdAt: m.created_at });
    }
    const branches = this.q('SELECT b.*, c.title AS conversation_title FROM branches b JOIN conversations c ON c.id=b.conversation_id WHERE b.title LIKE ?', [like]);
    for (const b of branches) results.push({ type: 'branch', id: b.id, title: b.title, conversationId: b.conversation_id, conversationTitle: b.conversation_title });
    const journals = this.q("SELECT * FROM conversations WHERE is_journal=1 AND (journal_date LIKE ? OR title LIKE ?)", [like, like]);
    for (const j of journals) results.push({ type: 'journal', id: j.id, title: j.title, date: j.journal_date, conversationId: j.id });
    const analyses = this.q('SELECT * FROM analysis_results WHERE content LIKE ? ORDER BY created_at DESC LIMIT 50', [like]);
    for (const a of analyses) results.push({ type: 'analysis', id: a.id, content: a.content.slice(0, 300), scopeType: a.scope_type, scopeId: a.scope_id, createdAt: a.created_at });
    return results;
  }

  /* ---------------- export / import / clear ---------------- */
  exportAll() {
    return {
      app: 'InnerTalk', version: 2, exportedAt: now(),
      settings: Object.fromEntries(this.q('SELECT * FROM settings').map(s => [s.key, s.value])),
      topics: this.q('SELECT * FROM topics'),
      conversations: this.q('SELECT * FROM conversations'),
      branches: this.q('SELECT * FROM branches'),
      messages: this.q('SELECT * FROM messages ORDER BY branch_id, position'),
      speakers: this.q('SELECT * FROM speakers ORDER BY sort_order, created_at'),
      annotations: this.q('SELECT * FROM annotations'),
      messageAnnotations: this.q('SELECT * FROM message_annotations'),
      analysisResults: this.q('SELECT * FROM analysis_results'),
      journalEntries: this.q('SELECT * FROM journal_entries'),
      attachments: this.q('SELECT * FROM attachments'),
      comments: this.q('SELECT * FROM message_comments ORDER BY created_at'),
      chapters: this.q('SELECT * FROM chapters ORDER BY created_at'),
    };
  }

  importAll(data) {
    if (!data || data.app !== 'InnerTalk') throw new Error('ملف نسخة احتياطية غير صالح');
    this.db.exec('PRAGMA foreign_keys=OFF;');
    for (const t of ['chapters','message_comments','attachments','message_annotations','analysis_results','messages','speakers','branches','journal_entries','conversations','topics','annotations','settings']) {
      this.run(`DELETE FROM ${t}`);
    }
    const ins = (table, cols, rows) => {
      for (const r of rows || []) {
        const vals = cols.map(c => {
          // Old (v1) backups have no is_spark and no comments/chapters at all:
          // sparks default to 0 instead of failing the NOT NULL constraint.
          if (r[c] === undefined || r[c] === null) {
            return (table === 'messages' && c === 'is_spark') ? 0 : null;
          }
          return r[c];
        });
        this.run(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`, vals);
      }
    };
    ins('topics', ['id','name','color','created_at'], data.topics);
    ins('annotations', ['id','name','name_ar','color','icon','description','is_default','created_at'], data.annotations);
    ins('conversations', ['id','title','topic_id','is_journal','journal_date','created_at','updated_at'], data.conversations);
    ins('branches', ['id','conversation_id','parent_branch_id','origin_message_id','title','kind','preset','created_at'], data.branches);
    // Speakers come before messages; v1/v2 backups have none, so the two
    // primaries are seeded with defaults (seedDefaults also re-adds them).
    ins('speakers', ['id','name','name_ar','color','is_primary','sort_order','created_at'],
      (data.speakers && data.speakers.length ? data.speakers : DEFAULT_SPEAKERS.map(s => ({
        id: s.id, name: s.name, name_ar: s.nameAr, color: s.color, is_primary: 1, sort_order: s.sortOrder, created_at: now(),
      }))).map(s => ({
        ...s,
        is_primary: s.is_primary ?? (s.id === 'me' || s.id === 'myself' ? 1 : 0),
        sort_order: s.sort_order ?? 0,
        created_at: s.created_at || now(),
      })));
    ins('messages', ['id','branch_id','sender','speaker_id','content','position','reply_to_id','is_spark','created_at','updated_at'],
      (data.messages || []).map(m => ({ ...m, speaker_id: m.speaker_id ?? m.speakerId ?? (m.sender === 'myself' ? 'myself' : 'me') })));
    ins('chapters', ['id','conversation_id','branch_id','start_message_id','title','created_at','updated_at'],
      (data.chapters || []).map(ch => ({
        ...ch,
        conversation_id: ch.conversation_id || (data.branches || []).find(b => b.id === ch.branch_id)?.conversation_id || null,
        updated_at: ch.updated_at || ch.created_at || now(),
      })));
    ins('message_comments', ['id','message_id','content','created_at','updated_at'], data.comments);
    ins('message_annotations', ['message_id','annotation_id'], data.messageAnnotations);
    ins('analysis_results', ['id','scope_type','scope_id','provider','content','created_at'], data.analysisResults);
    ins('journal_entries', ['date','conversation_id'], data.journalEntries);
    ins('attachments', ['id','message_id','kind','filename','stored_name','mime','size_bytes','created_at'], data.attachments);
    for (const [k, v] of Object.entries(data.settings || {})) {
      this.run('INSERT INTO settings(key,value) VALUES(?,?)', [k, String(v)]);
    }
    this.db.exec('PRAGMA foreign_keys=ON; PRAGMA foreign_key_check;');
    this.seedDefaults();
    this.persist();
    return true;
  }

  clearAll() {
    this.db.exec('PRAGMA foreign_keys=OFF;');
    for (const t of ['chapters','message_comments','attachments','message_annotations','analysis_results','messages','speakers','branches','journal_entries','conversations','topics','annotations','settings']) {
      this.run(`DELETE FROM ${t}`);
    }
    this.db.exec('PRAGMA foreign_keys=ON;');
    this.seedDefaults();
    this.persist();
    return true;
  }

  backupBytes() { return this.db ? Buffer.from(this.db.export()) : null; }
}

const METHODS = [
  'getBootstrap','createConversation','updateConversation','deleteConversation','getOrCreateJournal',
  'createTopic','updateTopic','deleteTopic','createBranch','renameBranch','deleteBranch',
  'addMessage','updateMessage','deleteMessage','moveMessage','toggleSpark',
  'createSpeaker','updateSpeaker','deleteSpeaker',
  'createComment','updateComment','deleteComment',
  'createChapter','renameChapter','deleteChapter',
  'createAnnotation','updateAnnotation',
  'deleteAnnotation','toggleMessageAnnotation','createAnalysis','deleteAnalysis','setSetting',
  'search','exportAll','importAll','clearAll',
];

module.exports = { InnerTalkDB, METHODS, DEFAULT_ANNOTATIONS, SCHEMA, MAX_SPEAKERS, DEFAULT_SPEAKERS };
