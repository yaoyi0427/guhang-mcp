# DeepSeek Harness（DSH）接入股航 MCP

1. 免费注册并复制 Key：https://guhang123.com/me#register
2. 进入「插件 → 已安装 → 实验性插件」，打开「连接器」开关（默认关闭）。
3. 进入「连接器 → 添加 MCP 服务器」：传输选 `Streamable HTTP`（不是 `Streamable HTTP (API Key)`），名称 `guhang`，URL `https://guhang123.com/mcp`，Bearer 令牌直接填原始 `ghk_...` Key。
4. 保存后点小齿轮「测试连接」，应显示连接成功、共 68 个工具。
5. 在工作区会话里提问，先让 Agent 调 `get_selfcheck` 验证，再查 `600519` 最新行情。

详细教程：https://guhang123.com/guides/deepseek-harness-a-share-mcp
