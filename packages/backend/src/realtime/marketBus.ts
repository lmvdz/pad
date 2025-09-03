import { EventEmitter } from 'events'
import type { MarketWideAnomalyResult } from '@/services/marketWideDetector'
import type { SectorAnomalyResult } from '@/services/sectorAnalyzer'

class MarketBus extends EventEmitter {
  emitMarket(anom: MarketWideAnomalyResult | SectorAnomalyResult) { this.emit('market', anom) }
  onMarket(listener: (anom: MarketWideAnomalyResult | SectorAnomalyResult) => void) { this.on('market', listener); return () => this.off('market', listener) }
}

export const marketBus = new MarketBus()
export type MarketBusEvent = 'market'

