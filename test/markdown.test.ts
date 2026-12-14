import { describe, expect, it } from 'vitest'
import { escapeHtml, firstCodeBlock, renderMarkdown } from '../src/markdown'

describe('renderMarkdown', () => {
  it('never lets model output inject HTML', () => {
    const html = renderMarkdown('Hi <img src=x onerror=alert(1)> and <script>alert(2)</script>')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('<script')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
  })

  it('escapes HTML inside code blocks and inline code', () => {
    const html = renderMarkdown("```sql\nSELECT '<b>' AS x;\n```\nand `<i>`")
    expect(html).toContain('<pre class="code-block"><code class="language-sql">SELECT &#39;&lt;b&gt;&#39; AS x;</code></pre>')
    expect(html).toContain('<code class="inline-code">&lt;i&gt;</code>')
  })

  it('does not trust the code block language tag', () => {
    const html = renderMarkdown('```" onmouseover="alert(1)\nx\n```')
    expect(html).not.toContain('onmouseover="')
  })

  it('renders headings, lists, bold and paragraphs', () => {
    const html = renderMarkdown('# Title\n\n- one\n- **two**\n\nPlain *text*')
    expect(html).toBe('<h3>Title</h3><ul><li>one</li><li><strong>two</strong></li></ul><p>Plain <em>text</em></p>')
  })
})

describe('helpers', () => {
  it('escapeHtml escapes all special characters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;')
  })

  it('firstCodeBlock pulls the first fenced block', () => {
    expect(firstCodeBlock('text\n```sql\nSELECT 1;\n```\n```sql\nSELECT 2;\n```')).toBe('SELECT 1;')
    expect(firstCodeBlock('no code')).toBeNull()
  })
})
