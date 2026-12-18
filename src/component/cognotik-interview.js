/**
 * Embeddable <cognotik-interview> Web Component & Imperative mountInterview() API.
 * Multi-instance safe, Shadow DOM isolated, zero global pollution.
 */
import { createLogger, parseAutoInput, setLogLevel, validateQuestionnaire } from '../core/index.js';
import { createInterviewRunner } from '../ui/interview-runner.js';

export { parseAutoInput, validateQuestionnaire };

const log = createLogger('embed');

// Replaced at bundle time by scripts/build.mjs with concatenated CSS for standalone library builds.
const EMBEDDED_STYLES =
  /** @type {any} */ (globalThis).__COGNOTIK_EMBEDDED_STYLES__ ?? '__EMBEDDED_STYLES__';

function hasEmbeddedStyles() {
  return typeof EMBEDDED_STYLES === 'string' && EMBEDDED_STYLES.length > 24;
}

/**
 * Normalize a questionnaire object or raw JSON/Markdown string.
 * @param {any} input
 */
function resolveQuestionnaire(input) {
  if (typeof input !== 'string') return input;
  const parsed = parseAutoInput(input);
  if (!parsed.valid || !parsed.questionnaire) {
    const msg = parsed.diagnostics?.[0]?.message || 'Invalid questionnaire input.';
    throw new Error(msg);
  }
  return parsed.questionnaire;
}

/**
 * Ensure embedded styles are injected once into a light-DOM document head.
 * @param {Document | null | undefined} doc
 */
function ensureDocumentStyles(doc) {
  if (!doc || !hasEmbeddedStyles()) return;
  if (doc.querySelector('style[data-cognotik-interview-styles]')) return;
  const style = doc.createElement('style');
  style.setAttribute('data-cognotik-interview-styles', '');
  style.textContent = EMBEDDED_STYLES;
  (doc.head || doc.documentElement).appendChild(style);
}

/**
 * Imperatively mount an isolated interview instance inside `container`.
 * @param {HTMLElement} container
 * @param {{
 *   questionnaire?: any,
 *   initialSession?: any,
 *   theme?: string,
 *   readonly?: boolean,
 *   shadow?: boolean,
 *   logLevel?: string,
 *   onChange?: (session: any, questionnaire: any) => void,
 *   onComplete?: (envelopeJson: string, session: any, questionnaire: any) => void
 * }} [options]
 */
export function mountInterview(container, options = {}) {
  if (options.logLevel) setLogLevel(options.logLevel);
  let targetEl = container;
  if (options.shadow) {
    const shadow = container.shadowRoot || container.attachShadow({ mode: 'open' });
    shadow.textContent = '';
    if (hasEmbeddedStyles()) {
      const style = container.ownerDocument.createElement('style');
      style.textContent = EMBEDDED_STYLES;
      shadow.appendChild(style);
    }
    targetEl = container.ownerDocument.createElement('div');
    targetEl.className = 'cognotik-interview-embed';
    shadow.appendChild(targetEl);
  } else {
    ensureDocumentStyles(container.ownerDocument);
  }
  if (options.theme) {
    targetEl.setAttribute('data-theme', options.theme);
  }
  const resolvedQuestionnaire =
    options.questionnaire !== undefined ? resolveQuestionnaire(options.questionnaire) : undefined;
  const runner = createInterviewRunner(targetEl, {
    questionnaire: resolvedQuestionnaire,
    session: options.initialSession,
    readonly: options.readonly,
    showBottomBar: false,
    onChange: options.onChange,
    onComplete: options.onComplete,
  });

  return {
    load: (q, s) => runner.load(resolveQuestionnaire(q), s),
    getState: () => runner.getState(),
    getResponse: () => runner.getResponse(),
    exportJson: (opts) => runner.exportJson(opts),
    exportMarkdown: (opts) => runner.exportMarkdown(opts),
    setTheme: (theme) => {
      if (theme) targetEl.setAttribute('data-theme', theme);
      else targetEl.removeAttribute('data-theme');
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
    return ['theme', 'readonly', 'styles-base', 'src'];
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
    this._shadow.textContent = '';

    if (hasEmbeddedStyles() && !this.hasAttribute('styles-base')) {
      const bundledStyle = document.createElement('style');
      bundledStyle.textContent = EMBEDDED_STYLES;
      this._shadow.appendChild(bundledStyle);
    } else {
      const base = (this.getAttribute('styles-base') || '../styles').replace(/\/$/, '');
      for (const file of ['themes.css', 'main.css', 'interview.css']) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = `${base}/${file}`;
        this._shadow.appendChild(link);
      }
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
      this._loadInput(this._pendingQuestionnaire);
      this._pendingQuestionnaire = null;
    } else {
      const inlineScript = this.querySelector(
        'script[type="application/json"], script[type="text/markdown"]'
      );
      if (inlineScript?.textContent?.trim()) {
        this._loadInput(inlineScript.textContent);
      } else if (this.getAttribute('src')) {
        void this._loadFromSrc(this.getAttribute('src'));
      }
    }
    this.dispatchEvent(new CustomEvent('interview-ready', { bubbles: true, composed: true }));
  }

  disconnectedCallback() {
    this._runner?.destroy();
    this._runner = null;
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (name === 'theme') this._syncTheme();
    if (name === 'readonly' && this._runner) {
      this._runner.setReadonly(this.hasAttribute('readonly'));
    }
    if (name === 'src' && newValue && newValue !== oldValue && this._runner) {
      void this._loadFromSrc(newValue);
    }
  }

  _syncTheme() {
    const theme = this.getAttribute('theme');
    if (theme) this._mountEl.setAttribute('data-theme', theme);
    else this._mountEl.removeAttribute('data-theme');
  }

  _loadInput(value) {
    if (!this._runner) return;
    try {
      const resolved = resolveQuestionnaire(value);
      void this._runner
        .load(resolved)
        .catch((err) => log.warn('Failed to load questionnaire', err));
    } catch (err) {
      log.warn('Failed to parse questionnaire', err);
    }
  }

  async _loadFromSrc(url) {
    if (!url) return;
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const text = await resp.text();
      this._loadInput(text);
    } catch (err) {
      log.warn(`Failed to fetch questionnaire from "${url}"`, err);
    }
  }

  set questionnaire(value) {
    if (this._runner) {
      this._loadInput(value);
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
