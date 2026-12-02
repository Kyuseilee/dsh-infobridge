/**
 * Source crawling: fetch, parse, normalize, filter by time window, dedupe.
 */
import { fetchText } from './fetcher.js'
import { parseFeed } from './rss.js'
import { extractWebArticle } from './extract.js'

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'spm',
])

export function normalizeUrl(value, base) {
  const url = base ? new URL(value, base) : new URL(value)
  url.hash = ''
  url.hostname = url.hostname.toLowerCase()
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAMS.has(key.toLowerCase())) url.searchParams.delete(key)
  }
  if (url.pathname !== '/' && url.pathname.endsWith('/')) url.pathname = url.pathname.slice(0, -1)
  return url.href
}

export async function crawlSource(source, { hours = 24, maxItems = 8 } = {}) {
  const started = Date.now()
  const fetchedAt = new Date().toISOString()
  const cutoff = Date.now() - Number(hours) * 3600 * 1000
  const { text, contentType } = await fetchText(source.url, {
    accept: source.type === 'web'
      ? 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8'
      : undefined,
  })

  let rawItems
  if (source.type === 'web') {
    const article = extractWebArticle(text, source.url)
    rawItems = [article]
  } else {
    if (!/xml|rss|atom/i.test(contentType) && !/^\s*<(\?xml|rss|feed|rdf)/i.test(text)) {
      throw new Error(`源返回的不是 RSS/Atom（${contentType || 'unknown'}）`)
    }
    rawItems = parseFeed(text, { limit: maxItems })
  }

  const seen = new Set()
  const articles = []
  for (const item of rawItems.slice(0, maxItems)) {
    let url
    try {
      url = normalizeUrl(item.url, source.url)
    } catch {
      continue
    }
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue
    seen.add(url)

    const publishedAt = item.publishedAt || fetchedAt
    const publishedTime = new Date(publishedAt).getTime()
    if (Number.isFinite(publishedTime) && publishedTime < cutoff && !item.timeInferred) continue

    const content = item.content || item.summary || item.title
    if (!content) continue
    articles.push({
      title: item.title || '无标题',
      url,
      originalUrl: item.url,
      sourceId: source.id,
      sourceName: source.name,
      content,
      summary: item.summary || content.slice(0, 300),
      author: item.author || null,
      publishedAt,
      fetchedAt,
      wordCount: content.length,
      timeInferred: Boolean(item.timeInferred),
      metadata: {
        sourceUrl: source.url,
        contentType,
        crawlMs: Date.now() - started,
      },
    })
  }

  return { articles, durationMs: Date.now() - started }
}

export async function testSource(source) {
  const started = Date.now()
  try {
    const result = await crawlSource(source, { hours: 24 * 30, maxItems: 3 })
    return {
      ok: result.articles.length > 0,
      count: result.articles.length,
      durationMs: Date.now() - started,
      error: result.articles.length > 0 ? null : '没有解析到可用条目',
      sample: result.articles[0] ? { title: result.articles[0].title, url: result.articles[0].url } : null,
    }
  } catch (error) {
    return {
      ok: false,
      count: 0,
      durationMs: Date.now() - started,
      error: error instanceof Error ? error.message : String(error),
      sample: null,
    }
  }
}

export async function mapLimit(items, limit, worker) {
  const results = new Array(items.length)
  let next = 0
  const runners = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
    while (true) {
      const index = next
      next += 1
      if (index >= items.length) return
      results[index] = await worker(items[index], index)
    }
  })
  await Promise.all(runners)
  return results
}
