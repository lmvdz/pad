/**
 * Ensemble forecasting combining multiple prediction models
 */
export class EnsembleForecaster {
  private lstmPredictor: LSTMPredictor;
  private arimaPredictor: ARIMAPredictor;
  private prophetPredictor: ProphetPredictor;
  private weights: ModelWeights;

  constructor() {
    this.lstmPredictor = new LSTMPredictor();
    this.arimaPredictor = new ARIMAPredictor();
    this.prophetPredictor = new ProphetPredictor();
    this.weights = this.initializeWeights();
  }

  async generateEnsembleForecast(
    symbol: string,
    historicalData: TimeSeriesPoint[]
  ): Promise<EnsembleForecastResult> {
    // Get predictions from all models
    const [lstmPrediction, arimaPrediction, prophetPrediction] = await Promise.all([
      this.lstmPredictor.predictNextPrice(symbol, historicalData),
      this.arimaPredictor.predictNextPrice(symbol, historicalData),
      this.prophetPredictor.predictNextPrice(symbol, historicalData)
    ]);

    // Combine predictions using weighted average
    const ensemblePrediction = this.combinePredicti ons([
      { prediction: lstmPrediction, weight: this.weights.lstm },
      { prediction: arimaPrediction, weight: this.weights.arima },
      { prediction: prophetPrediction, weight: this.weights.prophet }
    ]);

    // Calculate ensemble confidence
    const ensembleConfidence = this.calculateEnsembleConfidence([
      lstmPrediction, arimaPrediction, prophetPrediction
    ]);

    return {
      ensemblePrediction,
      confidence: ensembleConfidence,
      componentPredictions: {
        lstm: lstmPrediction,
        arima: arimaPrediction,
        prophet: prophetPrediction
      },
      weights: this.weights
    };
  }

  private combinePredicti ons(
    weightedPredictions: Array<{ prediction: PricePredictionResult; weight: number }>
  ): number {
    const totalWeight = weightedPredictions.reduce((sum, wp) => sum + wp.weight, 0);
    const weightedSum = weightedPredictions.reduce(
      (sum, wp) => sum + (wp.prediction.predictedPrice * wp.weight), 0
    );
    
    return weightedSum / totalWeight;
  }
}