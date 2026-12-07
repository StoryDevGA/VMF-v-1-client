import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { renderSafeMarkdown, decodeLiteralSourceQuoteLine } from './safeMarkdown.jsx'

describe('existing safe Markdown renderer', () => {
  it('opts into portable literal quotations without changing default quote-looking text', () => {
    const markdown = '> “Source\\.”'
    const first = render(<div>{renderSafeMarkdown(markdown)}</div>)
    expect(first.container.querySelector('blockquote')).toBeNull()
    expect(first.container.textContent).toBe(markdown)
    first.unmount()
    const next = render(<div>{renderSafeMarkdown(markdown, { sourceQuoteFormat: 'COMMONMARK_LITERAL_V1' })}</div>)
    expect(next.container.querySelector('blockquote').textContent).toBe('“Source.”')
  })
  it('preserves exact literal quotation bytes, including CRLF, indentation and entity-looking text', () => {
    const encoded = '> “First\r\n> \r\n> &#32;&#32;&#9;&lt;script&gt;bad\\(\\)&lt;\\/script&gt; \\*\\*literal\\*\\* \\[source\\]\\(https\\:\\/\\/www\\.gov\\.uk\\/\\) &amp;amp\\;”'
    const original = '“First\r\n\r\n  \t<script>bad()</script> **literal** [source](https://www.gov.uk/) &amp;”'
    const { container } = render(<div>{renderSafeMarkdown(encoded, { sourceQuoteFormat: 'COMMONMARK_LITERAL_V1' })}</div>)
    const quote = container.querySelector('blockquote')
    expect(quote.textContent).toBe(original)
    expect(quote.querySelector('script,strong,a,code')).toBeNull()
    expect(container.querySelector('pre')).toBeNull()
  })
  it('decodes entities only once and never interprets the resulting text as markup', () => {
    expect(decodeLiteralSourceQuoteLine('&amp;lt\\;script&amp;gt\\;')).toBe('&lt;script&gt;')
    expect(decodeLiteralSourceQuoteLine('&#32;&#9;source')).toBe(' \tsource')
  })
  it.each(['> &unknown;', '> **bold**', '> word\\q', '> word&#32;after', '>  leading'])('keeps noncanonical quotation syntax literal: %s', (markdown) => {
    const { container } = render(<div>{renderSafeMarkdown(markdown, { sourceQuoteFormat: 'COMMONMARK_LITERAL_V1' })}</div>)
    expect(container.querySelector('blockquote')).toBeNull()
    expect(container.querySelector('pre code').textContent).toBe(markdown)
  })
  it('preserves default Outcome heading/list/emphasis and escapes markup', () => {
    const { container } = render(<div>{renderSafeMarkdown('# Summary\n\n**Fact:** a *qualified* statement.\n\n- First\n- Second\n\n1) Decision\n\n<script>unsafe()</script>')}</div>)
    expect(screen.getByRole('heading', { name: 'Summary', level: 4 })).toBeInTheDocument()
    expect(container.querySelector('strong')).toHaveTextContent('Fact:')
    expect(container.querySelector('em')).toHaveTextContent('qualified')
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(container.querySelector('script')).toBeNull()
    expect(screen.getByText('<script>unsafe()</script>')).toBeInTheDocument()
  })
  it('supports Help heading hierarchy without changing default rendering', () => {
    render(<div>{renderSafeMarkdown('# Article\n\n## Steps', { headingOffset: 1 })}</div>)
    expect(screen.getByRole('heading', { name: 'Article', level: 2 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Steps', level: 3 })).toBeInTheDocument()
  })
  it('preserves exact fenced quotation whitespace and escapes source markup', () => {
    const quotation = '“First  line.\r\n\r\n  - spaced source item\r\n<script>unsafe()</script> **source text**”'
    const { container } = render(<div>{renderSafeMarkdown(`## Evidence\n\n\`\`\`\`text\n${quotation}\n\`\`\`\`\n\nCitation: source 11`)}</div>)
    expect(container.querySelector('pre code').textContent).toBe(quotation)
    expect(container.querySelector('pre strong')).toBeNull()
    expect(container.querySelector('script')).toBeNull()
    expect(screen.getByText('Citation: source 11')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Evidence', level: 5 })).toBeInTheDocument()
  })
  it('requires the matching fence and keeps shorter source backticks as content', () => {
    const quotation = 'A source line\n```\nAnother source line'
    const { container } = render(<div>{renderSafeMarkdown(`\`\`\`\`text\n${quotation}\n\`\`\`\`\n\nAfter`)}</div>)
    expect(container.querySelector('pre code').textContent).toBe(quotation)
    expect(screen.getByText('After')).toBeInTheDocument()
  })
  it('keeps an unclosed fence and all following text visible', () => {
    const source = '```text\nfirst  line\n\nlast line'
    const { container } = render(<div>{renderSafeMarkdown(source)}</div>)
    expect(container.querySelector('pre code').textContent).toBe(source)
  })
  it('renders explicit source quotations semantically while preserving exact literal payloads', () => {
    const quotation = '“First  line.\r\n\r\n  - source item\r\n<script>unsafe()</script> **literal** [source](https://www.gov.uk/)”'
    const { container } = render(<div>{renderSafeMarkdown(`\`\`\`\`source-quote\n${quotation}\n\`\`\`\`\n\n**Citation:** [Source passage 4](https://www.gov.uk/government/organisations/companies-house)`)}</div>)
    const block = container.querySelector('blockquote')
    expect(block.textContent).toBe(quotation)
    expect(block.querySelector('strong,script,a,code')).toBeNull()
    expect(container.querySelector('pre')).toBeNull()
    const link = screen.getByRole('link', { name: 'Source passage 4' })
    expect(link).toHaveAttribute('href', 'https://www.gov.uk/government/organisations/companies-house')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    link.focus()
    expect(link).toHaveFocus()
  })
  it('keeps an incomplete source quotation visible as literal code', () => {
    const source = '````source-quote\n“First\n\nlast”'
    const { container } = render(<div>{renderSafeMarkdown(source)}</div>)
    expect(container.querySelector('blockquote')).toBeNull()
    expect(container.querySelector('pre code').textContent).toBe(source)
  })
  it.each([
    'javascript:alert(1)', 'data:text/html,unsafe', 'http://www.gov.uk/', '//www.gov.uk/',
    'https://user:password@www.gov.uk/', 'https://user@www.gov.uk/', 'https://',
    'https://www.gov.uk/\u0000unsafe', 'https://www.gov.uk/\u0085unsafe', 'https://www.gov.uk/ bad',
  ])('keeps unsafe or malformed destinations literal: %s', (destination) => {
    const text = `[Source](${destination})`
    const { container } = render(<div>{renderSafeMarkdown(text)}</div>)
    expect(container.querySelector('a')).toBeNull()
    expect(container.textContent).toBe(text)
  })
  it('escapes link labels and retains valid HTTPS destination spelling', () => {
    const { container } = render(<div>{renderSafeMarkdown('[<img src=x>](https://www.gov.uk/a%20b#section)')}</div>)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByRole('link', { name: '<img src=x>' })).toHaveAttribute('href', 'https://www.gov.uk/a%20b#section')
  })
})
