/**
 * SQLite storage for dsh-infobridge.
 *
 * Uses Node's built-in `node:sqlite` so the plugin has no native dependency
 * and no install-time build step. The schema is created idempotently; seed
 * files are only inserted when a row is missing, so user edits survive
 * upgrades.
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_meta (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS domains (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  prompt TEXT NOT NULL DEFAULT '',
  builtin INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  favorite INTEGER NOT NULL DEFAULT 0,
  daily_default INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL DEFAULT 'rss',
  enabled INTEGER NOT NULL DEFAULT 1,
  daily INTEGER NOT NULL DEFAULT 0,
  priority TEXT NOT NULL DEFAULT 'official_rss',
  metadata TEXT,
  last_fetched_at TEXT,
  last_error TEXT,
  error_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS source_domains (
  source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  domain_id TEXT NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
  PRIMARY KEY (source_id, domain_id)
);

CREATE TABLE IF NOT EXISTS articles (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  url TEXT NOT NULL UNIQUE,
  original_url TEXT,
  source_id TEXT REFERENCES sources(id) ON DELETE SET NULL,
  source_name TEXT,
  content TEXT NOT NULL DEFAULT '',
  summary TEXT,
  author TEXT,
  published_at TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  word_count INTEGER,
  archived_at TEXT,
  metadata TEXT
);

CREATE TABLE IF NOT EXISTS article_domains (
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  domain_id TEXT NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
  PRIMARY KEY (article_id, domain_id)
);

CREATE VIRTUAL TABLE IF NOT EXISTS articles_fts USING fts5(
  title,
  content,
  summary,
  content=articles,
  content_rowid=rowid
);

CREATE TRIGGER IF NOT EXISTS articles_fts_insert AFTER INSERT ON articles BEGIN
  INSERT INTO articles_fts(rowid, title, content, summary)
  VALUES (new.rowid, new.title, new.content, new.summary);
END;

CREATE TRIGGER IF NOT EXISTS articles_fts_update AFTER UPDATE ON articles BEGIN
  UPDATE articles_fts
  SET title = new.title, content = new.content, summary = new.summary
  WHERE rowid = new.rowid;
END;

CREATE TRIGGER IF NOT EXISTS articles_fts_delete AFTER DELETE ON articles BEGIN
  DELETE FROM articles_fts WHERE rowid = old.rowid;
END;

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  phase TEXT,
  domain_id TEXT REFERENCES domains(id) ON DELETE SET NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  hours INTEGER NOT NULL DEFAULT 24,
  source_total INTEGER NOT NULL DEFAULT 0,
  source_ok INTEGER NOT NULL DEFAULT 0,
  source_failed INTEGER NOT NULL DEFAULT 0,
  article_count INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  stats_json TEXT
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  run_id TEXT REFERENCES runs(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  domain_id TEXT REFERENCES domains(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  issue_no INTEGER,
  format TEXT NOT NULL DEFAULT 'markdown',
  executive_brief TEXT NOT NULL DEFAULT '',
  markdown TEXT NOT NULL DEFAULT '',
  model_provider TEXT,
  model_id TEXT,
  token_usage INTEGER,
  duration_ms INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS report_articles (
  report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (report_id, article_id)
);

CREATE TABLE IF NOT EXISTS report_relations (
  report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  source_report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (report_id, source_report_id)
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sources_enabled ON sources(enabled);
CREATE INDEX IF NOT EXISTS idx_sources_daily ON sources(daily);
CREATE INDEX IF NOT EXISTS idx_articles_published ON articles(published_at DESC);
CREATE INDEX IF NOT EXISTS idx_articles_fetched ON articles(fetched_at DESC);
CREATE INDEX IF NOT EXISTS idx_articles_archived ON articles(archived_at);
CREATE INDEX IF NOT EXISTS idx_runs_started ON runs(started_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_created ON reports(created_at DESC);
`

const DOMAIN_SEED = JSON.parse(
  readFileSync(new URL('../assets/domains.seed.json', import.meta.url), 'utf8'),
).domains
const SOURCE_SEED = JSON.parse(
  readFileSync(new URL('../assets/sources.seed.json', import.meta.url), 'utf8'),
).sources

const now = () => new Date().toISOString()

function parseJson(value, fallback = null) {
  if (!value) return fallback
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

function sourceRow(row) {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    type: row.type,
    enabled: Boolean(row.enabled),
    daily: Boolean(row.daily),
    priority: row.priority,
    metadata: parseJson(row.metadata, {}),
    lastFetchedAt: row.last_fetched_at,
    lastError: row.last_error,
    errorCount: Number(row.error_count || 0),
    createdAt: row.created_at,
    domainIds: row.domain_ids ? String(row.domain_ids).split(',').filter(Boolean) : [],
  }
}

export class InfoBridgeDatabase {
  constructor(dataDir) {
    mkdirSync(dataDir, { recursive: true })
    this.dataDir = dataDir
    this.path = join(dataDir, 'infobridge.db')
    this.db = new DatabaseSync(this.path)
    this.db.exec(SCHEMA)
    const domainColumns = this.db.prepare('PRAGMA table_info(domains)').all().map((row) => row.name)
    if (!domainColumns.includes('favorite')) {
      this.db.exec('ALTER TABLE domains ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0')
    }
    this.db
      .prepare('INSERT OR IGNORE INTO schema_meta (version, applied_at) VALUES (1, ?)')
      .run(now())
    this.seed()
  }

  close() {
    this.db.close()
  }

  seed() {
    const insertDomain = this.db.prepare(`
      INSERT OR IGNORE INTO domains
        (id, slug, name, description, prompt, builtin, enabled, daily_default, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    for (const domain of DOMAIN_SEED) {
      insertDomain.run(
        domain.id,
        domain.id,
        domain.name,
        domain.description || '',
        domain.prompt || '',
        domain.builtin ? 1 : 0,
        domain.enabled === false ? 0 : 1,
        domain.daily_default ? 1 : 0,
        Number(domain.sort_order || 100),
        now(),
        now(),
      )
    }

    const insertSource = this.db.prepare(`
      INSERT OR IGNORE INTO sources
        (id, name, url, type, enabled, daily, priority, metadata, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const findSource = this.db.prepare('SELECT id FROM sources WHERE url = ?')
    const linkDomain = this.db.prepare(
      'INSERT OR IGNORE INTO source_domains (source_id, domain_id) VALUES (?, ?)',
    )
    for (const source of SOURCE_SEED) {
      insertSource.run(
        source.id,
        source.name,
        source.url,
        source.type || 'rss',
        source.enabled === false ? 0 : 1,
        source.daily ? 1 : 0,
        source.priority || 'official_rss',
        JSON.stringify(source.metadata || {}),
        now(),
      )
      const row = findSource.get(source.url)
      if (row?.id && source.domain) linkDomain.run(row.id, source.domain)
      if (row?.id && source.daily) linkDomain.run(row.id, 'daily')
    }

  }

  // ---------------------------------------------------------------- domains
  listDomains() {
    const rows = this.db
      .prepare(`
        SELECT d.*,
          (SELECT COUNT(*) FROM source_domains sd WHERE sd.domain_id = d.id) AS source_count,
          (SELECT GROUP_CONCAT(sd.source_id) FROM source_domains sd WHERE sd.domain_id = d.id) AS source_ids,
          (SELECT COUNT(*) FROM reports r WHERE r.domain_id = d.id) AS report_count
        FROM domains d
        ORDER BY d.favorite DESC, d.sort_order ASC, d.name ASC
      `)
      .all()
    return rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      prompt: row.prompt,
      builtin: Boolean(row.builtin),
      enabled: Boolean(row.enabled),
      favorite: Boolean(row.favorite),
      dailyDefault: Boolean(row.daily_default),
      sortOrder: Number(row.sort_order),
      sourceCount: Number(row.source_count || 0),
      sourceIds: row.source_ids ? String(row.source_ids).split(',').filter(Boolean) : [],
      reportCount: Number(row.report_count || 0),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }))
  }

  getDomain(id) {
    return this.listDomains().find((domain) => domain.id === id) || null
  }

  createDomain(input) {
    const name = String(input.name || '').trim()
    if (!name) throw new Error('领域名称不能为空')
    const id = `dom_${randomUUID().slice(0, 12)}`
    this.db
      .prepare(`
        INSERT INTO domains
          (id, slug, name, description, prompt, builtin, enabled, favorite, daily_default, sort_order, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        id,
        id,
        name,
        String(input.description || ''),
        String(input.prompt || ''),
        input.enabled === false ? 0 : 1,
        input.favorite ? 1 : 0,
        input.dailyDefault ? 1 : 0,
        Number(input.sortOrder || 200),
        now(),
        now(),
      )
    this.setDomainSources(id, input.sourceIds || [])
    return this.getDomain(id)
  }

  setDomainSources(domainId, sourceIds) {
    this.db.prepare('DELETE FROM source_domains WHERE domain_id = ?').run(domainId)
    const insert = this.db.prepare(
      'INSERT OR IGNORE INTO source_domains (source_id, domain_id) VALUES (?, ?)',
    )
    for (const sourceId of sourceIds || []) insert.run(sourceId, domainId)
  }

  updateDomain(id, patch) {
    const existing = this.getDomain(id)
    if (!existing) throw new Error('领域不存在')
    this.db
      .prepare(`
        UPDATE domains SET
          name = ?, description = ?, prompt = ?, enabled = ?, favorite = ?, daily_default = ?, sort_order = ?, updated_at = ?
        WHERE id = ?
      `)
      .run(
        patch.name === undefined ? existing.name : String(patch.name),
        patch.description === undefined ? existing.description : String(patch.description),
        patch.prompt === undefined ? existing.prompt : String(patch.prompt),
        patch.enabled === undefined ? (existing.enabled ? 1 : 0) : patch.enabled ? 1 : 0,
        patch.favorite === undefined ? (existing.favorite ? 1 : 0) : patch.favorite ? 1 : 0,
        patch.dailyDefault === undefined ? (existing.dailyDefault ? 1 : 0) : patch.dailyDefault ? 1 : 0,
        patch.sortOrder === undefined ? existing.sortOrder : Number(patch.sortOrder),
        now(),
        id,
      )
    if (patch.sourceIds !== undefined) this.setDomainSources(id, patch.sourceIds)
    return this.getDomain(id)
  }

  deleteDomain(id) {
    const existing = this.getDomain(id)
    if (!existing) throw new Error('领域不存在')
    if (existing.builtin) throw new Error('内置领域不能删除，只能停用')
    this.db.prepare('DELETE FROM domains WHERE id = ?').run(id)
  }

  // ---------------------------------------------------------------- sources
  listSources({ enabledOnly = false, domainId = null, dailyOnly = false } = {}) {
    const conditions = []
    const params = []
    if (enabledOnly) conditions.push('s.enabled = 1')
    if (dailyOnly) conditions.push('s.daily = 1')
    if (domainId) {
      conditions.push(
        'EXISTS (SELECT 1 FROM source_domains sd WHERE sd.source_id = s.id AND sd.domain_id = ?)',
      )
      params.push(domainId)
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const rows = this.db
      .prepare(`
        SELECT s.*, GROUP_CONCAT(sd.domain_id) AS domain_ids
        FROM sources s
        LEFT JOIN source_domains sd ON sd.source_id = s.id
        ${where}
        GROUP BY s.id
        ORDER BY s.daily DESC, s.name ASC
      `)
      .all(...params)
    return rows.map(sourceRow)
  }

  getSource(id) {
    return this.listSources().find((source) => source.id === id) || null
  }

  setSourceDomains(sourceId, domainIds) {
    this.db.prepare('DELETE FROM source_domains WHERE source_id = ?').run(sourceId)
    const insert = this.db.prepare(
      'INSERT OR IGNORE INTO source_domains (source_id, domain_id) VALUES (?, ?)',
    )
    for (const domainId of domainIds || []) insert.run(sourceId, domainId)
  }

  createSource(input) {
    const name = String(input.name || '').trim()
    const url = String(input.url || '').trim()
    if (!name) throw new Error('信息源名称不能为空')
    if (!/^https?:\/\//i.test(url)) throw new Error('信息源 URL 必须以 http:// 或 https:// 开头')
    const id = `src_${randomUUID().slice(0, 12)}`
    try {
      this.db
        .prepare(`
          INSERT INTO sources
            (id, name, url, type, enabled, daily, priority, metadata, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          id,
          name,
          url,
          input.type === 'web' ? 'web' : 'rss',
          input.enabled === false ? 0 : 1,
          input.daily ? 1 : 0,
          String(input.priority || 'official_rss'),
          JSON.stringify(input.metadata || {}),
          now(),
        )
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) throw new Error('这个 URL 已经存在')
      throw error
    }
    this.setSourceDomains(id, input.domainIds || [])
    return this.getSource(id)
  }

  updateSource(id, patch) {
    const existing = this.getSource(id)
    if (!existing) throw new Error('信息源不存在')
    const url = patch.url === undefined ? existing.url : String(patch.url).trim()
    if (!/^https?:\/\//i.test(url)) throw new Error('信息源 URL 必须以 http:// 或 https:// 开头')
    try {
      this.db
        .prepare(`
          UPDATE sources SET
            name = ?, url = ?, type = ?, enabled = ?, daily = ?, priority = ?, metadata = ?
          WHERE id = ?
        `)
        .run(
          patch.name === undefined ? existing.name : String(patch.name),
          url,
          patch.type === undefined ? existing.type : patch.type === 'web' ? 'web' : 'rss',
          patch.enabled === undefined ? (existing.enabled ? 1 : 0) : patch.enabled ? 1 : 0,
          patch.daily === undefined ? (existing.daily ? 1 : 0) : patch.daily ? 1 : 0,
          patch.priority === undefined ? existing.priority : String(patch.priority),
          JSON.stringify(patch.metadata === undefined ? existing.metadata || {} : patch.metadata),
          id,
        )
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) throw new Error('这个 URL 已经存在')
      throw error
    }
    if (patch.domainIds !== undefined) this.setSourceDomains(id, patch.domainIds)
    return this.getSource(id)
  }

  deleteSource(id) {
    const result = this.db.prepare('DELETE FROM sources WHERE id = ?').run(id)
    return Number(result.changes) > 0
  }

  markSourceFetch(id, error = null) {
    if (error) {
      this.db
        .prepare(`
          UPDATE sources SET last_fetched_at = ?, last_error = ?, error_count = error_count + 1
          WHERE id = ?
        `)
        .run(now(), String(error).slice(0, 1000), id)
    } else {
      this.db
        .prepare('UPDATE sources SET last_fetched_at = ?, last_error = NULL, error_count = 0 WHERE id = ?')
        .run(now(), id)
    }
  }

  sourcesForDomain(domainId) {
    return this.listSources({ enabledOnly: true, domainId })
  }

  sourcesForDaily() {
    return this.listSources({ enabledOnly: true, dailyOnly: true })
  }

  // --------------------------------------------------------------- articles
  saveArticles(articles, domainIds = []) {
    const insert = this.db.prepare(`
      INSERT INTO articles
        (id, title, url, original_url, source_id, source_name, content, summary, author, published_at, fetched_at, word_count, metadata)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(url) DO UPDATE SET
        title = excluded.title,
        original_url = excluded.original_url,
        source_id = excluded.source_id,
        source_name = excluded.source_name,
        content = excluded.content,
        summary = excluded.summary,
        author = excluded.author,
        published_at = excluded.published_at,
        fetched_at = excluded.fetched_at,
        word_count = excluded.word_count,
        metadata = excluded.metadata
    `)
    const find = this.db.prepare('SELECT id FROM articles WHERE url = ?')
    const link = this.db.prepare(
      'INSERT OR IGNORE INTO article_domains (article_id, domain_id) VALUES (?, ?)',
    )
    const ids = []
    for (const article of articles) {
      const id = article.id || `art_${randomUUID().slice(0, 16)}`
      insert.run(
        id,
        article.title,
        article.url,
        article.originalUrl || article.url,
        article.sourceId || null,
        article.sourceName || null,
        article.content || '',
        article.summary || null,
        article.author || null,
        article.publishedAt,
        article.fetchedAt || now(),
        article.wordCount || (article.content ? article.content.length : 0),
        JSON.stringify(article.metadata || {}),
      )
      const row = find.get(article.url)
      const articleId = row?.id || id
      ids.push(articleId)
      const linkedDomains = new Set([...(domainIds || []), ...(article.domainIds || [])])
      for (const domainId of linkedDomains) {
        if (domainId) link.run(articleId, domainId)
      }
    }
    return ids
  }

  listArticles({ domainId, q, archived, limit = 30, offset = 0 } = {}) {
    const conditions = []
    const params = []
    let join = ''
    if (q) {
      const terms = String(q)
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((term) => `"${term.replace(/"/g, '""')}"`)
        .join(' AND ')
      if (terms) {
        join = 'JOIN articles_fts fts ON fts.rowid = a.rowid'
        conditions.push('articles_fts MATCH ?')
        params.push(terms)
      }
    }
    if (domainId) {
      conditions.push(
        'EXISTS (SELECT 1 FROM article_domains ad WHERE ad.article_id = a.id AND ad.domain_id = ?)',
      )
      params.push(domainId)
    }
    if (archived === true) conditions.push('a.archived_at IS NOT NULL')
    if (archived === false) conditions.push('a.archived_at IS NULL')
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const total = this.db
      .prepare(`SELECT COUNT(*) AS count FROM articles a ${join} ${where}`)
      .get(...params).count
    const rows = this.db
      .prepare(`
        SELECT a.*, GROUP_CONCAT(DISTINCT ad.domain_id) AS domain_ids
        FROM articles a
        ${join}
        LEFT JOIN article_domains ad ON ad.article_id = a.id
        ${where}
        GROUP BY a.id
        ORDER BY a.published_at DESC, a.fetched_at DESC
        LIMIT ? OFFSET ?
      `)
      .all(...params, Number(limit), Number(offset))
    return {
      items: rows.map((row) => ({
        id: row.id,
        title: row.title,
        url: row.url,
        originalUrl: row.original_url,
        sourceId: row.source_id,
        sourceName: row.source_name,
        content: row.content,
        summary: row.summary,
        author: row.author,
        publishedAt: row.published_at,
        fetchedAt: row.fetched_at,
        wordCount: row.word_count,
        archivedAt: row.archived_at,
        metadata: parseJson(row.metadata, {}),
        domainIds: row.domain_ids ? String(row.domain_ids).split(',').filter(Boolean) : [],
      })),
      total: Number(total),
      limit: Number(limit),
      offset: Number(offset),
    }
  }

  getArticle(id) {
    const row = this.db.prepare('SELECT * FROM articles WHERE id = ?').get(id)
    if (!row) return null
    return {
      id: row.id,
      title: row.title,
      url: row.url,
      originalUrl: row.original_url,
      sourceId: row.source_id,
      sourceName: row.source_name,
      content: row.content,
      summary: row.summary,
      author: row.author,
      publishedAt: row.published_at,
      fetchedAt: row.fetched_at,
      wordCount: row.word_count,
      archivedAt: row.archived_at,
      metadata: parseJson(row.metadata, {}),
    }
  }

  setArchived(ids, archived) {
    const statement = this.db.prepare('UPDATE articles SET archived_at = ? WHERE id = ?')
    for (const id of ids) statement.run(archived ? now() : null, id)
    return ids.length
  }

  pruneArticles(days) {
    const cutoff = new Date(Date.now() - Number(days) * 86400000).toISOString()
    const result = this.db
      .prepare('DELETE FROM articles WHERE archived_at IS NULL AND fetched_at < ?')
      .run(cutoff)
    return Number(result.changes || 0)
  }

  // ------------------------------------------------------------------ runs
  createRun({ kind, domainId, hours }) {
    const id = `run_${randomUUID().slice(0, 12)}`
    this.db
      .prepare(`
        INSERT INTO runs (id, kind, status, phase, domain_id, started_at, hours)
        VALUES (?, ?, 'running', 'starting', ?, ?, ?)
      `)
      .run(id, kind, domainId || null, now(), Number(hours || 24))
    return id
  }

  updateRun(id, patch) {
    const existing = this.db.prepare('SELECT * FROM runs WHERE id = ?').get(id)
    if (!existing) return null
    this.db
      .prepare(`
        UPDATE runs SET
          status = ?, phase = ?, finished_at = ?, source_total = ?, source_ok = ?, source_failed = ?,
          article_count = ?, error = ?, stats_json = ?
        WHERE id = ?
      `)
      .run(
        patch.status === undefined ? existing.status : patch.status,
        patch.phase === undefined ? existing.phase : patch.phase,
        patch.finishedAt === undefined ? existing.finished_at : patch.finishedAt,
        patch.sourceTotal === undefined ? existing.source_total : Number(patch.sourceTotal),
        patch.sourceOk === undefined ? existing.source_ok : Number(patch.sourceOk),
        patch.sourceFailed === undefined ? existing.source_failed : Number(patch.sourceFailed),
        patch.articleCount === undefined ? existing.article_count : Number(patch.articleCount),
        patch.error === undefined ? existing.error : patch.error,
        patch.stats === undefined ? existing.stats_json : JSON.stringify(patch.stats),
        id,
      )
    return this.getRun(id)
  }

  getRun(id) {
    const row = this.db.prepare('SELECT * FROM runs WHERE id = ?').get(id)
    return row ? this.runRow(row) : null
  }

  listRuns({ limit = 20, offset = 0 } = {}) {
    const rows = this.db
      .prepare('SELECT * FROM runs ORDER BY started_at DESC LIMIT ? OFFSET ?')
      .all(Number(limit), Number(offset))
    return rows.map((row) => this.runRow(row))
  }

  runRow(row) {
    return {
      id: row.id,
      kind: row.kind,
      status: row.status,
      phase: row.phase,
      domainId: row.domain_id,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      hours: Number(row.hours),
      sourceTotal: Number(row.source_total),
      sourceOk: Number(row.source_ok),
      sourceFailed: Number(row.source_failed),
      articleCount: Number(row.article_count),
      error: row.error,
      stats: parseJson(row.stats_json, {}),
    }
  }

  // ---------------------------------------------------------------- reports
  saveReport({ runId, kind, domainId, title, issueNo, format, executiveBrief, markdown, provider, model, tokenUsage, durationMs }) {
    const id = `rep_${randomUUID().slice(0, 12)}`
    this.db
      .prepare(`
        INSERT INTO reports
          (id, run_id, kind, domain_id, title, issue_no, format, executive_brief, markdown,
           model_provider, model_id, token_usage, duration_ms, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        id,
        runId || null,
        kind,
        domainId || null,
        title,
        issueNo || null,
        format || 'markdown',
        executiveBrief || '',
        markdown || '',
        provider || null,
        model || null,
        tokenUsage == null ? null : Number(tokenUsage),
        durationMs == null ? null : Number(durationMs),
        now(),
      )
    return id
  }

  linkReportArticles(reportId, articleIds) {
    const statement = this.db.prepare(
      'INSERT OR IGNORE INTO report_articles (report_id, article_id, position) VALUES (?, ?, ?)',
    )
    articleIds.forEach((articleId, index) => statement.run(reportId, articleId, index))
  }

  linkReportSources(reportId, sourceReportIds) {
    const statement = this.db.prepare(
      'INSERT OR IGNORE INTO report_relations (report_id, source_report_id, position) VALUES (?, ?, ?)',
    )
    sourceReportIds.forEach((sourceId, index) => statement.run(reportId, sourceId, index))
  }

  getReport(id) {
    const row = this.db.prepare(`
      SELECT r.*, d.name AS domain_name
      FROM reports r LEFT JOIN domains d ON d.id = r.domain_id
      WHERE r.id = ?
    `).get(id)
    if (!row) return null
    const articleRows = this.db
      .prepare(`
        SELECT ra.article_id, ra.position, a.title, a.url, a.source_name
        FROM report_articles ra LEFT JOIN articles a ON a.id = ra.article_id
        WHERE ra.report_id = ? ORDER BY ra.position ASC
      `)
      .all(id)
    return {
      id: row.id,
      runId: row.run_id,
      kind: row.kind,
      domainId: row.domain_id,
      domainName: row.domain_name,
      title: row.title,
      issueNo: row.issue_no,
      format: row.format,
      executiveBrief: row.executive_brief,
      markdown: row.markdown,
      modelProvider: row.model_provider,
      modelId: row.model_id,
      tokenUsage: row.token_usage,
      durationMs: row.duration_ms,
      createdAt: row.created_at,
      articles: articleRows.map((article) => ({
        id: article.article_id,
        position: article.position,
        title: article.title,
        url: article.url,
        sourceName: article.source_name,
      })),
    }
  }

  listReports({ kind = null, domainId = null, date = null, limit = 20, offset = 0, q = '' } = {}) {
    const conditions = []
    const params = []
    if (kind) {
      conditions.push('r.kind = ?')
      params.push(kind)
    }
    if (domainId) {
      conditions.push('r.domain_id = ?')
      params.push(domainId)
    }
    if (date) {
      conditions.push("date(r.created_at, 'localtime') = ?")
      params.push(String(date))
    }
    if (q) {
      conditions.push('(r.title LIKE ? OR r.executive_brief LIKE ?)')
      params.push(`%${q}%`, `%${q}%`)
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const total = this.db
      .prepare(`SELECT COUNT(*) AS count FROM reports r ${where}`)
      .get(...params).count
    const rows = this.db
      .prepare(`
        SELECT r.*, d.name AS domain_name,
          (SELECT COUNT(*) FROM report_articles ra WHERE ra.report_id = r.id) AS article_count
        FROM reports r LEFT JOIN domains d ON d.id = r.domain_id
        ${where}
        ORDER BY r.created_at DESC
        LIMIT ? OFFSET ?
      `)
      .all(...params, Number(limit), Number(offset))
    return {
      items: rows.map((row) => ({
        id: row.id,
        runId: row.run_id,
        kind: row.kind,
        domainId: row.domain_id,
        domainName: row.domain_name,
        title: row.title,
        issueNo: row.issue_no,
        format: row.format,
        executiveBrief: row.executive_brief,
        modelProvider: row.model_provider,
        modelId: row.model_id,
        tokenUsage: row.token_usage,
        durationMs: row.duration_ms,
        createdAt: row.created_at,
        articleCount: Number(row.article_count || 0),
      })),
      total: Number(total),
      limit: Number(limit),
      offset: Number(offset),
    }
  }

  latestReport(domainId = null) {
    const row = domainId
      ? this.db.prepare('SELECT * FROM reports WHERE domain_id = ? ORDER BY created_at DESC LIMIT 1').get(domainId)
      : this.db.prepare('SELECT * FROM reports ORDER BY created_at DESC LIMIT 1').get()
    return row ? this.getReport(row.id) : null
  }

  nextIssueNo(domainId = null) {
    const row = domainId
      ? this.db.prepare('SELECT MAX(issue_no) AS max FROM reports WHERE domain_id = ?').get(domainId)
      : this.db.prepare('SELECT MAX(issue_no) AS max FROM reports').get()
    return Number(row?.max || 0) + 1
  }

  // --------------------------------------------------------------- settings
  getSettings() {
    const rows = this.db.prepare('SELECT key, value FROM settings').all()
    const out = {}
    for (const row of rows) out[row.key] = parseJson(row.value, row.value)
    return out
  }

  setSetting(key, value) {
    this.db
      .prepare(`
        INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
      `)
      .run(String(key), JSON.stringify(value), now())
  }

  // ----------------------------------------------------------------- status
  status() {
    const get = (sql, ...params) => this.db.prepare(sql).get(...params).count
    return {
      domains: get('SELECT COUNT(*) AS count FROM domains'),
      domainsEnabled: get('SELECT COUNT(*) AS count FROM domains WHERE enabled = 1'),
      sources: get('SELECT COUNT(*) AS count FROM sources'),
      sourcesEnabled: get('SELECT COUNT(*) AS count FROM sources WHERE enabled = 1'),
      sourcesDaily: get('SELECT COUNT(*) AS count FROM sources WHERE enabled = 1 AND daily = 1'),
      articles: get('SELECT COUNT(*) AS count FROM articles'),
      reports: get('SELECT COUNT(*) AS count FROM reports'),
      runs: get('SELECT COUNT(*) AS count FROM runs'),
      lastRun: this.db.prepare('SELECT * FROM runs ORDER BY started_at DESC LIMIT 1').get(),
    }
  }
}

export function openDatabase(dataDir) {
  return new InfoBridgeDatabase(dataDir)
}
