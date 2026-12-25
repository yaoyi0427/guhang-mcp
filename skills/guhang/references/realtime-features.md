# 盘中实时特征（封板生命周期 / 情绪 / 题材联动）

特征由 3 秒 L1 快照状态机生成，写入 `l1.seal_state` / `l1.feature_snapshot` / `l1.limit_event`；
无盘中样本时明确回退盘后官方口径并在 `basis`/`warnings` 标注，不伪造。

| 需求 | REST | MCP | scope |
|---|---|---|---|
| 实时特征概览（主入口） | `GET https://guhang123.com/v1/features/live?limit=20` | `get_live_features` | read:l1 |
| 涨停池特征（首封/开板/回封/封单/回撤/序位） | `GET https://guhang123.com/v1/features/board`（`compact=true` 仅核心列） | `get_limit_live` | read:l1 |
| 单票特征卡 | `GET https://guhang123.com/v1/features/stock/600519` | - | read:l1 |
| 情绪日序列 + 盘中近似 | `GET https://guhang123.com/v1/features/sentiment?days=20` | `get_sentiment_live` | read:l1 |
| 事件时间线（长期保留） | `GET https://guhang123.com/v1/features/events` | `get_feature_events` | read:l1 |
| 题材/行业联动 | `GET https://guhang123.com/v1/features/theme` | `get_sector_linkage` | read:market |
| 盘中特征摘要包 | `GET https://guhang123.com/v1/packs/intraday` | `get_intraday_brief` | read:market+read:l1 |
| 特征字典/公式/局限 | `GET https://guhang123.com/v1/features` | `get_feature_dict` | public |

20 个特征的口径与局限以 `GET https://guhang123.com/v1/features` 为准。Free 入门版含 8 个基础特征与近 3 日摘要；
深度历史、完整事件线与 SSE/Webhook 见 `https://guhang123.com/pricing`。所有输出仅为事实与证据，不含预测、评级或买卖建议。
