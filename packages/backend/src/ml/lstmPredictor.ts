/**
 * LSTM-based price prediction for anomaly detection
 */
export class LSTMPredictor {
  private models = new Map<string, LSTMModel>();
  private sequenceLength = 60; // 60 time steps

  async predictNextPrice(
    symbol: string,
    historicalData: TimeSeriesPoint[]
  ): Promise<PricePredictionResult> {
    const model = await this.getOrTrainModel(symbol, historicalData);
    
    // Prepare sequence for prediction
    const sequence = this.prepareSequence(historicalData.slice(-this.sequenceLength));
    
    // Make prediction
    const prediction = await model.predict(sequence);
    
    // Calculate prediction confidence
    const confidence = this.calculatePredictionConfidence(model, sequence, prediction);
    
    return {
      predictedPrice: prediction.price,
      confidence,
      predictionInterval: prediction.interval,
      modelAccuracy: model.accuracy
    };
  }

  async detectPredictionAnomalies(
    currentData: ProcessedMarkPriceData,
    prediction: PricePredictionResult
  ): Promise<PredictionAnomalyResult | null> {
    const priceDifference = Math.abs(currentData.mark_price - prediction.predictedPrice);
    const relativeDifference = priceDifference / prediction.predictedPrice;
    
    // Check if actual price is outside prediction interval
    const [lowerBound, upperBound] = prediction.predictionInterval;
    const outsideInterval = currentData.mark_price < lowerBound || currentData.mark_price > upperBound;
    
    if (outsideInterval && relativeDifference > 0.02) { // 2% threshold
      return {
        type: 'PREDICTION_ANOMALY',
        actualPrice: currentData.mark_price,
        predictedPrice: prediction.predictedPrice,
        difference: priceDifference,
        relativeDifference,
        confidence: prediction.confidence,
        severity: relativeDifference > 0.05 ? AnomalySeverity.HIGH : AnomalySeverity.MEDIUM
      };
    }
    
    return null;
  }
}