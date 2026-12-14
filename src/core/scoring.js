/**
 * Mode-specific evaluation engine:
 * - Quiz grading & per-question correctness
 * - Entertainment poll weighted trait/archetype scoring
 * - Technical decision recommendation acceptance & deviation analysis
 */
import { getVisibleQuestions } from './branching.js';

/**
 * Compare two sets of option IDs for exact equality.
 * @param {string[]} a
 * @param {string[]} b
 */
function setsEqual(a, b) {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((x) => setB.has(x));
}

/**
 * Evaluate a quiz session against answerKey definitions.
 * @param {any} questionnaire
 * @param {Record<string, any>} answers
 */
export function evaluateQuiz(questionnaire, answers) {
  const visible = getVisibleQuestions(questionnaire, answers);
  let score = 0;
  let maxScore = 0;
  let correctCount = 0;
  let gradedCount = 0;
  /** @type {Array<{ questionId: string, correct: boolean, pointsEarned: number, pointsPossible: number, correctOptionIds: string[], explanation?: string }>} */
  const breakdown = [];

  for (const q of visible) {
    if (
      !q.answerKey ||
      !Array.isArray(q.answerKey.correctOptionIds) ||
      q.answerKey.correctOptionIds.length === 0
    ) {
      continue;
    }
    gradedCount += 1;
    const pts = q.answerKey.points ?? 1;
    maxScore += pts;
    const selected = answers[q.id]?.selectedOptionIds ?? [];
    const correct = setsEqual(selected, q.answerKey.correctOptionIds);
    const earned = correct ? pts : 0;
    if (correct) correctCount += 1;
    score += earned;
    breakdown.push({
      questionId: q.id,
      correct,
      pointsEarned: earned,
      pointsPossible: pts,
      correctOptionIds: q.answerKey.correctOptionIds,
      explanation: q.answerKey.explanation,
    });
  }

  return {
    kind: 'quiz',
    score,
    maxScore,
    percent: maxScore > 0 ? Math.round((score / maxScore) * 100) : 0,
    correctCount,
    gradedCount,
    breakdown,
  };
}

/**
 * Evaluate an entertainment/personality poll ("What type of flower are you?").
 * Deterministic tie-breaking: total score desc -> max single contribution desc -> declaration order.
 * @param {any} questionnaire
 * @param {Record<string, any>} answers
 */
export function evaluatePoll(questionnaire, answers) {
  const visible = getVisibleQuestions(questionnaire, answers);
  /** @type {Record<string, number>} */
  const totals = {};
  /** @type {Record<string, number>} */
  const maxSingle = {};

  for (const outcome of questionnaire.outcomes ?? []) {
    totals[outcome.id] = 0;
    maxSingle[outcome.id] = 0;
  }

  for (const q of visible) {
    const selected = new Set(answers[q.id]?.selectedOptionIds ?? []);
    for (const opt of q.options ?? []) {
      if (!selected.has(opt.id) || !opt.weights) continue;
      for (const [outcomeId, weight] of Object.entries(opt.weights)) {
        const w = Number(weight) || 0;
        totals[outcomeId] = (totals[outcomeId] ?? 0) + w;
        maxSingle[outcomeId] = Math.max(maxSingle[outcomeId] ?? 0, w);
      }
    }
  }

  const orderIndex = new Map((questionnaire.outcomes ?? []).map((o, idx) => [o.id, idx]));
  const totalPositive = Object.values(totals).reduce((acc, v) => acc + Math.max(0, v), 0);

  const ranked = Object.entries(totals)
    .map(([id, score]) => {
      const outcome = (questionnaire.outcomes ?? []).find((o) => o.id === id) ?? {
        id,
        title: id,
        subtitle: '',
        description: '',
        traits: [],
        badge: '',
      };
      return {
        ...outcome,
        score,
        percent: totalPositive > 0 ? Math.round((Math.max(0, score) / totalPositive) * 100) : 0,
      };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const msDiff = (maxSingle[b.id] ?? 0) - (maxSingle[a.id] ?? 0);
      if (msDiff !== 0) return msDiff;
      return (orderIndex.get(a.id) ?? 999) - (orderIndex.get(b.id) ?? 999);
    });

  return {
    kind: 'poll',
    dimensionScores: totals,
    winningOutcome: ranked[0] ?? null,
    rankedOutcomes: ranked,
  };
}

/**
 * Evaluate technical decision choices against agent-recommended defaults.
 * @param {any} questionnaire
 * @param {Record<string, any>} answers
 */
export function evaluateDecision(questionnaire, answers) {
  const visible = getVisibleQuestions(questionnaire, answers);
  /** @type {string[]} */
  const acceptedRecommendations = [];
  /** @type {Array<{ questionId: string, prompt: string, recommendedOptionIds: string[], selectedOptionIds: string[], rationale: string }>} */
  const deviations = [];

  for (const q of visible) {
    const recIds = (q.options ?? []).filter((o) => o.recommended).map((o) => o.id);
    if (recIds.length === 0) continue;
    const ans = answers[q.id];
    const selected = ans?.selectedOptionIds ?? [];
    if (selected.length === 0 && !ans?.otherText) continue;

    if (setsEqual(selected, recIds) && !ans?.otherText) {
      for (const id of recIds) {
        acceptedRecommendations.push(`${q.id}:${id}`);
      }
    } else {
      const optionNotes = Object.entries(ans?.optionComments ?? {})
        .filter(([, text]) => String(text).trim())
        .map(([optId, text]) => `[${optId}] ${String(text).trim()}`);
      const rationaleParts = [];
      if (ans?.questionComment?.trim()) rationaleParts.push(ans.questionComment.trim());
      if (ans?.otherText?.trim()) rationaleParts.push(`Other: ${ans.otherText.trim()}`);
      if (optionNotes.length > 0) rationaleParts.push(optionNotes.join(' | '));
      deviations.push({
        questionId: q.id,
        prompt: q.prompt,
        recommendedOptionIds: recIds,
        selectedOptionIds: selected,
        rationale: rationaleParts.join(' — '),
      });
    }
  }

  return {
    kind: 'decision',
    acceptedRecommendations,
    deviations,
  };
}

/**
 * Evaluate interview prep / guided freeform requirement self-check coverage.
 * @param {any} questionnaire
 * @param {Record<string, any>} answers
 */
export function evaluatePrep(questionnaire, answers) {
  const visible = getVisibleQuestions(questionnaire, answers);
  let totalRequirements = 0;
  let addressedCount = 0;
  let requiredCount = 0;
  let requiredAddressedCount = 0;
  /** @type {Array<{ questionId: string, prompt: string, totalRequirements: number, requiredCount: number, addressedCount: number, requiredAddressedCount: number, addressedRequirementIds: string[], missingRequirementIds: string[], coveragePercent: number }>} */
  const breakdown = [];

  for (const q of visible) {
    const reqs = q.requirements ?? [];
    if (reqs.length === 0) continue;
    const addressedSet = new Set(answers[q.id]?.addressedRequirementIds ?? []);
    const addressedIds = reqs.filter((r) => addressedSet.has(r.id)).map((r) => r.id);
    const reqItems = reqs.filter((r) => r.required !== false);
    const reqAddressed = reqItems.filter((r) => addressedSet.has(r.id)).length;
    const missingIds = reqItems.filter((r) => !addressedSet.has(r.id)).map((r) => r.id);

    totalRequirements += reqs.length;
    addressedCount += addressedIds.length;
    requiredCount += reqItems.length;
    requiredAddressedCount += reqAddressed;

    breakdown.push({
      questionId: q.id,
      prompt: q.prompt,
      totalRequirements: reqs.length,
      requiredCount: reqItems.length,
      addressedCount: addressedIds.length,
      requiredAddressedCount: reqAddressed,
      addressedRequirementIds: addressedIds,
      missingRequirementIds: missingIds,
      coveragePercent: reqs.length > 0 ? Math.round((addressedIds.length / reqs.length) * 100) : 0,
    });
  }

  if (totalRequirements === 0) return null;

  return {
    kind: 'prep',
    totalRequirements,
    addressedCount,
    requiredCount,
    requiredAddressedCount,
    coveragePercent: Math.round((addressedCount / totalRequirements) * 100),
    breakdown,
  };
}

/**
 * Dispatch evaluation based on questionnaire mode.
 * @param {any} questionnaire
 * @param {Record<string, any>} answers
 */
export function evaluateSession(questionnaire, answers) {
  switch (questionnaire.mode) {
    case 'quiz':
      return evaluateQuiz(questionnaire, answers);
    case 'poll':
      return evaluatePoll(questionnaire, answers);
    case 'decision':
      return evaluateDecision(questionnaire, answers);
    case 'prep':
      return evaluatePrep(questionnaire, answers);
    default:
      return evaluatePrep(questionnaire, answers);
  }
}
