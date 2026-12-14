/**
 * Accessible <dialog> modals for About (with Log Level & Copy Diagnostics),
 * Load/Import/Share, Saved Sessions, Question Map, and Keyboard Shortcuts.
 */
import {
  LOG_LEVELS,
  buildDiagnosticsReport,
  buildShareUrl,
  getLogLevel,
  isQuestionAnswered,
  parseAutoInput,
  setLogLevel,
} from '../core/index.js';
import { BUILTIN_SAMPLES } from '../samples/index.js';

/**
 * Wire close buttons and backdrop click on a <dialog>.
 * @param {HTMLDialogElement} dialog
 */
function wireDialogClose(dialog) {
  dialog.addEventListener('click', (ev) => {
    if (ev.target === dialog) dialog.close();
  });
  dialog.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => dialog.close());
  });
}

/**
 * Wire the standardized About modal (`#about-modal`).
 * @param {HTMLDialogElement} dialog
 * @param {(msg: string) => void} toast
 */
export function initAboutModal(dialog, toast) {
  wireDialogClose(dialog);
  const select = /** @type {HTMLSelectElement | null} */ (dialog.querySelector('#about-log-level'));
  if (select) {
    select.textContent = '';
    for (const lvl of LOG_LEVELS) {
      const opt = document.createElement('option');
      opt.value = lvl;
      opt.textContent = lvl;
      opt.selected = getLogLevel() === lvl;
      select.appendChild(opt);
    }
    select.addEventListener('change', () => {
      setLogLevel(select.value, true);
      toast(`Log level set to "${select.value}"`);
    });
  }

  const copyBtn = dialog.querySelector('#copy-diagnostics-btn');
  copyBtn?.addEventListener('click', async () => {
    const report = JSON.stringify(buildDiagnosticsReport(), null, 2);
    try {
      await navigator.clipboard.writeText(report);
      toast('Diagnostics copied to clipboard (answers redacted).');
    } catch {
      toast('Could not copy diagnostics.');
    }
  });
}

/**
 * Wire the Load / Import / Samples / Share Link modal (`#loader-modal`).
 * @param {HTMLDialogElement} dialog
 * @param {{
 *   onLoadQuestionnaire: (q: any) => Promise<void>,
 *   getCurrentQuestionnaire: () => any,
 *   toast: (msg: string) => void
 * }} callbacks
 */
export function initLoaderModal(dialog, callbacks) {
  wireDialogClose(dialog);

  const sampleGrid = dialog.querySelector('#sample-grid');
  if (sampleGrid) {
    sampleGrid.textContent = '';
    for (const sample of BUILTIN_SAMPLES) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'sample-card';

      const badge = document.createElement('span');
      badge.className = 'badge badge-brand';
      badge.textContent = sample.mode.toUpperCase();

      const title = document.createElement('strong');
      title.textContent = sample.title;

      const desc = document.createElement('span');
      desc.className = 'muted';
      desc.style.fontSize = '0.82rem';
      desc.textContent = sample.subtitle || sample.description;

      card.append(badge, title, desc);
      card.addEventListener('click', async () => {
        dialog.close();
        await callbacks.onLoadQuestionnaire(sample);
      });
      sampleGrid.appendChild(card);
    }
  }

  const pasteArea = /** @type {HTMLTextAreaElement | null} */ (
    dialog.querySelector('#import-paste')
  );
  const errorBox = dialog.querySelector('#import-errors');
  const importBtn = dialog.querySelector('#import-submit-btn');
  const fileInput = /** @type {HTMLInputElement | null} */ (dialog.querySelector('#import-file'));
  const shareBtn = dialog.querySelector('#copy-share-q-btn');

  const tryParseAndLoad = async (rawText) => {
    const res = parseAutoInput(rawText);
    if (!res.valid || !res.questionnaire) {
      if (errorBox) {
        errorBox.textContent = res.diagnostics
          .map((d) => `[${d.code}] ${d.path}: ${d.message}`)
          .join('\n');
        errorBox.classList.remove('hidden');
      }
      return;
    }
    errorBox?.classList.add('hidden');
    dialog.close();
    await callbacks.onLoadQuestionnaire(res.questionnaire);
  };

  importBtn?.addEventListener('click', () => {
    if (pasteArea) void tryParseAndLoad(pasteArea.value);
  });

  fileInput?.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const text = await file.text();
    if (pasteArea) pasteArea.value = text;
    await tryParseAndLoad(text);
    fileInput.value = '';
  });

  shareBtn?.addEventListener('click', async () => {
    const q = callbacks.getCurrentQuestionnaire();
    if (!q) {
      callbacks.toast('Load an interview first to mint a share link.');
      return;
    }
    const share = await buildShareUrl(window.location.href, 'q', q);
    await navigator.clipboard.writeText(share.url);
    callbacks.toast(
      share.exceedsRecommended
        ? `Copied #q= link (${share.length} chars — long URL, file export recommended).`
        : `Copied #q= link (${share.length} chars)!`
    );
  });
}

/**
 * Render the Saved Sessions drawer (`#sessions-modal`).
 * @param {HTMLDialogElement} dialog
 * @param {any} storage
 * @param {{ onResume: (sessionId: string) => Promise<void>, onDeleted: () => void }} callbacks
 */
export function openSessionsModal(dialog, storage, callbacks) {
  wireDialogClose(dialog);
  const listEl = dialog.querySelector('#sessions-list');
  if (!listEl) return;

  const renderList = () => {
    listEl.textContent = '';
    const items = storage.listSessions();
    if (items.length === 0) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = 'No saved sessions yet. Your work auto-saves in real time as you answer.';
      listEl.appendChild(p);
      return;
    }

    for (const item of items) {
      const row = document.createElement('div');
      row.className = 'session-item';

      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = item.title;
      const meta = document.createElement('div');
      meta.className = 'muted';
      meta.style.fontSize = '0.8rem';
      meta.textContent = `${item.mode.toUpperCase()} · ${item.status} · ${item.answeredCount}/${item.totalCount} answered · ${new Date(item.updatedAt).toLocaleString()}`;
      info.append(title, meta);

      const actions = document.createElement('div');
      actions.className = 'speech-bar-group';

      const resumeBtn = document.createElement('button');
      resumeBtn.type = 'button';
      resumeBtn.className = 'btn btn-sm btn-primary';
      resumeBtn.textContent = item.status === 'completed' ? 'View' : 'Resume';
      resumeBtn.addEventListener('click', async () => {
        dialog.close();
        await callbacks.onResume(item.sessionId);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-sm btn-ghost';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', async () => {
        await storage.deleteSession(item.sessionId);
        callbacks.onDeleted();
        renderList();
      });

      actions.append(resumeBtn, delBtn);
      row.append(info, actions);
      listEl.appendChild(row);
    }
  };

  renderList();
  dialog.showModal();
}

/**
 * Open the Question Map modal (`#qmap-modal`).
 * @param {HTMLDialogElement} dialog
 * @param {{ visibleQuestions: any[], session: any }} state
 * @param {(questionId: string) => void} onJump
 */
export function openQuestionMapModal(dialog, state, onJump) {
  wireDialogClose(dialog);
  const grid = dialog.querySelector('#qmap-grid');
  if (!grid || !state.session) return;
  grid.textContent = '';

  state.visibleQuestions.forEach((q, idx) => {
    const ans = state.session.answers[q.id];
    const answered = isQuestionAnswered(q, ans);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `qmap-item ${state.session.currentQuestionId === q.id ? 'current' : ''} ${answered ? 'answered' : ''}`;
    const flags = [
      answered ? '✓' : '○',
      ans?.flagged ? '⚑' : '',
      ans?.questionComment?.trim() ? '💬' : '',
    ]
      .filter(Boolean)
      .join(' ');
    btn.textContent = `Q${idx + 1} ${flags}`;
    btn.title = q.prompt;
    btn.addEventListener('click', () => {
      dialog.close();
      onJump(q.id);
    });
    grid.appendChild(btn);
  });

  dialog.showModal();
}
