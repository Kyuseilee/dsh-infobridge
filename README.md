# 情报志

分领域每日信息差情报台，作为 [DeepSeek Harness](https://github.com/deepseek-ai) 的左侧栏独立插件运行。

## 功能

- **分领域**：内置科技、财经、开发者、新闻/社会、娱乐、游戏、动漫、购物、教育、生活等领域；每个领域有自己的信息源、Prompt 和报告流，支持收藏和只看收藏。
- **每日出刊**：按设定时间抓取“每日精选”源，生成综合刊；领域可单独出专刊。
- **模型**：只使用 DSH 已配置的模型；未配置时默认使用 DeepSeek Harness 自带模型，不保存第三方 API Key。
- **信息源**：随附 94 个已验证可用的官方 RSS/网页源；可在界面内新增、编辑、启停和测试。
- **本地优先**：文章、报告、设置都存在本机 SQLite，无遥测。
- **报告**：首页只展示每日全局报告，右侧悬浮今日文章栏；往期支持按领域和日期过滤；每日报告严格按「摘要—新闻速读—内容分析」三部分输出；领域报告以人类可读的分析文章为主，含引用文章、Markdown 导出与打印。
- **文章库**：检索、领域筛选、归档、批量分析。
- **趋势洞察**：选择至少两份报告，生成趋势报告。
- **Prompt 管理**：全局要求、趋势洞察、各领域 Prompt 统一编辑；内置 Prompt 只读展示，可追加自定义要求。
- **界面**：纸白 / 松绿 / 赭石 / 印章红的编辑式“情报志”，深浅色、桌面与窄屏自适应。

## 安装

在 DSH 的 **插件 → 添加插件 → 本地目录** 选择本目录；启用后左侧栏会出现“情报志”。

开发期也可以由宿主通过 `plugin_manager install_bundle` 指向本目录。

## 技术结构

```
.
├─ index.js            # Host：注册 API、SQLite、调度器
├─ client.js           # Client：main + sidebar.panellist
├─ cordis.patch.yml    # 插入 Host row
├─ locale/{zh,en}.json # 插件管理元数据
├─ icon.svg
├─ lib/                # 抓取、RSS、SQLite、Prompt、报告、调度
├─ assets/             # 领域与默认源种子
├─ prompts/            # YAML 模板与编译后的 prompts.json
├─ tests/              # 无外部服务的 Node 测试
└─ docs/               # 架构、信息源、使用说明
```

当前是无构建的 ESM + `__ModuleLoader__` 客户端包，Host 使用 Node 内置 `node:sqlite`，不需要原生产物或额外数据库服务。

## 开发

```bash
node tests/manifest.mjs
node tests/smoke.mjs
node tests/crawler.mjs
node tests/api.mjs
node tests/prompts.mjs
node tests/scheduler.mjs
node tests/trends.mjs
```

或：

```bash
npm test
```

Prompt 模板修改后重新编译：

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
- `GET /dsh-infobridge/api/reports`、`GET/DELETE /reports/:id`
- `GET /dsh-infobridge/api/prompts`
- `PUT /dsh-infobridge/api/prompts/global`、`PUT /prompts/trend`、`PUT /prompts/domains/:id`
- `GET/PUT /dsh-infobridge/api/settings`

## 内容提示

报告由模型基于公开信息生成，可能存在错误或遗漏；不构成投资、法律或医疗建议。

## 数据与隐私

- 默认数据目录：`$DSH_HOME/dsh-infobridge`，未设置时为 `~/.dsh/dsh-infobridge`。
- 数据库：`infobridge.db`（SQLite，WAL）。
- 不保存模型 API Key；模型凭据由 DSH 提供。
- 不发送遥测；抓取仅请求用户配置的公开 RSS/网页地址。

## 设计

界面方向为纸白、松绿、赭石与印章红的编辑式情报志。参考与署名见 [ATTRIBUTION.md](ATTRIBUTION.md)。

## License

MIT。第三方字体/模板/图标若有直接复用，署名与许可记录在 [ATTRIBUTION.md](ATTRIBUTION.md)。
