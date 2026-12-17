'use strict';

const hiddenAuxiliaryWindows = new WeakSet();

function applyAuxiliaryWindowTaskbarPolicy(window, hostWindow) {
  if (!window || typeof window.setSkipTaskbar !== 'function') {
    throw new TypeError('QINGYUN_AUXILIARY_WINDOW_REQUIRED');
  }
  if (window === hostWindow) { return false; }
  if (typeof window.isDestroyed === 'function' && window.isDestroyed()) { return false; }

  window.setSkipTaskbar(true);
  hiddenAuxiliaryWindows.add(window);

  if (
    hostWindow &&
    hostWindow !== window &&
    !(typeof hostWindow.isDestroyed === 'function' && hostWindow.isDestroyed()) &&
    typeof window.getParentWindow === 'function' &&
    typeof window.setParentWindow === 'function' &&
    !window.getParentWindow()
  ) {
    window.setParentWindow(hostWindow);
  }
  return true;
}

function isAuxiliaryWindowTaskbarHidden(window) {
  return Boolean(window && hiddenAuxiliaryWindows.has(window));
}

// Future platform adapters should use this factory for native dialogs/popups.
function createQingyunAuxiliaryWindow(BrowserWindowConstructor, options = {}, hostWindow) {
  if (typeof BrowserWindowConstructor !== 'function') {
    throw new TypeError('QINGYUN_BROWSER_WINDOW_CONSTRUCTOR_REQUIRED');
  }
  const windowOptions = { ...options, skipTaskbar: true };
  if (
    !windowOptions.parent &&
    hostWindow &&
    !(typeof hostWindow.isDestroyed === 'function' && hostWindow.isDestroyed())
  ) {
    windowOptions.parent = hostWindow;
  }
  const window = new BrowserWindowConstructor(windowOptions);
  applyAuxiliaryWindowTaskbarPolicy(window, hostWindow);
  return window;
}

module.exports = {
  applyAuxiliaryWindowTaskbarPolicy,
  createQingyunAuxiliaryWindow,
  isAuxiliaryWindowTaskbarHidden,
};
