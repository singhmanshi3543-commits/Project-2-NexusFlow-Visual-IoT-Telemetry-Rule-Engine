import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Info } from 'lucide-react';
import type { NodeExecutionStatus } from '../../types/execution';
import '../../styles/ExecutionLegend.css';

export interface LegendEntry {
  status: NodeExecutionStatus;
  label: string;
  description: string;
  dotClass: string;
}

export const EXECUTION_LEGEND_ENTRIES: LegendEntry[] = [
  {
    status: 'active',
    label: 'Active / Streaming',
    description: 'Node is currently processing live telemetry',
    dotClass: 'execution-legend-dot--active animate-pulse',
  },
  {
    status: 'success',
    label: 'Success',
    description: 'Operation completed without violations',
    dotClass: 'execution-legend-dot--success',
  },
  {
    status: 'filtered',
    label: 'Filtered / Normal',
    description: 'Reading stayed within safe threshold bounds',
    dotClass: 'execution-legend-dot--filtered',
  },
  {
    status: 'alert',
    label: 'Alert Fired',
    description: 'Threshold breached and action dispatched',
    dotClass: 'execution-legend-dot--alert animate-pulse',
  },
  {
    status: 'error',
    label: 'Execution Error',
    description: 'Operator or downstream trigger failed',
    dotClass: 'execution-legend-dot--error',
  },
  {
    status: 'idle',
    label: 'Idle / Armed',
    description: 'Waiting for incoming telemetry stream',
    dotClass: 'execution-legend-dot--idle',
  },
];

export interface ExecutionLegendProps {
  compact?: boolean;
  collapsible?: boolean;
  defaultOpen?: boolean;
  activeCounts?: Partial<Record<NodeExecutionStatus, number>>;
  className?: string;
}

export const ExecutionLegend: React.FC<ExecutionLegendProps> = ({
  compact = false,
  collapsible = true,
  defaultOpen = true,
  activeCounts,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div className={`execution-legend-card text-slate-200 ${compact ? 'p-2.5' : 'p-3'} ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5 text-cyan-400" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-200">
            Execution Legend
          </span>
        </div>
        {collapsible && (
          <button
            type="button"
            onClick={() => setIsOpen((prev) => !prev)}
            className="text-slate-400 hover:text-slate-100 transition-colors p-0.5 rounded"
            aria-label={isOpen ? 'Collapse execution legend' : 'Expand execution legend'}
          >
            {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {isOpen && (
        <div className={`mt-2.5 space-y-1 ${compact ? 'text-[10px]' : 'text-[11px]'}`}>
          {EXECUTION_LEGEND_ENTRIES.map((entry) => {
            const count = activeCounts?.[entry.status];
            return (
              <div
                key={entry.status}
                className="execution-legend-item"
                title={entry.description}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`execution-legend-dot ${entry.dotClass}`} />
                  <span className="font-medium text-slate-200 truncate">{entry.label}</span>
                </div>
                {typeof count === 'number' && (
                  <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-300 border border-slate-700">
                    {count}
                  </span>
                )}
              </div>
            );
          })}

          <div className="pt-1.5 mt-1.5 border-t border-slate-800 flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <span className="execution-legend-wire" />
              <span className="text-slate-400">Live Data Wire</span>
            </div>
            <span className="font-mono text-[10px] text-cyan-400">RxJS</span>
          </div>
        </div>
      )}
    </div>
  );
};
