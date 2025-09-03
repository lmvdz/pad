/**
 * Cross-symbol correlation and contagion detection
 */
export class CorrelationAnalyzer {
  private correlationMatrix = new Map<string, Map<string, number>>();
  private priceBuffers = new Map<string, CircularBuffer<PricePoint>>();

  detectCorrelationAnomalies(
    currentData: ProcessedMarkPriceData,
    allSymbolData: Map<string, ProcessedMarkPriceData>
  ): CorrelationAnomalyResult[] {
    const results: CorrelationAnomalyResult[] = [];
    
    // Update correlation matrix
    this.updateCorrelations(currentData, allSymbolData);
    
    // Detect correlation breaks
    const correlationBreaks = this.detectCorrelationBreaks(currentData.symbol);
    
    // Detect contagion effects
    const contagionEffects = this.detectContagion(currentData, allSymbolData);
    
    return [...correlationBreaks, ...contagionEffects];
  }

  private detectCorrelationBreaks(symbol: string): CorrelationAnomalyResult[] {
    const results: CorrelationAnomalyResult[] = [];
    const correlations = this.correlationMatrix.get(symbol);
    
    if (!correlations) return results;
    
    for (const [otherSymbol, currentCorr] of correlations) {
      const historicalCorr = this.getHistoricalCorrelation(symbol, otherSymbol);
      const corrChange = Math.abs(currentCorr - historicalCorr);
      
      if (corrChange > 0.3) { // Significant correlation break
        results.push({
          type: 'CORRELATION_BREAK',
          primarySymbol: symbol,
          affectedSymbol: otherSymbol,
          correlationChange: corrChange,
          severity: corrChange > 0.5 ? AnomalySeverity.HIGH : AnomalySeverity.MEDIUM
        });
      }
    }
    
    return results;
  }
}