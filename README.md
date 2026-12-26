# 股航123（guhang）A股盘中实时特征信息层 MCP

> A 股盘中实时特征信息层：Streamable HTTP，68 个只读工具、10 个即用场景包、20 个实时特征、5 个 Prompts。
> 官网：https://guhang123.com · 接入指南：https://guhang123.com/mcp-guide · 指南中心：https://guhang123.com/guides

**只读数据服务**：不提供证券投资咨询、预测、评级、荐股、代客理财或交易下单；所有示例仅作数据展示，不构成投资建议。

## 这是什么

- **远程 MCP 端点**：`https://guhang123.com/mcp`（Streamable HTTP）
- **认证**：`Authorization: Bearer ghk_...`（免费注册获取，只读 Key）
- **能力**：盘中实时特征（封板生命周期/首封/开板/回封/封单额/封单占成交额/开板回撤/同行业首封序位/情绪/题材联动）、行情快照、1/5 分钟归档、每日行情/估值/复权、涨停/连板/龙虎榜/集合竞价、公告研报/新闻、F10、SSE 实时流、10 个场景包
- **Free 入门额度**：普通 10 次/分钟、60 次/日；重查询 3 次/分钟、15 次/日；含 8 个基础实时特征与近 3 个交易日摘要，无 SSE/导出（以 `/v1/register/policy` 与 `/pricing` 为准）
- **免费 Key**：https://guhang123.com/me#register （中国大陆手机号 + 短信验证码 + 设置密码）
- **免登录体验**：https://guhang123.com/try （结果截断、按 IP 限流）

本仓库只包含公开接入资料、客户端配置示例、Agent Skill 与客户端 SDK；**不包含**平台内部采集代码、数据库 schema 或任何真实凭据。

## 快速接入（国内常用客户端）

### WorkBuddy

入口：左侧「专家 · 技能 · 连接器」→「连接器」→ 右上角「自定义连接器」→「添加 MCP」→ 粘贴 JSON → 保存；首次连接在列表点「信任」，确认 `guhang` 已启用。
也可编辑 `~/.workbuddy/mcp.json`（项目级：`<项目>/.workbuddy/mcp.json`）：

```json
{
  "mcpServers": {
    "guhang": {
      "type": "http",
      "url": "https://guhang123.com/mcp",
      "headers": { "Authorization": "Bearer ghk_你的Key" },
      "description": "股航123 A股盘中实时特征、行情与公告数据（只读）"
    }
  }
}
```

保存后回到连接器列表点击**信任**并启用（5.6.0+ 一般即时生效，旧版重启客户端）。随后左侧「新建任务」发送第一句复盘提问即可。
详见 [WorkBuddy 接入教程](https://guhang123.com/guides/workbuddy-a-share-mcp)。

### 豆包工作（豆包桌面客户端）

入口：左侧「插件·技能」→ 右上角「添加」→「新建自定义连接器」：

- 服务器名称：`guhang`
- 传输类型：`HTTP`
- 服务器 URL：`https://guhang123.com/mcp`
- 自定义 Headers：`Authorization` = `Bearer ghk_你的Key`（保留 Bearer 后的空格）

保存并启用后，必须切到**工作模式**（「新工作任务」）提问；对话模式不会调用自定义 MCP 连接器。详见 [豆包工作接入教程](https://guhang123.com/guides/doubao-a-share-mcp)。

### 千问办公（QwenWork）

入口：左侧「技能·扩展」→ 顶部「连接器」→「添加」→「手动填写配置」；服务器类型选 `Streamable HTTP`（不要选带 API Key ZIP 的变体），名称 `guhang`，URL `https://guhang123.com/mcp`，Header 名 `Authorization`、值 `Bearer ghk_你的Key`（两处占位符都需要手动输入）。保存后到「我的」确认 `guhang` 绿色开关已开启，再新建任务。
配置见 [`harness/qianwen/mcp.json`](harness/qianwen/mcp.json)。详见 [千问办公接入教程](https://guhang123.com/guides/qianwen-office-a-share-mcp)。

### DeepSeek Harness（DSH）

先进入「插件 → 已安装 → 实验性插件」，打开「连接器」开关（默认关闭）；再进入「连接器 → 添加 MCP 服务器」：传输选 `Streamable HTTP`（不是 `Streamable HTTP (API Key)`），名称 `guhang`，URL `https://guhang123.com/mcp`，Bearer 令牌直接填原始 `ghk_...` Key。保存后点小齿轮「测试连接」，应显示连接成功、共 68 个工具。详见 [DSH 接入教程](https://guhang123.com/guides/deepseek-harness-a-share-mcp)。

### 其他客户端

- **Qoder**：设置 → MCP 管理/服务 → 添加 HTTP（Streamable HTTP）服务，填 URL 与 Authorization 请求头。
- **Trae / CodeBuddy / Kimi / Cursor**：在 MCP 配置文件中加入 `mcpServers`（`url` + `headers`；`type` 以客户端为准）。
- **Claude Code**：`claude mcp add --transport http guhang https://guhang123.com/mcp --header "Authorization: Bearer ghk_你的Key"`
- **Codex**：在 `config.toml` 增加 HTTP MCP 条目并配置 Bearer 头。

## 配置后验证

在对话中先让 Agent 调用：

1. `get_selfcheck` —— 确认连接、权限与有效工具；
2. `get_quote`（`symbols="600519"`）—— 验证行情快照；
3. `get_live_features` —— 盘中实时特征概览（情绪、涨停池特征 Top、封板/开板/回封事件）；`get_intraday_brief` 为盘中摘要场景包。

示例提问（只做数据查询，不要索要买卖建议）：

- “现在盘中谁先封板、开板几次、多久回封、封单多厚？请列事实与 warnings，不要给投资建议。”
- “查 600519 的行情、估值、F10 和最近公告要点。”
- “今天哪些题材涨停家数最多？哪些行业成交额居前？”
- “查询 600519 最近 5 天日线，并说明成交量单位。”

## 仓库结构

- [`skills/guhang/`](skills/guhang/)：可安装 Agent Skill（`SKILL.md` + references）
- [`sdk/js/`](sdk/js/)：零依赖 ESM JS/TS SDK（REST + SSE）
- [`harness/`](harness/)：WorkBuddy / 豆包 / 千问办公 / DSH / Qoder 配置模板
- [`examples/`](examples/)：各客户端接入示例
- [`docs/tools.md`](docs/tools.md)：68 个只读工具概览
- [`docs/free-key.md`](docs/free-key.md)：免费 Key 获取与额度
- [`server.json`](server.json)：官方 MCP Registry 元数据
- `guhang-skill-0.17.0.zip`：Agent Skill 发布包

## 边界与限制

- 仅只读公开市场数据查询；不提供交易、荐股、评级、预测或收益承诺。
- 分钟归档自 2025-01-02 起；L1 快照保留最近 2 个交易日；无 L2 逐笔/委托队列；3 秒采样下开板/回封次数为下界，单档盘口仅近似封单额。
- 缺失数据会在响应 `warnings` / `quality_ok` 中说明，不编造。
- 客户端名称仅作接入示例，商标归各自权利人所有，不代表任何合作、授权或背书关系。
- 更多机器入口：[llms.txt](https://guhang123.com/llms.txt) · [agents.md](https://guhang123.com/agents.md) · [manifest](https://guhang123.com/v1/manifest) · [OpenAPI](https://guhang123.com/v1/openapi.json)

## License

MIT（文档、示例、Agent Skill、SDK）；品牌与商标说明见 [LICENSE](LICENSE)。问题反馈：709041365@qq.com 或 https://guhang123.com/v1/feedback 。
