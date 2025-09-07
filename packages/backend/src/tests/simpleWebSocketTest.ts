import WebSocket from 'ws';

async function testSimpleWebSocket() {
  console.log('🧪 Testing simple WebSocket connections...\n');

  try {
    // Test 1: Base WebSocket path
    console.log('1️⃣ Testing base WebSocket path /ws...');
    
    const baseWs = new WebSocket('ws://localhost:3001/ws');
    
    await new Promise((resolve, reject) => {
      baseWs.on('open', () => {
        console.log('   ✅ Connected to /ws endpoint');
        resolve(true);
      });
      
      baseWs.on('error', (error) => {
        console.log('   ❌ Connection failed:', error.message);
        reject(error);
      });
      
      setTimeout(() => reject(new Error('Connection timeout')), 5000);
    });

    baseWs.on('message', (data) => {
      console.log('   📨 Base WS received:', data.toString());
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

    // Test 3: Alerts WebSocket path (if it exists)
    console.log('\n3️⃣ Testing alerts WebSocket path /ws/alerts...');
    
    try {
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
        
        setTimeout(() => reject(new Error('Connection timeout')), 3000);
      });

      alertsWs.close();
    } catch (e) {
      console.log('   ℹ️  /ws/alerts endpoint not available (expected)');
    }

    // Wait a moment then cleanup
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    baseWs.close();
    marketWs.close();

    console.log('\n🎉 Simple WebSocket test completed!');
    return true;

  } catch (error) {
    console.error('\n❌ Simple WebSocket test FAILED:', error);
    return false;
  }
}

// Run the test
testSimpleWebSocket().then(success => {
  process.exit(success ? 0 : 1);
});
