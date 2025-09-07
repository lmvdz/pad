import WebSocket from 'ws';

async function testMarketWebSocket() {
  console.log('🧪 Testing market WebSocket connection...\n');

  try {
    console.log('1️⃣ Testing market WebSocket path /ws/market...');
    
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

    // Wait a moment then cleanup
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    marketWs.close();

    console.log('\n🎉 Market WebSocket test PASSED!');
    return true;

  } catch (error) {
    console.error('\n❌ Market WebSocket test FAILED:', error);
    return false;
  }
}

// Run the test
testMarketWebSocket().then(success => {
  process.exit(success ? 0 : 1);
});
