import { EventEmitter } from 'events';
import { AnomalyAlert } from '@/types';

/**
 * Simple global event bus for anomaly alerts
 */
class AlertBus extends EventEmitter {
  emitAlert(alert: AnomalyAlert) {
    this.emit('alert', alert);
  }
  onAlert(listener: (alert: AnomalyAlert) => void) {
    this.on('alert', listener);
    return () => this.off('alert', listener);
  }
}

export const alertBus = new AlertBus();
export type AlertBusEvent = 'alert';

