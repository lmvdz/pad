/**
 * Anomaly detection configuration management
 */

import { AnomalyDetectionConfig } from '@/types';

/**
 * Default anomaly detection configuration
 */
const DEFAULT_CONFIG: AnomalyDetectionConfig = {
  enabled: true,
  
  // Time windows (in minutes)
  shortTermWindow: 60,      // 1 hour
  longTermWindow: 1440,     // 24 hours

  // Time-based moving average window (in seconds)
  movingAverageWindowSeconds: 30,

  // Z-score thresholds
  zScoreThreshold: 3.0,           // 3 standard deviations
  criticalZScoreThreshold: 5.0,   // 5 standard deviations
  
  // Percentage change thresholds
  percentageChangeThreshold: 0.05,          // 5%
  criticalPercentageChangeThreshold: 0.15,  // 15%
  
  // Moving average deviation thresholds
  movingAverageDeviationThreshold: 0.03,          // 3%
  criticalMovingAverageDeviationThreshold: 0.10,  // 10%
  
  // Cache settings
  baselineCacheTtlMinutes: 5,  // 5 minutes

  // Short-horizon spike detector defaults
  shortSpikeWindowSeconds: 10,
  shortSpikeThresholdMedium: 0.005,
  shortSpikeThresholdHigh: 0.01,
  shortSpikeThresholdCritical: 0.02,
  spikeCooldownSeconds: 30,

  // Per-symbol alert de-duplication window (seconds)
  alertDedupWindowSeconds: 60,

  // Minimum data points
  minDataPoints: 30,

  // Monitor all symbols by default
  monitoredSymbols: [],

  // Alert persistence defaults
  anomaliesPersistenceEnabled: false,
  anomaliesMeasurementName: 'anomalies'
};

/**
 * Load anomaly detection configuration from environment variables
 * Falls back to defaults if environment variables are not set
 */
export function loadAnomalyConfig(): AnomalyDetectionConfig {
  const enabledStr = process.env.ANOMALY_DETECTION_ENABLED;
  const enabled = enabledStr !== undefined
    ? (enabledStr.toLowerCase() === 'true' ? true : enabledStr.toLowerCase() === 'false' ? false : DEFAULT_CONFIG.enabled)
    : DEFAULT_CONFIG.enabled;

  return {
    enabled,

    shortTermWindow: parseInt(process.env.ANOMALY_SHORT_TERM_WINDOW_MINUTES || '') || DEFAULT_CONFIG.shortTermWindow,
    longTermWindow: parseInt(process.env.ANOMALY_LONG_TERM_WINDOW_MINUTES || '') || DEFAULT_CONFIG.longTermWindow,
    
    zScoreThreshold: parseFloat(process.env.ANOMALY_Z_SCORE_THRESHOLD || '') || DEFAULT_CONFIG.zScoreThreshold,
    criticalZScoreThreshold: parseFloat(process.env.ANOMALY_CRITICAL_Z_SCORE_THRESHOLD || '') || DEFAULT_CONFIG.criticalZScoreThreshold,
    
    percentageChangeThreshold: parseFloat(process.env.ANOMALY_PERCENTAGE_CHANGE_THRESHOLD || '') || DEFAULT_CONFIG.percentageChangeThreshold,
    criticalPercentageChangeThreshold: parseFloat(process.env.ANOMALY_CRITICAL_PERCENTAGE_CHANGE_THRESHOLD || '') || DEFAULT_CONFIG.criticalPercentageChangeThreshold,
    
    movingAverageDeviationThreshold: parseFloat(process.env.ANOMALY_MOVING_AVERAGE_DEVIATION_THRESHOLD || '') || DEFAULT_CONFIG.movingAverageDeviationThreshold,
    criticalMovingAverageDeviationThreshold: parseFloat(process.env.ANOMALY_CRITICAL_MOVING_AVERAGE_DEVIATION_THRESHOLD || '') || DEFAULT_CONFIG.criticalMovingAverageDeviationThreshold,
    
    baselineCacheTtlMinutes: parseFloat(process.env.ANOMALY_BASELINE_CACHE_TTL_MINUTES || '') || DEFAULT_CONFIG.baselineCacheTtlMinutes,

    movingAverageWindowSeconds: parseInt(process.env.ANOMALY_MOVING_AVERAGE_WINDOW_SECONDS || '') || DEFAULT_CONFIG.movingAverageWindowSeconds,

    // Short-horizon spike detector
    shortSpikeWindowSeconds: parseInt(process.env.ANOMALY_SHORT_SPIKE_WINDOW_SECONDS || '') || DEFAULT_CONFIG.shortSpikeWindowSeconds!,
    shortSpikeThresholdMedium: parseFloat(process.env.ANOMALY_SHORT_SPIKE_MEDIUM || '') || DEFAULT_CONFIG.shortSpikeThresholdMedium!,
    shortSpikeThresholdHigh: parseFloat(process.env.ANOMALY_SHORT_SPIKE_HIGH || '') || DEFAULT_CONFIG.shortSpikeThresholdHigh!,
    shortSpikeThresholdCritical: parseFloat(process.env.ANOMALY_SHORT_SPIKE_CRITICAL || '') || DEFAULT_CONFIG.shortSpikeThresholdCritical!,
    spikeCooldownSeconds: parseInt(process.env.ANOMALY_SPIKE_COOLDOWN_SECONDS || '') || DEFAULT_CONFIG.spikeCooldownSeconds!,
    alertDedupWindowSeconds: parseInt(process.env.ANOMALY_ALERT_DEDUP_WINDOW_SECONDS || '') || DEFAULT_CONFIG.alertDedupWindowSeconds!,

    minDataPoints: parseInt(process.env.ANOMALY_MIN_DATA_POINTS || '') || DEFAULT_CONFIG.minDataPoints,

    monitoredSymbols: process.env.ANOMALY_MONITORED_SYMBOLS ?
      process.env.ANOMALY_MONITORED_SYMBOLS.split(',').map(s => s.trim().toUpperCase()) :
      DEFAULT_CONFIG.monitoredSymbols,

    anomaliesPersistenceEnabled: process.env.ANOMALY_PERSIST_ALERTS === 'true' || DEFAULT_CONFIG.anomaliesPersistenceEnabled,
    anomaliesMeasurementName: process.env.ANOMALY_ALERT_MEASUREMENT || DEFAULT_CONFIG.anomaliesMeasurementName
  };
}

/**
 * Validate anomaly detection configuration
 * Throws error if configuration is invalid
 */
export function validateAnomalyConfig(config: AnomalyDetectionConfig): void {
  if (config.shortTermWindow <= 0) {
    throw new Error('Short term window must be positive');
  }
  
  if (config.longTermWindow <= config.shortTermWindow) {
    throw new Error('Long term window must be greater than short term window');
  }
  
  if (config.zScoreThreshold <= 0) {
    throw new Error('Z-score threshold must be positive');
  }
  
  if (config.criticalZScoreThreshold <= config.zScoreThreshold) {
    throw new Error('Critical Z-score threshold must be greater than regular threshold');
  }
  
  if (config.percentageChangeThreshold <= 0 || config.percentageChangeThreshold >= 1) {
    throw new Error('Percentage change threshold must be between 0 and 1');
  }
  
  if (config.criticalPercentageChangeThreshold <= config.percentageChangeThreshold) {
    throw new Error('Critical percentage change threshold must be greater than regular threshold');
  }
  
  if (config.movingAverageDeviationThreshold <= 0 || config.movingAverageDeviationThreshold >= 1) {
    throw new Error('Moving average deviation threshold must be between 0 and 1');
  }
  
  if (config.criticalMovingAverageDeviationThreshold <= config.movingAverageDeviationThreshold) {
    throw new Error('Critical moving average deviation threshold must be greater than regular threshold');
  }
  
  if (config.baselineCacheTtlMinutes <= 0) {
    throw new Error('Baseline cache TTL must be positive');
  }
  
  if (config.minDataPoints <= 0) {
    throw new Error('Minimum data points must be positive');
  }
}

/**
 * Get validated anomaly detection configuration
 */
export function getAnomalyConfig(): AnomalyDetectionConfig {
  const config = loadAnomalyConfig();
  validateAnomalyConfig(config);
  return config;
}
