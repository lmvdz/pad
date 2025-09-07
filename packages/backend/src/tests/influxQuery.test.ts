import { InfluxDBClient } from '@influxdata/influxdb3-client';

async function testInfluxQuery() {
  console.log('🔍 Testing InfluxDB query for category data...\n');

  const client = new InfluxDBClient({
    host: process.env.INFLUXDB_URL || 'http://localhost:8181',
    token: process.env.API_TOKEN || '',
    database: process.env.DATABASE || 'crypto_mark_prices'
  });

  try {
    // Test 1: Check if table exists and has data
    console.log('1️⃣ Checking if crypto_coin_categories table exists...');
    try {
      const showTables = 'SHOW TABLES';
      const tables = await (client as any).query(showTables);
      console.log(`   📊 Found ${tables?.length || 0} tables`);
      
      const hasCategoryTable = tables?.some((t: any) => 
        t.table_name === 'crypto_coin_categories' || 
        t.name === 'crypto_coin_categories' ||
        String(t).includes('crypto_coin_categories')
      );
      console.log(`   🏷️  Has crypto_coin_categories: ${hasCategoryTable ? 'YES' : 'NO'}`);
      
      if (tables && tables.length > 0) {
        console.log(`   📋 Sample tables: ${tables.slice(0, 5).map((t: any) => t.table_name || t.name || String(t)).join(', ')}`);
      }
    } catch (showError) {
      console.log(`   ⚠️  SHOW TABLES failed: ${showError.message}`);
    }

    // Test 2: Try to query the table directly
    console.log('\n2️⃣ Querying crypto_coin_categories table...');
    try {
      const sql = 'SELECT * FROM crypto_coin_categories ORDER BY time DESC LIMIT 5';
      console.log(`   🔍 SQL: ${sql}`);
      const rows = await (client as any).query(sql);
      console.log(`   📊 Found ${rows?.length || 0} rows`);
      
      if (rows && rows.length > 0) {
        console.log('   📋 Sample row:', rows[0]);
      }
    } catch (queryError) {
      console.log(`   ❌ Query failed: ${queryError.message}`);
    }

    // Test 3: Try alternative query approaches
    console.log('\n3️⃣ Trying alternative query approaches...');
    
    // Try with different measurement name patterns
    const measurements = ['crypto_coin_categories', 'crypto-coin-categories', 'coin_categories'];
    
    for (const measurement of measurements) {
      try {
        const sql = `SELECT COUNT(*) as count FROM ${measurement}`;
        const result = await (client as any).query(sql);
        console.log(`   ✅ ${measurement}: ${result?.[0]?.count || 0} records`);
      } catch (e) {
        console.log(`   ❌ ${measurement}: ${e.message}`);
      }
    }

    // Test 4: Check recent writes
    console.log('\n4️⃣ Checking for recent writes...');
    try {
      // Look for any measurements that might contain our data
      const sql = 'SELECT * FROM crypto_coin_categories WHERE time > now() - 1h ORDER BY time DESC LIMIT 10';
      const recent = await (client as any).query(sql);
      console.log(`   📊 Recent records (last hour): ${recent?.length || 0}`);
      
      if (recent && recent.length > 0) {
        console.log('   📋 Most recent:', recent[0]);
      }
    } catch (recentError) {
      console.log(`   ❌ Recent query failed: ${recentError.message}`);
    }

    console.log('\n🎉 InfluxDB query test completed!');
    return true;

  } catch (error) {
    console.error('\n❌ InfluxDB query test failed:', error);
    return false;
  }
}

// Run the test
testInfluxQuery().then(success => {
  process.exit(success ? 0 : 1);
});
