/**
 * Non-crashing structured diagnostic error logger.
 * Captures timestamps, error codes, messages, safe context snapshots, and root causes.
 */

let sequenceCounter = 0;

/**
 * Safely truncates very long strings for log readability.
 * @param {string} value
 * @param {number} maxLength
 * @returns {string}
 */
function truncateString(value, maxLength = 240) {
  if (value.length <= maxLength) {
    return value;
  }
  return `${value.slice(0, maxLength)}... [truncated ${value.length - maxLength} chars]`;
}

/**
 * Safely serializes arbitrary values into JSON-safe diagnostic snapshots without throwing
 * on circular references, BigInt, Symbols, or host objects.
 * @param {unknown} value
 * @param {WeakSet<object>} [seen]
 * @param {number} [depth]
 * @returns {unknown}
 */
export function sanitizeDiagnosticValue(value, seen = new WeakSet(), depth = 0) {
  if (value === null || value === undefined) {
    return value === undefined ? 'undefined' : null;
  }
  if (typeof value === 'string') {
    return truncateString(value);
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : String(value);
  }
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'bigint' || typeof value === 'symbol' || typeof value === 'function') {
    return String(value);
  }
  if (value instanceof Error) {
    return {
      name: value.name || 'Error',
      message: truncateString(value.message || 'Unknown error'),
    };
  }
  if (depth >= 3) {
    return '[MaxDepth]';
  }
  if (typeof value === 'object') {
    if (seen.has(value)) {
      return '[Circular]';
    }
    seen.add(value);
    if (Array.isArray(value)) {
      return value.slice(0, 10).map((item) => sanitizeDiagnosticValue(item, seen, depth + 1));
    }
    const result = {};
    const keys = Object.keys(value).slice(0, 15);
    for (const key of keys) {
      try {
        result[key] = sanitizeDiagnosticValue(value[key], seen, depth + 1);
      } catch {
        result[key] = '[UnreadableProperty]';
      }
    }
    return result;
  }
  return String(value);
}

/**
 * Extracts a readable root-cause description from any thrown or provided cause.
 * @param {unknown} cause
 * @returns {string}
 */
export function extractRootCause(cause) {
  if (cause === undefined || cause === null) {
    return 'None reported';
  }
  if (cause instanceof Error) {
    const base = `${cause.name || 'Error'}: ${cause.message || 'No message'}`;
    return truncateString(base, 300);
  }
  if (typeof cause === 'string') {
    const trimmed = cause.trim();
    return trimmed.length > 0 ? truncateString(trimmed, 300) : 'Empty error string';
  }
  try {
    return truncateString(JSON.stringify(sanitizeDiagnosticValue(cause)), 300);
  } catch {
    return 'Unserializable error cause';
  }
}

/**
 * Normalizes a structured diagnostic error object.
 * @param {object} [input]
 * @returns {{
 *   id: string,
 *   timestamp: string,
 *   code: string,
 *   message: string,
 *   context: unknown,
 *   rootCause: string
 * }}
 */
export function createDiagnosticError(input = {}) {
  const safeInput = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  sequenceCounter += 1;

  const code =
    typeof safeInput.code === 'string' && safeInput.code.trim().length > 0
      ? safeInput.code.trim().toUpperCase()
      : 'ERR_UNEXPECTED';

  const message =
    typeof safeInput.message === 'string' && safeInput.message.trim().length > 0
      ? truncateString(safeInput.message.trim(), 300)
      : 'An unexpected operation error occurred.';

  const context =
    safeInput.context !== undefined ? sanitizeDiagnosticValue(safeInput.context) : {};

  const rootCause = extractRootCause(safeInput.cause);

  return Object.freeze({
    id: `diag-${Date.now()}-${sequenceCounter}`,
    timestamp: new Date().toISOString(),
    code,
    message,
    context,
    rootCause,
  });
}

/**
 * Creates an isolated diagnostic error logger store.
 * @param {{ maxEntries?: number, consoleRef?: Pick<Console, 'error'> | null }} [options]
 */
export function createErrorLogger(options = {}) {
  const maxEntries =
    typeof options.maxEntries === 'number' && options.maxEntries > 0
      ? Math.floor(options.maxEntries)
      : 50;
  const consoleRef = options.consoleRef === undefined ? console : options.consoleRef;

  /** @type {Array<ReturnType<typeof createDiagnosticError>>} */
  let entries = [];
  /** @type {Set<(logs: Array<ReturnType<typeof createDiagnosticError>>) => void>} */
  const listeners = new Set();

  function notify() {
    const snapshot = entries.slice();
    for (const listener of listeners) {
      try {
        listener(snapshot);
      } catch {
        // Never allow a UI subscriber failure to crash the logger or caller.
      }
    }
  }

  /**
   * Logs a structured diagnostic entry without ever throwing.
   * @param {Parameters<typeof createDiagnosticError>[0]} input
   */
  function logError(input) {
    let entry;
    try {
      entry = createDiagnosticError(input);
    } catch {
      entry = Object.freeze({
        id: `diag-${Date.now()}-fallback`,
        timestamp: new Date().toISOString(),
        code: 'ERR_LOGGER_FALLBACK',
        message: 'Diagnostic entry could not be normalized.',
        context: {},
        rootCause: 'Malformed log input',
      });
    }

    entries = [entry, ...entries].slice(0, maxEntries);

    try {
      if (consoleRef && typeof consoleRef.error === 'function') {
        consoleRef.error(`[${entry.code}] ${entry.message}`, {
          timestamp: entry.timestamp,
          context: entry.context,
          rootCause: entry.rootCause,
        });
      }
    } catch {
      // Ignore console output failures.
    }

    notify();
    return entry;
  }

  function getLogs() {
    return entries.slice();
  }

  function clearLogs() {
    entries = [];
    notify();
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') {
      return () => {};
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  return {
    logError,
    getLogs,
    clearLogs,
    subscribe,
  };
}

export const errorLogger = createErrorLogger();
