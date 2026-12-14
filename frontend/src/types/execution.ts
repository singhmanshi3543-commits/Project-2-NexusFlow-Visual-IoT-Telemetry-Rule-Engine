import type { Node, Edge } from '@xyflow/react';
import type { NodeExecutionEvent } from './index';

/**
 * Raw execution status values emitted by backend ExecutionContext / streamOperators.
 */
export type BackendNodeExecutionStatus = NodeExecutionEvent['status'];

/**
 * Normalized frontend node execution lifecycle states used for canvas visualization.
 */
export type NodeExecutionStatus =
  | 'pending'
  | 'running'
  | 'success'
  | 'filtered'
  | 'alert'
  | 'failed';

/**
 * Pipeline-level execution lifecycle states.
 */
export type PipelineExecutionStatus =
  | 'idle'
  | 'compiling'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'stopped';

/**
 * Connection edge visual execution states.
 */
export type EdgeExecutionStatus =
  | 'idle'
  | 'active'
  | 'alert'
  | 'filtered'
  | 'failed';

/**
 * Backend WebSocket payload for 'graph:activated' and 'graph:status'.
 */
export interface GraphStatusEvent {
  graphId: string;
  status: 'active' | 'paused' | 'stopped';
  name?: string;
  timestamp?: string;
}

/**
 * Backend WebSocket payload for 'rule:matched'.
 */
export interface RuleMatchedEvent {
  graphId: string;
  nodeId: string;
  deviceId: string;
  value: number;
  threshold: number;
  operator: string;
  timestamp: string;
}

/**
 * Per-node execution snapshot derived from NodeExecutionEvent.
 */
export interface NodeExecutionState {
  nodeId: string;
  graphId: string;
  nodeType: string;
  deviceId: string;
  status: NodeExecutionStatus;
  backendStatus: BackendNodeExecutionStatus | null;
  inputValue?: unknown;
  outputValue?: unknown;
  executionTimeMs: number;
  timestamp: string | null;
  isRecent: boolean;
  errorMessage?: string;
}

/**
 * Per-edge execution snapshot derived from connected source and target nodes.
 */
export interface EdgeExecutionState {
  edgeId: string;
  source: string;
  target: string;
  status: EdgeExecutionStatus;
  isAnimated: boolean;
  lastTriggeredAt: string | null;
}

/**
 * Structured pipeline/compilation error surfaced in the studio UI.
 */
export interface PipelineExecutionError {
  title: string;
  message: string;
  details?: string[];
  nodeId?: string;
  timestamp: string;
}

/**
 * Aggregate execution state for a compiled pipeline graph.
 */
export interface PipelineExecutionState {
  graphId: string;
  status: PipelineExecutionStatus;
  nodeStates: Record<string, NodeExecutionState>;
  edgeStates: Record<string, EdgeExecutionState>;
  activeNodeIds: string[];
  completedNodeIds: string[];
  alertNodeIds: string[];
  failedNodeIds: string[];
  processedCount: number;
  matchedCount: number;
  errorCount: number;
  lastExecutedAt: string | null;
  error: PipelineExecutionError | null;
}

export interface UseExecutionStateOptions {
  graphId: string;
  nodes: Node[];
  edges: Edge[];
  initialPipelineStatus?: 'idle' | 'active' | 'paused';
  recentWindowMs?: number;
}
