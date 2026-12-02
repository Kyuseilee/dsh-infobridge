/**
 * Scheduler test with a local RSS fixture and a fake LLM.
 * Run with: node tests/scheduler.mjs
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../lib/db.js'
import { createScheduler, localClock } from '../lib/scheduler.js'

const recent = new Date(Date.now() - 60 * 60 * 1000).toUTCString()
const server = createServer((req, res) => {
  if (req.url === '/rss') {
    res.writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8' })
    res.end(`<?xml version="1.0"?><rss version="2.0"><channel><title>Fixture</title>
      <item><title>Scheduled headline</title><link>http://127.0.0.1/fixture/scheduled</link>
      <description><![CDATA[<p>Scheduled body.</p>]]></description><pubDate>${recent}</pubDate></item>
      </channel></rss>`)
    return
  }
  res.writeHead(404)
  res.end('not found')
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const { port } = server.address()
const tempDir = mkdtempSync(join(tmpdir(), 'dsh-infobridge-scheduler-'))
const db = openDatabase(tempDir)
db.db.exec('DELETE FROM sources')

const fakeLlm = {
  listProviders: () => [{ id: 'deepseek-account', name: 'DeepSeek' }],
  listModels: async () => [{ id: 'deepseek-flash', name: 'DeepSeek Flash', provider: 'deepseek-account' }],
  async *stream() {
    yield { type: 'text-delta', index: 0, text: `# 2026-12-02 定时测试\n\n## 摘要\n${'内容。'.repeat(120)}` }
    yield { type: 'usage', usage: { inputTokens: 1, outputTokens: 2, totalTokens: 3 } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  },
}

try {
  db.createSource({
    name: 'Fixture',
    url: `http://127.0.0.1:${port}/rss`,
    type: 'rss',
    daily: true,
    domainIds: ['tech'],
  })
  db.setSetting('dailyEnabled', true)
  db.setSetting('dailyTime', '00:00')
  db.setSetting('timezone', 'UTC')

  const clock = localClock(new Date('2026-12-02T08:31:00Z'), 'UTC')
  assert.equal(clock.date, '2026-12-02')
  assert.equal(clock.time, '08:31')

  const scheduler = createScheduler({ db, llm: fakeLlm, logger: { info() {}, error() {} } })
  await scheduler.tick()
  assert.equal(db.status().reports, 1, 'scheduled tick should produce a report')
  assert.equal(db.listRuns().length, 1)
  assert.equal(db.getSettings().lastAutoDate, new Date().toLocaleDateString('en-CA', { timeZone: 'UTC' }))

  await scheduler.tick()
  assert.equal(db.listRuns().length, 1, 'same-day tick should not run twice')
  console.log('dsh-infobridge P2 scheduler: ok')
} finally {
  db.close()
  rmSync(tempDir, { recursive: true, force: true })
  server.close()
}
