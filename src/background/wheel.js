// Fel Good • GPL-3.0. IndieGala wheel and Steam key flow, see NOTICE.txt.
const giftLibrary=wheelSite+'/library';
function giftList(){
 if(location.origin!==wheelSite||location.pathname.replace(/\/$/,'')!=='/library')return null;
 const tab=document.querySelector('.profile-private-page-library-tab-gameplay');
 if(!tab)return null;
 const gifts=[];
 for(const row of tab.querySelectorAll('.profile-private-page-library-gift-item')){
  const url=row.querySelector('a[href*="/gift-bundle/"]')?.href;
  if(!validGift(url))continue;
  const cell=[...row.querySelectorAll('.profile-private-page-library-gift-title-item')].find(el=>el.querySelector('.fa-unlock'));
  gifts.push({url,password:cell?.querySelector('span')?.textContent.trim()||null});
 }
 return gifts;
}
// These two functions are injected into the store tab. They only use helpers
// loaded by the worker in that tab, never service-worker closures.
async function wheelReady(inspectOnly=false){
 if(location.origin!==wheelSite||location.pathname!=='/')return 'unknown';
 let opened=false;
 const state=await pollFor(()=>{
  if(globalThis.felGoodStopped)return 'stopped';
  const menu=document.querySelector('.menu-fortune-wheel');
  const open=menu?.querySelector('a[href="#"]');
  const button=document.querySelector('.fortune-wheel-cont .fortune-wheel-outer > button');
  if(button&&!button.disabled&&!button.classList.contains('disabled')&&button.getClientRects().length&&
    /^spin$/i.test(button.innerText.trim()))return 'ready';
  if(!open&&!button&&menu?.querySelector('span:not(.display-none)'))return 'cooldown';
  // The site may hide the dialog after the user dismissed an earlier visit.
  if(open&&button&&!opened&&!inspectOnly&&!button.getClientRects().length){
   opened=true;realClick(open);
  }
  if(open&&inspectOnly&&button&&!button.disabled&&!button.classList.contains('disabled'))return 'ready';
  return null;
 },wait,12000,500);
 if(state)return state;
 if(document.querySelector('#main-menu-user > .not-logged')||readIndieGalaLoginState(document)===false)return 'login';
 return 'unknown';
}
async function spin(){
 if(globalThis.felGoodStopped||location.origin!==wheelSite||location.pathname!=='/')return {skipped:true};
 const wheel=document.querySelector('.fortune-wheel-cont');
 const button=wheel?.querySelector('.fortune-wheel-outer > button');
 const results=wheel?.querySelector('.fortune-wheel-results');
 const label=()=>results?.querySelector('h4 span:last-child')?.textContent.trim();
 if(!button||!results||label()||button.disabled||button.classList.contains('disabled')||
    !button.getClientRects().length||!/^spin$/i.test(button.innerText.trim()))return {skipped:true};
 // IndieGala writes the label immediately, before the 5 s Web Animation.
 // Minimized tabs can suspend that animation indefinitely. Wait for the
 // site's own request to finish before closing this tab, never send it here.
 const start=globalThis.performance?.now();
 const receipt=()=>globalThis.performance?.getEntriesByType('resource').find(entry=>
  entry.startTime>=start&&entry.name===wheelSite+'/ajax/fortune-wheel-redeem'&&entry.responseEnd>0);
 realClick(button);
 const result=await pollFor(()=>{
  if(globalThis.felGoodStopped)return {stopped:true};
  if(!results.isConnected||!label())return null;
  const request=receipt();
  if(request?.responseStatus>=400)return {rejected:true};
  const shown=results.getClientRects().length&&!results.classList.contains('display-none')&&!results.classList.contains('opacity-0');
  const selected=button.classList.contains('selected')&&button.classList.contains('disabled');
  if(shown||selected&&request)return {label:label().slice(0,140)};
  return null;
 },wait,10000,500);
 if(result)return result.stopped?null:result;
 // Resource Timing is not always available. A new label plus a submitted
 // button is only a candidate. A fresh store visit must still confirm it.
 if(results.isConnected&&label()&&button.classList.contains('selected')&&button.classList.contains('disabled'))
  return {label:label().slice(0,140)};
 return null;
}
async function giftKeys(url,password){
 if(location.href!==url||!validGift(url))return [];
 const keys=[];
 for(const box of document.querySelectorAll('.profile-private-page-library-key-cont')){
  if(globalThis.felGoodStopped)break;
  const title=box.querySelector('.profile-private-page-library-title-row-full');
  const read=()=>box.querySelector('input.profile-private-page-library-key-serial')?.value.trim();
  const show=box.querySelector('[onclick*="getSerialKey"]');
  if(!read()&&show){
   const input=box.querySelector('input.profile-private-page-library-passcode');
   if(input&&password)input.value=password;
   realClick(show);
   await pollFor(read,wait,9500,500);
  }
  keys.push({title:(title?.title||title?.textContent||'IndieGala').trim(),steam:!!box.querySelector('.fa-steam'),code:read()||null});
 }
 return keys;
}
// Sent only to Steam's registration page after explicit opt-in.
function registerPrize(code){
 if(location.origin!=='https://store.steampowered.com'||location.pathname.replace(/\/$/,'')!=='/account/registerkey')return false;
 const field=document.getElementById('product_key'),agree=document.getElementById('accept_ssa');
 if(!field||field.value||!agree||typeof window.RegisterProductKey!=='function'||!document.querySelector('#account_pulldown'))return false;
 field.value=code;
 agree.checked=true;
 window.RegisterProductKey();
 return true;
}
function steamReceipt(){
 const shown=id=>document.getElementById(id)?.getClientRects().length;
 if(shown('receipt_form')){
  const title=[...document.querySelectorAll('.registerkey_lineitem')].map(i=>i.textContent.trim()).filter(Boolean).join(', ');
  return {outcome:'activated',title};
 }
 if(!shown('error_display'))return null;
 const msg=document.getElementById('error_display').textContent.trim();
 if(!msg)return null;
 const reasons=[[/already owns/i,'owned'],[/already been activated/i,'Used'],[/not valid|not a product code/i,'Invalid'],
  [/too many recent/i,'RateLimited'],[/in this country/i,'Region'],[/ownership of another/i,'NeedsBaseGame']];
 return {outcome:reasons.find(([re])=>re.test(msg))?.[1]||'Failed'};
}
function validSteamCode(code){
 return typeof code==='string'&&/^[A-Z0-9]{4,7}(?:-[A-Z0-9]{4,7}){2,4}$/.test(code);
}
async function submitSteamPrize(code,allowed){
 if(!validSteamCode(code)||!await allowed())return null;
 let result;
 try{
  result=await background(steamRegister+'?l=english',async run=>{
   if(!await run(readSteamLoginState))return {outcome:'SignedOut'};
   if(!await allowed())return null;
   if(!await run(registerPrize,[code],'MAIN'))return null;
   for(let n=0;n<18;n++){
    await sleep(700);
    const receipt=await run(steamReceipt);
    if(receipt)return receipt;
   }
   return null;
  });
 }catch{}
 return result;
}
async function activatePrize(id,entry,code){
 const allowed=async()=>{
  const prefs=await setting();
  return prefs.steamKeys&&prefs.wheel&&prefs.enabled.includes('Steam')&&await enabled('IndieGala');
 };
 if(!validSteamCode(code)||!await allowed())return false;
 const result=await submitSteamPrize(code,allowed);
 const outcome=result?.outcome||'Failed';
 if(!['activated','owned'].includes(outcome)){
  await local.set({[id]:{...entry,reason:'pendingReasonSteam'+outcome}});
  return false;
 }
 const title=result.title||entry.title;
 const values={lastKey:{title,outcome,time:Date.now()}};
 if(outcome==='activated')await saveClaim('Steam','wheel:'+id.slice(8),{title,claimed:Date.now()});
 await local.set(values);
 await clearPending(id);
 return true;
}
async function openGift(gift,id){
 const pending={title:'IndieGala · Steam',target:'IndieGala',url:gift.url,attempted:Date.now(),reason:'pendingReasonGiftPageNotOpened'};
 await local.set({[id]:pending});
 if(!await enabled('IndieGala')||!(await setting()).wheel)return;
 const keys=await background(gift.url,run=>run(giftKeys,[gift.url,gift.password]));
 if(!keys?.length){
  await local.set({[id]:{...pending,reason:'pendingReasonGiftNoKey'}});
  return;
 }
 for(const [i,key] of keys.entries()){
  const ref=id+'-'+i;
  const entry={...pending,title:key.title||pending.title,target:key.steam?'Steam':'IndieGala',
   reason:!key.code?'pendingReasonKeyNotShown':key.steam?'pendingReasonSteamUnfinished':'pendingReasonNotSteamKey'};
  await keepPending(ref,entry,key.code);
  if(key.steam&&key.code)await activatePrize(ref,entry,key.code);
 }
 await clearPending(id);
}
async function wheelStatus(status){
 const wheelIssue=['unknown','unconfirmed','login','permission','gift','rejected'].includes(status);
 await local.set({wheelCheck:{status,time:Date.now()},wheelIssue});
}
async function checkWheel(){
 const {wheel,wheelAttempt,wheelPrize}=await local.get({wheel:false,wheelAttempt:null,wheelPrize:null});
 const day=new Date().toDateString();
 const active=async()=>await enabled('IndieGala')&&(await setting()).wheel;
 if(!wheel||!await active()||new Date(wheelPrize?.wonAt).toDateString()===day)return;
 if(!await chrome.permissions.contains(accessFor('Wheel'))){
  await wheelStatus('permission');return;
 }
 const home=wheelSite+'/';
 const library=()=>background(giftLibrary,async run=>{
  const gifts=await run(giftList);
  if(typeof setIndieLock==='function')await setIndieLock(gifts?false:await run(indieLockState));
  return gifts;
 }).catch(()=>null);
 const verify=()=>background(home,run=>run(wheelReady,[true])).catch(()=>'unknown');
 let attempt=wheelAttempt?.day===day?wheelAttempt:null;
 const unavailable=async()=>{
  if(!attempt.spent){
   attempt.spent=true;
   await local.set({wheelAttempt:attempt});
  }
  return wheelStatus('spent');
 };
 let before=null;
 let retry=false;
 let verified=false;
 try{
  if(attempt){
   // 1.1 could save the attempt without its label when the animation froze.
   // Recheck even those attempts. An unavailable wheel cannot tell us a prize.
   const state=await verify();
   if(!await active())return;
   if(state==='login')return wheelStatus('login');
   if(state==='cooldown'){
    if(!attempt.label)return unavailable();
    verified=true;
   }else if(state==='ready'&&!attempt.spent&&!attempt.label&&!attempt.retry&&Date.now()-attempt.time>=120000){
    // Only retry a missing label once, after this independent ready check
    // and another ready button on a separate visit below.
    attempt=null;
    retry=true;
   }else return wheelStatus(attempt.spent?'spent':'unconfirmed');
  }
  if(!attempt){
   before=await library();
   if(!await active())return;
   const result=await background(home,async run=>{
    const state=await run(wheelReady);
    if(state!=='ready')return {status:state||'unknown'};
    if(!await active()||!await chrome.permissions.contains(accessFor('Wheel')))return {status:'stopped'};
    // Reserve before clicking so a worker restart cannot immediately replay it.
    attempt={day,time:Date.now(),retry};
    await local.set({wheelAttempt:attempt});
    const release=async()=>{
     if(retry){
      attempt=wheelAttempt;
      await local.set({wheelAttempt:attempt});
     }else{
      await local.remove('wheelAttempt');attempt=null;
     }
    };
    if(!await active()){
     await release();return {status:'stopped'};
    }
    const prize=await run(spin);
    if(prize?.skipped){
     await release();return {status:'unknown'};
    }
    if(prize?.rejected)return {status:'rejected'};
    if(typeof prize?.label!=='string'||!prize.label.trim())return {status:'missing'};
    attempt.label=prize.label.trim().slice(0,140);
    await local.set({wheelAttempt:attempt});
    return {status:'result'};
   });
   if(result?.status==='login')await recordSession('IndieGala',false);
   if(result?.status==='stopped')return;
   if(!['result','missing'].includes(result?.status))return wheelStatus(result?.status||'unknown');
  }
  // The site can display an animation even after an unsuccessful request.
  // Require a second visit showing that the ready link has been consumed.
  if(!await active())return;
  const state=verified?'cooldown':await verify();
  if(!await active())return;
  if(state==='login')return wheelStatus('login');
  if(state!=='cooldown')return wheelStatus('unconfirmed');
  if(!attempt.label)return unavailable();
  const {label,time:wonAt}=attempt;
  const prize={label,wonAt,confirmed:true};
  const {wheelHistory}=await local.get({wheelHistory:[]});
  await local.set({wheelDay:day,wheelPrize:prize,wheelHistory:[prize,...wheelHistory].slice(0,7),
   wheelIssue:false,wheelCheck:{status:'won',time:Date.now()}});
  await local.remove('wheelAttempt');
  if(!/steam\s*key/i.test(label))return;
  const ref='attente:wheel:'+wonAt;
  await local.set({[ref]:{title:label,target:'IndieGala',url:giftLibrary,reason:'pendingReasonGiftNotShown',attempted:wonAt}});
  // Missing before-snapshot (including after a restart) means manual recovery.
  if(!before)return;
  const known=new Set(before.map(g=>g.url));
  for(let n=0;n<3;n++){
   if(n)await sleep(5000);
   if(!await active())return;
   const after=await library();
   const fresh=after?.filter(g=>!known.has(g.url))||[];
   if(!fresh.length)continue;
   for(const [index,gift] of fresh.entries())await openGift(gift,ref+'-'+index);
   await clearPending(ref);
   return;
  }
 }catch{
  if(interrupted())return;
  const {wheelPrize:latest}=await local.get('wheelPrize');
  await wheelStatus(latest?.wonAt&&latest.wonAt===attempt?.time?'gift':attempt?'unconfirmed':'unknown');
 }
}
