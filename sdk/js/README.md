# guhang JS/TS SDK

零依赖 ESM（浏览器 / Node ≥ 18），覆盖 JSON API 与 SSE 实时流（自动 ticket + Last-Event-ID 重连）。

## 下载即用（无需包管理器）

从 https://guhang123.com/downloads/ 下载平铺文件（`guhang.mjs`、`guhang.d.ts`、`package.json`、`README.md`、`selfcheck.mjs`，sha256 见 `index.json`）：

```js
import { GuhangClient, GuhangError } from "./guhang.mjs";

const c = new GuhangClient({ server: "https://guhang123.com", token: "ghk_...", retries: 3 });

// REST（GET/HEAD 自动按 429/5xx + Retry-After 重试；POST 默认不重试）
const q = await c.quote("600519,300750");
const lim = await c.limitStats({ date: "20261218" });
const review = await c.dailyReview();
const compactReview = await c.dailyReview("20261218", { compact: true, sections: "limits,market" });
const sheet = await c.stockSheet("600519");
const mins = await c.minutes("600519", { freq: "1min", date: "20261218", limit: 300 }); // 默认 limit=100；单日完整约 241 根请传 limit>=241
const usage = await c.usage();

// 表查询 /v1/query/market：支持日期窗口/批量代码/字段投影/过滤/游标分页
const q = {
  start_date: "20260101", end_date: "20260131",
  codes: ["600519", "000001.SZ"], fields: ["ts_code", "close"], limit: 50,
};
const daily = await c.queryMarket("daily", q);
if (daily.has_more) {
  // cursor 绑定表与过滤指纹：续页必须重复 start_date/end_date/codes 等过滤条件
  const next = await c.queryMarket("daily", { ...q, offset: 0, cursor: daily.next_cursor });
  console.log(next.next_offset, next.next_cursor);
}
// 旧签名仍兼容：c.queryMarket({ table: "daily", date: "20261218" })

// 组合持仓场景包（codes≤100；compact/sections 可选）
const pf = await c.portfolioBrief("600519,000001.SZ", {
  compact: true, sections: "stocks,counts", maxNews: 2,
  newsMinImportance: 1, newsTitleOnly: true, omitSnippet: true,
});

// 盘中当日 OHLCV 聚合（L1 口径）
const intraday = await c.intradayDaily(["600519", "000001.SZ"], { limit: 100, offset: 0 });

// 条件请求（ETag → 304；JSON 端点用 getConditional，zip 用 downloadEod/downloadDataset 带 etag）
const r1 = await c.getConditional("/v1/minutes", { symbol: "600519", date: "20261218", limit: 60 });
const r2 = await c.getConditional("/v1/minutes", { symbol: "600519", date: "20261218", limit: 60 }, r1.etag);
const d1 = await c.downloadEod("20261218", { etag: "" });
const d2 = await c.downloadEod("20261218", { etag: d1.etag });
// r2.notModified / d2.notModified === true 时不重复下载

// SSE：浏览器/Node 用 AbortController 取消；onHeartbeat 可观察 15s 心跳
const ctrl = new AbortController();
for await (const ev of c.streamQuotes("600519,000001", {
  signal: ctrl.signal,
  onHeartbeat: (line) => console.log("hb", line),
})) {
  console.log(ev.id, ev.event, ev.data);
  if (ev.event === "tick") ctrl.abort();
}

// 高频断线重连可用会话票（stream 自动签发一次 600s 会话票；首连接已计费，后续无回放的
// 新连接按次计重查询，命中服务端回放缓存的 Last-Event-ID 重连免扣且不占票次数，每 key 每 60 秒最多 3 次）
for await (const ev of c.stream("/v1/stream/quotes", { symbols: "600519" }, {
  ticketMode: "session", // 或 reuseTicket: true；默认每次连接签发 60s 一次性票并在换票时计费
  retries: 3,
})) {
  console.log(ev.id, ev.event, ev.data);
  break;
}

// 全市场帧可用 fields 投影缩小体积
for await (const ev of c.streamFull({ fields: "code,price,pct,amount" })) {
  console.log(ev.data.cols, ev.data.rows.length);
  break;
}
```

错误统一为 `GuhangError`，包含 `status/code/hint/requestId/docUrl/retryAfter/rateLimit/nextAction/quota/upgrade/upgradeRequired/upgradeUrl/param/allowed/suggestedTool/details`（并保留 `request_id`/`retry_after`/`next_action`/`suggested_tool` 下划线别名）。

## SSE 事件结构

- `streamQuotes`：`snapshot`（首次全量）/`tick`（变化行，`data.rows`）/`error`
- `streamMarket`：`snapshot`/`market`，`data.market`
- `streamEvents`：`snapshot`/`news`/`openwin`/`limit_seal`/`limit_open`/`limit_reseal`/`surge`
- `streamFull`：`frame`，`data.cols` 与 `data.rows` 为平行数组；可传 `fields` 投影列
- 场景包 `dailyReview`/`limitLadder`/`stockSheet`/`morningBrief`/`themeRadar`/`sectorPack`/`eventPack` 均支持 `compact`/`sections` 参数
- `intradayDaily` 支持 `intradayDaily(codes, { limit, offset })` 或 `intradayDaily({ codes, limit, offset })`
- 心跳是 SSE 注释行（`: ping <ISO>`），SDK 不 yield，但会回调 `onHeartbeat` 并重置重连计数（代码已同步）

## 自检（本地 mock server，无需联网）

在下载目录（与 `guhang.mjs` 同级）执行：

```bash
node selfcheck.mjs
```

也可参照本文件参考：[Agent Guide](https://guhang123.com/v1/agent-guide.md) · [llms.txt](https://guhang123.com/llms.txt)
