/**
 * Resilient Speech-to-Text (SpeechRecognition / webkitSpeechRecognition) controller.
 * Handles synchronous gesture startup, TTS handoff, and Safari escalating retry.
 */
import { createLogger } from '../core/logger.js';

const log = createLogger('speech-stt');
const RETRY_DELAYS_MS = [300, 1000, 2000];

/** @returns {any} */
function getSpeechRecognitionCtor() {
  if (typeof globalThis.window === 'undefined') return null;
  return globalThis.window.SpeechRecognition || globalThis.window.webkitSpeechRecognition || null;
}

/**
 * Create an STT controller.
 * @param {{
 *   onListeningChange?: (listening: boolean, target?: string) => void,
 *   onInterim?: (text: string, target?: string) => void,
 *   onFinal?: (text: string, target?: string) => void,
 *   onError?: (code: string, message: string) => void,
 *   beforeStart?: () => void
 * }} [hooks]
 */
export function createSttController(hooks = {}) {
  const Ctor = getSpeechRecognitionCtor();
  /** @type {any} */
  let recognition = null;
  let listening = false;
  let activeTarget = '';
  let retryCount = 0;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let retryTimer = null;

  function setListening(next, target = '') {
    listening = next;
    activeTarget = next ? target : '';
    hooks.onListeningChange?.(next, activeTarget);
  }

  function stop() {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    retryCount = 0;
    if (recognition) {
      try {
        recognition.onend = null;
        recognition.onerror = null;
        recognition.onresult = null;
        recognition.stop();
      } catch {
        // Ignore already-stopped errors
      }
      recognition = null;
    }
    if (listening) setListening(false, '');
  }

  /**
   * Start recognition synchronously inside a user tap/click event.
   * @param {{ target?: string, lang?: string, continuous?: boolean }} [opts]
   */
  function start(opts = {}) {
    if (!Ctor) {
      hooks.onError?.(
        'unsupported',
        'Speech recognition is not available in this browser. You can still use your OS keyboard microphone.'
      );
      return false;
    }
    stop();
    hooks.beforeStart?.();

    const target = opts.target || 'command';
    const rec = new Ctor();
    rec.lang = opts.lang || 'en-US';
    rec.interimResults = true;
    rec.continuous = Boolean(opts.continuous);
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      retryCount = 0;
      setListening(true, target);
    };

    rec.onresult = (event) => {
      let interim = '';
      let finalText = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0]?.transcript ?? '';
        if (res.isFinal) {
          finalText += transcript;
        } else {
          interim += transcript;
        }
      }
      if (interim) hooks.onInterim?.(interim.trim(), target);
      if (finalText.trim()) hooks.onFinal?.(finalText.trim(), target);
    };

    rec.onerror = (ev) => {
      const code = ev.error || 'unknown';
      log.warn('STT error', { code });
      // Escalating retry for transient WebKit audio-session handoff errors
      if ((code === 'audio-capture' || code === 'aborted') && retryCount < RETRY_DELAYS_MS.length) {
        const delay = RETRY_DELAYS_MS[retryCount++];
        log.info('Retrying STT after WebKit audio session handoff', { delay });
        retryTimer = setTimeout(() => {
          retryTimer = null;
          start(opts);
        }, delay);
        return;
      }
      const friendly =
        code === 'not-allowed'
          ? 'Microphone permission was denied. Check browser site permissions or iOS Dictation settings.'
          : code === 'no-speech'
            ? 'No speech detected. Tap the microphone to try again.'
            : `Speech recognition error (${code}).`;
      hooks.onError?.(code, friendly);
      setListening(false, '');
    };

    rec.onend = () => {
      if (!retryTimer) {
        setListening(false, '');
      }
    };

    recognition = rec;
    try {
      rec.start();
      return true;
    } catch (err) {
      log.warn('STT start threw synchronously', err);
      hooks.onError?.('start-failed', 'Could not start microphone capture. Tap again to retry.');
      setListening(false, '');
      return false;
    }
  }

  return {
    isSupported: () => Boolean(Ctor),
    isListening: () => listening,
    getActiveTarget: () => activeTarget,
    start,
    stop,
  };
}
