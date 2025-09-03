export type CoinGeckoCoinListItem = {
  id: string
  symbol: string
  name: string
}

export type CoinGeckoCoinDetail = {
  id: string
  symbol: string
  name: string
  categories: string[]
  market_data?: {
    market_cap?: { [currency: string]: number }
  }
  last_updated?: string
}

/** Simple client with in-memory caching to avoid rate limits */
export class CoinGeckoCoinService {
  private listCache: { ts: number; data: CoinGeckoCoinListItem[] } | null = null
  private detailCache = new Map<string, { ts: number; data: CoinGeckoCoinDetail }>()
  private readonly listTtlMs: number
  private readonly detailTtlMs: number

  constructor(opts?: { listTtlMinutes?: number; detailTtlMinutes?: number }) {
    this.listTtlMs = Math.max(1, Math.floor((opts?.listTtlMinutes ?? 1440) * 60 * 1000)) // default 24h
    this.detailTtlMs = Math.max(1, Math.floor((opts?.detailTtlMinutes ?? 60) * 60 * 1000)) // default 1h
  }

  async getCoinList(): Promise<CoinGeckoCoinListItem[]> {
    const now = Date.now()
    if (this.listCache && (now - this.listCache.ts) < this.listTtlMs) return this.listCache.data
    const res = await fetch('https://api.coingecko.com/api/v3/coins/list', { headers: { 'accept': 'application/json' } })
    if (!res.ok) throw new Error(`CoinGecko list HTTP ${res.status}`)
    const json = await res.json()
    const data: CoinGeckoCoinListItem[] = Array.isArray(json) ? json.map((x: any) => ({ id: String(x?.id||''), symbol: String(x?.symbol||'').toLowerCase(), name: String(x?.name||'') })) : []
    this.listCache = { ts: now, data }
    return data
  }

  private isCoinGeckoDetail = (raw: unknown): raw is CoinGeckoCoinDetail => {
    if (!raw || typeof raw !== 'object') return false
    if ('id' in raw && (!raw.id || typeof raw.id !== 'string')) return false
    if ('symbol' in raw && (!raw.symbol || typeof raw.symbol !== 'string')) return false
    if ('name' in raw && (!raw.name || typeof raw.name !== 'string')) return false
    if ('categories' in raw && (!raw.categories || !Array.isArray(raw.categories))) return false
    if ('market_data' in raw && raw.market_data && typeof raw.market_data !== 'object') return false
    if ('last_updated' in raw && raw.last_updated && typeof raw.last_updated !== 'string') return false
    return true
  }


  async getCoinById(id: string): Promise<CoinGeckoCoinDetail | null> {
    const now = Date.now()
    const cached = this.detailCache.get(id)
    if (cached && (now - cached.ts) < this.detailTtlMs) return cached.data
    const res = await fetch(`https://api.coingecko.com/api/v3/coins/${encodeURIComponent(id)}`, { headers: { 'accept': 'application/json' } })
    if (!res.ok) return null
    const json = await res.json();
    //type check json
    if (!this.isCoinGeckoDetail(json)) return null
    const detail: CoinGeckoCoinDetail = {
      id: String(json?.id||id),
      symbol: String(json?.symbol||'').toLowerCase(),
      name: String(json?.name||''),
      categories: Array.isArray(json?.categories) ? json.categories.map((s: any) => String(s)) : [],
      market_data: json?.market_data,
      last_updated: json?.last_updated ? String(json.last_updated) : undefined,
    }
    this.detailCache.set(id, { ts: now, data: detail })
    return detail
  }
}

