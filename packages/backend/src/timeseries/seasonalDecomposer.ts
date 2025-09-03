import { ProcessedMarkPriceData, AnomalySeverity } from "@/types";
// NOTE: This module is not wired into the active analytics path yet. Minimal type stubs are provided.

type TimeSeriesPoint = { t: number; p: number }

type SeasonalDecomposition = {
  seasonal: number[]
  trend: number[]
  residual: number[]
  residualStdDev: number
}

type SeasonalAnomalyResult = {
  type: 'SEASONAL_ANOMALY'
  residual: number
  expectedPrice: number
  actualPrice: number
  seasonalComponent: number
  trendComponent: number
  severity: AnomalySeverity
}

function isCacheValid(_dec: SeasonalDecomposition): boolean { return false }
function performSTLDecomposition(priceData: TimeSeriesPoint[]): SeasonalDecomposition {
  const n = priceData.length
  return { seasonal: new Array(n).fill(0), trend: priceData.map(p => p.p), residual: new Array(n).fill(0), residualStdDev: 0 }
}
function getExpectedSeasonal(_ts: Date, _dec: SeasonalDecomposition): number { return 0 }
function getExpectedTrend(_ts: Date, _dec: SeasonalDecomposition): number { return 0 }


/**
 * Seasonal decomposition for time series anomaly detection
 */
export class SeasonalDecomposer {
  private decompositionCache = new Map<string, SeasonalDecomposition>();

  decomposeTimeSeries(
    symbol: string,
    priceData: TimeSeriesPoint[]
  ): SeasonalDecomposition {
    // Check cache first
    const cached = this.decompositionCache.get(symbol);
    if (cached && isCacheValid(cached)) {
      return cached;
    }

    // Perform STL decomposition (Seasonal and Trend decomposition using Loess)
    const decomposition = performSTLDecomposition(priceData);

    this.decompositionCache.set(symbol, decomposition);
    return decomposition;
  }

  detectSeasonalAnomalies(
    currentData: ProcessedMarkPriceData,
    decomposition: SeasonalDecomposition
  ): SeasonalAnomalyResult | null {
    const expectedSeasonal = getExpectedSeasonal(currentData.timestamp, decomposition);
    const expectedTrend = getExpectedTrend(currentData.timestamp, decomposition);
    const expectedPrice = expectedSeasonal + expectedTrend;

    const residual = currentData.mark_price - expectedPrice;
    const residualThreshold = decomposition.residualStdDev * 3;

    if (Math.abs(residual) > residualThreshold) {
      return {
        type: 'SEASONAL_ANOMALY',
        residual,
        expectedPrice,
        actualPrice: currentData.mark_price,
        seasonalComponent: expectedSeasonal,
        trendComponent: expectedTrend,
        severity: Math.abs(residual) > residualThreshold * 2 ? AnomalySeverity.HIGH : AnomalySeverity.MEDIUM
      };
    }

    return null;
  }
}