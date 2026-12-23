export interface Topic { id: string; name: string; color: string; created_at: string }
export interface Annotation {
  id: string; name: string; name_ar?: string | null; color: string;
  icon?: string | null; description?: string | null;
  is_default: number; isDefault?: boolean; created_at: string;
}
export interface Attachment {
  id: string; message_id: string; kind: 'image' | 'pdf' | 'file';
  filename: string; stored_name: string; mime: string; size_bytes: number; created_at: string;
}
export interface PendingAttachment {
  kind: 'image' | 'pdf' | 'file'; filename: string; stored_name: string; mime: string; size_bytes: number;
}
export interface MessageComment {
  id: string; message_id: string; content: string; created_at: string; updated_at: string;
}
export interface Chapter {
  id: string; conversation_id: string; branch_id: string; start_message_id: string;
  title: string; created_at: string; updated_at?: string;
}
export interface Speaker {
  id: string; name: string; name_ar?: string | null; color: string;
  is_primary?: number; isPrimary?: boolean; sort_order?: number; created_at?: string;
}
export interface Message {
  id: string; branch_id: string; sender: 'me' | 'myself'; content: string;
  speaker_id?: string | null; speakerId?: string | null;
  position: number; created_at: string; updated_at: string; annotationIds: string[];
  attachments?: Attachment[];
  reply_to_id?: string | null;
  is_spark?: number; isSpark?: boolean;
  comments?: MessageComment[];
}
export interface Branch {
  id: string; conversation_id: string; parent_branch_id: string | null;
  origin_message_id: string | null; title: string; kind: 'main' | 'branch';
  preset?: string | null; created_at: string; messages: Message[];
  chapters?: Chapter[];
}
export interface Conversation {
  id: string; title: string; topic_id: string | null; is_journal: number; isJournal?: boolean;
  journal_date?: string | null; created_at: string; updated_at: string; branches: Branch[];
}
export interface AnalysisResult {
  id: string; scope_type: 'message' | 'branch' | 'conversation'; scope_id: string;
  provider: string; content: string; created_at: string;
}
export interface Bootstrap {
  topics: Topic[]; annotations: Annotation[]; conversations: Conversation[];
  speakers?: Speaker[];
  journalEntries: { date: string; conversation_id: string }[];
  analysis: AnalysisResult[]; settings: Record<string, string>;
  attachments?: Attachment[];
  comments?: MessageComment[];
  chapters?: Chapter[];
}
export interface SearchHit {
  type: string; id: string; title?: string; content?: string; conversationId?: string;
  conversationTitle?: string; branchId?: string; branchTitle?: string;
  date?: string; scopeType?: string; scopeId?: string; createdAt?: string;
}

declare global {
  interface Window {
    innerTalk?: { invoke: (method: string, args?: unknown) => Promise<unknown>; platform: string };
  }
}

export async function invoke<T>(method: string, args?: unknown): Promise<T> {
  if (!window.innerTalk) {
    throw new Error('InnerTalk يجب أن يعمل داخل تطبيق سطح المكتب. شغّل: npm start');
  }
  return window.innerTalk.invoke(method, args) as Promise<T>;
}

export const api = {
  bootstrap: () => invoke<Bootstrap>('getBootstrap'),
  createConversation: (a: { title: string; topicId?: string | null }) => invoke<string>('createConversation', a),
  updateConversation: (a: { id: string; title?: string; topicId?: string | null }) => invoke<string>('updateConversation', a),
  deleteConversation: (id: string) => invoke<string>('deleteConversation', { id }),
  getOrCreateJournal: (date: string) => invoke<string>('getOrCreateJournal', { date }),
  createTopic: (a: { name: string; color?: string }) => invoke<string>('createTopic', a),
  updateTopic: (a: { id: string; name?: string; color?: string }) => invoke<string>('updateTopic', a),
  deleteTopic: (id: string) => invoke<string>('deleteTopic', { id }),
  createBranch: (a: { conversationId: string; parentBranchId?: string | null; originMessageId?: string | null; title: string; preset?: string | null }) =>
    invoke<string>('createBranch', a),
  renameBranch: (id: string, title: string) => invoke<string>('renameBranch', { id, title }),
  deleteBranch: (id: string) => invoke<string>('deleteBranch', { id }),
  addMessage: (a: { branchId: string; sender?: 'me' | 'myself'; speakerId?: string | null; content: string; attachments?: PendingAttachment[]; replyToId?: string | null }) => invoke<string>('addMessage', a),
  createSpeaker: (a: { name: string; nameAr?: string | null; color?: string }) => invoke<string>('createSpeaker', a),
  updateSpeaker: (a: { id: string; name?: string; nameAr?: string | null; color?: string }) => invoke<string>('updateSpeaker', a),
  deleteSpeaker: (id: string) => invoke<string>('deleteSpeaker', { id }),
  pickAttachments: () => invoke<PendingAttachment[]>('pickAttachments'),
  discardAttachment: (stored_name: string) => invoke<boolean>('discardAttachment', { stored_name }),
  openAttachment: (stored_name: string) => invoke<string>('openAttachment', { stored_name }),
  updateMessage: (a: { id: string; content?: string; sender?: 'me' | 'myself'; speakerId?: string | null }) => invoke<string>('updateMessage', a),
  deleteMessage: (id: string) => invoke<string>('deleteMessage', { id }),
  moveMessage: (id: string, direction: 'up' | 'down') => invoke<string>('moveMessage', { id, direction }),
  toggleSpark: (messageId: string) => invoke<boolean>('toggleSpark', { messageId }),
  createComment: (a: { messageId: string; content: string }) => invoke<string>('createComment', a),
  updateComment: (a: { id: string; content: string }) => invoke<string>('updateComment', a),
  deleteComment: (id: string) => invoke<string>('deleteComment', { id }),
  createChapter: (a: { branchId: string; startMessageId: string; title: string; conversationId?: string | null }) => invoke<string>('createChapter', a),
  renameChapter: (a: { id: string; title: string }) => invoke<string>('renameChapter', a),
  deleteChapter: (id: string) => invoke<string>('deleteChapter', { id }),
  createAnnotation: (a: { name: string; color?: string; description?: string | null }) => invoke<string>('createAnnotation', a),
  updateAnnotation: (a: { id: string; name?: string; color?: string; nameAr?: string; description?: string | null }) => invoke<string>('updateAnnotation', a),
  deleteAnnotation: (id: string) => invoke<string>('deleteAnnotation', { id }),
  toggleAnnotation: (messageId: string, annotationId: string) =>
    invoke<boolean>('toggleMessageAnnotation', { messageId, annotationId }),
  createAnalysis: (a: { scopeType: string; scopeId: string; content: string; provider?: string }) =>
    invoke<string>('createAnalysis', a),
  deleteAnalysis: (id: string) => invoke<string>('deleteAnalysis', { id }),
  setSetting: (key: string, value: string) => invoke<string>('setSetting', { key, value }),
  search: (a: { q?: string; topicId?: string | null; annotationId?: string | null; from?: string | null; to?: string | null }) =>
    invoke<SearchHit[]>('search', a),
  exportAll: () => invoke<unknown>('exportAll'),
  importAll: (data: unknown) => invoke<boolean>('importAll', data),
  clearAll: () => invoke<boolean>('clearAll'),
  backupDb: () => invoke<{ saved: boolean; filePath?: string }>('backupDb'),
};

export const todayLocal = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const fmtDate = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};
export const excerpt = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n)}…` : s);
