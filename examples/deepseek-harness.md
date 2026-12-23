# DeepSeek Harness（DSH）接入股航 MCP

1. 免费注册并复制 Key：https://guhang123.com/me#register
2. 打开 DSH 的 MCP 管理/配置文件，选择「添加连接 → 手动配置」或「导入 JSON / mcpServers」。
3. 手动配置：传输 `Streamable HTTP`，名称 `guhang`，URL `https://guhang123.com/mcp`，Header `Authorization: Bearer ghk_你的Key`。
4. 如当前版本使用 YAML/配置文件，把同样的 URL 与 Header 写入对应 MCP 服务条目（字段名以 DSH 当前版本为准）；保存后重启或重新加载连接。
5. 验证：调用 `get_selfcheck`，再查询 `600519` 最新行情。

详细教程：https://guhang123.com/guides/deepseek-harness-a-share-mcp
