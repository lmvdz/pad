/*
 * Binance Futures exchangeInfo cache and symbol normalization helpers
 * - Fetches /fapi/v1/exchangeInfo periodically
 * - Builds a set of valid pairs and a base->quotes map
 * - Normalizes frontend-style symbols to Binance feed symbols (e.g., BTC-USD -> BTCUSDT/BTCUSDC)
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

const BINANCE_FAPI_BASE = process.env.BINANCE_FAPI_BASE || 'https://fapi.binance.com';
const REFRESH_MS = parseInt(process.env.EXCHANGE_INFO_REFRESH_MS || '300000', 10); // 5 min

let validPairs: Set<string> = new Set();
let baseToQuotes: Map<string, Set<string>> = new Map();
let started = false;
let lastRefreshed = 0;

async function fetchExchangeInfo(): Promise<any | null> {
  try {
    const url = `${BINANCE_FAPI_BASE}/fapi/v1/exchangeInfo`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (e) {
    console.warn('[exchangeInfoCache] fetch failed:', (e as any)?.message || e);
    return null;
  }
}

function rebuildMaps(json: any) {
  const nextValid = new Set<string>();
  const nextMap = new Map<string, Set<string>>();
  const symbols = Array.isArray(json?.symbols) ? json.symbols : [];
  for (const s of symbols) {
    if (!s) continue;
    if (s.status !== 'TRADING') continue;
    const base = String(s.baseAsset || '').toUpperCase();
    const quote = String(s.quoteAsset || '').toUpperCase();
    // We only care about USDT/USDC quotes per our feed
    if (quote !== 'USDT' && quote !== 'USDC') continue;
    const pair = String(s.symbol || '').toUpperCase();
    if (!pair || !base) continue;
    nextValid.add(pair);
    let set = nextMap.get(base);
    if (!set) { set = new Set<string>(); nextMap.set(base, set); }
    set.add(quote);
  }
  validPairs = nextValid;
  baseToQuotes = nextMap;
  lastRefreshed = Date.now();
  console.log(`[exchangeInfoCache] Loaded ${validPairs.size} pairs across ${baseToQuotes.size} bases`);
}

export async function refreshExchangeInfoNow(): Promise<void> {
  const json = await fetchExchangeInfo();
  if (json) rebuildMaps(json);
}

export function startExchangeInfoCache(): void {
  if (started) return;
  started = true;
  // Initial fetch (fire-and-forget)
  refreshExchangeInfoNow().catch(() => {});
  // Periodic refresh
  setInterval(() => { refreshExchangeInfoNow().catch(() => {}); }, Math.max(60000, REFRESH_MS));
}

export function getValidPairs(): Set<string> { return validPairs; }
export function getBaseToQuotes(): Map<string, Set<string>> { return baseToQuotes; }
export function getLastRefreshedMs(): number { return lastRefreshed; }

const PREFERRED_QUOTES = ['USDT', 'USDC'] as const;

export function toFeedCandidates(sym: string): string[] {
  try {
    if (!sym) return [];
    const vp = getValidPairs();
    const haveInfo = vp && vp.size > 0;
    const tok = String(sym).trim();
    if (!tok) return [];
    // Hyphenated style: BASE-QUOTE
    if (tok.includes('-')) {
      const [baseRaw, quoteRaw] = tok.split('-');
      const base = (baseRaw || '').toUpperCase();
      const quote = (quoteRaw || '').toUpperCase();
      if (!base) return [];
      if (quote === 'USD' || quote === 'PERP') {
        const out: string[] = [];
        for (const q of PREFERRED_QUOTES) {
          const p = `${base}${q}`;
          if (!haveInfo || vp.has(p)) out.push(p);
        }
        return out;
      }
      if (quote === 'USDT' || quote === 'USDC') {
        const p = `${base}${quote}`;
        return (!haveInfo || vp.has(p)) ? [p] : [];
      }
      return [];
    }
    // Contiguous style: maybe already Binance format
    const up = tok.toUpperCase();
    return (!haveInfo || vp.has(up)) ? [up] : [];
  } catch {
    return [];
  }
}

export function expandSymbolsForFeed(tokens: string[]): string[] {
  const out = new Set<string>();
  for (const t of tokens || []) {
    const cand = toFeedCandidates(t);
    if (cand && cand.length) for (const c of cand) out.add(c);
  }
  return Array.from(out);
}

