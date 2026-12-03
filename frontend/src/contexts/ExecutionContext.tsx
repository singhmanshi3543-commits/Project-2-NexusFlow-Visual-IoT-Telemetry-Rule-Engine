import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useWebSocket } from './WebSocketContext';
import type {
  NodeExecutionEvent,
  NodeExecutionState,
  NodeExecutionStatus,
  PipelineExecutionSnapshot,
  PipelineLifecycleStatus,
  ExecutionContextValue,
} from '../types/execution';

const GLOW_DURATION_MS = 1200;

/**
 * Creates a clean initial execution snapshot for a workflow graph.
 */
export function createInitialExecutionSnapshot(graphId = 'default'): PipelineExecutionSnapshot {
  return {
    graphId,
    lifecycleStatus: 'idle',
    nodeStates: {},
    edgeStates: {},
    totalExecutions: 0,
    alertCount: 0,
    errorCount: 0,
    lastUpdatedAt: null,
  };
}

/**
 * Applies an incoming WebSocket node:execution trace event to the pipeline snapshot.
 */
export function applyNodeExecutionEvent(
  snapshot: PipelineExecutionSnapshot,
  event: NodeExecutionEvent
): PipelineExecutionSnapshot {
  const existing = snapshot.nodeStates[event.nodeId];
  const nextCount = (existing?.executionCount ?? 0) + 1;

  const updatedNodeState: NodeExecutionState = {
    nodeId: event.nodeId,
    nodeType: event.nodeType,
    deviceId: event.deviceId,
    status: event.status,
    inputValue: event.inputValue,
    outputValue: event.outputValue,
    executionTimeMs: event.executionTimeMs,
    lastExecutedAt: event.timestamp || new Date().toISOString(),
    executionCount: nextCount,
    isGlowing: true,
    errorMessage: event.status === 'error' ? String(event.outputValue || 'Execution error') : undefined,
  };

  return {
    ...snapshot,
    graphId: event.graphId || snapshot.graphId,
    lifecycleStatus: snapshot.lifecycleStatus === 'idle' ? 'active' : snapshot.lifecycleStatus,
    nodeStates: {
      ...snapshot.nodeStates,
      [event.nodeId]: updatedNodeState,
    },
    totalExecutions: snapshot.totalExecutions + 1,
    alertCount: event.status === 'alert' ? snapshot.alertCount + 1 : snapshot.alertCount,
    errorCount: event.status === 'error' ? snapshot.errorCount + 1 : snapshot.errorCount,
    lastUpdatedAt: updatedNodeState.lastExecutedAt,
  };
}

/**
 * Clears the transient glow highlight for a node after its pulse interval elapses.
 */
export function clearNodeGlowState(
  snapshot: PipelineExecutionSnapshot,
  nodeId: string
): PipelineExecutionSnapshot {
  const existing = snapshot.nodeStates[nodeId];
  if (!existing || !existing.isGlowing) {
    return snapshot;
  }

  return {
    ...snapshot,
    nodeStates: {
      ...snapshot.nodeStates,
      [nodeId]: {
        ...existing,
        isGlowing: false,
      },
    },
  };
}

const ExecutionContext = createContext<ExecutionContextValue | undefined>(undefined);

export const ExecutionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { subscribeNodeExecution } = useWebSocket();
  const [snapshot, setSnapshot] = useState<PipelineExecutionSnapshot>(() =>
    createInitialExecutionSnapshot()
  );
  const glowTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const edgeTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const scheduleNodeGlowReset = useCallback((nodeId: string) => {
    if (glowTimersRef.current[nodeId]) {
      clearTimeout(glowTimersRef.current[nodeId]);
    }
    glowTimersRef.current[nodeId] = setTimeout(() => {
      setSnapshot((prev) => clearNodeGlowState(prev, nodeId));
      delete glowTimersRef.current[nodeId];
    }, GLOW_DURATION_MS);
  }, []);

  const recordNodeExecution = useCallback(
    (event: NodeExecutionEvent) => {
      setSnapshot((prev) => applyNodeExecutionEvent(prev, event));
      scheduleNodeGlowReset(event.nodeId);
    },
    [scheduleNodeGlowReset]
  );

  const markEdgeActive = useCallback(
    (edgeId: string, sourceNodeId: string, targetNodeId: string) => {
      const now = new Date().toISOString();
      setSnapshot((prev) => {
        const existing = prev.edgeStates[edgeId];
        return {
          ...prev,
          edgeStates: {
            ...prev.edgeStates,
            [edgeId]: {
              edgeId,
              sourceNodeId,
              targetNodeId,
              isActive: true,
              lastTraversedAt: now,
              packetCount: (existing?.packetCount ?? 0) + 1,
            },
          },
        };
      });

      if (edgeTimersRef.current[edgeId]) {
        clearTimeout(edgeTimersRef.current[edgeId]);
      }
      edgeTimersRef.current[edgeId] = setTimeout(() => {
        setSnapshot((prev) => {
          const existing = prev.edgeStates[edgeId];
          if (!existing) return prev;
          return {
            ...prev,
            edgeStates: {
              ...prev.edgeStates,
              [edgeId]: { ...existing, isActive: false },
            },
          };
        });
        delete edgeTimersRef.current[edgeId];
      }, GLOW_DURATION_MS);
    },
    []
  );

  const setActiveGraphId = useCallback((graphId: string) => {
    setSnapshot((prev) => ({
      ...prev,
      graphId,
    }));
  }, []);

  const setLifecycleStatus = useCallback((lifecycleStatus: PipelineLifecycleStatus) => {
    setSnapshot((prev) => ({
      ...prev,
      lifecycleStatus,
    }));
  }, []);

  const clearExecutionState = useCallback(() => {
    Object.values(glowTimersRef.current).forEach(clearTimeout);
    Object.values(edgeTimersRef.current).forEach(clearTimeout);
    glowTimersRef.current = {};
    edgeTimersRef.current = {};
    setSnapshot((prev) => createInitialExecutionSnapshot(prev.graphId));
  }, []);

  const getNodeStatus = useCallback(
    (nodeId: string): NodeExecutionStatus => {
      return snapshot.nodeStates[nodeId]?.status ?? 'idle';
    },
    [snapshot.nodeStates]
  );

  // Subscribe to WebSocket node:execution trace events
  useEffect(() => {
    const unsubscribe = subscribeNodeExecution((event) => {
      recordNodeExecution(event);
    });

    return () => {
      unsubscribe();
      Object.values(glowTimersRef.current).forEach(clearTimeout);
      Object.values(edgeTimersRef.current).forEach(clearTimeout);
    };
  }, [subscribeNodeExecution, recordNodeExecution]);

  return (
    <ExecutionContext.Provider
      value={{
        snapshot,
        nodeStates: snapshot.nodeStates,
        edgeStates: snapshot.edgeStates,
        activeGraphId: snapshot.graphId,
        lifecycleStatus: snapshot.lifecycleStatus,
        setActiveGraphId,
        setLifecycleStatus,
        recordNodeExecution,
        markEdgeActive,
        clearExecutionState,
        getNodeStatus,
      }}
    >
      {children}
    </ExecutionContext.Provider>
  );
};

export const useExecution = (): ExecutionContextValue => {
  const context = useContext(ExecutionContext);
  if (!context) {
    throw new Error('useExecution must be used within an ExecutionProvider');
  }
  return context;
};
