/**
 * Deterministic exporters producing agent-ready JSON, structured Markdown, and ADR Markdown.
 */
import { getVisibleQuestions } from './branching.js';
import { evaluateSession } from './scoring.js';
import { computeTimingSummary, formatDuration } from './timer.js';

/**
 * Build the canonical response envelope object.
 * @param {any} questionnaire
 * @param {any} session
 * @param {{ compact?: boolean }} [options]
 */
export function buildResponseEnvelope(questionnaire, session, options = {}) {
  const compact = Boolean(options.compact);
  const visible = getVisibleQuestions(questionnaire, session.answers);
  const timingSummary = computeTimingSummary(
    visible,
    session.answers,
    session.startedAt,
    session.completedAt
  );
  const evaluation = evaluateSession(questionnaire, session.answers);

  const answersList = visible.map((q) => {
    const a = session.answers[q.id] ?? {};
    const optMap = new Map((q.options ?? []).map((o) => [o.id, o]));
    const selectedIds = a.selectedOptionIds ?? [];
    const selectedLabels = selectedIds.map((id) => optMap.get(id)?.label ?? id);
    const nonEmptyOptComments = Object.fromEntries(
      Object.entries(a.optionComments ?? {}).filter(([, v]) => String(v).trim())
    );

    const reqs = q.requirements ?? [];
    const addressedIds = reqs.length
      ? reqs.filter((r) => (a.addressedRequirementIds ?? []).includes(r.id)).map((r) => r.id)
      : [];
    const addressedLabels = reqs.filter((r) => addressedIds.includes(r.id)).map((r) => r.label);
    const missingRequiredIds = reqs
      .filter((r) => r.required !== false && !addressedIds.includes(r.id))
      .map((r) => r.id);

    const base = {
      questionId: q.id,
      ...(compact ? {} : { prompt: q.prompt, type: q.type }),
      skipped: Boolean(a.skipped),
      flagged: Boolean(a.flagged),
      ...(q.type === 'single' || q.type === 'multi'
        ? {
            selectedOptionIds: selectedIds,
            ...(compact ? {} : { selectedLabels }),
            ...(a.otherSelected || a.otherText ? { otherText: a.otherText || '' } : {}),
          }
        : {}),
      ...(q.type === 'freeform' || q.type === 'guided'
        ? { freeformText: a.freeformText || '' }
        : {}),
      ...(reqs.length > 0
        ? {
            addressedRequirementIds: addressedIds,
            ...(compact
              ? {}
              : {
                  addressedRequirements: addressedLabels,
                  missingRequirementIds: missingRequiredIds,
                }),
          }
        : {}),
      ...(q.type === 'rating' ? { ratingValue: a.ratingValue } : {}),
      ...(a.questionComment?.trim() ? { questionComment: a.questionComment.trim() } : {}),
      ...(Object.keys(nonEmptyOptComments).length > 0
        ? { optionComments: nonEmptyOptComments }
        : {}),
      inputMethod: a.inputMethod || 'none',
      timing: {
        activeDurationMs: a.timing?.activeDurationMs ?? 0,
        timeToFirstInputMs: a.timing?.timeToFirstInputMs ?? null,
        visitCount: a.timing?.visitCount ?? 0,
        answerChangeCount: a.timing?.answerChangeCount ?? 0,
        timedOut: Boolean(a.timing?.timedOut),
      },
    };
    return base;
  });

  return {
    schemaVersion: '1.0',
    questionnaireId: questionnaire.id,
    ...(compact ? {} : { questionnaireTitle: questionnaire.title }),
    questionnaireHash: session.questionnaireHash,
    mode: questionnaire.mode,
    sessionId: session.sessionId,
    status: session.status,
    startedAt: session.startedAt,
    completedAt: session.completedAt,
    timingSummary,
    answers: answersList,
    ...(evaluation ? { evaluation } : {}),
  };
}

/**
 * Export response as formatted JSON string.
 * @param {any} questionnaire
 * @param {any} session
 * @param {{ compact?: boolean }} [options]
 * @returns {string}
 */
export function exportResponseJson(questionnaire, session, options = {}) {
  const envelope = buildResponseEnvelope(questionnaire, session, options);
  return `${JSON.stringify(envelope, null, 2)}\n`;
}

/**
 * Export response as clean, LLM-friendly Markdown (or ADR Markdown when `adr: true`).
 * @param {any} questionnaire
 * @param {any} session
 * @param {{ adr?: boolean }} [options]
 * @returns {string}
 */
export function exportResponseMarkdown(questionnaire, session, options = {}) {
  const env = buildResponseEnvelope(questionnaire, session, { compact: false });
  const visible = getVisibleQuestions(questionnaire, session.answers);
  const qMap = new Map(visible.map((q) => [q.id, q]));
  const lines = [];

  lines.push('---');
  lines.push(`questionnaire_id: ${env.questionnaireId}`);
  lines.push(`questionnaire_hash: ${env.questionnaireHash}`);
  lines.push(`mode: ${env.mode}`);
  lines.push(`session_id: ${env.sessionId}`);
  lines.push(`status: ${env.status}`);
  lines.push(`started_at: ${env.startedAt}`);
  if (env.completedAt) lines.push(`completed_at: ${env.completedAt}`);
  lines.push(`total_active_sec: ${Math.round(env.timingSummary.totalActiveMs / 1000)}`);
  if (env.evaluation?.kind === 'quiz') {
    lines.push(
      `quiz_score: ${env.evaluation.score}/${env.evaluation.maxScore} (${env.evaluation.percent}%)`
    );
  }
  if (env.evaluation?.kind === 'poll' && env.evaluation.winningOutcome) {
    lines.push(`poll_outcome: ${env.evaluation.winningOutcome.id}`);
  }
  if (env.evaluation?.kind === 'prep') {
    lines.push(
      `requirements_covered: ${env.evaluation.addressedCount}/${env.evaluation.totalRequirements} (${env.evaluation.coveragePercent}%)`
    );
  }
  lines.push('---', '');

  if (options.adr) {
    lines.push(`# ADR: ${questionnaire.title}`);
    if (questionnaire.description) lines.push('', `> ${questionnaire.description}`);
    lines.push('', '## Context & Summary', '');
    lines.push(`- **Status:** ${env.status === 'completed' ? 'Proposed / Decided' : 'Draft'}`);
    lines.push(`- **Active Review Time:** ${formatDuration(env.timingSummary.totalActiveMs)}`);
    if (env.evaluation?.kind === 'decision') {
      lines.push(
        `- **Accepted Recommendations:** ${env.evaluation.acceptedRecommendations.length}`
      );
      lines.push(`- **Deviations from Recommendations:** ${env.evaluation.deviations.length}`);
    }
    lines.push('', '## Decisions', '');
    for (const ans of env.answers) {
      const q = qMap.get(ans.questionId);
      const selected = formatAnswerLine(q, ans);
      lines.push(`### ${ans.questionId}: ${ans.prompt}`);
      lines.push(`- **Decision:** ${selected}`);
      if (ans.questionComment) lines.push(`- **Rationale:** ${ans.questionComment}`);
      if (ans.optionComments) {
        lines.push('- **Option Notes & Rejected Alternatives:**');
        for (const [optId, note] of Object.entries(ans.optionComments)) {
          const optLabel = q?.options?.find((o) => o.id === optId)?.label ?? optId;
          lines.push(`  - *${optLabel}*: ${note}`);
        }
      }
      lines.push('');
    }
    if (env.evaluation?.kind === 'decision' && env.evaluation.deviations.length > 0) {
      lines.push('## Deviations from Agent Recommendations', '');
      for (const dev of env.evaluation.deviations) {
        lines.push(
          `- **${dev.questionId}**: Recommended \`${dev.recommendedOptionIds.join(', ')}\`, selected \`${dev.selectedOptionIds.join(', ') || 'Other'}\`${dev.rationale ? ` — ${dev.rationale}` : ''}`
        );
      }
      lines.push('');
    }
    return `${lines.join('\n')}\n`;
  }

  // Standard structured Markdown
  lines.push(`# ${questionnaire.title} — Response`);
  if (questionnaire.subtitle) lines.push(`_${questionnaire.subtitle}_`);
  lines.push('');
  lines.push(
    `**Mode:** \`${env.mode}\` · **Status:** \`${env.status}\` · **Active Time:** ${formatDuration(env.timingSummary.totalActiveMs)}`
  );
  lines.push('');

  if (env.evaluation?.kind === 'quiz') {
    lines.push(
      `## Quiz Score: ${env.evaluation.score} / ${env.evaluation.maxScore} (${env.evaluation.percent}%)`,
      ''
    );
  } else if (env.evaluation?.kind === 'poll' && env.evaluation.winningOutcome) {
    const win = env.evaluation.winningOutcome;
    lines.push(`## Result: ${win.badge ? `${win.badge} ` : ''}${win.title}`);
    if (win.description) lines.push('', win.description);
    lines.push('');
  } else if (env.evaluation?.kind === 'prep') {
    lines.push(
      `## Expected Requirements Self-Check: ${env.evaluation.addressedCount} / ${env.evaluation.totalRequirements} (${env.evaluation.coveragePercent}%)`,
      ''
    );
  } else if (env.evaluation?.kind === 'decision' && env.evaluation.deviations.length > 0) {
    lines.push('## Deviations from Recommendations', '');
    for (const dev of env.evaluation.deviations) {
      lines.push(
        `- **${dev.questionId}**: Recommended \`${dev.recommendedOptionIds.join(', ')}\` → Chose \`${dev.selectedOptionIds.join(', ') || 'Other'}\`${dev.rationale ? ` (${dev.rationale})` : ''}`
      );
    }
    lines.push('');
  }

  lines.push('## Responses', '');

  for (const ans of env.answers) {
    const q = qMap.get(ans.questionId);
    const metaBadges = [`⏱ ${formatDuration(ans.timing.activeDurationMs)}`];
    if (ans.timing.answerChangeCount > 0) {
      metaBadges.push(
        `${ans.timing.answerChangeCount} change${ans.timing.answerChangeCount === 1 ? '' : 's'}`
      );
    }
    if (ans.timing.timedOut) metaBadges.push('Timed Out');
    if (ans.flagged) metaBadges.push('Flagged');

    lines.push(`### ${ans.questionId}. ${ans.prompt}`);
    lines.push(`_${metaBadges.join(' · ')}_`, '');
    lines.push(`- **Answer:** ${formatAnswerLine(q, ans)}`);
    if (ans.otherText) {
      lines.push(`- **Other:** ${ans.otherText}`);
    }
    if (q?.requirements?.length) {
      const addressed = new Set(ans.addressedRequirementIds ?? []);
      lines.push('- **Expected Requirements Checklist:**');
      for (const req of q.requirements) {
        const mark = addressed.has(req.id) ? 'x' : ' ';
        const tag = req.required === false ? ' _(optional)_' : '';
        lines.push(`  - [${mark}] ${req.label} (\`${req.id}\`)${tag}`);
      }
    }
    if (ans.questionComment) {
      lines.push(`- **Comment:** ${ans.questionComment}`);
    }
    if (ans.optionComments) {
      lines.push('- **Option Comments:**');
      for (const [optId, note] of Object.entries(ans.optionComments)) {
        const optLabel = q?.options?.find((o) => o.id === optId)?.label ?? optId;
        lines.push(`  - **${optLabel}** (\`${optId}\`): ${note}`);
      }
    }
    lines.push('');
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Format the primary answer line for Markdown export.
 * @param {any} question
 * @param {any} ans
 * @returns {string}
 */
function formatAnswerLine(question, ans) {
  if (ans.skipped) return '_Skipped_';
  if (question?.type === 'freeform' || question?.type === 'guided') {
    return ans.freeformText?.trim() ? ans.freeformText.trim() : '_No response_';
  }
  if (question?.type === 'rating') {
    return ans.ratingValue !== null && ans.ratingValue !== undefined
      ? `${ans.ratingValue} / ${question.max}`
      : '_Unrated_';
  }
  const labels = (ans.selectedOptionIds ?? []).map((id) => {
    const opt = question?.options?.find((o) => o.id === id);
    const recTag = opt?.recommended ? ' `[Recommended]`' : '';
    return opt ? `${opt.label} (\`${id}\`)${recTag}` : `\`${id}\``;
  });
  if (labels.length === 0 && ans.otherText) return `Other: ${ans.otherText}`;
  return labels.length > 0 ? labels.join(', ') : '_No selection_';
}
