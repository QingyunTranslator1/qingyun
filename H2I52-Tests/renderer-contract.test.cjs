'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', 'H2I52-Workspace');
const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
const style = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const preload = fs.readFileSync(path.join(root, 'preload.cjs'), 'utf8');

test('shared shell distinguishes WhatsApp conversations from Signal accounts', () => {
  assert.match(renderer, /platform\.itemTypeLabel/);
  assert.match(renderer, /platform\.itemTypePluralLabel/);
  assert.match(renderer, /platform\.addItemLabel/);
  assert.match(html, /global-quota-toolbar/);
  assert.doesNotMatch(html, /共享字幕池|shared glossary/i);
  assert.doesNotMatch(html, /whatsapp-service-strip/);
  assert.match(renderer, /platform\.id === 'whatsapp'/);
});

test('every group has its own add-session or add-account action', () => {
  assert.match(renderer, /const addToGroup = node\('button'/);
  assert.match(renderer, /platform\.id === 'whatsapp' \? '添加会话' : '添加账号'/);
  assert.match(renderer, /openEditor\('account', group\.id\)/);
  assert.match(renderer, /editorGroupId/);
  assert.match(renderer, /editorGroupSelect\.replaceChildren\(\)/);
  assert.match(renderer, /editorGroupSelect\.value = targetGroup/);
  assert.match(renderer, /editorGroupSelect\.addEventListener\('change'/);
  assert.match(renderer, /perform\('createAccount', value, editorGroupId\)/);
  assert.match(renderer, /expandedGroups\.set\(editorGroupId, true\)/);
  assert.match(preload, /createAccount: \(name, groupId\) => invoke\('create-account', name, groupId\)/);
});

test('groups are accessible, collapsible, and default expanded', () => {
  assert.match(renderer, /expandedGroups/);
  assert.match(renderer, /aria-expanded/);
  assert.match(renderer, /expandedGroups\.set\(group\.id/);
});

test('account card has avatar, name, phone, status, and one action control', () => {
  assert.match(renderer, /account\.avatarDataUrl/);
  assert.match(renderer, /account\.displayName/);
  assert.match(renderer, /account\.phoneNumber/);
  assert.match(renderer, /account\.running \? '■ 关闭' : '▶ 启动'/);
  assert.doesNotMatch(renderer, /start-button|stop-button/);
});

test('card click selects only; action button stops propagation and toggles state', () => {
  assert.match(renderer, /const select = async \(\) =>/);
  assert.match(renderer, /event\.stopPropagation\(\)/);
  assert.match(renderer, /account\.running \? 'stopAccount' : 'startAccount'/);
});

test('Escape returns silently and no visible Esc hint is rendered', () => {
  assert.match(renderer, /event\.key !== 'Escape'/);
  assert.match(renderer, /api\.backToWorkspace/);
  assert.match(preload, /backToWorkspace: \(\) => invoke\('back-to-workspace'\)/);
  assert.doesNotMatch(html, /Esc 返回上一|Esc 返回上一级/);
});

test('compact layout targets 48px brand, 42px quota bar, 76px nav, 340px panel, and 82px cards', () => {
  assert.match(style, /height: 48px; flex: 0 0 48px;/);
  assert.match(style, /height: 42px; flex: 0 0 42px;/);
  assert.match(style, /width: 76px; flex: 0 0 76px;/);
  assert.match(style, /width: 340px; flex: 0 0 340px;/);
  assert.match(style, /min-height: 82px;/);
  assert.match(style, /grid-template-columns: 42px minmax\(0, 1fr\) 64px;/);
});
