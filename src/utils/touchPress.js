/**
 * Touch & Pointer Press State Controller + Config-Driven Viewport Tier Sync
 */

/**
 * Computes viewport tier name from width and externalized breakpoints.
 * @param {number} widthPx
 * @param {{ mobileBreakpointPx: number, tabletBreakpointPx: number }} config
 * @returns {'mobile' | 'tablet' | 'desktop'}
 */
export function getViewportTier(widthPx, config) {
  if (widthPx < config.mobileBreakpointPx) {
    return 'mobile';
  }
  if (widthPx < config.tabletBreakpointPx) {
    return 'tablet';
  }
  return 'desktop';
}

/**
 * Binds pointer delegation for [data-touch-press] interactive elements.
 * Ensures touch devices get crisp press states even without hover capability.
 * @param {HTMLElement | Document} root
 * @returns {() => void}
 */
export function bindTouchPressFeedback(root) {
  if (!root || typeof root.addEventListener !== 'function') {
    return () => {};
  }

  let activeTarget = null;

  function findPressTarget(eventTarget) {
    if (!eventTarget || typeof eventTarget.closest !== 'function') {
      return null;
    }
    return eventTarget.closest('[data-touch-press]');
  }

  function releaseActive() {
    if (activeTarget) {
      activeTarget.setAttribute('data-touch-press', 'idle');
      activeTarget = null;
    }
  }

  function handlePointerDown(event) {
    const target = findPressTarget(event.target);
    if (!target || target.hasAttribute('disabled')) {
      return;
    }
    releaseActive();
    activeTarget = target;
    target.setAttribute('data-touch-press', 'active');
  }

  function handlePointerEnd() {
    releaseActive();
  }

  root.addEventListener('pointerdown', handlePointerDown);
  root.addEventListener('pointerup', handlePointerEnd);
  root.addEventListener('pointercancel', handlePointerEnd);
  root.addEventListener('pointerleave', handlePointerEnd);

  return () => {
    releaseActive();
    root.removeEventListener('pointerdown', handlePointerDown);
    root.removeEventListener('pointerup', handlePointerEnd);
    root.removeEventListener('pointercancel', handlePointerEnd);
    root.removeEventListener('pointerleave', handlePointerEnd);
  };
}

/**
 * Syncs configured breakpoints onto document root for diagnostics and adaptive styles.
 * @param {{ mobileBreakpointPx: number, tabletBreakpointPx: number }} config
 * @returns {() => void}
 */
export function syncViewportBreakpoints(config) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--bp-mobile', `${config.mobileBreakpointPx}px`);
  rootStyle.setProperty('--bp-tablet', `${config.tabletBreakpointPx}px`);

  function updateTier() {
    const tier = getViewportTier(window.innerWidth, config);
    document.documentElement.setAttribute('data-viewport-tier', tier);
  }

  updateTier();
  window.addEventListener('resize', updateTier, { passive: true });
  return () => {
    window.removeEventListener('resize', updateTier);
  };
}
