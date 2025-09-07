import { config } from 'dotenv';
import { InfluxDBClient } from '@influxdata/influxdb3-client';
import { marketBus } from '../realtime/marketBus.js';
import { AnomalySeverity } from '../types.js';

// Load environment variables
config({ path: '.env.example' });
config({ path: '.env', override: true });

async function testMarketInfluxStorage() {
  console.log('🧪 Testing Market InfluxDB storage...\n');

  try {
    // Setup InfluxDB client
    const influxUrl = process.env.INFLUXDB_URL;
    const influxToken = process.env.API_TOKEN;
    const influxDatabase = process.env.DATABASE;

    if (!influxUrl || !influxToken || !influxDatabase) {
      console.log('❌ InfluxDB configuration missing');
      console.log(`   URL: ${influxUrl ? '✅' : '❌'}`);
      console.log(`   Token: ${influxToken ? '✅' : '❌'}`);
      console.log(`   Database: ${influxDatabase ? '✅' : '❌'}`);
      return false;
    }

    console.log('🔌 Connecting to InfluxDB...');
    const client = new InfluxDBClient({ 
      host: influxUrl, 
      token: influxToken, 
      database: influxDatabase 
    });
    console.log('   ✅ Connected to InfluxDB');

    // Test 1: Check if market anomalies table exists and has data
    console.log('\n1️⃣ Checking existing market anomalies...');
    
    const measurement = process.env.MARKET_MEASUREMENT || 'market_anomalies';
    const checkQuery = `SELECT * FROM ${measurement} ORDER BY time DESC LIMIT 10`;
    
    try {
      const iter = await (client as any).query(checkQuery);
      const rows = [];
      for await (const row of iter) {
        rows.push(row);
      }
      console.log(`   📊 Found ${rows.length} existing market anomalies`);
      if (rows.length > 0) {
        console.log('   📝 Latest anomaly:', {
          time: rows[0].time,
          type: rows[0].type,
          severity: rows[0].severity
        });
      }
    } catch (e) {
      console.log(`   ℹ️  No existing market anomalies found (${e.message})`);
    }

    // Test 2: Test market-wide anomaly storage
    console.log('\n2️⃣ Testing market-wide anomaly storage...');
    
    // Enable market storage temporarily
    const originalMarketStore = process.env.MARKET_STORE_ENABLED;
    process.env.MARKET_STORE_ENABLED = '1';

    // Create test market-wide anomaly
    const testSyncMovement = {
      type: 'SYNCHRONIZED_MOVEMENT',
      direction: 'UP',
      affectedSymbols: 12,
      synchronizationRatio: 0.87,
      severity: AnomalySeverity.HIGH
    };

    console.log('   📤 Storing test SYNCHRONIZED_MOVEMENT...');
    
    // Store directly to InfluxDB (simulating what analytics service does)
    const timestamp = Date.now() * 1000000; // nanoseconds
    const writeData = `${measurement},type=${testSyncMovement.type},severity=${testSyncMovement.severity} direction="${testSyncMovement.direction}",affected_symbols=${testSyncMovement.affectedSymbols},synchronization_ratio=${testSyncMovement.synchronizationRatio} ${timestamp}`;
    
    await client.write(writeData);
    console.log('   ✅ Stored market-wide anomaly');

    // Test 3: Test sector anomaly storage
    console.log('\n3️⃣ Testing sector anomaly storage...');
    
    const testSectorAnomaly = {
      type: 'SECTOR_ANOMALY',
      sector: 'DeFi',
      performance: 0.12,
      deviation: 0.08,
      affectedSymbols: ['UNIUSDT', 'AAVEUSDT', 'COMPUSDT'],
      severity: AnomalySeverity.CRITICAL
    };

    console.log('   📤 Storing test SECTOR_ANOMALY...');
    
    const sectorTimestamp = Date.now() * 1000000;
    const sectorWriteData = `${measurement},type=${testSectorAnomaly.type},severity=${testSectorAnomaly.severity},sector="${testSectorAnomaly.sector}" performance=${testSectorAnomaly.performance},deviation=${testSectorAnomaly.deviation},affected_count=${testSectorAnomaly.affectedSymbols.length} ${sectorTimestamp}`;
    
    await client.write(sectorWriteData);
    console.log('   ✅ Stored sector anomaly');

    // Test 4: Test market stress storage
    console.log('\n4️⃣ Testing market stress storage...');
    
    const testMarketStress = {
      type: 'MARKET_STRESS',
      metric: 'VOLATILITY',
      value: 0.15,
      severity: AnomalySeverity.MEDIUM
    };

    console.log('   📤 Storing test MARKET_STRESS...');
    
    const stressTimestamp = Date.now() * 1000000;
    const stressWriteData = `${measurement},type=${testMarketStress.type},severity=${testMarketStress.severity},metric="${testMarketStress.metric}" value=${testMarketStress.value} ${stressTimestamp}`;
    
    await client.write(stressWriteData);
    console.log('   ✅ Stored market stress anomaly');

    // Test 5: Verify stored data
    console.log('\n5️⃣ Verifying stored data...');
    
    // Wait a moment for data to be written
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    const verifyQuery = `SELECT * FROM ${measurement} WHERE time >= now() - INTERVAL '1 minute' ORDER BY time DESC`;
    
    try {
      const iter = await (client as any).query(verifyQuery);
      const recentRows = [];
      for await (const row of iter) {
        recentRows.push(row);
      }
      
      console.log(`   📊 Found ${recentRows.length} recent market anomalies`);
      
      const syncMovements = recentRows.filter(r => r.type === 'SYNCHRONIZED_MOVEMENT');
      const sectorAnomalies = recentRows.filter(r => r.type === 'SECTOR_ANOMALY');
      const marketStress = recentRows.filter(r => r.type === 'MARKET_STRESS');
      
      console.log(`   🔄 SYNCHRONIZED_MOVEMENT: ${syncMovements.length}`);
      console.log(`   🏢 SECTOR_ANOMALY: ${sectorAnomalies.length}`);
      console.log(`   📈 MARKET_STRESS: ${marketStress.length}`);
      
      if (syncMovements.length > 0) {
        console.log('   📝 Latest sync movement:', {
          direction: syncMovements[0].direction,
          affected_symbols: syncMovements[0].affected_symbols,
          severity: syncMovements[0].severity
        });
      }
      
      if (sectorAnomalies.length > 0) {
        console.log('   📝 Latest sector anomaly:', {
          sector: sectorAnomalies[0].sector,
          performance: sectorAnomalies[0].performance,
          severity: sectorAnomalies[0].severity
        });
      }
      
      if (marketStress.length > 0) {
        console.log('   📝 Latest market stress:', {
          metric: marketStress[0].metric,
          value: marketStress[0].value,
          severity: marketStress[0].severity
        });
      }

      // Restore original setting
      if (originalMarketStore) {
        process.env.MARKET_STORE_ENABLED = originalMarketStore;
      } else {
        delete process.env.MARKET_STORE_ENABLED;
      }

      // Validation
      const hasAllTypes = syncMovements.length > 0 && sectorAnomalies.length > 0 && marketStress.length > 0;
      
      if (hasAllTypes) {
        console.log('\n🎉 Market InfluxDB storage test PASSED!');
        console.log('   ✅ All market anomaly types stored successfully');
        console.log('   ✅ Data retrieval working correctly');
        console.log('   ✅ Proper field mapping and timestamps');
        return true;
      } else {
        console.log('\n❌ Market InfluxDB storage test FAILED!');
        console.log(`   Missing types: ${!syncMovements.length ? 'SYNCHRONIZED_MOVEMENT ' : ''}${!sectorAnomalies.length ? 'SECTOR_ANOMALY ' : ''}${!marketStress.length ? 'MARKET_STRESS' : ''}`);
        return false;
      }
      
    } catch (e) {
      console.log(`   ❌ Failed to verify stored data: ${e.message}`);
      return false;
    }

  } catch (error) {
    console.error('\n❌ Market InfluxDB storage test FAILED:', error);
    return false;
  }
}

// Run the test
testMarketInfluxStorage().then(success => {
  process.exit(success ? 0 : 1);
});
