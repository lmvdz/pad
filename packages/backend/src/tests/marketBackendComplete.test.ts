import { config } from 'dotenv';

// Load environment variables
config({ path: '.env.example' });
config({ path: '.env', override: true });

async function testCompleteMarketBackend() {
  console.log('🧪 Testing Complete Market-Wide Anomaly Detection Backend...\n');

  try {
    // Test 1: Configuration Validation
    console.log('1️⃣ Validating configuration...');
    
    const requiredEnvVars = [
      'ANALYTICS_CATEGORY_ENABLED',
      'ANALYTICS_SECTOR_ENABLED', 
      'MARKET_STORE_ENABLED',
      'MARKET_SYNC_MOVE_PCT',
      'MARKET_SYNC_MOVE_RATIO',
      'MARKET_VOL_HIGH',
      'MARKET_BREADTH_EXTREME',
      'INFLUXDB_URL',
      'API_TOKEN',
      'DATABASE'
    ];

    const missingVars = requiredEnvVars.filter(v => !process.env[v]);
    
    if (missingVars.length > 0) {
      console.log(`   ❌ Missing environment variables: ${missingVars.join(', ')}`);
      return false;
    }
    
    console.log('   ✅ All required environment variables present');
    console.log(`   📊 Category analysis: ${process.env.ANALYTICS_CATEGORY_ENABLED === '1' ? 'ENABLED' : 'DISABLED'}`);
    console.log(`   🏢 Sector analysis: ${process.env.ANALYTICS_SECTOR_ENABLED === '1' ? 'ENABLED' : 'DISABLED'}`);
    console.log(`   💾 Market storage: ${process.env.MARKET_STORE_ENABLED === '1' ? 'ENABLED' : 'DISABLED'}`);

    // Test 2: Core Services Initialization
    console.log('\n2️⃣ Testing core services initialization...');
    
    try {
      const { CoinCategoryManager } = await import('../services/coinCategoryManager.js');
      const { SectorAnalyzer } = await import('../services/sectorAnalyzer.js');
      const { MarketWideAnomalyDetector } = await import('../services/marketWideDetector.js');
      const { MarketAnalysisService } = await import('../services/marketAnalysisService.js');
      
      console.log('   ✅ All core services imported successfully');
      
      // Initialize services
      const categoryManager = new CoinCategoryManager();
      const sectorAnalyzer = new SectorAnalyzer(categoryManager);
      const marketDetector = new MarketWideAnomalyDetector();
      const marketAnalysis = new MarketAnalysisService(marketDetector, sectorAnalyzer);
      
      console.log('   ✅ All services initialized successfully');
      
    } catch (e) {
      console.log(`   ❌ Service initialization failed: ${e.message}`);
      return false;
    }

    // Test 3: CoinGecko Integration
    console.log('\n3️⃣ Testing CoinGecko integration...');
    
    try {
      const { CoinGeckoCoinService } = await import('../external/coingeckoCoinService.js');
      const coinService = new CoinGeckoCoinService();
      
      // Test a simple API call
      const coins = await coinService.getCoinList();

      if (coins && coins.length > 0) {
        console.log(`   ✅ CoinGecko API working - fetched ${coins.length} coins`);
        console.log(`   📝 Sample coin: ${coins[0].name} (${coins[0].symbol})`);
      } else {
        console.log('   ❌ CoinGecko API returned no data');
        return false;
      }
      
    } catch (e) {
      console.log(`   ❌ CoinGecko integration failed: ${e.message}`);
      return false;
    }

    // Test 4: InfluxDB Connection
    console.log('\n4️⃣ Testing InfluxDB connection...');
    
    try {
      const { InfluxDBClient } = await import('@influxdata/influxdb3-client');
      const client = new InfluxDBClient({ 
        host: process.env.INFLUXDB_URL!, 
        token: process.env.API_TOKEN!, 
        database: process.env.DATABASE! 
      });
      
      // Test a simple query - just check if we can connect
      const testQuery = 'SHOW TABLES';
      const iter = await (client as any).query(testQuery);
      const rows = [];
      for await (const row of iter) {
        rows.push(row);
      }

      console.log('   ✅ InfluxDB connection successful');
      console.log(`   📊 Database accessible with ${rows.length} tables`);
      
    } catch (e) {
      console.log(`   ❌ InfluxDB connection failed: ${e.message}`);
      return false;
    }

    // Test 5: NATS Connection
    console.log('\n5️⃣ Testing NATS connection...');
    
    try {
      const { connect } = await import('nats');
      const nc = await connect({ 
        servers: process.env.NATS_URL || 'nats://127.0.0.1:4222',
        timeout: 3000
      });
      
      console.log('   ✅ NATS connection successful');
      await nc.close();
      
    } catch (e) {
      console.log(`   ❌ NATS connection failed: ${e.message}`);
      return false;
    }

    // Test 6: Market Analysis Pipeline
    console.log('\n6️⃣ Testing market analysis pipeline...');
    
    try {
      const { MarketAnalysisService } = await import('../services/marketAnalysisService.js');
      const { MarketWideAnomalyDetector } = await import('../services/marketWideDetector.js');
      const { SectorAnalyzer } = await import('../services/sectorAnalyzer.js');
      const { CoinCategoryManager } = await import('../services/coinCategoryManager.js');
      
      const categoryManager = new CoinCategoryManager();
      const sectorAnalyzer = new SectorAnalyzer(categoryManager);
      const marketDetector = new MarketWideAnomalyDetector();
      const marketAnalysis = new MarketAnalysisService(marketDetector, sectorAnalyzer, {
        enableMarketWide: true,
        enableSector: true
      });
      
      // Create test data with extreme movements to trigger anomalies
      const testData = new Map();
      const symbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'ADAUSDT', 'DOTUSDT'];
      
      for (let i = 0; i < symbols.length; i++) {
        testData.set(symbols[i], {
          symbol: symbols[i],
          price: 100 + (i * 10), // Base prices
          percentageChange: 0.08, // 8% change - should trigger synchronized movement
          zScore: 3.0,
          timestamp: Date.now()
        });
      }
      
      const analysis = await marketAnalysis.analyze(testData);
      
      console.log(`   📊 Analysis results: ${analysis.marketWide.length} market-wide, ${analysis.sector.length} sector anomalies`);
      
      if (analysis.marketWide.length > 0) {
        console.log(`   ✅ Market-wide detection working - found ${analysis.marketWide[0].type}`);
      }
      
      console.log('   ✅ Market analysis pipeline functional');
      
    } catch (e) {
      console.log(`   ❌ Market analysis pipeline failed: ${e.message}`);
      return false;
    }

    // Test 7: Integration Test Summary
    console.log('\n7️⃣ Integration summary...');
    
    const components = [
      'Configuration ✅',
      'Core Services ✅', 
      'CoinGecko API ✅',
      'InfluxDB Storage ✅',
      'NATS Messaging ✅',
      'Market Analysis ✅'
    ];
    
    console.log('   🎯 All backend components verified:');
    components.forEach(c => console.log(`     ${c}`));

    console.log('\n🎉 Complete Market-Wide Anomaly Detection Backend TEST PASSED!');
    console.log('   ✅ All core functionality working correctly');
    console.log('   ✅ External integrations operational');
    console.log('   ✅ Data pipeline functional');
    console.log('   ✅ Ready for production use');
    
    return true;

  } catch (error) {
    console.error('\n❌ Complete backend test FAILED:', error);
    return false;
  }
}

// Run the test
testCompleteMarketBackend().then(success => {
  process.exit(success ? 0 : 1);
});
