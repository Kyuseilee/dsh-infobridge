/**
 * Lightweight web-article extraction for P1. P2 replaces the heuristics with
 * Readability-compatible extraction once the crawler contract is proven.
 */
import { decodeEntities, stripHtml } from './rss.js'

function meta(html, names) {
  for (const name of names) {
    const patterns = [
      new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]+content=["']([^"']+)["']`, 'i'),
      new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${name}["']`, 'i'),
    ]
    for (const pattern of patterns) {
      const match = html.match(pattern)
      if (match) return decodeEntities(match[1]).trim()
    }
  }
  return ''
}

function titleOf(html) {
  return (
    meta(html, ['og:title', 'twitter:title']) ||
    stripHtml((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '') ||
    stripHtml((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '') ||
    '无标题'
  ).slice(0, 500)
}

function publishedOf(html) {
  const value =
    meta(html, ['article:published_time', 'datePublished', 'publishdate', 'pubdate']) ||
    (html.match(/<time[^>]+datetime=["']([^"']+)["']/i) || [])[1] ||
    ''
  const date = value ? new Date(value) : null
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null
}

function mainHtml(html) {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<aside[\s\S]*?<\/aside>/gi, ' ')
  const candidates = [
    /<article[^>]*>([\s\S]*?)<\/article>/i,
    /<main[^>]*>([\s\S]*?)<\/main>/i,
    /<body[^>]*>([\s\S]*?)<\/body>/i,
  ]
  for (const pattern of candidates) {
    const match = cleaned.match(pattern)
    if (match && stripHtml(match[1]).length > 200) return match[1]
  }
  return cleaned
}

export function extractWebArticle(html, url) {
  const content = stripHtml(mainHtml(html)).slice(0, 50000)
  if (!content) throw new Error('没有抽取到正文')
  return {
    title: titleOf(html),
    url,
    content,
    summary: content.slice(0, 300),
    author: meta(html, ['author', 'article:author']) || null,
    publishedAt: publishedOf(html) || new Date().toISOString(),
    timeInferred: !publishedOf(html),
  }
}
