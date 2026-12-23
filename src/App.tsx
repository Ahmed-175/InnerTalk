import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, excerpt, fmtDate, todayLocal, type Bootstrap, type SearchHit } from './api';
import ConversationWorkspace from './Conversation';

type View = 'library' | 'conversations' | 'sparks' | 'topics' | 'journal' | 'annotations' | 'analysis' | 'search' | 'settings' | 'conversation';

const NAV: { id: View; ar: string; en: string; ico: string }[] = [
  { id: 'library', ar: 'المكتبة', en: 'Library', ico: '⌂' },
  { id: 'conversations', ar: 'محادثاتي', en: 'Conversations', ico: '❦' },
  { id: 'sparks', ar: 'الشرارات', en: 'Sparks', ico: '✦' },
  { id: 'topics', ar: 'الموضوعات', en: 'Topics', ico: '§' },
  { id: 'journal', ar: 'اليوميات', en: 'Journal', ico: '☀' },
  { id: 'annotations', ar: 'التصنيفات', en: 'Annotations', ico: '♞' },
  { id: 'analysis', ar: 'سجل التحليل', en: 'Analysis history', ico: '◉' },
  { id: 'search', ar: 'بحث', en: 'Search', ico: '⌕' },
  { id: 'settings', ar: 'الإعدادات', en: 'Settings', ico: '⚙' },
];

const MONTHS_AR = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const DOW_AR = ['السبت','الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة'];

export default function App() {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [error, setError] = useState('');
  const [view, setView] = useState<View>('library');
  const [openConvId, setOpenConvId] = useState<string>('');
  const [jumpBranchId, setJumpBranchId] = useState<string>('');
  const [jumpMessageId, setJumpMessageId] = useState<string>('');
  const [jumpSeed, setJumpSeed] = useState(0);
  const [toastMsg, setToastMsg] = useState('');
  const toastTimer = useRef<number | undefined>(undefined);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3400);
  }, []);

  const refresh = useCallback(async () => {
    const boot = await api.bootstrap();
    setData(boot);
    applySettings(boot.settings);
    return boot;
  }, []);

  const refreshVoid = useCallback(async () => { await refresh(); }, [refresh]);

  useEffect(() => {
    refresh().catch(e => setError(e instanceof Error ? e.message : String(e)));
  }, [refresh]);

  const lang = data?.settings.lang === 'en' ? 'en' : 'ar';
  const en = lang === 'en';

  function applySettings(s: Record<string, string>) {
    const size = Number(s.font_size || 22);
    document.documentElement.style.setProperty('--reader-size', `${size}px`);
    document.documentElement.dataset.theme = s.theme === 'dark' ? 'dark' : 'light';
    document.documentElement.lang = s.lang === 'en' ? 'en' : 'ar';
    document.documentElement.dir = s.lang === 'en' ? 'ltr' : 'rtl';
  }
  const set = async (key: string, value: string) => { await api.setSetting(key, value); await refresh(); };

  const openConversation = useCallback((id: string, branchId = '', messageId = '') => {
    setOpenConvId(id);
    setJumpBranchId(branchId);
    setJumpMessageId(messageId);
    setJumpSeed(n => n + 1);
    setView('conversation');
  }, []);

  const appliedHash = useRef(false);
  useEffect(() => {
    if (!data || appliedHash.current) return;
    appliedHash.current = true;
    const h = window.location.hash.replace('#/', '').replace('#', '');
    if (h.startsWith('c/')) {
      const parts = h.split('/');
      if (parts[1]) openConversation(parts[1], parts[2] || '', parts[3] || '');
    } else if (['library','conversations','sparks','topics','journal','annotations','analysis','search','settings'].includes(h)) {
      setView(h as View);
    }
  }, [data, openConversation]);

  const quickCreate = async () => {
    const id = await api.createConversation({ title: en ? 'New conversation' : 'محادثة جديدة', topicId: null });
    const boot = await refresh();
    if (!boot.conversations.some(c => c.id === id)) {
      toast(en ? 'The conversation could not be created. Please try again.' : 'تعذّر إنشاء المحادثة. حاول مرة أخرى.');
      return;
    }
    openConversation(id);
  };

  const openTodayJournal = async () => {
    const id = await api.getOrCreateJournal(todayLocal());
    await refresh();
    openConversation(id);
  };
  const openJournalDate = async (date: string) => {
    const id = await api.getOrCreateJournal(date);
    await refresh();
    openConversation(id);
  };

  if (error) {
    return (
      <div className="loading">
        <img src="./icon.png" alt="" />
        <p style={{ maxWidth: 480, textAlign: 'center', lineHeight: 2 }}>{error}</p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="loading">
        <img src="./icon.png" alt="" />
        <p>{en ? 'Opening your notebook…' : 'جارٍ فتح دفترك…'}</p>
      </div>
    );
  }

  const sidebarCollapsed = data.settings.sidebar_collapsed === '1';
  const toggleSidebar = async () => { await set('sidebar_collapsed', sidebarCollapsed ? '0' : '1'); };

  const openConv = data.conversations.find(c => c.id === openConvId);
  const todayId = data.journalEntries.find(j => j.date === todayLocal())?.conversation_id;
  const regular = data.conversations.filter(c => !c.is_journal);
  const journals = data.conversations.filter(c => c.is_journal);
  const sparkCount = data.conversations.reduce((n, c) => n + c.branches.reduce((m, b) => m + b.messages.filter(x => x.isSpark || x.is_spark).length, 0), 0);
  const msgCount = (c: typeof regular[number]) => c.branches.reduce((n, b) => n + b.messages.length, 0);
  const lastPreview = (c: typeof regular[number]) => {
    const main = c.branches.find(b => b.kind === 'main');
    const last = main?.messages[main.messages.length - 1];
    return last ? excerpt(last.content, 70) : en ? 'No messages yet.' : 'لا رسائل بعد.';
  };

  return (
    <div className={`app ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <img src="./icon.png" alt="InnerTalk" />
          <div className="brand-text">
            <div className="name">InnerTalk</div>
            <div className="sub">{en ? 'A notebook for thinking' : 'دفتر للتفكير والحوار مع النفس'}</div>
          </div>
        </div>

        <nav className="nav">
          {NAV.map(n => (
            <button
              key={n.id}
              title={en ? n.en : n.ar}
              className={view === n.id || (view === 'conversation' && n.id === 'conversations') ? 'active' : ''}
              onClick={() => setView(n.id)}
            >
              <span className="ico">{n.ico}</span>
              <span className="nav-lbl">{en ? n.en : n.ar}</span>
              {n.id === 'conversations' && <span className="count">{regular.length}</span>}
              {n.id === 'sparks' && <span className="count">{sparkCount}</span>}
              {n.id === 'journal' && <span className="count">{journals.length}</span>}
              {n.id === 'analysis' && <span className="count">{data.analysis.length}</span>}
            </button>
          ))}
        </nav>

        <button className="today-btn-side" title={en ? 'Journal' : 'اليوميات'} onClick={() => void openTodayJournal()}>
          {sidebarCollapsed ? '☀' : (todayId ? (en ? 'Open today’s journal' : 'افتح يوميات اليوم') : (en ? 'Start a new day' : 'ابدأ يومًا جديدًا'))}
        </button>
        <button className="new-conv-side" title={en ? 'New conversation' : 'محادثة جديدة'} onClick={() => void quickCreate()}>
          {sidebarCollapsed ? '+' : `+ ${en ? 'New conversation' : 'محادثة جديدة'}`}
        </button>
        <button
          className="sidebar-toggle"
          onClick={() => void toggleSidebar()}
          title={sidebarCollapsed ? (en ? 'Expand sidebar' : 'توسيع الشريط') : (en ? 'Collapse sidebar' : 'طيّ الشريط')}
          aria-label={sidebarCollapsed ? (en ? 'Expand sidebar' : 'توسيع الشريط') : (en ? 'Collapse sidebar' : 'طيّ الشريط')}
        >
          <span className="toggle-arrow">{sidebarCollapsed ? (en ? '»' : '«') : (en ? '«' : '»')}</span>
          {!sidebarCollapsed && <span>{en ? 'Collapse sidebar' : 'طيّ الشريط'}</span>}
        </button>

        <div className="foot">
          {en ? 'Everything stays on this device. No account, no cloud.' : 'كل شيء يبقى على هذا الجهاز. لا حسابات، لا سحابة.'}
        </div>
      </aside>

      <main className="main">
        {view === 'conversation' && openConv ? (
          <ConversationWorkspace
            key={`${openConv.id}:${jumpSeed}`}
            conv={openConv} data={data} lang={lang} refresh={refreshVoid} toast={toast}
            openConversation={openConversation} initialBranchId={jumpBranchId || undefined}
            initialMessageId={jumpMessageId || undefined}
          />
        ) : view === 'library' ? (
          <LibraryView
            en={en} regular={regular} journals={journals} topics={data.topics} todayId={todayId}
            quickCreate={quickCreate}
            openConversation={openConversation} openTodayJournal={openTodayJournal}
            msgCount={msgCount} lastPreview={lastPreview} goJournal={() => setView('journal')}
          />
        ) : view === 'conversations' ? (
          <ConversationsView en={en} list={regular} refresh={refreshVoid} toast={toast} quickCreate={quickCreate} openConversation={openConversation}
            msgCount={msgCount} lastPreview={lastPreview} topics={data.topics} />
        ) : view === 'sparks' ? (
          <SparksView en={en} data={data} openConversation={openConversation} refresh={refreshVoid} toast={toast} />
        ) : view === 'topics' ? (
          <TopicsView en={en} data={data} refresh={refreshVoid} toast={toast} openConversation={openConversation} />
        ) : view === 'journal' ? (
          <JournalView en={en} data={data} openJournalDate={openJournalDate} openTodayJournal={openTodayJournal} openConversation={openConversation} />
        ) : view === 'annotations' ? (
          <AnnotationsView en={en} data={data} refresh={refreshVoid} toast={toast} />
        ) : view === 'analysis' ? (
          <AnalysisHistoryView en={en} data={data} openConversation={openConversation} refresh={refreshVoid} toast={toast} />
        ) : view === 'search' ? (
          <SearchView en={en} data={data} openConversation={openConversation} goAnalysis={() => setView('analysis')} />
        ) : view === 'settings' ? (
          <SettingsView en={en} data={data} set={set} refresh={refreshVoid} toast={toast} />
        ) : (
          <div className="page"><div className="empty"><div className="big">{en ? 'Conversation not found.' : 'المحادثة غير موجودة.'}</div></div></div>
        )}
      </main>

      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </div>
  );
}

/* ================= Library ================= */
function LibraryView(p: {
  en: boolean; regular: Bootstrap['conversations']; journals: Bootstrap['conversations']; topics: Bootstrap['topics'];
  todayId?: string; quickCreate: () => Promise<void>; openConversation: (id: string) => void; openTodayJournal: () => void; goJournal: () => void;
  msgCount: (c: Bootstrap['conversations'][number]) => number;
  lastPreview: (c: Bootstrap['conversations'][number]) => string;
}) {
  const { en } = p;
  return (
    <div className="page">
      <div className="eyebrow">{fmtDate(todayLocal())}</div>
      <h1 className="page-title">{en ? 'Your library' : 'المكتبة'}</h1>
      <p className="page-lead">
        {en ? 'A quiet place to think, question yourself, and explore an idea down every branch it deserves.'
          : 'مكان هادئ للتفكير، ومساءلة النفس، واستكشاف كل فكرة في الفرع الذي تستحقه.'}
      </p>

      <div className="journal-cta">
        <div>
          <h2>{p.todayId ? (en ? 'Today’s journal is open' : 'يوميات اليوم مفتوحة') : (en ? 'Start a new day' : 'ابدأ يومًا جديدًا')}</h2>
          <p>{en ? 'One entry per day — conversations, branches, labels and analysis, all in one place.' : 'مدخل واحد لكل يوم — محادثات وفروع وتصنيفات وتحليل، في مكان واحد.'}</p>
        </div>
        <button className="btn primary" onClick={() => void p.openTodayJournal()}>
          {p.todayId ? (en ? 'Open today’s entry' : 'افتح مدخل اليوم') : (en ? 'Start today’s journal' : 'ابدأ يوميات اليوم')}
        </button>
      </div>

      <div className="section-head">
        <h2>{en ? 'Recent conversations' : 'أحدث المحادثات'}</h2>
        <span style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <span className="hint">{en ? 'In the main line, untouched by branches' : 'في الخط الرئيسي، بعيدًا عن الفروع'}</span>
          <button className="btn small primary" onClick={() => void p.quickCreate()}>+ {en ? 'New conversation' : 'محادثة جديدة'}</button>
        </span>
      </div>
      {p.regular.length === 0 ? (
        <div className="empty"><div className="big">{en ? 'Nothing here yet.' : 'لا شيء هنا بعد.'}</div>{en ? 'Create your first conversation from the Conversations tab.' : 'أنشئ أول محادثة من تبويب «محادثاتي».'}</div>
      ) : (
        <div className="row-list">
          {p.regular.slice(0, 8).map(c => (
            <button key={c.id} className="row-item" onClick={() => p.openConversation(c.id)}>
              <span className="t">{c.title}</span>
              <span className="preview" dir="auto">{p.lastPreview(c)}</span>
              <span className="meta">{p.msgCount(c)} {en ? 'messages' : 'رسالة'} · {fmtDate(c.updated_at)}</span>
            </button>
          ))}
        </div>
      )}

      {p.journals.length > 0 && (
        <>
          <div className="section-head"><h2>{en ? 'From the journal' : 'من اليوميات'}</h2></div>
          <div className="row-list">
            {p.journals.slice(0, 5).map(c => (
              <button key={c.id} className="row-item" onClick={() => p.openConversation(c.id)}>
                <span className="t">{c.title}</span>
                <span className="meta">{p.msgCount(c)} {en ? 'messages' : 'رسالة'}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {p.topics.length > 0 && (
        <>
          <div className="section-head"><h2>{en ? 'Topics' : 'الموضوعات'}</h2></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {p.topics.map(t => (
              <span key={t.id} className="chip"><span className="dot" style={{ background: t.color }} />{t.name}</span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ================= Conversations ================= */
function ConversationsView(p: {
  en: boolean; list: Bootstrap['conversations']; topics: Bootstrap['topics'];
  refresh: () => Promise<void>; toast: (m: string) => void; quickCreate: () => Promise<void>; openConversation: (id: string) => void;
  msgCount: (c: Bootstrap['conversations'][number]) => number;
  lastPreview: (c: Bootstrap['conversations'][number]) => string;
}) {
  const [title, setTitle] = useState('');
  const [topicId, setTopicId] = useState('');
  const { en } = p;
  const create = async () => {
    const finalTitle = title.trim() || (en ? 'New conversation' : 'محادثة جديدة');
    const id = await api.createConversation({ title: finalTitle, topicId: topicId || null });
    setTitle(''); setTopicId('');
    await p.refresh();
    p.openConversation(id);
  };
  return (
    <div className="page">
      <div className="eyebrow">{en ? 'CONVERSATIONS' : 'المحادثات'}</div>
      <h1 className="page-title">{en ? 'Conversations' : 'محادثاتي'}</h1>
      <p className="page-lead">{en ? 'Write freely in the main line. Branch any message to explore it — the original stays untouched.' : 'اكتب بحرية في الخط الرئيسي. تفرّع من أي رسالة لاستكشافها — والأصل يبقى كما هو.'}</p>

      <div className="inline-form" style={{ marginTop: 30 }}>
        <input className="input" dir="auto" style={{ flex: '2 1 300px' }} value={title} onChange={e => setTitle(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') void create(); }}
          placeholder={en ? 'Title of a new conversation…' : 'عنوان محادثة جديدة…'} />
        <select className="input" style={{ flex: '1 1 170px' }} value={topicId} onChange={e => setTopicId(e.target.value)}>
          <option value="">{en ? 'No topic' : 'بدون موضوع'}</option>
          {p.topics.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <button className="btn primary" onClick={() => void create()}>{en ? 'New conversation' : 'محادثة جديدة'}</button>
        <button className="btn" onClick={() => void p.quickCreate()}>+ {en ? 'Untitled, right away' : 'بدون عنوان، فورًا'}</button>
      </div>

      <div style={{ marginTop: 30 }}>
        {p.list.length === 0 ? (
          <div className="empty"><div className="big">{en ? 'No conversations yet.' : 'لا محادثات بعد.'}</div></div>
        ) : (
          <div className="row-list">
            {p.list.map(c => (
              <div key={c.id} className="row-item" style={{ cursor: 'default' }}>
                <button style={{ textAlign: 'start', flex: 1, minWidth: 0 }} onClick={() => p.openConversation(c.id)}>
                  <div className="t">{c.title}</div>
                  <div className="preview" dir="auto">{p.lastPreview(c)}</div>
                </button>
                <span className="meta">{p.msgCount(c)} {en ? 'messages' : 'رسالة'} · {c.branches.length} {en ? 'branch(es)' : 'فرع'} · {fmtDate(c.updated_at)}</span>
                <button className="btn small ghost danger" onClick={async () => {
                  if (window.confirm(en ? `Delete “${c.title}” and all its branches?` : `حذف «${c.title}» مع كل فروعها؟`)) {
                    await api.deleteConversation(c.id); await p.refresh(); p.toast(en ? 'Deleted.' : 'تم الحذف.');
                  }
                }}>{en ? 'Delete' : 'حذف'}</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ================= Sparks ================= */
function SparksView(p: { en: boolean; data: Bootstrap; openConversation: (id: string, b?: string, m?: string) => void; refresh: () => Promise<void>; toast: (m: string) => void }) {
  const { en } = p;
  const sparks = useMemo(() => {
    const out: { convId: string; convTitle: string; branchId: string; branchTitle: string; branchKind: string; msg: Bootstrap['conversations'][number]['branches'][number]['messages'][number] }[] = [];
    for (const c of p.data.conversations) for (const b of c.branches) for (const m of b.messages) {
      if (m.isSpark || m.is_spark) out.push({ convId: c.id, convTitle: c.title, branchId: b.id, branchTitle: b.title, branchKind: b.kind, msg: m });
    }
    return out.sort((a, b) => (b.msg.updated_at || '').localeCompare(a.msg.updated_at || ''));
  }, [p.data]);

  return (
    <div className="page">
      <div className="eyebrow">✦ {en ? 'SPARKS' : 'الشرارات'}</div>
      <h1 className="page-title">{en ? 'Sparks' : 'الشرارات'}</h1>
      <p className="page-lead">{en ? 'Important ideas you marked to revisit — across every conversation and branch. Select one to go straight to its original message.' : 'أفكار مهمة وسمتها لتعود إليها — عبر كل المحادثات والفروع. اختر واحدة لتنتقل مباشرة إلى رسالتها الأصلية.'}</p>
      {sparks.length === 0 ? (
        <div style={{ marginTop: 30 }} className="empty"><div className="big">{en ? 'No Sparks yet.' : 'لا شرارات بعد.'}</div>{en ? 'Right-click any message and choose “Add Spark” — it will glow gold here and in its conversation.' : 'انقر بزر الفأرة الأيمن على أي رسالة واختر «إضافة شرارة» — ستظهر هنا وفي محادثتها بلون ذهبي.'}</div>
      ) : (
        <div className="row-list" style={{ marginTop: 28 }}>
          {sparks.map(s => (
            <div key={s.msg.id} className="row-item spark-row">
              <span className="spark-badge">✦</span>
              <button style={{ textAlign: 'start', flex: 1, minWidth: 0 }} onClick={() => p.openConversation(s.convId, s.branchId, s.msg.id)}>
                <div className="preview" dir="auto" style={{ whiteSpace: 'normal', fontSize: 16.5, color: 'var(--ink)' }}>{excerpt(s.msg.content.replace(/\s+/g, ' '), 160) || (en ? '(attachment)' : '(مرفق)')}</div>
                <div className="meta" style={{ marginTop: 4 }}>
                  {s.convTitle} · {s.branchKind === 'main' ? (en ? 'Main line' : 'الخط الرئيسي') : s.branchTitle} · {s.msg.sender === 'me' ? (en ? 'Me' : 'أنا') : en ? 'Myself' : 'ذاتي'} · {fmtDate(s.msg.updated_at)}
                  {(s.msg.comments?.length || 0) > 0 && <> · 💬 {s.msg.comments!.length}</>}
                </div>
              </button>
              <button className="btn small ghost spark-remove" title={en ? 'Remove Spark' : 'إزالة الشرارة'} onClick={async () => { await api.toggleSpark(s.msg.id); await p.refresh(); p.toast(en ? 'Spark removed.' : 'أُزيلت الشرارة.'); }}>
                {en ? 'Remove ✦' : 'إزالة ✦'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ================= Topics ================= */
function TopicsView(p: { en: boolean; data: Bootstrap; refresh: () => Promise<void>; toast: (m: string) => void; openConversation: (id: string) => void }) {
  const { en } = p;
  const [name, setName] = useState('');
  const [color, setColor] = useState('#66704c');
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('#66704c');
  return (
    <div className="page">
      <div className="eyebrow">{en ? 'TOPICS' : 'الموضوعات'}</div>
      <h1 className="page-title">{en ? 'Topics' : 'الموضوعات'}</h1>
      <p className="page-lead">{en ? 'Group conversations into themes you care about.' : 'نظّم محادثاتك في موضوعات تهمّك.'}</p>

      <div className="inline-form" style={{ marginTop: 28 }}>
        <input className="input" dir="auto" style={{ flex: '2 1 260px' }} value={name} onChange={e => setName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && name.trim()) { void api.createTopic({ name: name.trim(), color }).then(async () => { setName(''); await p.refresh(); }); } }}
          placeholder={en ? 'New topic name…' : 'اسم موضوع جديد…'} />
        <input type="color" value={color} onChange={e => setColor(e.target.value)} aria-label={en ? 'Color' : 'اللون'} />
        <button className="btn primary" disabled={!name.trim()} onClick={async () => { await api.createTopic({ name: name.trim(), color }); setName(''); await p.refresh(); }}>
          {en ? 'Add topic' : 'إضافة موضوع'}
        </button>
      </div>

      <div style={{ marginTop: 26 }}>
        {p.data.topics.map(t => {
          const convs = p.data.conversations.filter(c => c.topic_id === t.id);
          return (
            <div key={t.id} style={{ borderBottom: '1px solid var(--line)', padding: '20px 2px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <span className="dot" style={{ width: 12, height: 12, borderRadius: '50%', background: t.color }} />
                <span style={{ fontSize: 21, fontWeight: 700 }}>{t.name}</span>
                <span style={{ color: 'var(--muted)', fontSize: 13.5 }}>{convs.length} {en ? 'conversation(s)' : 'محادثة'}</span>
                <span style={{ marginInlineStart: 'auto', display: 'flex', gap: 8 }}>
                  <button className="btn small" onClick={() => { setEditing(t.id); setEditName(t.name); setEditColor(t.color); }}>{en ? 'Edit' : 'تعديل'}</button>
                  <button className="btn small ghost danger" onClick={async () => {
                    if (window.confirm(en ? `Delete topic “${t.name}”? Conversations stay, without a topic.` : `حذف موضوع «${t.name}»؟ ستبقى المحادثات بدون موضوع.`)) {
                      await api.deleteTopic(t.id); await p.refresh();
                    }
                  }}>{en ? 'Delete' : 'حذف'}</button>
                </span>
              </div>
              {editing === t.id && (
                <div className="inline-form" style={{ marginTop: 14 }}>
                  <input className="input" dir="auto" style={{ flex: '2 1 240px' }} value={editName} onChange={e => setEditName(e.target.value)} />
                  <input type="color" value={editColor} onChange={e => setEditColor(e.target.value)} />
                  <button className="btn small primary" onClick={async () => { await api.updateTopic({ id: t.id, name: editName.trim() || t.name, color: editColor }); setEditing(null); await p.refresh(); }}>
                    {en ? 'Save' : 'حفظ'}
                  </button>
                </div>
              )}
              {convs.length > 0 && (
                <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {convs.map(c => (
                    <button key={c.id} onClick={() => p.openConversation(c.id)} style={{ textAlign: 'start', padding: '6px 8px', borderRadius: 8, fontSize: 16 }}>
                      {c.is_journal ? '☀ ' : ''}{c.title} <span style={{ color: 'var(--faint)', fontSize: 13 }}>· {fmtDate(c.updated_at)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ================= Journal ================= */
function JournalView(p: { en: boolean; data: Bootstrap; openJournalDate: (d: string) => Promise<void>; openTodayJournal: () => void; openConversation: (id: string) => void }) {
  const { en } = p;
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const has = new Set(p.data.journalEntries.map(j => j.date));
  const today = todayLocal();
  const first = new Date(ym.y, ym.m, 1);
  // Saturday-first week (matches Arabic calendars): JS getDay: Sun=0..Sat=6 → offset
  const offset = (first.getDay() + 1) % 7;
  const daysInMonth = new Date(ym.y, ym.m + 1, 0).getDate();
  const cells: string[] = [];
  for (let i = 0; i < offset; i++) {
    const d = new Date(ym.y, ym.m, 1 - (offset - i));
    cells.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  for (let d = 1; d <= daysInMonth; d++) cells.push(`${ym.y}-${String(ym.m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7 !== 0) {
    const last = new Date(`${cells[cells.length - 1]}T12:00:00`);
    last.setDate(last.getDate() + 1);
    cells.push(`${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`);
  }
  const shift = (dir: number) => setYm(({ y, m }) => {
    const d = new Date(y, m + dir, 1);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const entries = p.data.conversations.filter(c => c.is_journal).sort((a, b) => (a.journal_date || '').localeCompare(b.journal_date || '')).reverse();

  return (
    <div className="page">
      <div className="eyebrow">{en ? 'JOURNAL · اليوميات' : 'اليوميات'}</div>
      <h1 className="page-title">{en ? 'Journal' : 'اليوميات'}</h1>
      <p className="page-lead">{en ? 'One entry per day. Click any day to open or create it — previous days stay exactly as you left them.' : 'مدخل واحد لكل يوم. انقر أي يوم لفتحه أو إنشائه — والأيام السابقة تبقى كما تركتها.'}</p>

      <div className="journal-cta">
        <div>
          <h2>{en ? 'Start a new day' : 'ابدأ يومًا جديدًا'}</h2>
          <p>{fmtDate(today)}</p>
        </div>
        <button className="btn primary" onClick={() => void p.openTodayJournal()}>
          {has.has(today) ? (en ? 'Open today’s entry' : 'افتح مدخل اليوم') : (en ? 'Start today’s entry' : 'ابدأ مدخل اليوم')}
        </button>
      </div>

      <div className="cal">
        <div className="cal-head">
          <button className="btn small" onClick={() => shift(1)} aria-label="next">›</button>
          <h3>{en ? `${MONTHS_AR[ym.m]} ${ym.y}` : `${MONTHS_AR[ym.m]} ${ym.y}`}</h3>
          <button className="btn small" onClick={() => shift(-1)} aria-label="prev">‹</button>
        </div>
        <div className="cal-grid">
          {DOW_AR.map(d => <div key={d} className="cal-dow">{d}</div>)}
          {cells.map((ds, i) => {
            const inMonth = Number(ds.slice(5, 7)) === ym.m + 1;
            return (
              <button
                key={`${ds}-${i}`}
                className={`cal-day ${has.has(ds) ? 'has' : ''} ${ds === today ? 'today' : ''} ${inMonth ? '' : 'other'}`}
                onClick={() => void p.openJournalDate(ds)}
                title={fmtDate(ds)}
              >
                {Number(ds.slice(8, 10))}
              </button>
            );
          })}
        </div>
      </div>

      <div className="section-head"><h2>{en ? 'Previous entries' : 'المداخل السابقة'}</h2></div>
      {entries.length === 0 ? (
        <div className="empty"><div className="big">{en ? 'No journal entries yet.' : 'لا مداخل في اليوميات بعد.'}</div></div>
      ) : (
        <div className="row-list">
          {entries.map(c => (
            <button key={c.id} className="row-item" onClick={() => p.openConversation(c.id)}>
              <span className="t">{c.journal_date ? fmtDate(c.journal_date) : c.title}</span>
              <span className="preview">{c.branches.reduce((n, b) => n + b.messages.length, 0)} {en ? 'messages' : 'رسالة'}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ================= Annotations ================= */
function AnnotationsView(p: { en: boolean; data: Bootstrap; refresh: () => Promise<void>; toast: (m: string) => void }) {
  const { en } = p;
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [color, setColor] = useState('#66704c');
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editColor, setEditColor] = useState('#66704c');
  const usage = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of p.data.conversations) for (const b of c.branches) for (const msg of b.messages)
      for (const a of msg.annotationIds) m.set(a, (m.get(a) || 0) + 1);
    return m;
  }, [p.data]);

  return (
    <div className="page">
      <div className="eyebrow">{en ? 'ANNOTATIONS · ♞' : 'التصنيفات · ♞'}</div>
      <h1 className="page-title">{en ? 'Annotations' : 'التصنيفات'}</h1>
      <p className="page-lead">
        {en ? 'Chess-inspired evaluations for individual messages. A message can carry several labels at once — create your own words and colors.'
          : 'تقييمات مستوحاة من الشطرنج لكل رسالة. يمكن للرسالة أن تحمل عدة تصنيفات معًا — أنشئ كلماتك وألوانك الخاصة.'}
      </p>

      <div className="inline-form" style={{ marginTop: 28 }}>
        <input className="input" dir="auto" style={{ flex: '2 1 260px' }} value={name} onChange={e => setName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && name.trim()) void api.createAnnotation({ name: name.trim(), color, description: desc.trim() || null }).then(() => { setName(''); setDesc(''); return p.refresh(); }); }}
          placeholder={en ? 'New label name…' : 'اسم تصنيف جديد…'} />
        <input className="input" dir="auto" style={{ flex: '2 1 260px' }} value={desc} onChange={e => setDesc(e.target.value)}
          placeholder={en ? 'Optional description…' : 'وصف اختياري…'} />
        <input type="color" value={color} onChange={e => setColor(e.target.value)} aria-label={en ? 'Color' : 'اللون'} />
        <button className="btn primary" disabled={!name.trim()} onClick={async () => { await api.createAnnotation({ name: name.trim(), color, description: desc.trim() || null }); setName(''); setDesc(''); await p.refresh(); }}>
          {en ? 'Add label' : 'إضافة تصنيف'}
        </button>
      </div>

      <div className="ann-grid">
        {p.data.annotations.map(a => (
          <div key={a.id} className="ann-card">
            <div className="top">
              {a.icon ? <img src={`./${a.icon}`} alt="" /> : <span style={{ width: 14, height: 14, borderRadius: '50%', background: a.color, flexShrink: 0 }} />}
              <span>
                <span className="nm">{en ? a.name : a.name_ar || a.name}</span>
                {!en && a.name_ar && <div className="nm-ar">{a.name}</div>}
                {en && a.name_ar && <div className="nm-ar">{a.name_ar}</div>}
              </span>
            </div>
            {a.description && <div className="desc" dir="auto">{a.description}</div>}
            <div className="cnt">{usage.get(a.id) || 0} {en ? 'message(s) labeled' : 'رسالة مُصنّفة'} · {a.is_default || a.isDefault ? (en ? 'default' : 'افتراضي') : (en ? 'custom' : 'مخصص')}</div>
            {editing === a.id ? (
              <div style={{ marginTop: 12 }}>
                <input className="input" dir="auto" value={editName} onChange={e => setEditName(e.target.value)} style={{ marginBottom: 8 }} />
                <input className="input" dir="auto" value={editDesc} onChange={e => setEditDesc(e.target.value)} style={{ marginBottom: 8 }}
                  placeholder={en ? 'Description (optional)' : 'الوصف (اختياري)'} />
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="color" value={editColor} onChange={e => setEditColor(e.target.value)} />
                  <button className="btn small primary" onClick={async () => { await api.updateAnnotation({ id: a.id, name: editName.trim() || a.name, color: editColor, description: editDesc }); setEditing(null); await p.refresh(); }}>
                    {en ? 'Save' : 'حفظ'}
                  </button>
                  <button className="btn small" onClick={() => setEditing(null)}>{en ? 'Cancel' : 'إلغاء'}</button>
                </div>
              </div>
            ) : (
              <div className="acts">
                <button className="btn small" onClick={() => { setEditing(a.id); setEditName(en ? a.name : a.name_ar || a.name); setEditDesc(a.description || ''); setEditColor(a.color); }}>
                  {en ? 'Rename / recolor' : 'إعادة تسمية وتغيير اللون'}
                </button>
                <button className="btn small ghost danger" onClick={async () => {
                  if (window.confirm(en ? `Delete label “${a.name}”? It will be removed from all messages.` : `حذف تصنيف «${a.name_ar || a.name}»؟ سيُزال من كل الرسائل.`)) {
                    await api.deleteAnnotation(a.id); await p.refresh(); p.toast(en ? 'Label deleted.' : 'حُذف التصنيف.');
                  }
                }}>{en ? 'Delete' : 'حذف'}</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ================= Analysis history ================= */
function AnalysisHistoryView(p: { en: boolean; data: Bootstrap; openConversation: (id: string, b?: string, m?: string) => void; refresh: () => Promise<void>; toast: (m: string) => void }) {
  const { en } = p;
  const scopeLabel = (a: Bootstrap['analysis'][number]) => {
    if (a.scope_type === 'conversation') return p.data.conversations.find(c => c.id === a.scope_id)?.title || '';
    if (a.scope_type === 'branch') {
      for (const c of p.data.conversations) { const b = c.branches.find(x => x.id === a.scope_id); if (b) return `${c.title} — ${b.title}`; }
    }
    for (const c of p.data.conversations) for (const b of c.branches) {
      const m = b.messages.find(x => x.id === a.scope_id);
      if (m) return `${c.title} — «${excerpt(m.content, 50)}»`;
    }
    return '';
  };
  const openFor = (a: Bootstrap['analysis'][number]) => {
    if (a.scope_type !== 'message') {
      const convId = a.scope_type === 'conversation' ? a.scope_id : p.data.conversations.find(c => c.branches.some(b => b.id === a.scope_id))?.id;
      if (convId) p.openConversation(convId, a.scope_type === 'branch' ? a.scope_id : '');
      return;
    }
    for (const c of p.data.conversations) for (const b of c.branches)
      if (b.messages.some(x => x.id === a.scope_id)) { p.openConversation(c.id, b.id, a.scope_id); return; }
  };
  return (
    <div className="page">
      <div className="eyebrow">{en ? 'ANALYSIS HISTORY' : 'سجل التحليل'}</div>
      <h1 className="page-title">{en ? 'Analysis history' : 'سجل التحليل'}</h1>
      <p className="page-lead">{en ? 'Saved independently of your writing. Analysis never modifies a single message.' : 'محفوظ بشكل مستقل عن كتابتك. التحليل لا يغيّر أي رسالة أبدًا.'}</p>
      {p.data.analysis.length === 0 ? (
        <div className="empty"><div className="big">{en ? 'No analyses yet.' : 'لا تحليلات بعد.'}</div>
          {en ? 'Open a conversation and choose “Analyze”, or write your own below a branch.' : 'افتح محادثة واختر «تحليل»، أو اكتب تحليلك الخاص أسفل أي فرع.'}</div>
      ) : (
        <div style={{ marginTop: 24 }}>
          {p.data.analysis.map(a => (
            <div key={a.id} className="analysis-box">
              <h4>{a.scope_type === 'message' ? (en ? 'Message analysis' : 'تحليل رسالة') : a.scope_type === 'branch' ? (en ? 'Branch analysis' : 'تحليل فرع') : (en ? 'Conversation analysis' : 'تحليل محادثة')} — {scopeLabel(a)}</h4>
              <div className="meta">{a.provider} · {fmtDate(a.created_at)}</div>
              <div className="body" dir="auto">{a.content}</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button className="btn small" onClick={() => openFor(a)}>{en ? 'Open source' : 'فتح المصدر'}</button>
                <button className="btn small ghost danger" onClick={async () => { await api.deleteAnalysis(a.id); await p.refresh(); }}>{en ? 'Delete' : 'حذف'}</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ================= Search ================= */
function SearchView(p: { en: boolean; data: Bootstrap; openConversation: (id: string, b?: string, m?: string) => void; goAnalysis: () => void }) {
  const { en } = p;
  const [q, setQ] = useState('');
  const [topicId, setTopicId] = useState('');
  const [annId, setAnnId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [hits, setHits] = useState<SearchHit[] | null>(null);

  const run = async () => {
    const r = await api.search({ q: q.trim(), topicId: topicId || null, annotationId: annId || null, from: from || null, to: to || null });
    setHits(r);
  };
  const kindLabel: Record<string, string> = {
    message: en ? 'MESSAGE' : 'رسالة', conversation: en ? 'CONVERSATION' : 'محادثة',
    branch: en ? 'BRANCH' : 'فرع', journal: en ? 'JOURNAL' : 'يوميات', analysis: en ? 'ANALYSIS' : 'تحليل',
  };
  const open = (h: SearchHit) => {
    if (h.type === 'analysis') { p.goAnalysis(); return; }
    if (h.conversationId) p.openConversation(h.conversationId, h.branchId || '', h.type === 'message' ? h.id : '');
  };
  return (
    <div className="page">
      <div className="eyebrow">{en ? 'SEARCH' : 'بحث'}</div>
      <h1 className="page-title">{en ? 'Search everything' : 'ابحث في كل شيء'}</h1>
      <p className="page-lead">{en ? 'Across messages, conversations, branches, journal entries, labels and saved analyses.' : 'في الرسائل والمحادثات والفروع واليوميات والتصنيفات والتحليلات المحفوظة.'}</p>

      <div style={{ marginTop: 28 }}>
        <input className="input" dir="auto" value={q} onChange={e => setQ(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') void run(); }}
          placeholder={en ? 'Type to search…' : 'اكتب للبحث…'} style={{ fontSize: 18, padding: '13px 16px' }} />
      </div>
      <div className="search-filters">
        <select className="input" value={topicId} onChange={e => setTopicId(e.target.value)}>
          <option value="">{en ? 'All topics' : 'كل الموضوعات'}</option>
          {p.data.topics.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select className="input" value={annId} onChange={e => setAnnId(e.target.value)}>
          <option value="">{en ? 'Any label' : 'أي تصنيف'}</option>
          {p.data.annotations.map(a => <option key={a.id} value={a.id}>{en ? a.name : a.name_ar || a.name}</option>)}
        </select>
        <input className="input" type="date" value={from} onChange={e => setFrom(e.target.value)} aria-label="from" />
        <input className="input" type="date" value={to} onChange={e => setTo(e.target.value)} aria-label="to" />
      </div>
      <button className="btn primary" style={{ marginTop: 16 }} onClick={() => void run()}>{en ? 'Search' : 'ابحث'}</button>

      {hits && (
        <div style={{ marginTop: 28 }}>
          <p style={{ color: 'var(--muted)', fontSize: 14.5, marginBottom: 8 }}>{hits.length} {en ? 'result(s)' : 'نتيجة'}</p>
          {hits.length === 0
            ? <div className="empty"><div className="big">{en ? 'Nothing matched.' : 'لا نتائج مطابقة.'}</div></div>
            : hits.map(h => (
              <button key={`${h.type}-${h.id}`} className="hit" onClick={() => open(h)}>
                <div className="hk">{kindLabel[h.type] || h.type}{h.conversationTitle ? ` · ${h.conversationTitle}` : ''}{h.branchTitle ? ` · ${h.branchTitle}` : ''}</div>
                <div className="ht" dir="auto">{h.title || excerpt(h.content || '', 90)}</div>
                {h.content && h.title && <div className="hb" dir="auto">{excerpt(h.content, 160)}</div>}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

/* ================= Settings ================= */
function SettingsView(p: { en: boolean; data: Bootstrap; set: (k: string, v: string) => Promise<void>; refresh: () => Promise<void>; toast: (m: string) => void }) {
  const { en } = p;
  const s = p.data.settings;
  const [fontSize, setFontSize] = useState(Number(s.font_size || 22));
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setFontSize(Number(s.font_size || 22));
  }, [s.font_size]);

  const exportJson = async () => {
    const data = await api.exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `innertalk-export-${todayLocal()}.json`; a.click();
    URL.revokeObjectURL(url);
    p.toast(en ? 'Exported.' : 'تم التصدير.');
  };
  const importJson = async (f: File) => {
    try {
      const parsed = JSON.parse(await f.text());
      await api.importAll(parsed);
      await p.refresh();
      p.toast(en ? 'Restored. Welcome back.' : 'تمت الاستعادة. أهلًا بعودتك.');
    } catch (e) {
      p.toast(`${en ? 'Import failed:' : 'فشل الاستيراد:'} ${e instanceof Error ? e.message : e}`);
    }
  };

  return (
    <div className="page">
      <div className="eyebrow">{en ? 'SETTINGS' : 'الإعدادات'}</div>
      <h1 className="page-title">{en ? 'Settings' : 'الإعدادات'}</h1>
      <p className="page-lead">{en ? 'Comfort first. Everything is stored only on this device.' : 'الراحة أولًا. كل شيء يُحفظ على هذا الجهاز فقط.'}</p>

      <div className="settings-group" style={{ marginTop: 36 }}>
        <h2>{en ? 'Reading' : 'القراءة'}</h2>
        <p>{en ? 'Tuned for long writing sessions in Arabic and English.' : 'مُعايَر لجلسات كتابة طويلة بالعربية والإنجليزية.'}</p>
        <div className="setting-row">
          <div><div className="lbl">{en ? 'Message font size' : 'حجم خط الرسائل'} — {fontSize}px</div>
            <div className="desc">{en ? 'Adjusts reading size everywhere, instantly.' : 'يغيّر حجم القراءة في كل مكان فورًا.'}</div></div>
          <input type="range" min={18} max={28} step={1} value={fontSize}
            onChange={e => { const v = Number(e.target.value); setFontSize(v); document.documentElement.style.setProperty('--reader-size', `${v}px`); }}
            onMouseUp={async () => { await p.set('font_size', String(fontSize)); }}
            onTouchEnd={async () => { await p.set('font_size', String(fontSize)); }} />
        </div>
        <div className="setting-row">
          <div><div className="lbl">{en ? 'Appearance' : 'المظهر'}</div>
            <div className="desc">{en ? 'Light is warm paper; dark is warm charcoal.' : 'النور ورق دافئ؛ والظلام فحم دافئ.'}</div></div>
          <select className="input" style={{ width: 170 }} value={s.theme || 'light'} onChange={e => void p.set('theme', e.target.value)}>
            <option value="light">{en ? 'Light' : 'فاتح'}</option>
            <option value="dark">{en ? 'Dark' : 'داكن'}</option>
          </select>
        </div>
        <div className="setting-row">
          <div><div className="lbl">{en ? 'Interface language' : 'لغة الواجهة'}</div>
            <div className="desc">{en ? 'Arabic is the primary language; English flips the layout to LTR.' : 'العربية هي اللغة الأساسية؛ والإنجليزية تعكس الاتجاه إلى LTR.'}</div></div>
          <select className="input" style={{ width: 170 }} value={s.lang || 'ar'} onChange={e => void p.set('lang', e.target.value)}>
            <option value="ar">العربية</option>
            <option value="en">English</option>
          </select>
        </div>
      </div>

      <div className="settings-group">
        <h2>{en ? 'Your data' : 'بياناتك'}</h2>
        <p>{en ? 'You own everything. Export, back up, restore — or erase it all. No telemetry, ever.'
          : 'كل شيء ملكك. صدّر، انسخ احتياطيًا، استعد — أو امسح كل شيء. لا تتبّع أبدًا.'}</p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => void exportJson()}>{en ? 'Export JSON' : 'تصدير JSON'}</button>
          <button className="btn" onClick={async () => {
            const r = await api.backupDb();
            p.toast(r.saved ? (en ? 'Database backup saved.' : 'حُفظت النسخة الاحتياطية لقاعدة البيانات.') : (en ? 'Cancelled.' : 'أُلغي.'));
          }}>{en ? 'Back up database (.sqlite)' : 'نسخة احتياطية (.sqlite)'}</button>
          <button className="btn" onClick={() => fileRef.current?.click()}>{en ? 'Restore from JSON…' : 'استعادة من JSON…'}</button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden
            onChange={e => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = ''; }} />
        </div>
      </div>

      <div className="settings-group">
        <h2 style={{ color: 'var(--danger)' }}>{en ? 'Danger zone' : 'منطقة الخطر'}</h2>
        <p>{en ? 'Erase every conversation, branch, journal entry, label and analysis on this device. This cannot be undone — export first.'
          : 'مسح كل المحادثات والفروع واليوميات والتصنيفات والتحليلات على هذا الجهاز. لا يمكن التراجع — صدّر أولًا.'}</p>
        <button className="btn danger" onClick={async () => {
          if (window.confirm(en ? 'Erase ALL InnerTalk data on this device?' : 'مسح كل بيانات InnerTalk على هذا الجهاز؟') &&
              window.confirm(en ? 'Are you absolutely sure? Export first if unsure.' : 'هل أنت متأكد تمامًا؟ صدّر أولًا إن لم تكن متأكدًا.')) {
            await api.clearAll(); await p.refresh(); p.toast(en ? 'All data erased.' : 'مُسحت كل البيانات.');
          }
        }}>{en ? 'Erase all data…' : 'مسح كل البيانات…'}</button>
      </div>
    </div>
  );
}
