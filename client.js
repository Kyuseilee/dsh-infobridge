window.__ModuleLoader__.load({
  id: 'dsh-infobridge',
  factory(require) {
    const React = require('react')
    const { useEffect, useState } = React
    const h = React.createElement

    const API = '/dsh-infobridge/api'
    const NAV = [
      ['today', '今日情报', '01'],
      ['domains', '领域', '02'],
      ['archive', '往期', '03'],
      ['articles', '文章库', '04'],
      ['trends', '趋势洞察', '05'],
      ['prompts', 'Prompt', '06'],
      ['sources', '信息源', '07'],
      ['settings', '设置', '08'],
    ]

    let layout = null

    function InfoBridgeIcon(props) {
      const size = props && props.size ? props.size : 16
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 32 32',
          fill: 'none',
          'aria-hidden': true,
          focusable: 'false',
        },
        h('rect', {
          x: 4,
          y: 5.5,
          width: 24,
          height: 21,
          rx: 2.5,
          stroke: 'currentColor',
          'stroke-width': 1.8,
        }),
        h('path', {
          d: 'M8 11.5H13.5M8 16H14M8 20.5H13',
          stroke: 'currentColor',
          'stroke-width': 1.8,
          'stroke-linecap': 'round',
        }),
        h('path', {
          d: 'M18.5 11.5H24M18 16H24M19 20.5H24',
          stroke: 'currentColor',
          'stroke-width': 1.8,
          'stroke-linecap': 'round',
        }),
        h('path', {
          d: 'M16 5.5V26.5',
          stroke: 'currentColor',
          'stroke-width': 1.2,
          'stroke-dasharray': '2 2.5',
        }),
      )
    }

    function useHostStatus() {
      const [state, setState] = useState({ loading: true, data: null, error: '' })
      const load = () => {
        setState((previous) => ({ ...previous, loading: true, error: '' }))
        fetch(`${API}/status`, { cache: 'no-store' })
          .then((response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            return response.json()
          })
          .then((payload) => {
            if (!payload || payload.ok !== true || !payload.data) {
              throw new Error('Host 返回了无效的状态')
            }
            setState({ loading: false, data: payload.data, error: '' })
          })
          .catch((error) => {
            setState({ loading: false, data: null, error: error.message || '无法连接 Host' })
          })
      }
      useEffect(load, [])
      return { ...state, reload: load }
    }

    function useJson(path) {
      const [state, setState] = useState({ loading: true, data: null, error: '' })
      const load = () => {
        setState((previous) => ({ ...previous, loading: true, error: '' }))
        fetch(`${API}${path}`, { cache: 'no-store' })
          .then((response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            return response.json()
          })
          .then((payload) => {
            if (!payload || payload.ok !== true) throw new Error('接口返回无效')
            setState({ loading: false, data: payload.data, error: '' })
          })
          .catch((error) => {
            setState({ loading: false, data: null, error: error.message || '读取失败' })
          })
      }
      useEffect(load, [path])
      return { ...state, reload: load }
    }

    function DataState({ state, empty }) {
      if (state.loading) return h('p', { className: 'ib-data-state' }, '读取中…')
      if (state.error) return h('p', { className: 'ib-data-state is-error' }, state.error)
      if (!state.data || (Array.isArray(state.data) && state.data.length === 0)) {
        return h('p', { className: 'ib-data-state' }, empty || '暂无数据')
      }
      return null
    }

    async function apiRequest(method, path, body) {
      const response = await fetch(`${API}${path}`, {
        method,
        headers: body === undefined ? undefined : { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok || !payload || payload.ok !== true) {
        throw new Error((payload && payload.error && payload.error.message) || `HTTP ${response.status}`)
      }
      return payload.data
    }

    function Modal({ title, onClose, children, footer }) {
      useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape') onClose()
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [onClose])
      return h(
        'div',
        { className: 'ib-modal-backdrop', onMouseDown: (event) => { if (event.target === event.currentTarget) onClose() } },
        h(
          'div',
          { className: 'ib-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
          h('div', { className: 'ib-modal-head' }, h('h3', null, title), h('button', { type: 'button', className: 'ib-icon-button', onClick: onClose, 'aria-label': '关闭' }, '×')),
          h('div', { className: 'ib-modal-body' }, children),
          footer && h('div', { className: 'ib-modal-foot' }, footer),
        ),
      )
    }

    function Field({ label, hint, children }) {
      return h('label', { className: 'ib-field' }, h('span', null, label), children, hint && h('em', null, hint))
    }

    function Toggle({ checked, onChange, label }) {
      return h(
        'button',
        {
          type: 'button',
          role: 'switch',
          'aria-checked': checked ? 'true' : 'false',
          className: `ib-switch${checked ? ' is-on' : ''}`,
          onClick: () => onChange(!checked),
        },
        h('span', null, label),
        h('i', null),
      )
    }

    function errorText(error) {
      return error instanceof Error ? error.message : String(error)
    }

    function ConfirmButton({ children, onConfirm, className = 'ib-button is-danger' }) {
      return h(
        'button',
        {
          type: 'button',
          className,
          onClick: () => {
            if (window.confirm('确认删除？此操作不可撤销。')) onConfirm()
          },
        },
        children,
      )
    }

    function stripReportTitle(markdown, title) {
      const text = String(markdown || '')
      const lines = text.split('\n')
      let index = 0
      while (index < lines.length && !lines[index].trim()) index += 1
      if (index >= lines.length) return text
      const raw = lines[index].trim()
      const heading = raw.replace(/^#{1,3}\s*/, '').replace(/\[[0-9]+\]/g, '').trim()
      const normalizedTitle = String(title || '').replace(/\[[0-9]+\]/g, '').trim()
      const same = heading === normalizedTitle
        || (heading.length >= 12 && normalizedTitle.length >= 12 && heading.slice(0, 12) === normalizedTitle.slice(0, 12))
      if (!same) return text
      lines.splice(index, 1)
      while (index < lines.length && !lines[index].trim()) lines.splice(index, 1)
      return lines.join('\n').replace(/^\n+/, '')
    }

    function Today({ status, run, onRun, onOpenReport }) {
      const latest = useJson('/reports?kind=daily&limit=1')
      const recentArticles = useJson('/articles?limit=10')
      const currentReport =
        (latest.data && latest.data.items && latest.data.items[0]) || null
      const full = useJson(currentReport ? `/reports/${currentReport.id}` : '/reports?limit=0')
      useEffect(() => {
        if (run.result && run.result.reportId) latest.reload()
      }, [run.result && run.result.reportId])

      const unavailable = Boolean(status.error)
      const title = unavailable ? '无法读取数据' : currentReport ? currentReport.title : '今天还没有出刊'
      const fullReport = currentReport && full.data && full.data.id === currentReport.id ? full.data : null
      const reportBody = fullReport ? stripReportTitle(fullReport.markdown, fullReport.title) : ''

      return h(
        'section',
        { className: 'ib-today-layout' },
        h(
          'article',
          { className: 'ib-today-report' },
          h(
            'div',
            { className: 'ib-today-head' },
            h(
              'div',
              { className: 'ib-today-heading' },
              h('h2', null, title),
              currentReport && h('p', null, new Date(currentReport.createdAt).toLocaleString('zh-CN')),
            ),
            h(
              'div',
              { className: 'ib-today-actions' },
              h('button', { type: 'button', className: 'ib-button is-primary', onClick: onRun, disabled: run.loading || unavailable }, run.loading ? '生成中…' : currentReport ? '重新生成' : '生成今日情报'),
              fullReport && h('a', { className: 'ib-button', href: `${API}/export/reports/${currentReport.id}.md` }, '导出 Markdown'),
              fullReport && h('button', { type: 'button', className: 'ib-button', onClick: () => window.print() }, '打印'),
            ),
          ),
          run.error && h('p', { className: 'ib-feedback is-error' }, run.error),
          unavailable && h('p', { className: 'ib-feedback is-error' }, status.error),
          fullReport
            ? h(MarkdownView, { markdown: reportBody, format: fullReport.format })
            : h('p', { className: 'ib-today-empty' }, latest.loading || full.loading ? '读取中…' : '生成一次，或等下一次定时出刊。'),
        ),
        h(
          'aside',
          { className: 'ib-today-aside', 'aria-label': '今日文章' },
          h('h3', null, '今日文章'),
          recentArticles.data && recentArticles.data.items && recentArticles.data.items.length > 0
            ? h('div', { className: 'ib-today-articles' }, recentArticles.data.items.map((article) =>
                h('a', { key: article.id, className: 'ib-today-article', href: article.url, target: '_blank', rel: 'noopener noreferrer' },
                  h('b', null, article.title),
                  h('span', null, `${article.sourceName || '未知来源'} · ${new Date(article.publishedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`),
                ),
              ))
            : h('p', { className: 'ib-data-state' }, recentArticles.loading ? '读取中…' : '还没有文章。'),
        ),
      )
    }

    function DomainsView({ onOpenReport }) {
      const list = useJson('/domains')
      const sources = useJson('/sources?enabledOnly=false')
      const [selected, setSelected] = useState(null)
      const [editing, setEditing] = useState(null)
      const [form, setForm] = useState(null)
      const [saving, setSaving] = useState(false)
      const [error, setError] = useState('')
      const [favoritesOnly, setFavoritesOnly] = useState(false)
      const [runState, setRunState] = useState({ loading: false, message: '', error: '' })
      const domain = selected && list.data ? list.data.find((item) => item.id === selected) : null
      const reports = useJson(selected ? `/reports?domainId=${encodeURIComponent(selected)}&limit=10` : '/reports?limit=0')

      const openEditor = (item) => {
        setEditing(item || {})
        setError('')
        setForm({
          name: item ? item.name : '',
          description: item ? item.description : '',
          enabled: item ? item.enabled : true,
          dailyDefault: item ? item.dailyDefault : false,
          sortOrder: item ? item.sortOrder : 200,
          sourceIds: item ? item.sourceIds || [] : [],
        })
      }

      const save = async () => {
        setSaving(true)
        setError('')
        try {
          if (editing && editing.id) await apiRequest('PUT', `/domains/${editing.id}`, form)
          else await apiRequest('POST', '/domains', form)
          setEditing(null)
          setForm(null)
          list.reload()
        } catch (saveError) {
          setError(errorText(saveError))
        } finally {
          setSaving(false)
        }
      }

      const remove = async (item) => {
        try {
          await apiRequest('DELETE', `/domains/${item.id}`)
          setSelected(null)
          list.reload()
        } catch (deleteError) {
          setError(errorText(deleteError))
        }
      }

      const toggleFavorite = async (item) => {
        try {
          await apiRequest('PUT', `/domains/${item.id}`, { favorite: !item.favorite })
          list.reload()
        } catch (favoriteError) {
          setError(errorText(favoriteError))
        }
      }

      const runDomain = async () => {
        if (!domain) return
        setRunState({ loading: true, message: '生成中…', error: '' })
        try {
          const run = await apiRequest('POST', '/run', { kind: 'domain', domainId: domain.id, hours: 24 })
          setRunState({ loading: false, message: `已生成：${run.articleCount} 篇 → ${run.reportId ? '报告已入库' : '暂无报告'}`, error: '' })
          reports.reload()
          list.reload()
        } catch (runError) {
          setRunState({ loading: false, message: '', error: errorText(runError) })
        }
      }

      if (list.loading || list.error || !list.data) {
        return h(DataState, { state: list, empty: '还没有领域' })
      }

      const sourceOptions = (sources.data || []).map((source) => ({ id: source.id, name: source.name }))

      return h(
        React.Fragment,
        null,
        h(
          'section',
          { className: 'ib-data-page' },
          h(
            'div',
            { className: 'ib-data-head-row' },
            h('div', { className: 'ib-data-head' }, h('h2', null, domain ? domain.name : '领域'), domain && domain.description && h('p', null, domain.description)),
            h('div', { className: 'ib-toolbar' },
              domain && h('button', { type: 'button', className: 'ib-button', onClick: () => setSelected(null) }, '← 全部领域'),
              domain && h('button', { type: 'button', className: 'ib-button is-primary', onClick: runDomain, disabled: runState.loading }, runState.loading ? '生成中…' : '生成领域专刊'),
              !domain && h('button', { type: 'button', className: 'ib-button', onClick: () => setFavoritesOnly((value) => !value) }, favoritesOnly ? '显示全部' : '只看收藏'),
              h('button', { type: 'button', className: 'ib-button', onClick: () => openEditor(domain) }, domain ? '编辑领域' : '新增领域'),
              domain && !domain.builtin && h(ConfirmButton, { onConfirm: () => remove(domain) }, '删除领域'),
            ),
          ),
          (runState.message || runState.error) && h('p', { className: `ib-feedback${runState.error ? ' is-error' : ''}` }, runState.message || runState.error),
          error && h('p', { className: 'ib-feedback is-error' }, error),
          domain
            ? h(
                React.Fragment,
                null,
                h(
                  'div',
                  { className: 'ib-domain-detail' },
                  h('div', { className: 'ib-domain-stats' },
                    h('div', null, h('b', null, domain.sourceCount), h('span', null, '关联源')),
                    h('div', null, h('b', null, domain.reportCount), h('span', null, '历史报告')),
                    h('div', null, h('b', null, domain.enabled ? '启用' : '停用'), h('span', null, '状态')),
                  ),
                  h('p', { className: 'ib-domain-prompt' }, domain.prompt ? `领域 Prompt：${domain.prompt}` : '领域 Prompt：使用内置模板。'),
                ),
                h('div', { className: 'ib-section-head' }, h('h3', null, '报告')),
                h(ReportsList, { state: reports, onOpenReport }),
              )
            : h(
                'div',
                { className: 'ib-card-grid' },
                (favoritesOnly ? list.data.filter((item) => item.favorite) : list.data).map((item) =>
                  h(
                    'div',
                    { key: item.id, className: `ib-data-card${item.enabled ? '' : ' is-muted'}` },
                    h('button', {
                      type: 'button',
                      className: `ib-fav${item.favorite ? ' is-on' : ''}`,
                      'aria-label': item.favorite ? '取消收藏' : '收藏领域',
                      'aria-pressed': item.favorite ? 'true' : 'false',
                      onClick: () => toggleFavorite(item),
                    }, item.favorite ? '★' : '☆'),
                    h(
                      'button',
                      { type: 'button', className: 'ib-data-card-body', onClick: () => setSelected(item.id) },
                      h('div', { className: 'ib-data-meta' }, item.builtin ? '内置' : '自定义', ` · ${item.sourceCount} 源`),
                      h('h3', null, item.name),
                      h('p', null, item.description || '暂无描述'),
                      h('div', { className: 'ib-tags' }, h('span', null, item.enabled ? '启用' : '停用'), item.dailyDefault && h('span', null, '每日'), item.reportCount > 0 && h('span', null, `${item.reportCount} 期`)),
                    ),
                  ),
                ),
                favoritesOnly && list.data.every((item) => !item.favorite) && h('p', { className: 'ib-data-state' }, '还没有收藏领域。'),
              ),
        ),
        form &&
          h(
            Modal,
            {
              title: editing && editing.id ? '编辑领域' : '新增领域',
              onClose: () => { setEditing(null); setForm(null) },
              footer: h(React.Fragment, null,
                h('button', { type: 'button', className: 'ib-button', onClick: () => { setEditing(null); setForm(null) } }, '取消'),
                h('button', { type: 'button', className: 'ib-button is-primary', onClick: save, disabled: saving }, saving ? '保存中…' : '保存'),
              ),
            },
            error && h('p', { className: 'ib-feedback is-error' }, error),
            h(Field, { label: '名称' }, h('input', { value: form.name, onChange: (event) => setForm({ ...form, name: event.target.value }), placeholder: '例如：AI 基础设施' })),
            h(Field, { label: '简介' }, h('textarea', { rows: 2, value: form.description, onChange: (event) => setForm({ ...form, description: event.target.value }) })),
            h('div', { className: 'ib-form-row' },
              h(Toggle, { checked: form.enabled, onChange: (value) => setForm({ ...form, enabled: value }), label: '启用' }),
              h(Toggle, { checked: form.dailyDefault, onChange: (value) => setForm({ ...form, dailyDefault: value }), label: '每日综合候选' }),
            ),
            h('div', { className: 'ib-field' },
              h('span', null, `关联信息源（${form.sourceIds.length}）`),
              h('div', { className: 'ib-check-list' }, sourceOptions.map((source) =>
                h('label', { key: source.id, className: 'ib-check' },
                  h('input', {
                    type: 'checkbox',
                    checked: form.sourceIds.includes(source.id),
                    onChange: (event) => setForm({
                      ...form,
                      sourceIds: event.target.checked ? [...form.sourceIds, source.id] : form.sourceIds.filter((id) => id !== source.id),
                    }),
                  }),
                  h('span', null, source.name),
                ),
              )),
            ),
          ),
      )
    }

    function ReportsList({ state, onOpenReport }) {
      if (state.loading || state.error || !state.data) {
        return h(DataState, { state, empty: '这个领域还没有报告。' })
      }
      if (state.data.items.length === 0) return h('p', { className: 'ib-data-state' }, '这个领域还没有报告，点“生成领域专刊”试试。')
      return h(
        'div',
        { className: `ib-report-cards${state.data.items.length === 1 ? ' is-single' : ''}` },
        state.data.items.map((report) => h(ReportCard, { key: report.id, report, onOpen: onOpenReport })),
      )
    }

    function SourcesView() {
      const list = useJson('/sources?enabledOnly=false')
      const domains = useJson('/domains')
      const [q, setQ] = useState('')
      const [filter, setFilter] = useState('all')
      const [editing, setEditing] = useState(null)
      const [form, setForm] = useState(null)
      const [saving, setSaving] = useState(false)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [testState, setTestState] = useState({})
      const [busy, setBusy] = useState('')

      const openEditor = (source) => {
        setEditing(source || {})
        setError('')
        setForm({
          name: source ? source.name : '',
          url: source ? source.url : '',
          type: source ? source.type : 'rss',
          daily: source ? source.daily : true,
          enabled: source ? source.enabled : true,
          domainIds: source ? source.domainIds || [] : [],
        })
      }

      const save = async () => {
        setSaving(true)
        setError('')
        try {
          if (editing && editing.id) await apiRequest('PUT', `/sources/${editing.id}`, form)
          else await apiRequest('POST', '/sources', form)
          setEditing(null)
          setForm(null)
          list.reload()
        } catch (saveError) {
          setError(errorText(saveError))
        } finally {
          setSaving(false)
        }
      }

      const toggle = async (source) => {
        setError('')
        try {
          await apiRequest('PUT', `/sources/${source.id}`, { enabled: !source.enabled })
          list.reload()
        } catch (toggleError) {
          setError(errorText(toggleError))
        }
      }

      const test = async (source) => {
        setTestState((previous) => ({ ...previous, [source.id]: { loading: true, message: '测试中…' } }))
        try {
          const result = await apiRequest('POST', `/sources/${source.id}/test`)
          setTestState((previous) => ({ ...previous, [source.id]: { loading: false, message: result.ok ? `正常 · ${result.count} 条` : result.error } }))
          list.reload()
        } catch (testError) {
          setTestState((previous) => ({ ...previous, [source.id]: { loading: false, message: errorText(testError) } }))
        }
      }

      const testAll = async () => {
        setBusy('test-all')
        setError('')
        setNotice('')
        try {
          const result = await apiRequest('POST', '/sources/test-all')
          setNotice(`测试完成：${result.ok}/${result.total} 正常，${result.failed} 失败`)
          list.reload()
        } catch (testError) {
          setError(errorText(testError))
        } finally {
          setBusy('')
        }
      }

      const remove = async (source) => {
        try {
          await apiRequest('DELETE', `/sources/${source.id}`)
          list.reload()
        } catch (deleteError) {
          setError(errorText(deleteError))
        }
      }

      const filtered = (list.data || []).filter((source) => {
        if (q && !`${source.name} ${source.url}`.toLowerCase().includes(q.toLowerCase())) return false
        if (filter === 'daily' && !source.daily) return false
        if (filter === 'error' && !source.lastError) return false
        if (filter === 'disabled' && source.enabled) return false
        return true
      })

      if (list.loading || list.error || !list.data) {
        return h(DataState, { state: list, empty: '还没有信息源' })
      }

      const domainOptions = domains.data || []

      return h(
        React.Fragment,
        null,
        h(
          'section',
          { className: 'ib-data-page' },
          h('div', { className: 'ib-data-head-row' },
            h('div', { className: 'ib-data-head' }, h('h2', null, '信息源')),
            h('div', { className: 'ib-toolbar' },
              h('button', { type: 'button', className: 'ib-button', onClick: testAll, disabled: busy === 'test-all' }, busy === 'test-all' ? '测试中…' : '测试全部'),
              h('button', { type: 'button', className: 'ib-button is-primary', onClick: () => openEditor(null) }, '新增源'),
            ),
          ),
          error && h('p', { className: 'ib-feedback is-error' }, error),
          notice && h('p', { className: 'ib-feedback' }, notice),
          h('div', { className: 'ib-filterbar' },
            h('input', { className: 'ib-input', placeholder: '搜索名称或 URL', value: q, onChange: (event) => setQ(event.target.value) }),
            h('select', { className: 'ib-input', value: filter, onChange: (event) => setFilter(event.target.value) },
              h('option', { value: 'all' }, '全部'),
              h('option', { value: 'daily' }, '每日'),
              h('option', { value: 'error' }, '异常'),
              h('option', { value: 'disabled' }, '已停用'),
            ),
          ),
          h('div', { className: 'ib-table' }, filtered.map((source) =>
            h('div', { key: source.id, className: 'ib-table-row' },
              h('div', { className: 'ib-table-main' },
                h('b', null, source.name),
                h('span', null, source.url),
                testState[source.id] && h('em', { className: `ib-test${testState[source.id].message.includes('正常') ? ' is-ok' : ' is-error'}` }, testState[source.id].message),
              ),
              h('div', { className: 'ib-table-side' },
                source.daily && h('span', { className: 'ib-chip is-pine' }, '每日'),
                source.lastError && h('span', { className: 'ib-chip is-error', title: source.lastError }, '异常'),
                h('button', { type: 'button', className: `ib-switch ib-switch-small${source.enabled ? ' is-on' : ''}`, role: 'switch', 'aria-checked': source.enabled ? 'true' : 'false', onClick: () => toggle(source) }, h('i', null)),
                h('button', { type: 'button', className: 'ib-icon-button', onClick: () => test(source), disabled: testState[source.id]?.loading, title: '测试' }, '测'),
                h('button', { type: 'button', className: 'ib-icon-button', onClick: () => openEditor(source), title: '编辑' }, '改'),
                h(ConfirmButton, { className: 'ib-icon-button is-danger', onConfirm: () => remove(source) }, '删'),
              ),
            ),
          )),
          filtered.length === 0 && h('p', { className: 'ib-data-state' }, '没有匹配的信息源。'),
        ),
        form && h(Modal, {
          title: editing && editing.id ? '编辑信息源' : '新增信息源',
          onClose: () => { setEditing(null); setForm(null) },
          footer: h(React.Fragment, null,
            h('button', { type: 'button', className: 'ib-button', onClick: () => { setEditing(null); setForm(null) } }, '取消'),
            h('button', { type: 'button', className: 'ib-button is-primary', onClick: save, disabled: saving }, saving ? '保存中…' : '保存'),
          ),
        },
          error && h('p', { className: 'ib-feedback is-error' }, error),
          h(Field, { label: '名称' }, h('input', { value: form.name, onChange: (event) => setForm({ ...form, name: event.target.value }) })),
          h(Field, { label: 'URL', hint: '支持 RSS/Atom 或单篇网页 URL。' }, h('input', { value: form.url, onChange: (event) => setForm({ ...form, url: event.target.value }), placeholder: 'https://example.com/feed' })),
          h('div', { className: 'ib-form-row' },
            h(Field, { label: '类型' }, h('select', { value: form.type, onChange: (event) => setForm({ ...form, type: event.target.value }) }, h('option', { value: 'rss' }, 'RSS / Atom'), h('option', { value: 'web' }, '网页'))),
          ),
          h('div', { className: 'ib-form-row' },
            h(Toggle, { checked: form.enabled, onChange: (value) => setForm({ ...form, enabled: value }), label: '启用' }),
            h(Toggle, { checked: form.daily, onChange: (value) => setForm({ ...form, daily: value }), label: '加入每日' }),
          ),
          h('div', { className: 'ib-field' }, h('span', null, '所属领域'), h('div', { className: 'ib-check-list' }, domainOptions.map((domain) =>
            h('label', { key: domain.id, className: 'ib-check' },
              h('input', { type: 'checkbox', checked: form.domainIds.includes(domain.id), onChange: (event) => setForm({ ...form, domainIds: event.target.checked ? [...form.domainIds, domain.id] : form.domainIds.filter((id) => id !== domain.id) }) }),
              h('span', null, domain.name),
            ),
          ))),
        ),
      )
    }

    function ArticlesView({ onOpenReport }) {
      const domains = useJson('/domains')
      const [qDraft, setQDraft] = useState('')
      const [q, setQ] = useState('')
      const [domainId, setDomainId] = useState('')
      const [archived, setArchived] = useState('')
      const [offset, setOffset] = useState(0)
      const [selected, setSelected] = useState([])
      const [article, setArticle] = useState(null)
      const [error, setError] = useState('')
      const [runState, setRunState] = useState({ loading: false, message: '', error: '' })
      const path = `/articles?limit=30&offset=${offset}${q ? `&q=${encodeURIComponent(q)}` : ''}${domainId ? `&domainId=${encodeURIComponent(domainId)}` : ''}${archived ? `&archived=${archived}` : ''}`
      const list = useJson(path)
      const data = list.data
      const toggleSelect = (id) => setSelected((previous) => previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id])
      const archiveSelected = async (nextArchived) => {
        if (selected.length === 0) return
        setError('')
        try {
          await apiRequest('POST', '/articles/archive', { ids: selected, archived: nextArchived })
          setSelected([])
          list.reload()
        } catch (archiveError) {
          setError(errorText(archiveError))
        }
      }

      const analyzeSelected = async () => {
        if (selected.length === 0) return
        setRunState({ loading: true, message: '生成中…', error: '' })
        try {
          const run = await apiRequest('POST', '/run', {
            kind: 'articles',
            articleIds: selected,
            domainId: domainId || undefined,
          })
          setRunState({ loading: false, message: `已生成：${run.articleCount} 篇 → ${run.reportId ? '报告已入库' : '暂无报告'}`, error: '' })
          setSelected([])
          if (run.reportId && onOpenReport) onOpenReport(run.reportId)
        } catch (runError) {
          setRunState({ loading: false, message: '', error: errorText(runError) })
        }
      }

      if (list.loading || list.error || !data) {
        return h(DataState, { state: list, empty: '还没有文章，先在“今日情报”生成一期。' })
      }

      return h(
        React.Fragment,
        null,
        h(
          'section',
          { className: 'ib-data-page' },
          h('div', { className: 'ib-data-head' }, h('h2', null, '文章库')),
          h('form', { className: 'ib-filterbar', onSubmit: (event) => { event.preventDefault(); setOffset(0); setQ(qDraft) } },
            h('input', { className: 'ib-input', placeholder: '搜索标题 / 正文', value: qDraft, onChange: (event) => setQDraft(event.target.value) }),
            h('select', { className: 'ib-input', value: domainId, onChange: (event) => { setOffset(0); setDomainId(event.target.value) } },
              h('option', { value: '' }, '全部领域'),
              (domains.data || []).map((domain) => h('option', { key: domain.id, value: domain.id }, domain.name)),
            ),
            h('select', { className: 'ib-input', value: archived, onChange: (event) => { setOffset(0); setArchived(event.target.value) } },
              h('option', { value: '' }, '全部状态'),
              h('option', { value: 'false' }, '未归档'),
              h('option', { value: 'true' }, '已归档'),
            ),
            h('button', { type: 'submit', className: 'ib-button' }, '搜索'),
          ),
          error && h('p', { className: 'ib-feedback is-error' }, error),
          (runState.message || runState.error) && h('p', { className: `ib-feedback${runState.error ? ' is-error' : ''}` }, runState.message || runState.error),
          selected.length > 0 && h('div', { className: 'ib-bulkbar' },
            h('span', null, `已选 ${selected.length} 篇`),
            h('button', { type: 'button', className: 'ib-button is-primary', onClick: analyzeSelected, disabled: runState.loading }, runState.loading ? '生成中…' : '用选中文章生成报告'),
            h('button', { type: 'button', className: 'ib-button', onClick: () => archiveSelected(true) }, '归档'),
            h('button', { type: 'button', className: 'ib-button', onClick: () => archiveSelected(false) }, '取消归档'),
            h('button', { type: 'button', className: 'ib-button', onClick: () => setSelected([]) }, '清除'),
          ),
          h('div', { className: 'ib-table' }, data.items.map((item) =>
            h('div', { key: item.id, className: 'ib-table-row is-article' },
              h('label', { className: 'ib-check ib-check-inline' },
                h('input', { type: 'checkbox', checked: selected.includes(item.id), onChange: () => toggleSelect(item.id) }),
              ),
              h('div', { className: 'ib-table-main' },
                h('button', { type: 'button', className: 'ib-link-button', onClick: () => setArticle(item) }, item.title),
                h('span', null, `${item.sourceName || '未知来源'} · ${new Date(item.publishedAt).toLocaleString('zh-CN')}`),
              ),
              h('div', { className: 'ib-table-side' },
                h('span', { className: 'ib-chip' }, `${item.wordCount || 0} 字`),
                item.archivedAt && h('span', { className: 'ib-chip is-pine' }, '已归档'),
                h('a', { className: 'ib-icon-button', href: item.url, target: '_blank', rel: 'noopener noreferrer', title: '打开原文' }, '原'),
              ),
            ),
          )),
          h('div', { className: 'ib-pager' },
            h('button', { type: 'button', className: 'ib-button', disabled: offset === 0, onClick: () => setOffset(Math.max(0, offset - 30)) }, '上一页'),
            h('span', null, `${offset + 1}–${Math.min(offset + 30, data.total)} / ${data.total}`),
            h('button', { type: 'button', className: 'ib-button', disabled: offset + 30 >= data.total, onClick: () => setOffset(offset + 30) }, '下一页'),
          ),
        ),
        article && h(Modal, {
          title: article.title,
          onClose: () => setArticle(null),
          footer: h(React.Fragment, null,
            h('a', { className: 'ib-button', href: article.url, target: '_blank', rel: 'noopener noreferrer' }, '打开原文'),
            h('button', { type: 'button', className: 'ib-button', onClick: () => setArticle(null) }, '关闭'),
          ),
        },
          h('p', { className: 'ib-article-meta' }, `${article.sourceName || '未知来源'} · ${new Date(article.publishedAt).toLocaleString('zh-CN')} · ${article.wordCount || 0} 字`),
          h('div', { className: 'ib-article-body' }, article.content || article.summary || '没有正文。'),
        ),
      )
    }

    function PromptView() {
      const data = useJson('/prompts')
      const [selected, setSelected] = useState('global')
      const [draft, setDraft] = useState('')
      const [saving, setSaving] = useState(false)
      const [feedback, setFeedback] = useState({ text: '', error: false })

      const globalTarget = { id: 'global', name: '全局要求', hint: '追加到每日、领域与文章报告', prompt: data.data ? data.data.global : '', defaultPrompt: data.data ? data.data.globalDefault : '' }
      const trendTarget = { id: 'trend', name: '趋势洞察', hint: '追加到趋势报告', prompt: data.data ? data.data.trend : '', defaultPrompt: data.data ? data.data.trendDefault : '' }
      const domainTargets = data.data ? data.data.domains.map((domain) => ({
        id: domain.id,
        name: domain.name,
        hint: `${domain.sourceCount || 0} 个源 · 留空使用内置模板`,
        prompt: domain.prompt || '',
        defaultPrompt: domain.defaultPrompt || '',
      })) : []
      const targets = [globalTarget, trendTarget, ...domainTargets]
      const current = targets.find((item) => item.id === selected) || globalTarget

      useEffect(() => {
        if (!data.data) return
        setDraft(current.prompt || '')
      }, [data.data, selected])

      const choose = (id) => {
        setSelected(id)
        setFeedback({ text: '', error: false })
      }

      const save = async () => {
        setSaving(true)
        setFeedback({ text: '', error: false })
        try {
          if (selected === 'global') await apiRequest('PUT', '/prompts/global', { prompt: draft })
          else if (selected === 'trend') await apiRequest('PUT', '/prompts/trend', { prompt: draft })
          else await apiRequest('PUT', `/prompts/domains/${encodeURIComponent(selected)}`, { prompt: draft })
          setFeedback({ text: '已保存', error: false })
          data.reload()
        } catch (error) {
          setFeedback({ text: errorText(error), error: true })
        } finally {
          setSaving(false)
        }
      }

      if (data.loading || data.error || !data.data) {
        return h('section', { className: 'ib-data-page' }, h(DataState, { state: data, empty: '无法读取 Prompt' }))
      }

      return h(
        'section',
        { className: 'ib-data-page' },
        h(
          'div',
          { className: 'ib-prompt-layout' },
          h(
            'aside',
            { className: 'ib-prompt-list', 'aria-label': 'Prompt 目录' },
            targets.map((item) =>
              h(
                'button',
                {
                  key: item.id,
                  type: 'button',
                  className: `ib-prompt-item${selected === item.id ? ' is-active' : ''}`,
                  onClick: () => choose(item.id),
                },
                h('b', null, item.name),
                h('span', null, item.hint),
              ),
            ),
          ),
          h(
            'div',
            { className: 'ib-prompt-editor' },
            h('h2', null, current.name),
            h('p', null, current.hint),
            h('div', { className: 'ib-prompt-default' },
              h('div', { className: 'ib-prompt-default-head' },
                h('b', null, '内置 Prompt'),
                h('span', null, `${current.defaultPrompt.length} 字`),
              ),
              h('pre', null, current.defaultPrompt),
            ),
            h('label', { className: 'ib-prompt-custom' },
              h('b', null, '自定义补充'),
              h('span', null, '追加到内置 Prompt 之后；留空则只使用内置内容。'),
              h('textarea', {
                className: 'ib-input',
                rows: 8,
                value: draft,
                onChange: (event) => setDraft(event.target.value),
                placeholder: '写下这个范围的分析重点、结构要求或需要避开的写法。',
              }),
            ),
            h(
              'div',
              { className: 'ib-prompt-actions' },
              h('button', { type: 'button', className: 'ib-button is-primary', onClick: save, disabled: saving }, saving ? '保存中…' : '保存 Prompt'),
              feedback.text && h('span', { className: `ib-feedback${feedback.error ? ' is-error' : ''}` }, feedback.text),
            ),
          ),
        ),
      )
    }

    function SettingsView({ status }) {
      const settings = useJson('/settings')
      const models = useJson('/models')
      const domains = useJson('/domains')
      const [form, setForm] = useState(null)
      const [saving, setSaving] = useState(false)
      const [feedback, setFeedback] = useState({ text: '', error: false })
      useEffect(() => {
        if (settings.data && !form) setForm({ ...settings.data })
      }, [settings.data, form])

      if (settings.loading || settings.error || !settings.data || !form) {
        return h(DataState, { state: settings, empty: '无法读取设置' })
      }

      const modelRows = Array.isArray(models.data) ? models.data : []
      const providers = [...new Map(modelRows.filter((row) => row.id).map((row) => [row.provider, row.providerName || row.provider])).entries()]
      const currentModels = modelRows.filter((row) => row.id && (!form.llmProvider || row.provider === form.llmProvider))
      const set = (key, value) => setForm((previous) => ({ ...previous, [key]: value }))
      const save = async () => {
        setSaving(true)
        setFeedback({ text: '', error: false })
        try {
          await apiRequest('PUT', '/settings', form)
          setFeedback({ text: '设置已保存。', error: false })
          settings.reload()
        } catch (error) {
          setFeedback({ text: errorText(error), error: true })
        } finally {
          setSaving(false)
        }
      }

      return h(
        'section',
        { className: 'ib-data-page' },
        h('div', { className: 'ib-data-head-row' },
          h('div', { className: 'ib-data-head' }, h('h2', null, '设置')),
          h('div', { className: 'ib-toolbar' },
            h('button', { type: 'button', className: 'ib-button is-primary', onClick: save, disabled: saving }, saving ? '保存中…' : '保存设置'),
          ),
        ),
        feedback.text && h('p', { className: `ib-feedback${feedback.error ? ' is-error' : ''}` }, feedback.text),
        (status.data?.settings?.lastAutoError) && h('p', { className: 'ib-feedback is-error' }, `上次自动出刊失败：${status.data.settings.lastAutoError}`),
        h('div', { className: 'ib-settings-grid' },
          h('div', { className: 'ib-settings-block' },
            h('h3', null, '出刊'),
            h(Toggle, { checked: Boolean(form.dailyEnabled), onChange: (value) => set('dailyEnabled', value), label: '每日自动出刊' }),
            h('div', { className: 'ib-form-row' },
              h(Field, { label: '出刊时间' }, h('input', { type: 'time', value: form.dailyTime, onChange: (event) => set('dailyTime', event.target.value) })),
              h(Field, { label: '时区' }, h('input', { value: form.timezone, onChange: (event) => set('timezone', event.target.value) })),
            ),
            h(Toggle, { checked: Boolean(form.catchUp), onChange: (value) => set('catchUp', value), label: '启动时补跑当天' }),
            h(Field, { label: '每日综合领域' }, h('select', { value: form.dailyDomainId || 'daily', onChange: (event) => set('dailyDomainId', event.target.value) },
              (domains.data || []).map((domain) => h('option', { key: domain.id, value: domain.id }, domain.name)),
            )),
          ),
          h('div', { className: 'ib-settings-block' },
            h('h3', null, '模型'),
            h(Field, { label: '提供方', hint: '来自 DSH 设置' },
              h('select', { value: form.llmProvider || '', onChange: (event) => set('llmProvider', event.target.value) },
                h('option', { value: '' }, '自动（优先 DeepSeek）'),
                providers.map(([id, name]) => h('option', { key: id, value: id }, name)),
              ),
            ),
            h(Field, { label: '模型' },
              h('select', { value: form.llmModel || '', onChange: (event) => set('llmModel', event.target.value) },
                h('option', { value: '' }, '自动选择'),
                currentModels.map((row) => h('option', { key: `${row.provider}/${row.id}`, value: row.id }, `${row.name || row.id}`)),
              ),
            ),
            h('div', { className: 'ib-form-row' },
              h(Field, { label: '温度' }, h('input', { type: 'number', step: '0.1', min: '0', max: '1.5', value: form.temperature, onChange: (event) => set('temperature', Number(event.target.value)) })),
              h(Field, { label: '最大输出 token' }, h('input', { type: 'number', min: '512', max: '65536', value: form.maxTokens, onChange: (event) => set('maxTokens', Number(event.target.value)) })),
            ),
            models.error && h('p', { className: 'ib-feedback is-error' }, models.error),
          ),
          h('div', { className: 'ib-settings-block' },
            h('h3', null, '抓取'),
            h('div', { className: 'ib-form-row' },
              h(Field, { label: '时间窗（小时）' }, h('input', { type: 'number', min: '1', max: '168', value: form.hours, onChange: (event) => set('hours', Number(event.target.value)) })),
              h(Field, { label: '全局上限' }, h('input', { type: 'number', min: '1', max: '500', value: form.maxArticles, onChange: (event) => set('maxArticles', Number(event.target.value)) })),
            ),
            h('div', { className: 'ib-form-row' },
              h(Field, { label: '并发' }, h('input', { type: 'number', min: '1', max: '8', value: form.concurrency, onChange: (event) => set('concurrency', Number(event.target.value)) })),
              h(Field, { label: '单源上限' }, h('input', { type: 'number', min: '1', max: '20', value: form.perSource, onChange: (event) => set('perSource', Number(event.target.value)) })),
            ),
          ),
          h('div', { className: 'ib-settings-block' },
            h('h3', null, '数据'),
            h('div', { className: 'ib-form-row' },
              h(Field, { label: '文章保留（天）' }, h('input', { type: 'number', min: '1', max: '3650', value: form.articleRetentionDays, onChange: (event) => set('articleRetentionDays', Number(event.target.value)) })),
              h(Field, { label: '报告保留（天）' }, h('input', { type: 'number', min: '1', max: '3650', value: form.reportRetentionDays, onChange: (event) => set('reportRetentionDays', Number(event.target.value)) })),
            ),
          ),
        ),
      )
    }

    function renderInline(text) {
      const parts = []
      const pattern = /\[([0-9]+)\]/g
      let last = 0
      let match
      while ((match = pattern.exec(String(text)))) {
        if (match.index > last) parts.push(String(text).slice(last, match.index))
        parts.push(h('sup', { key: `cite-${match.index}`, className: 'ib-cite' }, match[1]))
        last = match.index + match[0].length
      }
      if (last < String(text).length) parts.push(String(text).slice(last))
      return parts
    }

    function inlineText(text) {
      const nodes = []
      const source = String(text)
      const pattern = /\*\*([^*]+)\*\*|`([^`]+)`/g
      let last = 0
      let match
      while ((match = pattern.exec(source))) {
        if (match.index > last) nodes.push(source.slice(last, match.index))
        if (match[1]) nodes.push(h('strong', { key: `b-${match.index}` }, renderInline(match[1])))
        else if (match[2]) nodes.push(h('code', { key: `c-${match.index}` }, match[2]))
        last = match.index + match[0].length
      }
      if (last < source.length) nodes.push(source.slice(last))
      return nodes.length > 0 ? nodes : renderInline(source)
    }

    function MarkdownView({ markdown, format }) {
      const lines = String(markdown || '').split('\n')
      const blocks = []
      let index = 0
      while (index < lines.length) {
        const line = lines[index]
        if (!line.trim()) { index += 1; continue }

        const fence = line.match(/^```(\w*)/)
        if (fence) {
          const code = []
          index += 1
          while (index < lines.length && !/^```/.test(lines[index])) {
            code.push(lines[index])
            index += 1
          }
          index += 1
          blocks.push(h('pre', { key: `pre-${index}` }, h('code', null, code.join('\n'))))
          continue
        }

        const heading = line.match(/^(#{1,4})\s+(.*)$/)
        if (heading) {
          const level = Math.min(4, heading[1].length)
          blocks.push(h(`h${level}`, { key: `h-${index}` }, inlineText(heading[2])))
          index += 1
          continue
        }

        if (/^\s*[-*+]\s+/.test(line)) {
          const items = []
          while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index])) {
            items.push(h('li', { key: `li-${index}` }, inlineText(lines[index].replace(/^\s*[-*+]\s+/, ''))))
            index += 1
          }
          blocks.push(h('ul', { key: `ul-${index}` }, items))
          continue
        }

        if (/^\s*\d+[.)]\s+/.test(line)) {
          const items = []
          while (index < lines.length && /^\s*\d+[.)]\s+/.test(lines[index])) {
            items.push(h('li', { key: `oli-${index}` }, inlineText(lines[index].replace(/^\s*\d+[.)]\s+/, ''))))
            index += 1
          }
          blocks.push(h('ol', { key: `ol-${index}` }, items))
          continue
        }

        if (/^\s*>/.test(line)) {
          const quote = []
          while (index < lines.length && /^\s*>/.test(lines[index])) {
            quote.push(lines[index].replace(/^\s*>\s?/, ''))
            index += 1
          }
          blocks.push(h('blockquote', { key: `q-${index}` }, quote.map((row, i) => h('p', { key: i }, inlineText(row)))))
          continue
        }

        if (/^\s*\|/.test(line)) {
          const rows = []
          while (index < lines.length && /^\s*\|/.test(lines[index])) {
            rows.push(lines[index])
            index += 1
          }
          const cells = rows
            .filter((row) => !/^\s*\|?\s*:?-{2,}/.test(row))
            .map((row) => row.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim()))
          if (cells.length > 0) {
            blocks.push(
              h('div', { key: `table-${index}`, className: 'ib-table-wrap' },
                h('table', null,
                  h('tbody', null, cells.map((row, rowIndex) =>
                    h('tr', { key: rowIndex }, row.map((cell, cellIndex) =>
                      h(rowIndex === 0 ? 'th' : 'td', { key: cellIndex }, inlineText(cell)),
                    )),
                  )),
                ),
              ),
            )
          }
          continue
        }

        const paragraph = []
        while (index < lines.length && lines[index].trim() && !/^(#{1,4})\s|^\s*[-*+]\s|^\s*\d+[.)]\s|^\s*>|^\s*\||^```/.test(lines[index])) {
          paragraph.push(lines[index])
          index += 1
        }
        blocks.push(h('p', { key: `p-${index}` }, inlineText(paragraph.join(' '))))
      }
      return h('div', { className: 'ib-prose' }, blocks)
    }

    function ReportCard({ report, onOpen }) {
      const meta = `${report.kind === 'daily' ? '每日综合' : report.kind === 'trend' ? '趋势' : report.domainName || '领域'} · ${new Date(report.createdAt).toLocaleDateString('zh-CN')}`
      return h(
        'button',
        { type: 'button', className: 'ib-report-card', onClick: () => onOpen(report.id) },
        h('div', { className: 'ib-report-card-meta' }, meta),
        h('h3', null, report.title),
        h('p', { className: 'ib-report-card-preview' }, report.executiveBrief || ''),
        h('div', { className: 'ib-report-card-foot' }, h('span', null, `${report.articleCount || 0} 篇`)),
      )
    }

    function ReportsView({ onOpenReport }) {
      const [domainId, setDomainId] = useState('')
      const [date, setDate] = useState('')
      const domains = useJson('/domains')
      const query = `/reports?limit=30${domainId ? `&domainId=${encodeURIComponent(domainId)}` : ''}${date ? `&date=${encodeURIComponent(date)}` : ''}`
      const state = useJson(query)
      const filtered = Boolean(domainId || date)

      return h(
        'section',
        { className: 'ib-data-page' },
        h(
          'div',
          { className: 'ib-data-head-row' },
          h('div', { className: 'ib-data-head' }, h('h2', null, '往期')),
          h(
            'div',
            { className: 'ib-toolbar' },
            h('select', {
              className: 'ib-input',
              value: domainId,
              'aria-label': '按领域过滤',
              onChange: (event) => setDomainId(event.target.value),
            },
              h('option', { value: '' }, '全部领域'),
              (domains.data || []).map((domain) => h('option', { key: domain.id, value: domain.id }, domain.name)),
            ),
            h('input', {
              className: 'ib-input',
              type: 'date',
              value: date,
              'aria-label': '按日期过滤',
              onChange: (event) => setDate(event.target.value),
            }),
            filtered && h('button', { type: 'button', className: 'ib-button', onClick: () => { setDomainId(''); setDate('') } }, '清除筛选'),
          ),
        ),
        state.loading || state.error || !state.data
          ? h(DataState, { state, empty: '还没有报告，先在“今日情报”生成一期。' })
          : state.data.items.length === 0
            ? h('p', { className: 'ib-data-state' }, filtered ? '没有符合条件的报告。' : '还没有报告，先在“今日情报”生成一期。')
            : h(
                'div',
                { className: `ib-report-cards${state.data.items.length === 1 ? ' is-single' : ''}` },
                state.data.items.map((report) => h(ReportCard, { key: report.id, report, onOpen: onOpenReport })),
              ),
      )
    }

    function ReportView({ id, onBack }) {
      const state = useJson(`/reports/${id}`)
      const report = state.data
      if (state.loading || state.error || !report) {
        return h('section', { className: 'ib-data-page' }, h(DataState, { state, empty: '报告不存在' }), h('button', { type: 'button', className: 'ib-button', onClick: onBack }, '返回列表'))
      }
      const reportBody = stripReportTitle(report.markdown, report.title)
      return h(
        'section',
        { className: 'ib-report' },
        h(
          'div',
          { className: 'ib-report-toolbar' },
          h('button', { type: 'button', className: 'ib-back', onClick: onBack }, '← 返回'),
          h('span', null, `${report.kind === 'daily' ? '每日综合' : report.kind === 'trend' ? '趋势洞察' : report.domainName || '领域'} · ${new Date(report.createdAt).toLocaleString('zh-CN')}`),
          h('span', { className: 'ib-toolbar-spacer' }),
          h('a', { className: 'ib-button', href: `${API}/export/reports/${report.id}.md` }, '导出 Markdown'),
          h('button', { type: 'button', className: 'ib-button', onClick: () => window.print() }, '打印'),
        ),
        h('h1', { className: 'ib-report-title' }, report.title),
        h('p', { className: 'ib-report-brief' }, report.executiveBrief),
        h(MarkdownView, { markdown: reportBody, format: report.format }),
        report.articles.length > 0 &&
          h(
            'div',
            { className: 'ib-report-sources' },
            h('h4', null, '引用文章'),
            h('ol', null, report.articles.map((article) =>
              h('li', { key: article.id }, h('a', { href: article.url, target: '_blank', rel: 'noopener noreferrer' }, article.title), h('span', null, article.sourceName || '')),
            )),
          ),
      )
    }

    function TrendsView({ onOpenReport }) {
      const sources = useJson('/reports?limit=50')
      const trends = useJson('/reports?kind=trend&limit=20')
      const domains = useJson('/domains')
      const [selected, setSelected] = useState([])
      const [domainId, setDomainId] = useState('')
      const [runState, setRunState] = useState({ loading: false, message: '', error: '' })

      const toggle = (id) => setSelected((previous) => previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id])
      const generate = async () => {
        if (selected.length < 2) return
        setRunState({ loading: true, message: '生成中…', error: '' })
        try {
          const run = await apiRequest('POST', '/trends', { reportIds: selected, domainId: domainId || undefined })
          setRunState({ loading: false, message: `已生成趋势报告（${run.articleCount} 份来源）`, error: '' })
          setSelected([])
          trends.reload()
          sources.reload()
          if (run.reportId && onOpenReport) onOpenReport(run.reportId)
        } catch (runError) {
          setRunState({ loading: false, message: '', error: errorText(runError) })
        }
      }

      if (sources.loading || sources.error || !sources.data) {
        return h(DataState, { state: sources, empty: '还没有可供分析的报告。' })
      }
      const reportRows = sources.data.items.filter((report) => report.kind !== 'trend')
      return h(
        React.Fragment,
        null,
        h(
          'section',
          { className: 'ib-data-page' },
          h('div', { className: 'ib-data-head-row' },
            h('div', { className: 'ib-data-head' }, h('h2', null, '趋势洞察')),
            h('div', { className: 'ib-toolbar' },
              h('select', { className: 'ib-input', value: domainId, onChange: (event) => setDomainId(event.target.value) },
                h('option', { value: '' }, '不限领域'),
                (domains.data || []).map((domain) => h('option', { key: domain.id, value: domain.id }, domain.name)),
              ),
              h('button', { type: 'button', className: 'ib-button is-primary', onClick: generate, disabled: selected.length < 2 || runState.loading }, runState.loading ? '生成中…' : `生成趋势报告（${selected.length}）`),
            ),
          ),
          (runState.message || runState.error) && h('p', { className: `ib-feedback${runState.error ? ' is-error' : ''}` }, runState.message || runState.error),
          h('div', { className: 'ib-section-head' }, h('h3', null, '来源报告')),
          h('div', { className: 'ib-table' }, reportRows.map((report) =>
            h('div', { key: report.id, className: 'ib-table-row is-select' },
              h('label', { className: 'ib-check ib-check-inline' }, h('input', { type: 'checkbox', checked: selected.includes(report.id), onChange: () => toggle(report.id) })),
              h('div', { className: 'ib-table-main' },
                h('b', null, report.title),
                h('span', null, `${report.domainName || '每日综合'} · ${new Date(report.createdAt).toLocaleDateString('zh-CN')} · ${report.articleCount} 篇`),
              ),
            ),
          )),
          h('div', { className: 'ib-section-head', style: { marginTop: '24px' } }, h('h3', null, '趋势报告')),
          trends.data && trends.data.items.length > 0
            ? h('div', { className: 'ib-report-list' }, trends.data.items.map((report) =>
                h('button', { key: report.id, type: 'button', className: 'ib-report-row', onClick: () => onOpenReport(report.id) },
                  h('div', { className: 'ib-report-row-meta' }, `趋势 · ${new Date(report.createdAt).toLocaleDateString('zh-CN')}`),
                  h('b', null, report.title),
                  h('span', null, report.executiveBrief || '（无摘要）'),
                ),
              ))
            : h('p', { className: 'ib-data-state' }, '还没有趋势报告。'),
        ),
      )
    }

    function Soon({ title }) {
      return h(
        'section',
        { className: 'ib-soon' },
        h('p', { className: 'ib-kicker' }, 'NEXT PHASE'),
        h('h2', null, title),
        h('p', null, '这个栏目会在后续阶段接入。当前 P0 只验证插件安装、侧栏入口、主面板与 Host API。'),
      )
    }

    const TITLES = {
      domains: '领域',
      archive: '往期',
      articles: '文章库',
      trends: '趋势洞察',
      prompts: 'Prompt',
      sources: '信息源',
      settings: '设置',
    }

    class ErrorBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }
      static getDerivedStateFromError(error) {
        return { error }
      }
      componentDidCatch(error, info) {
        console.error('[dsh-infobridge] view crashed', error, info)
      }
      render() {
        if (this.state.error) {
          return h('div', { className: 'ib-app' },
            h('style', null, CSS),
            h('div', { className: 'ib-crash' },
              h('h2', null, '页面出错了'),
              h('p', null, this.state.error.message || String(this.state.error)),
              h('button', { type: 'button', className: 'ib-button', onClick: () => this.setState({ error: null }) }, '重试'),
            ),
          )
        }
        return this.props.children
      }
    }

    function Root() {
      return h(ErrorBoundary, null, h(Page))
    }

    function Page() {
      const status = useHostStatus()
      const now = new Date()
      const dateLabel = `${now.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).replace(/\//g, '.')} · ${now.toLocaleDateString('zh-CN', { weekday: 'long' })}`
      const [view, setView] = useState('today')
      const [run, setRun] = useState({ loading: false, result: null, error: '' })
      const [activeReport, setActiveReport] = useState(null)
      const runDaily = () => {
        setRun({ loading: true, result: null, error: '' })
        fetch(`${API}/run`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ kind: 'daily', hours: 24 }),
        })
          .then(async (response) => {
            const payload = await response.json().catch(() => null)
            if (!response.ok || !payload || payload.ok !== true) {
              throw new Error((payload && payload.error && payload.error.message) || `HTTP ${response.status}`)
            }
            return payload.data
          })
          .then((result) => {
            setRun({ loading: false, result, error: '' })
            status.reload()
          })
          .catch((error) => {
            setRun({ loading: false, result: null, error: error.message || '抓取失败' })
          })
      }
      const back = () => {
        try {
          if (layout && typeof layout.selectPanel === 'function') layout.selectPanel(null)
        } catch (error) {
          console.error('[dsh-infobridge] cannot select the conversation panel', error)
        }
      }
      return h(
        'div',
        { className: 'ib-app' },
        h('style', null, CSS),
        h(
          'div',
          { className: 'ib-shell' },
          h(
            'aside',
            { className: 'ib-rail', 'aria-label': '情报志栏目' },
            h(
              'div',
              { className: 'ib-brand' },
              h('div', { className: 'ib-mark', 'aria-hidden': 'true' }, '情'),
              h('div', { className: 'ib-brand-text' }, h('b', null, '情报志')),
            ),
            h(
              'nav',
              { className: 'ib-nav' },
              NAV.map(([id, label]) =>
                h(
                  'button',
                  {
                    key: id,
                    type: 'button',
                    className: `ib-nav-item${view === id ? ' is-active' : ''}`,
                    'aria-current': view === id ? 'page' : undefined,
                    onClick: () => { setActiveReport(null); setView(id) },
                  },
                  label,
                ),
              ),
            ),
            h('p', { className: 'ib-version' }, 'v1.0.0'),
          ),
          h(
            'main',
            { className: 'ib-main' },
            h(
              'div',
              { className: 'ib-topbar' },
              h('div', { className: 'ib-issue' }, h('span', null, dateLabel)),
              h('button', { type: 'button', className: 'ib-back', onClick: back }, '返回对话 ', h('span', { 'aria-hidden': true }, '→')),
            ),
            h(
              'header',
              { className: `ib-masthead${view !== 'today' || activeReport ? ' is-compact' : ''}` },
              h('h1', null, '情报志'),
            ),
            activeReport
              ? h(ReportView, { id: activeReport, onBack: () => setActiveReport(null) })
              : view === 'today'
                ? h(Today, { status, run, onRun: runDaily, onOpenReport: setActiveReport })
                : view === 'domains'
                  ? h(DomainsView, { onOpenReport: setActiveReport })
                  : view === 'sources'
                    ? h(SourcesView)
                    : view === 'articles'
                      ? h(ArticlesView, { onOpenReport: setActiveReport })
                      : view === 'archive'
                        ? h(ReportsView, { onOpenReport: setActiveReport })
                        : view === 'trends'
                          ? h(TrendsView, { onOpenReport: setActiveReport })
                          : view === 'prompts'
                            ? h(PromptView)
                            : view === 'settings'
                            ? h(SettingsView, { status })
                            : h(Soon, { title: TITLES[view] || '情报志' }),
          ),
        ),
      )
    }

    const CSS = `
.ib-app{
  --ib-paper:#f7f3ea;--ib-paper-2:#efe7d8;--ib-surface:#fffdf8;--ib-ink:#1e241f;--ib-text:#37453c;
  --ib-muted:#4f5b51;--ib-faint:#5f6a60;--ib-line:#d8d2c4;--ib-line-soft:#e6dfd2;
  --ib-pine:#2b5d45;--ib-pine-deep:#1d4532;--ib-pine-tint:rgba(43,93,69,.08);--ib-control-bg:#fffdf8;--ib-control-border:#d8d2c4;--ib-card-bg:#fffdf8;
  --ib-ochre:#8d5912;--ib-seal:#b23a2e;--ib-seal-tint:rgba(178,58,46,.10);
  --ib-serif:"Songti SC","STSong","Noto Serif SC","Source Han Serif SC",Georgia,serif;
  --ib-sans:"PingFang SC","Hiragino Sans GB","HarmonyOS Sans SC","Microsoft YaHei",system-ui,sans-serif;
  --ib-mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace;
  min-height:100%;overflow:auto;color:var(--ib-text);background:
    radial-gradient(1100px 520px at 80% -8%,rgba(43,93,69,.07),transparent 62%),
    radial-gradient(900px 500px at 4% 102%,rgba(141,89,18,.07),transparent 58%),
    var(--ib-paper);
  font-family:var(--ib-sans);font-size:15px;line-height:1.75;-webkit-font-smoothing:antialiased}
.ib-app *{box-sizing:border-box}
.ib-crash{max-width:560px;margin:0 auto;padding:60px 24px;display:flex;flex-direction:column;align-items:flex-start;gap:10px}
.ib-crash h2{margin:0;font-family:var(--ib-serif);font-size:26px;color:var(--ib-ink)}
.ib-crash p{margin:0;font-size:13px;line-height:1.7;color:var(--ib-seal);word-break:break-word}
.ib-app button{font:inherit;color:inherit}
.ib-shell{display:grid;grid-template-columns:208px minmax(0,1fr);min-height:100%;max-width:1560px;margin:0 auto}
.ib-rail{position:sticky;top:0;align-self:start;height:100vh;display:flex;flex-direction:column;padding:24px 20px 20px;border-right:1px solid var(--ib-line);background:rgba(239,231,216,.62)}
.ib-brand{display:flex;align-items:center;gap:10px;padding-bottom:16px;border-bottom:1px solid var(--ib-line)}
.ib-mark{width:34px;height:34px;flex:none;display:grid;place-items:center;background:var(--ib-pine);color:#fffdf8;font-family:var(--ib-serif);font-size:15px;font-weight:700}
.ib-brand-text{display:flex;flex-direction:column;line-height:1.25;min-width:0}
.ib-brand-text b{font-family:var(--ib-serif);font-size:15px;color:var(--ib-ink);letter-spacing:.02em;white-space:nowrap}
.ib-brand-text span{font-family:var(--ib-mono);font-size:10px;color:var(--ib-faint);letter-spacing:.12em;white-space:nowrap}
.ib-rail-kicker{margin:18px 0 8px;font-family:var(--ib-mono);font-size:11px;letter-spacing:.14em;color:var(--ib-faint)}
.ib-nav{display:flex;flex-direction:column;border-top:1px solid var(--ib-line);margin-top:18px}
.ib-nav-item{display:flex;align-items:baseline;justify-content:space-between;gap:8px;min-height:40px;padding:9px 2px;border:0;border-bottom:1px solid var(--ib-line-soft);background:transparent;color:var(--ib-muted);font-size:13px;text-align:left;cursor:pointer;transition:color .18s ease,padding-left .18s ease}
.ib-nav-item:hover{color:var(--ib-pine);padding-left:5px}
.ib-nav-item.is-active{color:var(--ib-ink);font-weight:600;border-left:3px solid var(--ib-pine);padding-left:9px}
.ib-nav-item em{font-family:var(--ib-mono);font-style:normal;font-size:11px;color:var(--ib-faint);letter-spacing:.06em}
.ib-rail-foot{margin-top:auto;padding-top:16px;border-top:1px solid var(--ib-line)}
.ib-next{margin:0;font-family:var(--ib-mono);font-size:11px;color:var(--ib-faint);letter-spacing:.06em}
.ib-next b{display:block;margin-top:3px;color:var(--ib-ink);font-family:var(--ib-serif);font-size:15px;font-weight:600;letter-spacing:.02em}
.ib-version{margin:auto 0 0;padding-top:16px;border-top:1px solid var(--ib-line);font-family:var(--ib-mono);font-size:12px;color:var(--ib-faint)}
.ib-main{min-width:0;padding:calc(var(--dsh-frame-top-clearance,48px) + 18px) 36px 48px}
.ib-topbar{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:46px;border-bottom:1px solid var(--ib-line);font-family:var(--ib-mono);font-size:12px;letter-spacing:.08em;color:var(--ib-faint)}
.ib-issue{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.ib-issue b{color:var(--ib-ink);font-weight:500}
.ib-issue span+span{border-left:1px solid var(--ib-line);padding-left:12px}
.ib-top-actions{display:flex;align-items:center;gap:16px}
.ib-seal{display:inline-flex;align-items:center;justify-content:center;min-height:28px;padding:0 9px;border:1.5px solid var(--ib-seal);color:var(--ib-seal);font-family:var(--ib-serif);font-size:11px;font-weight:700;letter-spacing:.12em;transform:rotate(-2.5deg)}
.ib-seal.is-error{border-color:var(--ib-ochre);color:var(--ib-ochre)}
.ib-back{min-height:28px;padding:0 2px;border:0;background:transparent;color:var(--ib-muted);font-family:var(--ib-mono);font-size:12px;letter-spacing:.06em;cursor:pointer}
.ib-back:hover{color:var(--ib-pine)}
.ib-masthead{padding:30px 0 20px;border-bottom:4px solid var(--ib-ink)}
.ib-masthead.is-compact{padding:14px 0 12px;border-bottom-width:2px}
.ib-masthead.is-compact h1{font-size:30px;padding-top:0}
.ib-eyebrow{display:flex;align-items:center;gap:10px;margin:0 0 10px;font-family:var(--ib-mono);font-size:11px;letter-spacing:.16em;color:var(--ib-pine)}
.ib-eyebrow:after{content:"";width:54px;height:1px;background:var(--ib-pine);opacity:.55}
.ib-masthead h1{margin:0;font-size:clamp(38px,4.2vw,62px);line-height:1.16;letter-spacing:.02em;color:var(--ib-ink);text-wrap:balance;padding-top:4px}
.ib-latin{font-family:var(--ib-sans);font-weight:700;letter-spacing:-.045em}
.ib-cn{font-family:var(--ib-serif);letter-spacing:.02em}
.ib-sub{margin:10px 0 0;max-width:34em;font-size:13px;letter-spacing:.04em;color:var(--ib-muted)}
.ib-mast-side{display:flex;flex-direction:column;align-items:flex-end;gap:8px;padding-bottom:4px;font-family:var(--ib-mono);font-size:11px;letter-spacing:.1em;color:var(--ib-faint);text-align:right}
.ib-mast-side b{font-family:var(--ib-serif);font-size:15px;font-weight:600;letter-spacing:.05em;color:var(--ib-ink)}
.ib-vertical{writing-mode:vertical-rl;letter-spacing:.3em;color:var(--ib-ochre);font-family:var(--ib-serif);font-size:11px}
.ib-hero{padding:34px 0 30px;border-bottom:1px solid var(--ib-line)}
.ib-kicker{margin:0 0 9px;font-family:var(--ib-mono);font-size:11px;letter-spacing:.16em;color:var(--ib-ochre)}
.ib-hero h2{margin:0;max-width:20em;font-family:var(--ib-serif);font-size:clamp(26px,2.8vw,38px);font-weight:700;line-height:1.28;color:var(--ib-ink);text-wrap:balance}
.ib-deck{max-width:34em;margin:14px 0 0;font-family:var(--ib-serif);font-size:15px;line-height:1.85;color:var(--ib-text)}
.ib-meta{display:flex;flex-wrap:wrap;gap:16px;margin-top:18px;font-family:var(--ib-mono);font-size:11px;letter-spacing:.04em;color:var(--ib-faint)}
.ib-meta b{color:var(--ib-ink);font-weight:500}
.ib-status-card{padding:16px 16px 14px;border:1px solid var(--ib-line);background:rgba(255,253,248,.55)}
.ib-status-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;padding-bottom:8px;border-bottom:1px solid var(--ib-line);font-family:var(--ib-mono);font-size:10px;letter-spacing:.1em;color:var(--ib-faint)}
.ib-status-head b{color:var(--ib-pine);font-weight:500}
.ib-status-row{display:grid;grid-template-columns:10px minmax(0,1fr) auto;gap:8px;align-items:center;padding:8px 0;border-bottom:1px solid var(--ib-line-soft);font-size:12px}
.ib-status-row:last-of-type{border-bottom:0}
.ib-dot{width:7px;height:7px;border-radius:50%;background:var(--ib-line);display:inline-block}
.ib-dot.is-ok{background:var(--ib-pine);box-shadow:0 0 0 3px var(--ib-pine-tint)}
.ib-status-label{color:var(--ib-ink);font-weight:500}
.ib-status-note{font-family:var(--ib-mono);font-size:9px;color:var(--ib-faint);text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:140px}
.ib-error{margin:8px 0 0;color:var(--ib-seal);font-size:11px}
.ib-button{display:inline-flex;align-items:center;justify-content:center;min-height:40px;margin-top:10px;padding:0 16px;border:1px solid var(--ib-control-border);background:var(--ib-control-bg);color:var(--ib-ink);font-family:var(--ib-sans);font-size:14px;font-weight:600;border-radius:6px;cursor:pointer}
.ib-button:hover{border-color:var(--ib-pine);color:var(--ib-pine)}
.ib-button:disabled{opacity:.5;cursor:default}
.ib-grid{display:grid;grid-template-columns:1fr 1fr;gap:36px;padding:30px 0 0}
.ib-section-head{display:flex;align-items:baseline;justify-content:space-between;gap:16px;padding-bottom:9px;border-bottom:3px solid var(--ib-ink)}
.ib-section-head h3{margin:0;font-family:var(--ib-serif);font-size:20px;font-weight:700;color:var(--ib-ink)}
.ib-section-head span{font-family:var(--ib-mono);font-size:10px;letter-spacing:.12em;color:var(--ib-faint)}
.ib-list,.ib-steps{margin:0;padding:0;list-style:none}
.ib-list li{display:flex;flex-direction:column;gap:2px;padding:11px 0;border-bottom:1px solid var(--ib-line-soft)}
.ib-list b{font-family:var(--ib-serif);font-size:14px;color:var(--ib-ink)}
.ib-list span{font-size:12px;color:var(--ib-muted)}
.ib-steps{counter-reset:step}
.ib-steps li{position:relative;padding:11px 0 11px 34px;border-bottom:1px solid var(--ib-line-soft);counter-increment:step}
.ib-steps li:before{content:counter(step,decimal-leading-zero);position:absolute;left:0;top:12px;font-family:var(--ib-mono);font-size:11px;color:var(--ib-pine)}
.ib-steps b{display:block;font-family:var(--ib-serif);font-size:14px;color:var(--ib-ink)}
.ib-steps span{font-size:12px;color:var(--ib-muted)}
.ib-note{margin:28px 0 0;padding-top:14px;border-top:1px solid var(--ib-line);font-size:11px;line-height:1.7;color:var(--ib-faint);max-width:52em}
.ib-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:16px}
.ib-button.is-primary{background:var(--ib-pine);border-color:var(--ib-pine);color:#fffdf8}
.ib-button.is-primary:hover{background:var(--ib-pine-deep);border-color:var(--ib-pine-deep);color:#fffdf8}
.ib-button.is-primary:disabled{background:var(--ib-line);border-color:var(--ib-line);color:var(--ib-muted)}
.ib-run-result{font-family:var(--ib-mono);font-size:11px;color:var(--ib-pine)}
.ib-run-result.is-error{color:var(--ib-seal)}
.ib-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-bottom:1px solid var(--ib-line)}
.ib-stat{display:flex;align-items:baseline;gap:8px;padding:15px 0;border-right:1px solid var(--ib-line-soft)}
.ib-stat:last-child{border-right:0}
.ib-stat b{font-family:var(--ib-serif);font-size:24px;font-weight:700;line-height:1.3;color:var(--ib-ink);font-variant-numeric:tabular-nums}
.ib-stat span{font-size:12px;color:var(--ib-muted)}
.ib-home-grid{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(260px,.7fr);gap:44px;padding:30px 0 0}
.ib-home-col{min-width:0}
.ib-home-col h3{margin:0 0 10px;font-family:var(--ib-serif);font-size:18px;color:var(--ib-ink);padding-bottom:8px;border-bottom:1px solid var(--ib-line)}
.ib-home-list{border-top:1px solid var(--ib-line)}
.ib-home-row{display:flex;flex-direction:column;gap:2px;padding:10px 0;border-bottom:1px solid var(--ib-line-soft);color:inherit;text-decoration:none;text-align:left;background:transparent;border-left:0;border-right:0;border-top:0;cursor:pointer;width:100%}
.ib-home-row:hover b{color:var(--ib-pine)}
.ib-home-row b{font-family:var(--ib-serif);font-size:14px;font-weight:600;line-height:1.35;color:var(--ib-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ib-home-row span{font-family:var(--ib-mono);font-size:12px;color:var(--ib-faint)}
.ib-home-row.is-button{font:inherit}
.ib-table-row.is-article{grid-template-columns:auto minmax(0,1fr) auto}
.ib-table-row.is-select{grid-template-columns:auto minmax(0,1fr)}
.ib-today-layout{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:42px;align-items:start;padding:24px 0 20px}
.ib-today-report{min-width:0}
.ib-today-head{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;flex-wrap:wrap;padding-bottom:14px;margin-bottom:20px;border-bottom:2px solid var(--ib-ink)}
.ib-today-heading{min-width:0;flex:1}
.ib-today-heading h2{margin:0;font-family:var(--ib-serif);font-size:clamp(24px,2.4vw,34px);line-height:1.3;color:var(--ib-ink);overflow-wrap:anywhere}
.ib-today-heading p{margin:5px 0 0;font-family:var(--ib-mono);font-size:12px;color:var(--ib-faint);overflow-wrap:anywhere}
.ib-today-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.ib-today-actions .ib-button{margin-top:0}
.ib-today-empty{margin:40px 0;font-size:14px;color:var(--ib-muted)}
.ib-today-aside{position:sticky;top:18px;display:flex;flex-direction:column;max-height:calc(100vh - 40px);padding:14px 15px;border:1px solid var(--ib-line);border-radius:8px;background:var(--ib-control-bg);box-shadow:0 18px 40px -30px rgba(30,36,31,.5)}
.ib-today-aside h3{margin:0 0 8px;padding-bottom:9px;border-bottom:1px solid var(--ib-line);font-family:var(--ib-serif);font-size:18px;color:var(--ib-ink)}
.ib-today-articles{overflow:auto;min-height:0}
.ib-today-article{display:flex;flex-direction:column;gap:3px;padding:9px 0;border-bottom:1px solid var(--ib-line-soft);text-decoration:none;color:inherit}
.ib-today-article:hover b{color:var(--ib-seal)}
.ib-today-article b{font-family:var(--ib-serif);font-size:14px;font-weight:600;line-height:1.45;color:var(--ib-ink);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ib-today-article span{font-family:var(--ib-mono);font-size:12px;color:var(--ib-faint);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ib-data-page{padding:30px 0 10px}
.ib-data-head{padding-bottom:12px;border-bottom:3px solid var(--ib-ink);margin-bottom:18px}
.ib-data-head h2{margin:0;font-family:var(--ib-serif);font-size:24px;color:var(--ib-ink)}
.ib-data-head p{margin:4px 0 0;font-size:12px;color:var(--ib-muted)}
.ib-card-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.ib-data-card{position:relative;padding:0;border:1px solid var(--ib-line);background:var(--ib-card-bg);overflow:hidden}
.ib-data-card-body{display:block;width:100%;padding:14px 42px 14px 15px;border:0;background:transparent;text-align:left;font:inherit;color:inherit;cursor:pointer}
.ib-data-card-body:hover h3{color:var(--ib-pine)}
.ib-fav{position:absolute;top:8px;right:8px;z-index:1;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--ib-faint);font-size:19px;line-height:1;cursor:pointer}
.ib-fav:hover{background:var(--ib-pine-tint);color:var(--ib-pine)}
.ib-fav.is-on{color:var(--ib-ochre)}
.ib-data-meta{font-family:var(--ib-mono);font-size:12px;letter-spacing:.06em;color:var(--ib-ochre)}
.ib-data-card h3{margin:5px 0 6px;font-family:var(--ib-serif);font-size:18px;color:var(--ib-ink)}
.ib-data-card p{margin:0 0 10px;font-size:12px;line-height:1.65;color:var(--ib-muted)}
.ib-tags{display:flex;gap:6px;flex-wrap:wrap}
.ib-tags span{font-family:var(--ib-mono);font-size:12px;color:var(--ib-faint);border:1px solid var(--ib-line);padding:1px 6px}
.ib-table{border-top:1px solid var(--ib-line)}
.ib-table-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px;align-items:center;padding:11px 0;border-bottom:1px solid var(--ib-line-soft)}
.ib-table-main{display:flex;flex-direction:column;gap:2px;min-width:0}
.ib-table-main b{font-family:var(--ib-serif);font-size:15px;font-weight:600;color:var(--ib-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ib-table-main span{font-family:var(--ib-mono);font-size:12px;color:var(--ib-faint);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ib-table-side{display:flex;align-items:center;gap:5px;flex-wrap:wrap;justify-content:flex-end}
.ib-chip{font-family:var(--ib-mono);font-size:12px;color:var(--ib-faint);border:1px solid var(--ib-line);padding:1px 6px;white-space:nowrap}
.ib-chip.is-pine{color:var(--ib-pine);border-color:var(--ib-pine)}
.ib-chip.is-error{color:var(--ib-seal);border-color:var(--ib-seal)}
.ib-data-state{margin:20px 0;font-size:12px;color:var(--ib-muted)}
.ib-data-state.is-error{color:var(--ib-seal)}
.ib-soon{padding:40px 0;border-bottom:1px solid var(--ib-line)}
.ib-soon h2{margin:0;font-family:var(--ib-serif);font-size:30px;color:var(--ib-ink)}
.ib-soon p{max-width:34em;color:var(--ib-muted);font-size:13px}
.ib-foot{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:34px;padding-top:12px;border-top:1px solid var(--ib-line);font-family:var(--ib-mono);font-size:10px;letter-spacing:.04em;color:var(--ib-faint)}
@media (max-width:900px){.ib-card-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
.ib-report-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:32px;padding-top:20px}
.ib-report-card{display:flex;flex-direction:column;min-width:0;width:100%;min-height:0;padding:14px 0 0;border:0;border-top:2px solid var(--ib-ink);background:transparent;text-align:left;cursor:pointer;font:inherit;color:inherit;transition:border-color .16s ease}
.ib-report-card:hover{border-top-color:var(--ib-seal)}
.ib-report-card:hover h3{color:var(--ib-seal)}
.ib-report-card-meta{font-family:var(--ib-mono);font-size:12px;font-weight:700;color:var(--ib-seal);letter-spacing:.04em;line-height:1.5;margin-bottom:6px;white-space:normal}
.ib-report-card h3{margin:0 0 8px;overflow-wrap:anywhere;font-family:var(--ib-serif);font-size:18px;font-weight:700;line-height:1.38;color:var(--ib-ink);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;max-height:2.76em}
.ib-report-card-preview{margin:0;font-size:13px;line-height:1.7;color:var(--ib-muted);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;max-height:5.1em}
.ib-report-card-foot{margin-top:auto;padding-top:14px;font-family:var(--ib-mono);font-size:12px;color:var(--ib-muted)}
.ib-report-cards.is-single .ib-report-card h3{font-size:24px;line-height:1.3;max-height:none}
.ib-report-cards.is-single .ib-report-card-preview{font-size:15px;line-height:1.75;max-height:none}
.ib-report-list{border-top:1px solid var(--ib-line)}
.ib-report-row{display:flex;flex-direction:column;gap:3px;width:100%;padding:13px 0;border:0;border-bottom:1px solid var(--ib-line-soft);background:transparent;text-align:left;cursor:pointer}
.ib-report-row:hover{background:var(--ib-pine-tint)}
.ib-report-row-meta{font-family:var(--ib-mono);font-size:12px;color:var(--ib-ochre);letter-spacing:.04em}
.ib-report-row b{font-family:var(--ib-serif);font-size:15px;color:var(--ib-ink)}
.ib-report-row span{font-size:12px;color:var(--ib-muted);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ib-report-row em{font-family:var(--ib-mono);font-style:normal;font-size:12px;color:var(--ib-faint)}
.ib-data-head-row{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;flex-wrap:wrap}
.ib-data-head-row .ib-data-head{flex:1;min-width:240px;margin-bottom:0}
.ib-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.ib-input{min-height:40px;padding:0 12px;border:1px solid var(--ib-control-border);background:var(--ib-control-bg);color:var(--ib-ink);font-family:var(--ib-sans);font-size:14px;border-radius:6px}
.ib-input:focus{outline:none;border-color:var(--ib-pine);box-shadow:0 0 0 3px var(--ib-pine-tint)}
textarea.ib-input,.ib-field textarea,.ib-prompt-editor textarea{display:block;width:100%;box-sizing:border-box;min-height:120px;padding:10px 12px;resize:vertical;line-height:1.7;border-radius:6px}
.ib-feedback{margin:10px 0;font-size:12px;color:var(--ib-pine)}
.ib-feedback.is-error{color:var(--ib-seal)}
.ib-button.is-danger{color:var(--ib-seal);border-color:var(--ib-seal)}
.ib-button.is-danger:hover{background:var(--ib-seal-tint);color:var(--ib-seal)}
.ib-filterbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:12px 0}
.ib-filterbar .ib-input:first-child{flex:1;min-width:180px}
.ib-domain-detail{margin:14px 0 22px;padding:14px 16px;border:1px solid var(--ib-line);background:var(--ib-card-bg)}
.ib-domain-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.ib-domain-stats div{display:flex;flex-direction:column;gap:2px}
.ib-domain-stats b{font-family:var(--ib-serif);font-size:22px;color:var(--ib-ink)}
.ib-domain-stats span{font-size:11px;color:var(--ib-muted)}
.ib-domain-prompt{margin:12px 0 0;padding-top:10px;border-top:1px solid var(--ib-line-soft);font-size:12px;line-height:1.7;color:var(--ib-muted)}
.ib-data-card:hover{border-color:var(--ib-pine)}
.ib-data-card.is-muted{opacity:.78}
.ib-modal-backdrop{position:fixed;inset:0;z-index:2200;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(20,23,19,.45);backdrop-filter:blur(3px)}
.ib-modal{width:min(640px,100%);max-height:88vh;display:flex;flex-direction:column;background:var(--ib-paper);border:1px solid var(--ib-line);box-shadow:0 24px 70px -20px rgba(0,0,0,.45)}
.ib-modal-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;border-bottom:1px solid var(--ib-line)}
.ib-modal-head h3{margin:0;font-family:var(--ib-serif);font-size:18px;color:var(--ib-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ib-modal-body{overflow:auto;padding:16px 18px}
.ib-modal-foot{display:flex;justify-content:flex-end;gap:8px;padding:12px 18px;border-top:1px solid var(--ib-line)}
.ib-field{display:flex;flex-direction:column;gap:5px;margin-bottom:12px;flex:1;min-width:0}
.ib-field>span{font-size:12px;font-weight:600;color:var(--ib-ink)}
.ib-field>em{font-family:var(--ib-mono);font-size:12px;font-style:normal;color:var(--ib-faint)}
.ib-field input,.ib-field select{width:100%;min-height:40px;padding:0 12px;border:1px solid var(--ib-control-border);background:var(--ib-control-bg);color:var(--ib-ink);font-family:var(--ib-sans);font-size:14px;border-radius:6px}
.ib-field input:focus,.ib-field select:focus{outline:none;border-color:var(--ib-pine);box-shadow:0 0 0 3px var(--ib-pine-tint)}
.ib-form-row{display:flex;gap:14px;align-items:flex-end;flex-wrap:wrap}
.ib-form-row>.ib-field{min-width:120px}
.ib-check-list{display:flex;flex-wrap:wrap;gap:6px 14px;max-height:150px;overflow:auto;padding:8px 0}
.ib-check{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--ib-text);cursor:pointer}
.ib-check input{width:24px;height:24px;accent-color:var(--ib-pine)}
.ib-check-inline{flex:none;margin-right:4px}
.ib-switch{display:inline-flex;align-items:center;gap:8px;border:0;background:transparent;cursor:pointer;font-size:12px;color:var(--ib-muted);padding:2px 0;min-height:24px}
.ib-switch span{white-space:nowrap}
.ib-switch i{width:28px;height:16px;border-radius:999px;background:var(--ib-line);position:relative;transition:background .18s ease;flex:none}
.ib-switch i:after{content:"";position:absolute;left:2px;top:2px;width:12px;height:12px;border-radius:50%;background:var(--ib-surface);transition:transform .18s ease}
.ib-switch.is-on{color:var(--ib-pine)}
.ib-switch.is-on i{background:var(--ib-pine)}
.ib-switch.is-on i:after{transform:translateX(12px)}
.ib-switch-small{gap:0;padding:4px 3px;min-height:24px}
.ib-switch-small i{width:24px;height:14px}
.ib-switch-small i:after{width:10px;height:10px}
.ib-switch-small.is-on i:after{transform:translateX(10px)}
.ib-icon-button{display:inline-flex;align-items:center;justify-content:center;min-width:26px;min-height:26px;padding:0 5px;border:1px solid var(--ib-line);background:var(--ib-surface);color:var(--ib-muted);font-family:var(--ib-mono);font-size:12px;cursor:pointer;text-decoration:none}
.ib-icon-button:hover{border-color:var(--ib-pine);color:var(--ib-pine)}
.ib-icon-button.is-danger:hover{border-color:var(--ib-seal);color:var(--ib-seal)}
.ib-test{font-family:var(--ib-mono);font-size:10px;font-style:normal;color:var(--ib-pine)}
.ib-test.is-error{color:var(--ib-seal)}
.ib-bulkbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 12px;margin:8px 0;background:var(--ib-pine-tint);border:1px solid var(--ib-pine);font-size:12px;color:var(--ib-pine)}
.ib-pager{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 0;font-family:var(--ib-mono);font-size:12px;color:var(--ib-faint)}
.ib-link-button{border:0;background:transparent;padding:0;color:var(--ib-ink);font-family:var(--ib-serif);font-size:14px;font-weight:600;text-align:left;cursor:pointer}
.ib-link-button:hover{color:var(--ib-pine)}
.ib-article-meta{margin:0 0 10px;font-family:var(--ib-mono);font-size:10px;color:var(--ib-faint)}
.ib-article-body{white-space:pre-wrap;font-family:var(--ib-serif);font-size:14px;line-height:1.85;color:var(--ib-text);max-height:54vh;overflow:auto}
.ib-prompt-layout{display:grid;grid-template-columns:280px minmax(0,1fr);gap:22px;padding-top:22px;align-items:start}
.ib-prompt-list{display:flex;flex-direction:column;gap:2px;padding:6px;border:1px solid var(--ib-line);border-radius:8px;background:var(--ib-control-bg);max-height:70vh;overflow:auto}
.ib-prompt-item{display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:9px 11px;border:0;border-radius:6px;background:transparent;text-align:left;cursor:pointer;font:inherit;color:var(--ib-ink);width:100%}
.ib-prompt-item:hover{background:var(--ib-pine-tint)}
.ib-prompt-item.is-active{background:var(--ib-pine-tint);color:var(--ib-pine)}
.ib-prompt-item b{font-family:var(--ib-serif);font-size:14px;font-weight:600}
.ib-prompt-item span{font-size:12px;color:var(--ib-faint);line-height:1.4}
.ib-prompt-editor{padding:18px 20px;border:1px solid var(--ib-line);border-radius:8px;background:var(--ib-control-bg);min-width:0}
.ib-prompt-editor h2{margin:0;font-family:var(--ib-serif);font-size:22px;color:var(--ib-ink)}
.ib-prompt-editor p{margin:4px 0 14px;font-size:12px;color:var(--ib-muted)}
.ib-prompt-default{margin:0 0 16px;border:1px solid var(--ib-line);background:var(--ib-paper);border-radius:6px;overflow:hidden}
.ib-prompt-default-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 11px;border-bottom:1px solid var(--ib-line-soft);font-family:var(--ib-mono);font-size:12px;color:var(--ib-muted)}
.ib-prompt-default-head b{color:var(--ib-pine);font-weight:600}
.ib-prompt-default pre{margin:0;padding:12px;max-height:320px;overflow:auto;white-space:pre-wrap;word-break:break-word;font-family:var(--ib-mono);font-size:12px;line-height:1.7;color:var(--ib-text)}
.ib-prompt-custom{display:flex;flex-direction:column;gap:4px}
.ib-prompt-custom>b{font-size:14px;color:var(--ib-ink)}
.ib-prompt-custom>span{font-size:12px;color:var(--ib-faint);margin-bottom:4px}
.ib-prompt-custom textarea{min-height:180px;resize:vertical;line-height:1.7;font-size:14px}
.ib-prompt-actions{display:flex;align-items:center;gap:12px;margin-top:12px}
.ib-prompt-actions .ib-button{margin-top:0}
.ib-toolbar .ib-button{margin-top:0}
.ib-settings-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
.ib-settings-block{padding:14px 16px;border:1px solid var(--ib-line);background:var(--ib-card-bg)}
.ib-settings-block.is-wide{grid-column:1/-1}
.ib-settings-block h3{margin:0 0 12px;font-family:var(--ib-serif);font-size:18px;color:var(--ib-ink)}
.ib-settings-block .ib-switch{margin:4px 0 12px}
.ib-hint{margin:8px 0 0;font-size:11px;line-height:1.6;color:var(--ib-faint)}
.ib-inline-form{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.ib-inline-form input{flex:1;min-width:180px;min-height:32px;padding:0 9px;border:1px solid var(--ib-line);background:var(--ib-surface);color:var(--ib-ink);font-family:var(--ib-sans);font-size:12px}
.ib-toolbar-spacer{flex:1}
@media print{.ib-rail,.ib-topbar,.ib-masthead,.ib-foot,.ib-report-toolbar,.ib-report-sources{display:none!important}.ib-app{background:#fff!important}.ib-main{padding:0!important}.ib-report{padding:0!important}.ib-prose{max-width:none}}
@media (max-width:900px){.ib-report-cards{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:560px){.ib-report-cards{grid-template-columns:1fr}}
@media (max-width:900px){.ib-card-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.ib-home-grid{grid-template-columns:1fr}.ib-settings-grid{grid-template-columns:1fr}}
@media (max-width:560px){.ib-card-grid{grid-template-columns:1fr}.ib-settings-grid{grid-template-columns:1fr}.ib-form-row{flex-direction:column;align-items:stretch}.ib-stats{grid-template-columns:1fr 1fr}.ib-stat:nth-child(2){border-right:0}.ib-stat:nth-child(-n+2){border-bottom:1px solid var(--ib-line-soft)}}
@media (max-width:560px){.ib-topbar{flex-direction:row;align-items:center;flex-wrap:wrap;padding:8px 0}.ib-version{display:none}}
@media (max-width:900px){.ib-prompt-layout{grid-template-columns:1fr}.ib-prompt-list{max-height:none;overflow:visible}.ib-today-layout{grid-template-columns:1fr}.ib-today-aside{position:static;max-height:none;order:2}.ib-today-report{order:1}}
@media (max-width:700px){.ib-today-head{flex-direction:column;align-items:stretch}.ib-today-actions{justify-content:flex-start}.ib-today-heading h2{font-size:24px}}
@media (max-width:560px){.ib-prompt-layout{grid-template-columns:1fr}.ib-prompt-editor{padding:14px 16px}.ib-prompt-editor textarea{min-height:280px}}
@media (max-width:560px){.ib-nav-item{padding:6px 7px;font-size:12px}.ib-nav-item.is-active{padding-left:7px}}
body[data-ds-dark-theme] .ib-app{--ib-paper:#141713;--ib-paper-2:#1b1f1a;--ib-surface:#1a1e19;--ib-ink:#ece8dd;--ib-text:#c9c6ba;--ib-muted:#aab0a4;--ib-faint:#9aa093;--ib-line:#343a31;--ib-line-soft:#292f27;--ib-pine:#7eae91;--ib-pine-deep:#a8c9b4;--ib-pine-tint:rgba(126,174,145,.1);--ib-control-bg:#1a1e19;--ib-control-border:#3a4137;--ib-card-bg:#1a1e19;--ib-ochre:#c79a58;--ib-seal:#d46a5e;--ib-seal-tint:rgba(212,106,94,.12);background:
    radial-gradient(1100px 520px at 80% -8%,rgba(126,174,145,.06),transparent 62%),
    radial-gradient(900px 500px at 4% 102%,rgba(199,154,88,.05),transparent 58%),
    var(--ib-paper)}
body[data-ds-dark-theme] .ib-mark{background:var(--ib-pine-deep);color:#141713}
body[data-ds-dark-theme] .ib-rail{background:rgba(27,31,26,.72)}
body[data-ds-dark-theme] .ib-status-card{background:rgba(26,30,25,.72)}
@media (max-width:1100px){.ib-shell{grid-template-columns:184px minmax(0,1fr)}.ib-main{padding-left:26px;padding-right:26px}.ib-hero{grid-template-columns:minmax(0,1fr) 250px;gap:26px}.ib-grid{gap:26px}}
@media (max-width:900px){
  .ib-shell{display:block}
  .ib-rail{position:static;height:auto;padding:16px 20px 0;border-right:0;border-bottom:1px solid var(--ib-line);background:transparent}
  .ib-brand{padding-bottom:12px}
  .ib-rail-kicker,.ib-rail-foot{display:none}
  .ib-nav{flex-direction:row;overflow-x:auto;gap:0;border-top:0;padding-bottom:10px;scrollbar-width:none}
  .ib-nav::-webkit-scrollbar{display:none}
  .ib-nav-item{flex:none;min-height:36px;padding:7px 12px;border-bottom:2px solid transparent;border-left:0!important;white-space:nowrap}
  .ib-nav-item.is-active{border-bottom-color:var(--ib-pine);padding-left:12px}
  .ib-nav-item em{display:none}
  .ib-main{padding:18px 20px 36px}
  .ib-hero{grid-template-columns:1fr;gap:22px;padding:26px 0 24px}
  .ib-grid{grid-template-columns:1fr;gap:26px}
  .ib-masthead{grid-template-columns:1fr;gap:14px}
  .ib-mast-side{flex-direction:row;align-items:center;justify-content:space-between}
  .ib-vertical{writing-mode:horizontal-tb;letter-spacing:.1em}
}
@media (max-width:560px){
  .ib-main{padding:14px 14px 30px}
  .ib-topbar{align-items:center;flex-direction:row;flex-wrap:wrap;gap:7px 14px;padding-bottom:8px}
  .ib-issue span+span{border-left:0;padding-left:0}
  .ib-top-actions{width:100%;justify-content:space-between}
  .ib-masthead h1{font-size:31px}
  .ib-hero h2{font-size:28px}
  .ib-meta{gap:10px}
  .ib-foot{flex-direction:column;align-items:flex-start;gap:6px}
}
@media (prefers-reduced-motion:reduce){*{transition-duration:0ms!important;animation-duration:0ms!important}}
`

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.inject(['layout'], (scoped) => {
          layout = scoped.layout
        })

        let mainReady = false
        try {
          ctx.slots.inject('main', () =>
            ctx.slots.register({ name: 'main', key: 'dsh-infobridge' }, Root),
          )
          mainReady = true
        } catch (error) {
          console.error('[dsh-infobridge] main panel slot unavailable', error)
        }
        if (!mainReady) return

        try {
          ctx.slots.inject('sidebar.panellist', () =>
            ctx.slots.register(
              {
                name: 'sidebar.panellist',
                id: 'dsh-infobridge',
                order: 20,
                label: '情报志',
              },
              InfoBridgeIcon,
            ),
          )
        } catch (error) {
          console.error('[dsh-infobridge] sidebar panel list unavailable', error)
        }
      },
      _test: { Page, DomainsView, SourcesView, ArticlesView, SettingsView, ReportsView, ReportView, TrendsView },
    }
  },
})
