import React, {
  useState,
  useCallback,
  useRef,
  useMemo,
  useEffect,
  createContext,
  useContext,
} from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  applyNodeChanges,
  applyEdgeChanges,
  Connection,
  Edge,
  Node,
  NodeChange,
  EdgeChange,
  NodeProps,
  NodeTypes,
  BackgroundVariant,
  MarkerType,
  Panel,
} from '@xyflow/react';
import {
  Play,
  Pause,
  Square,
  Save,
  CheckCircle,
  Activity,
  Sparkles,
  RotateCcw,
  PanelLeft,
} from 'lucide-react';

import { customNodeTypes } from '../nodes';
import { NodePalette } from './NodePalette';
import { NodeConfigInspector } from './NodeConfigInspector';
import { api } from '../services/api';
import { VisualGraphDefinition } from '../types';
import { NodeExecutionState } from '../types/execution';
import { useExecutionState } from '../hooks/useExecutionState';
import { useWebSocket } from '../contexts/WebSocketContext';
import { ConnectionStatus } from '../components/common/ConnectionStatus';
import { ErrorMessage, ErrorSeverity } from '../components/common/ErrorMessage';
import '../styles/ExecutionNodes.css';
import '../styles/ExecutionEdges.css';

const NodeExecutionContext = createContext<Record<string, NodeExecutionState>>({});

function formatDurationCompact(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '--';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function formatOutputPreview(val: unknown): string | null {
  if (val === undefined || val === null) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val.toFixed(1) : null;
  if (typeof val === 'string') return val.length > 18 ? `${val.slice(0, 18)}…` : val;
  if (typeof val === 'object' && 'conditionMet' in (val as Record<string, unknown>)) {
    return (val as { conditionMet?: boolean }).conditionMet ? 'MATCH' : 'PASS';
  }
  return null;
}

function wrapWithExecutionOverlay(
  Component: React.ComponentType<any>
): React.ComponentType<NodeProps> {
  const WrappedNode: React.FC<NodeProps> = (props) => {
    const nodeStates = useContext(NodeExecutionContext);
    const execState = nodeStates[props.id];
    const status = execState?.status ?? 'pending';
    const hasExecuted = Boolean(execState?.hasExecuted);
    const durationText = hasExecuted
      ? formatDurationCompact(execState?.lastDurationMs ?? execState?.executionTimeMs)
      : null;
    const outputPreview = hasExecuted ? formatOutputPreview(execState?.outputValue) : null;

    const tooltip = [
      `Node: ${String((props.data as Record<string, unknown>)?.label || props.type || props.id)}`,
      `Status: ${status.toUpperCase()}`,
      hasExecuted ? `Duration: ${durationText}` : null,
      outputPreview ? `Output: ${outputPreview}` : null,
      execState?.executionCount ? `Runs: ${execState.executionCount}` : null,
      execState?.timestamp
        ? `Updated: ${new Date(execState.timestamp).toLocaleTimeString()}`
        : null,
    ]
      .filter(Boolean)
      .join(' | ');

    return (
      <div
        className={`nf-node-exec-shell ${props.selected ? 'nf-node-exec-shell--selected' : ''}`.trim()}
        title={tooltip}
        data-exec-status={status}
      >
        <span className="sr-only">
          Node execution status: {status}
          {durationText ? `, duration ${durationText}` : ''}
          {outputPreview ? `, output ${outputPreview}` : ''}
        </span>
        <Component {...props} />
        {hasExecuted && (
          <div className={`nf-node-exec-meta nf-node-exec-meta--${status}`}>
            <span className="nf-node-exec-duration">{durationText}</span>
            {outputPreview && (
              <span className="nf-node-exec-output">{outputPreview}</span>
            )}
            <span className="nf-node-exec-count">#{execState.executionCount}</span>
          </div>
        )}
      </div>
    );
  };

  WrappedNode.displayName = `WithExec(${Component.displayName || Component.name || 'Node'})`;
  return WrappedNode;
}

const INITIAL_NODES: Node[] = [
  {
    id: 'source-1',
    type: 'turbineSensor',
    position: { x: 50, y: 120 },
    data: { deviceId: 'TURBINE-001', metric: 'temperature', label: 'Turbine Temp Stream' },
  },
  {
    id: 'avg-1',
    type: 'movingAverage',
    position: { x: 320, y: 120 },
    data: { windowSize: 3, label: '3-Packet Rolling Mean' },
  },
  {
    id: 'thresh-1',
    type: 'thresholdComparison',
    position: { x: 580, y: 120 },
    data: { operator: '>', threshold: 75, label: 'Threshold (> 75°C)' },
  },
  {
    id: 'sms-1',
    type: 'smsAlert',
    position: { x: 840, y: 60 },
    data: { recipient: '+1 (555) 019-2834', cooldownSeconds: 20 },
  },
  {
    id: 'alert-1',
    type: 'dashboardAlert',
    position: { x: 840, y: 220 },
    data: { severity: 'critical', message: 'Turbine Overheat Moving Average Breach!', cooldownSeconds: 20 },
  },
];

const INITIAL_EDGES: Edge[] = [
  { id: 'e1-2', source: 'source-1', target: 'avg-1' },
  { id: 'e2-3', source: 'avg-1', target: 'thresh-1' },
  { id: 'e3-4', source: 'thresh-1', target: 'sms-1' },
  { id: 'e3-5', source: 'thresh-1', target: 'alert-1' },
];

export interface VisualGraphBuilderProps {
  onInspectDevice?: (deviceId: string) => void;
}

export const VisualGraphBuilder: React.FC<VisualGraphBuilderProps> = ({
  onInspectDevice,
}) => {
  const [nodes, setNodes] = useState<Node[]>(INITIAL_NODES);
  const [edges, setEdges] = useState<Edge[]>(INITIAL_EDGES);
  const [selectedNode, setSelectedNode] = useState<Node | null>(null);
  const [graphId, setGraphId] = useState<string>('graph-turbine-safety');
  const [graphName, setGraphName] = useState<string>('Turbine Thermal Moving Average Safety Pipeline');

  // Validation & Error feedback state
  const [validationResult, setValidationResult] = useState<{
    isValid: boolean;
    errors: string[];
    warnings: string[];
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [showEdgeLabels, setShowEdgeLabels] = useState<boolean>(true);
  const [animateEdges, setAnimateEdges] = useState<boolean>(true);
  const [isPaletteOpen, setIsPaletteOpen] = useState<boolean>(false);
  const [actionError, setActionError] = useState<{
    title: string;
    message: string;
    details?: string[];
    retryAction?: () => void;
  } | null>(null);

  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showTransientStatus = useCallback((msg: string, durationMs = 3500) => {
    setStatusMessage(msg);
    if (statusTimerRef.current !== null) {
      clearTimeout(statusTimerRef.current);
    }
    statusTimerRef.current = setTimeout(() => {
      statusTimerRef.current = null;
      setStatusMessage(null);
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) {
        clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  const {
    executionState,
    pipelineStatus,
    nodeStates,
    edgeStates,
    executionDurationMs,
    error: runtimeError,
    setCompiling,
    setRunning,
    setPaused,
    setStopped,
    setFailed,
    clearError,
    resetExecution,
  } = useExecutionState({
    graphId,
    nodes,
    edges,
  });

  const wrappedNodeTypes = useMemo<NodeTypes>(() => {
    const entries = Object.entries(customNodeTypes).map(([key, Comp]) => [
      key,
      wrapWithExecutionOverlay(Comp),
    ]);
    return Object.fromEntries(entries);
  }, []);

  const progressPercentage = useMemo(() => {
    if (nodes.length === 0) return 0;
    return Math.round((executionState.executedNodeIds.length / nodes.length) * 100);
  }, [nodes.length, executionState.executedNodeIds.length]);

  const onNodesChange = useCallback(
    (changes: NodeChange[]) => setNodes((nds) => applyNodeChanges(changes, nds)),
    []
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => setEdges((eds) => applyEdgeChanges(changes, eds)),
    []
  );

  const onConnect = useCallback(
    (params: Connection) => setEdges((eds) => addEdge({
      ...params,
    }, eds)),
    []
  );

  const onNodeClick = useCallback((_event: React.MouseEvent, node: Node) => {
    setSelectedNode(node);
  }, []);

  const onPaneClick = useCallback(() => {
    setSelectedNode(null);
  }, []);

  // Drag and drop from palette onto canvas
  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();

      const type = event.dataTransfer.getData('application/reactflow');
      if (!type || !reactFlowWrapper.current) return;

      const reactFlowBounds = reactFlowWrapper.current.getBoundingClientRect();
      const position = {
        x: event.clientX - reactFlowBounds.left - 80,
        y: event.clientY - reactFlowBounds.top - 20,
      };

      const newNodeId = `node-${Date.now()}`;
      const newNode: Node = {
        id: newNodeId,
        type,
        position,
        data: { label: `${type} node` },
      };

      setNodes((nds) => nds.concat(newNode));
      setSelectedNode(newNode);
    },
    []
  );

  const handleUpdateNodeData = (nodeId: string, newData: Record<string, unknown>) => {
    setNodes((nds) =>
      nds.map((n) => {
        if (n.id === nodeId) {
          const updated = { ...n, data: newData };
          setSelectedNode(updated);
          return updated;
        }
        return n;
      })
    );
  };

  const handleDeleteNode = (nodeId: string) => {
    setNodes((nds) => nds.filter((n) => n.id !== nodeId));
    setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
    if (selectedNode?.id === nodeId) setSelectedNode(null);
  };

  const handleDuplicateNode = (node: Node) => {
    const newId = `node-${Date.now()}`;
    const clone: Node = {
      ...node,
      id: newId,
      position: { x: node.position.x + 30, y: node.position.y + 30 },
      data: { ...node.data },
    };
    setNodes((nds) => nds.concat(clone));
    setSelectedNode(clone);
  };

  const handleSaveGraph = async () => {
    try {
      setActionError(null);
      setStatusMessage('Saving graph to MongoDB...');
      const graphDef: Partial<VisualGraphDefinition> = {
        id: graphId,
        name: graphName,
        nodes,
        edges,
        isActive: pipelineStatus === 'running',
      };
      const res = await api.createGraph(graphDef);
      setValidationResult(res.validation);
      showTransientStatus('Graph successfully saved to database.', 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save graph';
      setStatusMessage(null);
      setActionError({
        title: 'Failed to Save Pipeline Graph',
        message: msg,
        retryAction: () => void handleSaveGraph(),
      });
    }
  };

  const handleCompileGraph = async () => {
    try {
      setActionError(null);
      setCompiling();
      setStatusMessage('Validating and compiling graph DAG into RxJS pipeline...');
      const res = await api.compileGraph(graphId, { id: graphId, name: graphName, nodes, edges });
      setValidationResult(res.validation);
      if (pipelineStatus === 'compiling') {
        setStopped();
      }
      showTransientStatus(
        '✓ Graph compiled successfully. No structural or acyclic errors found.',
        4000
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Graph compilation failed';
      setStatusMessage(null);
      setValidationResult({
        isValid: false,
        errors: [msg],
        warnings: [],
      });
      setFailed('Graph Compilation Failed', msg);
    }
  };

  const handleActivatePipeline = async () => {
    try {
      setActionError(null);
      setCompiling();
      await api.createGraph({ id: graphId, name: graphName, nodes, edges, isActive: true });
      await api.activateGraph(graphId);
      setRunning();
      showTransientStatus(
        `⚡ Pipeline "${graphName}" is LIVE and executing incoming telemetry streams.`,
        4000
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Activation failed';
      setStatusMessage(null);
      setFailed('Pipeline Activation Failed', msg);
      setActionError({
        title: 'Pipeline Activation Failed',
        message: msg,
        retryAction: () => void handleActivatePipeline(),
      });
    }
  };

  const handlePausePipeline = async () => {
    try {
      setActionError(null);
      await api.pauseGraph(graphId);
      setPaused();
      showTransientStatus('Pipeline execution paused.', 2500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to pause pipeline';
      setActionError({
        title: 'Failed to Pause Pipeline',
        message: msg,
        retryAction: () => void handlePausePipeline(),
      });
    }
  };

  const handleResumePipeline = async () => {
    try {
      setActionError(null);
      await api.resumeGraph(graphId);
      setRunning();
      showTransientStatus('Pipeline execution resumed.', 2500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to resume pipeline';
      setActionError({
        title: 'Failed to Resume Pipeline',
        message: msg,
        retryAction: () => void handleResumePipeline(),
      });
    }
  };

  const handleStopPipeline = async () => {
    try {
      setActionError(null);
      await api.stopGraph(graphId);
      setStopped();
      showTransientStatus(
        'Pipeline stopped and detached from telemetry ingestion.',
        2500
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to stop pipeline';
      setActionError({
        title: 'Failed to Stop Pipeline',
        message: msg,
        retryAction: () => void handleStopPipeline(),
      });
    }
  };

  const handleLoadPreset = (preset: 'turbine' | 'humidity' | 'energy') => {
    if (preset === 'turbine') {
      setGraphId('graph-turbine-safety');
      setGraphName('Turbine Thermal Moving Average Safety Pipeline');
      setNodes(INITIAL_NODES);
      setEdges(INITIAL_EDGES);
    } else if (preset === 'humidity') {
      setGraphId('graph-humidity-cleanroom');
      setGraphName('Cleanroom Relative Humidity Webhook Pipeline');
      setNodes([
        { id: 'src-hum', type: 'humiditySensor', position: { x: 60, y: 150 }, data: { deviceId: 'HUM-002', metric: 'humidity' } },
        { id: 'thresh-hum', type: 'thresholdComparison', position: { x: 380, y: 150 }, data: { operator: '<', threshold: 25 } },
        { id: 'wh-hum', type: 'webhook', position: { x: 700, y: 150 }, data: { url: 'http://127.0.0.1:8000/api/mock-webhook-receiver' } },
      ]);
      setEdges([
        { id: 'e-h1', source: 'src-hum', target: 'thresh-hum' },
        { id: 'e-h2', source: 'thresh-hum', target: 'wh-hum' },
      ]);
    } else if (preset === 'energy') {
      setGraphId('graph-energy-feeder');
      setGraphName('Facility Main Feeder Surge Audit Pipeline');
      setNodes([
        { id: 'src-eng', type: 'energySensor', position: { x: 60, y: 150 }, data: { deviceId: 'ENG-003', metric: 'energy' } },
        { id: 'thresh-eng', type: 'thresholdComparison', position: { x: 380, y: 150 }, data: { operator: '>', threshold: 120 } },
        { id: 'log-eng', type: 'logEvent', position: { x: 700, y: 90 }, data: { logLevel: 'WARN' } },
        { id: 'sms-eng', type: 'smsAlert', position: { x: 700, y: 220 }, data: { recipient: '+1 (555) 998-1122' } },
      ]);
      setEdges([
        { id: 'e-e1', source: 'src-eng', target: 'thresh-eng' },
        { id: 'e-e2', source: 'thresh-eng', target: 'log-eng' },
        { id: 'e-e3', source: 'thresh-eng', target: 'sms-eng' },
      ]);
    }
    resetExecution();
    setValidationResult(null);
    setActionError(null);
  };

  // Apply execution state classes dynamically without mutating underlying React Flow node state
  const renderedNodes = useMemo<Node[]>(() => {
    return nodes.map((node) => {
      const state = nodeStates[node.id];
      const execStatus = state?.status ?? 'pending';
      const executedClass = state?.hasExecuted ? 'nf-exec-node--executed' : '';
      const nodeLabel = String(node.data?.label || node.type || node.id);
      const timingNote = state?.hasExecuted ? `, ${state.executionTimeMs}ms` : '';
      return {
        ...node,
        className: `nf-exec-node nf-exec-node--${execStatus} ${executedClass}`.trim(),
        ariaLabel: `${nodeLabel} (${execStatus}${timingNote})`,
      };
    });
  }, [nodes, nodeStates]);

  // Apply execution-aware edge classes, directional markers, labels, and animation dynamically
  const renderedEdges = useMemo<Edge[]>(() => {
    const markerColorMap: Record<string, string> = {
      active: '#06B6D4',
      completed: '#22C55E',
      alert: '#F59E0B',
      failed: '#EF4444',
      filtered: '#64748B',
      idle: '#475569',
    };

    const dynamicLabelMap: Record<string, string | undefined> = {
      active: 'FLOWING',
      completed: 'DONE',
      alert: 'ALERT',
      failed: 'ERROR',
      filtered: 'FILTERED',
      idle: undefined,
    };

    return edges.map((edge) => {
      const state = edgeStates[edge.id];
      const edgeStatus = state?.status ?? 'idle';
      const isAnimated = animateEdges && (state?.isAnimated ?? false);
      const markerColor = markerColorMap[edgeStatus] ?? '#475569';
      const dynamicLabel = showEdgeLabels
        ? (typeof edge.label === 'string' && edge.label.trim() !== ''
            ? edge.label
            : dynamicLabelMap[edgeStatus])
        : edge.label;

      return {
        ...edge,
        animated: isAnimated,
        interactionWidth: 24,
        label: dynamicLabel,
        labelBgPadding: [6, 3] as [number, number],
        labelBgBorderRadius: 6,
        className: `nf-exec-edge nf-exec-edge--${edgeStatus}`,
        ariaLabel: `Connection from ${edge.source} to ${edge.target} (${edgeStatus})`,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: markerColor,
          width: edgeStatus === 'active' || edgeStatus === 'alert' ? 18 : 16,
          height: edgeStatus === 'active' || edgeStatus === 'alert' ? 18 : 16,
        },
      };
    });
  }, [edges, edgeStates, showEdgeLabels, animateEdges]);

  const { latestReadings } = useWebSocket();

  const selectedSourceReading = useMemo(() => {
    if (!selectedNode) return null;
    const devId =
      typeof selectedNode.data?.deviceId === 'string'
        ? selectedNode.data.deviceId
        : null;
    if (!devId) return null;
    return latestReadings[devId] ?? null;
  }, [selectedNode, latestReadings]);

  const activeEdgeCount = useMemo(
    () => Object.values(edgeStates).filter((s) => s.status === 'active' || s.status === 'alert').length,
    [edgeStates]
  );

  const handleInspectSelectedDevice = useCallback(
    (deviceId: string) => {
      if (onInspectDevice) {
        onInspectDevice(deviceId);
        return;
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent<{ deviceId: string }>('nexusflow:navigate-telemetry', {
            detail: { deviceId },
          })
        );
      }
    },
    [onInspectDevice]
  );

  const activeErrorBanner: {
    title: string;
    message: string;
    severity: ErrorSeverity;
    details?: string[];
    timestamp?: string;
    retryAction?: () => void;
  } | null = actionError
    ? { ...actionError, severity: 'error' }
    : validationResult && !validationResult.isValid
    ? {
        title: 'Pipeline Validation Error',
        message: 'Resolve the structural or configuration errors below before activating.',
        severity: 'warning',
        details: validationResult.errors,
      }
    : runtimeError
    ? {
        title: runtimeError.title,
        message: runtimeError.message,
        severity: 'critical',
        details: runtimeError.details,
        timestamp: runtimeError.timestamp,
      }
    : null;

  const badgeStatusClass =
    pipelineStatus === 'running'
      ? 'bg-emerald-950 text-emerald-400 border-emerald-800'
      : pipelineStatus === 'paused'
      ? 'bg-amber-950 text-amber-400 border-amber-800'
      : pipelineStatus === 'failed'
      ? 'bg-rose-950 text-rose-400 border-rose-800'
      : pipelineStatus === 'compiling'
      ? 'bg-cyan-950 text-cyan-400 border-cyan-800'
      : 'bg-slate-800 text-slate-400 border-slate-700';

  return (
    <div className="flex flex-col min-h-[540px] h-[calc(100vh-140px)] w-full rounded-2xl border border-slate-800 bg-nexus-bg overflow-hidden shadow-2xl">
      {/* Top Professional Toolbar */}
      <div className="bg-nexus-card/95 backdrop-blur-md border-b border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 select-none">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2 rounded-xl bg-cyan-950/60 border border-cyan-800/60 text-cyan-400 shrink-0">
            <Activity className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <input
              type="text"
              value={graphName}
              onChange={(e) => setGraphName(e.target.value)}
              aria-label="Pipeline name"
              className="bg-transparent font-bold text-sm text-slate-100 hover:bg-slate-800/60 focus:bg-slate-900 border border-transparent focus:border-cyan-500 rounded px-1.5 py-0.5 focus:outline-none transition-colors w-full max-w-xs sm:max-w-sm"
            />
            <div className="flex items-center gap-2 text-[10px] text-slate-400">
              <span className="font-mono text-cyan-400">{graphId}</span>
              <span>•</span>
              <span className={`px-1.5 py-0.5 rounded font-bold uppercase tracking-wider border ${badgeStatusClass}`}>
                {pipelineStatus}
              </span>
              {executionState.processedCount > 0 && (
                <>
                  <span>•</span>
                  <span className="font-mono text-slate-300">
                    {executionState.processedCount} events
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPaletteOpen((prev) => !prev)}
            className="lg:hidden flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-colors"
          >
            <PanelLeft className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            <span>{isPaletteOpen ? 'Hide Nodes' : 'Nodes'}</span>
          </button>

          <ConnectionStatus compact />

          {/* Preset templates */}
          <select
            aria-label="Load pipeline preset"
            onChange={(e) => handleLoadPreset(e.target.value as 'turbine' | 'humidity' | 'energy')}
            className="bg-slate-900 border border-slate-700 text-slate-300 text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-cyan-500 max-w-full sm:max-w-[230px]"
            defaultValue="turbine"
          >
            <option value="turbine">Preset: Turbine Overheat Moving Avg</option>
            <option value="humidity">Preset: Cleanroom Humidity Webhook</option>
            <option value="energy">Preset: Energy Surge Audit & SMS</option>
          </select>

          <button
            type="button"
            onClick={handleSaveGraph}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-colors"
          >
            <Save className="w-3.5 h-3.5 text-slate-300" />
            <span>Save</span>
          </button>

          <button
            type="button"
            onClick={handleCompileGraph}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-950/70 hover:bg-indigo-900/80 text-indigo-300 text-xs font-semibold border border-indigo-800/60 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            <span>Validate & Compile</span>
          </button>

          {executionState.executedNodeIds.length > 0 && pipelineStatus !== 'running' && (
            <button
              type="button"
              onClick={resetExecution}
              title="Reset execution highlights"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}

          {pipelineStatus === 'running' ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePausePipeline}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-950/70 hover:bg-amber-900/80 text-amber-300 text-xs font-semibold border border-amber-800/60 transition-colors"
              >
                <Pause className="w-3.5 h-3.5 fill-current" />
                <span>Pause</span>
              </button>
              <button
                type="button"
                onClick={handleStopPipeline}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 text-rose-300 text-xs font-semibold border border-rose-800/60 transition-colors"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
            </div>
          ) : pipelineStatus === 'paused' ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleResumePipeline}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-950/70 hover:bg-emerald-900/80 text-emerald-300 text-xs font-semibold border border-emerald-800/60 transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Resume</span>
              </button>
              <button
                type="button"
                onClick={handleStopPipeline}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 text-rose-300 text-xs font-semibold border border-rose-800/60 transition-colors"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleActivatePipeline}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-bold shadow-lg shadow-cyan-900/40 glow-cyan transition-all"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Activate Live Pipeline</span>
            </button>
          )}
        </div>
      </div>

      {/* Real-time Error & Status Feedback */}
      {activeErrorBanner && (
        <div className="px-4 py-2 border-b border-slate-800 bg-slate-950/70">
            <ErrorMessage
              compact
              collapsibleDetails
              severity={activeErrorBanner.severity}
              source="Visual Flow Studio"
              title={activeErrorBanner.title}
              message={activeErrorBanner.message}
              details={activeErrorBanner.details}
              timestamp={activeErrorBanner.timestamp}
              onRetry={activeErrorBanner.retryAction}
              onDismiss={() => {
                setActionError(null);
                setValidationResult(null);
                clearError();
              }}
            />
        </div>
      )}

      {statusMessage && !activeErrorBanner && (
        <div className="px-4 py-2 text-xs flex items-center justify-between border-b bg-cyan-950/70 border-cyan-800 text-cyan-200">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>{statusMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-xs opacity-75 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Workspace Body */}
      <div className="flex-1 flex overflow-hidden relative" ref={reactFlowWrapper}>
        {/* Left Palette (responsive drawer on <lg, persistent sidebar on lg+) */}
        <div
          className={`${
            isPaletteOpen
              ? 'absolute inset-y-0 left-0 z-20 block shadow-2xl'
              : 'hidden'
          } lg:static lg:block h-full`}
        >
          <NodePalette />
        </div>

        {/* Center React Flow Canvas */}
        <div
          className="flex-1 h-full w-full relative"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && selectedNode) {
              setSelectedNode(null);
            }
          }}
        >
          {nodes.length === 0 && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-6 text-center pointer-events-none">
              <div className="pointer-events-auto bg-nexus-card/95 border border-slate-700 rounded-2xl p-6 max-w-sm shadow-2xl space-y-3">
                <h3 className="text-sm font-bold text-white">Pipeline Canvas is Empty</h3>
                <p className="text-xs text-slate-400">
                  Drag sensors, math operators, and actions from the Node Library or load a starter preset.
                </p>
                <button
                  type="button"
                  onClick={() => handleLoadPreset('turbine')}
                  className="px-4 py-2 rounded-lg text-xs font-bold bg-cyan-600 hover:bg-cyan-500 text-white transition-colors"
                >
                  Load Turbine Preset
                </button>
              </div>
            </div>
          )}
          <NodeExecutionContext.Provider value={nodeStates}>
            <ReactFlow
              nodes={renderedNodes}
              edges={renderedEdges}
              nodeTypes={wrappedNodeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={onNodeClick}
              onPaneClick={onPaneClick}
              onDragOver={onDragOver}
              onDrop={onDrop}
              fitView
              className="bg-[#0B1120]"
            >
              <Background color="#1E293B" gap={20} size={1.5} variant={BackgroundVariant.Dots} />
              <Controls className="!bg-slate-900 !border-slate-700 !text-slate-100" />
              <MiniMap
                className="!bg-slate-950 !border-slate-800"
                nodeColor={(n) => {
                  const execStatus = nodeStates[n.id]?.status;
                  if (execStatus === 'failed') return '#EF4444';
                  if (execStatus === 'alert') return '#F59E0B';
                  if (execStatus === 'running') return '#06B6D4';
                  if (execStatus === 'success') return '#22C55E';
                  if (n.type?.includes('Sensor') || n.type === 'dataSource') return '#06B6D4';
                  if (n.type?.includes('Alert') || n.type === 'webhook') return '#EF4444';
                  return '#6366F1';
                }}
              />
              <Panel
                position="top-left"
                className="bg-slate-900/90 backdrop-blur-md px-3 py-2 rounded-xl border border-slate-700/80 text-[10px] text-slate-300 flex flex-col gap-1.5"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-cyan-400" />
                    Running: <strong className="font-mono">{executionState.activeNodeIds.length}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    Success: <strong className="font-mono">{executionState.completedNodeIds.length}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    Alert: <strong className="font-mono">{executionState.alertNodeIds.length}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-rose-400" />
                    Failed: <strong className="font-mono">{executionState.failedNodeIds.length}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <span className="w-2 h-2 rounded-full bg-slate-500" />
                    Pending:{' '}
                    <strong className="font-mono">
                      {Math.max(0, nodes.length - executionState.executedNodeIds.length)}
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[10px] text-slate-400">
                  <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden min-w-[90px]">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-500 to-emerald-500 transition-all duration-300"
                      style={{ width: `${progressPercentage}%` }}
                    />
                  </div>
                  <span className="font-mono text-slate-300">
                    {progressPercentage}% ({executionState.executedNodeIds.length}/{nodes.length})
                  </span>
                  {executionDurationMs !== null && (
                    <span className="font-mono text-cyan-300">
                      • {formatDurationCompact(executionDurationMs)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowEdgeLabels((prev) => !prev)}
                    className={`ml-auto px-1.5 py-0.5 rounded border text-[9px] font-semibold transition-colors ${
                      showEdgeLabels
                        ? 'bg-cyan-950/70 border-cyan-700/70 text-cyan-300'
                        : 'bg-slate-800 border-slate-700 text-slate-400'
                    }`}
                  >
                    {showEdgeLabels ? 'Labels: ON' : 'Labels: OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAnimateEdges((prev) => !prev)}
                    className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold transition-colors ${
                      animateEdges
                        ? 'bg-emerald-950/70 border-emerald-700/70 text-emerald-300'
                        : 'bg-slate-800 border-slate-700 text-slate-400'
                    }`}
                  >
                    {animateEdges ? 'Motion: ON' : 'Motion: OFF'}
                  </button>
                </div>
              </Panel>
              <Panel position="bottom-center" className="bg-slate-900/90 backdrop-blur-md px-3 py-1 rounded-full border border-slate-700 text-[11px] text-slate-400 flex flex-wrap items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full ${
                    pipelineStatus === 'running'
                      ? 'bg-emerald-400 animate-pulse-dot'
                      : pipelineStatus === 'failed'
                      ? 'bg-rose-400'
                      : 'bg-cyan-400'
                  }`}
                />
                <span>
                  Reactive Stream Graph Engine • {nodes.length} Nodes • {edges.length} Edges
                </span>
                {activeEdgeCount > 0 && (
                  <span className="text-cyan-300 font-mono">
                    • {activeEdgeCount} flowing
                  </span>
                )}
                {executionState.activeNodeIds.length > 0 && (
                  <span className="text-cyan-400 font-mono">
                    • {executionState.activeNodeIds.length} active
                  </span>
                )}
                {executionState.alertNodeIds.length > 0 && (
                  <span className="text-amber-400 font-mono">
                    • {executionState.alertNodeIds.length} alert
                  </span>
                )}
                {executionState.failedNodeIds.length > 0 && (
                  <span className="text-rose-400 font-mono">
                    • {executionState.failedNodeIds.length} failed
                  </span>
                )}
                {selectedSourceReading && (
                  <button
                    type="button"
                    onClick={() => handleInspectSelectedDevice(selectedSourceReading.device_id)}
                    title="Inspect this sensor in Live Telemetry Dashboard"
                    className="text-emerald-300 hover:text-emerald-200 font-mono underline decoration-emerald-500/50 underline-offset-2"
                  >
                    • Inspect {selectedSourceReading.device_id}:{' '}
                    {selectedSourceReading.temperature.toFixed(1)}°C
                  </button>
                )}
              </Panel>
            </ReactFlow>
          </NodeExecutionContext.Provider>
        </div>

        {/* Right Configuration Drawer */}
        <NodeConfigInspector
          selectedNode={selectedNode}
          onUpdateNodeData={handleUpdateNodeData}
          onDeleteNode={handleDeleteNode}
          onDuplicateNode={handleDuplicateNode}
          onClose={() => setSelectedNode(null)}
        />
      </div>
    </div>
  );
};
