/**
 * Performance benchmarks and optimization validation tests
 */

import { AnomalyService } from '@/services/anomalyService';
import { getAnomalyConfig } from '@/config/anomalyConfig';
import { AnomalyAlert, ProcessedMarkPriceData } from '@/types';

// Mock InfluxDB client for performance testing
class PerformanceMockClient {
  private queryDelay: number;
  private writeDelay: number;

  constructor(queryDelay = 10, writeDelay = 5) {
    this.queryDelay = queryDelay;
    this.writeDelay = writeDelay;
  }

  async query(sql: string): Promise<any[]> {
    await new Promise(resolve => setTimeout(resolve, this.queryDelay));
    
    // Return realistic mock data
    return [{
      mean_price: 50000 + Math.random() * 1000,
      stddev_price: 800 + Math.random() * 200,
      data_count: 100,
      moving_avg: 50000 + Math.random() * 500
    }];
  }

  async write(data: string): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, this.writeDelay));
  }

  setDelays(queryDelay: number, writeDelay: number) {
    this.queryDelay = queryDelay;
    this.writeDelay = writeDelay;
  }
}

const createTestData = (symbol: string, price: number): ProcessedMarkPriceData => ({
  symbol,
  event_type: 'markPriceUpdate',
  mark_price: price,
  index_price: price * 0.999,
  estimated_settle_price: price * 1.001,
  funding_rate: 0.0001,
  next_funding_time: Date.now() + 8 * 60 * 60 * 1000,
  timestamp: new Date()
});

describe('Performance Benchmarks', () => {
  let mockClient: PerformanceMockClient;
  let anomalyService: AnomalyService;

  beforeEach(() => {
    mockClient = new PerformanceMockClient();
    const config = {
      ...getAnomalyConfig(),
      enabled: true,
      minDataPoints: 10 // Lower for testing
    };
    anomalyService = new AnomalyService(mockClient as any, config);
  });

  describe('Single Detection Performance', () => {
    test('should complete anomaly detection within acceptable time', async () => {
      const testData = createTestData('BTCUSDT', 50000);
      const startTime = Date.now();
      
      await anomalyService.processForAnomalies(testData);
      
      const duration = Date.now() - startTime;
      expect(duration).toBeLessThan(100); // Should complete within 100ms
    });

    test('should handle normal price efficiently', async () => {
      const testData = createTestData('BTCUSDT', 50000);
      const iterations = 10;
      const startTime = Date.now();
      
      for (let i = 0; i < iterations; i++) {
        await anomalyService.processForAnomalies(testData);
      }
      
      const totalDuration = Date.now() - startTime;
      const avgDuration = totalDuration / iterations;
      
      expect(avgDuration).toBeLessThan(50); // Average should be under 50ms
    });

    test('should handle anomalous price efficiently', async () => {
      const testData = createTestData('BTCUSDT', 65000); // Anomalous price
      const iterations = 10;
      const startTime = Date.now();
      
      for (let i = 0; i < iterations; i++) {
        await anomalyService.processForAnomalies(testData);
      }
      
      const totalDuration = Date.now() - startTime;
      const avgDuration = totalDuration / iterations;
      
      expect(avgDuration).toBeLessThan(100); // Should handle anomalies within 100ms
    });
  });

  describe('Concurrent Processing Performance', () => {
    test('should handle concurrent detections efficiently', async () => {
      const concurrency = 20;
      const promises: Promise<any>[] = [];
      const startTime = Date.now();
      
      for (let i = 0; i < concurrency; i++) {
        const price = 50000 + (i * 100); // Varying prices
        const testData = createTestData('BTCUSDT', price);
        promises.push(anomalyService.processForAnomalies(testData));
      }
      
      await Promise.all(promises);
      
      const totalDuration = Date.now() - startTime;
      const avgDuration = totalDuration / concurrency;
      
      expect(avgDuration).toBeLessThan(150); // Should handle concurrency well
    });

    test('should maintain performance with multiple symbols', async () => {
      const symbols = ['BTCUSDT', 'ETHUSDT', 'ADAUSDT', 'BNBUSDT', 'XRPUSDT'];
      const promises: Promise<any>[] = [];
      const startTime = Date.now();
      
      symbols.forEach((symbol, index) => {
        const price = 1000 * (index + 1); // Different price ranges
        const testData = createTestData(symbol, price);
        promises.push(anomalyService.processForAnomalies(testData));
      });
      
      await Promise.all(promises);
      
      const totalDuration = Date.now() - startTime;
      expect(totalDuration).toBeLessThan(500); // Should handle multiple symbols efficiently
    });
  });

  describe('Cache Performance Impact', () => {
    test('should show performance improvement with cache hits', async () => {
      const testData = createTestData('BTCUSDT', 50000);
      
      // First call (cache miss)
      const startTime1 = Date.now();
      await anomalyService.processForAnomalies(testData);
      const duration1 = Date.now() - startTime1;
      
      // Second call (should hit cache)
      const startTime2 = Date.now();
      await anomalyService.processForAnomalies(testData);
      const duration2 = Date.now() - startTime2;
      
      // Cache hit should be faster (allowing some variance)
      expect(duration2).toBeLessThanOrEqual(duration1 + 10);
    });

    test('should maintain cache performance under load', async () => {
      const testData = createTestData('BTCUSDT', 50000);
      const iterations = 50;
      const durations: number[] = [];
      
      for (let i = 0; i < iterations; i++) {
        const startTime = Date.now();
        await anomalyService.processForAnomalies(testData);
        durations.push(Date.now() - startTime);
      }
      
      // Later iterations should benefit from caching
      const firstHalf = durations.slice(0, 25);
      const secondHalf = durations.slice(25);
      
      const avgFirst = firstHalf.reduce((a, b) => a + b) / firstHalf.length;
      const avgSecond = secondHalf.reduce((a, b) => a + b) / secondHalf.length;
      
      expect(avgSecond).toBeLessThanOrEqual(avgFirst + 5); // Should be similar or better
    });
  });

  describe('Database Performance Impact', () => {
    test('should handle slow database queries gracefully', async () => {
      mockClient.setDelays(100, 10); // Slow query, fast write
      const testData = createTestData('BTCUSDT', 50000);
      
      const startTime = Date.now();
      await anomalyService.processForAnomalies(testData);
      const duration = Date.now() - startTime;
      
      expect(duration).toBeGreaterThan(90); // Should reflect the delay
      expect(duration).toBeLessThan(200); // But not be excessive
    });

    test('should maintain throughput with database latency', async () => {
      mockClient.setDelays(50, 5); // Moderate latency
      const testData = createTestData('BTCUSDT', 50000);
      const iterations = 10;
      
      const startTime = Date.now();
      const promises: Array<Promise<AnomalyAlert | null>> = [];
      
      for (let i = 0; i < iterations; i++) {
        promises.push(anomalyService.processForAnomalies(testData));
      }
      
      await Promise.all(promises);
      const totalDuration = Date.now() - startTime;
      
      // Should handle concurrent requests efficiently despite latency
      expect(totalDuration).toBeLessThan(iterations * 100);
    });
  });

  describe('Memory Usage Validation', () => {
    test('should not cause memory leaks with repeated processing', async () => {
      const initialMemory = process.memoryUsage().heapUsed;
      const iterations = 100;
      
      for (let i = 0; i < iterations; i++) {
        const testData = createTestData('BTCUSDT', 50000 + i);
        await anomalyService.processForAnomalies(testData);
      }
      
      // Force garbage collection if available
      if (global.gc) {
        global.gc();
      }
      
      const finalMemory = process.memoryUsage().heapUsed;
      const memoryIncrease = finalMemory - initialMemory;
      
      // Memory increase should be reasonable (less than 10MB)
      expect(memoryIncrease).toBeLessThan(10 * 1024 * 1024);
    });

    test('should manage cache size appropriately', async () => {
      const symbols = Array.from({ length: 50 }, (_, i) => `SYMBOL${i}USDT`);
      
      for (const symbol of symbols) {
        const testData = createTestData(symbol, 1000);
        await anomalyService.processForAnomalies(testData);
      }
      
      const stats = anomalyService.getStats();
      
      // Cache should contain reasonable number of entries
      expect(stats.cacheStats.size).toBeGreaterThan(0);
      expect(stats.cacheStats.size).toBeLessThanOrEqual(symbols.length);
    });
  });

  describe('Performance Monitoring Validation', () => {
    test('should track performance metrics accurately', async () => {
      const testData = createTestData('BTCUSDT', 50000);
      const iterations = 10;
      
      for (let i = 0; i < iterations; i++) {
        await anomalyService.processForAnomalies(testData);
      }
      
      const stats = anomalyService.getStats();
      const metrics = stats.performanceMetrics;
      
      expect(metrics.totalDetections).toBeGreaterThanOrEqual(iterations);
      expect(metrics.averageDetectionTime).toBeGreaterThan(0);
      expect(metrics.maxDetectionTime).toBeGreaterThanOrEqual(metrics.minDetectionTime);
    });

    test('should provide meaningful performance summary', async () => {
      const testData = createTestData('BTCUSDT', 65000); // Anomalous
      await anomalyService.processForAnomalies(testData);
      
      const summary = anomalyService.getPerformanceSummary();
      
      expect(typeof summary).toBe('string');
      expect(summary.length).toBeGreaterThan(100);
      expect(summary).toContain('PERFORMANCE SUMMARY');
    });
  });

  describe('Optimization Validation', () => {
    test('should skip processing when disabled', async () => {
      anomalyService.setEnabled(false);
      const testData = createTestData('BTCUSDT', 50000);
      
      const startTime = Date.now();
      const result = await anomalyService.processForAnomalies(testData);
      const duration = Date.now() - startTime;
      
      expect(result).toBeNull();
      expect(duration).toBeLessThan(5); // Should be very fast when disabled
    });

    test('should skip unmonitored symbols efficiently', async () => {
      const config = {
        ...getAnomalyConfig(),
        monitoredSymbols: ['ETHUSDT'] // Only monitor ETH
      };
      
      const restrictedService = new AnomalyService(mockClient as any, config);
      const testData = createTestData('BTCUSDT', 50000); // BTC not monitored
      
      const startTime = Date.now();
      const result = await restrictedService.processForAnomalies(testData);
      const duration = Date.now() - startTime;
      
      expect(result).toBeNull();
      expect(duration).toBeLessThan(5); // Should be very fast when filtered
    });
  });
});

// Performance test helpers
function expect(actual: any) {
  return {
    toBeLessThan: (expected: number) => {
      if (actual >= expected) {
        throw new Error(`Expected ${actual} to be less than ${expected}`);
      }
    },
    toBeLessThanOrEqual: (expected: number) => {
      if (actual > expected) {
        throw new Error(`Expected ${actual} to be less than or equal to ${expected}`);
      }
    },
    toBeGreaterThan: (expected: number) => {
      if (actual <= expected) {
        throw new Error(`Expected ${actual} to be greater than ${expected}`);
      }
    },
    toBeGreaterThanOrEqual: (expected: number) => {
      if (actual < expected) {
        throw new Error(`Expected ${actual} to be greater than or equal to ${expected}`);
      }
    },
    toBeNull: () => {
      if (actual !== null) {
        throw new Error(`Expected ${actual} to be null`);
      }
    },
    toBe: (expected: any) => {
      if (actual !== expected) {
        throw new Error(`Expected ${actual} to be ${expected}`);
      }
    },
    toContain: (expected: string) => {
      if (!actual.includes(expected)) {
        throw new Error(`Expected ${actual} to contain ${expected}`);
      }
    }
  };
}

// Simple test runner
if (typeof describe === 'undefined') {
  console.log('⚠️  Test framework not available. Install Jest or similar to run performance tests.');
  console.log('💡 To run performance benchmarks manually, use: npm run test:performance');
}
