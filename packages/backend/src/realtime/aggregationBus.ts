import { EventEmitter } from 'events';
import { visualizationBus } from '@/realtime/visualizationBus';
import type { ProcessedMarkPriceData } from '@/types';

export type IntervalString = '100ms' | '250ms' | '500ms' | '1s' | '2s' | '5s' | '10s' | '30s';

export function parseIntervalToMs(interval: IntervalString | string | undefined): number {
  switch ((interval || '1s').toString()) {
    case '100ms': return 100;
    case '250ms': return 250;
    case '500ms': return 500;
    case '1s': return 1000;
    case '2s': return 2000;
    case '5s': return 5000;
    case '10s': return 10000;
    case '30s': return 30000;
    default: {
      // Fallback: try parse numeric ms
      const n = Number(interval);
      return isFinite(n) && n > 0 ? n : 1000;
    }
  }
}

export function toIntervalString(ms: number): IntervalString {
  switch (ms) {
    case 100: return '100ms';
    case 250: return '250ms';
    case 500: return '500ms';
    case 1000: return '1s';
    case 2000: return '2s';
    case 5000: return '5s';
    case 10000: return '10s';
    case 30000: return '30s';
    default: return '1s';
  }
}

export interface AggregatedBar {
  type: 'viz_aggregate';
  symbol: string;
  interval: IntervalString; // e.g., '1s'
  ts_bucket: number;        // bucket start timestamp (ms)
  count: number;            // total tick count in this bucket
  ratioToMedian?: number;   // current count / rolling median over baseline window
  // optional debug/meta
  baselineWindowMs?: number;
  sampleSize?: number;      // number of buckets in baseline window
}

type Bucket = {
  ts_bucket: number;
  count: number;
}

/**
 * Aggregates incoming ticks from visualizationBus into fixed time buckets per interval and symbol,
 * and emits snapshot updates as AggregatedBar objects.
 */
class AggregationBus extends EventEmitter {
  private intervals: number[];
  // Map<intervalMs, Map<symbol, Bucket>>
  private buckets: Map<number, Map<string, Bucket>> = new Map();
  // Rolling history of closed buckets for baseline stats
  // Map<intervalMs, Map<symbol, { counts: number[]; sum: number; maxLen: number; lastAddedBucket?: number }>>
  private history: Map<number, Map<string, { counts: number[]; sum: number; maxLen: number; lastAddedBucket?: number }>> = new Map();
  private stopFn: (() => void) | null = null;

  constructor() {
    super();
    // Drive server-side aggregator intervals via env to avoid overlap with aggTrade defaults
    const envIntervals = (process.env.VIZ_SERVER_INTERVALS || '').trim();
    if (envIntervals) {
      const parts = envIntervals.split(',').map(s => s.trim()).filter(Boolean);
      const msVals = parts.map(p => {
        // allow both '10s' and numeric ms
        const asNum = Number(p);
        return isFinite(asNum) && asNum > 0 ? asNum : parseIntervalToMs(p);
      }).filter(n => n > 0);
      this.intervals = msVals.length ? Array.from(new Set(msVals)).sort((a,b) => a-b) : [10000, 30000];
    } else {
      this.intervals = [10000, 30000]; // default to 10s & 30s to avoid overlap with aggTrade (<= 5s)
    }

    for (const ms of this.intervals) {
      this.buckets.set(ms, new Map());
      this.history.set(ms, new Map());
    }
    // Subscribe to raw visualization ticks and build aggregates
    this.stopFn = visualizationBus.onTick((tick: ProcessedMarkPriceData) => {
      const symbol = String(tick.symbol || '').toUpperCase();
      const ts = (tick.timestamp instanceof Date) ? +tick.timestamp : Date.now();
      const price = Number(tick.mark_price || tick.index_price || 0);
      if (!symbol || !isFinite(price) || price <= 0) return;

      for (const intervalMs of this.intervals) {
        const bucketStart = Math.floor(ts / intervalMs) * intervalMs;
        const symBuckets = this.buckets.get(intervalMs)!;
        let b = symBuckets.get(symbol);
        if (!b || b.ts_bucket !== bucketStart) {
          // flush previous bucket by emitting a final snapshot
          if (b && b.ts_bucket < bucketStart) {
            this.emitAggregate(symbol, intervalMs, b);
          }
          // start new bucket
          b = {
            ts_bucket: bucketStart,
            count: 0,
          };
          symBuckets.set(symbol, b);
        }
        // update current bucket: just tick count
        b.count += 1;
        // emit snapshot on each tick (cheap vs raw ticks)
        this.emitAggregate(symbol, intervalMs, b);
      }
    });

    // Periodic flush to emit any lingering buckets
    setInterval(() => {
      const now = Date.now();
      for (const intervalMs of this.intervals) {
        const symBuckets = this.buckets.get(intervalMs)!;
        for (const [symbol, b] of symBuckets) {
          if (b.ts_bucket + intervalMs <= now) {
            this.emitAggregate(symbol, intervalMs, b);
          }
        }
      }
    }, 1000).unref?.();
  }

  private emitAggregate(symbol: string, intervalMs: number, b: Bucket) {
    // Compute baseline stats from rolling history of CLOSED buckets
    const histByInterval = this.history.get(intervalMs)!;
    const baselineWindowMs = 60_000; // 60 seconds baseline by default
    const maxLen = Math.max(1, Math.ceil(baselineWindowMs / intervalMs));
    let hist = histByInterval.get(symbol);
    if (!hist) {
      hist = { counts: [], sum: 0, maxLen, lastAddedBucket: undefined };
      histByInterval.set(symbol, hist);
    } else {
      hist.maxLen = maxLen; // keep in sync if interval table changes
    }

    const currentCount = b.count || 0;

    // Only add to history when the bucket is closed and not already added
    const bucketClosed = Date.now() >= (b.ts_bucket + intervalMs);
    if (bucketClosed && hist.lastAddedBucket !== b.ts_bucket) {
      hist.counts.push(currentCount);
      hist.sum += currentCount;
      if (hist.counts.length > hist.maxLen) {
        const removed = hist.counts.shift()!;
        hist.sum -= removed;
      }
      hist.lastAddedBucket = b.ts_bucket;
    }

    const sampleSize = hist.counts.length;
    let ratioToMedian = 1;
    if (sampleSize > 0) {
      const sorted = [...hist.counts].sort((a,b) => a-b);
      const mid = Math.floor(sorted.length / 2);
      const median = sorted.length % 2 ? sorted[mid] : (sorted[mid-1] + sorted[mid]) / 2;
      ratioToMedian = median > 0 ? currentCount / median : 1;
    }

    const payload: AggregatedBar = {
      type: 'viz_aggregate',
      symbol,
      interval: toIntervalString(intervalMs),
      ts_bucket: b.ts_bucket,
      count: currentCount,
      ratioToMedian,
      baselineWindowMs,
      sampleSize,
    };
    this.emit('aggregate', payload);
  }

  onAggregate(listener: (bar: AggregatedBar) => void) {
    this.on('aggregate', listener);
    return { stop: () => this.off('aggregate', listener) };
  }

  stop() { if (this.stopFn) this.stopFn(); this.stopFn = null; }
}

export const aggregationBus = new AggregationBus();
export type AggregationBusEvent = 'aggregate';

