import { Link } from '../components/Link/Link.jsx'

const literalQuoteEscapes = new Set([33, 34, 35, 36, 37, 39, 40, 41, 42, 43, 44, 45, 46, 47, 58, 59, 61, 63, 64, 91, 92, 93, 94, 95, 96, 123, 124, 125, 126])
const literalQuoteEntities = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&#32;': ' ', '&#9;': '\t' }
export const decodeLiteralSourceQuoteLine = (value) => {
  let decoded = '', leading = true
  for (let index = 0; index < value.length;) {
    const character = value[index], code = value.charCodeAt(index)
    if (character === '\\') {
      if (!literalQuoteEscapes.has(value.charCodeAt(index + 1))) return null
      decoded += value[index + 1]; index += 2; leading = false
    } else if (character === '&') {
      const token = Object.keys(literalQuoteEntities).find(entity => value.startsWith(entity, index))
      if (!token || (!leading && (token === '&#32;' || token === '&#9;'))) return null
      decoded += literalQuoteEntities[token]; index += token.length
      if (token !== '&#32;' && token !== '&#9;') leading = false
    } else {
      if ((leading && (character === ' ' || character === '\t'))
        || (code < 32 && code !== 9 && code !== 13) || code === 127
        || (code >= 33 && code <= 47) || (code >= 58 && code <= 64)
        || (code >= 91 && code <= 96) || (code >= 123 && code <= 126)) return null
      decoded += character; index += 1
      if (character !== ' ' && character !== '\t') leading = false
    }
  }
  return decoded
}

const isSafeHttpsDestination = (value) => {
  if (!value || /[\s\p{Cc}]/u.test(value)) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch { return false }
}

export const renderSafeInlineMarkdown = (text) => {
  const tokens = String(text || '').split(/(\[[^\]\r\n]+\]\([^()\r\n]*\)|\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_)/g)
  return tokens.map((token, index) => {
    const key = `inline-${index}-${token}`
    const link = token.match(/^\[([^\]\r\n]+)\]\(([^()\r\n]*)\)$/)
    if (link) return isSafeHttpsDestination(link[2])
      ? <Link key={key} href={link[2]} underline="always">{link[1]}</Link> : token
    if ((token.startsWith('**') && token.endsWith('**')) || (token.startsWith('__') && token.endsWith('__'))) {
      return <strong key={key}>{token.slice(2, -2)}</strong>
    }
    if ((token.startsWith('*') && token.endsWith('*')) || (token.startsWith('_') && token.endsWith('_'))) {
      return <em key={key}>{token.slice(1, -1)}</em>
    }
    return token
  })
}

export const renderSafeMarkdown = (markdown, { headingOffset = 3, renderInline = renderSafeInlineMarkdown, sourceQuoteFormat } = {}) => {
  const lines = String(markdown || '').split('\n')
  const blocks = []
  let paragraph = []
  let list = null
  let fence = null
  let sourceQuote = []
  const flushSourceQuote = () => {
    if (!sourceQuote.length) return
    const decoded = sourceQuote.map(line => decodeLiteralSourceQuoteLine(line.slice(2)))
    blocks.push(decoded.some(line => line === null)
      ? { type: 'preformatted', text: sourceQuote.join('\n') }
      : { type: 'source-quotation', text: decoded.join('\n') })
    sourceQuote = []
  }

  const flushParagraph = () => {
    if (!paragraph.length) return
    blocks.push({ type: 'paragraph', text: paragraph.join(' ') })
    paragraph = []
  }
  const flushList = () => {
    if (!list) return
    blocks.push(list)
    list = null
  }

  lines.forEach((line) => {
    const trimmed = line.trim()
    if (fence) {
      if (trimmed === fence.marker) {
        blocks.push({ type: fence.sourceQuote ? 'source-quotation' : 'preformatted', text: fence.lines.join('\n') })
        fence = null
      } else fence.lines.push(line)
      return
    }
    if (sourceQuoteFormat === 'COMMONMARK_LITERAL_V1' && line.startsWith('> ')) {
      flushParagraph()
      flushList()
      sourceQuote.push(line)
      return
    }
    flushSourceQuote()
    const openingFence = trimmed.match(/^(`{3,})([A-Za-z0-9_-]+)?$/)
    if (openingFence) {
      flushParagraph()
      flushList()
      fence = { marker: openingFence[1], opening: line, lines: [], sourceQuote: openingFence[2] === 'source-quote' }
      return
    }
    const heading = trimmed.match(/^(#{1,4})\s+(.+)$/)
    const unorderedItem = trimmed.match(/^[-*]\s+(.+)$/)
    const orderedItem = trimmed.match(/^\d+[.)]\s+(.+)$/)

    if (!trimmed) {
      flushParagraph()
      flushList()
    } else if (heading) {
      flushParagraph()
      flushList()
      blocks.push({ level: heading[1].length, text: heading[2], type: 'heading' })
    } else if (unorderedItem || orderedItem) {
      flushParagraph()
      const type = orderedItem ? 'ordered-list' : 'unordered-list'
      if (list?.type !== type) flushList()
      if (!list) list = { items: [], type }
      list.items.push((orderedItem || unorderedItem)[1])
    } else {
      flushList()
      paragraph.push(trimmed)
    }
  })
  flushParagraph()
  flushList()
  flushSourceQuote()
  if (fence) blocks.push({ type: 'preformatted', text: [fence.opening, ...fence.lines].join('\n') })

  return blocks.map((block, index) => {
    const key = `${block.type}-${index}`
    if (block.type === 'source-quotation') return <blockquote key={key}>{block.text}</blockquote>
    if (block.type === 'preformatted') return <pre key={key}><code>{block.text}</code></pre>
    if (block.type === 'heading') {
      const Heading = `h${Math.min(block.level + headingOffset, 6)}`
      return <Heading key={key}>{renderInline(block.text)}</Heading>
    }
    if (block.type === 'ordered-list') {
      return <ol key={key}>{block.items.map((item, itemIndex) => <li key={`${itemIndex}-${item}`}>{renderInline(item)}</li>)}</ol>
    }
    if (block.type === 'unordered-list') {
      return <ul key={key}>{block.items.map((item, itemIndex) => <li key={`${itemIndex}-${item}`}>{renderInline(item)}</li>)}</ul>
    }
    return <p key={key}>{renderInline(block.text)}</p>
  })
}

