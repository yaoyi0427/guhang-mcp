// Guhang JS/TS SDK — zero-dependency ESM (browser + Node >= 18).
// Docs: https://guhang123.com/v1/agent-guide.md · JavaScript SDK is served with CORS + text/javascript.

const STREAM_PATHS = new Set(["/v1/stream/quotes", "/v1/stream/market", "/v1/stream/events",
  "/v1/stream/full"]);

export class GuhangError extends Error {
  constructor(status, message, code = "", hint = "", extra = {}) {
    super(status ? `HTTP ${status}: ${message}` : message);
    this.name = "GuhangError";
    this.status = status;
    this.code = code;
    this.hint = hint;
    this.detail = message;
    this.requestId = extra.requestId || "";
    this.request_id = this.requestId;
    this.docUrl = extra.docUrl || "";
    this.retryAfter = extra.retryAfter ?? null;
    this.retry_after = this.retryAfter;
    this.rateLimit = extra.rateLimit || {};
    this.nextAction = extra.nextAction || "";
    this.next_action = this.nextAction;
    this.quota = extra.quota || {};
    this.upgrade = extra.upgrade || {};
    this.upgradeRequired = Boolean(extra.upgradeRequired);
    this.upgradeUrl = extra.upgradeUrl || "";
    this.param = extra.param ?? null;
    this.allowed = extra.allowed ?? null;
    this.suggestedTool = extra.suggestedTool || "";
    this.suggested_tool = this.suggestedTool;
    this.details = extra.details ?? null;
  }
}

function cleanParams(params = {}) {
  const out = [];
  for (const [k, v] of Object.entries(params || {})) {
    if (v === null || v === undefined || v === "") continue;
    out.push([String(k), String(v)]);
  }
  return out;
}

function joinCodes(v) {
  return Array.isArray(v) ? v.join(",") : v;
}

function packFilters(compact, sections) {
  const p = {};
  if (compact !== null && compact !== undefined) p.compact = compact ? "true" : "false";
  if (sections) p.sections = sections;
  return p;
}

export function canonQuery(params = {}) {
  const items = cleanParams(params).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1));
  return items.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v).replace(/%20/g, "+")}`).join("&");
}

function sleep(ms, signal = null) {
  return new Promise((resolve) => {
    if (signal && signal.aborted) {
      resolve();
      return;
    }
    const finish = () => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    if (signal) signal.addEventListener("abort", finish, { once: true });
  });
}

function parseEvent(eid, event, data) {
  const raw = data.join("\n");
  let parsed = raw;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // keep raw text
  }
  return { event: event || "message", data: parsed, id: eid || "" };
}

function headerMeta(resp) {
  const h = resp.headers;
  const rateLimit = {};
  for (const prefix of ["x-ratelimit", "x-heavy-ratelimit"]) {
    for (const name of ["limit", "remaining", "reset", "day-limit", "day-remaining"]) {
      const v = h.get(`${prefix}-${name}`);
      if (v !== null) rateLimit[`${prefix}-${name}`] = v;
    }
  }
  const ra = h.get("retry-after");
  const raNum = ra !== null && ra !== "" && Number.isFinite(Number(ra)) ? Number(ra) : null;
  return {
    requestId: h.get("x-request-id") || "",
    retryAfter: raNum,
    rateLimit,
  };
}

export class GuhangClient {
  constructor({ server, token = "", fetchImpl = null, retries = 3, timeoutMs = 30000 } = {}) {
    if (!server) throw new Error("server is required");
    this.server = String(server).replace(/\/+$/, "");
    this.token = token;
    this.fetchImpl = fetchImpl || ((...args) => fetch(...args));
    this.retries = retries;
    this.timeoutMs = timeoutMs;
  }

  async _raw(method, path, { params = {}, body = null, headers = {}, signal = null, timeoutMs = this.timeoutMs } = {}) {
    const qs = canonQuery(params);
    const url = this.server + path + (qs ? "?" + qs : "");
    const hdrs = { Accept: "application/json", "User-Agent": "guhang-js-sdk", ...headers };
    if (this.token) hdrs.Authorization = `Bearer ${this.token}`;
    let payload;
    if (body !== null) {
      payload = JSON.stringify(body);
      hdrs["Content-Type"] = "application/json";
    }
    let timer = null;
    const ctrl = new AbortController();
    const onAbort = () => ctrl.abort();
    if (signal) {
      if (signal.aborted) ctrl.abort();
      else signal.addEventListener("abort", onAbort, { once: true });
    }
    timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      return await this.fetchImpl(url, { method, headers: hdrs, body: payload, signal: ctrl.signal });
    } finally {
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
    }
  }

  static async _toError(resp) {
    let text = "";
    try {
      text = await resp.text();
    } catch {
      // ignore
    }
    let obj = null;
    try {
      obj = JSON.parse(text);
    } catch {
      obj = null;
    }
    const body = obj && typeof obj === "object" ? obj : {};
    const meta = headerMeta(resp);
    const msg = body.error ? body.error : text.slice(0, 200);
    let retryAfter = meta.retryAfter;
    const bodyRa = body.retry_after;
    if (retryAfter === null && bodyRa !== null && bodyRa !== undefined && bodyRa !== ""
        && Number.isFinite(Number(bodyRa))) {
      retryAfter = Number(bodyRa);
    }
    return new GuhangError(resp.status, msg, body.code || "", body.hint || "", {
      requestId: body.request_id || meta.requestId,
      docUrl: body.doc_url || "",
      retryAfter,
      rateLimit: meta.rateLimit,
      nextAction: body.next_action || "",
      quota: body.quota && typeof body.quota === "object" ? body.quota : {},
      upgrade: body.upgrade && typeof body.upgrade === "object" ? body.upgrade : {},
      upgradeRequired: Boolean(body.upgrade_required),
      upgradeUrl: body.upgrade_url || "",
      param: typeof body.param === "string" ? body.param : null,
      allowed: body.allowed ?? null,
      suggestedTool: body.suggested_tool || "",
      details: body.details ?? null,
    });
  }

  async _rawWithRetry(method, path, opts = {}) {
    const { signal = null } = opts;
    const m = method.toUpperCase();
    const retryable = m === "GET" || m === "HEAD" || opts.retry === true;
    const maxRetry = retryable ? Math.max(0, Number(this.retries) || 0) : 0;
    for (let attempt = 0; ; attempt += 1) {
      let resp = null;
      let netErr = null;
      try {
        resp = await this._raw(method, path, opts);
      } catch (exc) {
        netErr = exc;
      }
      if (netErr) {
        if (netErr && netErr.name === "AbortError") {
          throw new GuhangError(0, "request timeout/aborted");
        }
        if ((signal && signal.aborted) || attempt >= maxRetry) {
          throw new GuhangError(0, `connection failed: ${netErr && netErr.message ? netErr.message : netErr}`);
        }
        await sleep(Math.min(8000, 500 * 2 ** attempt), signal);
        if (signal && signal.aborted) throw new GuhangError(0, "request aborted");
        continue;
      }
      if ((resp.status === 429 || resp.status >= 500) && attempt < maxRetry) {
        const meta = headerMeta(resp);
        try {
          if (resp.body) await resp.body.cancel();
        } catch {
          // ignore
        }
        const delay = meta.retryAfter !== null
          ? Math.min(30000, Math.max(0, meta.retryAfter * 1000))
          : Math.min(8000, 500 * 2 ** attempt);
        await sleep(delay, signal);
        if (signal && signal.aborted) throw new GuhangError(0, "request aborted");
        continue;
      }
      return resp;
    }
  }

  async request(method, path, opts = {}) {
    const { signal = null } = opts;
    const m = method.toUpperCase();
    const retryable = m === "GET" || m === "HEAD" || opts.retry === true;
    const maxRetry = retryable ? Math.max(0, Number(this.retries) || 0) : 0;
    for (let attempt = 0; ; attempt += 1) {
      let resp;
      let networkError = null;
      try {
        resp = await this._raw(method, path, opts);
      } catch (exc) {
        networkError = exc;
      }
      if (networkError) {
        if (networkError && networkError.name === "AbortError") {
          throw new GuhangError(0, "request timeout/aborted");
        }
        if ((signal && signal.aborted) || attempt >= maxRetry) {
          throw new GuhangError(0, `connection failed: ${networkError && networkError.message ? networkError.message : networkError}`);
        }
        await sleep(Math.min(8000, 500 * 2 ** attempt), signal);
        if (signal && signal.aborted) throw new GuhangError(0, "request aborted");
        continue;
      }
      if ((resp.status === 429 || resp.status >= 500) && attempt < maxRetry) {
        const meta = headerMeta(resp);
        try {
          if (resp.body) await resp.body.cancel();
        } catch {
          // ignore
        }
        const delay = meta.retryAfter !== null
          ? Math.min(30000, Math.max(0, meta.retryAfter * 1000))
          : Math.min(8000, 500 * 2 ** attempt);
        await sleep(delay, signal);
        if (signal && signal.aborted) throw new GuhangError(0, "request aborted");
        continue;
      }
      if (!resp.ok) throw await GuhangClient._toError(resp);
      if (method.toUpperCase() === "HEAD") return {};
      try {
        return await resp.json();
      } catch {
        const meta = headerMeta(resp);
        throw new GuhangError(resp.status, "invalid JSON response", "bad_response",
          "响应不是合法 JSON；检查路径与 Accept 头", { requestId: meta.requestId });
      }
    }
  }

  get(path, params = {}) {
    return this.request("GET", path, { params });
  }

  async getConditional(path, params = {}, etag = "") {
    const headers = etag ? { "If-None-Match": etag } : {};
    const resp = await this._rawWithRetry("GET", path, { params, headers });
    const meta = headerMeta(resp);
    const outEtag = resp.headers.get("etag") || "";
    if (resp.status === 304) {
      return { notModified: true, data: null, etag: outEtag || etag, headers: meta };
    }
    if (!resp.ok) throw await GuhangClient._toError(resp);
    try {
      return { notModified: false, data: await resp.json(), etag: outEtag, headers: meta };
    } catch {
      throw new GuhangError(resp.status, "invalid JSON response", "bad_response",
        "响应不是合法 JSON", { requestId: meta.requestId });
    }
  }

  post(path, body = {}, params = {}) {
    return this.request("POST", path, { params, body });
  }

  ticket(path, query = "", opts = {}) {
    let q = query;
    let o = opts;
    if (query && typeof query === "object") {
      o = query;
      q = o.query || "";
    }
    const body = { path, query: typeof q === "string" ? q : "" };
    if (o && typeof o === "object") {
      if (o.mode) body.mode = o.mode;
      if (o.reuse === true) body.reuse = true;
    }
    return this.post("/v1/stream/ticket", body);
  }

  submitFeedback({ category = "bug", message, severity = "normal", tool = "",
                   requestId = "", expected = "", actual = "", context = null } = {}) {
    const body = { category, message, severity };
    if (tool) body.tool = tool;
    if (requestId) body.request_id = requestId;
    if (expected) body.expected = expected;
    if (actual) body.actual = actual;
    if (context !== null && context !== undefined) body.context = context;
    return this.post("/v1/feedback", body);
  }

  async _ticketOnce(path, query = "", opts = {}) {
    const body = { path, query };
    if (opts && typeof opts === "object") {
      if (opts.mode) body.mode = opts.mode;
      if (opts.reuse === true) body.reuse = true;
    }
    const resp = await this._raw("POST", "/v1/stream/ticket", { body });
    if (!resp.ok) throw await GuhangClient._toError(resp);
    return resp.json();
  }

  async *stream(path, params = {}, {
    retries = this.retries,
    lastEventId = "",
    signal = null,
    onHeartbeat = null,
    ticketMode = "",
    reuseTicket = false,
  } = {}) {
    if (!STREAM_PATHS.has(path)) throw new GuhangError(0, `unsupported stream path: ${path}`);
    const session = ticketMode === "session" || reuseTicket === true;
    const onceOpts = ticketMode === "once" ? { mode: "once" } : {};
    let lastId = lastEventId;
    let attempt = 0;
    let cachedTicket = "";
    let cachedExp = 0;
    let refreshed = false;
    let connectedAt = 0;
    for (;;) {
      let resp;
      connectedAt = 0;
      try {
        const cq = canonQuery(params);
        let token = "";
        if (session) {
          if (!cachedTicket || (cachedExp && Date.now() >= cachedExp)) {
            const tk = await this._ticketOnce(path, cq, { mode: "session" });
            cachedTicket = tk.ticket;
            cachedExp = Date.now() + Math.max(0, Number(tk.expires_in || 600) - 10) * 1000;
          }
          token = cachedTicket;
        } else {
          const tk = await this._ticketOnce(path, cq, onceOpts);
          token = tk.ticket;
        }
        const url = `${this.server}${path}?${cq ? cq + "&" : ""}ticket=${encodeURIComponent(token)}`;
        const headers = { Accept: "text/event-stream", "User-Agent": "guhang-js-sdk" };
        if (lastId) headers["Last-Event-ID"] = lastId;
        resp = await this.fetchImpl(url, { headers, signal });
        if (!resp.ok) throw await GuhangClient._toError(resp);
        refreshed = false;
        connectedAt = Date.now();
      } catch (exc) {
        if (signal && signal.aborted) return;
        if (session && cachedTicket && exc instanceof GuhangError
            && (exc.status === 401 || exc.status === 403) && !refreshed) {
          cachedTicket = "";
          refreshed = true;
          continue;
        }
        if (exc instanceof GuhangError && exc.status >= 400 && exc.status < 500 && exc.status !== 429) throw exc;
        if (attempt >= retries) {
          throw exc instanceof GuhangError ? exc
            : new GuhangError(0, `stream connect failed: ${exc && exc.message ? exc.message : exc}`);
        }
        attempt += 1;
        const ra = exc instanceof GuhangError ? exc.retryAfter : null;
        const delay = ra !== null && ra !== undefined
          ? Math.min(30000, Math.max(0, Number(ra) * 1000))
          : Math.min(8000, 500 * 2 ** (attempt - 1));
        await sleep(delay, signal);
        if (signal && signal.aborted) return;
        continue;
      }
      if (!resp.body) {
        throw new GuhangError(0, "stream response has no body", "bad_response",
          "当前 fetch 实现不支持 ReadableStream；Node >= 18 / 现代浏览器可用");
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let eid = "";
      let event = "message";
      let data = [];
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let idx;
          while ((idx = buf.indexOf("\n")) >= 0) {
            let line = buf.slice(0, idx);
            buf = buf.slice(idx + 1);
            if (line.endsWith("\r")) line = line.slice(0, -1);
            if (line === "") {
              if (data.length) {
                const item = parseEvent(eid, event, data);
                if (item.id) lastId = item.id;
                yield item;
              }
              eid = "";
              event = "message";
              data = [];
              continue;
            }
            if (line.startsWith(":")) {
              if (onHeartbeat) {
                try {
                  onHeartbeat(line);
                } catch {
                  // callback errors must not break the stream
                }
              }
              continue;
            }
            const pos = line.indexOf(":");
            const field = pos >= 0 ? line.slice(0, pos) : line;
            let val = pos >= 0 ? line.slice(pos + 1) : "";
            if (val.startsWith(" ")) val = val.slice(1);
            if (field === "id") eid = val;
            else if (field === "event") event = val;
            else if (field === "data") data.push(val);
          }
        }
      } catch (exc) {
        if (signal && signal.aborted) return;
        // fall through to reconnect
      } finally {
        try {
          await reader.cancel();
        } catch {
          // ignore
        }
        try {
          reader.releaseLock();
        } catch {
          // ignore
        }
      }
      if (signal && signal.aborted) return;
      // Only a connection that stayed healthy long enough resets the reconnect budget;
      // heartbeats/events alone no longer make flapping connections reconnect forever.
      if (connectedAt && Date.now() - connectedAt >= 30000) attempt = 0;
      if (attempt >= retries) {
        throw new GuhangError(0, `stream reconnect attempts exhausted (${retries})`);
      }
      attempt += 1;
      await sleep(Math.min(8000, 500 * 2 ** (attempt - 1)), signal);
      if (signal && signal.aborted) return;
    }
  }

  streamQuotes(symbols, opts = {}) {
    return this.stream("/v1/stream/quotes", { symbols }, opts);
  }

  streamMarket(opts = {}) {
    return this.stream("/v1/stream/market", {}, opts);
  }

  streamEvents(types = "news,openwin,limit_seal,limit_open,limit_reseal,surge", opts = {}) {
    return this.stream("/v1/stream/events", { types }, opts);
  }

  streamFull({ fields = "", ...opts } = {}) {
    const f = joinCodes(fields);
    return this.stream("/v1/stream/full", f ? { fields: f } : {}, opts);
  }

  status() {
    return this.get("/v1/status");
  }

  manifest() {
    return this.get("/v1/manifest");
  }

  catalog(schema = "market") {
    return this.get("/v1/meta/catalog", { schema });
  }

  describeTable(name) {
    return this.get(`/v1/meta/table/${encodeURIComponent(name)}`);
  }

  freshness() {
    return this.get("/v1/meta/freshness");
  }

  syncStatus({ errOnly = false } = {}) {
    return this.get("/v1/meta/sync", { err_only: errOnly ? "true" : "" });
  }

  definitions() {
    return this.get("/v1/meta/definitions");
  }

  quote(symbols) {
    return this.get("/v1/quote", { symbols: Array.isArray(symbols) ? symbols.join(",") : symbols });
  }

  bars(symbol, { mins = 1, date = "", limit = 60, includeAuction = false } = {}) {
    return this.get("/v1/bars", {
      symbol, mins, date, limit, include_auction: includeAuction ? "true" : "",
    });
  }

  dayState({ date = "", sealedUp = null, sealedDn = null, limit = 50, offset = 0 } = {}) {
    const p = { date, limit, offset };
    if (sealedUp !== null && sealedUp !== undefined) p.sealed_up = sealedUp ? "true" : "false";
    if (sealedDn !== null && sealedDn !== undefined) p.sealed_dn = sealedDn ? "true" : "false";
    return this.get("/v1/day", p);
  }

  market({ date = "" } = {}) {
    return this.get("/v1/market", { date });
  }

  rank({ kind = "seal", date = "", limit = 20 } = {}) {
    return this.get("/v1/rank", { kind, date, limit });
  }

  queryMarket(table, opts = {}) {
    let t = table;
    let o = opts || {};
    if (table && typeof table === "object") {
      o = table;
      t = table.table || "";
    }
    return this.get("/v1/query/market", {
      table: t,
      date: o.date ?? "",
      code: o.code ?? "",
      limit: o.limit ?? 20,
      offset: o.offset ?? 0,
      start_date: o.start_date ?? o.startDate ?? "",
      end_date: o.end_date ?? o.endDate ?? "",
      filter: o.filter ?? "",
      codes: joinCodes(o.codes ?? ""),
      fields: joinCodes(o.fields ?? ""),
      cursor: o.cursor ?? "",
    });
  }

  portfolioBrief(codes, opts = {}) {
    let o = opts || {};
    let c = codes;
    if (codes && typeof codes === "object" && !Array.isArray(codes)) {
      o = { ...codes, ...o };
      c = o.codes ?? "";
    }
    const p = {
      codes: joinCodes(c),
      date: o.date ?? "",
      news_hours: o.news_hours ?? o.newsHours ?? 24,
      limit: o.limit ?? 20,
      offset: o.offset ?? 0,
      compact: o.compact ? "true" : "",
      sections: o.sections ?? "",
      max_news: o.max_news ?? o.maxNews ?? -1,
      max_announcements: o.max_announcements ?? o.maxAnnouncements ?? -1,
      max_events: o.max_events ?? o.maxEvents ?? -1,
      omit_snippet: (o.omit_snippet ?? o.omitSnippet) ? "true" : "",
      news_min_importance: o.news_min_importance ?? o.newsMinImportance ?? 0,
    };
    const nto = o.news_title_only ?? o.newsTitleOnly;
    if (nto !== null && nto !== undefined) p.news_title_only = nto ? "true" : "false";
    return this.get("/v1/packs/portfolio", p);
  }

  intradayDaily(codes = "", opts = {}) {
    let c = codes;
    let o = opts || {};
    if (codes && typeof codes === "object" && !Array.isArray(codes)) {
      o = codes;
      c = o.codes ?? "";
    }
    return this.get("/v1/intraday/daily", {
      codes: joinCodes(c),
      limit: o.limit ?? 100,
      offset: o.offset ?? 0,
    });
  }

  news({ hours = 24, source = "", keyword = "", limit = 50, offset = 0,
    minImportance = 0, order = "time", beforeId = 0 } = {}) {
    return this.get("/v1/news", { hours, source, keyword, limit, offset,
      min_importance: minImportance, order, before_id: beforeId });
  }

  calendar({ days = 7, limit = 100, offset = 0, start = "" } = {}) {
    return this.get("/v1/calendar", { days, limit, offset, start });
  }

  f10(code, { section = "all", maxChars = 2000 } = {}) {
    return this.get(`/v1/f10/${encodeURIComponent(code)}`, { section, max_chars: maxChars });
  }

  limitStats({ date = "", limit = 30, offset = 0, compact = null, parts = "", fields = "" } = {}) {
    return this.get("/v1/limit", { date, limit, offset, compact, parts, fields });
  }

  lhb({ date = "", limit = 20, offset = 0, instLimit = 0, instOffset = 0 } = {}) {
    return this.get("/v1/lhb", { date, limit, offset, inst_limit: instLimit, inst_offset: instOffset });
  }

  auction({ date = "", limit = 100, offset = 0 } = {}) {
    return this.get("/v1/auction", { date, limit, offset });
  }

  theme({ date = "", limit = 30, offset = 0 } = {}) {
    return this.get("/v1/theme", { date, limit, offset });
  }

  openwin({ date = "" } = {}) {
    return this.get("/v1/openwin", { date });
  }

  mktAmt({ date = "" } = {}) {
    return this.get("/v1/mkt-amt", { date });
  }

  sectorAmt({ date = "", level = "L1" } = {}) {
    return this.get("/v1/sector-amt", { date, level });
  }

  minutes(symbol, { freq = "1min", date = "", limit = 100 } = {}) {
    return this.get("/v1/minutes", { symbol, freq, date, limit });
  }

  minutesStatus() {
    return this.get("/v1/minutes/status");
  }

  dataQuality() {
    return this.get("/v1/meta/quality");
  }

  lineage() {
    return this.get("/v1/meta/lineage");
  }

  usage() {
    return this.get("/v1/me/usage");
  }

  taskRoutes({ goal = "" } = {}) {
    return this.get("/v1/task-routes", { goal });
  }

  searchMeta(q, { schema = "", target = "all", limit = 20 } = {}) {
    return this.get("/v1/meta/search", { q, schema, target, limit });
  }

  selfCheck() {
    return this.get("/v1/meta/selfcheck");
  }

  searchContent(q, { sources = "", mode = "hybrid", limit = 10, offset = 0,
    dateFrom = "", dateTo = "", code = "" } = {}) {
    return this.get("/v1/search", {
      q, sources, mode, limit, offset, date_from: dateFrom, date_to: dateTo, code,
    });
  }

  contentAnnouncement({ url = "", docId = "", maxChars = 6000, offset = 0 } = {}) {
    return this.get("/v1/content/announcement", {
      url, doc_id: docId, max_chars: maxChars, offset,
    });
  }

  contentResearch({ url = "", docId = "", maxChars = 6000, offset = 0 } = {}) {
    return this.get("/v1/content/research", {
      url, doc_id: docId, max_chars: maxChars, offset,
    });
  }

  dailyReview(date = "", opts = {}) {
    let d = date;
    let o = opts || {};
    if (date && typeof date === "object") {
      o = date;
      d = o.date ?? "";
    }
    return this.get("/v1/packs/review", { date: d, ...packFilters(o.compact, o.sections) });
  }

  featureDict() {
    return this.get("/v1/features");
  }

  liveFeatures(limit = 20) {
    return this.get("/v1/features/live", { limit });
  }

  limitLive({ date = "", limit = 50, detail = "summary", offset = 0 } = {}) {
    return this.get("/v1/features/board", { date, limit, detail, offset });
  }

  featureStock(code, { date = "" } = {}) {
    return this.get(`/v1/features/stock/${encodeURIComponent(code)}`, { date });
  }

  featureTheme({ date = "", limit = 30 } = {}) {
    return this.get("/v1/features/theme", { date, limit });
  }

  featureSentiment(days = 20) {
    return this.get("/v1/features/sentiment", { days });
  }

  featureEvents({ date = "", kind = "", limit = 100, afterId = 0, beforeId = 0,
    order = "" } = {}) {
    return this.get("/v1/features/events", {
      date, kind, limit, after_id: afterId, before_id: beforeId, order,
    });
  }

  intradayBrief(date = "") {
    return this.get("/v1/packs/intraday", { date });
  }

  limitLadder(date = "", opts = {}) {
    let d = date;
    let o = opts || {};
    if (date && typeof date === "object") {
      o = date;
      d = o.date ?? "";
    }
    const p = { date: d, ...packFilters(o.compact, o.sections) };
    if (o.limit !== undefined && o.limit !== null) p.limit = o.limit;
    return this.get("/v1/packs/limit-ladder", p);
  }

  stockSheet(symbol, opts = {}) {
    const o = opts || {};
    return this.get(`/v1/packs/stock/${encodeURIComponent(symbol)}`,
      packFilters(o.compact, o.sections));
  }

  morningBrief(opts = {}) {
    const o = typeof opts === "boolean" ? { compact: opts } : (opts || {});
    return this.get("/v1/packs/morning", packFilters(o.compact, o.sections));
  }

  themeRadar({ date = "", limit = 20, offset = 0, compact = null, sections = "" } = {}) {
    return this.get("/v1/packs/theme", {
      date, limit, offset, ...packFilters(compact, sections),
    });
  }

  sectorPack({ date = "", limit = 20, compact = null, sections = "" } = {}) {
    return this.get("/v1/packs/sector", {
      date, limit, ...packFilters(compact, sections),
    });
  }

  eventPack({ date = "", days = 7, limit = 50, compact = null, sections = "" } = {}) {
    return this.get("/v1/packs/events", {
      date, days, limit, ...packFilters(compact, sections),
    });
  }

  lhbSeat(seat, { days = 30 } = {}) {
    return this.get("/v1/lhb/seat", { seat, days });
  }

  intradayEvents({ date = "", kind = "", limit = 20, offset = 0, beforeId = 0 } = {}) {
    return this.get("/v1/events", { date, kind, limit, offset, before_id: beforeId });
  }

  auctionSnapshot({ date = "", sort = "amount", limit = 100, offset = 0 } = {}) {
    return this.get("/v1/auction/snapshot", { date, sort, limit, offset });
  }

  getSnapshot(snapshotId) {
    return this.get(`/v1/snapshots/${encodeURIComponent(snapshotId)}`);
  }

  datasetIndex({ limit = 120 } = {}) {
    return this.get("/v1/dataset/index", { limit });
  }

  async _download(path, fallbackName, { etag = "", timeoutMs = null, params = {}, signal = null } = {}) {
    const headers = etag ? { "If-None-Match": etag } : {};
    const effectiveTimeout = timeoutMs === null ? Math.max(this.timeoutMs, 120000) : timeoutMs;
    let resp;
    try {
      resp = await this._rawWithRetry("GET", path, { params, headers, timeoutMs: effectiveTimeout, signal });
    } catch (exc) {
      if (exc instanceof GuhangError) throw exc;
      if (exc && exc.name === "AbortError") throw new GuhangError(0, "download timeout/aborted");
      throw new GuhangError(0, `connection failed: ${exc && exc.message ? exc.message : exc}`);
    }
    const meta = headerMeta(resp);
    const outEtag = resp.headers.get("etag") || "";
    if (resp.status === 304) {
      return { filename: null, bytes: null, etag: outEtag || etag, notModified: true, headers: meta };
    }
    if (!resp.ok) throw await GuhangClient._toError(resp);
    const cd = resp.headers.get("content-disposition") || "";
    let filename = fallbackName;
    const m = cd.match(/filename="([^"]+)"/);
    if (m) filename = m[1];
    let bytes;
    try {
      if (!resp.body) throw new Error("empty body");
      bytes = new Uint8Array(await resp.arrayBuffer());
    } catch (exc) {
      throw new GuhangError(0, `download failed: ${exc && exc.message ? exc.message : exc}`,
        "bad_response", "下载中断或响应为空", { requestId: meta.requestId });
    }
    return { filename, bytes, etag: outEtag, notModified: false, headers: meta };
  }

  downloadDataset(date = "", opts = {}) {
    return this._download("/v1/dataset/daily", `guhang_dataset_${date || "latest"}.zip`,
      { ...opts, params: { date } });
  }

  downloadEod(date = "", opts = {}) {
    return this._download("/v1/dataset/eod", `guhang_eod_${date || "latest"}.zip`,
      { ...opts, params: { date } });
  }
}
