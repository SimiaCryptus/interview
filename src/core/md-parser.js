/**
 * Lightweight `.interview.md` parser compiling Markdown shorthand into canonical v1.0 JSON.
 */
import { SCHEMA_VERSION, validateQuestionnaire } from './schema.js';

/**
 * Parse bracket metadata like `[single, required, other]` or `[id:strong, recommended]`.
 * @param {string} raw
 * @returns {Record<string, string | boolean>}
 */
function parseBracketFlags(raw) {
  /** @type {Record<string, string | boolean>} */
  const out = {};
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const colon = trimmed.indexOf(':');
    if (colon !== -1) {
      out[trimmed.slice(0, colon).trim().toLowerCase()] = trimmed.slice(colon + 1).trim();
    } else {
      out[trimmed.toLowerCase()] = true;
    }
  }
  return out;
}

/**
 * Parse `.interview.md` text into a validated questionnaire or diagnostics.
 * @param {string} source
 */
export function parseInterviewMarkdown(source) {
  if (typeof source !== 'string' || !source.trim()) {
    return {
      valid: false,
      questionnaire: null,
      diagnostics: [
        {
          code: 'E_MD_EMPTY',
          severity: 'error',
          path: 'line:1',
          message: 'Markdown input is empty.',
        },
      ],
    };
  }

  const lines = source.replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  /** @type {Record<string, string>} */
  const frontmatter = {};

  // Parse optional YAML-like frontmatter
  if (lines[0]?.trim() === '---') {
    i = 1;
    while (i < lines.length && lines[i].trim() !== '---') {
      const m = lines[i].match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
      if (m) {
        frontmatter[m[1].trim().toLowerCase()] = m[2].trim().replace(/^["']|["']$/g, '');
      }
      i++;
    }
    if (i < lines.length && lines[i].trim() === '---') i++;
  }

  /** @type {any[]} */
  const questions = [];
  /** @type {any | null} */
  let current = null;
  let title = frontmatter.title || '';

  for (; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Top-level H1 fallback title
    const h1 = trimmed.match(/^#\s+(.+)$/);
    if (h1 && !title) {
      title = h1[1].trim();
      continue;
    }

    // Question heading: ## q1: Prompt text [single, required, other]
    const h2 = trimmed.match(/^##\s+(.+)$/);
    if (h2) {
      let body = h2[1].trim();
      let flags = /** @type {Record<string, string | boolean>} */ ({});
      const flagMatch = body.match(/\[([^\]]+)\]\s*$/);
      if (flagMatch) {
        flags = parseBracketFlags(flagMatch[1]);
        body = body.slice(0, flagMatch.index).trim();
      }
      let id = `q${questions.length + 1}`;
      let prompt = body;
      const idMatch = body.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.+)$/);
      if (idMatch) {
        id = idMatch[1].trim();
        prompt = idMatch[2].trim();
      }
      const explicitType = flags.guided
        ? 'guided'
        : flags.freeform
          ? 'freeform'
          : flags.multi
            ? 'multi'
            : flags.rating
              ? 'rating'
              : flags.single
                ? 'single'
                : null;

      current = {
        id,
        prompt,
        type: explicitType || 'single',
        _inferredType: explicitType === null,
        required: Boolean(flags.required),
        allowOther: Boolean(flags.other || flags.allowother),
        requireAllChecks: Boolean(flags.requireall || flags.requireallchecks),
        suggestedTimeSec: flags.time ? Number(flags.time) || null : null,
        timeLimitSec: flags.limit ? Number(flags.limit) || null : null,
        context: '',
        options: [],
        requirements: [],
        tips: [],
        strategies: [],
      };
      questions.push(current);
      continue;
    }

    // Context / Tip / Strategy blockquotes:
    // > Tip: ...
    // > Strategy: ...
    // > Context line
    if (current && trimmed.startsWith('>')) {
      const ctxLine = trimmed.replace(/^>\s?/, '').trim();
      const tipMatch = ctxLine.match(/^(?:\*\*)?tip(?:\*\*)?\s*:\s*(.+)$/i);
      const stratMatch = ctxLine.match(
        /^(?:\*\*)?(?:strategy|recommended\s+strategy)(?:\*\*)?\s*:\s*(.+)$/i
      );
      if (tipMatch) {
        current.tips.push(tipMatch[1].trim());
      } else if (stratMatch) {
        current.strategies.push(stratMatch[1].trim());
      } else {
        current.context = current.context ? `${current.context}\n${ctxLine}` : ctxLine;
      }
      continue;
    }

    // Indented sub-bullet under a requirement: "  - Tip: ..." or "  - Strategy: ..."
    const subHintMatch = line.match(/^\s{2,}[-*]\s+(?:\*\*)?(tip|strategy)(?:\*\*)?\s*:\s*(.+)$/i);
    if (current && subHintMatch && current.requirements.length > 0) {
      const lastReq = current.requirements[current.requirements.length - 1];
      const kind = subHintMatch[1].toLowerCase();
      if (kind === 'tip') lastReq.tip = subHintMatch[2].trim();
      else lastReq.strategy = subHintMatch[2].trim();
      continue;
    }

    // Requirement bullet line: - [!] Label [id:scope, optional] -- Description
    // or                       - [?] Optional/bonus requirement [id:bonus] -- Description
    const reqMatch = trimmed.match(/^[-*]\s+\[([!?])\]\s+(.+)$/);
    if (current && reqMatch) {
      const marker = reqMatch[1];
      if (current._inferredType) {
        current.type = 'guided';
        current._inferredType = false;
      }
      let rest = reqMatch[2].trim();
      let description;
      const descIdx = rest.indexOf(' -- ');
      if (descIdx !== -1) {
        description = rest.slice(descIdx + 4).trim();
        rest = rest.slice(0, descIdx).trim();
      }
      let reqFlags = /** @type {Record<string, string | boolean>} */ ({});
      const rFlagMatch = rest.match(/\[([^\]]+)\]\s*$/);
      if (rFlagMatch) {
        reqFlags = parseBracketFlags(rFlagMatch[1]);
        rest = rest.slice(0, rFlagMatch.index).trim();
      }
      current.requirements.push({
        id:
          typeof reqFlags.id === 'string' ? reqFlags.id : `req_${current.requirements.length + 1}`,
        label: rest,
        description,
        required: marker === '!' && !reqFlags.optional && !reqFlags.bonus,
      });
      continue;
    }

    // Option line: - ( ) Label [id:x, recommended] -- Description
    // or           - [ ] Label [id:x, exclusive]
    const optMatch = trimmed.match(/^[-*]\s+(\(\s*\)|\[\s*\])\s+(.+)$/);
    if (current && optMatch) {
      const marker = optMatch[1];
      if (current._inferredType) {
        current.type = marker.startsWith('[') ? 'multi' : 'single';
        current._inferredType = false;
      }
      let rest = optMatch[2].trim();
      let description;
      const descIdx = rest.indexOf(' -- ');
      if (descIdx !== -1) {
        description = rest.slice(descIdx + 4).trim();
        rest = rest.slice(0, descIdx).trim();
      }
      let optFlags = /** @type {Record<string, string | boolean>} */ ({});
      const oFlagMatch = rest.match(/\[([^\]]+)\]\s*$/);
      if (oFlagMatch) {
        optFlags = parseBracketFlags(oFlagMatch[1]);
        rest = rest.slice(0, oFlagMatch.index).trim();
      }
      current.options.push({
        id: typeof optFlags.id === 'string' ? optFlags.id : `opt_${current.options.length + 1}`,
        label: rest,
        description,
        recommended: Boolean(optFlags.recommended),
        recommendedReason: typeof optFlags.reason === 'string' ? optFlags.reason : undefined,
        exclusive: Boolean(optFlags.exclusive),
      });
    }
  }

  for (const q of questions) {
    if (q._inferredType && q.options.length === 0) {
      q.type = q.requirements.length > 0 ? 'guided' : 'freeform';
    }
    delete q._inferredType;
    if (!q.context) delete q.context;
    if (q.requirements.length === 0) delete q.requirements;
    if (q.tips.length === 0) delete q.tips;
    if (q.strategies.length === 0) delete q.strategies;
  }

  const draft = {
    schemaVersion: SCHEMA_VERSION,
    id: frontmatter.id || undefined,
    title: title || 'Untitled Interview',
    subtitle: frontmatter.subtitle || '',
    description: frontmatter.description || '',
    mode: frontmatter.mode || 'intake',
    author: frontmatter.author || 'Agent',
    questions,
  };

  return validateQuestionnaire(draft);
}

/**
 * Auto-detect JSON or Markdown input and parse into a validated questionnaire.
 * @param {string} rawText
 */
export function parseAutoInput(rawText) {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      questionnaire: null,
      diagnostics: [{ code: 'E_EMPTY', severity: 'error', path: '$', message: 'Input is empty.' }],
    };
  }
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      return validateQuestionnaire(parsed);
    } catch (err) {
      return {
        valid: false,
        questionnaire: null,
        diagnostics: [
          {
            code: 'E_JSON_SYNTAX',
            severity: 'error',
            path: '$',
            message: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
      };
    }
  }
  return parseInterviewMarkdown(trimmed);
}
