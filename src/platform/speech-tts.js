/**
 * Resilient Text-to-Speech (SpeechSynthesis) controller.
 * Mitigates mobile/iOS Safari quirks:
 * - Always calls speechSynthesis.cancel() before speak() (silent queue bug)
 * - Splits long text into <=140-char sentence chunks (15-second cutoff)
 * - Handles async getVoices() via onvoiceschanged + fallback timer
 */
import { createLogger } from '../core/logger.js';

const log = createLogger('speech-tts');
const MAX_CHUNK_CHARS = 140;

/**
 * Split text into natural sentence-aligned chunks <= MAX_CHUNK_CHARS.
 * @param {string} text
 * @returns {string[]}
 */
export function chunkTextForSpeech(text) {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?]+[.!?]*\s*/g) ?? [clean];
  /** @type {string[]} */
  const chunks = [];

  for (const rawSentence of sentences) {
    const s = rawSentence.trim();
    if (!s) continue;
    if (s.length <= MAX_CHUNK_CHARS) {
      chunks.push(s);
      continue;
    }
    const words = s.split(' ');
    let cur = '';
    for (const w of words) {
      if (cur && cur.length + 1 + w.length > MAX_CHUNK_CHARS) {
        chunks.push(cur);
        cur = w;
      } else {
        cur = cur ? `${cur} ${w}` : w;
      }
    }
    if (cur) chunks.push(cur);
  }
  return chunks;
}

/**
 * Build a natural spoken script for a question and optionally its options.
 * @param {any} question
 * @param {number} index
 * @param {number} total
 * @param {boolean} [includeOptions=true]
 * @returns {string}
 */
export function formatQuestionForSpeech(question, index, total, includeOptions = true) {
  const parts = [`Question ${index + 1} of ${total}. ${question.speechPrompt || question.prompt}`];
  if (includeOptions && (question.type === 'single' || question.type === 'multi')) {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const optTexts = (question.options ?? []).map((opt, idx) => {
      const letter = letters[idx] ?? String(idx + 1);
      const rec = opt.recommended ? ' Recommended.' : '';
      return `Option ${letter}: ${opt.label}.${rec}`;
    });
    if (optTexts.length > 0) {
      parts.push(optTexts.join(' '));
    }
  } else if (includeOptions && question.requirements?.length) {
    const reqTexts = question.requirements.map(
      (req, idx) =>
        `Requirement ${idx + 1}${req.required === false ? ' (optional)' : ''}: ${req.label}.`
    );
    parts.push(`Expected requirements to cover: ${reqTexts.join(' ')}`);
  }
  return parts.join(' ');
}

/**
 * Create a TTS controller.
 * @param {{ onStateChange?: (speaking: boolean) => void, onVoicesLoaded?: (voices: SpeechSynthesisVoice[]) => void }} [hooks]
 */
export function createTtsController(hooks = {}) {
  const synth = typeof globalThis.window !== 'undefined' ? globalThis.window.speechSynthesis : null;
  let speaking = false;
  let rate = 1.0;
  let voiceURI = '';
  let runToken = 0;

  /** @returns {SpeechSynthesisVoice[]} */
  function getVoices() {
    if (!synth) return [];
    try {
      return synth.getVoices();
    } catch {
      return [];
    }
  }

  if (synth) {
    const notify = () => hooks.onVoicesLoaded?.(getVoices());
    if ('onvoiceschanged' in synth) {
      synth.addEventListener('voiceschanged', notify);
    }
    setTimeout(notify, 150);
  }

  function setSpeaking(next) {
    if (speaking !== next) {
      speaking = next;
      hooks.onStateChange?.(next);
    }
  }

  function stop() {
    runToken += 1;
    if (synth) {
      try {
        synth.cancel();
      } catch (err) {
        log.debug('TTS cancel failed', err);
      }
    }
    setSpeaking(false);
  }

  /**
   * Speak a string using chunked utterances.
   * @param {string} text
   * @param {{ lang?: string }} [opts]
   */
  function speak(text, opts = {}) {
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
      log.warn('SpeechSynthesis is not supported in this browser.');
      return false;
    }
    stop();
    const chunks = chunkTextForSpeech(text);
    if (chunks.length === 0) return false;

    const token = ++runToken;
    const voices = getVoices();
    const chosenVoice = voiceURI ? voices.find((v) => v.voiceURI === voiceURI) : null;
    setSpeaking(true);

    const speakNext = (idx) => {
      if (token !== runToken) return;
      if (idx >= chunks.length) {
        setSpeaking(false);
        return;
      }
      const utt = new SpeechSynthesisUtterance(chunks[idx]);
      utt.rate = rate;
      if (opts.lang) utt.lang = opts.lang;
      if (chosenVoice) utt.voice = chosenVoice;
      utt.onend = () => speakNext(idx + 1);
      utt.onerror = (ev) => {
        log.debug('TTS utterance error', { error: ev.error });
        setSpeaking(false);
      };
      try {
        synth.speak(utt);
      } catch (err) {
        log.warn('TTS speak threw', err);
        setSpeaking(false);
      }
    };

    speakNext(0);
    return true;
  }

  return {
    isSupported: () => Boolean(synth && typeof SpeechSynthesisUtterance !== 'undefined'),
    isSpeaking: () => speaking,
    getVoices,
    setRate: (r) => {
      rate = Math.min(2.0, Math.max(0.6, Number(r) || 1.0));
    },
    getRate: () => rate,
    setVoiceURI: (uri) => {
      voiceURI = uri || '';
    },
    getVoiceURI: () => voiceURI,
    speak,
    stop,
  };
}
