// Attempt the daily wheel only in the extension's own collection tab.
// A login and an available wheel are required. No free label is needed.
function isRewardsPage(url){
 try{
  const page=new URL(url);
  return page.origin+page.pathname.replace(/\/?$/,'/')===rewardsPage;
 }catch{return false}
}
// Runs in the page. Only a fixed status string leaves this function.
function readRewardsPage(expected,phase='inspect'){
 if(location.origin+location.pathname.replace(/\/?$/,'/')!==expected)return 'unknown';
 const root=document.querySelector('.rp-wheel');
 const canvas=root?.querySelector('.wheel #wheel');
 if(window.isLoggedIn===false||document.querySelector('.rp-row .aksheader__login-options'))return 'login';
 if(window.isLoggedIn!==true||!canvas)return 'unknown';
 if(root.classList.contains('rp-wheel-unavailable')||canvas.closest('.wheel.locked')||window.wheelConfig?.enableControls===false)return 'locked';
 if(window.wheelConfig?.enableControls!==true)return 'unknown';
 const wheel=window.wheel;
 if(phase==='watch'&&wheel?.afterWheelSpin?.add&&!canvas.hasAttribute('data-fg-observed')){
  wheel.afterWheelSpin.add(()=>canvas.dispatchEvent(new Event('fg-wheel-end')));
  canvas.setAttribute('data-fg-observed','');
 }
 if(phase==='result')return canvas.hasAttribute('data-fg-finished')?'observed':'pending';
 const visible=node=>node.getClientRects().length&&getComputedStyle(node).visibility==='visible';
 if(!visible(canvas)||location.search||location.hash||
    [...document.querySelectorAll('dialog[open],[aria-modal="true"],.modal.show,iframe[src*="captcha"],.wheel-instruction.error')].some(visible))return 'blocked';
 // "Spin" often has no price label. Only an explicit charge or exhausted
 // spins should veto a usable wheel. Ignore point amounts on prize slices.
 const notices=[...root.querySelectorAll('#wheel-price,[data-spin-cost],.wheel-instruction,.rp-wheel__price')].filter(visible);
 for(const node of notices){
  const text=node.innerText.replace(/\s+/g,' ').trim();
  if(/no (?:free )?spins? (?:left|remaining|available)|aucun tour (?:gratuit )?disponible/i.test(text))return 'locked';
  if(node.hasAttribute('data-spin-cost')&&Number(node.getAttribute('data-spin-cost'))>0)return 'paid';
  if(/(?:[1-9][\d\s,.]*\s*(?:points?\b|pts?\b|%|€|\$)|\b(?:paid spin|pay|spend|buy a spin|tour payant|payer|dépenser)\b)/i.test(text))return 'paid';
  if(node.matches?.('#wheel-price,.rp-wheel__price')&&/^[\d\s,.]*[1-9][\d\s,.]*$/.test(text))return 'paid';
 }
 if(phase==='inspect'||phase==='watch')return 'ready';
 if(wheel?.canDraw!==true||wheel.context?.canvas!==canvas||!wheel.afterWheelSpin?.add)return 'blocked';
 const state=wheel.state?.state;
 if(state!==(phase==='confirm'?'lockedForSpinning':'idle'))return 'blocked';
 const rect=canvas.getBoundingClientRect();
 const clientX=rect.left+rect.width/2,clientY=rect.top+rect.height/2;
 if(rect.width<100||rect.height<100||document.elementFromPoint(clientX,clientY)!==canvas)return 'blocked';
 const send=type=>canvas.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true,clientX,clientY,view:window}));
 if(phase==='prepare'){
  send('mousemove');
  return 'prepared';
 }
 if(!wheel.context.renderer?.input?.event?.isCoreHovered)return 'blocked';
 if(phase==='select'){
  send('click');
  return wheel.state.state==='lockedForSpinning'?'confirm':'pending';
 }
 if(phase!=='confirm'||canvas.hasAttribute('data-fg-submitted'))return 'blocked';
 canvas.setAttribute('data-fg-submitted','');
 wheel.afterWheelSpin.add(()=>canvas.setAttribute('data-fg-finished',''));
 send('click');
 return 'pending';
}
function listenForWheelEnd(expected){
 if(location.origin+location.pathname.replace(/\/?$/,'/')!==expected||globalThis.felGoodWheelListener)return;
 const canvas=document.querySelector('.rp-wheel .wheel #wheel');
 if(!canvas)return;
 globalThis.felGoodWheelListener=true;
 let touched=0;
 canvas.addEventListener('pointerdown',e=>{if(e.isTrusted)touched=Date.now()},{capture:true,passive:true});
 canvas.addEventListener('fg-wheel-end',()=>{
  if(!touched||Date.now()-touched>120000)return;
  touched=0;
  void chrome.runtime.sendMessage('aks-observed').catch(()=>{});
 });
}
async function aksAllowed(){
 return !resetting&&(await setting()).aksSpin&&await chrome.permissions.contains(accessFor('Allkeyshop'));
}
function aksToday(timestamp){
 return Number.isFinite(timestamp)&&new Date(timestamp).toDateString()===new Date().toDateString();
}
async function saveRewardsStatus(status,time){
 if(!await aksAllowed()||(await local.get('aksCheck')).aksCheck?.time>time)return;
 if(!['login','locked','ready','paid','blocked','observed','unconfirmed'].includes(status))status='unknown';
 await local.set({aksCheck:{status,time}});
}
async function alreadySpun(){
 const {aksAttempt,aksHistory,allkeyshopSpunAt}=await local.get({aksAttempt:null,aksHistory:[],allkeyshopSpunAt:null});
 return aksToday(aksAttempt)||aksToday(aksHistory[0])||aksToday(allkeyshopSpunAt);
}
async function checkAllkeyshop(){
 const time=Date.now();
 const active=async()=>!interrupted()&&await aksAllowed()&&!await alreadySpun();
 if(!await active())return;
 let reserved=false;
 const status=await background(rewardsPage,async run=>{
  const read=phase=>run(readRewardsPage,[rewardsPage,phase],'MAIN');
  const state=await read('inspect');
  if(state!=='ready'||!await active())return state;
  const prepared=await read('prepare');
  if(prepared!=='prepared')return prepared;
  await sleep(600);
  if(!await active())return 'blocked';
  // Persist the reservation before the first click, even across a restart.
  const attemptedAt=Date.now();
  await local.set({aksAttempt:attemptedAt});
  reserved=true;
  const first=interrupted()||!await aksAllowed()?'blocked':await read('select');
  if(first!=='confirm'){
   if(first==='pending')return 'unconfirmed';
   // No click when the page, price or login changed before selection.
   if(['unknown','paid','login','locked','blocked'].includes(first)&&(await local.get('aksAttempt')).aksAttempt===attemptedAt)
    await local.remove('aksAttempt');
   return first;
  }
  await sleep(600);
  if(interrupted()||!await aksAllowed())return 'blocked';
  const {aksHistory}=await local.get({aksHistory:[]});
  if(aksToday(aksHistory[0]))return 'observed';
  if(!aksToday(attemptedAt))return 'unconfirmed';
  const sent=await read('confirm');
  if(sent!=='pending')return sent;
  for(let n=0;n<18&&!interrupted();n++){
   await sleep(1000);
   if(interrupted()||!await aksAllowed())break;
   if(await read('result')==='observed'){
    await recordAksSpin();
    return 'observed';
   }
  }
  return 'unconfirmed';
 }).catch(()=>reserved?'unconfirmed':'unknown');
 if(!interrupted())await saveRewardsStatus(status,reserved?Date.now():time);
}
async function observeRewards(tab){
 if(!isRewardsPage(tab.url)||!await aksAllowed())return;
 const target={tabId:tab.id},time=Date.now();
 await chrome.scripting.executeScript({target,func:listenForWheelEnd,args:[rewardsPage]});
 const [answer]=await chrome.scripting.executeScript({target,func:readRewardsPage,args:[rewardsPage,'watch'],world:'MAIN'});
 await saveRewardsStatus(answer?.result,time);
}
async function markObservedSpin(sender){
 if(sender.frameId!==0||!isRewardsPage(sender.url)||!isRewardsPage(sender.tab?.url)||
    workTabs.has(sender.tab.id)||!await aksAllowed())return false;
 return recordAksSpin();
}
async function recordAksSpin(){
 if(!await aksAllowed())return false;
 const now=Date.now();
 const {aksHistory}=await local.get({aksHistory:[]});
 if(now-aksHistory[0]<3000)return false;
 await local.set({aksHistory:[now,...aksHistory].slice(0,7)});
 return true;
}
