# 豆包工作接入股航 MCP

1. 免费注册并复制 Key：https://guhang123.com/me#register
2. 打开豆包桌面客户端 → 左侧「连接器 · 技能 · 伙伴」→ 右上角「添加」→「新建自定义连接器」。
3. 服务器名称 `guhang`；传输类型 `HTTP`；服务器 URL `https://guhang123.com/mcp`。
4. 自定义 Headers 添加 `Authorization` = `Bearer ghk_你的Key`（Bearer 后保留一个空格），保存并启用。
5. 新建对话，先问：`调用 get_selfcheck 自检，然后查询 600519 最新行情快照`。

详细教程：https://guhang123.com/guides/doubao-a-share-mcp
