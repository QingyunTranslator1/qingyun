'use strict';

// H2I.47: compatibility seam for routing Signal renderer IPC/events into a
// child WebContentsView while retaining Qingyun's single top-level window.
// This module is an isolated, testable adapter; it does not launch Signal.
function createSignalWindowFacade(hostWindow, signalView) {
  if (!hostWindow || typeof hostWindow !== 'object') {
    throw new TypeError('H2I47_HOST_WINDOW_REQUIRED');
  }
  if (!signalView || typeof signalView !== 'object' ||
      !signalView.webContents || typeof signalView.webContents !== 'object') {
    throw new TypeError('H2I47_SIGNAL_CHILD_VIEW_REQUIRED');
  }

  const signalWebContents = signalView.webContents;

  return new Proxy(hostWindow, {
    get(target, property) {
      if (property === 'webContents') {
        if (signalWebContents.isDestroyed?.()) {
          throw new Error('H2I47_SIGNAL_CHILD_WEB_CONTENTS_DESTROYED');
        }
        return signalWebContents;
      }
      const value = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
    set(target, property, value) {
      if (property === 'webContents') {
        throw new TypeError('H2I47_SIGNAL_WEB_CONTENTS_IS_READ_ONLY');
      }
      return Reflect.set(target, property, value, target);
    },
    has(target, property) {
      return property === 'webContents' || Reflect.has(target, property);
    }
  });
}

module.exports = { createSignalWindowFacade };
