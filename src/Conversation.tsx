import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { computeAnnotationMenuPosition, type AnnMenuPosition } from './annPos.mjs';
import { api, excerpt, fmtDate, type Attachment, type Bootstrap, type Branch, type Conversation as Conv, type Message, type PendingAttachment } from './api';
import MessageBody from './MessageBody';
import FocusEditor from './FocusEditor';
import { branchDisplayTitle } from './branchTitle.mjs';
import { chapterSections } from './chapters.mjs';

const fmtSize = (n: number) => (n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);

const PRESETS = [
  { key: 'why-right', label: 'لماذا قد تكون هذه الفكرة صحيحة؟' },
  { key: 'challenge', label: 'تحدّي هذه الفكرة' },
  { key: 'why-wrong', label: 'لماذا قد تكون خاطئة؟' },
  { key: 'perspective', label: 'منظور بديل' },
  { key: 'investigate', label: 'تحقيق في سؤال' },
  { key: 'custom', label: 'نقاش مخصص…' },
];

interface Props {
  conv: Conv;
  data: Bootstrap;
  lang: string;
  refresh: () => Promise<void>;
  toast: (msg: string) => void;
  openConversation: (id: string, branchId?: string) => void;
  initialBranchId?: string;
}

export default function ConversationWorkspace({ conv, data, lang, refresh, toast, initialBranchId }: Props) {
  const en = lang === 'en';
  const focus = data.settings.writing_mode === 'focus';
  const setMode = async (m: 'classic' | 'focus') => { await api.setSetting('writing_mode', m); await refresh(); };
  const [branchId, setBranchId] = useState<string>(() => initialBranchId || conv.branches.find(b => b.kind === 'main')?.id || '');
  const [title, setTitle] = useState(conv.title);
  const [draft, setDraft] = useState('');
  const [sender, setSender] = useState<'me' | 'myself'>('me');
  const [branchFrom, setBranchFrom] = useState<Message | null>(null);
  const [preset, setPreset] = useState(PRESETS[0].key);
  const [customTitle, setCustomTitle] = useState('');
  const [showTree, setShowTree] = useState(true);
  const [annFor, setAnnFor] = useState<string | null>(null);
  const [annPos, setAnnPos] = useState<AnnMenuPosition | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const editRef = useRef<HTMLTextAreaElement>(null);

  // Auto-grow the message editor to fit its content (capped, then scrolls).
  const autosizeEditor = () => {
    const el = editRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, window.innerHeight * 0.48)}px`;
  };
  useLayoutEffect(() => {
    if (!editing) return;
    autosizeEditor();
    const el = editRef.current;
    if (el) {
      el.focus();
      const end = el.value.length;
      try { el.setSelectionRange(end, end); } catch { /* noop */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);
  const [showAnalysisForm, setShowAnalysisForm] = useState(false);
  const [analysisText, setAnalysisText] = useState('');
  const [pending, setPending] = useState<PendingAttachment[]>([]);
  const [viewer, setViewer] = useState<Attachment | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [chapterFrom, setChapterFrom] = useState<Message | null>(null);
  const [chapterTitle, setChapterTitle] = useState('');
  const [renamingChapter, setRenamingChapter] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [lastSparkId, setLastSparkId] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; m: Message } | null>(null);
  const ctxRef = useRef<HTMLDivElement>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const annPopRef = useRef<HTMLDivElement>(null);

  // Annotation menu positioning: anchored below/above its message card,
  // clamped inside the scroll area, repositioned on scroll/resize so the
  // original message always stays visible.
  const computeFor = (mid: string, prefH?: number): AnnMenuPosition | null => {
    const el = document.getElementById(`msg-${mid}`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const scroller = el.closest('.ws-scroll') as HTMLElement | null;
    const bottomLimit = scroller ? scroller.getBoundingClientRect().bottom : window.innerHeight;
    const p = computeAnnotationMenuPosition(
      { top: r.top, bottom: r.bottom, left: r.left, right: r.right },
      { width: window.innerWidth, height: bottomLimit },
      document.documentElement.dir === 'rtl',
      330,
      prefH,
    );
    // Keep the menu inside the writing area (never over the sidebar).
    const mainEl = el.closest('.ws-main') as HTMLElement | null;
    if (mainEl) {
      const mr = mainEl.getBoundingClientRect();
      if (mr.width > p.width + 16) {
        p.left = Math.max(mr.left + 8, Math.min(p.left, mr.right - p.width - 8));
      }
    }
    return p;
  };
  const openAnnFor = (m: Message) => {
    if (annFor === m.id) { setAnnFor(null); return; }
    const p = computeFor(m.id);
    if (p) setAnnPos(p);
    setAnnFor(m.id);
  };

  // After first render, re-anchor using the menu's real height.
  useLayoutEffect(() => {
    if (!annFor || !annPopRef.current) return;
    const p = computeFor(annFor, annPopRef.current.offsetHeight);
    if (p && (!annPos || Math.abs(p.top - annPos.top) > 2 || Math.abs(p.maxHeight - annPos.maxHeight) > 2)) {
      setAnnPos(p);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [annFor]);

  // Keep the menu glued to its message while scrolling/resizing.
  useEffect(() => {
    if (!annFor) return;
    const reposition = () => {
      const p = computeFor(annFor, annPopRef.current?.offsetHeight);
      if (p) setAnnPos(p);
    };
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [annFor]);

  // Right-click context menu: open near cursor, clamped in-window; refines
  // position once its real height is known.
  const openCtxMenu = (e: ReactMouseEvent, m: Message) => {
    if (editing === m.id) return; // keep the native menu while editing
    e.preventDefault();
    const W = 248, H = focus ? 420 : 380, pad = 8;
    const x = Math.max(pad, Math.min(e.clientX, window.innerWidth - W - pad));
    const y = Math.max(pad, Math.min(e.clientY, window.innerHeight - H - pad));
    setCtxMenu({ x, y, m });
  };
  useLayoutEffect(() => {
    if (!ctxMenu || !ctxRef.current) return;
    const r = ctxRef.current.getBoundingClientRect();
    const pad = 8;
    const x = Math.max(pad, Math.min(ctxMenu.x, window.innerWidth - r.width - pad));
    const y = Math.max(pad, Math.min(ctxMenu.y, window.innerHeight - r.height - pad));
    if (x !== ctxMenu.x || y !== ctxMenu.y) setCtxMenu({ ...ctxMenu, x, y });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctxMenu?.m.id]);

  // Close the context menu on outside click, Escape, scroll, blur, resize.
  useEffect(() => {
    if (!ctxMenu) return;
    const onDown = (e: MouseEvent) => {
      if (ctxRef.current && !ctxRef.current.contains(e.target as Node)) setCtxMenu(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCtxMenu(null); };
    const onScroll = () => setCtxMenu(null);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('blur', onScroll);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('blur', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [ctxMenu]);

  // Close the annotation popover on outside click or Escape.
  useEffect(() => {
    if (!annFor) return;
    const onDown = (e: MouseEvent) => {
      if (annPopRef.current && !annPopRef.current.contains(e.target as Node)) setAnnFor(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setAnnFor(null); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [annFor]);

  useEffect(() => { setTitle(conv.title); }, [conv.id, conv.title]);
  useEffect(() => {
    if (!conv.branches.some(b => b.id === branchId)) {
      setBranchId(conv.branches.find(b => b.kind === 'main')?.id || conv.branches[0]?.id || '');
    }
  }, [conv, branchId]);

  const branch: Branch | undefined = conv.branches.find(b => b.id === branchId) || conv.branches[0];
  const allMessages = useMemo(
    () => new Map(conv.branches.flatMap(b => b.messages.map(m => [m.id, m] as const))),
    [conv],
  );
  const childrenByParent = useMemo(() => {
    const m = new Map<string, Branch[]>();
    for (const b of conv.branches) {
      const k = b.parent_branch_id || '__root__';
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(b);
    }
    return m;
  }, [conv]);

  const path: Branch[] = [];
  if (branch) {
    let cur: Branch | undefined = branch;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      path.unshift(cur);
      cur = cur.parent_branch_id ? conv.branches.find(b => b.id === cur!.parent_branch_id) : undefined;
    }
  }
  const originMsg = branch?.origin_message_id ? allMessages.get(branch.origin_message_id) : undefined;
  const siblingBranches = branch ? (childrenByParent.get(branch.parent_branch_id || '__root__') || []) : [];
  const childBranches = branch ? (childrenByParent.get(branch.id) || []) : [];

  // Chapters + sparks (Focus experiment) — derived fresh; same data in both modes.
  const branchChapters = useMemo(
    () => (conv.chapters || []).filter(ch => ch.branch_id === branch?.id),
    [conv.chapters, branch?.id],
  );
  const chapterAt = useMemo(() => new Map(branchChapters.map(ch => [ch.start_message_id, ch] as const)), [branchChapters]);
  const chapterCountAt = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of chapterSections(branch?.messages || [], branchChapters)) {
      if (s.chapter) counts.set(s.chapter.start_message_id, s.count);
    }
    return counts;
  }, [branch?.messages, branchChapters]);
  const sparksHere = useMemo(() => (branch?.messages || []).filter(m => !!m.is_spark), [branch?.messages]);
  const jumpSpark = (dir: 1 | -1) => {
    if (!sparksHere.length) return;
    const cur = sparksHere.findIndex(m => m.id === lastSparkId);
    const idx = cur === -1 ? (dir === 1 ? 0 : sparksHere.length - 1)
      : (cur + dir + sparksHere.length) % sparksHere.length;
    setLastSparkId(sparksHere[idx].id);
    jumpToMessage(sparksHere[idx].id);
  };

  const branchAnalysis = data.analysis.filter(a => a.scope_type === 'branch' && a.scope_id === branch?.id);
  const convAnalysis = data.analysis.filter(a => a.scope_type === 'conversation' && a.scope_id === conv.id);
  const msgAnalysisFor = (mid: string) => data.analysis.filter(a => a.scope_type === 'message' && a.scope_id === mid);

  const saveTitle = async () => {
    if (title.trim() && title !== conv.title) {
      await api.updateConversation({ id: conv.id, title: title.trim() });
      await refresh();
    }
  };

  const send = async () => {
    if ((!draft.trim() && pending.length === 0) || !branch) return;
    await api.addMessage({ branchId: branch.id, sender, content: draft, attachments: pending, replyToId: replyTo?.id ?? null });
    setDraft('');
    setPending([]);
    setReplyTo(null);
    await refresh();
    requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }));
  };

  const pickFiles = async () => {
    const picked = await api.pickAttachments();
    if (picked.length) setPending(p => [...p, ...picked]);
  };
  const discardPending = async (p: PendingAttachment) => {
    setPending(list => list.filter(x => x.stored_name !== p.stored_name));
    await api.discardAttachment(p.stored_name);
  };

  const createBranch = async () => {
    if (!branchFrom || !branch) return;
    const t = preset === 'custom' ? customTitle.trim() : PRESETS.find(p => p.key === preset)!.label;
    if (!t) { toast(en ? 'Give the branch a title first.' : 'أعطِ الفرع عنوانًا أولًا.'); return; }
    const id = await api.createBranch({
      conversationId: conv.id, parentBranchId: branch.id, originMessageId: branchFrom.id, title: t, preset,
    });
    setBranchFrom(null); setCustomTitle('');
    await refresh();
    setBranchId(id);
    toast(en ? 'Branch created — the main line is untouched.' : 'أُنشئ الفرع — الخط الرئيسي لم يتغيّر.');
  };

  // Direct child branches of a message (originated from it — not all descendants).
  const directChildrenOf = (m: Message) => conv.branches.filter(b => b.origin_message_id === m.id);

  const jumpToMessage = (id: string) => {
    document.getElementById(`msg-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setFlashId(id);
    window.setTimeout(() => setFlashId(cur => (cur === id ? null : cur)), 1800);
  };

  const renderTree = (parentId: string | null, depth: number): ReactNode => (
    <>
      {(childrenByParent.get(parentId || '__root__') || []).map(b => {
        const origin = b.origin_message_id ? allMessages.get(b.origin_message_id) : undefined;
        return (
          <div key={b.id} className="tree-node">
            <button className={`tree-item ${b.id === branch?.id ? 'active' : ''}`} onClick={() => setBranchId(b.id)}>
              <span className="tt">
                {b.kind === 'main' ? '◆' : '↳'} {b.title}
                {b.kind === 'main' && <span className="chip" style={{ fontSize: 11 }}>{en ? 'Main line' : 'الخط الرئيسي'}</span>}
              </span>
              <span className="tm">{b.messages.length} {en ? 'messages' : 'رسالة'} · {fmtDate(b.created_at)}</span>
              {origin && <div className="origin">من: «{excerpt(origin.content, 60)}»</div>}
            </button>
            <div className="tree-line">{renderTree(b.id, depth + 1)}</div>
          </div>
        );
      })}
    </>
  );

  const annName = (id: string) => {
    const a = data.annotations.find(x => x.id === id);
    return a ? (en ? a.name : a.name_ar || a.name) : '';
  };

  if (!branch) return <div className="empty"><div className="big">{en ? 'No branches yet.' : 'لا توجد فروع بعد.'}</div></div>;

  return (
    <div className={`workspace ${focus ? 'focus-mode' : ''}`}>
      <div className="ws-main">
        <div className="ws-scroll">
          <div className="ws-inner">
            <div className="ws-head">
              <div className="eyebrow">{conv.is_journal || conv.isJournal ? (en ? 'JOURNAL · اليوميات' : 'اليوميات') : en ? 'CONVERSATION' : 'محادثة'}</div>
              <textarea
                className="ws-title" dir="auto" rows={1} value={title}
                ref={el => { if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; } }}
                onChange={e => { setTitle(e.target.value); e.currentTarget.style.height = 'auto'; e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`; }} onBlur={saveTitle}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }}
              />
              <div className="ws-meta">
                <span>{fmtDate(conv.created_at)}</span>
                <span>·</span>
                <select
                  value={conv.topic_id || ''} aria-label={en ? 'Topic' : 'الموضوع'}
                  onChange={async e => { await api.updateConversation({ id: conv.id, topicId: e.target.value || null }); await refresh(); }}
                  style={{ background: 'var(--surface)', border: '1px solid var(--line-strong)', borderRadius: 8, padding: '4px 8px', fontSize: 13.5 }}
                >
                  <option value="">{en ? 'No topic' : 'بدون موضوع'}</option>
                  {data.topics.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                <span>·</span>
                <span>{conv.branches.length} {en ? 'branches' : 'فرعًا'} · {conv.branches.reduce((n, b) => n + b.messages.length, 0)} {en ? 'messages' : 'رسالة'}</span>
                <span aria-hidden="true">·</span>
                <span className="mode-toggle" role="tablist" aria-label={en ? 'Writing mode' : 'وضع الكتابة'}
                  title={en ? 'Classic keeps the calm everyday composer. Focus adds a roomy editor, slash commands, chapters and sparks — same conversations, nothing moves.' : 'الكلاسيكي يبقي المُحرّر اليومي الهادئ. التركيز يضيف محرّرًا واسعًا وأوامر مائلة وفصولًا وشرارات — نفس المحادثات، لا شيء يتحرك.'}>
                  <button role="tab" aria-selected={!focus} className={!focus ? 'on' : ''} onClick={() => void setMode('classic')}>{en ? 'Classic' : 'كلاسيكي'}</button>
                  <button role="tab" aria-selected={focus} className={focus ? 'on' : ''} onClick={() => void setMode('focus')}>{en ? 'Focus' : 'تركيز'}</button>
                </span>
                {focus && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="spark-nav" title={en ? 'Sparks mark important messages in this line — navigate between them' : 'الشرارات تُميّز الرسائل المهمة في هذا الخط — تنقّل بينها'}>
                      <span className="spark-count">✦ {sparksHere.length}</span>
                      <button disabled={!sparksHere.length} onClick={() => jumpSpark(-1)} title={en ? 'Previous spark' : 'الشرارة السابقة'}>↑</button>
                      <button disabled={!sparksHere.length} onClick={() => jumpSpark(1)} title={en ? 'Next spark' : 'الشرارة التالية'}>↓</button>
                    </span>
                  </>
                )}
              </div>

              <nav className="crumbs" aria-label="breadcrumb">
                {path.map((b, i) => (
                  <span key={b.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    {i > 0 && <span className="sep">‹</span>}
                    <button className={b.id === branch.id ? 'current' : ''} onClick={() => setBranchId(b.id)}>{b.title}</button>
                  </span>
                ))}
              </nav>

              {branch.kind !== 'main' && originMsg && (
                <div className="branch-origin">
                  <b>{en ? 'Branched from:' : 'تفرّع من رسالة:'}</b> «{excerpt(originMsg.content, 160)}» —{' '}
                  {en ? 'exploring here never changes the original line.' : 'الاستكشاف هنا لا يغيّر الخط الأصلي أبدًا.'}
                </div>
              )}

              {(siblingBranches.length > 1 || childBranches.length > 0) && (
                <div className="branch-tabs">
                  {siblingBranches.map(b => (
                    <button key={b.id} className={`branch-tab ${b.id === branch.id ? 'active' : ''}`} onClick={() => setBranchId(b.id)}>
                      {b.kind === 'main' ? '◆' : '↳'} {b.title}
                    </button>
                  ))}
                </div>
              )}

              {branchChapters.length > 0 && (
                <nav className="chapter-nav" aria-label={en ? 'Chapters' : 'الفصول'}>
                  <span className="chapter-nav-lbl">{en ? 'Chapters' : 'الفصول'}</span>
                  {[...branchChapters]
                    .sort((a, b) => branch.messages.findIndex(m => m.id === a.start_message_id) - branch.messages.findIndex(m => m.id === b.start_message_id))
                    .map(ch => (
                      <button key={ch.id} className="chapter-chip" onClick={() => jumpToMessage(ch.start_message_id)}
                        title={en ? 'Go to this chapter' : 'الانتقال إلى هذا الفصل'}>
                        <span dir="auto">{ch.title}</span>
                        <span className="chapter-chip-count">{chapterCountAt.get(ch.start_message_id) ?? 0}</span>
                      </button>
                    ))}
                </nav>
              )}
            </div>

            <div className="thread-head">
              <h2>{branch.title}</h2>
              <span className="kind">
                {branch.kind === 'main' ? (en ? 'MAIN LINE' : 'الخط الرئيسي') : (en ? 'BRANCH' : 'فرع')}
                {childBranches.length > 0 && <> · {childBranches.length} ↳</>}
              </span>
            </div>

            {branch.messages.length === 0 && (
              <div className="empty">
                <div className="big">{en ? 'This line is empty.' : 'هذا الخط فارغ.'}</div>
                {en ? 'Write the first thought below.' : 'اكتب أول فكرة في الأسفل.'}
              </div>
            )}

            <div className="thread">
            {branch.messages.map(m => {
              const chHere = chapterAt.get(m.id);
              return (
              <Fragment key={m.id}>
                {chHere && (
                  <div className="chapter-head">
                    <span className="chapter-eyebrow">{en ? 'Chapter' : 'فصل'}</span>
                    {focus && renamingChapter === chHere.id ? (
                      <span className="chapter-rename">
                        <input className="input chapter-rename-input" dir="auto" value={renameTitle} autoFocus
                          onChange={e => setRenameTitle(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') void (async () => { if (renameTitle.trim()) { await api.renameChapter(chHere.id, renameTitle.trim()); } setRenamingChapter(null); await refresh(); })();
                            if (e.key === 'Escape') setRenamingChapter(null);
                          }} />
                        <button className="btn small primary" onClick={async () => { if (renameTitle.trim()) await api.renameChapter(chHere.id, renameTitle.trim()); setRenamingChapter(null); await refresh(); }}>{en ? 'Save' : 'حفظ'}</button>
                        <button className="btn small" onClick={() => setRenamingChapter(null)}>{en ? 'Cancel' : 'إلغاء'}</button>
                      </span>
                    ) : (
                      <>
                        <span className="chapter-title" dir="auto">{chHere.title}</span>
                        <span className="chapter-count">{chapterCountAt.get(m.id) ?? 0} {en ? 'messages' : 'رسالة'}</span>
                        {focus && (
                          <span className="chapter-actions">
                            <button className="chapter-act" title={en ? 'Rename chapter' : 'إعادة تسمية الفصل'}
                              onClick={() => { setRenamingChapter(chHere.id); setRenameTitle(chHere.title); }}>✎</button>
                            <button className="chapter-act" title={en ? 'Remove chapter marker (messages stay)' : 'إزالة علامة الفصل (تبقى الرسائل)'}
                              onClick={async () => {
                                if (window.confirm(en ? 'Remove this chapter marker? No messages will be deleted.' : 'إزالة علامة هذا الفصل؟ لن تُحذف أي رسالة.')) {
                                  await api.deleteChapter(chHere.id); await refresh();
                                }
                              }}>×</button>
                          </span>
                        )}
                      </>
                    )}
                  </div>
                )}
              <article id={`msg-${m.id}`} className={`message ${m.sender} ${m.is_spark ? 'sparked' : ''} ${flashId === m.id ? 'flash' : ''}`}
                onContextMenu={e => openCtxMenu(e, m)}>
                <div className="msg-head">
                  <span className={`sender ${m.sender}`}>{m.sender === 'me' ? (en ? 'Me' : 'أنا') : en ? 'Myself' : 'ذاتي'}</span>
                  {!!m.is_spark && <span className="spark-mark" title={en ? 'Spark — an important message' : 'شرارة — رسالة مهمة'} aria-label="spark">✦</span>}
                  <span className="msg-time">{new Date(m.created_at).toLocaleString(en ? 'en-US' : 'ar-EG', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                  <span className="msg-anns">
                    {m.annotationIds.map(aid => {
                      const a = data.annotations.find(x => x.id === aid);
                      if (!a) return null;
                      return (
                        <span key={aid} className="ann-chip" style={{ borderColor: a.color, color: a.color }}>
                          {a.icon && <img src={`./${a.icon}`} alt="" />}
                          {!a.icon && <span className="dot" style={{ width: 7, height: 7, borderRadius: '50%', background: a.color, display: 'inline-block' }} />}
                          {en ? a.name : a.name_ar || a.name}
                        </span>
                      );
                    })}
                  </span>
                </div>

                {editing === m.id ? (
                  <div className="msg-edit">
                    {focus ? (
                      <FocusEditor value={editText} onChange={setEditText} en={en} rows={4} autoFocus
                        onSubmit={() => void (async () => { await api.updateMessage({ id: m.id, content: editText }); setEditing(null); await refresh(); })()} />
                    ) : (
                    <textarea
                      ref={editRef} className="textarea msg-editor" dir="auto" value={editText}
                      onChange={e => { setEditText(e.target.value); autosizeEditor(); }}
                      onKeyDown={e => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                          e.preventDefault();
                          void (async () => { await api.updateMessage({ id: m.id, content: editText }); setEditing(null); await refresh(); })();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setEditing(null);
                        }
                      }}
                    />
                    )}
                    <div style={{ display: 'flex', gap: 8, marginTop: 10, alignItems: 'center' }}>
                      <button className="btn small primary" onClick={async () => { await api.updateMessage({ id: m.id, content: editText }); setEditing(null); await refresh(); }}>
                        {en ? 'Save' : 'حفظ'}
                      </button>
                      <button className="btn small" onClick={() => setEditing(null)}>{en ? 'Cancel' : 'إلغاء'}</button>
                      <span style={{ fontSize: 12.5, color: 'var(--faint)' }}><span className="kbd">Ctrl</span> + <span className="kbd">Enter</span> {en ? 'save' : 'للحفظ'} · <span className="kbd">Esc</span> {en ? 'cancel' : 'للإلغاء'}</span>
                    </div>
                  </div>
                ) : (
                  <>
                    {(() => {
                      const orig = m.reply_to_id ? branch.messages.find(x => x.id === m.reply_to_id) : undefined;
                      return orig ? (
                        <button type="button" className="reply-quote" onClick={() => jumpToMessage(orig.id)}
                          title={en ? 'Go to the original message' : 'الانتقال إلى الرسالة الأصلية'}>
                          <span className={`sender ${orig.sender}`}>{orig.sender === 'me' ? (en ? 'Me' : 'أنا') : en ? 'Myself' : 'ذاتي'}</span>
                          <span className="reply-quote-text" dir="auto">{excerpt(orig.content, 120) || (orig.attachments?.length ? '📎' : '')}</span>
                        </button>
                      ) : null;
                    })()}
                    <MessageBody content={m.content} en={en} />
                    {(m.attachments || []).length > 0 && (
                      <div className="att-row">
                        {(m.attachments || []).map(a => a.kind === 'image' ? (
                          <img
                            key={a.id} className="att-img" src={`attach:///${a.stored_name}`} alt={a.filename}
                            title={a.filename} onClick={() => setViewer(a)}
                          />
                        ) : (
                          <div key={a.id} className="att-card">
                            <span className="att-ico">{a.kind === 'pdf' ? '📕' : '📎'}</span>
                            <span className="att-name" dir="auto">{a.filename} <small>· {fmtSize(a.size_bytes)}</small></span>
                            {a.kind === 'pdf' && (
                              <button className="btn small" onClick={() => setViewer(a)}>{en ? 'View' : 'عرض'}</button>
                            )}
                            <button className="btn small" onClick={async () => {
                              const err = await api.openAttachment(a.stored_name);
                              if (err) toast(err);
                            }}>{en ? 'Open' : 'فتح'}</button>
                          </div>
                        ))}
                      </div>
                    )}
                    {directChildrenOf(m).length > 0 && (
                      <div className="branch-tags">
                        {directChildrenOf(m).map(b => (
                          <button
                            key={b.id} className="branch-tag" onClick={() => setBranchId(b.id)}
                            title={en ? 'Open this branch' : 'فتح هذا الفرع'}
                          ># {branchDisplayTitle(b, en)}</button>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {annFor === m.id && createPortal(
                  <div className="ann-pop" ref={annPopRef} onMouseDown={e => e.stopPropagation()}
                    style={annPos ? { top: annPos.top, left: annPos.left, width: annPos.width, maxHeight: annPos.maxHeight } : undefined}>
                    <h4>{en ? 'Labels — several allowed; tap again to remove' : 'التصنيفات — يمكن اختيار أكثر من واحد؛ انقر مجددًا للإزالة'}</h4>
                    {data.annotations.map(a => {
                      const on = m.annotationIds.includes(a.id);
                      return (
                        <button key={a.id} className={`ann-opt ${on ? 'on' : ''}`}
                          title={a.description || undefined}
                          onClick={async () => { await api.toggleAnnotation(m.id, a.id); await refresh(); setAnnFor(null); }}>
                          {a.icon ? <img src={`./${a.icon}`} alt="" /> : <span className="swatch" style={{ background: a.color }} />}
                          <span className="ann-opt-main">
                            <span className="ann-opt-name">{en ? a.name : a.name_ar || a.name}</span>
                            {a.description && <span className="ann-opt-desc" dir="auto">{a.description}</span>}
                          </span>
                          {on && <span className="check">✓</span>}
                        </button>
                      );
                    })}
                  </div>, document.body)}

                {msgAnalysisFor(m.id).map(a => (
                  <div key={a.id} className="analysis-box" style={{ marginTop: 12 }}>
                    <h4>{en ? 'Message analysis' : 'تحليل الرسالة'}</h4>
                    <div className="meta">{a.provider} · {fmtDate(a.created_at)}</div>
                    <div className="body" dir="auto">{a.content}</div>
                  </div>
                ))}
              </article>
              </Fragment>
              );
            })}
            </div>

            <div ref={endRef} />

            {/* branch + conversation analysis */}
            <div style={{ marginTop: 24 }}>
              <div className="thread-head" style={{ borderBottomWidth: 1 }}>
                <h2 style={{ fontSize: 20 }}>{en ? 'Analysis' : 'التحليل'}</h2>
                <span style={{ display: 'flex', gap: 8 }}>
                  <button className="btn small" onClick={() => setShowAnalysisForm(s => !s)}>
                    {en ? 'Add written analysis' : 'إضافة تحليل مكتوب'}
                  </button>
                </span>
              </div>

              {showAnalysisForm && (
                <div style={{ marginTop: 16 }}>
                  <textarea className="textarea" dir="auto" rows={6} value={analysisText}
                    onChange={e => setAnalysisText(e.target.value)}
                    placeholder={en ? 'Write your own analysis of this branch… (saved separately, never changes messages)' : 'اكتب تحليلك الخاص لهذا الفرع… (يُحفظ مستقلًا ولا يغيّر الرسائل أبدًا)'} />
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <button className="btn small primary" onClick={async () => {
                      if (!analysisText.trim()) return;
                      await api.createAnalysis({ scopeType: 'branch', scopeId: branch.id, content: analysisText.trim(), provider: en ? 'written by me' : 'كتبه المستخدم' });
                      setAnalysisText(''); setShowAnalysisForm(false); await refresh();
                    }}>{en ? 'Save analysis' : 'حفظ التحليل'}</button>
                  </div>
                </div>
              )}

              {[...branchAnalysis, ...convAnalysis].map(a => (
                <div key={a.id} className="analysis-box">
                  <h4>{a.scope_type === 'branch' ? (en ? 'Branch analysis' : 'تحليل الفرع') : (en ? 'Conversation analysis' : 'تحليل المحادثة')}</h4>
                  <div className="meta">{a.provider} · {fmtDate(a.created_at)} · {en ? 'saved independently — messages untouched' : 'محفوظ مستقلًا — الرسائل لم تتغيّر'}</div>
                  <div className="body" dir="auto">{a.content}</div>
                  <button className="btn small ghost" style={{ marginTop: 10 }} onClick={async () => { await api.deleteAnalysis(a.id); await refresh(); }}>
                    {en ? 'Delete analysis' : 'حذف التحليل'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="composer">
          <div className="composer-inner">
            <div className="sender-toggle" role="tablist">
              <button className={sender === 'me' ? 'on-me' : ''} onClick={() => setSender('me')}>{en ? 'Me — I write' : 'أنا — أكتب'}</button>
              <button className={sender === 'myself' ? 'on-myself' : ''} onClick={() => setSender('myself')}>{en ? 'Myself — I respond' : 'ذاتي — أردّ'}</button>
            </div>
            {replyTo && (
              <div className="reply-bar">
                <span className="reply-bar-label">{en ? 'Replying to' : 'الرد على'} <b>{replyTo.sender === 'me' ? (en ? 'Me' : 'أنا') : en ? 'Myself' : 'ذاتي'}</b></span>
                <span className="reply-bar-text" dir="auto">{excerpt(replyTo.content, 110) || (replyTo.attachments?.length ? '📎' : '')}</span>
                <button onClick={() => setReplyTo(null)} title={en ? 'Cancel reply' : 'إلغاء الرد'}>×</button>
              </div>
            )}
            {pending.length > 0 && (
              <div className="pending-row">
                {pending.map(p => (
                  <span key={p.stored_name} className="pending-chip">
                    {p.kind === 'image' ? '🖼' : p.kind === 'pdf' ? '📕' : '📎'} <span dir="auto">{p.filename}</span> <small>{fmtSize(p.size_bytes)}</small>
                    <button onClick={() => void discardPending(p)} title={en ? 'Remove attachment' : 'إزالة المرفق'}>×</button>
                  </span>
                ))}
              </div>
            )}
            {focus ? (
              <FocusEditor value={draft} onChange={setDraft} en={en} rows={4} onSubmit={() => void send()}
                placeholder={sender === 'me'
                  ? (en ? 'Write freely… type / for blocks — headings, lists, checklists, equations, tables. Ctrl+Enter adds the message.' : 'اكتب بحرية… اكتب / للكتل — عناوين وقوائم ومهام ومعادلات وجداول. Ctrl+Enter لإضافة الرسالة.')
                  : (en ? 'Respond to yourself from another perspective… / inserts a block.' : 'ردّ على نفسك من منظور آخر… / تُدرج كتلة.')} />
            ) : (
              <textarea
                dir="auto" value={draft} onChange={e => setDraft(e.target.value)}
                onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); void send(); } }}
                placeholder={sender === 'me'
                  ? (en ? 'Write a thought… Markdown and code fences are supported.' : 'اكتب فكرة… يدعم Markdown وكتل الكود.')
                  : (en ? 'Respond to yourself from another perspective…' : 'ردّ على نفسك من منظور آخر…')}
              />
            )}
            <div className="composer-row">
              <span style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                <button className="btn small" onClick={() => void pickFiles()}>📎 {en ? 'Attach file' : 'إرفاق ملف'}</button>
                <span className="hint"><span className="kbd">Ctrl</span> + <span className="kbd">Enter</span> {en ? 'to save · saved automatically' : 'للحفظ · يُحفظ تلقائيًا'}</span>
              </span>
              <button className="btn primary" onClick={() => void send()} disabled={!draft.trim() && pending.length === 0}>
                {en ? 'Add message' : 'إضافة الرسالة'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {showTree && (
        <aside className="tree-panel">
          <h3>{en ? 'Branch tree' : 'شجرة الفروع'}</h3>
          <p className="hint">{en ? 'Every branch is independent. Nothing written in a branch ever appears in the main line.' : 'كل فرع مستقل. لا يظهر شيء يُكتب في فرع داخل الخط الرئيسي أبدًا.'}</p>
          {renderTree(null, 0)}
          <button className="btn small" style={{ marginTop: 16 }} onClick={() => setShowTree(false)}>{en ? 'Hide tree' : 'إخفاء الشجرة'}</button>
        </aside>
      )}
      {!showTree && (
        <button className="btn small" style={{ position: 'absolute', top: 16, insetInlineEnd: 16, zIndex: 5 }} onClick={() => setShowTree(true)}>
          {en ? 'Branch tree' : 'شجرة الفروع'}
        </button>
      )}

      {ctxMenu && createPortal(
        <div className="ctx-menu" ref={ctxRef} style={{ top: ctxMenu.y, left: ctxMenu.x }}
          onMouseDown={e => e.stopPropagation()} onContextMenu={e => e.preventDefault()}>
          <button className="ctx-item" onClick={() => { const m = ctxMenu.m; setCtxMenu(null); openAnnFor(m); }}>
            <span className="ctx-ico">♞</span><span>{en ? 'Label' : 'تصنيف'}</span>
          </button>
          <button className="ctx-item" onClick={() => { setReplyTo(ctxMenu.m); setCtxMenu(null); }}>
            <span className="ctx-ico">↩</span><span>{en ? 'Reply' : 'ردّ'}</span>
          </button>
          <button className="ctx-item" onClick={() => { setBranchFrom(ctxMenu.m); setPreset('why-right'); setCtxMenu(null); }}>
            <span className="ctx-ico">↳</span><span>{en ? 'Branch from here' : 'فرع من هنا'}</span>
          </button>
          <button className="ctx-item" onClick={async () => { const id = ctxMenu.m.id; setCtxMenu(null); await api.toggleSpark(id); await refresh(); }}>
            <span className="ctx-ico" style={ctxMenu.m.is_spark ? { color: 'var(--spark)' } : undefined}>✦</span>
            <span>{ctxMenu.m.is_spark ? (en ? 'Remove spark' : 'إزالة الشرارة') : (en ? 'Mark with a spark' : 'تمييز بشرارة')}</span>
          </button>
          {focus && !chapterAt.has(ctxMenu.m.id) && (
            <button className="ctx-item" onClick={() => { setChapterFrom(ctxMenu.m); setChapterTitle(''); setCtxMenu(null); }}>
              <span className="ctx-ico">§</span><span>{en ? 'Start a chapter here' : 'بدء فصل من هنا'}</span>
            </button>
          )}
          <button className="ctx-item" onClick={() => { setEditing(ctxMenu.m.id); setEditText(ctxMenu.m.content); setCtxMenu(null); }}>
            <span className="ctx-ico">✎</span><span>{en ? 'Edit' : 'تعديل'}</span>
          </button>
          <div className="ctx-sep" />
          <button className="ctx-item" onClick={async () => { const id = ctxMenu.m.id; setCtxMenu(null); await api.moveMessage(id, 'up'); await refresh(); }}>
            <span className="ctx-ico">↑</span><span>{en ? 'Move up' : 'نقل لأعلى'}</span>
          </button>
          <button className="ctx-item" onClick={async () => { const id = ctxMenu.m.id; setCtxMenu(null); await api.moveMessage(id, 'down'); await refresh(); }}>
            <span className="ctx-ico">↓</span><span>{en ? 'Move down' : 'نقل لأسفل'}</span>
          </button>
          <div className="ctx-sep" />
          <button className="ctx-item danger" onClick={async () => {
            const m = ctxMenu.m; setCtxMenu(null);
            if (window.confirm(en ? 'Delete this message? Branches from it will keep their content.' : 'حذف هذه الرسالة؟ ستبقى الفروع المنبثقة منها كما هي.')) {
              await api.deleteMessage(m.id); await refresh();
            }
          }}>
            <span className="ctx-ico">✕</span><span>{en ? 'Delete' : 'حذف'}</span>
          </button>
        </div>, document.body)}

      {viewer && (
        <div className="modal-back" onClick={() => setViewer(null)}>
          <figure className="viewer-fig" onClick={e => e.stopPropagation()}>
            {viewer.kind === 'image' ? (
              <img className="viewer-img" src={`attach:///${viewer.stored_name}`} alt={viewer.filename} />
            ) : (
              <embed className="pdf-frame" src={`attach:///${viewer.stored_name}`} type="application/pdf" />
            )}
            <figcaption>
              <span dir="auto">{viewer.filename}</span>
              <span style={{ display: 'flex', gap: 8 }}>
                <button className="btn small" onClick={async () => { const err = await api.openAttachment(viewer.stored_name); if (err) toast(err); }}>
                  {en ? 'Open externally' : 'فتح خارجيًا'}
                </button>
                <button className="btn small" onClick={() => setViewer(null)}>{en ? 'Close' : 'إغلاق'}</button>
              </span>
            </figcaption>
          </figure>
        </div>
      )}

      {chapterFrom && (
        <div className="modal-back" onClick={() => setChapterFrom(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h3>{en ? 'Start a chapter here' : 'بدء فصل من هنا'}</h3>
            <p className="sub">«{excerpt(chapterFrom.content, 140)}»<br />{en ? 'This message begins the chapter. Everything from here until the next chapter belongs to it — no messages move.' : 'تبدأ هذه الرسالة الفصل. كل ما يليها حتى الفصل التالي ينتمي إليه — ولا تتحرك أي رسالة.'}</p>
            <div className="field">
              <label>{en ? 'Chapter title' : 'عنوان الفصل'}</label>
              <input className="input" dir="auto" value={chapterTitle} onChange={e => setChapterTitle(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && chapterTitle.trim()) void (async () => { await api.createChapter({ conversationId: conv.id, branchId: branch.id, startMessageId: chapterFrom.id, title: chapterTitle.trim() }); setChapterFrom(null); await refresh(); })(); }}
                placeholder={en ? 'e.g. A new question' : 'مثال: سؤال جديد'} autoFocus />
            </div>
            <div className="modal-actions">
              <button className="btn" onClick={() => setChapterFrom(null)}>{en ? 'Cancel' : 'إلغاء'}</button>
              <button className="btn primary" disabled={!chapterTitle.trim()} onClick={async () => {
                await api.createChapter({ conversationId: conv.id, branchId: branch.id, startMessageId: chapterFrom.id, title: chapterTitle.trim() });
                setChapterFrom(null); await refresh();
                toast(en ? 'Chapter created.' : 'أُنشئ الفصل.');
              }}>{en ? 'Create chapter §' : 'إنشاء الفصل §'}</button>
            </div>
          </div>
        </div>
      )}

      {branchFrom && (
        <div className="modal-back" onClick={() => setBranchFrom(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h3>{en ? 'Create a branch from this message' : 'إنشاء فرع من هذه الرسالة'}</h3>
            <p className="sub">«{excerpt(branchFrom.content, 140)}»<br />{en ? 'The branch is fully independent — exploring it will not change the main line.' : 'الفرع مستقل تمامًا — استكشافه لن يغيّر الخط الرئيسي.'}</p>
            <div className="preset-grid">
              {PRESETS.map(p => (
                <button key={p.key} className={preset === p.key ? 'sel' : ''} onClick={() => setPreset(p.key)}>{p.label}</button>
              ))}
            </div>
            {preset === 'custom' && (
              <div className="field">
                <label>{en ? 'Branch title' : 'عنوان الفرع'}</label>
                <input className="input" dir="auto" value={customTitle} onChange={e => setCustomTitle(e.target.value)}
                  placeholder={en ? 'e.g. What if I am afraid of the answer?' : 'مثال: ماذا لو كنت أخاف من الإجابة؟'} autoFocus />
              </div>
            )}
            <div className="modal-actions">
              <button className="btn" onClick={() => setBranchFrom(null)}>{en ? 'Cancel' : 'إلغاء'}</button>
              <button className="btn primary" onClick={() => void createBranch()}>{en ? 'Create branch ↳' : 'إنشاء الفرع ↳'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// re-export for tree users in App
export { fmtDate };
export type { Message };
