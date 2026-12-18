// Included in Signal's own preload. No notification text or chat IDs leave it.
{
  let previous: number | undefined;
  let identity = '';
  let picture = '';
  let retryAfter = 0;
  const recent = new Set<string>();
  function currentSelf() {
    const state = window.reduxStore?.getState();
    if (!state?.app.hasInitialLoadCompleted || !Registration.isDone()) return undefined;
    const me = qyOwnAccount(state);
    const aci = itemStorage.user.getAci();
    if (!aci || !me.isMe || me.serviceId !== aci) return undefined;
    return {me,aci,state};
  }
  const report = (accountAci: string, value: Record<string, unknown>): void => {
    void ipcRenderer.invoke('qy56:activity', {accountAci,...value}).then(ok=>{
      if (ok === false) { previous=undefined; identity=''; picture=''; }
    }).catch(() => undefined);
  };
  async function confirmIncoming(messageId: string, conversationId: string): Promise<void> {
    const self = currentSelf();
    if (!self || !messageId || !conversationId || recent.has(messageId)) return;
    const msg = (await qyMessageById(messageId))?.attributes;
    if (!msg || msg.id !== messageId || msg.type !== 'incoming' ||
        msg.conversationId !== conversationId || msg.readStatus !== ReadStatus.Unread ||
        msg.sourceServiceId === self.aci || currentSelf()?.aci !== self.aci || recent.has(messageId)) return;
    recent.add(messageId);
    if (recent.size > 256) recent.delete(recent.values().next().value ?? '');
    report(self.aci,{incoming:true});
  }
  window.addEventListener('qy56-signal-message', event=>{
    if (!(event instanceof CustomEvent)) return;
    const detail = event.detail as {messageId?:unknown;conversationId?:unknown} | undefined;
    if (typeof detail?.messageId === 'string' && typeof detail.conversationId === 'string') {
      void confirmIncoming(detail.messageId,detail.conversationId).catch(()=>undefined);
    }
  });
  async function renderPhoto(url: string, stamp: string, aci: string): Promise<void> {
    // Read only the local attachment in this account's protocol session.
    // Decode the blob first so the resized canvas can be exported.
    const response = await fetch(url);
    if (!response.ok) throw Error('avatar unavailable');
    const blob = await response.blob();
    if (!blob.size || blob.size > 8388608) throw Error('invalid avatar size');
    const image = await createImageBitmap(blob);
    try {
      if (stamp !== identity || picture !== url || currentSelf()?.aci !== aci) return;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 88;
      const context = canvas.getContext('2d');
      if (!context) return;
      const size = Math.min(image.width,image.height);
      context.drawImage(image,(image.width-size)/2,(image.height-size)/2,size,size,0,0,88,88);
      report(aci,{profile:{avatarDataUrl:canvas.toDataURL('image/jpeg',0.84)}});
    } finally { image.close(); }
  }
  function sampleQyAccount(): void {
    const self = currentSelf();
    if (!self) return;
    const {me,aci,state} = self;
    const count = qyUnreadStats(state).unreadCount;
    if (count !== previous) {
      report(aci,{unread:count});
      previous = count;
    }
    const phoneNumber = me.e164 || me.phoneNumber;
    const displayName = me.profileName || me.firstName || me.name;
    const stamp = JSON.stringify([me.id, displayName, phoneNumber]);
    if (identity !== stamp) {
      identity = stamp;
      picture = '';
      retryAfter = 0;
      report(aci,{profile:{displayName,phoneNumber}});
    }
    const url = me.profileAvatarUrl || me.avatarUrl;
    if (!url || url === picture || Date.now()<retryAfter || !/^(attachment|blob|data):/i.test(url)) return;
    picture = url;
    void renderPhoto(url,stamp,aci).catch(()=>{
      if (picture === url) { picture=''; retryAfter=Date.now()+15000; }
    });
  }
  window.setInterval(() => {
    try { sampleQyAccount(); } catch { /* Redux may be restarting. */ }
  }, 1100);
}
