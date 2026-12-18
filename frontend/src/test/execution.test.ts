import { describe, it, expect } from 'vitest';
import {
  createInitialExecutionSnapshot,
  applyNodeExecutionEvent,
  clearNodeGlowState,
} from '../contexts/ExecutionContext';
import { EXECUTION_LEGEND_ENTRIES } from '../components/common/ExecutionLegend';
import type { NodeExecutionEvent, NodeExecutionStatus } from '../types/execution';

describe('Pipeline Execution State & UI Feedback Integration Suite', () => {
  it('should create an idle initial execution snapshot with zeroed counters', () => {
    const snapshot = createInitialExecutionSnapshot('turbine-rule-1');

    expect(snapshot.graphId).toBe('turbine-rule-1');
    expect(snapshot.lifecycleStatus).toBe('idle');
    expect(snapshot.totalExecutions).toBe(0);
    expect(snapshot.alertCount).toBe(0);
    expect(snapshot.errorCount).toBe(0);
    expect(snapshot.lastUpdatedAt).toBeNull();
    expect(Object.keys(snapshot.nodeStates)).toHaveLength(0);
  });

  it('should trace sequential node executions across source, math, and action stages', () => {
    let snapshot = createInitialExecutionSnapshot('turbine-rule-1');

    const sourceEvent: NodeExecutionEvent = {
      graphId: 'turbine-rule-1',
      nodeId: 'source-1',
      nodeType: 'turbineSensor',
      deviceId: 'TURBINE-001',
      status: 'active',
      outputValue: 88.4,
      executionTimeMs: 2,
      timestamp: '2026-12-18T10:00:00.000Z',
    };

    const mathEvent: NodeExecutionEvent = {
      graphId: 'turbine-rule-1',
      nodeId: 'math-1',
      nodeType: 'thresholdComparison',
      deviceId: 'TURBINE-001',
      status: 'alert',
      inputValue: 88.4,
      outputValue: 88.4,
      executionTimeMs: 4,
      timestamp: '2026-12-18T10:00:00.010Z',
    };

    const actionEvent: NodeExecutionEvent = {
      graphId: 'turbine-rule-1',
      nodeId: 'action-1',
      nodeType: 'smsAlert',
      deviceId: 'TURBINE-001',
      status: 'success',
      inputValue: 88.4,
      outputValue: 'DISPATCHED',
      executionTimeMs: 12,
      timestamp: '2026-12-18T10:00:00.025Z',
    };

    snapshot = applyNodeExecutionEvent(snapshot, sourceEvent);
    snapshot = applyNodeExecutionEvent(snapshot, mathEvent);
    snapshot = applyNodeExecutionEvent(snapshot, actionEvent);

    expect(snapshot.lifecycleStatus).toBe('active');
    expect(snapshot.totalExecutions).toBe(3);
    expect(snapshot.alertCount).toBe(1);
    expect(snapshot.errorCount).toBe(0);
    expect(snapshot.nodeStates['source-1'].isGlowing).toBe(true);
    expect(snapshot.nodeStates['math-1'].status).toBe('alert');
    expect(snapshot.nodeStates['action-1'].executionTimeMs).toBe(12);
    expect(snapshot.lastUpdatedAt).toBe('2026-12-18T10:00:00.025Z');
  });

  it('should increment executionCount and track error diagnostics on fault events', () => {
    let snapshot = createInitialExecutionSnapshot('webhook-pipeline');

    const errorEvent: NodeExecutionEvent = {
      graphId: 'webhook-pipeline',
      nodeId: 'webhook-1',
      nodeType: 'webhook',
      deviceId: 'ENG-003',
      status: 'error',
      outputValue: 'SSRF target blocked',
      executionTimeMs: 1,
      timestamp: '2026-12-18T10:05:00.000Z',
    };

    snapshot = applyNodeExecutionEvent(snapshot, errorEvent);
    snapshot = applyNodeExecutionEvent(snapshot, errorEvent);

    expect(snapshot.errorCount).toBe(2);
    expect(snapshot.nodeStates['webhook-1'].executionCount).toBe(2);
    expect(snapshot.nodeStates['webhook-1'].errorMessage).toBe('SSRF target blocked');
  });

  it('should clear transient node glow without losing execution metrics', () => {
    let snapshot = createInitialExecutionSnapshot('turbine-rule-1');
    snapshot = applyNodeExecutionEvent(snapshot, {
      graphId: 'turbine-rule-1',
      nodeId: 'source-1',
      nodeType: 'temperatureSensor',
      deviceId: 'TEMP-001',
      status: 'success',
      outputValue: 41.2,
      executionTimeMs: 3,
      timestamp: '2026-12-18T10:10:00.000Z',
    });

    const cleared = clearNodeGlowState(snapshot, 'source-1');
    expect(cleared.nodeStates['source-1'].isGlowing).toBe(false);
    expect(cleared.nodeStates['source-1'].outputValue).toBe(41.2);
    expect(cleared.totalExecutions).toBe(1);

    // Calling clear again when not glowing returns the exact same reference
    expect(clearNodeGlowState(cleared, 'source-1')).toBe(cleared);
  });

  it('should expose legend entries covering every NodeExecutionStatus state', () => {
    const expectedStatuses: NodeExecutionStatus[] = [
      'active',
      'success',
      'filtered',
      'alert',
      'error',
      'idle',
    ];
    const legendStatuses = EXECUTION_LEGEND_ENTRIES.map((entry) => entry.status);

    expectedStatuses.forEach((status) => {
      expect(legendStatuses).toContain(status);
    });
  });
});
