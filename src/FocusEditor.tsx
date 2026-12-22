import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import MessageBody from './MessageBody';
import { detectSlash, filterFocusItems, applyFocusItem, applySlash, type FocusItem } from './focusEdit.mjs';

interface Props {
  value: string;
  onChange: (v: string) => void;
  en: boolean;
  placeholder?: string;
  /** Ctrl/Cmd+Enter submits (composer) or saves (inline edit). */
  onSubmit?: () => void;
  autoFocus?: boolean;
  rows?: number;
}

const TOOLBAR: { key: string; label: string; titleAr: string; titleEn: string }[] = [
  { key: 'bold', label: 'B', titleAr: 'عريض', titleEn: 'Bold' },
  { key: 'italic', label: 'I', titleAr: 'مائل', titleEn: 'Italic' },
  { key: 'h1', label: 'H1', titleAr: 'عنوان رئيسي', titleEn: 'Heading 1' },
  { key: 'h2', label: 'H2', titleAr: 'عنوان فرعي', titleEn: 'Heading 2' },
  { key: 'bullet', label: '•', titleAr: 'قائمة نقطية', titleEn: 'Bulleted list' },
  { key: 'numbered', label: '1.', titleAr: 'قائمة مرقّمة', titleEn: 'Numbered list' },
  { key: 'checklist', label: '☑', titleAr: 'قائمة مهام', titleEn: 'Checklist' },
  { key: 'quote', label: '❝', titleAr: 'اقتباس', titleEn: 'Quote' },
  { key: 'code', label: '</>', titleAr: 'كتلة كود', titleEn: 'Code block' },
  { key: 'math', label: 'fx', titleAr: 'معادلة', titleEn: 'Equation' },
  { key: 'table', label: '▦', titleAr: 'جدول', titleEn: 'Table' },
  { key: 'divider', label: '—', titleAr: 'فاصل', titleEn: 'Divider' },
  { key: 'link', label: '🔗', titleAr: 'رابط', titleEn: 'Link' },
];

/**
 * Focus Mode editor: roomy auto-growing Markdown textarea with a quiet
 * formatting toolbar, a `/` slash menu, and an optional live preview.
 * Content is plain Markdown — identical storage to Classic Mode.
 */
export default function FocusEditor({ value, onChange, en, placeholder, onSubmit, autoFocus, rows = 6 }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [slashOpen, setSlashOpen] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  const [preview, setPreview] = useState(false);

  const slash = (() => {
    const el = ref.current;
    if (!el || document.activeElement !== el) return null;
    return detectSlash(el.value, el.selectionStart ?? el.value.length);
  })();
  const items: FocusItem[] = slash && slashOpen ? filterFocusItems(slash.query) : [];

  // Auto-grow up to a comfortable cap, then scroll inside.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(Math.max(el.scrollHeight, rows * 28), window.innerHeight * 0.34)}px`;
  }, [value, rows, preview]);

  useEffect(() => {
    if (autoFocus && ref.current) {
      ref.current.focus();
      const end = ref.current.value.length;
      try { ref.current.setSelectionRange(end, end); } catch { /* noop */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyResult = (r: { text: string; caret: number; selEnd?: number }) => {
    onChange(r.text);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      try { el.setSelectionRange(r.caret, r.selEnd ?? r.caret); } catch { /* noop */ }
    });
  };

  const runItem = (key: string) => {
    const el = ref.current;
    if (!el) return;
    const s = el.selectionStart ?? value.length;
    const e = el.selectionEnd ?? s;
    applyResult(applyFocusItem(value, s, e, key));
  };

  const chooseSlash = (item: FocusItem) => {
    const el = ref.current;
    if (!el || !slash) return;
    const caret = el.selectionStart ?? value.length;
    setSlashOpen(false);
    applyResult(applySlash(value, caret, slash, item.key));
  };

  const refreshSlash = () => {
    const el = ref.current;
    if (!el) { setSlashOpen(false); return; }
    const st = detectSlash(el.value, el.selectionStart ?? el.value.length);
    setSlashOpen(!!st);
    setSlashIndex(0);
  };

  return (
    <div className="focus-editor">
      <div className="focus-toolbar" role="toolbar" aria-label={en ? 'Formatting' : 'التنسيق'}>
        {TOOLBAR.map(t => (
          <button key={t.key} type="button" className="focus-tool" title={en ? t.titleEn : t.titleAr}
            onMouseDown={e => e.preventDefault()} onClick={() => runItem(t.key)}>{t.label}</button>
        ))}
        <span className="focus-toolbar-spacer" />
        <button type="button" className={`focus-tool focus-preview-btn ${preview ? 'on' : ''}`}
          title={en ? 'Live preview' : 'معاينة مباشرة'}
          onMouseDown={e => e.preventDefault()} onClick={() => setPreview(p => !p)}>
          {en ? 'Preview' : 'معاينة'}
        </button>
      </div>

      <div className="focus-edit-wrap">
        <textarea
          ref={ref} className="textarea focus-textarea" dir="auto" value={value} rows={rows}
          placeholder={placeholder}
          onChange={e => { onChange(e.target.value); requestAnimationFrame(refreshSlash); }}
          onKeyDown={e => {
            if (slashOpen && items.length) {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSlashIndex(i => Math.min(i + 1, items.length - 1)); return; }
              if (e.key === 'ArrowUp') { e.preventDefault(); setSlashIndex(i => Math.max(i - 1, 0)); return; }
              if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); chooseSlash(items[Math.min(slashIndex, items.length - 1)]); return; }
              if (e.key === 'Escape') { e.preventDefault(); setSlashOpen(false); return; }
            } else if (e.key === 'Escape') {
              setSlashOpen(false);
            }
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && onSubmit) {
              e.preventDefault(); onSubmit();
            }
          }}
          onClick={() => requestAnimationFrame(refreshSlash)}
          onBlur={() => window.setTimeout(() => setSlashOpen(false), 120)}
        />
        {slashOpen && items.length > 0 && (
          <div className="slash-menu" role="listbox" aria-label={en ? 'Insert block' : 'إدراج كتلة'}>
            {items.map((it, i) => (
              <button key={it.key} type="button" role="option" aria-selected={i === slashIndex}
                className={`slash-item ${i === slashIndex ? 'active' : ''}`}
                onMouseDown={e => e.preventDefault()}
                onClick={() => chooseSlash(it)}>
                <span className="slash-ico">{it.key === 'h1' ? 'H1' : it.key === 'h2' ? 'H2' : it.key === 'h3' ? 'H3'
                  : it.key === 'bold' ? 'B' : it.key === 'italic' ? 'I' : it.key === 'bullet' ? '•'
                  : it.key === 'numbered' ? '1.' : it.key === 'checklist' ? '☑' : it.key === 'quote' ? '❝'
                  : it.key === 'code' || it.key === 'inline-code' ? '</>' : it.key.startsWith('math') ? 'fx'
                  : it.key === 'table' ? '▦' : it.key === 'divider' ? '—' : '🔗'}</span>
                <span>{en ? it.en : it.ar}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {preview && (
        <div className="focus-preview">
          <div className="focus-preview-label">{en ? 'Live preview — exactly as it will read' : 'معاينة مباشرة — كما ستُقرأ تمامًا'}</div>
          {value.trim()
            ? <MessageBody content={value} en={en} />
            : <div className="focus-preview-empty">{en ? 'Nothing to preview yet — start writing…' : 'لا شيء للمعاينة بعد — ابدأ الكتابة…'}</div>}
        </div>
      )}
    </div>
  );
}
