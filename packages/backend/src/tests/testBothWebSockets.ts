import WebSocket from 'ws';

async function testBothWebSockets() {
  console.log('🧪 Testing both WebSocket endpoints...\n');

  try {
    // Test 1: Alerts WebSocket path
    console.log('1️⃣ Testing alerts WebSocket path /ws/alerts...');
    
    const alertsWs = new WebSocket('ws://localhost:3001/ws/alerts');
    
    await new Promise((resolve, reject) => {
      alertsWs.on('open', () => {
        console.log('   ✅ Connected to /ws/alerts endpoint');
        resolve(true);
      });
      
      alertsWs.on('error', (error) => {
        console.log('   ❌ Connection failed:', error.message);
        reject(error);
      });
      
      setTimeout(() => reject(new Error('Connection timeout')), 5000);
    });

    alertsWs.on('message', (data) => {
      console.log('   📨 Alerts WS received:', data.toString());
    });

    // Test 2: Market WebSocket path
    console.log('\n2️⃣ Testing market WebSocket path /ws/market...');
    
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

    marketWs.on('message', (data) => {
      console.log('   📨 Market WS received:', data.toString());
    });

    // Test 3: Verify legacy /ws path is removed (should return 404)
    console.log('\n3️⃣ Testing legacy WebSocket path /ws (should be removed)...');

    try {
      const baseWs = new WebSocket('ws://localhost:3001/ws');

      await new Promise((resolve, reject) => {
        baseWs.on('open', () => {
          console.log('   ❌ Unexpected: /ws endpoint still exists (should be removed)');
          reject(new Error('Legacy /ws endpoint should not exist'));
        });

        baseWs.on('error', (error) => {
          if (error.message.includes('404') || error.message.includes('Unexpected server response')) {
            console.log('   ✅ Legacy /ws endpoint correctly removed (404)');
            resolve(true);
          } else {
            console.log('   ❌ Unexpected error:', error.message);
            reject(error);
          }
        });

        setTimeout(() => reject(new Error('Connection timeout')), 3000);
      });
    } catch (error: any) {
      if (error.message.includes('404') || error.message.includes('Unexpected server response')) {
        console.log('   ✅ Legacy /ws endpoint correctly removed (404)');
      } else {
        throw error;
      }
    }

    // Wait a moment then cleanup
    await new Promise(resolve => setTimeout(resolve, 1000));

    alertsWs.close();
    marketWs.close();

    console.log('\n🎉 WebSocket architecture updated successfully!');
    console.log('   ✅ /ws/alerts - Individual symbol alerts');
    console.log('   ✅ /ws/market - Market-wide anomalies');
    console.log('   ✅ /ws - Legacy path removed (clean architecture)');
    
    return true;

  } catch (error) {
    console.error('\n❌ WebSocket test FAILED:', error);
    return false;
  }
}

// Run the test
testBothWebSockets().then(success => {
  process.exit(success ? 0 : 1);
});
