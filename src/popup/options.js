// Fel Good • popup settings, catalogue and local diagnostics.
const sourcesOnly=stores.filter(s=>s!=='Microsoft');
let toastTimer,initialized=false;
function toast(message){
 const node=$('#toast');
 node.textContent=message;node.hidden=false;
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.hidden=true,3800);
}
function fillSelect(selector,entries){
 const select=$(selector);
 select.replaceChildren(...entries.map(([value,text])=>new Option(text,value)));
}
const sections=[...document.querySelectorAll('.store-options[data-shop]')].map(section=>{
 const shop=section.dataset.shop;
 const button=el(section,'button','','manage-shop');
 const link=el(button,'span');
 button.onclick=()=>{
  tab(false);
  const input=rows[stores.indexOf(shop)].input;
  input.focus({focusVisible:true});
  input.closest('.shop').scrollIntoView({block:'nearest'});
 };
 return {section,shop,button,link};
});
for(const key of primeOptions){
 const label=el($('#destinations'),'label');
 el(label,'span',targetNames[key]);
 const input=el(label,'input');input.type='checkbox';input.id='prime-'+key;
 bindSwitch(input,input.id);
}
for(const key of Object.keys(flagStore))bindSwitch($('#'+key),key);
bindSwitch($('#notify'),'notify');
const tagControls=Object.entries(steamTags).sort((a,b)=>a[1].localeCompare(b[1])).map(([id,name])=>{
 const label=el($('#steam-tags'),'label');
 const title=el(label,'span',name);
 const input=el(label,'input');
 input.type='checkbox';
 input.onchange=()=>local.set({steamSkipTags:tagControls.filter(x=>x.input.checked).map(x=>x.id)});
 return {input,title,id:Number(id)};
});
$('#language').onchange=async e=>{
 await local.set({language:e.target.value});
 await render();
};
$('#legacyEmail').oninput=e=>{
 const value=e.target.value.trim();
 local.set({legacyEmail:validEmail(value)?value:''});
 $('#email-note').textContent=t(value&&!validEmail(value)?'legacyEmailInvalid':'legacyEmailHint');
};
$('#epicCountry').onchange=async e=>{
 const epicCountry=epicCountryCode(e.target.value);
 await local.set({epicCountry,'catalog:Epic Games':null,'Epic Games':null});
};
$('#steamMinimum').onchange=e=>local.set({steamMinimum:Number(e.target.value)||null});
$('#settings').onclick=()=>{tab(false,false,$('#options').hidden);render()};
$('#options-done').onclick=()=>tab(false);
$('#daily-hour').onchange=e=>local.set({dailyHour:e.target.value===''?null:Number(e.target.value)});
$('#mode').onclick=async()=>{
 const {autoClaim}=await local.get(defaults);
 await local.set({autoClaim:!autoClaim});
};
$('#got-it').onclick=()=>local.remove('welcome');
$('#catalog-store').onchange=e=>local.set({catalogStore:e.target.value});
$('#upcoming').ontoggle=()=>{
 if(!$('#radar').hidden&&!$('#upcoming').hidden)local.set({showFuture:$('#upcoming').open});
};
$('#catalog-refresh').onclick=async()=>{
 $('#catalog-refresh').disabled=true;
 try{if(!await chrome.runtime.sendMessage('catalog'))toast(t('claimNowButtonBusy'))}
 catch{toast(t('healthNetwork'))}
 finally{await render()}
};
if($('#update'))bindUpdates();
bindWheels();
$('#report').onclick=()=>openReport();
$('#close-report').onclick=()=>$('#diagnostic').close();
function initLanguage(value){
 const selected=Object.hasOwn(languages,value)?value:'fr';
 if(initialized&&selected===language)return;
 initialized=true;
 setDocumentLanguage(selected);
 for(const item of document.querySelectorAll('[data-t]'))item.textContent=t(item.dataset.t);
 for(const id of ['theme','settings','expand','daily-hour','language','catalog-store','search','history-store','mode']){
  const label=t(({'daily-hour':'scheduleHourTooltip','catalog-store':'platformFilterLabel','history-store':'platformFilterLabel',mode:'autoClaimSwitch'})[id]||id);
  $('#'+id).setAttribute('aria-label',label);
  $('#'+id).title=label;
 }
 $('nav').setAttribute('aria-label',t('tabsLabel'));
 $('#home').textContent=t('home');
 $('#more').textContent=$('#radar h1').lastChild.textContent=language==='ar'?t('radarTab'):'Radar';
 $('#history-store').setAttribute('aria-label',t('platformFilterLabel'));
 $('#history-store').title=t('platformFilterLabel');
 $('#legacyEmail').placeholder=t('legacyEmailPlaceholder');
 const helpPage=language==='ar'?'help-ar.html':'../../docs/LISEZ-MOI.txt';
 $('#collect footer a').href=helpPage;
 if($('#update-help'))$('#update-help').href=helpPage;
 $('#history').firstChild.textContent=t('history')+' ';
 $('#search').placeholder=t('search');
 $('#reset-history').textContent=t('clear');
 $('#cancel').textContent=$('#reset-back').textContent=t('cancel');
 $('#reset-confirm').textContent=t('erase');
 $('#reset-title').textContent=t('reset')+' · Fel Good';
 $('#reset-copy').textContent=t('resetBody');
 $('#collect footer a').textContent=t('help');
 $('#hours').previousElementSibling.textContent=t('scheduleCheckLabel');
 $('#startup-note').textContent=t('frequencyBrowserStart');
 $('#other summary').textContent=t('others');
 $('#other p').textContent=t('manual');
 $('#load').textContent='GamerPower';
 $('#extended').parentElement.querySelector('small').textContent=t('autoClaimSwitch');
 $('#loot').parentElement.querySelector('small').textContent='Steam · Epic Games';
 $('#refresh-feeds').textContent=t('refresh');
 fillSelect('#language',Object.entries(languages));
 $('#language').value=language;
 fillSelect('#hours',[[0,t('frequencyBrowserStart')],[1,t('frequencyHourly')],[6,t('frequencyEvery6Hours')],[12,t('frequencyEvery12Hours')],[24,t('frequencyDaily')]]);
 fillSelect('#daily-hour',[['',t('scheduleAnyTime')],...Array.from({length:24},(_,n)=>[n,language==='ar'?formatNumber(n).padStart(2,'٠')+':٠٠':String(n).padStart(2,'0')+':00'])]);
 fillSelect('#catalog-store',[['',t('all')],...sourcesOnly.map(shop=>[shop,shop])]);
 fillSelect('#steamMinimum',[['',t('steamMinRatingAny')],...[90,80,70,60,50,40,20].map(n=>[n,t('steamMinRatingOption',{PERCENT:n,RATING:t('steamRating'+(n>=80?'VeryPositive':n>=70?'MostlyPositive':n>=40?'Mixed':'MostlyNegative'))})])]);
}
function renderEpicMarket(data,active,busy){
 const select=$('#epicCountry');
 const selected=epicCountryCode(data.epicCountry);
 const auto=automaticEpicCountry(data);
 const key=language+'|'+auto;
 if(select.dataset.options!==key){
  const labels=new Intl.DisplayNames([locale()],{type:'region'});
  const choices=epicCountries.map(code=>[code,labels.of(code)+' ('+code+')']);
  choices.sort((a,b)=>a[1].localeCompare(b[1],locale()));
  fillSelect('#epicCountry',[['',t('epicMarketAuto')+(auto?' · '+labels.of(auto)+' ('+auto+')':'')],...choices]);
  select.dataset.options=key;
 }
 select.value=selected||'';
 select.disabled=!!busy||!active.includes('Epic Games');
}
function localizedStatus(text){
 if(text==='Vérification partielle · itch.io')return t('itchIncomplete');
 if(language==='fr')return text;
 if(text==='Session à vérifier')return t('sessionUnknown');
 const mixed=text.match(/^(\d+ à vérifier en boutique) · (.+)$/);
 if(mixed)return localizedStatus(mixed[1])+' · '+localizedStatus(mixed[2]);
 if(text==='Pays de la boutique à vérifier')return t('epicMarketUnknown');
 if(text==='Jeu de base manquant')return t('steamBaseMissing');
 if(text==='Vérification de la bibliothèque impossible')return t('steamLibraryUnknown');
 if(text.includes('DLC ajoutés · ')){
  const [games,dlc]=text.split('DLC ajoutés · ');
  return (games?countLabel(parseInt(games,10))+' · ':'')+t('steamDlcAdded',{COUNT:dlc});
 }
 const first=text.match(/^\d+/)?.[0];
 if(text.startsWith('Vérification · '))return t('scheduleCheckLabel')+' · '+text.slice(15);
 if(/jeu[x]? ajouté/.test(text)&&!/vérifier/.test(text))return countLabel(Number(first));
 const pair=[
  [/Aucune offre sélectionnée/,'gamesFilterEmpty'],[/Aucune offre/,'gamesEmpty'],[/Déjà/,'gameInLibrary'],
  [/Connexion requise/,'loginLogIn'],[/Prêt/,'ready'],[/Abonnement Prime|Prime existant/,'primeNoMembership'],
  [/Acti.*Prime/,'enable'],[/Autorisation/,'access'],[/Format/,'healthChanged'],[/Accès impossible/,'healthNetwork'],
  [/exclu.*filtres/,'filteredGames'],[/exclu/,'filtered'],[/vérifier|Vérification requise/,'healthAction'],[/annulée/,'cancelled'],
  [/en cours/,'claimNowButtonBusy'],[/Désactivée/,'off'],[/Jeux gratuits/,'freeGamesTab'],[/Codes Prime/,'codes']
 ].find(([re])=>re.test(text));
 return (first?formatNumber(first)+' · ':'')+t(pair?.[1]||'waiting')+(pair?.[1]==='enable'?' Prime Gaming':'');
}
async function renderControls(data,alarm,busy,active,id){
 const prefs={...defaults,...data};
 const hasTasks=active.length>0||prefs.aksSpin;
 const on=prefs.autoClaim&&hasTasks;
 $('#mode').setAttribute('aria-checked',prefs.autoClaim);
 $('#mode').disabled=!hasTasks||!!busy;
 $('#mode').dataset.off=!on;
 $('#mode').textContent=busy?t('claimNowButtonBusy'):on?t('autoClaimSwitch'):t('paused');
 $('#library h1').lastChild.textContent=t(saved.some(g=>g.dlc)?'gamesAndDlc':'claimedGames');
 $('#headline').textContent=saved.length?claimedLabel(saved):t('freeGamesTab');
 $('#next').textContent=!hasTasks?t('choose'):!on?t('claimNowButton')+' · '+t('ready'):prefs.firstAt>Date.now()?t('welcomeFirstClaimAt',{TIME:time(prefs.firstAt)}):
   prefs.hours===0?t('frequencyBrowserStart'):alarm?t('next')+' · '+time(alarm.scheduledTime):t('waiting');
 $('#last').textContent=data.lastCheck?t('last')+' · '+time(data.lastCheck):t('first');
 $('#last').title=data.lastCheck?date(data.lastCheck):'';
 $('#daily-hour').hidden=prefs.hours!==24;
 $('#daily-hour').value=prefs.dailyHour??'';
 $('#check-startup').checked=prefs.hours===0||prefs.checkOnStartup;
 $('#check-startup').disabled=prefs.hours===0;
 $('#startup-note').textContent=t('frequencyBrowserStart');
 $('#onboarding').hidden=!data.welcome;
 $('#onboarding b').textContent=t('welcomeTitle');
 $('#onboarding p').textContent=t('welcomeText');
 $('#got-it').textContent=t('welcomeGotIt');
 for(const [i,shop] of stores.entries()){
  const {input,status,a}=rows[i];
  const signed=currentSession(data,shop);
  input.setAttribute('aria-label',t('enable')+' '+shop);
  a.textContent=input.checked&&signed===true?t('loginLoggedIn')+' ✓':input.checked&&signed===false?t('loginLogIn')+' ↗':t('open')+' ↗';
  a.setAttribute('aria-label',a.textContent+' '+shop);
  const retryAt=data[shop]?.health?.retryAt;
  const deferred=status.textContent==='Nouvel essai différé'&&Number.isFinite(retryAt);
  const changed=input.checked&&data[shop]?.health?.changed;
  const problems=input.checked&&(changed||deferred||status.className==='warn'||data[shop]?.issues?.length||/Abonnement/.test(status.textContent));
  const retryTime=deferred&&new Date(retryAt).toLocaleString(displayLocale(),{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
  status.textContent=changed?t('healthChanged'):deferred?t('claimDeferred',{TIME:retryTime}):localizedStatus(status.textContent);
  if(busy&&shop==='itch.io'&&data.scanStep?.itchPage)status.textContent=itchProgress(data.scanStep);
  if(problems){
   status.className='warn';
   status.role='button';status.tabIndex=0;
   status.title=t('healthOpenDetails')+' · '+status.textContent;
   status.textContent+=' ›';
  }else{status.role=null;status.tabIndex=-1;status.title=status.textContent}
 }
 for(const {section,shop,button,link} of sections){
  const enabled=active.includes(shop);
  section.dataset.active=enabled;
  button.hidden=enabled;
  button.replaceChildren(t('off'),link);
  link.textContent=t('home')+(language==='ar'?' ←':' →');
  button.setAttribute('aria-label',shop+' · '+t('off')+' · '+t('home'));
 }
 renderEpicMarket(data,active,busy);
 const steam=active.includes('Steam');
 $('#notify').checked=prefs.notify;
 for(const {id,input,title} of tagControls){
  title.textContent=t('steamTag'+id);
  input.checked=prefs.steamSkipTags.includes(id);
  input.disabled=!steam;
 }
 $('#tags-count').textContent=prefs.steamSkipTags.length?'('+formatNumber(prefs.steamSkipTags.length)+')':'';
 $('#steamMinimum').disabled=!steam;
 $('#steamMinimum').value=steam?prefs.steamMinimum??'':'';
 $('#steam-required').textContent=steam?'':'Steam · '+t('off');
 const chosen=activeTargets(prefs);
 for(const key of [...Object.keys(flagStore),...primeOptions.map(k=>'prime-'+k)]){
  const input=$('#'+key);
  const available=canUseOption(key,prefs);
  input.disabled=!available||pendingInputs.has(input);
  input.checked=available&&(key.startsWith('prime-')?chosen.includes(key.slice(6)):prefs[key]);
  if(key.startsWith('prime-')){
   const name=targetNames[key.slice(6)];
   input.previousElementSibling.textContent=available?name:name+' · '+t('off');
  }
 }
 $('#microsoft-route').textContent=chosen.includes('Windows')?'Microsoft ✓ · '+t('home'):'';
 $('#prime-hint').textContent=chosen.length?'':t('primePickAtLeastOne');
 $('#legacy').hidden=!chosen.includes('Legacy');
 const email=$('#legacyEmail');
 if(document.activeElement!==email)email.value=prefs.legacyEmail;
 $('#email-note').textContent=t(email.value&&!validEmail(email.value)?'legacyEmailInvalid':'legacyEmailHint');
 renderWheels(prefs,busy);
 renderIndieKeys(prefs,busy);
 const key=data.lastKey;
 $('#key-result').textContent=key?t(key.outcome==='owned'?'indieGalaSteamKeyOwned':'indieGalaSteamKeyActivated',{GAME:key.title,DATE:date(key.time)}):'';
 if(!$('#radar').hidden)renderCatalog(data,active,busy);
 const pending=Object.entries(data).filter(([k])=>k.startsWith('attente:'));
 $('#tasks').hidden=!pending.length;
 if(!pending.length)return;
 const codes=await chrome.storage.session.get(pending.map(([k])=>'code:'+k));
 if(id!==renderID)return;
 const container=$('#pending');container.replaceChildren();
 for(const [key,p] of pending)pendingRow(container,key,p,codes['code:'+key],busy,prefs);
}
// Steam keys from the signed-in library are independent of wheel prizes.
async function requestIndieKeys(button,row){
 if(row&&!confirm(row.title+'\n\n'+t('igConfirm')))return;
 button.disabled=true;
 try{
  if(!await chrome.runtime.sendMessage({indieKeys:row?.id||'scan'}))toast(t('claimNowButtonBusy'));
 }catch{toast(t('unavailable'))}
 finally{await render()}
}
$('#ig-scan').onclick=e=>requestIndieKeys(e.currentTarget);
$('#ig-alerts').onclick=async()=>{
 try{if(!await changeControl('notify',true))toast(t('access'))}
 catch{toast(t('unavailable'))}
 finally{await render()}
};
function renderIndieKeys(prefs,busy){
 const active=prefs.enabled.includes('IndieGala');
 const locked=active&&(prefs.wheel||prefs.indieKeys)&&prefs.indieLocked;
 $('#indie-alert').hidden=!locked;
 $('#ig-alerts').hidden=!!prefs.notify;
 $('#ig-library').hidden=!prefs.indieKeys||!active;
 const info=$('#ig-results'),list=$('#ig-rows');
 info.replaceChildren();list.replaceChildren();
 if(!active||!prefs.indieKeys)return;
 const scanning=busy&&prefs.scanStep?.keys;
 $('#ig-scan').disabled=!!busy;
 $('#ig-scan').textContent=t(scanning?'claimNowButtonBusy':'igScan');
 if(scanning)return;
 const data=prefs.indieLibrary;
 if(locked){el(info,'small',t('igLocked'),'warn');return}
 if(!data||data.status==='locked')return;
 if(!['ok','partial'].includes(data.status)){
  const key={login:'loginLogIn',permission:'access'}[data.status]||'healthNetwork';
  el(info,'small',t(key),'warn');return;
 }
 const sources={bundle:'Bundles',store:t('igStore'),gameplay:'Gameplay',giveaways:'Giveaways'};
 el(info,'b',date(data.time)+' · '+time(data.time));
 const sourcesList=el(info,'div','','ig-sources');
 for(const [key,label] of Object.entries(sources)){
  const count=data.rows.filter(row=>row.source===key).length;
  const partial=data.missing.includes(key);
  el(sourcesList,'span',label+' · '+(partial&&!count?t('unavailable'):formatNumber(count)+(partial?'+':'')),partial?'warn':'');
 }
 if(data.status==='partial')el(info,'small',t(data.wonError?'igWonError':'igPartial'),'warn');
 else if(!data.rows.length)el(info,'small',t('igNone'));
 const states={hidden:'igHidden',shown:'igShown',review:'healthAction',activated:'igActivated',owned:'gameInLibrary',
  retry:'pendingReasonSteamUnfinished',used:'igUsed'};
 for(const row of data.rows){
  const entry=el(list,'div','','ig-key'),detail=el(entry,'div');
  el(detail,'b',row.title||'Steam');
  el(detail,'small',sources[row.source]+' · '+t(states[row.state]||'healthAction'));
  if(['hidden','shown','retry'].includes(row.state)){
   const button=el(entry,'button',t(row.state==='retry'?'healthRetry':'pendingActivate'));
   button.disabled=!!busy||!prefs.enabled.includes('Steam');
   button.onclick=()=>requestIndieKeys(button,row);
  }
 }
}
function safeLink(parent,title,url){
 if(!storeOf(url))return el(parent,'b',title);
 const a=el(parent,'a',title+' ↗');a.href=url;a.rel='noopener noreferrer';a.target='_blank';return a;
}
async function copyValue(button,value){
 try{await navigator.clipboard.writeText(value);button.textContent=t('pendingCopied');setTimeout(()=>button.textContent=t('pendingCopy'),1800)}
 catch{toast(t('access'))}
}
function pendingRow(parent,id,p,code,busy,prefs){
 const row=el(parent,'div','','pending');
 const info=el(row,'div');
 safeLink(info,p.title+' · '+(p.target==='Legacy'?'Legacy Games':p.target),p.url);
 if(p.reason||!code)el(info,'small',t(p.reason||(p.target==='Steam'?'pendingIndieGalaKeyNotRead':'pendingAmazonCodeNotRead')));
 const actions=el(row,'div','','actions');
 if(code){
  const copy=el(actions,'button',t('pendingCopy'));copy.onclick=()=>copyValue(copy,code);
  const url={GOG:'https://www.gog.com/en/redeem',Microsoft:redeemURL,Steam:steamRegister,Legacy:legacyPage(p.promo)}[p.target];
  if(p.target==='Legacy'&&url&&prefs.primeTargets?.includes('Legacy')){
   const open=el(actions,'button',t('pendingActivate'));
   open.disabled=busy;
   open.onclick=async()=>{if(!await chrome.runtime.sendMessage({manualLegacy:id}))toast(t('access'))};
  }else if(url)safeLink(actions,t('pendingActivate'),url);
 }
 if(!code&&(validGift(p.url)?prefs.enabled.includes('IndieGala'):storeOf(p.url)==='Prime Gaming'&&prefs.enabled.includes('Prime Gaming'))){
  const recover=el(actions,'button',t('refresh'));recover.disabled=busy;
  recover.onclick=async()=>{
   recover.disabled=true;toast(t('claimNowButtonBusy'));
   try{
    await chrome.runtime.sendMessage({recover:id});
    if(!(await chrome.storage.session.get('code:'+id))['code:'+id])toast(t('unavailable'));
   }finally{await render()}
  };
 }
 const canRetry=p.target==='Steam'?code&&prefs.steamKeys&&prefs.wheel&&prefs.enabled.includes('Steam')&&prefs.enabled.includes('IndieGala'):
   prefs.enabled.includes('Prime Gaming')&&activeTargets(prefs).includes(p.target==='Microsoft'?'Windows':p.target)&&
   (p.target!=='Legacy'||validEmail(prefs.legacyEmail));
 if(canRetry){
  const retry=el(actions,'button',t('healthRetry'));retry.disabled=busy;
  retry.onclick=async()=>{retry.disabled=true;toast(t('claimNowButtonBusy'));try{await chrome.runtime.sendMessage({redeem:id})}finally{await render()}};
 }
 const hide=el(actions,'button',t('pendingDismiss'));hide.disabled=busy;
 hide.onclick=async()=>{if(!await chrome.runtime.sendMessage({forget:id}))toast(t('claimNowButtonBusy'))};
}

function canClaimOffer(g,prefs,now){
 if(!claimKey(g)||g.upcoming||g.start>now||g.end&&g.end<=now||g.owned||g.unavailable||
    g.baseMissing||g.libraryUnknown||g.regionBlocked||g.sale&&!prefs.epicSalesOn)return false;
 if(g.shop==='Prime Gaming')return activeTargets(prefs).includes(g.kind==='internal'?'AmazonGames':g.kind);
 return true;
}
function itchProgress(step){
 return t('itchProgress',{PAGE:formatNumber(step.itchPage),COUNT:step.itchFound});
}
function renderCatalog(data,active,busy){
 const prefs={...defaults,...data};
 const shop=sourcesOnly.includes(data.catalogStore)?data.catalogStore:'';
 $('#catalog-store').value=shop;
 $('#catalog-refresh').disabled=!!busy;
 const snapshots=sourcesOnly.filter(s=>active.includes(s)&&(!shop||s===shop)).map(s=>data['catalog:'+s])
  .filter(x=>x&&(!x.country||x.country===effectiveEpicCountry(prefs)));
 const now=Date.now();
 const games=snapshots.filter(x=>now-x.time<36*3600000).flatMap(c=>c.rows)
  .filter(g=>(!g.end||g.end>now)&&(!g.mobile||data[g.mobile])&&(!g.dlc||data.steamDlc))
  .sort((a,b)=>(a.end||Infinity)-(b.end||Infinity));
 const current=games.filter(g=>!g.upcoming);
 const future=games.filter(g=>g.upcoming&&g.start>now).sort((a,b)=>a.start-b.start);
 const state=$('#catalog-state');
 const fails=snapshots.flatMap(x=>x.failures||[]);
 state.textContent=busy?t('claimNowButtonBusy'):!snapshots.length||now-Math.max(...snapshots.map(c=>c.time))>=36*3600000?t('stale'):
   (!games.length?t(shop?'gamesFilterEmpty':'gamesEmpty'):t('now')+' · '+formatNumber(current.length))+'  ·  '+time(Math.max(...snapshots.map(c=>c.time)));
 if(fails.length)state.textContent+=' · '+t('unavailable')+' '+fails.join(', ');
 if(busy&&data.scanStep?.itchPage&&(!shop||shop==='itch.io'))state.textContent='itch.io · '+itchProgress(data.scanStep);
 for(const [selector,items] of [['#catalog',current],['#future',future]]){
  const list=$(selector);list.replaceChildren();
  for(const g of items){
   const row=el(list,'div','','entry');
   logo(row,stores.indexOf(g.shop));
   const src=coverURL(g.img);
   if(src){
    const icon=row.lastElementChild;
    const art=el(row,'img','','cover');art.alt='';art.hidden=true;
    art.loading='eager';art.referrerPolicy='no-referrer';art.crossOrigin='anonymous';
    art.onload=()=>{art.hidden=false;icon.hidden=true};
    art.onerror=()=>art.remove();
    art.src=src;
   }
   const info=el(row,'div','','offer-details');
   safeLink(info,g.title,g.url);
   const parts=[g.shop];
   if(g.dlc)parts.push('DLC');
   if(g.baseMissing)parts.push(t('steamBaseMissing'));
   if(g.libraryUnknown)parts.push(t('steamLibraryUnknown'));
   if(g.mobile)parts.push(g.mobile==='ios'?'iOS':'Android');
   if(g.kind)parts.push(targetNames[g.kind]||'Amazon Games');
   if(Number.isFinite(g.score))parts.push(formatNumber(Math.floor(g.score))+(language==='ar'?'٪':'%'));
   if(g.score==='unavailable')parts.push(t('steamMinRatingLabel')+' · '+t('unavailable'));
   if(g.filtered)parts.push(Object.hasOwn(steamTags,g.filtered)?t('steamTag'+g.filtered):t(['skipMature','skipAI','contentUnknown'].includes(g.filtered)?g.filtered:'filtered'));
   if(g.regionBlocked)parts.push(t('regionUnavailable'));
   if(g.unavailable&&!g.owned)parts.push(t('unavailable'));
   if(g.owned)parts.push(t(g.shop==='Prime Gaming'?'gameClaimedPrime':'gameInLibrary'));
   el(info,'small',parts.join(' · '),g.owned?'owned':'');
   if(canClaimOffer(g,prefs,now)){
    const offer=claimKey(g);
    const working=busy&&data.scanStep?.shop===g.shop&&data.scanStep.offer===offer;
    const claim=el(row,'button',t('claimNowButton'),'claim-one');
    claim.setAttribute('aria-label',t('claimNowButton')+' · '+g.title+' · '+parts.join(' · '));
    claim.setAttribute('aria-busy',String(!!working));
    claim.disabled=!!busy;
    claim.onclick=()=>claimOnly(claim,g.shop,offer);
   }
   const stamp=value=>new Date(value).toLocaleString(displayLocale(),{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
   if(g.upcoming||g.end)el(info,'small',g.upcoming?t('gameDateRange',{START:stamp(g.start),END:stamp(g.end)}):t('gameFreeUntil',{DATE:stamp(g.end)}));
  }
 }
 $('#upcoming').hidden=!future.length;
 $('#upcoming summary').textContent=t('comingNextTitle',{COUNT:future.length});
 $('#upcoming').open=data.showFuture!==false;
}
function issueText(issue){
 if(steamIssueCodes.includes(issue.code))return t(issue.code);
 if(issue.code==='region')return t('epicRegionNotice');
 if(language==='fr')return issue.reason;
 const keys={region:'regionUnavailable',challenge:'healthEpicGate',consent:'healthAction',button:'healthEpicGetButtonMissing',checkout:'healthUnfinished',tab:'healthNetwork'};
 return t(keys[issue.code]||'healthUnfinished')+' ('+(issue.code||'Epic')+')';
}
// Assemble an allow-listed summary. Never include titles, user data, pages,
// cookies, gift links, email addresses or code values in issue reports.
function diagnosticText(data,shop,version){
 const lines=['Fel Good '+version,shop||t('home'),t('freeGamesTab')];
 for(const row of (data.activity||[]).slice(0,6)){
  const states=row.states.filter(s=>stores.includes(s.shop)&&(!shop||s.shop===shop)&&['ok','action','login','network'].includes(s.result));
  if(states.length)lines.push(new Date(row.started).toISOString()+' · '+states.map(s=>{
   const base=s.shop+' '+s.result;
   if(!scanStages.includes(s.stage)||!scanReasons.includes(s.reason))return base;
   const http=Number.isInteger(s.http)&&s.http>=400&&s.http<600?' HTTP '+s.http:'';
   return base+' ['+s.stage+'/'+s.reason+http+']';
  }).join(', '));
 }
 if(!shop||shop==='Steam'){
  const reasons=[...new Set((data.Steam?.issues||[]).map(i=>i.code).filter(code=>steamIssueCodes.includes(code)))];
  if(reasons.length)lines.push('Steam · '+reasons.join(', '));
 }
 if(!shop||shop==='Epic Games'){
  const safe=['region','frame','button','checkout','confirmation','priceTotal','priceTitle','priceAmount','priceConflict','price','balance','consent','challenge','redirect','unverified','tab'];
  const reasons=[...new Set((data['Epic Games']?.issues||[]).map(i=>i.code).filter(c=>safe.includes(c)))];
  if(reasons.length)lines.push('Epic · '+reasons.join(', '));
 }
 const wheelLines=[];
 const add=(name,check,allowed)=>{
  if((!shop||shop===name)&&Number.isFinite(check?.time)&&allowed.includes(check.status))
   wheelLines.push(new Date(check.time).toISOString()+' · '+name+' '+check.status);
 };
 add('IndieGala',data.wheelCheck,['won','cooldown','spent','unconfirmed','login','rejected','gift','unknown','permission']);
 add('Allkeyshop',data.aksCheck,['locked','ready','paid','blocked','observed','unconfirmed','unknown','login']);
 if(data.aksCheck?.status!=='observed')add('Allkeyshop',{time:data.aksHistory?.[0],status:'observed'},['observed']);
 if(wheelLines.length)lines.push('',t('wheelTitle'),...wheelLines);
 return lines.join('\n');
}
async function openReport(shop){
 const data=await local.get(null),dialog=$('#diagnostic');
 const report=diagnosticText(data,shop,chrome.runtime.getManifest().version);
 $('#problem').textContent=shop||t('reportProblemFooter');
 const text=data[shop]?.text||'';
 const health=data[shop]?.health;
 const key=health?.stage==='cooldown'?'claimDeferredHelp':health?.reason==='sessionUnknown'?'sessionUnknown':
  health?.changed||health?.reason==='invalidLibrary'?'healthChangedHelp':
  shop==='Epic Games'&&(text==='Pays de la boutique à vérifier'||data[shop]?.issues?.some(issue=>issue.code==='region'))?'epicMarketUnknown':
  /impossible/.test(text)?'healthNetworkHelp':/Format/.test(text)?'healthChangedHelp':/Abonnement/.test(text)?'primeNoMembershipTooltip':
   /Connexion/.test(text)?'loginSignedOutTooltip':/Vérification requise/.test(text)&&data.interactiveEpic?'healthCaptchaHelp':'healthUnfinishedHelp';
 const help=$('#problem-help');help.replaceChildren();
 if(shop){
  el(help,'span',t(key,{STORE:shop}));
  const alerts=data['catalog:'+shop]?.failures;
  if(alerts?.length)el(help,'small',t('unavailable')+' · '+alerts.join(', '),'warn');
  for(const issue of data[shop]?.issues||[]){
   const item=el(help,'div');
   safeLink(item,issue.title,issue.url);
   el(item,'small',issueText(issue));
  }
 }
 $('#preview').textContent=report;
 const receipt=$('#copy-verification');
 if(receipt){
  const value=data.verifiedClaim;
  receipt.hidden=typeof value!=='string'||!value.startsWith(chrome.runtime.getManifest().version+' ')||
   !/^\d+\.\d+\.\d+ (steam|epic|gog|indiegala|prime|itch) [0-9a-f]{64}$/.test(value);
  receipt.textContent=t('pendingCopy')+' · Verified-Claim';
  receipt.onclick=()=>copyValue(receipt,'Verified-Claim: '+value);
 }
 $('#copy-report').onclick=()=>copyValue($('#copy-report'),report);
 $('#github').href='https://github.com/MIMOMODE/Fel-Good/issues/new?'+new URLSearchParams({title:'Fel Good · '+(shop||''),body:'\n\n'+report});
 $('#retry-shop').hidden=!shop;
 $('#retry-shop').onclick=async()=>{dialog.close();if(!await chrome.runtime.sendMessage({retry:shop}))toast(t('claimNowButtonBusy'))};
 dialog.showModal();
}
chrome.storage.session.onChanged.addListener(changes=>{
 if(Object.keys(changes).some(k=>k.startsWith('code:')))void render();
});
chrome.alarms.onAlarm?.addListener(()=>void render());
// A tab opened from the popup restores the current section. Keep the normal
// panel URL for subsequent messages to the worker.
const sectionId=location.hash.slice(1);
if(['home','more','history','settings'].includes(sectionId)){
 window.history.replaceState(null,'',location.pathname);
 $('#expand').hidden=true;
}
async function startPanel(){
 const tab=await chrome.tabs.getCurrent?.();
 if(tab)$('#expand').hidden=true;
 let resume;
 if(!$('#expand').hidden){
  const {resumePanel}=await chrome.storage.session.get('resumePanel');
  if(resumePanel){
   await chrome.storage.session.remove('resumePanel');
   if(Date.now()-resumePanel.time<60000)resume=resumePanel;
  }
 }
 await render();
 if(resume){
  const {key,scroll}=resume;
  if(key==='loot'||key==='radar'){
   $('#more').click();
   $(key==='loot'?'#feeds':'#other').open=true;
   if(key==='radar')void loadOffers(true);
  }else if(!stores.includes(key)&&!['wheel','aksSpin'].includes(key))$('#settings').click();
  requestAnimationFrame(()=>window.scrollTo(0,scroll));
 }else if(['more','history','settings'].includes(sectionId))$('#'+sectionId).click();
}
void startPanel();
