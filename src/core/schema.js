/**
 * Questionnaire schema v1.0 validator, normalizer, and structured diagnostics.
 */

export const SCHEMA_VERSION = '1.0';
export const VALID_MODES = /** @type {const} */ (['intake', 'prep', 'quiz', 'poll', 'decision']);
export const VALID_QUESTION_TYPES = /** @type {const} */ ([
  'single',
  'multi',
  'freeform',
  'guided',
  'rating',
]);
export const VALID_OPERATORS = /** @type {const} */ ([
  'equals',
  'notEquals',
  'includes',
  'excludes',
  'isEmpty',
  'notEmpty',
  'matchesRegex',
]);

export const LIMITS = {
  maxQuestions: 500,
  maxOptionsPerQuestion: 50,
  maxRequirementsPerQuestion: 30,
  maxBranchDepth: 8,
};

/**
 * @typedef {{ code: string, severity: 'error'|'warning', path: string, message: string, hint?: string }} Diagnostic
 */

/**
 * Validate a showIf predicate tree recursively.
 * @param {unknown} pred
 * @param {string} path
 * @param {Set<string>} questionIds
 * @param {Diagnostic[]} diags
 * @param {number} [depth=0]
 */
function validateShowIf(pred, path, questionIds, diags, depth = 0) {
  if (depth > LIMITS.maxBranchDepth) {
    diags.push({
      code: 'E_BRANCH_DEPTH',
      severity: 'error',
      path,
      message: `Branching predicate exceeds max depth of ${LIMITS.maxBranchDepth}.`,
    });
    return;
  }
  if (!pred || typeof pred !== 'object' || Array.isArray(pred)) {
    diags.push({
      code: 'E_BRANCH_INVALID',
      severity: 'error',
      path,
      message: 'showIf must be an object.',
    });
    return;
  }
  const p = /** @type {Record<string, unknown>} */ (pred);
  if ('all' in p) {
    if (!Array.isArray(p.all)) {
      diags.push({
        code: 'E_BRANCH_ALL',
        severity: 'error',
        path: `${path}.all`,
        message: '"all" must be an array of predicates.',
      });
      return;
    }
    p.all.forEach((child, i) =>
      validateShowIf(child, `${path}.all[${i}]`, questionIds, diags, depth + 1)
    );
    return;
  }
  if ('any' in p) {
    if (!Array.isArray(p.any)) {
      diags.push({
        code: 'E_BRANCH_ANY',
        severity: 'error',
        path: `${path}.any`,
        message: '"any" must be an array of predicates.',
      });
      return;
    }
    p.any.forEach((child, i) =>
      validateShowIf(child, `${path}.any[${i}]`, questionIds, diags, depth + 1)
    );
    return;
  }
  if ('not' in p) {
    validateShowIf(p.not, `${path}.not`, questionIds, diags, depth + 1);
    return;
  }
  if (typeof p.questionId !== 'string' || !p.questionId.trim()) {
    diags.push({
      code: 'E_BRANCH_QID',
      severity: 'error',
      path: `${path}.questionId`,
      message: 'Leaf showIf predicate requires a string questionId.',
    });
  } else if (!questionIds.has(p.questionId)) {
    diags.push({
      code: 'W_BRANCH_UNKNOWN_QID',
      severity: 'warning',
      path: `${path}.questionId`,
      message: `showIf references unknown questionId "${p.questionId}".`,
    });
  }
  if (
    typeof p.operator !== 'string' ||
    !VALID_OPERATORS.includes(/** @type {any} */ (p.operator))
  ) {
    diags.push({
      code: 'E_BRANCH_OP',
      severity: 'error',
      path: `${path}.operator`,
      message: `Invalid operator "${String(p.operator)}". Expected one of: ${VALID_OPERATORS.join(', ')}.`,
    });
  }
}

/**
 * Validate and normalize a raw questionnaire object.
 * @param {unknown} raw
 * @returns {{ valid: boolean, questionnaire: any | null, diagnostics: Diagnostic[] }}
 */
export function validateQuestionnaire(raw) {
  /** @type {Diagnostic[]} */
  const diagnostics = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    diagnostics.push({
      code: 'E_ROOT_OBJECT',
      severity: 'error',
      path: '$',
      message: 'Questionnaire must be a JSON object.',
    });
    return { valid: false, questionnaire: null, diagnostics };
  }

  const input = /** @type {Record<string, unknown>} */ (raw);

  if (input.schemaVersion !== undefined && input.schemaVersion !== SCHEMA_VERSION) {
    diagnostics.push({
      code: 'W_SCHEMA_VERSION',
      severity: 'warning',
      path: '$.schemaVersion',
      message: `Unknown schemaVersion "${String(input.schemaVersion)}"; attempting v${SCHEMA_VERSION} compatibility.`,
    });
  }

  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title) {
    diagnostics.push({
      code: 'E_MISSING_TITLE',
      severity: 'error',
      path: '$.title',
      message: 'Questionnaire requires a non-empty "title" string.',
    });
  }

  const mode = typeof input.mode === 'string' ? input.mode : 'intake';
  if (!VALID_MODES.includes(/** @type {any} */ (mode))) {
    diagnostics.push({
      code: 'E_INVALID_MODE',
      severity: 'error',
      path: '$.mode',
      message: `Invalid mode "${mode}". Expected one of: ${VALID_MODES.join(', ')}.`,
    });
  }

  if (!Array.isArray(input.questions) || input.questions.length === 0) {
    diagnostics.push({
      code: 'E_MISSING_QUESTIONS',
      severity: 'error',
      path: '$.questions',
      message: 'Questionnaire must include a non-empty "questions" array.',
    });
    return { valid: false, questionnaire: null, diagnostics };
  }

  if (input.questions.length > LIMITS.maxQuestions) {
    diagnostics.push({
      code: 'E_TOO_MANY_QUESTIONS',
      severity: 'error',
      path: '$.questions',
      message: `Questionnaire exceeds maximum of ${LIMITS.maxQuestions} questions.`,
    });
    return { valid: false, questionnaire: null, diagnostics };
  }

  const questionIds = new Set();
  const normalizedQuestions = [];

  for (let i = 0; i < input.questions.length; i++) {
    const qPath = `$.questions[${i}]`;
    const qRaw = input.questions[i];
    if (!qRaw || typeof qRaw !== 'object' || Array.isArray(qRaw)) {
      diagnostics.push({
        code: 'E_QUESTION_OBJECT',
        severity: 'error',
        path: qPath,
        message: 'Question entry must be an object.',
      });
      continue;
    }
    const q = /** @type {Record<string, unknown>} */ (qRaw);
    const id = typeof q.id === 'string' && q.id.trim() ? q.id.trim() : `q${i + 1}`;
    if (questionIds.has(id)) {
      diagnostics.push({
        code: 'E_DUPLICATE_QID',
        severity: 'error',
        path: `${qPath}.id`,
        message: `Duplicate question id "${id}".`,
      });
    }
    questionIds.add(id);

    const prompt = typeof q.prompt === 'string' ? q.prompt.trim() : '';
    if (!prompt) {
      diagnostics.push({
        code: 'E_MISSING_PROMPT',
        severity: 'error',
        path: `${qPath}.prompt`,
        message: `Question "${id}" requires a non-empty "prompt".`,
      });
    }

    const type = typeof q.type === 'string' ? q.type : 'single';
    if (!VALID_QUESTION_TYPES.includes(/** @type {any} */ (type))) {
      diagnostics.push({
        code: 'E_INVALID_QTYPE',
        severity: 'error',
        path: `${qPath}.type`,
        message: `Question "${id}" has invalid type "${type}".`,
      });
    }

    const normalizedOptions = [];
    if (type === 'single' || type === 'multi') {
      if (!Array.isArray(q.options) || q.options.length === 0) {
        diagnostics.push({
          code: 'E_MISSING_OPTIONS',
          severity: 'error',
          path: `${qPath}.options`,
          message: `Multiple-choice question "${id}" requires a non-empty "options" array.`,
        });
      } else {
        if (q.options.length > LIMITS.maxOptionsPerQuestion) {
          diagnostics.push({
            code: 'E_TOO_MANY_OPTIONS',
            severity: 'error',
            path: `${qPath}.options`,
            message: `Question "${id}" exceeds maximum of ${LIMITS.maxOptionsPerQuestion} options.`,
          });
        }
        const optIds = new Set();
        for (let j = 0; j < Math.min(q.options.length, LIMITS.maxOptionsPerQuestion); j++) {
          const oRaw = q.options[j];
          const oPath = `${qPath}.options[${j}]`;
          if (typeof oRaw === 'string') {
            const oId = `opt_${j + 1}`;
            optIds.add(oId);
            normalizedOptions.push({ id: oId, label: oRaw });
            continue;
          }
          if (!oRaw || typeof oRaw !== 'object' || Array.isArray(oRaw)) {
            diagnostics.push({
              code: 'E_OPTION_OBJECT',
              severity: 'error',
              path: oPath,
              message: 'Option must be an object or string.',
            });
            continue;
          }
          const o = /** @type {Record<string, unknown>} */ (oRaw);
          const oId = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : `opt_${j + 1}`;
          if (optIds.has(oId)) {
            diagnostics.push({
              code: 'E_DUPLICATE_OPTID',
              severity: 'error',
              path: `${oPath}.id`,
              message: `Duplicate option id "${oId}" in question "${id}".`,
            });
          }
          optIds.add(oId);
          const label = typeof o.label === 'string' ? o.label.trim() : '';
          if (!label) {
            diagnostics.push({
              code: 'E_MISSING_OPTLABEL',
              severity: 'error',
              path: `${oPath}.label`,
              message: `Option "${oId}" in question "${id}" requires a non-empty "label".`,
            });
          }
          normalizedOptions.push({
            id: oId,
            label,
            description: typeof o.description === 'string' ? o.description : undefined,
            recommended: Boolean(o.recommended),
            recommendedReason:
              typeof o.recommendedReason === 'string' ? o.recommendedReason : undefined,
            exclusive: Boolean(o.exclusive),
            pros: Array.isArray(o.pros) ? o.pros.map(String) : undefined,
            cons: Array.isArray(o.cons) ? o.cons.map(String) : undefined,
            weights:
              o.weights && typeof o.weights === 'object' && !Array.isArray(o.weights)
                ? Object.fromEntries(Object.entries(o.weights).map(([k, v]) => [k, Number(v) || 0]))
                : undefined,
          });
        }
      }
    }

    if (type === 'guided' && Array.isArray(q.options) && q.options.length > 0) {
      diagnostics.push({
        code: 'W_GUIDED_OPTIONS_IGNORED',
        severity: 'warning',
        path: `${qPath}.options`,
        message: `Guided freeform question "${id}" does not use multiple-choice options; ignoring "options" in favor of "requirements".`,
      });
    }

    const normalizedRequirements = [];
    if (type === 'guided' || Array.isArray(q.requirements)) {
      if (type === 'guided' && (!Array.isArray(q.requirements) || q.requirements.length === 0)) {
        diagnostics.push({
          code: 'E_MISSING_REQUIREMENTS',
          severity: 'error',
          path: `${qPath}.requirements`,
          message: `Guided freeform question "${id}" requires a non-empty "requirements" array.`,
        });
      } else if (Array.isArray(q.requirements)) {
        if (q.requirements.length > LIMITS.maxRequirementsPerQuestion) {
          diagnostics.push({
            code: 'E_TOO_MANY_REQUIREMENTS',
            severity: 'error',
            path: `${qPath}.requirements`,
            message: `Question "${id}" exceeds maximum of ${LIMITS.maxRequirementsPerQuestion} requirements.`,
          });
        }
        const reqIds = new Set();
        for (
          let j = 0;
          j < Math.min(q.requirements.length, LIMITS.maxRequirementsPerQuestion);
          j++
        ) {
          const rRaw = q.requirements[j];
          const rPath = `${qPath}.requirements[${j}]`;
          if (typeof rRaw === 'string') {
            const label = rRaw.trim();
            if (!label) {
              diagnostics.push({
                code: 'E_MISSING_REQLABEL',
                severity: 'error',
                path: rPath,
                message: `Requirement in question "${id}" cannot be empty.`,
              });
              continue;
            }
            const rId = `req_${j + 1}`;
            reqIds.add(rId);
            normalizedRequirements.push({ id: rId, label, required: true });
            continue;
          }
          if (!rRaw || typeof rRaw !== 'object' || Array.isArray(rRaw)) {
            diagnostics.push({
              code: 'E_REQUIREMENT_OBJECT',
              severity: 'error',
              path: rPath,
              message: 'Requirement must be an object or string.',
            });
            continue;
          }
          const r = /** @type {Record<string, unknown>} */ (rRaw);
          const rId = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `req_${j + 1}`;
          if (reqIds.has(rId)) {
            diagnostics.push({
              code: 'E_DUPLICATE_REQID',
              severity: 'error',
              path: `${rPath}.id`,
              message: `Duplicate requirement id "${rId}" in question "${id}".`,
            });
          }
          reqIds.add(rId);
          const label = typeof r.label === 'string' ? r.label.trim() : '';
          if (!label) {
            diagnostics.push({
              code: 'E_MISSING_REQLABEL',
              severity: 'error',
              path: `${rPath}.label`,
              message: `Requirement "${rId}" in question "${id}" requires a non-empty "label".`,
            });
          }
          normalizedRequirements.push({
            id: rId,
            label,
            description:
              typeof r.description === 'string' && r.description.trim()
                ? r.description.trim()
                : undefined,
            required: r.required !== false,
            tip: typeof r.tip === 'string' && r.tip.trim() ? r.tip.trim() : undefined,
            strategy:
              typeof r.strategy === 'string' && r.strategy.trim() ? r.strategy.trim() : undefined,
          });
        }
      }
    }

    const normalizedTips = Array.isArray(q.tips)
      ? q.tips.map((t) => String(t).trim()).filter(Boolean)
      : [];
    const normalizedStrategies = Array.isArray(q.strategies)
      ? q.strategies.map((s) => String(s).trim()).filter(Boolean)
      : [];

    normalizedQuestions.push({
      id,
      sectionId: typeof q.sectionId === 'string' ? q.sectionId : undefined,
      type,
      prompt,
      context: typeof q.context === 'string' ? q.context : undefined,
      speechPrompt: typeof q.speechPrompt === 'string' ? q.speechPrompt : undefined,
      required: Boolean(q.required),
      allowOther: Boolean(q.allowOther),
      otherPlaceholder:
        typeof q.otherPlaceholder === 'string' ? q.otherPlaceholder : 'Specify other...',
      allowComment: q.allowComment !== false,
      allowOptionComments: q.allowOptionComments !== false,
      minSelect: typeof q.minSelect === 'number' ? q.minSelect : 0,
      maxSelect: typeof q.maxSelect === 'number' ? q.maxSelect : null,
      placeholder:
        typeof q.placeholder === 'string' ? q.placeholder : 'Type or dictate your answer...',
      multiline: q.multiline !== false,
      maxLength: typeof q.maxLength === 'number' ? q.maxLength : null,
      requireAllChecks: Boolean(q.requireAllChecks),
      requirements: normalizedRequirements,
      tips: normalizedTips,
      strategies: normalizedStrategies,
      min: typeof q.min === 'number' ? q.min : 1,
      max: typeof q.max === 'number' ? q.max : 5,
      minLabel: typeof q.minLabel === 'string' ? q.minLabel : 'Low',
      maxLabel: typeof q.maxLabel === 'string' ? q.maxLabel : 'High',
      suggestedTimeSec: typeof q.suggestedTimeSec === 'number' ? q.suggestedTimeSec : null,
      timeLimitSec: typeof q.timeLimitSec === 'number' ? q.timeLimitSec : null,
      onTimeout:
        q.onTimeout === 'lock' || q.onTimeout === 'advance' || q.onTimeout === 'warn'
          ? q.onTimeout
          : 'warn',
      showIf: q.showIf ?? null,
      options: normalizedOptions,
      answerKey:
        q.answerKey && typeof q.answerKey === 'object' && !Array.isArray(q.answerKey)
          ? {
              correctOptionIds: Array.isArray(/** @type {any} */ (q.answerKey).correctOptionIds)
                ? /** @type {any} */ (q.answerKey).correctOptionIds.map(String)
                : [],
              points:
                typeof (/** @type {any} */ (q.answerKey).points) === 'number'
                  ? /** @type {any} */ (q.answerKey).points
                  : 1,
              explanation:
                typeof (/** @type {any} */ (q.answerKey).explanation) === 'string'
                  ? /** @type {any} */ (q.answerKey).explanation
                  : undefined,
              rubric: Array.isArray(/** @type {any} */ (q.answerKey).rubric)
                ? /** @type {any} */ (q.answerKey).rubric.map(String)
                : undefined,
            }
          : null,
    });
  }

  // Second pass: validate showIf references now that all questionIds are collected
  normalizedQuestions.forEach((q, idx) => {
    if (q.showIf) {
      validateShowIf(q.showIf, `$.questions[${idx}].showIf`, questionIds, diagnostics);
    }
  });

  const hasErrors = diagnostics.some((d) => d.severity === 'error');
  if (hasErrors) {
    return { valid: false, questionnaire: null, diagnostics };
  }

  const rawSettings =
    input.settings && typeof input.settings === 'object' && !Array.isArray(input.settings)
      ? /** @type {Record<string, any>} */ (input.settings)
      : {};

  const normalized = {
    schemaVersion: SCHEMA_VERSION,
    id:
      typeof input.id === 'string' && input.id.trim()
        ? input.id.trim()
        : title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'interview',
    title,
    subtitle: typeof input.subtitle === 'string' ? input.subtitle : '',
    description: typeof input.description === 'string' ? input.description : '',
    mode,
    author: typeof input.author === 'string' ? input.author : 'Agent',
    locale: typeof input.locale === 'string' ? input.locale : 'en-US',
    estimatedMinutes: typeof input.estimatedMinutes === 'number' ? input.estimatedMinutes : null,
    tags: Array.isArray(input.tags) ? input.tags.map(String) : [],
    settings: {
      navigation: rawSettings.navigation === 'all' ? 'all' : 'step',
      allowModeSwitch: rawSettings.allowModeSwitch !== false,
      allowSkip: rawSettings.allowSkip !== false,
      shuffleQuestions: Boolean(rawSettings.shuffleQuestions),
      shuffleOptions: Boolean(rawSettings.shuffleOptions),
      showRecommendations: rawSettings.showRecommendations !== false,
      allowBlindMode: rawSettings.allowBlindMode !== false,
      timing: {
        enabled: rawSettings.timing?.enabled !== false,
        showTimer: rawSettings.timing?.showTimer !== false,
        sessionLimitSec:
          typeof rawSettings.timing?.sessionLimitSec === 'number'
            ? rawSettings.timing.sessionLimitSec
            : null,
        pauseOnBlur: rawSettings.timing?.pauseOnBlur !== false,
      },
      speech: {
        autoRead: Boolean(rawSettings.speech?.autoRead),
        readOptions: rawSettings.speech?.readOptions !== false,
        voiceCommands: rawSettings.speech?.voiceCommands !== false,
      },
      scoring: {
        showImmediateFeedback: Boolean(rawSettings.scoring?.showImmediateFeedback),
        showResultsOnComplete: rawSettings.scoring?.showResultsOnComplete !== false,
      },
    },
    sections: Array.isArray(input.sections)
      ? input.sections
          .filter((s) => s && typeof s === 'object')
          .map((s) => ({
            id: String(/** @type {any} */ (s).id ?? ''),
            title: String(/** @type {any} */ (s).title ?? ''),
            description:
              typeof (/** @type {any} */ (s).description) === 'string'
                ? /** @type {any} */ (s).description
                : '',
          }))
      : [],
    questions: normalizedQuestions,
    outcomes: Array.isArray(input.outcomes)
      ? input.outcomes
          .filter((o) => o && typeof o === 'object')
          .map((o) => ({
            id: String(/** @type {any} */ (o).id ?? ''),
            title: String(/** @type {any} */ (o).title ?? ''),
            subtitle:
              typeof (/** @type {any} */ (o).subtitle) === 'string'
                ? /** @type {any} */ (o).subtitle
                : '',
            description:
              typeof (/** @type {any} */ (o).description) === 'string'
                ? /** @type {any} */ (o).description
                : '',
            traits: Array.isArray(/** @type {any} */ (o).traits)
              ? /** @type {any} */ (o).traits.map(String)
              : [],
            badge:
              typeof (/** @type {any} */ (o).badge) === 'string'
                ? /** @type {any} */ (o).badge
                : '',
          }))
      : [],
  };

  return { valid: true, questionnaire: normalized, diagnostics };
}
