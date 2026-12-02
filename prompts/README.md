# Prompt 资产

`prompts.json` 由本目录的 YAML 编译生成，运行时只读 JSON，避免插件依赖 YAML 解析器。

- `base.yaml`：所有领域共用的角色、去重、引用与格式规范。
- `templates/daily_report.yaml`：**当前每日信息差文章**，严格按「摘要—新闻速读—内容分析」三部分输出，不输出评分、类型、置信度等后台结构。
- `templates/*.yaml`：领域专刊模板（tech、finance、news 等）。
- `templates/trend_insight.yaml`：趋势洞察。

修改 YAML 后重新编译：

```bash
node scripts/build-prompts.mjs
```
