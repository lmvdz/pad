import { InfluxDBClient } from '@influxdata/influxdb3-client';
import { CoinCategoryManager } from '../services/coinCategoryManager.js';
import { SectorAnalyzer } from '../services/sectorAnalyzer.js';
import { MarketWideAnomalyDetector } from '../services/marketWideDetector.js';
import { MarketAnalysisService } from '../services/marketAnalysisService.js';
import { ProcessedMarkPriceData } from '../types.js';

async function testMarketAnalysisExtreme() {
  console.log('🧪 Testing Market Analysis with EXTREME data to trigger anomalies...\n');

  // Setup components
  const client = new InfluxDBClient({
    host: process.env.INFLUXDB_URL || 'http://localhost:8181',
    token: process.env.API_TOKEN || '',
    database: process.env.DATABASE || 'crypto_mark_prices'
  });

  const categoryManager = new CoinCategoryManager(client);
  const sectorAnalyzer = new SectorAnalyzer(categoryManager, {
    deviationThreshold: 0.02, // Lower threshold: 2%
    alpha: 0.1,
    maxSymbols: 50
  });

  const marketWideDetector = new MarketWideAnomalyDetector();
  const marketAnalysis = new MarketAnalysisService(
    marketWideDetector,
    sectorAnalyzer,
    { enableMarketWide: true, enableSector: true, sectorCadenceMs: 100 }
  );

  try {
    console.log('📊 Current thresholds from environment:');
    console.log(`   MARKET_SYNC_MOVE_PCT: ${process.env.MARKET_SYNC_MOVE_PCT || '0.02'} (2%)`);
    console.log(`   MARKET_SYNC_MOVE_RATIO: ${process.env.MARKET_SYNC_MOVE_RATIO || '0.8'} (80%)`);
    console.log(`   MARKET_VOL_MED: ${process.env.MARKET_VOL_MED || '0.05'} (5%)`);
    console.log(`   MARKET_VOL_HIGH: ${process.env.MARKET_VOL_HIGH || '0.08'} (8%)`);

    // Test 1: EXTREME synchronized movement (90% of symbols move 5%+)
    console.log('\n1️⃣ Testing EXTREME synchronized movement...');
    
    const extremeData = new Map<string, ProcessedMarkPriceData>();
    const symbols = [
      'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'ADAUSDT', 'DOTUSDT',
      'LINKUSDT', 'UNIUSDT', 'AVAXUSDT', 'MATICUSDT', 'ATOMUSDT'
    ];
    
    symbols.forEach((symbol, i) => {
      // 9 out of 10 symbols move up 5%+ (way above 2% threshold)
      const movePercent = i < 9 ? 0.05 + (i * 0.01) : -0.01; // 90% move up 5-14%
      
      extremeData.set(symbol, {
        symbol,
        mark_price: 100 * (1 + movePercent),
        index_price: 100,
        estimated_settle_price: 100,
        timestamp: new Date(),
        funding_rate: 0.0001,
        open_interest: 1000000,
        volume_24h: 50000000
      });
    });

    console.log(`   📈 9/10 symbols moving up 5-14%, 1/10 moving down 1%`);
    console.log(`   🎯 Should trigger: 90% > 80% threshold with 5%+ > 2% threshold`);

    const extremeAnalysis = await marketAnalysis.analyze(extremeData);
    console.log(`   🚨 Market-wide anomalies: ${extremeAnalysis.marketWide.length}`);
    console.log(`   🏢 Sector anomalies: ${extremeAnalysis.sector.length}`);

    if (extremeAnalysis.marketWide.length > 0) {
      extremeAnalysis.marketWide.forEach((anomaly, i) => {
        console.log(`   ${i + 1}. ${anomaly.type}`);
        if (anomaly.type === 'SYNCHRONIZED_MOVEMENT') {
          console.log(`      Direction: ${anomaly.direction}, Ratio: ${(anomaly.synchronizationRatio * 100).toFixed(1)}%`);
        }
      });
    }

    // Test 2: EXTREME volatility (huge random moves)
    console.log('\n2️⃣ Testing EXTREME volatility...');
    
    const volatileData = new Map<string, ProcessedMarkPriceData>();
    symbols.forEach((symbol, i) => {
      // Random moves between -20% and +20% (way above 5-8% volatility thresholds)
      const movePercent = (Math.random() - 0.5) * 0.4; // ±20%
      
      volatileData.set(symbol, {
        symbol,
        mark_price: 100 * (1 + movePercent),
        index_price: 100,
        estimated_settle_price: 100,
        timestamp: new Date(),
        funding_rate: 0.0001,
        open_interest: 1000000,
        volume_24h: 50000000
      });
    });

    const volatileAnalysis = await marketAnalysis.analyze(volatileData);
    console.log(`   🌪️  Extreme volatility - Market-wide: ${volatileAnalysis.marketWide.length}`);

    if (volatileAnalysis.marketWide.length > 0) {
      volatileAnalysis.marketWide.forEach((anomaly, i) => {
        console.log(`   ${i + 1}. ${anomaly.type}`);
        if (anomaly.type === 'MARKET_STRESS') {
          console.log(`      Metric: ${anomaly.metric}, Value: ${(anomaly.value * 100).toFixed(2)}%`);
        }
      });
    }

    // Test 3: EXTREME breadth (95% of symbols move in same direction)
    console.log('\n3️⃣ Testing EXTREME breadth...');
    
    const breadthData = new Map<string, ProcessedMarkPriceData>();
    symbols.forEach((symbol, i) => {
      // 95% move up, 5% move down (above 90% breadth threshold)
      const movePercent = i < 9.5 ? 0.03 : -0.03; // 95% up, 5% down
      
      breadthData.set(symbol, {
        symbol,
        mark_price: 100 * (1 + movePercent),
        index_price: 100,
        estimated_settle_price: 100,
        timestamp: new Date(),
        funding_rate: 0.0001,
        open_interest: 1000000,
        volume_24h: 50000000
      });
    });

    const breadthAnalysis = await marketAnalysis.analyze(breadthData);
    console.log(`   📊 Extreme breadth - Market-wide: ${breadthAnalysis.marketWide.length}`);

    // Summary
    const totalAnomalies = extremeAnalysis.marketWide.length + volatileAnalysis.marketWide.length + breadthAnalysis.marketWide.length;
    
    if (totalAnomalies > 0) {
      console.log('\n🎉 EXTREME Market Analysis test PASSED!');
      console.log(`   ✅ Detected ${totalAnomalies} total market-wide anomalies`);
      return true;
    } else {
      console.log('\n❌ EXTREME Market Analysis test FAILED!');
      console.log('   🔍 Even extreme data did not trigger anomalies');
      console.log('   💡 Check MarketWideDetector implementation');
      return false;
    }

  } catch (error) {
    console.error('\n❌ EXTREME Market Analysis test FAILED:', error);
    return false;
  }
}

// Run the test
testMarketAnalysisExtreme().then(success => {
  process.exit(success ? 0 : 1);
});
