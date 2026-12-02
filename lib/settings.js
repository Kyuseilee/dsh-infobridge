/** Defaults shared by the API, pipeline and scheduler. */
export function defaultSettings() {
  return {
    dailyEnabled: true,
    dailyTime: '08:30',
    timezone: 'Asia/Shanghai',
    catchUp: true,
    dailyDomainId: 'daily',
    hours: 24,
    maxArticles: 150,
    concurrency: 4,
    perSource: 8,
    proxyUrl: '',
    llmProvider: '',
    llmModel: '',
    temperature: 0.3,
    maxTokens: 32000,
    analysisPrompt: '',
    trendPrompt: '',
    articleRetentionDays: 30,
    reportRetentionDays: 365,
  }
}
