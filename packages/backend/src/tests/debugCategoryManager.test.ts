import { InfluxDBClient } from '@influxdata/influxdb3-client';
import { CoinGeckoCoinService } from '../external/coingeckoCoinService.js';
import { CoinCategoryRepository } from '../services/coinCategoryRepository.js';

async function debugCategoryManager() {
  console.log('🔍 Debugging Category Manager components...\n');

  try {
    // Test 1: CoinGecko service directly
    console.log('1️⃣ Testing CoinGecko service directly...');
    const coinService = new CoinGeckoCoinService();
    const detail = await coinService.getCoinById('bitcoin');
    
    if (detail) {
      console.log(`   ✅ Got bitcoin detail: ${detail.name} (${detail.symbol})`);
      console.log(`   📋 Categories: [${detail.categories?.join(', ') || 'none'}]`);
      console.log(`   🏷️  Category count: ${detail.categories?.length || 0}`);
    } else {
      console.log('   ❌ Failed to get bitcoin detail');
      return false;
    }

    // Test 2: InfluxDB connection
    console.log('\n2️⃣ Testing InfluxDB connection...');
    const client = new InfluxDBClient({
      host: process.env.INFLUXDB_URL || 'http://localhost:8181',
      token: process.env.API_TOKEN || '',
      database: process.env.DATABASE || 'crypto_mark_prices'
    });

    // Test basic write/read
    try {
      const testLine = `test_measurement,tag1=value1 field1="test" ${Date.now()}000000`;
      await client.write(testLine);
      console.log('   ✅ InfluxDB write test successful');
    } catch (writeError) {
      console.log(`   ❌ InfluxDB write test failed: ${writeError.message}`);
      return false;
    }

    // Test 3: Repository write
    console.log('\n3️⃣ Testing CoinCategoryRepository write...');
    const repo = new CoinCategoryRepository(client);
    
    if (detail && detail.categories) {
      try {
        await repo.write({
          coin_id: 'bitcoin',
          symbol_lower: detail.symbol,
          name: detail.name,
          category: detail.categories[0],
          categories: detail.categories,
          market_cap: detail.market_data?.market_cap?.usd,
          source_updated_at: detail.last_updated,
          fetched_at: new Date()
        });
        console.log('   ✅ Repository write successful');
      } catch (repoError) {
        console.log(`   ❌ Repository write failed: ${repoError.message}`);
        return false;
      }

      // Test 4: Repository read
      console.log('\n4️⃣ Testing CoinCategoryRepository read...');
      try {
        const record = await repo.getLatestByCoinId('bitcoin');
        if (record) {
          console.log('   ✅ Repository read successful');
          console.log(`   📋 Read categories: [${record.categories?.join(', ') || 'none'}]`);
          console.log(`   🏷️  Category count: ${record.categories?.length || 0}`);
        } else {
          console.log('   ❌ Repository read returned null');
          return false;
        }
      } catch (readError) {
        console.log(`   ❌ Repository read failed: ${readError.message}`);
        return false;
      }
    }

    console.log('\n🎉 All component tests passed!');
    return true;

  } catch (error) {
    console.error('\n❌ Debug test failed:', error);
    return false;
  }
}

// Run the test
debugCategoryManager().then(success => {
  process.exit(success ? 0 : 1);
});
