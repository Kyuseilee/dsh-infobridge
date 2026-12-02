/**
 * P2 API + run pipeline test with a local RSS fixture.
 * Run with: node tests/api.mjs
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { openDatabase } from '../lib/db.js'
import { createApiHandler } from '../lib/api.js'

let capturedCall = null
const fakeLlm = {
  listProviders: () => [{ id: 'deepseek-account', name: 'DeepSeek' }],
  listModels: async () => [{ id: 'deepseek-flash', name: 'DeepSeek Flash', provider: 'deepseek-account' }],
  async *stream(options) {
    capturedCall = options
    const text = `# 2026-12-02-科技互联网-测试报告\n\n## 执行摘要\n这是一段用于验证报告流水线的执行摘要。[1]\n\n## 今日主线\n测试主线内容，包含足够长度以通过质量闸门。${'补充内容。'.repeat(30)}\n\n## 关键信号\n- 信号一 [1]\n- 信号二 [1]`
    yield { type: 'text-delta', index: 0, text }
    yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 20, totalTokens: 30 } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  },
}

const recent = new Date(Date.now() - 60 * 60 * 1000).toUTCString()
const server = createServer((req, res) => {
  if (req.url === '/rss') {
    res.writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8' })
    res.end(`<?xml version="1.0"?><rss version="2.0"><channel><title>Fixture</title>
      <item><title>Fixture headline</title><link>http://127.0.0.1/fixture/1</link>
      <description><![CDATA[<p>Fixture body for the run pipeline.</p>]]></description>
      <pubDate>${recent}</pubDate></item>
      </channel></rss>`)
    return
  }
  res.writeHead(404)
  res.end('not found')
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const { port } = server.address()
const base = `http://127.0.0.1:${port}`
const tempDir = mkdtempSync(join(tmpdir(), 'dsh-infobridge-api-'))
const db = openDatabase(tempDir)
db.db.exec('DELETE FROM sources')

const handler = createApiHandler({ db, dataDir: tempDir, llm: fakeLlm, version: '0.1.0-test' })

async function call(method, path, body) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
  req.method = method
  req.url = path
  req.headers = { host: '127.0.0.1:1', 'content-type': 'application/json' }
  let status = 0
  let payload = ''
  const res = {
    headersSent: false,
    writeHead(nextStatus) {
      status = nextStatus
      this.headersSent = true
    },
    end(chunk) {
      payload += chunk ? String(chunk) : ''
    },
  }
  await handler(req, res)
  return { status, body: payload ? JSON.parse(payload) : null }
}

async function callRaw(path) {
  const req = Readable.from([])
  req.method = 'GET'
  req.url = path
  req.headers = { host: '127.0.0.1:1' }
  let status = 0
  let headers = {}
  let payload = ''
  const res = {
    headersSent: false,
    writeHead(nextStatus, nextHeaders) {
      status = nextStatus
      headers = nextHeaders || {}
      this.headersSent = true
    },
    end(chunk) {
      payload += chunk ? String(chunk) : ''
    },
  }
  await handler(req, res)
  return { status, headers, body: payload }
}

try {
  const created = await call('POST', '/dsh-infobridge/api/sources', {
    name: 'Fixture',
    url: `${base}/rss`,
    type: 'rss',
    daily: true,
    domainIds: ['tech'],
  })
  assert.equal(created.status, 201)
  assert.equal(created.body.data.domainIds[0], 'tech')

  const test = await call('POST', `/dsh-infobridge/api/sources/${created.body.data.id}/test`)
  assert.equal(test.status, 200)
  assert.equal(test.body.data.ok, true)

  const promptSetting = await call('PUT', '/dsh-infobridge/api/settings', { analysisPrompt: '重点关注开发者工具链' })
  assert.equal(promptSetting.status, 200)
  assert.equal(promptSetting.body.data.analysisPrompt, '重点关注开发者工具链')

  const favorite = await call('PUT', '/dsh-infobridge/api/domains/tech', { favorite: true })
  assert.equal(favorite.status, 200)
  assert.equal(favorite.body.data.favorite, true)
  const domains = await call('GET', '/dsh-infobridge/api/domains')
  assert.equal(domains.body.data.find((domain) => domain.id === 'tech').favorite, true)

  const promptCatalog = await call('GET', '/dsh-infobridge/api/prompts')
  assert.equal(promptCatalog.status, 200)
  assert.equal(promptCatalog.body.data.global, '重点关注开发者工具链')
  assert.ok(Array.isArray(promptCatalog.body.data.domains))
  assert.ok(promptCatalog.body.data.globalDefault.includes('信息分析师'))
  assert.ok(promptCatalog.body.data.domains.every((domain) => domain.defaultPrompt.length > 100))
  const trendPrompt = await call('PUT', '/dsh-infobridge/api/prompts/trend', { prompt: '重点看趋势拐点' })
  assert.equal(trendPrompt.status, 200)
  const domainPrompt = await call('PUT', `/dsh-infobridge/api/prompts/domains/${created.body.data.domainIds[0]}`, { prompt: '领域补充要求' })
  assert.equal(domainPrompt.status, 200)
  assert.equal(domainPrompt.body.data.prompt, '领域补充要求')

  const run = await call('POST', '/dsh-infobridge/api/run', { kind: 'daily', hours: 24 })
  assert.equal(run.status, 201)
  assert.equal(run.body.data.status, 'completed')
  assert.equal(run.body.data.articleCount, 1)
  assert.equal(run.body.data.sourceOk, 1)
  assert.ok(run.body.data.reportId, 'run should produce a report')
  assert.equal(capturedCall.provider, 'deepseek-account')
  assert.equal(capturedCall.model, 'deepseek-flash')
  assert.ok(capturedCall.system.includes('重点关注开发者工具链'), 'custom analysis prompt should reach the model')

  const reports = await call('GET', '/dsh-infobridge/api/reports')
  assert.equal(reports.status, 200)
  assert.equal(reports.body.data.total, 1)
  assert.equal(reports.body.data.items[0].kind, 'daily')
  assert.equal(reports.body.data.items[0].format, 'markdown')
  const dailyOnly = await call('GET', '/dsh-infobridge/api/reports?kind=daily')
  assert.ok(dailyOnly.body.data.items.every((item) => item.kind === 'daily'))
  const localDate = new Date().toLocaleDateString('en-CA')
  const byDate = await call('GET', `/dsh-infobridge/api/reports?date=${encodeURIComponent(localDate)}`)
  assert.ok(byDate.body.data.total >= 1)

  const report = await call('GET', `/dsh-infobridge/api/reports/${run.body.data.reportId}`)
  assert.equal(report.status, 200)
  assert.ok(report.body.data.markdown.includes('测试报告'))
  assert.equal(report.body.data.tokenUsage, 30)
  assert.equal(report.body.data.articles.length, 1)

  const articles = await call('GET', '/dsh-infobridge/api/articles')
  assert.equal(articles.status, 200)
  assert.equal(articles.body.data.total, 1)
  assert.equal(articles.body.data.items[0].title, 'Fixture headline')
  assert.ok(articles.body.data.items[0].domainIds.includes('tech'))

  const search = await call('GET', '/dsh-infobridge/api/articles?q=fixture')
  assert.equal(search.body.data.total, 1)

  const archived = await call('POST', '/dsh-infobridge/api/articles/archive', {
    ids: [articles.body.data.items[0].id],
    archived: true,
  })
  assert.equal(archived.status, 200)
  const archivedList = await call('GET', '/dsh-infobridge/api/articles?archived=true')
  assert.equal(archivedList.body.data.total, 1)
  await call('POST', '/dsh-infobridge/api/articles/archive', {
    ids: [articles.body.data.items[0].id],
    archived: false,
  })

  const domainRun = await call('POST', '/dsh-infobridge/api/run', { kind: 'domain', domainId: 'tech', hours: 24 })
  assert.equal(domainRun.status, 201)
  assert.equal(domainRun.body.data.status, 'completed')
  assert.ok(domainRun.body.data.reportId)
  const domainReport = await call('GET', `/dsh-infobridge/api/reports/${domainRun.body.data.reportId}`)
  assert.equal(domainReport.status, 200)
  assert.equal(domainReport.body.data.kind, 'domain')
  assert.equal(domainReport.body.data.domainId, 'tech')
  assert.equal(domainReport.body.data.format, 'markdown')

  const articleRun = await call('POST', '/dsh-infobridge/api/run', { kind: 'articles', articleIds: [articles.body.data.items[0].id] })
  assert.equal(articleRun.status, 201)
  assert.equal(articleRun.body.data.status, 'completed')
  assert.ok(articleRun.body.data.reportId)
  const articleReport = await call('GET', `/dsh-infobridge/api/reports/${articleRun.body.data.reportId}`)
  assert.equal(articleReport.status, 200)
  assert.equal(articleReport.body.data.kind, 'articles')

  const trend = await call('POST', '/dsh-infobridge/api/trends', {
    reportIds: [run.body.data.reportId, domainRun.body.data.reportId],
    domainId: 'tech',
  })
  assert.equal(trend.status, 201)
  assert.equal(trend.body.data.status, 'completed')
  const trendReport = await call('GET', `/dsh-infobridge/api/reports/${trend.body.data.reportId}`)
  assert.equal(trendReport.status, 200)
  assert.equal(trendReport.body.data.kind, 'trend')

  const exported = await callRaw(`/dsh-infobridge/api/export/reports/${run.body.data.reportId}.md`)
  assert.equal(exported.status, 200)
  assert.ok(exported.body.includes('测试报告'))
  assert.ok(exported.headers['content-type'].includes('text/markdown'))

  const settings = await call('PUT', '/dsh-infobridge/api/settings', { dailyTime: '09:15', analysisPrompt: '重点关注开发者工具链' })
  assert.equal(settings.status, 200)
  assert.equal(settings.body.data.dailyTime, '09:15')
  assert.equal(settings.body.data.analysisPrompt, '重点关注开发者工具链')

  const runs = await call('GET', '/dsh-infobridge/api/runs')
  assert.equal(runs.status, 200)
  assert.equal(runs.body.data.length, 4)
  assert.equal(runs.body.data[0].kind, 'trend')
  assert.equal(runs.body.data[1].kind, 'articles')
  assert.equal(runs.body.data[2].kind, 'domain')
  assert.equal(runs.body.data[3].kind, 'daily')

  const updated = await call('PUT', `/dsh-infobridge/api/sources/${created.body.data.id}`, {
    name: 'Fixture 2',
  })
  assert.equal(updated.status, 200)
  assert.equal(updated.body.data.name, 'Fixture 2')
  assert.equal(updated.body.data.url, `${base}/rss`, 'URL unchanged')

  const deleted = await call('DELETE', `/dsh-infobridge/api/sources/${created.body.data.id}`)
  assert.equal(deleted.status, 200)

  console.log('dsh-infobridge P2 api: ok')
} finally {
  db.close()
  rmSync(tempDir, { recursive: true, force: true })
  server.close()
}
