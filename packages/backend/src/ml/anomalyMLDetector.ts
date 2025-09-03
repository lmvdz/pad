/**
 * Machine learning-based anomaly detection
 */
export class AnomalyMLDetector {
  private models = new Map<string, MLModel>();
  private featureExtractor: FeatureExtractor;
  private modelTrainer: ModelTrainer;

  constructor(private config: MLAnomalyConfig) {
    this.featureExtractor = new FeatureExtractor();
    this.modelTrainer = new ModelTrainer();
  }

  async detectMLAnomalies(
    data: ProcessedMarkPriceData,
    historicalData: TimeSeriesData[]
  ): Promise<MLAnomalyResult> {
    // Extract features for ML model
    const features = this.featureExtractor.extract(data, historicalData);
    
    // Get or train model for symbol
    const model = await this.getOrTrainModel(data.symbol, historicalData);
    
    // Predict anomaly probability
    const anomalyScore = await model.predict(features);
    
    return {
      isAnomaly: anomalyScore > this.config.mlThreshold,
      confidence: anomalyScore,
      method: AnomalyDetectionMethod.MACHINE_LEARNING,
      features,
      modelVersion: model.version
    };
  }

  private async getOrTrainModel(symbol: string, data: TimeSeriesData[]): Promise<MLModel> {
    let model = this.models.get(symbol);
    
    if (!model || this.shouldRetrain(model, data)) {
      model = await this.modelTrainer.trainIsolationForest(symbol, data);
      this.models.set(symbol, model);
    }
    
    return model;
  }
}