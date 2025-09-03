/**
 * ML model performance monitoring and drift detection
 */
export class ModelPerformanceMonitor {
  private performanceMetrics = new Map<string, ModelMetrics>();
  private driftDetector: DriftDetector;

  constructor() {
    this.driftDetector = new DriftDetector();
  }

  recordPrediction(symbol: string, prediction: MLAnomalyResult, actualOutcome?: boolean): void {
    const metrics = this.performanceMetrics.get(symbol) || new ModelMetrics();
    
    metrics.addPrediction(prediction.confidence, prediction.isAnomaly, actualOutcome);
    
    // Check for model drift
    if (this.driftDetector.detectDrift(metrics)) {
      this.triggerModelRetrain(symbol);
    }
    
    this.performanceMetrics.set(symbol, metrics);
  }

  getModelHealth(symbol: string): ModelHealthReport {
    const metrics = this.performanceMetrics.get(symbol);
    if (!metrics) return { status: 'NO_DATA' };
    
    return {
      status: metrics.accuracy > 0.8 ? 'HEALTHY' : 'DEGRADED',
      accuracy: metrics.accuracy,
      precision: metrics.precision,
      recall: metrics.recall,
      driftScore: this.driftDetector.getDriftScore(metrics)
    };
  }
}