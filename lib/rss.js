/**
 * Minimal, dependency-free RSS 2.0 / Atom / RDF reader.
 *
 * The goal is tolerance over strictness: feeds in the wild carry broken
 * entities, CDATA, mixed namespaces and missing dates. This parser keeps the
 * fields the report pipeline needs and never throws on a single bad item.
 */

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  middot: '·',
  bull: '·',
}

export function decodeEntities(value) {
  return String(value || '').replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]+);/gi, (match, entity) => {
    if (entity[0] === '#') {
      const hex = entity[1] === 'x' || entity[1] === 'X'
      const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10)
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code)
        } catch {
          return match
        }
      }
      return match
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match
  })
}

export function stripHtml(value) {
  let text = String(value || '')
  text = text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  text = decodeEntities(text)
  text = text.replace(/<script[\s\S]*?<\/script>/gi, ' ')
  text = text.replace(/<style[\s\S]*?<\/style>/gi, ' ')
  text = text.replace(/<br\s*\/?>/gi, '\n')
  text = text.replace(/<\/(p|div|li|blockquote|h[1-6])>/gi, '\n')
  text = text.replace(/<[^>]+>/g, '')
  text = decodeEntities(text)
  return text
    .replace(/\r\n/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function tag(block, names) {
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const match = block.match(
      new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)</${escaped}>`, 'i'),
    )
    if (match) return stripHtml(match[1])
  }
  return ''
}

function rawTag(block, names) {
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const match = block.match(
      new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)</${escaped}>`, 'i'),
    )
    if (match) return match[1]
  }
  return ''
}

function linkOf(block) {
  const atomLinks = [...block.matchAll(/<link\b([^>]*)\/?>/gi)]
  for (const [, attributes] of atomLinks) {
    const href = attributes.match(/\bhref\s*=\s*["']([^"']+)["']/i)
    if (!href) continue
    const rel = attributes.match(/\brel\s*=\s*["']([^"']+)["']/i)
    if (!rel || rel[1].toLowerCase() === 'alternate') return decodeEntities(href[1]).trim()
  }
  const rssLink = rawTag(block, ['link'])
  if (rssLink) {
    const cdata = rssLink.match(/<!\[CDATA\[([\s\S]*?)\]\]>/i)
    const value = stripHtml(cdata ? cdata[1] : rssLink).trim()
    if (/^https?:\/\//i.test(value)) return value
  }
  const guid = tag(block, ['guid', 'id'])
  return /^https?:\/\//i.test(guid) ? guid : ''
}

function dateOf(block) {
  const value = tag(block, ['pubDate', 'published', 'updated', 'dc:date', 'date', 'created'])
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function firstParagraph(value, max = 600) {
  const text = stripHtml(value)
  const paragraph = text.split(/\n{2,}/)[0] || text
  return paragraph.length > max ? `${paragraph.slice(0, max).trim()}…` : paragraph.trim()
}

/**
 * Parse an RSS/Atom/RDF document into feed items.
 * @param {string} xml
 * @param {{ limit?: number }} options
 */
export function parseFeed(xml, { limit = 20 } = {}) {
  const itemBlocks = [
    ...String(xml).matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi),
  ].map((match) => match[1])
  const entryBlocks = [
    ...String(xml).matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi),
  ].map((match) => match[1])
  const blocks = itemBlocks.length > 0 ? itemBlocks : entryBlocks
  if (blocks.length === 0) {
    throw new Error('没有解析到 RSS/Atom 条目')
  }

  const items = []
  for (const block of blocks.slice(0, limit)) {
    const title = tag(block, ['title']) || '无标题'
    const url = linkOf(block)
    if (!url) continue
    const rawContent = rawTag(block, [
      'content:encoded',
      'content',
      'summary',
      'description',
      'excerpt',
    ])
    const content = stripHtml(rawContent)
    const summary = firstParagraph(rawContent)
    const date = dateOf(block)
    items.push({
      title: title.slice(0, 500),
      url,
      content,
      summary,
      author: tag(block, ['author', 'dc:creator', 'creator']) || null,
      publishedAt: date ? date.toISOString() : new Date().toISOString(),
      timeInferred: !date,
    })
  }
  if (items.length === 0) throw new Error('RSS 条目缺少可用链接')
  return items
}
