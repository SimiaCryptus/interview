/**
 * Structured, level-gated logger with bounded ring buffer and PII/secret redaction.
 * Follows Cognotik Tools Standards §6.1.
 */

export const LOG_LEVELS = /** @type {const} */ (['silent', 'error', 'warn', 'info', 'debug']);

const LEVEL_RANK = {
  silent: 0,
  error: 1,
  warn: 2,
  info: 3,
  debug: 4,
};

const STORAGE_KEY = 'interview-log-level';
const MAX_RING_ENTRIES = 250;
const REDACT_KEYS =
  /answer|freeform|comment|othertext|transcript|token|secret|apikey|auth|password/i;

/** @type {Array<{ ts: string, level: string, scope: string, message: string, data?: unknown }>} */
const ringBuffer = [];

/** @type {string} */
let currentLevel = resolveInitialLevel();

/**
 * Determine initial log level from URL query, localStorage, or environment default.
 * @param {string} [override]
 * @returns {string}
 */
export function resolveInitialLevel(override) {
  if (override && override in LEVEL_RANK) return override;
  try {
    if (typeof globalThis.location !== 'undefined' && globalThis.location?.search) {
      const params = new URLSearchParams(globalThis.location.search);
      const q = params.get('log');
      if (q && q in LEVEL_RANK) return q;
      if (params.has('debug')) return 'debug';
    }
  } catch {
    // Ignore restricted location access
  }
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      const saved = globalThis.localStorage.getItem(STORAGE_KEY);
      if (saved && saved in LEVEL_RANK) return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'info';
}

/**
 * Set active log level and optionally persist to localStorage.
 * @param {string} level
 * @param {boolean} [persist=false]
 */
export function setLogLevel(level, persist = false) {
  if (!(level in LEVEL_RANK)) return;
  currentLevel = level;
  if (persist) {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, level);
    } catch {
      // Ignore quota/privacy errors
    }
  }
}

/** @returns {string} */
export function getLogLevel() {
  return currentLevel;
}

/**
 * Safely summarize and redact values before storing or printing.
 * @param {unknown} value
 * @param {number} [depth=0]
 * @returns {unknown}
 */
export function sanitizeLogData(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.length > 200 ? `${value.slice(0, 200)}…(${value.length} chars)` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Error) {
    return { name: value.name, message: value.message };
  }
  if (ArrayBuffer.isView(value)) {
    return `${value.constructor.name}(${value.byteLength})`;
  }
  if (depth >= 3) return '[MaxDepth]';
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeLogData(item, depth + 1));
  }
  if (typeof value === 'object') {
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = REDACT_KEYS.test(k) ? '[REDACTED]' : sanitizeLogData(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

/**
 * Create a scoped logger prefixed with `[interview:<scope>]`.
 * @param {string} scope
 */
export function createLogger(scope) {
  /**
   * @param {'error'|'warn'|'info'|'debug'} level
   * @param {string} message
   * @param {unknown} [data]
   */
  const emit = (level, message, data) => {
    const entry = {
      ts: new Date().toISOString(),
      level,
      scope,
      message,
      ...(data !== undefined ? { data: sanitizeLogData(data) } : {}),
    };
    ringBuffer.push(entry);
    if (ringBuffer.length > MAX_RING_ENTRIES) {
      ringBuffer.shift();
    }
    if (LEVEL_RANK[level] > LEVEL_RANK[currentLevel]) return;
    const prefix = `[interview:${scope}]`;
    const fn =
      level === 'error'
        ? console.error
        : level === 'warn'
          ? console.warn
          : level === 'debug'
            ? console.debug
            : console.info;
    if (entry.data !== undefined) {
      fn(prefix, message, entry.data);
    } else {
      fn(prefix, message);
    }
  };

  return {
    error: (msg, data) => emit('error', msg, data),
    warn: (msg, data) => emit('warn', msg, data),
    info: (msg, data) => emit('info', msg, data),
    debug: (msg, data) => emit('debug', msg, data),
  };
}

/** @returns {Array<{ ts: string, level: string, scope: string, message: string, data?: unknown }>} */
export function getRecentLogs() {
  return ringBuffer.slice();
}

export function clearLogs() {
  ringBuffer.length = 0;
}

/**
 * Build a privacy-safe diagnostics bundle for the About modal and bug reports.
 * @param {Record<string, unknown>} [extra]
 */
export function buildDiagnosticsReport(extra = {}) {
  const nav = typeof globalThis.navigator !== 'undefined' ? globalThis.navigator : null;
  const doc = typeof globalThis.document !== 'undefined' ? globalThis.document : null;
  return {
    app: 'cognotik-interview',
    version: '1.0.0',
    generatedAt: new Date().toISOString(),
    logLevel: currentLevel,
    userAgent: nav?.userAgent ?? 'node',
    online: nav?.onLine ?? true,
    theme: doc?.documentElement?.getAttribute('data-theme') ?? 'auto',
    speechSynthesisSupported:
      typeof globalThis.window !== 'undefined' && 'speechSynthesis' in globalThis.window,
    speechRecognitionSupported:
      typeof globalThis.window !== 'undefined' &&
      ('SpeechRecognition' in globalThis.window || 'webkitSpeechRecognition' in globalThis.window),
    extra: sanitizeLogData(extra),
    recentLogs: ringBuffer.slice(-100),
  };
}
