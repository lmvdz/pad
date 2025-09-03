/**
 * Ensemble anomaly detection combining multiple algorithms
 */
export class EnsembleAnomalyDetector {
  private statisticalDetector: AnomalyDetector;
  private mlDetector: AnomalyMLDetector;
  private weights: EnsembleWeights;

  async detectEnsembleAnomalies(
    data: ProcessedMarkPriceData,
    baseline: StatisticalBaseline,
    historicalData: TimeSeriesData[]
  ): Promise<EnsembleAnomalyResult> {
    // Get results from all detectors
    const statisticalResults = await this.statisticalDetector.detectAnomalies(data, baseline);
    const mlResult = await this.mlDetector.detectMLAnomalies(data, historicalData);
    
    // Combine results using weighted voting
    const ensembleScore = this.combineScores(statisticalResults, mlResult);
    const confidence = this.calculateConfidence(statisticalResults, mlResult);
    
    return {
      isAnomaly: ensembleScore > this.config.ensembleThreshold,
      ensembleScore,
      confidence,
      componentResults: {
        statistical: statisticalResults,
        machineLearning: mlResult
      }
    };
  }

  private combineScores(statistical: AnomalyDetectionResult[], ml: MLAnomalyResult): number {
    const statScore = statistical.reduce((max, r) => Math.max(max, r.score), 0);
    return (statScore * this.weights.statistical) + (ml.confidence * this.weights.machineLearning);
  }
}