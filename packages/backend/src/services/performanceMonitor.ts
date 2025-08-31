/**
 * Performance monitoring service for anomaly detection system
 */

import { AnomalySeverity } from '@/types';

/**
 * Performance metrics interface
 */
export interface PerformanceMetrics {
  // Timing metrics (in milliseconds)
  averageDetectionTime: number;
  maxDetectionTime: number;
  minDetectionTime: number;
  totalDetectionTime: number;
  
  // Count metrics
  totalDetections: number;
  successfulDetections: number;
  failedDetections: number;
  anomaliesDetected: number;
  
  // Anomaly breakdown
  anomaliesBySeverity: Record<AnomalySeverity, number>;
  anomaliesBySymbol: Record<string, number>;
  
  // Cache performance
  cacheHits: number;
  cacheMisses: number;
  cacheHitRate: number;
  
  // System health
  lastDetectionTime: Date | null;
  systemStartTime: Date;
  uptime: number; // in milliseconds
}

/**
 * Performance monitoring service
 */
export class PerformanceMonitor {
  private metrics: PerformanceMetrics;
  private detectionTimes: number[] = [];
  private maxStoredTimes: number = 1000; // Keep last 1000 detection times

  constructor() {
    this.metrics = {
      averageDetectionTime: 0,
      maxDetectionTime: 0,
      minDetectionTime: 0,
      totalDetectionTime: 0,
      totalDetections: 0,
      successfulDetections: 0,
      failedDetections: 0,
      anomaliesDetected: 0,
      anomaliesBySeverity: {
        [AnomalySeverity.LOW]: 0,
        [AnomalySeverity.MEDIUM]: 0,
        [AnomalySeverity.HIGH]: 0,
        [AnomalySeverity.CRITICAL]: 0
      },
      anomaliesBySymbol: {},
      cacheHits: 0,
      cacheMisses: 0,
      cacheHitRate: 0,
      lastDetectionTime: null,
      systemStartTime: new Date(),
      uptime: 0
    };
  }

  /**
   * Record a detection attempt with timing
   */
  recordDetection(
    detectionTimeMs: number, 
    success: boolean, 
    anomalyDetected: boolean = false,
    severity?: AnomalySeverity,
    symbol?: string
  ): void {
    // Update timing metrics
    this.detectionTimes.push(detectionTimeMs);
    if (this.detectionTimes.length > this.maxStoredTimes) {
      this.detectionTimes.shift();
    }

    this.metrics.totalDetections++;
    this.metrics.totalDetectionTime += detectionTimeMs;
    this.metrics.lastDetectionTime = new Date();

    // Update min/max/average
    this.metrics.maxDetectionTime = Math.max(this.metrics.maxDetectionTime, detectionTimeMs);
    this.metrics.minDetectionTime = this.metrics.minDetectionTime === 0 ? 
      detectionTimeMs : Math.min(this.metrics.minDetectionTime, detectionTimeMs);
    this.metrics.averageDetectionTime = this.metrics.totalDetectionTime / this.metrics.totalDetections;

    // Update success/failure counts
    if (success) {
      this.metrics.successfulDetections++;
    } else {
      this.metrics.failedDetections++;
    }

    // Update anomaly metrics
    if (anomalyDetected && severity && symbol) {
      this.metrics.anomaliesDetected++;
      this.metrics.anomaliesBySeverity[severity]++;
      this.metrics.anomaliesBySymbol[symbol] = (this.metrics.anomaliesBySymbol[symbol] || 0) + 1;
    }

    // Update uptime
    this.metrics.uptime = Date.now() - this.metrics.systemStartTime.getTime();
  }

  /**
   * Record cache hit or miss
   */
  recordCacheAccess(hit: boolean): void {
    if (hit) {
      this.metrics.cacheHits++;
    } else {
      this.metrics.cacheMisses++;
    }

    const totalCacheAccess = this.metrics.cacheHits + this.metrics.cacheMisses;
    this.metrics.cacheHitRate = totalCacheAccess > 0 ? 
      (this.metrics.cacheHits / totalCacheAccess) * 100 : 0;
  }

  /**
   * Get current performance metrics
   */
  getMetrics(): PerformanceMetrics {
    return { ...this.metrics };
  }

  /**
   * Get performance summary for logging
   */
  getPerformanceSummary(): string {
    const metrics = this.getMetrics();
    const uptimeHours = (metrics.uptime / (1000 * 60 * 60)).toFixed(2);
    const successRate = metrics.totalDetections > 0 ? 
      ((metrics.successfulDetections / metrics.totalDetections) * 100).toFixed(1) : '0';

    return `
📊 ANOMALY DETECTION PERFORMANCE SUMMARY
========================================
⏱️  Timing:
   Average Detection Time: ${metrics.averageDetectionTime.toFixed(2)}ms
   Min/Max Detection Time: ${metrics.minDetectionTime.toFixed(2)}ms / ${metrics.maxDetectionTime.toFixed(2)}ms
   
📈 Detection Stats:
   Total Detections: ${metrics.totalDetections}
   Success Rate: ${successRate}%
   Anomalies Found: ${metrics.anomaliesDetected}
   
🚨 Anomaly Breakdown:
   Critical: ${metrics.anomaliesBySeverity[AnomalySeverity.CRITICAL]}
   High: ${metrics.anomaliesBySeverity[AnomalySeverity.HIGH]}
   Medium: ${metrics.anomaliesBySeverity[AnomalySeverity.MEDIUM]}
   Low: ${metrics.anomaliesBySeverity[AnomalySeverity.LOW]}
   
💾 Cache Performance:
   Hit Rate: ${metrics.cacheHitRate.toFixed(1)}%
   Hits/Misses: ${metrics.cacheHits}/${metrics.cacheMisses}
   
⏰ System Health:
   Uptime: ${uptimeHours} hours
   Last Detection: ${metrics.lastDetectionTime?.toISOString() || 'Never'}
========================================`;
  }

  /**
   * Get top symbols by anomaly count
   */
  getTopAnomalySymbols(limit: number = 5): Array<{ symbol: string; count: number }> {
    return Object.entries(this.metrics.anomaliesBySymbol)
      .sort(([, a], [, b]) => b - a)
      .slice(0, limit)
      .map(([symbol, count]) => ({ symbol, count }));
  }

  /**
   * Check if system performance is healthy
   */
  isHealthy(): {
    healthy: boolean;
    issues: string[];
    recommendations: string[];
  } {
    const issues: string[] = [];
    const recommendations: string[] = [];

    // Check detection time performance
    if (this.metrics.averageDetectionTime > 1000) {
      issues.push('High average detection time');
      recommendations.push('Consider optimizing database queries or increasing cache TTL');
    }

    // Check success rate
    const successRate = this.metrics.totalDetections > 0 ? 
      (this.metrics.successfulDetections / this.metrics.totalDetections) * 100 : 100;
    
    if (successRate < 95) {
      issues.push('Low detection success rate');
      recommendations.push('Investigate error logs and improve error handling');
    }

    // Check cache performance
    if (this.metrics.cacheHitRate < 70 && this.metrics.cacheHits + this.metrics.cacheMisses > 100) {
      issues.push('Low cache hit rate');
      recommendations.push('Consider increasing cache TTL or reviewing cache strategy');
    }

    // Check if system is receiving data
    const timeSinceLastDetection = this.metrics.lastDetectionTime ? 
      Date.now() - this.metrics.lastDetectionTime.getTime() : Infinity;
    
    if (timeSinceLastDetection > 5 * 60 * 1000) { // 5 minutes
      issues.push('No recent detection activity');
      recommendations.push('Check WebSocket connection and data flow');
    }

    return {
      healthy: issues.length === 0,
      issues,
      recommendations
    };
  }

  /**
   * Reset all metrics
   */
  reset(): void {
    this.detectionTimes = [];
    this.metrics = {
      averageDetectionTime: 0,
      maxDetectionTime: 0,
      minDetectionTime: 0,
      totalDetectionTime: 0,
      totalDetections: 0,
      successfulDetections: 0,
      failedDetections: 0,
      anomaliesDetected: 0,
      anomaliesBySeverity: {
        [AnomalySeverity.LOW]: 0,
        [AnomalySeverity.MEDIUM]: 0,
        [AnomalySeverity.HIGH]: 0,
        [AnomalySeverity.CRITICAL]: 0
      },
      anomaliesBySymbol: {},
      cacheHits: 0,
      cacheMisses: 0,
      cacheHitRate: 0,
      lastDetectionTime: null,
      systemStartTime: new Date(),
      uptime: 0
    };
  }
}
