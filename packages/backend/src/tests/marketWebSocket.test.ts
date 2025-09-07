import WebSocket from 'ws';
import { marketBus } from '../realtime/marketBus.js';
import { AnomalySeverity } from '../types.js';

async function testMarketWebSocket() {
  console.log('🧪 Testing Market WebSocket broadcasting...\n');

  try {
    // Test 1: Connect to market WebSocket endpoint
    console.log('1️⃣ Connecting to market WebSocket endpoint...');
    
    const marketWs = new WebSocket('ws://localhost:3001/ws/market');
    
    await new Promise((resolve, reject) => {
      marketWs.on('open', () => {
        console.log('   ✅ Connected to /market endpoint');
        resolve(true);
      });
      
      marketWs.on('error', (error) => {
        console.log('   ❌ Connection failed:', error.message);
        reject(error);
      });
      
      setTimeout(() => reject(new Error('Connection timeout')), 5000);
    });

    // Test 2: Test market-wide anomaly broadcasting
    console.log('\n2️⃣ Testing market-wide anomaly broadcasting...');
    
    const receivedMessages: any[] = [];
    
    marketWs.on('message', (data) => {
      try {
        const message = JSON.parse(data.toString());
        receivedMessages.push(message);
        console.log('   📨 Received:', message);
      } catch (e) {
        console.log('   ❌ Failed to parse message:', data.toString());
      }
    });

    // Emit test market-wide anomalies
    console.log('   📤 Emitting test SYNCHRONIZED_MOVEMENT anomaly...');
    marketBus.emitMarket({
      type: 'SYNCHRONIZED_MOVEMENT',
      direction: 'UP',
      affectedSymbols: 10,
      synchronizationRatio: 0.85,
      severity: AnomalySeverity.HIGH
    });

    console.log('   📤 Emitting test MARKET_STRESS anomaly...');
    marketBus.emitMarket({
      type: 'MARKET_STRESS',
      metric: 'VOLATILITY',
      value: 0.09,
      severity: AnomalySeverity.MEDIUM
    });

    // Wait for messages
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Test 3: Test sector anomaly broadcasting
    console.log('\n3️⃣ Testing sector anomaly broadcasting...');
    
    console.log('   📤 Emitting test SECTOR_ANOMALY...');
    marketBus.emitMarket({
      type: 'SECTOR_ANOMALY',
      sector: 'Layer 1 (L1)',
      performance: 0.08,
      deviation: 0.06,
      affectedSymbols: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'],
      severity: AnomalySeverity.HIGH
    });

    // Wait for messages
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Test 4: Connect to specific market type endpoint
    console.log('\n4️⃣ Testing specific market type endpoint...');
    
    const syncWs = new WebSocket('ws://localhost:3001/ws/market/SYNCHRONIZED_MOVEMENT');
    
    await new Promise((resolve, reject) => {
      syncWs.on('open', () => {
        console.log('   ✅ Connected to /market/SYNCHRONIZED_MOVEMENT endpoint');
        resolve(true);
      });
      
      syncWs.on('error', (error) => {
        console.log('   ❌ Connection failed:', error.message);
        reject(error);
      });
      
      setTimeout(() => reject(new Error('Connection timeout')), 5000);
    });

    const syncMessages: any[] = [];
    syncWs.on('message', (data) => {
      try {
        const message = JSON.parse(data.toString());
        syncMessages.push(message);
        console.log('   📨 Sync endpoint received:', message);
      } catch (e) {
        console.log('   ❌ Failed to parse sync message:', data.toString());
      }
    });

    // Emit another synchronized movement
    console.log('   📤 Emitting another SYNCHRONIZED_MOVEMENT...');
    marketBus.emitMarket({
      type: 'SYNCHRONIZED_MOVEMENT',
      direction: 'DOWN',
      affectedSymbols: 15,
      synchronizationRatio: 0.92,
      severity: AnomalySeverity.CRITICAL
    });

    // Wait for messages
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Test 5: Verify message filtering
    console.log('\n5️⃣ Testing message filtering...');
    
    console.log('   📤 Emitting MARKET_STRESS (should not reach sync endpoint)...');
    marketBus.emitMarket({
      type: 'MARKET_STRESS',
      metric: 'BREADTH',
      value: 0.95,
      severity: AnomalySeverity.HIGH
    });

    // Wait for messages
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Cleanup
    marketWs.close();
    syncWs.close();

    // Validation
    console.log('\n📊 Results Summary:');
    console.log(`   📨 General market endpoint received: ${receivedMessages.length} messages`);
    console.log(`   🎯 Sync-specific endpoint received: ${syncMessages.length} messages`);

    const hasMarketWideMessages = receivedMessages.some(m => 
      m.type === 'SYNCHRONIZED_MOVEMENT' || m.type === 'MARKET_STRESS'
    );
    
    const hasSectorMessages = receivedMessages.some(m => 
      m.type === 'SECTOR_ANOMALY'
    );

    const syncOnlyGotSyncMessages = syncMessages.every(m => 
      m.type === 'SYNCHRONIZED_MOVEMENT'
    );

    if (hasMarketWideMessages && hasSectorMessages && syncOnlyGotSyncMessages) {
      console.log('\n🎉 Market WebSocket test PASSED!');
      console.log('   ✅ Market endpoint receives all anomaly types');
      console.log('   ✅ Sector anomalies are broadcast');
      console.log('   ✅ Type-specific endpoints filter correctly');
      return true;
    } else {
      console.log('\n❌ Market WebSocket test FAILED!');
      console.log(`   Market-wide messages: ${hasMarketWideMessages}`);
      console.log(`   Sector messages: ${hasSectorMessages}`);
      console.log(`   Sync filtering: ${syncOnlyGotSyncMessages}`);
      return false;
    }

  } catch (error) {
    console.error('\n❌ Market WebSocket test FAILED:', error);
    return false;
  }
}

// Run the test
testMarketWebSocket().then(success => {
  process.exit(success ? 0 : 1);
});
