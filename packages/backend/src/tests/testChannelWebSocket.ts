import WebSocket from 'ws';

async function testChannelWebSocket() {
  console.log('🧪 Testing channel-based WebSocket connection...\n');

  try {
    // Test 1: Connect to base /ws endpoint
    console.log('1️⃣ Testing base WebSocket path /ws...');
    
    const ws = new WebSocket('ws://localhost:3001/ws');
    
    await new Promise((resolve, reject) => {
      ws.on('open', () => {
        console.log('   ✅ Connected to /ws endpoint');
        resolve(true);
      });
      
      ws.on('error', (error) => {
        console.log('   ❌ Connection failed:', error.message);
        reject(error);
      });
      
      setTimeout(() => reject(new Error('Connection timeout')), 5000);
    });

    let alertsReceived = 0;
    let marketReceived = 0;

    ws.on('message', (data) => {
      try {
        const message = JSON.parse(data.toString());
        if (message.type === 'welcome') {
          console.log('   📨 Welcome message received');
          return;
        }
        
        // Check if it's an alert or market message
        if (message.symbol) {
          alertsReceived++;
          console.log(`   📨 Alert received: ${message.symbol} (${alertsReceived} total)`);
        } else if (message.type && ['SYNCHRONIZED_MOVEMENT', 'MARKET_STRESS', 'SECTOR_ANOMALY'].includes(message.type)) {
          marketReceived++;
          console.log(`   📨 Market anomaly received: ${message.type} (${marketReceived} total)`);
        } else {
          console.log('   📨 Other message:', message);
        }
      } catch (e) {
        console.log('   📨 Raw message:', data.toString());
      }
    });

    // Test 2: Subscribe to alerts channel
    console.log('\n2️⃣ Subscribing to alerts channel...');
    ws.send(JSON.stringify({
      type: 'subscribe',
      filters: {
        channels: ['alerts']
      }
    }));

    await new Promise(resolve => setTimeout(resolve, 3000));

    // Test 3: Subscribe to market channel
    console.log('\n3️⃣ Subscribing to market channel...');
    ws.send(JSON.stringify({
      type: 'subscribe',
      filters: {
        channels: ['market']
      }
    }));

    await new Promise(resolve => setTimeout(resolve, 3000));

    // Test 4: Subscribe to both channels
    console.log('\n4️⃣ Subscribing to both channels...');
    ws.send(JSON.stringify({
      type: 'subscribe',
      filters: {
        channels: ['alerts', 'market']
      }
    }));

    await new Promise(resolve => setTimeout(resolve, 5000));

    ws.close();

    console.log('\n📊 Results:');
    console.log(`   📨 Alerts received: ${alertsReceived}`);
    console.log(`   📨 Market anomalies received: ${marketReceived}`);
    console.log('\n🎉 Channel-based WebSocket test completed!');
    
    return true;

  } catch (error) {
    console.error('\n❌ Channel WebSocket test FAILED:', error);
    return false;
  }
}

// Run the test
testChannelWebSocket().then(success => {
  process.exit(success ? 0 : 1);
});
