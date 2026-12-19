// Scheduled collections may run longer than a service worker. Keep a cursor
// for collection separate from the read-only Radar cursor. Never replay a
// single-game request, a cancelled collection, or a Radar refresh on an alarm.
const itchShop='itch.io',itchAlarm='itch-resume';
async function scheduleItchResume(when){
 if(resetting)return;
 const prefs=await setting();
 if(prefs.autoClaim&&prefs.enabled.includes(itchShop))
  await chrome.alarms.create(itchAlarm,{when:Math.max(Date.now()+60000,when)});
}
async function resumeItch(){
 if(resetting)return;
 const data=await local.get({...defaults,itchWalk:null,itchRetry:0});
 if(!data.autoClaim||!data.enabled.includes(itchShop)||!data.itchWalk)return;
 if(busy||installing||data.itchRetry>Date.now())return scheduleItchResume(data.itchRetry);
 if(await chrome.permissions.contains(accessFor(itchShop)))await check(false,false,itchShop);
}
async function scanItch(force,listOnly,offer){
 const cursorKey=listOnly?'itchRadar':'itchWalk';
 const catalogKey='catalog:'+itchShop;
 const data=await local.get([cursorKey,catalogKey,'itchRetry','itchRetryStatus','scanStep']);
 const previous=data[cursorKey],now=Date.now();
 const report=(text,health)=>status(itchShop,text,undefined,health);
 const delayed=(until,http)=>report('Nouvel essai différé',{...scanHealth('cooldown','deferred','network',http),retryAt:until});
 if(data.itchRetry>now)return listOnly?undefined:delayed(data.itchRetry,data.itchRetryStatus);
 if(data.itchRetry)await local.remove(['itchRetry','itchRetryStatus']);
 const resume=!offer&&previous&&now-previous.started<86400000;
 const walk=resume?previous:itchWalk();
 const records=new Map((data[catalogKey]?.rows||[]).filter(g=>g.end>now).map(g=>[g.key,g]));
 const active=async()=>{
  if(!await enabled(itchShop)||!await chrome.permissions.contains(accessFor(itchShop)))return false;
  return force||listOnly||(await setting()).autoClaim;
 };
 const recent=listOnly?null:await claimAttempts(itchShop,force&&!resume);
 let library,stop,changed=false,verified=false,retryAt=Infinity;
 const found=new Set(resume&&walk.found?walk.found.split(','):[]);
 const remember=async(failures=[])=>{
  const entries=[...records.values()];
  entries.failures=failures;
  await saveCatalog(itchShop,entries);
  changed=false;
 };
 const save=async()=>{
  if(offer||!await active())return;
  walk.found=[...found].join(',');
  await local.set({[cursorKey]:walk});
  if(changed)await remember();
 };
 const progress=async()=>{
  if(offer)return;
  if(data.scanStep?.shop===itchShop)
   await local.set({scanStep:{...data.scanStep,time:Date.now(),itchPage:walk.pages+1,itchFound:found.size}});
  if(!listOnly&&walk.pages%10===0)await scheduleItchResume(Date.now()+180000);
 };
 const visit=async(game,signed)=>{
  if(!await active())return false;
  game.sourcePage=walk.page;
  game.sourceIndex=walk.base===itchIndex?0:itchMoreIndexes.indexOf(walk.base)+1;
  records.set(game.key,game);found.add(game.key);changed=true;
  await markPreviousClaims(itchShop,[game]);
  if(signed===true&&!game.owned&&library===undefined){
   library=await itchPurchases(active);
   if(!library&&!listOnly){stop='library';return false}
  }
  if(library?.has(game.url))game.owned=true;
  if(listOnly||game.owned||!await eligible(itchShop,game))return;
  const earlier=recent.get(game);
  if(earlier){retryAt=Math.min(retryAt,earlier.until);return}
  if(!await active())return false;
  await status(itchShop,'Vérification · '+game.title);
  await recent.begin(game);
  let outcome;
  try{
   outcome=await claim(itchShop,game,library);
  }catch(error){
   if([403,429,503].includes(error.status)){
    // A throttled preflight made no submission. Only that case can retry now.
    if(!error.submitted)await recent.finish(game,'not-sent');
    throw error;
   }
   outcome='unverified';
  }
  if(interrupted())return false;
  await recent.finish(game,outcome);
  if(outcome==='login'||outcome==='challenge'){stop=outcome;return false}
  if(!['owned','claimed'].includes(outcome)){walk.failed++;return}
  game.owned=true;
  library?.add(game.url);
  if(outcome==='claimed'){
   await saveClaim(itchShop,game.key,{title:game.title,claimed:Date.now()});
   walk.added++;
   if(!verified&&typeof recordVerification==='function'){
    await recordVerification(itchShop).catch(()=>{});
    verified=true;
   }
  }
 };
 // A Radar action starts with the page it came from. If rankings moved,
 // rediscover just that ID. A selection never expands into a store-wide claim.
 const target=offer&&[...records.values()].find(g=>claimKey(g)===offer);
 const direct=target&&Number.isSafeInteger(target.sourcePage)&&target.sourcePage>0;
 if(direct){
  walk.base=itchMoreIndexes[target.sourceIndex-1]||itchIndex;
  walk.page=target.sourcePage;
 }
 if(!offer)await save();
 let result;
 try{
  const options={walk,offer,active,visit,progress,requireLogin:!listOnly,
   checkpoint:async()=>{if(changed||walk.pages%5===0)await save()}};
  result=await itchOffers({...options,onePage:!!direct});
  if(direct&&!result.length&&!result.failures.length&&result.signed!==false&&await active())
   result=await itchOffers({...options,walk:Object.assign(walk,itchWalk())});
 }catch(error){
  result=itchFailure(error);
 }
 if(!await active()){
  if(!offer)await local.remove(cursorKey);
  if(!offer&&!listOnly)await chrome.alarms.clear(itchAlarm);
  return;
 }
 if(result.signed===false&&!listOnly)stop='login';
 const incomplete=result.failures.length>0;
 if(!incomplete&&!stop&&!offer){
  for(const key of records.keys())if(!found.has(key))records.delete(key);
 }
 await remember(incomplete||stop?[itchShop]:[]);
 if(result.temporary){
  walk.retries=Math.min((walk.retries||0)+1,6);
  // Use a longer server delay when given, and back off on repeated failures.
  result.retryAt=Math.max(result.retryAt||0,Date.now()+60000*2**walk.retries);
  await local.set({itchRetry:result.retryAt,itchRetryStatus:result.http||null});
 }
 if(!offer){
  if(result.retryAt){
   await save();
   if(!listOnly)await scheduleItchResume(result.retryAt);
  }else{
   await local.remove(cursorKey);
   if(!listOnly)await chrome.alarms.clear(itchAlarm);
  }
 }
 if(listOnly)return;
 if(stop==='login'){
  await recordSession(itchShop,false);
  return report('Connexion requise',scanHealth('session','signedOut','login'));
 }
 if(stop==='library')return report('Vérification de la bibliothèque impossible',scanHealth('library','invalidLibrary','action'));
 if(stop==='challenge')return report('Vérification requise en boutique',scanHealth('submission','challenge','action'));
 if(result.retryAt)return delayed(result.retryAt,result.http);
 if(incomplete)return report('Vérification partielle · itch.io',scanHealth('discovery',result.changed?'format':'incomplete',result.changed?'action':'network',result.http));
 const metrics={pages:walk.pages,offers:found.size,added:walk.added};
 if(walk.failed)return report(walk.failed+' à vérifier en boutique',{...scanHealth('confirmation','unverified','action'),...metrics});
 if(walk.added)return report(walk.added===1?'1 jeu ajouté':walk.added+' jeux ajoutés',{...scanHealth('confirmation','claimed'),...metrics});
 if(Number.isFinite(retryAt))return report('Nouvel essai différé',{...scanHealth('cooldown','deferred','action'),retryAt});
 if(!found.size)return report(offer?'Aucune offre sélectionnée':'Aucune offre détectée',{...scanHealth('discovery','empty'),...metrics});
 return report('Déjà dans la bibliothèque',{...scanHealth('library','owned'),...metrics});
}
