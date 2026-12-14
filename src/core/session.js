/**
 * Session state model and pure mutation helpers.
 */
import { getVisibleQuestions } from './branching.js';
import { createEmptyTiming } from './timer.js';

/**
 * Generate a compact, URL-safe session ID.
 * @returns {string}
 */
export function generateSessionId() {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:T.Z]/g, '')
    .slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 8);
  return `sess_${stamp}_${rand}`;
}

/**
 * Create an empty answer record for a question.
 * @param {string} questionId
 */
export function createEmptyAnswer(questionId) {
  return {
    questionId,
    selectedOptionIds: /** @type {string[]} */ ([]),
    otherSelected: false,
    otherText: '',
    freeformText: '',
    addressedRequirementIds: /** @type {string[]} */ ([]),
    ratingValue: /** @type {number | null} */ (null),
    questionComment: '',
    optionComments: /** @type {Record<string, string>} */ ({}),
    skipped: false,
    flagged: false,
    inputMethod: /** @type {'none'|'pointer'|'keyboard'|'speech'|'mixed'} */ ('none'),
    timing: createEmptyTiming(),
  };
}

/**
 * Create a new interview session state.
 * @param {any} questionnaire
 * @param {string} questionnaireHash
 * @param {string} [sessionId]
 */
export function createSession(questionnaire, questionnaireHash, sessionId = generateSessionId()) {
  const nowIso = new Date().toISOString();
  /** @type {Record<string, any>} */
  const answers = {};
  for (const q of questionnaire.questions) {
    answers[q.id] = createEmptyAnswer(q.id);
  }
  return {
    schemaVersion: '1.0',
    sessionId,
    questionnaireId: questionnaire.id,
    questionnaireTitle: questionnaire.title,
    questionnaireHash,
    mode: questionnaire.mode,
    status: /** @type {'in_progress'|'completed'} */ ('in_progress'),
    startedAt: nowIso,
    updatedAt: nowIso,
    completedAt: /** @type {string | null} */ (null),
    currentQuestionId: questionnaire.questions[0]?.id ?? null,
    blindMode: false,
    answers,
  };
}

/**
 * Record the input modality used on a question (upgrades to 'mixed' if multiple used).
 * @param {any} answer
 * @param {'pointer'|'keyboard'|'speech'} method
 */
export function trackInputMethod(answer, method) {
  if (answer.inputMethod === 'none') {
    answer.inputMethod = method;
  } else if (answer.inputMethod !== method) {
    answer.inputMethod = 'mixed';
  }
}

/**
 * Select or toggle an option on a question, enforcing single/multi, exclusive, and maxSelect rules.
 * @param {any} question
 * @param {any} answer
 * @param {string} optionId
 * @param {'pointer'|'keyboard'|'speech'} [method='pointer']
 * @returns {{ changed: boolean, reason?: string }}
 */
export function toggleOption(question, answer, optionId, method = 'pointer') {
  const opt = (question.options ?? []).find((o) => o.id === optionId);
  if (!opt) return { changed: false, reason: 'unknown_option' };

  answer.skipped = false;
  trackInputMethod(answer, method);

  if (question.type === 'single') {
    const already =
      answer.selectedOptionIds.length === 1 && answer.selectedOptionIds[0] === optionId;
    if (already && !answer.otherSelected) return { changed: false };
    answer.selectedOptionIds = [optionId];
    answer.otherSelected = false;
    return { changed: true };
  }

  // Multi-select
  const exists = answer.selectedOptionIds.includes(optionId);
  if (exists) {
    answer.selectedOptionIds = answer.selectedOptionIds.filter((id) => id !== optionId);
    return { changed: true };
  }

  // Exclusive option (e.g. "None of the above") clears all other selections & Other
  if (opt.exclusive) {
    answer.selectedOptionIds = [optionId];
    answer.otherSelected = false;
    return { changed: true };
  }

  // Selecting a non-exclusive option clears any previously selected exclusive options
  const exclusiveIds = new Set(
    (question.options ?? []).filter((o) => o.exclusive).map((o) => o.id)
  );
  const filtered = answer.selectedOptionIds.filter((id) => !exclusiveIds.has(id));
  const totalSelected = filtered.length + (answer.otherSelected ? 1 : 0);
  if (question.maxSelect && totalSelected >= question.maxSelect) {
    return { changed: false, reason: 'max_select_reached' };
  }
  answer.selectedOptionIds = [...filtered, optionId];
  return { changed: true };
}

/**
 * Toggle the "Other" free-form choice on an MCQ question.
 * @param {any} question
 * @param {any} answer
 * @param {boolean} selected
 * @param {'pointer'|'keyboard'|'speech'} [method='pointer']
 */
export function setOtherSelected(question, answer, selected, method = 'pointer') {
  answer.skipped = false;
  trackInputMethod(answer, method);
  if (question.type === 'single') {
    if (selected) {
      answer.selectedOptionIds = [];
      answer.otherSelected = true;
    } else {
      answer.otherSelected = false;
    }
    return true;
  }
  if (selected) {
    const exclusiveIds = new Set(
      (question.options ?? []).filter((o) => o.exclusive).map((o) => o.id)
    );
    answer.selectedOptionIds = answer.selectedOptionIds.filter((id) => !exclusiveIds.has(id));
  }
  answer.otherSelected = selected;
  return true;
}

/**
 * Toggle whether the user has self-checked a guided/freeform expected requirement.
 * @param {any} question
 * @param {any} answer
 * @param {string} requirementId
 * @param {'pointer'|'keyboard'|'speech'} [method='pointer']
 * @returns {{ changed: boolean, addressed?: boolean, reason?: string }}
 */
export function toggleRequirement(question, answer, requirementId, method = 'pointer') {
  const req = (question.requirements ?? []).find((r) => r.id === requirementId);
  if (!req) return { changed: false, reason: 'unknown_requirement' };

  answer.skipped = false;
  trackInputMethod(answer, method);
  if (!Array.isArray(answer.addressedRequirementIds)) {
    answer.addressedRequirementIds = [];
  }
  const exists = answer.addressedRequirementIds.includes(requirementId);
  if (exists) {
    answer.addressedRequirementIds = answer.addressedRequirementIds.filter(
      (id) => id !== requirementId
    );
    return { changed: true, addressed: false };
  }
  answer.addressedRequirementIds = [...answer.addressedRequirementIds, requirementId];
  return { changed: true, addressed: true };
}

/**
 * Determine whether a question currently has a substantive answer.
 * @param {any} question
 * @param {any} answer
 * @returns {boolean}
 */
export function isQuestionAnswered(question, answer) {
  if (!answer) return false;
  if (question.type === 'freeform' || question.type === 'guided') {
    const hasText = Boolean((answer.freeformText || '').trim());
    if (!hasText) return false;
    if (question.requireAllChecks && (question.requirements?.length ?? 0) > 0) {
      const addressed = new Set(answer.addressedRequirementIds ?? []);
      const requiredReqs = question.requirements.filter((r) => r.required !== false);
      return requiredReqs.every((r) => addressed.has(r.id));
    }
    return true;
  }
  if (question.type === 'rating') {
    return typeof answer.ratingValue === 'number';
  }
  const count =
    (answer.selectedOptionIds?.length ?? 0) +
    (answer.otherSelected && (answer.otherText || '').trim() ? 1 : 0);
  if (question.type === 'multi' && question.minSelect > 0) {
    return count >= question.minSelect;
  }
  return count > 0;
}

/**
 * Validate whether all visible required questions are satisfied.
 * @param {any} questionnaire
 * @param {Record<string, any>} answers
 * @returns {{ complete: boolean, missingQuestionIds: string[], answeredCount: number, totalVisible: number }}
 */
export function validateSessionCompletion(questionnaire, answers) {
  const visible = getVisibleQuestions(questionnaire, answers);
  const missingQuestionIds = [];
  let answeredCount = 0;

  for (const q of visible) {
    const answered = isQuestionAnswered(q, answers[q.id]);
    if (answered) answeredCount += 1;
    if (q.required && !answered) {
      missingQuestionIds.push(q.id);
    }
  }

  return {
    complete: missingQuestionIds.length === 0,
    missingQuestionIds,
    answeredCount,
    totalVisible: visible.length,
  };
}
