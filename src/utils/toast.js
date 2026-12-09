import { libraryConfig } from '@config/libraryConfig.js';

/**
 * Accessible Toast Notification Controller (XSS-safe textContent rendering).
 * @param {HTMLElement} regionEl
 * @param {{ durationMs?: number }} [options]
 */
export function createToastController(regionEl, options = {}) {
  const durationMs =
    typeof options.durationMs === 'number' && options.durationMs >= 1000
      ? options.durationMs
      : libraryConfig.toastMs;

  let activeTimer = null;

  function clearAll() {
    if (activeTimer !== null) {
      clearTimeout(activeTimer);
      activeTimer = null;
    }
    if (regionEl) {
      regionEl.replaceChildren();
    }
  }

  /**
   * Displays a toast message with an explicit semantic label and close button.
   * @param {{ message: string, variant?: 'info' | 'success' | 'error' }} input
   */
  function showToast({ message, variant = 'info' }) {
    if (!regionEl || typeof document === 'undefined') {
      return;
    }

    clearAll();

    const item = document.createElement('div');
    item.className = variant === 'error' ? 'toast-item is-error' : 'toast-item';
    item.setAttribute('role', variant === 'error' ? 'alert' : 'status');

    const body = document.createElement('div');
    body.className = 'toast-body';

    const label = document.createElement('span');
    label.className = 'toast-label';
    label.textContent =
      variant === 'error' ? 'Error' : variant === 'success' ? 'Completed' : 'Notice';

    const text = document.createElement('span');
    text.textContent = typeof message === 'string' ? message : String(message);

    body.append(label, text);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.setAttribute('data-touch-press', 'idle');
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', () => {
      clearAll();
    });

    item.append(body, closeBtn);
    regionEl.appendChild(item);

    activeTimer = setTimeout(() => {
      clearAll();
    }, durationMs);
  }

  return {
    showToast,
    clearAll,
  };
}
