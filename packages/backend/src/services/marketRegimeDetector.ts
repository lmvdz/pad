import { MarketRegime, PriceDataWindow, TrendDirection } from '@/types'

/**
 * Market regime detection using multiple indicators
 */
export class MarketRegimeDetector {
  private regimeHistory = new Map<string, { last: MarketRegime; ts: number }>();

  private calculateRollingVolatility(priceData: PriceDataWindow): number {
    const pts = priceData?.points || []
    if (pts.length < 2) return 0
    const returns: number[] = []
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1].p
      const p1 = pts[i].p
      if (p0 > 0 && Number.isFinite(p0) && Number.isFinite(p1)) returns.push((p1 - p0) / p0)
    }
    if (!returns.length) return 0
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length
    const variance = returns.reduce((acc, r) => acc + (r - mean) * (r - mean), 0) / returns.length
    return Math.sqrt(Math.max(variance, 0))
  }

  private detectTrend(priceData: PriceDataWindow): TrendDirection {
    const pts = priceData?.points || []
    if (pts.length < 2) return TrendDirection.FLAT
    const N = Math.min(pts.length, 20)
    const slice = pts.slice(-N)
    const x = slice.map((_, i) => i + 1)
    const y = slice.map(p => p.p)
    const xMean = x.reduce((a, b) => a + b, 0) / x.length
    const yMean = y.reduce((a, b) => a + b, 0) / y.length
    let num = 0, den = 0
    for (let i = 0; i < x.length; i++) { num += (x[i] - xMean) * (y[i] - yMean); den += (x[i] - xMean) ** 2 }
    const slope = den === 0 ? 0 : num / den
    const tol = Math.abs(yMean) * 1e-4
    if (slope > tol) return TrendDirection.UP
    if (slope < -tol) return TrendDirection.DOWN
    return TrendDirection.FLAT
  }

  private calculateMomentum(priceData: PriceDataWindow): number {
    const pts = priceData?.points || []
    if (pts.length < 2) return 0
    const N = Math.min(pts.length, 10)
    const p0 = pts[pts.length - N].p
    const p1 = pts[pts.length - 1].p
    if (!Number.isFinite(p0) || !Number.isFinite(p1) || p0 === 0) return 0
    return (p1 - p0) / p0
  }

  private classifyRegime(volatility: number, trend: TrendDirection, momentum: number): MarketRegime {
    if (volatility > 0.05 && Math.abs(momentum) > 0.02) {
      return trend === TrendDirection.UP ? MarketRegime.BULL_VOLATILE : MarketRegime.BEAR_VOLATILE
    }
    if (volatility > 0.05) return MarketRegime.HIGH_VOLATILITY
    if (volatility > 0.02) return MarketRegime.MEDIUM_VOLATILITY
    if (trend === TrendDirection.UP) return MarketRegime.BULL
    if (trend === TrendDirection.DOWN) return MarketRegime.BEAR
    return MarketRegime.LOW_VOLATILITY
  }

  detectRegime(symbol: string, priceData: PriceDataWindow): MarketRegime {
    const volatility = this.calculateRollingVolatility(priceData)
    const trend = this.detectTrend(priceData)
    const momentum = this.calculateMomentum(priceData)
    const regime = this.classifyRegime(volatility, trend, momentum)
    this.regimeHistory.set(symbol, { last: regime, ts: Date.now() })
    return regime
  }
}