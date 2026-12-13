// Keep observed spins separate from confirmed prize labels.
function sameWheelDay(timestamp,now=new Date()){
 return Number.isFinite(timestamp)&&new Date(timestamp).toDateString()===now.toDateString();
}

function wheelView(prefs,busy,now=new Date()){
 const today=timestamp=>sameWheelDay(timestamp,now);
 if(!prefs.enabled.includes('IndieGala'))return {status:'off',action:'home',text:'enable'};
 if(!prefs.wheel)return {status:'off',text:'wheelAuto'};
 if(busy&&prefs.scanStep?.wheelOnly&&prefs.scanStep.shop==='IndieGala')return {status:'checking',text:'claimNowButtonBusy'};
 const {wheelPrize:prize,wheelAttempt:attempt,wheelCheck:check}=prefs;
 if(prize?.confirmed&&today(prize.wonAt))return {status:'won',text:'indieGalaLastPrize',prize};
 const checked=today(check?.time);
 const reason=checked&&({login:'loginLogIn',permission:'access',unknown:'wheelUnknown',cooldown:'wheelNone',
  unconfirmed:'wheelUnconfirmed',spent:'wheelSpent',rejected:'wheelRejected'})[check.status];
 if(attempt?.day===now.toDateString()){
  const current=reason&&check.time>=attempt.time;
  return {status:current?check.status:'unconfirmed',text:current?reason:'wheelUnconfirmed',action:'verify',checkedAt:current?check.time:attempt.time};
 }
 if(reason)return {status:check.status,text:reason,action:'spin',checkedAt:check.time};
 if(today(prize?.wonAt)||!check&&prefs.wheelDay===now.toDateString())return {status:'unconfirmed',text:'wheelUnconfirmed',action:'verify'};
 return {status:'waiting',text:'wheelWaiting',action:'spin'};
}

function aksPrizeAt(prefs,time){
 return prefs.aksPrizes?.find(prize=>prize.time===time)?.label;
}
function wheelEntries(prefs){
 const entries=(prefs.wheelHistory||[]).filter(p=>p.confirmed&&p.label&&Number.isFinite(p.wonAt))
  .map(p=>({shop:'IndieGala',label:p.label,time:p.wonAt}));
 const prize=prefs.wheelPrize;
 if(prize?.confirmed&&prize.label&&Number.isFinite(prize.wonAt)&&!entries.some(e=>e.time===prize.wonAt))
  entries.push({shop:'IndieGala',label:prize.label,time:prize.wonAt});
 for(const stamp of prefs.aksHistory||[]){
  if(Number.isFinite(stamp))entries.push({shop:'Allkeyshop',label:aksPrizeAt(prefs,stamp)||t('aksObserved'),time:stamp});
 }
 if(Number.isFinite(prefs.allkeyshopSpunAt)&&!entries.some(e=>e.shop==='Allkeyshop'&&sameWheelDay(e.time,new Date(prefs.allkeyshopSpunAt))))
  entries.push({shop:'Allkeyshop',label:t('wheelMarked'),time:prefs.allkeyshopSpunAt});
 return entries.sort((a,b)=>b.time-a.time);
}
function renderWheelHistory(prefs){
 const list=$('#wheel-list');
 list.replaceChildren();
 const entries=wheelEntries(prefs);
 if(!entries.length)el(list,'p',t('noSpins'),'wheel-empty');
 for(const entry of entries){
  const row=el(list,'div','','entry');
  if(entry.shop==='IndieGala')logo(row,stores.indexOf('IndieGala'));
  else el(row,'span','AKS','logo aks');
  const details=el(row,'div');
  el(details,'b',entry.label);
  el(details,'small',entry.shop+' · '+date(entry.time)+' · '+time(entry.time));
 }
}

function renderWheels(prefs,busy){
 const view=wheelView(prefs,busy);
 let message=t(view.text);
 if(view.action==='home')message+=' IndieGala';
 if(view.prize)message=t(view.text,{PRIZE:view.prize.label,DATE:time(view.prize.wonAt)});
 if(view.checkedAt)message+=' · '+time(view.checkedAt);
 const indie=$('#indie-status');
 indie.dataset.state=view.status;
 indie.textContent=message;
 $('#indie-card').dataset.scanning=view.status==='checking';
 $('#wheel').setAttribute('aria-label','IndieGala · '+t('wheelAuto'));
 const action=$('#indie-spin');
 action.hidden=!view.action;
 action.dataset.action=view.action||'';
 action.disabled=!!busy;
 action.textContent=t(({home:'enable',spin:'wheelSpin',verify:'refresh'})[view.action]||'wheelSpin');

 const input=$('#allkeyshop');
 input.checked=!!prefs.aksSpin;
 input.disabled=pendingInputs.has(input);
 input.setAttribute('aria-label','Allkeyshop · '+t('aksAuto'));
 const observed=sameWheelDay(prefs.aksHistory?.[0]);
 const marked=sameWheelDay(prefs.allkeyshopSpunAt);
 const check=prefs.aksCheck;
 const scanning=!!(busy&&prefs.scanStep?.wheelOnly&&prefs.scanStep.shop==='Allkeyshop');
 const key=({login:'aksLogin',ready:'aksWaiting',paid:'aksPaid',locked:'aksLocked',
  unknown:'unavailable',blocked:'aksBlocked',unconfirmed:'aksUnconfirmed',observed:'aksObserved'})[check?.status];
 const status=$('#aks-status');
 const current=key&&sameWheelDay(check.time);
 const pending=sameWheelDay(prefs.aksAttempt)&&(!current||check.status==='ready');
 const state=scanning?'checking':observed?'observed':marked?'marked':!input.checked?'off':pending?'unconfirmed':current?check.status:'waiting';
 const text=({checking:'claimNowButtonBusy',observed:'aksObserved',marked:'wheelMarked',off:'aksAuto',waiting:'aksWaiting',unconfirmed:'aksUnconfirmed'})[state]||key;
 const at=observed?prefs.aksHistory[0]:marked?prefs.allkeyshopSpunAt:pending?prefs.aksAttempt:current?check.time:null;
 const prize=state==='observed'&&aksPrizeAt(prefs,at);
 status.textContent=prize?t('indieGalaLastPrize',{PRIZE:prize,DATE:time(at)}):
  t(text)+(at&&!['off','checking'].includes(state)?' · '+time(at):'');
 status.dataset.done=observed;
 status.dataset.state=state;
 $('#aks-card').dataset.scanning=scanning;
 $('#aks-open').hidden=state!=='login';
 const spin=$('#aks-spin');
 spin.hidden=!input.checked||observed||marked||sameWheelDay(prefs.aksAttempt)||state==='login'||state==='paid';
 spin.disabled=!!busy;
 spin.setAttribute('aria-label','Allkeyshop · '+t('wheelSpin'));
 renderWheelHistory(prefs);
}

function bindWheels(){
 bindSwitch($('#allkeyshop'),'aksSpin');
 $('#wheel-back').onclick=$('#wheel-details').onclick=()=>{
  tab(false);
  $('#wheels').scrollIntoView({block:'nearest'});
  $('#wheel-history').focus({preventScroll:true});
 };
 $('#wheel-history').onclick=()=>{
  tab(true);
  $('#wheel-log-title').focus({preventScroll:true});
  $('#wheel-log').scrollIntoView({block:'start'});
 };
 async function check(button,command){
  button.disabled=true;
  try{
   if(!await chrome.runtime.sendMessage(command))toast(t('claimNowButtonBusy'));
  }catch{toast(t('unavailable'))}
  finally{await render()}
 }
 $('#aks-spin').onclick=e=>check(e.currentTarget,'aks-wheel');
 $('#indie-spin').onclick=e=>{
  const button=e.currentTarget;
  if(button.dataset.action==='home'){
   const input=rows[stores.indexOf('IndieGala')].input;
   input.focus({focusVisible:true});input.scrollIntoView({block:'nearest'});
   return;
  }
  return check(button,'indie-wheel');
 };
 // An expanded panel may stay open across midnight.
 function nextDay(){
  const midnight=new Date();midnight.setHours(24,0,0,0);
  setTimeout(()=>{void render();nextDay()},Math.max(1000,midnight-Date.now()+100));
 }
 nextDay();
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void render()});
}
