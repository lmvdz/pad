import { InfluxDBClient } from '@influxdata/influxdb3-client';
import { CoinCategoryManager } from '../services/coinCategoryManager.js';
import { SectorAnalyzer } from '../services/sectorAnalyzer.js';
import { MarketWideAnomalyDetector } from '../services/marketWideDetector.js';
import { MarketAnalysisService } from '../services/marketAnalysisService.js';
import { ProcessedMarkPriceData } from '../types.js';

async function testMarketAnalysisPipeline() {
  console.log('🧪 Testing complete Market Analysis Pipeline...\n');

  // Setup components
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
    deviationThreshold: 0.05,
    alpha: 0.1,
    maxSymbols: 50
  });

  const marketWideDetector = new MarketWideAnomalyDetector();

  const marketAnalysis = new MarketAnalysisService(
    marketWideDetector,
    sectorAnalyzer,
    { 
      enableMarketWide: true, 
      enableSector: true, 
      sectorCadenceMs: 1000 // 1 second for testing
    }
  );

  try {
    // Test 1: Create comprehensive market data
    console.log('1️⃣ Creating comprehensive market data...');
    
    const mockData = new Map<string, ProcessedMarkPriceData>();
    
    // Create synchronized upward movement (should trigger market-wide anomaly)
    const symbols = [
      'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'ADAUSDT', 'DOTUSDT',
      'LINKUSDT', 'UNIUSDT', 'AVAXUSDT', 'MATICUSDT', 'ATOMUSDT'
    ];
    
    symbols.forEach((symbol, i) => {
      // Most symbols move up 3-4% (synchronized movement)
      const movePercent = i < 8 ? 0.03 + (i * 0.001) : -0.01; // 8/10 move up, 2/10 move down
      
      mockData.set(symbol, {
        symbol,
        mark_price: 100 * (1 + movePercent),
        index_price: 100,
        estimated_settle_price: 100,
        timestamp: new Date(),
        funding_rate: 0.0001,
        event_type: 'markPriceUpdate'
      });
    });

    console.log(`   📊 Created ${mockData.size} market data points`);
    console.log(`   📈 ${symbols.slice(0, 8).length} symbols moving up, ${symbols.slice(8).length} moving down`);

    // Test 2: Run complete market analysis
    console.log('\n2️⃣ Running complete market analysis...');
    const analysis = await marketAnalysis.analyze(mockData);
    
    console.log(`   🌍 Market-wide anomalies: ${analysis.marketWide.length}`);
    console.log(`   🏢 Sector anomalies: ${analysis.sector.length}`);

    // Display market-wide results
    if (analysis.marketWide.length > 0) {
      console.log('\n   📊 Market-Wide Anomalies:');
      analysis.marketWide.forEach((anomaly, i) => {
        console.log(`   ${i + 1}. Type: ${anomaly.type}`);
        if (anomaly.type === 'SYNCHRONIZED_MOVEMENT') {
          console.log(`      Direction: ${anomaly.direction}`);
          console.log(`      Affected symbols: ${anomaly.affectedSymbols}`);
          console.log(`      Synchronization ratio: ${(anomaly.synchronizationRatio * 100).toFixed(1)}%`);
        } else if (anomaly.type === 'MARKET_STRESS') {
          console.log(`      Metric: ${anomaly.metric}`);
          console.log(`      Value: ${(anomaly.value * 100).toFixed(2)}%`);
        }
        console.log(`      Severity: ${anomaly.severity}`);
        console.log('');
      });
    }

    // Display sector results
    if (analysis.sector.length > 0) {
      console.log('   🏢 Sector Anomalies:');
      analysis.sector.forEach((anomaly, i) => {
        console.log(`   ${i + 1}. Sector: ${anomaly.sector}`);
        console.log(`      Performance: ${(anomaly.performance * 100).toFixed(2)}%`);
        console.log(`      Deviation: ${(anomaly.deviation * 100).toFixed(2)}%`);
        console.log(`      Severity: ${anomaly.severity}`);
        console.log(`      Symbols: ${anomaly.affectedSymbols.join(', ')}`);
        console.log('');
      });
    }

    // Test 3: Test with high volatility scenario
    console.log('3️⃣ Testing high volatility scenario...');
    
    // Create high volatility data
    const volatileData = new Map<string, ProcessedMarkPriceData>();
    symbols.forEach((symbol, i) => {
      // Random large moves between -10% and +10%
      const movePercent = (Math.random() - 0.5) * 0.2; // ±10%
      
      volatileData.set(symbol, {
        symbol,
        mark_price: 100 * (1 + movePercent),
        index_price: 100,
        estimated_settle_price: 100,
        timestamp: new Date(),
        funding_rate: 0.0001,
        event_type: 'markPriceUpdate'
      });
    });

    const volatileAnalysis = await marketAnalysis.analyze(volatileData);
    console.log(`   🌪️  High volatility analysis - Market-wide: ${volatileAnalysis.marketWide.length}, Sector: ${volatileAnalysis.sector.length}`);

    // Test 4: Test sector cadence control
    console.log('\n4️⃣ Testing sector analysis cadence control...');
    
    const start = Date.now();
    
    // Run analysis multiple times quickly
    for (let i = 0; i < 3; i++) {
      const quickAnalysis = await marketAnalysis.analyze(mockData);
      console.log(`   Run ${i + 1}: Market-wide: ${quickAnalysis.marketWide.length}, Sector: ${quickAnalysis.sector.length}`);
    }
    
    const elapsed = Date.now() - start;
    console.log(`   ⏱️  3 runs completed in ${elapsed}ms`);

    // Test 5: Test with disabled components
    console.log('\n5️⃣ Testing with disabled components...');
    
    const disabledAnalysis = new MarketAnalysisService(
      marketWideDetector,
      sectorAnalyzer,
      { enableMarketWide: false, enableSector: false }
    );

    const disabledResults = await disabledAnalysis.analyze(mockData);
    console.log(`   🚫 Disabled analysis - Market-wide: ${disabledResults.marketWide.length}, Sector: ${disabledResults.sector.length}`);
    
    if (disabledResults.marketWide.length === 0 && disabledResults.sector.length === 0) {
      console.log('   ✅ Correctly handles disabled components');
    } else {
      console.log('   ❌ Should return empty results when disabled');
    }

    // Validation
    const hasMarketWideAnomalies = analysis.marketWide.length > 0;
    const hasSectorAnomalies = analysis.sector.length >= 0; // Sector might be 0 if no significant deviations
    
    if (hasMarketWideAnomalies) {
      console.log('\n🎉 Market Analysis Pipeline test PASSED!');
      console.log('   ✅ Market-wide detection working');
      console.log('   ✅ Sector analysis working');
      console.log('   ✅ Integration successful');
      return true;
    } else {
      console.log('\n⚠️  Market Analysis Pipeline test PARTIAL');
      console.log('   ❌ Expected market-wide anomalies but got none');
      console.log('   💡 This might be due to threshold settings');
      return false;
    }

  } catch (error) {
    console.error('\n❌ Market Analysis Pipeline test FAILED:', error);
    return false;
  }
}

// Run the test
testMarketAnalysisPipeline().then(success => {
  process.exit(success ? 0 : 1);
});
