# 错误码与自愈

| code | HTTP | 触发 | 自愈 hint |
|---|---|---|---|
| `unauthorized` | 401 | 缺少/无效/过期/被吊销的 API Key | 请求头加 Authorization: Bearer <ghk_...>；检查 key 是否被 revoke 或过期 |
| `invalid_ticket` | 401 | SSE ticket 已使用/过期/与 path+query 不匹配/伪造 | 重新 POST /v1/stream/ticket（60 秒一次性，绑定 path+query） |
| `forbidden_scope` | 403 | key 的 scopes 不包含该接口/工具所需权限 | 查看错误 hint 中缺失的 scope（read:l1/market/news/f10/meta）；换用具备该权限的 Key，或查看 /pricing#lead 了解套餐权限 |
| `rate_limited` | 429 | 超过 rpm 或日配额 | 读取 Retry-After 秒后再试；降低 limit / 减少并发；或查看 /pricing#lead 升级套餐 |
| `heavy_rate_limited` | 429 | 超过重查询独立限流（场景包 / 分钟线归档 / 大结果导出 / 大 limit / 大时间窗 / SSE / 内容检索） | 读取 Retry-After 与 X-Heavy-RateLimit-* 头；降低 limit/时间窗、缩小查询范围或稍后重试 |
| `busy` | 503 | 缓存装载繁忙或数据库连接池短暂过载 | 读取 Retry-After 后重试；降低并发/缩小查询范围 |
| `bad_date` | 400 | date 不是 8 位 YYYYMMDD | 改为 YYYYMMDD，例如 20261218（不要带横线） |
| `bad_symbol` | 400 | 代码格式无法识别 | 股票示例 600519 / 600519.SH / sh600519；特色指数示例 883957 / 883957.CI |
| `bad_request` | 400 | 参数缺失/格式非法/超范围（表名/枚举/limit/days/offset 等） | 按 hint 修正参数；表名只允许 [a-z0-9_]；越界参数不再静默截断而是返回 400 |
| `not_found` | 404 | 表不存在 / 该日期无数据（可能非交易日或尚未聚合） | 调用 /v1/meta/freshness 查看 trade_date 与最新数据日期；非交易日换最近交易日 |
| `method_not_allowed` | 405 | 路径不支持该 HTTP 方法 | 数据查询端点均为 GET；POST 仅用于 /v1/stream/ticket、/v1/feedback、/v1/register/* 等少量入口与 /mcp |
| `unsupported_media_type` | 415 | POST /v1/stream/ticket 或 POST /mcp 携带的 Content-Type 非 application/json（缺省 Content-Type 时按 application/json 处理） | 发送 header Content-Type: application/json |
| `payload_too_large` | 413 | 请求体超过 2MB 上限（统一返回错误信封） | 减小 JSON body；/mcp 超过 2MB 返回 JSON-RPC 413 |
| `query_timeout` | 504 | query_market 查询超过 5s statement_timeout | 缩小 date/code 范围、降低 limit，或改用 /v1/day\|/v1/quote\|/v1/limit 等专用端点 |
| `internal_error` | 500 | 平台内部异常（会带 request_id） | 稍后重试并保留 request_id 反馈给管理员；先查 /v1/status |
| `consent_required` | 400 | 注册/验证未同意协议或 policy_version 不匹配 | 先 GET /v1/register/policy 取 consent_version，再传 agree=true 与 policy_version=consent_version |
| `password_invalid/password_weak` | 400 | 注册密码格式/长度/强度不符合要求 | 设置 8–64 位且同时包含字母和数字的密码，且不要与手机号相同 |
| `code_invalid/code_expired` | 400 | 短信验证码错误、不存在、已使用或已过期（5 分钟有效） | 重新 POST /v1/register/send-code 获取新验证码（同号 60 秒 1 次） |
| `account_exists` | 409 | 该手机号已注册 | 请到 /me 使用密码登录，或通过忘记密码用手机号验证码重置密码 |
| `sms_cooldown` | 429 | 验证码发送过于频繁或达到手机号/IP/全局日上限 | 读取 Retry-After 后再试；同号 60 秒 1 次、每日 5 次，同 IP 每日 20 次 |
| `sms_not_configured` | 503 | 短信服务未配置或暂不可用 | 改用邮件联系 709041365@qq.com 或稍后重试 |
| `feature_locked` | 403 | 当前套餐未包含该能力（SSE/完整特征/批量导出/快照回放等） | 查看 /v1/register/policy 与 /pricing 了解 Pro/Team 能力 |
| `too_many_streams` | 429 | SSE 并发连接数超过当前套餐上限 | 关闭空闲连接后重试；Free 不含 SSE，Pro 2 / Team 10 / 机构 30 |
| `too_many_full_streams` | 429 | 全市场 /v1/stream/full 每账号全局并发超过 2 条 | 关闭多余 full 连接，改用 /v1/stream/events 或 /v1/stream/market 聚合流 |
| `demo_rate_limited` | 429 | 匿名体验接口超过每 IP 12 次/分钟或 200 次/日 | 读取 Retry-After 后重试；注册免费 API Key 可继续使用（首 30 天 Pro 体验，之后 Free 入门） |
| `bad_phone` | 400 | 手机号格式不正确 | 填写 11 位中国大陆手机号（如 13800138000） |
| `csrf_invalid` | 403 | 跨站请求或缺少 CSRF 令牌 | 从官网同源页面提交；不要从第三方页面直接 POST |
