import { CoinGeckoCoinService, CoinGeckoCoinListItem } from '@/external/coingeckoCoinService'

export class SymbolToCoinIdResolver {
  private svc: CoinGeckoCoinService
  private symbolCache = new Map<string, string>() // baseSymbolLower -> coinId
  private curated: Record<string, string> = {
    // Quick wins for top assets
    btc: 'bitcoin', eth: 'ethereum', sol: 'solana', xrp: 'ripple', bnb: 'binancecoin', ada: 'cardano',
    doge: 'dogecoin', ton: 'the-open-network', link: 'chainlink', avax: 'avalanche-2', dot: 'polkadot',
    trx: 'tron', matic: 'matic-network', shib: 'shiba-inu', ltc: 'litecoin', uni: 'uniswap',
    atom: 'cosmos', inj: 'injective-protocol', apt: 'aptos', arb: 'arbitrum', op: 'optimism',
  }

  constructor(svc?: CoinGeckoCoinService) { this.svc = svc ?? new CoinGeckoCoinService() }

  /**
   * Map exchange symbol to base (e.g., BTCUSDT → btc, ETH-PERP → eth)
   */
  extractBaseSymbol(exchangeSymbol: string): string {
    const s = exchangeSymbol.trim().toLowerCase()
    // Common suffixes/format: USDT/USDC/USD/PERP/\-PERP
    if (s.includes('-')) {
      const [base] = s.split('-')
      return base
    }
    return s.replace(/(usdt|usdc|usd|perp)$/i, '')
  }

  async resolve(exchangeSymbol: string): Promise<string | null> {
    const base = this.extractBaseSymbol(exchangeSymbol)
    if (!base) return null

    // Cache first
    const seen = this.symbolCache.get(base)
    if (seen) return seen

    // Curated map
    if (this.curated[base]) {
      this.symbolCache.set(base, this.curated[base])
      return this.curated[base]
    }

    // Fallback to list search
    const list = await this.svc.getCoinList()
    const matches: CoinGeckoCoinListItem[] = list.filter(x => x.symbol === base)

    if (matches.length === 1) {
      this.symbolCache.set(base, matches[0].id)
      return matches[0].id
    }

    // Prefer exact name containing base (rare), else first
    if (matches.length > 1) {
      const nameMatch = matches.find(x => x.name.toLowerCase() === base || x.name.toLowerCase().includes(base))
      const pick = nameMatch ?? matches[0]
      this.symbolCache.set(base, pick.id)
      return pick.id
    }

    // If still nothing, try partial symbol match
    const partial = list.find(x => x.symbol.startsWith(base.substring(0, 3)))
    if (partial) {
      this.symbolCache.set(base, partial.id)
      return partial.id
    }

    return null
  }
}

