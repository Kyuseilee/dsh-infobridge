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
export const inject = ['webServer', 'llm', 'connection']

const VERSION = '1.0.1'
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
  const apiHandler = createApiHandler({ db, dataDir, llm: ctx.llm, version: VERSION })
  const handler = (req, res) => {
    // This route is served by the Web host, not by the authenticated /api
    // bridge. Apply the same DSH Host/Origin fence and browser credential
    // check before any request reaches the plugin.
    let rejection
    try {
      rejection = ctx.connection.requestRejection({ headers: req.headers })
    } catch (error) {
      console.error('[dsh-infobridge] admission check failed:', error)
      rejection = 500
    }
    if (rejection) {
      res.writeHead(rejection, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      })
      res.end(JSON.stringify({
        ok: false,
        error: rejection === 401 ? '未通过 DSH 认证' : '请求未通过 DSH 访问检查',
      }))
      return
    }
    return apiHandler(req, res)
  }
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
