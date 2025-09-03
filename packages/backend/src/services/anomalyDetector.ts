/**
 * Anomaly detection algorithms for cryptocurrency price data
 */

import {
  AnomalyDetectionResult,
  AnomalyDetectionMethod,
  AnomalySeverity,
  StatisticalBaseline,
  ProcessedMarkPriceData,
  AnomalyDetectionConfig,
  AppError,
  ErrorType
} from '@/types';

/**
 * Simple short-horizon spike detector (in-memory)
 */
class SpikeBuffer {
  private buffers = new Map<string, Array<{ t: number; p: number }>>();
  private lastAlertTime = new Map<string, number>();

  constructor(private windowSeconds: number, private cooldownSeconds: number) {}

  add(symbol: string, timestamp: number, price: number) {
    const buf = this.buffers.get(symbol) || [];
    buf.push({ t: timestamp, p: price });
    const cutoff = timestamp - this.windowSeconds * 1000;
    while (buf.length && buf[0].t < cutoff) buf.shift();
    this.buffers.set(symbol, buf);
  }

  rate(symbol: string, now: number): number | null {
    const buf = this.buffers.get(symbol);
    if (!buf || buf.length === 0) return null;
    const first = buf[0];
    const last = buf[buf.length - 1];
    if (!first || !last || first.p <= 0) return null;
    return Math.abs(last.p - first.p) / first.p;
  }

  canAlert(symbol: string, now: number): boolean {
    const last = this.lastAlertTime.get(symbol) || 0;
    return now - last >= this.cooldownSeconds * 1000;
  }

  markAlert(symbol: string, now: number) {
    this.lastAlertTime.set(symbol, now);
  }
}

/**
 * Anomaly detection service implementing multiple detection algorithms
 */
export class AnomalyDetector {
  private config: AnomalyDetectionConfig;
  private spikeBuffer?: SpikeBuffer;
  // NOTE: AdaptiveThresholdManager and MarketRegimeDetector temporarily disabled until fully implemented
  // private adaptiveThresholdManager: AdaptiveThresholdManager;
  // private regimeDetector: MarketRegimeDetector;

  constructor(config: AnomalyDetectionConfig) {
    this.config = config;
    // this.adaptiveThresholdManager = new AdaptiveThresholdManager(config);
    // this.regimeDetector = new MarketRegimeDetector();
    // Initialize spike buffer if configured
    if (this.config.shortSpikeWindowSeconds && this.config.spikeCooldownSeconds) {
      this.spikeBuffer = new SpikeBuffer(this.config.shortSpikeWindowSeconds, this.config.spikeCooldownSeconds);
    }
  }

  /**
   * Detect anomalies using all configured methods
   */
  async detectAnomalies(
    data: ProcessedMarkPriceData,
    baseline: StatisticalBaseline
  ): Promise<AnomalyDetectionResult[]> {
    const results: AnomalyDetectionResult[] = [];

    try {
      // Z-score analysis
      const zScoreResult = this.detectZScoreAnomaly(data, baseline);
      results.push(zScoreResult);

      // Percentage change analysis
      const percentageChangeResult = this.detectPercentageChangeAnomaly(data, baseline);
      results.push(percentageChangeResult);

      // Short-horizon spike detection (rate-of-change over configured seconds)
      const spikeResult = this.detectShortHorizonSpike(data);
      if (spikeResult) {
        results.push(spikeResult);
      }

      // Moving average deviation analysis
      const movingAvgResult = this.detectMovingAverageAnomaly(data, baseline);
      results.push(movingAvgResult);

      return results;

    } catch (error) {
      throw new AppError(
        ErrorType.ANOMALY_DETECTION_ERROR,
        `Failed to detect anomalies for ${data.symbol}`,
        error as Error
      );
    }
  }

  /**
   * Z-score based anomaly detection
   * Detects values that are unusually far from the mean in terms of standard deviations
   */
  private detectZScoreAnomaly(
    data: ProcessedMarkPriceData,
    baseline: StatisticalBaseline
  ): AnomalyDetectionResult {
    const currentPrice = data.mark_price;
    const mean = baseline.shortTermMean;
    const stdDev = baseline.shortTermStdDev;

    // Guard against near-zero std deviation to avoid pathological z-scores
    const minStd = Math.max(Math.abs(mean) * 0.001, 1e-8); // 0.1% of mean or 1e-8
    const safeStd = stdDev < minStd ? NaN : stdDev;

    // Calculate Z-score
    const zScore = Number.isFinite(safeStd) ? Math.abs(currentPrice - mean) / safeStd : 0;

    // Determine if anomaly and severity
    const isCritical = zScore >= this.config.criticalZScoreThreshold;
    const isAnomaly = zScore >= this.config.zScoreThreshold;

    let severity = AnomalySeverity.LOW;
    let threshold = this.config.zScoreThreshold;

    if (isCritical) {
      severity = AnomalySeverity.CRITICAL;
      threshold = this.config.criticalZScoreThreshold;
    } else if (isAnomaly) {
      if (zScore >= this.config.zScoreThreshold * 1.5) {
        severity = AnomalySeverity.HIGH;
      } else {
        severity = AnomalySeverity.MEDIUM;
      }
    }

    const direction = currentPrice > mean ? 'above' : 'below';
    const message = isAnomaly
      ? `Price ${currentPrice} is ${zScore.toFixed(2)} standard deviations ${direction} the mean (${mean.toFixed(2)})`
      : `Price within normal Z-score range`;

    return {
      isAnomaly,
      severity,
      method: AnomalyDetectionMethod.Z_SCORE,
      score: zScore,
      threshold,
      message,
      timestamp: data.timestamp,
      symbol: data.symbol,
      currentValue: currentPrice,
      baselineValue: mean,
      metadata: {
        standardDeviation: stdDev,
        dataPoints: baseline.dataPoints
      }
    };
  }

  /**
   * Percentage change based anomaly detection
   * Detects rapid price movements as a percentage of the baseline
   */
  private detectPercentageChangeAnomaly(
    data: ProcessedMarkPriceData,
    baseline: StatisticalBaseline
  ): AnomalyDetectionResult {
    const currentPrice = data.mark_price;
    const baselinePrice = baseline.shortTermMean;

    // Calculate percentage change
    const percentageChange = baselinePrice > 0 ? Math.abs(currentPrice - baselinePrice) / baselinePrice : 0;

    // Determine if anomaly and severity
    const isCritical = percentageChange >= this.config.criticalPercentageChangeThreshold;
    const isAnomaly = percentageChange >= this.config.percentageChangeThreshold;

    let severity = AnomalySeverity.LOW;
    let threshold = this.config.percentageChangeThreshold;

    if (isCritical) {
      severity = AnomalySeverity.CRITICAL;
      threshold = this.config.criticalPercentageChangeThreshold;
    } else if (isAnomaly) {
      if (percentageChange >= this.config.percentageChangeThreshold * 2) {
        severity = AnomalySeverity.HIGH;
      } else {
        severity = AnomalySeverity.MEDIUM;
      }
    }

    const direction = currentPrice > baselinePrice ? 'increase' : 'decrease';
    const percentageDisplay = (percentageChange * 100).toFixed(2);
    const message = isAnomaly
      ? `Price ${direction} of ${percentageDisplay}% detected (${currentPrice} vs baseline ${baselinePrice.toFixed(2)})`
      : `Price change within normal range`;

    return {
      isAnomaly,
      severity,
      method: AnomalyDetectionMethod.PERCENTAGE_CHANGE,
      score: percentageChange,
      threshold,
      message,
      timestamp: data.timestamp,
      symbol: data.symbol,
      currentValue: currentPrice,
      baselineValue: baselinePrice,
      metadata: {
        percentageChange: percentageChange * 100
      }
    };
  }

  /**
   * Short-horizon spike detection based on recent rate-of-change
   */
  private detectShortHorizonSpike(
    data: ProcessedMarkPriceData
  ): AnomalyDetectionResult | null {
    if (!this.spikeBuffer || !this.config.shortSpikeWindowSeconds) return null;

    const now = data.timestamp.getTime();
    const price = data.mark_price;
    const symbol = data.symbol;

    this.spikeBuffer.add(symbol, now, price);
    const rate = this.spikeBuffer.rate(symbol, now);
    if (rate == null) return null;

    // Determine severity thresholds
    const tMed = this.config.shortSpikeThresholdMedium ?? 0.005;
    const tHigh = this.config.shortSpikeThresholdHigh ?? 0.01;
    const tCrit = this.config.shortSpikeThresholdCritical ?? 0.02;

    let isAnomaly = false;
    let severity = AnomalySeverity.LOW;
    let threshold = tMed;

    if (rate >= tCrit) {
      isAnomaly = true;
      severity = AnomalySeverity.CRITICAL;
      threshold = tCrit;
    } else if (rate >= tHigh) {
      isAnomaly = true;
      severity = AnomalySeverity.HIGH;
      threshold = tHigh;
    } else if (rate >= tMed) {
      isAnomaly = true;
      severity = AnomalySeverity.MEDIUM;
      threshold = tMed;
    }

    // Cooldown to suppress spam
    if (isAnomaly) {
      if (!this.spikeBuffer.canAlert(symbol, now)) {
        return null;
      }
      this.spikeBuffer.markAlert(symbol, now);
    }

    const direction = 'spike';
    const msg = isAnomaly
      ? `Short-horizon ${direction} of ${(rate * 100).toFixed(2)}% in ${this.config.shortSpikeWindowSeconds}s`
      : 'No short-horizon spike';

    return {
      isAnomaly,
      severity,
      method: AnomalyDetectionMethod.SHORT_HORIZON_SPIKE,
      score: rate,
      threshold,
      message: msg,
      timestamp: data.timestamp,
      symbol: data.symbol,
      currentValue: price,
      baselineValue: price, // baseline not applicable here; using current as placeholder
      metadata: {
        windowSeconds: this.config.shortSpikeWindowSeconds,
        ratePercent: rate * 100
      }
    };
  }
  /**
   * Detects deviations from the moving average trend
   */
  private detectMovingAverageAnomaly(
    data: ProcessedMarkPriceData,
    baseline: StatisticalBaseline
  ): AnomalyDetectionResult {
    const currentPrice = data.mark_price;
    const movingAverage = baseline.movingAverage;

    // Calculate deviation from moving average
    const deviation = movingAverage > 0 ? Math.abs(currentPrice - movingAverage) / movingAverage : 0;

    // Determine if anomaly and severity
    const isCritical = deviation >= this.config.criticalMovingAverageDeviationThreshold;
    const isAnomaly = deviation >= this.config.movingAverageDeviationThreshold;

    let severity = AnomalySeverity.LOW;
    let threshold = this.config.movingAverageDeviationThreshold;

    if (isCritical) {
      severity = AnomalySeverity.CRITICAL;
      threshold = this.config.criticalMovingAverageDeviationThreshold;
    } else if (isAnomaly) {
      if (deviation >= this.config.movingAverageDeviationThreshold * 2) {
        severity = AnomalySeverity.HIGH;
      } else {
        severity = AnomalySeverity.MEDIUM;
      }
    }

    const direction = currentPrice > movingAverage ? 'above' : 'below';
    const deviationDisplay = (deviation * 100).toFixed(2);
    const message = isAnomaly
      ? `Price ${deviationDisplay}% ${direction} moving average (${currentPrice} vs MA ${movingAverage.toFixed(2)})`
      : `Price aligned with moving average trend`;

    return {
      isAnomaly,
      severity,
      method: AnomalyDetectionMethod.MOVING_AVERAGE_DEVIATION,
      score: deviation,
      threshold,
      message,
      timestamp: data.timestamp,
      symbol: data.symbol,
      currentValue: currentPrice,
      baselineValue: movingAverage,
      metadata: {
        deviation: deviation * 100,
        movingAverage
      }
    };
  }

  /**
   * Update configuration
   */
  updateConfig(config: AnomalyDetectionConfig): void {
    this.config = config;
  }

  /**
   * Get current configuration
   */
  getConfig(): AnomalyDetectionConfig {
    return { ...this.config };
  }
}
