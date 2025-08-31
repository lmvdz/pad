import { config } from 'dotenv';
import { InfluxDBClient } from '@influxdata/influxdb3-client';
import { startIngestion } from '@/ingestion';

config();

const url = process.env.INFLUXDB_URL!;
const token = process.env.API_TOKEN!;
const database = process.env.DATABASE!;

if (!url || !token || !database) {
  console.error('Missing INFLUXDB_URL, API_TOKEN, or DATABASE in env');
  process.exit(1);
}

const client = new InfluxDBClient({ host: url, token, database });

console.log('🚀 Starting ingestion-only process');
startIngestion(client);

