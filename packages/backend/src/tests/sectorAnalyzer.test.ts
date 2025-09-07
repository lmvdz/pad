import { InfluxDBClient } from '@influxdata/influxdb3-client';
import { CoinCategoryManager } from '../services/coinCategoryManager.js';
import { SectorAnalyzer } from '../services/sectorAnalyzer.js';
import { ProcessedMarkPriceData, AnomalySeverity } from '../types.js';

async function testSectorAnalyzer() {
  console.log('🧪 Testing SectorAnalyzer functionality...\n');

  // Create InfluxDB client and category manager
  const client = new InfluxDBClient({
    host: process.env.INFLUXDB_URL || 'http://localhost:8181',
    token: process.env.API_TOKEN || '',
    database: process.env.DATABASE || 'crypto_mark_prices'
  });

  const categoryManager = new CoinCategoryManager(client, {
    staleHours: 24,
    maxConcurrent: 1
  });

  const sectorAnalyzer = new SectorAnalyzer(categoryManager, {
    deviationThreshold: 0.05, // 5% deviation threshold
    alpha: 0.1, // EMA alpha
    maxSymbols: 50
  });

  try {
    // Create mock market data with different performance patterns
    console.log('1️⃣ Creating mock market data...');
    
    const mockData = new Map<string, ProcessedMarkPriceData>();
    
    // Layer 1 coins - all performing well (+3% to +5%)
    const layer1Symbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'ADAUSDT'];
    layer1Symbols.forEach((symbol, i) => {
      mockData.set(symbol, {
        symbol,
        mark_price: 100 + (3 + i * 0.5), // +3% to +5%
        index_price: 100,
        estimated_settle_price: 100,
        timestamp: new Date(),
        funding_rate: 0.0001,
        open_interest: 1000000,
        volume_24h: 50000000
      });
    });

    // DeFi coins - all performing poorly (-2% to -4%)
    const defiSymbols = ['LINKUSDT', 'UNIUSDT'];
    defiSymbols.forEach((symbol, i) => {
      mockData.set(symbol, {
        symbol,
        mark_price: 100 - (2 + i * 1), // -2% to -4%
        index_price: 100,
        estimated_settle_price: 100,
        timestamp: new Date(),
        funding_rate: 0.0001,
        open_interest: 1000000,
        volume_24h: 50000000
      });
    });

    console.log(`   📊 Created ${mockData.size} mock data points`);

    // Test 2: Run sector analysis
    console.log('\n2️⃣ Running sector analysis...');
    const anomalies = await sectorAnalyzer.detectSectorAnomalies(mockData);
    
    console.log(`   🔍 Found ${anomalies.length} sector anomalies`);
    
    anomalies.forEach((anomaly, i) => {
      console.log(`   ${i + 1}. Sector: ${anomaly.sector}`);
      console.log(`      Performance: ${(anomaly.performance * 100).toFixed(2)}%`);
      console.log(`      Deviation: ${(anomaly.deviation * 100).toFixed(2)}%`);
      console.log(`      Severity: ${anomaly.severity}`);
      console.log(`      Affected symbols: ${anomaly.affectedSymbols.join(', ')}`);
      console.log('');
    });

    // Test 3: Test with extreme deviation to trigger anomaly
    console.log('3️⃣ Testing with extreme deviation...');
    
    // Add some extreme movers to trigger anomalies
    mockData.set('DOGEUSDT', {
      symbol: 'DOGEUSDT',
      mark_price: 120, // +20% extreme move
      index_price: 100,
      estimated_settle_price: 100,
      timestamp: new Date(),
      funding_rate: 0.0001,
      open_interest: 1000000,
      volume_24h: 50000000
    });

    const extremeAnomalies = await sectorAnalyzer.detectSectorAnomalies(mockData);
    console.log(`   🚨 Found ${extremeAnomalies.length} anomalies with extreme data`);
    
    extremeAnomalies.forEach((anomaly, i) => {
      if (anomaly.deviation > 0.05) { // Only show significant deviations
        console.log(`   ${i + 1}. ANOMALY: ${anomaly.sector} (${(anomaly.deviation * 100).toFixed(2)}% deviation)`);
        console.log(`      Severity: ${anomaly.severity}, Symbols: ${anomaly.affectedSymbols.join(', ')}`);
      }
    });

    // Test 4: Test historical performance tracking
    console.log('\n4️⃣ Testing historical performance tracking...');
    
    // Run analysis multiple times to build history
    for (let i = 0; i < 3; i++) {
      console.log(`   Run ${i + 1}...`);
      await sectorAnalyzer.detectSectorAnomalies(mockData);
      
      // Slightly modify data for next run
      for (const [symbol, data] of mockData) {
        data.mark_price += (Math.random() - 0.5) * 2; // ±1% random change
      }
    }

    const finalAnomalies = await sectorAnalyzer.detectSectorAnomalies(mockData);
    console.log(`   📈 Final analysis found ${finalAnomalies.length} anomalies after building history`);

    // Test 5: Test with no category manager (should return empty)
    console.log('\n5️⃣ Testing with no category manager...');
    const noManagerAnalyzer = new SectorAnalyzer(null);
    const noManagerResults = await noManagerAnalyzer.detectSectorAnomalies(mockData);
    console.log(`   🚫 Results with no category manager: ${noManagerResults.length} (should be 0)`);

    if (noManagerResults.length === 0) {
      console.log('   ✅ Correctly handles missing category manager');
    } else {
      console.log('   ❌ Should return empty results with no category manager');
    }

    console.log('\n🎉 Sector Analyzer test completed successfully!');
    return true;

  } catch (error) {
    console.error('\n❌ Sector Analyzer test failed:', error);
    return false;
  }
}

// Run the test
testSectorAnalyzer().then(success => {
  process.exit(success ? 0 : 1);
});
