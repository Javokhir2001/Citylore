// Keep creation and canonical navigation together so callers cannot enable a
// composer while the server still identifies the session by its original POI.
export async function initializeChatSession<T>(
  initialConversation:string|undefined,
  create:()=>Promise<string>,
  navigate:(url:string)=>void,
  load:(id:string)=>Promise<T>,
):Promise<T|null>{
  let id=initialConversation;
  if(!id){
    id=await create();
    if(!id)throw Error('BACKEND_UNAVAILABLE');
    navigate('/chat?conversation='+encodeURIComponent(id));
    return null;
  }
  return load(id);
}

// A rejected local key does not identify the operation admitted by another tab.
// Discover it from owned history, remember it before polling, and never resend.
export async function recoverPendingChatTurn(
  id:string,
  load:(id:string)=>Promise<{conversation:{id:string};pending_key?:string|null}>,
  remember:(key:string)=>void,
  recover:(id:string,key:string)=>Promise<unknown>,
):Promise<boolean>{
  const history=await load(id);
  if(history.conversation.id!==id)throw Error('RECOVERY_REQUIRED');
  const key=history.pending_key;
  if(!key)return false; // The other tab may have finished before history loaded.
  if(!/^[A-Za-z0-9_-]{16,100}$/.test(key))throw Error('RECOVERY_REQUIRED');
  remember(key);
  await recover(id,key);
  return true;
}
