import type { NodeExecutionEvent } from './index';

export type { NodeExecutionEvent };

/**
 * Execution status of an individual node on the React Flow canvas
 */
export type NodeExecutionStatus =
  | 'idle'
  | 'active'
  | 'success'
  | 'filtered'
  | 'alert'
  | 'error';

/**
 * Overall lifecycle state of a compiled reactive pipeline
 */
export type PipelineLifecycleStatus =
  | 'idle'
  | 'active'
  | 'paused'
  | 'stopped'
  | 'error';

/**
 * Per-node real-time execution trace state
 */
export interface NodeExecutionState {
  nodeId: string;
  nodeType: string;
  deviceId?: string;
  status: NodeExecutionStatus;
  inputValue?: unknown;
  outputValue?: unknown;
  executionTimeMs: number;
  lastExecutedAt: string;
  executionCount: number;
  isGlowing: boolean;
  errorMessage?: string;
}

/**
 * Per-edge traversal animation state
 */
export interface EdgeExecutionState {
  edgeId: string;
  sourceNodeId: string;
  targetNodeId: string;
  isActive: boolean;
  lastTraversedAt: string;
  packetCount: number;
}

/**
 * Complete execution snapshot for an active pipeline graph
 */
export interface PipelineExecutionSnapshot {
  graphId: string;
  lifecycleStatus: PipelineLifecycleStatus;
  nodeStates: Record<string, NodeExecutionState>;
  edgeStates: Record<string, EdgeExecutionState>;
  totalExecutions: number;
  alertCount: number;
  errorCount: number;
  lastUpdatedAt: string | null;
}

/**
 * Shared React Context contract for pipeline execution feedback
 */
export interface ExecutionContextValue {
  snapshot: PipelineExecutionSnapshot;
  nodeStates: Record<string, NodeExecutionState>;
  edgeStates: Record<string, EdgeExecutionState>;
  activeGraphId: string;
  lifecycleStatus: PipelineLifecycleStatus;
  setActiveGraphId: (graphId: string) => void;
  setLifecycleStatus: (status: PipelineLifecycleStatus) => void;
  recordNodeExecution: (event: NodeExecutionEvent) => void;
  markEdgeActive: (edgeId: string, sourceNodeId: string, targetNodeId: string) => void;
  clearExecutionState: () => void;
  getNodeStatus: (nodeId: string) => NodeExecutionStatus;
}
