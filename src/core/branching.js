/**
 * Declarative conditional visibility (`showIf`) evaluator.
 * Pure, deterministic, zero eval().
 */

/**
 * Extract normalized answer values for predicate evaluation.
 * @param {any} answer
 */
function extractAnswerValues(answer) {
  if (!answer) return { ids: [], text: '', empty: true };
  const ids = Array.isArray(answer.selectedOptionIds) ? answer.selectedOptionIds : [];
  const text = (answer.freeformText || answer.otherText || '').trim();
  const hasRating = typeof answer.ratingValue === 'number';
  const empty = ids.length === 0 && !text && !hasRating;
  return {
    ids,
    text,
    rating: hasRating ? String(answer.ratingValue) : '',
    empty,
  };
}

/**
 * Evaluate a `showIf` predicate tree against current answers map.
 * @param {any} predicate
 * @param {Record<string, any>} answers
 * @param {number} [depth=0]
 * @returns {boolean}
 */
export function evaluateShowIf(predicate, answers, depth = 0) {
  if (!predicate || typeof predicate !== 'object') return true;
  if (depth > 8) return false;

  if (Array.isArray(predicate.all)) {
    return predicate.all.every((child) => evaluateShowIf(child, answers, depth + 1));
  }
  if (Array.isArray(predicate.any)) {
    return predicate.any.some((child) => evaluateShowIf(child, answers, depth + 1));
  }
  if (predicate.not) {
    return !evaluateShowIf(predicate.not, answers, depth + 1);
  }

  const target = extractAnswerValues(answers[predicate.questionId]);
  const expected =
    predicate.value !== undefined && predicate.value !== null ? String(predicate.value) : '';

  switch (predicate.operator) {
    case 'isEmpty':
      return target.empty;
    case 'notEmpty':
      return !target.empty;
    case 'equals':
      if (target.ids.length === 1 && target.ids[0] === expected) return true;
      if (target.rating && target.rating === expected) return true;
      return target.text === expected;
    case 'notEquals':
      if (target.ids.length === 1 && target.ids[0] === expected) return false;
      if (target.rating && target.rating === expected) return false;
      return target.text !== expected;
    case 'includes':
      return target.ids.includes(expected) || (expected !== '' && target.text.includes(expected));
    case 'excludes':
      return !target.ids.includes(expected) && (expected === '' || !target.text.includes(expected));
    case 'matchesRegex':
      if (!expected) return false;
      try {
        const re = new RegExp(expected, 'i');
        return re.test(target.text) || target.ids.some((id) => re.test(id));
      } catch {
        return false;
      }
    default:
      return true;
  }
}

/**
 * Return the ordered list of currently visible questions.
 * @param {any} questionnaire
 * @param {Record<string, any>} answers
 * @returns {any[]}
 */
export function getVisibleQuestions(questionnaire, answers) {
  if (!questionnaire || !Array.isArray(questionnaire.questions)) return [];
  return questionnaire.questions.filter((q) => evaluateShowIf(q.showIf, answers));
}
