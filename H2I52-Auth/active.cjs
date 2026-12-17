'use strict';
let active;
exports.install = session => {
  if (active) throw Error('重复初始化');
  active=session;
};
exports.current = () => {
  if (!active) throw Error('需要员工登录');
  return active;
};
