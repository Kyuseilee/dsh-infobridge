/**
 * P2 crawler test against a local HTTP server. No external network.
 * Run with: node tests/crawler.mjs
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../lib/db.js'
import { crawlSource, testSource } from '../lib/crawler.js'

const recent = new Date(Date.now() - 60 * 60 * 1000).toUTCString()
const old = new Date(Date.now() - 48 * 60 * 60 * 1000).toUTCString()

const server = createServer((req, res) => {
  if (req.url === '/rss') {
    res.writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8' })
    res.end(`<?xml version="1.0"?>
      <rss version="2.0"><channel><title>Fixture</title>
        <item>
          <title>Recent &amp; useful</title>
          <link>http://127.0.0.1/fixture/recent?utm_source=test</link>
          <description><![CDATA[<p>Recent body.</p>]]></description>
          <pubDate>${recent}</pubDate>
        </item>
        <item>
          <title>Old item</title>
          <link>http://127.0.0.1/fixture/old</link>
          <description>Old body.</description>
          <pubDate>${old}</pubDate>
        </item>
      </channel></rss>`)
    return
  }
  if (req.url === '/html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(`<!doctype html><html><head>
      <title>Fixture page</title>
      <meta property="og:title" content="Fixture HTML">
      <meta property="article:published_time" content="${new Date().toISOString()}">
      </head><body><nav>nav</nav><article><h1>Fixture HTML</h1>
      <p>${'A useful paragraph. '.repeat(30)}</p></article></body></html>`)
    return
  }
  res.writeHead(404)
  res.end('not found')
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const { port } = server.address()
const base = `http://127.0.0.1:${port}`
const tempDir = mkdtempSync(join(tmpdir(), 'dsh-infobridge-crawl-'))
const db = openDatabase(tempDir)

try {
  const rssSource = db.createSource({
    name: 'Fixture RSS',
    url: `${base}/rss`,
    type: 'rss',
    daily: true,
    domainIds: ['tech'],
  })
  const rss = await crawlSource(rssSource, { hours: 24, maxItems: 10 })
  assert.equal(rss.articles.length, 1, 'old item should be filtered')
  assert.equal(rss.articles[0].title, 'Recent & useful')
  assert.equal(rss.articles[0].url, 'http://127.0.0.1/fixture/recent', 'tracking params removed')
  assert.equal(rss.articles[0].sourceId, rssSource.id)

  const ids = db.saveArticles(rss.articles, ['tech'])
  assert.equal(ids.length, 1)
  const listed = db.listArticles({ q: 'Recent' })
  assert.equal(listed.total, 1)
  assert.deepEqual(listed.items[0].domainIds, ['tech'])

  const webSource = db.createSource({
    name: 'Fixture Web',
    url: `${base}/html`,
    type: 'web',
    daily: true,
    domainIds: ['news'],
  })
  const web = await crawlSource(webSource, { hours: 24, maxItems: 10 })
  assert.equal(web.articles.length, 1)
  assert.equal(web.articles[0].title, 'Fixture HTML')
  assert.ok(web.articles[0].content.length > 200)

  const health = await testSource(rssSource)
  assert.equal(health.ok, true)
  assert.ok(health.count >= 1)

  const bad = await testSource({ ...rssSource, url: `${base}/missing` })
  assert.equal(bad.ok, false)
  assert.ok(bad.error)

  console.log('dsh-infobridge P2 crawler: ok')
} finally {
  db.close()
  rmSync(tempDir, { recursive: true, force: true })
  server.close()
}
