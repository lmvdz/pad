import { ProcessedMarkPriceData, AnomalySeverity } from "@/types";

// Tunable thresholds via env (defaults chosen conservatively)
const SYNC_MOVE_PCT = parseFloat(process.env.MARKET_SYNC_MOVE_PCT || '0.02'); // 2%
const SYNC_MOVE_RATIO = parseFloat(process.env.MARKET_SYNC_MOVE_RATIO || '0.8'); // 80%
const VOL_MED = parseFloat(process.env.MARKET_VOL_MED || '0.05'); // 5%
const VOL_HIGH = parseFloat(process.env.MARKET_VOL_HIGH || '0.08'); // 8%
const BREADTH_EXTREME = parseFloat(process.env.MARKET_BREADTH_EXTREME || '0.9'); // 90%

/**
 * Market-wide anomaly detection across all symbols
 */
type MarketMetrics = { breadthUpRatio: number; advDecRatio: number; realizedVol: number }

export type MarketWideAnomalyResult =
  | { type: 'SYNCHRONIZED_MOVEMENT'; direction: 'UP' | 'DOWN'; affectedSymbols: number; synchronizationRatio: number; severity: AnomalySeverity }
  | { type: 'MARKET_STRESS'; metric: 'BREADTH' | 'VOLATILITY'; value: number; severity: AnomalySeverity }

export class MarketWideAnomalyDetector {
  private marketMetrics: MarketMetrics = { breadthUpRatio: 0, advDecRatio: 0, realizedVol: 0 };

  // Spam control + threshold crossing state
  private lastVolLevel: 0 | 1 | 2 = 0; // 0=none,1=MEDIUM,2=HIGH
  private lastVolEmitTs = 0;
  private lastBreadthStressed = false;
  private lastBreadthEmitTs = 0;

  detectMarketWideAnomalies(
    allSymbolData: Map<string, ProcessedMarkPriceData>
  ): MarketWideAnomalyResult[] {
    const results: MarketWideAnomalyResult[] = [];

    // Calculate market-wide metrics
    const marketStats = this.calculateMarketStats(allSymbolData);

    // Detect synchronized movements
    const syncAnomalies = this.detectSynchronizedMovements(allSymbolData);
    results.push(...syncAnomalies);

    // Sector anomalies (flagged) — enable when ANALYTICS_SECTOR_ENABLED=1
    // if (this.sectorAnalyzer && process.env.ANALYTICS_SECTOR_ENABLED === '1') {
    //   const sectorAnomalies = await this.sectorAnalyzer.detectSectorAnomalies(allSymbolData);
    //   results.push(...sectorAnomalies);
    // }

    // Detect market stress indicators
    const stressIndicators = this.detectMarketStress(marketStats);
    results.push(...stressIndicators);

    return results;
  }


  private calculateMarketStats(all: Map<string, ProcessedMarkPriceData>): MarketMetrics {
    // Very simple breadth/vol metrics: count up vs down against index_price and realized vol proxy
    let up = 0, down = 0, total = 0
    const returns: number[] = []
    for (const v of all.values()) {
      if (typeof v.mark_price === 'number' && typeof v.index_price === 'number' && v.index_price !== 0) {
        const chg = (v.mark_price - v.index_price) / Math.abs(v.index_price)
        if (chg > 0) up++; else if (chg < 0) down++
        returns.push(chg)
        total++
      }
    }
    const breadthUpRatio = total > 0 ? up / total : 0
    const advDecRatio = down > 0 ? up / down : (up > 0 ? Infinity : 0)
    const mean = returns.length ? returns.reduce((a,b)=>a+b,0) / returns.length : 0
    const variance = returns.length ? returns.reduce((acc,r)=>acc + (r-mean)*(r-mean),0) / returns.length : 0
    const realizedVol = Math.sqrt(Math.max(variance, 0))
    return { breadthUpRatio, advDecRatio, realizedVol }
  }

  private detectMarketStress(m: MarketMetrics): MarketWideAnomalyResult[] {
    const out: MarketWideAnomalyResult[] = []
    const now = Date.now()

    // Volatility with threshold-crossing + cooldown
    const level: 0 | 1 | 2 = m.realizedVol > VOL_HIGH ? 2 : (m.realizedVol > VOL_MED ? 1 : 0)
    const cooldownMs = parseInt(process.env.MARKET_ALERT_COOLDOWN_MS || '60000', 10)
    if (level > 0) {
      const sev = level === 2 ? AnomalySeverity.HIGH : AnomalySeverity.MEDIUM
      const shouldEmit = (this.lastVolLevel !== level) || (now - this.lastVolEmitTs >= cooldownMs)
      if (shouldEmit) {
        out.push({ type: 'MARKET_STRESS', metric: 'VOLATILITY', value: m.realizedVol, severity: sev })
        this.lastVolLevel = level
        this.lastVolEmitTs = now
      }
    } else {
      this.lastVolLevel = 0
    }

    // Breadth with hysteresis + cooldown: enter if |breadth-0.5| >= halfBand, exit if < halfBand-0.02
    const extreme = (m.breadthUpRatio > BREADTH_EXTREME) || (m.breadthUpRatio < (1 - BREADTH_EXTREME))
    if (extreme) {
      const shouldEmit = (!this.lastBreadthStressed) || (now - this.lastBreadthEmitTs >= cooldownMs)
      if (shouldEmit) {
        out.push({ type: 'MARKET_STRESS', metric: 'BREADTH', value: m.breadthUpRatio, severity: AnomalySeverity.MEDIUM })
        this.lastBreadthStressed = true
        this.lastBreadthEmitTs = now
      }
    } else if (this.lastBreadthStressed) {
      // Exit condition; flip state without emitting unless cooldown expired and value swung to the other extreme
      this.lastBreadthStressed = false
    }

    return out
  }

  private calculatePriceChange(d: ProcessedMarkPriceData): number {
    const base = d.index_price || d.estimated_settle_price || d.mark_price
    if (!base) return 0
    return (d.mark_price - base) / Math.abs(base)
  }



  private detectSynchronizedMovements(
    allSymbolData: Map<string, ProcessedMarkPriceData>
  ): MarketWideAnomalyResult[] {
    const movements = Array.from(allSymbolData.values()).map(data => ({
      symbol: data.symbol,
      priceChange: this.calculatePriceChange(data)
    }));

    // Detect if too many symbols move in same direction
    const upMovements = movements.filter(m => m.priceChange > SYNC_MOVE_PCT).length;
    const downMovements = movements.filter(m => m.priceChange < -SYNC_MOVE_PCT).length;
    const totalSymbols = movements.length;

    if (upMovements / totalSymbols > SYNC_MOVE_RATIO || downMovements / totalSymbols > SYNC_MOVE_RATIO) {
      return [{
        type: 'SYNCHRONIZED_MOVEMENT',
        direction: upMovements > downMovements ? 'UP' : 'DOWN',
        affectedSymbols: movements.length,
        synchronizationRatio: Math.max(upMovements, downMovements) / totalSymbols,
        severity: AnomalySeverity.HIGH
      }];
    }

    return [];
  }
}