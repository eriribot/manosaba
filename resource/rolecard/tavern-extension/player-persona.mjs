// SillyTavern 1.19.1. A player is a native *user* Persona, never a second
// character. Keep the display suffix out of name1, {{user}} and dialogue.
const field = 'manosabaPlayer';
const sameRoom = (a,b) => !!a && !!b && a.avatar===b.avatar && a.chatId===b.chatId;
const sameProfile = (a,b) => sameRoom(a,b) && a.profileId===b.profileId;
const own = (object,key) => Object.prototype.hasOwnProperty.call(object,key);
const stale = () => new Error('聊天或人物档案已切换，请在原聊天中重试。');
const missing = () => new Error('本局的酒馆用户身份不可用，请检查原主角的身份绑定和头像。');

// The chat owns the save. Only a branch with an explicit owner and a pinned
// avatar may share its source Persona. Never find another owner by display name.
function matchesOwner(owner,record) {
  if (!own(record,'personaChatId')) return sameProfile(owner,record);
  return !!record.avatarId && typeof record.personaChatId==='string' &&
    !!record.personaChatId.trim() && sameProfile(owner,{...record,chatId:record.personaChatId});
}

export function playerPersonaTitle(name,chatId) {
  return name.trim()+'-百破魔裁-'+Array.from(chatId.trim()).slice(0,3).join('');
}

function description(profile) {
  const text = profile.description?.trim() || '';
  return [text,...[['外貌',profile.appearance],['性格',profile.personality]]
    .filter(([,value])=>value?.trim() && !text.includes(value.trim()))
    .map(([label,value])=>label+'：'+value.trim())].filter(Boolean).join('\n');
}

async function nativePersonaHost() {
  const [personas,script] = await Promise.all([import('/scripts/personas.js'),import('/script.js')]);
  return {personas,script};
}

async function uploadPortrait(profile,script,check,request) {
  // Only use the stage's local, re-encoded portrait or the bundled avatar.
  const image = profile.avatar || script.default_user_avatar;
  if (profile.avatar && !/^data:image\/(?:webp|jpeg|png);base64,[a-z0-9+/=]+$/i.test(image))
    throw new Error('请重新选择本地头像。');
  const source = await request(image,{redirect:'error'});
  if (!source.ok) throw new Error('未能读取主角头像。');
  const body = new FormData();
  body.append('avatar',await source.blob(),'avatar.png');
  // Random avatar filenames never contain a player name, chat id or a path.
  const avatarId = 'manosaba-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),
    n=>n.toString(16).padStart(2,'0')).join('')+'.png';
  const context = check();
  if (own(context.powerUserSettings.personas,avatarId)) throw missing();
  body.append('overwrite_name',avatarId);
  const response = await request('/api/avatars/upload',{method:'POST',body,
    headers:context.getRequestHeaders({omitContentType:true}),credentials:'same-origin',redirect:'error'});
  if (!response.ok || (await response.json()).path!==avatarId) throw new Error('酒馆未能保存主角头像。');
  return avatarId;
}

export function createPlayerPersona({getContext,currentRoom,loadHost=nativePersonaHost,request=fetch}) {
  let host, pending, previous;

  function binding(scope) {
    if (!sameRoom(scope,currentRoom())) return null;
    const value = getContext().chatMetadata?.[field];
    if (!sameRoom(scope,value) || !value.profileId || typeof value.profileId!=='string' ||
        !/^manosaba-[a-f0-9]{32}\.png$/.test(value.avatarId)) return null;
    return value;
  }
  function bound(scope) { return binding(scope)?.profileId || null; }
  function active(scope,profileId) {
    const record = binding(scope);
    if (!record || (profileId && profileId!==record.profileId)) return false;
    const context = getContext(), id = record.avatarId, settings = context.powerUserSettings;
    return host?.personas.user_avatar===id && context.chatMetadata.persona===id &&
      context.name1===record.name && settings.personas[id]===record.name &&
      matchesOwner(settings.persona_descriptions[id]?.[field],record);
  }

  // ST's updateChatMetadata(values, false) replaces the header even for an
  // unrelated field. A shallow merge keeps the binding and the live greeting.
  // Reopening the same chat file keeps its integrity ID but reloads the greeting.
  function sameSession(job,context) {
    const live=context.chatMetadata;
    if (!live || !sameRoom(job.record,currentRoom()) || live.integrity!==job.integrity ||
        live.persona!==job.persona || live[field]!==job.binding) return false;
    return live===job.metadata || (typeof job.integrity==='string' && !!job.integrity.trim() &&
      !!job.greeting && context.chat?.[0]===job.greeting);
  }

  async function activate(job,profile) {
    const {record}=job;
    function check() {
      const context = getContext();
      if (job!==pending || !sameSession(job,context)) throw stale();
      return context;
    }
    host ||= await loadHost();
    const {personas,script} = host;
    const settings = check().powerUserSettings;
    if (!settings?.personas || !settings.persona_descriptions || typeof personas.initPersona!=='function' ||
        typeof personas.setUserAvatar!=='function' || typeof personas.getUserAvatars!=='function' ||
        typeof check().saveMetadata!=='function' || typeof check().saveSettingsDebounced!=='function')
      throw new Error('当前酒馆缺少用户身份管理接口。');
    const {name,chatId} = record;
    const title = playerPersonaTitle(name,chatId);
    const descriptors = settings.persona_descriptions;
    // Re-entering an older save can select a different immutable profile
    // within the same chat. Never use a three-character prefix as the key.
    let avatarId = record.avatarId || Object.keys(descriptors).find(id=>
      /^manosaba-[a-f0-9]{32}\.png$/.test(id) && sameProfile(descriptors[id]?.[field],record));
    const creating=!avatarId;
    if (creating) {
      if (!profile) throw missing();
      avatarId = await uploadPortrait(profile,script,check,request);
      check();
      // The writer already gets the in-game profile once, via the extension.
      await personas.initPersona(avatarId,name,description(profile),title,
        {position:personas.persona_description_positions.NONE});
      check();
      if (!descriptors[avatarId] || settings.personas[avatarId]!==name) throw missing();
      descriptors[avatarId][field] = {avatar:record.avatar,chatId,profileId:record.profileId};
      check().saveSettingsDebounced();
    }
    if (!matchesOwner(descriptors[avatarId]?.[field],record) || settings.personas[avatarId]!==name) throw missing();
    const result = {avatarId,name,title};
    if (active(record,record.profileId)) return result;
    // setUserAvatar accepts even a nonexistent filename. Confirm the
    // account really owns that portrait before locking or changing name1.
    // Luker caches the avatar list, including requests already in flight. Our
    // direct upload bypasses its UI's invalidation. Refresh before verifying
    // both new and restored portraits. Standard ST fetches on every call.
    personas.invalidateUserAvatarsCache?.();
    const portraits=await personas.getUserAvatars(creating,avatarId);
    const {chatMetadata:metadata,chat}=check();
    if (!Array.isArray(portraits) || !portraits.includes(avatarId)) throw missing();

    const before = personas.user_avatar;
    const prior = {persona:metadata.persona,tainted:metadata.tainted,[field]:metadata[field]};
    const next = {...record,avatarId};
    // Without tainted, setUserAvatar would EDIT the shared character and
    // replace its greeting on a one-message chat. Registration starts play.
    if (chat?.length===1) metadata.tainted=true;
    metadata[field]=next;
    metadata.persona=avatarId;
    job.binding=next;
    job.persona=avatarId;
    try {
      await personas.setUserAvatar(avatarId,{toastPersonaNameChange:false});
      if (check().name1!==name && personas.user_avatar===avatarId && settings.personas[avatarId]===name)
        script.setUserName(name,{toastPersonaNameChange:false});
      if (!active(record,record.profileId)) throw missing();
      if (await check().saveMetadata()===false) throw new Error('酒馆未能保存本局身份绑定。');
      check();
      if (!active(record,record.profileId)) throw missing();
      if (before && !descriptors[before]?.[field]) previous=before;
      return result;
    } catch (err) {
      const context=getContext();
      if (job===pending && sameSession(job,context)) {
        for (const [k,v] of Object.entries(prior)) {
          if (v===undefined) delete context.chatMetadata[k]; else context.chatMetadata[k]=v;
        }
      }
      throw err;
    }
  }

  function start(scope,profile) {
    if (!sameRoom(scope,currentRoom())) return Promise.reject(stale());
    const context=getContext(), metadata=context.chatMetadata, saved=binding(scope);
    if (!metadata || !scope.avatar || !scope.chatId?.trim()) return Promise.reject(stale());
    // The stage also calls ensure when mounting a saved floor. It must not
    // convert a failed restore into an implicit registration of another avatar.
    const resume = saved && profile && saved.profileId===profile.id;
    if (resume && saved.name!==profile.name?.trim()) return Promise.reject(missing());
    const record = profile && !resume
      ? {avatar:scope.avatar,chatId:scope.chatId,profileId:profile.id,name:profile.name?.trim()} : saved;
    if (!record) return Promise.resolve(null);
    if (typeof record.profileId!=='string' || !record.profileId || typeof record.name!=='string' ||
        !record.name || record.name.length>80 || /[<>\r\n]/.test(record.name))
      return Promise.reject(new Error('请确认本局的主角姓名和档案。'));
    if (pending && sameSession(pending,context)) {
      if (sameProfile(pending.record,record)) return pending.promise;
      if (!profile) return Promise.reject(stale());
    }
    const job=pending={metadata,record,integrity:metadata.integrity,greeting:context.chat?.[0],
      persona:metadata.persona,binding:metadata[field]};
    job.promise=activate(job,profile).finally(()=>{ if (pending===job) pending=null; });
    return job.promise;
  }

  async function restore(scope) {
    if (scope) return start(scope);
    if (currentRoom()) return null;
    pending=null;
    // The host resolves its own chat/character/default locks first. Only
    // return to a previous Persona when ST would otherwise keep ours and
    // setUserAvatar can neither auto-lock nor edit the incoming chat.
    const context=getContext(), settings=context.powerUserSettings, personas=host?.personas;
    const old=previous;
    previous=null;
    if (old && settings?.personas?.[old] && settings.persona_descriptions[personas?.user_avatar]?.[field] &&
        context.chatMetadata && !context.chatMetadata.persona && !settings.persona_auto_lock &&
        !settings.default_persona && !context.groupId && (context.chatMetadata.tainted || context.chat?.length!==1))
      await personas.setUserAvatar(old,{toastPersonaNameChange:false});
    return null;
  }
  return {ensure:start,restore,bound,active};
}
