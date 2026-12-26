# 场景包（一次拿全上下文）

所有场景包返回统一信封：{pack, pack_version, date, date_format, as_of, freshness_s, quality_ok, quality_summary, quality_scope, warnings[], snapshot_id, snapshot_replayable, units, components[], count, data}；缺失数据为 null 并写入 warnings，不伪造。quality_ok=true 表示与包 scope 相关的平台质量自检无 fail；warn（如历史分钟归档缺口/盘中时效提示）仍保留在 warnings，不阻断当前包数据但请阅读；quality_summary 为全量 13 项质量巡检的 ok/warn/fail 计数，quality_scope 说明本次判定范围，count 为列表/子项条数；completeness_ok 表示该包内部各子块是否返回且日期一致（盘中常为 false，见 data.completeness.missing）。snapshot_id 是内容指纹：管理员存档后的快照可用 GET /v1/snapshots/{id} 回放（未存档返回 404，snapshot_replayable=false）。

| pack | REST 端点 | MCP 工具 | 参数 | 说明 |
|---|---|---|---|---|
| `review.daily` | `/v1/packs/review` | `get_daily_review` | date=YYYYMMDD(可选；默认今日，盘中 limits 用 l1 近似，盘后切换为日频口径), compact=true（MCP 默认 true；精简列表/说明以适配 16KB，REST 默认 false）, sections=market,limits,indices,themes,lhb,moneyflow_top,calendar（可选，只取指定块） | 每日复盘完整上下文（市场/涨停/梯队/题材/龙虎榜/资金流/日历） |
| `limit.ladder` | `/v1/packs/limit-ladder` | `get_limit_ladder` | date=YYYYMMDD(可选), limit<=300, compact=true（仅核心字段；MCP 默认 true，REST 默认 false）, sections=summary,ups,broken,downs,ladder,promotion,yesterday_premium 等（可选，按 data 顶层键过滤；响应含 available_sections/sections_meta） | 连板梯队/晋级率/昨日涨停溢价/涨停原因 |
| `portfolio.brief` | `/v1/packs/portfolio` | `get_portfolio_brief` | codes=600519,000001（必填，REST 最多 100 只；MCP get_portfolio_brief 每次最多 20 只，超出请分批）, date=YYYYMMDD(可选), news_hours=24, limit<=100, offset=0..10000（compact 每页最多 min(10, limit) 只，响应 has_more/next_offset/next_codes）, compact=true（REST 默认 false、MCP 默认 true；quote 精简/去 snippet/digest/空块省略，默认 news≤1/公告≤3/事件≤2，news 标题≤40字，默认仅标题匹配）, sections=stocks,counts,missing,market_state 等（可选，按 data 顶层键过滤；响应含 available_sections/sections_meta）, max_news=-1..100（0=关闭新闻；默认 compact=1、常规=limit；需要多条可传 2）, max_announcements=-1..100（0=关闭公告）, max_events=-1..100（0=关闭事件）, omit_snippet=true, news_min_importance=0..10（推荐配合 compact 用 1）, news_title_only=true\|false（省略时 compact 默认 true；显式 false 恢复标题+摘要匹配；推荐 compact=true&max_news=2&news_min_importance=1&news_title_only=1） | 组合持仓批量场景包：多只股票行情快照+公告+相关新闻+盘中事件；compact 适合 18–50 只一包读完 |
| `stock.sheet` | `/v1/packs/stock/{code}` | `get_stock_sheet` | symbol=600519\|600519.SH\|sh600519（MCP 仅用 symbol；REST 路径参数为 code；不支持 date，date 为最新日线日、quote 为实时）, compact=true（MCP 默认 true；精简列表/F10/说明以适配 16KB）, sections=quote,f10,news,...（可选，按 data 顶层键过滤） | 个股一页纸 |
| `morning.brief` | `/v1/packs/morning` | `get_morning_brief` | compact=true（MCP 默认 true；精简列表/说明以适配 16KB）, sections=yesterday,auction,auction_snapshot,news,calendar（可选） | 盘前竞价数据摘要（昨日涨停股列表/竞价/首帧快照/新闻/日历；不支持 date；响应字段 brief_mode=pre_open\|intraday\|after_close 表示调用时点） |
| `theme.radar` | `/v1/packs/theme` | `get_theme_radar` | date=YYYYMMDD(可选；默认最近可用交易日，题材日线通常盘后入库), limit<=100, offset<=50000, compact=true（MCP 默认 true、REST 默认 false；精简列表/说明并附 truncation 提示）, sections=top_themes,limit_industries,theme_members,hot_stocks,limit_up_leaders 等（可选） | 题材统计（题材涨幅与涨停家数排行/成分股统计） |
| `micro.overview` | `/v1/packs/micro` | `get_micro_overview` | date=YYYYMMDD(可选), top<=10, event_limit<=100, board_type=all\|industry\|theme, symbols=600519,000001（最多 20 只，Free 最多 5 只）, brief=true（紧凑视图 top≤3/events≤10/曲线裁剪，约 6-7KB，适合 16KB 工具返回上限） | 当日微观总览：大盘涨跌/成交额/涨速、881 行业与 885/886 题材涨幅/涨速/涨停家数、轮动快照、个股涨速榜、可选自选股、封板/开板/尾盘封板/封板失败/急拉/急跌事件与成交额曲线 |
| `intraday.brief` | `/v1/packs/intraday` | `get_intraday_brief` | date=YYYYMMDD(可选) | 盘中实时特征摘要（情绪+涨停池特征+事件+题材；无样本回退盘后口径+warnings） |
| `sector.strength` | `/v1/packs/sector` | `get_sector_pack` | date=YYYYMMDD(可选), limit<=100, compact=true（MCP 默认 true、REST 默认 false；精简列表/说明并附 truncation 提示）, sections=industries,top_themes,limit_industries,leaders 等（可选） | 行业/概念统计：行业涨跌/成交额/封板、题材排行与涨停家数统计 |
| `events.weekly` | `/v1/packs/events` | `get_event_pack` | date=YYYYMMDD(可选), days<=60, limit<=200, compact=true（MCP 默认 true；前 12 条+精简说明）, sections=items,by_type,totals_by_type（可选） | 公告/预告/快报/分红/研报事件流 |

常见陷阱：
- 盘后数据入库有时间窗（如 limit_daily_stats 约 17:05-19:30，SLA 19:30；特征官方校准 19:45/20:15/21:15）；盘中 review 的涨停口径用 l1.day_state 近似，并在 `warnings`/`date_note` 标注；
- `quality_ok=true` 表示与包 scope 相关的平台质量自检无 fail；`warnings` 仍可能含非阻断告警（历史分钟归档缺口、盘中口径、缺失子块说明等），必须阅读；
- `has_more=true` 表示列表被截断，按 `has_more_note` 缩小范围或下钻 `query_market`；不要假设默认页即全量；
- `snapshot_id` 为内容指纹；管理员存档后的快照可回放（`GET /v1/snapshots/{id}`），未存档返回 404。
