/**
 * Tiny, safe Markdown renderer for assistant replies.
 *
 * Everything is HTML-escaped first, so text from the model (which can echo
 * anything a user or a database row contains) can never inject markup or
 * scripts. Only a small set of formatting is then added back.
 */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function inline(text: string): string {
  return text
    .replace(/`([^`\n]+)`/g, '<code class="inline-code">$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
}

export function renderMarkdown(source: string): string {
  const out: string[] = [];
  const parts = source.split(/```/);
  parts.forEach((part, index) => {
    if (index % 2 === 1) {
      // Code block: first line may be a language tag.
      const newline = part.indexOf('\n');
      const lang = newline === -1 ? '' : part.slice(0, newline).trim();
      const body = newline === -1 ? part : part.slice(newline + 1);
      const safeLang = /^[a-z0-9_-]+$/i.test(lang) ? lang : '';
      out.push(
        `<pre class="code-block"><code${safeLang ? ` class="language-${safeLang}"` : ''}>${escapeHtml(body.replace(/\n$/, ''))}</code></pre>`
      );
      return;
    }
    const blocks = escapeHtml(part).split(/\n{2,}/);
    for (const block of blocks) {
      const trimmed = block.trim();
      if (!trimmed) continue;
      const heading = trimmed.match(/^(#{1,3})\s+(.*)$/);
      if (heading && !trimmed.includes('\n')) {
        const level = heading[1].length + 2; // render as h3-h5 inside the chat bubble
        out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
        continue;
      }
      const lines = trimmed.split('\n');
      if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
        out.push(`<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*]\s+/, ''))}</li>`).join('')}</ul>`);
        continue;
      }
      if (lines.every((l) => /^\s*\d+\.\s+/.test(l))) {
        out.push(`<ol>${lines.map((l) => `<li>${inline(l.replace(/^\s*\d+\.\s+/, ''))}</li>`).join('')}</ol>`);
        continue;
      }
      out.push(`<p>${lines.map(inline).join('<br>')}</p>`);
    }
  });
  return out.join('');
}

/** First code block in a reply, if any. */
export function firstCodeBlock(source: string): string | null {
  const match = source.match(/```[a-z0-9_-]*\s*\n?([\s\S]*?)```/i);
  return match ? match[1].trim() : null;
}
