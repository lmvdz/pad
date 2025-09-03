/**
 * Sector-based anomaly analysis (flagged, uses CoinGecko categories via manager)
 */
import { ProcessedMarkPriceData, AnomalySeverity } from '@/types'
import { CoinCategoryManager } from '@/services/coinCategoryManager'

export type CryptoSector = string
export type SectorAnomalyResult = {
  type: 'SECTOR_ANOMALY'
  sector: CryptoSector
  performance: number
  deviation: number
  affectedSymbols: string[]
  severity: AnomalySeverity
}

export class SectorAnalyzer {
  private historyMean = new Map<CryptoSector, number>()
  private historyCount = new Map<CryptoSector, number>()

  constructor(
    private categoryManager: CoinCategoryManager | null,
    private opts: { deviationThreshold?: number; alpha?: number; maxSymbols?: number } = {}
  ) {}

  async detectSectorAnomalies(
    allSymbolData: Map<string, ProcessedMarkPriceData>
  ): Promise<SectorAnomalyResult[]> {
    const results: SectorAnomalyResult[] = []
    if (!this.categoryManager) return results

    const max = Math.max(1, this.opts.maxSymbols ?? 50)
    const entries = Array.from(allSymbolData.entries()).slice(-max)

    // Group by sector using categories[0] (primary category)
    const sectorMap = new Map<CryptoSector, ProcessedMarkPriceData[]>()
    for (const [symbol, data] of entries) {
      try {
        const { categories } = await this.categoryManager.resolveCategoriesForSymbol(symbol)
        const sector: CryptoSector = categories[0] || 'Uncategorized'
        const arr = sectorMap.get(sector) || []
        arr.push(data)
        sectorMap.set(sector, arr)
      } catch {}
    }

    for (const [sector, items] of sectorMap) {
      if (items.length < 2) continue
      const perf = this.calculateSectorPerformance(items)
      const hist = this.getHistoricalSectorPerformance(sector)
      const deviation = Math.abs(perf - hist)
      const thr = this.opts.deviationThreshold ?? 0.05

      this.updateHistory(sector, perf)

      if (deviation > thr) {
        results.push({
          type: 'SECTOR_ANOMALY',
          sector,
          performance: perf,
          deviation,
          affectedSymbols: items.map(d => d.symbol),
          severity: (deviation > thr * 2 ? AnomalySeverity.HIGH : AnomalySeverity.MEDIUM)
        })
      }
    }

    return results
  }

  private calculateSectorPerformance(items: ProcessedMarkPriceData[]): number {
    const rets: number[] = []
    for (const d of items) {
      const base = d.index_price || d.estimated_settle_price || d.mark_price
      if (!base) continue
      rets.push((d.mark_price - base) / Math.abs(base))
    }
    if (!rets.length) return 0
    const mean = rets.reduce((a,b)=>a+b,0) / rets.length
    return mean
  }

  private getHistoricalSectorPerformance(sector: CryptoSector): number {
    return this.historyMean.get(sector) ?? 0
  }

  private updateHistory(sector: CryptoSector, value: number) {
    const alpha = Math.min(1, Math.max(0.01, this.opts.alpha ?? 0.1))
    const prev = this.historyMean.get(sector) ?? value
    const next = alpha * value + (1 - alpha) * prev
    this.historyMean.set(sector, next)
    this.historyCount.set(sector, (this.historyCount.get(sector) ?? 0) + 1)
  }
}

