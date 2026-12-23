// Local self-check against a mock HTTP server: node sdk/js/selfcheck.mjs
import assert from "node:assert/strict";
import http from "node:http";
import { GuhangClient, GuhangError } from "./guhang.mjs";

let ticketSeq = 0;
const tickets = new Map();
let streamConns = 0;
let sawLastEventId = "";

const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (req.method === "POST" && u.pathname === "/v1/stream/ticket") {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const obj = JSON.parse(body || "{}");
      const tk = "t" + ++ticketSeq;
      tickets.set(tk, { path: obj.path, query: obj.query || "" });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ticket: tk, expires_in: 60 }));
    });
    return;
  }
  if (u.pathname === "/v1/stream/quotes") {
    const tk = tickets.get(u.searchParams.get("ticket"));
    tickets.delete(u.searchParams.get("ticket"));
    if (!tk) {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "invalid_ticket", code: "invalid_ticket", hint: "retry" }));
      return;
    }
    streamConns += 1;
    sawLastEventId = req.headers["last-event-id"] || "";
    res.writeHead(200, { "content-type": "text/event-stream" });
    if (streamConns === 1) {
      res.write('id: q:1\nevent: snapshot\ndata: {"seq":1,"rows":[{"code":"sh600519","price":1500}]}\n\n');
      res.write(": ping\n\n");
      res.end();
    } else {
      res.write('id: q:2\nevent: tick\ndata: {"seq":2,"rows":[{"code":"sh600519","price":1501}]}\n\n');
      res.end();
    }
    return;
  }
  if (u.pathname === "/v1/limit") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ trade_date: "20261218", summary: { up: 50, broken: 17, down: 12 } }));
    return;
  }
  if (u.pathname === "/v1/error") {
    res.writeHead(400, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "bad date", code: "bad_date", hint: "YYYYMMDD" }));
    return;
  }
  res.writeHead(404, { "content-type": "application/json" });
  res.end(JSON.stringify({ error: "not found", code: "not_found" }));
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const c = new GuhangClient({ server: `http://127.0.0.1:${port}`, token: "ghk_test_x", retries: 3 });

try {
  const lim = await c.limitStats({ date: "20261218" });
  assert.equal(lim.summary.up, 50);
  assert.equal(lim.trade_date, "20261218");

  let err = null;
  try {
    await c.get("/v1/error");
  } catch (exc) {
    err = exc;
  }
  assert.ok(err instanceof GuhangError && err.status === 400 && err.code === "bad_date" && err.hint === "YYYYMMDD");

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
  console.log("JS SDK SELFCHECK PASS");
} finally {
  server.close();
}
