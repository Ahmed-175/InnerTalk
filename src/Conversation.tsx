import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { computeAnnotationMenuPosition, type AnnMenuPosition } from './annPos.mjs';
import { api, excerpt, fmtDate, type Attachment, type Bootstrap, type Branch, type Chapter, type Conversation as Conv, type Message, type PendingAttachment } from './api';
import MessageBody from './MessageBody';
import { branchDisplayTitle } from './branchTitle.mjs';
import { activeChapterIndex, chapterByStartMessage, chapterPosition, markerFraction, orderedChapters } from './chapters.mjs';
import { MAX_SPEAKERS, isPrimarySpeaker, nextSpeakerColor, speakerDisplayName, speakerForMessage, speakerList, speakerTint } from './speakers.mjs';
import { applyFocusItem } from './focusEdit.mjs';

/** Quiet insert toolbar for the Focus editor (plain Markdown snippets). */
const FOCUS_TOOLS = [
  { key: 'bold', label: 'B', titleEn: 'Bold', titleAr: 'عريض' },
  { key: 'italic', label: 'I', titleEn: 'Italic', titleAr: 'مائل' },
  { key: 'h1', label: 'H1', titleEn: 'Heading 1', titleAr: 'عنوان رئيسي' },
  { key: 'h2', label: 'H2', titleEn: 'Heading 2', titleAr: 'عنوان فرعي' },
  { key: 'bullet', label: '•', titleEn: 'Bulleted list', titleAr: 'قائمة نقطية' },
  { key: 'numbered', label: '1.', titleEn: 'Numbered list', titleAr: 'قائمة مرقّمة' },
  { key: 'checklist', label: '☑', titleEn: 'Checklist', titleAr: 'قائمة مهام' },
  { key: 'quote', label: '❝', titleEn: 'Quote', titleAr: 'اقتباس' },
  { key: 'code', label: '</>', titleEn: 'Code block', titleAr: 'كتلة كود' },
  { key: 'inline-code', label: '`', titleEn: 'Inline code', titleAr: 'كود مضمّن' },
  { key: 'math', label: 'fx', titleEn: 'Equation ($$…$$)', titleAr: 'معادلة ($$…$$)' },
  { key: 'math-inline', label: 'x²', titleEn: 'Inline equation ($…$)', titleAr: 'معادلة مضمّنة ($…$)' },
  { key: 'table', label: '▦', titleEn: 'Table', titleAr: 'جدول' },
  { key: 'link', label: '🔗', titleEn: 'Link', titleAr: 'رابط' },
];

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
  openConversation: (id: string, branchId?: string, messageId?: string) => void;
  initialBranchId?: string;
  initialMessageId?: string;
}

export default function ConversationWorkspace({ conv, data, lang, refresh, toast, initialBranchId, initialMessageId }: Props) {
  const en = lang === 'en';
  const [branchId, setBranchId] = useState<string>(() => initialBranchId || conv.branches.find(b => b.kind === 'main')?.id || '');
  const [title, setTitle] = useState(conv.title);
  const [draft, setDraft] = useState('');
  // The active speaker (Me / Myself / a custom voice): the editor tint and the
  // committed message's identity both follow this selection.
  const [speakerId, setSpeakerId] = useState<string>('me');
  const speakers = speakerList(data.speakers);
  const activeSpeaker = speakers.find(s => s.id === speakerId) || speakers[0];
  // Focus Mode is the primary writing workspace by default (persisted); the
  // Conversation view keeps the classic thread + bottom composer.
  const [focusMode, setFocusModeState] = useState<boolean>(() => data.settings.focus_mode !== '0');
  const setFocusMode = async (m: boolean) => {
    setFocusModeState(m);
    if (wsTab !== 'content') switchTab('content');
    try { await api.setSetting('focus_mode', m ? '1' : '0'); } catch { /* preference only */ }
    requestAnimationFrame(() => focusActiveEditor());
  };
  const [speakerManageOpen, setSpeakerManageOpen] = useState(false);
  const [newSpeakerName, setNewSpeakerName] = useState('');
  const [newSpeakerColor, setNewSpeakerColor] = useState('#7ba0c4');
  const [branchFrom, setBranchFrom] = useState<Message | null>(null);
  const [preset, setPreset] = useState(PRESETS[0].key);
  const [customTitle, setCustomTitle] = useState('');
  const [wsTab, setWsTab] = useState<'content' | 'branches'>('content');
  const wsScrollRef = useRef<HTMLDivElement>(null);
  const focusStreamRef = useRef<HTMLDivElement>(null);
  const savedScroll = useRef(0);
  const switchTab = (t: 'content' | 'branches') => {
    if (t === wsTab) return;
    const scroller = focusMode ? focusStreamRef.current : wsScrollRef.current;
    if (t === 'branches' && scroller) savedScroll.current = scroller.scrollTop;
    setWsTab(t);
    if (t === 'content') requestAnimationFrame(() => { if (scroller) scroller.scrollTop = savedScroll.current; });
  };
  const [annFor, setAnnFor] = useState<string | null>(null);
  const [annPos, setAnnPos] = useState<AnnMenuPosition | null>(null);
  // Unified editing: the message being edited is loaded into the main
  // editor. The editor draft/speaker/reply/attachments the user
  // had before are stashed and restored on save or cancel — nothing is lost.
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const stashRef = useRef<{ draft: string; speakerId: string; replyTo: Message | null; pending: PendingAttachment[] } | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const focusEditorRef = useRef<HTMLTextAreaElement>(null);
  function focusActiveEditor(atEnd = true) {
    const el = (focusMode ? focusEditorRef.current : composerRef.current) || focusEditorRef.current || composerRef.current;
    if (!el) return;
    el.focus();
    if (atEnd) { try { const end = el.value.length; el.setSelectionRange(end, end); } catch { /* noop */ } }
  }
  const autosizeComposer = () => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, window.innerHeight * 0.42)}px`;
  };
  useLayoutEffect(() => {
    if (!editingMsg) return;
    if (focusMode) {
      const target = document.getElementById(`msg-${editingMsg.id}`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      focusActiveEditor();
    } else {
      autosizeComposer();
      focusActiveEditor();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingMsg?.id, focusMode]);

  // Comments on individual messages (independent of the message text itself).
  const [commentFor, setCommentFor] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editCommentText, setEditCommentText] = useState('');
  // Conversation Outline (chapters): creation / rename modal.
  const [chapterFor, setChapterFor] = useState<Message | null>(null);
  const [renamingChapter, setRenamingChapter] = useState<Chapter | null>(null);
  const [chapterTitle, setChapterTitle] = useState('');
  const [activeChapter, setActiveChapter] = useState(-1);
  const [showAnalysisForm, setShowAnalysisForm] = useState(false);
  const [analysisText, setAnalysisText] = useState('');
  const [pending, setPending] = useState<PendingAttachment[]>([]);
  const [viewer, setViewer] = useState<Attachment | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; m: Message } | null>(null);
  const ctxRef = useRef<HTMLDivElement>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const annPopRef = useRef<HTMLDivElement>(null);

  // Keep the live output bubble at the bottom of the conversation visible
  // while writing — follow when you start typing or are already near the end,
  // but never fight the reader when they scroll back to read earlier messages.
  const prevDraftRef = useRef('');
  useEffect(() => {
    if (!focusMode || editingMsg) return;
    const el = focusStreamRef.current;
    if (!el) return;
    const startedTyping = !prevDraftRef.current && draft.length > 0;
    prevDraftRef.current = draft;
    if (startedTyping || el.scrollHeight - el.scrollTop - el.clientHeight < 190) el.scrollTop = el.scrollHeight;
  }, [draft, pending.length, replyTo?.id, focusMode, editingMsg]);

  // Annotation menu positioning: anchored below/above its message card,
  // clamped inside the scroll area, repositioned on scroll/resize so the
  // original message always stays visible.
  const computeFor = (mid: string, prefH?: number): AnnMenuPosition | null => {
    const el = document.getElementById(`msg-${mid}`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const scroller = el.closest('.ws-scroll, .focus-stream') as HTMLElement | null;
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
    e.preventDefault();
    const W = 260, H = 470, pad = 8;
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

  const branchAnalysis = data.analysis.filter(a => a.scope_type === 'branch' && a.scope_id === branch?.id);
  const convAnalysis = data.analysis.filter(a => a.scope_type === 'conversation' && a.scope_id === conv.id);
  const msgAnalysisFor = (mid: string) => data.analysis.filter(a => a.scope_type === 'message' && a.scope_id === mid);

  // Conversation Outline for THIS branch only — each branch keeps its own.
  const branchChapters = useMemo(
    () => (branch ? orderedChapters(branch.chapters || [], branch.messages) : []),
    [branch],
  );
  const chaptersByStart = useMemo(() => chapterByStartMessage(branchChapters), [branchChapters]);

  /* ----- unified editing through the main composer ----- */
  const editDirty = !!editingMsg && (draft !== editingMsg.content || speakerId !== (editingMsg.speaker_id || editingMsg.speakerId || editingMsg.sender));
  const confirmDiscardEdit = (): boolean => {
    if (!editingMsg || !editDirty) return true;
    return window.confirm(en
      ? 'Discard your unsaved changes to this message?'
      : 'تجاهل تغييراتك غير المحفوظة على هذه الرسالة؟');
  };
  const restoreStash = () => {
    const s = stashRef.current;
    stashRef.current = null;
    if (s) {
      setDraft(s.draft);
      setSpeakerId(s.speakerId);
      setReplyTo(s.replyTo);
      setPending(s.pending);
    } else {
      setDraft(''); setReplyTo(null); setPending([]);
    }
  };
  const startEdit = (m: Message) => {
    if (editingMsg?.id === m.id) { focusActiveEditor(); return; }
    if (editingMsg && !confirmDiscardEdit()) return;
    if (!editingMsg) {
      stashRef.current = { draft, speakerId, replyTo, pending };
    }
    setEditingMsg(m);
    setDraft(m.content);
    setSpeakerId(m.speaker_id || m.speakerId || m.sender);
    setReplyTo(null);
    setPending([]);
    setAnnFor(null);
    setCommentFor(null);
    requestAnimationFrame(() => focusActiveEditor());
  };
  const cancelEdit = (force = false) => {
    if (!force && !confirmDiscardEdit()) return;
    setEditingMsg(null);
    restoreStash();
    requestAnimationFrame(() => autosizeComposer());
  };
  const saveEdit = async () => {
    if (!editingMsg) return;
    const target = editingMsg;
    if (!draft.trim() && !(target.attachments?.length)) {
      toast(en ? 'A message cannot be empty.' : 'لا يمكن أن تكون الرسالة فارغة.');
      return;
    }
    await api.updateMessage({ id: target.id, content: draft, speakerId });
    setEditingMsg(null);
    restoreStash();
    await refresh();
    toast(en ? 'Message updated.' : 'حُدّثت الرسالة.');
    requestAnimationFrame(() => autosizeComposer());
    setTimeout(() => jumpToMessage(target.id), 80);
  };

  /** Switch branch, guarding an in-progress composer edit. Returns success. */
  const goToBranch = (id: string): boolean => {
    if (id === branchId) return true;
    if (editingMsg && !confirmDiscardEdit()) return false;
    if (editingMsg) { setEditingMsg(null); restoreStash(); }
    setCommentFor(null);
    setEditingCommentId(null);
    setBranchId(id);
    return true;
  };

  const saveTitle = async () => {
    if (title.trim() && title !== conv.title) {
      await api.updateConversation({ id: conv.id, title: title.trim() });
      await refresh();
    }
  };

  /** Commit: the draft becomes a permanent message in this branch/line. */
  const send = async () => {
    if (editingMsg) { await saveEdit(); return; }
    if ((!draft.trim() && pending.length === 0) || !branch) return;
    const who = activeSpeaker;
    await api.addMessage({ branchId: branch.id, speakerId, content: draft, attachments: pending, replyToId: replyTo?.id ?? null });
    setDraft('');
    setPending([]);
    setReplyTo(null);
    await refresh();
    toast(en ? `Committed as ${speakerDisplayName(who, en)}.` : `اعتُمدت الرسالة باسم ${speakerDisplayName(who, en)}.`);
    requestAnimationFrame(() => {
      if (focusMode) focusActiveEditor(false);
      else { autosizeComposer(); endRef.current?.scrollIntoView({ behavior: 'smooth' }); }
    });
  };

  /* ----- speakers: configure (create / rename / recolor / remove) ----- */
  const addSpeaker = async () => {
    const name = newSpeakerName.trim();
    if (!name) return;
    try {
      const id = await api.createSpeaker({ name, color: newSpeakerColor });
      setNewSpeakerName('');
      setNewSpeakerColor(nextSpeakerColor(speakers));
      await refresh();
      setSpeakerId(id);
      toast(en ? 'Speaker added.' : 'أُضيف المتحدث.');
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e));
    }
  };
  const saveSpeakerField = async (id: string, patch: { name?: string; nameAr?: string; color?: string }) => {
    try { await api.updateSpeaker({ id, ...patch }); await refresh(); }
    catch (e) { toast(e instanceof Error ? e.message : String(e)); }
  };
  const removeSpeaker = async (s: (typeof speakers)[number]) => {
    if (!window.confirm(en ? `Remove speaker “${speakerDisplayName(s, en)}”?` : `حذف المتحدث «${speakerDisplayName(s, en)}»؟`)) return;
    try {
      await api.deleteSpeaker(s.id);
      if (speakerId === s.id) setSpeakerId('me');
      await refresh();
    } catch (e) { toast(e instanceof Error ? e.message : String(e)); }
  };

  /** Insert a Markdown snippet at the Focus editor's caret. */
  const runFocusTool = (key: string) => {
    const el = focusEditorRef.current;
    const s = el?.selectionStart ?? draft.length;
    const e = el?.selectionEnd ?? s;
    const r = applyFocusItem(draft, s, e, key);
    setDraft(r.text);
    requestAnimationFrame(() => {
      const ta = focusEditorRef.current;
      if (!ta) return;
      ta.focus();
      try { ta.setSelectionRange(r.caret, r.selEnd ?? r.caret); } catch { /* noop */ }
    });
  };

  /* ----- comments ----- */
  const saveComment = async (messageId: string) => {
    if (!commentText.trim()) return;
    await api.createComment({ messageId, content: commentText.trim() });
    setCommentText('');
    setCommentFor(null);
    await refresh();
  };
  const saveCommentEdit = async () => {
    if (!editingCommentId || !editCommentText.trim()) return;
    await api.updateComment({ id: editingCommentId, content: editCommentText.trim() });
    setEditingCommentId(null);
    setEditCommentText('');
    await refresh();
  };

  /* ----- chapters (Conversation Outline) ----- */
  const openChapterCreate = (m: Message) => {
    const existing = chaptersByStart.get(m.id);
    if (existing) {
      setChapterFor(null);
      setRenamingChapter(existing);
      setChapterTitle(existing.title);
      return;
    }
    setRenamingChapter(null);
    setChapterFor(m);
    setChapterTitle('');
  };
  const submitChapter = async () => {
    const t = chapterTitle.trim();
    if (!t) { toast(en ? 'Give the chapter a title first.' : 'أعطِ الفصل عنوانًا أولًا.'); return; }
    try {
      if (renamingChapter) {
        await api.renameChapter({ id: renamingChapter.id, title: t });
      } else if (chapterFor && branch) {
        await api.createChapter({ branchId: branch.id, startMessageId: chapterFor.id, title: t, conversationId: conv.id });
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e));
      return;
    }
    setChapterFor(null); setRenamingChapter(null); setChapterTitle('');
    await refresh();
    toast(en ? 'Chapter saved.' : 'حُفظ الفصل.');
  };
  const deleteChapter = async (ch: Chapter) => {
    if (!window.confirm(en ? `Delete the chapter “${ch.title}”? Its messages stay untouched.` : `حذف فصل «${ch.title}»؟ ستبقى رسائله كما هي.`)) return;
    await api.deleteChapter(ch.id);
    await refresh();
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
    // Creating a branch opens that branch — never a new Main Conversation.
    goToBranch(id);
    toast(en ? 'Branch created — the main line is untouched.' : 'أُنشئ الفرع — الخط الرئيسي لم يتغيّر.');
  };

  // Direct child branches of a message (originated from it — not all descendants).
  const directChildrenOf = (m: Message) => conv.branches.filter(b => b.origin_message_id === m.id);

  const jumpToMessage = (id: string) => {
    document.getElementById(`msg-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setFlashId(id);
    window.setTimeout(() => setFlashId(cur => (cur === id ? null : cur)), 1800);
  };

  // Arriving from Sparks / search / analysis: land on the exact message.
  useEffect(() => {
    if (!initialMessageId) return;
    const t = window.setTimeout(() => jumpToMessage(initialMessageId), 400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMessageId]);

  // Outline: recompute the active chapter from the scroll position.
  const computeActiveChapter = () => {
    const scroller = focusMode ? focusStreamRef.current : wsScrollRef.current;
    if (!scroller || !branch || branchChapters.length === 0) { setActiveChapter(-1); return; }
    const top = scroller.getBoundingClientRect().top;
    let firstVisible = branch.messages.length - 1;
    branch.messages.forEach((m, i) => {
      const el = document.getElementById(`msg-${m.id}`);
      if (el && el.getBoundingClientRect().bottom > top + 8 && i < firstVisible) firstVisible = i;
    });
    setActiveChapter(activeChapterIndex(branchChapters, branch.messages, Math.max(0, firstVisible)));
  };
  useEffect(() => {
    const t = window.setTimeout(computeActiveChapter, 120);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branch?.id, branchChapters.length, branch?.messages.length]);

  const renderTree = (parentId: string | null, depth: number): ReactNode => (
    <>
      {(childrenByParent.get(parentId || '__root__') || []).map(b => {
        const origin = b.origin_message_id ? allMessages.get(b.origin_message_id) : undefined;
        return (
          <div key={b.id} className="tree-node">
            <button className={`tree-item ${b.id === branch?.id ? 'active' : ''}`} onClick={() => { if (goToBranch(b.id) && wsTab === 'branches') switchTab('content'); }}>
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

  /* Speaker chips at the top of the editor: select who is speaking, and
     configure voices (create up to five, rename, recolor, remove customs). */
  const renderSpeakerPicker = () => (
    <div className="speaker-picker">
      <div className="speaker-chips" role="tablist" aria-label={en ? 'Speaker' : 'المتحدث'}>
        {speakers.map(s => {
          const on = s.id === speakerId;
          return (
            <button key={s.id} type="button" role="tab" aria-selected={on}
              className={`speaker-chip${on ? ' active' : ''}`}
              style={on ? { background: s.color, borderColor: s.color, color: '#fff' } : { borderColor: s.color }}
              onClick={() => setSpeakerId(s.id)}
              title={en ? `Write as ${speakerDisplayName(s, en)}` : `الكتابة باسم ${speakerDisplayName(s, en)}`}>
              <span className="speaker-dot" style={{ background: on ? '#fff' : s.color }} />
              {speakerDisplayName(s, en)}
            </button>
          );
        })}
        <button type="button" className="speaker-chip speaker-gear" aria-expanded={speakerManageOpen}
          onClick={() => { setNewSpeakerColor(nextSpeakerColor(speakers)); setSpeakerManageOpen(v => !v); }}
          title={en ? 'Configure speakers' : 'إعداد المتحدثين'}>⚙</button>
      </div>
      {speakerManageOpen && (
        <div className="speaker-manage">
          <div className="speaker-manage-title">{en ? `Speakers (${speakers.length}/${MAX_SPEAKERS})` : `المتحدثون (${speakers.length}/${MAX_SPEAKERS})`}</div>
          {speakers.map(s => (
            <div key={s.id} className="speaker-row">
              <input type="color" defaultValue={s.color} aria-label={en ? 'Speaker color' : 'لون المتحدث'}
                onBlur={e => { if (e.currentTarget.value !== s.color) void saveSpeakerField(s.id, { color: e.currentTarget.value }); }} />
              <input className="input speaker-name-input" dir="auto" defaultValue={speakerDisplayName(s, en)}
                aria-label={en ? 'Speaker name' : 'اسم المتحدث'}
                onBlur={e => { const v = e.currentTarget.value.trim(); if (v && v !== speakerDisplayName(s, en)) void saveSpeakerField(s.id, { name: v, nameAr: v }); }} />
              {isPrimarySpeaker(s)
                ? <span className="speaker-primary-tag">{en ? 'primary' : 'أساسي'}</span>
                : <button type="button" className="speaker-del" title={en ? 'Remove speaker' : 'حذف المتحدث'} onClick={() => void removeSpeaker(s)}>×</button>}
            </div>
          ))}
          {speakers.length < MAX_SPEAKERS ? (
            <div className="speaker-row speaker-new">
              <input type="color" value={newSpeakerColor} onChange={e => setNewSpeakerColor(e.target.value)} aria-label={en ? 'New speaker color' : 'لون المتحدث الجديد'} />
              <input className="input speaker-name-input" dir="auto" value={newSpeakerName} onChange={e => setNewSpeakerName(e.target.value)}
                placeholder={en ? 'New speaker name…' : 'اسم متحدث جديد…'}
                onKeyDown={e => { if (e.key === 'Enter') void addSpeaker(); }} />
              <button type="button" className="btn small primary" disabled={!newSpeakerName.trim()} onClick={() => void addSpeaker()}>+ {en ? 'Add' : 'إضافة'}</button>
            </div>
          ) : (
            <p className="speaker-manage-note">{en ? 'Five speakers is the maximum.' : 'الحد الأقصى خمسة متحدثين.'}</p>
          )}
        </div>
      )}
    </div>
  );

  /* Shared conversation header (title, topic, breadcrumbs, branch tabs). */
  const renderWorkspaceHead = () => (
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
      </div>

      <nav className="crumbs" aria-label="breadcrumb">
        {path.map((b, i) => (
          <span key={b.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            {i > 0 && <span className="sep">‹</span>}
            <button className={b.id === branch.id ? 'current' : ''} onClick={() => goToBranch(b.id)}>{b.title}</button>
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
            <button key={b.id} className={`branch-tab ${b.id === branch.id ? 'active' : ''}`} onClick={() => goToBranch(b.id)}>
              {b.kind === 'main' ? '◆' : '↳'} {b.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  /* One message renderer shared by the classic thread and the Focus stream:
     chapters, replies, branches, annotations, comments and analysis all look
     identical in both views. */
  const renderChapterDivider = (m: Message) => (
    <div className="chapter-divider">
      <span className="chapter-divider-title" dir="auto">{chaptersByStart.get(m.id)!.title}</span>
      <span className="chapter-divider-line" />
      <button className="chapter-mini" title={en ? 'Rename chapter' : 'إعادة تسمية الفصل'} onClick={() => openChapterCreate(m)}>✎</button>
      <button className="chapter-mini danger" title={en ? 'Delete chapter' : 'حذف الفصل'} onClick={() => void deleteChapter(chaptersByStart.get(m.id)!)}>✕</button>
    </div>
  );

  const renderMessageCard = (m: Message, opts?: { speaker?: ReturnType<typeof speakerForMessage> }) => {
    const sp = opts?.speaker || speakerForMessage(m, speakers);
    const primary = isPrimarySpeaker(sp);
    return (
    <article id={`msg-${m.id}`} className={`message ${m.sender} ${m.isSpark || m.is_spark ? 'sparked' : ''} ${editingMsg?.id === m.id ? 'being-edited' : ''} ${flashId === m.id ? 'flash' : ''}`}
      style={primary ? undefined : { background: speakerTint(sp.color, '26'), borderInlineStart: `4px solid ${sp.color}` }}
      onContextMenu={e => openCtxMenu(e, m)}>
      <div className="msg-head">
        <span className="speaker-dot" style={{ background: sp.color }} />
        <span className={`sender ${m.sender}`} style={primary ? undefined : { color: sp.color }}>{speakerDisplayName(sp, en)}</span>
        {(m.isSpark || m.is_spark) && <span className="spark-badge" title={en ? 'Spark — an important idea worth returning to' : 'شرارة — فكرة مهمة تستحق العودة إليها'}>✦ {en ? 'Spark' : 'شرارة'}</span>}
        {(m.comments?.length || 0) > 0 && <span className="comment-count" title={en ? 'Comments' : 'تعليقات'}>💬 {m.comments!.length}</span>}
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

      {editingMsg?.id === m.id && focusMode ? (
        <>
          {draft.trim() || (m.attachments || []).length > 0
            ? <MessageBody content={draft} en={en} />
            : <div className="msg-body" style={{ color: 'var(--muted)' }}>{en ? '(empty)' : '(فارغ)'}</div>}
          {(m.attachments || []).length > 0 && (
            <div className="att-row">
              {(m.attachments || []).map(a => (
                <span key={a.id} className="att-card"><span className="att-ico">{a.kind === 'pdf' ? '📕' : a.kind === 'image' ? '🖼' : '📎'}</span><span className="att-name" dir="auto">{a.filename}</span></span>
              ))}
            </div>
          )}
        </>
      ) : editingMsg?.id === m.id ? (
        <div className="msg-live-preview">
          <div className="msg-live-preview-label">✎ {en ? 'Live preview — you are editing this message in the composer below' : 'معاينة مباشرة — أنت تعدّل هذه الرسالة في المحرّر بالأسفل'}</div>
          {draft.trim() || m.attachments?.length ? <MessageBody content={draft} en={en} /> : <div className="msg-body" style={{ color: 'var(--muted)' }}>{en ? '(empty)' : '(فارغ)'}</div>}
          {(m.attachments || []).length > 0 && (
            <div className="att-row">
              {(m.attachments || []).map(a => (
                <span key={a.id} className="att-card"><span className="att-ico">{a.kind === 'pdf' ? '📕' : a.kind === 'image' ? '🖼' : '📎'}</span><span className="att-name" dir="auto">{a.filename}</span></span>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {(() => {
            const orig = m.reply_to_id ? branch.messages.find(x => x.id === m.reply_to_id) : undefined;
            return orig ? (
              <button type="button" className="reply-quote" onClick={() => jumpToMessage(orig.id)}
                title={en ? 'Go to the original message' : 'الانتقال إلى الرسالة الأصلية'}>
                <span className={`sender ${orig.sender}`} style={{ color: speakerForMessage(orig, speakers).color }}>{speakerDisplayName(speakerForMessage(orig, speakers), en)}</span>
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
                  key={b.id} className="branch-tag" onClick={() => goToBranch(b.id)}
                  title={en ? 'Open this branch' : 'فتح هذا الفرع'}
                ># {branchDisplayTitle(b, en)}</button>
              ))}
            </div>
          )}
        </>
      )}

      {((m.comments?.length || 0) > 0 || commentFor === m.id) && (
        <div className="msg-comments">
          {(m.comments?.length || 0) > 0 && (
            <div className="msg-comments-head">{en ? 'Comments' : 'تعليقات'} · {m.comments!.length}</div>
          )}
          {(m.comments || []).map(c => (
            <div key={c.id} className="comment-item">
              {editingCommentId === c.id ? (
                <>
                  <textarea className="textarea comment-editor" dir="auto" rows={3} autoFocus value={editCommentText}
                    onChange={e => setEditCommentText(e.target.value)}
                    onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); void saveCommentEdit(); } }} />
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <button className="btn small primary" onClick={() => void saveCommentEdit()} disabled={!editCommentText.trim()}>{en ? 'Save comment' : 'حفظ التعليق'}</button>
                    <button className="btn small" onClick={() => { setEditingCommentId(null); setEditCommentText(''); }}>{en ? 'Cancel' : 'إلغاء'}</button>
                  </div>
                </>
              ) : (
                <>
                  <div className="comment-body" dir="auto">{c.content}</div>
                  <div className="comment-meta">
                    <span>{new Date(c.created_at).toLocaleString(en ? 'en-US' : 'ar-EG', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                    <button className="comment-act" onClick={() => { setEditingCommentId(c.id); setEditCommentText(c.content); }}>{en ? 'Edit' : 'تعديل'}</button>
                    <button className="comment-act danger" onClick={async () => {
                      if (window.confirm(en ? 'Delete this comment?' : 'حذف هذا التعليق؟')) { await api.deleteComment(c.id); await refresh(); }
                    }}>{en ? 'Delete' : 'حذف'}</button>
                  </div>
                </>
              )}
            </div>
          ))}
          {commentFor === m.id && (
            <div className="comment-form">
              <textarea className="textarea comment-editor" dir="auto" rows={3} autoFocus value={commentText}
                onChange={e => setCommentText(e.target.value)}
                onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); void saveComment(m.id); } }}
                placeholder={en ? 'Write a comment on this message — it will not change the message itself…' : 'اكتب تعليقًا على هذه الرسالة — لن يغيّر الرسالة نفسها…'} />
              <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
                <button className="btn small primary" onClick={() => void saveComment(m.id)} disabled={!commentText.trim()}>{en ? 'Add comment' : 'إضافة التعليق'}</button>
                <button className="btn small" onClick={() => { setCommentFor(null); setCommentText(''); }}>{en ? 'Cancel' : 'إلغاء'}</button>
                <span className="hint"><span className="kbd">Ctrl</span> + <span className="kbd">Enter</span> {en ? 'to save' : 'للحفظ'}</span>
              </div>
            </div>
          )}
        </div>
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
    );
  };

  /* The draft rendered exactly like the message it will become, in place at
     the end of the conversation — so the reader sees context while writing. */
  const renderLiveBubble = () => {
    const sp = activeSpeaker;
    const primary = isPrimarySpeaker(sp);
    return (
      <article className={`message focus-live ${sp?.id === 'myself' ? 'myself' : 'me'}`}
        style={primary ? undefined : { background: speakerTint(sp?.color, '24'), borderInlineStart: `4px solid ${sp?.color}` }}>
        <div className="msg-head">
          <span className="speaker-dot" style={{ background: sp?.color }} />
          <span className="sender" style={primary ? undefined : { color: sp?.color }}>{speakerDisplayName(sp, en)}</span>
          <span className="focus-live-badge">✎ {en ? 'Live output' : 'المخرجات المباشرة'}</span>
          {replyTo && <span className="focus-reply-note">↩&nbsp;{speakerDisplayName(speakerForMessage(replyTo, speakers), en)}</span>}
        </div>
        {replyTo && (
          <button type="button" className="reply-quote" onClick={() => jumpToMessage(replyTo.id)}>
            <span className="sender" style={{ color: speakerForMessage(replyTo, speakers).color }}>{speakerDisplayName(speakerForMessage(replyTo, speakers), en)}</span>
            <span className="reply-quote-text" dir="auto">{excerpt(replyTo.content, 110) || (replyTo.attachments?.length ? '📎' : '')}</span>
          </button>
        )}
        {draft.trim() || pending.length > 0
          ? <MessageBody content={draft} en={en} />
          : <div className="focus-live-empty" dir="auto">{en ? 'Your words will appear here, exactly as they will read in the conversation…' : 'ستظهر كلماتك هنا تمامًا كما ستُقرأ في المحادثة…'}</div>}
        {pending.length > 0 && (
          <div className="att-row">
            {pending.map(p => (
              <span key={p.stored_name} className="att-card"><span className="att-ico">{p.kind === 'image' ? '🖼' : p.kind === 'pdf' ? '📕' : '📎'}</span><span className="att-name" dir="auto">{p.filename}</span></span>
            ))}
          </div>
        )}
      </article>
    );
  };

  const renderAnalysisSection = () => (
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
  );

  if (!branch) return <div className="empty"><div className="big">{en ? 'No branches yet.' : 'لا توجد فروع بعد.'}</div></div>;

  return (
    <div className={`workspace tab-${wsTab} ${focusMode ? 'focus-mode' : ''}`}>
      <div className="ws-tabs" role="tablist" aria-label={en ? 'Workspace' : 'مساحة العمل'}>
        <button role="tab" aria-selected={wsTab === 'content'} className={wsTab === 'content' ? 'active' : ''} onClick={() => switchTab('content')}>
          {en ? 'Content' : 'المحتوى'}
        </button>
        <button role="tab" aria-selected={wsTab === 'branches'} className={wsTab === 'branches' ? 'active' : ''} onClick={() => switchTab('branches')}>
          {en ? 'Branches' : 'الفروع'} <span className="ws-tab-count">{conv.branches.length}</span>
        </button>
        <span className="ws-mode-toggle" role="tablist" aria-label={en ? 'Writing workspace' : 'مساحة الكتابة'}>
          <button role="tab" aria-selected={focusMode} className={focusMode ? 'active' : ''} onClick={() => void setFocusMode(true)}>
            ◎ {en ? 'Focus' : 'تركيز'}
          </button>
          <button role="tab" aria-selected={!focusMode} className={!focusMode ? 'active' : ''} onClick={() => void setFocusMode(false)}>
            {en ? 'Conversation' : 'محادثة'}
          </button>
        </span>
        {editingMsg && <span className="ws-editing-note">✎ {en ? 'Editing a message in the editor' : 'تعديل رسالة في المحرّر'}</span>}
      </div>

      <div className="ws-content-row">
        {branchChapters.length > 0 && (
          <aside className="outline-rail" aria-label={en ? 'Conversation outline' : 'مخطط المحادثة'}>
            <div className="outline-track">
              {branchChapters.map((ch, i) => {
                const startMsg = branch.messages.find(m => m.id === ch.start_message_id);
                const idx = branch.messages.findIndex(m => m.id === ch.start_message_id);
                const frac = markerFraction(idx, branch.messages.length);
                const pos = chapterPosition(ch, branch.messages);
                return (
                  <div key={ch.id} className="outline-marker-wrap" style={{ top: `${frac * 100}%` }}>
                    <button
                      className={`outline-marker ${i === activeChapter ? 'active' : ''}`}
                      onClick={() => jumpToMessage(ch.start_message_id)}
                      onContextMenu={e => { e.preventDefault(); openChapterCreate(startMsg || branch.messages[idx]); }}
                      aria-label={ch.title}
                    >
                      <span className="outline-tick" />
                      <span className="outline-tip">
                        <span className="outline-tip-title" dir="auto">{ch.title}</span>
                        <span className="outline-tip-meta">{en ? `Message ${pos.index} of ${pos.total}` : `رسالة ${pos.index} من ${pos.total}`}</span>
                        {startMsg?.content && <span className="outline-tip-preview" dir="auto">{excerpt(startMsg.content.replace(/\s+/g, ' '), 90)}</span>}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </aside>
        )}

      <div className="ws-main">
        {focusMode ? (
          /* Focus Mode: one continuous conversation on the physical left,
             the Preview Editor on the physical right. The draft is rendered
             as the next message in context — or in place while editing — so
             the writing always happens inside the conversation. */
          <div className="focus-stage" aria-label={en ? 'Focus writing workspace' : 'مساحة كتابة التركيز'}>
            <section className="focus-col focus-preview-col focus-stream" ref={focusStreamRef}
              onScroll={() => computeActiveChapter()}
              aria-label={en ? 'Conversation and live output' : 'المحادثة والمخرجات المباشرة'}>
              <div className="focus-stream-inner">
                {renderWorkspaceHead()}
                {branchChapters.length > 0 && (
                  <div className="focus-chapters" aria-label={en ? 'Chapters' : 'الفصول'}>
                    <span className="focus-chapters-label">{en ? 'Chapters' : 'الفصول'}</span>
                    {branchChapters.map((ch, i) => (
                      <button key={ch.id} type="button"
                        className={`focus-chapter-pill${i === activeChapter ? ' active' : ''}`}
                        onClick={() => jumpToMessage(ch.start_message_id)}>
                        <span className="focus-chapter-num">{i + 1}</span>
                        <span dir="auto">{ch.title}</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="focus-thread-label">
                  <span dir="auto">{branch.title}</span>
                  <span className="kind">
                    {branch.kind !== 'main' && (en ? 'BRANCH' : 'فرع')}
                    {childBranches.length > 0 && <>{branch.kind !== 'main' && ' · '}{childBranches.length} ↳</>}
                  </span>
                </div>

                {branch.messages.length === 0 && (
                  <div className="empty">
                    <div className="big">{en ? 'This line is empty.' : 'هذا الخط فارغ.'}</div>
                    {en ? 'Write the first thought in the editor.' : 'اكتب أول فكرة في المحرّر.'}
                  </div>
                )}

                <div className="thread">
                  {branch.messages.map(m => (
                    <Fragment key={m.id}>
                      {chaptersByStart.get(m.id) && renderChapterDivider(m)}
                      {renderMessageCard(m, editingMsg?.id === m.id ? { speaker: activeSpeaker } : undefined)}
                    </Fragment>
                  ))}
                  {!editingMsg && renderLiveBubble()}
                </div>
                <div ref={endRef} />
                {renderAnalysisSection()}
              </div>
            </section>

            <section className="focus-col focus-editor-col" style={{ background: speakerTint(activeSpeaker?.color, '12') }}>
              <div className="focus-editor-top">
                <span className="focus-editor-label">{en ? 'Preview editor' : 'محرّر المعاينة'}</span>
                {renderSpeakerPicker()}
              </div>
              {editingMsg && (
                <div className="edit-bar" role="status">
                  <span className="edit-bar-label">✎ {en ? 'Editing message' : 'تعديل رسالة'} <b>{speakerDisplayName(speakerForMessage(editingMsg, speakers), en)}</b></span>
                  <span className="edit-bar-text" dir="auto">{excerpt(editingMsg.content, 80)}</span>
                  <span className="edit-bar-actions">
                    <button className="btn small primary" onClick={() => void saveEdit()} disabled={!draft.trim() && !(editingMsg.attachments?.length)}>{en ? 'Save changes' : 'حفظ التغييرات'}</button>
                    <button className="btn small" onClick={() => cancelEdit()}>{en ? 'Cancel' : 'إلغاء'}</button>
                  </span>
                </div>
              )}
              {replyTo && (
                <div className="reply-bar">
                  <span className="reply-bar-label">{en ? 'Replying to' : 'الرد على'} <b>{speakerDisplayName(speakerForMessage(replyTo, speakers), en)}</b></span>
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
              <div className="focus-toolbar" role="toolbar" aria-label={en ? 'Formatting' : 'التنسيق'}>
                {FOCUS_TOOLS.map(t => (
                  <button key={t.key} type="button" className="focus-tool" title={en ? t.titleEn : t.titleAr}
                    onMouseDown={e => e.preventDefault()} onClick={() => runFocusTool(t.key)}>{t.label}</button>
                ))}
              </div>
              <textarea
                ref={focusEditorRef}
                className="focus-textarea"
                dir="auto" value={draft} onChange={e => setDraft(e.target.value)}
                onKeyDown={e => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); void send(); }
                  else if (e.key === 'Escape' && editingMsg) { e.preventDefault(); cancelEdit(); }
                }}
                placeholder={editingMsg
                  ? (en ? 'Edit the message — the live output updates on the left…' : 'عدّل الرسالة — تتحدّث المخرجات المباشرة على اليسار…')
                  : (en ? `Write as ${speakerDisplayName(activeSpeaker, en)}… Markdown, $math$, code fences and tables are supported.` : `اكتب بصفتك ${speakerDisplayName(activeSpeaker, en)}… يدعم Markdown والرياضيات $…$ وكتل الكود والجداول.`)}
              />
              <div className="composer-row focus-editor-foot">
                <span style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button className="btn small" disabled={!!editingMsg} title={editingMsg ? (en ? 'Attachments belong to new messages' : 'المرفقات للرسائل الجديدة') : undefined} onClick={() => void pickFiles()}>📎 {en ? 'Attach file' : 'إرفاق ملف'}</button>
                  <span className="hint"><span className="kbd">Ctrl</span> + <span className="kbd">Enter</span> {editingMsg ? (en ? 'to save changes' : 'لحفظ التغييرات') : (en ? 'to commit' : 'للاعتماد')}{editingMsg && <> · <span className="kbd">Esc</span> {en ? 'cancel' : 'للإلغاء'}</>}</span>
                </span>
                {editingMsg ? (
                  <button className="btn primary" onClick={() => void saveEdit()} disabled={!draft.trim() && !(editingMsg.attachments?.length)}>
                    {en ? 'Save changes' : 'حفظ التغييرات'}
                  </button>
                ) : (
                  <button className="btn primary" onClick={() => void send()} disabled={!draft.trim() && pending.length === 0}>
                    ✓ {en ? 'Commit message' : 'اعتماد الرسالة'}
                  </button>
                )}
              </div>
            </section>
          </div>
        ) : (
          <>
          <div className="ws-scroll" ref={wsScrollRef} onScroll={() => computeActiveChapter()}>
            <div className="ws-inner">
              {renderWorkspaceHead()}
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
                {branch.messages.map(m => (
                  <Fragment key={m.id}>
                    {chaptersByStart.get(m.id) && renderChapterDivider(m)}
                    {renderMessageCard(m)}
                  </Fragment>
                ))}
              </div>

              <div ref={endRef} />
              {renderAnalysisSection()}
            </div>
          </div>
        <div className="composer">
          <div className="composer-inner">
            {renderSpeakerPicker()}
            {editingMsg && (
              <div className="edit-bar" role="status">
                <span className="edit-bar-label">✎ {en ? 'Editing message' : 'تعديل رسالة'} <b>{speakerDisplayName(speakerForMessage(editingMsg, speakers), en)}</b></span>
                <span className="edit-bar-text" dir="auto">{excerpt(editingMsg.content, 80)}</span>
                <span className="edit-bar-actions">
                  <button className="btn small primary" onClick={() => void saveEdit()} disabled={!draft.trim() && !(editingMsg.attachments?.length)}>{en ? 'Save changes' : 'حفظ التغييرات'}</button>
                  <button className="btn small" onClick={() => cancelEdit()}>{en ? 'Cancel' : 'إلغاء'}</button>
                </span>
              </div>
            )}
            {replyTo && (
              <div className="reply-bar">
                <span className="reply-bar-label">{en ? 'Replying to' : 'الرد على'} <b>{speakerDisplayName(speakerForMessage(replyTo, speakers), en)}</b></span>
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
            <textarea
              ref={composerRef}
              className={editingMsg ? 'editing-textarea' : ''}
              dir="auto" value={draft} onChange={e => { setDraft(e.target.value); autosizeComposer(); }}
              onKeyDown={e => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); void send(); }
                else if (e.key === 'Escape' && editingMsg) { e.preventDefault(); cancelEdit(); }
              }}
              placeholder={editingMsg
                ? (en ? 'Edit the message… the preview updates above its place in the conversation.' : 'عدّل الرسالة… تتحدّث المعاينة في مكانها من المحادثة.')
                : (en ? `Write as ${speakerDisplayName(activeSpeaker, en)}… Markdown, $math$ and code fences are supported.` : `اكتب بصفتك ${speakerDisplayName(activeSpeaker, en)}… يدعم Markdown والرياضيات وكتل الكود.`)}
            />
            <div className="composer-row">
              <span style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                <button className="btn small" disabled={!!editingMsg} title={editingMsg ? (en ? 'Attachments belong to new messages' : 'المرفقات للرسائل الجديدة') : undefined} onClick={() => void pickFiles()}>📎 {en ? 'Attach file' : 'إرفاق ملف'}</button>
                <span className="hint"><span className="kbd">Ctrl</span> + <span className="kbd">Enter</span> {editingMsg ? (en ? 'to save changes' : 'لحفظ التغييرات') : (en ? 'to commit' : 'للاعتماد')}{editingMsg && <> · <span className="kbd">Esc</span> {en ? 'cancel' : 'للإلغاء'}</>}</span>
              </span>
              {editingMsg ? (
                <button className="btn primary" onClick={() => void saveEdit()} disabled={!draft.trim() && !(editingMsg.attachments?.length)}>
                  {en ? 'Save changes' : 'حفظ التغييرات'}
                </button>
              ) : (
                <button className="btn primary" onClick={() => void send()} disabled={!draft.trim() && pending.length === 0}>
                  ✓ {en ? 'Commit message' : 'اعتماد الرسالة'}
                </button>
              )}
            </div>
          </div>
        </div>
          </>
        )}
      </div>
      </div>{/* /ws-content-row */}

      <div className="ws-branches">
        <div className="ws-inner branches-inner">
          <div className="eyebrow">{en ? 'BRANCHES' : 'الفروع'}</div>
          <h2 className="branches-title">{en ? 'Branch tree' : 'شجرة الفروع'}</h2>
          <p className="hint branches-hint">{en ? 'Every branch is independent. Nothing written in a branch ever appears in the main line. Select a branch to open it in the Content tab.' : 'كل فرع مستقل. لا يظهر شيء يُكتب في فرع داخل الخط الرئيسي أبدًا. اختر فرعًا لفتحه في تبويب المحتوى.'}</p>
          <p className="branches-hint">{en ? 'Currently in: ' : 'أنت الآن في: '}<b>{branch.title}</b> · {conv.branches.length} {en ? 'branch(es)' : 'فرعًا'}</p>
          <div className="tree-panel branches-panel">
            {renderTree(null, 0)}
          </div>
          <button className="btn" style={{ marginTop: 20 }} onClick={() => switchTab('content')}>{en ? '← Back to content' : 'العودة إلى المحتوى ←'}</button>
        </div>
      </div>

      {ctxMenu && createPortal(
        <div className="ctx-menu" ref={ctxRef} style={{ top: ctxMenu.y, left: ctxMenu.x }}
          onMouseDown={e => e.stopPropagation()} onContextMenu={e => e.preventDefault()}>
          <button className="ctx-item" onClick={() => { const m = ctxMenu.m; setCtxMenu(null); openAnnFor(m); }}>
            <span className="ctx-ico">♞</span><span>{en ? 'Label' : 'تصنيف'}</span>
          </button>
          <button className="ctx-item" onClick={() => { const m = ctxMenu.m; setCtxMenu(null); startEdit(m); }}>
            <span className="ctx-ico">✎</span><span>{en ? 'Edit message' : 'تعديل الرسالة'}</span>
          </button>
          <button className="ctx-item" onClick={() => { const m = ctxMenu.m; setCtxMenu(null); setCommentFor(m.id); setCommentText(''); setEditingCommentId(null); }}>
            <span className="ctx-ico">💬</span><span>{en ? 'Add comment' : 'إضافة تعليق'}{(ctxMenu.m.comments?.length || 0) > 0 ? ` (${ctxMenu.m.comments!.length})` : ''}</span>
          </button>
          <button className={`ctx-item ${ctxMenu.m.isSpark || ctxMenu.m.is_spark ? 'spark-on' : ''}`} onClick={async () => {
            const m = ctxMenu.m; setCtxMenu(null);
            const on = await api.toggleSpark(m.id);
            await refresh();
            toast(on ? (en ? '✦ Marked as Spark.' : '✦ وُسمت كشرارة.') : (en ? 'Spark removed.' : 'أُزيلت الشرارة.'));
          }}>
            <span className="ctx-ico">✦</span><span>{(ctxMenu.m.isSpark || ctxMenu.m.is_spark) ? (en ? 'Remove Spark' : 'إزالة الشرارة') : (en ? 'Add Spark' : 'إضافة شرارة')}</span>
          </button>
          <button className="ctx-item" onClick={() => {
            const m = ctxMenu.m; setCtxMenu(null);
            if (editingMsg) { if (!confirmDiscardEdit()) return; cancelEdit(true); }
            setReplyTo(m);
            requestAnimationFrame(() => focusActiveEditor());
          }}>
            <span className="ctx-ico">↩</span><span>{en ? 'Reply' : 'ردّ'}</span>
          </button>
          <button className="ctx-item" onClick={() => { const m = ctxMenu.m; setCtxMenu(null); openChapterCreate(m); }}>
            <span className="ctx-ico">§</span><span>{chaptersByStart.get(ctxMenu.m.id) ? (en ? `Rename chapter “${chaptersByStart.get(ctxMenu.m.id)!.title}”` : `إعادة تسمية فصل «${chaptersByStart.get(ctxMenu.m.id)!.title}»`) : (en ? 'Add chapter (topic)' : 'إضافة فصل (موضوع المحادثة)')}</span>
          </button>
          <button className="ctx-item" onClick={() => { setBranchFrom(ctxMenu.m); setPreset('why-right'); setCtxMenu(null); }}>
            <span className="ctx-ico">↳</span><span>{en ? 'Branch from here' : 'فرع من هنا'}</span>
          </button>
          <div className="ctx-sep" />
          <button className="ctx-item" onClick={async () => { const id = ctxMenu.m.id; setCtxMenu(null); await api.moveMessage(id, 'up'); await refresh(); }}>
            <span className="ctx-ico">↑</span><span>{en ? 'Move up' : 'نقل لأعلى'}</span>
          </button>
          <button className="ctx-item" onClick={async () => { const id = ctxMenu.m.id; setCtxMenu(null); await api.moveMessage(id, 'down'); await refresh(); }}>
            <span className="ctx-ico">↓</span><span>{en ? 'Move down' : 'نقل لأسفل'}</span>
          </button>
          {chaptersByStart.get(ctxMenu.m.id) && (
            <button className="ctx-item danger" onClick={async () => { const ch = chaptersByStart.get(ctxMenu.m.id)!; setCtxMenu(null); await deleteChapter(ch); }}>
              <span className="ctx-ico">§</span><span>{en ? 'Delete chapter' : 'حذف الفصل'}</span>
            </button>
          )}
          <div className="ctx-sep" />
          <button className="ctx-item danger" onClick={async () => {
            const m = ctxMenu.m; setCtxMenu(null);
            if (window.confirm(en ? 'Delete this message? Its comments and Spark go with it, any chapter starting here is removed, and branches from it keep their content.' : 'حذف هذه الرسالة؟ ستُحذف معها تعليقاتها وشرارتها، ويُزال أي فصل يبدأ هنا، وتبقى الفروع المنبثقة منها كما هي.')) {
              if (editingMsg?.id === m.id) cancelEdit(true);
              await api.deleteMessage(m.id); await refresh();
            }
          }}>
            <span className="ctx-ico">✕</span><span>{en ? 'Delete message' : 'حذف الرسالة'}</span>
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

      {(chapterFor || renamingChapter) && (
        <div className="modal-back" onClick={() => { setChapterFor(null); setRenamingChapter(null); setChapterTitle(''); }}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h3>{renamingChapter ? (en ? 'Rename chapter' : 'إعادة تسمية الفصل') : (en ? 'Add a chapter to the outline' : 'إضافة فصل إلى المخطط')}</h3>
            <p className="sub">«{excerpt((renamingChapter ? branch.messages.find(m => m.id === renamingChapter.start_message_id) : chapterFor)?.content || '', 120)}»<br />{en ? 'A chapter starts at this message and runs until the next one. Give it your own title.' : 'يبدأ الفصل عند هذه الرسالة ويستمر حتى الفصل التالي. أعطِه عنوانك الخاص.'}</p>
            <div className="field">
              <label>{en ? 'Chapter title' : 'عنوان الفصل'}</label>
              <input className="input" dir="auto" value={chapterTitle} onChange={e => setChapterTitle(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') void submitChapter(); }}
                placeholder={en ? 'e.g. Understanding the problem' : 'مثال: فهم المشكلة'} autoFocus />
            </div>
            <div className="modal-actions">
              <button className="btn" onClick={() => { setChapterFor(null); setRenamingChapter(null); setChapterTitle(''); }}>{en ? 'Cancel' : 'إلغاء'}</button>
              <button className="btn primary" disabled={!chapterTitle.trim()} onClick={() => void submitChapter()}>{renamingChapter ? (en ? 'Save title' : 'حفظ العنوان') : (en ? 'Add chapter §' : 'إضافة الفصل §')}</button>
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
