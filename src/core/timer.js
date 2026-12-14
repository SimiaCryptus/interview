/**
 * High-resolution monotonic per-question and session timing state machine.
 * Uses injectable `now()` (defaulting to performance.now()) for deterministic testing.
 */

/**
 * @typedef {{
 *   firstViewedAt: string | null,
 *   firstInteractedAt: string | null,
 *   lastModifiedAt: string | null,
 *   activeDurationMs: number,
 *   timeToFirstInputMs: number | null,
 *   visitCount: number,
 *   answerChangeCount: number,
 *   timedOut: boolean,
 *   overSuggestedTime: boolean
 * }} QuestionTiming
 */

/**
 * Create a fresh question timing record.
 * @returns {QuestionTiming}
 */
export function createEmptyTiming() {
  return {
    firstViewedAt: null,
    firstInteractedAt: null,
    lastModifiedAt: null,
    activeDurationMs: 0,
    timeToFirstInputMs: null,
    visitCount: 0,
    answerChangeCount: 0,
    timedOut: false,
    overSuggestedTime: false,
  };
}

/**
 * Format milliseconds into a concise human string (`0:45`, `2m 14s`, etc.).
 * @param {number} ms
 * @returns {string}
 */
export function formatDuration(ms) {
  const safe = Math.max(0, Math.round(ms / 1000));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Create a timing controller bound to a session's answers map.
 * @param {{ now?: () => number, wallClock?: () => string }} [clock]
 */
export function createTimerController(clock = {}) {
  const now =
    clock.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  const wallClock = clock.wallClock ?? (() => new Date().toISOString());

  /** @type {string | null} */
  let activeQuestionId = null;
  /** @type {number | null} */
  let segmentStartMs = null;
  let paused = false;
  let pausedCount = 0;
  let pausedDurationMs = 0;
  /** @type {number | null} */
  let pauseStartMs = null;

  /**
   * Flush elapsed monotonic time into the active question's timing record.
   * @param {Record<string, any>} answers
   * @param {Map<string, any>} [questionMap]
   */
  function flush(answers, questionMap) {
    if (!activeQuestionId || paused || segmentStartMs === null) return;
    const t = now();
    const delta = Math.max(0, t - segmentStartMs);
    segmentStartMs = t;
    const ans = answers[activeQuestionId];
    if (!ans) return;
    ans.timing = ans.timing || createEmptyTiming();
    ans.timing.activeDurationMs = Math.round(ans.timing.activeDurationMs + delta);

    const q = questionMap?.get(activeQuestionId);
    if (q?.suggestedTimeSec && ans.timing.activeDurationMs > q.suggestedTimeSec * 1000) {
      ans.timing.overSuggestedTime = true;
    }
    if (q?.timeLimitSec && ans.timing.activeDurationMs >= q.timeLimitSec * 1000) {
      ans.timing.timedOut = true;
    }
  }

  return {
    /**
     * Transition focus to a question (incrementing visitCount and starting clock).
     * @param {string | null} questionId
     * @param {Record<string, any>} answers
     * @param {Map<string, any>} [questionMap]
     */
    focusQuestion(questionId, answers, questionMap) {
      flush(answers, questionMap);
      activeQuestionId = questionId;
      if (!questionId) {
        segmentStartMs = null;
        return;
      }
      const ans = answers[questionId];
      if (ans) {
        ans.timing = ans.timing || createEmptyTiming();
        if (!ans.timing.firstViewedAt) {
          ans.timing.firstViewedAt = wallClock();
        }
        ans.timing.visitCount += 1;
      }
      segmentStartMs = paused ? null : now();
    },

    /**
     * Record a user interaction on a question (updates timeToFirstInputMs and answerChangeCount).
     * @param {string} questionId
     * @param {Record<string, any>} answers
     * @param {boolean} [isAnswerChange=false]
     * @param {Map<string, any>} [questionMap]
     */
    recordInteraction(questionId, answers, isAnswerChange = false, questionMap) {
      if (activeQuestionId === questionId) {
        flush(answers, questionMap);
      }
      const ans = answers[questionId];
      if (!ans) return;
      ans.timing = ans.timing || createEmptyTiming();
      const iso = wallClock();
      if (!ans.timing.firstInteractedAt) {
        ans.timing.firstInteractedAt = iso;
        ans.timing.timeToFirstInputMs = ans.timing.activeDurationMs;
      }
      ans.timing.lastModifiedAt = iso;
      if (isAnswerChange) {
        ans.timing.answerChangeCount += 1;
      }
    },

    /**
     * Pause timing (e.g., tab blur or manual pause).
     * @param {Record<string, any>} answers
     * @param {Map<string, any>} [questionMap]
     */
    pause(answers, questionMap) {
      if (paused) return;
      flush(answers, questionMap);
      paused = true;
      pausedCount += 1;
      pauseStartMs = now();
      segmentStartMs = null;
    },

    /** Resume timing. */
    resume() {
      if (!paused) return;
      paused = false;
      if (pauseStartMs !== null) {
        pausedDurationMs += Math.max(0, now() - pauseStartMs);
        pauseStartMs = null;
      }
      if (activeQuestionId) {
        segmentStartMs = now();
      }
    },

    flush,

    /** @returns {boolean} */
    isPaused() {
      return paused;
    },

    /** @returns {{ pausedCount: number, pausedDurationMs: number }} */
    getPauseStats() {
      return { pausedCount, pausedDurationMs: Math.round(pausedDurationMs) };
    },
  };
}

/**
 * Compute session-level timing summary across visible questions.
 * @param {any[]} visibleQuestions
 * @param {Record<string, any>} answers
 * @param {string} startedAt
 * @param {string | null} completedAt
 */
export function computeTimingSummary(visibleQuestions, answers, startedAt, completedAt) {
  let totalActiveMs = 0;
  let timedOutCount = 0;
  let fastest = null;
  let slowest = null;

  for (const q of visibleQuestions) {
    const ms = answers[q.id]?.timing?.activeDurationMs ?? 0;
    totalActiveMs += ms;
    if (answers[q.id]?.timing?.timedOut) timedOutCount += 1;
    if (ms > 0) {
      if (!fastest || ms < fastest.ms) fastest = { questionId: q.id, ms };
      if (!slowest || ms > slowest.ms) slowest = { questionId: q.id, ms };
    }
  }

  const startMs = Date.parse(startedAt);
  const endMs = completedAt ? Date.parse(completedAt) : Date.now();
  const totalWallMs =
    Number.isFinite(startMs) && Number.isFinite(endMs)
      ? Math.max(0, endMs - startMs)
      : totalActiveMs;
  const count = visibleQuestions.length || 1;

  return {
    totalActiveMs,
    totalWallMs,
    avgActiveMsPerQuestion: Math.round(totalActiveMs / count),
    timedOutCount,
    fastestQuestionId: fastest?.questionId ?? null,
    slowestQuestionId: slowest?.questionId ?? null,
  };
}
