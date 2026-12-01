// Real stock data for the terminal, fetched natively (no browser CORS rules) so that a filtered Wi-Fi only has to allow ONE source:
// the Worker relay, either Yahoo host, CNBC or Nasdaq. The last good route is tried first (also after a restart), and routes that fail
// rest for a minute. When nothing answers, the last saved chart for that symbol is returned and marked stale.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cnbcCall, combine, Get, nasdaqCall, NoData } from './sources';
import { CK_SEED } from './seed';
import { getCloudMode, loadCloudMode } from './prefs';

const UA = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ROUTE_MS = 5000;
const REST_MS = 60000;
const BEST_KEY = 'terminal:route';

/** timeoutMs / restMs: how long one try may take, and how long the route rests after it fails (defaults ROUTE_MS / REST_MS). */
export type Route = { name: string; label: string; timeoutMs?: number; restMs?: number; call: (op: string, p: Record<string, string>, get: Get) => Promise<string> };

const query = (p: Record<string, string>) => Object.keys(p).map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(p[k])}`).join('&');

const relayRoute = (name: string, label: string, base: string): Route => ({
  name, label,
  call: async (op, p, get) => {
    const r = await get(`${base}/${op}?${query(p)}`);
    if (r.status === 429 || r.status >= 500) throw new Error('route busy');
    const body = JSON.parse(r.text);                 // a filter's "blocked" page is HTML and lands here
    if (typeof body !== 'object' || body === null || body.ok === undefined) throw new Error('not an answer');
    return r.text;
  },
});
const yahooRoute = (name: string, label: string, host: string): Route => ({
  name, label,
  call: async (op, p, get) => {
    const url = op === 'chart' ? `https://${host}/v8/finance/chart/${encodeURIComponent(p.symbol)}?interval=${p.interval}&range=${p.range}&includePrePost=${p.prepost === '1'}&events=div%2Csplit`
      : op === 'spark' ? `https://${host}/v8/finance/spark?symbols=${p.symbols.split(',').map(encodeURIComponent).join(',')}&range=1d&interval=5m`
      : `https://${host}/v1/finance/search?q=${encodeURIComponent(p.q)}&quotesCount=10&newsCount=0&listsCount=0`;
    const r = await get(url, { 'User-Agent': UA, Accept: 'application/json' });
    if (r.status === 429 || r.status >= 500) throw new Error('route busy');
    const body = JSON.parse(r.text);
    if (typeof body !== 'object' || body === null) throw new Error('not an answer');
    return JSON.stringify(op === 'chart' ? normalizeChart(body) : op === 'spark' ? normalizeSpark(body) : normalizeSearch(body));
  },
});
const sourceRoute = (name: string, label: string, fn: typeof cnbcCall): Route => ({
  name, label,
  call: (op, p, get) => fn(op, p, async (url, headers, body) => {
    const r = await get(url, headers, body);
    if (r.status === 429 || r.status >= 500 || r.status === 403) throw new Error('route busy');
    return r;
  }),
});

// ---- iCloud: the Google cloud server copies ~1,000 markets into Apple's CloudKit (tests/money-skills-bridge/prices.mjs), and Apple's
// servers are reachable on Wi-Fi that blocks everything else. Read-only, with an API token; the container and token arrive at build
// time (seed.ts). Quotes live in 32 shard records; each symbol has 5m and 1d charts, the most popular 150 also 1m and 60m.
export const ICLOUD_SHARDS = 32;
/** Must match tests/money-skills-bridge/shard.mjs. */
export function icloudShard(symbol: string): number {
  let h = 5381;
  for (let i = 0; i < symbol.length; i++) h = ((h * 33) ^ symbol.charCodeAt(i)) >>> 0;
  return h % ICLOUD_SHARDS;
}
export const icloudName = (symbol: string, key: string) => `ms-c-${symbol.replace(/[^A-Za-z0-9]/g, '_')}-${key}`;
/** Which stored series can answer a requested interval, best first; `sec` combines finer bars into that bar size. */
const ICLOUD_SERIES: Record<string, { key: string; sec?: number }[]> = {
  '1m': [{ key: '1m' }, { key: '5m' }], '2m': [{ key: '5m' }], '5m': [{ key: '5m' }], '15m': [{ key: '5m', sec: 900 }], '30m': [{ key: '5m', sec: 1800 }],
  '60m': [{ key: '60m' }, { key: '5m', sec: 3600 }], '1h': [{ key: '60m' }, { key: '5m', sec: 3600 }], '90m': [{ key: '60m' }, { key: '5m', sec: 5400 }],
  '1d': [{ key: '1d' }], '5d': [{ key: '1d' }], '1wk': [{ key: '1d' }], '1mo': [{ key: '1d' }],
};

const BAR_SEC: Record<string, number> = { '1m': 60, '2m': 120, '5m': 300, '15m': 900, '30m': 1800, '60m': 3600, '1h': 3600, '90m': 5400, '1d': 86400, '5d': 86400, '1wk': 604800, '1mo': 2592000 };

/** Puts the newest quote on a stored chart: it moves the last bar, or opens a new one once the price has moved past the bar's end.
 *  A quote's time is the start of its spark bar, so it is pushed forward to at most when the quote record was written. */
export function liveTail(answer: any, quote: any, writtenSec: number, barSec: number) {
  const c = answer && answer.candles;
  if (!c || !c.length || !quote || typeof quote.price !== 'number' || !isFinite(quote.price) || !quote.time) return;
  const price = quote.price, last = c[c.length - 1];
  const at = Math.max(quote.time, Math.min(writtenSec || quote.time, quote.time + (quote.hot ? 60 : 300)));
  if (at < last[0]) return;                                            // the chart is newer than the quote
  if (at < last[0] + barSec || barSec >= 604800) {
    last[4] = price; last[2] = Math.max(last[2], price); last[3] = Math.min(last[3], price);
  } else if (price !== last[4]) {
    const start = barSec >= 86400 ? last[0] + Math.floor((at - last[0]) / barSec) * barSec : Math.floor(at / barSec) * barSec;
    c.push([start, last[4], Math.max(last[4], price), Math.min(last[4], price), price, 0]);
  } else return;
  answer.price = price;
  answer.time = Math.max(answer.time || 0, at);
}

let seed = CK_SEED;
/** Tests only: pretend the build carries iCloud access. */
export const setCloudSeedForTests = (s: typeof CK_SEED) => { seed = s; };

async function icloudLookup(names: string[], get: Get): Promise<any[]> {
  if (!seed) throw new NoData('iCloud is not set up in this build');
  const url = `https://api.apple-cloudkit.com/database/1/${seed.container}/${seed.env}/public/records/lookup?ckAPIToken=${encodeURIComponent(seed.token)}`;
  const r = await get(url, { 'Content-Type': 'text/plain' }, JSON.stringify({ records: names.map((recordName) => ({ recordName })) }));
  if (r.status === 429 || r.status >= 500) throw new Error('route busy');
  const body = JSON.parse(r.text);
  if (!body || !Array.isArray(body.records)) throw new Error('not an answer');
  return body.records.map((rec: any) => (rec && !rec.serverErrorCode && rec.fields && rec.fields.json ? JSON.parse(rec.fields.json.value) : null));
}

export const icloudRoute: Route = {
  // Apple's first answer after a quiet spell can take 5 s or more; a slow answer is not a blocked network, so rest only briefly
  name: 'icloud', label: 'iCloud (Apple)', timeoutMs: 12000, restMs: 8000,
  call: async (op, p, get) => {
    if (op === 'spark') {
      const wanted = p.symbols.split(',');
      const shards = [...new Set(wanted.map(icloudShard))];
      const records = await icloudLookup(shards.map((n) => `ms-q-${n}`), get);
      const want = new Set(wanted);
      const quotes = records.flatMap((r) => (r && r.quotes ? r.quotes : [])).filter((q: any) => want.has(q.symbol));
      if (!quotes.length) throw new NoData('not in the iCloud list');
      return JSON.stringify({ ok: true, quotes });
    }
    if (op !== 'chart') throw new NoData('iCloud has no search');
    const options = ICLOUD_SERIES[p.interval];
    if (!options) throw new NoData('unsupported interval');
    // The chart records change every few minutes, the quote records every 15-60 s: read both in one go and put the newest price on the chart
    const found = await icloudLookup([...options.map((o) => icloudName(p.symbol, o.key)), `ms-q-${icloudShard(p.symbol)}`], get);
    const shardRec = found.pop();
    const i = found.findIndex((a) => a && a.ok && a.candles && a.candles.length);
    if (i < 0) throw new NoData('not in the iCloud list');
    const answer = found[i];
    if (options[i].sec) answer.candles = combine(answer.candles, options[i].sec!);
    const quote = shardRec && Array.isArray(shardRec.quotes) ? shardRec.quotes.find((q: any) => q.symbol === p.symbol) : null;
    liveTail(answer, quote, (shardRec && shardRec.ts) || 0, BAR_SEC[p.interval] || 300);
    delete answer.ts;
    return JSON.stringify(answer);
  },
};

export type CloudStatus = { ready: boolean; count: number; ageSec: number | null };
/** Tools > Connection: how many markets iCloud holds and how fresh its quotes are. */
export async function icloudStatus(fetchImpl: typeof fetch = fetch): Promise<CloudStatus> {
  if (!seed) return { ready: false, count: 0, ageSec: null };
  const get = makeGet(fetchImpl, icloudRoute.timeoutMs);
  const [index, quotes] = await icloudLookup(['ms-index', 'ms-q-0'], get);
  const newest = (quotes && quotes.ts) || 0;
  return { ready: true, count: index ? index.count || (Array.isArray(index.symbols) ? index.symbols.length : 0) : 0, ageSec: newest ? Math.max(0, Math.round(Date.now() / 1000 - newest)) : null };
}

export const ROUTES: Route[] = [
  relayRoute('worker', 'Paper Trader relay', 'https://papertrader-data.greatneck.workers.dev'),
  icloudRoute,
  yahooRoute('yahoo1', 'Yahoo Finance', 'query1.finance.yahoo.com'),
  yahooRoute('yahoo2', 'Yahoo Finance (second address)', 'query2.finance.yahoo.com'),
  sourceRoute('cnbc', 'CNBC', cnbcCall),
  sourceRoute('nasdaq', 'Nasdaq', nasdaqCall),
];

// ---- Yahoo's answers in the relay's shape (same rules as paper-trader/worker/src/index.js) ------------------------------------
const num = (v: unknown): number | null => (typeof v === 'number' && isFinite(v) ? v : null);

function marketState(meta: any, nowSec: number) {
  const p = meta && meta.currentTradingPeriod;
  if (!p) return 'CLOSED';
  const within = (x: any) => x && nowSec >= x.start && nowSec < x.end;
  if (within(p.regular)) return 'REGULAR';
  if (within(p.pre)) return 'PRE';
  if (within(p.post)) return 'POST';
  return 'CLOSED';
}

export function normalizeChart(raw: any, nowSec = Math.floor(Date.now() / 1000)) {
  const result = raw?.chart?.result?.[0];
  if (!result) return { ok: false, error: raw?.chart?.error?.description || 'No data for that symbol.' };
  const meta = result.meta || {};
  const q = result.indicators?.quote?.[0] || {};
  const ts: number[] = result.timestamp || [];
  const candles: number[][] = [];
  for (let i = 0; i < ts.length; i++) {
    const o = num(q.open?.[i]), h = num(q.high?.[i]), l = num(q.low?.[i]), c = num(q.close?.[i]);
    if (o === null || h === null || l === null || c === null) continue;
    candles.push([ts[i], o, h, l, c, num(q.volume?.[i]) || 0]);
  }
  const periods = meta.currentTradingPeriod || {};
  return {
    ok: true, symbol: meta.symbol, name: meta.longName || meta.shortName || meta.symbol, currency: meta.currency || 'USD',
    exchange: meta.fullExchangeName || meta.exchangeName || '', type: meta.instrumentType || '', tz: meta.exchangeTimezoneName || 'UTC',
    gmtoffset: num(meta.gmtoffset) || 0,
    price: num(meta.regularMarketPrice) !== null ? meta.regularMarketPrice : candles.length ? candles[candles.length - 1][4] : null,
    prevClose: num(meta.chartPreviousClose) !== null ? meta.chartPreviousClose : num(meta.previousClose),
    dayHigh: num(meta.regularMarketDayHigh), dayLow: num(meta.regularMarketDayLow), volume: num(meta.regularMarketVolume),
    time: num(meta.regularMarketTime) || (candles.length ? candles[candles.length - 1][0] : nowSec),
    state: marketState(meta, nowSec),
    regular: periods.regular ? { start: periods.regular.start, end: periods.regular.end } : null,
    interval: meta.dataGranularity || '', candles,
  };
}

export function normalizeSpark(raw: any) {
  const quotes: any[] = [];
  for (const key of Object.keys(raw || {})) {
    const e = raw[key];
    if (!e || !Array.isArray(e.close)) continue;
    const closes = e.close.filter((v: unknown) => num(v) !== null);
    const price = num(e.fulldayPrice) !== null ? e.fulldayPrice : closes.length ? closes[closes.length - 1] : null;
    const prev = num(e.chartPreviousClose) !== null ? e.chartPreviousClose : num(e.previousClose);
    const change = price !== null && prev ? price - prev : null;
    quotes.push({
      symbol: e.symbol || key, price, prevClose: prev, change, changePct: change !== null && prev ? (change / prev) * 100 : null,
      time: e.timestamp?.length ? e.timestamp[e.timestamp.length - 1] : null, spark: closes.slice(-60),
    });
  }
  return { ok: true, quotes };
}

export function normalizeSearch(raw: any) {
  const results = (raw?.quotes || [])
    .filter((x: any) => x?.symbol && /^[A-Za-z0-9.^=\-]{1,18}$/.test(x.symbol) && x.isYahooFinance !== false)
    .map((x: any) => ({ symbol: x.symbol, name: x.longname || x.shortname || x.symbol, exchange: x.exchDisp || x.exchange || '', type: x.quoteType || x.typeDisp || '' }))
    .slice(0, 10);
  return { ok: true, results };
}

// ---- Routing -----------------------------------------------------------------------------------------------------------------
export type Deps = { fetchImpl?: typeof fetch; now?: () => number; storage?: Pick<typeof AsyncStorage, 'getItem' | 'setItem'>; routes?: Route[] };

function makeGet(fetchImpl: typeof fetch, ms = ROUTE_MS): Get {
  return async (url, headers, body) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms);
    try {
      const res = await fetchImpl(url, body === undefined ? { signal: ctl.signal, headers: headers ?? {} } : { method: 'POST', body, signal: ctl.signal, headers: headers ?? {} });
      return { status: res.status, text: await res.text() };
    } finally {
      clearTimeout(timer);
    }
  };
}

export function createRelay({ fetchImpl = fetch, now = Date.now, storage = AsyncStorage, routes = ROUTES }: Deps = {}) {
  const get = makeGet(fetchImpl);
  let best = 0, loadedBest = false;
  const restUntil = routes.map(() => 0);
  const lastSave = new Map<string, number>();

  const cacheKey = (op: string, p: Record<string, string>) =>
    op === 'chart' ? `terminal:c:${p.symbol}|${p.interval}|${p.range}` : op === 'spark' ? `terminal:s:${p.symbols}` : '';

  async function remember(key: string, text: string) {
    if (!key || !text.startsWith('{"ok":true')) return;
    const t = now();
    if (t - (lastSave.get(key) || 0) < 120000) return;     // charts poll every few seconds; saving a couple of times an hour per range is plenty
    lastSave.set(key, t);
    try { await storage.setItem(key, text); } catch { /* the cache is a bonus */ }
  }

  return async function relay(op: string, params: Record<string, string>): Promise<string> {
    if (op !== 'chart' && op !== 'spark' && op !== 'search' && op !== 'health') throw new Error('Unknown request.');
    if (op === 'health') return '{"ok":true}';
    if (!loadedBest) {
      loadedBest = true;
      try {
        const saved = await storage.getItem(BEST_KEY);
        const i = routes.findIndex((r) => r.name === saved);
        if (i >= 0) best = i;
      } catch { /* start from the first */ }
    }
    await loadCloudMode();
    const mode = getCloudMode();
    const cloud = routes.findIndex((r) => r.name === 'icloud');
    const t = now();
    // iCloud first when the setting says so; otherwise the last route that worked first, iCloud skipped when it is off
    const lead = mode === 'always' && cloud >= 0 ? cloud : best;
    const order = routes.map((_, i) => i).filter((i) => restUntil[i] <= t && !(mode === 'off' && i === cloud)).sort((a, b) => (a === lead ? -1 : b === lead ? 1 : a === best ? -1 : b === best ? 1 : a - b));
    const key = cacheKey(op, params);
    for (const i of order) {
      try {
        const text = await routes[i].call(op, params, routes[i].timeoutMs ? makeGet(fetchImpl, routes[i].timeoutMs) : get);
        if (i !== best) { best = i; storage.setItem(BEST_KEY, routes[i].name).catch(() => {}); }
        restUntil[i] = 0;
        void remember(key, text);
        if (op !== 'search') setStatus({ route: routes[i].name, label: routes[i].label, at: now(), stale: false, failing: false });
        return text;
      } catch (err) {
        if (!(err as NoData)?.isNoData) restUntil[i] = now() + (routes[i].restMs ?? REST_MS);
      }
    }
    // Nothing answered: rest briefly so the next poll is instant, then try every route again.
    if (restUntil.every((u) => u > now())) { const soon = now() + 15000; for (let i = 0; i < restUntil.length; i++) restUntil[i] = Math.min(restUntil[i], soon); }
    if (key) {
      try {
        const saved = await storage.getItem(key);
        if (saved) { setStatus({ stale: true, failing: true }); return '{"_stale":true,' + saved.slice(1); }
      } catch { /* no saved copy */ }
    }
    if (op !== 'search') setStatus({ failing: true });
    throw new Error('This network is blocking the stock data sources. Open Tools, then Connection, to see which ones.');
  };
}

// ---- What the price feed is doing right now, for the status pill in the sidebar --------------------------------------------------
export type PriceStatus = { route: string | null; label: string; at: number; stale: boolean; failing: boolean };
let status: PriceStatus = { route: null, label: '', at: 0, stale: false, failing: false };
const statusListeners = new Set<() => void>();
export const getPriceStatus = () => status;
export function onPriceStatus(fn: () => void) { statusListeners.add(fn); return () => { statusListeners.delete(fn); }; }
function setStatus(next: Partial<PriceStatus>) {
  const merged = { ...status, ...next };
  if (merged.route === status.route && merged.stale === status.stale && merged.failing === status.failing && merged.at - status.at < 5000) return;
  status = merged;
  statusListeners.forEach((l) => l());
}

export type CheckResult = { label: string; ok: boolean; detail: string };

/** Tools > Connection: asks each source for Apple's chart, and reports what this network allows. */
export async function checkRoutes({ fetchImpl = fetch, routes = ROUTES }: Pick<Deps, 'fetchImpl' | 'routes'> = {}): Promise<CheckResult[]> {
  const get = makeGet(fetchImpl);
  const results = await Promise.all(routes.map(async (r): Promise<CheckResult> => {
    const t = Date.now();
    try {
      const body = JSON.parse(await r.call('chart', { symbol: 'AAPL', interval: '5m', range: '1d' }, r.timeoutMs ? makeGet(fetchImpl, r.timeoutMs) : get));
      if (body.ok && body.candles?.length) return { label: r.label, ok: true, detail: `Works: Apple at ${Number(body.price).toFixed(2)}, ${((Date.now() - t) / 1000).toFixed(1)}s` };
      return { label: r.label, ok: false, detail: 'Answered, but with no prices' };
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      if ((e as NoData)?.isNoData) return { label: r.label, ok: false, detail: msg.includes('not set up') ? 'Not set up in this build' : 'No data for Apple here' };
      return { label: r.label, ok: false, detail: /abort/i.test(msg) ? 'Blocked or too slow (no answer in 5s)' : /JSON|Unexpected|not an answer/i.test(msg) ? 'Blocked (a filter page came back)' : /busy/.test(msg) ? 'Refused or busy' : 'Blocked (could not connect)' };
    }
  }));
  let internet: CheckResult;
  try {
    const r = await get('https://www.apple.com/library/test/success.html');
    internet = { label: 'General internet (apple.com)', ok: r.status === 200, detail: r.status === 200 ? 'Works' : `Status ${r.status}` };
  } catch { internet = { label: 'General internet (apple.com)', ok: false, detail: 'Could not connect' }; }
  return [internet, ...results];
}
