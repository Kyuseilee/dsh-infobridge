#!/usr/bin/env node
/**
 * Compile prompts YAML files into prompts/prompts.json.
 * Maintainer script only; the plugin runtime reads the JSON.
 * Requires `js-yaml` to be available in the maintainer environment.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const yaml = require('js-yaml')

const dir = new URL('../prompts/', import.meta.url).pathname
const base = yaml.load(readFileSync(join(dir, 'base.yaml'), 'utf8')) || {}
const templates = {}
for (const file of readdirSync(join(dir, 'templates')).filter((name) => name.endsWith('.yaml'))) {
  templates[file.replace(/\.yaml$/, '')] = yaml.load(readFileSync(join(dir, 'templates', file), 'utf8')) || {}
}
writeFileSync(join(dir, 'prompts.json'), `${JSON.stringify({ version: 1, base, templates }, null, 2)}\n`)
console.log(`compiled ${Object.keys(templates).length} templates`)
