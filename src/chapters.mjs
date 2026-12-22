/**
 * Group a branch line's ordered messages into Chapter sections.
 * A Chapter spans from its start message until the next Chapter begins
 * (in the same branch). Messages before the first Chapter form one
 * unmarked leading section (`chapter: null`). Pure + derived fresh on
 * every render, so renames/removals/moves sync automatically.
 */
export function chapterSections(messages, chapters) {
  const list = Array.isArray(messages) ? messages : [];
  const byStart = new Map();
  for (const ch of chapters || []) byStart.set(ch.start_message_id, ch);
  const sections = [];
  let current = { chapter: null, messages: [] };
  for (const m of list) {
    const ch = byStart.get(m.id);
    if (ch) {
      if (current.messages.length || current.chapter) sections.push(current);
      current = { chapter: ch, messages: [m] };
    } else {
      current.messages.push(m);
    }
  }
  if (current.messages.length || current.chapter) sections.push(current);
  return sections.map(s => ({ ...s, count: s.messages.length }));
}

export default { chapterSections };
