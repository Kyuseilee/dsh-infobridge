/**
 * Prompt composition test: daily and domain Markdown reports.
 * Run with: node tests/prompts.mjs
 */
import assert from 'node:assert/strict'
import { buildReportPrompt, buildTrendPrompt, promptTemplateInfo } from '../lib/prompts.js'

const articles = [
  {
    id: 'a1',
    title: 'Article one',
    sourceName: 'Source',
    publishedAt: new Date().toISOString(),
    content: 'Body one. '.repeat(40),
  },
  {
    id: 'a2',
    title: 'Article two',
    sourceName: 'Source',
    publishedAt: new Date().toISOString(),
    content: 'Body two. '.repeat(40),
  },
]

const daily = buildReportPrompt({
  domain: { id: 'daily', name: '每日综合', prompt: '' },
  articles,
  kind: 'daily',
})
assert.equal(daily.format, 'markdown')
assert.ok(daily.system.includes('每日信息差'))
assert.ok(daily.system.includes('Markdown'))
assert.ok(daily.user.includes('共 2 条'))
assert.ok(daily.user.includes('[数字]'))
assert.ok(!daily.user.includes('听众朋友好'))
assert.ok(daily.user.includes('今日结论'))
assert.ok(daily.user.includes('信息差总览'))
assert.ok(daily.user.includes('来源清单'))
assert.ok(daily.system.includes('事实—机制—影响—指标—反证'))

const tech = buildReportPrompt({
  domain: { id: 'tech', name: '科技互联网', prompt: '特别关注开源模型。' },
  articles,
  kind: 'domain',
  customPrompt: '重点关注开发者工具链。',
})
assert.equal(tech.format, 'markdown')
assert.ok(tech.system.includes('特别关注开源模型'))
assert.ok(tech.system.includes('重点关注开发者工具链'))
assert.ok(tech.user.includes('[数字]'))
assert.ok(tech.user.includes('### [1] Article one'))

const trend = buildTrendPrompt({
  reports: [
    { title: 'R1', createdAt: '2026-12-01T00:00:00Z', markdown: '# R1\n正文' },
    { title: 'R2', createdAt: '2026-12-02T00:00:00Z', markdown: '# R2\n正文' },
  ],
  customPrompt: '重点看趋势拐点。',
})
assert.ok(trend.system.includes('重点看趋势拐点'))

const info = promptTemplateInfo()
assert.equal(info.base, true)
assert.ok(info.templates.includes('tech'))
assert.ok(info.templates.includes('daily_report'))

console.log('dsh-infobridge P2 prompts: ok')
