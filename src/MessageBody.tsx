import { useEffect, useMemo, useRef } from 'react';
import { marked, type Tokens } from 'marked';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import sql from 'highlight.js/lib/languages/sql';
import xml from 'highlight.js/lib/languages/xml';
import css from 'highlight.js/lib/languages/css';
import json from 'highlight.js/lib/languages/json';
import bash from 'highlight.js/lib/languages/bash';
import DOMPurify from 'dompurify';
import katex from 'katex';
import 'highlight.js/styles/github-dark.css';
import 'katex/dist/katex.min.css';

const LANGS: Record<string, (hljs: typeof import('highlight.js/lib/core').default) => unknown> = {
  javascript, typescript, python, go, java, c, cpp, sql, xml, css, json, bash,
};
// Aliases users commonly type in fences.
const ALIASES: Record<string, string> = {
  js: 'javascript', ts: 'typescript', py: 'python', golang: 'go', sh: 'bash', shell: 'bash',
  htm: 'xml', html: 'xml', cplusplus: 'cpp', 'c++': 'cpp',
};

let registered = false;
function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function setupMarked() {
  if (registered) return;
  registered = true;
  for (const [name, fn] of Object.entries(LANGS)) {
    try { hljs.registerLanguage(name, fn as never); } catch { /* already registered */ }
  }
  marked.use({
    breaks: true,
    gfm: true,
    renderer: {
      code(token: Tokens.Code) {
        const text = token.text;
        let lang = (token.lang || '').trim().toLowerCase().split(/\s+/)[0];
        if (ALIASES[lang]) lang = ALIASES[lang];
        let value: string;
        let used = lang;
        if (lang && hljs.getLanguage(lang)) {
          value = hljs.highlight(text, { language: lang }).value;
        } else if (!lang) {
          const auto = hljs.highlightAuto(text, Object.keys(LANGS));
          if (auto.relevance > 0) { value = auto.value; used = auto.language || ''; }
          else { value = escapeHtml(text); used = ''; }
        } else {
          value = escapeHtml(text);
        }
        const cls = used ? ` language-${used.replace(/[^a-z0-9-]/g, '')}` : '';
        return `<pre><code class="hljs${cls}">${value}</code></pre>`;
      },
    },
  });
}
setupMarked();

/**
 * Extract LaTeX math ($…$, $$…$$, \(…\), \[…\]) before Markdown parsing so
 * `*`, `_`, `<` inside equations are never mangled, then swap the rendered
 * KaTeX HTML back in after sanitizing. Fenced code blocks are left alone.
 * The stored Markdown keeps the original LaTeX source untouched.
 */
function renderWithMath(content: string): string {
  const maths: { tex: string; display: boolean }[] = [];
  const stash = (tex: string, display: boolean) => {
    maths.push({ tex, display });
    return `INNERTALKMATH${maths.length - 1}`;
  };
  const protect = (seg: string) => seg
    .replace(/\\\[([\s\S]*?)\\\]/g, (_m, tex) => stash(tex, true))
    .replace(/\\\(([\s\S]*?)\\\)/g, (_m, tex) => stash(tex, false))
    .replace(/\$\$([\s\S]*?)\$\$/g, (_m, tex) => stash(tex, true))
    .replace(/(?<!\\)\$([^$\n]+?)\$(?!\d)/g, (m, tex) => {
      const t = String(tex);
      if (!t.trim() || t.startsWith(' ') || t.endsWith(' ')) return m;
      return stash(t, false);
    });
  const parts = (content || '').split(/(```[\s\S]*?```)/g);
  const guarded = parts.map(p => (p.startsWith('```') ? p : protect(p))).join('');

  const raw = marked.parse(guarded, { async: false }) as string;
  let html = DOMPurify.sanitize(raw, { ADD_TAGS: ['input'], ADD_ATTR: ['type', 'checked', 'disabled'] });
  maths.forEach((mth, i) => {
    let rendered: string;
    try {
      rendered = katex.renderToString(mth.tex.trim(), { displayMode: mth.display, throwOnError: true });
    } catch {
      rendered = `<span class="math-error" dir="ltr">${mth.display ? '$$' : '$'}${escapeHtml(mth.tex)}${mth.display ? '$$' : '$'}</span>`;
    }
    const wrapped = mth.display
      ? `<div class="math-display" dir="ltr">${rendered}</div>`
      : `<span class="math-inline" dir="ltr">${rendered}</span>`;
    html = html.split(`INNERTALKMATH${i}`).join(wrapped);
  });
  return html;
}

export default function MessageBody({ content, en }: { content: string; en: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const html = useMemo(() => renderWithMath(content || ''), [content]);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    root.querySelectorAll('pre').forEach(pre => {
      if (pre.querySelector('.code-copy-btn')) return;
      const codeEl = pre.querySelector('code');
      const m = codeEl?.className.match(/language-([\w-]+)/);
      if (m) {
        const s = document.createElement('span');
        s.className = 'code-lang';
        s.textContent = m[1];
        pre.appendChild(s);
      }
      const btn = document.createElement('button');
      btn.className = 'code-copy-btn';
      btn.textContent = en ? 'Copy' : 'نسخ';
      btn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(codeEl?.textContent || '');
          btn.textContent = en ? 'Copied ✓' : 'تم النسخ ✓';
          setTimeout(() => { btn.textContent = en ? 'Copy' : 'نسخ'; }, 1600);
        } catch { /* clipboard unavailable */ }
      });
      pre.appendChild(btn);
    });
  }, [html, en]);

  return <div ref={ref} className="msg-body msg-md" dir="auto" dangerouslySetInnerHTML={{ __html: html }} />;
}
