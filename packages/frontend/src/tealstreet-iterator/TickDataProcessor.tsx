/**
 * Tick Data Processor for Real-Time Trade Visualization
 * Handles filtering, buffering, and processing of ProcessedMarkPriceData
 */

export interface ProcessedMarkPriceData {
  symbol: string;
  event_type: string;
  mark_price: number;
  index_price: number;
  estimated_settle_price: number;
  funding_rate: number;
  next_funding_time?: number;
  timestamp: Date;
}

export interface TickData {
  id: string;
  symbol: string;
  price: number;
  timestamp: number;
  type: 'buy' | 'sell' | 'neutral';
  volume?: number;
  isAggressive?: boolean;
}

export type TickFilterType = 'all' | 'buy' | 'sell' | 'large_volume' | 'aggressive_buy' | 'aggressive_sell';

export interface TickFilter {
  type: TickFilterType;
  symbol?: string;
  volumeThreshold?: number;
}

export interface AggregatedBucket {
  startTime: number;
  endTime: number;
  open: number | null;
  close: number | null;
  high: number | null;
  low: number | null;
  avgPrice: number | null;
  volume: number; // sum of |delta price| as proxy
  buyCount: number;
  sellCount: number;
  totalCount: number;
  direction: 'up' | 'down' | 'neutral';
}


export class TickDataProcessor {
  private tickBuffer: Map<string, TickData[]> = new Map();
  private readonly maxBufferSize = 1000;
  private readonly timeWindowMs = 5000; // 5 seconds
  private lastPrices: Map<string, number> = new Map();
  private volumeThresholds: Map<string, number> = new Map();

  /**
   * Process incoming mark price data and convert to tick data
   */
  processMarkPriceData(data: ProcessedMarkPriceData): TickData {
    const timestamp = data.timestamp.getTime();
    const currentPrice = data.mark_price;
    const lastPrice = this.lastPrices.get(data.symbol);

    // Determine tick type based on price movement
    let type: 'buy' | 'sell' | 'neutral' = 'neutral';
    if (lastPrice !== undefined) {
      if (currentPrice > lastPrice) {
        type = 'buy';
      } else if (currentPrice < lastPrice) {
        type = 'sell';
      }
    }

    // Update last price
    this.lastPrices.set(data.symbol, currentPrice);

    // Calculate volume (using price change magnitude as proxy)
    const volume = lastPrice ? Math.abs(currentPrice - lastPrice) : 0;

    // Determine if aggressive (significant price movement)
    const priceChangePercent = lastPrice ? Math.abs((currentPrice - lastPrice) / lastPrice) : 0;
    const isAggressive = priceChangePercent > 0.001; // 0.1% threshold

    const tick: TickData = {
      id: `${data.symbol}_${timestamp}_${Math.random().toString(36).substring(2, 11)}`,
      symbol: data.symbol,
      price: currentPrice,
      timestamp,
      type,
      volume,
      isAggressive
    };

    // Add to buffer
    this.addToBuffer(data.symbol, tick);

    return tick;
  }

  /**
   * Add tick to symbol buffer and maintain size/time limits
   */
  private addToBuffer(symbol: string, tick: TickData): void {
    if (!this.tickBuffer.has(symbol)) this.tickBuffer.set(symbol, []);
    const buffer = this.tickBuffer.get(symbol)!;

    // Maintain sorted order by timestamp via binary search insertion
    const idx = this.binarySearch(buffer, tick.timestamp);
    buffer.splice(idx, 0, tick);

    // Drop outdated ticks in bulk using binary search
    const cutoffTime = Date.now() - this.timeWindowMs;
    const cutoffIdx = this.binarySearch(buffer, cutoffTime);
    if (cutoffIdx > 0) buffer.splice(0, cutoffIdx);

    // Enforce max buffer size from oldest end
    if (buffer.length > this.maxBufferSize) buffer.splice(0, buffer.length - this.maxBufferSize);
  }

  private binarySearch(arr: TickData[], timestamp: number): number {
    let l = 0, r = arr.length;
    while (l < r) {
      const m = (l + r) >> 1;
      if (arr[m].timestamp < timestamp) l = m + 1; else r = m;
    }
    return l;
  }

  /**
   * Get filtered ticks for visualization
   */
  getFilteredTicks(filter: TickFilter): TickData[] {
    const result: TickData[] = [];

    // Generator to iterate without creating intermediate arrays
    const self = this;
    function* iterTicks() {
      if (filter.symbol) {
        const buf = self.tickBuffer.get(filter.symbol);
        if (buf) yield* buf;
      } else {
        for (const buf of self.tickBuffer.values()) yield* buf;
      }
    }

    for (const tick of iterTicks()) {
      if (this.matchesFilter(tick, filter)) {
        result.push(tick);
      }
    }

    // Only sort if sequence is not already non-decreasing
    if (result.length > 1 && result[0].timestamp > result[result.length - 1].timestamp) {
      result.sort((a, b) => a.timestamp - b.timestamp);
    }
    return result;
  }

  private matchesFilter(tick: TickData, filter: TickFilter): boolean {
    switch (filter.type) {
      case 'all': return true;
      case 'buy': return tick.type === 'buy';
      case 'sell': return tick.type === 'sell';
      case 'large_volume': {
        const threshold = filter.volumeThreshold ?? this.getVolumeThreshold(tick.symbol);
        return (tick.volume || 0) > threshold;
      }
      case 'aggressive_buy': return tick.type === 'buy' && !!tick.isAggressive;
      case 'aggressive_sell': return tick.type === 'sell' && !!tick.isAggressive;
      default: return true;
    }
  }

  /**
   * Get dynamic volume threshold for a symbol
   */
  private getVolumeThreshold(symbol: string): number {
    const cached = this.volumeThresholds.get(symbol);
    if (cached !== undefined) return cached;

    const buffer = this.tickBuffer.get(symbol);
    if (!buffer || buffer.length === 0) return 0;

    const volumes = buffer.map(t => t.volume || 0).filter(v => v > 0);
    if (volumes.length === 0) return 0;

    const k = Math.floor(volumes.length * 0.75);
    const threshold = this.quickSelect(volumes, k);

    this.volumeThresholds.set(symbol, threshold);
    return threshold;
  }

  private quickSelect(arr: number[], k: number): number {
    let left = 0, right = arr.length - 1;
    while (true) {
      if (left === right) return arr[left];
      const pivotIndex = left + Math.floor(Math.random() * (right - left + 1));
      const pivot = arr[pivotIndex];
      // Partition
      let i = left, lt = left, gt = right;
      while (i <= gt) {
        if (arr[i] < pivot) { [arr[lt], arr[i]] = [arr[i], arr[lt]]; lt++; i++; }
        else if (arr[i] > pivot) { [arr[gt], arr[i]] = [arr[i], arr[gt]]; gt--; }
        else { i++; }
      }
      if (k < lt) right = lt - 1;
      else if (k > gt) left = gt + 1;
      else return arr[k];
    }
  }

  /**
   * Update volume thresholds (called periodically)
   */
  updateVolumeThresholds(): void {
    this.volumeThresholds.clear();
    // Thresholds will be recalculated on next access
  }

  /**
   * Get ticks within time range
   */
  getTicksInTimeRange(startTime: number, endTime: number, symbol?: string): TickData[] {
    const out: TickData[] = [];
    if (symbol) {
      const buf = this.tickBuffer.get(symbol);
      if (!buf || buf.length === 0) return out;
      const startIdx = this.binarySearch(buf, startTime);
      // Advance until > endTime
      for (let i = startIdx; i < buf.length; i++) {
        const t = buf[i];
        if (t.timestamp > endTime) break;
        out.push(t);
      }
      return out; // already sorted
    }

    // All symbols: slice each buffer via binary search, then push (mostly sorted by buffer)
    for (const buf of this.tickBuffer.values()) {
      if (!buf || buf.length === 0) continue;
      const startIdx = this.binarySearch(buf, startTime);
      for (let i = startIdx; i < buf.length; i++) {
        const t = buf[i];
        if (t.timestamp > endTime) break;
        out.push(t);
      }
    }
    // Best-effort: only sort if needed
    if (out.length > 1 && out[0].timestamp > out[out.length - 1].timestamp) {
      out.sort((a, b) => a.timestamp - b.timestamp);
    }
    return out;
  }

  /**
   * Clear old data beyond time window
   */
  cleanup(): void {
    const cutoffTime = Date.now() - this.timeWindowMs;
    for (const [symbol, buffer] of this.tickBuffer.entries()) {
      if (!buffer || buffer.length === 0) {
        this.tickBuffer.delete(symbol);
        this.lastPrices.delete(symbol);
        this.volumeThresholds.delete(symbol);
        continue;
      }
      const cutoffIdx = this.binarySearch(buffer, cutoffTime);
      if (cutoffIdx > 0) buffer.splice(0, cutoffIdx);
      if (buffer.length === 0) {
        this.tickBuffer.delete(symbol);
        this.lastPrices.delete(symbol);
        this.volumeThresholds.delete(symbol);
      }
    }
  }

  /**
   * Get recent tick rate for performance monitoring
   */
  getTickRate(symbol?: string, timeWindowMs: number = 1000): number {
    const cutoffTime = Date.now() - timeWindowMs;
    let count = 0;

    if (symbol) {
      const buf = this.tickBuffer.get(symbol);
      if (buf && buf.length) {
        const idx = this.binarySearch(buf, cutoffTime);
        count = buf.length - idx;
      }
    } else {
      for (const buf of this.tickBuffer.values()) {
        if (!buf || !buf.length) continue;
        const idx = this.binarySearch(buf, cutoffTime);
        count += (buf.length - idx);
      }
    }

    return count / (timeWindowMs / 1000); // ticks per second
  }

  /**
   * Get buffer statistics
   */
  getStats(): { totalTicks: number; symbolCount: number; oldestTick?: number } {
    let totalTicks = 0;
    let oldestTick: number | undefined;

    for (const buffer of this.tickBuffer.values()) {
      totalTicks += buffer.length;
      if (buffer.length > 0) {
        const oldest = buffer[0].timestamp;
        if (oldestTick === undefined || oldest < oldestTick) {
          oldestTick = oldest;
        }
      }
    }

    return {
      totalTicks,
      symbolCount: this.tickBuffer.size,
      oldestTick
    };
  }


  /**
   * Aggregate ticks into fixed time buckets for visualization
   */
  getAggregatedBuckets(intervalMs: number, timeWindowMs: number = 5000, symbol?: string): AggregatedBucket[] {
    const endTime = Date.now();
    const startTime = endTime - timeWindowMs;

    const ticks = this.getTicksInTimeRange(startTime, endTime, symbol);
    if (ticks.length === 0) return this.createEmptyBuckets(startTime, endTime, intervalMs);

    const bucketMap = new Map<number, TickData[]>();
    for (const t of ticks) {
      const key = Math.floor(t.timestamp / intervalMs) * intervalMs;
      const group = bucketMap.get(key) || [];
      group.push(t);
      bucketMap.set(key, group);
    }

    const result: AggregatedBucket[] = [];
    for (let t = startTime; t < endTime; t += intervalMs) {
      const key = Math.floor(t / intervalMs) * intervalMs;
      const group = bucketMap.get(key) || [];
      if (group.length === 0) {
        result.push(this.createEmptyBucket(key, Math.min(key + intervalMs, endTime)));
        continue;
      }
      result.push(this.aggregateGroup(group, key, Math.min(key + intervalMs, endTime)));
    }
    return result;
  }

  private aggregateGroup(group: TickData[], startTime: number, endTime: number): AggregatedBucket {
    let open = group[0].price;
    let close = group[group.length - 1].price;
    let high = group[0].price;
    let low = group[0].price;
    let sum = 0, vol = 0, buy = 0, sell = 0;
    for (const g of group) {
      if (g.price > high) high = g.price;
      if (g.price < low) low = g.price;
      sum += g.price;
      vol += g.volume || 0;
      if (g.type === 'buy') buy++; else if (g.type === 'sell') sell++;
    }
    const direction: 'up' | 'down' | 'neutral' = close > open ? 'up' : close < open ? 'down' : 'neutral';
    return {
      startTime,
      endTime,
      open,
      close,
      high,
      low,
      avgPrice: sum / group.length,
      volume: vol,
      buyCount: buy,
      sellCount: sell,
      totalCount: group.length,
      direction
    };
  }

  private createEmptyBucket(startTime: number, endTime: number): AggregatedBucket {
    return { startTime, endTime, open: null, close: null, high: null, low: null, avgPrice: null, volume: 0, buyCount: 0, sellCount: 0, totalCount: 0, direction: 'neutral' };
  }

  private createEmptyBuckets(startTime: number, endTime: number, intervalMs: number): AggregatedBucket[] {
    const buckets: AggregatedBucket[] = [];
    for (let t = startTime; t < endTime; t += intervalMs) {
      buckets.push(this.createEmptyBucket(t, Math.min(t + intervalMs, endTime)));
    }
    return buckets;
  }

  /** Get a simple recent trend from the last two non-empty buckets */
  getRecentTrend(intervalMs: number, timeWindowMs: number = 5000, symbol?: string): 'up' | 'down' | 'neutral' {
    const buckets = this.getAggregatedBuckets(intervalMs, timeWindowMs, symbol);
    const nonEmpty = buckets.filter(b => b.totalCount > 0 && b.open != null && b.close != null);
    if (nonEmpty.length < 2) return 'neutral';
    const last = nonEmpty[nonEmpty.length - 1];
    const prev = nonEmpty[nonEmpty.length - 2];
    const delta = (last.close! - last.open!) + (prev.close! - prev.open!);
    if (delta > 0) return 'up';
    if (delta < 0) return 'down';
    return 'neutral';
  }

  /** Aggregate using a TickFilter (buy/sell/large/aggressive) across all symbols or a specific symbol in filter.symbol */
  getAggregatedBucketsForFilter(filter: TickFilter, intervalMs: number, timeWindowMs: number = 5000): AggregatedBucket[] {
    const endTime = Date.now();
    const startTime = endTime - timeWindowMs;

    // Pull only ticks in window first
    const windowTicks = this.getTicksInTimeRange(startTime, endTime, filter.symbol);

    // Apply filter predicate without extra allocations
    const filtered: TickData[] = [];
    for (const t of windowTicks) if (this.matchesFilter(t, filter)) filtered.push(t);

    if (filtered.length === 0) return this.createEmptyBuckets(startTime, endTime, intervalMs);

    const bucketMap = new Map<number, TickData[]>();
    for (const tick of filtered) {
      const key = Math.floor(tick.timestamp / intervalMs) * intervalMs;
      const group = bucketMap.get(key) || [];
      group.push(tick);
      bucketMap.set(key, group);
    }

    const result: AggregatedBucket[] = [];
    for (let t = startTime; t < endTime; t += intervalMs) {
      const key = Math.floor(t / intervalMs) * intervalMs;
      const group = bucketMap.get(key) || [];
      result.push(group.length === 0
        ? this.createEmptyBucket(key, Math.min(key + intervalMs, endTime))
        : this.aggregateGroup(group, key, Math.min(key + intervalMs, endTime)));
    }
    return result;
  }

  // Optional: incremental cache for aggregated buckets (short-lived)
  private lastAggregation: Map<string, { timestamp: number; data: AggregatedBucket[] }> = new Map();

  getAggregatedBucketsIncremental(intervalMs: number, timeWindowMs: number = 5000, symbol?: string): AggregatedBucket[] {
    const key = `${intervalMs}_${timeWindowMs}_${symbol || 'all'}`;
    const cached = this.lastAggregation.get(key);
    const now = Date.now();
    if (cached && now - cached.timestamp < 100) return cached.data;
    const data = this.getAggregatedBuckets(intervalMs, timeWindowMs, symbol);
    this.lastAggregation.set(key, { timestamp: now, data });
    return data;
  }


}
