# 股航123（guhang）A股行情数据 MCP

> 免费、只读的 A 股行情与数据远程 MCP：Streamable HTTP，43 个工具、7 个即用场景包、5 个 Prompts。
> 官网：https://guhang123.com · 接入指南：https://guhang123.com/mcp-guide · 指南中心：https://guhang123.com/guides

**只读数据服务**：不提供证券投资咨询、预测、评级、荐股、代客理财或交易下单；所有示例仅作数据展示，不构成投资建议。

## 这是什么

- **远程 MCP 端点**：`https://guhang123.com/mcp`（Streamable HTTP）
- **认证**：`Authorization: Bearer ghk_...`（免费注册获取，只读 Key）
- **能力**：行情快照、1/5 分钟归档、每日行情/估值/复权、涨跌停复盘、连板梯队、龙虎榜、集合竞价、题材/行业、公告研报/新闻、F10、投资日历、SSE 实时流、7 个场景包
- **免费额度**：普通 30 次/分钟、1000 次/日；重查询 10 次/分钟、200 次/日（以 `/v1/register/policy` 为准）
- **免费 Key**：https://guhang123.com/me#register （中国大陆手机号 + 短信验证码 + 设置密码）
- **免登录体验**：https://guhang123.com/try （结果截断、按 IP 限流）

本仓库只包含公开接入资料、客户端配置示例、Agent Skill 与客户端 SDK；**不包含**平台内部采集代码、数据库 schema 或任何真实凭据。

## 快速接入（国内常用客户端）

### WorkBuddy

入口：左侧「专家 · 技能 · 连接器」→「连接器」→ 右上角「自定义连接器」→「配置 MCP」。
也可编辑 `~/.workbuddy/mcp.json`（项目级：`<项目>/.workbuddy/mcp.json`）：

```json
{
  "mcpServers": {
    "guhang": {
      "type": "http",
      "url": "https://guhang123.com/mcp",
      "headers": { "Authorization": "Bearer ghk_你的Key" },
      "description": "股航123 A股行情、复盘、公告数据（只读）"
    }
  }
}
```

保存后回到连接器列表点击**信任**并启用（5.6.0+ 一般即时生效，旧版重启客户端）。
详见 [WorkBuddy 接入教程](https://guhang123.com/guides/workbuddy-a-share-mcp)。

### 豆包工作（豆包桌面客户端）

入口：左侧「连接器 · 技能 · 伙伴」→ 右上角「添加」→「新建自定义连接器」：

- 服务器名称：`guhang`
- 传输类型：`HTTP`
- 服务器 URL：`https://guhang123.com/mcp`
- 自定义 Headers：`Authorization` = `Bearer ghk_你的Key`（保留 Bearer 后的空格）

保存并启用后新建对话使用。详见 [豆包工作接入教程](https://guhang123.com/guides/doubao-a-share-mcp)。

### 千问办公（QwenWork）

入口：桌面客户端左侧「扩展 → 连接器」→ 右上角「添加」→ 粘贴 JSON 配置，或手动填写（地址 + Bearer Token / API Key，Header 名 `Authorization`、前缀 `Bearer `）。
配置见 [`harness/qianwen/mcp.json`](harness/qianwen/mcp.json)。详见 [千问办公接入教程](https://guhang123.com/guides/qianwen-office-a-share-mcp)。

### DeepSeek Harness（DSH）

在 DSH 的 MCP 管理/配置文件中添加 Streamable HTTP 服务（导入 `mcpServers` JSON 或手动填写）：URL `https://guhang123.com/mcp`，Header `Authorization: Bearer ghk_你的Key`。DSH 仍在快速迭代，字段名以当前版本配置页为准；保存后重启/重新加载连接。详见 [DSH 接入教程](https://guhang123.com/guides/deepseek-harness-a-share-mcp)。

### 其他客户端

- **Qoder**：设置 → MCP 管理/服务 → 添加 HTTP（Streamable HTTP）服务，填 URL 与 Authorization 请求头。
- **Trae / CodeBuddy / Kimi / Cursor**：在 MCP 配置文件中加入 `mcpServers`（`url` + `headers`；`type` 以客户端为准）。
- **Claude Code**：`claude mcp add --transport http guhang https://guhang123.com/mcp --header "Authorization: Bearer ghk_你的Key"`
- **Codex**：在 `config.toml` 增加 HTTP MCP 条目并配置 Bearer 头。

## 配置后验证

在对话中先让 Agent 调用：

1. `get_selfcheck` —— 确认连接、权限与有效工具；
2. `get_quote`（`symbols="600519"`）—— 验证行情快照；
3. `get_daily_review` —— 每日复盘场景包（市场、涨停梯队、题材、龙虎榜、公告事件）。

示例提问（只做数据查询，不要索要买卖建议）：

- “复盘最近一个交易日 A 股：涨停/炸板/跌停、连板梯队和主要题材。”
- “查 600519 的行情、估值、F10 和最近公告要点。”
- “今天哪些题材涨停家数最多？哪些行业成交额居前？”
- “查询 600519 最近 5 天日线，并说明成交量单位。”

## 仓库结构

- [`skills/guhang/`](skills/guhang/)：可安装 Agent Skill（`SKILL.md` + references）
- [`sdk/js/`](sdk/js/)：零依赖 ESM JS/TS SDK（REST + SSE）
- [`harness/`](harness/)：WorkBuddy / 豆包 / 千问办公 / DSH / Qoder 配置模板
- [`examples/`](examples/)：各客户端接入示例
- [`docs/tools.md`](docs/tools.md)：43 个只读工具概览
- [`docs/free-key.md`](docs/free-key.md)：免费 Key 获取与额度
- [`server.json`](server.json)：官方 MCP Registry 元数据
- `guhang-skill-0.9.0.zip`：Agent Skill 发布包

## 边界与限制

- 仅只读公开市场数据查询；不提供交易、荐股、评级、预测或收益承诺。
- 分钟归档自 2025-01-02 起；L1 快照保留最近 2 个交易日；无 L2 逐笔/委托队列。
- 缺失数据会在响应 `warnings` / `quality_ok` 中说明，不编造。
- 客户端名称仅作接入示例，商标归各自权利人所有，不代表任何合作、授权或背书关系。
- 更多机器入口：[llms.txt](https://guhang123.com/llms.txt) · [agents.md](https://guhang123.com/agents.md) · [manifest](https://guhang123.com/v1/manifest) · [OpenAPI](https://guhang123.com/v1/openapi.json)

## License

MIT（文档、示例、Agent Skill、SDK）；品牌与商标说明见 [LICENSE](LICENSE)。问题反馈：709041365@qq.com 或 https://guhang123.com/v1/feedback 。
