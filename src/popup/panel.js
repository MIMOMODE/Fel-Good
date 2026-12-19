const $=s=>document.querySelector(s);
const shops=stores;
const numberFor=n=>typeof formatNumber==='function'?formatNumber(n):String(n);
const textFor=(key,fr)=>typeof t==='function'?t(key):fr;
const login=['https://store.steampowered.com/login/','https://www.epicgames.com/id/login?lang=fr&redirectUrl=https%3A%2F%2Fstore.epicgames.com%2Ffr%2F','https://www.gog.com/account','https://freebies.indiegala.com/','https://luna.amazon.com/claims/home',redeemURL,'https://itch.io/login'];
const local=chrome.storage.local;
const rows=[];
let saved=[];
function el(parent,tag,text,cls){
 const e=document.createElement(tag);
 if(text)e.textContent=text;
 if(cls)e.className=cls;
 parent.append(e);return e;
}
function logo(parent,i){
 const icon=el(parent,'div','','logo '+(['steam','epic','gog','indie','prime','ms','itch'][i]||'legacy-logo'));
 icon.setAttribute('aria-hidden','true');
 const content=document.getElementById?.('logo-'+i)?.content;
 if(content)icon.append(content.cloneNode(true));else icon.textContent=i===-1?'LG':'';
}
const pendingInputs=new Set();
async function changeControl(key,on){
 const group=accessGroup[key];
 if(!on||!group)return chrome.runtime.sendMessage({toggle:key,on});
 const id=crypto.randomUUID();
 const request={key,id,time:Date.now(),popup:!$('#expand').hidden,scroll:window.scrollY};
 // Both calls must start inside the same user gesture. Do not await the
 // storage write before opening the prompt, especially in Firefox.
 const remembered=chrome.storage.session.set({['access:'+group]:request});
 let allowed=false;
 try{allowed=await chrome.permissions.request(accessFor(group))}catch{
  // Chrome can reject the request when a shared origin is already granted.
  allowed=await chrome.permissions.contains(accessFor(group)).catch(()=>false);
 }
 await remembered;
 return chrome.runtime.sendMessage({toggle:key,id,on:allowed});
}
function bindSwitch(input,key){
 input.onchange=async()=>{
  if(pendingInputs.has(input))return;
  const on=input.checked;
  pendingInputs.add(input);input.disabled=true;
  try{
   if(!await changeControl(key,on))toast(t('access'));
  }catch{toast(t('unavailable'))}
  finally{
   pendingInputs.delete(input);input.disabled=false;
   await render();
   if(key==='loot')await showSources();
  }
 };
}
let singleRequest=null;
async function claimOnly(button,shop,offer=null){
 if(button.disabled||singleRequest)return;
 button.disabled=true;
 singleRequest=shop;
 clearTimeout(finishTimer);finishTimer=0;
 try{
  if(!await chrome.runtime.sendMessage({claimShop:shop,offer})){
   singleRequest=null;
   toast(t('claimNowButtonBusy'));
  }
 }catch{singleRequest=null;toast(t('unavailable'))}
 finally{await render()}
}
for(const [i,shop] of shops.entries()){
 const row=el($('#shops'),'div','','shop');
 logo(row,i);
 const detail=el(row,'div','','detail');
 el(detail,'b',shop);
 const status=el(detail,'small');
 status.onclick=()=>{if(status.role==='button')openReport(shop)};
 status.onkeydown=e=>{if(['Enter',' '].includes(e.key)&&status.role==='button'){e.preventDefault();status.click()}};
 const a=el(row,'a','Ouvrir ↗');
 a.href=login[i];a.target='_blank';a.rel='noopener noreferrer';
 a.setAttribute('aria-label','Connexion à '+shop);
 const claim=el(row,'button','','claim-one');
 claim.hidden=true;
 claim.onclick=()=>claimOnly(claim,shop);
 const input=el(row,'input');input.type='checkbox';input.role='switch';
 input.setAttribute('aria-label','Activer la collecte sur '+shop);
 bindSwitch(input,shop);
 rows.push({row,status,input,a,claim});
}
const displayLocale=()=>typeof locale!=='function'?'fr-FR':locale()==='ar'?'ar-u-nu-arab':locale();
const time=t=>new Date(t).toLocaleTimeString(displayLocale(),{hour:'2-digit',minute:'2-digit'});
function date(stamp){
 const text=new Date(stamp).toLocaleDateString(displayLocale(),{day:'numeric',month:'short',year:'numeric'});
 return displayLocale().startsWith('ar')?'\u2067'+text+'\u2069':text;
}
const historyStore=$('#history-store');
const categories=['',...shops,'Legacy Games','except-steam'].map(value=>{
 const option=el(historyStore,'option');
 option.value=value;
 return {option,value,label:value==='except-steam'?'Toutes sauf Steam':value||'Toutes les boutiques'};
});
function matchesStore(game,value){
 return value==='except-steam'?game.shop!=='Steam':!value||game.shop===value;
}
function claimedLabel(entries){
 const dlc=entries.filter(g=>g.dlc).length;
 if(!dlc)return countLabel(entries.length);
 return [entries.length>dlc?countLabel(entries.length-dlc):'',t('steamDlcAdded',{COUNT:dlc})].filter(Boolean).join(' · ');
}
let filteredHistory=[],historyLimit=25;
function historyList(){
 const q=$('#search').value.toLocaleLowerCase().trim();
 const list=$('#list');list.replaceChildren();
 const selected=historyStore.value;
 const found=saved.filter(g=>(g.title+' '+g.shop+(g.dlc?' DLC':'')).toLocaleLowerCase().includes(q));
 for(const {option,value,label} of categories){
  option.textContent=(value==='except-steam'?textFor('except',label):value||textFor('all',label))+' ('+numberFor(found.filter(g=>matchesStore(g,value)).length)+')';
 }
 const games=found.filter(g=>matchesStore(g,selected));
 filteredHistory=games;
 $('#export-history').disabled=!games.length;
 $('#more-history').hidden=games.length<=historyLimit;
 $('#matches').textContent=numberFor(games.length)+' / '+numberFor(saved.length);
 $('#reset-history').hidden=!selected&&!q;
 if(!games.length){
  const empty=el(list,'div','','empty');
  const img=el(empty,'img');img.src='../../assets/claw.svg';img.alt='';
  el(empty,'b',saved.length?t('gamesFilterEmpty'):t('empty'));
  el(empty,'p',saved.length?t('clear'):t('welcomeText'));
 }
 const stamp=new Intl.DateTimeFormat(displayLocale(),{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
 for(const g of games.slice(0,historyLimit)){
  const row=el(list,'div','','claim-row');
  logo(row,shops.indexOf(g.shop));
  row.title=g.shop+' · '+g.title;
  el(row,'span',g.shop,'sr');
  el(row,'b',g.title).dir='auto';
  if(g.dlc)el(row,'small','DLC');
  el(row,'time',stamp.format(g.claimed)).dateTime=new Date(g.claimed).toISOString();
 }
}
function tab(history,radar=false,options=false){
 $('#expand').href='panel.html#'+(history?'history':radar?'more':options?'settings':'home');
 $('#options').hidden=!options;
 $('#settings').setAttribute('aria-pressed',options);
 if(typeof window!=='undefined')window.scrollTo(0,0);
 $('#radar').hidden=!radar;
 $('#more').setAttribute('aria-pressed',radar);
 $('#library').hidden=!history;$('#collect').hidden=history||radar||options;
 $('#home').setAttribute('aria-pressed',!history&&!radar&&!options);$('#history').setAttribute('aria-pressed',history);
 if(history)historyList();
}
let previousStep,finishTimer,renderID=0;
function scanState(state,label,step){
 const button=$('#scan'),meter=$('#meter');
 button.dataset.state=state;
 $('#cancel').hidden=state!=='busy';
 $('#cancel').disabled=false;
 button.disabled=state==='busy'||state==='off';
 button.setAttribute('aria-busy',String(state==='busy'));
 $('#collect').dataset.state=state;
 $('#scan span').textContent=label;
 $('#fraction').textContent=step?numberFor(step.index+1)+' / '+numberFor(step.total):'';
 meter.max=step?.total||1;
 meter.value=step?.index??0;
}
function showScan(data,busy,active){
 const step=busy?data.scanStep:null;
 if(busy){
  previousStep=data.running;
  if(data.cancelling===data.running){
   scanState('busy',textFor('cancelled','Arrêt en cours…'));
   $('#cancel').disabled=true;
   return;
  }
  scanState('busy',step?(step.keys?textFor('igScan','Clés Steam'):step.wheelOnly?textFor('wheelTitle','Roues'):textFor('scheduleCheckLabel','Vérification'))+' · '+step.shop:textFor('claimNowButtonBusy','Recherche…'),step);
 }else if(!active.length){
  scanState('off',textFor('paused','Collecte en pause'));
 }else if(data.scanResult?.only){
  // The status belongs to the selected row. Keep the full-claim button explicit.
  previousStep=null;
  scanState('idle',textFor('claimAll','Tout récupérer'));
 }else if(previousStep&&data.scanResult?.started===previousStep){
  const result=data.scanResult.result;
  const added=saved.filter(g=>g.claimed>=previousStep);
  const summary=added.length?claimedLabel(added):t('done');
  scanState(result,result==='cancelled'?t('cancelled'):result==='error'?t('healthUnfinished'):result==='warning'?(added.length?summary+' · ':'')+t('healthAction'):summary);
  previousStep=null;
  clearTimeout(finishTimer);
  finishTimer=setTimeout(()=>{finishTimer=0;render()},2700);
 }else if(!finishTimer)scanState('idle',textFor('claimAll','Tout récupérer'));
}
async function render(){
 const id=++renderID;
 const [data,alarm]=await Promise.all([local.get(null),chrome.alarms.get('prise')]);
 if(id!==renderID)return;
 if(typeof initLanguage==='function')initLanguage(data.language);
 $('body').dataset.theme=data.theme==='light'?'light':'dark';
 $('#theme').setAttribute('aria-pressed',data.theme==='light');
 const active=data.enabled??defaults.enabled;
 const oldSaved=saved;
 const history=await readHistory(data);
 if(id!==renderID)return;
 saved=history;
 const busy=data.running&&Date.now()-(data.scanStep?.time||data.running)<1200000;
 $('#hours').value=data.hours??6;
 $('#count').textContent=numberFor(saved.length);
 showScan(data,busy,data.aksSpin?[...active,'Allkeyshop']:active);
 for(const [i,shop] of shops.entries()){
  const {input,status,row,claim}=rows[i];input.checked=active.includes(shop);
  const scanning=input.checked&&busy&&!data.scanStep?.wheelOnly&&data.scanStep?.shop===shop;
  row.dataset.scanning=!!scanning;
  claim.hidden=!input.checked||shop==='Microsoft'&&!active.includes('Prime Gaming');
  claim.disabled=!!busy||pendingInputs.has(input);
  claim.textContent=textFor('claimNowButton','Récupérer');
  claim.setAttribute('aria-label',claim.textContent+' · '+shop);
  claim.setAttribute('aria-busy',String(!!scanning));
  const hint=['','','','Jeux gratuits','Prime existant requis','Codes Prime uniquement','Jeux gratuits'][i];
  status.textContent=shop==='Microsoft'?(input.checked&&!active.includes('Prime Gaming')?'Activez aussi Prime Gaming':hint):input.checked?data[shop]?.text||'En attente':hint||'Désactivée';
  const session=input.checked?currentSession(data,shop):null;
  const a=rows[i].a;
  a.textContent=session===true?'Connecté ✓':session===false?'Connexion ↗':'Ouvrir ↗';
  a.href=session===false?login[i]:storePages[shop];
  a.classList.toggle('connected',session===true);
  a.setAttribute('aria-label',session===true?'Connecté à '+shop+', ouvrir la boutique':'Ouvrir '+shop);
  if(input.checked){
   if(session===true&&status.textContent==='Connexion requise')status.textContent='Prêt pour la collecte';
   if(session===false)status.textContent='Connexion requise';
   if(session===null&&status.textContent==='Connexion requise')status.textContent='Session à vérifier';
  }
  if(scanning&&data[shop]?.text!=='Vérification requise en boutique'&&!data[shop]?.text?.startsWith('Vérification ·'))status.textContent='Vérification en cours…';
  status.title=status.textContent;
  status.className=/requise|impossible|vérifier/.test(status.textContent)?'warn':'';
 }
 if(typeof renderControls==='function')await renderControls(data,alarm,busy,active,id);
 if(!$('#library').hidden&&(oldSaved.length!==saved.length||saved.some((g,i)=>g.claimed!==oldSaved[i].claimed)))historyList();
}
$('#check-startup').onchange=async e=>{
 const input=e.target;input.disabled=true;
 try{await local.set({checkOnStartup:input.checked});await render()}
 finally{input.disabled=false}
};
let resetting=false,sessionEpoch=0;
const resetDialog=$('#reset-dialog'),back=$('#reset-back'),confirmReset=$('#reset-confirm'),resetMessage=$('#reset-message');
$('#reset-data').onclick=()=>{
 resetMessage.hidden=true;
 resetDialog.showModal();
};
back.onclick=()=>resetDialog.close();
resetDialog.oncancel=e=>{if(resetting)e.preventDefault()};
confirmReset.onclick=async()=>{
 if(resetting)return;
 resetting=true;sessionEpoch++;
 back.disabled=confirmReset.disabled=true;
 resetMessage.hidden=false;
 resetMessage.textContent=t('reset')+'…';
 try{
  if(!await chrome.runtime.sendMessage('reset-data'))throw Error();
  location.reload();
 }catch{
  resetMessage.textContent=t('unavailable')+' · '+t('healthRetry');
  resetting=false;
  back.disabled=confirmReset.disabled=false;
 }
};
$('#hours').onchange=e=>local.set({hours:Number(e.target.value)});
$('#home').onclick=()=>tab(false);
$('#history').onclick=()=>tab(true);
function filterHistory(){
 historyLimit=25;
 $('#list').scrollTop=0;
 historyList();
}
$('#more-history').onclick=()=>{historyLimit+=25;historyList()};
function downloadText(name,type,content){
 const url=URL.createObjectURL(new Blob([content],{type}));
 const link=document.createElement('a');link.download=name;link.href=url;
 document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1500);
}
$('#export-history').onclick=()=>{
 if(filteredHistory.length)downloadText('Fel-Good-'+new Date().toISOString().slice(0,10)+'.csv','text/csv;charset=utf-8',historyCsv(filteredHistory));
};
historyStore.onchange=filterHistory;
$('#search').oninput=filterHistory;
$('#reset-history').onclick=()=>{
 historyStore.value='';
 $('#search').value='';
 filterHistory();
 historyStore.focus();
};
$('#theme').onclick=async()=>{
 const theme=$('body').dataset.theme==='light'?'dark':'light';
 $('body').dataset.theme=theme;
 await local.set({theme});
};
$('#cancel').onclick=async()=>{
 const cancel=$('#cancel');
 cancel.disabled=true;
 try{
  const {running}=await local.get('running');
  if(running&&(!previousStep||previousStep===running))await chrome.runtime.sendMessage({cancel:running});
 }finally{await render()}
};
$('#scan').onclick=async()=>{
 clearTimeout(finishTimer);finishTimer=0;
 scanState('busy',t('claimNowButtonBusy'));
 try{if(!await chrome.runtime.sendMessage('scan'))toast(t('claimNowButtonBusy'));await render()}
 catch{scanState('error',t('healthRetry'))}
};
let renderTimer;
local.onChanged.addListener(changes=>{
 clearTimeout(renderTimer);
 if(changes.scanResult?.newValue&&singleRequest){
  const shop=singleRequest;singleRequest=null;
  if(!$('#radar').hidden)void local.get(shop).then(data=>{
   const message=data[shop]?.text;
   toast(shop+' · '+(changes.scanResult.newValue.result==='cancelled'?t('cancelled'):message?localizedStatus(message):t('done')));
  });
 }
 if(changes.running||changes.scanStep||changes.cancelling)void render();else renderTimer=setTimeout(render,90);
 if(changes.enabled){
  const {newValue,oldValue}=changes.enabled;
  const added=(newValue??defaults.enabled).filter(shop=>!(oldValue??defaults.enabled).includes(shop));
  if(added.length)void refreshSessions(added);
 }
 if((changes.enabled||changes.loot||changes.extraFeeds||changes.discovery||changes.language||changes.epicCountry||changes.lastEpicCountry||changes['catalog:Epic Games']||changes['Epic Games'])&&!$('#radar').hidden)showSources();
});
tab(false);refreshSessions();
$('#more').onclick=()=>{tab(false,true);showSources();render()};
async function showSources(){
 const {extraFeeds,loot,discovery,enabled,epicCountry,lastEpicCountry,'catalog:Epic Games':catalog,'Epic Games':epic}=await local.get({epicCountry:null,lastEpicCountry:null,'catalog:Epic Games':null,'Epic Games':null,extraFeeds:true,loot:false,discovery:null,enabled:defaults.enabled});
 $('#extended').checked=extraFeeds;
 $('#loot').checked=extraFeeds&&loot;
 $('#loot').disabled=!extraFeeds||pendingInputs.has($('#loot'));
 $('#refresh-feeds').disabled=!extraFeeds;
 const list=$('#leads');list.replaceChildren();
 const country=effectiveEpicCountry({epicCountry,lastEpicCountry});
 const games=extraFeeds&&discovery?discovery.games.filter(g=>enabled.includes(g.shop)&&g.end>Date.now()&&
  (g.shop!=='Epic Games'||country&&g.region===country)):[];
 $('#source-state').textContent=!extraFeeds?t('off'):!discovery?t('waiting'):numberFor(games.length)+' · '+time(discovery.time)+(discovery.failed.length?' · '+t('unavailable')+' '+discovery.failed.join(', '):'');
 const issues=enabled.includes('Epic Games')&&(!catalog?.country||catalog.country===country)?epic?.issues||[]:[];
 for(const g of issues){
  if(!/^[\w-]+$/.test(g.key))continue;
  const item=el(list,'div','','offer');
  const a=el(item,'a',g.title+' ↗');
  a.href=storeOf(g.url)==='Epic Games'?g.url:'https://store.epicgames.com/fr/p/'+g.key;a.target='_blank';a.rel='noopener noreferrer';
  el(item,'small','Epic Games · '+issueText(g),'warn');
 }
 for(const g of games){
  if(g.shop==='Epic Games'&&issues.some(i=>i.key===g.key))continue;
  const item=el(list,'div','','offer');
  const a=el(item,'a',g.title+' ↗');a.href=g.url;a.target='_blank';a.rel='noreferrer';
  el(item,'small',g.shop+' · '+g.source+' · '+date(g.end));
 }
}
async function loadSources(){
 $('#source-state').textContent=t('claimNowButtonBusy');
 const btn=$('#refresh-feeds');
 btn.disabled=true;btn.setAttribute('aria-busy','true');
 try{await chrome.runtime.sendMessage('feeds')}
 finally{btn.setAttribute('aria-busy','false');await showSources()}
}
$('#refresh-feeds').onclick=loadSources;
$('#extended').onchange=async e=>{
 const extraFeeds=e.target.checked;
 await local.set({extraFeeds,discovery:null});
 if(extraFeeds)await loadSources();else await showSources();
};
bindSwitch($('#loot'),'loot');
$('#load').onclick=()=>loadOffers();
async function loadOffers(resume=false){
 const list=$('#offers');list.replaceChildren();
 const load=$('#load');load.disabled=true;
 try{
  if(!(resume?await chrome.permissions.contains(accessFor('Radar')):await changeControl('radar',true))){el(list,'p',t('access'));return}
  const r=await fetch('https://www.gamerpower.com/api/giveaways?type=game',{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error();
  const feed=r.status===204?[]:await r.json();
  const offers=radarGames(feed);
  if(!offers.length)el(list,'p',t('gamesEmpty'));
  for(const item of offers){
   const row=el(list,'div','','offer');
   const a=el(row,'a',item.title+' ↗');a.href=item.gamerpower_url;a.target='_blank';a.rel='noopener noreferrer';
   el(row,'small',item.platforms);
  }
 }catch{el(list,'p',t('healthNetwork'))}
 finally{load.disabled=false}
}

async function refreshSessions(requested=shops){
 if(resetting)return;
 const epoch=sessionEpoch;
 const started=Date.now();
 const snapshot=await local.get({...defaults,...Object.fromEntries(shops.map(s=>[sessionKey(s),null]))});
 const {enabled}=snapshot;
 const tabs=await chrome.tabs.query({url:stores.flatMap(s=>optional[s]?accessFor(s).origins:[new URL(storePages[s]).origin+'/*'])}).catch(()=>[]);
 tabs.sort((a,b)=>Number(!!b.active)-Number(!!a.active)||(b.lastAccessed||0)-(a.lastAccessed||0));
 await Promise.all(requested.map(async shop=>{
  if(!enabled.includes(shop))return;
  try{
   if(optional[shop]&&!await chrome.permissions.contains(accessFor(shop))){
    await local.remove(sessionKey(shop));return;
   }
   let answer=null;
   const tab=shop!=='GOG'&&tabs.find(t=>!t.discarded&&storeOf(t.url)===shop);
   if(tab)answer=await probeTab(shop,tab).catch(()=>null);
   if(answer===null&&!tabs.some(t=>storeOf(t.url)===shop)&&snapshot[sessionKey(shop)]?.connected&&started-snapshot[sessionKey(shop)].time<60000)return;
   if(shop==='Steam'&&answer!==true)answer=await checkSteamSession();
   else if(answer===null)answer=await publicHeaderSession(shop);
   if(epoch===sessionEpoch){
    await recordSession(shop,answer,started);
    if(shop==='Epic Games'&&answer===true)await captureEpicCountry(tab);
   }
  }catch{/* An unreachable store gives no evidence of logout. */}
 }));
}
