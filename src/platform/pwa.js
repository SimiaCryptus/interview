/**
 * PWA helpers: Service Worker registration, update notification, install prompt,
 * online/offline status, and file_handlers launchQueue support.
 */
import { createLogger } from '../core/logger.js';

const log = createLogger('pwa');

/**
 * Initialize PWA hooks (no-op in embed mode or when unsupported).
 * @param {{
 *   isEmbed?: boolean,
 *   onInstallReady?: (promptFn: () => Promise<void>) => void,
 *   onUpdateReady?: (reloadFn: () => void) => void,
 *   onOnlineChange?: (online: boolean) => void,
 *   onFileOpened?: (name: string, text: string) => void
 * }} hooks
 */
export function initPwa(hooks = {}) {
  if (typeof globalThis.window === 'undefined') return;

  // Online/offline status
  const notifyOnline = () => hooks.onOnlineChange?.(navigator.onLine);
  window.addEventListener('online', notifyOnline);
  window.addEventListener('offline', notifyOnline);
  notifyOnline();

  if (hooks.isEmbed) return;

  // Install prompt capture
  window.addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();
    const deferred = /** @type {any} */ (ev);
    hooks.onInstallReady?.(async () => {
      deferred.prompt();
      await deferred.userChoice;
    });
  });

  // PWA file_handlers launchQueue
  if (
    'launchQueue' in window &&
    typeof (/** @type {any} */ (window).launchQueue?.setConsumer) === 'function'
  ) {
    /** @type {any} */ (window).launchQueue.setConsumer(async (launchParams) => {
      const files = launchParams?.files ?? [];
      if (files.length === 0) return;
      try {
        const file = await files[0].getFile();
        const text = await file.text();
        hooks.onFileOpened?.(file.name, text);
      } catch (err) {
        log.warn('Failed to open launched file', err);
      }
    });
  }

  // Register Service Worker only on https or localhost (skip local file://)
  const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || isLocal)) {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        log.info('Service worker registered', { scope: reg.scope });
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              hooks.onUpdateReady?.(() => {
                worker.postMessage({ type: 'SKIP_WAITING' });
                location.reload();
              });
            }
          });
        });
      })
      .catch((err) => {
        log.debug('Service worker registration skipped/failed', err);
      });
  }
}
