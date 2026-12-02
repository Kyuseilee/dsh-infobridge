/**
 * Trend report test with a fake LLM. Run with: node tests/trends.mjs
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../lib/db.js'
import { executeTrendRun } from '../lib/pipeline.js'
import { buildTrendPrompt } from '../lib/prompts.js'

const tempDir = mkdtempSync(join(tmpdir(), 'dsh-infobridge-trends-'))
const db = openDatabase(tempDir)
const fakeLlm = {
  listProviders: () => [{ id: 'deepseek-account', name: 'DeepSeek' }],
  listModels: async () => [{ id: 'deepseek-flash', name: 'DeepSeek Flash', provider: 'deepseek-account' }],
  async *stream() {
    yield { type: 'text-delta', index: 0, text: `# 科技互联网趋势洞察报告\n\n## 执行摘要\n${'趋势内容。'.repeat(80)}` }
    yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 20, totalTokens: 30 } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  },
}

try {
  const first = db.saveReport({
    kind: 'daily',
    title: '第一期',
    format: 'markdown',
    executiveBrief: '摘要一',
    markdown: '# 第一期\n\n内容一。'.repeat(20),
    provider: 'deepseek-account',
    model: 'deepseek-flash',
  })
  const second = db.saveReport({
    kind: 'domain',
    domainId: 'tech',
    title: '第二期',
    format: 'markdown',
    executiveBrief: '摘要二',
    markdown: '# 第二期\n\n内容二。'.repeat(20),
    provider: 'deepseek-account',
    model: 'deepseek-flash',
  })
  const prompt = buildTrendPrompt({ reports: [db.getReport(first), db.getReport(second)], domainName: '科技互联网' })
  assert.ok(prompt.user.includes('共 2 份') || prompt.user.includes('2 份'))
  assert.ok(prompt.user.includes('## 报告 1'))

  const run = await executeTrendRun({
    db,
    llm: fakeLlm,
    reportIds: [first, second],
    domainId: 'tech',
    settings: {},
  })
  assert.equal(run.status, 'completed')
  assert.ok(run.reportId)
  const report = db.getReport(run.reportId)
  assert.equal(report.kind, 'trend')
  assert.equal(report.domainId, 'tech')
  assert.equal(report.tokenUsage, 30)
  const relations = db.db.prepare('SELECT COUNT(*) AS c FROM report_relations WHERE report_id = ?').get(run.reportId)
  assert.equal(relations.c, 2)
  console.log('dsh-infobridge P5 trends: ok')
} finally {
  db.close()
  rmSync(tempDir, { recursive: true, force: true })
}
