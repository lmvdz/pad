/**
 * Unit tests for anomaly detection algorithms
 */

import { AnomalyDetector } from '@/services/anomalyDetector';
import { 
  AnomalyDetectionConfig, 
  AnomalyDetectionMethod, 
  AnomalySeverity, 
  StatisticalBaseline, 
  ProcessedMarkPriceData 
} from '@/types';

// Test configuration
const testConfig: AnomalyDetectionConfig = {
  enabled: true,
  shortTermWindow: 60,
  longTermWindow: 1440,
  zScoreThreshold: 3.0,
  criticalZScoreThreshold: 5.0,
  percentageChangeThreshold: 0.05,
  criticalPercentageChangeThreshold: 0.15,
  movingAverageDeviationThreshold: 0.03,
  movingAverageWindowSeconds: 30,
  criticalMovingAverageDeviationThreshold: 0.10,
  baselineCacheTtlMinutes: 5,
  minDataPoints: 30,
  monitoredSymbols: []
};

// Test data
const testBaseline: StatisticalBaseline = {
  symbol: 'BTCUSDT',
  shortTermMean: 50000,
  shortTermStdDev: 1000,
  longTermMean: 49000,
  longTermStdDev: 2000,
  movingAverage: 50500,
  dataPoints: 100,
  lastUpdated: new Date()
};

const createTestData = (price: number): ProcessedMarkPriceData => ({
  symbol: 'BTCUSDT',
  event_type: 'markPriceUpdate',
  mark_price: price,
  index_price: price * 0.999,
  estimated_settle_price: price * 1.001,
  funding_rate: 0.0001,
  next_funding_time: Date.now() + 8 * 60 * 60 * 1000,
  timestamp: new Date()
});

describe('AnomalyDetector', () => {
  let detector: AnomalyDetector;

  beforeEach(() => {
    detector = new AnomalyDetector(testConfig);
  });

  describe('Z-Score Detection', () => {
    test('should not detect anomaly for normal price', async () => {
      const testData = createTestData(50000); // Exactly at mean
      const results = await detector.detectAnomalies(testData, testBaseline);
      
      const zScoreResult = results.find(r => r.method === AnomalyDetectionMethod.Z_SCORE);
      expect(zScoreResult?.isAnomaly).toBe(false);
    });

    test('should detect medium anomaly for 3.5 standard deviations', async () => {
      const testData = createTestData(53500); // 3.5 std devs above mean
      const results = await detector.detectAnomalies(testData, testBaseline);
      
      const zScoreResult = results.find(r => r.method === AnomalyDetectionMethod.Z_SCORE);
      expect(zScoreResult?.isAnomaly).toBe(true);
      expect(zScoreResult?.severity).toBe(AnomalySeverity.MEDIUM);
      expect(zScoreResult?.score).toBeCloseTo(3.5, 1);
    });

    test('should detect high anomaly for 4.5 standard deviations', async () => {
      const testData = createTestData(54500); // 4.5 std devs above mean
      const results = await detector.detectAnomalies(testData, testBaseline);
      
      const zScoreResult = results.find(r => r.method === AnomalyDetectionMethod.Z_SCORE);
      expect(zScoreResult?.isAnomaly).toBe(true);
      expect(zScoreResult?.severity).toBe(AnomalySeverity.HIGH);
      expect(zScoreResult?.score).toBeCloseTo(4.5, 1);
    });

    test('should detect critical anomaly for 5+ standard deviations', async () => {
      const testData = createTestData(55500); // 5.5 std devs above mean
      const results = await detector.detectAnomalies(testData, testBaseline);
      
      const zScoreResult = results.find(r => r.method === AnomalyDetectionMethod.Z_SCORE);
      expect(zScoreResult?.isAnomaly).toBe(true);
      expect(zScoreResult?.severity).toBe(AnomalySeverity.CRITICAL);
      expect(zScoreResult?.score).toBeCloseTo(5.5, 1);
    });

    test('should handle negative deviations', async () => {
      const testData = createTestData(46500); // 3.5 std devs below mean
      const results = await detector.detectAnomalies(testData, testBaseline);
      
      const zScoreResult = results.find(r => r.method === AnomalyDetectionMethod.Z_SCORE);
      expect(zScoreResult?.isAnomaly).toBe(true);
      expect(zScoreResult?.score).toBeCloseTo(3.5, 1);
    });

    test('should handle zero standard deviation', async () => {
      const zeroStdBaseline = { ...testBaseline, shortTermStdDev: 0 };
      const testData = createTestData(55000);
      const results = await detector.detectAnomalies(testData, zeroStdBaseline);
      
      const zScoreResult = results.find(r => r.method === AnomalyDetectionMethod.Z_SCORE);
      expect(zScoreResult?.score).toBe(0);
      expect(zScoreResult?.isAnomaly).toBe(false);
    });
  });

  describe('Percentage Change Detection', () => {
    test('should not detect anomaly for small percentage change', async () => {
      const testData = createTestData(51000); // 2% increase
      const results = await detector.detectAnomalies(testData, testBaseline);
      
      const percentResult = results.find(r => r.method === AnomalyDetectionMethod.PERCENTAGE_CHANGE);
      expect(percentResult?.isAnomaly).toBe(false);
    });

    test('should detect medium anomaly for 6% change', async () => {
      const testData = createTestData(53000); // 6% increase
      const results = await detector.detectAnomalies(testData, testBaseline);
      
      const percentResult = results.find(r => r.method === AnomalyDetectionMethod.PERCENTAGE_CHANGE);
      expect(percentResult?.isAnomaly).toBe(true);
      expect(percentResult?.severity).toBe(AnomalySeverity.MEDIUM);
      expect(percentResult?.score).toBeCloseTo(0.06, 2);
    });

    test('should detect high anomaly for 12% change', async () => {
      const testData = createTestData(56000); // 12% increase
      const results = await detector.detectAnomalies(testData, testBaseline);
      
      const percentResult = results.find(r => r.method === AnomalyDetectionMethod.PERCENTAGE_CHANGE);
      expect(percentResult?.isAnomaly).toBe(true);
      expect(percentResult?.severity).toBe(AnomalySeverity.HIGH);
      expect(percentResult?.score).toBeCloseTo(0.12, 2);
    });

    test('should detect critical anomaly for 20% change', async () => {
      const testData = createTestData(60000); // 20% increase
      const results = await detector.detectAnomalies(testData, testBaseline);
      
      const percentResult = results.find(r => r.method === AnomalyDetectionMethod.PERCENTAGE_CHANGE);
      expect(percentResult?.isAnomaly).toBe(true);
      expect(percentResult?.severity).toBe(AnomalySeverity.CRITICAL);
      expect(percentResult?.score).toBeCloseTo(0.20, 2);
    });

    test('should handle negative percentage changes', async () => {
      const testData = createTestData(44000); // 12% decrease
      const results = await detector.detectAnomalies(testData, testBaseline);
      
      const percentResult = results.find(r => r.method === AnomalyDetectionMethod.PERCENTAGE_CHANGE);
      expect(percentResult?.isAnomaly).toBe(true);
      expect(percentResult?.score).toBeCloseTo(0.12, 2);
    });

    test('should handle zero baseline price', async () => {
      const zeroBaseline = { ...testBaseline, shortTermMean: 0 };
      const testData = createTestData(50000);
      const results = await detector.detectAnomalies(testData, zeroBaseline);
      
      const percentResult = results.find(r => r.method === AnomalyDetectionMethod.PERCENTAGE_CHANGE);
      expect(percentResult?.score).toBe(0);
      expect(percentResult?.isAnomaly).toBe(false);
    });
  });

  describe('Moving Average Deviation Detection', () => {
    test('should not detect anomaly for small deviation', async () => {
      const testData = createTestData(51000); // ~1% deviation from MA (50500)
      const results = await detector.detectAnomalies(testData, testBaseline);
      
      const maResult = results.find(r => r.method === AnomalyDetectionMethod.MOVING_AVERAGE_DEVIATION);
      expect(maResult?.isAnomaly).toBe(false);
    });

    test('should detect medium anomaly for 4% deviation', async () => {
      const testData = createTestData(52520); // ~4% deviation from MA
      const results = await detector.detectAnomalies(testData, testBaseline);
      
      const maResult = results.find(r => r.method === AnomalyDetectionMethod.MOVING_AVERAGE_DEVIATION);
      expect(maResult?.isAnomaly).toBe(true);
      expect(maResult?.severity).toBe(AnomalySeverity.MEDIUM);
    });

    test('should detect critical anomaly for 12% deviation', async () => {
      const testData = createTestData(56560); // ~12% deviation from MA
      const results = await detector.detectAnomalies(testData, testBaseline);
      
      const maResult = results.find(r => r.method === AnomalyDetectionMethod.MOVING_AVERAGE_DEVIATION);
      expect(maResult?.isAnomaly).toBe(true);
      expect(maResult?.severity).toBe(AnomalySeverity.CRITICAL);
    });

    test('should handle zero moving average', async () => {
      const zeroMABaseline = { ...testBaseline, movingAverage: 0 };
      const testData = createTestData(50000);
      const results = await detector.detectAnomalies(testData, zeroMABaseline);
      
      const maResult = results.find(r => r.method === AnomalyDetectionMethod.MOVING_AVERAGE_DEVIATION);
      expect(maResult?.score).toBe(0);
      expect(maResult?.isAnomaly).toBe(false);
    });
  });

  describe('Configuration Updates', () => {
    test('should update configuration correctly', () => {
      const newConfig = { ...testConfig, zScoreThreshold: 2.5 };
      detector.updateConfig(newConfig);
      
      const retrievedConfig = detector.getConfig();
      expect(retrievedConfig.zScoreThreshold).toBe(2.5);
    });

    test('should use updated thresholds for detection', async () => {
      const newConfig = { ...testConfig, zScoreThreshold: 2.0 };
      detector.updateConfig(newConfig);
      
      const testData = createTestData(52500); // 2.5 std devs above mean
      const results = await detector.detectAnomalies(testData, testBaseline);
      
      const zScoreResult = results.find(r => r.method === AnomalyDetectionMethod.Z_SCORE);
      expect(zScoreResult?.isAnomaly).toBe(true); // Should detect with lower threshold
    });
  });

  describe('Edge Cases', () => {
    test('should handle multiple simultaneous anomalies', async () => {
      const testData = createTestData(60000); // High price triggering multiple methods
      const results = await detector.detectAnomalies(testData, testBaseline);
      
      expect(results.length).toBeGreaterThan(1);
      expect(results.some(r => r.method === AnomalyDetectionMethod.Z_SCORE)).toBe(true);
      expect(results.some(r => r.method === AnomalyDetectionMethod.PERCENTAGE_CHANGE)).toBe(true);
    });

    test('should handle very small price values', async () => {
      const smallBaseline = { ...testBaseline, shortTermMean: 0.001, shortTermStdDev: 0.0001 };
      const testData = createTestData(0.0015);
      const results = await detector.detectAnomalies(testData, smallBaseline);
      
      expect(results.length).toBeGreaterThanOrEqual(0);
    });

    test('should handle very large price values', async () => {
      const largeBaseline = { ...testBaseline, shortTermMean: 1000000, shortTermStdDev: 50000 };
      const testData = createTestData(1200000);
      const results = await detector.detectAnomalies(testData, largeBaseline);
      
      expect(results.length).toBeGreaterThanOrEqual(0);
    });
  });
});

// Simple test runner for Node.js environment
if (typeof describe === 'undefined') {
  console.log('⚠️  Test framework not available. Install a testing framework like Jest to run these tests.');
}
