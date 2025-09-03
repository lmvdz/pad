import { ProcessedMarkPriceData } from '@/types'
import { MarketWideAnomalyDetector } from '@/services/marketWideDetector'
import { SectorAnalyzer, SectorAnomalyResult } from '@/services/sectorAnalyzer'

export type MarketAnalysisOptions = {
  enableMarketWide: boolean
  enableSector: boolean
  sectorCadenceMs?: number
}

export type MarketWideResult = ReturnType<MarketWideAnomalyDetector['detectMarketWideAnomalies']>

export type MarketAnalysisResult = {
  marketWide: MarketWideResult
  sector: SectorAnomalyResult[]
}

/**
 * Orchestrates market-wide and sector analyses with cadence gating
 */
export class MarketAnalysisService {
  private lastSectorRun = 0

  constructor(
    private marketWide: MarketWideAnomalyDetector | null,
    private sector: SectorAnalyzer | null,
    private opts: MarketAnalysisOptions
  ) {}

  async analyze(allSymbolData: Map<string, ProcessedMarkPriceData>): Promise<MarketAnalysisResult> {
    const out: MarketAnalysisResult = { marketWide: [], sector: [] }

    if (this.opts.enableMarketWide && this.marketWide) {
      try {
        out.marketWide = this.marketWide.detectMarketWideAnomalies(allSymbolData)
      } catch {}
    }

    if (this.opts.enableSector && this.sector) {
      const now = Date.now()
      const cadence = Math.max(0, this.opts.sectorCadenceMs ?? 3000)
      if (now - this.lastSectorRun >= cadence) {
        this.lastSectorRun = now
        try {
          out.sector = await this.sector.detectSectorAnomalies(allSymbolData)
        } catch {}
      }
    }

    return out
  }
}

