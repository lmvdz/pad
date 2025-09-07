import { InfluxDBClient } from '@influxdata/influxdb3-client';
import { CoinCategoryManager } from '../services/coinCategoryManager.js';

async function testCategoryManagerDeep() {
  console.log('🧪 Testing CoinCategoryManager with background refresh...\n');

  // Create InfluxDB client
  const client = new InfluxDBClient({
    host: process.env.INFLUXDB_URL || 'http://localhost:8181',
    token: process.env.API_TOKEN || '',
    database: process.env.DATABASE || 'crypto_mark_prices'
  });

  const categoryManager = new CoinCategoryManager(client, {
    staleHours: 0.01, // 36 seconds - force refresh
    maxConcurrent: 1
  });

  try {
    console.log('1️⃣ Testing initial resolution (should trigger background refresh)...');
    
    const testSymbol = 'BTCUSDT';
    const result1 = await categoryManager.resolveCategoriesForSymbol(testSymbol);
    console.log(`   Initial result: coinId=${result1.coinId}, categories=[${result1.categories.join(', ')}]`);
    
    if (result1.categories.length === 0) {
      console.log('   📝 No categories yet - background refresh should be queued');
      
      // Wait a bit for background refresh to complete
      console.log('   ⏳ Waiting 3 seconds for background refresh...');
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      // Try again
      console.log('   🔄 Checking again after background refresh...');
      const result2 = await categoryManager.resolveCategoriesForSymbol(testSymbol);
      console.log(`   After refresh: coinId=${result2.coinId}, categories=[${result2.categories.join(', ')}]`);
      
      if (result2.categories.length > 0) {
        console.log('   ✅ Background refresh worked!');
      } else {
        console.log('   ⚠️  Still no categories - checking database directly...');
        
        // Check if data was written to InfluxDB
        try {
          const sql = `SELECT * FROM crypto_coin_categories WHERE coin_id = 'bitcoin' ORDER BY time DESC LIMIT 1`;
          const rows = await (client as any).query(sql);
          console.log(`   📊 Database rows found: ${rows?.length || 0}`);
          if (rows && rows.length > 0) {
            console.log(`   📋 Database data:`, rows[0]);
          }
        } catch (dbError) {
          console.log(`   ❌ Database query failed: ${dbError.message}`);
        }
      }
    }

    // Test multiple symbols to trigger concurrent processing
    console.log('\n2️⃣ Testing multiple symbols concurrently...');
    const symbols = ['ETHUSDT', 'SOLUSDT', 'ADAUSDT'];
    
    const promises = symbols.map(async (symbol) => {
      const result = await categoryManager.resolveCategoriesForSymbol(symbol);
      return { symbol, ...result };
    });
    
    const results = await Promise.all(promises);
    results.forEach(r => {
      console.log(`   ${r.symbol.padEnd(10)} → ${r.coinId} [${r.categories.join(', ')}]`);
    });

    // Wait for background processing
    console.log('\n3️⃣ Waiting for background processing to complete...');
    await new Promise(resolve => setTimeout(resolve, 5000));
    
    // Check results again
    console.log('   🔄 Checking results after background processing...');
    for (const symbol of symbols) {
      const result = await categoryManager.resolveCategoriesForSymbol(symbol);
      console.log(`   ${symbol.padEnd(10)} → [${result.categories.join(', ')}]`);
    }

    console.log('\n🎉 Deep Category Manager test completed!');
    return true;

  } catch (error) {
    console.error('\n❌ Deep Category Manager test FAILED:', error);
    return false;
  }
}

// Run the test
testCategoryManagerDeep().then(success => {
  process.exit(success ? 0 : 1);
});
