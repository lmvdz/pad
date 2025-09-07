import { InfluxDBClient } from '@influxdata/influxdb3-client';
import { CoinCategoryManager } from '../services/coinCategoryManager.js';

async function testCategoryManager() {
  console.log('🧪 Testing CoinCategoryManager with real symbol data...\n');

  // Create InfluxDB client (using same config as main app)
  const client = new InfluxDBClient({
    host: process.env.INFLUXDB_URL || 'http://localhost:8181',
    token: process.env.API_TOKEN || '',
    database: process.env.DATABASE || 'crypto_mark_prices'
  });

  const categoryManager = new CoinCategoryManager(client, {
    staleHours: 24,
    maxConcurrent: 1
  });

  try {
    // Test symbols commonly found in crypto exchanges
    const testSymbols = [
      'BTCUSDT',   // Bitcoin
      'ETHUSDT',   // Ethereum  
      'SOLUSDT',   // Solana
      'ADAUSDT',   // Cardano
      'DOTUSDT',   // Polkadot
      'LINKUSDT',  // Chainlink
      'MATICUSDT', // Polygon
      'AVAXUSDT',  // Avalanche
      'ATOMUSDT',  // Cosmos
      'INJUSDT'    // Injective
    ];

    console.log('1️⃣ Testing symbol resolution to categories...');
    
    const results = [];
    for (const symbol of testSymbols) {
      try {
        const result = await categoryManager.resolveCategoriesForSymbol(symbol);
        results.push({ symbol, ...result });
        
        const categoriesStr = result.categories.length > 0 
          ? result.categories.slice(0, 3).join(', ') + (result.categories.length > 3 ? '...' : '')
          : 'none';
          
        console.log(`   ${symbol.padEnd(10)} → ${result.coinId || 'NOT_FOUND'} [${categoriesStr}]`);
        
        // Small delay to be nice to CoinGecko API
        await new Promise(resolve => setTimeout(resolve, 100));
      } catch (error) {
        console.log(`   ${symbol.padEnd(10)} → ERROR: ${error.message}`);
        results.push({ symbol, coinId: null, categories: [], error: error.message });
      }
    }

    // Analysis
    console.log('\n2️⃣ Analysis:');
    const resolved = results.filter(r => r.coinId && !r.error);
    const withCategories = results.filter(r => r.categories && r.categories.length > 0);
    
    console.log(`   ✅ Successfully resolved: ${resolved.length}/${testSymbols.length} symbols`);
    console.log(`   ✅ With categories: ${withCategories.length}/${testSymbols.length} symbols`);

    // Show unique categories found
    const allCategories = new Set();
    results.forEach(r => {
      if (r.categories) {
        r.categories.forEach(cat => allCategories.add(cat));
      }
    });
    
    console.log(`   📊 Unique categories found: ${allCategories.size}`);
    if (allCategories.size > 0) {
      const categoryList = Array.from(allCategories).slice(0, 10).join(', ');
      console.log(`   📋 Sample categories: ${categoryList}${allCategories.size > 10 ? '...' : ''}`);
    }

    // Test category freshness and caching
    console.log('\n3️⃣ Testing category caching...');
    const symbol = 'BTCUSDT';
    
    console.log(`   First call for ${symbol}...`);
    const start1 = Date.now();
    const result1 = await categoryManager.resolveCategoriesForSymbol(symbol);
    const time1 = Date.now() - start1;
    
    console.log(`   Second call for ${symbol} (should use cache)...`);
    const start2 = Date.now();
    const result2 = await categoryManager.resolveCategoriesForSymbol(symbol);
    const time2 = Date.now() - start2;
    
    console.log(`   ⏱️  First call: ${time1}ms, Second call: ${time2}ms`);
    console.log(`   🎯 Cache working: ${time2 < time1 ? 'YES' : 'NO'}`);
    console.log(`   🔄 Results consistent: ${JSON.stringify(result1) === JSON.stringify(result2) ? 'YES' : 'NO'}`);

    if (resolved.length >= testSymbols.length * 0.8) {
      console.log('\n🎉 Category Manager test PASSED!');
      return true;
    } else {
      console.log('\n⚠️  Category Manager test PARTIAL - some symbols failed to resolve');
      return false;
    }

  } catch (error) {
    console.error('\n❌ Category Manager test FAILED:', error);
    return false;
  }
}

// Run the test
testCategoryManager().then(success => {
  process.exit(success ? 0 : 1);
});
