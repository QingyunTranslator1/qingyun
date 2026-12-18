// Code included in Signal's preload, also for detached accounts.
{
  let previous: number | undefined;
  let identity = '';
  let picture = '';
  const report = (value: unknown): void => {
    void ipcRenderer.invoke('qy56:activity', value).catch(() => undefined);
  };
  window.addEventListener('qy56-signal-message', () => report({fresh:true}));
  function sampleQyAccount(): void {
    const state = window.reduxStore?.getState();
    if (!state?.app.hasInitialLoadCompleted) return;
    const count = qyUnreadStats(state).unreadCount;
    if (count !== previous) {
      report({unread:count});
      previous = count;
    }
    const me = qyOwnAccount(state);
    if (!me.isMe) return;
    const phoneNumber = me.e164 || me.phoneNumber;
    const displayName = me.profileName || phoneNumber;
    const stamp = JSON.stringify([me.id, displayName, phoneNumber]);
    if (identity !== stamp) {
      identity = stamp;
      picture = '';
      report({profile:{displayName,phoneNumber}});
    }
    const url = me.profileAvatarUrl || me.avatarUrl;
    if (!url || url === picture || !/^(attachment|blob|data):/i.test(url)) return;
    picture = url;
    const image = new Image();
    image.onload = () => {
      if (identity !== stamp || picture !== url) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 88;
        const context = canvas.getContext('2d');
        if (!context) return;
        context.drawImage(image,0,0,88,88);
        report({profile:{avatarDataUrl:canvas.toDataURL('image/jpeg',0.84)}});
      } catch { /* Keep the local placeholder. */ }
    };
    image.src = url;
  }
  window.setInterval(() => {
    try { sampleQyAccount(); } catch { /* Redux may be restarting. */ }
  }, 1100);
}
