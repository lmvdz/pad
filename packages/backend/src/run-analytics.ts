import { config } from 'dotenv';
import { InfluxDBClient } from '@influxdata/influxdb3-client';
import { getAnomalyConfig } from '@/config/anomalyConfig';
import { AnomalyService } from '@/services/anomalyService';
import { ProcessedMarkPriceData } from '@/types';
import { startAlertWSServer } from '@/realtime/wsServer';
import { startNatsPublisher } from '@/realtime/natsBridge';

// Load env: base .env, then optional mode overlay via --mode
const argv = process.argv.slice(2);
let MODE: string | undefined;
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (arg === '--mode' && i + 1 < argv.length) {
    MODE = argv[i + 1];
    i++;
  } else if (arg.startsWith('--mode=')) {
    MODE = arg.split('=')[1];
  }
}

// Load base .env if present
config({ path: '.env.example'});
config({ path: '.env', override: true });
// Overlay with <mode>.env if provided
if (MODE) {
  const res = config({ path: `.env.${MODE}`, override: true });
  if (res.error) {
    console.error(`--mode specified as "${MODE}" but file ".env.${MODE}" could not be loaded: ${res.error.message}`);
    process.exit(1);
  } else {
    console.log(`Using mode "${MODE}" from .env.${MODE}`);
  }
}

const url = process.env.INFLUXDB_URL!;
const token = process.env.API_TOKEN!;
const database = process.env.DATABASE!;

if (!url || !token || !database) {
  console.error('Missing INFLUXDB_URL, API_TOKEN, or DATABASE in env');
  process.exit(1);
}

const POLL_INTERVAL_MS = parseInt(process.env.ANALYTICS_POLL_INTERVAL_MS || '250', 10);
const LOOKBACK_SECONDS = parseInt(process.env.ANALYTICS_LOOKBACK_SECONDS || '10', 10);
const FETCH_LIMIT = parseInt(process.env.ANALYTICS_FETCH_LIMIT || '2000', 10);
const SYMBOLS = (process.env.ANALYTICS_SYMBOLS || '').split(',').map(s => s.trim()).filter(Boolean);

// Console output controls
const PRINT_ALERTS = process.env.ANALYTICS_PRINT_ALERTS !== '0'; // set to '0' to suppress per-alert lines
const MAX_ALERTS_PER_POLL = parseInt(process.env.ANALYTICS_MAX_ALERTS_PER_POLL || '10', 10);
const MIN_SEVERITY = (process.env.ANALYTICS_MIN_SEVERITY || 'MEDIUM').toUpperCase() as 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
const severityOrder: Record<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL', number> = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };

// (Per-poll summary disabled)

const AGG_SUMMARY_EVERY_MS = parseInt(process.env.ANALYTICS_AGG_SUMMARY_EVERY_MS || '10000', 10);
const ROLLING_WINDOW_SEC = parseInt(process.env.ANALYTICS_ROLLING_WINDOW_SEC || '10', 10);
const TOP_SYMBOLS_COUNT = parseInt(process.env.ANALYTICS_TOP_SYMBOLS_COUNT || '5', 10);
const AGG_PRINT_WHEN_ZERO = (process.env.ANALYTICS_AGG_PRINT_WHEN_ZERO || '0') === '1';
const AGG_PRINT_ENABLED = (process.env.ANALYTICS_AGG_PRINT_ENABLED || '0') === '1';


const client = new InfluxDBClient({ host: url, token, database });
const anomalyConfig = getAnomalyConfig();
const anomalyService = new AnomalyService(client, anomalyConfig);

// Optionally start the alert WebSocket server (default on)
if ((process.env.UWS_ENABLED || '1') === '1') {
  startAlertWSServer();
}

// Optionally bridge alerts to NATS Core for decoupled consumers
if ((process.env.NATS_PUBLISH_ENABLED || '1') === '1') {
  startNatsPublisher();
}

console.log('🚀 Starting analytics-only process (polling Influx)');
console.log('🔧 Config:', JSON.stringify({
  enabled: anomalyConfig.enabled,
  z: anomalyConfig.zScoreThreshold,
  pct: anomalyConfig.percentageChangeThreshold,
  shortMin: anomalyConfig.shortTermWindow,
  longMin: anomalyConfig.longTermWindow,
  maWinSec: anomalyConfig.movingAverageWindowSeconds,
  POLL_INTERVAL_MS,
  LOOKBACK_SECONDS,
  FETCH_LIMIT,
  SYMBOLS
}, null, 2));

// Rolling aggregate state
let aggLastPrint = 0;
type AggEvent = { ts: number; symbol: string; severity: 'LOW'|'MEDIUM'|'HIGH'|'CRITICAL'; method?: string; price?: number; baseline?: number };
let aggEvents: AggEvent[] = [];


// Per-symbol watermark to avoid re-processing
const lastSeen = new Map<string, number>(); // ms epoch

function buildQuery(): string {
  const symFilter = SYMBOLS.length > 0 ? `AND symbol IN (${SYMBOLS.map(s => `'${s}'`).join(',')})` : '';

  return `
    SELECT symbol, event_type, mark_price, index_price, estimated_settle_price, funding_rate, next_funding_time, time
    FROM crypto_mark_prices
    WHERE time >= now() - INTERVAL '${LOOKBACK_SECONDS} seconds'
    ${symFilter}
    ORDER BY time ASC
    LIMIT ${FETCH_LIMIT}
  `;
}

function toProcessed(row: any): ProcessedMarkPriceData | null {
  try {
    const t = new Date(row.time);
    if (isNaN(t.getTime())) return null;
    return {
      symbol: row.symbol,
      event_type: row.event_type || 'markPriceUpdate',
      mark_price: Number(row.mark_price),
      index_price: Number(row.index_price),
      estimated_settle_price: Number(row.estimated_settle_price),
      funding_rate: Number(row.funding_rate),
      next_funding_time: Number(row.next_funding_time),
      timestamp: t
    };
  } catch {
    return null;
  }
}

// Log row count per poll
console.log(`⏱️ Polling last ${LOOKBACK_SECONDS}s (limit ${FETCH_LIMIT}) for symbols: ${SYMBOLS.length ? SYMBOLS.join(',') : 'ALL'}`);

async function pollOnce() {
  const sql = buildQuery();
  const iter: any = client.query(sql);
  const rows: any[] = [];

  if (iter && typeof iter[Symbol.asyncIterator] === 'function') {
    for await (const row of iter) rows.push(row);
  } else {
    const awaited = await iter;
    if (awaited && typeof awaited[Symbol.asyncIterator] === 'function') {
      for await (const row of awaited) rows.push(row);
    } else if (Array.isArray(awaited)) {
      rows.push(...awaited);
    }
  }

  let scanned = 0, processed = 0, alerted = 0;
  let printed = 0;
  for (const row of rows) {
    scanned++;
    const p = toProcessed(row);
    if (!p) continue;
    const key = p.symbol;
    const ts = p.timestamp.getTime();
    const last = lastSeen.get(key) || 0;
    if (ts <= last) continue;
    const alert = await anomalyService.processForAnomalies(p);
    if (alert) {
      alerted++;
      // Prefer a method with a meaningful baseline to compute Δ%
      const top = alert.detectionResults.find(r => r.method === 'PERCENTAGE_CHANGE')
        || alert.detectionResults.find(r => r.method === 'Z_SCORE')
        || alert.detectionResults.find(r => r.method === 'MOVING_AVERAGE_DEVIATION')
        || alert.detectionResults[0];
      const sev = (alert.severity || 'MEDIUM') as any;
      const sevOrd = severityOrder[(sev as 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL')] || 2;
      const minOrd = severityOrder[MIN_SEVERITY];

      // Record into rolling aggregate (always)
      aggEvents.push({ ts: Date.now(), symbol: alert.symbol, severity: alert.severity, method: top?.method, price: (top as any)?.currentValue ?? alert.rawData.mark_price, baseline: (top as any)?.baselineValue });

      if (PRINT_ALERTS && printed < MAX_ALERTS_PER_POLL && sevOrd >= minOrd) {
        console.log(`🚨 Alert: ${alert.symbol} ${alert.severity} — ${top?.method || ''} score=${(top?.score ?? 0).toFixed(4)} thr=${top?.threshold} @ ${alert.timestamp.toISOString()} — ${top?.message || alert.message}`);
        printed++;
      }

      // (aggregate printing moved to end-of-poll)

    }
    processed++;
    lastSeen.set(key, ts);
  }
  // Rolling aggregate print (throttled, at end of poll)
  const nowAgg = Date.now();
  if (nowAgg - aggLastPrint >= AGG_SUMMARY_EVERY_MS) {
    const cutoff = nowAgg - ROLLING_WINDOW_SEC * 1000;
    // Drop old events
    aggEvents = aggEvents.filter(e => e.ts >= cutoff);

    const totals = aggEvents.reduce((acc, e) => {
      acc.total++;
      acc.bySeverity[e.severity] = (acc.bySeverity[e.severity] || 0) + 1;
      acc.bySymbol[e.symbol] = (acc.bySymbol[e.symbol] || 0) + 1;
      return acc;
    }, { total: 0, bySeverity: {} as Record<string, number>, bySymbol: {} as Record<string, number> });

    const bySymbolDetails: Record<string, { count: number; latestPrice?: number; latestBaseline?: number; deltaPct?: number }> = {};
    for (const e of aggEvents) {
      const ref = bySymbolDetails[e.symbol] || { count: 0 };
      ref.count++;
      if (typeof e.price === 'number') ref.latestPrice = e.price;
      if (typeof e.baseline === 'number') ref.latestBaseline = e.baseline;
      bySymbolDetails[e.symbol] = ref;
    }
    for (const sym of Object.keys(bySymbolDetails)) {
      const info = bySymbolDetails[sym];
      if (typeof info.latestPrice === 'number' && typeof info.latestBaseline === 'number' && info.latestBaseline !== 0) {
        info.deltaPct = ((info.latestPrice - info.latestBaseline) / info.latestBaseline) * 100;
      }
    }

    const topSymbols = Object.entries(bySymbolDetails)
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, TOP_SYMBOLS_COUNT)
      .map(([sym, info]) => {
        const pricePart = typeof info.latestPrice==='number' ? `@${info.latestPrice}` : '';
        const deltaPart = typeof info.deltaPct==='number' ? `(${info.deltaPct>=0?'+':''}${info.deltaPct.toFixed(2)}%)` : '';
        return `${sym}:${info.count}${pricePart}${deltaPart}`;
      })
      .join(', ');

    if ((AGG_PRINT_WHEN_ZERO || totals.total > 0) && AGG_PRINT_ENABLED) {
      console.log(`📈 ${ROLLING_WINDOW_SEC}s aggregate — total=${totals.total} bySeverity=${JSON.stringify(totals.bySeverity)} topSymbols=[${topSymbols}]`);
    }

    aggLastPrint = nowAgg;
  }
}

async function loop() {
  try {
    await pollOnce();
  } catch (e) {
    console.error('Analytics loop error:', (e as any)?.message || e);
  } finally {
    setTimeout(loop, POLL_INTERVAL_MS);
  }
}

loop();

