'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname,'..');
const files = fs.readdirSync(root)
  .filter(folder => /^H2I52-(Base[0-9]+|Tests)$/.test(folder))
  .flatMap(folder => fs.readdirSync(path.join(root,folder))
    .filter(name => name.endsWith('.test.cjs')).map(name => path.join(folder,name)));
if (!files.includes(path.join('H2I52-Tests','patch-chain.test.cjs'))) throw Error('Missing offline tests');
const result=spawnSync(process.execPath,['--test',...files],{cwd:root,stdio:'inherit'});
if (result.error) throw result.error;
process.exitCode=result.status ?? 1;
