/**
 * Self-contained, multi-instance-safe Interactive Interview Runner.
 * Powers both the standalone PWA and the embeddable <cognotik-interview> component.
 */
import {
  buildShareUrl,
  computeFingerprint,
  createLogger,
  createSession,
  createTimerController,
  evaluateSession,
  exportResponseJson,
  exportResponseMarkdown,
  formatDuration,
  getVisibleQuestions,
  isQuestionAnswered,
  parseVoiceCommand,
  setOtherSelected,
  toggleOption,
  toggleRequirement,
  trackInputMethod,
  validateQuestionnaire,
  validateSessionCompletion,
} from '../core/index.js';
import { renderSafeMarkdown } from '../platform/markdown-render.js';
import { createSttController } from '../platform/speech-stt.js';
import { createTtsController, formatQuestionForSpeech } from '../platform/speech-tts.js';

const log = createLogger('runner');
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * Helper to create an element cleanly without innerHTML.
 * @param {Document} doc
 * @param {string} tag
 * @param {Record<string, any>} [props]
 * @param {Array<Node | string | null | undefined>} [children]
 */
function el(doc, tag, props = {}, children = []) {
  const node = doc.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'className') node.className = String(v);
    else if (k === 'text') node.textContent = String(v);
    else if (k.startsWith('on') && typeof v === 'function') {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === 'dataset' && typeof v === 'object') {
      for (const [dk, dv] of Object.entries(v)) {
        if (dv !== undefined) node.dataset[dk] = String(dv);
      }
    } else {
      node.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const child of children) {
    if (child === null || child === undefined) continue;
    node.appendChild(typeof child === 'string' ? doc.createTextNode(child) : child);
  }
  return node;
}

/**
 * Mount a self-contained interview runner into `container`.
 * @param {HTMLElement} container
 * @param {{
 *   questionnaire?: any,
 *   session?: any,
 *   readonly?: boolean,
 *   showBottomBar?: boolean,
 *   onChange?: (session: any, questionnaire: any) => void,
 *   onComplete?: (envelopeJson: string, session: any, questionnaire: any) => void,
 *   onToast?: (msg: string) => void,
 *   onOpenQuestionMap?: () => void
 * }} [options]
 */
export function createInterviewRunner(container, options = {}) {
  const doc = container.ownerDocument || document;
  const win = doc.defaultView || window;

  /** @type {any | null} */
  let questionnaire = null;
  /** @type {any | null} */
  let session = null;
  /** @type {Map<string, any>} */
  let questionMap = new Map();
  let viewMode = /** @type {'step'|'all'|'results'} */ ('step');
  let speechBarOpen = false;
  let autoRead = false;
  let readOptions = true;
  let exportTab = /** @type {'md'|'adr'|'json'|'compact'} */ ('md');
  let interimTranscript = '';
  let readonly = Boolean(options.readonly);

  /** Track expanded inline comment drawers per question/option */
  const openOptionComments = new Set();
  const openQuestionComments = new Set();
  const revealedRubrics = new Set();
  const hiddenTips = new Set();

  const timer = createTimerController();
  /** @type {ReturnType<typeof setInterval> | null} */
  let tickInterval = null;
  /** @type {HTMLElement | null} */
  let activeTimerEl = null;

  const toast = (msg) => {
    if (options.onToast) options.onToast(msg);
  };

  const tts = createTtsController({
    onStateChange: () => renderSpeechBarOnly(),
    onVoicesLoaded: () => renderSpeechBarOnly(),
  });

  const stt = createSttController({
    beforeStart: () => tts.stop(),
    onListeningChange: (listening) => {
      if (!listening) interimTranscript = '';
      render();
    },
    onInterim: (text) => {
      interimTranscript = text;
      const elInterim = container.querySelector('[data-role="interim-transcript"]');
      if (elInterim) {
        elInterim.textContent = `Listening: "${text}"`;
        elInterim.classList.remove('hidden');
      }
    },
    onFinal: (text, target) => handleSttFinal(text, target),
    onError: (_code, msg) => toast(msg),
  });

  function emitChange() {
    if (!session || !questionnaire) return;
    timer.flush(session.answers, questionMap);
    options.onChange?.(session, questionnaire);
  }

  function getVisible() {
    if (!questionnaire || !session) return [];
    return getVisibleQuestions(questionnaire, session.answers);
  }

  function getCurrentQuestion() {
    const visible = getVisible();
    if (visible.length === 0) return null;
    const found = visible.find((q) => q.id === session.currentQuestionId);
    if (found) return found;
    session.currentQuestionId = visible[0].id;
    return visible[0];
  }

  function focusActiveQuestion() {
    if (!session || viewMode === 'results') {
      timer.focusQuestion(null, session?.answers ?? {}, questionMap);
      return;
    }
    const q = getCurrentQuestion();
    timer.focusQuestion(q?.id ?? null, session.answers, questionMap);
    if (autoRead && q && viewMode === 'step') {
      const visible = getVisible();
      const idx = visible.findIndex((x) => x.id === q.id);
      tts.speak(formatQuestionForSpeech(q, idx, visible.length, readOptions), {
        lang: questionnaire?.locale,
      });
    }
  }

  function handleSttFinal(text, target) {
    interimTranscript = '';
    if (!session || !questionnaire) return;
    const q = getCurrentQuestion();
    if (!q) return;

    // Field-scoped dictation targets: "freeform:<qId>", "other:<qId>", "qcomment:<qId>", "ocomment:<qId>:<optId>"
    if (target && target !== 'command') {
      const parts = target.split(':');
      const kind = parts[0];
      const qId = parts[1];
      const ans = session.answers[qId];
      if (!ans) return;
      trackInputMethod(ans, 'speech');
      if (kind === 'freeform') {
        ans.freeformText = ans.freeformText ? `${ans.freeformText} ${text}` : text;
        timer.recordInteraction(qId, session.answers, true, questionMap);
      } else if (kind === 'other') {
        ans.otherSelected = true;
        ans.otherText = ans.otherText ? `${ans.otherText} ${text}` : text;
        timer.recordInteraction(qId, session.answers, true, questionMap);
      } else if (kind === 'qcomment') {
        ans.questionComment = ans.questionComment ? `${ans.questionComment} ${text}` : text;
        openQuestionComments.add(qId);
      } else if (kind === 'ocomment' && parts[2]) {
        const optId = parts[2];
        const prev = ans.optionComments[optId] || '';
        ans.optionComments[optId] = prev ? `${prev} ${text}` : text;
        openOptionComments.add(`${qId}:${optId}`);
      }
      emitChange();
      render();
      return;
    }

    // Hands-free command parser
    const cmd = parseVoiceCommand(text, q);
    const ans = session.answers[q.id];
    switch (cmd.type) {
      case 'next':
        navigateStep(1);
        toast('Voice: Next question');
        break;
      case 'prev':
        navigateStep(-1);
        toast('Voice: Previous question');
        break;
      case 'skip':
        ans.skipped = true;
        emitChange();
        navigateStep(1);
        toast('Voice: Skipped question');
        break;
      case 'repeat':
      case 'read_options':
      case 'read_requirements': {
        const vis = getVisible();
        const idx = vis.findIndex((x) => x.id === q.id);
        tts.speak(formatQuestionForSpeech(q, idx, vis.length, true), {
          lang: questionnaire.locale,
        });
        break;
      }
      case 'toggle_requirement':
        if (cmd.requirementId) {
          const res = toggleRequirement(q, ans, cmd.requirementId, 'speech');
          if (res.changed) {
            timer.recordInteraction(q.id, session.answers, true, questionMap);
            emitChange();
            render();
            toast(
              res.addressed ? `Voice: Checked "${cmd.label}"` : `Voice: Unchecked "${cmd.label}"`
            );
          }
        }
        break;
      case 'flag':
        ans.flagged = !ans.flagged;
        emitChange();
        render();
        toast(ans.flagged ? 'Voice: Flagged question' : 'Voice: Unflagged question');
        break;
      case 'pause':
        timer.pause(session.answers, questionMap);
        render();
        toast('Voice: Timer paused');
        break;
      case 'resume':
        timer.resume();
        render();
        toast('Voice: Timer resumed');
        break;
      case 'finish':
        completeSession();
        break;
      case 'select_option':
        if (cmd.optionId) {
          const res = toggleOption(q, ans, cmd.optionId, 'speech');
          if (res.changed) {
            timer.recordInteraction(q.id, session.answers, true, questionMap);
            emitChange();
            render();
            toast(`Voice: Selected "${cmd.label}"`);
          }
        }
        break;
      case 'select_other':
        setOtherSelected(q, ans, true, 'speech');
        ans.otherText = cmd.text || '';
        timer.recordInteraction(q.id, session.answers, true, questionMap);
        emitChange();
        render();
        toast(`Voice: Other — "${cmd.text}"`);
        break;
      case 'rate':
        ans.ratingValue = cmd.rating;
        trackInputMethod(ans, 'speech');
        timer.recordInteraction(q.id, session.answers, true, questionMap);
        emitChange();
        render();
        toast(`Voice: Rated ${cmd.rating}`);
        break;
      case 'question_comment':
        ans.questionComment = ans.questionComment ? `${ans.questionComment} ${cmd.text}` : cmd.text;
        openQuestionComments.add(q.id);
        emitChange();
        render();
        toast('Voice: Added question comment');
        break;
      case 'option_comment':
        if (cmd.optionId) {
          const prev = ans.optionComments[cmd.optionId] || '';
          ans.optionComments[cmd.optionId] = prev ? `${prev} ${cmd.text}` : cmd.text;
          openOptionComments.add(`${q.id}:${cmd.optionId}`);
          emitChange();
          render();
          toast(`Voice: Commented on "${cmd.label}"`);
        }
        break;
      case 'dictate_freeform':
        ans.freeformText = ans.freeformText ? `${ans.freeformText} ${cmd.text}` : cmd.text;
        trackInputMethod(ans, 'speech');
        timer.recordInteraction(q.id, session.answers, true, questionMap);
        emitChange();
        render();
        break;
      default:
        toast(`Heard "${text}" — try "Option A", "Comment: ...", or "Next"`);
    }
  }

  function navigateStep(delta) {
    const visible = getVisible();
    if (visible.length === 0) return;
    const idx = visible.findIndex((q) => q.id === session.currentQuestionId);
    const nextIdx = idx + delta;
    if (nextIdx < 0) return;
    if (nextIdx >= visible.length) {
      completeSession();
      return;
    }
    session.currentQuestionId = visible[nextIdx].id;
    focusActiveQuestion();
    emitChange();
    render();
    win.scrollTo?.({ top: 0, behavior: 'smooth' });
  }

  function jumpToQuestion(questionId) {
    if (!session) return;
    viewMode = 'step';
    session.currentQuestionId = questionId;
    focusActiveQuestion();
    emitChange();
    render();
  }

  function completeSession() {
    if (!questionnaire || !session) return;
    timer.flush(session.answers, questionMap);
    const check = validateSessionCompletion(questionnaire, session.answers);
    if (!check.complete) {
      toast(
        `Please answer ${check.missingQuestionIds.length} required question(s) before finishing.`
      );
      jumpToQuestion(check.missingQuestionIds[0]);
      return;
    }
    session.status = 'completed';
    if (!session.completedAt) {
      session.completedAt = new Date().toISOString();
    }
    tts.stop();
    stt.stop();
    viewMode = 'results';
    exportTab = questionnaire.mode === 'decision' ? 'adr' : 'md';
    timer.focusQuestion(null, session.answers, questionMap);
    emitChange();
    render();
    options.onComplete?.(exportResponseJson(questionnaire, session), session, questionnaire);
  }

  function renderSpeechBarOnly() {
    const existing = container.querySelector('[data-role="speech-bar"]');
    if (existing) {
      const replacement = buildSpeechBar();
      existing.replaceWith(replacement);
    }
  }

  function buildSpeechBar() {
    const ttsOk = tts.isSupported();
    const sttOk = stt.isSupported();
    const q = getCurrentQuestion();
    const vis = getVisible();
    const idx = q ? vis.findIndex((x) => x.id === q.id) : 0;

    const bar = el(doc, 'div', {
      className: `speech-bar ${speechBarOpen ? '' : 'hidden'}`,
      dataset: { role: 'speech-bar' },
      'aria-label': 'Speech controls',
    });

    const left = el(doc, 'div', { className: 'speech-bar-group' }, [
      el(doc, 'button', {
        type: 'button',
        className: 'btn btn-sm',
        disabled: !ttsOk || !q,
        text: tts.isSpeaking() ? '⏹ Stop Reading' : '🔊 Read Question',
        onClick: () => {
          if (tts.isSpeaking()) {
            tts.stop();
          } else if (q) {
            tts.speak(formatQuestionForSpeech(q, idx, vis.length, readOptions), {
              lang: questionnaire?.locale,
            });
          }
        },
      }),
      el(doc, 'button', {
        type: 'button',
        className: `btn btn-sm ${stt.isListening() && stt.getActiveTarget() === 'command' ? 'mic-active' : ''}`,
        disabled: !sttOk || readonly,
        title: sttOk
          ? 'Speak commands like "Option A", "Comment: ...", or "Next"'
          : 'Speech recognition unavailable in this browser; use OS keyboard dictation.',
        text:
          stt.isListening() && stt.getActiveTarget() === 'command'
            ? '⏹ Stop Listening'
            : '🎙 Voice Command',
        onClick: () => {
          if (stt.isListening()) stt.stop();
          else stt.start({ target: 'command', lang: questionnaire?.locale });
        },
      }),
    ]);

    const rateSelect = el(
      doc,
      'select',
      {
        className: 'theme-select',
        'aria-label': 'Speech rate',
        onChange: (ev) => tts.setRate(Number(ev.target.value)),
      },
      [0.8, 1.0, 1.25, 1.5, 1.75].map((r) =>
        el(doc, 'option', {
          value: String(r),
          selected: Math.abs(tts.getRate() - r) < 0.01,
          text: `${r}x`,
        })
      )
    );

    const autoReadLabel = el(doc, 'label', { className: 'speech-bar-group' }, [
      el(doc, 'input', {
        type: 'checkbox',
        checked: autoRead,
        onChange: (ev) => {
          autoRead = ev.target.checked;
        },
      }),
      'Auto-read',
    ]);

    const readOptsLabel = el(doc, 'label', { className: 'speech-bar-group' }, [
      el(doc, 'input', {
        type: 'checkbox',
        checked: readOptions,
        onChange: (ev) => {
          readOptions = ev.target.checked;
        },
      }),
      'Read options',
    ]);

    const right = el(doc, 'div', { className: 'speech-bar-group' }, [
      rateSelect,
      autoReadLabel,
      readOptsLabel,
    ]);

    bar.appendChild(left);
    bar.appendChild(right);

    if (interimTranscript) {
      bar.appendChild(
        el(doc, 'div', {
          className: 'interim-transcript',
          dataset: { role: 'interim-transcript' },
          text: `Listening: "${interimTranscript}"`,
        })
      );
    } else {
      bar.appendChild(
        el(doc, 'div', {
          className: 'interim-transcript hidden',
          dataset: { role: 'interim-transcript' },
        })
      );
    }

    return bar;
  }

  function buildQuestionCard(q, index, total) {
    const ans = session.answers[q.id];
    const showRecs = questionnaire.settings.showRecommendations && !session.blindMode;
    const isAnswered = isQuestionAnswered(q, ans);
    const showImmediate =
      questionnaire.mode === 'quiz' &&
      questionnaire.settings.scoring.showImmediateFeedback &&
      isAnswered &&
      q.answerKey?.correctOptionIds?.length > 0;

    const card = el(doc, 'section', {
      className: 'question-card',
      dataset: { questionId: q.id },
      'aria-labelledby': `prompt-${q.id}`,
    });

    // Top metadata row
    const timerSpan = el(doc, 'span', {
      className: `badge ${ans.timing?.timedOut ? 'badge-warning' : ''}`,
      dataset: { role: 'q-timer', qid: q.id },
      text: q.timeLimitSec
        ? `⏱ ${formatDuration(Math.max(0, q.timeLimitSec * 1000 - (ans.timing?.activeDurationMs ?? 0)))} left`
        : `⏱ ${formatDuration(ans.timing?.activeDurationMs ?? 0)}`,
    });
    if (viewMode === 'step' && session.currentQuestionId === q.id) {
      activeTimerEl = timerSpan;
    }

    const reqs = q.requirements ?? [];
    const addressedReqSet = new Set(ans.addressedRequirementIds ?? []);
    const addressedReqCount = reqs.filter((r) => addressedReqSet.has(r.id)).length;
    const allRequiredChecked =
      reqs.length > 0 &&
      reqs.filter((r) => r.required !== false).every((r) => addressedReqSet.has(r.id));

    const topLeft = el(doc, 'div', { className: 'speech-bar-group' }, [
      el(doc, 'span', { className: 'badge badge-brand', text: `Q${index + 1} / ${total}` }),
      q.required ? el(doc, 'span', { className: 'badge badge-warning', text: 'Required' }) : null,
      q.type === 'multi'
        ? el(doc, 'span', {
            className: 'badge',
            text: q.maxSelect ? `Select up to ${q.maxSelect}` : 'Multi-select',
          })
        : null,
      q.type === 'guided'
        ? el(doc, 'span', { className: 'badge badge-accent', text: 'Guided Freeform' })
        : null,
      reqs.length > 0
        ? el(doc, 'span', {
            className: `badge ${allRequiredChecked ? 'badge-success' : ''}`,
            text: `✓ ${addressedReqCount}/${reqs.length} requirements`,
          })
        : null,
      questionnaire.settings.timing.showTimer ? timerSpan : null,
    ]);

    const topRight = el(doc, 'div', { className: 'speech-bar-group' }, [
      tts.isSupported()
        ? el(doc, 'button', {
            type: 'button',
            className: 'btn btn-ghost btn-sm',
            'aria-label': 'Read question aloud',
            text: '🔊',
            onClick: () =>
              tts.speak(formatQuestionForSpeech(q, index, total, readOptions), {
                lang: questionnaire.locale,
              }),
          })
        : null,
      el(doc, 'button', {
        type: 'button',
        className: `btn btn-ghost btn-sm ${ans.flagged ? 'badge-warning' : ''}`,
        disabled: readonly,
        'aria-pressed': String(Boolean(ans.flagged)),
        text: ans.flagged ? '⚑ Flagged' : '⚐ Flag',
        onClick: () => {
          ans.flagged = !ans.flagged;
          emitChange();
          render();
        },
      }),
    ]);

    card.appendChild(el(doc, 'div', { className: 'question-top' }, [topLeft, topRight]));

    // Prompt & context
    card.appendChild(
      el(doc, 'h2', {
        id: `prompt-${q.id}`,
        className: 'question-prompt',
        text: q.prompt,
      })
    );

    if (q.context) {
      const ctxBox = el(doc, 'div', { className: 'question-context' });
      ctxBox.appendChild(renderSafeMarkdown(q.context, doc));
      card.appendChild(ctxBox);
    }

    // Answer control by type
    if (q.type === 'single' || q.type === 'multi') {
      const list = el(doc, 'div', {
        className: 'options-list',
        role: q.type === 'single' ? 'radiogroup' : 'group',
        'aria-labelledby': `prompt-${q.id}`,
      });

      (q.options ?? []).forEach((opt, optIdx) => {
        const selected = ans.selectedOptionIds.includes(opt.id);
        const commentKey = `${q.id}:${opt.id}`;
        const existingComment = ans.optionComments?.[opt.id] || '';
        const commentOpen = openOptionComments.has(commentKey) || Boolean(existingComment);

        let feedbackClass = '';
        if (showImmediate) {
          const isCorrectOpt = q.answerKey.correctOptionIds.includes(opt.id);
          if (isCorrectOpt) feedbackClass = 'correct';
          else if (selected) feedbackClass = 'incorrect';
        }

        const wrapper = el(doc, 'div', {
          className: `option-wrapper ${selected ? 'selected' : ''} ${feedbackClass}`,
        });

        const indicator = el(doc, 'span', {
          className: `option-indicator ${q.type === 'single' ? 'radio' : 'checkbox'}`,
          text: selected ? '✓' : LETTERS[optIdx] || String(optIdx + 1),
        });

        const labelRow = el(doc, 'div', { className: 'option-label-row' }, [
          el(doc, 'span', { className: 'option-label', text: opt.label }),
          showRecs && opt.recommended
            ? el(doc, 'span', { className: 'badge badge-brand', text: '★ Recommended' })
            : null,
          opt.exclusive ? el(doc, 'span', { className: 'badge', text: 'Exclusive' }) : null,
        ]);

        const contentChildren = [labelRow];
        if (opt.description) {
          contentChildren.push(el(doc, 'p', { className: 'option-desc', text: opt.description }));
        }
        if (showRecs && opt.recommended && opt.recommendedReason) {
          contentChildren.push(
            el(doc, 'p', { className: 'option-rec-reason', text: `Why: ${opt.recommendedReason}` })
          );
        }
        if ((opt.pros?.length || opt.cons?.length) && !session.blindMode) {
          contentChildren.push(
            el(doc, 'div', { className: 'pros-cons' }, [
              ...(opt.pros ?? []).map((p) =>
                el(doc, 'span', { className: 'chip-pro', text: `+ ${p}` })
              ),
              ...(opt.cons ?? []).map((c) =>
                el(doc, 'span', { className: 'chip-con', text: `− ${c}` })
              ),
            ])
          );
        }

        const selectBtn = el(
          doc,
          'button',
          {
            type: 'button',
            className: 'option-select-btn',
            role: q.type === 'single' ? 'radio' : 'checkbox',
            'aria-checked': String(selected),
            disabled: readonly || (ans.timing?.timedOut && q.onTimeout === 'lock'),
            onClick: () => {
              const res = toggleOption(q, ans, opt.id, 'pointer');
              if (res.reason === 'max_select_reached') {
                toast(`You can select at most ${q.maxSelect} option(s).`);
                return;
              }
              if (res.changed) {
                timer.recordInteraction(q.id, session.answers, true, questionMap);
                emitChange();
                render();
              }
            },
          },
          [indicator, el(doc, 'div', { className: 'option-content' }, contentChildren)]
        );

        const rowChildren = [selectBtn];
        if (q.allowOptionComments) {
          rowChildren.push(
            el(doc, 'button', {
              type: 'button',
              className: `option-comment-toggle ${existingComment ? 'has-comment' : ''}`,
              title: existingComment ? 'Edit option comment' : 'Add comment on this option',
              'aria-label': `Comment on ${opt.label}`,
              text: existingComment ? '💬•' : '💬',
              onClick: () => {
                if (openOptionComments.has(commentKey)) openOptionComments.delete(commentKey);
                else openOptionComments.add(commentKey);
                render();
              },
            })
          );
        }

        wrapper.appendChild(el(doc, 'div', { className: 'option-row' }, rowChildren));

        if (q.allowOptionComments && commentOpen) {
          const input = el(doc, 'input', {
            type: 'text',
            className: 'input-field',
            value: existingComment,
            disabled: readonly,
            placeholder: `Note or caveat for "${opt.label}"...`,
            'aria-label': `Comment for ${opt.label}`,
            onInput: (ev) => {
              ans.optionComments[opt.id] = ev.target.value;
              emitChange();
            },
          });
          const boxChildren = [input];
          if (stt.isSupported() && !readonly) {
            boxChildren.push(
              el(doc, 'button', {
                type: 'button',
                className: `btn btn-sm ${stt.getActiveTarget() === `ocomment:${q.id}:${opt.id}` ? 'mic-active' : ''}`,
                'aria-label': `Dictate comment for ${opt.label}`,
                text: '🎙',
                onClick: () => {
                  if (stt.isListening()) stt.stop();
                  else
                    stt.start({
                      target: `ocomment:${q.id}:${opt.id}`,
                      lang: questionnaire.locale,
                    });
                },
              })
            );
          }
          wrapper.appendChild(el(doc, 'div', { className: 'option-comment-box' }, boxChildren));
        }

        list.appendChild(wrapper);
      });

      // Optional "Other" freeform option
      if (q.allowOther) {
        const otherWrap = el(doc, 'div', {
          className: `option-wrapper ${ans.otherSelected ? 'selected' : ''}`,
        });
        const otherBtn = el(
          doc,
          'button',
          {
            type: 'button',
            className: 'option-select-btn',
            role: q.type === 'single' ? 'radio' : 'checkbox',
            'aria-checked': String(Boolean(ans.otherSelected)),
            disabled: readonly,
            onClick: () => {
              setOtherSelected(q, ans, !ans.otherSelected, 'pointer');
              timer.recordInteraction(q.id, session.answers, true, questionMap);
              emitChange();
              render();
            },
          },
          [
            el(doc, 'span', {
              className: `option-indicator ${q.type === 'single' ? 'radio' : 'checkbox'}`,
              text: ans.otherSelected ? '✓' : '+',
            }),
            el(doc, 'div', { className: 'option-content' }, [
              el(doc, 'span', { className: 'option-label', text: 'Other (specify)' }),
            ]),
          ]
        );
        otherWrap.appendChild(el(doc, 'div', { className: 'option-row' }, [otherBtn]));
        if (ans.otherSelected) {
          const otherInput = el(doc, 'input', {
            type: 'text',
            className: 'input-field',
            value: ans.otherText || '',
            disabled: readonly,
            placeholder: q.otherPlaceholder,
            onInput: (ev) => {
              ans.otherText = ev.target.value;
              trackInputMethod(ans, 'keyboard');
              timer.recordInteraction(q.id, session.answers, false, questionMap);
              emitChange();
            },
          });
          const otherBoxChildren = [otherInput];
          if (stt.isSupported() && !readonly) {
            otherBoxChildren.push(
              el(doc, 'button', {
                type: 'button',
                className: `btn btn-sm ${stt.getActiveTarget() === `other:${q.id}` ? 'mic-active' : ''}`,
                'aria-label': 'Dictate other answer',
                text: '🎙',
                onClick: () => {
                  if (stt.isListening()) stt.stop();
                  else stt.start({ target: `other:${q.id}`, lang: questionnaire.locale });
                },
              })
            );
          }
          otherWrap.appendChild(el(doc, 'div', { className: 'other-input-box' }, otherBoxChildren));
        }
        list.appendChild(otherWrap);
      }

      card.appendChild(list);
    } else if (q.type === 'freeform' || q.type === 'guided') {
      const hasAnyTips =
        (q.tips?.length ?? 0) > 0 ||
        (q.strategies?.length ?? 0) > 0 ||
        reqs.some((r) => r.tip || r.strategy);
      const tipsVisible = !hiddenTips.has(q.id);

      const toggleTipsBtn = hasAnyTips
        ? el(doc, 'button', {
            type: 'button',
            className: 'btn btn-ghost btn-sm',
            'aria-expanded': String(tipsVisible),
            text: tipsVisible ? '💡 Hide Tips & Strategies' : '💡 Show Tips & Strategies',
            onClick: () => {
              if (hiddenTips.has(q.id)) hiddenTips.delete(q.id);
              else hiddenTips.add(q.id);
              render();
            },
          })
        : null;

      // Expected requirements checklist (visible while drafting)
      if (reqs.length > 0) {
        const reqHeader = el(doc, 'div', { className: 'requirements-header' }, [
          el(doc, 'div', { className: 'requirements-title-group' }, [
            el(doc, 'strong', { className: 'requirements-title', text: 'Expected Requirements' }),
            el(doc, 'span', {
              className: 'muted requirements-subtitle',
              text: q.requireAllChecks
                ? 'Your answer must satisfy and check off all required points below.'
                : 'Check off each point as your answer addresses it.',
            }),
          ]),
          el(doc, 'div', { className: 'speech-bar-group' }, [
            el(doc, 'span', {
              className: `badge ${allRequiredChecked ? 'badge-success' : ''}`,
              text: `${addressedReqCount} / ${reqs.length} covered`,
            }),
            toggleTipsBtn,
          ]),
        ]);

        const reqList = el(
          doc,
          'div',
          {
            className: 'requirements-list',
            role: 'group',
            'aria-label': 'Expected requirements checklist',
          },
          reqs.map((req, rIdx) => {
            const checked = addressedReqSet.has(req.id);
            const reqContentChildren = [
              el(doc, 'div', { className: 'requirement-label-row' }, [
                el(doc, 'span', { className: 'requirement-label', text: req.label }),
                req.required === false
                  ? el(doc, 'span', { className: 'badge', text: 'Bonus' })
                  : null,
              ]),
            ];
            if (req.description) {
              reqContentChildren.push(
                el(doc, 'p', { className: 'requirement-desc', text: req.description })
              );
            }
            if (tipsVisible && (req.tip || req.strategy)) {
              const hintsBox = el(doc, 'div', { className: 'requirement-hints' }, [
                req.tip
                  ? el(doc, 'div', { className: 'req-hint req-tip' }, [
                      el(doc, 'strong', { text: 'Tip: ' }),
                      req.tip,
                    ])
                  : null,
                req.strategy
                  ? el(doc, 'div', { className: 'req-hint req-strategy' }, [
                      el(doc, 'strong', { text: 'Strategy: ' }),
                      req.strategy,
                    ])
                  : null,
              ]);
              reqContentChildren.push(hintsBox);
            }

            return el(doc, 'div', { className: `requirement-item ${checked ? 'addressed' : ''}` }, [
              el(
                doc,
                'button',
                {
                  type: 'button',
                  className: 'requirement-toggle-btn',
                  role: 'checkbox',
                  'aria-checked': String(checked),
                  disabled: readonly,
                  onClick: () => {
                    const res = toggleRequirement(q, ans, req.id, 'pointer');
                    if (res.changed) {
                      timer.recordInteraction(q.id, session.answers, true, questionMap);
                      emitChange();
                      render();
                    }
                  },
                },
                [
                  el(doc, 'span', {
                    className: 'requirement-indicator',
                    text: checked ? '✓' : String(rIdx + 1),
                  }),
                  el(doc, 'div', { className: 'requirement-content' }, reqContentChildren),
                ]
              ),
            ]);
          })
        );

        card.appendChild(el(doc, 'div', { className: 'requirements-panel' }, [reqHeader, reqList]));
      }

      // Question-level Tips & Recommended Strategies panel
      if ((q.tips?.length ?? 0) > 0 || (q.strategies?.length ?? 0) > 0) {
        if (reqs.length === 0 && toggleTipsBtn) {
          card.appendChild(el(doc, 'div', { className: 'coaching-toggle-row' }, [toggleTipsBtn]));
        }
        if (tipsVisible) {
          const coachingSections = [];
          if (q.strategies?.length) {
            coachingSections.push(
              el(doc, 'div', { className: 'coaching-col' }, [
                el(doc, 'strong', {
                  className: 'coaching-heading',
                  text: '🎯 Recommended Strategies',
                }),
                el(
                  doc,
                  'ul',
                  { className: 'coaching-list' },
                  q.strategies.map((s) => el(doc, 'li', { text: s }))
                ),
              ])
            );
          }
          if (q.tips?.length) {
            coachingSections.push(
              el(doc, 'div', { className: 'coaching-col' }, [
                el(doc, 'strong', { className: 'coaching-heading', text: '💡 Tips' }),
                el(
                  doc,
                  'ul',
                  { className: 'coaching-list' },
                  q.tips.map((t) => el(doc, 'li', { text: t }))
                ),
              ])
            );
          }
          card.appendChild(el(doc, 'div', { className: 'coaching-panel' }, coachingSections));
        }
      }

      const formatCountMeta = (val) => {
        const trimmed = (val || '').trim();
        const words = trimmed ? trimmed.split(/\s+/).length : 0;
        const chars = (val || '').length;
        const limitPart = q.maxLength ? ` / ${q.maxLength} chars` : ` · ${chars} chars`;
        const timePart = q.suggestedTimeSec
          ? ` · Suggested: ${formatDuration(q.suggestedTimeSec * 1000)}`
          : '';
        return `${words} word${words === 1 ? '' : 's'}${limitPart}${timePart}`;
      };

      const countSpan = el(doc, 'span', {
        className: 'muted freeform-meta',
        text: formatCountMeta(ans.freeformText || ''),
      });

      const textarea = el(doc, 'textarea', {
        className: `textarea-field ${q.type === 'guided' ? 'guided-textarea' : ''}`,
        placeholder: q.placeholder,
        disabled: readonly,
        maxlength: q.maxLength ?? undefined,
        'aria-labelledby': `prompt-${q.id}`,
        onInput: (ev) => {
          ans.freeformText = ev.target.value;
          ans.skipped = false;
          countSpan.textContent = formatCountMeta(ev.target.value);
          trackInputMethod(ans, 'keyboard');
          timer.recordInteraction(q.id, session.answers, false, questionMap);
          emitChange();
        },
      });
      textarea.value = ans.freeformText || '';
      const fieldRow = el(doc, 'div', { className: 'question-comment-row' }, [
        textarea,
        stt.isSupported() && !readonly
          ? el(doc, 'button', {
              type: 'button',
              className: `btn ${stt.getActiveTarget() === `freeform:${q.id}` ? 'mic-active' : ''}`,
              'aria-label': 'Dictate answer',
              text: stt.getActiveTarget() === `freeform:${q.id}` ? '⏹' : '🎙',
              onClick: () => {
                if (stt.isListening()) stt.stop();
                else stt.start({ target: `freeform:${q.id}`, lang: questionnaire.locale });
              },
            })
          : null,
      ]);
      card.appendChild(fieldRow);
      card.appendChild(countSpan);
    } else if (q.type === 'rating') {
      const row = el(doc, 'div', {
        className: 'rating-row',
        role: 'radiogroup',
        'aria-labelledby': `prompt-${q.id}`,
      });
      row.appendChild(el(doc, 'span', { className: 'muted', text: q.minLabel }));
      for (let v = q.min; v <= q.max; v++) {
        const selected = ans.ratingValue === v;
        row.appendChild(
          el(doc, 'button', {
            type: 'button',
            className: `rating-btn ${selected ? 'selected' : ''}`,
            role: 'radio',
            'aria-checked': String(selected),
            disabled: readonly,
            text: String(v),
            onClick: () => {
              ans.ratingValue = v;
              ans.skipped = false;
              trackInputMethod(ans, 'pointer');
              timer.recordInteraction(q.id, session.answers, true, questionMap);
              emitChange();
              render();
            },
          })
        );
      }
      row.appendChild(el(doc, 'span', { className: 'muted', text: q.maxLabel }));
      card.appendChild(row);
    }

    // Immediate quiz explanation or prep rubric
    if (showImmediate && q.answerKey?.explanation) {
      const exp = el(doc, 'div', { className: 'explanation-box' }, [
        el(doc, 'strong', { text: 'Explanation: ' }),
      ]);
      exp.appendChild(renderSafeMarkdown(q.answerKey.explanation, doc));
      card.appendChild(exp);
    }

    if (questionnaire.mode === 'prep' && q.answerKey?.rubric?.length) {
      const revealed = revealedRubrics.has(q.id);
      const rubricWrap = el(doc, 'div', { className: 'rubric-box' }, [
        el(doc, 'button', {
          type: 'button',
          className: 'btn btn-sm',
          text: revealed ? 'Hide Self-Check Rubric' : 'Reveal Self-Check Rubric',
          onClick: () => {
            if (revealed) revealedRubrics.delete(q.id);
            else revealedRubrics.add(q.id);
            render();
          },
        }),
      ]);
      if (revealed) {
        rubricWrap.appendChild(
          el(
            doc,
            'ul',
            {},
            q.answerKey.rubric.map((item) => el(doc, 'li', { text: item }))
          )
        );
      }
      card.appendChild(rubricWrap);
    }

    // Question-level comment drawer
    if (q.allowComment) {
      const hasNote = Boolean(ans.questionComment?.trim());
      const noteOpen = openQuestionComments.has(q.id) || hasNote;
      const commentSec = el(doc, 'div', { className: 'question-comment-section' }, [
        el(doc, 'button', {
          type: 'button',
          className: 'btn btn-ghost btn-sm',
          text: noteOpen ? '💬 Question Note' : '+ Add Question Note / Caveat',
          onClick: () => {
            if (openQuestionComments.has(q.id)) openQuestionComments.delete(q.id);
            else openQuestionComments.add(q.id);
            render();
          },
        }),
      ]);

      if (noteOpen) {
        const noteInput = el(doc, 'textarea', {
          className: 'textarea-field',
          style: 'min-height: 68px;',
          disabled: readonly,
          placeholder: 'Add context, caveats, or rationale for the agent...',
          'aria-label': `Note for question ${q.id}`,
          onInput: (ev) => {
            ans.questionComment = ev.target.value;
            emitChange();
          },
        });
        noteInput.value = ans.questionComment || '';
        commentSec.appendChild(
          el(doc, 'div', { className: 'question-comment-row' }, [
            noteInput,
            stt.isSupported() && !readonly
              ? el(doc, 'button', {
                  type: 'button',
                  className: `btn btn-sm ${stt.getActiveTarget() === `qcomment:${q.id}` ? 'mic-active' : ''}`,
                  'aria-label': 'Dictate question note',
                  text: '🎙',
                  onClick: () => {
                    if (stt.isListening()) stt.stop();
                    else stt.start({ target: `qcomment:${q.id}`, lang: questionnaire.locale });
                  },
                })
              : null,
          ])
        );
      }
      card.appendChild(commentSec);
    }

    return card;
  }

  function buildResultsView() {
    const evalRes = evaluateSession(questionnaire, session.answers);
    const card = el(doc, 'section', { className: 'results-card' });

    const hero = el(doc, 'div', { className: 'results-hero' });
    if (evalRes?.kind === 'poll' && evalRes.winningOutcome) {
      const win = evalRes.winningOutcome;
      hero.appendChild(el(doc, 'div', { className: 'results-badge', text: win.badge || '✨' }));
      hero.appendChild(el(doc, 'h2', { text: win.title }));
      if (win.subtitle) hero.appendChild(el(doc, 'p', { className: 'muted', text: win.subtitle }));
      if (win.description) hero.appendChild(el(doc, 'p', { text: win.description }));
      if (win.traits?.length) {
        hero.appendChild(
          el(
            doc,
            'div',
            { className: 'speech-bar-group', style: 'justify-content:center; margin-top:0.5rem;' },
            win.traits.map((t) => el(doc, 'span', { className: 'badge badge-accent', text: t }))
          )
        );
      }
    } else if (evalRes?.kind === 'quiz') {
      hero.appendChild(el(doc, 'div', { className: 'results-badge', text: `${evalRes.percent}%` }));
      hero.appendChild(
        el(doc, 'h2', {
          text: `Score: ${evalRes.score} / ${evalRes.maxScore} (${evalRes.correctCount}/${evalRes.gradedCount} correct)`,
        })
      );
    } else if (evalRes?.kind === 'decision') {
      hero.appendChild(el(doc, 'div', { className: 'results-badge', text: '✓' }));
      hero.appendChild(el(doc, 'h2', { text: 'Decision Record Ready' }));
      hero.appendChild(
        el(doc, 'p', {
          className: 'muted',
          text: `${evalRes.acceptedRecommendations.length} recommended default(s) accepted · ${evalRes.deviations.length} deviation(s) documented`,
        })
      );
    } else if (evalRes?.kind === 'prep') {
      hero.appendChild(
        el(doc, 'div', { className: 'results-badge', text: `${evalRes.coveragePercent}%` })
      );
      hero.appendChild(
        el(doc, 'h2', {
          text: `Requirements Covered: ${evalRes.addressedCount} / ${evalRes.totalRequirements}`,
        })
      );
      hero.appendChild(
        el(doc, 'p', {
          className: 'muted',
          text: `${evalRes.requiredAddressedCount} of ${evalRes.requiredCount} required point(s) self-checked · Transcript ready for agent review.`,
        })
      );
    } else {
      hero.appendChild(el(doc, 'div', { className: 'results-badge', text: '✓' }));
      hero.appendChild(el(doc, 'h2', { text: 'Interview Complete' }));
      hero.appendChild(
        el(doc, 'p', {
          className: 'muted',
          text: 'Copy or download the structured response below to hand back to your agent.',
        })
      );
    }
    card.appendChild(hero);

    // Export format switcher
    const getExportText = () => {
      if (exportTab === 'adr') return exportResponseMarkdown(questionnaire, session, { adr: true });
      if (exportTab === 'json')
        return exportResponseJson(questionnaire, session, { compact: false });
      if (exportTab === 'compact')
        return exportResponseJson(questionnaire, session, { compact: true });
      return exportResponseMarkdown(questionnaire, session);
    };

    const currentText = getExportText();
    const isJson = exportTab === 'json' || exportTab === 'compact';

    const tabs = [
      { id: 'md', label: 'Markdown (.md)' },
      ...(questionnaire.mode === 'decision' ? [{ id: 'adr', label: 'ADR Markdown' }] : []),
      { id: 'json', label: 'Full JSON (.json)' },
      { id: 'compact', label: 'Compact JSON' },
    ];

    const actionRow = el(doc, 'div', { className: 'export-actions' }, [
      ...tabs.map((t) =>
        el(doc, 'button', {
          type: 'button',
          className: `btn btn-sm ${exportTab === t.id ? 'btn-primary' : ''}`,
          text: t.label,
          onClick: () => {
            exportTab = /** @type {any} */ (t.id);
            render();
          },
        })
      ),
      el(doc, 'button', {
        type: 'button',
        className: 'btn btn-sm btn-accent',
        text: '📋 Copy for Agent',
        onClick: async () => {
          try {
            await navigator.clipboard.writeText(currentText);
            toast('Copied response to clipboard!');
          } catch {
            toast('Copy failed — select from the preview below.');
          }
        },
      }),
      el(doc, 'button', {
        type: 'button',
        className: 'btn btn-sm',
        text: isJson ? '⬇ Download JSON' : '⬇ Download MD',
        onClick: () => {
          const ext = isJson ? 'json' : 'md';
          const mime = isJson ? 'application/json' : 'text/markdown';
          const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
          const blob = new Blob([currentText], { type: mime });
          const url = URL.createObjectURL(blob);
          const a = doc.createElement('a');
          a.href = url;
          a.download = `${questionnaire.id}-response-${stamp}.${ext}`;
          a.click();
          URL.revokeObjectURL(url);
        },
      }),
      el(doc, 'button', {
        type: 'button',
        className: 'btn btn-sm',
        text: '🔗 Share Link',
        onClick: async () => {
          try {
            const payload = JSON.parse(
              exportResponseJson(questionnaire, session, { compact: true })
            );
            const share = await buildShareUrl(win.location.href, 'r', payload);
            await navigator.clipboard.writeText(share.url);
            toast(
              share.exceedsRecommended
                ? 'Copied response link (long URL — consider downloading JSON instead).'
                : 'Copied shareable response link!'
            );
          } catch (err) {
            log.warn('Share link failed', err);
            toast('Could not copy share link.');
          }
        },
      }),
      el(doc, 'button', {
        type: 'button',
        className: 'btn btn-sm btn-ghost',
        text: '← Edit Responses',
        onClick: () => {
          viewMode = 'step';
          focusActiveQuestion();
          render();
        },
      }),
    ]);

    card.appendChild(actionRow);
    card.appendChild(el(doc, 'pre', { className: 'export-preview', text: currentText }));
    return card;
  }

  function render() {
    container.textContent = '';
    activeTimerEl = null;

    if (!questionnaire || !session) {
      container.appendChild(
        el(doc, 'div', { className: 'interview-header' }, [
          el(doc, 'h2', { text: 'No Interview Loaded' }),
          el(doc, 'p', {
            className: 'muted',
            text: 'Load a sample or paste an agent-generated JSON/Markdown questionnaire to begin.',
          }),
        ])
      );
      return;
    }

    const visible = getVisible();
    const completion = validateSessionCompletion(questionnaire, session.answers);
    const pct =
      completion.totalVisible > 0
        ? Math.round((completion.answeredCount / completion.totalVisible) * 100)
        : 0;

    // Header card
    const header = el(doc, 'section', { className: 'interview-header' }, [
      el(doc, 'div', { className: 'interview-meta-row' }, [
        el(doc, 'div', { className: 'speech-bar-group' }, [
          el(doc, 'span', {
            className: 'badge badge-brand',
            text: questionnaire.mode.toUpperCase(),
          }),
          el(doc, 'span', {
            className: 'muted',
            text: `${completion.answeredCount} of ${completion.totalVisible} answered`,
          }),
          questionnaire.estimatedMinutes
            ? el(doc, 'span', {
                className: 'muted',
                text: `· ~${questionnaire.estimatedMinutes} min`,
              })
            : null,
        ]),
        el(doc, 'div', { className: 'speech-bar-group' }, [
          questionnaire.mode === 'decision' && questionnaire.settings.allowBlindMode
            ? el(doc, 'button', {
                type: 'button',
                className: `btn btn-sm ${session.blindMode ? 'btn-accent' : ''}`,
                text: session.blindMode ? '🙈 Blind Mode On' : '👁 Blind Mode',
                title: 'Hide Recommended badges to avoid anchoring bias',
                onClick: () => {
                  session.blindMode = !session.blindMode;
                  emitChange();
                  render();
                },
              })
            : null,
          questionnaire.settings.allowModeSwitch && viewMode !== 'results'
            ? el(doc, 'button', {
                type: 'button',
                className: 'btn btn-sm',
                text: viewMode === 'step' ? '☰ Overview' : '▣ Step Mode',
                onClick: () => {
                  viewMode = viewMode === 'step' ? 'all' : 'step';
                  render();
                },
              })
            : null,
          el(doc, 'button', {
            type: 'button',
            className: `btn btn-sm ${speechBarOpen ? 'btn-primary' : ''}`,
            text: '🎙 Speech',
            onClick: () => {
              speechBarOpen = !speechBarOpen;
              render();
            },
          }),
          questionnaire.settings.timing.showTimer && viewMode !== 'results'
            ? el(doc, 'button', {
                type: 'button',
                className: 'btn btn-sm',
                text: timer.isPaused() ? '▶ Resume' : '⏸ Pause',
                onClick: () => {
                  if (timer.isPaused()) timer.resume();
                  else timer.pause(session.answers, questionMap);
                  render();
                },
              })
            : null,
        ]),
      ]),
      el(doc, 'h1', { className: 'interview-title', text: questionnaire.title }),
      questionnaire.description
        ? el(doc, 'p', { className: 'interview-desc', text: questionnaire.description })
        : null,
      el(doc, 'div', { className: 'progress-track', role: 'progressbar', 'aria-valuenow': pct }, [
        el(doc, 'div', { className: 'progress-fill', style: `width: ${pct}%` }),
      ]),
    ]);

    container.appendChild(header);
    container.appendChild(buildSpeechBar());

    if (viewMode === 'results') {
      container.appendChild(buildResultsView());
      return;
    }

    if (viewMode === 'all') {
      visible.forEach((q, idx) => {
        container.appendChild(buildQuestionCard(q, idx, visible.length));
      });
      container.appendChild(
        el(doc, 'div', { className: 'export-actions' }, [
          el(doc, 'button', {
            type: 'button',
            className: 'btn btn-primary',
            text: 'Finish & Export Response →',
            onClick: () => completeSession(),
          }),
        ])
      );
    } else {
      const q = getCurrentQuestion();
      if (q) {
        const idx = visible.findIndex((x) => x.id === q.id);
        container.appendChild(buildQuestionCard(q, idx, visible.length));

        // Step navigation bar (sticky bottom bar in full-page mode, inline card in embedded mode)
        const isLast = idx === visible.length - 1;
        const navBarClass =
          options.showBottomBar === false ? 'bottom-bar bottom-bar-inline' : 'bottom-bar';
        const bottom = el(doc, 'div', { className: navBarClass }, [
          el(doc, 'div', { className: 'bottom-bar-inner' }, [
            el(doc, 'button', {
              type: 'button',
              className: 'btn',
              disabled: idx === 0,
              text: '← Prev',
              onClick: () => navigateStep(-1),
            }),
            el(doc, 'div', { className: 'speech-bar-group' }, [
              options.onOpenQuestionMap
                ? el(doc, 'button', {
                    type: 'button',
                    className: 'btn btn-ghost',
                    text: `${idx + 1} / ${visible.length} ▲`,
                    onClick: () => options.onOpenQuestionMap?.(),
                  })
                : el(doc, 'span', {
                    className: 'muted',
                    text: `${idx + 1} / ${visible.length}`,
                  }),
              stt.isSupported() && !readonly
                ? el(doc, 'button', {
                    type: 'button',
                    className: `btn ${stt.isListening() ? 'mic-active' : ''}`,
                    'aria-label': 'Voice input',
                    text: stt.isListening() ? '⏹' : '🎙',
                    onClick: () => {
                      if (stt.isListening()) stt.stop();
                      else stt.start({ target: 'command', lang: questionnaire.locale });
                    },
                  })
                : null,
            ]),
            el(doc, 'button', {
              type: 'button',
              className: 'btn btn-primary',
              text: isLast ? 'Finish & Export ✓' : 'Next →',
              onClick: () => navigateStep(1),
            }),
          ]),
        ]);
        container.appendChild(bottom);
      }
    }
  }

  // Visibility pause + 1-second timer UI refresh
  const onVisibilityChange = () => {
    if (!questionnaire?.settings?.timing?.pauseOnBlur || !session) return;
    if (doc.hidden) {
      timer.pause(session.answers, questionMap);
      emitChange();
    } else if (viewMode !== 'results') {
      timer.resume();
    }
  };
  doc.addEventListener('visibilitychange', onVisibilityChange);

  tickInterval = setInterval(() => {
    if (!session || !questionnaire || viewMode === 'results' || timer.isPaused()) return;
    timer.flush(session.answers, questionMap);
    const q = getCurrentQuestion();
    if (q && activeTimerEl) {
      const ans = session.answers[q.id];
      const elapsed = ans?.timing?.activeDurationMs ?? 0;
      if (q.timeLimitSec) {
        const rem = Math.max(0, q.timeLimitSec * 1000 - elapsed);
        activeTimerEl.textContent = `⏱ ${formatDuration(rem)} left`;
        if (rem === 0) activeTimerEl.classList.add('badge-warning');
      } else {
        activeTimerEl.textContent = `⏱ ${formatDuration(elapsed)}`;
      }
    }
  }, 1000);

  // Keyboard shortcuts
  const onKeyDown = (ev) => {
    if (!questionnaire || !session || viewMode === 'results') return;
    const tag = (ev.target?.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ev.metaKey || ev.ctrlKey) {
      return;
    }
    const q = getCurrentQuestion();
    if (!q) return;

    if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      navigateStep(1);
    } else if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      navigateStep(-1);
    } else if (ev.key.toLowerCase() === 'r' && tts.isSupported()) {
      const vis = getVisible();
      const idx = vis.findIndex((x) => x.id === q.id);
      tts.speak(formatQuestionForSpeech(q, idx, vis.length, readOptions), {
        lang: questionnaire.locale,
      });
    } else if (ev.key.toLowerCase() === 'f') {
      session.answers[q.id].flagged = !session.answers[q.id].flagged;
      emitChange();
      render();
    } else if (ev.key.toLowerCase() === 'c' && q.allowComment) {
      openQuestionComments.add(q.id);
      render();
    } else if (
      (q.type === 'single' || q.type === 'multi') &&
      /^[1-9a-i]$/i.test(ev.key) &&
      !readonly
    ) {
      const idx = /^[1-9]$/.test(ev.key)
        ? Number(ev.key) - 1
        : ev.key.toLowerCase().charCodeAt(0) - 97;
      const opt = q.options?.[idx];
      if (opt) {
        const res = toggleOption(q, session.answers[q.id], opt.id, 'keyboard');
        if (res.changed) {
          timer.recordInteraction(q.id, session.answers, true, questionMap);
          emitChange();
          render();
        }
      }
    }
  };
  win.addEventListener('keydown', onKeyDown);

  /**
   * Load a validated questionnaire (and optional existing session).
   * @param {any} rawQ
   * @param {any} [existingSession]
   */
  async function load(rawQ, existingSession = null) {
    const res = validateQuestionnaire(rawQ);
    if (!res.valid || !res.questionnaire) {
      throw new Error(res.diagnostics.map((d) => `${d.path}: ${d.message}`).join('\n'));
    }
    tts.stop();
    stt.stop();
    questionnaire = res.questionnaire;
    questionMap = new Map(questionnaire.questions.map((q) => [q.id, q]));
    const hash = await computeFingerprint(questionnaire);
    session = existingSession ?? createSession(questionnaire, hash);
    viewMode =
      session.status === 'completed'
        ? 'results'
        : questionnaire.settings.navigation === 'all'
          ? 'all'
          : 'step';
    autoRead = Boolean(questionnaire.settings.speech?.autoRead);
    readOptions = questionnaire.settings.speech?.readOptions !== false;
    openOptionComments.clear();
    openQuestionComments.clear();
    revealedRubrics.clear();
    hiddenTips.clear();
    focusActiveQuestion();
    render();
    emitChange();
  }

  if (options.questionnaire) {
    void load(options.questionnaire, options.session ?? null);
  }

  return {
    load,
    render,
    jumpToQuestion,
    completeSession,
    getState: () => ({ questionnaire, session, visibleQuestions: getVisible() }),
    getResponse: () =>
      questionnaire && session ? JSON.parse(exportResponseJson(questionnaire, session)) : null,
    exportJson: (opts) =>
      questionnaire && session ? exportResponseJson(questionnaire, session, opts) : '',
    exportMarkdown: (opts) =>
      questionnaire && session ? exportResponseMarkdown(questionnaire, session, opts) : '',
    setReadonly: (val) => {
      readonly = Boolean(val);
      render();
    },
    destroy: () => {
      if (tickInterval) clearInterval(tickInterval);
      doc.removeEventListener('visibilitychange', onVisibilityChange);
      win.removeEventListener('keydown', onKeyDown);
      tts.stop();
      stt.stop();
      container.textContent = '';
    },
  };
}
