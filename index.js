/**
 * dsh-infobridge — Host half.
 *
 * Owns the SQLite store and the same-origin API under
 * `/dsh-infobridge/api`. P2 adds the prompt engine, model calls and scheduler.
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from './lib/db.js'
import { createApiHandler } from './lib/api.js'
import { createScheduler } from './lib/scheduler.js'

export const name = 'dsh-infobridge'
export const inject = ['webServer', 'llm']

const VERSION = '1.0.0'
const API_PREFIX = '/dsh-infobridge/api'

function resolveDataDir(config) {
  if (typeof config?.dataDir === 'string' && config.dataDir.trim() !== '') {
    return config.dataDir
  }
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  return join(home, 'dsh-infobridge')
}

export function apply(ctx, config) {
  const dataDir = resolveDataDir(config)
  const db = openDatabase(dataDir)
  db.setSetting('lastBootAt', new Date().toISOString())
  const handler = createApiHandler({ db, dataDir, llm: ctx.llm, version: VERSION })
  const scheduler = createScheduler({ db, llm: ctx.llm, logger: console })

  ctx.effect(() => {
    const dispose = ctx.webServer.register({ kind: 'prefix', path: API_PREFIX, handler })
    scheduler.start()
    return () => {
      scheduler.stop()
      dispose()
      db.close()
    }
  }, 'dsh-infobridge: local API + storage + scheduler')
}
