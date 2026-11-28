import { useState, useEffect, useCallback, useMemo } from 'react';
import { useWebSocket } from '../contexts/WebSocketContext';
import {
  TelemetryDataPoint,
  TelemetryAggregatedStats,
  UseTelemetryOptions,
  UseTelemetryResult,
  DEFAULT_TELEMETRY_SERIES,
} from '../types/telemetry';

export function useTelemetry(options: UseTelemetryOptions = {}): UseTelemetryResult {
  const { deviceId, bufferSize = 60 } = options;
  const { isConnected, subscribeTelemetry, recentTelemetryStream } = useWebSocket();

  const [readings, setReadings] = useState<TelemetryDataPoint[]>([]);
  const [latestReading, setLatestReading] = useState<TelemetryDataPoint | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  // Sync with initial/recent stream on mount
  useEffect(() => {
    if (recentTelemetryStream && recentTelemetryStream.length > 0 && readings.length === 0) {
      const filtered = deviceId
        ? recentTelemetryStream.filter((r) => (r.deviceId || r.device_id) === deviceId)
        : recentTelemetryStream;
      setReadings(filtered.slice(-bufferSize));
      if (filtered.length > 0) {
        setLatestReading(filtered[filtered.length - 1]);
      }
    }
  }, [recentTelemetryStream, deviceId, bufferSize, readings.length]);

  // Subscribe to live WebSocket streaming updates
  useEffect(() => {
    if (isPaused) return;

    const unsubscribe = subscribeTelemetry((data) => {
      const itemDeviceId = data.deviceId || data.device_id;
      if (deviceId && itemDeviceId !== deviceId) {
        return;
      }

      setLatestReading(data);
      setReadings((prev) => {
        const next = [...prev, data];
        return next.length > bufferSize ? next.slice(-bufferSize) : next;
      });
    });

    return () => {
      unsubscribe();
    };
  }, [deviceId, bufferSize, isPaused, subscribeTelemetry]);

  // Compute aggregated metric statistics in real time
  const stats = useMemo<Record<string, TelemetryAggregatedStats>>(() => {
    const metricsToCompute = DEFAULT_TELEMETRY_SERIES;
    const result: Record<string, TelemetryAggregatedStats> = {};

    metricsToCompute.forEach((cfg) => {
      const values = readings
        .map((r) => r[cfg.key])
        .filter((v): v is number => typeof v === 'number' && !isNaN(v));

      if (values.length === 0) {
        result[cfg.key] = {
          metric: cfg.label,
          current: 0,
          min: 0,
          max: 0,
          avg: 0,
          sampleCount: 0,
          unit: cfg.unit,
        };
      } else {
        const current = values[values.length - 1];
        const min = Math.min(...values);
        const max = Math.max(...values);
        const avg = values.reduce((sum, val) => sum + val, 0) / values.length;

        result[cfg.key] = {
          metric: cfg.label,
          current,
          min,
          max,
          avg,
          sampleCount: values.length,
          unit: cfg.unit,
        };
      }
    });

    return result;
  }, [readings]);

  const clearReadings = useCallback(() => {
    setReadings([]);
    setLatestReading(null);
  }, []);

  const pause = useCallback(() => setIsPaused(true), []);
  const resume = useCallback(() => setIsPaused(false), []);

  return {
    readings,
    latestReading,
    stats,
    isConnected,
    clearReadings,
    pause,
    resume,
    isPaused,
  };
}
