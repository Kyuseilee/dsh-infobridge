# 情报志

> 开源仓库：<https://github.com/Kyuseilee/dsh-infobridge>

分领域每日信息差情报台，作为 [DeepSeek Harness](https://github.com/deepseek-ai) 的左侧栏独立插件运行。

![情报志](docs/preview.svg)

## 它是什么

情报志从你配置的公开信息源中抓取文章，按领域筛选、聚类、引用，并调用 DSH 已配置的模型生成每日情报。

- **每日全局报告**：严格按“摘要 — 新闻速读 — 内容分析”三部分输出。
- **领域摘要**：每个领域可以独立出刊，按领域的信息源和 Prompt 生成。
- **往期归档**：卡片式报告库，支持按领域和日期过滤。
- **信息源管理**：新增、编辑、启停、测试、按领域绑定；随附 94 个已验证官方源。
- **Prompt 管理**：全局要求、趋势洞察、各领域 Prompt 统一编辑；内置 Prompt 可直接查看，也可追加自定义要求。
- **领域收藏**：收藏常用领域，只看收藏。
- **文章库**：检索、领域筛选、归档、批量分析。
- **趋势洞察**：选择至少两份报告生成趋势分析。
- **本地优先**：SQLite 存储，无遥测，不保存模型 API Key。

## 输出结构

每日报告严格只有三部分：

1. **摘要**：3–5 条最值得关注的判断，先结论，后事实依据。
2. **新闻速读**：6–10 条简短新闻，按重要性排列，保留 `[数字]` 引用；末尾附来源列表。
3. **内容分析**：3–4 个主题的机制解释、影响判断与观察信号。

不输出信息差类型、置信度、评分、被低估/被高估/待验证、方法论或自检过程。

## 安装

### 作为 DSH 插件

在 DSH 的 **插件 → 添加插件 → 本地目录** 选择本目录，启用后左侧栏会出现 **情报志**。

开发期也可以由宿主通过 `plugin_manager install_bundle` 指向本目录。

### 环境要求

- DeepSeek Harness
- Node.js `>=22.5`（Host 使用内置 `node:sqlite`）
- 一个 DSH 已配置的模型提供方

## 数据与隐私

- 默认数据目录：`$DSH_HOME/dsh-infobridge`；未设置 `DSH_HOME` 时为 `~/.dsh/dsh-infobridge`。
- 数据库：`infobridge.db`（SQLite，WAL）。
- 文章、报告、设置全部保存在本机。
- 不保存第三方 API Key；模型凭据由 DSH 管理。
- 不发送遥测；抓取只请求用户配置的公开 RSS/网页地址。
- 报告由模型生成，可能存在错误或遗漏，不构成投资、法律或医疗建议。

## 默认信息源

`assets/sources.seed.json` 提供 94 个默认源，覆盖：

- 科技 / 科学
- 开发者
- 国际新闻
- 财经 / 能源
- 游戏
- 娱乐 / 影视
- 动漫
- 消费 / 零售
- 生活方式
- 教育
- 媒体 / 社会
- 气候 / 环境

完整清单与来源说明见 [docs/SOURCES.md](docs/SOURCES.md)。默认源只是起点，首次启动后以信息源页面的用户修改为准。

## Prompt 管理

侧边栏 **Prompt** 页面：

- **全局要求**：追加到每日、领域与文章报告。
- **趋势洞察**：追加到趋势报告。
- **各领域**：每日综合 + 每个具体领域的自定义要求。

每个目标同时显示：

- **内置 Prompt**：只读，展示当前实际使用的基础规范、领域模板、任务模板和输出结构。
- **自定义补充**：可编辑，追加在内置 Prompt 之后。

设置页不重复放置 Prompt 配置。

## 项目结构

```text
.
├─ index.js            # Host：API、SQLite、调度器
├─ client.js           # Client：main 面板 + sidebar.panellist
├─ cordis.patch.yml    # Host bundle patch
├─ locale/{zh,en}.json # 插件元数据
├─ icon.svg
├─ lib/
│  ├─ api.js           # /dsh-infobridge/api
│  ├─ db.js            # SQLite schema + 种子 + CRUD
│  ├─ crawler.js       # RSS/Atom/Web 抓取
│  ├─ rss.js           # 无依赖 RSS/Atom/RDF 解析
│  ├─ fetcher.js       # HTTP 抓取
│  ├─ extract.js       # 正文提取
│  ├─ prompts.js       # Prompt 合成
│  ├─ llm.js           # DSH 模型适配
│  ├─ report.js        # 报告生成
│  ├─ pipeline.js      # 抓取/分析流水线
│  └─ scheduler.js     # Host 内每日调度
├─ assets/             # 领域和默认源种子
├─ prompts/            # YAML 模板 + 编译后的 prompts.json
├─ tests/              # 无外部服务的 Node 测试
└─ docs/               # 架构、信息源、使用说明
```

## 开发

```bash
npm test
```

单独运行：

```bash
node tests/manifest.mjs
node tests/smoke.mjs
node tests/crawler.mjs
node tests/api.mjs
node tests/prompts.mjs
node tests/scheduler.mjs
node tests/trends.mjs
```

修改 Prompt YAML 后重新编译：

```bash
node scripts/build-prompts.mjs
```

## API

- `GET /dsh-infobridge/api/status`
- `GET/POST /dsh-infobridge/api/domains`
- `GET/PUT/DELETE /dsh-infobridge/api/domains/:id`
- `GET /dsh-infobridge/api/domains/:id/sources`
- `GET/POST /dsh-infobridge/api/sources`
- `GET/PUT/DELETE /dsh-infobridge/api/sources/:id`
- `POST /dsh-infobridge/api/sources/:id/test`
- `POST /dsh-infobridge/api/sources/test-all`
- `GET /dsh-infobridge/api/articles`、`GET /articles/:id`、`POST /articles/archive`
- `POST /dsh-infobridge/api/run`（抓取 + Prompt + 模型 + 报告）
- `GET /dsh-infobridge/api/runs`、`GET /runs/:id`
- `GET /dsh-infobridge/api/models`
- `GET /dsh-infobridge/api/reports`（支持 `kind` / `domainId` / `date` 过滤）
- `GET/DELETE /dsh-infobridge/api/reports/:id`
- `GET /dsh-infobridge/api/prompts`
- `PUT /dsh-infobridge/api/prompts/global`、`/prompts/trend`、`/prompts/domains/:id`
- `GET/PUT /dsh-infobridge/api/settings`

这些路由不是裸 HTTP：Host 在分发前调用 DSH 的 `ctx.connection.requestRejection`，未认证请求返回 401，Host/Origin 不可信返回 403。浏览器端使用 DSH 同一套 Cookie / API Peer 认证，不额外保存凭据。

## 界面

- 纸白 / 松绿 / 赭石 / 印章红的编辑式风格。
- 首页只展示每日全局报告；右侧是悬浮的今日文章栏。
- 往期报告使用卡片式布局，可按领域和日期过滤。
- 领域支持收藏和只看收藏。
- 深浅色主题、桌面与窄屏自适应。

## License

MIT。第三方参考与署名见 [ATTRIBUTION.md](ATTRIBUTION.md)。
