import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { NodeExecutionEvent } from '../types';
import {
  BackendNodeExecutionStatus,
  EdgeExecutionState,
  EdgeExecutionStatus,
  NodeExecutionState,
  NodeExecutionStatus,
  PipelineExecutionError,
  PipelineExecutionState,
  PipelineExecutionStatus,
  UseExecutionStateOptions,
} from '../types/execution';
import { useWebSocket } from '../contexts/WebSocketContext';
import { api } from '../services/api';

const DEFAULT_RECENT_WINDOW_MS = 2200;

function mapBackendNodeStatus(
  backendStatus: BackendNodeExecutionStatus | undefined,
  isRecent: boolean
): NodeExecutionStatus {
  if (!backendStatus) return 'pending';
  switch (backendStatus) {
    case 'error':
      return 'failed';
    case 'alert':
      return 'alert';
    case 'filtered':
      return 'filtered';
    case 'active':
      return isRecent ? 'running' : 'success';
    case 'success':
      return isRecent ? 'running' : 'success';
    default:
      return 'pending';
  }
}

function mapInitialPipelineStatus(
  status?: 'idle' | 'active' | 'paused'
): PipelineExecutionStatus {
  if (status === 'active') return 'running';
  if (status === 'paused') return 'paused';
  return 'idle';
}

export interface UseExecutionStateResult {
  executionState: PipelineExecutionState;
  pipelineStatus: PipelineExecutionStatus;
  nodeStates: Record<string, NodeExecutionState>;
  edgeStates: Record<string, EdgeExecutionState>;
  error: PipelineExecutionError | null;
  isConnected: boolean;
  getNodeStatus: (nodeId: string) => NodeExecutionStatus;
  getEdgeState: (edgeId: string) => EdgeExecutionState | undefined;
  setCompiling: () => void;
  setRunning: () => void;
  setPaused: () => void;
  setStopped: () => void;
  setCompleted: () => void;
  setFailed: (title: string, message: string, details?: string[]) => void;
  clearError: () => void;
  resetExecution: () => void;
}

/**
 * Tracks real-time pipeline and node execution state via WebSocketContext
 * and backend active pipeline telemetry. Does not create a separate WebSocket.
 */
export function useExecutionState({
  graphId,
  nodes,
  edges,
  initialPipelineStatus = 'idle',
  recentWindowMs = DEFAULT_RECENT_WINDOW_MS,
}: UseExecutionStateOptions): UseExecutionStateResult {
  const {
    isConnected,
    nodeExecutions,
    graphStatuses,
    subscribeNodeExecution,
    subscribeGraphStatus,
  } = useWebSocket();

  const [pipelineStatus, setPipelineStatus] = useState<PipelineExecutionStatus>(() =>
    mapInitialPipelineStatus(initialPipelineStatus)
  );
  const [graphNodeEvents, setGraphNodeEvents] = useState<Record<string, NodeExecutionEvent>>({});
  const [processedCount, setProcessedCount] = useState<number>(0);
  const [matchedCount, setMatchedCount] = useState<number>(0);
  const [errorCount, setErrorCount] = useState<number>(0);
  const [lastExecutedAt, setLastExecutedAt] = useState<string | null>(null);
  const [error, setError] = useState<PipelineExecutionError | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  const decayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleDecayTick = useCallback(() => {
    if (decayTimerRef.current !== null) {
      clearTimeout(decayTimerRef.current);
    }
    decayTimerRef.current = setTimeout(() => {
      decayTimerRef.current = null;
      setNowTick(Date.now());
    }, recentWindowMs + 100);
  }, [recentWindowMs]);

  useEffect(() => {
    return () => {
      if (decayTimerRef.current !== null) {
        clearTimeout(decayTimerRef.current);
        decayTimerRef.current = null;
      }
    };
  }, []);

  // Reset local execution cache when switching graphs and sync with backend state
  useEffect(() => {
    let active = true;
    setGraphNodeEvents({});
    setError(null);

    const existingGraphStatus = graphStatuses[graphId];
    if (existingGraphStatus) {
      setPipelineStatus(
        existingGraphStatus.status === 'active'
          ? 'running'
          : existingGraphStatus.status === 'paused'
          ? 'paused'
          : 'stopped'
      );
    } else {
      setPipelineStatus('idle');
    }

    // Seed with any already-received node execution events for this graphId
    const seeded: Record<string, NodeExecutionEvent> = {};
    for (const [nodeId, evt] of Object.entries(nodeExecutions)) {
      if (evt.graphId === graphId) {
        seeded[nodeId] = evt;
      }
    }
    if (Object.keys(seeded).length > 0) {
      setGraphNodeEvents(seeded);
    }

    api
      .getActivePipelines()
      .then((pipelines) => {
        if (!active || !Array.isArray(pipelines)) return;
        const match = pipelines.find((p) => p.graphId === graphId);
        if (match) {
          setPipelineStatus(
            match.status === 'active'
              ? 'running'
              : match.status === 'paused'
              ? 'paused'
              : 'stopped'
          );
          setProcessedCount(match.stats?.processedCount ?? 0);
          setMatchedCount(match.stats?.matchedCount ?? 0);
          setErrorCount(match.stats?.errorCount ?? 0);
          setLastExecutedAt(match.stats?.lastExecutedAt ?? null);
        } else {
          setProcessedCount(0);
          setMatchedCount(0);
          setErrorCount(0);
          setLastExecutedAt(null);
        }
      })
      .catch(() => {
        // Backend may be offline or unauthenticated; WebSocket events remain authoritative.
      });

    return () => {
      active = false;
    };
  }, [graphId]);

  // Subscribe to live node:execution events for this graph
  useEffect(() => {
    const unsubNode = subscribeNodeExecution((evt) => {
      if (evt.graphId !== graphId) return;

      const eventTs = Date.now();
      setNowTick(eventTs);
      setGraphNodeEvents((prev) => ({
        ...prev,
        [evt.nodeId]: evt,
      }));
      setLastExecutedAt(evt.timestamp);
      setProcessedCount((prev) => prev + 1);

      if (evt.status === 'alert') {
        setMatchedCount((prev) => prev + 1);
      } else if (evt.status === 'error') {
        setErrorCount((prev) => prev + 1);
        setError({
          title: `Node Execution Failed (${evt.nodeType})`,
          message: `Execution error reported on node "${evt.nodeId}" for device ${evt.deviceId}.`,
          nodeId: evt.nodeId,
          timestamp: evt.timestamp,
        });
      }

      setPipelineStatus((prev) => (prev === 'idle' || prev === 'compiling' ? 'running' : prev));
      scheduleDecayTick();
    });

    const unsubGraph = subscribeGraphStatus((evt) => {
      if (evt.graphId !== graphId) return;
      if (evt.status === 'active') {
        setPipelineStatus('running');
        setError(null);
      } else if (evt.status === 'paused') {
        setPipelineStatus('paused');
      } else if (evt.status === 'stopped') {
        setPipelineStatus('stopped');
      }
    });

    return () => {
      unsubNode();
      unsubGraph();
    };
  }, [graphId, subscribeNodeExecution, subscribeGraphStatus, scheduleDecayTick]);

  // Build normalized per-node execution map
  const nodeStates = useMemo<Record<string, NodeExecutionState>>(() => {
    const map: Record<string, NodeExecutionState> = {};

    for (const node of nodes) {
      const evt = graphNodeEvents[node.id];
      if (!evt) {
        map[node.id] = {
          nodeId: node.id,
          graphId,
          nodeType: node.type || 'unknown',
          deviceId: typeof node.data?.deviceId === 'string' ? node.data.deviceId : '',
          status: 'pending',
          backendStatus: null,
          executionTimeMs: 0,
          timestamp: null,
          isRecent: false,
        };
        continue;
      }

      const evtMs = Date.parse(evt.timestamp);
      const isRecent =
        pipelineStatus === 'running' &&
        Number.isFinite(evtMs) &&
        nowTick - evtMs < recentWindowMs;

      const normalizedStatus = mapBackendNodeStatus(evt.status, isRecent);

      map[node.id] = {
        nodeId: node.id,
        graphId: evt.graphId,
        nodeType: evt.nodeType,
        deviceId: evt.deviceId,
        status: normalizedStatus,
        backendStatus: evt.status,
        inputValue: evt.inputValue,
        outputValue: evt.outputValue,
        executionTimeMs: evt.executionTimeMs,
        timestamp: evt.timestamp,
        isRecent,
        errorMessage: evt.status === 'error' ? 'Node reported an execution error' : undefined,
      };
    }

    return map;
  }, [nodes, graphNodeEvents, graphId, pipelineStatus, nowTick, recentWindowMs]);

  // Build execution-aware edge state map
  const edgeStates = useMemo<Record<string, EdgeExecutionState>>(() => {
    const map: Record<string, EdgeExecutionState> = {};
    const isPipelineRunning = pipelineStatus === 'running';

    for (const edge of edges) {
      const sourceState = nodeStates[edge.source];
      const targetState = nodeStates[edge.target];

      let status: EdgeExecutionStatus = 'idle';
      let isAnimated = false;
      let lastTriggeredAt: string | null = sourceState?.timestamp ?? targetState?.timestamp ?? null;

      if (sourceState?.status === 'failed' || targetState?.status === 'failed') {
        status = 'failed';
      } else if (isPipelineRunning) {
        if (sourceState?.status === 'filtered') {
          status = 'filtered';
        } else if (
          (sourceState?.status === 'alert' || targetState?.status === 'alert') &&
          (sourceState?.isRecent || targetState?.isRecent)
        ) {
          status = 'alert';
          isAnimated = true;
        } else if (sourceState?.isRecent || targetState?.isRecent) {
          status = 'active';
          isAnimated = true;
        } else if (
          sourceState?.status === 'success' &&
          targetState &&
          targetState.status !== 'pending' &&
          targetState.status !== 'filtered'
        ) {
          status = 'active';
          isAnimated = false;
        }
      }

      map[edge.id] = {
        edgeId: edge.id,
        source: edge.source,
        target: edge.target,
        status,
        isAnimated,
        lastTriggeredAt,
      };
    }

    return map;
  }, [edges, nodeStates, pipelineStatus]);

  const executionState = useMemo<PipelineExecutionState>(() => {
    const activeNodeIds: string[] = [];
    const completedNodeIds: string[] = [];
    const alertNodeIds: string[] = [];
    const failedNodeIds: string[] = [];

    for (const state of Object.values(nodeStates)) {
      if (state.status === 'running') activeNodeIds.push(state.nodeId);
      if (state.status === 'success' || state.status === 'filtered') {
        completedNodeIds.push(state.nodeId);
      }
      if (state.status === 'alert') alertNodeIds.push(state.nodeId);
      if (state.status === 'failed') failedNodeIds.push(state.nodeId);
    }

    return {
      graphId,
      status: pipelineStatus,
      nodeStates,
      edgeStates,
      activeNodeIds,
      completedNodeIds,
      alertNodeIds,
      failedNodeIds,
      processedCount,
      matchedCount,
      errorCount,
      lastExecutedAt,
      error,
    };
  }, [
    graphId,
    pipelineStatus,
    nodeStates,
    edgeStates,
    processedCount,
    matchedCount,
    errorCount,
    lastExecutedAt,
    error,
  ]);

  const getNodeStatus = useCallback(
    (nodeId: string): NodeExecutionStatus => nodeStates[nodeId]?.status ?? 'pending',
    [nodeStates]
  );

  const getEdgeState = useCallback(
    (edgeId: string): EdgeExecutionState | undefined => edgeStates[edgeId],
    [edgeStates]
  );

  const setCompiling = useCallback(() => {
    setError(null);
    setPipelineStatus('compiling');
  }, []);

  const setRunning = useCallback(() => {
    setError(null);
    setPipelineStatus('running');
  }, []);

  const setPaused = useCallback(() => {
    setPipelineStatus('paused');
  }, []);

  const setStopped = useCallback(() => {
    setPipelineStatus('stopped');
  }, []);

  const setCompleted = useCallback(() => {
    setPipelineStatus('completed');
  }, []);

  const setFailed = useCallback((title: string, message: string, details?: string[]) => {
    setPipelineStatus('failed');
    setError({
      title,
      message,
      details,
      timestamp: new Date().toISOString(),
    });
  }, []);

  const clearError = useCallback(() => {
    setError(null);
    setPipelineStatus((prev) => (prev === 'failed' ? 'idle' : prev));
  }, []);

  const resetExecution = useCallback(() => {
    setGraphNodeEvents({});
    setProcessedCount(0);
    setMatchedCount(0);
    setErrorCount(0);
    setLastExecutedAt(null);
    setError(null);
    setPipelineStatus('idle');
  }, []);

  return {
    executionState,
    pipelineStatus,
    nodeStates,
    edgeStates,
    error,
    isConnected,
    getNodeStatus,
    getEdgeState,
    setCompiling,
    setRunning,
    setPaused,
    setStopped,
    setCompleted,
    setFailed,
    clearError,
    resetExecution,
  };
}
