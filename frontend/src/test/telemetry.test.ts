import { describe, it, expect } from 'vitest';
import {
  normalizeTelemetryReading,
  filterTelemetryByDevice,
  appendTelemetryReading,
  computeTelemetryStats,
} from '../hooks/useTelemetry';
import {
  DEFAULT_TELEMETRY_SERIES,
  DEVICE_METRIC_MAP,
  type TelemetryDataPoint,
} from '../types/telemetry';

describe('Dashboard Telemetry Stream Handling Suite', () => {
  const sampleStream: TelemetryDataPoint[] = [
    {
      timestamp: '2026-12-01T10:00:00Z',
      device_id: 'TURBINE-001',
      temperature: 68.5,
      humidity: 42.0,
      energy_consumption: 120.4,
      air_quality: 35,
    },
    {
      timestamp: '2026-12-01T10:00:02Z',
      deviceId: 'TEMP-001',
      temperature: 74.0,
      humidity: 40.0,
      energy: 95.0,
      air_quality: 28,
    },
    {
      timestamp: '2026-12-01T10:00:04Z',
      deviceId: 'TURBINE-001',
      temperature: 72.5,
      humidity: 44.0,
      energy: 130.0,
      air_quality: 38,
    },
  ];

  it('should normalize snake_case device_id and energy_consumption fields', () => {
    const normalized = normalizeTelemetryReading(sampleStream[0]);
    expect(normalized.deviceId).toBe('TURBINE-001');
    expect(normalized.energy).toBe(120.4);
  });

  it('should filter incoming telemetry streams by target deviceId', () => {
    const turbineOnly = filterTelemetryByDevice(sampleStream, 'TURBINE-001');
    expect(turbineOnly).toHaveLength(2);
    expect(turbineOnly.every((r) => r.deviceId === 'TURBINE-001')).toBe(true);

    const allDevices = filterTelemetryByDevice(sampleStream, 'all');
    expect(allDevices).toHaveLength(3);
  });

  it('should enforce sliding window bufferSize and skip non-matching devices', () => {
    let buffer: TelemetryDataPoint[] = [];

    buffer = appendTelemetryReading(buffer, sampleStream[0], 2, 'TURBINE-001');
    buffer = appendTelemetryReading(buffer, sampleStream[1], 2, 'TURBINE-001'); // ignored (TEMP-001)
    expect(buffer).toHaveLength(1);

    buffer = appendTelemetryReading(buffer, sampleStream[2], 2, 'TURBINE-001');
    expect(buffer).toHaveLength(2);

    const thirdReading: TelemetryDataPoint = {
      timestamp: '2026-12-01T10:00:06Z',
      deviceId: 'TURBINE-001',
      temperature: 75.5,
      humidity: 45.0,
      energy: 135.0,
      air_quality: 40,
    };
    buffer = appendTelemetryReading(buffer, thirdReading, 2, 'TURBINE-001');
    expect(buffer).toHaveLength(2);
    expect(buffer[0].temperature).toBe(72.5);
    expect(buffer[1].temperature).toBe(75.5);
  });

  it('should compute accurate real-time min, max, avg, and current stats', () => {
    const turbineReadings = filterTelemetryByDevice(sampleStream, 'TURBINE-001');
    const stats = computeTelemetryStats(turbineReadings);

    expect(stats.temperature.sampleCount).toBe(2);
    expect(stats.temperature.min).toBe(68.5);
    expect(stats.temperature.max).toBe(72.5);
    expect(stats.temperature.avg).toBeCloseTo(70.5, 2);
    expect(stats.temperature.current).toBe(72.5);

    expect(stats.energy.min).toBe(120.4);
    expect(stats.energy.max).toBe(130.0);
    expect(stats.energy.current).toBe(130.0);
  });

  it('should safely return zeroed stats for an empty telemetry buffer', () => {
    const emptyStats = computeTelemetryStats([]);
    expect(emptyStats.temperature.sampleCount).toBe(0);
    expect(emptyStats.temperature.current).toBe(0);
    expect(emptyStats.temperature.min).toBe(0);
    expect(emptyStats.temperature.max).toBe(0);
    expect(emptyStats.temperature.avg).toBe(0);
  });

  it('should ignore NaN readings when aggregating telemetry statistics', () => {
    const noisyStream: TelemetryDataPoint[] = [
      { timestamp: '2026-12-18T10:00:00Z', deviceId: 'TEMP-001', temperature: 30 },
      { timestamp: '2026-12-18T10:00:02Z', deviceId: 'TEMP-001', temperature: Number.NaN },
      { timestamp: '2026-12-18T10:00:04Z', deviceId: 'TEMP-001', temperature: 50 },
    ];
    const stats = computeTelemetryStats(noisyStream);
    expect(stats.temperature.sampleCount).toBe(2);
    expect(stats.temperature.min).toBe(30);
    expect(stats.temperature.max).toBe(50);
    expect(stats.temperature.avg).toBe(40);
  });

  it('should provide formatted series metadata and fleet device metric mappings', () => {
    expect(DEFAULT_TELEMETRY_SERIES.length).toBeGreaterThanOrEqual(4);
    const tempSeries = DEFAULT_TELEMETRY_SERIES.find((s) => s.key === 'temperature');
    expect(tempSeries?.formatter?.(75.25)).toBe('75.3 °C');
    expect(DEVICE_METRIC_MAP['TURBINE-001']).toContain('temperature');
    expect(DEVICE_METRIC_MAP['AQI-004']).toContain('air_quality');
  });
});
