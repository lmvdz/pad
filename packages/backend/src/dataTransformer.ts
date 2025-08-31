/**
 * Data transformation utilities for converting Binance WebSocket data to InfluxDB v3 format
 */
import { BinanceMarkPriceData, ProcessedMarkPriceData, AppError, ErrorType } from '@/types';

/**
 * Validates the incoming Binance mark price data structure
 * @param data - Raw data from WebSocket
 * @returns true if valid, throws AppError if invalid
 */
export function validateBinanceData(data: any): data is BinanceMarkPriceData {
  if (!data || typeof data !== 'object') {
    throw new AppError(ErrorType.DATA_VALIDATION_ERROR, 'Data is not an object');
  }

  const requiredFields = ['e', 'E', 's', 'p', 'i', 'P', 'r', 'T'];
  const missingFields = requiredFields.filter(field => !(field in data));
  
  if (missingFields.length > 0) {
    throw new AppError(
      ErrorType.DATA_VALIDATION_ERROR, 
      `Missing required fields: ${missingFields.join(', ')}`
    );
  }

  // Validate data types
  if (typeof data.e !== 'string' || data.e !== 'markPriceUpdate') {
    throw new AppError(ErrorType.DATA_VALIDATION_ERROR, 'Invalid event type');
  }

  if (typeof data.E !== 'number' || data.E <= 0) {
    throw new AppError(ErrorType.DATA_VALIDATION_ERROR, 'Invalid event time');
  }

  if (typeof data.s !== 'string' || data.s.length === 0) {
    throw new AppError(ErrorType.DATA_VALIDATION_ERROR, 'Invalid symbol');
  }

  // Next funding time can be a number (ms or s) or numeric string; normalize later
  // Allow 0 for delivery futures (non-perp). If T is missing/undefined, treat as 0.
  const tNum = data.T === undefined ? 0 : (typeof data.T === 'number' ? data.T : parseInt(String(data.T), 10));
  if (!Number.isFinite(tNum) || tNum < 0) {
    throw new AppError(ErrorType.DATA_VALIDATION_ERROR, 'Invalid next funding time');
  }

  // Validate price strings can be converted to numbers
  const priceFields = ['p', 'i', 'P', 'r'];
  for (const field of priceFields) {
    if (typeof data[field] !== 'string' || isNaN(parseFloat(data[field]))) {
      throw new AppError(
        ErrorType.DATA_VALIDATION_ERROR, 
        `Invalid ${field} value: ${data[field]}`
      );
    }
  }

  return true;
}

/**
 * Transforms raw Binance data into processed format suitable for InfluxDB
 * @param rawData - Validated Binance mark price data
 * @returns Processed data ready for InfluxDB Point creation
 */
export function transformBinanceData(rawData: BinanceMarkPriceData): ProcessedMarkPriceData {
  try {
    return {
      // Tags (metadata)
      symbol: rawData.s,
      event_type: rawData.e,
      
      // Fields (measured values) - convert strings to numbers
      mark_price: parseFloat(rawData.p),
      index_price: parseFloat(rawData.i),
      estimated_settle_price: parseFloat(rawData.P),
      funding_rate: parseFloat(rawData.r),
      // Normalize next funding time: ensure integer unix timestamp and mark as Influx integer field
      // Binance T is in ms; convert to seconds integer for storage if needed
      next_funding_time: Math.round((typeof rawData.T === 'number' ? rawData.T : parseInt(String(rawData.T), 10)) / (rawData.T > 1e12 ? 1000 : 1)),

      // Timestamp - convert milliseconds to Date object
      timestamp: new Date(rawData.E)
    };
  } catch (error) {
    throw new AppError(
      ErrorType.DATA_TRANSFORMATION_ERROR,
      'Failed to transform Binance data',
      error as Error
    );
  }
}

/**
 * Creates an InfluxDB v3 Point from processed mark price data
 * @param data - Processed mark price data
 * @param tableName - InfluxDB table name (default: 'crypto_mark_prices')
 * @returns InfluxDB Point ready for writing
 */
export function createInfluxDBPoint(
  data: ProcessedMarkPriceData, 
  tableName: string = 'crypto_mark_prices'
): string {
  try {
    // Ensure next_funding_time is an integer suffix 'i' for Influx integer field when present.
    const hasNft = typeof (data as any).next_funding_time === 'number' && Number.isFinite((data as any).next_funding_time) && (data as any).next_funding_time >= 0;
    const nft = hasNft ? Math.trunc((data as any).next_funding_time) : undefined;
    const fields = [
      `mark_price=${data.mark_price}`,
      `index_price=${data.index_price}`,
      `estimated_settle_price=${data.estimated_settle_price}`,
      `funding_rate=${data.funding_rate}`,
    ];
    if (nft !== undefined) fields.push(`next_funding_time=${nft}i`);
    return `${tableName},symbol=${data.symbol},event_type=${data.event_type} ${fields.join(',')} ${data.timestamp.getTime()}000000`;
  } catch (error) {
    throw new AppError(
      ErrorType.DATA_TRANSFORMATION_ERROR,
      'Failed to create InfluxDB Point',
      error as Error
    );
  }
}

/**
 * Complete transformation pipeline: validate, transform, and create InfluxDB Point
 * @param rawData - Raw WebSocket data
 * @param tableName - InfluxDB table name (optional)
 * @returns InfluxDB Point ready for writing
 */
export function processMarkPriceData(rawData: any, tableName?: string): string {
  // Step 1: Validate
  validateBinanceData(rawData);
  
  // Step 2: Transform
  const processedData = transformBinanceData(rawData as BinanceMarkPriceData);
  
  // Step 3: Create InfluxDB Point
  return createInfluxDBPoint(processedData, tableName);
}
