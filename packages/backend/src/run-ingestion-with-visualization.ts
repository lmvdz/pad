import { config } from 'dotenv';
import { InfluxDBClient } from '@influxdata/influxdb3-client';
import { startIngestion } from '@/ingestion';
import { visualizationBus } from '@/realtime/visualizationBus';
import { ProcessedMarkPriceData } from '@/types';

config();

const url = process.env.INFLUXDB_URL!;
const token = process.env.API_TOKEN!;
const database = process.env.DATABASE!;

if (!url || !token || !database) {
  console.error('Missing INFLUXDB_URL, API_TOKEN, or DATABASE in env');
  process.exit(1);
}

const client = new InfluxDBClient({ host: url, token, database });

console.log('🚀 Starting ingestion with visualization broadcasting');

// Callback to emit tick data to visualization bus
const onProcessed = (data: ProcessedMarkPriceData) => {
  try {
    visualizationBus.emitTick(data);
  } catch (error) {
    console.error('Failed to emit tick data to visualization bus:', error);
  }
};

// Start ingestion with visualization callback
startIngestion(client, onProcessed);

console.log('✅ Ingestion with visualization broadcasting started');
