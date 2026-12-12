// A manual Allkeyshop tick is separate from the store-confirmed IndieGala log.
function sameWheelDay(timestamp,now=new Date()){
 return Number.isFinite(timestamp)&&new Date(timestamp).toDateString()===now.toDateString();
}

function wheelView(prefs,busy,now=new Date()){
 const today=timestamp=>sameWheelDay(timestamp,now);
 if(!prefs.enabled.includes('IndieGala'))return {status:'off',action:'home',text:'enable'};
 if(!prefs.wheel)return {status:'off',action:'settings',text:'enable'};
 if(busy&&prefs.scanStep?.shop==='IndieGala')return {status:'checking',text:'claimNowButtonBusy'};
 const {wheelPrize:prize,wheelAttempt:attempt,wheelCheck:check}=prefs;
 if(prize?.confirmed&&today(prize.wonAt))return {status:'won',text:'indieGalaLastPrize',prize};
 if(attempt?.day===now.toDateString()){
  return {status:'unconfirmed',text:'wheelUnconfirmed',action:attempt.label?'verify':null};
 }
 const checked=today(check?.time);
 const reason=checked&&({login:'loginLogIn',permission:'access',unknown:'wheelUnknown',cooldown:'wheelNone',unconfirmed:'wheelUnconfirmed'})[check.status];
 if(reason)return {status:check.status,text:reason,action:'spin',checkedAt:check.time};
 if(today(prize?.wonAt))return {status:'unconfirmed',text:'wheelUnconfirmed'};
 if(!check&&prefs.wheelDay===now.toDateString())return {status:'unconfirmed',text:'wheelUnconfirmed',action:'spin'};
 return {status:'waiting',text:'wheelWaiting',action:'spin'};
}

function renderWheels(prefs,busy){
 const view=wheelView(prefs,busy);
 const stamp=value=>date(value)+' · '+time(value);
 let message=t(view.text);
 if(view.status==='off')message+=' '+(view.action==='home'?'IndieGala':t('indieGalaWheel'));
 if(view.prize)message=t(view.text,{PRIZE:view.prize.label,DATE:stamp(view.prize.wonAt)});
 if(view.checkedAt)message+=' · '+time(view.checkedAt);
 for(const node of [$('#prize'),$('#indie-status')]){
  node.dataset.state=view.status;
  node.textContent=message;
 }
 $('#prize').hidden=!prefs.wheel;
 const action=$('#indie-spin');
 action.hidden=!view.action;
 action.dataset.action=view.action||'';
 action.disabled=!!busy;
 action.textContent=t(({home:'home',settings:'settingsTab',spin:'wheelSpin',verify:'refresh'})[view.action]||'wheelSpin');
 const log=(prefs.wheelHistory||[]).filter(p=>p.confirmed&&p.label&&p.wonAt).slice(0,7);
 $('#indie-recent').hidden=!log.length;
 const list=$('#indie-recent ul');
 list.replaceChildren();
 for(const prize of log){
  const row=el(list,'li');
  el(row,'span',prize.label);el(row,'time',stamp(prize.wonAt));
 }
 const done=sameWheelDay(prefs.allkeyshopSpunAt);
 const reminder=!!prefs.allkeyshopReminder;
 $('#aks-reminder').checked=reminder;
 $('#aks-done').textContent=t(done?'wheelUndo':'wheelMark');
 $('#aks-status').textContent=done?t('wheelMarked')+' · '+time(prefs.allkeyshopSpunAt):t('wheelManual');
 $('#aks-status').dataset.done=done;
 $('#wheels').dataset.due=reminder&&!done;
 $('#wheels').title=reminder&&!done?'Allkeyshop · '+t('wheelReminder'):t('wheelTitle');
}

function bindWheels(){
 const dialog=$('#wheels-dialog');
 $('#wheels').onclick=$('#wheel-details').onclick=()=>{
  dialog.showModal();
  void render();
 };
 $('#wheels-close').onclick=()=>dialog.close();
 $('#indie-spin').onclick=async e=>{
  const button=e.currentTarget;
  const action=button.dataset.action;
  if(action==='home'||action==='settings'){
   dialog.close();
   tab(false,false,action==='settings');
   const input=action==='home'?rows[stores.indexOf('IndieGala')].input:$('#wheel');
   input.focus({focusVisible:true});input.scrollIntoView({block:'nearest'});
   return;
  }
  if(action!=='spin'&&action!=='verify')return;
  button.disabled=true;
  try{
   const started=await chrome.runtime.sendMessage('indie-wheel');
   await render();
   if(!started)$('#indie-status').textContent=t('claimNowButtonBusy');
  }catch{
   button.disabled=false;
   $('#indie-status').textContent=t('unavailable');
  }
 };
 $('#aks-done').onclick=async()=>{
  const {allkeyshopSpunAt}=await local.get('allkeyshopSpunAt');
  if(sameWheelDay(allkeyshopSpunAt))await local.remove('allkeyshopSpunAt');
  else await local.set({allkeyshopSpunAt:Date.now()});
  await render();
 };
 $('#aks-reminder').onchange=e=>local.set({allkeyshopReminder:e.target.checked});
 // An expanded panel may stay open across midnight.
 function nextDay(){
  const midnight=new Date();midnight.setHours(24,0,0,0);
  setTimeout(()=>{void render();nextDay()},Math.max(1000,midnight-Date.now()+100));
 }
 nextDay();
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void render()});
}
