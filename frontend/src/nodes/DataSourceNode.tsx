import React, { useEffect, useState } from 'react';
import { Handle, Position } from '@xyflow/react';
import { Cpu, Thermometer, Droplets, Zap, Wind, Radio, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useWebSocket } from '../contexts/WebSocketContext';
import type { NodeExecutionStatus } from '../types/execution';

interface NodeData {
  deviceId?: string;
  metric?: string;
  label?: string;
}

const STATUS_BADGE_MAP: Record<NodeExecutionStatus, string> = {
  idle: 'bg-slate-800/80 text-slate-400 border-slate-700',
  active: 'bg-cyan-950/60 text-cyan-300 border-cyan-700/60',
  success: 'bg-emerald-950/60 text-emerald-300 border-emerald-700/60',
  filtered: 'bg-slate-800/80 text-slate-300 border-slate-600',
  alert: 'bg-rose-950/60 text-rose-300 border-rose-700/60',
  error: 'bg-red-950/70 text-red-300 border-red-700/70',
};

export const DataSourceNode: React.FC<{ id: string; type: string; data: NodeData; selected: boolean }> = ({
  id,
  type,
  data,
  selected,
}) => {
  const { nodeExecutions, latestReadings } = useWebSocket();
  const exec = nodeExecutions[id];
  const deviceId = data.deviceId || 'TURBINE-001';
  const metric = data.metric || 'temperature';

  const reading = latestReadings[deviceId];
  const liveVal = reading ? (reading as any)[metric] ?? reading.temperature : null;

  const [isRecent, setIsRecent] = useState(false);

  useEffect(() => {
    if (!exec?.timestamp) return;
    setIsRecent(true);
    const timer = setTimeout(() => setIsRecent(false), 1500);
    return () => clearTimeout(timer);
  }, [exec?.timestamp]);

  const execStatus: NodeExecutionStatus = exec?.status ?? 'idle';
  const isErrorOrAlert = execStatus === 'error' || execStatus === 'alert';

  const getIcon = () => {
    switch (type) {
      case 'temperatureSensor': return <Thermometer className="w-4 h-4 text-rose-400" />;
      case 'humiditySensor': return <Droplets className="w-4 h-4 text-cyan-400" />;
      case 'energySensor': return <Zap className="w-4 h-4 text-amber-400" />;
      case 'airQualitySensor': return <Wind className="w-4 h-4 text-emerald-400" />;
      default: return <Cpu className="w-4 h-4 text-sky-400" />;
    }
  };

  const getTitle = () => {
    switch (type) {
      case 'temperatureSensor': return 'Temperature Sensor';
      case 'humiditySensor': return 'Humidity Sensor';
      case 'energySensor': return 'Energy Meter';
      case 'airQualitySensor': return 'Air Quality Sensor';
      case 'turbineSensor': return 'Turbine Sensor';
      default: return data.label || 'IoT Data Source';
    }
  };

  return (
    <div
      className={`min-w-[205px] rounded-xl border bg-nexus-card/95 backdrop-blur-md p-3.5 shadow-xl transition-all duration-300 ${
        selected ? 'border-cyan-400 ring-2 ring-cyan-400/30' : 'border-slate-700/80 hover:border-slate-600'
      } ${
        isErrorOrAlert && isRecent
          ? 'glow-node-alert ring-2 ring-rose-500'
          : isRecent
          ? 'glow-node-active ring-2 ring-cyan-400'
          : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-700/50 pb-2 mb-2.5">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-slate-800/80 border border-slate-700">
            {getIcon()}
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-100 tracking-wide uppercase">{getTitle()}</h4>
            <p className="text-[10px] font-mono text-cyan-400">{deviceId}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            className={`w-2 h-2 rounded-full ${
              execStatus === 'error'
                ? 'bg-red-500'
                : isRecent
                ? 'bg-cyan-400 animate-ping'
                : 'bg-emerald-400 animate-pulse-dot'
            }`}
          />
          <Radio className="w-3 h-3 text-slate-400" />
        </div>
      </div>

      <div className="flex items-center justify-between text-xs py-1 px-2 rounded-lg bg-slate-900/60 border border-slate-800">
        <span className="text-slate-400 capitalize">{metric}:</span>
        <span className="font-mono font-bold text-slate-100">
          {liveVal !== null ? `${Number(liveVal).toFixed(1)}` : 'Waiting...'}
        </span>
      </div>

      <div className={`mt-2 text-[10px] font-mono flex items-center justify-between px-2 py-0.5 rounded border ${STATUS_BADGE_MAP[execStatus]}`}>
        <span className="flex items-center gap-1 uppercase font-semibold">
          {isErrorOrAlert ? (
            <AlertTriangle className="w-3 h-3 text-rose-400" />
          ) : exec ? (
            <CheckCircle2 className="w-3 h-3 text-cyan-400" />
          ) : null}
          {isRecent ? 'STREAMING' : execStatus}
        </span>
        <span>
          {exec
            ? `${exec.executionTimeMs ?? 0}ms${exec.outputValue !== undefined ? ` • ${Number(exec.outputValue).toFixed(1)}` : ''}`
            : 'IDLE'}
        </span>
      </div>

      {/* Output socket handle */}
      <Handle
        type="source"
        position={Position.Right}
        className="!w-3 !h-3 !bg-cyan-400 !border-2 !border-slate-900 hover:!scale-125 transition-transform"
      />
    </div>
  );
};
