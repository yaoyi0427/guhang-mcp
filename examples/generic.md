# 通用配置

```json
{
  "mcpServers": {
    "guhang": {
      "type": "http",
      "url": "https://guhang123.com/mcp",
      "headers": { "Authorization": "Bearer ghk_你的Key" }
    }
  }
}
```

部分客户端把 `type` 写作 `streamable-http`；以客户端当前 schema 为准。
完整接入说明：https://guhang123.com/mcp-guide
