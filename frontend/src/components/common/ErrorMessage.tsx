import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Info,
  RefreshCw,
  X,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
} from 'lucide-react';
import '../../styles/ErrorMessage.css';

export type ErrorSeverity = 'critical' | 'error' | 'warning' | 'info';

export interface ErrorRecoveryAction {
  label: string;
  onClick: () => void;
}

export interface ErrorMessageProps {
  title?: string;
  message?: string | null;
  details?: string | string[] | null;
  variant?: ErrorSeverity;
  severity?: ErrorSeverity;
  errorCode?: string;
  source?: string;
  timestamp?: string;
  onRetry?: () => void;
  retryLabel?: string;
  secondaryAction?: ErrorRecoveryAction;
  actions?: ErrorRecoveryAction[];
  onDismiss?: () => void;
  showCopyDiagnostics?: boolean;
  collapsibleDetails?: boolean;
  defaultExpanded?: boolean;
  autoFocus?: boolean;
  suppressRepeatedDismissed?: boolean;
  compact?: boolean;
  className?: string;
}

export function dedupeErrorEntries(
  details: string | string[] | null | undefined,
  primaryMessage = ''
): string[] {
  if (!details) return [];
  const rawList = Array.isArray(details)
    ? details.map((d) => String(d).trim()).filter(Boolean)
    : String(details).trim()
    ? [String(details).trim()]
    : [];

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const entry of rawList) {
    if (entry === primaryMessage || seen.has(entry)) continue;
    seen.add(entry);
    unique.push(entry);
  }
  return unique;
}

const DEFAULT_TITLES: Record<ErrorSeverity, string> = {
  critical: 'Critical Pipeline Failure',
  error: 'Operation Error',
  warning: 'Pipeline Warning',
  info: 'Pipeline Notice',
};

/**
 * Reusable accessible error/warning banner for NexusFlow pipelines and telemetry views.
 */
export const ErrorMessage: React.FC<ErrorMessageProps> = ({
  title,
  message,
  details,
  variant,
  severity,
  errorCode,
  source,
  timestamp,
  onRetry,
  retryLabel = 'Retry',
  secondaryAction,
  actions,
  onDismiss,
  showCopyDiagnostics = true,
  collapsibleDetails = false,
  defaultExpanded = true,
  autoFocus = false,
  suppressRepeatedDismissed = true,
  compact = false,
  className = '',
}) => {
  const [detailsExpanded, setDetailsExpanded] = useState<boolean>(defaultExpanded);
  const [copied, setCopied] = useState<boolean>(false);
  const [dismissedSignature, setDismissedSignature] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bannerRef = useRef<HTMLDivElement | null>(null);

  const baseId = useId();
  const titleId = `${baseId}-title`;
  const messageId = `${baseId}-msg`;
  const detailsId = `${baseId}-details`;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const cleanMessage = message ? String(message).trim() : '';
  const detailItems = dedupeErrorEntries(details, cleanMessage);
  const resolvedSeverity: ErrorSeverity = severity ?? variant ?? 'error';
  const resolvedTitle = title || DEFAULT_TITLES[resolvedSeverity];
  const signature = `${resolvedSeverity}:${resolvedTitle}:${cleanMessage}`;

  useEffect(() => {
    if (
      autoFocus &&
      bannerRef.current &&
      (resolvedSeverity === 'critical' || resolvedSeverity === 'error') &&
      (cleanMessage || detailItems.length > 0)
    ) {
      bannerRef.current.focus({ preventScroll: true });
    }
  }, [autoFocus, signature, resolvedSeverity, cleanMessage, detailItems.length]);

  if (!cleanMessage && detailItems.length === 0 && !title) {
    return null;
  }

  if (suppressRepeatedDismissed && dismissedSignature === signature) {
    return null;
  }

  const shouldCollapse = collapsibleDetails && detailItems.length > 0;
  const extraActions: ErrorRecoveryAction[] = [
    ...(secondaryAction ? [secondaryAction] : []),
    ...(actions ?? []),
  ];

  const handleDismiss = () => {
    if (suppressRepeatedDismissed) {
      setDismissedSignature(signature);
    }
    onDismiss?.();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && onDismiss) {
      event.stopPropagation();
      handleDismiss();
    }
  };

  const handleCopyDiagnostics = async () => {
    const report = [
      `[${resolvedSeverity.toUpperCase()}] ${resolvedTitle}`,
      errorCode ? `Code: ${errorCode}` : null,
      source ? `Source: ${source}` : null,
      timestamp ? `Timestamp: ${timestamp}` : null,
      cleanMessage ? `Message: ${cleanMessage}` : null,
      detailItems.length > 0 ? `Details:\n- ${detailItems.join('\n- ')}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(report);
        setCopied(true);
        if (copyTimerRef.current !== null) {
          clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = setTimeout(() => {
          setCopied(false);
        }, 2000);
      }
    } catch {
      // Clipboard API unavailable in non-secure context; ignore gracefully.
    }
  };

  const renderIcon = () => {
    switch (resolvedSeverity) {
      case 'warning':
        return <AlertTriangle className="nf-error-icon" aria-hidden="true" />;
      case 'info':
        return <Info className="nf-error-icon" aria-hidden="true" />;
      case 'critical':
      case 'error':
      default:
        return <AlertCircle className="nf-error-icon" aria-hidden="true" />;
    }
  };

  return (
    <div
      ref={bannerRef}
      tabIndex={autoFocus ? -1 : undefined}
      role={resolvedSeverity === 'info' ? 'status' : 'alert'}
      aria-live={
        resolvedSeverity === 'critical' || resolvedSeverity === 'error'
          ? 'assertive'
          : 'polite'
      }
      aria-labelledby={titleId}
      aria-describedby={cleanMessage ? messageId : undefined}
      onKeyDown={handleKeyDown}
      className={`nf-error-banner nf-error-banner--${resolvedSeverity} ${
        compact ? 'nf-error-banner--compact' : ''
      } ${className}`.trim()}
    >
      <span className="sr-only">
        {resolvedSeverity} notification: {resolvedTitle}.
      </span>
      <span className="sr-only" aria-live="polite">
        {copied ? 'Error diagnostics copied to clipboard.' : ''}
      </span>
      <div className="nf-error-header">
        <div className="nf-error-main">
          {renderIcon()}

          <div className="nf-error-content">
            <div className="nf-error-title-row">
              <span className={`nf-error-severity nf-error-severity--${resolvedSeverity}`}>
                {resolvedSeverity}
              </span>
              <h4 id={titleId} className="nf-error-title">
                {resolvedTitle}
              </h4>
              {errorCode && <span className="nf-error-code">{errorCode}</span>}
              {source && <span className="nf-error-source">{source}</span>}
              {timestamp && (
                <span className="nf-error-time">
                  {new Date(timestamp).toLocaleTimeString()}
                </span>
              )}
            </div>

            {cleanMessage && (
              <p id={messageId} className="nf-error-message">
                {cleanMessage}
              </p>
            )}

            <div className="nf-error-meta-actions">
              {shouldCollapse && (
                <button
                  type="button"
                  aria-expanded={detailsExpanded}
                  aria-controls={detailsId}
                  onClick={() => setDetailsExpanded((prev) => !prev)}
                  className="nf-error-toggle"
                >
                  {detailsExpanded ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Hide technical details ({detailItems.length})</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Show technical details ({detailItems.length})</span>
                    </>
                  )}
                </button>
              )}

              {showCopyDiagnostics && (detailItems.length > 0 || Boolean(errorCode)) && (
                <button
                  type="button"
                  onClick={() => void handleCopyDiagnostics()}
                  className="nf-error-copy-btn"
                >
                  {copied ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" aria-hidden="true" />
                      <span>Copy diagnostics</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {detailItems.length > 0 && (!shouldCollapse || detailsExpanded) && (
              <ul id={detailsId} className="nf-error-details">
                {detailItems.map((item, idx) => (
                  <li key={`${idx}-${item.slice(0, 24)}`}>{item}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {(onRetry || extraActions.length > 0 || onDismiss) && (
          <div className="nf-error-actions">
            {extraActions.map((action) => (
              <button
                key={action.label}
                type="button"
                onClick={action.onClick}
                className="nf-error-btn nf-error-btn--secondary"
              >
                <span>{action.label}</span>
              </button>
            ))}
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="nf-error-btn"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{retryLabel}</span>
              </button>
            )}
            {onDismiss && (
              <button
                type="button"
                onClick={handleDismiss}
                className="nf-error-dismiss"
                aria-label="Dismiss error message"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default ErrorMessage;
