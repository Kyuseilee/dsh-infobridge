/**
 * Prompt composition for daily, domain and custom reports.
 *
 * `prompts.json` is compiled from the YAML templates at build time, so the
 * domain-specific instructions and report structures are available at runtime.
 */
import { readFileSync } from 'node:fs'

const PROMPTS = JSON.parse(
  readFileSync(new URL('../prompts/prompts.json', import.meta.url), 'utf8'),
)

export const DOMAIN_TEMPLATE = {
  daily: 'daily_report',
  tech: 'tech',
  finance: 'finance',
  developer: 'developer',
  news: 'news',
  social: 'socialmedia',
  gaming: 'gaming',
  entertainment: 'entertainment',
  anime: 'anime',
  shopping: 'shopping',
  education: 'education',
  lifestyle: 'lifestyle',
  other: 'other',
}

const DOMAIN_NAMES = {
  daily: '每日信息差',
  tech: '科技互联网',
  finance: '财经金融',
  developer: '开发者',
  news: '新闻与社会',
  social: '社交与社区',
  gaming: '游戏电竞',
  entertainment: '娱乐影视',
  anime: '动漫二次元',
  shopping: '消费电商',
  education: '学习教育',
  lifestyle: '生活方式',
  other: '其他',
}

function templateFor(domain) {
  const key = DOMAIN_TEMPLATE[domain?.id] || DOMAIN_TEMPLATE[domain?.slug] || 'other'
  return { key, data: PROMPTS.templates[key] || PROMPTS.templates.other || {} }
}

function articleLimit(count) {
  if (count <= 20) return 1000
  if (count <= 50) return 600
  if (count <= 100) return 400
  return 300
}

function articleBlock(articles, domainName) {
  const limit = articleLimit(articles.length)
  const lines = [`# 待分析信息源（共 ${articles.length} 条）`, '']
  articles.forEach((article, index) => {
    const content = String(article.content || '')
    const clipped = content.length > limit ? `${content.slice(0, limit)}…` : content
    const published = article.publishedAt
      ? new Date(article.publishedAt).toISOString().slice(0, 16).replace('T', ' ')
      : '时间未知'
    lines.push(`### [${index + 1}] ${article.title}`)
    lines.push(`- 来源: ${article.sourceName || '未知'} | 时间: ${published} | 领域: ${domainName}`)
    lines.push(`- 链接: ${article.url || '输入未提供'}`)
    lines.push(`- 内容: ${clipped}`)
    lines.push('')
  })
  return lines.join('\n')
}

function composeReportSystem({ domain, kind = 'domain', customPrompt = '' }) {
  const domainName = domain?.name || DOMAIN_NAMES[domain?.id] || '综合'
  const { data } = templateFor(domain?.id === 'daily' ? { id: 'daily' } : domain)
  const base = PROMPTS.base || {}
  const isDaily = kind === 'daily' || domain?.id === 'daily'

  let system = String(base.system_prompt_base || '')
  if (data.system_prompt_addition) system += `\n\n${data.system_prompt_addition}`
  if (domain?.prompt) system += `\n\n# 本领域的额外要求\n${domain.prompt}`
  if (isDaily) {
    system += '\n\n# 本期任务\n输出一份 Markdown 格式的每日信息差报告，只保留真正会改变判断的少数信号。'
  } else {
    system += `\n\n# 本期任务\n输出一份 ${domainName} 领域的深度情报报告，按领域模板的章节结构组织。`
  }
  if (customPrompt && String(customPrompt).trim()) {
    system += `\n\n# 用户自定义分析要求\n${String(customPrompt).trim()}`
  }
  return { system, data, domainName, isDaily }
}

export function reportPromptPreview({ domain, kind = 'domain' }) {
  const previewDomain = { ...(domain || {}), prompt: '' }
  const { system, data, domainName } = composeReportSystem({ domain: previewDomain, kind })
  const base = PROMPTS.base || {}
  const taskTemplate =
    data.user_prompt_template || base.user_prompt_template || '请分析以下 {{article_count}} 条信息。'
  const task = String(taskTemplate)
    .replace(/\{\{article_count\}\}/g, '{{article_count}}')
    .replace(/\{\{domain\}\}/g, domainName)
  const format = data.report_format_addition || ''
  return [system, '', '# 用户任务模板', task, '', '# 输出结构', format].filter(Boolean).join('\n')
}

export function buildReportPrompt({ domain, articles, kind = 'domain', customPrompt = '' }) {
  const { key } = templateFor(domain?.id === 'daily' ? { id: 'daily' } : domain)
  const { system, data, domainName, isDaily } = composeReportSystem({ domain, kind, customPrompt })
  const base = PROMPTS.base || {}
  const customInstructions = data.custom_instructions || {}

  const taskTemplate =
    data.user_prompt_template || base.user_prompt_template || '请分析以下 {{article_count}} 条信息。'
  const task = String(taskTemplate)
    .replace(/\{\{article_count\}\}/g, String(articles.length))
    .replace(/\{\{domain\}\}/g, domainName)

  const reportFormat = data.report_format_addition || ''
  const formatInstructions = `直接输出 Markdown 报告，不要用代码块包裹。提到具体事实、数据或观点时，用 [数字] 标注来源，数字对应上方信息源编号。\n\n${reportFormat}`

  const titleDomain = isDaily ? '每日信息差' : domainName
  const user = `${task}

${articleBlock(articles, domainName)}

---

${formatInstructions}

报告标题使用“YYYY-MM-DD-${titleDomain}-[报告主题]”格式。
如果内容较长，请完整输出，不要省略结尾。`

  return {
    system,
    user,
    template: key,
    domainName,
    format: 'markdown',
    targetWordCount: customInstructions.target_word_count || null,
    targetItemCount: customInstructions.target_item_count || null,
  }
}

export function promptTemplateInfo() {
  return {
    base: Boolean(PROMPTS.base),
    templates: Object.keys(PROMPTS.templates || {}),
  }
}

export function buildTrendPrompt({ reports, domainName = '综合', dateRange = '', customPrompt = '' }) {
  const config = PROMPTS.templates.trend_insight || {}
  const count = reports.length
  const content = reports.map((report, index) => {
    const body = String(report.markdown || '').slice(0, 6000)
    return `## 报告 ${index + 1}：${report.title}\n- 日期：${String(report.createdAt || '').slice(0, 10)}\n- 领域：${report.domainName || domainName}\n\n${body}`
  }).join('\n\n---\n\n')
  const range = dateRange || (reports.length > 0
    ? `${String(reports[reports.length - 1].createdAt || '').slice(0, 10)} ~ ${String(reports[0].createdAt || '').slice(0, 10)}`
    : '')
  const user = String(config.user_prompt_template || '请分析以下 {{report_count}} 份报告。')
    .replace(/\{\{report_count\}\}/g, String(count))
    .replace(/\{\{date_range\}\}/g, range)
    .replace(/\{\{industry\}\}/g, domainName)
    .replace(/\{\{reports_content\}\}/g, content)
  const format = String(config.report_format || '')
    .replace(/\{\{industry\}\}/g, domainName)
    .replace(/\{\{date_range\}\}/g, range)
    .replace(/\{\{report_count\}\}/g, String(count))
    .replace(/\{\{generated_at\}\}/g, new Date().toISOString().slice(0, 19).replace('T', ' '))
  let system = String(config.system_prompt || '')
  if (customPrompt && String(customPrompt).trim()) {
    system += `\n\n# 用户自定义分析要求\n${String(customPrompt).trim()}`
  }
  return {
    system,
    user: `${user}\n\n---\n\n${format}`,
    format: 'markdown',
    domainName,
    reportCount: count,
    dateRange: range,
  }
}

export function trendPromptPreview() {
  const config = PROMPTS.templates.trend_insight || {}
  return [
    String(config.system_prompt || ''),
    '',
    '# 用户任务模板',
    String(config.user_prompt_template || ''),
    '',
    '# 输出结构',
    String(config.report_format || ''),
  ].filter(Boolean).join('\n')
}

export function basePromptPreview() {
  return String((PROMPTS.base || {}).system_prompt_base || '')
}

// Template JSON is read at module load; restart or HMR after editing prompts.

// Increment prompt loading marker after prompt edits.

// Prompt loader revision: three-part daily report.
