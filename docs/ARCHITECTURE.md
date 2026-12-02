# 架构

dsh-infobridge 是一个 DSH bundle，分 Host 与 Client 两半。

```
DSH Host
  index.js
    ├─ lib/db.js        node:sqlite（WAL + FTS5）
    ├─ lib/api.js       /dsh-infobridge/api/*
    ├─ lib/crawler.js   RSS/Atom/Web 抓取
    ├─ lib/prompts.js   14 个 YAML 编译的 Prompt
    ├─ lib/report.js    ctx.llm → 每日/领域/趋势 Markdown 报告
    ├─ lib/pipeline.js  抓取 → 入库 → 报告
    └─ lib/scheduler.js Host 内每日出刊

DSH Web GUI
  client.js
    ├─ main 面板
    ├─ sidebar.panellist（order 20）
    └─ 今日 / 领域 / 往期 / 文章库 / 趋势 / Prompt / 信息源 / 设置
```

## 数据流

1. 调度器或在页面点击“生成今日情报”触发 `POST /run`。
2. Pipeline 选择领域/源，并发抓取，按 URL 去重后写入 `articles` 与 `article_domains`。
3. `prompts.js` 合成 system/user prompt；`report.js` 通过 `ctx.llm` 选择 DSH 已配置模型（默认 DeepSeek）。
4. 报告写入 `reports` / `report_articles`；UI 从 API 读取并渲染。
5. 趋势洞察读取 ≥2 份 `reports`，生成 `kind='trend'` 报告，并写 `report_relations`。

## 数据位置

默认 `$DSH_HOME/dsh-infobridge`（无 `DSH_HOME` 时为 `~/.dsh/dsh-infobridge`），数据库 `infobridge.db`。

## 设计边界

- 不保存第三方 API Key；模型凭据由 DSH 管理。
- 不使用 iframe；页面是 `main` 槽位里的 React 树。
- 不复制参考模板的代码或图片，只借鉴版式与气质；署名见 `ATTRIBUTION.md`。
