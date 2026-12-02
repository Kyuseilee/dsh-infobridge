/**
 * HTTP fetching with a hard timeout and response-size ceiling. Proxy support
 * is added in P2; P1 uses the process environment's default fetch behavior.
 */
const DEFAULT_TIMEOUT_MS = 15000
const MAX_BYTES = 5 * 1024 * 1024
const USER_AGENT = 'dsh-infobridge/0.1 (+https://github.com/OrderG-X/dsh-infobridge)'

export async function fetchText(url, options = {}) {
  const target = new URL(url)
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    throw new Error('只支持 http/https 信息源')
  }

  const timeout = Number(options.timeoutMs || DEFAULT_TIMEOUT_MS)
  const response = await fetch(target, {
    redirect: 'follow',
    signal: AbortSignal.timeout(timeout),
    headers: {
      'user-agent': USER_AGENT,
      accept: options.accept || 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8',
      ...(options.headers || {}),
    },
  })

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`)
  }

  const length = Number(response.headers.get('content-length') || 0)
  if (length > MAX_BYTES) throw new Error(`响应体过大（${length} bytes）`)

  const text = await response.text()
  if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) {
    throw new Error('响应体超过 5MB 上限')
  }
  return { text, contentType: response.headers.get('content-type') || '', url: response.url || target.href }
}
