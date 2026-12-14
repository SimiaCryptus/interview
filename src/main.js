/**
 * Standalone PWA bootstrap for Cognotik Interview.
 */
import {
  computeFingerprint,
  createLogger,
  decodePayloadJson,
  parseAutoInput,
  parseHashFragment,
} from './core/index.js';
import { initPwa } from './platform/pwa.js';
import { createStorageManager } from './platform/storage.js';
import { BUILTIN_SAMPLES } from './samples/index.js';
import { themes } from './shared/theme-manifest.js';
import { createInterviewRunner } from './ui/interview-runner.js';
import {
  initAboutModal,
  initLoaderModal,
  openQuestionMapModal,
  openSessionsModal,
} from './ui/modals.js';

const log = createLogger('app');

const toastRegion = document.getElementById('toast-region');
const bannerRegion = document.getElementById('banner-region');
const workspaceEl = document.getElementById('interview-mount');
const themeSelect = /** @type {HTMLSelectElement | null} */ (
  document.getElementById('theme-select')
);
const sessionsCountEl = document.getElementById('sessions-count');
const offlinePill = document.getElementById('offline-pill');
const installBtn = document.getElementById('install-pwa-btn');

const aboutModal = /** @type {HTMLDialogElement} */ (document.getElementById('about-modal'));
const loaderModal = /** @type {HTMLDialogElement} */ (document.getElementById('loader-modal'));
const sessionsModal = /** @type {HTMLDialogElement} */ (document.getElementById('sessions-modal'));
const qmapModal = /** @type {HTMLDialogElement} */ (document.getElementById('qmap-modal'));
const shortcutsModal = /** @type {HTMLDialogElement} */ (
  document.getElementById('shortcuts-modal')
);

function showToast(msg) {
  if (!toastRegion) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  toastRegion.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

function showBanner(msg, actionLabel, onAction) {
  if (!bannerRegion) return;
  bannerRegion.textContent = '';
  const wrap = document.createElement('div');
  wrap.className = 'banner';
  const span = document.createElement('span');
  span.textContent = msg;
  const actions = document.createElement('div');
  actions.className = 'speech-bar-group';
  if (actionLabel && onAction) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-sm btn-primary';
    btn.textContent = actionLabel;
    btn.addEventListener('click', () => {
      bannerRegion.textContent = '';
      onAction();
    });
    actions.appendChild(btn);
  }
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.className = 'btn btn-sm btn-ghost';
  dismiss.textContent = '✕';
  dismiss.setAttribute('aria-label', 'Dismiss notice');
  dismiss.addEventListener('click', () => {
    bannerRegion.textContent = '';
  });
  actions.appendChild(dismiss);
  wrap.append(span, actions);
  bannerRegion.appendChild(wrap);
}

const storage = createStorageManager({
  onExternalUpdate: (sessionId) => {
    const cur = runner.getState().session;
    if (cur && cur.sessionId === sessionId) {
      showBanner('This session was updated in another tab.', 'Reload Latest', async () => {
        const latest = await storage.loadSession(sessionId);
        if (latest) await runner.load(latest.questionnaire, latest.session);
      });
    }
  },
});

function refreshSessionsBadge() {
  if (sessionsCountEl) {
    sessionsCountEl.textContent = String(storage.listSessions().length);
  }
}

// ThemeCAD switcher
function initThemeSwitcher() {
  if (!themeSelect) return;
  const prefs = storage.loadPrefs();
  const savedTheme = prefs.theme || '';
  themeSelect.textContent = '';

  const autoOpt = document.createElement('option');
  autoOpt.value = '';
  autoOpt.textContent = 'Theme: Auto';
  themeSelect.appendChild(autoOpt);

  for (const t of themes) {
    const opt = document.createElement('option');
    opt.value = t.attribute;
    opt.textContent = t.label;
    themeSelect.appendChild(opt);
  }

  const applyTheme = (val) => {
    if (val) document.documentElement.setAttribute('data-theme', val);
    else document.documentElement.removeAttribute('data-theme');
    themeSelect.value = val;
  };
  applyTheme(savedTheme);

  themeSelect.addEventListener('change', () => {
    applyTheme(themeSelect.value);
    storage.savePrefs({ theme: themeSelect.value });
  });
}

const runner = createInterviewRunner(workspaceEl, {
  showBottomBar: true,
  onChange: (session, questionnaire) => {
    storage.scheduleSave(session, questionnaire);
    refreshSessionsBadge();
  },
  onComplete: async (json, session, questionnaire) => {
    storage.saveSessionNow(session, questionnaire);
    refreshSessionsBadge();
    const cli = /** @type {any} */ (window).__INTERVIEW_CLI__;
    if (cli?.submitUrl) {
      try {
        const payload = {
          json,
          compactJson: runner.exportJson({ compact: true }),
          markdown: runner.exportMarkdown({ adr: false }),
          adrMarkdown: runner.exportMarkdown({ adr: true }),
          response: JSON.parse(json),
        };
        const res = await fetch(cli.submitUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          showBanner(
            'Response delivered to the CLI terminal! You may close this browser tab.',
            null,
            null
          );
          showToast('Response sent to CLI!');
        } else {
          showToast(`CLI delivery failed (HTTP ${res.status}). Copy your response manually.`);
        }
      } catch (err) {
        log.warn('CLI submit failed', err);
        showToast('Could not reach local CLI server. Copy your response manually.');
      }
    }
  },
  onToast: showToast,
  onOpenQuestionMap: () => {
    openQuestionMapModal(qmapModal, runner.getState(), (qId) => runner.jumpToQuestion(qId));
  },
});

// Flush pending writes synchronously on unload / hide
window.addEventListener('pagehide', () => storage.flushPending());
window.addEventListener('beforeunload', () => storage.flushPending());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) storage.flushPending();
});

/**
 * Load a questionnaire, automatically resuming an existing in-progress draft if present.
 * @param {any} rawQuestionnaire
 * @param {{ forceFresh?: boolean }} [opts]
 */
async function loadQuestionnaireSmart(rawQuestionnaire, opts = {}) {
  try {
    const hash = await computeFingerprint(rawQuestionnaire);
    if (!opts.forceFresh) {
      const draft = await storage.findLatestDraftByHash(hash);
      if (draft) {
        await runner.load(draft.questionnaire, draft.session);
        showBanner(
          `Resumed saved draft (${new Date(draft.session.updatedAt).toLocaleTimeString()}).`,
          'Start Fresh',
          () => void loadQuestionnaireSmart(rawQuestionnaire, { forceFresh: true })
        );
        return;
      }
    }
    await runner.load(rawQuestionnaire);
    refreshSessionsBadge();
  } catch (err) {
    log.error('Failed to load questionnaire', err);
    showToast(`Invalid questionnaire: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// Drag & drop `.interview.json` / `.interview.md` anywhere on the page
document.addEventListener('dragover', (ev) => ev.preventDefault());
document.addEventListener('drop', async (ev) => {
  ev.preventDefault();
  const file = ev.dataTransfer?.files?.[0];
  if (!file) return;
  const text = await file.text();
  const res = parseAutoInput(text);
  if (res.valid && res.questionnaire) {
    await loadQuestionnaireSmart(res.questionnaire);
    showToast(`Loaded "${file.name}"`);
  } else {
    showToast(`Could not parse "${file.name}"`);
  }
});

// Wire topbar buttons & modals
initThemeSwitcher();
initAboutModal(aboutModal, showToast);
initLoaderModal(loaderModal, {
  onLoadQuestionnaire: (q) => loadQuestionnaireSmart(q),
  getCurrentQuestionnaire: () => runner.getState().questionnaire,
  toast: showToast,
});

document
  .getElementById('open-loader-btn')
  ?.addEventListener('click', () => loaderModal.showModal());
document.getElementById('open-about-btn')?.addEventListener('click', () => aboutModal.showModal());
document.getElementById('open-shortcuts-btn')?.addEventListener('click', () => {
  shortcutsModal.showModal();
});
shortcutsModal?.addEventListener('click', (ev) => {
  if (ev.target === shortcutsModal) shortcutsModal.close();
});
shortcutsModal
  ?.querySelectorAll('[data-close-modal]')
  .forEach((b) => b.addEventListener('click', () => shortcutsModal.close()));

document.getElementById('open-sessions-btn')?.addEventListener('click', () => {
  openSessionsModal(sessionsModal, storage, {
    onResume: async (sessionId) => {
      const rec = await storage.loadSession(sessionId);
      if (rec) {
        await runner.load(rec.questionnaire, rec.session);
        showToast('Session restored.');
      }
    },
    onDeleted: refreshSessionsBadge,
  });
});

// `?` shortcut opens keyboard shortcuts modal when not typing
window.addEventListener('keydown', (ev) => {
  const tag = /** @type {HTMLElement} */ (ev.target?.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (ev.key === '?' && !shortcutsModal.open) {
    ev.preventDefault();
    shortcutsModal.showModal();
  }
});

// PWA hooks
initPwa({
  onOnlineChange: (online) => {
    offlinePill?.classList.toggle('hidden', online);
  },
  onInstallReady: (promptFn) => {
    if (!installBtn) return;
    installBtn.classList.remove('hidden');
    installBtn.addEventListener('click', () => void promptFn(), { once: true });
  },
  onUpdateReady: (reloadFn) => {
    showBanner('A newer version of Cognotik Interview is ready.', 'Reload', reloadFn);
  },
  onFileOpened: async (name, text) => {
    const res = parseAutoInput(text);
    if (res.valid && res.questionnaire) {
      await loadQuestionnaireSmart(res.questionnaire);
      showToast(`Opened "${name}"`);
    }
  },
});

// Initial boot: check CLI bridge, URL hash (#q=... or #r=...), else resume latest session or load default sample
async function boot() {
  refreshSessionsBadge();

  const cli = /** @type {any} */ (window).__INTERVIEW_CLI__;
  if (cli?.questionnaireUrl) {
    try {
      const res = await fetch(cli.questionnaireUrl);
      const rawText = await res.text();
      const parsed = parseAutoInput(rawText);
      if (parsed.valid && parsed.questionnaire) {
        await loadQuestionnaireSmart(parsed.questionnaire, { forceFresh: Boolean(cli.fresh) });
        showBanner(
          'Connected to local Cognotik Interview CLI — submitting will return your response directly to the terminal.',
          null,
          null
        );
        return;
      }
      showToast('CLI questionnaire failed validation.');
    } catch (err) {
      log.error('Failed to fetch CLI questionnaire', err);
      showToast('Failed to load questionnaire from local CLI server.');
    }
  }

  const frag = parseHashFragment(window.location.hash);
  if (frag?.kind === 'q' && frag.payload) {
    try {
      const decoded = await decodePayloadJson(frag.payload);
      await loadQuestionnaireSmart(decoded);
      return;
    } catch (err) {
      log.warn('Failed to decode #q= hash payload', err);
      showToast('Could not decode shared questionnaire link.');
    }
  } else if (frag?.kind === 'r' && frag.payload) {
    try {
      const resp = await decodePayloadJson(frag.payload);
      showBanner(
        `Viewing shared response for "${resp.questionnaireId || 'interview'}" (${resp.mode || 'unknown'}).`,
        'Copy JSON',
        () => void navigator.clipboard.writeText(JSON.stringify(resp, null, 2))
      );
    } catch (err) {
      log.warn('Failed to decode #r= response link', err);
    }
  }

  // Resume most recent in-progress session if present, else load default Technical Decision sample
  const latestDraft = storage.listSessions().find((s) => s.status === 'in_progress');
  if (latestDraft) {
    const rec = await storage.loadSession(latestDraft.sessionId);
    if (rec) {
      await runner.load(rec.questionnaire, rec.session);
      return;
    }
  }
  await loadQuestionnaireSmart(BUILTIN_SAMPLES[0]);
}

void boot();
