const $=s=>document.querySelector(s);
const shops=stores;
const textFor=(key,fr)=>typeof t==='function'?t(key):fr;
const login=['https://store.steampowered.com/login/','https://www.epicgames.com/id/login?lang=fr&redirectUrl=https%3A%2F%2Fstore.epicgames.com%2Ffr%2F','https://www.gog.com/account','https://freebies.indiegala.com/','https://luna.amazon.com/claims/home',redeemURL];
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
 const icon=el(parent,'div','','logo '+(['steam','epic','gog','indie','prime','ms'][i]||'legacy-logo'));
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
 try{allowed=await chrome.permissions.request(accessFor(group))}catch{}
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
 const input=el(row,'input');input.type='checkbox';input.role='switch';
 input.setAttribute('aria-label','Activer la collecte sur '+shop);
 bindSwitch(input,shop);
 rows.push({row,status,input,a});
}
const time=t=>new Date(t).toLocaleTimeString(typeof locale==='function'?locale():'fr-FR',{hour:'2-digit',minute:'2-digit'});
const date=t=>new Date(t).toLocaleDateString(typeof locale==='function'?locale():'fr-FR',{day:'numeric',month:'short',year:'numeric'});
const historyStore=$('#history-store');
const categories=['',...shops,'Legacy Games','except-steam'].map(value=>{
 const option=el(historyStore,'option');
 option.value=value;
 return {option,value,label:value==='except-steam'?'Toutes sauf Steam':value||'Toutes les boutiques'};
});
function matchesStore(game,value){
 return value==='except-steam'?game.shop!=='Steam':!value||game.shop===value;
}
function historyList(){
 const q=$('#search').value.toLocaleLowerCase().trim();
 const list=$('#list');list.replaceChildren();
 const selected=historyStore.value;
 const found=saved.filter(g=>(g.title+' '+g.shop).toLocaleLowerCase().includes(q));
 for(const {option,value,label} of categories){
  option.textContent=(value==='except-steam'?textFor('except',label):value||textFor('all',label))+' ('+found.filter(g=>matchesStore(g,value)).length+')';
 }
 const games=found.filter(g=>matchesStore(g,selected));
 $('#matches').textContent=games.length+' / '+saved.length;
 $('#reset-history').hidden=!selected&&!q;
 if(!games.length){
  const empty=el(list,'div','','empty');
  const img=el(empty,'img');img.src='../../assets/claw.svg';img.alt='';
  el(empty,'b',saved.length?t('gamesFilterEmpty'):t('empty'));
  el(empty,'p',saved.length?t('clear'):t('welcomeText'));
 }
 for(const g of games){
  const row=el(list,'div','','entry');
  logo(row,shops.indexOf(g.shop));
  const detail=el(row,'div');
  el(detail,'b',g.title);
  el(detail,'small',g.shop+' · '+date(g.claimed)+' · '+time(g.claimed));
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
 $('#fraction').textContent=step?(step.index+1)+' / '+step.total:'';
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
  scanState('busy',step?textFor('scheduleCheckLabel','Vérification')+' · '+step.shop:textFor('claimNowButtonBusy','Recherche…'),step);
 }else if(!active.length){
  scanState('off',textFor('paused','Collecte en pause'));
 }else if(previousStep&&data.scanResult?.started===previousStep){
  const result=data.scanResult.result;
  const added=saved.filter(g=>g.claimed>=previousStep).length;
  const summary=added?countLabel(added):t('done');
  scanState(result,result==='cancelled'?t('cancelled'):result==='error'?t('healthUnfinished'):result==='warning'?(added?summary+' · ':'')+t('healthAction'):summary);
  previousStep=null;
  clearTimeout(finishTimer);
  finishTimer=setTimeout(()=>{finishTimer=0;render()},2700);
 }else if(!finishTimer)scanState('idle',textFor('claimNowButton','Récupérer maintenant'));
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
 saved=Object.entries(data).filter(([k])=>k.startsWith('jeu:')).map(([,v])=>v).sort((a,b)=>b.claimed-a.claimed);
 const busy=data.running&&Date.now()-(data.scanStep?.time||data.running)<1200000;
 $('#hours').value=data.hours??6;
 $('#count').textContent=saved.length;
 showScan(data,busy,active);
 for(const [i,shop] of shops.entries()){
  const {input,status,row}=rows[i];input.checked=active.includes(shop);
  const scanning=input.checked&&busy&&data.scanStep?.shop===shop;
  row.dataset.scanning=!!scanning;
  const hint=['','','','Jeux gratuits','Prime existant requis','Codes Prime uniquement'][i];
  status.textContent=shop==='Microsoft'?(input.checked&&!active.includes('Prime Gaming')?'Activez aussi Prime Gaming':hint):input.checked?data[shop]?.text||'En attente':hint||'Désactivée';
  const session=input.checked?currentSession(data,shop):null;
  const a=rows[i].a;
  a.textContent=session===true?'Connecté ✓':session===false?'Connexion ↗':'Ouvrir ↗';
  a.href=session===true?storePages[shop]:login[i];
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
 $('#list').scrollTop=0;
 historyList();
}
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
 if(changes.running||changes.scanStep||changes.cancelling)void render();else renderTimer=setTimeout(render,90);
 if(changes.enabled){
  const {newValue,oldValue}=changes.enabled;
  const added=(newValue??defaults.enabled).filter(shop=>!(oldValue??defaults.enabled).includes(shop));
  if(added.length)void refreshSessions(added);
 }
 if((changes.enabled||changes.loot||changes.extraFeeds||changes.discovery||changes.language||changes['Epic Games'])&&!$('#radar').hidden)showSources();
});
tab(false);refreshSessions();
$('#more').onclick=()=>{tab(false,true);showSources();render()};
async function showSources(){
 const {extraFeeds,loot,discovery,enabled,'Epic Games':epic}=await local.get({'Epic Games':null,extraFeeds:true,loot:false,discovery:null,enabled:defaults.enabled});
 $('#extended').checked=extraFeeds;
 $('#loot').checked=extraFeeds&&loot;
 $('#loot').disabled=!extraFeeds||pendingInputs.has($('#loot'));
 $('#refresh-feeds').disabled=!extraFeeds;
 const list=$('#leads');list.replaceChildren();
 const games=extraFeeds&&discovery?discovery.games.filter(g=>enabled.includes(g.shop)&&g.end>Date.now()):[];
 $('#source-state').textContent=!extraFeeds?t('off'):!discovery?t('waiting'):games.length+' · '+time(discovery.time)+(discovery.failed.length?' · '+t('unavailable')+' '+discovery.failed.join(', '):'');
 const issues=enabled.includes('Epic Games')?epic?.issues||[]:[];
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

// Never insert a store response into an extension document. Inspect only
// identifiers and classes in static tags, ignoring scripts and event attributes.
function headerSessionFromText(shop,html){
 const markup=html.replace(/<!--[\s\S]*?-->|<(script|style|textarea|title)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
 let header=false,login=false,user=false;
 for(const [tag] of markup.matchAll(/<[a-z][\w:-]*(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi)){
  const attrs=Object.create(null);
  for(const [,name,double,single,bare] of tag.matchAll(/\s+([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)){
   attrs[name.toLowerCase()]=double??single??bare;
  }
  const classes=(attrs.class||'').split(/\s+/);
  if(shop==='Steam'){
   if(attrs.id==='account_pulldown')return true;
   if(attrs.id==='global_actions')header=true;
   if(header&&/^<a\b/i.test(tag)){
    if(/^(?:https:\/\/store\.steampowered\.com)?\/login(?:[/?#]|$)/i.test(attrs.href))login=true;
   }
   if(header&&attrs.id==='global_header_menu')break;
  }else if(shop==='IndieGala'){
   if(classes.includes('header-top-user'))user=true;
   if(classes.includes('header-top-notlogged'))return false;
  }
 }
 if(shop==='Steam')return login?false:null;
 return user?true:null;
}
async function publicHeaderSession(shop){
 const url={
  Steam:'https://store.steampowered.com/search/?maxprice=free&specials=1',
  GOG:'https://www.gog.com/userData.json',
  IndieGala:storePages.IndieGala
 }[shop];
 if(!url)return null;
 const response=await fetch(url,{credentials:'include',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5500)});
 if(!response.ok)return null;
 if(shop==='GOG')return (await response.json()).isLoggedIn;
 if(shop!=='Steam'||!response.body?.getReader)return headerSessionFromText(shop,await response.text());
 const reader=response.body.getReader(),decoder=new TextDecoder();
 let html='';
 try{
  while(html.length<262144){
   const {done,value}=await reader.read();
   if(done)break;
   html+=decoder.decode(value,{stream:true});
   if(html.includes('id="global_actions"')&&(html.includes('id="language_pulldown"')||html.includes('id="account_pulldown"')))break;
  }
 }finally{void reader.cancel().catch(()=>{})}
 return headerSessionFromText(shop,html);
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
   if(shop!=='GOG'){
    const tab=tabs.find(t=>!t.discarded&&storeOf(t.url)===shop);
    if(tab)answer=await probeTab(shop,tab).catch(()=>null);
   }
   if(answer===null&&!tabs.some(t=>storeOf(t.url)===shop)&&snapshot[sessionKey(shop)]?.connected&&started-snapshot[sessionKey(shop)].time<60000)return;
   if(answer===null)answer=await publicHeaderSession(shop);
   if(epoch===sessionEpoch)await recordSession(shop,answer,started);
  }catch{/* An unreachable store gives no evidence of logout. */}
 }));
}
