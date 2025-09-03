import { InfluxDBClient } from '@influxdata/influxdb3-client'
import { CoinGeckoCoinService } from '@/external/coingeckoCoinService'
import { CoinGeckoCategoryService } from '@/external/coingeckoCategoryService'
import { CoinCategoryRepository } from '@/services/coinCategoryRepository'
import { SymbolToCoinIdResolver } from '@/services/symbolToCoinIdResolver'

export class CoinCategoryManager {
  private cgCoin: CoinGeckoCoinService
  private cgCat: CoinGeckoCategoryService
  private repo: CoinCategoryRepository
  private resolver: SymbolToCoinIdResolver

  // simple queue
  private queue: string[] = [] // coinIds
  private working = 0
  private readonly maxConcurrent: number
  private readonly staleMs: number

  constructor(client: InfluxDBClient, opts?: { staleHours?: number; maxConcurrent?: number }) {
    this.cgCoin = new CoinGeckoCoinService()
    this.cgCat = new CoinGeckoCategoryService({ ttlMinutes: 5 })
    this.repo = new CoinCategoryRepository(client)
    this.resolver = new SymbolToCoinIdResolver(this.cgCoin)
    this.maxConcurrent = Math.max(1, opts?.maxConcurrent ?? 1)
    this.staleMs = Math.max(1, Math.floor((opts?.staleHours ?? 24) * 3600 * 1000))
  }

  async resolveCategoriesForSymbol(exchangeSymbol: string): Promise<{ categories: string[]; coinId: string | null }> {
    const coinId = await this.resolver.resolve(exchangeSymbol)
    if (!coinId) return { categories: [], coinId: null }

    const latest = await this.repo.getLatestByCoinId(coinId)
    if (latest) {
      const age = Date.now() - latest.fetched_at.getTime()
      if (age > this.staleMs) this.enqueueRefresh(coinId)
      return { categories: latest.categories ?? (latest.category ? [latest.category] : []), coinId }
    }

    // No snapshot; schedule and return empty for now
    this.enqueueRefresh(coinId)
    return { categories: [], coinId }
  }

  private enqueueRefresh(coinId: string) {
    if (!this.queue.includes(coinId)) {
      this.queue.push(coinId)
      this.kick()
    }
  }

  private kick() {
    while (this.working < this.maxConcurrent && this.queue.length) {
      const id = this.queue.shift()!
      this.working++
      this.refresh(id).finally(() => {
        this.working--
        if (this.queue.length) this.kick()
      })
    }
  }

  private async refresh(coinId: string) {
    try {
      const detail = await this.cgCoin.getCoinById(coinId)
      if (!detail) return
      const categories = Array.isArray(detail.categories) ? detail.categories : []

      // Optionally intersect with category feed names (for validation)
      // const feed = await this.cgCat.getCategories()
      // const feedNames = new Set(feed.map(c => c.name))
      // const validated = categories.filter(c => feedNames.has(c))

      await this.repo.write({
        coin_id: coinId,
        symbol_lower: detail.symbol,
        name: detail.name,
        category: categories[0],
        categories,
        market_cap: detail.market_data?.market_cap?.usd,
        source_updated_at: detail.last_updated,
        fetched_at: new Date()
      })
    } catch (e) {
      // swallow; manager is best-effort
    }
  }
}

