'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const FILE = 'H2I52-workspace-groups.json';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
function check(valid) {
  if (!valid) throw Error('H2I52_INVALID_GROUP_FILE');
}

function readGroups(directory) {
  let raw;
  try {
    raw = fs.readFileSync(path.join(directory, FILE), 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
  const data = JSON.parse(raw);
  check(data?.version === 1);
  for (const platform of ['signal', 'whatsapp']) {
    const section = data[platform];
    check(Array.isArray(section?.groups) && Array.isArray(section?.members));
    const names = new Set(['默认分组']);
    const ids = new Set(['default']);
    const seen = new Set();
    for (const { id, name } of section.groups) {
      check(typeof id === 'string' && UUID.test(id) && !ids.has(id));
      check(typeof name === 'string' && name.length > 0 && name.length <= 48 &&
        name === name.trim() && !/[\x00-\x1f\x7f]/u.test(name) && !names.has(name.toLowerCase()));
      ids.add(id);
      names.add(name.toLowerCase());
    }
    for (const { id, groupId, label } of section.members) {
      check(typeof id === 'string' && UUID.test(id) && !seen.has(id) && ids.has(groupId));
      seen.add(id);
      if (platform === 'whatsapp') {
        check(typeof label === 'string' && label.trim() && label.length <= 80 &&
          !/[\x00-\x1f\x7f]/u.test(label));
      }
    }
  }
  return data;
}

// A same-directory rename keeps the last committed file intact on write errors.
function writeGroups(directory, data) {
  const target = path.join(directory, FILE);
  const temp = target + '.' + randomUUID() + '.tmp';
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  try {
    fs.writeFileSync(temp, JSON.stringify(data), {flag: 'wx', mode: 0o600, flush: true});
    fs.renameSync(temp, target);
  } finally {
    try { fs.unlinkSync(temp); } catch { /* renamed or never created */ }
  }
}
module.exports = { FILE, readGroups, writeGroups };
