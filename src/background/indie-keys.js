// Runs in an isolated world on a library tab the extension created. A normal
// inspection uses navigation controls only. No serial, title from an input,
// order id or password is returned in the list of candidates.
async function inspectIndieKeys(expected,selected=null,onlyHidden=false){
 const base='.profile-private-page-library-',classes=name=>base+name;
 const library=wheelSite+'/library',onGift=validGift(expected);
 const here=()=>location.origin===wheelSite&&!globalThis.felGoodStopped&&
  (onGift?location.href===expected:expected===library&&location.pathname.replace(/\/$/,'')==='/library');
 const status=()=>{
  if(location.origin!==wheelSite)return 'unavailable';
  if(document.querySelector('.error-page-unlock-form,[onclick^="unlockProfile("]'))return 'locked';
  if(document.querySelector('#main-menu-user > .not-logged,.header-top-notlogged'))return 'login';
  if(!here())return 'unavailable';
  return null;
 };
 const error=status();
 if(error)return {status:error};
 const q=(root,sel)=>[...root.querySelectorAll(sel)];
 const waitUntil=async(fn,ms=6500)=>{
  const end=Date.now()+ms;
  do{
   if(!here())return false;
   if(fn())return true;
   await new Promise(r=>setTimeout(r,180));
  }while(Date.now()<end);
  return false;
 };
 const rows=[],gifts=[],missing=new Set(),seen=new Set();
 const hash=async value=>{
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes).slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
 };
 const boxSelector=classes('key-cont')+',.profile-private-store-bundle-item,.library-giveaways-serial-won';
 const serial='input'+classes('key-serial')+',input.library-giveaways-serial-won';
 const reveal='[onclick^="getSerialKey("],[onclick^="getStoreSerialKey("]';
 let match,wonError=false;
 async function collect(root,source,scope){
  const boxes=q(root,boxSelector);
  const groups=new Map();
  for(const box of boxes){
   if(box.querySelector('.profile-private-store-bundle-item,.library-giveaways-serial-won'))continue;
   const item=box.closest('.profile-private-store-bundle-item,'+classes('subitem')+',.library-giveaways-item,li')||box;
   const field=box.matches(serial)?box:box.querySelector(serial);
   const only=q(item,boxSelector).length===1;
   const part=only?item:box;
   const steam=part.querySelector('.fa-steam,.fa-steam-square,a[href^="https://store.steampowered.com/app/"]');
   if(!steam&&!(source==='giveaways'&&box.matches('input.library-giveaways-serial-won')))continue;
   if(part.querySelector('.fa-gog,.fa-origin,.fa-uplay,.fa-xbox'))continue;
   const appId=part.querySelector('a[href^="https://store.steampowered.com/app/"]')?.href.match(/\/app\/(\d+)(?:\/|$)/)?.[1];
   const heading=item.querySelector('.profile-private-store-bundle-title,'+classes('title-row-full')+','+classes('title')+',.library-giveaways-title,a[href^="https://store.steampowered.com/app/"]');
   let title=(heading?.title||heading?.textContent||'').replace(/\s+/g,' ').trim().slice(0,120);
   if(/https?:|@|[A-Z0-9]{4,}(?:-[A-Z0-9]{4,}){2,}/i.test(title))title='';
   const show=part.querySelector(reveal);
   const disclosed=!!field?.value?.trim()&&!/^[\s*•-]+$/.test(field.value);
   const blocked=part.querySelector('input[type="password"],.profile-private-page-library-passcode,.fa-lock,.fa-ban')||
    /\b(already (?:used|redeemed|gifted)|revoked|expired|out of stock|already sent)\b/i.test(part.textContent);
   const actionable=show&&!show.disabled&&!show.classList.contains('disabled')&&!/,\s*true\s*,/.test(show.getAttribute('onclick'));
   const state=blocked||!title?'review':disclosed?'shown':actionable&&box.isConnected?'hidden':'review';
   const group=[expected,source,scope,item.id||'',box.id||'',title].join('\n');
   const index=groups.get(group)||0;
   groups.set(group,index+1);
   const id=await hash(group+'\n'+index);
   if(seen.has(id))continue;
   seen.add(id);
   rows.push({id,source,title,state,...(appId?{appId}:{})});
   if(selected===id)match={part,box,field,show,state};
  }
  return boxes.length;
 }
 function links(root){
  for(const anchor of q(root,'a[href*="/gift-bundle/"]')){
   const url=anchor.href;
   if(validGift(url)&&!gifts.includes(url))gifts.push(url);
  }
 }
 async function purchases(source,root){
  const handler=source==='bundle'?'showBundleContents':'showStoreContents';
  const orders=q(root,'[onclick^="'+handler+'("]');
  const empty=root.querySelector(classes('no-results'));
  if(!orders.length&&!empty&&!root.querySelector(boxSelector))missing.add(source);
  if(q(root,classes('pagination-item')).length>1)missing.add(source);
  const loaded=new Set();
  for(const button of orders.slice(0,30)){
   if(!here())break;
   const token=button.getAttribute('onclick').match(/^\w+\(\s*['"]?([\w-]+)['"]?\s*,/)?.[1];
   const section=token&&document.getElementById((source==='store'?'store-':'')+token);
   if(!section||!root.contains(section)){missing.add(source);continue}
   loaded.add(section);
   if(!section.querySelector(boxSelector)&&section.getAttribute('data-loaded')!=='loaded')button.click();
   const ready=await waitUntil(()=>section.querySelector(boxSelector+','+classes('subitem-loading-error')+','+classes('subitem')+','+classes('no-results')));
   if(!ready||section.querySelector(classes('subitem-loading-error'))){missing.add(source);continue}
   const n=await collect(section,source,section.id);
   if(!n&&section.querySelector('.fa-steam'))missing.add(source);
  }
  if(orders.length>30)missing.add(source);
  // First orders may already be expanded without a separate navigation link.
  const lists=q(root,classes('sublist'));
  if(!lists.length)await collect(root,source,'');
  else for(const list of lists)if(!loaded.has(list)&&list.querySelector(boxSelector))await collect(list,source,list.id);
 }
 // The site's pagination returns a fragment even when the tab failed to render.
 // Keep it inert. Never run its event handlers, join a draw or check a ticket.
 async function wonPage(page){
  if(!here()||page<1||page>12)return null;
  try{
   const response=await fetch('/library/giveaways/giveaways-completed/won/'+page,{
    method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'X-Requested-With':'XMLHttpRequest',Accept:'application/json'},signal:AbortSignal.timeout(7000)
   });
   if(!response.ok)return null;
   const data=await response.json();
   if(data?.status==='server_error'){wonError=true;return null}
   if(!here()||data?.status!=='ok'||typeof data.html!=='string'||data.html.length>1024*1024)return null;
   // Parse off-page. A template keeps even image loads and form controls inert.
   const parsed=new DOMParser().parseFromString('<!doctype html><template>'+data.html+'</template>','text/html');
   return parsed.querySelector('template')?.content||null;
  }catch{return null}
 }
 async function winnings(root){
  const list=root.querySelector('#giveaways-completed-won');
  if(!list){missing.add('giveaways');return}
  const menu=document.querySelector('[onclick^="switchLibraryTab("][onclick*="giveaways"]');
  const tab=root.querySelector('[onclick^="switchSubSection("][onclick*="giveaways-completed-won"]');
  const empty=classes('no-results');
  const selector=boxSelector+','+empty+','+classes('subitem-loading-error')+','+classes('subitem')+',a[href*="/gift-bundle/"]';
  if(!list.querySelector(selector)&&tab&&here()){
   if(menu){menu.click();await waitUntil(()=>root.classList.contains('profile-private-page-library-tab-active'),1500)}
   if(here())tab.click();
  }
  const ready=await waitUntil(()=>list.querySelector(selector));
  if(/banned from|access denied|not authorized/i.test(list.textContent||'')){missing.add('giveaways');return}
  const loaded=ready&&!list.querySelector(classes('subitem-loading-error'));
  for(let page=1;page<=12;page++){
   const part=page===1&&loaded?list:await wonPage(page);
   if(!part||!here()||part.querySelector(classes('subitem-loading-error'))){missing.add('giveaways');return}
   const count=await collect(part,'giveaways','won-'+page);
   links(part);
   if(!count&&!part.querySelector(empty+',a[href*="/gift-bundle/"]'))missing.add('giveaways');
   const pages=q(part,'[onclick^="switchGivSectionPage("][onclick*="giveaways-completed-won"]');
   if(!pages.some(e=>Number(e.textContent.trim())===page+1))return;
   if(page===12)missing.add('giveaways');
  }
 }
 if(onGift){
  if(!await collect(document,'gameplay','gift'))missing.add('gameplay');
 }else{
  if(!document.querySelector(classes('contents')))return {status:'unavailable'};
  for(const source of ['bundle','store','gameplay','giveaways']){
   if(!here())return {status:'unavailable'};
   const root=document.querySelector(classes('tab-'+source));
   if(!root){missing.add(source);continue}
   if(source==='giveaways')await winnings(root);
   else if(source==='gameplay'){
    links(root);
    const n=await collect(root,source,'gameplay');
    if(!n&&!gifts.length&&!root.querySelector(classes('no-results')))missing.add(source);
    if(q(root,classes('pagination-item')).length>1)missing.add(source);
   }else await purchases(source,root);
  }
 }
 if(status())return {status:status()};
 if(selected){
  if(!match||match.state==='review'||onlyHidden&&match.state!=='hidden'||!match.box.isConnected&&match.state!=='shown')return {status:'review'};
  const read=()=>match.field?.value?.trim()||match.part.querySelector(serial)?.value?.trim();
  if(match.state==='hidden'){
   if(!match.show?.isConnected||!match.part.contains(match.show)||!here())return {status:'review'};
   match.show.click();
   await waitUntil(()=>!!read(),8000);
  }
  const code=read();
  return here()&&code?{status:'ready',code}:{status:'review'};
 }
 return {status:missing.size?'partial':'ok',rows,gifts,missing:[...missing],wonError};
}

// One desktop alert per lock, even when both the wheel and library encounter it.
function indieLockState(){
 if(location.origin!=='https://www.indiegala.com'||location.pathname.replace(/\/$/,'')!=='/library')return null;
 if(document.querySelector('.error-page-unlock-form,[onclick^="unlockProfile("]'))return true;
 return document.querySelector('.profile-private-page-library-contents')?false:null;
}
let indieAlertQueue=Promise.resolve();
function setIndieLock(locked){
 const work=async()=>{
  if(locked==null||resetting)return;
  const prefs=await local.get({...defaults,language:'fr',indieLocked:false,indieNotified:false});
  if(resetting)return;
  if(!locked){
   if(prefs.indieLocked||prefs.indieNotified){
    await local.remove(['indieLocked','indieNotified']);
    await chrome.notifications?.clear?.('indie-unlock').catch(()=>{});
   }
   return;
  }
  if(!prefs.enabled.includes('IndieGala')||!prefs.indieKeys&&!prefs.wheel)return;
  if(!prefs.indieLocked)await local.set({indieLocked:true});
  if(prefs.indieNotified||!prefs.notify||!chrome.notifications?.create||
    !await chrome.permissions.contains(accessFor('Notifications')))return;
  const message=(translations[prefs.language]||translations.fr).igLocked;
  await chrome.notifications.create('indie-unlock',{type:'basic',iconUrl:chrome.runtime.getURL('assets/icone.png'),title:'Fel Good · IndieGala',message});
  await local.set({indieNotified:true});
 };
 return indieAlertQueue=indieAlertQueue.then(work,work).catch(()=>{});
}
async function indieAccess(activation=false,auto=false){
 if(resetting||interrupted())return false;
 const prefs=await setting();
 return prefs.indieKeys&&prefs.enabled.includes('IndieGala')&&(!activation||prefs.enabled.includes('Steam'))&&
  (!auto||prefs.indieAuto)&&await chrome.permissions.contains(accessFor('Wheel'));
}
async function checkIndieKeys(request){
 // null is a scheduled/full collection. 'scan' is always read-only.
 const manual=request&&request!=='scan';
 const snapshot=await local.get({indieLibrary:null,indieAttempts:{},indieAuto:false});
 const chosen=manual&&snapshot.indieLibrary?.rows?.find(row=>row.id===request&&['hidden','shown','retry'].includes(row.state));
 if(manual&&!chosen)return;
 const automatic=!request&&snapshot.indieAuto;
 const attempts={...snapshot.indieAttempts};
 const rows=[],missing=new Set(),sources=['bundle','store','gameplay','giveaways'];
 const seen=new Set(),codes=new Set();
 let failure=null,submitted=0,halt=false,ownedApps,signedIn,wonError=false;
 async function activate(run,url,row){
  if(halt||!await indieAccess(true,automatic))return;
  // A hidden key can lose its gift eligibility as soon as it is revealed.
  if(row.appId){
   if(ownedApps===undefined)ownedApps=await steamOwnedApps(AbortSignal.timeout(7500)).catch(()=>null);
   if(!ownedApps){row.state='retry';halt=true;return}
   if(ownedApps.has(String(row.appId))||ownedApps.has(Number(row.appId))){row.state='owned';return}
   if(ownedApps.size)signedIn=true;
  }
  if(signedIn===undefined)signedIn=await checkSteamSession();
  if(signedIn!==true){row.state='retry';halt=true;return}
  // Mark consent for one attempt before any irreversible action. If the
  // worker stops, the next automatic collection waits for a manual retry.
  attempts[row.id]='retry';
  await local.set({indieAttempts:attempts});
  row.state='retry';
  if(!await indieAccess(true,automatic))return;
  const read=await run(inspectIndieKeys,[url,row.id,!!automatic]);
  if(read?.status==='locked'){failure='locked';halt=true;return}
  if(!validSteamCode(read?.code)||codes.has(read.code)){halt=true;return}
  codes.add(read.code);
  submitted++;
  const result=await submitSteamPrize(read.code,()=>indieAccess(true,automatic));
  const state=result?.outcome;
  if(state==='activated'||state==='owned'){
   row.state=attempts[row.id]=state;
   if(state==='activated')await saveClaim('Steam','indie:'+row.id,{title:row.title,claimed:Date.now()});
   await local.set({indieAttempts:attempts,lastKey:{title:row.title,outcome:state,time:Date.now()}});
  }else{
   if(['Used','Invalid'].includes(state))row.state=attempts[row.id]='used';
   else halt=true;
  }
 }
 async function inspect(url){
  return background(url,async run=>{
   if(!await indieAccess())return;
   const data=await run(inspectIndieKeys,[url]);
   if(data?.status==='locked'){failure='locked';return}
   if(!['ok','partial'].includes(data?.status)){
    if(url===giftLibrary)failure=data?.status==='login'?'login':'unavailable';
    else missing.add('gameplay');
    return;
   }
   for(const section of data.missing)if(sources.includes(section))missing.add(section);
   if(url===giftLibrary)wonError=data.wonError===true;
   for(const candidate of data.rows){
    if(!/^[a-f0-9]{32}$/.test(candidate.id)||!sources.includes(candidate.source)||seen.has(candidate.id))continue;
    seen.add(candidate.id);
    const row={id:candidate.id,title:candidate.title,source:candidate.source,state:candidate.state};
    if(/^\d{1,10}$/.test(candidate.appId))row.appId=candidate.appId;
    if(attempts[row.id]&&['activated','owned','used','retry'].includes(attempts[row.id]))row.state=attempts[row.id];
    rows.push(row);
    const requested=chosen&&chosen.id===row.id&&chosen.title===row.title&&chosen.source===row.source&&chosen.appId===row.appId;
    // Revealed keys may have been used or shared. They require a per-key request.
    if((requested&&['hidden','shown'].includes(candidate.state)&&['hidden','shown','retry'].includes(row.state))||
       (automatic&&row.state==='hidden'&&!missing.has(row.source)&&submitted<3))await activate(run,url,row);
   }
   return data.gifts;
  });
 }
 try{
  if(!await indieAccess())failure='permission';
  else{
   const gifts=await inspect(giftLibrary);
   if(gifts?.length&&!failure){
    const unique=[...new Set(gifts.filter(validGift))];
    if(unique.length>12)missing.add('gameplay');
    for(const gift of unique.slice(0,12)){
     if(failure||!await indieAccess())break;
     try{await inspect(gift)}catch{missing.add('gameplay')}
    }
   }
  }
 }catch{failure='unavailable'}
 if(interrupted()||resetting)return;
 if(failure==='locked'||!failure)await setIndieLock(failure==='locked');
 const prefs=await setting();
 if(!prefs.enabled.includes('IndieGala')||!prefs.indieKeys||interrupted())return;
 if(manual&&!seen.has(request)&&!failure)missing.add(chosen.source);
 const status=failure||(missing.size?'partial':'ok');
 const values={indieLibrary:{status,time:Date.now(),missing:[...missing],rows:failure?[]:rows,wonError}};
 if(!failure&&!missing.size)for(const id of Object.keys(attempts))if(!seen.has(id))delete attempts[id];
 if(Object.keys(attempts).length||Object.keys(snapshot.indieAttempts).length)values.indieAttempts=attempts;
 await local.set(values);
}
