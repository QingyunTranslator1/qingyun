'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
function install(root) {
  assert(path.isAbsolute(root));
  function patch(file,changes) {
    const target=path.join(root,file);
    let source=fs.readFileSync(target,'utf8').replaceAll('\r\n','\n');
    for (const [before,after] of changes) {
      assert.equal(source.split(before).length,2,'H2I53 unexpected anchor '+file+' '+before);
      source=source.replace(before,()=>after);
    }
    fs.writeFileSync(target,source);
  }
  fs.cpSync(path.join(__dirname,'core'),path.join(root,'qingyun-shell','translate'),{recursive:true});
  fs.copyFileSync(path.join(__dirname,'ui','qy53.dom.tsx'),path.join(root,'ts','qy53.dom.tsx'));
  const voice=fs.readFileSync(path.join(__dirname,'ui','voice.ts'),'utf8');
  const component=fs.readFileSync(path.join(__dirname,'ui','voice-signal.tsx'),'utf8');
  fs.appendFileSync(path.join(root,'ts','qy53.dom.tsx'),'\n'+voice+'\n'+component);
  const waActivity=fs.readFileSync(path.join(__dirname,'ui','activity-web.js'),'utf8');
  const signalActivity=fs.readFileSync(path.join(__dirname,'ui','activity-signal.ts'),'utf8');
  const webVoice=fs.readFileSync(path.join(__dirname,'ui','voice-web.js'),'utf8');
  fs.appendFileSync(path.join(root,'qingyun-shell','translate','web-preload.cjs'),
    "\nif(process.isMainFrame && location.origin==='https://web.whatsapp.com'){\n"+
    require('node:module').stripTypeScriptTypes(voice)+'\n'+webVoice+'\n'+waActivity+'\n}\n');
  patch('app/startup_config.main.ts',[
    ["export const AUMID = 'com.qingyun.translator';","export const AUMID = 'com.qingyun.translator.desktop';"]
  ]);
  patch('app/main.main.ts',[
    ["if (!app.isDefaultProtocolClient('sgnl')) {\n  log.info('setting signal as the default app for the sgnl url scheme');\n  app.setAsDefaultProtocolClient('sgnl');\n} else {\n  log.info(\n    'signal is already registered as the default app for the sgnl url scheme.'\n  );\n}\n","// Leave the default Signal message-link handler with standalone Signal.\n"],
    ["appId: 'com.qingyun.translator',","appId: 'com.qingyun.translator.desktop',"],
    ['统一工作台 H2I.52 Fix01','统一工作台 H2I.53'],
    ['function qingyunTrustedShell(',`const qy53 = (require(join(rootDir, 'qingyun-shell','translate','main.cjs')) as {
  install: (env: unknown, locked: () => boolean,
    shell: (event: Electron.IpcMainInvokeEvent) => boolean,
    active: () => {id:string;view:WebContentsView}|undefined, accounts:()=>unknown
  ) => { watchSignal:(id:string,contents:Electron.WebContents,owns:(aci:unknown)=>boolean)=>void; notify: (contents:Electron.WebContents, off?:boolean) => void };
}).install({ipcMain:ipc,app,safeStorage},()=>qy52Session.locked(),qingyunTrustedShell,()=>{
  const id=qingyunSignalAccountId;
  const view=qingyunSignalView;
  if (!id || !view || !qingyunSignalAttached || qingyunRuntimeRegistry.getRuntime(id)?.view!==view) return undefined;
  return {id,view};
},()=>qingyunWorkspace.translationAccounts());
function qingyunTrustedShell(`],
    ['    try { hostWindow.contentView.removeChildView(view); } catch { /* host is closing */ }',
     '    qy53.notify(view.webContents,true);\n    try { hostWindow.contentView.removeChildView(view); } catch { /* host is closing */ }'],
    ['    try { hostWindow.contentView.removeChildView(qingyunSignalView); }',
     '    qy53.notify(qingyunSignalView.webContents,true);\n    try { hostWindow.contentView.removeChildView(qingyunSignalView); }'],
    ['  qingyunSignalAttached = true;', '  qingyunSignalAttached = true;\n  if (!alreadyAttached) { qy53.notify(view.webContents); }'],
  ]);
  patch('ts/background.preload.ts',[
    ["import { ipcRenderer } from 'electron';",`import { ipcRenderer } from 'electron';
import { getMessageById as qyMessageById } from './messages/getMessageById.dom.ts';
import { getMe as qyOwnAccount, getAllConversationsUnreadStats as qyUnreadStats } from './state/selectors/conversations.dom.ts';
import { qy53Connect, qy53State } from './qy53.dom.tsx';`],
    ['window.startApp = startApp;',`qy53Connect(req=>ipcRenderer.invoke('qy53:signal',req));
ipcRenderer.on('qy53:state',(_event,s)=>qy53State(s));
void ipcRenderer.invoke('qy53:signal',{action:'state'}).then(qy53State).catch(()=>undefined);
${signalActivity}
window.startApp = startApp;`]
  ]);
  // Forward the native message signal without the notification payload.
  patch('ts/services/notifications.dom.ts',[
    ['    this.#queuedNotification = notificationData;',`    if (OS.isWindows() && notificationData.type === NotificationType.Message &&
        this.isEnabled && this.getNotificationSetting() !== NotificationSetting.Off) {
      const {messageId,conversationId} = notificationData;
      window.dispatchEvent(new CustomEvent('qy56-signal-message', {detail:{messageId,conversationId}}));
    }
    this.#queuedNotification = notificationData;`],
    ['      const token = this._createToken({',`      if (type === NotificationType.Message) {
        // Only verified local incoming messages can produce a Qingyun toast.
        return;
      }
      const token = this._createToken({`]
  ]);
  patch('ts/components/conversation/Message.dom.tsx',[
    ['      return renderAudioAttachment({','      const qyPlayer=renderAudioAttachment({'],
    [`    }
    const { fileName, size, contentType } = firstAttachment;`,`      if(renderingContext!=='conversation/TimelineItem'||!this.props.isMessageRequestAccepted||
          this.props.isBlocked||this.props.isTapToView||expirationLength||expirationTimestamp||
          this.props.isSignalConversation||this.props.deletedForEveryone)return qyPlayer;
      return <>{qyPlayer}<QyVoice key={id} id={id} src={firstAttachment.url}
        prepare={()=>kickOffAttachmentDownload({messageId:id})}/></>;
    }
    const { fileName, size, contentType } = firstAttachment;`],
    ["import { MessageBodyReadMore }", "import { Qy53Bubble, QyVoice } from '../../qy53.dom.tsx';\nimport { MessageBodyReadMore }"],
    ['        {this.#getMetadataPlacement() === MetadataPlacement.InlineWithText && (',`        {messageStatusContents == null && text && text.length<=4000 && /[a-z]/i.test(text) &&
          this.props.renderingContext==='conversation/TimelineItem' &&
          this.props.isMessageRequestAccepted && !this.props.isBlocked && !this.props.isSignalConversation &&
          !this.props.expirationLength && !this.props.expirationTimestamp && !this.props.isTapToView &&
          !this.props.attachments?.length && !this.props.isSticker && !this.props.poll &&
          !bodyRanges?.length && !textAttachment && !deletedForEveryone && !payment && status!=='error' &&
          <Qy53Bubble key={JSON.stringify([this.props.conversationId,id,direction,text])}
            id={id} text={text} direction={direction} chat={this.props.conversationId} />}
        {this.#getMetadataPlacement() === MetadataPlacement.InlineWithText && (`]
  ]);
  patch('ts/state/smart/CompositionArea.preload.tsx',[
    ['    <CompositionArea\n','    <CompositionArea\n      qyTimed={Boolean(conversation.expireTimer)}\n']
  ]);
  patch('ts/components/CompositionArea.dom.tsx',[
    ['export type OwnProps = Readonly<{', "import { useQy53Send } from '../qy53.dom.tsx';\nexport type OwnProps = Readonly<{\n  qyTimed?: boolean;"],
    ['  // Base props\n  addAttachment,','  // Base props\n  qyTimed,\n  addAttachment,'],
    ['  const handleSubmit = useCallback(',`  const qySend=useQy53Send(conversationId,JSON.stringify([quotedMessageId,editedMessageId,
    draftAttachments.length,isViewOnce,qyTimed,sendCounter,isDisabled,Boolean(linkPreviewResult)]),inputApiRef);
  const handleSubmit = useCallback(`],
    ['      if (editedMessageId) {\n        sendEditedMessage',`      const selected=qySend.guard(message,Boolean(qyTimed || editedMessageId || isViewOnce ||
        draftAttachments.length || bodyRanges.length || isDisabled || textIncludesRecoveryKey(message)));
      if (selected===null) return false;
      message=selected;
      if (editedMessageId) {
        sendEditedMessage`],
    ['      conversationId,\n      canSend,','      qySend, qyTimed, isDisabled, textIncludesRecoveryKey,\n      conversationId,\n      canSend,'],
    ['      <div\n        className={classNames(\'CompositionArea__row\', {', '      {qySend.status}\n      <div\n        className={classNames(\'CompositionArea__row\', {'],
    ['        <div className="CompositionArea__input">',`        <div className="CompositionArea__input"
          onCompositionStartCapture={qySend.interrupt}
          onKeyDownCapture={event=>{
            if (!qySend.active) return;
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode===229) {
              if (event.key==='Enter' || event.key==='Escape') event.stopPropagation();
              return;
            }
            if ((event.key==='Escape' && qySend.restore()) ||
                (event.key==='Enter' && event.repeat && !event.shiftKey)) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}>`],
    ['            onEditorStateChange={onEditorStateChange}', `            qyChanged={qySend.changed}
            onEditorStateChange={onEditorStateChange}`]
  ]);
  patch('ts/components/CompositionInput.dom.tsx',[
    ['  onEditorStateChange: (options: {',`  qyChanged?: (text:string)=>void;
  onEditorStateChange: (options: {`],
    ['      const { onEditorStateChange } = propsRef.current;',`      propsRef.current.qyChanged?.(text);
      const { onEditorStateChange } = propsRef.current;`],
    ['export type InputApi = {',`export type InputApi = {
  qyDraft?:()=>{text:string;version:number;plain:boolean};`],
    ['  const canSendRef = useRef<boolean>(false);',`  const draftVersion=useRef(0);
  const canSendRef = useRef<boolean>(false);`],
    ['      insertEmoji,\n      setContents,',`      insertEmoji,
      qyDraft:()=>{
        const {text,bodyRanges}=getTextAndRanges();
        return {text,version:draftVersion.current,plain:bodyRanges.length===0};
      },
      setContents,`],
    ['  const onChange = (): void => {',`  const onChange = (): void => {
    draftVersion.current++;`]
  ]);
  require('./fix01.cjs').fix01(root,patch);
  patch('app/main.main.ts',[
    ['统一工作台 H2I.53 Fix01','统一工作台 H2I.53 Fix02'],
    ['type QingyunWorkspaceRuntime = {',`type QingyunWorkspaceRuntime = {
  manage: (registry:unknown, guard:unknown, request:unknown)=>unknown;
  profileHistory: ()=>unknown;`],
    ['    getSqlKey: (id: string) => string;',`    history: ()=>unknown;
    getSqlKey: (id: string) => string;`],
    ['const qingyunSignalProfiles = qingyunProfileRegistry.list();',`qingyunWorkspace.profileHistory=qingyunProfileRegistry.history;
const qingyunSignalProfiles = qingyunProfileRegistry.list();`],
    ['    await qyGuard.inspect(profile.id,activeSql);',`    await qyGuard.inspect(profile.id,activeSql);
    if (profile.kind==='isolated' && fsExtra.existsSync(join(profile.profilePath,'qy-new'))) fsExtra.unlinkSync(join(profile.profilePath,'qy-new'));`],
    ["    'check-associations': async () => {",`    'manage-account': async request => {
      if (qingyunRuntimeRegistry.snapshot().accounts.some(a=>a.state!=='stopped')) throw Error('QY53_BUSY');
      try { return qingyunWorkspace.manage(qingyunProfileRegistry,qyGuard,request); }
      catch (error) {
        if (error instanceof Error && /^(QY53|H2I[0-9]+)_[A-Z_]+$/.test(error.message)) throw error;
        throw Error('QY53_MANAGE_FAILED');
      }
    },
    'check-associations': async () => {`],
  ]);
  require('./fix03.cjs').apply(patch);
  require('./fix56.cjs').apply(patch);
  console.info('H2I53_SIGNAL_TEXT_TRANSLATION_PATCHED');
}
if (require.main===module) install(process.argv[2]);
module.exports={install};
