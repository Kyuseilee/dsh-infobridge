/**
 * Daily scheduler. Runs inside the Host, not through the conversation
 * scheduler: a daily issue should not create or wake a Session.
 */
import { executeRun } from './pipeline.js'
import { defaultSettings } from './settings.js'

export function localClock(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const get = (type) => parts.find((part) => part.type === type)?.value || ''
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  }
}

function parseTime(value) {
  const match = String(value || '').match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return 8 * 60 + 30
  return Math.min(23 * 60 + 59, Math.max(0, Number(match[1]) * 60 + Number(match[2])))
}

export function createScheduler({ db, llm, logger = console, now = () => new Date() }) {
  let timer = null
  let catchUpTimer = null
  let nextAttemptAt = 0
  let running = false

  async function tick() {
    if (running) return
    db.setSetting('lastSchedulerTickAt', now().toISOString())
    const settings = { ...defaultSettings(), ...db.getSettings() }
    if (!settings.dailyEnabled) return
    const current = now()
    const clock = localClock(current, settings.timezone || 'Asia/Shanghai')
    if (current.getTime() < nextAttemptAt) return
    if (settings.lastAutoDate === clock.date) return
    if (clock.minutes < parseTime(settings.dailyTime)) return
    const active = db.listRuns({ limit: 3 }).find((run) => run.status === 'running')
    if (active) return

    running = true
    try {
      logger.info?.(`[dsh-infobridge] scheduled daily run for ${clock.date} ${settings.dailyTime}`)
      await executeRun({
        db,
        llm,
        kind: 'daily',
        hours: Number(settings.hours) || 24,
        maxArticles: Number(settings.maxArticles) || 150,
        settings,
        onProgress: (run) => {
          if (run?.phase) logger.info?.(`[dsh-infobridge] daily run ${run.id}: ${run.phase}`)
        },
      })
      db.setSetting('lastAutoDate', clock.date)
      db.setSetting('lastAutoAt', current.toISOString())
      db.setSetting('lastAutoError', null)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      logger.error?.(`[dsh-infobridge] daily run failed: ${message}`)
      db.setSetting('lastAutoError', message)
      nextAttemptAt = current.getTime() + 15 * 60 * 1000
    } finally {
      running = false
    }
  }

  function start() {
    db.setSetting('schedulerStartedAt', now().toISOString())
    const settings = { ...defaultSettings(), ...db.getSettings() }
    timer = setInterval(() => {
      tick().catch((error) => logger.error?.(`[dsh-infobridge] scheduler tick failed: ${error}`))
    }, 60 * 1000)
    if (settings.catchUp) {
      catchUpTimer = setTimeout(() => {
        tick().catch((error) => logger.error?.(`[dsh-infobridge] catch-up failed: ${error}`))
      }, 90 * 1000)
    }
  }

  function stop() {
    if (timer) clearInterval(timer)
    if (catchUpTimer) clearTimeout(catchUpTimer)
    timer = null
    catchUpTimer = null
  }

  return { start, stop, tick }
}
