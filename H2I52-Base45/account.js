'use strict';
(function () {
  const params = new URLSearchParams(window.location.search);
  const names = {
    whatsapp: 'WhatsApp',
    signal: 'Signal',
    telegram: 'Telegram'
  };
  const platformId = params.get('platform') || 'unknown';
  const accountName = params.get('account') || '账号';
  document.getElementById('account-title').textContent =
    (names[platformId] || '平台') + ' · ' + accountName;
})();
