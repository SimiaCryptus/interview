/**
 * Safe, zero-dependency Markdown Documentation Reader for Cognotik Interview.
 * Renders docs/*.md with headings, tables, code blocks (with copy button),
 * lists, blockquotes, and cross-document navigation.
 */
import { themes } from './shared/theme-manifest.js';

const DOCS_CATALOG = [
  { id: 'onboarding', title: 'Agent Onboarding & Prompt', file: './docs/onboarding.md' },
  { id: 'cli', title: 'Node.js CLI Runner', file: './docs/cli.md' },
  { id: 'format', title: 'Question & Response Schema', file: './docs/format.md' },
  { id: 'model', title: 'Domain Model & Timing', file: './docs/model.md' },
  { id: 'embedding', title: 'Embedding Guide', file: './docs/embedding.md' },
  { id: 'architecture', title: 'Architecture Overview', file: './docs/architecture.md' },
];

const DOC_IDS = new Set(DOCS_CATALOG.map((d) => d.id));

/**
 * Rewrite relative `.md` links (e.g. `./format.md` or `cli.md`) to `?doc=<id>`.
 * @param {string} href
 */
function resolveDocHref(href) {
  const m = href.match(/^(?:\.\/)?([a-z0-9-]+)\.md(#.*)?$/i);
  if (m && DOC_IDS.has(m[1].toLowerCase())) {
    return `./docs.html?doc=${m[1].toLowerCase()}${m[2] || ''}`;
  }
  return href;
}

/**
 * Render inline Markdown (bold, italic, inline code, links) into a DocumentFragment.
 * @param {string} text
 * @returns {DocumentFragment}
 */
function renderInline(text) {
  const frag = document.createDocumentFragment();
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\[([^\]]+)\]\(([^)\s]+)\))/g;
  let last = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
    const tok = m[0];
    if (tok.startsWith('**')) {
      const el = document.createElement('strong');
      el.textContent = tok.slice(2, -2);
      frag.appendChild(el);
    } else if (tok.startsWith('`')) {
      const el = document.createElement('code');
      el.textContent = tok.slice(1, -1);
      frag.appendChild(el);
    } else if (tok.startsWith('*')) {
      const el = document.createElement('em');
      el.textContent = tok.slice(1, -1);
      frag.appendChild(el);
    } else if (m[2] && m[3]) {
      const rawHref = m[3];
      if (!/^javascript:/i.test(rawHref)) {
        const a = document.createElement('a');
        a.textContent = m[2];
        const resolved = resolveDocHref(rawHref);
        a.href = resolved;
        if (/^https?:\/\//i.test(resolved)) {
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        }
        frag.appendChild(a);
      } else {
        frag.appendChild(document.createTextNode(m[2]));
      }
    }
    last = re.lastIndex;
  }
  if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
  return frag;
}

/**
 * Render full Markdown document (headings, tables, lists, code blocks, blockquotes, paragraphs).
 * @param {string} md
 * @returns {DocumentFragment}
 */
function renderDocMarkdown(md) {
  const frag = document.createDocumentFragment();
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      const codeText = codeLines.join('\n');
      const wrap = document.createElement('div');
      wrap.className = 'doc-code-wrap';
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      code.textContent = codeText;
      pre.appendChild(code);

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-sm doc-copy-btn';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(codeText);
          copyBtn.textContent = 'Copied!';
          setTimeout(() => {
            copyBtn.textContent = 'Copy';
          }, 1500);
        } catch {
          copyBtn.textContent = 'Failed';
        }
      });

      wrap.append(pre, copyBtn);
      frag.appendChild(wrap);
      continue;
    }

    // Headings
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const heading = document.createElement(`h${level}`);
      heading.id = hMatch[2]
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      heading.appendChild(renderInline(hMatch[2]));
      frag.appendChild(heading);
      i += 1;
      continue;
    }

    // Pipe table
    if (
      trimmed.startsWith('|') &&
      lines[i + 1]?.trim().startsWith('|') &&
      lines[i + 1].includes('---')
    ) {
      const parseRow = (row) =>
        row
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseRow(lines[i]);
      i += 2;
      const table = document.createElement('table');
      const thead = document.createElement('thead');
      const trH = document.createElement('tr');
      for (const h of headers) {
        const th = document.createElement('th');
        th.appendChild(renderInline(h));
        trH.appendChild(th);
      }
      thead.appendChild(trH);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const tr = document.createElement('tr');
        for (const cell of parseRow(lines[i])) {
          const td = document.createElement('td');
          td.appendChild(renderInline(cell));
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
        i += 1;
      }
      table.appendChild(tbody);
      frag.appendChild(table);
      continue;
    }

    // Unordered list
    if (/^\s*[-*]\s+/.test(line)) {
      const ul = document.createElement('ul');
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const li = document.createElement('li');
        li.appendChild(renderInline(lines[i].replace(/^\s*[-*]\s+/, '')));
        ul.appendChild(li);
        i += 1;
      }
      frag.appendChild(ul);
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const ol = document.createElement('ol');
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const li = document.createElement('li');
        li.appendChild(renderInline(lines[i].replace(/^\s*\d+\.\s+/, '')));
        ol.appendChild(li);
        i += 1;
      }
      frag.appendChild(ol);
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const bq = document.createElement('blockquote');
      const bqLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        bqLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      bq.appendChild(renderInline(bqLines.join(' ')));
      frag.appendChild(bq);
      continue;
    }

    // Paragraph
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('|') &&
      !lines[i].trim().startsWith('>') &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      para.push(lines[i].trim());
      i += 1;
    }
    const p = document.createElement('p');
    p.appendChild(renderInline(para.join(' ')));
    frag.appendChild(p);
  }

  return frag;
}

// ThemeCAD sync
const themeSelect = /** @type {HTMLSelectElement | null} */ (
  document.getElementById('docs-theme-select')
);
if (themeSelect) {
  let saved = '';
  try {
    const prefs = JSON.parse(localStorage.getItem('interview:prefs') || '{}');
    saved = prefs.theme || '';
  } catch {
    saved = '';
  }
  const autoOpt = document.createElement('option');
  autoOpt.value = '';
  autoOpt.textContent = 'Theme: Auto';
  themeSelect.appendChild(autoOpt);
  for (const t of themes) {
    const opt = document.createElement('option');
    opt.value = t.attribute;
    opt.textContent = t.label;
    themeSelect.appendChild(opt);
  }
  const apply = (val) => {
    if (val) document.documentElement.setAttribute('data-theme', val);
    else document.documentElement.removeAttribute('data-theme');
    themeSelect.value = val;
  };
  apply(saved);
  themeSelect.addEventListener('change', () => {
    apply(themeSelect.value);
    try {
      const prefs = JSON.parse(localStorage.getItem('interview:prefs') || '{}');
      localStorage.setItem(
        'interview:prefs',
        JSON.stringify({ ...prefs, theme: themeSelect.value })
      );
    } catch {
      // ignore
    }
  });
}

async function loadDoc() {
  const pathMatch = location.pathname.match(/^\/docs\/([^/]+)\/?$/);
  const params = new URLSearchParams(location.search);
  const requested = (
    (pathMatch && pathMatch[1]) ||
    params.get('doc') ||
    'onboarding'
  ).toLowerCase();
  const entry = DOCS_CATALOG.find((d) => d.id === requested) ?? DOCS_CATALOG[0];

  // Render sidebar
  const nav = document.getElementById('docs-nav');
  if (nav) {
    nav.textContent = '';
    const hdr = document.createElement('div');
    hdr.className = 'docs-sidebar-title';
    hdr.textContent = 'Documentation';
    nav.appendChild(hdr);
    for (const item of DOCS_CATALOG) {
      const a = document.createElement('a');
      a.className = `docs-nav-link ${item.id === entry.id ? 'active' : ''}`;
      a.href = `/docs/${item.id}/`;
      a.textContent = item.title;
      nav.appendChild(a);
    }
  }

  const fileUrl = entry.file.startsWith('./') ? '/' + entry.file.slice(2) : entry.file;
  const rawLink = /** @type {HTMLAnchorElement | null} */ (document.getElementById('raw-md-link'));
  if (rawLink) rawLink.href = fileUrl;

  const badge = document.getElementById('doc-file-badge');
  if (badge) badge.textContent = entry.file.replace('./', '');

  document.title = `${entry.title} — Cognotik Interview Docs`;

  const body = document.getElementById('doc-body');
  if (!body) return;
  try {
    const res = await fetch(fileUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const md = await res.text();
    body.textContent = '';
    body.appendChild(renderDocMarkdown(md));
  } catch (err) {
    body.textContent = `Could not load ${entry.file}: ${err instanceof Error ? err.message : String(err)}`;
  }
}

void loadDoc();
