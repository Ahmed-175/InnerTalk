/**
 * Pure text helpers for the Focus Mode editor (experiment):
 * slash-command detection/filtering and Markdown snippet insertion.
 * The stored message content stays plain Markdown, so Classic Mode
 * renders Focus output without any conversion.
 */

export const FOCUS_ITEMS = [
  { key: 'h1', ar: 'عنوان رئيسي', en: 'Heading 1', hints: 'h1 title heading عنوان رئيسي كبير', kind: 'prefix', text: '# ' },
  { key: 'h2', ar: 'عنوان فرعي', en: 'Heading 2', hints: 'h2 subtitle heading عنوان فرعي', kind: 'prefix', text: '## ' },
  { key: 'h3', ar: 'عنوان صغير', en: 'Heading 3', hints: 'h3 heading عنوان صغير', kind: 'prefix', text: '### ' },
  { key: 'bold', ar: 'عريض', en: 'Bold', hints: 'bold strong عريض غامق', kind: 'wrap', before: '**', after: '**', placeholder: 'نص عريض' },
  { key: 'italic', ar: 'مائل', en: 'Italic', hints: 'italic emphasis مائل', kind: 'wrap', before: '*', after: '*', placeholder: 'نص مائل' },
  { key: 'bullet', ar: 'قائمة نقطية', en: 'Bulleted list', hints: 'bullet list ul قائمة نقطية نقاط', kind: 'prefix-lines', text: '- ' },
  { key: 'numbered', ar: 'قائمة مرقّمة', en: 'Numbered list', hints: 'numbered ol list قائمة مرقمة أرقام', kind: 'prefix-lines-numbered' },
  { key: 'checklist', ar: 'قائمة مهام', en: 'Checklist', hints: 'todo checklist task checkbox مهام قائمة تحقق', kind: 'prefix-lines', text: '- [ ] ' },
  { key: 'quote', ar: 'اقتباس', en: 'Quote', hints: 'quote blockquote اقتباس', kind: 'prefix-lines', text: '> ' },
  { key: 'code', ar: 'كتلة كود', en: 'Code block', hints: 'code fence كود برمجة', kind: 'insert', text: '\n```\n\n```\n', caretOffset: 5 },
  { key: 'inline-code', ar: 'كود مضمّن', en: 'Inline code', hints: 'code inline كود', kind: 'wrap', before: '`', after: '`', placeholder: 'code' },
  { key: 'math', ar: 'معادلة', en: 'Equation', hints: 'math latex equation معادلة رياضيات', kind: 'insert', text: '\n$$\n\n$$\n', caretOffset: 3 },
  { key: 'math-inline', ar: 'معادلة مضمّنة', en: 'Inline equation', hints: 'math inline latex معادلة', kind: 'wrap', before: '$', after: '$', placeholder: 'x^2' },
  { key: 'table', ar: 'جدول', en: 'Table', hints: 'table grid جدول', kind: 'insert', text: '\n| العنوان أ | العنوان ب |\n| --- | --- |\n|  |  |\n', caretOffset: 14 },
  { key: 'divider', ar: 'فاصل', en: 'Divider', hints: 'divider hr separator فاصل خط', kind: 'insert', text: '\n\n---\n\n' },
  { key: 'link', ar: 'رابط', en: 'Link', hints: 'link url رابط', kind: 'wrap', before: '[', after: '](https://)', placeholder: 'نص الرابط' },
];

const byKey = new Map(FOCUS_ITEMS.map(i => [i.key, i]));

/** Detect a `/query` slash trigger immediately before the caret on its line. */
export function detectSlash(text, caret) {
  const upto = (text || '').slice(0, caret);
  const nl = upto.lastIndexOf('\n');
  const lineStart = nl === -1 ? 0 : nl + 1;
  const before = upto.slice(lineStart);
  const m = before.match(/^\s*\/([^\s/]*)$/);
  if (!m) return null;
  return { query: m[1], start: lineStart + before.indexOf('/') };
}

export function filterFocusItems(query) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return FOCUS_ITEMS;
  return FOCUS_ITEMS.filter(i =>
    i.key.includes(q) || i.en.toLowerCase().includes(q) || i.ar.includes(q) || i.hints.includes(q));
}

function lineStartOf(text, pos) {
  const nl = text.lastIndexOf('\n', pos - 1);
  return nl === -1 ? 0 : nl + 1;
}
function lineEndOf(text, pos) {
  const nl = text.indexOf('\n', pos);
  return nl === -1 ? text.length : nl;
}

/** Apply an item to (text, selStart, selEnd). Returns { text, caret, selEnd? } */
export function applyFocusItem(text, selStart, selEnd, key) {
  const item = byKey.get(key);
  if (!item) return { text, caret: selStart };
  const s = Math.min(selStart, selEnd), e = Math.max(selStart, selEnd);

  if (item.kind === 'wrap') {
    const inner = text.slice(s, e) || item.placeholder || '';
    const caretStart = s + item.before.length;
    return {
      text: text.slice(0, s) + item.before + inner + item.after + text.slice(e),
      caret: caretStart,
      selEnd: caretStart + inner.length,
    };
  }
  if (item.kind === 'prefix') {
    const ls = lineStartOf(text, s);
    return { text: text.slice(0, ls) + item.text + text.slice(ls), caret: s + item.text.length };
  }
  if (item.kind === 'prefix-lines' || item.kind === 'prefix-lines-numbered') {
    const ls = lineStartOf(text, s), le = lineEndOf(text, e === s ? s : e - 1);
    const block = text.slice(ls, le);
    const lines = block.split('\n');
    const out = lines.map((ln, i) => {
      const pfx = item.kind === 'prefix-lines-numbered' ? `${i + 1}. ` : item.text;
      // Already-prefixed single lines toggle off (heading/list convenience).
      if (lines.length === 1 && item.kind === 'prefix-lines' && ln.startsWith(pfx)) return ln.slice(pfx.length);
      return pfx + ln;
    }).join('\n');
    return { text: text.slice(0, ls) + out + text.slice(le), caret: ls + out.length };
  }
  // insert-block at caret
  const off = item.caretOffset ?? item.text.length;
  return { text: text.slice(0, s) + item.text + text.slice(e), caret: s + Math.min(off, item.text.length) };
}

/** Replace a detected slash query with the chosen item's snippet. */
export function applySlash(text, caretPos, slash, key) {
  const without = text.slice(0, slash.start) + text.slice(caretPos);
  return applyFocusItem(without, slash.start, slash.start, key);
}

export default { FOCUS_ITEMS, detectSlash, filterFocusItems, applyFocusItem, applySlash };
