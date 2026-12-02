# Prompt 资产

`prompts.json` 由本目录的 YAML 编译生成，运行时只读 JSON，避免插件依赖 YAML 解析器。

- `base.yaml`：所有领域共用的角色、去重、引用与格式规范。
- `templates/daily_report.yaml`：**当前每日信息差报告**，Markdown 格式，不再生成可朗读播报稿。
- `templates/*.yaml`：领域专刊模板（tech、finance、news 等）。
- `templates/trend_insight.yaml`：趋势洞察。

修改 YAML 后重新编译：

```bash
node scripts/build-prompts.mjs
```
