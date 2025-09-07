import { connect, StringCodec } from 'nats';
import { v4 as uuidv4 } from 'uuid';

const sc = StringCodec();

// Sample symbols for testing
const SAMPLE_SYMBOLS = [
  'BTCUSDT', 'ETHUSDT', 'ADAUSDT', 'DOTUSDT', 'LINKUSDT', 'LTCUSDT', 'BCHUSDT', 'XLMUSDT',
  'VETUSDT', 'EOSUSDT', 'TRXUSDT', 'XTZUSDT', 'ATOMUSDT', 'NEOUSDT', 'IOTAUSDT', 'DASHUSDT',
  'XMRUSDT', 'ZECUSDT', 'ETCUSDT', 'ONTUSDT', 'ZILUSDT', 'BATUSDT', 'ENJUSDT', 'CHZUSDT',
  'SANDUSDT', 'MANAUSDT', 'GALAUSDT', 'AXSUSDT', 'SLPUSDT', 'ALICEUSDT'
];

const DEFI_SYMBOLS = ['UNIUSDT', 'AAVEUSDT', 'COMPUSDT', 'MKRUSDT', 'YFIUSDT', 'SUSHIUSDT', 'CRVUSDT', '1INCHUSDT'];
const AI_SYMBOLS = ['FETUSDT', 'AGIXUSDT', 'OCEANUSDT', 'RNDRУСDT', 'THETAUSDT'];
const GAMING_SYMBOLS = ['AXSUSDT', 'SLPUSDT', 'SANDUSDT', 'MANAUSDT', 'ENJUSDT', 'CHZUSDT', 'GALAUSDT'];

type MarketAnomalyType = 'SYNCHRONIZED_MOVEMENT' | 'MARKET_STRESS' | 'SECTOR_ANOMALY';
type MarketAnomalySeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

interface MarketAnomaly {
  id: string;
  type: MarketAnomalyType;
  severity: MarketAnomalySeverity;
  timestamp: number;
  title: string;
  description: string;
  affectedSymbols: string[];
  metrics: {
    percentage?: number;
    direction?: 'up' | 'down';
    volatility?: number;
    volume?: number;
    sector?: string;
    correlation?: number;
  };
}

function generateSynchronizedMovement(): MarketAnomaly {
  const severities: MarketAnomalySeverity[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
  const severity = severities[Math.floor(Math.random() * severities.length)];
  const direction = Math.random() > 0.5 ? 'up' : 'down';
  
  // More symbols for higher severity
  const symbolCount = severity === 'CRITICAL' ? 25 : severity === 'HIGH' ? 20 : severity === 'MEDIUM' ? 15 : 10;
  const affectedSymbols = SAMPLE_SYMBOLS.slice(0, symbolCount);
  
  const percentage = severity === 'CRITICAL' ? 85 + Math.random() * 10 : 
                    severity === 'HIGH' ? 75 + Math.random() * 10 :
                    severity === 'MEDIUM' ? 65 + Math.random() * 10 : 
                    50 + Math.random() * 15;

  return {
    id: uuidv4(),
    type: 'SYNCHRONIZED_MOVEMENT',
    severity,
    timestamp: Date.now(),
    title: `${Math.round(percentage)}% of symbols moving ${direction}`,
    description: `${affectedSymbols.length} symbols showing synchronized ${direction}ward movement with ${percentage.toFixed(1)}% correlation`,
    affectedSymbols,
    metrics: {
      percentage: Math.round(percentage),
      direction,
      correlation: percentage / 100
    }
  };
}

function generateMarketStress(): MarketAnomaly {
  const severities: MarketAnomalySeverity[] = ['MEDIUM', 'HIGH', 'CRITICAL'];
  const severity = severities[Math.floor(Math.random() * severities.length)];
  
  const volatility = severity === 'CRITICAL' ? 80 + Math.random() * 20 :
                    severity === 'HIGH' ? 60 + Math.random() * 20 :
                    40 + Math.random() * 20;
                    
  const volume = severity === 'CRITICAL' ? 300 + Math.random() * 200 :
                severity === 'HIGH' ? 200 + Math.random() * 100 :
                150 + Math.random() * 50;

  const affectedSymbols = SAMPLE_SYMBOLS.slice(0, Math.floor(SAMPLE_SYMBOLS.length * 0.8));

  return {
    id: uuidv4(),
    type: 'MARKET_STRESS',
    severity,
    timestamp: Date.now(),
    title: `Market stress detected - ${volatility.toFixed(0)}% volatility spike`,
    description: `Elevated volatility (${volatility.toFixed(1)}%) and volume surge (${volume.toFixed(0)}% above average) across ${affectedSymbols.length} symbols`,
    affectedSymbols,
    metrics: {
      volatility: Math.round(volatility),
      volume: Math.round(volume)
    }
  };
}

function generateSectorAnomaly(): MarketAnomaly {
  const sectors = [
    { name: 'DeFi', symbols: DEFI_SYMBOLS },
    { name: 'AI/ML', symbols: AI_SYMBOLS },
    { name: 'Gaming', symbols: GAMING_SYMBOLS }
  ];
  
  const sector = sectors[Math.floor(Math.random() * sectors.length)];
  const severities: MarketAnomalySeverity[] = ['LOW', 'MEDIUM', 'HIGH'];
  const severity = severities[Math.floor(Math.random() * severities.length)];
  const direction = Math.random() > 0.5 ? 'up' : 'down';
  
  const percentage = severity === 'HIGH' ? 15 + Math.random() * 10 :
                    severity === 'MEDIUM' ? 8 + Math.random() * 7 :
                    3 + Math.random() * 5;

  return {
    id: uuidv4(),
    type: 'SECTOR_ANOMALY',
    severity,
    timestamp: Date.now(),
    title: `${sector.name} sector moving ${direction} ${percentage.toFixed(1)}%`,
    description: `${sector.name} sector showing coordinated ${direction}ward movement with ${percentage.toFixed(1)}% average change`,
    affectedSymbols: sector.symbols,
    metrics: {
      sector: sector.name,
      direction,
      percentage: Math.round(percentage * 10) / 10
    }
  };
}

async function generateAndPublishTestData(count: number = 5, intervalMs: number = 2000) {
  console.log('🧪 Generating test market anomaly data...\n');
  
  try {
    // Connect to NATS
    const nc = await connect({
      servers: process.env.NATS_URL || 'nats://localhost:4222'
    });
    
    console.log('✅ Connected to NATS');
    console.log(`📊 Generating ${count} market anomalies every ${intervalMs}ms\n`);

    const generators = [generateSynchronizedMovement, generateMarketStress, generateSectorAnomaly];
    
    for (let i = 0; i < count; i++) {
      // Generate random anomaly type
      const generator = generators[Math.floor(Math.random() * generators.length)];
      const anomaly = generator();
      
      // Publish to market subject
      const subject = 'alerts.market.v1';
      const payload = JSON.stringify(anomaly);
      
      nc.publish(subject, sc.encode(payload));
      
      console.log(`📨 Published ${anomaly.type} (${anomaly.severity}): ${anomaly.title}`);
      console.log(`   └─ Affected symbols: ${anomaly.affectedSymbols.slice(0, 5).join(', ')}${anomaly.affectedSymbols.length > 5 ? '...' : ''}`);
      
      if (i < count - 1) {
        await new Promise(resolve => setTimeout(resolve, intervalMs));
      }
    }
    
    console.log('\n🎉 Test data generation complete!');
    await nc.close();
    
  } catch (error) {
    console.error('❌ Failed to generate test data:', error);
    process.exit(1);
  }
}

// CLI usage
const args = process.argv.slice(2);
const count = args[0] ? parseInt(args[0]) : 5;
const interval = args[1] ? parseInt(args[1]) : 2000;

console.log('🚀 Market Anomaly Test Data Generator');
console.log('=====================================');
console.log(`Usage: npx tsx generateTestMarketData.ts [count] [intervalMs]`);
console.log(`Current: ${count} anomalies, ${interval}ms intervals\n`);

generateAndPublishTestData(count, interval).then(() => {
  process.exit(0);
});
