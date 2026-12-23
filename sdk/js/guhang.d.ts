export interface GuhangClientOptions {
  server: string;
  token?: string;
  fetchImpl?: typeof fetch;
  /** Retries for REST GET/ticket requests and SSE reconnects. */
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
}

export interface ResponseMeta {
  requestId: string;
  retryAfter: number | null;
  rateLimit: Record<string, string>;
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
  docUrl: string;
  retryAfter: number | null;
  rateLimit: Record<string, string>;
  constructor(status: number, message: string, code?: string, hint?: string,
    extra?: Partial<Pick<GuhangError, "requestId" | "docUrl" | "retryAfter" | "rateLimit">>);
}

export function canonQuery(params?: Record<string, unknown>): string;

export class GuhangClient {
  constructor(options: GuhangClientOptions);
  request(method: string, path: string, opts?: { params?: Record<string, unknown>; body?: unknown; headers?: Record<string, string>; signal?: AbortSignal | null; timeoutMs?: number }): Promise<any>;
  get(path: string, params?: Record<string, unknown>): Promise<any>;
  getConditional(path: string, params?: Record<string, unknown>, etag?: string): Promise<{ notModified: boolean; data: any; etag: string; headers: ResponseMeta }>;
  post(path: string, body?: Record<string, unknown>, params?: Record<string, unknown>): Promise<any>;
  ticket(path: string, query?: string): Promise<{ ticket: string; expires_in: number; url: string }>;
  stream(path: string, params?: Record<string, unknown>, opts?: StreamOptions): AsyncGenerator<SseEvent, void, unknown>;
  streamQuotes(symbols: string, opts?: StreamOptions): AsyncGenerator<SseEvent, void, unknown>;
  streamMarket(opts?: StreamOptions): AsyncGenerator<SseEvent, void, unknown>;
  streamEvents(types?: string, opts?: StreamOptions): AsyncGenerator<SseEvent, void, unknown>;
  streamFull(opts?: StreamOptions): AsyncGenerator<SseEvent, void, unknown>;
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
  queryMarket(opts: { table: string; date?: string; code?: string; limit?: number; offset?: number }): Promise<any>;
  news(opts?: { hours?: number; source?: string; keyword?: string; limit?: number; offset?: number; minImportance?: number; order?: string; beforeId?: number }): Promise<any>;
  calendar(opts?: { days?: number; limit?: number; offset?: number; start?: string }): Promise<any>;
  f10(code: string, opts?: { section?: string; maxChars?: number }): Promise<any>;
  limitStats(opts?: { date?: string; limit?: number; offset?: number }): Promise<any>;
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
  dailyReview(date?: string): Promise<any>;
  limitLadder(date?: string): Promise<any>;
  stockSheet(symbol: string): Promise<any>;
  morningBrief(): Promise<any>;
  themeRadar(opts?: { date?: string; limit?: number; offset?: number }): Promise<any>;
  sectorPack(opts?: { date?: string; limit?: number }): Promise<any>;
  eventPack(opts?: { date?: string; days?: number; limit?: number }): Promise<any>;
  lhbSeat(seat: string, opts?: { days?: number }): Promise<any>;
  intradayEvents(opts?: { date?: string; kind?: string; limit?: number; offset?: number; beforeId?: number }): Promise<any>;
  auctionSnapshot(opts?: { date?: string; sort?: string; limit?: number; offset?: number }): Promise<any>;
  getSnapshot(snapshotId: string): Promise<any>;
  datasetIndex(opts?: { limit?: number }): Promise<any>;
  downloadDataset(date?: string, opts?: { etag?: string; timeoutMs?: number; signal?: AbortSignal | null }): Promise<DownloadResult>;
  downloadEod(date?: string, opts?: { etag?: string; timeoutMs?: number; signal?: AbortSignal | null }): Promise<DownloadResult>;
}
