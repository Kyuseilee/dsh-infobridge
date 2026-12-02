/**
 * Thin adapter over DSH's `ctx.llm` service. The plugin never owns provider
 * credentials: it asks the Harness which providers/models exist and calls the
 * first suitable one, preferring DeepSeek.
 */

export async function listModels(llm) {
  const providers = typeof llm?.listProviders === 'function' ? llm.listProviders() : []
  const rows = []
  for (const provider of providers) {
    try {
      const models = await llm.listModels(provider.id)
      for (const model of models) {
        rows.push({
          provider: provider.id,
          providerName: provider.name || provider.id,
          id: model.id,
          name: model.name || model.id,
          description: model.description || '',
        })
      }
    } catch (error) {
      rows.push({
        provider: provider.id,
        providerName: provider.name || provider.id,
        id: '',
        name: '',
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
  return rows
}

export async function pickModel(llm, preferred = {}) {
  const providers = typeof llm?.listProviders === 'function' ? llm.listProviders() : []
  if (providers.length === 0) {
    throw new Error('DSH 还没有配置可用模型；请先在 DSH 设置 → 模型里配置')
  }

  const providerIds = new Set(providers.map((provider) => provider.id))
  let provider = preferred.provider && providerIds.has(preferred.provider) ? preferred.provider : null
  if (!provider) {
    provider =
      providers.find((item) => /deepseek/i.test(item.id))?.id ||
      providers[0].id
  }

  let model = preferred.model || null
  let models = []
  try {
    models = await llm.listModels(provider)
  } catch {
    models = []
  }
  if (!model && models.length > 0) {
    const preferredNames = [/flash/i, /chat/i, /v4/i]
    for (const pattern of preferredNames) {
      const found = models.find((item) => pattern.test(item.id) || pattern.test(item.name))
      if (found) {
        model = found.id
        break
      }
    }
    model = model || models[0].id
  }
  if (!model) throw new Error(`模型提供方 ${provider} 没有可用模型`)
  return { provider, model, models }
}

export async function streamText(llm, { provider, model, system, user, temperature = 0.3, maxTokens = 8192, signal }) {
  if (!llm || typeof llm.stream !== 'function') throw new Error('DSH 模型服务不可用')
  let text = ''
  let usage = null
  let failure = null
  for await (const chunk of llm.stream({
    provider,
    model,
    system,
    messages: [{ role: 'user', content: [{ type: 'text', text: user }] }],
    temperature,
    maxTokens,
    signal,
  })) {
    if (chunk.type === 'text-delta') {
      text += chunk.text
    } else if (chunk.type === 'usage') {
      usage = chunk.usage
    } else if (chunk.type === 'finish') {
      if (chunk.reason?.kind === 'error' || chunk.reason?.kind === 'aborted') {
        failure = chunk.reason.failure || { message: chunk.reason.kind }
      }
    }
  }
  if (failure) throw new Error(failure.message || '模型调用失败')
  if (!text.trim()) throw new Error('模型没有返回内容')
  return { text, usage }
}

export function firstParagraph(text, max = 500) {
  const lines = String(text || '').split('\n')
  for (const line of lines) {
    if (/^#{1,6}\s/.test(line)) continue
    if (/^\s*\|/.test(line)) continue
    const clean = line
      .replace(/^[-*+]\s+/, '')
      .replace(/\[[0-9]+\]/g, '')
      .trim()
    if (clean && !/^[-=*_]{3,}$/.test(clean)) {
      return clean.length > max ? `${clean.slice(0, max)}…` : clean
    }
  }
  return String(text || '').slice(0, max)
}
