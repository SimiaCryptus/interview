import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildDiagnosticsReport,
  buildShareUrl,
  canonicalJson,
  clearLogs,
  computeFingerprint,
  createLogger,
  createSession,
  createTimerController,
  decodePayloadJson,
  encodePayload,
  evaluateSession,
  evaluateShowIf,
  exportResponseJson,
  exportResponseMarkdown,
  formatDuration,
  getLogLevel,
  getRecentLogs,
  getVisibleQuestions,
  isQuestionAnswered,
  parseAutoInput,
  parseHashFragment,
  parseInterviewMarkdown,
  parseVoiceCommand,
  sanitizeLogData,
  setLogLevel,
  setOtherSelected,
  toggleOption,
  toggleRequirement,
  validateQuestionnaire,
  validateSessionCompletion,
} from '../src/core/index.js';
import {
  BUILTIN_SAMPLES,
  SAMPLE_DECISION,
  SAMPLE_INTAKE,
  SAMPLE_POLL,
  SAMPLE_PREP,
  SAMPLE_QUIZ,
} from '../src/samples/index.js';

describe('schema validation & normalization', () => {
  it('validates all 5 built-in samples with zero errors', () => {
    for (const sample of BUILTIN_SAMPLES) {
      const res = validateQuestionnaire(sample);
      assert.equal(res.valid, true, `Sample ${sample.id} should be valid`);
      assert.ok(res.questionnaire);
      assert.equal(res.diagnostics.filter((d) => d.severity === 'error').length, 0);
    }
  });

  it('rejects invalid root, missing title, invalid mode, duplicate IDs, and bad showIf', () => {
    assert.equal(validateQuestionnaire(null).valid, false);
    assert.equal(validateQuestionnaire([]).valid, false);

    const bad = validateQuestionnaire({
      schemaVersion: '9.9',
      title: '',
      mode: 'invalid-mode',
      questions: [
        { id: 'q1', type: 'single', prompt: 'P1', options: [] },
        {
          id: 'q1',
          type: 'badtype',
          prompt: '',
          showIf: { questionId: 'missing', operator: 'badop' },
        },
      ],
    });
    assert.equal(bad.valid, false);
    const codes = new Set(bad.diagnostics.map((d) => d.code));
    assert.ok(codes.has('W_SCHEMA_VERSION'));
    assert.ok(codes.has('E_MISSING_TITLE'));
    assert.ok(codes.has('E_INVALID_MODE'));
    assert.ok(codes.has('E_MISSING_OPTIONS'));
    assert.ok(codes.has('E_DUPLICATE_QID'));
    assert.ok(codes.has('E_INVALID_QTYPE'));
    assert.ok(codes.has('E_MISSING_PROMPT'));
    assert.ok(codes.has('W_BRANCH_UNKNOWN_QID'));
    assert.ok(codes.has('E_BRANCH_OP'));
  });

  it('normalizes shorthand string options and branching combinators', () => {
    const res = validateQuestionnaire({
      title: 'Quick Check',
      questions: [
        { id: 'a', type: 'single', prompt: 'Pick one', options: ['Yes', 'No'] },
        {
          id: 'b',
          type: 'freeform',
          prompt: 'Why?',
          showIf: { all: [{ questionId: 'a', operator: 'equals', value: 'opt_1' }] },
        },
      ],
    });
    assert.equal(res.valid, true);
    assert.equal(res.questionnaire.questions[0].options[0].id, 'opt_1');
    assert.equal(res.questionnaire.questions[0].options[0].label, 'Yes');
  });
});

describe('markdown parser & auto-input', () => {
  it('parses .interview.md with frontmatter, single/multi/freeform, flags, and descriptions', () => {
    const md = `---
title: Architecture Check
mode: decision
---

## q1: Pick a database [single, required, other]
> Consider 10k writes/sec.

- ( ) Postgres [id:pg, recommended] -- Battle-tested ACID store.
- ( ) DynamoDB [id:ddb]

## q2: Required features [multi]
- [ ] PITR [id:pitr, recommended]
- [ ] None [id:none, exclusive]

## q3: Extra notes [freeform]
`;
    const res = parseInterviewMarkdown(md);
    assert.equal(res.valid, true);
    assert.equal(res.questionnaire.title, 'Architecture Check');
    assert.equal(res.questionnaire.mode, 'decision');
    assert.equal(res.questionnaire.questions.length, 3);
    assert.equal(res.questionnaire.questions[0].options[0].recommended, true);
    assert.equal(
      res.questionnaire.questions[0].options[0].description,
      'Battle-tested ACID store.'
    );
    assert.equal(res.questionnaire.questions[1].options[1].exclusive, true);
    assert.equal(res.questionnaire.questions[2].type, 'freeform');
  });

  it('auto-detects JSON vs Markdown and reports syntax errors cleanly', () => {
    const okJson = parseAutoInput(JSON.stringify(SAMPLE_DECISION));
    assert.equal(okJson.valid, true);
    const badJson = parseAutoInput('{ invalid json');
    assert.equal(badJson.valid, false);
    assert.equal(badJson.diagnostics[0].code, 'E_JSON_SYNTAX');
    assert.equal(parseAutoInput('').valid, false);
  });
});

describe('codec (deflate-raw + Base64URL) & hash', () => {
  it('round-trips arbitrary JSON payloads and parses #q=/#r= fragments', async () => {
    for (const sample of BUILTIN_SAMPLES) {
      const encoded = await encodePayload(sample);
      assert.doesNotMatch(encoded, /[+/=]/, 'Base64URL must not contain +, /, or =');
      const decoded = await decodePayloadJson(encoded);
      assert.deepEqual(decoded, sample);
    }

    const share = await buildShareUrl('https://interview.cognotik.com/', 'q', SAMPLE_POLL);
    assert.ok(share.url.startsWith('https://interview.cognotik.com/#q='));
    assert.equal(share.exceedsRecommended, false);
    const parsed = parseHashFragment(new URL(share.url).hash);
    assert.equal(parsed?.kind, 'q');
    assert.deepEqual(await decodePayloadJson(parsed.payload), SAMPLE_POLL);
    assert.equal(parseHashFragment(''), null);
  });

  it('produces deterministic fingerprints regardless of key order', async () => {
    const h1 = await computeFingerprint({ b: 2, a: 1, nested: { y: true, x: false } });
    const h2 = await computeFingerprint({ nested: { x: false, y: true }, a: 1, b: 2 });
    assert.equal(h1, h2);
    assert.ok(h1.startsWith('sha256:'));
    assert.equal(canonicalJson({ b: 1, a: 2 }), '{"a":2,"b":1}');
  });
});

describe('branching, session mutations & completion validation', () => {
  it('evaluates showIf predicates and hides/reveals conditional questions', () => {
    const q = validateQuestionnaire(SAMPLE_INTAKE).questionnaire;
    const session = createSession(q, 'sha256:test');
    // q4 only shows when q3 === 'yes'
    assert.equal(
      getVisibleQuestions(q, session.answers).some((x) => x.id === 'q4'),
      false
    );

    toggleOption(q.questions[2], session.answers.q3, 'yes', 'pointer');
    assert.equal(
      getVisibleQuestions(q, session.answers).some((x) => x.id === 'q4'),
      true
    );

    // Combinators: any / not / includes / matchesRegex
    assert.equal(
      evaluateShowIf({ not: { questionId: 'q3', operator: 'isEmpty' } }, session.answers),
      true
    );
    assert.equal(
      evaluateShowIf(
        { any: [{ questionId: 'q3', operator: 'matchesRegex', value: '^y' }] },
        session.answers
      ),
      true
    );
  });

  it('enforces exclusive options, maxSelect, and Other selection rules', () => {
    const q = validateQuestionnaire(SAMPLE_DECISION).questionnaire;
    const session = createSession(q, 'sha256:test');
    const q2 = q.questions[1]; // multi with exclusive 'none'

    assert.equal(toggleOption(q2, session.answers.q2, 'pitr', 'pointer').changed, true);
    assert.equal(toggleOption(q2, session.answers.q2, 'cdc', 'keyboard').changed, true);
    assert.equal(session.answers.q2.inputMethod, 'mixed');
    assert.deepEqual(session.answers.q2.selectedOptionIds, ['pitr', 'cdc']);

    // Selecting exclusive 'none' clears others
    toggleOption(q2, session.answers.q2, 'none', 'pointer');
    assert.deepEqual(session.answers.q2.selectedOptionIds, ['none']);

    // Selecting 'pitr' clears 'none'
    toggleOption(q2, session.answers.q2, 'pitr', 'pointer');
    assert.deepEqual(session.answers.q2.selectedOptionIds, ['pitr']);

    // Other selection on single-choice clears option selection
    const q1 = q.questions[0];
    toggleOption(q1, session.answers.q1, 'strong', 'pointer');
    setOtherSelected(q1, session.answers.q1, true, 'keyboard');
    assert.deepEqual(session.answers.q1.selectedOptionIds, []);
    assert.equal(session.answers.q1.otherSelected, true);
    assert.equal(isQuestionAnswered(q1, session.answers.q1), false);
    session.answers.q1.otherText = 'Hybrid CRDT';
    assert.equal(isQuestionAnswered(q1, session.answers.q1), true);

    const check = validateSessionCompletion(q, session.answers);
    assert.equal(check.complete, true);
  });
});

describe('timer controller', () => {
  it('accumulates monotonic activeDurationMs, pauses cleanly, and tracks timeToFirstInput & timeouts', () => {
    let fakeNow = 1000;
    const timer = createTimerController({
      now: () => fakeNow,
      wallClock: () => '2026-12-14T15:00:00.000Z',
    });
    const q = validateQuestionnaire(SAMPLE_QUIZ).questionnaire;
    const qMap = new Map(q.questions.map((x) => [x.id, x]));
    const session = createSession(q, 'sha256:quiz');

    timer.focusQuestion('q1', session.answers, qMap);
    fakeNow += 5000;
    timer.recordInteraction('q1', session.answers, true, qMap);
    assert.equal(session.answers.q1.timing.timeToFirstInputMs, 5000);
    assert.equal(session.answers.q1.timing.answerChangeCount, 1);

    // Pause for 20 seconds — should NOT count toward activeDurationMs
    timer.pause(session.answers, qMap);
    fakeNow += 20000;
    timer.resume();
    fakeNow += 26000; // total active = 5s + 26s = 31s > 30s limit
    timer.flush(session.answers, qMap);

    assert.equal(session.answers.q1.timing.activeDurationMs, 31000);
    assert.equal(session.answers.q1.timing.timedOut, true);
    assert.equal(timer.getPauseStats().pausedCount, 1);
    assert.equal(timer.getPauseStats().pausedDurationMs, 20000);
    assert.equal(formatDuration(74000), '1:14');
  });
});

describe('scoring & exporters (quiz, poll, decision)', () => {
  it('grades quiz accurately and exports JSON + Markdown', () => {
    const q = validateQuestionnaire(SAMPLE_QUIZ).questionnaire;
    const session = createSession(q, 'sha256:quiz');
    toggleOption(q.questions[0], session.answers.q1, 'transform');
    toggleOption(q.questions[1], session.answers.q2, 'client-only');
    toggleOption(q.questions[1], session.answers.q2, 'payload');
    toggleOption(q.questions[2], session.answers.q3, 'timezone'); // wrong

    const evalRes = evaluateSession(q, session.answers);
    assert.equal(evalRes.kind, 'quiz');
    assert.equal(evalRes.score, 25);
    assert.equal(evalRes.maxScore, 35);
    assert.equal(evalRes.correctCount, 2);

    const md = exportResponseMarkdown(q, session);
    assert.match(md, /Quiz Score: 25 \/ 35/);
    const json = JSON.parse(exportResponseJson(q, session, { compact: true }));
    assert.equal(json.evaluation.score, 25);
    assert.equal(json.answers[0].prompt, undefined);
  });

  it('scores flower poll deterministically', () => {
    const q = validateQuestionnaire(SAMPLE_POLL).questionnaire;
    const session = createSession(q, 'sha256:poll');
    toggleOption(q.questions[0], session.answers.q1, 'studio');
    toggleOption(q.questions[1], session.answers.q2, 'rootcause');
    toggleOption(q.questions[2], session.answers.q3, 'minimal');
    toggleOption(q.questions[3], session.answers.q4, 'meticulous');

    const evalRes = evaluateSession(q, session.answers);
    assert.equal(evalRes.kind, 'poll');
    assert.equal(evalRes.winningOutcome.id, 'orchid');
    assert.ok(evalRes.winningOutcome.percent > 50);
  });

  it('tracks decision deviations and exports ADR Markdown with option comments', () => {
    const q = validateQuestionnaire(SAMPLE_DECISION).questionnaire;
    const session = createSession(q, 'sha256:dec');
    toggleOption(q.questions[0], session.answers.q1, 'eventual');
    session.answers.q1.optionComments.strong = 'Cross-region RTT too high';
    session.answers.q1.questionComment = 'We already have an outbox worker';
    toggleOption(q.questions[1], session.answers.q2, 'pitr');

    const evalRes = evaluateSession(q, session.answers);
    assert.equal(evalRes.kind, 'decision');
    assert.deepEqual(evalRes.acceptedRecommendations, ['q2:pitr']);
    assert.equal(evalRes.deviations.length, 1);
    assert.equal(evalRes.deviations[0].questionId, 'q1');

    const adr = exportResponseMarkdown(q, session, { adr: true });
    assert.match(adr, /# ADR: Primary Datastore Architecture Decision/);
    assert.match(adr, /Cross-region RTT too high/);
    assert.match(adr, /Deviations from Agent Recommendations/);
  });
});

describe('voice command parser', () => {
  const q = validateQuestionnaire(SAMPLE_DECISION).questionnaire.questions[0];

  it('matches navigation, option letters/labels/recommended, and comments', () => {
    assert.equal(parseVoiceCommand('next question', q).type, 'next');
    assert.equal(parseVoiceCommand('go back', q).type, 'prev');
    assert.equal(parseVoiceCommand('repeat', q).type, 'repeat');
    assert.equal(parseVoiceCommand('Option A', q).optionId, 'strong');
    assert.equal(parseVoiceCommand('pick recommended', q).optionId, 'strong');
    assert.equal(parseVoiceCommand('choose eventual consistency', q).optionId, 'eventual');

    const optComment = parseVoiceCommand('comment on option A: latency too high', q);
    assert.equal(optComment.type, 'option_comment');
    assert.equal(optComment.optionId, 'strong');
    assert.equal(optComment.text, 'latency too high');

    const qComment = parseVoiceCommand('add comment: check EU compliance', q);
    assert.equal(qComment.type, 'question_comment');
    assert.equal(qComment.text, 'check EU compliance');
  });

  it('routes freeform speech to dictation', () => {
    const freeQ = validateQuestionnaire(SAMPLE_DECISION).questionnaire.questions[2];
    const cmd = parseVoiceCommand('We already run Postgres on AWS RDS', freeQ);
    assert.equal(cmd.type, 'dictate_freeform');
    assert.equal(cmd.text, 'We already run Postgres on AWS RDS');
  });
});

describe('structured logger & PII redaction', () => {
  it('respects log levels, redacts sensitive keys, and builds diagnostics report', () => {
    clearLogs();
    setLogLevel('silent');
    assert.equal(getLogLevel(), 'silent');
    const log = createLogger('test');
    log.info('saved', { freeformText: 'super secret answer', questionId: 'q1' });
    const recent = getRecentLogs();
    assert.equal(recent.length, 1);
    assert.equal(recent[0].data.freeformText, '[REDACTED]');
    assert.equal(recent[0].data.questionId, 'q1');

    assert.equal(sanitizeLogData(new Uint8Array(16)), 'Uint8Array(16)');
    const report = buildDiagnosticsReport({ comment: 'private' });
    assert.equal(report.app, 'cognotik-interview');
    assert.equal(report.extra.comment, '[REDACTED]');

    setLogLevel('debug');
    log.error('err', new Error('boom'));
    log.warn('warn', [1, 2, 3]);
    log.debug('dbg', 'a'.repeat(250));
    assert.ok(getRecentLogs().length >= 4);
    setLogLevel('silent');
  });
});

describe('additional edge cases & branch coverage', () => {
  it('covers rating, skipped, flagged, poll markdown export, and maxSelect enforcement', () => {
    const q = validateQuestionnaire({
      title: 'Edge Suite',
      mode: 'poll',
      outcomes: [
        { id: 'a', title: 'Alpha', badge: '🌟', description: 'Alpha desc' },
        { id: 'b', title: 'Beta', badge: '⚡', description: 'Beta desc' },
      ],
      questions: [
        {
          id: 'q1',
          type: 'multi',
          prompt: 'Pick up to 1',
          maxSelect: 1,
          minSelect: 1,
          required: true,
          options: [
            { id: 'o1', label: 'One', weights: { a: 2 } },
            { id: 'o2', label: 'Two', weights: { b: 2 } },
          ],
        },
        { id: 'q2', type: 'rating', prompt: 'Rate 1-5', min: 1, max: 5, required: true },
        { id: 'q3', type: 'freeform', prompt: 'Skipped prompt' },
      ],
    }).questionnaire;

    const s = createSession(q, 'sha256:edge');
    assert.equal(toggleOption(q.questions[0], s.answers.q1, 'o1').changed, true);
    assert.equal(toggleOption(q.questions[0], s.answers.q1, 'o2').reason, 'max_select_reached');
    s.answers.q2.ratingValue = 4;
    s.answers.q3.skipped = true;
    s.answers.q3.flagged = true;
    assert.equal(isQuestionAnswered(q.questions[1], s.answers.q2), true);

    const md = exportResponseMarkdown(q, s);
    assert.match(md, /Result: 🌟 Alpha/);
    assert.match(md, /4 \/ 5/);
    assert.match(md, /_Skipped_/);
    assert.match(md, /Flagged/);
  });

  it('covers branching operators, voice rating/other/unrecognized, and hour formatting', () => {
    const ans = {
      q1: { selectedOptionIds: ['x', 'y'], freeformText: 'hello world' },
    };
    assert.equal(
      evaluateShowIf({ questionId: 'q1', operator: 'notEquals', value: 'z' }, ans),
      true
    );
    assert.equal(evaluateShowIf({ questionId: 'q1', operator: 'includes', value: 'x' }, ans), true);
    assert.equal(evaluateShowIf({ questionId: 'q1', operator: 'excludes', value: 'z' }, ans), true);
    assert.equal(evaluateShowIf({ questionId: 'q1', operator: 'notEmpty' }, ans), true);

    const ratingQ = { type: 'rating', min: 1, max: 5 };
    assert.equal(parseVoiceCommand('rate 4', ratingQ).rating, 4);
    assert.equal(parseVoiceCommand('three', ratingQ).rating, 3);
    assert.equal(parseVoiceCommand('skip', ratingQ).type, 'skip');
    assert.equal(parseVoiceCommand('flag', ratingQ).type, 'flag');
    assert.equal(parseVoiceCommand('pause', ratingQ).type, 'pause');
    assert.equal(parseVoiceCommand('resume', ratingQ).type, 'resume');
    assert.equal(parseVoiceCommand('finish', ratingQ).type, 'finish');
    assert.equal(parseVoiceCommand('read options', ratingQ).type, 'read_options');
    assert.equal(parseVoiceCommand('gibberish xyz', ratingQ).type, 'unrecognized');

    const otherQ = { type: 'single', allowOther: true, options: [{ id: 'a', label: 'Alpha' }] };
    assert.equal(parseVoiceCommand('other: custom answer', otherQ).type, 'select_other');
    assert.equal(formatDuration(3665000), '1:01:05');
  });
});

describe('guided freeform questions (expected requirements, tips & strategies)', () => {
  it('validates guided questions, normalizes string/object requirements, and warns on ignored options', () => {
    const res = validateQuestionnaire({
      title: 'Behavioral Interview',
      mode: 'prep',
      questions: [
        {
          id: 'g1',
          type: 'guided',
          prompt: 'Tell me about a time you resolved a high-stakes production incident.',
          required: true,
          tips: ['Quantify customer impact and recovery time.'],
          strategies: ['Use the STAR framework (Situation, Task, Action, Result).'],
          options: [{ id: 'unused', label: 'Should be ignored' }],
          requirements: [
            'Describe the incident scope and severity',
            {
              id: 'actions',
              label: 'Explain your specific debugging and mitigation actions',
              description: 'Distinguish what you personally drove vs. the team.',
              tip: 'Mention concrete telemetry or hypotheses you ruled out.',
              strategy: 'Walk chronologically from alert to mitigation.',
            },
            {
              id: 'followup',
              label: 'Share long-term preventative follow-ups',
              required: false,
            },
          ],
        },
      ],
    });

    assert.equal(res.valid, true);
    assert.ok(res.diagnostics.some((d) => d.code === 'W_GUIDED_OPTIONS_IGNORED'));
    const q = res.questionnaire.questions[0];
    assert.equal(q.type, 'guided');
    assert.equal(q.options.length, 0);
    assert.equal(q.requirements.length, 3);
    assert.equal(q.requirements[0].id, 'req_1');
    assert.equal(q.requirements[0].required, true);
    assert.equal(q.requirements[1].id, 'actions');
    assert.equal(q.requirements[1].tip, 'Mention concrete telemetry or hypotheses you ruled out.');
    assert.equal(q.requirements[2].required, false);
    assert.equal(q.tips.length, 1);
    assert.equal(q.strategies.length, 1);

    const missingReqs = validateQuestionnaire({
      title: 'Broken Guided',
      questions: [{ id: 'g1', type: 'guided', prompt: 'Missing requirements' }],
    });
    assert.equal(missingReqs.valid, false);
    assert.ok(missingReqs.diagnostics.some((d) => d.code === 'E_MISSING_REQUIREMENTS'));
  });

  it('parses .interview.md guided shorthand with requirements, tips, and strategies', () => {
    const md = `---
title: System Design Mock
mode: prep
---

## q1: Design a URL shortener [required, time:90]
> Strategy: Cover API, storage schema, and collision handling.
> Tip: Estimate read/write QPS before picking a datastore.

- [!] Define core API endpoints and read/write ratio [id:api] -- Include redirect status code.
  - Tip: Contrast HTTP 301 vs 302 for analytics tracking.
  - Strategy: Sketch the exact POST and GET payloads.
- [!] Explain short-code generation and collision avoidance [id:keygen]
- [?] Discuss custom aliases and link expiration [id:bonus]
`;
    const res = parseInterviewMarkdown(md);
    assert.equal(res.valid, true);
    const q = res.questionnaire.questions[0];
    assert.equal(q.type, 'guided');
    assert.equal(q.requirements.length, 3);
    assert.equal(q.requirements[0].id, 'api');
    assert.equal(q.requirements[0].required, true);
    assert.equal(q.requirements[0].tip, 'Contrast HTTP 301 vs 302 for analytics tracking.');
    assert.equal(q.requirements[0].strategy, 'Sketch the exact POST and GET payloads.');
    assert.equal(q.requirements[2].id, 'bonus');
    assert.equal(q.requirements[2].required, false);
    assert.deepEqual(q.tips, ['Estimate read/write QPS before picking a datastore.']);
    assert.deepEqual(q.strategies, ['Cover API, storage schema, and collision handling.']);
  });

  it('tracks requirement self-checks, requireAllChecks completion, prep evaluation, voice commands, and exports', () => {
    const q = validateQuestionnaire(SAMPLE_PREP).questionnaire;
    const gq = q.questions[0];
    assert.equal(gq.type, 'guided');
    const session = createSession(q, 'sha256:prep');
    const ans = session.answers[gq.id];

    // Toggle requirements
    assert.equal(toggleRequirement(gq, ans, 'scope', 'pointer').addressed, true);
    assert.equal(toggleRequirement(gq, ans, 'algorithm', 'speech').addressed, true);
    assert.equal(toggleRequirement(gq, ans, 'unknown_req').changed, false);
    assert.equal(ans.inputMethod, 'mixed');
    assert.deepEqual(ans.addressedRequirementIds, ['scope', 'algorithm']);

    // Toggle off
    assert.equal(toggleRequirement(gq, ans, 'algorithm', 'pointer').addressed, false);
    assert.deepEqual(ans.addressedRequirementIds, ['scope']);
    toggleRequirement(gq, ans, 'algorithm', 'pointer');

    // Answer text + requireAllChecks behavior
    ans.freeformText = 'Use Redis Lua token bucket with local edge fallback.';
    assert.equal(isQuestionAnswered(gq, ans), true);
    assert.equal(isQuestionAnswered({ ...gq, requireAllChecks: true }, ans), false);

    // Voice commands for guided questions
    const checkCmd = parseVoiceCommand('check requirement 3', gq);
    assert.equal(checkCmd.type, 'toggle_requirement');
    assert.equal(checkCmd.requirementId, 'distributed-state');
    assert.equal(parseVoiceCommand('read requirements', gq).type, 'read_requirements');
    assert.equal(
      parseVoiceCommand('We should use atomic Lua scripts in Redis', gq).type,
      'dictate_freeform'
    );

    // Prep evaluation & exports
    const evalRes = evaluateSession(q, session.answers);
    assert.equal(evalRes.kind, 'prep');
    assert.equal(evalRes.addressedCount, 2);
    assert.equal(evalRes.totalRequirements, 5);
    assert.equal(evalRes.coveragePercent, 40);

    const json = JSON.parse(exportResponseJson(q, session));
    assert.deepEqual(json.answers[0].addressedRequirementIds, ['scope', 'algorithm']);
    assert.equal(json.answers[0].addressedRequirements.length, 2);
    assert.deepEqual(json.answers[0].missingRequirementIds, ['distributed-state', 'failure-mode']);

    const md = exportResponseMarkdown(q, session);
    assert.match(md, /requirements_covered: 2\/5 \(40%\)/);
    assert.match(md, /Expected Requirements Checklist:/);
    assert.match(md, /- \[x\] Clarify hard vs\. soft limits/);
    assert.match(md, /- \[ \] Address race conditions/);
  });
});
