'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
test('UI preview keeps live translation controls inside system settings only',()=>{
  const html=fs.readFileSync(path.join(root,'H2I52-Workspace/index.html'),'utf8');
  const start=html.indexOf('<dialog id="qy-dialog"');
  const end=html.indexOf('</dialog>',start);
  assert.ok(start>0&&end>start);
  const settings=html.slice(start,end);
  assert.match(settings,/id="incoming"/);
  assert.match(settings,/id="draft"/);
  assert.match(settings,/id="outgoing"/);
  assert.doesNotMatch(html.slice(0,start),/实时翻译已开启|实时翻译开关/);
  assert.match(settings,/id="theme-light"/);
  assert.match(settings,/id="theme-dark"/);
  assert.match(settings,/id="theme-system"/);
  assert.match(html,/class="panel-footer"/);
});
test('UI preview removes duplicate footer and rail settings while retaining top settings action',()=>{
  const html=fs.readFileSync(path.join(root,'H2I52-Workspace/index.html'),'utf8');
  const css=fs.readFileSync(path.join(root,'H2I52-Workspace/style.css'),'utf8');
  assert.match(html,/id="qy-settings"/);
  assert.match(css,/\.app-rail \[data-settings\], \.panel-footer \{ display:none !important; \}/);
});
test('display preferences persist one of light dark or system without changing platform bubble fields',()=>{
  const source=fs.readFileSync(path.join(root,'H2I53/core/display.cjs'),'utf8');
  assert.match(source,/themeMode:'system'/);
  assert.match(source,/\['light','dark','system'\]\.includes\(data\.themeMode\)/);
  assert.match(source,/whatsapp:platform\(data\.whatsapp\),signal:platform\(data\.signal\)/);
  const ui=fs.readFileSync(path.join(root,'H2I52-Workspace/display.js'),'utf8');
  assert.match(ui,/applyAppearance\(current\.themeMode\)/);
  assert.match(ui,/data-theme-mode/);
});
test('dark and system appearance have separate dark palette rules',()=>{
  const css=fs.readFileSync(path.join(root,'H2I52-Workspace/style.css'),'utf8');
  assert.match(css,/:root\[data-theme="dark"\]/);
  assert.match(css,/@media \(prefers-color-scheme:dark\)/);
  assert.match(css,/:root\[data-theme="system"\]/);
});
