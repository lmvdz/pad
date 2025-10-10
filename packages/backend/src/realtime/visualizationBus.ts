import { EventEmitter } from 'events'
import type { ProcessedMarkPriceData } from '@/types'

/**
 * Event bus for real-time visualization data
 * Handles broadcasting of tick data to visualization subscribers
 */
class VisualizationBus extends EventEmitter {
  /**
   * Emit a tick data event for visualization
   * @param data - Processed mark price data from ingestion
   */
  emitTick(data: ProcessedMarkPriceData) { 
    this.emit('tick', data) 
  }

  /**
   * Subscribe to tick data events
   * @param listener - Callback function to handle tick data
   * @returns Unsubscribe function
   */
  onTick(listener: (data: ProcessedMarkPriceData) => void) { 
    this.on('tick', listener); 
    return () => this.off('tick', listener) 
  }
}

export const visualizationBus = new VisualizationBus()
export type VisualizationBusEvent = 'tick'
