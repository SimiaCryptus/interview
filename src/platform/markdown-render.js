/**
 * Safe, zero-dependency Markdown-to-DOM renderer for question context and descriptions.
 * Never uses innerHTML with unsanitized strings; builds DOM nodes directly.
 */

/**
 * Render inline formatting (bold, italic, inline code, safe https links) into a DocumentFragment.
 * @param {string} text
 * @param {Document} doc
 * @returns {DocumentFragment}
 */
function renderInline(text, doc) {
  const frag = doc.createDocumentFragment();
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      frag.appendChild(doc.createTextNode(text.slice(lastIndex, match.index)));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      const strong = doc.createElement('strong');
      strong.textContent = token.slice(2, -2);
      frag.appendChild(strong);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      const code = doc.createElement('code');
      code.textContent = token.slice(1, -1);
      frag.appendChild(code);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      const em = doc.createElement('em');
      em.textContent = token.slice(1, -1);
      frag.appendChild(em);
    } else if (match[2] && match[3]) {
      const a = doc.createElement('a');
      a.textContent = match[2];
      a.href = match[3];
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      frag.appendChild(a);
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    frag.appendChild(doc.createTextNode(text.slice(lastIndex)));
  }
  return frag;
}

/**
 * Render a safe subset of Markdown into a DocumentFragment.
 * Supports paragraphs, bullet lists, blockquotes, and fenced code blocks.
 * @param {string} markdown
 * @param {Document} [doc=document]
 * @returns {DocumentFragment}
 */
export function renderSafeMarkdown(markdown, doc = document) {
  const frag = doc.createDocumentFragment();
  if (!markdown) return frag;

  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      const pre = doc.createElement('pre');
      const code = doc.createElement('code');
      code.textContent = codeLines.join('\n');
      pre.appendChild(code);
      frag.appendChild(pre);
      continue;
    }

    // Bullet list
    if (/^\s*[-*]\s+/.test(line)) {
      const ul = doc.createElement('ul');
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const li = doc.createElement('li');
        li.appendChild(renderInline(lines[i].replace(/^\s*[-*]\s+/, ''), doc));
        ul.appendChild(li);
        i += 1;
      }
      frag.appendChild(ul);
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('>')) {
      const bq = doc.createElement('blockquote');
      const bqLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        bqLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      bq.appendChild(renderInline(bqLines.join(' '), doc));
      frag.appendChild(bq);
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Paragraph
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !/^\s*[-*]\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    const p = doc.createElement('p');
    p.appendChild(renderInline(paraLines.join(' '), doc));
    frag.appendChild(p);
  }

  return frag;
}
