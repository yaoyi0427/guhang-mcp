export interface GuhangClientOptions {
  server: string;
  token?: string;
  fetchImpl?: typeof fetch;
  /** Retries for REST GET/HEAD requests (POST must opt in via opts.retry) and SSE reconnects. */
  retries?: number;
  timeoutMs?: number;
}

export interface SseEvent {
  event: string;
  data: unknown;
  id: string;
}

export interface StreamOptions {
  retries?: number;
  lastEventId?: string;
  signal?: AbortSignal | null;
  /** Called for SSE comment/heartbeat lines such as ": ping 2026-...". */
  onHeartbeat?: ((line: string) => void) | null;
  /** "session" reuses one 600s reusable ticket across reconnects; default "once" is one-time per connection. */
  ticketMode?: "once" | "session";
  /** Opt-in alias for ticketMode: "session". */
  reuseTicket?: boolean;
}

export interface TicketOptions {
  mode?: "once" | "session";
  reuse?: boolean;
  query?: string;
}

export interface TicketResult {
  ticket: string;
  expires_in: number;
  reusable?: boolean;
  path?: string;
  query?: string;
  url?: string;
}

export interface QueryMarketOptions {
  table?: string;
  date?: string;
  code?: string;
  limit?: number;
  offset?: number;
  start_date?: string;
  end_date?: string;
  startDate?: string;
  endDate?: string;
  filter?: string;
  codes?: string | string[];
  fields?: string | string[];
  cursor?: string;
}

export interface PortfolioBriefOptions {
  date?: string;
  news_hours?: number;
  newsHours?: number;
  limit?: number;
  offset?: number;
  compact?: boolean;
  sections?: string;
  max_news?: number;
  maxNews?: number;
  max_announcements?: number;
  maxAnnouncements?: number;
  max_events?: number;
  maxEvents?: number;
  omit_snippet?: boolean;
  omitSnippet?: boolean;
  news_min_importance?: number;
  newsMinImportance?: number;
  news_title_only?: boolean | null;
  newsTitleOnly?: boolean | null;
}

export interface IntradayDailyOptions {
  codes?: string | string[];
  limit?: number;
  offset?: number;
}

export interface PackFilterOptions {
  compact?: boolean | null;
  sections?: string;
  date?: string;
}

export interface ResponseMeta {
  requestId: string;
  retryAfter: number | null;
  rateLimit: Record<string, string>;
}

/** Response body metadata added to API data responses (v0.14.0+). */
export interface BodyResponseMeta {
  data_date: string | null;
  date_fallback: boolean;
  date_note: string | null;
  basis: string | null;
  quality_ok?: boolean | null;
  quality_status?: "ok" | "warn" | "fail" | null;
}

export interface DownloadResult {
  filename: string | null;
  bytes: Uint8Array | null;
  etag: string;
  notModified: boolean;
  headers: ResponseMeta;
}

export class GuhangError extends Error {
  status: number;
  code: string;
  hint: string;
  detail: string;
  requestId: string;
  request_id: string;
  docUrl: string;
  retryAfter: number | null;
  retry_after: number | null;
  rateLimit: Record<string, string>;
  nextAction: string;
  next_action: string;
  quota: Record<string, any>;
  upgrade: Record<string, any>;
  upgradeRequired: boolean;
  upgradeUrl: string;
  param: string | null;
  allowed: unknown;
  suggestedTool: string;
  suggested_tool: string;
  details: unknown;
  constructor(status: number, message: string, code?: string, hint?: string,
    extra?: Partial<Pick<GuhangError,
      "requestId" | "docUrl" | "retryAfter" | "rateLimit" | "nextAction" | "quota"
      | "upgrade" | "upgradeRequired" | "upgradeUrl" | "param" | "allowed"
      | "suggestedTool" | "details">>);
}

export function canonQuery(params?: Record<string, unknown>): string;

export class GuhangClient {
  constructor(options: GuhangClientOptions);
  request(method: string, path: string, opts?: { params?: Record<string, unknown>; body?: unknown; headers?: Record<string, string>; signal?: AbortSignal | null; timeoutMs?: number; retry?: boolean }): Promise<any>;
  get(path: string, params?: Record<string, unknown>): Promise<any>;
  getConditional(path: string, params?: Record<string, unknown>, etag?: string): Promise<{ notModified: boolean; data: any; etag: string; headers: ResponseMeta }>;
  post(path: string, body?: Record<string, unknown>, params?: Record<string, unknown>): Promise<any>;
  ticket(path: string, query?: string | TicketOptions, opts?: TicketOptions): Promise<TicketResult>;
  stream(path: string, params?: Record<string, unknown>, opts?: StreamOptions): AsyncGenerator<SseEvent, void, unknown>;
  streamQuotes(symbols: string, opts?: StreamOptions): AsyncGenerator<SseEvent, void, unknown>;
  streamMarket(opts?: StreamOptions): AsyncGenerator<SseEvent, void, unknown>;
  streamEvents(types?: string, opts?: StreamOptions): AsyncGenerator<SseEvent, void, unknown>;
  streamFull(opts?: StreamOptions & { fields?: string | string[] }): AsyncGenerator<SseEvent, void, unknown>;
  status(): Promise<any>;
  manifest(): Promise<any>;
  catalog(schema?: string): Promise<any>;
  describeTable(name: string): Promise<any>;
  freshness(): Promise<any>;
  syncStatus(opts?: { errOnly?: boolean }): Promise<any>;
  definitions(): Promise<any>;
  quote(symbols: string | string[]): Promise<any>;
  bars(symbol: string, opts?: { mins?: number; date?: string; limit?: number; includeAuction?: boolean }): Promise<any>;
  dayState(opts?: { date?: string; sealedUp?: boolean | null; sealedDn?: boolean | null; limit?: number; offset?: number }): Promise<any>;
  market(opts?: { date?: string }): Promise<any>;
  rank(opts?: { kind?: string; date?: string; limit?: number }): Promise<any>;
  queryMarket(table: string, opts?: QueryMarketOptions): Promise<any>;
  queryMarket(opts: { table: string } & QueryMarketOptions): Promise<any>;
  portfolioBrief(codes: string | string[], opts?: PortfolioBriefOptions): Promise<any>;
  intradayDaily(codes?: string | string[], opts?: IntradayDailyOptions): Promise<any>;
  intradayDaily(opts: IntradayDailyOptions): Promise<any>;
  news(opts?: { hours?: number; source?: string; keyword?: string; limit?: number; offset?: number; minImportance?: number; order?: string; beforeId?: number }): Promise<any>;
  calendar(opts?: { days?: number; limit?: number; offset?: number; start?: string }): Promise<any>;
  f10(code: string, opts?: { section?: string; maxChars?: number }): Promise<any>;
  limitStats(opts?: { date?: string; limit?: number; offset?: number; compact?: boolean | null; parts?: string; fields?: string }): Promise<any>;
  lhb(opts?: { date?: string; limit?: number; offset?: number; instLimit?: number; instOffset?: number }): Promise<any>;
  auction(opts?: { date?: string; limit?: number; offset?: number }): Promise<any>;
  theme(opts?: { date?: string; limit?: number; offset?: number }): Promise<any>;
  openwin(opts?: { date?: string }): Promise<any>;
  mktAmt(opts?: { date?: string }): Promise<any>;
  submitFeedback(opts: {
    category?: string; message: string; severity?: string; tool?: string;
    requestId?: string; expected?: string; actual?: string; context?: Record<string, any>;
  }): Promise<any>;
  sectorAmt(opts?: { date?: string; level?: string }): Promise<any>;
  minutes(symbol: string, opts?: { freq?: string; date?: string; limit?: number }): Promise<any>;
  minutesStatus(): Promise<any>;
  dataQuality(): Promise<any>;
  lineage(): Promise<any>;
  usage(): Promise<any>;
  taskRoutes(opts?: { goal?: string }): Promise<any>;
  searchMeta(q: string, opts?: { schema?: string; target?: string; limit?: number }): Promise<any>;
  selfCheck(): Promise<any>;
  searchContent(q: string, opts?: { sources?: string; mode?: string; limit?: number; offset?: number; dateFrom?: string; dateTo?: string; code?: string }): Promise<any>;
  dailyReview(date?: string, opts?: { compact?: boolean | null; sections?: string }): Promise<any>;
  dailyReview(opts: PackFilterOptions): Promise<any>;
  featureDict(): Promise<any>;
  liveFeatures(limit?: number): Promise<any>;
  limitLive(opts?: { date?: string; limit?: number; detail?: "summary" | "full"; offset?: number }): Promise<any>;
  featureStock(code: string, opts?: { date?: string }): Promise<any>;
  featureTheme(opts?: { date?: string; limit?: number }): Promise<any>;
  featureSentiment(days?: number): Promise<any>;
  featureEvents(opts?: { date?: string; kind?: string; limit?: number; afterId?: number; beforeId?: number; order?: string }): Promise<any>;
  intradayBrief(date?: string): Promise<any>;
  limitLadder(date?: string, opts?: PackFilterOptions & { limit?: number }): Promise<any>;
  limitLadder(opts: PackFilterOptions & { limit?: number }): Promise<any>;
  stockSheet(symbol: string, opts?: PackFilterOptions): Promise<any>;
  morningBrief(opts?: PackFilterOptions | boolean): Promise<any>;
  themeRadar(opts?: { date?: string; limit?: number; offset?: number; compact?: boolean | null; sections?: string }): Promise<any>;
  sectorPack(opts?: { date?: string; limit?: number; compact?: boolean | null; sections?: string }): Promise<any>;
  eventPack(opts?: { date?: string; days?: number; limit?: number; compact?: boolean | null; sections?: string }): Promise<any>;
  lhbSeat(seat: string, opts?: { days?: number }): Promise<any>;
  intradayEvents(opts?: { date?: string; kind?: string; limit?: number; offset?: number; beforeId?: number }): Promise<any>;
  auctionSnapshot(opts?: { date?: string; sort?: string; limit?: number; offset?: number }): Promise<any>;
  getSnapshot(snapshotId: string): Promise<any>;
  datasetIndex(opts?: { limit?: number }): Promise<any>;
  downloadDataset(date?: string, opts?: { etag?: string; timeoutMs?: number; signal?: AbortSignal | null }): Promise<DownloadResult>;
  downloadEod(date?: string, opts?: { etag?: string; timeoutMs?: number; signal?: AbortSignal | null }): Promise<DownloadResult>;
}
