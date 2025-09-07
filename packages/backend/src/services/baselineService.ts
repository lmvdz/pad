/**
 * Statistical baseline calculation service for anomaly detection
 */

import { InfluxDBClient } from '@influxdata/influxdb3-client';
import { StatisticalBaseline, AppError, ErrorType, AnomalyDetectionConfig } from '@/types';

/**
 * Service for calculating and caching statistical baselines
 */
export class BaselineService {
  private cache = new Map<string, StatisticalBaseline>();
  private client: InfluxDBClient;
  private config: AnomalyDetectionConfig;

  constructor(client: InfluxDBClient, config: AnomalyDetectionConfig) {
    this.client = client;
    this.config = config;
  }

  /**
   * Sanitize symbol to avoid malformed SQL. Allows only A-Z, 0-9, and a few safe chars.
   */
  private sanitizeSymbol(symbol: string): string {
    const cleaned = symbol.toUpperCase().trim();
    if (!/^[A-Z0-9:_-]+$/.test(cleaned)) {
      throw new AppError(
        ErrorType.BASELINE_CALCULATION_ERROR,
        `Invalid symbol for query: ${symbol}`
      );
    }
    return cleaned;
  }

  /**
   * Get statistical baseline for a symbol, using cache if available and fresh
   */
  async getBaseline(symbol: string): Promise<StatisticalBaseline | null> {
    const cacheKey = symbol;
    const cached = this.cache.get(cacheKey);

    // Check if cached data is still fresh
    if (cached && this.isCacheFresh(cached)) {
      return cached;
    }

    // Calculate new baseline
    try {
      const baseline = await this.calculateBaseline(symbol);
      if (baseline) {
        this.cache.set(cacheKey, baseline);
      }
      return baseline;
    } catch (error) {
      throw new AppError(
        ErrorType.BASELINE_CALCULATION_ERROR,
        `Failed to calculate baseline for ${symbol}`,
        error as Error
      );
    }
  }

  /**
   * Calculate statistical baseline for a symbol using InfluxDB queries
   */
  private async calculateBaseline(symbol: string): Promise<StatisticalBaseline | null> {
    const shortTermQuery = this.buildBaselineQuery(symbol, this.config.shortTermWindow);
    const longTermQuery = this.buildBaselineQuery(symbol, this.config.longTermWindow);
    const movingAverageQuery = this.buildMovingAverageQuery(symbol);

    try {
      // Execute queries in parallel
      const [shortTermResult, longTermResult, movingAverageResult] = await Promise.all([
        this.executeQuery(shortTermQuery),
        this.executeQuery(longTermQuery),
        this.executeQuery(movingAverageQuery)
      ]);

      // Parse results
      const shortTermStats = this.parseStatisticalResult(shortTermResult);
      const longTermStats = this.parseStatisticalResult(longTermResult);
      const movingAverage = this.parseMovingAverageResult(movingAverageResult);

      // Validate we have enough data points
      if (!shortTermStats || shortTermStats.count < this.config.minDataPoints) {
        // console.warn(`Insufficient data points for ${symbol}: ${shortTermStats?.count || 0} < ${this.config.minDataPoints}`);
        return null;
      }

      return {
        symbol,
        shortTermMean: shortTermStats.mean,
        shortTermStdDev: shortTermStats.stddev,
        longTermMean: longTermStats?.mean || shortTermStats.mean,
        longTermStdDev: longTermStats?.stddev || shortTermStats.stddev,
        movingAverage: movingAverage || shortTermStats.mean,
        dataPoints: shortTermStats.count,
        lastUpdated: new Date()
      };

    } catch (error) {
      throw new AppError(
        ErrorType.BASELINE_CALCULATION_ERROR,
        `Failed to execute baseline queries for ${symbol}`,
        error as Error
      );
    }
  }

  /**
   * Build SQL query for statistical baseline calculation
   */
  private buildBaselineQuery(symbol: string, windowMinutes: number): string {
    const safeSymbol = this.sanitizeSymbol(symbol);
    return `
      SELECT
        AVG(mark_price) as mean_price,
        STDDEV(mark_price) as stddev_price,
        COUNT(*) as data_count
      FROM crypto_mark_prices
      WHERE symbol = '${safeSymbol}'
        AND time >= now() - INTERVAL '${windowMinutes} minutes'
    `;
  }

  /**
   * Build SQL query for moving average calculation
   */
  private buildMovingAverageQuery(symbol: string): string {
    // Use time-based window for moving average. We compute average of mark_price over the last
    // configured seconds (movingAverageWindowSeconds) by filtering the time range appropriately
    // and taking the average. As we only need the latest moving average, select from the last
    // movingAverageWindowSeconds and compute AVG.
    const windowSeconds = this.config.movingAverageWindowSeconds;
    const safeSymbol = this.sanitizeSymbol(symbol);
    return `
      SELECT
        AVG(mark_price) as moving_avg
      FROM crypto_mark_prices
      WHERE symbol = '${safeSymbol}'
        AND time >= now() - INTERVAL '${Math.max(windowSeconds, 1)} seconds'
      LIMIT 1
    `;
  }

  /**
   * Execute InfluxDB query and return results
   */
  private async executeQuery(query: string): Promise<any[]> {
    try {
      const resultOrIterable: any = this.client.query(query);

      // Handle AsyncIterable (preferred behavior of InfluxDB v3 client)
      if (resultOrIterable && typeof resultOrIterable[Symbol.asyncIterator] === 'function') {
        const rows: any[] = [];
        for await (const row of resultOrIterable) {
          rows.push(row);
        }
        return rows;
      }

      // If the client returns a Promise, await it and check again
      const awaited: any = await resultOrIterable;
      if (awaited && typeof awaited[Symbol.asyncIterator] === 'function') {
        const rows: any[] = [];
        for await (const row of awaited) {
          rows.push(row);
        }
        return rows;
      }

      // If we received a plain array or a sync iterable, convert accordingly
      if (Array.isArray(awaited)) {
        return awaited;
      }
      if (awaited && typeof awaited[Symbol.iterator] === 'function') {
        return Array.from(awaited as Iterable<any>);
      }

      throw new Error('Unexpected query result type from InfluxDB client');
    } catch (error) {
      throw new AppError(
        ErrorType.BASELINE_CALCULATION_ERROR,
        'Failed to execute InfluxDB query',
        error as Error
      );
    }
  }

  /**
   * Parse statistical query result
   */
  private parseStatisticalResult(result: any[]): { mean: number; stddev: number; count: number } | null {
    if (!result || result.length === 0) {
      return null;
    }

    const row = result[0];
    const mean = parseFloat(row.mean_price);
    const stddev = parseFloat(row.stddev_price);
    const count = parseInt(row.data_count);

    if (isNaN(mean) || isNaN(stddev) || isNaN(count)) {
      return null;
    }

    return { mean, stddev, count };
  }

  /**
   * Parse moving average query result
   */
  private parseMovingAverageResult(result: any[]): number | null {
    if (!result || result.length === 0) {
      return null;
    }

    const movingAvg = parseFloat(result[0].moving_avg);
    return isNaN(movingAvg) ? null : movingAvg;
  }

  /**
   * Check if cached baseline is still fresh
   */
  private isCacheFresh(baseline: StatisticalBaseline): boolean {
    const now = new Date();
    const cacheAgeMinutes = (now.getTime() - baseline.lastUpdated.getTime()) / (1000 * 60);
    return cacheAgeMinutes < this.config.baselineCacheTtlMinutes;
  }

  /**
   * Clear cache for a specific symbol or all symbols
   */
  clearCache(symbol?: string): void {
    if (symbol) {
      this.cache.delete(symbol);
    } else {
      this.cache.clear();
    }
  }

  /**
   * Get cache statistics for monitoring
   */
  getCacheStats(): { size: number; symbols: string[] } {
    return {
      size: this.cache.size,
      symbols: Array.from(this.cache.keys())
    };
  }
}
