/**
 * P2 smoke test: load the client module under a mock module loader, verify the
 * `main` + `sidebar.panellist` registrations, then exercise the Host API with
 * a temporary data directory.
 *
 * Run with: node tests/smoke.mjs
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import vm from 'node:vm'
import { apply as applyHost } from '../index.js'

const tempDir = mkdtempSync(join(tmpdir(), 'dsh-infobridge-smoke-'))
const clientSource = await readFile(new URL('../client.js', import.meta.url), 'utf8')

let loaded
class MockComponent {
  constructor(props) { this.props = props }
  setState(next) { this.state = { ...this.state, ...next } }
}
MockComponent.prototype.isReactComponent = {}
const React = {
  createElement: (type, props, ...children) => {
    const normalized = props || {}
    const flat = children.flat()
    if (flat.length === 1) normalized.children = flat[0]
    else if (flat.length > 1) normalized.children = flat
    return { type, props: normalized, children: flat }
  },
  Fragment: Symbol('Fragment'),
  Component: MockComponent,
  useState: (value) => [typeof value === 'function' ? value() : value, () => {}],
  useEffect: () => {},
}

const sandbox = {
  window: {
    __ModuleLoader__: {
      load(definition) {
        loaded = definition
      },
    },
  },
  require(id) {
    if (id === 'react') return React
    throw new Error(`unexpected require: ${id}`)
  },
  console,
  fetch: async () => {
    throw new Error('network disabled in smoke test')
  },
  setTimeout,
  clearTimeout,
}
vm.runInNewContext(clientSource, sandbox, { filename: 'client.js' })

assert.ok(loaded, 'client module did not call __ModuleLoader__.load')
assert.equal(loaded.id, 'dsh-infobridge')

const client = loaded.factory(sandbox.require)
assert.equal(typeof client.apply, 'function')

const registrations = []
const clientCtx = {
  inject(names, callback) {
    if (names.includes('layout')) callback({ layout: { selectPanel() {} } })
  },
  slots: {
    inject(_name, callback) {
      callback()
    },
    register(options, component) {
      registrations.push({ options, component })
      return () => {}
    },
  },
}
client.apply(clientCtx)

assert.equal(registrations.length, 2, 'expected a main panel and a sidebar entry')
const main = registrations.find((row) => row.options.name === 'main')
const sidebar = registrations.find((row) => row.options.name === 'sidebar.panellist')
assert.ok(main, 'main registration missing')
assert.equal(main.options.key, 'dsh-infobridge')
assert.ok(sidebar, 'sidebar.panellist registration missing')
assert.equal(sidebar.options.id, main.options.key)
assert.equal(sidebar.options.order, 20)
assert.equal(typeof sidebar.component, 'function')

// Render one level of the page tree with the mock React primitives. This
// catches undefined props/branch mistakes without a browser.
function renderNode(node) {
  if (node === null || node === undefined || node === false) return null
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(renderNode).join('')
  if (typeof node.type === 'function') {
    if (node.type.prototype && node.type.prototype.isReactComponent) {
      const instance = new node.type(node.props)
      instance.props = node.props
      instance.state = instance.state || {}
      return renderNode(instance.render())
    }
    return renderNode(node.type(node.props))
  }
  if (typeof node.type === 'symbol') return node.children.map(renderNode).join('')
  return node.children.map(renderNode).join('')
}
const pageHtml = renderNode({ type: main.component, props: {} })
assert.ok(pageHtml && pageHtml.includes('情报志'), 'page should render the brand')

const views = client._test || {}
for (const name of ['DomainsView', 'SourcesView', 'ArticlesView', 'SettingsView', 'ReportsView', 'TrendsView']) {
  assert.equal(typeof views[name], 'function', `${name} missing`)
  const html = renderNode({ type: views[name], props: { onOpenReport() {}, status: { loading: true, data: null, error: '' } } })
  assert.ok(html !== null, `${name} should render its loading state`)
}

let route
let hostDispose
const hostCtx = {
  effect(factory) {
    hostDispose = factory()
    return () => hostDispose?.()
  },
  webServer: {
    register(candidate) {
      route = candidate
      return () => {}
    },
  },
  connection: {
    requestRejection(request) {
      assert.ok(request.headers, 'admission should receive request headers')
      return undefined
    },
  },
}
applyHost(hostCtx, { dataDir: tempDir })

assert.equal(route.kind, 'prefix')
assert.equal(route.path, '/dsh-infobridge/api')
// The raw webServer route must use DSH admission, not just same-origin.
hostCtx.connection.requestRejection = () => 401
const denied = await call('GET', '/dsh-infobridge/api/status')
assert.equal(denied.status, 401)
assert.equal(denied.body.ok, false)
assert.ok(denied.body.error.includes('DSH'))
hostCtx.connection.requestRejection = () => undefined


async function call(method, path, body) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
  req.method = method
  req.url = path
  req.headers = {
    host: '127.0.0.1:1',
    'content-type': 'application/json',
  }
  let status = 0
  let payload = ''
  const res = {
    headersSent: false,
    writeHead(nextStatus, headers) {
      status = nextStatus
      this.headersSent = true
      this.headers = headers
    },
    end(chunk) {
      payload += chunk ? String(chunk) : ''
    },
  }
  await route.handler(req, res)
  return { status, body: payload ? JSON.parse(payload) : null }
}

const statusResponse = await call('GET', '/dsh-infobridge/api/status')
assert.equal(statusResponse.status, 200)
assert.equal(statusResponse.body.ok, true)
assert.equal(statusResponse.body.data.name, 'dsh-infobridge')
assert.equal(statusResponse.body.data.features.storage, true)
assert.equal(statusResponse.body.data.status.sources, 94)
assert.equal(statusResponse.body.data.status.domains, 13)

const domainsResponse = await call('GET', '/dsh-infobridge/api/domains')
assert.equal(domainsResponse.status, 200)
assert.equal(domainsResponse.body.data.length, 13)
assert.ok(domainsResponse.body.data.some((domain) => domain.id === 'daily'))

const sourcesResponse = await call('GET', '/dsh-infobridge/api/sources')
assert.equal(sourcesResponse.status, 200)
assert.equal(sourcesResponse.body.data.length, 94)

const createDomain = await call('POST', '/dsh-infobridge/api/domains', {
  name: '测试领域',
  description: 'smoke test',
  prompt: '关注测试',
})
assert.equal(createDomain.status, 201)
const createdId = createDomain.body.data.id
assert.equal(createDomain.body.data.name, '测试领域')

const updateDomain = await call('PUT', `/dsh-infobridge/api/domains/${createdId}`, {
  name: '测试领域 2',
})
assert.equal(updateDomain.status, 200)
assert.equal(updateDomain.body.data.name, '测试领域 2')

const deleteDomain = await call('DELETE', `/dsh-infobridge/api/domains/${createdId}`)
assert.equal(deleteDomain.status, 200)

const articlesResponse = await call('GET', '/dsh-infobridge/api/articles')
assert.equal(articlesResponse.status, 200)
assert.equal(articlesResponse.body.data.total, 0)

const missingResponse = await call('GET', '/dsh-infobridge/api/missing')
assert.equal(missingResponse.status, 404)
assert.equal(missingResponse.body.ok, false)

hostDispose?.()
rmSync(tempDir, { recursive: true, force: true })
console.log('dsh-infobridge P2 smoke: ok')
