/**
 * Real-time persistence layer:
 * - Immediate debounced + unload-flushed localStorage saves
 * - IndexedDB archival & QuotaExceededError eviction
 * - Cross-tab synchronization via BroadcastChannel / storage event
 */
import { createLogger } from '../core/logger.js';

const log = createLogger('storage');

const PREFS_KEY = 'interview:prefs';
const INDEX_KEY = 'interview:index';
const SESSION_PREFIX = 'interview:session:';
const IDB_NAME = 'cognotik-interview-db';
const IDB_STORE = 'sessions';

/**
 * Safe JSON parse helper.
 * @param {string | null} raw
 * @param {any} fallback
 */
function safeParse(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/**
 * Open IndexedDB archive store (best-effort; resolves null if unavailable).
 * @returns {Promise<IDBDatabase | null>}
 */
function openArchiveDb() {
  return new Promise((resolve) => {
    if (typeof globalThis.indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = globalThis.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'sessionId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Write a session bundle to IndexedDB archive (best-effort).
 * @param {any} record
 */
async function archiveWrite(record) {
  const db = await openArchiveDb();
  if (!db) return;
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => resolve(undefined);
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    log.debug('IndexedDB archive write skipped', err);
  } finally {
    db.close();
  }
}

/**
 * Read a session bundle from IndexedDB archive.
 * @param {string} sessionId
 * @returns {Promise<any | null>}
 */
async function archiveRead(sessionId) {
  const db = await openArchiveDb();
  if (!db) return null;
  try {
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(sessionId);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    db.close();
  }
}

/**
 * Delete a session from IndexedDB archive.
 * @param {string} sessionId
 */
async function archiveDelete(sessionId) {
  const db = await openArchiveDb();
  if (!db) return;
  try {
    await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(sessionId);
      tx.oncomplete = () => resolve(undefined);
      tx.onerror = () => resolve(undefined);
    });
  } finally {
    db.close();
  }
}

/**
 * Create a storage manager (injectable `storage` for unit testing).
 * @param {{ storage?: Storage, onExternalUpdate?: (sessionId: string) => void }} [opts]
 */
export function createStorageManager(opts = {}) {
  const store =
    opts.storage ??
    (typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null);
  /** @type {ReturnType<typeof setTimeout> | null} */
  let debounceTimer = null;
  /** @type {{ session: any, questionnaire: any } | null} */
  let pendingWrite = null;

  /** @type {BroadcastChannel | null} */
  let channel = null;
  const tabId = Math.random().toString(36).slice(2, 8);

  if (typeof globalThis.BroadcastChannel !== 'undefined' && opts.onExternalUpdate) {
    try {
      channel = new BroadcastChannel('cognotik-interview-sync');
      channel.onmessage = (ev) => {
        if (ev.data?.tabId !== tabId && ev.data?.sessionId) {
          opts.onExternalUpdate?.(ev.data.sessionId);
        }
      };
    } catch {
      channel = null;
    }
  }

  /** @returns {Record<string, any>} */
  function loadPrefs() {
    if (!store) return {};
    return safeParse(store.getItem(PREFS_KEY), {});
  }

  /** @param {Record<string, any>} patch */
  function savePrefs(patch) {
    if (!store) return;
    const next = { ...loadPrefs(), ...patch };
    try {
      store.setItem(PREFS_KEY, JSON.stringify(next));
    } catch (err) {
      log.warn('Failed to save preferences', err);
    }
  }

  /** @returns {any[]} */
  function listSessions() {
    if (!store) return [];
    const list = safeParse(store.getItem(INDEX_KEY), []);
    return Array.isArray(list) ? list : [];
  }

  /**
   * Evict oldest completed sessions from localStorage when quota is hit (they remain in IndexedDB).
   * @param {string} protectSessionId
   */
  function evictOldestCompleted(protectSessionId) {
    if (!store) return false;
    const index = listSessions()
      .filter((item) => item.sessionId !== protectSessionId && item.status === 'completed')
      .sort((a, b) => Date.parse(a.updatedAt || '0') - Date.parse(b.updatedAt || '0'));
    if (index.length === 0) return false;
    const victim = index[0];
    store.removeItem(`${SESSION_PREFIX}${victim.sessionId}`);
    log.info('Evicted completed session from localStorage to free quota', {
      sessionId: victim.sessionId,
    });
    return true;
  }

  /**
   * Immediately persist a session + questionnaire snapshot to localStorage & IndexedDB.
   * @param {any} session
   * @param {any} questionnaire
   */
  function saveSessionNow(session, questionnaire) {
    if (!store || !session?.sessionId) return;
    session.updatedAt = new Date().toISOString();
    const record = {
      sessionId: session.sessionId,
      session,
      questionnaire,
    };
    const key = `${SESSION_PREFIX}${session.sessionId}`;
    const serialized = JSON.stringify(record);

    let saved = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        store.setItem(key, serialized);
        saved = true;
        break;
      } catch (err) {
        if (attempt < 2 && evictOldestCompleted(session.sessionId)) {
          continue;
        }
        log.error('localStorage quota exceeded; falling back to IndexedDB archive', err);
      }
    }

    // Update index
    const index = listSessions().filter((item) => item.sessionId !== session.sessionId);
    const answeredCount = Object.values(session.answers ?? {}).filter((a) => {
      return (
        (a.selectedOptionIds?.length ?? 0) > 0 ||
        Boolean(a.freeformText?.trim()) ||
        Boolean(a.otherText?.trim()) ||
        typeof a.ratingValue === 'number'
      );
    }).length;

    index.unshift({
      sessionId: session.sessionId,
      questionnaireId: session.questionnaireId,
      questionnaireHash: session.questionnaireHash,
      title: questionnaire?.title ?? session.questionnaireTitle ?? 'Untitled',
      mode: session.mode,
      status: session.status,
      answeredCount,
      totalCount: questionnaire?.questions?.length ?? 0,
      startedAt: session.startedAt,
      updatedAt: session.updatedAt,
      completedAt: session.completedAt,
    });

    try {
      store.setItem(INDEX_KEY, JSON.stringify(index.slice(0, 100)));
    } catch (err) {
      log.warn('Failed to update session index', err);
    }

    // Best-effort async IndexedDB archival
    void archiveWrite(record);

    if (saved && channel) {
      try {
        channel.postMessage({ tabId, sessionId: session.sessionId });
      } catch {
        // Ignore closed channel
      }
    }
  }

  /**
   * Schedule a debounced real-time save (150ms).
   * @param {any} session
   * @param {any} questionnaire
   */
  function scheduleSave(session, questionnaire) {
    pendingWrite = { session, questionnaire };
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (pendingWrite) {
        const { session: s, questionnaire: q } = pendingWrite;
        pendingWrite = null;
        saveSessionNow(s, q);
      }
    }, 150);
  }

  /** Flush any pending debounced write synchronously (call on pagehide / visibilitychange). */
  function flushPending() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (pendingWrite) {
      const { session, questionnaire } = pendingWrite;
      pendingWrite = null;
      saveSessionNow(session, questionnaire);
    }
  }

  /**
   * Load a session bundle by ID (checking localStorage first, then IndexedDB).
   * @param {string} sessionId
   * @returns {Promise<{ session: any, questionnaire: any } | null>}
   */
  async function loadSession(sessionId) {
    if (store) {
      const raw = store.getItem(`${SESSION_PREFIX}${sessionId}`);
      const parsed = safeParse(raw, null);
      if (parsed?.session) return parsed;
    }
    return archiveRead(sessionId);
  }

  /**
   * Find the most recent in-progress session matching a questionnaireHash.
   * @param {string} questionnaireHash
   * @returns {Promise<{ session: any, questionnaire: any } | null>}
   */
  async function findLatestDraftByHash(questionnaireHash) {
    const match = listSessions().find(
      (item) => item.questionnaireHash === questionnaireHash && item.status === 'in_progress'
    );
    if (!match) return null;
    return loadSession(match.sessionId);
  }

  /**
   * Delete a session from both localStorage and IndexedDB.
   * @param {string} sessionId
   */
  async function deleteSession(sessionId) {
    if (store) {
      store.removeItem(`${SESSION_PREFIX}${sessionId}`);
      const next = listSessions().filter((item) => item.sessionId !== sessionId);
      store.setItem(INDEX_KEY, JSON.stringify(next));
    }
    await archiveDelete(sessionId);
  }

  function destroy() {
    flushPending();
    if (channel) {
      channel.close();
      channel = null;
    }
  }

  return {
    loadPrefs,
    savePrefs,
    listSessions,
    saveSessionNow,
    scheduleSave,
    flushPending,
    loadSession,
    findLatestDraftByHash,
    deleteSession,
    destroy,
  };
}
