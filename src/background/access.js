// All writes to store membership and optional switches are serialized here.
// The panel can disappear as soon as the browser displays its permission UI.
let accessQueue=Promise.resolve();
function queueAccess(task){
 const job=accessQueue.then(()=>resetting?false:task());
 accessQueue=job.catch(()=>{});
 return track(job);
}
const controls=[...stores,...Object.keys(flagStore),...primeOptions.map(k=>'prime-'+k),'loot','radar','aksSpin','notify'];
const accessPrefs=()=>local.get({...defaults,loot:false,extraFeeds:true});
function switchedOn(key,prefs){
 if(stores.includes(key))return prefs.enabled.includes(key);
 if(key.startsWith('prime-'))return selectedTargets(prefs).includes(key.slice(6));
 return key==='radar'||prefs[key]===true;
}
async function saveSwitch(key,on,prefs){
 if(on&&!canUseOption(key,prefs))return false;
 if(key==='radar')return on;
 let values;
 if(stores.includes(key)){
  values={enabled:stores.filter(shop=>shop===key?on:prefs.enabled.includes(shop))};
  if(!on&&(key==='Steam'||key==='IndieGala'))values.indieAuto=false;
  if(!on&&key==='IndieGala')values.indieLibrary=null;
  // Freeze legacy defaults before changing the stores used to derive them.
  if(key==='Prime Gaming'||key==='Microsoft'||prefs.enabled.includes('Prime Gaming')&&!prefs.primeTargets){
   const chosen=selectedTargets(prefs);
   values.primeTargets=targets.filter(k=>k==='Windows'?values.enabled.includes('Microsoft'):chosen.includes(k));
  }
 }else if(key.startsWith('prime-')){
  const chosen=selectedTargets(prefs);
  values={primeTargets:targets.filter(k=>k===key.slice(6)?on:chosen.includes(k))};
 }else if(key==='loot')values={loot:on,discovery:null};
 else if(key==='aksSpin'&&!on)values={aksSpin:false,aksCheck:null};
 else if(key==='wheel'&&!on)values={wheel:false,steamKeys:false,wheelIssue:false};
 else if(key==='indieKeys'&&!on)values={indieKeys:false,indieAuto:false,indieLibrary:null};
 else values={[key]:on};
 await local.set(values);
 if(!on&&stores.includes(key))await local.remove(sessionKey(key));
 if(on&&optional[key]&&stores.includes(key)&&(await local.get(key))[key]?.text==='Autorisation requise')await local.remove(key);
 if(key==='loot'&&prefs.extraFeeds)void track(sources(prefs.enabled,true)).catch(()=>{});
 return true;
}

async function restorePanel(request){
 if(!request.popup)return;
 // Let the native prompt finish closing before trying to reopen its popup.
 await new Promise(resolve=>setTimeout(resolve,180));
 if(resetting)return;
 const popups=chrome.runtime.getContexts?
  await chrome.runtime.getContexts({contextTypes:['POPUP']}):chrome.extension?.getViews?.({type:'popup'});
 if(popups?.length)return;
 const {key,scroll}=request;
 await chrome.storage.session.set({resumePanel:{key,scroll,time:Date.now()}});
 // On browsers that require a gesture the next manual open consumes the view.
 try{await chrome.action.openPopup?.()}catch{}
}

async function completeAccess(group,id){
 const name='access:'+group;
 const request=(await chrome.storage.session.get(name))[name];
 if(!request||id&&request.id!==id)return false;
 const age=Date.now()-request.time;
 const {key}=request;
 if(!controls.includes(key)||accessGroup[key]!==group||!Number.isFinite(age)||age<0||age>300000){
  await chrome.storage.session.remove(name);
  return false;
 }
 if(!await chrome.permissions.contains(accessFor(group)))return false;
 const saved=await saveSwitch(key,true,await accessPrefs());
 await chrome.storage.session.remove(name);
 if(saved&&request.popup)void track(restorePanel(request)).catch(()=>{});
 return saved;
}

async function changeSwitch({toggle:key,on,id}){
 if(!controls.includes(key)||typeof on!=='boolean')return false;
 const group=accessGroup[key];
 const prefs=await accessPrefs();
 if(!group)return saveSwitch(key,on,prefs);
 const name='access:'+group;
 const request=(await chrome.storage.session.get(name))[name];
 if(id){
  // If the event already committed this request, acknowledge it without
  // replaying the write or undoing any more recent choice.
  if(!request||request.id!==id||request.key!==key)
   return on&&switchedOn(key,prefs)&&chrome.permissions.contains(accessFor(group));
  if(on)return completeAccess(group,id);
  await chrome.storage.session.remove(name);
  return false;
 }
 if(on)return false;
 if(request?.key===key)await chrome.storage.session.remove(name);
 await saveSwitch(key,false,prefs);
 // Shared origins (mobile offers, IndieGala) stay granted until the last opt-out.
 const inUse=Object.keys(accessGroup).some(k=>k!==key&&accessGroup[k]===group&&switchedOn(k,prefs));
 if(!inUse&&key!=='radar')await chrome.permissions.remove(accessFor(group)).catch(()=>{});
 return true;
}

function changedGroups(event){
 return permissionGroups.filter(group=>Object.entries(accessFor(group)).some(([kind,items])=>items.some(item=>event[kind]?.includes(item))));
}
chrome.permissions.onAdded.addListener(grant=>{
 for(const group of changedGroups(grant))void queueAccess(()=>completeAccess(group));
});
// Covers an existing grant or a grant delivered before the session write.
chrome.storage.session.onChanged.addListener(changes=>{
 for(const group of permissionGroups){
  if(changes['access:'+group]?.newValue)void queueAccess(()=>completeAccess(group));
 }
});
chrome.permissions.onRemoved.addListener(revoked=>{
 for(const group of changedGroups(revoked))void queueAccess(async()=>{
  if(await chrome.permissions.contains(accessFor(group)))return;
  await chrome.storage.session.remove('access:'+group);
  for(const key of Object.keys(accessGroup)){
   if(accessGroup[key]!==group||key==='radar')continue;
   const prefs=await accessPrefs();
   if(switchedOn(key,prefs))await saveSwitch(key,false,prefs);
  }
 });
});
