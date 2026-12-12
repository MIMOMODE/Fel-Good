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
async function wheelReady(){
 if(location.origin!==wheelSite||location.pathname!=='/')return 'unavailable';
 const button=await pollFor(()=>[...document.querySelectorAll('button')].find(b=>
  !b.disabled&&b.getClientRects().length&&/^spin$/i.test(b.innerText.trim())),wait,9500,500);
 if(button)return 'ready';
 return readIndieGalaLoginState(document)===true?'done':'login';
}
async function spin(){
 if(globalThis.felGoodStopped||location.origin!==wheelSite||location.pathname!=='/')return null;
 const button=[...document.querySelectorAll('button')].find(b=>
  !b.disabled&&b.getClientRects().length&&/^spin$/i.test(b.innerText.trim()));
 if(!button)return null;
 realClick(button);
 const results=()=>document.querySelector('.fortune-wheel-results');
 const label=await pollFor(()=>results()?.querySelector('h4 span:last-child')?.textContent.trim(),wait,8500,500);
 if(!label)return null;
 await pollFor(()=>results()&&!results().classList.contains('display-none'),wait,10000,500);
 return {label:label.slice(0,140),text:results()?.querySelector('p')?.textContent.trim().slice(0,250)||''};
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
async function checkWheel(){
 const {wheel,wheelDay}=await local.get({wheel:false,wheelDay:null});
 const day=new Date().toDateString();
 if(!wheel||wheelDay===day||!await enabled('IndieGala'))return;
 if(!await chrome.permissions.contains(accessFor('Wheel')))throw Error('Permission');
 const library=()=>background(giftLibrary,run=>run(giftList)).catch(()=>null);
 const before=await library();
 const prize=await background(wheelSite+'/',async run=>{
  const state=await run(wheelReady);
  if(state==='login'){await recordSession('IndieGala',false);return null}
  if(!await enabled('IndieGala')||!(await setting()).wheel||state==='unavailable')return null;
  await local.set({wheelDay:day,wheelIssue:false});
  if(state==='done')return null;
  const won=await run(spin);
  if(!won)throw Error('Wheel');
  return won;
 });
 if(!prize)return;
 const wonAt=Date.now(),ref='attente:wheel:'+wonAt;
 await local.set({wheelPrize:{...prize,wonAt}});
 const steam=/steam\s*key/i.test(prize.label);
 if(steam)await local.set({[ref]:{title:prize.label,target:'IndieGala',url:giftLibrary,reason:'pendingReasonGiftNotShown',attempted:wonAt}});
 // An unavailable before-snapshot must never turn old gifts into today's wins.
 if(!before)return;
 const known=new Set(before.map(g=>g.url));
 for(let n=0;n<(steam?3:1);n++){
  if(n)await sleep(5000);
  if(!await enabled('IndieGala')||!(await setting()).wheel)return;
  const after=await library();
  const fresh=after?.filter(g=>!known.has(g.url))||[];
  if(!fresh.length)continue;
  for(const [index,gift] of fresh.entries())await openGift(gift,ref+'-'+index);
  await clearPending(ref);
  return;
 }
}
