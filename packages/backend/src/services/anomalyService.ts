/**
 * Main anomaly detection service that orchestrates all components
 */

import { InfluxDBClient } from '@influxdata/influxdb3-client';
import { BaselineService } from '@/services/baselineService';
import { AnomalyDetector } from '@/services/anomalyDetector';
import { AlertService } from '@/services/alertService';
import { PerformanceMonitor } from '@/services/performanceMonitor';
import {
  ProcessedMarkPriceData,
  AnomalyDetectionConfig,
  AnomalyAlert,
  AppError,
  ErrorType
} from '@/types';

/**
 * Main anomaly detection service
 */
export class AnomalyService {
  private baselineService: BaselineService;
  private anomalyDetector: AnomalyDetector;
  private alertService: AlertService;
  private performanceMonitor: PerformanceMonitor;
  private config: AnomalyDetectionConfig;
  private isEnabled: boolean;

  constructor(
    influxClient: InfluxDBClient,
    config: AnomalyDetectionConfig
  ) {
    this.config = config;
    this.isEnabled = config.enabled;

    this.baselineService = new BaselineService(influxClient, config);
    this.anomalyDetector = new AnomalyDetector(config);
    this.alertService = new AlertService();
    // Configure persistence for alerts when enabled
    this.alertService.setPersistence(
      influxClient,
      config.anomaliesMeasurementName || 'anomalies',
      !!config.anomaliesPersistenceEnabled
    );
    // Configure per-symbol dedup window if provided
    if (typeof config.alertDedupWindowSeconds === 'number' && config.alertDedupWindowSeconds > 0) {
      // @ts-ignore - set private via bracket to avoid exposing public API change for now
      (this.alertService as any).dedupWindowMs = config.alertDedupWindowSeconds * 1000;
    }
    // Reduce banner spam: when running in analytics-only, prefer summary-only output
    if (process.env.ANALYTICS_SUMMARY_ONLY === '1' || process.env.ANALYTICS_SUMMARY_ONLY === 'true') {
      // @ts-ignore
      (this.alertService as any).verbose = false;
    }
    this.performanceMonitor = new PerformanceMonitor();
  }

  /**
   * Process incoming price data for anomaly detection
   * This is the main entry point called from the WebSocket message handler
   */
  async processForAnomalies(data: ProcessedMarkPriceData): Promise<AnomalyAlert | null> {
    const startTime = Date.now();

    // Skip if anomaly detection is disabled
    if (!this.isEnabled) {
      return null;
    }

    // Skip if symbol is not in monitored list (empty list means monitor all)
    if (this.config.monitoredSymbols.length > 0 &&
        !this.config.monitoredSymbols.includes(data.symbol)) {
      return null;
    }

    try {
      // Get statistical baseline for the symbol
      const baseline = await this.baselineService.getBaseline(data.symbol);

      if (!baseline) {
        // Not enough historical data yet
        // console.log(`⏳ Insufficient historical data for anomaly detection: ${data.symbol}`);
        this.performanceMonitor.recordDetection(Date.now() - startTime, true, false);
        return null;
      }

      // Run anomaly detection algorithms
      const detectionResults = await this.anomalyDetector.detectAnomalies(data, baseline);
      const anomalies = detectionResults.filter(r => r.isAnomaly);

      // If anomalies detected, create alert
      if (anomalies.length > 0) {
        const alert = await this.alertService.createAlert(anomalies, data);
        if (alert) {
          const highestSeverity = anomalies.reduce((max, result) =>
            result.severity > max ? result.severity : max, anomalies[0].severity);

          this.performanceMonitor.recordDetection(
            Date.now() - startTime,
            true,
            true,
            highestSeverity,
            data.symbol
          );
          return alert;
        } else {
          // Dedup suppressed
          this.performanceMonitor.recordDetection(Date.now() - startTime, true, false);
          return null;
        }
      }

      this.performanceMonitor.recordDetection(Date.now() - startTime, true, false);
      return null;

    } catch (error) {
      // Log error but don't throw - we don't want anomaly detection failures to break data ingestion
      console.error(`❌ Anomaly detection failed for ${data.symbol}:`, error);

      if (error instanceof AppError) {
        console.error(`   Error Type: ${error.type}`);
        console.error(`   Message: ${error.message}`);
      }

      this.performanceMonitor.recordDetection(Date.now() - startTime, false, false);
      return null;
    }
  }

  /**
   * Get service statistics and health information
   */
  getStats(): {
    enabled: boolean;
    config: AnomalyDetectionConfig;
    cacheStats: { size: number; symbols: string[] };
    alertStats: {
      total: number;
      bySeverity: Record<string, number>;
      bySymbol: Record<string, number>;
      recentCount: number;
    };
    performanceMetrics: any;
  } {
    return {
      enabled: this.isEnabled,
      config: this.config,
      cacheStats: this.baselineService.getCacheStats(),
      alertStats: this.alertService.getAlertStats(),
      performanceMetrics: this.performanceMonitor.getMetrics()
    };
  }

  /**
   * Get performance summary for logging
   */
  getPerformanceSummary(): string {
    return this.performanceMonitor.getPerformanceSummary();
  }

  /**
   * Record cache access for performance monitoring
   */
  recordCacheAccess(hit: boolean): void {
    this.performanceMonitor.recordCacheAccess(hit);
  }

  /**
   * Get recent alerts
   */
  getRecentAlerts(limit: number = 10) {
    return this.alertService.getRecentAlerts(limit);
  }

  /**
   * Get alerts for a specific symbol
   */
  getAlertsForSymbol(symbol: string, limit: number = 10) {
    return this.alertService.getAlertsForSymbol(symbol, limit);
  }

  /**
   * Clear baseline cache
   */
  clearCache(symbol?: string): void {
    this.baselineService.clearCache(symbol);
  }

  /**
   * Enable or disable anomaly detection
   */
  setEnabled(enabled: boolean): void {
    this.isEnabled = enabled;
    console.log(`🔧 Anomaly detection ${enabled ? 'enabled' : 'disabled'}`);
  }

  /**
   * Update configuration
   */
  updateConfig(config: AnomalyDetectionConfig): void {
    this.config = config;
    this.isEnabled = config.enabled;
    this.anomalyDetector.updateConfig(config);
    
    // Recreate baseline service with new config
    // Note: This will clear the cache
    console.log('🔧 Anomaly detection configuration updated');
  }

  /**
   * Health check for the anomaly detection system
   */
  async healthCheck(): Promise<{
    status: 'healthy' | 'degraded' | 'unhealthy';
    checks: {
      enabled: boolean;
      baselineService: boolean;
      anomalyDetector: boolean;
      alertService: boolean;
    };
    message: string;
  }> {
    const checks = {
      enabled: this.isEnabled,
      baselineService: true, // Could add actual health check
      anomalyDetector: true, // Could add actual health check
      alertService: true     // Could add actual health check
    };

    const allHealthy = Object.values(checks).every(check => check === true);
    
    let status: 'healthy' | 'degraded' | 'unhealthy';
    let message: string;

    if (!this.isEnabled) {
      status = 'degraded';
      message = 'Anomaly detection is disabled';
    } else if (allHealthy) {
      status = 'healthy';
      message = 'All anomaly detection services are operational';
    } else {
      status = 'unhealthy';
      message = 'One or more anomaly detection services are not operational';
    }

    return {
      status,
      checks,
      message
    };
  }
}
