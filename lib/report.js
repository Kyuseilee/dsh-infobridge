/**
 * One report generation: prompt -> model stream -> normalized report fields.
 */
import { buildReportPrompt, buildTrendPrompt } from './prompts.js'
import { firstParagraph, pickModel, streamText } from './llm.js'

function fallbackTitle(domainName) {
  const date = new Date().toISOString().slice(0, 10)
  return `${date}-${domainName}-情报报告`
}

export function extractTitle(text) {
  const match = String(text || '').match(/^\s*#\s+(.+)$/m)
  if (!match) return ''
  return match[1]
    .replace(/\[[0-9]+\]/g, '')
    .replace(/[*_`]/g, '')
    .trim()
    .slice(0, 200)
}

export async function generateReport({
  llm,
  domain,
  articles,
  kind = 'domain',
  preferred = {},
  customPrompt = '',
  temperature = 0.3,
  maxTokens = 32000,
  signal,
}) {
  if (!articles || articles.length === 0) throw new Error('没有可分析的文章')
  const prompt = buildReportPrompt({ domain, articles, kind, customPrompt })
  const picked = await pickModel(llm, preferred)
  const started = Date.now()
  const { text, usage } = await streamText(llm, {
    provider: picked.provider,
    model: picked.model,
    system: prompt.system,
    user: prompt.user,
    temperature,
    maxTokens,
    signal,
  })

  const markdown = text.trim()
  if (markdown.length < 200) throw new Error('模型返回内容过短，已拒绝写入报告')
  if (/分析失败|无法完成|抱歉，我无法/.test(markdown.slice(0, 400))) {
    throw new Error('模型返回了失败信息，已拒绝写入报告')
  }

  const title = extractTitle(markdown) || fallbackTitle(prompt.domainName)
  const tokenUsage =
    usage?.totalTokens ??
    (usage ? Number(usage.inputTokens || 0) + Number(usage.outputTokens || 0) : null)
  return {
    title,
    domainName: prompt.domainName,
    format: prompt.format,
    executiveBrief: firstParagraph(markdown.replace(/^#\s+[^\n]+\n?/, ''), 500),
    markdown,
    provider: picked.provider,
    model: picked.model,
    tokenUsage,
    durationMs: Date.now() - started,
    template: prompt.template,
    articleIds: articles.map((article) => article.id).filter(Boolean),
  }
}

export async function generateTrendReport({ llm, reports, domainName = '综合', preferred = {}, customPrompt = '', temperature = 0.3, maxTokens = 8192, signal }) {
  if (!reports || reports.length < 2) throw new Error('至少需要两份报告才能生成趋势洞察')
  const prompt = buildTrendPrompt({ reports, domainName, customPrompt })
  const picked = await pickModel(llm, preferred)
  const started = Date.now()
  const { text, usage } = await streamText(llm, {
    provider: picked.provider,
    model: picked.model,
    system: prompt.system,
    user: prompt.user,
    temperature,
    maxTokens,
    signal,
  })
  const markdown = text.trim()
  if (markdown.length < 200) throw new Error('模型返回内容过短，已拒绝写入趋势报告')
  const title = extractTitle(markdown) || `${new Date().toISOString().slice(0, 10)} ${domainName}趋势洞察`
  const tokenUsage = usage?.totalTokens ?? (usage ? Number(usage.inputTokens || 0) + Number(usage.outputTokens || 0) : null)
  return {
    title,
    format: 'markdown',
    executiveBrief: firstParagraph(markdown.replace(/^#\s+[^\n]+\n?/, ''), 500),
    markdown,
    provider: picked.provider,
    model: picked.model,
    tokenUsage,
    durationMs: Date.now() - started,
    dateRange: prompt.dateRange,
    reportCount: reports.length,
  }
}
