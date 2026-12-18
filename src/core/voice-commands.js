/**
 * Pure, deterministic voice command & option matcher for hands-free STT sessions.
 */

const ORDINALS = {
  first: 0,
  one: 0,
  1: 0,
  a: 0,
  alpha: 0,
  second: 1,
  two: 1,
  2: 1,
  b: 1,
  bravo: 1,
  third: 2,
  three: 2,
  3: 2,
  c: 2,
  charlie: 2,
  fourth: 3,
  four: 3,
  4: 3,
  d: 3,
  delta: 3,
  fifth: 4,
  five: 4,
  5: 4,
  e: 4,
  echo: 4,
  sixth: 5,
  six: 5,
  6: 5,
  f: 5,
  seventh: 6,
  seven: 6,
  7: 6,
  g: 6,
  eighth: 7,
  eight: 7,
  8: 7,
  h: 7,
  ninth: 8,
  nine: 8,
  9: 8,
  i: 8,
};

/**
 * Normalize text for fuzzy token matching.
 * @param {string} s
 */
function norm(s) {
  return (s || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Match a spoken fragment against a question's options.
 * @param {string} fragment
 * @param {any[]} options
 * @returns {any | null}
 */
function matchOption(fragment, options) {
  if (!Array.isArray(options) || options.length === 0) return null;
  const clean = norm(fragment).replace(/^(option|choice|number)\s+/, '');
  if (!clean) return null;

  // Direct letter/number/ordinal match
  if (clean in ORDINALS) {
    const idx = ORDINALS[/** @type {keyof typeof ORDINALS} */ (clean)];
    return options[idx] ?? null;
  }

  // "recommended" keyword
  if (clean === 'recommended' || clean === 'recommendation' || clean === 'default') {
    return options.find((o) => o.recommended) ?? null;
  }

  // Exact or substring match on option id or label
  const exact = options.find((o) => norm(o.id) === clean || norm(o.label) === clean);
  if (exact) return exact;

  // Token overlap scoring
  const queryTokens = clean.split(' ').filter((t) => t.length > 1);
  if (queryTokens.length === 0) return null;
  let best = null;
  let bestScore = 0;
  for (const opt of options) {
    const labelNorm = norm(opt.label);
    const labelTokens = new Set(labelNorm.split(' '));
    let hits = 0;
    for (const qt of queryTokens) {
      if (labelTokens.has(qt) || labelNorm.includes(qt)) hits += 1;
    }
    const score = hits / queryTokens.length;
    if (score > bestScore && score >= 0.5) {
      bestScore = score;
      best = opt;
    }
  }
  return best;
}

/**
 * Parse a final speech transcript into a structured action for the active question.
 * @param {string} rawTranscript
 * @param {any} question
 * @returns {{ type: string, optionId?: string, requirementId?: string, text?: string, rating?: number, label?: string }}
 */
export function parseVoiceCommand(rawTranscript, question) {
  const raw = (rawTranscript || '').trim();
  const clean = norm(raw);
  if (!clean) return { type: 'noop' };

  // Navigation & control commands
  if (/^(next|next question|continue|go next)$/.test(clean)) return { type: 'next' };
  if (/^(previous|prev|back|go back|previous question)$/.test(clean)) return { type: 'prev' };
  if (/^(skip|skip question)$/.test(clean)) return { type: 'skip' };
  if (/^(repeat|repeat question|read again|read question)$/.test(clean)) return { type: 'repeat' };
  if (/^(read options|list options)$/.test(clean)) return { type: 'read_options' };
  if (/^(read requirements|list requirements|read checklist)$/.test(clean)) {
    return { type: 'read_requirements' };
  }
  if (/^(flag|flag question|bookmark)$/.test(clean)) return { type: 'flag' };
  if (/^(pause|pause timer)$/.test(clean)) return { type: 'pause' };
  if (/^(resume|resume timer)$/.test(clean)) return { type: 'resume' };
  if (/^(finish|submit|complete|done)$/.test(clean)) return { type: 'finish' };

  // Option comment: "comment on option B: too expensive"
  const optCommentMatch = raw.match(
    /^(?:add\s+)?(?:comment|note)\s+(?:on|for)\s+(.+?)\s*[:,-]\s*(.+)$/i
  );
  if (optCommentMatch && question?.options?.length) {
    const opt = matchOption(optCommentMatch[1], question.options);
    if (opt) {
      return {
        type: 'option_comment',
        optionId: opt.id,
        label: opt.label,
        text: optCommentMatch[2].trim(),
      };
    }
  }

  // Question comment: "comment: we need multi-region"
  const qCommentMatch = raw.match(/^(?:add\s+)?(?:comment|note)\s*[:,-]?\s+(.+)$/i);
  if (qCommentMatch) {
    return { type: 'question_comment', text: qCommentMatch[1].trim() };
  }

  // Rating question: "rate 4" or "four"
  if (question?.type === 'rating') {
    const rateMatch = clean.match(
      /^(?:rate|rating|score)?\s*(\d+|one|two|three|four|five|six|seven|eight|nine)$/
    );
    if (rateMatch) {
      const token = rateMatch[1];
      const num = /^\d+$/.test(token)
        ? Number(token)
        : (ORDINALS[/** @type {keyof typeof ORDINALS} */ (token)] ?? -1) + 1;
      if (num >= question.min && num <= question.max) {
        return { type: 'rate', rating: num };
      }
    }
  }

  // Multiple-choice selection
  if (question?.type === 'single' || question?.type === 'multi') {
    const otherMatch = raw.match(/^(?:other|custom)\s*[:,-]?\s+(.+)$/i);
    if (otherMatch && question.allowOther) {
      return { type: 'select_other', text: otherMatch[1].trim() };
    }
    const selMatch = clean.match(/^(?:select|choose|pick|toggle|check|option)\s+(.+)$/);
    const candidate = selMatch ? selMatch[1] : clean;
    const opt = matchOption(candidate, question.options);
    if (opt) {
      return { type: 'select_option', optionId: opt.id, label: opt.label };
    }
  }

  // Requirement self-check on guided / freeform questions: "check requirement 1"
  if (question?.requirements?.length) {
    const reqCmdMatch = clean.match(
      /^(?:check|mark|toggle|covered|satisfy|satisfied)\s+(?:requirement|point|item)\s+(.+)$/
    );
    if (reqCmdMatch) {
      const req = matchOption(reqCmdMatch[1], question.requirements);
      if (req) {
        return { type: 'toggle_requirement', requirementId: req.id, label: req.label };
      }
    }
  }

  // Freeform & guided dictation fallback
  if (question?.type === 'freeform' || question?.type === 'guided') {
    return { type: 'dictate_freeform', text: raw };
  }

  return { type: 'unrecognized', text: raw };
}
