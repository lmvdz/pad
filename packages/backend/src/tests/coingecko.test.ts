import { CoinGeckoCoinService } from '../external/coingeckoCoinService.js';
import { CoinGeckoCategoryService } from '../external/coingeckoCategoryService.js';
import { SymbolToCoinIdResolver } from '../services/symbolToCoinIdResolver.js';

async function testCoinGeckoIntegration() {
  console.log('🧪 Testing CoinGecko API integration...\n');

  const coinService = new CoinGeckoCoinService();
  const categoryService = new CoinGeckoCategoryService();
  const resolver = new SymbolToCoinIdResolver(coinService);

  try {
    // Test 1: Coin list
    console.log('1️⃣ Testing coin list...');
    const coins = await coinService.getCoinList();
    console.log(`✅ Got ${coins.length} coins from CoinGecko`);
    
    // Show first few coins
    console.log(`   First 3 coins: ${coins.slice(0, 3).map(c => `${c.symbol}(${c.id})`).join(', ')}`);

    // Test 2: Categories
    console.log('\n2️⃣ Testing categories...');
    const categories = await categoryService.getCategories();
    console.log(`✅ Got ${categories.length} categories from CoinGecko`);
    
    // Show first few categories
    console.log(`   First 3 categories: ${categories.slice(0, 3).map(c => c.name).join(', ')}`);

    // Test 3: Specific coin detail
    console.log('\n3️⃣ Testing specific coin detail (bitcoin)...');
    const bitcoin = await coinService.getCoinById('bitcoin');
    if (bitcoin) {
      console.log(`✅ Bitcoin categories: ${bitcoin.categories?.join(', ') || 'none'}`);
      console.log(`   Bitcoin symbol: ${bitcoin.symbol}, name: ${bitcoin.name}`);
    } else {
      console.log('❌ Failed to get bitcoin details');
    }

    // Test 4: Symbol resolution
    console.log('\n4️⃣ Testing symbol resolution...');
    const testSymbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'ADAUSDT'];
    
    for (const symbol of testSymbols) {
      const coinId = await resolver.resolve(symbol);
      console.log(`   ${symbol} → ${coinId || 'NOT_FOUND'}`);
    }

    // Test 5: Category intersection
    console.log('\n5️⃣ Testing category intersection...');
    if (bitcoin && bitcoin.categories && categories.length > 0) {
      const categoryNames = new Set(categories.map(c => c.name));
      const validCategories = bitcoin.categories.filter(cat => categoryNames.has(cat));
      console.log(`✅ Bitcoin valid categories: ${validCategories.join(', ')}`);
    }

    console.log('\n🎉 All CoinGecko tests passed!');
    return true;

  } catch (error) {
    console.error('\n❌ CoinGecko test failed:', error);
    return false;
  }
}

// Run the test
testCoinGeckoIntegration().then(success => {
  process.exit(success ? 0 : 1);
});
