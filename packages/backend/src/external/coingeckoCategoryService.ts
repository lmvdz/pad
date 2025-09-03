import { setTimeout as sleep } from 'timers/promises'

export type CoinGeckoCategory = {
  id: string
  name: string
  market_cap: number
  market_cap_change_24h: number
  content?: string
  top_3_coins?: string[]
  volume_24h?: number
  updated_at?: string
}

export class CoinGeckoCategoryService {
  private cache: { ts: number; data: CoinGeckoCategory[] } | null = null
  private readonly ttlMs: number
  private readonly endpoint = 'https://api.coingecko.com/api/v3/coins/categories'

  constructor(opts?: { ttlMinutes?: number }) {
    this.ttlMs = Math.max(1, Math.floor((opts?.ttlMinutes ?? 5) * 60 * 1000))
  }

  /**
   * Fetches categories with 5m caching by default. Returns last good snapshot on failure.
   */
  async getCategories(): Promise<CoinGeckoCategory[]> {
    const now = Date.now()
    if (this.cache && (now - this.cache.ts) < this.ttlMs) return this.cache.data

    try {
      const res = await fetch(this.endpoint, { headers: { 'accept': 'application/json' } })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      const data: CoinGeckoCategory[] = Array.isArray(json) ? json.map(this.normalize) : []
      if (data.length) this.cache = { ts: now, data }
      return data
    } catch (err) {
      // Backoff once before giving up, then return cache if available
      try {
        await sleep(300)
        const res = await fetch(this.endpoint, { headers: { 'accept': 'application/json' } })
        if (res.ok) {
          const json = await res.json()
          const data: CoinGeckoCategory[] = Array.isArray(json) ? json.map(this.normalize) : []
          if (data.length) this.cache = { ts: Date.now(), data }
          return data
        }
      } catch {}
      return this.cache?.data ?? []
    }
  }

  private normalize = (raw: any): CoinGeckoCategory => {
    return {
      id: String(raw?.id ?? ''),
      name: String(raw?.name ?? ''),
      market_cap: Number(raw?.market_cap ?? 0),
      market_cap_change_24h: Number(raw?.market_cap_change_24h ?? 0),
      content: typeof raw?.content === 'string' ? raw.content : undefined,
      top_3_coins: Array.isArray(raw?.top_3_coins) ? raw.top_3_coins.slice(0,3).map(String) : undefined,
      volume_24h: raw?.volume_24h != null ? Number(raw.volume_24h) : undefined,
      updated_at: raw?.updated_at != null ? String(raw.updated_at) : undefined,
    }
  }
}

