/**
 * One run: select sources, crawl, persist articles, generate a report, record
 * the run. Shared by the HTTP API and the daily scheduler.
 */
import { crawlSource, mapLimit } from './crawler.js'
import { generateReport, generateTrendReport } from './report.js'
import { defaultSettings } from './settings.js'

export async function executeRun({
  db,
  llm,
  kind = 'daily',
  domainId = null,
  hours = 24,
  maxArticles = 150,
  settings = {},
  signal,
  onProgress,
}) {
  const config = { ...defaultSettings(), ...settings }
  const dailyDomainId = config.dailyDomainId || 'daily'
  const domain = domainId
    ? db.getDomain(domainId)
    : kind === 'daily'
      ? db.getDomain(dailyDomainId) || db.getDomain('daily')
      : null
  if (kind === 'domain' && !domain) throw new Error('领域不存在')
  const sources = kind === 'domain'
    ? db.sourcesForDomain(domain.id)
    : kind === 'daily' && dailyDomainId !== 'daily'
      ? db.sourcesForDomain(dailyDomainId)
      : db.sourcesForDaily()
  if (sources.length === 0) throw new Error('没有可用的信息源')

  const sourceById = new Map(sources.map((source) => [source.id, source]))
  const runId = db.createRun({ kind, domainId: domain?.id || null, hours })
  const update = (patch) => {
    const run = db.updateRun(runId, patch)
    if (typeof onProgress === 'function') onProgress(run)
    return run
  }
  update({ status: 'running', phase: 'fetching', sourceTotal: sources.length })

  const perSource = Math.min(20, Math.max(1, Number(config.perSource) || 8))
  const concurrency = Math.min(8, Math.max(1, Number(config.concurrency) || 4))

  const results = await mapLimit(sources, concurrency, async (source) => {
    if (signal?.aborted) throw new Error('运行已取消')
    try {
      const result = await crawlSource(source, {
        hours,
        maxItems: perSource,
      })
      db.markSourceFetch(source.id, null)
      return { source, ok: true, articles: result.articles, error: null }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      db.markSourceFetch(source.id, message)
      return { source, ok: false, articles: [], error: message }
    }
  })

  const allArticles = results
    .flatMap((result) => result.articles)
    .map((article) => ({
      ...article,
      domainIds: sourceById.get(article.sourceId)?.domainIds || [],
    }))
  const capped = allArticles.slice(0, Math.max(1, Number(maxArticles) || 150))
  const articleIds = db.saveArticles(capped, kind === 'domain' ? [domain.id] : [])
  const savedArticles = capped.map((article, index) => ({ ...article, id: articleIds[index] }))
  const okCount = results.filter((result) => result.ok).length
  const failed = results.filter((result) => !result.ok)

  update({
    phase: 'fetched',
    sourceOk: okCount,
    sourceFailed: failed.length,
    articleCount: articleIds.length,
    stats: {
      fetched: allArticles.length,
      capped: capped.length,
      articleIds: articleIds.length,
      failures: failed.map((row) => ({ name: row.source.name, error: row.error })),
      analysis: false,
    },
  })

  if (kind === 'fetch' || articleIds.length === 0) {
    return update({
      status: failed.length === results.length ? 'failed' : 'completed',
      phase: 'fetched',
      finishedAt: new Date().toISOString(),
      error: failed.length === results.length ? '所有信息源都抓取失败' : null,
    })
  }

  try {
    if (!llm) throw new Error('DSH 模型服务不可用')
    update({ phase: 'analyzing' })
    const report = await generateReport({
      llm,
      domain: kind === 'daily' ? db.getDomain('daily') : domain,
      articles: savedArticles,
      kind,
      preferred: { provider: config.llmProvider, model: config.llmModel },
      customPrompt: config.analysisPrompt || '',
      temperature: Number(config.temperature) || 0.3,
      maxTokens: Number(config.maxTokens) || 8192,
      signal,
    })
    const reportId = db.saveReport({
      runId,
      kind,
      domainId: kind === 'daily' ? null : domain?.id || null,
      title: report.title,
      issueNo: db.nextIssueNo(kind === 'daily' ? null : domain?.id || null),
      format: report.format,
      executiveBrief: report.executiveBrief,
      markdown: report.markdown,
      provider: report.provider,
      model: report.model,
      tokenUsage: report.tokenUsage,
      durationMs: report.durationMs,
    })
    db.linkReportArticles(reportId, report.articleIds)
    const run = update({
      status: 'completed',
      phase: 'published',
      finishedAt: new Date().toISOString(),
      articleCount: articleIds.length,
      stats: {
        fetched: allArticles.length,
        capped: capped.length,
        articleIds: articleIds.length,
        failures: failed.map((row) => ({ name: row.source.name, error: row.error })),
        analysis: true,
        reportId,
        template: report.template,
        provider: report.provider,
        model: report.model,
        tokenUsage: report.tokenUsage,
      },
    })
    return { ...run, reportId }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    update({
      status: 'failed',
      phase: 'analysis-failed',
      finishedAt: new Date().toISOString(),
      error: message,
      stats: {
        fetched: allArticles.length,
        capped: capped.length,
        articleIds: articleIds.length,
        failures: failed.map((row) => ({ name: row.source.name, error: row.error })),
        analysis: false,
      },
    })
    throw error
  }
}

export async function executeArticleRun({ db, llm, articleIds, domainId = null, settings = {}, signal }) {
  const config = { ...defaultSettings(), ...settings }
  const uniqueIds = [...new Set((articleIds || []).map(String))]
  const articles = uniqueIds.map((id) => db.getArticle(id)).filter(Boolean)
  if (articles.length === 0) throw new Error('没有找到可分析的文章')
  const domain = (domainId && db.getDomain(domainId)) || db.getDomain('other')
  const runId = db.createRun({ kind: 'articles', domainId: domain?.id || null, hours: 0 })
  const update = (patch) => db.updateRun(runId, patch)
  update({ status: 'running', phase: 'analyzing', sourceTotal: 0, articleCount: articles.length })
  try {
    if (!llm) throw new Error('DSH 模型服务不可用')
    const report = await generateReport({
      llm,
      domain,
      articles,
      kind: 'domain',
      preferred: { provider: config.llmProvider, model: config.llmModel },
      customPrompt: config.analysisPrompt || '',
      temperature: Number(config.temperature) || 0.3,
      maxTokens: Number(config.maxTokens) || 8192,
      signal,
    })
    const reportId = db.saveReport({
      runId,
      kind: 'articles',
      domainId: domain?.id || null,
      title: report.title,
      issueNo: db.nextIssueNo(domain?.id || null),
      format: report.format,
      executiveBrief: report.executiveBrief,
      markdown: report.markdown,
      provider: report.provider,
      model: report.model,
      tokenUsage: report.tokenUsage,
      durationMs: report.durationMs,
    })
    db.linkReportArticles(reportId, report.articleIds)
    return {
      ...update({
        status: 'completed',
        phase: 'published',
        finishedAt: new Date().toISOString(),
        articleCount: articles.length,
        stats: { analysis: true, reportId, provider: report.provider, model: report.model, tokenUsage: report.tokenUsage },
      }),
      reportId,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    update({ status: 'failed', phase: 'analysis-failed', finishedAt: new Date().toISOString(), error: message })
    throw error
  }
}

export async function executeTrendRun({ db, llm, reportIds, domainId = null, settings = {}, signal }) {
  const config = { ...defaultSettings(), ...settings }
  const uniqueIds = [...new Set((reportIds || []).map(String))]
  const reports = uniqueIds.map((id) => db.getReport(id)).filter(Boolean)
  if (reports.length < 2) throw new Error('至少需要两份报告才能生成趋势洞察')
  reports.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
  const domain = (domainId && db.getDomain(domainId)) || db.getDomain('other')
  const runId = db.createRun({ kind: 'trend', domainId: domain?.id || null, hours: 0 })
  const update = (patch) => db.updateRun(runId, patch)
  update({ status: 'running', phase: 'analyzing', sourceTotal: 0, articleCount: reports.length })
  try {
    if (!llm) throw new Error('DSH 模型服务不可用')
    const report = await generateTrendReport({
      llm,
      reports,
      domainName: domain?.name || '综合',
      preferred: { provider: config.llmProvider, model: config.llmModel },
      customPrompt: config.trendPrompt || '',
      temperature: Number(config.temperature) || 0.3,
      maxTokens: Number(config.maxTokens) || 8192,
      signal,
    })
    const reportId = db.saveReport({
      runId,
      kind: 'trend',
      domainId: domain?.id || null,
      title: report.title,
      issueNo: db.nextIssueNo(domain?.id || null),
      format: report.format,
      executiveBrief: report.executiveBrief,
      markdown: report.markdown,
      provider: report.provider,
      model: report.model,
      tokenUsage: report.tokenUsage,
      durationMs: report.durationMs,
    })
    db.linkReportSources(reportId, uniqueIds)
    return {
      ...update({
        status: 'completed',
        phase: 'published',
        finishedAt: new Date().toISOString(),
        articleCount: reports.length,
        stats: { analysis: true, reportId, sourceReports: uniqueIds, provider: report.provider, model: report.model, tokenUsage: report.tokenUsage },
      }),
      reportId,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    update({ status: 'failed', phase: 'analysis-failed', finishedAt: new Date().toISOString(), error: message })
    throw error
  }
}
