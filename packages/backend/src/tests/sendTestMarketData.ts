import { connect, StringCodec } from 'nats';
import { v4 as uuidv4 } from 'uuid';

const sc = StringCodec();

// Quick test data samples
const TEST_ANOMALIES = [
  {
    id: uuidv4(),
    type: 'SYNCHRONIZED_MOVEMENT',
    severity: 'CRITICAL',
    timestamp: Date.now(),
    title: '87% of symbols moving down',
    description: '26 symbols showing synchronized downward movement with 87.3% correlation',
    affectedSymbols: ['BTCUSDT', 'ETHUSDT', 'ADAUSDT', 'DOTUSDT', 'LINKUSDT', 'LTCUSDT', 'BCHUSDT', 'XLMUSDT', 'VETUSDT', 'EOSUSDT'],
    metrics: {
      percentage: 87,
      direction: 'down',
      correlation: 0.873
    }
  },
  {
    id: uuidv4(),
    type: 'MARKET_STRESS',
    severity: 'HIGH',
    timestamp: Date.now() + 1000,
    title: 'Market stress detected - 78% volatility spike',
    description: 'Elevated volatility (78.2%) and volume surge (245% above average) across 24 symbols',
    affectedSymbols: ['BTCUSDT', 'ETHUSDT', 'ADAUSDT', 'DOTUSDT', 'LINKUSDT', 'LTCUSDT', 'BCHUSDT', 'XLMUSDT'],
    metrics: {
      volatility: 78,
      volume: 245
    }
  },
  {
    id: uuidv4(),
    type: 'SECTOR_ANOMALY',
    severity: 'MEDIUM',
    timestamp: Date.now() + 2000,
    title: 'DeFi sector moving up 12.4%',
    description: 'DeFi sector showing coordinated upward movement with 12.4% average change',
    affectedSymbols: ['UNIUSDT', 'AAVEUSDT', 'COMPUSDT', 'MKRUSDT', 'YFIUSDT', 'SUSHIUSDT', 'CRVUSDT', '1INCHUSDT'],
    metrics: {
      sector: 'DeFi',
      direction: 'up',
      percentage: 12.4
    }
  },
  {
    id: uuidv4(),
    type: 'SYNCHRONIZED_MOVEMENT',
    severity: 'MEDIUM',
    timestamp: Date.now() + 3000,
    title: '68% of symbols moving up',
    description: '18 symbols showing synchronized upward movement with 68.1% correlation',
    affectedSymbols: ['BTCUSDT', 'ETHUSDT', 'ADAUSDT', 'DOTUSDT', 'LINKUSDT', 'LTCUSDT', 'BCHUSDT', 'XLMUSDT', 'VETUSDT', 'EOSUSDT', 'TRXUSDT', 'XTZUSDT'],
    metrics: {
      percentage: 68,
      direction: 'up',
      correlation: 0.681
    }
  },
  {
    id: uuidv4(),
    type: 'SECTOR_ANOMALY',
    severity: 'LOW',
    timestamp: Date.now() + 4000,
    title: 'Gaming sector moving down 5.2%',
    description: 'Gaming sector showing coordinated downward movement with 5.2% average change',
    affectedSymbols: ['AXSUSDT', 'SLPUSDT', 'SANDUSDT', 'MANAUSDT', 'ENJUSDT', 'CHZUSDT', 'GALAUSDT'],
    metrics: {
      sector: 'Gaming',
      direction: 'down',
      percentage: 5.2
    }
  }
];

async function sendTestData() {
  console.log('🧪 Sending test market anomaly data...\n');
  
  try {
    // Connect to NATS
    const nc = await connect({
      servers: process.env.NATS_URL || 'nats://localhost:4222'
    });
    
    console.log('✅ Connected to NATS');
    console.log('📊 Sending test anomalies...\n');

    const subject = 'alerts.market.v1';
    
    for (const anomaly of TEST_ANOMALIES) {
      const payload = JSON.stringify(anomaly);
      nc.publish(subject, sc.encode(payload));
      
      console.log(`📨 Sent ${anomaly.type} (${anomaly.severity}): ${anomaly.title}`);
      
      // Small delay between messages
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    
    console.log('\n🎉 All test data sent successfully!');
    console.log('👀 Check your frontend to see the market anomalies');
    
    await nc.close();
    
  } catch (error) {
    console.error('❌ Failed to send test data:', error);
    process.exit(1);
  }
}

console.log('🚀 Quick Market Anomaly Test Data Sender');
console.log('========================================');

sendTestData().then(() => {
  process.exit(0);
});
