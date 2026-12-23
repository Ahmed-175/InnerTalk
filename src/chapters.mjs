/**
 * Pure Conversation Outline (chapters) logic.
 *
 * A chapter is anchored at its first message. Outline order is always the
 * order of those anchor messages — moving messages reorders the outline,
 * and a chapter whose anchor no longer exists (or is in another branch)
 * is dropped rather than left dangling.
 */

/** Chapters of one branch, in message order; anchors not in `messages` are dropped. */
export function orderedChapters(chapters, messages) {
  const pos = new Map((messages || []).map((m, i) => [m.id, i]));
  return (chapters || [])
    .filter(ch => pos.has(ch.start_message_id))
    .slice()
    .sort((a, b) => pos.get(a.start_message_id) - pos.get(b.start_message_id));
}

/** Map from start_message_id -> chapter (first one wins; the DB enforces uniqueness). */
export function chapterByStartMessage(chapters) {
  const map = new Map();
  for (const ch of chapters || []) {
    if (!map.has(ch.start_message_id)) map.set(ch.start_message_id, ch);
  }
  return map;
}

/**
 * Proportional position of a marker on the outline rail: the rail is a
 * vertical timeline of the whole conversation, so message i of n sits at
 * i / (n - 1). A single-message conversation puts its marker at the top.
 */
export function markerFraction(index, total) {
  if (!total || total <= 1) return 0;
  const clamped = Math.max(0, Math.min(index, total - 1));
  return clamped / (total - 1);
}

/**
 * Which chapter is "current" for a given scroll position: the last chapter
 * whose anchor message index is <= the first (partially) visible message
 * index. Returns -1 when the view is before the first chapter.
 */
export function activeChapterIndex(ordered, messages, firstVisibleIndex) {
  const pos = new Map((messages || []).map((m, i) => [m.id, i]));
  let active = -1;
  (ordered || []).forEach((ch, i) => {
    const p = pos.get(ch.start_message_id);
    if (p !== undefined && p <= firstVisibleIndex) active = i;
  });
  return active;
}

/** 1-based human position of a chapter anchor, e.g. { index: 3, total: 8 }. */
export function chapterPosition(chapter, messages) {
  const i = (messages || []).findIndex(m => m.id === chapter?.start_message_id);
  return { index: i < 0 ? 0 : i + 1, total: (messages || []).length };
}

export default { orderedChapters, chapterByStartMessage, markerFraction, activeChapterIndex, chapterPosition };
