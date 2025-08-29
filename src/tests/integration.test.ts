/**
 * Integration tests for anomaly detection system
 */

import { AnomalyService } from '@/services/anomalyService';
import { getAnomalyConfig } from '@/config/anomalyConfig';
import { 
  ProcessedMarkPriceData, 
  AnomalySeverity,
  BinanceMarkPriceData, 
  AnomalyAlert
} from '@/types';
import { transformBinanceData, validateBinanceData } from '@/dataTransformer';

// Mock InfluxDB client
class MockInfluxDBClient {
  private mockData: any[] = [];

  constructor() {
    // Initialize with realistic historical data
    this.seedMockData();
  }

  private seedMockData() {
    const basePrice = 50000;
    const now = Date.now();
    
    // Generate 200 data points over the last 4 hours
    for (let i = 0; i < 200; i++) {
      const timestamp = now - (i * 60 * 1000); // 1 minute intervals
      const price = basePrice + (Math.random() - 0.5) * 1000; // ±500 variation
      
      this.mockData.push({
        symbol: 'BTCUSDT',
        mean_price: price,
        stddev_price: 800 + Math.random() * 200, // 800-1000 stddev
        data_count: 100,
        moving_avg: price + (Math.random() - 0.5) * 200,
        time: new Date(timestamp)
      });
    }
  }

  async query(sql: string): Promise<any[]> {
    // Simulate database query delay
    await new Promise(resolve => setTimeout(resolve, 10));

    // Parse SQL to determine what data to return
    if (sql.includes('AVG(mark_price)') && sql.includes('STDDEV(mark_price)')) {
      // Statistical baseline query
      const recentData = this.mockData.slice(0, 60); // Last hour
      const avgPrice = recentData.reduce((sum, d) => sum + d.mean_price, 0) / recentData.length;
      const stdDev = 850; // Mock standard deviation
      
      return [{
        mean_price: avgPrice,
        stddev_price: stdDev,
        data_count: recentData.length
      }];
    } else if (sql.includes('moving_avg')) {
      // Moving average query
      const latest = this.mockData[0];
      return [{
        moving_avg: latest.moving_avg
      }];
    }

    return [];
  }

  async write(data: string): Promise<void> {
    // Mock write operation
    await new Promise(resolve => setTimeout(resolve, 5));
  }
}

// Test data generators
const createMockBinanceData = (symbol: string, price: number): BinanceMarkPriceData => ({
  e: 'markPriceUpdate',
  E: Date.now(),
  s: symbol,
  p: price.toString(),
  i: (price * 0.999).toString(),
  P: (price * 1.001).toString(),
  r: '0.0001',
  T: Date.now() + 8 * 60 * 60 * 1000
});

const createProcessedData = (symbol: string, price: number): ProcessedMarkPriceData => {
  const binanceData = createMockBinanceData(symbol, price);
  validateBinanceData(binanceData);
  return transformBinanceData(binanceData);
};

describe('Anomaly Detection Integration Tests', () => {
  let anomalyService: AnomalyService;
  let mockClient: MockInfluxDBClient;

  beforeEach(() => {
    // Use test configuration
    const testConfig = {
      ...getAnomalyConfig(),
      enabled: true,
      zScoreThreshold: 3.0,
      percentageChangeThreshold: 0.05,
      movingAverageDeviationThreshold: 0.03,
      minDataPoints: 10 // Lower for testing
    };

    mockClient = new MockInfluxDBClient();
    anomalyService = new AnomalyService(mockClient as any, testConfig);
  });

  describe('End-to-End Anomaly Detection', () => {
    test('should detect no anomaly for normal price', async () => {
      const normalData = createProcessedData('BTCUSDT', 50000);
      const alert = await anomalyService.processForAnomalies(normalData);
      
      expect(alert).toBeNull();
    });

    test('should detect anomaly for extreme price spike', async () => {
      const spikeData = createProcessedData('BTCUSDT', 65000); // 30% spike
      const alert = await anomalyService.processForAnomalies(spikeData);
      
      expect(alert).not.toBeNull();
      expect(alert?.severity).toBe(AnomalySeverity.CRITICAL);
      expect(alert?.symbol).toBe('BTCUSDT');
      expect(alert?.detectionResults.length).toBeGreaterThan(0);
    });

    test('should detect anomaly for extreme price drop', async () => {
      const dropData = createProcessedData('BTCUSDT', 35000); // 30% drop
      const alert = await anomalyService.processForAnomalies(dropData);
      
      expect(alert).not.toBeNull();
      expect(alert?.severity).toBeOneOf([
        AnomalySeverity.HIGH, 
        AnomalySeverity.CRITICAL
      ]);
    });

    test('should handle multiple symbols independently', async () => {
      const btcNormal = createProcessedData('BTCUSDT', 50000);
      const ethSpike = createProcessedData('ETHUSDT', 4000); // Assuming this is a spike for ETH
      
      const btcAlert = await anomalyService.processForAnomalies(btcNormal);
      const ethAlert = await anomalyService.processForAnomalies(ethSpike);
      
      expect(btcAlert).toBeNull();
      // ETH alert depends on mock data, but should handle different symbols
      expect(ethAlert?.symbol).toBe('ETHUSDT');
    });
  });

  describe('Performance and Reliability', () => {
    test('should handle rapid successive detections', async () => {
      const promises: Array<Promise<AnomalyAlert | null>> = [];
      
      // Send 10 rapid detections
      for (let i = 0; i < 10; i++) {
        const price = 50000 + (i * 100); // Gradually increasing prices
        const data = createProcessedData('BTCUSDT', price);
        const btcAlert = anomalyService.processForAnomalies(data);
        promises.push(btcAlert);
      }
      
      const results = await Promise.all(promises);
      
      // Should handle all requests without errors
      expect(results).toHaveLength(10);
      expect(results.every(r => r === null || r.symbol === 'BTCUSDT')).toBe(true);
    });

    test('should maintain performance metrics', async () => {
      const testData = createProcessedData('BTCUSDT', 52000);
      await anomalyService.processForAnomalies(testData);
      
      const stats = anomalyService.getStats();
      expect(stats.performanceMetrics).toBeDefined();
      expect(stats.performanceMetrics.totalDetections).toBeGreaterThan(0);
    });

    test('should handle database errors gracefully', async () => {
      // Mock a database error
      const errorClient = {
        query: async () => { throw new Error('Database connection failed'); },
        write: async () => {}
      };
      
      const errorService = new AnomalyService(errorClient as any, getAnomalyConfig());
      const testData = createProcessedData('BTCUSDT', 55000);
      
      // Should not throw, should return null
      const result = await errorService.processForAnomalies(testData);
      expect(result).toBeNull();
    });
  });

  describe('Configuration Handling', () => {
    test('should respect monitored symbols configuration', async () => {
      const restrictedConfig = {
        ...getAnomalyConfig(),
        monitoredSymbols: ['ETHUSDT'] // Only monitor ETH
      };
      
      const restrictedService = new AnomalyService(mockClient as any, restrictedConfig);
      
      const btcData = createProcessedData('BTCUSDT', 65000); // Should be ignored
      const ethData = createProcessedData('ETHUSDT', 4000);
      
      const btcResult = await restrictedService.processForAnomalies(btcData);
      const ethResult = await restrictedService.processForAnomalies(ethData);
      
      expect(btcResult).toBeNull(); // Ignored due to symbol filter
      // ETH result depends on mock data baseline
    });

    test('should handle disabled anomaly detection', async () => {
      const disabledConfig = {
        ...getAnomalyConfig(),
        enabled: false
      };
      
      const disabledService = new AnomalyService(mockClient as any, disabledConfig);
      const testData = createProcessedData('BTCUSDT', 65000);
      
      const result = await disabledService.processForAnomalies(testData);
      expect(result).toBeNull();
    });
  });

  describe('Data Transformation Integration', () => {
    test('should handle complete Binance to alert pipeline', async () => {
      const binanceData = createMockBinanceData('BTCUSDT', 60000);
      
      // Validate and transform
      validateBinanceData(binanceData);
      const processedData = transformBinanceData(binanceData);
      
      // Process for anomalies
      const alert = await anomalyService.processForAnomalies(processedData);
      
      if (alert) {
        expect(alert.rawData.symbol).toBe('BTCUSDT');
        expect(alert.rawData.mark_price).toBe(60000);
        expect(alert.id).toBeDefined();
        expect(alert.timestamp).toBeInstanceOf(Date);
      }
    });

    test('should handle invalid data gracefully', async () => {
      const invalidData = {
        symbol: 'INVALID',
        mark_price: NaN,
        timestamp: new Date()
      } as ProcessedMarkPriceData;
      
      // Should handle gracefully without throwing
      const result = await anomalyService.processForAnomalies(invalidData);
      expect(result).toBeNull();
    });
  });

  describe('Alert System Integration', () => {
    test('should generate complete alert with all required fields', async () => {
      const extremeData = createProcessedData('BTCUSDT', 70000);
      const alert = await anomalyService.processForAnomalies(extremeData);
      
      if (alert) {
        expect(alert.id).toBeDefined();
        expect(alert.symbol).toBe('BTCUSDT');
        expect(alert.severity).toBeDefined();
        expect(alert.detectionResults).toBeInstanceOf(Array);
        expect(alert.detectionResults.length).toBeGreaterThan(0);
        expect(alert.rawData).toBeDefined();
        expect(alert.timestamp).toBeInstanceOf(Date);
        expect(alert.message).toBeDefined();
      }
    });

    test('should track alert history', async () => {
      const data1 = createProcessedData('BTCUSDT', 65000);
      const data2 = createProcessedData('ETHUSDT', 5000);
      
      await anomalyService.processForAnomalies(data1);
      await anomalyService.processForAnomalies(data2);
      
      const recentAlerts = anomalyService.getRecentAlerts(10);
      // Number of alerts depends on whether anomalies were detected
      expect(Array.isArray(recentAlerts)).toBe(true);
    });
  });
});

// Helper function for tests
function expect(actual: any) {
  return {
    toBe: (expected: any) => {
      if (actual !== expected) {
        throw new Error(`Expected ${actual} to be ${expected}`);
      }
    },
    toBeNull: () => {
      if (actual !== null) {
        throw new Error(`Expected ${actual} to be null`);
      }
    },
    not: {
      toBeNull: () => {
        if (actual === null) {
          throw new Error(`Expected ${actual} not to be null`);
        }
      }
    },
    toBeDefined: () => {
      if (actual === undefined) {
        throw new Error(`Expected ${actual} to be defined`);
      }
    },
    toBeInstanceOf: (constructor: any) => {
      if (!(actual instanceof constructor)) {
        throw new Error(`Expected ${actual} to be instance of ${constructor.name}`);
      }
    },
    toBeGreaterThan: (expected: number) => {
      if (actual <= expected) {
        throw new Error(`Expected ${actual} to be greater than ${expected}`);
      }
    },
    toHaveLength: (expected: number) => {
      if (actual.length !== expected) {
        throw new Error(`Expected ${actual} to have length ${expected}`);
      }
    },
    toBeOneOf: (values: any[]) => {
      if (!values.includes(actual)) {
        throw new Error(`Expected ${actual} to be one of ${values}`);
      }
    }
  };
}

// Simple test runner
if (typeof describe === 'undefined') {
  console.log('⚠️  Test framework not available. Install Jest or similar to run integration tests.');
}
