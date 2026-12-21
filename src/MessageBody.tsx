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
import 'highlight.js/styles/github-dark.css';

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

export default function MessageBody({ content, en }: { content: string; en: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const html = useMemo(() => {
    const raw = marked.parse(content || '', { async: false }) as string;
    return DOMPurify.sanitize(raw);
  }, [content]);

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
