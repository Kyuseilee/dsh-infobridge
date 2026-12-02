/**
 * Static bundle validation for release. Run with: node tests/manifest.mjs
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

assert.equal(pkg.name, 'dsh-infobridge')
assert.equal(pkg.type, 'module')
assert.ok(pkg.exports['.'])
assert.ok(pkg.exports['./client'])
assert.ok(pkg.exports['./icon'])
assert.ok(pkg.dsh?.bundle?.patch)
assert.equal(pkg.dsh?.client?.platform, 'web')
assert.ok(pkg.files.includes('lib'))
assert.ok(pkg.files.includes('assets'))
assert.ok(pkg.files.includes('prompts'))
assert.ok(pkg.files.includes('LICENSE'))

for (const file of [
  pkg.exports['.'],
  pkg.exports['./client'],
  pkg.exports['./icon'],
  pkg.dsh.bundle.patch,
  'LICENSE',
  'README.md',
  'docs/preview.svg',
  'prompts/prompts.json',
]) {
  assert.ok(existsSync(join(root, file)), `${file} should exist`)
}

for (const lang of ['zh', 'en']) {
  const meta = JSON.parse(readFileSync(join(root, 'locale', `${lang}.json`), 'utf8')).meta
  assert.equal(meta.title, lang === 'zh' ? '情报志' : 'Intelligence Journal')
  assert.ok(meta.description.length > 20)
  assert.ok(existsSync(join(root, meta.detail)), `${lang} detail document should exist`)
}

const icon = readFileSync(join(root, 'icon.svg'), 'utf8')
assert.ok(icon.startsWith('<svg'))
const client = readFileSync(join(root, 'client.js'), 'utf8')
assert.ok(client.includes('__ModuleLoader__.load'))
assert.ok(client.includes("id: 'dsh-infobridge'"))
assert.ok(client.includes("name: 'sidebar.panellist'"))
assert.ok(client.includes("name: 'main'"))

const prompts = JSON.parse(readFileSync(join(root, 'prompts/prompts.json'), 'utf8'))
assert.ok(prompts.base)
assert.ok(prompts.templates.daily_report)
assert.ok(prompts.templates.tech)
assert.ok(prompts.templates.trend_insight)

console.log('dsh-infobridge P6 manifest: ok')
