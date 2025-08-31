/**
 * Alert service for anomaly detection notifications and logging
 */

import {
  AnomalyAlert,
  AnomalyDetectionResult,
  AnomalySeverity,
  ProcessedMarkPriceData,
  AppError,
  ErrorType
} from '@/types';
import { randomUUID } from 'crypto';
import { alertBus } from '@/realtime/alertBus';

/**
 * Alert service for managing anomaly notifications
 */
export class AlertService {
  private alertHistory: AnomalyAlert[] = [];
  private maxHistorySize: number = 1000;
  // Optional persistence sink
  private influxClient?: import('@influxdata/influxdb3-client').InfluxDBClient;
  private anomaliesMeasurement: string = 'anomalies';
  private persistEnabled: boolean = false;

  // Per-symbol dedup map: symbol -> { lastTimestamp, lastSeverity }
  private lastAlertBySymbol: Map<string, { ts: number; sev: AnomalySeverity }> = new Map();
  private dedupWindowMs: number = 60_000; // default 60s; configurable via setter
  private verbose: boolean = true; // controls banner logging

  constructor(maxHistorySize: number = 1000) {
    this.maxHistorySize = maxHistorySize;
  }

  setPersistence(client: import('@influxdata/influxdb3-client').InfluxDBClient, measurement: string, enabled: boolean) {
    this.influxClient = client;
    this.anomaliesMeasurement = measurement;
    this.persistEnabled = enabled;
  }

  /**
   * Create and process an anomaly alert
   */
  async createAlert(
    detectionResults: AnomalyDetectionResult[],
    rawData: ProcessedMarkPriceData
  ): Promise<AnomalyAlert | null> {
    // Deduplication: suppress alerts for the same symbol within window unless severity increases
    const now = Date.now();
    const prev = this.lastAlertBySymbol.get(rawData.symbol);
    const incomingSeverity = this.determineOverallSeverity(detectionResults);
    if (prev) {
      const withinWindow = now - prev.ts < this.dedupWindowMs;
      const severityIncreased = incomingSeverity > prev.sev;
      if (withinWindow && !severityIncreased) {
        return null; // fully suppress to keep console quiet
      }
    }
    if (detectionResults.length === 0) {
      throw new AppError(
        ErrorType.ANOMALY_DETECTION_ERROR,
        'Cannot create alert with no detection results'
      );
    }

    // Determine overall severity (highest severity from all results)
    const severity = this.determineOverallSeverity(detectionResults);

    // Generate alert
    const alert: AnomalyAlert = {
      id: randomUUID(),
      symbol: rawData.symbol,
      severity,
      detectionResults,
      rawData,
      timestamp: new Date(),
      message: this.generateAlertMessage(detectionResults, rawData)
    };

    // Store in history
    this.addToHistory(alert);

    // Log the alert
    await this.logAlert(alert);

    // Persist alert to Influx if enabled
    await this.persistAlert(alert).catch((e) => {
      console.error('⚠️  [AlertService] Failed to persist alert:', (e as any)?.message || e);
    });

    // Broadcast via realtime bus
    try {
      alertBus.emitAlert(alert);
    } catch (e) {
      console.error('⚠️  [AlertService] Failed to emit alert to bus:', (e as any)?.message || e);
    }

    // Future: Send notifications (email, webhook, etc.)
    await this.sendNotifications(alert);

    // Update dedup state
    this.lastAlertBySymbol.set(alert.symbol, { ts: alert.timestamp.getTime(), sev: alert.severity });

    return alert;
  }

  /**
   * Log alert to console with structured format
   */
  private async logAlert(alert: AnomalyAlert): Promise<void> {
    if (!this.verbose) return; // summary-only mode
    const timestamp = alert.timestamp.toISOString();
    const severityEmoji = this.getSeverityEmoji(alert.severity);

    console.log('\n' + '='.repeat(80));
    console.log(`🚨 ${severityEmoji} PRICE ANOMALY DETECTED ${severityEmoji}`);
    console.log('='.repeat(80));
    console.log(`Alert ID: ${alert.id}`);
    console.log(`Symbol: ${alert.symbol}`);
    console.log(`Severity: ${alert.severity}`);
    console.log(`Timestamp: ${timestamp}`);
    console.log(`Current Price: ${alert.rawData.mark_price}`);
    console.log(`Message: ${alert.message}`);
    console.log('\nDetection Results:');

    alert.detectionResults.forEach((result, index) => {
      console.log(`\n  ${index + 1}. ${result.method}:`);
      console.log(`     Score: ${result.score.toFixed(4)}`);

      console.log(`     Threshold: ${result.threshold.toFixed(4)}`);
      console.log(`     Severity: ${result.severity}`);
      console.log(`     Message: ${result.message}`);

      if (result.metadata) {
        console.log(`     Metadata: ${JSON.stringify(result.metadata, null, 6)}`);
      }
    });

    console.log('\nRaw Data:');
    console.log(`  Mark Price: ${alert.rawData.mark_price}`);
    console.log(`  Index Price: ${alert.rawData.index_price}`);
    console.log(`  Funding Rate: ${alert.rawData.funding_rate}`);
    console.log(`  Event Time: ${alert.rawData.timestamp.toISOString()}`);

    console.log('='.repeat(80) + '\n');
  }

  /**
   * Generate human-readable alert message
   */
  private generateAlertMessage(
    results: AnomalyDetectionResult[],
    data: ProcessedMarkPriceData
  ): string {
    const methods = results.map(r => r.method).join(', ');
    const maxSeverity = this.determineOverallSeverity(results);

    return `${maxSeverity} anomaly detected for ${data.symbol} at ${data.mark_price} using ${methods}`;
  }

  // Choose a deterministic "top" method to tag/publish for consistent filtering
  private selectTopMethod(results: AnomalyDetectionResult[]): AnomalyDetectionResult | undefined {
    if (!results.length) return undefined;
    // Prefer methods in this order, else highest severity, else first
    const order = ['PERCENTAGE_CHANGE', 'Z_SCORE', 'MOVING_AVERAGE_DEVIATION', 'SHORT_HORIZON_SPIKE'] as const;
    for (const m of order) {
      const found = results.find(r => r.method === (m as any));
      if (found) return found;
    }
    // Fallback: highest severity
    return results.slice().sort((a, b) => (a.severity > b.severity ? -1 : a.severity < b.severity ? 1 : 0))[0] || results[0];
  }

  /**
   * Determine overall severity from multiple detection results
   */
  private determineOverallSeverity(results: AnomalyDetectionResult[]): AnomalySeverity {
    const severityOrder = [
      AnomalySeverity.LOW,
      AnomalySeverity.MEDIUM,
      AnomalySeverity.HIGH,
      AnomalySeverity.CRITICAL
    ];

    let maxSeverity = AnomalySeverity.LOW;

    for (const result of results) {
      const currentIndex = severityOrder.indexOf(result.severity);
      const maxIndex = severityOrder.indexOf(maxSeverity);
      if (currentIndex > maxIndex) {
        maxSeverity = result.severity;
      }
    }

    return maxSeverity;
  }

  /**
   * Persist alert to Influx measurement if configured
   */
  private async persistAlert(alert: AnomalyAlert): Promise<void> {
    if (!this.persistEnabled || !this.influxClient) return;

    const table = this.anomaliesMeasurement;

    // Determine "top" method and tag it for efficient filtering
    const top = this.selectTopMethod(alert.detectionResults);
    const topMethod = (top?.method as any) || 'UNKNOWN';
    const tags = `symbol=${alert.symbol},severity=${alert.severity},top_method=${topMethod}`;

    // Flatten detection results to fields (excluding top_method which is now a tag)
    const fields: Record<string, any> = {
      id: alert.id,
      message: alert.message,
      current_price: alert.rawData.mark_price,
      baseline_value: top?.baselineValue ?? alert.rawData.index_price,
      top_score: top?.score ?? 0,
      top_threshold: top?.threshold ?? 0,
      result_count: alert.detectionResults.length
    };

    // Serialize fields into line protocol
    const fieldParts: string[] = [];
    for (const [k, v] of Object.entries(fields)) {
      if (typeof v === 'number' && Number.isFinite(v)) fieldParts.push(`${k}=${v}`);
      else fieldParts.push(`${k}="${String(v).replace(/"/g, '\\"')}"`);
    }

    const line = `${table},${tags} ${fieldParts.join(',')} ${alert.timestamp.getTime()}000000`;
    await this.influxClient.write(line);
  }

  /**
   * Get emoji for severity level
   */
  private getSeverityEmoji(severity: AnomalySeverity): string {
    switch (severity) {
      case AnomalySeverity.LOW:
        return '🟡';
      case AnomalySeverity.MEDIUM:
        return '🟠';
      case AnomalySeverity.HIGH:
        return '🔴';
      case AnomalySeverity.CRITICAL:
        return '💀';
      default:
        return '⚪';
    }
  }

  /**
   * Send notifications (extensible for future implementations)
   */
  private async sendNotifications(alert: AnomalyAlert): Promise<void> {
    // Future implementations:
    // - Email notifications
    // - Webhook notifications
    // - Slack/Discord notifications
    // - SMS notifications

    // For now, just log that notifications would be sent
    if (alert.severity === AnomalySeverity.CRITICAL || alert.severity === AnomalySeverity.HIGH) {
      console.log(`📧 [NOTIFICATION] Would send ${alert.severity} alert for ${alert.symbol} to configured channels`);
    }
  }

  /**
   * Add alert to history with size management
   */
  private addToHistory(alert: AnomalyAlert): void {
    this.alertHistory.unshift(alert);

    // Maintain history size limit
    if (this.alertHistory.length > this.maxHistorySize) {
      this.alertHistory = this.alertHistory.slice(0, this.maxHistorySize);
    }
  }

  /**
   * Get recent alerts
   */
  getRecentAlerts(limit: number = 10): AnomalyAlert[] {
    return this.alertHistory.slice(0, limit);
  }

  /**
   * Get alerts for a specific symbol
   */
  getAlertsForSymbol(symbol: string, limit: number = 10): AnomalyAlert[] {
    return this.alertHistory
      .filter(alert => alert.symbol === symbol)
      .slice(0, limit);
  }

  /**
   * Get alerts by severity
   */
  getAlertsBySeverity(severity: AnomalySeverity, limit: number = 10): AnomalyAlert[] {
    return this.alertHistory
      .filter(alert => alert.severity === severity)
      .slice(0, limit);
  }

  /**
   * Get alert statistics
   */
  getAlertStats(): {
    total: number;
    bySeverity: Record<AnomalySeverity, number>;
    bySymbol: Record<string, number>;
    recentCount: number;
  } {
    const stats = {
      total: this.alertHistory.length,
      bySeverity: {
        [AnomalySeverity.LOW]: 0,
        [AnomalySeverity.MEDIUM]: 0,
        [AnomalySeverity.HIGH]: 0,
        [AnomalySeverity.CRITICAL]: 0
      },
      bySymbol: {} as Record<string, number>,
      recentCount: 0
    };

    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);

    for (const alert of this.alertHistory) {
      stats.bySeverity[alert.severity]++;
      stats.bySymbol[alert.symbol] = (stats.bySymbol[alert.symbol] || 0) + 1;

      if (alert.timestamp > oneHourAgo) {
        stats.recentCount++;
      }
    }

    return stats;
  }

  /**
   * Clear alert history
   */
  clearHistory(): void {
    this.alertHistory = [];
  }
}
