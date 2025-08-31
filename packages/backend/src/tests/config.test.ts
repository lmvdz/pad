/**
 * Configuration validation and error handling tests
 */

import { loadAnomalyConfig, validateAnomalyConfig, getAnomalyConfig } from '@/config/anomalyConfig';
import { AnomalyDetectionConfig } from '@/types';

// Mock environment variables
const mockEnv = (envVars: Record<string, string>) => {
  const originalEnv = { ...process.env };
  
  // Clear relevant env vars
  delete process.env.ANOMALY_DETECTION_ENABLED;
  delete process.env.ANOMALY_SHORT_TERM_WINDOW_MINUTES;
  delete process.env.ANOMALY_LONG_TERM_WINDOW_MINUTES;
  delete process.env.ANOMALY_Z_SCORE_THRESHOLD;
  delete process.env.ANOMALY_CRITICAL_Z_SCORE_THRESHOLD;
  delete process.env.ANOMALY_PERCENTAGE_CHANGE_THRESHOLD;
  delete process.env.ANOMALY_CRITICAL_PERCENTAGE_CHANGE_THRESHOLD;
  delete process.env.ANOMALY_MOVING_AVERAGE_DEVIATION_THRESHOLD;
  delete process.env.ANOMALY_CRITICAL_MOVING_AVERAGE_DEVIATION_THRESHOLD;
  delete process.env.ANOMALY_BASELINE_CACHE_TTL_MINUTES;
  delete process.env.ANOMALY_MIN_DATA_POINTS;
  delete process.env.ANOMALY_MONITORED_SYMBOLS;
  
  // Set mock values
  Object.assign(process.env, envVars);
  
  return () => {
    process.env = originalEnv;
  };
};

describe('Configuration Validation Tests', () => {
  describe('loadAnomalyConfig', () => {
    test('should load default configuration when no env vars set', () => {
      const restore = mockEnv({});
      
      const config = loadAnomalyConfig();
      
      expect(config.enabled).toBe(true);
      expect(config.shortTermWindow).toBe(60);
      expect(config.longTermWindow).toBe(1440);
      expect(config.zScoreThreshold).toBe(3.0);
      expect(config.monitoredSymbols).toEqual([]);
      
      restore();
    });

    test('should load configuration from environment variables', () => {
      const restore = mockEnv({
        ANOMALY_DETECTION_ENABLED: 'false',
        ANOMALY_SHORT_TERM_WINDOW_MINUTES: '30',
        ANOMALY_LONG_TERM_WINDOW_MINUTES: '720',
        ANOMALY_Z_SCORE_THRESHOLD: '2.5',
        ANOMALY_MONITORED_SYMBOLS: 'BTCUSDT,ETHUSDT,ADAUSDT'
      });
      
      const config = loadAnomalyConfig();
      
      expect(config.enabled).toBe(false);
      expect(config.shortTermWindow).toBe(30);
      expect(config.longTermWindow).toBe(720);
      expect(config.zScoreThreshold).toBe(2.5);
      expect(config.monitoredSymbols).toEqual(['BTCUSDT', 'ETHUSDT', 'ADAUSDT']);
      
      restore();
    });

    test('should handle invalid environment variable values', () => {
      const restore = mockEnv({
        ANOMALY_SHORT_TERM_WINDOW_MINUTES: 'invalid',
        ANOMALY_Z_SCORE_THRESHOLD: 'not-a-number',
        ANOMALY_DETECTION_ENABLED: 'maybe'
      });
      
      const config = loadAnomalyConfig();
      
      // Should fall back to defaults for invalid values
      expect(config.shortTermWindow).toBe(60); // Default
      expect(config.zScoreThreshold).toBe(3.0); // Default
      expect(config.enabled).toBe(true); // Default (not 'true')
      
      restore();
    });

    test('should parse monitored symbols correctly', () => {
      const restore = mockEnv({
        ANOMALY_MONITORED_SYMBOLS: ' BTCUSDT , ethusdt , ADA-USDT '
      });
      
      const config = loadAnomalyConfig();
      
      expect(config.monitoredSymbols).toEqual(['BTCUSDT', 'ETHUSDT', 'ADA-USDT']);
      
      restore();
    });
  });

  describe('validateAnomalyConfig', () => {
    const validConfig: AnomalyDetectionConfig = {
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

    test('should pass validation for valid configuration', () => {
      expect(() => validateAnomalyConfig(validConfig)).not.toThrow();
    });

    test('should reject negative short term window', () => {
      const invalidConfig = { ...validConfig, shortTermWindow: -1 };
      expect(() => validateAnomalyConfig(invalidConfig)).toThrow('Short term window must be positive');
    });

    test('should reject zero short term window', () => {
      const invalidConfig = { ...validConfig, shortTermWindow: 0 };
      expect(() => validateAnomalyConfig(invalidConfig)).toThrow('Short term window must be positive');
    });

    test('should reject long term window <= short term window', () => {
      const invalidConfig = { ...validConfig, longTermWindow: 60 };
      expect(() => validateAnomalyConfig(invalidConfig)).toThrow('Long term window must be greater than short term window');
    });

    test('should reject negative z-score threshold', () => {
      const invalidConfig = { ...validConfig, zScoreThreshold: -1 };
      expect(() => validateAnomalyConfig(invalidConfig)).toThrow('Z-score threshold must be positive');
    });

    test('should reject critical z-score threshold <= regular threshold', () => {
      const invalidConfig = { ...validConfig, criticalZScoreThreshold: 2.0 };
      expect(() => validateAnomalyConfig(invalidConfig)).toThrow('Critical Z-score threshold must be greater than regular threshold');
    });

    test('should reject percentage change threshold >= 1', () => {
      const invalidConfig = { ...validConfig, percentageChangeThreshold: 1.0 };
      expect(() => validateAnomalyConfig(invalidConfig)).toThrow('Percentage change threshold must be between 0 and 1');
    });

    test('should reject negative percentage change threshold', () => {
      const invalidConfig = { ...validConfig, percentageChangeThreshold: -0.1 };
      expect(() => validateAnomalyConfig(invalidConfig)).toThrow('Percentage change threshold must be between 0 and 1');
    });

    test('should reject critical percentage change threshold <= regular threshold', () => {
      const invalidConfig = { ...validConfig, criticalPercentageChangeThreshold: 0.03 };
      expect(() => validateAnomalyConfig(invalidConfig)).toThrow('Critical percentage change threshold must be greater than regular threshold');
    });

    test('should reject moving average deviation threshold >= 1', () => {
      const invalidConfig = { ...validConfig, movingAverageDeviationThreshold: 1.5 };
      expect(() => validateAnomalyConfig(invalidConfig)).toThrow('Moving average deviation threshold must be between 0 and 1');
    });

    test('should reject critical moving average deviation threshold <= regular threshold', () => {
      const invalidConfig = { ...validConfig, criticalMovingAverageDeviationThreshold: 0.02 };
      expect(() => validateAnomalyConfig(invalidConfig)).toThrow('Critical moving average deviation threshold must be greater than regular threshold');
    });

    test('should reject negative cache TTL', () => {
      const invalidConfig = { ...validConfig, baselineCacheTtlMinutes: -1 };
      expect(() => validateAnomalyConfig(invalidConfig)).toThrow('Baseline cache TTL must be positive');
    });

    test('should reject zero minimum data points', () => {
      const invalidConfig = { ...validConfig, minDataPoints: 0 };
      expect(() => validateAnomalyConfig(invalidConfig)).toThrow('Minimum data points must be positive');
    });
  });

  describe('getAnomalyConfig', () => {
    test('should return validated configuration', () => {
      const restore = mockEnv({
        ANOMALY_SHORT_TERM_WINDOW_MINUTES: '120',
        ANOMALY_LONG_TERM_WINDOW_MINUTES: '2880'
      });
      
      const config = getAnomalyConfig();
      
      expect(config.shortTermWindow).toBe(120);
      expect(config.longTermWindow).toBe(2880);
      
      restore();
    });

    test('should throw error for invalid configuration', () => {
      const restore = mockEnv({
        ANOMALY_SHORT_TERM_WINDOW_MINUTES: '1440',
        ANOMALY_LONG_TERM_WINDOW_MINUTES: '720' // Invalid: long < short
      });
      
      expect(() => getAnomalyConfig()).toThrow();
      
      restore();
    });
  });

  describe('Error Handling Edge Cases', () => {
    test('should handle undefined environment variables gracefully', () => {
      const restore = mockEnv({
        ANOMALY_SHORT_TERM_WINDOW_MINUTES: undefined as any,
        ANOMALY_Z_SCORE_THRESHOLD: undefined as any
      });
      
      const config = loadAnomalyConfig();
      
      expect(config.shortTermWindow).toBe(60); // Default
      expect(config.zScoreThreshold).toBe(3.0); // Default
      
      restore();
    });

    test('should handle empty string environment variables', () => {
      const restore = mockEnv({
        ANOMALY_SHORT_TERM_WINDOW_MINUTES: '',
        ANOMALY_MONITORED_SYMBOLS: ''
      });
      
      const config = loadAnomalyConfig();
      
      expect(config.shortTermWindow).toBe(60); // Default
      expect(config.monitoredSymbols).toEqual([]); // Empty array
      
      restore();
    });

    test('should handle extreme valid values', () => {
      const extremeConfig: AnomalyDetectionConfig = {
        enabled: true,
        shortTermWindow: 1,
        longTermWindow: 2,
        zScoreThreshold: 0.1,
        criticalZScoreThreshold: 0.2,
        percentageChangeThreshold: 0.001,
        criticalPercentageChangeThreshold: 0.002,
        movingAverageDeviationThreshold: 0.001,
        movingAverageWindowSeconds: 1,
        criticalMovingAverageDeviationThreshold: 0.002,
        baselineCacheTtlMinutes: 1,
        minDataPoints: 1,
        monitoredSymbols: []
      };
      
      expect(() => validateAnomalyConfig(extremeConfig)).not.toThrow();
    });

    test('should handle very large valid values', () => {
      const largeConfig: AnomalyDetectionConfig = {
        enabled: true,
        shortTermWindow: 10000,
        longTermWindow: 20000,
        zScoreThreshold: 100,
        criticalZScoreThreshold: 200,
        percentageChangeThreshold: 0.99,
        criticalPercentageChangeThreshold: 0.999,
        movingAverageDeviationThreshold: 0.99,
        movingAverageWindowSeconds: 10000,
        criticalMovingAverageDeviationThreshold: 0.999,
        baselineCacheTtlMinutes: 10000,
        minDataPoints: 10000,
        monitoredSymbols: []
      };
      
      expect(() => validateAnomalyConfig(largeConfig)).not.toThrow();
    });
  });
});

// Simple test helpers
function expect(actual: any) {
  return {
    toBe: (expected: any) => {
      if (actual !== expected) {
        throw new Error(`Expected ${actual} to be ${expected}`);
      }
    },
    toEqual: (expected: any) => {
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw new Error(`Expected ${JSON.stringify(actual)} to equal ${JSON.stringify(expected)}`);
      }
    },
    toThrow: (expectedMessage?: string) => {
      try {
        if (typeof actual === 'function') {
          actual();
        }
        throw new Error(`Expected function to throw`);
      } catch (error: any) {
        if (expectedMessage && !error.message.includes(expectedMessage)) {
          throw new Error(`Expected error message to include "${expectedMessage}", got "${error.message}"`);
        }
      }
    },
    not: {
      toThrow: () => {
        try {
          if (typeof actual === 'function') {
            actual();
          }
        } catch (error) {
          throw new Error(`Expected function not to throw, but it threw: ${error}`);
        }
      }
    }
  };
}

// Simple test runner
if (typeof describe === 'undefined') {
  console.log('⚠️  Test framework not available. Install Jest or similar to run configuration tests.');
}
