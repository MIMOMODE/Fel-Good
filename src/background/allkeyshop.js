// Attempt the daily wheel only in the extension's own collection tab.
// A login and an available wheel are required. No free label is needed.
function isRewardsPage(url){
 try{
  const page=new URL(url);
  return page.origin+page.pathname.replace(/\/?$/,'/')===rewardsPage;
 }catch{return false}
}
// Runs in the page. Only wheel status and the selected catalogue name are returned.
function readRewardsPage(expected,phase='inspect'){
 if(location.origin+location.pathname.replace(/\/?$/,'/')!==expected)return 'unknown';
 const root=document.querySelector('.rp-wheel');
 const canvas=root?.querySelector('.wheel #wheel');
 if(window.isLoggedIn===false||document.querySelector('.rp-row .aksheader__login-options'))return 'login';
 if(window.isLoggedIn!==true||!canvas)return 'unknown';
 const wheel=window.wheel;
 // The site updates hit testing and animation together in its render loop.
 // Chrome may pause that loop in a minimized tab. Draw a frame using the
 // actual clock, without changing the angle, speed, controls or outcome.
 function drawHiddenFrame(){
  const clock=window.RenderUtility;
  if(!document.hidden||wheel?.context?.canvas!==canvas||typeof clock?.setTime!=='function'||
     typeof wheel.context.render!=='function')return;
  const now=performance.now();
  if(now-clock.time<200)return;
  clock.setTime(now);
  wheel.context.render();
 }
 // Allkeyshop can disable controls or show a modal as soon as the wheel
 // stops. Read the completed draw before testing eligibility for a new one.
 if(phase==='result'){
  if(!canvas.hasAttribute('data-fg-finished')&&wheel?.state?.state==='spinning')drawHiddenFrame();
  if(!canvas.hasAttribute('data-fg-finished'))return 'pending';
  return {status:'observed',label:canvas.getAttribute?.('data-fg-finished')||''};
 }
 if(root.classList.contains('rp-wheel-unavailable')||canvas.closest('.wheel.locked')||window.wheelConfig?.enableControls===false)return 'locked';
 if(window.wheelConfig?.enableControls!==true)return 'unknown';
 // Only a completed spin counts. The cursor is at zero in the wheel's
 // coordinates. Check the final rotation against the site's stop target,
 // then require exactly one matching slice, including across ±π.
 function stoppedPrize(renderer){
  const spinner=renderer?.spinner,slices=renderer?.slices;
  if(spinner?.isSpinning!==false||!Number.isFinite(spinner.targetAngle)||
     !Number.isFinite(renderer.angle)||!Array.isArray(slices)||slices.length<2||slices.length>64)return '';
  const distance=a=>Math.abs(Math.atan2(Math.sin(a),Math.cos(a)));
  if(distance(renderer.angle+spinner.targetAngle)>0.00001)return '';
  const sector=2*Math.PI/slices.length;
  const hits=slices.filter(slice=>Number.isFinite(slice?.centerAngle)&&
   Math.abs(slice.angle-sector)<0.00001&&distance(slice.centerAngle+renderer.angle)<sector/2-0.00001);
  const name=hits.length===1&&hits[0].game?.name;
  return typeof name==='string'&&name.length<=100?name.trim().replace(/\s+/g,' '):'';
 }
 function watch(){
  if(canvas.hasAttribute('data-fg-observed'))return;
  const renderer=wheel.context.renderer;
  wheel.afterWheelSpin.add(()=>{
   const label=stoppedPrize(renderer);
   canvas.setAttribute('data-fg-finished',label);
   if(phase==='watch')canvas.dispatchEvent(new Event('fg-wheel-end'));
  });
  canvas.setAttribute('data-fg-observed','');
 }
 if(phase==='watch'&&wheel?.context?.canvas===canvas&&wheel.afterWheelSpin?.add)watch();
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
 if(phase==='prepare'&&(!wheel?.context?.renderer?.input||wheel.state?.state==='loading'))return 'loading';
 if(wheel?.canDraw!==true||wheel.context?.canvas!==canvas||!wheel.afterWheelSpin?.add)return 'blocked';
 const state=wheel.state?.state;
 if(state!==(phase==='confirm'?'lockedForSpinning':'idle'))return 'blocked';
 if(phase==='prepare')canvas.scrollIntoView?.({block:'center',inline:'nearest',behavior:'instant'});
 const rect=canvas.getBoundingClientRect();
 const clientX=rect.left+rect.width/2,clientY=rect.top+rect.height/2;
 if(rect.width<100||rect.height<100||document.elementFromPoint(clientX,clientY)!==canvas)return 'blocked';
 const send=type=>canvas.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true,clientX,clientY,view:window}));
 if(phase==='prepare'){
  send('mousemove');
  drawHiddenFrame();
  return 'prepared';
 }
 drawHiddenFrame();
 if(!wheel.context.renderer?.input?.event?.isCoreHovered)return 'blocked';
 if(phase==='select'){
  if(canvas.hasAttribute('data-fg-finished')||canvas.hasAttribute('data-fg-submitted'))return 'blocked';
  watch();
  send('click');
  return wheel.state.state==='lockedForSpinning'?'confirm':'pending';
 }
 if(phase!=='confirm'||canvas.hasAttribute('data-fg-submitted'))return 'blocked';
 canvas.setAttribute('data-fg-submitted','');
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
  const label=canvas.getAttribute('data-fg-finished');
  void chrome.runtime.sendMessage({aksObserved:true,label:label?.slice(0,100)}).catch(()=>{});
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
  let state=await read('inspect');
  for(let i=0;state==='unknown'&&i<5&&await active();i++){
   await sleep(400);
   state=await read('inspect');
  }
  if(state!=='ready'||!await active())return state;
  let prepared=await read('prepare');
  for(let i=0;prepared==='loading'&&i<8&&await active();i++){
   await sleep(400);
   prepared=await read('prepare');
  }
  if(prepared!=='prepared')return prepared==='loading'?'blocked':prepared;
  await sleep(600);
  if(!await active())return 'blocked';
  // Persist the reservation before the first click, even across a restart.
  const attemptedAt=Date.now();
  await local.set({aksAttempt:attemptedAt});
  reserved=true;
  const first=interrupted()||!await aksAllowed()?'blocked':await read('select');
  if(first!=='confirm'&&first!=='pending'){
   // No click when the page, price or login changed before selection.
   if(['unknown','paid','login','locked','blocked'].includes(first)&&(await local.get('aksAttempt')).aksAttempt===attemptedAt)
    await local.remove('aksAttempt');
   return first;
  }
  if(first==='confirm'){
   await sleep(600);
   if(interrupted()||!await aksAllowed())return 'blocked';
   const {aksHistory}=await local.get({aksHistory:[]});
   if(aksToday(aksHistory[0]))return 'observed';
   if(!aksToday(attemptedAt))return 'unconfirmed';
   const sent=await read('confirm');
   if(sent!=='pending')return sent;
  }
  for(let n=0;n<26&&!interrupted();n++){
   await sleep(1000);
   if(interrupted()||!await aksAllowed())break;
   const result=await read('result');
   if(result?.status==='observed'){
    await recordAksSpin(result.label);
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
async function markObservedSpin(sender,label){
 if(sender.frameId!==0||!isRewardsPage(sender.url)||!isRewardsPage(sender.tab?.url)||
    workTabs.has(sender.tab.id)||!await aksAllowed())return false;
 return recordAksSpin(label);
}
// Treat the page as untrusted. No links, contact details, coupon or key strings.
function aksPrizeName(value){
 if(typeof value!=='string'||!value||value.length>100||
    !/^[\p{L}\p{M}\p{N}\p{Sc} .,'’()&+!%–-]+$/u.test(value)||
    /(?:www\.|[a-z]+\.[a-z]{2,}|\b(?:code|key|cl[ée]|token)\b|\b[A-Z0-9]{4,}(?:-[A-Z0-9]{4,}){2,}\b|[0-9]{10,})/i.test(value))return '';
 return value.trim();
}
async function recordAksSpin(label){
 if(!await aksAllowed())return false;
 const now=Date.now();
 const {aksHistory,aksPrizes}=await local.get({aksHistory:[],aksPrizes:[]});
 if(now-aksHistory[0]<3000)return false;
 // Keep numeric timestamps for the existing daily guard and older profiles.
 const history=[now,...aksHistory].slice(0,7);
 const prizes=aksPrizes.filter(item=>history.includes(item.time));
 const name=aksPrizeName(label);
 if(name)prizes.unshift({time:now,label:name});
 await local.set({aksHistory:history,aksPrizes:prizes});
 return true;
}
