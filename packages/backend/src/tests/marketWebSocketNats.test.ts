import WebSocket from 'ws';
import { connect, StringCodec } from 'nats';
import { AnomalySeverity } from '../types.js';

async function testMarketWebSocketWithNats() {
  console.log('🧪 Testing Market WebSocket with NATS integration...\n');

  try {
    // Connect to NATS
    console.log('🔌 Connecting to NATS...');
    const nc = await connect({ servers: 'nats://127.0.0.1:4222' });
    const sc = StringCodec();
    console.log('   ✅ Connected to NATS');

    // Test 1: Connect to market WebSocket endpoint
    console.log('\n1️⃣ Connecting to market WebSocket endpoint...');
    
    const marketWs = new WebSocket('ws://localhost:3001/ws/market');
    
    await new Promise((resolve, reject) => {
      marketWs.on('open', () => {
        console.log('   ✅ Connected to /ws/market endpoint');
        resolve(true);
      });
      
      marketWs.on('error', (error) => {
        console.log('   ❌ Connection failed:', error.message);
        reject(error);
      });
      
      setTimeout(() => reject(new Error('Connection timeout')), 5000);
    });

    // Test 2: Test market-wide anomaly via NATS
    console.log('\n2️⃣ Testing market-wide anomaly via NATS...');
    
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

    // Publish test market-wide anomalies to NATS
    console.log('   📤 Publishing test SYNCHRONIZED_MOVEMENT to NATS...');
    const syncMovement = {
      type: 'SYNCHRONIZED_MOVEMENT',
      direction: 'UP',
      affectedSymbols: 10,
      synchronizationRatio: 0.85,
      severity: AnomalySeverity.HIGH
    };
    nc.publish('alerts.market.v1', sc.encode(JSON.stringify(syncMovement)));
    nc.publish('alerts.market.v1.SYNCHRONIZED_MOVEMENT', sc.encode(JSON.stringify(syncMovement)));

    console.log('   📤 Publishing test MARKET_STRESS to NATS...');
    const marketStress = {
      type: 'MARKET_STRESS',
      metric: 'VOLATILITY',
      value: 0.09,
      severity: AnomalySeverity.MEDIUM
    };
    nc.publish('alerts.market.v1', sc.encode(JSON.stringify(marketStress)));
    nc.publish('alerts.market.v1.MARKET_STRESS', sc.encode(JSON.stringify(marketStress)));

    // Wait for messages
    await new Promise(resolve => setTimeout(resolve, 2000));

    // Test 3: Test sector anomaly via NATS
    console.log('\n3️⃣ Testing sector anomaly via NATS...');
    
    console.log('   📤 Publishing test SECTOR_ANOMALY to NATS...');
    const sectorAnomaly = {
      type: 'SECTOR_ANOMALY',
      sector: 'Layer 1 (L1)',
      performance: 0.08,
      deviation: 0.06,
      affectedSymbols: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'],
      severity: AnomalySeverity.HIGH
    };
    nc.publish('alerts.market.v1', sc.encode(JSON.stringify(sectorAnomaly)));
    nc.publish('alerts.market.v1.SECTOR_ANOMALY', sc.encode(JSON.stringify(sectorAnomaly)));

    // Wait for messages
    await new Promise(resolve => setTimeout(resolve, 2000));

    // Test 4: Publish additional messages to verify general endpoint works
    console.log('\n4️⃣ Testing additional market messages...');

    console.log('   📤 Publishing another SYNCHRONIZED_MOVEMENT to NATS...');
    const syncMovement2 = {
      type: 'SYNCHRONIZED_MOVEMENT',
      direction: 'DOWN',
      affectedSymbols: 15,
      synchronizationRatio: 0.92,
      severity: AnomalySeverity.CRITICAL
    };
    nc.publish('alerts.market.v1', sc.encode(JSON.stringify(syncMovement2)));

    console.log('   📤 Publishing another MARKET_STRESS to NATS...');
    const marketStress2 = {
      type: 'MARKET_STRESS',
      metric: 'BREADTH',
      value: 0.95,
      severity: AnomalySeverity.HIGH
    };
    nc.publish('alerts.market.v1', sc.encode(JSON.stringify(marketStress2)));

    // Wait for messages
    await new Promise(resolve => setTimeout(resolve, 2000));

    // Cleanup
    marketWs.close();
    await nc.close();

    // Validation
    console.log('\n📊 Results Summary:');
    console.log(`   📨 General market endpoint received: ${receivedMessages.length} messages`);

    const hasMarketWideMessages = receivedMessages.some(m =>
      m.type === 'SYNCHRONIZED_MOVEMENT' || m.type === 'MARKET_STRESS'
    );

    const hasSectorMessages = receivedMessages.some(m =>
      m.type === 'SECTOR_ANOMALY'
    );

    if (hasMarketWideMessages && hasSectorMessages && receivedMessages.length >= 4) {
      console.log('\n🎉 Market WebSocket NATS test PASSED!');
      console.log('   ✅ Market endpoint receives all anomaly types');
      console.log('   ✅ Sector anomalies are broadcast');
      console.log('   ✅ Multiple messages received correctly');
      console.log('   ✅ Real-time market anomaly broadcasting functional');
      return true;
    } else {
      console.log('\n❌ Market WebSocket NATS test FAILED!');
      console.log(`   Market-wide messages: ${hasMarketWideMessages}`);
      console.log(`   Sector messages: ${hasSectorMessages}`);
      console.log(`   Total messages: ${receivedMessages.length}`);
      console.log('   Received messages:', receivedMessages.map(m => m.type));
      return false;
    }

  } catch (error) {
    console.error('\n❌ Market WebSocket NATS test FAILED:', error);
    return false;
  }
}

// Run the test
testMarketWebSocketWithNats().then(success => {
  process.exit(success ? 0 : 1);
});
