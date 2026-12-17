'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  applyAuxiliaryWindowTaskbarPolicy,
  createQingyunAuxiliaryWindow,
  isAuxiliaryWindowTaskbarHidden,
} = require('./window-taskbar-policy.cjs');

function makeWindow({ parent = null, destroyed = false } = {}) {
  return {
    skipTaskbar: false, parent, destroyed,
    setSkipTaskbar(value) { this.skipTaskbar = value; },
    isDestroyed() { return this.destroyed; },
    getParentWindow() { return this.parent; },
    setParentWindow(value) { this.parent = value; },
  };
}

test('the Qingyun host remains the only window with a taskbar entry', () => {
  const host = makeWindow();
  assert.equal(applyAuxiliaryWindowTaskbarPolicy(host, host), false);
  assert.equal(host.skipTaskbar, false);
  assert.equal(host.parent, null);
  assert.equal(isAuxiliaryWindowTaskbarHidden(host), false);
});

test('an auxiliary window is hidden from the taskbar and owned by the host', () => {
  const host = makeWindow();
  const child = makeWindow();
  assert.equal(applyAuxiliaryWindowTaskbarPolicy(child, host), true);
  assert.equal(child.skipTaskbar, true);
  assert.equal(child.parent, host);
  assert.equal(isAuxiliaryWindowTaskbarHidden(child), true);
});

test('an existing parent relationship is preserved', () => {
  const host = makeWindow();
  const existingParent = makeWindow();
  const child = makeWindow({ parent: existingParent });
  applyAuxiliaryWindowTaskbarPolicy(child, host);
  assert.equal(child.skipTaskbar, true);
  assert.equal(child.parent, existingParent);
});

test('an auxiliary window is hidden even if the host is not available yet', () => {
  const child = makeWindow();
  assert.equal(applyAuxiliaryWindowTaskbarPolicy(child, undefined), true);
  assert.equal(child.skipTaskbar, true);
  assert.equal(child.parent, null);
});

test('destroyed windows are ignored safely', () => {
  const host = makeWindow();
  const child = makeWindow({ destroyed: true });
  assert.equal(applyAuxiliaryWindowTaskbarPolicy(child, host), false);
  assert.equal(child.skipTaskbar, false);
  assert.equal(child.parent, null);
});

test('a destroyed host is never assigned as a parent', () => {
  const host = makeWindow({ destroyed: true });
  const child = makeWindow();
  applyAuxiliaryWindowTaskbarPolicy(child, host);
  assert.equal(child.skipTaskbar, true);
  assert.equal(child.parent, null);
});

test('future platform windows can be created through the shared factory', () => {
  const host = makeWindow();
  class FakeBrowserWindow {
    constructor(options) {
      this.options = options; this.parent = options.parent || null;
      this.skipTaskbar = Boolean(options.skipTaskbar); this.destroyed = false;
    }
    setSkipTaskbar(value) { this.skipTaskbar = value; }
    isDestroyed() { return this.destroyed; }
    getParentWindow() { return this.parent; }
    setParentWindow(value) { this.parent = value; }
  }
  const child = createQingyunAuxiliaryWindow(FakeBrowserWindow, { width: 400 }, host);
  assert.equal(child.options.skipTaskbar, true);
  assert.equal(child.skipTaskbar, true);
  assert.equal(child.parent, host);
  assert.equal(isAuxiliaryWindowTaskbarHidden(child), true);
});

test('the shared factory rejects an invalid BrowserWindow constructor', () => {
  assert.throws(() => createQingyunAuxiliaryWindow(null, {}, undefined),
    /QINGYUN_BROWSER_WINDOW_CONSTRUCTOR_REQUIRED/);
});
