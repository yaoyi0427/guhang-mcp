// Local self-check against a mock HTTP server: node sdk/js/selfcheck.mjs
import assert from "node:assert/strict";
import http from "node:http";
import { GuhangClient, GuhangError } from "./guhang.mjs";

let ticketSeq = 0;
const tickets = new Map();
const ticketRequests = [];
const usedTickets = [];
let streamConns = 0;
let sawLastEventId = "";
let flakyPostHits = 0;
let marketAuthAttempts = 0;

function echoOf(u) {
  return Object.fromEntries([...u.searchParams.entries()]);
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (req.method === "POST" && u.pathname === "/v1/flaky-post") {
    req.resume();
    req.on("end", () => {
      flakyPostHits += 1;
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "busy", code: "busy", next_action: "retry_with_backoff" }));
    });
    return;
  }
  if (req.method === "POST" && u.pathname === "/v1/stream/ticket") {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const obj = JSON.parse(body || "{}");
      ticketRequests.push(obj);
      const tk = "t" + ++ticketSeq;
      const reusable = obj.mode === "session" || obj.reuse === true;
      const saved = { path: obj.path, query: obj.query || "", reusable, uses: 0 };
      tickets.set(tk, saved);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        ticket: tk,
        expires_in: reusable ? 600 : 60,
        reusable,
        path: saved.path,
        query: saved.query,
      }));
    });
    return;
  }
  if (u.pathname === "/v1/stream/market") {
    marketAuthAttempts += 1;
    res.writeHead(401, { "content-type": "application/json" });
    res.end(JSON.stringify({
      error: "invalid_ticket", code: "invalid_ticket", hint: "bad ticket",
      next_action: "fix_credentials",
    }));
    return;
  }
  if (u.pathname === "/v1/stream/quotes" || u.pathname === "/v1/stream/full") {
    const tid = u.searchParams.get("ticket") || "";
    usedTickets.push(tid);
    const tk = tickets.get(tid);
    let ok = false;
    if (tk) {
      if (tk.reusable) {
        tk.uses += 1;
        ok = tk.uses <= 10;
      } else {
        tickets.delete(tid);
        ok = true;
      }
    }
    if (!ok) {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({
        error: "invalid_ticket", code: "invalid_ticket", hint: "retry",
        next_action: "retry_later", retry_after: 1,
      }));
      return;
    }
    streamConns += 1;
    sawLastEventId = req.headers["last-event-id"] || "";
    res.writeHead(200, { "content-type": "text/event-stream" });
    if (u.pathname === "/v1/stream/full") {
      const fields = u.searchParams.get("fields") || "";
      res.write('id: f:1\nevent: frame\ndata: {"seq":1,"cols":["code","price"],'
        + `"rows":[["sh600519",1500]],"echo":${JSON.stringify(fields)}}\n\n`);
      res.end();
      return;
    }
    if (streamConns === 1) {
      res.write('id: q:1\nevent: snapshot\ndata: {"seq":1,"rows":[{"code":"sh600519","price":1500}]}\n\n');
      res.write(": ping\n\n");
      res.end();
    } else {
      res.write(`id: q:${streamConns}\nevent: tick\ndata: {"seq":${streamConns},`
        + `"rows":[{"code":"sh600519","price":${1500 + streamConns - 1}}]}\n\n`);
      res.end();
    }
    return;
  }
  if (u.pathname === "/v1/limit") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      trade_date: "20261218",
      summary: { up: 50, broken: 17, down: 12 },
      echo: echoOf(u),
    }));
    return;
  }
  if (u.pathname === "/v1/query/market") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      table: u.searchParams.get("table"),
      echo: echoOf(u),
      rows: [{ ts_code: "600519.SH", close: 1500 }],
      has_more: true,
      next_offset: 5,
      next_cursor: "cur-2",
    }));
    return;
  }
  if (u.pathname === "/v1/packs/portfolio") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ pack: "portfolio.brief", echo: echoOf(u) }));
    return;
  }
  if (u.pathname === "/v1/packs/review") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ pack: "review.daily", echo: echoOf(u) }));
    return;
  }
  if (u.pathname === "/v1/intraday/daily") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ count: 1, echo: echoOf(u) }));
    return;
  }
  if (u.pathname === "/v1/error") {
    res.writeHead(400, { "content-type": "application/json", "x-request-id": "rid-hdr" });
    res.end(JSON.stringify({
      error: "bad date",
      code: "bad_date",
      hint: "YYYYMMDD",
      request_id: "rid-1",
      doc_url: "https://guhang123.com/v1/agent-guide.md",
      next_action: "fix_parameters",
      retry_after: 3,
      quota: { normal: { limit: 10, remaining: 0, day_limit: 60, day_remaining: 0 } },
      upgrade_required: true,
      upgrade_url: "https://guhang123.com/pricing#lead",
      upgrade: { reason: "rate_limited", current_tier: "free", plan_needed: "pro" },
      param: "date",
      allowed: ["YYYYMMDD"],
      suggested_tool: "get_market",
      details: { field: "date" },
    }));
    return;
  }
  if (u.pathname === "/v1/error-headers") {
    res.writeHead(503, {
      "content-type": "application/json",
      "retry-after": "4",
      "x-request-id": "rid-hdr",
    });
    res.end(JSON.stringify({ error: "busy", code: "busy", next_action: "retry_with_backoff" }));
    return;
  }
  res.writeHead(404, { "content-type": "application/json" });
  res.end(JSON.stringify({ error: "not found", code: "not_found" }));
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const c = new GuhangClient({ server: `http://127.0.0.1:${port}`, token: "ghk_test_x", retries: 3 });

try {
  const lim = await c.limitStats({
    date: "20261218", limit: 5, offset: 0, compact: true, parts: "ups,broken,downs",
    fields: "security_code,name",
  });
  assert.equal(lim.summary.up, 50);
  assert.equal(lim.trade_date, "20261218");
  assert.equal(lim.echo.limit, "5");
  assert.equal(lim.echo.compact, "true");
  assert.equal(lim.echo.parts, "ups,broken,downs");
  assert.equal(lim.echo.fields, "security_code,name");

  // Error envelope: new fields preserved alongside legacy ones.
  let err = null;
  try {
    await c.get("/v1/error");
  } catch (exc) {
    err = exc;
  }
  assert.ok(err instanceof GuhangError && err.status === 400 && err.code === "bad_date" && err.hint === "YYYYMMDD");
  assert.equal(err.requestId, "rid-1");
  assert.equal(err.request_id, "rid-1");
  assert.equal(err.nextAction, "fix_parameters");
  assert.equal(err.next_action, "fix_parameters");
  assert.equal(err.retryAfter, 3);
  assert.equal(err.retry_after, 3);
  assert.equal(err.quota.normal.limit, 10);
  assert.equal(err.upgrade.reason, "rate_limited");
  assert.equal(err.upgradeRequired, true);
  assert.equal(err.upgradeUrl, "https://guhang123.com/pricing#lead");
  assert.ok(err.docUrl.includes("agent-guide"));
  assert.equal(err.param, "date");
  assert.deepEqual(err.allowed, ["YYYYMMDD"]);
  assert.equal(err.suggestedTool, "get_market");
  assert.equal(err.suggested_tool, "get_market");
  assert.deepEqual(err.details, { field: "date" });

  // POST must not be retried automatically even with retries=3.
  let postErr = null;
  try {
    await c.request("POST", "/v1/flaky-post", { body: { x: 1 } });
  } catch (exc) {
    postErr = exc;
  }
  assert.ok(postErr instanceof GuhangError && postErr.status === 503);
  assert.equal(flakyPostHits, 1);

  // Retry-After header + request id header fallback (retries:0 keeps the 503 fast).
  const cNoRetry = new GuhangClient({ server: `http://127.0.0.1:${port}`, token: "ghk_test_x", retries: 0 });
  let err2 = null;
  try {
    await cNoRetry.request("GET", "/v1/error-headers");
  } catch (exc) {
    err2 = exc;
  }
  assert.ok(err2 instanceof GuhangError && err2.status === 503 && err2.code === "busy");
  assert.equal(err2.retryAfter, 4);
  assert.equal(err2.requestId, "rid-hdr");
  assert.equal(err2.nextAction, "retry_with_backoff");

  // queryMarket: legacy object signature and new (table, opts) signature.
  const qmOld = await c.queryMarket({ table: "daily", date: "20261218", limit: 5 });
  assert.equal(qmOld.echo.table, "daily");
  assert.equal(qmOld.echo.date, "20261218");
  assert.equal(qmOld.echo.limit, "5");
  const qm = await c.queryMarket("daily", {
    start_date: "20260101",
    end_date: "20260131",
    filter: "close>10",
    codes: ["600519", "000001.SZ"],
    fields: ["ts_code", "close"],
    cursor: "cur-1",
    limit: 5,
    offset: 10,
  });
  assert.equal(qm.echo.table, "daily");
  assert.equal(qm.echo.start_date, "20260101");
  assert.equal(qm.echo.end_date, "20260131");
  assert.equal(qm.echo.filter, "close>10");
  assert.equal(qm.echo.codes, "600519,000001.SZ");
  assert.equal(qm.echo.fields, "ts_code,close");
  assert.equal(qm.echo.cursor, "cur-1");
  assert.equal(qm.echo.offset, "10");
  assert.equal(qm.has_more, true);
  assert.equal(qm.next_offset, 5);
  assert.equal(qm.next_cursor, "cur-2");

  // Portfolio brief (new pack helper) + pack compact/sections.
  const pf = await c.portfolioBrief("600519,000001.SZ", {
    date: "20261224",
    compact: true,
    sections: "stocks,counts",
    maxNews: 2,
    maxAnnouncements: 1,
    maxEvents: 1,
    omitSnippet: true,
    newsMinImportance: 1,
    newsTitleOnly: true,
    offset: 5,
  });
  assert.equal(pf.echo.codes, "600519,000001.SZ");
  assert.equal(pf.echo.compact, "true");
  assert.equal(pf.echo.sections, "stocks,counts");
  assert.equal(pf.echo.max_news, "2");
  assert.equal(pf.echo.max_announcements, "1");
  assert.equal(pf.echo.max_events, "1");
  assert.equal(pf.echo.omit_snippet, "true");
  assert.equal(pf.echo.news_min_importance, "1");
  assert.equal(pf.echo.news_title_only, "true");
  assert.equal(pf.echo.offset, "5");
  const pf2 = await c.portfolioBrief(["600519"], { compact: false, news_title_only: false });
  assert.equal(pf2.echo.codes, "600519");
  assert.equal(pf2.echo.news_title_only, "false");
  assert.equal(pf2.echo.compact, undefined);

  const dr = await c.dailyReview("20261224", { compact: true, sections: "limits" });
  assert.equal(dr.echo.date, "20261224");
  assert.equal(dr.echo.compact, "true");
  assert.equal(dr.echo.sections, "limits");

  // Intraday daily: array codes + opts, and opts-object signature.
  const id1 = await c.intradayDaily(["600519", "000001.SZ"], { limit: 50, offset: 10 });
  assert.equal(id1.echo.codes, "600519,000001.SZ");
  assert.equal(id1.echo.limit, "50");
  assert.equal(id1.echo.offset, "10");
  const id2 = await c.intradayDaily({ codes: "600519", limit: 20, offset: 0 });
  assert.equal(id2.echo.codes, "600519");
  assert.equal(id2.echo.limit, "20");

  // Ticket: legacy body unchanged; session/reuse opt-in fields forwarded.
  const tkLegacy = await c.ticket("/v1/stream/quotes", "symbols=600519");
  assert.equal(tkLegacy.reusable, false);
  const legacyBody = ticketRequests[ticketRequests.length - 1];
  assert.deepEqual(Object.keys(legacyBody).sort(), ["path", "query"]);
  const tkSession = await c.ticket("/v1/stream/quotes", "symbols=600519", { mode: "session" });
  assert.equal(tkSession.reusable, true);
  assert.equal(tkSession.expires_in, 600);
  assert.equal(ticketRequests[ticketRequests.length - 1].mode, "session");
  const tkReuse = await c.ticket("/v1/stream/quotes", { query: "symbols=600519", reuse: true });
  assert.equal(tkReuse.reusable, true);
  assert.equal(ticketRequests[ticketRequests.length - 1].reuse, true);

  // Default stream behaviour: one-time ticket per connection + Last-Event-ID reconnect.
  const beforeDefault = ticketRequests.length;
  const events = [];
  for await (const ev of c.streamQuotes("600519", { retries: 2 })) {
    events.push(ev);
    if (events.length >= 2) break;
  }
  assert.equal(events.length, 2);
  assert.equal(events[0].event, "snapshot");
  assert.equal(events[0].id, "q:1");
  assert.equal(events[0].data.rows[0].price, 1500);
  assert.equal(events[1].event, "tick");
  assert.equal(events[1].id, "q:2");
  assert.equal(events[1].data.rows[0].price, 1501);
  assert.equal(sawLastEventId, "q:1");
  assert.ok(streamConns >= 2);
  const defaultTicketReqs = ticketRequests.slice(beforeDefault);
  assert.equal(defaultTicketReqs.length, 2);
  assert.ok(defaultTicketReqs.every((b) => b.mode === undefined && b.query === "symbols=600519"));

  // Session stream: one reusable ticket reused across reconnects.
  const beforeSession = ticketRequests.length;
  const usedBefore = usedTickets.length;
  const sessionEvents = [];
  for await (const ev of c.streamQuotes("600519", { retries: 2, ticketMode: "session" })) {
    sessionEvents.push(ev);
    if (sessionEvents.length >= 2) break;
  }
  assert.equal(sessionEvents.length, 2);
  const sessionTicketReqs = ticketRequests.slice(beforeSession);
  assert.equal(sessionTicketReqs.length, 1);
  assert.equal(sessionTicketReqs[0].mode, "session");
  const sessionUsed = usedTickets.slice(usedBefore);
  assert.equal(sessionUsed.length, 2);
  assert.equal(sessionUsed[0], sessionUsed[1]);
  assert.ok(sessionUsed[0].startsWith("t"));

  // streamFull forwards fields projection.
  const fullEvents = [];
  for await (const ev of c.streamFull({ fields: "code,price", retries: 0 })) {
    fullEvents.push(ev);
    if (fullEvents.length >= 1) break;
  }
  assert.equal(fullEvents.length, 1);
  assert.equal(fullEvents[0].event, "frame");
  assert.equal(fullEvents[0].data.echo, "code,price");

  // Session stream must not loop forever refreshing tickets on persistent 401.
  let mErr = null;
  try {
    for await (const _ev of c.streamMarket({ ticketMode: "session", retries: 0 })) {
      // no events expected
    }
  } catch (exc) {
    mErr = exc;
  }
  assert.ok(mErr instanceof GuhangError && mErr.status === 401);
  assert.ok(marketAuthAttempts <= 2, `401 ticket refresh loop: ${marketAuthAttempts}`);

  console.log("JS SDK SELFCHECK PASS");
} finally {
  server.close();
  if (typeof server.closeAllConnections === "function") server.closeAllConnections();
}
