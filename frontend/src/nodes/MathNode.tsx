import React, { useEffect, useState } from 'react';
import { Handle, Position } from '@xyflow/react';
import { Calculator, TrendingUp, Sliders, ArrowDownUp, CheckCircle, AlertTriangle, Filter, CircleDot } from 'lucide-react';
import { useWebSocket } from '../contexts/WebSocketContext';
import type { NodeExecutionStatus } from '../types/execution';

interface NodeData {
  operand?: number;
  windowSize?: number;
  operator?: string;
  threshold?: number;
  label?: string;
}

const MATH_STATUS_STYLES: Record<NodeExecutionStatus, string> = {
  idle: 'bg-slate-900/70 text-slate-400 border-slate-800',
  active: 'bg-indigo-950/60 text-indigo-300 border-indigo-700/60',
  success: 'bg-emerald-950/60 text-emerald-300 border-emerald-700/60',
  filtered: 'bg-amber-950/40 text-amber-300 border-amber-700/40',
  alert: 'bg-rose-950/60 text-rose-300 border-rose-700/60',
  error: 'bg-red-950/70 text-red-300 border-red-700/70',
};

export const MathNode: React.FC<{ id: string; type: string; data: NodeData; selected: boolean }> = ({
  id,
  type,
  data,
  selected,
}) => {
  const { nodeExecutions } = useWebSocket();
  const exec = nodeExecutions[id];

  const [isRecent, setIsRecent] = useState(false);

  useEffect(() => {
    if (!exec?.timestamp) return;
    setIsRecent(true);
    const timer = setTimeout(() => setIsRecent(false), 1500);
    return () => clearTimeout(timer);
  }, [exec?.timestamp]);

  const execStatus: NodeExecutionStatus = exec?.status ?? 'idle';
  const isAlertOrError = execStatus === 'alert' || execStatus === 'error';

  const getDetails = () => {
    switch (type) {
      case 'addition':
        return { title: 'Addition (+)', desc: `+ ${data.operand ?? 0}`, icon: <Calculator className="w-4 h-4 text-indigo-400" /> };
      case 'subtraction':
        return { title: 'Subtraction (-)', desc: `- ${data.operand ?? 0}`, icon: <Calculator className="w-4 h-4 text-indigo-400" /> };
      case 'multiplication':
        return { title: 'Multiplication (×)', desc: `× ${data.operand ?? 1}`, icon: <Calculator className="w-4 h-4 text-indigo-400" /> };
      case 'division':
        return { title: 'Division (÷)', desc: `÷ ${data.operand ?? 1}`, icon: <Calculator className="w-4 h-4 text-indigo-400" /> };
      case 'movingAverage':
        return { title: 'Moving Average', desc: `Window: ${data.windowSize ?? 5} pkts`, icon: <TrendingUp className="w-4 h-4 text-sky-400" /> };
      case 'minimum':
        return { title: 'Rolling Minimum', desc: `Window: ${data.windowSize ?? 5} pkts`, icon: <ArrowDownUp className="w-4 h-4 text-emerald-400" /> };
      case 'maximum':
        return { title: 'Rolling Maximum', desc: `Window: ${data.windowSize ?? 5} pkts`, icon: <ArrowDownUp className="w-4 h-4 text-amber-400" /> };
      case 'thresholdComparison':
        return {
          title: 'Threshold Compare',
          desc: `Condition: ${data.operator ?? '>'} ${data.threshold ?? 50}`,
          icon: <Sliders className="w-4 h-4 text-violet-400" />,
        };
      default:
        return { title: data.label || 'Math Node', desc: '', icon: <Calculator className="w-4 h-4 text-indigo-400" /> };
    }
  };

  const renderStatusIcon = () => {
    if (isAlertOrError) return <AlertTriangle className="w-3 h-3 text-rose-400" />;
    if (execStatus === 'filtered') return <Filter className="w-3 h-3 text-amber-400" />;
    if (execStatus === 'success' || execStatus === 'active') return <CheckCircle className="w-3 h-3 text-emerald-400" />;
    return <CircleDot className="w-3 h-3 text-slate-500" />;
  };

  const { title, desc, icon } = getDetails();

  return (
    <div
      className={`min-w-[195px] rounded-xl border bg-nexus-card/95 backdrop-blur-md p-3.5 shadow-xl transition-all duration-300 ${
        selected ? 'border-indigo-400 ring-2 ring-indigo-400/30' : 'border-slate-700/80 hover:border-slate-600'
      } ${
        isAlertOrError && isRecent
          ? 'glow-node-alert ring-2 ring-rose-500'
          : isRecent
          ? 'glow-node-active ring-2 ring-indigo-400'
          : ''
      }`}
    >
      {/* Input socket handle */}
      <Handle
        type="target"
        position={Position.Left}
        className="!w-3 !h-3 !bg-slate-400 !border-2 !border-slate-900 hover:!scale-125 transition-transform"
      />

      <div className="flex items-center justify-between gap-2 border-b border-slate-700/50 pb-2 mb-2">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-slate-800/80 border border-slate-700">
            {icon}
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-100 tracking-wide uppercase">{title}</h4>
            <p className="text-[10px] text-slate-400 font-mono">{desc}</p>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs py-1 px-2 rounded-lg bg-slate-900/60 border border-slate-800">
        <span className="text-slate-400">Evaluated:</span>
        <span className="font-mono font-bold text-slate-100">
          {exec ? (
            typeof exec.outputValue === 'number'
              ? exec.outputValue.toFixed(2)
              : exec.status === 'alert'
              ? 'TRIGGERED'
              : exec.status === 'filtered'
              ? 'NORMAL'
              : exec.status === 'error'
              ? 'ERR'
              : 'OK'
          ) : (
            'Idle'
          )}
        </span>
      </div>

      <div className={`mt-2 text-[10px] font-mono flex items-center justify-between px-2 py-0.5 rounded border ${MATH_STATUS_STYLES[execStatus]}`}>
        <div className="flex items-center gap-1 uppercase font-semibold">
          {renderStatusIcon()}
          <span>{execStatus}</span>
        </div>
        <span>{exec ? `${exec.executionTimeMs ?? 0}ms` : '--'}</span>
      </div>

      {/* Output socket handle */}
      <Handle
        type="source"
        position={Position.Right}
        className="!w-3 !h-3 !bg-indigo-400 !border-2 !border-slate-900 hover:!scale-125 transition-transform"
      />
    </div>
  );
};
