/**
 * Same-origin HTTP API for the browser half. Registered under
 * `/dsh-infobridge/api` by index.js.
 */
import { mapLimit, testSource } from './crawler.js'
import { executeArticleRun, executeRun, executeTrendRun } from './pipeline.js'
import { listModels } from './llm.js'
import { defaultSettings } from './settings.js'
import { basePromptPreview, reportPromptPreview, trendPromptPreview } from './prompts.js'

const MAX_BODY_BYTES = 2 * 1024 * 1024

function sendJson(res, status, payload) {
  if (res.headersSent) return
  const body = JSON.stringify(payload, null, 2)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

function ok(res, data, status = 200) {
  sendJson(res, status, { ok: true, data })
}

function fail(res, status, code, message, detail) {
  sendJson(res, status, {
    ok: false,
    error: { code, message, ...(detail === undefined ? {} : { detail }) },
  })
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('请求体超过 2MB 上限'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      if (!text.trim()) return resolve({})
      try {
        resolve(JSON.parse(text))
      } catch {
        reject(new Error('请求体不是合法 JSON'))
      }
    })
    req.on('error', reject)
  })
}

function sameOriginWrite(req) {
  const origin = req.headers.origin
  if (origin && origin !== 'null') {
    try {
      if (new URL(origin).host !== req.headers.host) return false
    } catch {
      return false
    }
  }
  const site = req.headers['sec-fetch-site']
  if (site && site !== 'same-origin' && site !== 'none') return false
  return true
}

function numberParam(value, fallback, min, max) {
  if (value === null || value === undefined || value === '') return fallback
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(parsed)))
}

export function createApiHandler({ db, dataDir, llm = null, version = '0.1.0' }) {
  return async function handler(req, res) {
    const url = new URL(req.url, 'http://localhost')
    const prefix = '/dsh-infobridge/api'
    if (!url.pathname.startsWith(prefix)) {
      fail(res, 404, 'not_found', 'Unknown API prefix')
      return
    }
    const path = url.pathname.slice(prefix.length) || '/'
    const method = req.method || 'GET'

    try {
      if (method !== 'GET' && method !== 'HEAD' && !sameOriginWrite(req)) {
        fail(res, 403, 'forbidden', '只接受同源写请求')
        return
      }

      if (path === '/status' || path === '/health') {
        const status = db.status()
        const settings = { ...defaultSettings(), ...db.getSettings() }
        ok(res, {
          name: 'dsh-infobridge',
          version,
          stage: 'P2 reports & models',
          dataDir,
          features: {
            navigation: true,
            hostApi: true,
            storage: true,
            domains: true,
            sources: true,
            crawler: true,
            articles: true,
            llm: Boolean(llm),
            scheduler: true,
            reports: true,
          },
          settings,
          status,
          now: new Date().toISOString(),
        })
        return
      }

      if (path === '/prompts' && method === 'GET') {
        ok(res, {
          global: String(db.getSettings().analysisPrompt || ''),
          globalDefault: basePromptPreview(),
          trend: String(db.getSettings().trendPrompt || ''),
          trendDefault: trendPromptPreview(),
          domains: db.listDomains().map((domain) => ({
            id: domain.id,
            name: domain.name,
            description: domain.description,
            prompt: domain.prompt || '',
            defaultPrompt: reportPromptPreview({ domain, kind: domain.id === 'daily' ? 'daily' : 'domain' }),
            builtin: domain.builtin,
            dailyDefault: domain.dailyDefault,
            sourceCount: domain.sourceCount,
            reportCount: domain.reportCount,
          })),
        })
        return
      }
      if (path === '/prompts/global' && method === 'PUT') {
        const body = await readBody(req)
        db.setSetting('analysisPrompt', String(body.prompt || ''))
        ok(res, { global: String(db.getSettings().analysisPrompt || '') })
        return
      }
      if (path === '/prompts/trend' && method === 'PUT') {
        const body = await readBody(req)
        db.setSetting('trendPrompt', String(body.prompt || ''))
        ok(res, { trend: String(db.getSettings().trendPrompt || '') })
        return
      }
      const promptDomainMatch = path.match(/^\/prompts\/domains\/([^/]+)$/)
      if (promptDomainMatch && method === 'PUT') {
        const id = decodeURIComponent(promptDomainMatch[1])
        if (!db.getDomain(id)) return fail(res, 404, 'not_found', '领域不存在')
        const body = await readBody(req)
        ok(res, db.updateDomain(id, { prompt: String(body.prompt || '') }))
        return
      }

      if (path === '/domains' && method === 'GET') {
        ok(res, db.listDomains())
        return
      }
      if (path === '/domains' && method === 'POST') {
        const body = await readBody(req)
        ok(res, db.createDomain(body), 201)
        return
      }
      const domainMatch = path.match(/^\/domains\/([^/]+)$/)
      if (domainMatch) {
        const id = decodeURIComponent(domainMatch[1])
        if (method === 'GET') {
          const domain = db.getDomain(id)
          if (!domain) return fail(res, 404, 'not_found', '领域不存在')
          ok(res, domain)
          return
        }
        if (method === 'PUT' || method === 'PATCH') {
          const body = await readBody(req)
          ok(res, db.updateDomain(id, body))
          return
        }
        if (method === 'DELETE') {
          db.deleteDomain(id)
          ok(res, { deleted: true })
          return
        }
      }
      const domainSourcesMatch = path.match(/^\/domains\/([^/]+)\/sources$/)
      if (domainSourcesMatch && method === 'GET') {
        const id = decodeURIComponent(domainSourcesMatch[1])
        if (!db.getDomain(id)) return fail(res, 404, 'not_found', '领域不存在')
        ok(res, db.sourcesForDomain(id))
        return
      }

      if (path === '/sources' && method === 'GET') {
        const enabledOnly = url.searchParams.get('enabledOnly') !== 'false'
        const dailyOnly = url.searchParams.get('daily') === 'true'
        const domainId = url.searchParams.get('domainId') || null
        ok(res, db.listSources({ enabledOnly, dailyOnly, domainId }))
        return
      }
      if (path === '/sources' && method === 'POST') {
        const body = await readBody(req)
        ok(res, db.createSource(body), 201)
        return
      }
      const sourceMatch = path.match(/^\/sources\/([^/]+)$/)
      if (sourceMatch) {
        const id = decodeURIComponent(sourceMatch[1])
        if (method === 'GET') {
          const source = db.getSource(id)
          if (!source) return fail(res, 404, 'not_found', '信息源不存在')
          ok(res, source)
          return
        }
        if (method === 'PUT' || method === 'PATCH') {
          const body = await readBody(req)
          ok(res, db.updateSource(id, body))
          return
        }
        if (method === 'DELETE') {
          if (!db.deleteSource(id)) return fail(res, 404, 'not_found', '信息源不存在')
          ok(res, { deleted: true })
          return
        }
      }
      const sourceTestMatch = path.match(/^\/sources\/([^/]+)\/test$/)
      if (sourceTestMatch && method === 'POST') {
        const id = decodeURIComponent(sourceTestMatch[1])
        const source = db.getSource(id)
        if (!source) return fail(res, 404, 'not_found', '信息源不存在')
        const result = await testSource(source)
        db.markSourceFetch(id, result.ok ? null : result.error)
        ok(res, result)
        return
      }
      if (path === '/sources/test-all' && method === 'POST') {
        const sources = db.listSources({ enabledOnly: true })
        const results = await mapLimit(sources, 4, async (source) => {
          const result = await testSource(source)
          db.markSourceFetch(source.id, result.ok ? null : result.error)
          return { id: source.id, name: source.name, ...result }
        })
        ok(res, {
          total: results.length,
          ok: results.filter((row) => row.ok).length,
          failed: results.filter((row) => !row.ok).length,
          results,
        })
        return
      }

      if (path === '/articles' && method === 'GET') {
        const limit = numberParam(url.searchParams.get('limit'), 30, 1, 200)
        const offset = numberParam(url.searchParams.get('offset'), 0, 0, 100000)
        const archivedParam = url.searchParams.get('archived')
        const archived = archivedParam === null ? undefined : archivedParam === 'true'
        ok(
          res,
          db.listArticles({
            domainId: url.searchParams.get('domainId') || null,
            q: url.searchParams.get('q') || '',
            archived,
            limit,
            offset,
          }),
        )
        return
      }
      const articleMatch = path.match(/^\/articles\/([^/]+)$/)
      if (articleMatch && method === 'GET') {
        const article = db.getArticle(decodeURIComponent(articleMatch[1]))
        if (!article) return fail(res, 404, 'not_found', '文章不存在')
        ok(res, article)
        return
      }
      if (path === '/articles/archive' && method === 'POST') {
        const body = await readBody(req)
        const ids = Array.isArray(body.ids) ? body.ids.map(String) : []
        if (ids.length === 0) return fail(res, 400, 'invalid_input', 'ids 不能为空')
        ok(res, { updated: db.setArchived(ids, body.archived !== false) })
        return
      }

      if (path === '/runs' && method === 'GET') {
        ok(res, db.listRuns({
          limit: numberParam(url.searchParams.get('limit'), 20, 1, 100),
          offset: numberParam(url.searchParams.get('offset'), 0, 0, 100000),
        }))
        return
      }
      const runMatch = path.match(/^\/runs\/([^/]+)$/)
      if (runMatch && method === 'GET') {
        const run = db.getRun(decodeURIComponent(runMatch[1]))
        if (!run) return fail(res, 404, 'not_found', '运行记录不存在')
        ok(res, run)
        return
      }

      if (path === '/run' && method === 'POST') {
        const body = await readBody(req)
        const kind = body.kind === 'domain' ? 'domain' : body.kind === 'fetch' ? 'fetch' : body.kind === 'articles' ? 'articles' : 'daily'
        const hours = numberParam(body.hours, 24, 1, 168)
        const maxArticles = numberParam(body.maxArticles, 150, 1, 500)
        const domainId = body.domainId ? String(body.domainId) : null
        if (kind === 'domain') {
          const domain = domainId ? db.getDomain(domainId) : null
          if (!domain) return fail(res, 400, 'invalid_input', '领域不存在')
          if (!domain.enabled) return fail(res, 400, 'invalid_input', '领域已停用')
        }
        const running = db.listRuns({ limit: 5 }).find((run) => run.status === 'running')
        if (running) return fail(res, 409, 'running', '已有运行中的任务', { runId: running.id })
        const settings = { ...defaultSettings(), ...db.getSettings() }
        try {
          const run = kind === 'articles'
            ? await executeArticleRun({
                db,
                llm,
                articleIds: Array.isArray(body.articleIds) ? body.articleIds : [],
                domainId,
                settings,
              })
            : await executeRun({
                db,
                llm,
                kind,
                domainId,
                hours,
                maxArticles,
                settings,
              })
          ok(res, run, 201)
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          fail(res, 502, 'run_failed', message)
        }
        return
      }

      if (path === '/models' && method === 'GET') {
        if (!llm) return fail(res, 503, 'llm_unavailable', 'DSH 模型服务不可用')
        const models = await listModels(llm)
        ok(res, models)
        return
      }

      if (path === '/trends' && method === 'POST') {
        const body = await readBody(req)
        const reportIds = Array.isArray(body.reportIds) ? body.reportIds.map(String) : []
        if (reportIds.length < 2) return fail(res, 400, 'invalid_input', '至少需要两份报告')
        const settings = { ...defaultSettings(), ...db.getSettings() }
        try {
          const run = await executeTrendRun({
            db,
            llm,
            reportIds,
            domainId: body.domainId ? String(body.domainId) : null,
            settings,
          })
          ok(res, run, 201)
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          fail(res, 502, 'trend_failed', message)
        }
        return
      }

      const exportMatch = path.match(/^\/export\/reports\/([^/]+)\.md$/)
      if (exportMatch && method === 'GET') {
        const report = db.getReport(decodeURIComponent(exportMatch[1]))
        if (!report) return fail(res, 404, 'not_found', '报告不存在')
        const body = `# ${report.title}\n\n${report.markdown}\n`
        const filename = `${String(report.title).replace(/[\\/:*?"<>|]/g, '-')}.md`
        res.writeHead(200, {
          'content-type': 'text/markdown; charset=utf-8',
          'content-disposition': `attachment; filename="${encodeURIComponent(filename)}"`,
          'cache-control': 'no-store',
        })
        res.end(body)
        return
      }

      if (path === '/reports' && method === 'GET') {
        ok(res, db.listReports({
          kind: url.searchParams.get('kind') || null,
          domainId: url.searchParams.get('domainId') || null,
          date: url.searchParams.get('date') || null,
          q: url.searchParams.get('q') || '',
          limit: numberParam(url.searchParams.get('limit'), 20, 1, 100),
          offset: numberParam(url.searchParams.get('offset'), 0, 0, 100000),
        }))
        return
      }
      const reportMatch = path.match(/^\/reports\/([^/]+)$/)
      if (reportMatch && method === 'GET') {
        const report = db.getReport(decodeURIComponent(reportMatch[1]))
        if (!report) return fail(res, 404, 'not_found', '报告不存在')
        ok(res, report)
        return
      }
      if (reportMatch && method === 'DELETE') {
        const id = decodeURIComponent(reportMatch[1])
        const report = db.getReport(id)
        if (!report) return fail(res, 404, 'not_found', '报告不存在')
        db.db.prepare('DELETE FROM reports WHERE id = ?').run(id)
        ok(res, { deleted: true })
        return
      }

      if (path === '/settings' && method === 'GET') {
        ok(res, { ...defaultSettings(), ...db.getSettings() })
        return
      }
      if (path === '/settings' && method === 'PUT') {
        const body = await readBody(req)
        const allowed = new Set(Object.keys(defaultSettings()))
        for (const [key, value] of Object.entries(body || {})) {
          if (allowed.has(key)) db.setSetting(key, value)
        }
        ok(res, { ...defaultSettings(), ...db.getSettings() })
        return
      }

      fail(res, 404, 'not_found', `未知接口：${method} ${path}`)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error('[dsh-infobridge] api error:', message)
      fail(res, 500, 'internal_error', message)
    }
  }
}
