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
  if(open&&inspectOnly)return 'ready';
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
 realClick(button);
 // A filled but still hidden label is not a successfully displayed result.
 const shown=await pollFor(()=>{
  if(globalThis.felGoodStopped)return 'stopped';
  return results.isConnected&&results.getClientRects().length&&
   !results.classList.contains('display-none')&&!results.classList.contains('opacity-0')&&label();
 },wait,22000,500);
 if(!shown||shown==='stopped')return null;
 return {label:shown.slice(0,140)};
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
async function activatePrize(id,entry,code){
 const prefs=await setting();
 if(!prefs.steamKeys||!prefs.wheel||!prefs.enabled.includes('Steam')||!await enabled('IndieGala')||
   !/^[A-Z0-9]{4,7}(?:-[A-Z0-9]{4,7}){2,4}$/.test(code))return false;
 let result;
 try{
  result=await background(steamRegister+'?l=english',async run=>{
   if(!await run(readSteamLoginState))return {outcome:'SignedOut'};
   const now=await setting();
   if(!now.wheel||!now.steamKeys||!now.enabled.includes('Steam')||!await enabled('IndieGala'))return null;
   if(!await run(registerPrize,[code],'MAIN'))return null;
   for(let n=0;n<18;n++){
    await sleep(700);
    const receipt=await run(steamReceipt);
    if(receipt)return receipt;
   }
   return null;
  });
 }catch{}
 const outcome=result?.outcome||'Failed';
 if(!['activated','owned'].includes(outcome)){
  await local.set({[id]:{...entry,reason:'pendingReasonSteam'+outcome}});
  return false;
 }
 const title=result.title||entry.title;
 const values={lastKey:{title,outcome,time:Date.now()}};
 if(outcome==='activated')values['jeu:Steam:wheel:'+id.slice(8)]={shop:'Steam',title,claimed:Date.now()};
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
 const wheelIssue=['unknown','unconfirmed','login','permission','gift'].includes(status);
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
 const library=()=>background(giftLibrary,run=>run(giftList)).catch(()=>null);
 const verify=()=>background(home,run=>run(wheelReady,[true])).catch(()=>'unknown');
 let attempt=wheelAttempt?.day===day?wheelAttempt:null;
 let before=null;
 try{
  if(!attempt){
   before=await library();
   if(!await active())return;
   const result=await background(home,async run=>{
    const state=await run(wheelReady);
    if(state!=='ready')return {status:state||'unknown'};
    if(!await active()||!await chrome.permissions.contains(accessFor('Wheel')))return {status:'stopped'};
    // Reserve the attempt across service-worker restarts, independently of
    // success. Never repeat a click whose outcome is unknown.
    attempt={day,time:Date.now()};
    await local.set({wheelAttempt:attempt});
    if(!await active()){
     await local.remove('wheelAttempt');return {status:'stopped'};
    }
    const prize=await run(spin);
    if(prize?.skipped){
     await local.remove('wheelAttempt');attempt=null;
     return {status:'unknown'};
    }
    if(typeof prize?.label!=='string'||!prize.label.trim())return {status:'unconfirmed'};
    attempt.label=prize.label.trim().slice(0,140);
    await local.set({wheelAttempt:attempt});
    return {status:'result'};
   });
   if(result?.status==='login')await recordSession('IndieGala',false);
   if(result?.status==='stopped')return;
   if(result?.status!=='result')return wheelStatus(result?.status||'unknown');
  }
  // The site can display an animation even after an unsuccessful request.
  // Require a second visit showing that the ready link has been consumed.
  if(!attempt?.label||!await active()||await verify()!=='cooldown')return wheelStatus('unconfirmed');
  if(!await active())return;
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
