/**
 * Adaptive threshold management based on market volatility
 */
import { AdaptiveThresholds, AnomalyDetectionConfig, MarketRegime, StatisticalBaseline, ThresholdMultipliers, VolatilityMetrics } from '@/types'

export class AdaptiveThresholdManager {
  private volatilityCache = new Map<string, VolatilityMetrics>();
  private thresholdMultipliers = new Map<string, ThresholdMultipliers>();

  constructor(private config: AnomalyDetectionConfig) {}

  /**
   * Calculate volatility-adjusted thresholds for a symbol
   */
  getAdaptiveThresholds(symbol: string, baseline: StatisticalBaseline): AdaptiveThresholds {
    const volatility = this.calculateVolatility(symbol, baseline);
    const regime = this.detectMarketRegime(volatility);

    return {
      zScoreThreshold: this.config.zScoreThreshold * this.getVolatilityMultiplier(regime),
      percentageChangeThreshold: this.config.percentageChangeThreshold * this.getVolatilityMultiplier(regime),
      movingAverageDeviationThreshold: this.config.movingAverageDeviationThreshold * this.getVolatilityMultiplier(regime),
      regime,
      volatilityScore: volatility
    };
  }

  private calculateVolatility(symbol: string, baseline: StatisticalBaseline): number {
    const mean = Math.abs(baseline.shortTermMean)
    const std = Math.abs(baseline.shortTermStdDev)
    const vol = mean > 0 ? std / mean : 0
    this.volatilityCache.set(symbol, { rollingStdDev: std, rollingMean: baseline.shortTermMean, windowSize: baseline.dataPoints })
    return vol
  }

  private getVolatilityMultiplier(regime: MarketRegime): number {
    switch (regime) {
      case MarketRegime.HIGH_VOLATILITY: return 1.5
      case MarketRegime.MEDIUM_VOLATILITY: return 1.2
      default: return 1.0
    }
  }

  private detectMarketRegime(volatility: number): MarketRegime {
    if (volatility > 0.05) return MarketRegime.HIGH_VOLATILITY;
    if (volatility > 0.02) return MarketRegime.MEDIUM_VOLATILITY;
    return MarketRegime.LOW_VOLATILITY;
  }
}