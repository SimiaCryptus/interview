/**
 * Embeddable <cognotik-interview> Web Component & Imperative mountInterview() API.
 * Multi-instance safe, Shadow DOM isolated, zero global pollution.
 */
import { createLogger, setLogLevel } from '../core/logger.js';
import { createInterviewRunner } from '../ui/interview-runner.js';

const log = createLogger('embed');

/**
 * Imperatively mount an isolated interview instance inside `container`.
 * @param {HTMLElement} container
 * @param {{
 *   questionnaire?: any,
 *   initialSession?: any,
 *   theme?: string,
 *   readonly?: boolean,
 *   logLevel?: string,
 *   onChange?: (session: any, questionnaire: any) => void,
 *   onComplete?: (envelopeJson: string, session: any, questionnaire: any) => void
 * }} [options]
 */
export function mountInterview(container, options = {}) {
  if (options.logLevel) setLogLevel(options.logLevel);
  if (options.theme) {
    container.setAttribute('data-theme', options.theme);
  }
  const runner = createInterviewRunner(container, {
    questionnaire: options.questionnaire,
    session: options.initialSession,
    readonly: options.readonly,
    showBottomBar: false,
    onChange: options.onChange,
    onComplete: options.onComplete,
  });

  return {
    load: (q, s) => runner.load(q, s),
    getState: () => runner.getState(),
    getResponse: () => runner.getResponse(),
    exportJson: (opts) => runner.exportJson(opts),
    exportMarkdown: (opts) => runner.exportMarkdown(opts),
    setTheme: (theme) => {
      if (theme) container.setAttribute('data-theme', theme);
      else container.removeAttribute('data-theme');
    },
    setReadonly: (val) => runner.setReadonly(val),
    destroy: () => runner.destroy(),
  };
}

/**
 * Custom Element `<cognotik-interview>` with Shadow DOM style isolation.
 */
export class CognotikInterviewElement extends HTMLElement {
  static get observedAttributes() {
    return ['theme', 'readonly', 'styles-base'];
  }

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });
    this._mountEl = document.createElement('div');
    this._mountEl.className = 'cognotik-interview-embed';
    this._runner = null;
    this._pendingQuestionnaire = null;
  }

  connectedCallback() {
    const base = (this.getAttribute('styles-base') || '../styles').replace(/\/$/, '');
    this._shadow.textContent = '';

    for (const file of ['themes.css', 'main.css', 'interview.css']) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `${base}/${file}`;
      this._shadow.appendChild(link);
    }

    const hostStyle = document.createElement('style');
    hostStyle.textContent =
      ':host { display: block; color: var(--color-text); background: transparent; }';
    this._shadow.appendChild(hostStyle);
    this._shadow.appendChild(this._mountEl);

    this._syncTheme();
    this._runner = createInterviewRunner(this._mountEl, {
      readonly: this.hasAttribute('readonly'),
      showBottomBar: false,
      onChange: (session, questionnaire) => {
        this.dispatchEvent(
          new CustomEvent('interview-change', {
            bubbles: true,
            composed: true,
            detail: { session, questionnaire },
          })
        );
      },
      onComplete: (json, session, questionnaire) => {
        this.dispatchEvent(
          new CustomEvent('interview-complete', {
            bubbles: true,
            composed: true,
            detail: { json, response: JSON.parse(json), session, questionnaire },
          })
        );
      },
    });

    if (this._pendingQuestionnaire) {
      void this._runner.load(this._pendingQuestionnaire);
      this._pendingQuestionnaire = null;
    }
    this.dispatchEvent(new CustomEvent('interview-ready', { bubbles: true, composed: true }));
  }

  disconnectedCallback() {
    this._runner?.destroy();
    this._runner = null;
  }

  attributeChangedCallback(name) {
    if (name === 'theme') this._syncTheme();
    if (name === 'readonly' && this._runner) {
      this._runner.setReadonly(this.hasAttribute('readonly'));
    }
  }

  _syncTheme() {
    const theme = this.getAttribute('theme');
    if (theme) this._mountEl.setAttribute('data-theme', theme);
    else this._mountEl.removeAttribute('data-theme');
  }

  set questionnaire(value) {
    if (this._runner) {
      void this._runner.load(value).catch((err) => log.warn('Failed to load questionnaire', err));
    } else {
      this._pendingQuestionnaire = value;
    }
  }

  get response() {
    return this._runner?.getResponse() ?? null;
  }

  exportJson(opts) {
    return this._runner?.exportJson(opts) ?? '';
  }

  exportMarkdown(opts) {
    return this._runner?.exportMarkdown(opts) ?? '';
  }
}

/**
 * Idempotently register `<cognotik-interview>`.
 */
export function defineInterviewElement() {
  if (typeof customElements !== 'undefined' && !customElements.get('cognotik-interview')) {
    customElements.define('cognotik-interview', CognotikInterviewElement);
  }
}

defineInterviewElement();
