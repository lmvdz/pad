/**
 * TypeScript interfaces for Binance mark price data and InfluxDB integration
 */

/**
 * Raw Binance mark price update data structure from WebSocket
 */
export interface BinanceMarkPriceData {
  e: string;  // Event type - "markPriceUpdate"
  E: number;  // Event time (Unix timestamp in milliseconds)
  s: string;  // Symbol - "BTCUSDT"
  p: string;  // Mark price - "11794.15000000"
  i: string;  // Index price - "11784.62659091"
  P: string;  // Estimated Settle Price - "11784.25641265"
  r: string;  // Funding rate - "0.00038167"
  T: number;  // Next funding time (Unix timestamp in milliseconds)
}

/**
 * Processed data structure for InfluxDB v3 Point creation
 */
export interface ProcessedMarkPriceData {
  // Tags (metadata)
  symbol: string;
  event_type: string;

  // Fields (measured values)
  mark_price: number;
  index_price: number;
  estimated_settle_price: number;
  funding_rate: number;
  // Optional for non-perpetual markets (delivery futures may have no funding time)
  next_funding_time?: number;

  // Timestamp
  timestamp: Date;
}

/**
 * Configuration for InfluxDB v3 connection
 */
export interface InfluxDBConfig {
  host: string;
  token: string;
  database: string;
}

/**
 * Error types for better error handling
 */
export enum ErrorType {
  WEBSOCKET_ERROR = 'WEBSOCKET_ERROR',
  DATA_VALIDATION_ERROR = 'DATA_VALIDATION_ERROR',
  DATA_TRANSFORMATION_ERROR = 'DATA_TRANSFORMATION_ERROR',
  INFLUXDB_WRITE_ERROR = 'INFLUXDB_WRITE_ERROR',
  NETWORK_ERROR = 'NETWORK_ERROR',
  ANOMALY_DETECTION_ERROR = 'ANOMALY_DETECTION_ERROR',
  BASELINE_CALCULATION_ERROR = 'BASELINE_CALCULATION_ERROR'
}

/**
 * Custom error class for application-specific errors
 */
export class AppError extends Error {
  constructor(
    public type: ErrorType,
    message: string,
    public originalError?: Error
  ) {
    super(message);
    this.name = 'AppError';
  }
}

/**
 * Anomaly detection configuration interface
 */
export interface AnomalyDetectionConfig {
  // Enable/disable anomaly detection
  enabled: boolean;

  // Time windows for statistical baseline calculation (in minutes)
  shortTermWindow: number;  // e.g., 60 minutes
  longTermWindow: number;   // e.g., 1440 minutes (24 hours)

  // Z-score thresholds
  zScoreThreshold: number;          // e.g., 3.0 (3 standard deviations)
  criticalZScoreThreshold: number;  // e.g., 5.0 (critical anomalies)

  // Percentage change thresholds
  percentageChangeThreshold: number;          // e.g., 0.05 (5%)
  criticalPercentageChangeThreshold: number;  // e.g., 0.15 (15%)

  // Moving average deviation thresholds
  movingAverageDeviationThreshold: number;          // e.g., 0.03 (3%)
  criticalMovingAverageDeviationThreshold: number;  // e.g., 0.10 (10%)

  // Cache settings
  baselineCacheTtlMinutes: number;  // e.g., 5 minutes (can be fractional)

  // Moving average computation window (in seconds, time-based)
  movingAverageWindowSeconds: number; // e.g., 30

  // Short-horizon spike detector (time-based window and thresholds)
  shortSpikeWindowSeconds?: number; // e.g., 10
  shortSpikeThresholdMedium?: number; // e.g., 0.005 (0.5%)
  shortSpikeThresholdHigh?: number;   // e.g., 0.01 (1.0%)
  shortSpikeThresholdCritical?: number; // e.g., 0.02 (2.0%)
  spikeCooldownSeconds?: number; // suppress repeat alerts for this interval

  // Cross-method per-symbol alert de-duplication window (seconds)
  alertDedupWindowSeconds?: number;

  // Minimum data points required for baseline calculation
  minDataPoints: number;  // e.g., 30

  // Symbols to monitor (empty array means all symbols)
  monitoredSymbols: string[];

  // Alert persistence settings
  anomaliesPersistenceEnabled?: boolean; // if true, persist alerts to Influx
  anomaliesMeasurementName?: string;     // measurement/table name for alerts
}

/**
 * Anomaly severity levels
 */
export enum AnomalySeverity {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL'
}

/**
 * Anomaly detection method types
 */
export enum AnomalyDetectionMethod {
  Z_SCORE = 'Z_SCORE',
  PERCENTAGE_CHANGE = 'PERCENTAGE_CHANGE',
  MOVING_AVERAGE_DEVIATION = 'MOVING_AVERAGE_DEVIATION',
  SHORT_HORIZON_SPIKE = 'SHORT_HORIZON_SPIKE'
}

/**
 * Statistical baseline data for a symbol
 */
export interface StatisticalBaseline {
  symbol: string;
  shortTermMean: number;
  shortTermStdDev: number;
  longTermMean: number;
  longTermStdDev: number;
  movingAverage: number;
  dataPoints: number;
  lastUpdated: Date;
}

/**
 * Anomaly detection result
 */
export interface AnomalyDetectionResult {
  isAnomaly: boolean;
  severity: AnomalySeverity;
  method: AnomalyDetectionMethod;
  score: number;  // Z-score, percentage change, or deviation value
  threshold: number;  // Threshold that was exceeded
  message: string;
  timestamp: Date;
  symbol: string;
  currentValue: number;
  baselineValue: number;
  metadata?: Record<string, any>;
}

/**
 * Anomaly alert data structure
 */
export interface AnomalyAlert {
  id: string;  // Unique alert ID
  symbol: string;
  severity: AnomalySeverity;
  detectionResults: AnomalyDetectionResult[];
  rawData: ProcessedMarkPriceData;
  timestamp: Date;
  message: string;
}


/**
 * Adaptive/Regime types (backlog - behind feature flag)
 */
export enum MarketRegime {
  LOW_VOLATILITY = 'LOW_VOLATILITY',
  MEDIUM_VOLATILITY = 'MEDIUM_VOLATILITY',
  HIGH_VOLATILITY = 'HIGH_VOLATILITY',
  BULL = 'BULL',
  BEAR = 'BEAR',
  BULL_VOLATILE = 'BULL_VOLATILE',
  BEAR_VOLATILE = 'BEAR_VOLATILE'
}

export enum TrendDirection {
  UP = 'UP',
  DOWN = 'DOWN',
  FLAT = 'FLAT'
}

export interface PriceDataWindow {
  // Minimal window representation for regime/trend calculations
  // Ordered ascending by time
  points: Array<{ t: number; p: number }>; // epoch ms, price
}

export interface VolatilityMetrics {
  rollingStdDev: number;
  rollingMean: number;
  windowSize: number; // number of points considered
}

export interface ThresholdMultipliers {
  zScore: number;
  percentageChange: number;
  movingAverageDeviation: number;
}

export interface AdaptiveThresholds {
  zScoreThreshold: number;
  percentageChangeThreshold: number;
  movingAverageDeviationThreshold: number;
  regime: MarketRegime;
  volatilityScore: number;
}
