/**
 * News sentiment analysis for anomaly context
 */
export class NewsSentimentAnalyzer {
  private newsCache = new Map<string, NewsItem[]>();
  private sentimentModel: SentimentModel;

  constructor(private config: ExternalDataConfig) {
    this.sentimentModel = new SentimentModel();
  }

  async analyzeSentimentImpact(
    symbol: string,
    anomaly: AnomalyDetectionResult
  ): Promise<SentimentImpactResult> {
    // Get recent news for symbol
    const recentNews = await this.getRecentNews(symbol, anomaly.timestamp);
    
    // Analyze sentiment
    const sentimentScores = await Promise.all(
      recentNews.map(news => this.sentimentModel.analyze(news.content))
    );
    
    const avgSentiment = sentimentScores.reduce((sum, score) => sum + score, 0) / sentimentScores.length;
    
    // Correlate sentiment with anomaly
    const correlation = this.correlateSentimentWithAnomaly(avgSentiment, anomaly);
    
    return {
      sentimentScore: avgSentiment,
      newsCount: recentNews.length,
      correlation,
      explanation: this.generateSentimentExplanation(avgSentiment, correlation),
      relevantNews: recentNews.slice(0, 3) // Top 3 most relevant
    };
  }

  private correlateSentimentWithAnomaly(
    sentiment: number,
    anomaly: AnomalyDetectionResult
  ): number {
    // Calculate correlation between sentiment and price movement direction
    const priceDirection = anomaly.currentValue > anomaly.baselineValue ? 1 : -1;
    const sentimentDirection = sentiment > 0 ? 1 : -1;
    
    return priceDirection * sentimentDirection * Math.abs(sentiment);
  }
}