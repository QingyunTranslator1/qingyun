'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createSignalWindowFacade } = require('./signal-window-facade.cjs');

function fixture() {
  const host = new EventEmitter();
  host.visible = false;
  host.show = function show() {
    assert.equal(this, host);
    this.visible = true;
  };
  host.getBounds = function getBounds() {
    assert.equal(this, host);
    return { x: 0, y: 0, width: 1500, height: 920 };
  };
  const childEvents = new EventEmitter();
  const childWebContents = {
    on: childEvents.on.bind(childEvents),
    emit: childEvents.emit.bind(childEvents),
    isDestroyed: () => false,
    id: 47
  };
  const childView = { webContents: childWebContents };
  return { host, childView, childWebContents, childEvents };
}

test('Signal renderer webContents routes to child while host remains the OS window', () => {
  const { host, childView, childWebContents } = fixture();
  const facade = createSignalWindowFacade(host, childView);
  assert.equal(facade.webContents, childWebContents);
  facade.show();
  assert.equal(host.visible, true);
  assert.deepEqual(facade.getBounds(), { x: 0, y: 0, width: 1500, height: 920 });
  assert.notEqual(facade, host); // Proxy preserves host behavior without claiming object identity.
});

test('Signal renderer event subscriptions attach to child WebContents', () => {
  const { host, childView, childEvents } = fixture();
  const facade = createSignalWindowFacade(host, childView);
  let received = 0;
  facade.webContents.on('signal-renderer-event', value => {
    received += value;
  });
  childEvents.emit('signal-renderer-event', 3);
  assert.equal(received, 3);
  assert.equal(host.listenerCount('signal-renderer-event'), 0);
});

test('host window lifecycle listeners remain on the single host window', () => {
  const { host, childView } = fixture();
  const facade = createSignalWindowFacade(host, childView);
  let closed = false;
  facade.on('closed', () => { closed = true; });
  host.emit('closed');
  assert.equal(closed, true);
});

test('invalid host and child view fail closed', () => {
  assert.throws(() => createSignalWindowFacade(null, {}), /H2I47_HOST_WINDOW_REQUIRED/);
  assert.throws(() => createSignalWindowFacade({}, {}), /H2I47_SIGNAL_CHILD_VIEW_REQUIRED/);
});

test('destroyed child WebContents cannot be used as Signal renderer target', () => {
  const { host, childView } = fixture();
  childView.webContents.isDestroyed = () => true;
  const facade = createSignalWindowFacade(host, childView);
  assert.throws(() => facade.webContents, /H2I47_SIGNAL_CHILD_WEB_CONTENTS_DESTROYED/);
});

test('the facade never permits replacing the Signal renderer target', () => {
  const { host, childView } = fixture();
  const facade = createSignalWindowFacade(host, childView);
  assert.throws(() => { facade.webContents = {}; }, /H2I47_SIGNAL_WEB_CONTENTS_IS_READ_ONLY/);
  assert.equal(facade.webContents, childView.webContents);
});
