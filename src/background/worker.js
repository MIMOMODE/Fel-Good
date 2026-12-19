// Fel Good • GPL-3.0
importScripts('../config.js','../claims.js','../popup/messages.js','verification.js','../epic-region.js','../stores/engine.js','../stores/stores.js','../stores/extras.js','discovery.js','silent.js','wheel.js','indie-keys.js','itch.js','itch-scan.js','allkeyshop.js','access.js','../update-folder.js','../popup/updates.js','archive.js','release-installer.js');
const local=chrome.storage.local;
const shops=stores;
let runId=0,stopping=false,currentShop=null,currentWheel=null,stepController;
const interrupted=()=>stepController?.signal.aborted===true;
function scanTimeout(ms){
 const timeout=AbortSignal.timeout(ms);
 return stepController?AbortSignal.any([timeout,stepController.signal]):timeout;
}
function sleep(ms){
 const signal=stepController?.signal;
 if(!signal)return new Promise(r=>setTimeout(r,ms));
 if(signal.aborted)return Promise.resolve();
 return new Promise(resolve=>{
  let timer;
  const finish=()=>{if(timer)clearTimeout(timer);signal.removeEventListener('abort',finish);resolve()};
  signal.addEventListener('abort',finish,{once:true});
  timer=setTimeout(finish,ms);
 });
}
const setting=()=>local.get(defaults);
// Pending codes are visible only to extension pages during this session.
chrome.storage.local.setAccessLevel?.({accessLevel:'TRUSTED_CONTEXTS'});
const enabled=async shop=>(await setting()).enabled.includes(shop)&&!interrupted();
async function status(shop,text,issues,health){
 if(interrupted())return;
 if(health&&['format','invalidLibrary','steamForm','button','frame','checkout'].includes(health.reason)){
  const {activity}=await local.get({activity:[]});
  const previous=activity.flatMap(row=>row.states).find(s=>s.shop===shop&&s.stage!=='cooldown'&&s.result!=='network');
  if(previous?.reason===health.reason)health.changed=true;
  if(interrupted())return;
 }
 await local.set({[shop]:{text,time:Date.now(),...(issues?.length?{issues}:{}),...(health?{health}:{})}});
 if(health)return {shop,...health};
}
function scanHealth(stage,reason,result='ok',http){
 return {stage,reason,result,...(Number.isInteger(http)&&http>=400&&http<600?{http}:{})};
}
function failureStage(code){
 if(['steamConfirmation','confirmation'].includes(code))return 'confirmation';
 if(code==='steamSessionMismatch')return 'session';
 if(code==='steamLibraryUnknown')return 'library';
 if(['steamForm','steamOffer','steamPageRead','region','button','unverified','balance'].includes(code)||code?.startsWith('price'))return 'eligibility';
 return 'submission';
}
// Only for lookups. Some stores (including GOG) also use GET to grant a license.
// Bound each attempt separately so a slow first answer cannot exhaust all retries.
async function storeRead(url,options={},ms=10000){
 const r=await fetchWithRetry(url,{...options,signal:stepController?.signal},undefined,sleep,()=>scanTimeout(ms));
 if(!r.ok){
  const error=new NetworkError('Store lookup failed');
  if(Number.isInteger(r.status))error.status=r.status;
  throw error;
 }
 return r;
}
function request(url){
 return storeRead(url,{redirect:'error',cache:'no-store',credentials:'omit'});
}
// One minimized workspace per scan. Never activate a tab in a user's window.
let workspace=null,windowUnavailable=false;
const workTabs=new Set();
async function minimized(id){
 try{
  const win=await chrome.windows.get(id);
  return win.state==='minimized'&&!win.focused;
 }catch{return false}
}
async function releaseWorkspace(){
 const old=workspace;
 workspace=null;
 if(!old)return;
 try{
  const anchor=await chrome.tabs.get(old.anchor);
  if(anchor.windowId===old.id&&[anchor.url,anchor.pendingUrl].includes(chrome.runtime.getURL('src/background/quiet.html')))
   await chrome.tabs.remove(old.anchor);
 }catch{}
}
async function workWindow(){
 if(!chrome.windows?.create||windowUnavailable)return null;
 if(workspace){
  if(await minimized(workspace.id))return workspace.id;
  await releaseWorkspace();
  windowUnavailable=true;
  return null;
 }
 try{
  const win=await chrome.windows.create({url:chrome.runtime.getURL('src/background/quiet.html'),type:'normal',state:'minimized',focused:false});
  const anchor=win.tabs?.[0]??(await chrome.tabs.query({windowId:win.id}))[0];
  if(!anchor)throw Error('Fenêtre indisponible');
  workspace={id:win.id,anchor:anchor.id};
  if(await minimized(win.id))return win.id;
 }catch{}
 windowUnavailable=true;
 await releaseWorkspace();
 return null;
}
async function workTab(url,signal){
 const id=await workWindow();
 signal?.throwIfAborted();
 let tab;
 if(id!=null){
  try{
   tab=await chrome.tabs.create({windowId:id,active:true,url:'about:blank'});
   if(tab.windowId!==id||!await minimized(id))throw Error('Fenêtre restaurée');
   signal?.throwIfAborted();
   workTabs.add(tab.id);
   await chrome.tabs.update(tab.id,{muted:true,autoDiscardable:false,url});
   return {tab,id};
  }catch{
   if(tab){
    workTabs.delete(tab.id);
    await chrome.tabs.remove(tab.id).catch(()=>{});
   }
   signal?.throwIfAborted();
  }
 }
 tab=await chrome.tabs.create({active:false,url});
 workTabs.add(tab.id);
 return {tab,id:null};
}
function epicNotice(text){
 if(location.origin!=='https://store.epicgames.com')return;
 globalThis.felGoodNotice?.remove();
 if(!text||!document.body)return;
 const banner=document.createElement('div');
 banner.setAttribute('role','status');
 banner.textContent='Fel Good · '+text;
 banner.dir='auto';
 Object.assign(banner.style,{position:'fixed',bottom:'12px',left:'12px',zIndex:'2147483647',pointerEvents:'none',
  background:'#302068',color:'white',padding:'10px 14px',borderRadius:'10px',font:'14px system-ui',maxWidth:'400px'});
 document.body.append(banner);
 globalThis.felGoodNotice=banner;
}
function sameProduct(a,b){
 try{
  const key=url=>new URL(url).pathname.match(/\/(p|bundle)\/[\w-]+\/?$/)?.[0].replace(/\/$/,'');
  return storeOf(b)==='Epic Games'&&!!key(a)&&key(a)===key(b);
 }catch{return false}
}
async function background(url,task){
 const signal=stepController?.signal;
 signal?.throwIfAborted();
 const {tab,id}=await workTab(url,signal);
 const target={tabId:tab.id};
 let interactive=false;
 const handoff=async()=>{
  if(!interactive){
   if(storeOf(url)!=='Epic Games'||!(await setting()).interactiveEpic)return false;
   const current=await chrome.tabs.get(tab.id);
   if(!sameProduct(url,current.url))return false;
   interactive=true;
   if(id!=null)await releaseWorkspace();
   await chrome.tabs.update(tab.id,{muted:false,autoDiscardable:true,active:true});
   if(current.windowId!=null)await chrome.windows.update(current.windowId,{state:'normal',focused:true});
   await status('Epic Games','Vérification requise en boutique');
   const {language}=await local.get({language:'fr'});
   const notice=language==='fr'?'Vérification Epic en attente. La collecte reprendra automatiquement.':
    language==='ar'?'أكمل التحقق من Epic هنا. سيُستأنف الجمع تلقائيًا.':
    'Complete the Epic check here. Collection will resume automatically.';
   await chrome.scripting.executeScript({target,func:epicNotice,args:[notice]}).catch(()=>{});
  }
  return true;
 };
 const run=async(func,args=[],world='ISOLATED')=>{
  signal?.throwIfAborted();
  if(interactive){
   const current=await chrome.tabs.get(tab.id);
   if(!sameProduct(url,current.url))throw Error('Redirection');
  }else if(id!=null&&!await minimized(id))throw Error('Fenêtre restaurée');
  signal?.throwIfAborted();
  const [answer]=await chrome.scripting.executeScript({target,func,args,world});
  if(!answer||answer.result===undefined)throw Error('Onglet indisponible');
  return answer.result;
 };
 let closing;
 function closeTab(){
  return closing??=(async()=>{
   try{
    const current=await chrome.tabs.get(tab.id);
    if(interactive){
     if(sameProduct(url,current.url))await chrome.scripting.executeScript({target,func:epicNotice,args:['']});
     return;
    }
    if(id!=null&&current.windowId===id&&await minimized(id)&&
       (!current.url||current.url==='about:blank'||storeOf(current.url)===storeOf(url))){
     await chrome.tabs.remove(tab.id);
     return;
    }
    if(id!=null&&current.active){
     await chrome.tabs.update(tab.id,{autoDiscardable:true,muted:false}).catch(()=>{});
    }
    if(!current.url)return;
    const origin=new URL(current.url);
    if(origin.origin!==new URL(url).origin&&!(lunaOrigin(new URL(url))&&lunaOrigin(origin)))return;
    if(current.active&&signal?.aborted){
     await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},func:()=>{globalThis.felGoodStopped=true}});
    }
    if(!current.active)
     await chrome.tabs.remove(tab.id);
   }catch{}
  })();
 }
 signal?.addEventListener('abort',closeTab,{once:true});
 try{
  for(let n=0;n<45;n++){
   await sleep(1000);
   signal?.throwIfAborted();
   const current=await chrome.tabs.get(tab.id);
   if(current.status!=='complete'||current.pendingUrl)continue;
   if(new URL(current.url).origin!==new URL(url).origin&&!(lunaOrigin(new URL(url))&&lunaOrigin(new URL(current.url))))throw Error('Redirection');
   const shop=storeOf(url);
   if(url===rewardsPage)return await task(run,target,handoff);
   const files=['src/config.js'];
   if(shop!=='Steam')files.push('src/stores/engine.js');
   if(['Steam','Epic Games','GOG'].includes(shop))files.push('src/stores/stores.js');
   if(['Prime Gaming','IndieGala','Microsoft','Legacy','GOG'].includes(shop))files.push('src/stores/extras.js');
   await chrome.scripting.executeScript({target,files});
   return await task(run,target,handoff);
  }
  throw Error('Délai dépassé');
 }finally{
  signal?.removeEventListener('abort',closeTab);
  await closeTab();
  workTabs.delete(tab.id);
 }
}
async function discover(shop,hints=[]){
 if(shop==='itch.io')return itchOffers();
 if(shop==='IndieGala'){
  try{
   const html=await (await storeFetch(INDIEGALA_FREEBIES_URL)).text();
   const games=indieCards(html);
   if(games&&!html.includes('header-top-notlogged')){
    if(html.includes('header-top-user'))await recordSession(shop,true);
    return games;
   }
  }catch{}
 }
 if(shop==='IndieGala')return background(INDIEGALA_FREEBIES_URL,async run=>{
  await recordSession(shop,await run(readStoreHeader,[shop]));
  return run(indieList);
 });
 if(shop==='Prime Gaming'){
  let result;
  const {lunaHost}=await local.get({lunaHost:null});
  const origin=optional[shop].includes(lunaHost)?'https://'+lunaHost:LUNA_ORIGIN;
  try{
   const lookup=await fetchPrimeLookup((u,options)=>storeRead(u,{...options,cache:'no-store',redirect:'error'}),origin);
   result=primeGames(lookup,origin);
  }catch{
   if(interrupted())return null;
   result=await background(origin+'/claims/home',run=>run(primeList));
  }
  if(['ok','no-prime','signed-out'].includes(result.status))await recordSession(shop,result.status!=='signed-out');
  if(result.status==='no-prime')return 'no-prime';
  if(result.status==='signed-out')return null;
  if(!Array.isArray(result.games))throw Error('Prime');
  result.games.catalog=result.catalog;
  const host=result.catalog?.[0]?.url&&new URL(result.catalog[0].url).host;
  if(host&&host!==lunaHost&&optional[shop].includes(host))await local.set({lunaHost:host});
  return result.games;
 }
 if(shop==='Epic Games')return epicDiscover(hints);
 if(shop==='GOG')return gogList(await (await request(GOG_HOMEPAGE_URL)).text());
 const {steamDlc}=await setting();
 let searchError;
 const [games,dlc]=await Promise.all([
  steamSearch().catch(error=>{searchError=error;return null}),
  steamDlc?steamSearch(true).catch(error=>{searchError??=error;return null}):[]
 ]);
 let base=games;
 if(!base&&![401,403,429].includes(searchError?.status)){
  const started=Date.now();
  const result=await background(STEAM_GAMES_URL,run=>run(steamList)).catch(()=>null);
  if(!result&&!dlc?.length)throw searchError||Error('Steam');
  if(result){
   if(result.login===true)await recordSession(shop,true,started);
   if(result.login===null&&!result.games?.length&&!dlc?.length)throw Error('Session inconnue');
  }
  base=result?.games;
 }
 if(!base&&!dlc?.length&&searchError)throw searchError;
 const offers=await steamHints([...(base||[]),...(dlc||[])],hints);
 // Process games first so a newly verified license can unlock a DLC in the same scan.
 offers.sort((a,b)=>Number(!!a.dlc)-Number(!!b.dlc));
 offers.failures=[...(!base?['Steam']:[]),...(!dlc?['Steam DLC']:[])];
 if(offers.failures.length&&searchError?.status)offers.http=searchError.status;
 return offers;
}
async function claim(shop,game,library){
 if(!await eligible(shop,game))return 'blocked';
 if(game.owned)return 'owned';
 if(shop==='itch.io')return claimItch(game,library);
 const direct=await directClaim(shop,game,library);
 if(direct!=='fallback')return direct;
 if(game.dlc||!await eligible(shop,game))return 'blocked';
 return background(game.url,async(run,target,handoff)=>{
  if(!await eligible(shop,game))return 'blocked';
  if(shop==='IndieGala')return run(indieClaim,[game]);
  if(shop==='Prime Gaming')return run(primeClaim,[game]);
  if(shop==='GOG')return run(gogClaim,[game.title]);
  const epic=shop==='Epic Games';
  const ownership={};
  if(epic){
   const signed=await run(readStoreHeader,[shop]);
   await recordSession(shop,signed);
   if(signed===true)await rememberEpicCountry(await run(readEpicStoreCountry).catch(()=>null));
  }

  let phase='start',framePending=false,priceChecks=0,until=0,reloaded=false,challengePolls=0,resumed=false;
  // Each Epic phase gets its own budget. Never repeat a submitted order.
  for(let i=0;i<(epic?(phase==='start'?30:60):12);i++){
   if(!await eligible(shop,game))return 'blocked';
   let result;
   try{
    if(until||reloaded||resumed){
     if(until&&Date.now()>until)return 'challenge';
     const current=await chrome.tabs.get(target.tabId);
     if(!sameProduct(game.url,current.url)||current.pendingUrl&&!sameProduct(game.url,current.pendingUrl))return 'redirect';
     if(current.status==='loading'||current.pendingUrl){await sleep(2000);continue}
     // A human challenge may reload the same product and reset the isolated world.
     if(!await run(()=>typeof epicStep==='function')){
      await chrome.scripting.executeScript({target,files:['src/config.js','src/stores/engine.js','src/stores/stores.js']});
     }
    }
    result=epic?await run(epicStep,[game.key,game.end??game.verifyUntil,phase,game.fromFeed===true,game.title,!!game.bundle,ownership]):
      await run(steamStep,[game.key,phase!=='start']);
    if(epic&&phase==='start'&&Number.isInteger(result?.before)){
     ownership.before=result.before;
     result='submitted';
    }
    if(!epic&&result?.rejected){
     game.http=result.rejected;
     return 'steamRejected';
    }
   }catch(e){
    if(until&&Date.now()<until&&phase==='start'){
     const current=await chrome.tabs.get(target.tabId);
     if(!sameProduct(game.url,current.url))return 'redirect';
     await sleep(2000);continue;
    }
    if(phase!=='start'){
     // A lost reply must never cause another click on Place Order.
     if(epic)phase='ordered';
     await sleep(2000);continue;
    }
    throw e;
   }
   if(epic&&result==='challenge'&&await handoff()){
    until||=Date.now()+15*60000;
    if(Date.now()>until||++challengePolls>450)return 'challenge';
    await sleep(2000);i--;continue;
   }
   if(until&&result!=='challenge'){resumed=true;until=0;i=0}
   if(epic&&phase==='start'&&result==='wait'&&i>=7&&!resumed&&!reloaded&&chrome.tabs.reload){
    const current=await chrome.tabs.get(target.tabId);
    if(!sameProduct(game.url,current.url)||current.pendingUrl)return 'redirect';
    if(!await eligible(shop,game))return 'blocked';
    reloaded=true;
    await chrome.tabs.reload(target.tabId);
   }
   if(epic&&result?.priceIssue){
    if(++priceChecks>=4)return result.priceIssue;
    result='wait';
   }
   framePending=result==='framePending';
   if(framePending)result='wait';
   if(['submitted','ordered'].includes(result)){
    if(epic&&phase!==result)i=-1;
    phase=result;
   }
   else if(result!=='wait')return result;
   await sleep(2000);
  }
  if(framePending)return 'frame';
  return epic?({start:'button',submitted:'checkout',ordered:'confirmation'})[phase]:
   phase==='submitted'?'steamConfirmation':'blocked';
 });
}
const epicReasons={
 region:'Epic indique que cette offre est indisponible dans votre pays',
 frame:'Fenêtre de commande intégrée inaccessible',
 button:'Bouton Obtenir ou état de la bibliothèque non détecté',
 checkout:'Fenêtre de commande non détectée',confirmation:'Commande envoyée, ajout non confirmé',
 priceTotal:'Commande sans total explicite',
 priceTitle:'Titre du jeu non reconnu dans la commande',
 priceAmount:'Montant à zéro non confirmé sous le titre',
 priceConflict:'Autre montant ou abonnement détecté',
 price:'Total gratuit non confirmé',balance:'Solde ou moyen de paiement détecté',
 consent:'Accord requis sur Epic',challenge:'Vérification manuelle requise',
 redirect:'Adresse de la fiche différente',unverified:'Offre gratuite non confirmée',
 tab:'Impossible de lire la page Epic'
};
function displayTitle(g){return g.mobile?g.title+(g.mobile==='ios'?' (iOS)':' (Android)'):g.title}
async function saveCatalog(shop,games){
 if(interrupted())return;
 const available=games.catalog&&new Set(games.map(claimKey));
 const rows=(games.catalog||games).slice(0,shop==='itch.io'?undefined:250).map(g=>({
  key:g.key,title:g.title,shop,img:coverURL(g.img),url:g.link||g.url,end:g.end||null,start:g.start||null,
  ...(g.bundle?{bundle:true}:{}),...(g.sale?{sale:true}:{}),...(available&&!available.has(claimKey(g))?{unavailable:true}:{}),
  ...(g.dlc?{dlc:true,baseMissing:!!g.baseMissing}:{}),...(g.libraryUnknown?{libraryUnknown:true}:{}),
  ...(g.regionBlocked?{regionBlocked:true}:{}),
  ...(shop==='itch.io'?{sourcePage:g.sourcePage,sourceIndex:g.sourceIndex}:{}),
  upcoming:!!g.upcoming,mobile:g.mobile||null,owned:!!g.owned,kind:g.kind||null,score:g.score,filtered:g.filtered||false
 }));
 await local.set({['catalog:'+shop]:{time:Date.now(),rows,failures:games.failures||[],...(shop==='Epic Games'?{country:games.country||null}:{})}});
}
async function eligible(shop,g){
 const prefs=await setting();
 if(interrupted()||!prefs.enabled.includes(shop)||g.upcoming||g.start>Date.now()||g.end&&g.end<=Date.now()||g.verifyUntil<=Date.now())return false;
 if(shop==='Steam')return !g.dlc||prefs.steamDlc===true;
 if(shop==='Epic Games'){
  const market=epicCountryCode(prefs.epicCountry)||epicCountryCode(prefs.lastEpicCountry);
  return (!g.country||!market||g.country===market)&&(!g.sale||prefs.epicSalesOn)&&(!g.mobile||prefs[g.mobile]);
 }
 if(shop!=='Prime Gaming')return true;
 const t=g.kind==='internal'?'AmazonGames':g.kind;
 if(!activeTargets(prefs).includes(t))return false;
 if(t==='Windows')return prefs.enabled.includes('Microsoft')&&chrome.permissions.contains(accessFor('Microsoft'));
 if(t==='Legacy')return chrome.permissions.contains(accessFor('Legacy'));
 return true;
}
// These stores do not include ownership in their public listings. Reuse only
// confirmed claims in this profile, until a sign-out or store switch is seen.
const usesClaimHistory=shop=>shop==='Epic Games'||shop==='IndieGala'||shop==='itch.io';
const offerVariant=g=>g.mobile||(g.bundle?'bundle':'');
const offerId=g=>offerVariant(g)?offerVariant(g)+':'+g.key:g.key;
async function markPreviousClaims(shop,games){
 const after='recheckAfter:'+shop;
 const prefix='jeu:'+shop+':';
 const saved=await local.get([after,historyKey(shop),...games.map(g=>prefix+g.key)]);
 const entries=await claimRows(saved,shop);
 for(const g of games){
  if(!g.upcoming&&entries.some(([key,,stamp,variant])=>key===String(g.key)&&stamp>(saved[after]||0)&&(variant||'')===offerVariant(g)))g.owned=true;
 }
}
// Persist failed attempts across service worker restarts. A deliberate claim
// can bypass this timer, but still goes through ownership and price checks.
const attemptId=g=>JSON.stringify([claimKey(g),g.country||'',g.start||0]);
async function claimAttempts(shop,manual){
 const key='attempts:'+shop;
 const stored=(await local.get({[key]:{}}))[key];
 const now=Date.now(),day=86400000;
 const epic=shop==='Epic Games';
 const active=Object.fromEntries(Object.entries(stored).filter(([,a])=>a?.until>now&&(a.until<=now+day||epic&&a.reason==='region'&&a.until===a.end)));
 const id=attemptId;
 const save=()=>local.set({[key]:active});
 if(Object.keys(active).length!==Object.keys(stored).length)await save();
 return {
  region:g=>epic&&active[id(g)]?.reason==='region'&&active[id(g)].end===(g.end||0),
  get(g){
   const saved=active[id(g)];
   return !manual&&saved?.until>Date.now()&&(saved.end===undefined||saved.end===(g.end||0))?saved:null;
  },
  async begin(g){
   active[id(g)]={until:Math.min(Date.now()+day,g.end||Infinity)};
   await save();
  },
  async finish(g,outcome){
   const k=id(g);
   if(!active[k])return;
   if(['owned','claimed','missing-base','login','steamPageRead','steamLibraryUnknown','not-sent'].includes(outcome)||outcome?.redeem)delete active[k];
   else if(epic&&outcome==='region')active[k]={reason:outcome,end:g.end||0,until:g.end||Date.now()+day};
   else if(epic&&outcome==='button'&&g.end>Date.now()+30*60000&&g.end<=Date.now()+2*day){
    // Only retry before Get. Leave uncertain orders, login and challenges to the user.
    const wait=Math.min(3*3600000,Math.floor((g.end-Date.now())/2));
    active[k]={reason:outcome,end:g.end,until:Math.min(Date.now()+day,Math.max(g.end-day,Date.now()+wait)),retry:true};
   }
   else if(scanReasons.includes(outcome))active[k].reason=outcome;
   else if(shop==='Steam'&&outcome==='blocked')active[k].reason='steamOffer';
   else return;
   await save();
  }
 };
}
async function prepareSteamCatalog(games,listOnly,attempts,probe,offer){
 const started=Date.now();
 const library=await steamLibrary(probe);
 await recordSession('Steam',library===null?null:!!library,started);
 for(let i=games.length-1;i>=0;i--){
  if(interrupted())break;
  const game=games[i];
  game.owned=!!library&&library.has(Number(game.key));
  game.libraryUnknown=!library;
  if(!library||game.owned||offer&&claimKey(game)!==offer||attempts?.get(game)||!await eligible('Steam',game))continue;
  const app=await steamDetails(game.key).catch(error=>{
   if(error?.status)game.http=error.status;
   return null;
  });
  if(steamPaidOffer(app,game)){
   games.splice(i,1);
   continue;
  }
  // Reuse this response within the scan. saveCatalog only stores display fields.
  game.steamInfo=app;
  if(!game.dlc&&!game.http&&claimKey(game)!==offer)game.filtered=await steamFilter(game,await setting());
  if(listOnly&&game.dlc){
   const base=steamBaseId(app,game.key);
   if(base)game.baseMissing=!library.has(base);
  }
 }
 return library;
}
async function scan(shop,hints=[],force=false,listOnly=false,selection=null){
 const due=Array.isArray(selection?.offer)?selection.offer:null;
 const windowsOnly=selection?.shop==='Microsoft';
 const offer=selection?.offer;
 const targetShop=selection?.shop||shop;
 const progress=text=>status(targetShop,text);
 const report=(text,health,issues)=>status(targetShop,text,issues,health);
 const signedOut=()=>report('Connexion requise',scanHealth('session','signedOut','login'));
 const noAccess=()=>report('Autorisation requise',scanHealth('eligibility','permission','action'));
 const probe={};
 const noLibrary=()=>report('Vérification de la bibliothèque impossible',
  scanHealth('library',probe.reason||'unreachable',probe.reason==='invalidLibrary'||probe.reason==='sessionUnknown'?'action':'network',probe.http));
 if(windowsOnly){
  if(!await enabled('Prime Gaming'))return report('Activez aussi Prime Gaming',scanHealth('eligibility','filtered'));
  if(!await enabled('Microsoft')||!await chrome.permissions.contains(accessFor('Microsoft')))return noAccess();
  // Microsoft is a redemption destination. Its games originate in Prime.
  shop='Prime Gaming';
 }
 if(optional[shop]&&!await chrome.permissions.contains(accessFor(shop)))return noAccess();
 if(shop==='Microsoft'){await verifyStoreHeader(shop);return}
 if(!listOnly)await progress('Recherche en cours…');
 if(shop==='itch.io')return scanItch(force,listOnly,offer);
 if(windowsOnly)await retryCodes(null,'Microsoft');
 const games=await discover(shop,hints);
 if(games==='no-prime'){
  await saveCatalog(shop,[]);return report('Abonnement Prime requis',scanHealth('eligibility','membership','action'));
 }
 if(!games){await saveCatalog(shop,[]);await recordSession(shop,false);return signedOut()}
 const recent=listOnly&&shop!=='Epic Games'?null:await claimAttempts(shop,force||!!selection&&!due);
 let library;
 if(shop==='Steam'&&games.length)library=await prepareSteamCatalog(games,listOnly,recent,probe,offer);
 if(shop==='Epic Games')for(const game of games)game.regionBlocked=recent.region(game);
 const cacheKey='confirmed:'+shop;
 const cache=shop==='Steam'||shop==='Prime Gaming'?null:chrome.storage.session;
 const prior=cache&&(!force||selection||usesClaimHistory(shop))?(await cache.get(cacheKey))[cacheKey]||{}:{};
 if(usesClaimHistory(shop))await markPreviousClaims(shop,games);
 for(const row of games.catalog||games){
  if(prior[offerId(row)]>Date.now())row.owned=true;
 }
 await saveCatalog(shop,games);
 if(games.countryMissing)return report('Pays de la boutique à vérifier',scanHealth('eligibility','region','action'));
 if(listOnly)return;
 if(library===false)return signedOut();
 if(library===null)return noLibrary();
 if(!games.length){
  if(shop==='Steam'&&games.failures?.length)return report('Accès impossible · nouvel essai prévu',scanHealth('discovery','incomplete','network',games.http));
  if(shop==='Steam'&&library===undefined&&currentSession(await local.get('steamSession'),shop)===false){
   const started=Date.now();
   const signed=await checkSteamSession(scanTimeout(7500));
   await recordSession(shop,signed,started);
   if(signed===false)return signedOut();
  }
  if(shop==='Epic Games')await verifyStoreHeader(shop);
  return report('Aucune offre détectée',scanHealth('discovery','empty'));
 }
 // Filter only the claim loop. Keep other offers and confirmed ownership.
 const candidates=due?games.filter(g=>due.includes(attemptId(g))):offer?games.filter(g=>claimKey(g)===offer):
  windowsOnly?games.filter(g=>g.kind==='Windows'):games;
 if(offer&&(due?!candidates.length:candidates.length!==1))return report('Aucune offre sélectionnée',scanHealth('eligibility','filtered'));
 const confirmed=selection?{...prior}:{},issues=[];
 let added=0,dlcAdded=0,missingBase=0,failed=0,unverified=0,skipped=0,attempts=0,retryAt=Infinity;
 for(const g of candidates){
  if(!await enabled(shop)||windowsOnly&&!await enabled('Microsoft'))return;
  if(!await eligible(shop,g))continue;
  attempts++;
  const catalogRow=games.catalog?.find(row=>claimKey(row)===claimKey(g))||g;
  const confirmation=offerId(g);
  if(g.owned||catalogRow.owned){
   catalogRow.owned=true;
   await recent.finish(g,'owned');
   if(prior[confirmation]>Date.now())confirmed[confirmation]=prior[confirmation];
   continue;
  }
  if(g.regionBlocked){
   issues.push({title:displayTitle(g),key:g.key,url:g.url,code:'region',reason:epicReasons.region});
   continue;
  }
  const earlier=recent.get(g);
  if(earlier){
   retryAt=Math.min(retryAt,earlier.until);
   if(shop==='Steam'&&steamIssueCodes.includes(earlier.reason))
    issues.push({title:displayTitle(g),key:g.key,url:g.url,code:earlier.reason,deferred:true});
   continue;
  }
  if(shop==='Steam'&&g.http){
   issues.push({title:displayTitle(g),key:g.key,url:g.url,code:'steamPageRead',http:g.http});
   continue;
  }
  await progress('Vérification · '+g.title);
  if(shop==='Steam'&&g.filtered&&!offer){skipped++;continue}
  if(!await eligible(shop,g))continue;
  await recent.begin(g);
  let outcome;
  try{outcome=await claim(shop,g,library)}catch{outcome='tab'}
  if(interrupted())return;
  if(shop==='Steam'&&outcome==='login'){
   // A single product page or rejected request cannot sign the whole store out.
   const started=Date.now();
   const fresh=await steamLibrary(probe);
   if(fresh===null){
    await recent.finish(g,'steamLibraryUnknown');
    await recordSession(shop,null,started);
    return noLibrary();
   }
   await recordSession(shop,!!fresh,started);
   if(!fresh)return signedOut();
   library=fresh;
   outcome=fresh.has(Number(g.key))?'owned':'steamSessionMismatch';
  }
  await recent.finish(g,outcome);
  if(outcome==='missing-base'){catalogRow.baseMissing=true;missingBase++;continue}
  if(shop==='Steam'&&!['claimed','owned'].includes(outcome)){
   const code=outcome==='tab'?'steamTab':steamIssueCodes.includes(outcome)?outcome:'steamOffer';
   issues.push({title:displayTitle(g),key:g.key,url:g.url,code,http:g.http});
   continue;
  }
  if(shop==='Epic Games'&&!['claimed','owned','login'].includes(outcome)){
   if(outcome==='region')catalogRow.regionBlocked=true;
   issues.push({title:displayTitle(g),key:g.key,url:g.url,code:outcome,reason:epicReasons[outcome]||'Ajout non confirmé'});
   if(outcome==='challenge')break;
   continue;
  }
  if(outcome?.redeem){
   const target=g.kind==='Windows'?'Microsoft':g.kind;
   const id='attente:'+g.key;
   catalogRow.owned=true;
   const entry={title:g.title,target,url:g.url+'/details',attempted:Date.now(),promo:legacyPage(outcome.promo)};
   await keepPending(id,entry,outcome.code);
   if(await redeemPending(id,entry,outcome.code))added++;
   else failed++;
   continue;
  }
  if(outcome==='unverified'){unverified++;continue}
  if(outcome==='challenge')return report('Vérification requise en boutique',scanHealth('submission','challenge','action'));
  if(outcome==='login'){
   await recordSession(shop,false);
   return signedOut();
  }
  if(outcome==='claimed'||outcome==='owned'){
   await recordSession(shop,true);
   catalogRow.owned=true;
   if(library)library.add(Number(g.key));
   if(cache)confirmed[confirmation]=Math.min(g.end||Infinity,Date.now()+12*hour);
  }
  if(outcome==='claimed'){
   const variant=offerVariant(g);
   await saveClaim(shop,g.key,{title:displayTitle(g),claimed:Date.now(),dlc:g.dlc,variant});
   if(typeof recordVerification==='function')await recordVerification(shop).catch(()=>{});
   if(g.dlc)dlcAdded++;
   added++;
  }else if(!['owned','unverified'].includes(outcome))failed++;
 }
 await saveCatalog(shop,games);
 if(cache)await cache.set({[cacheKey]:confirmed});
 const count=added-dlcAdded;
 const result=[count===1?'1 jeu ajouté':count?count+' jeux ajoutés':'',dlcAdded?'DLC ajoutés · '+dlcAdded:''].filter(Boolean).join(' · ');
 const issue=issues.find(i=>!i.deferred);
 if(issue){
  const health=scanHealth(failureStage(issue.code),issue.code,issue.code==='steamPageRead'?'network':'action',issue.http);
  const text=shop==='Steam'?issues.length+' à vérifier en boutique'+(added?' · '+result:''):
   (added?added+' ajouté(s) · ':'')+issues.length+' à vérifier · Radar ↗';
  return report(text,health,issues);
 }
 if(failed)return report(failed+' à vérifier en boutique',scanHealth('submission','blocked','action'));
 if(unverified)return report('Offres à vérifier dans Radar',scanHealth('eligibility','unverified','action'));
 if(added)return report(result,scanHealth('confirmation','claimed'),issues);
 if(Number.isFinite(retryAt))return report('Nouvel essai différé',{...scanHealth('cooldown','deferred','action'),retryAt},issues);
 if(!attempts)return report('Aucune offre sélectionnée',scanHealth('eligibility','filtered'));
 if(missingBase)return report('Jeu de base manquant',scanHealth('eligibility','missingBase'));
 if(skipped)return report(skipped+' exclu(s) par filtres',scanHealth('eligibility','filtered'));
 return report('Déjà dans la bibliothèque',scanHealth('library','owned'));
}
let busy=false,resetting=false,installing=false;
const jobs=new Set();
function track(job){
 jobs.add(job);
 const done=()=>jobs.delete(job);
 job.then(done,done);
 return job;
}
function check(force=false,listOnly=false,only=null,wheelOnly=false,offer=null,keyRequest=null){
 if(resetting||installing)return Promise.resolve();
 return track(runScan(force,listOnly,only,wheelOnly,offer,keyRequest));
}
async function runScan(force,listOnly,only,wheelOnly,offer,keyRequest){
 if(busy)return;
 busy=true;
 const started=Date.now();
 let result='error';
 try{
  windowUnavailable=false;
  runId=started;stopping=false;stepController=new AbortController();
  await local.set({running:started,cancelling:0,scanStep:null,scanResult:null});
  await chrome.action.setBadgeText({text:'…'});
  const prefs=await setting();
  const selection=only&&!wheelOnly?{shop:only,offer}:null;
  const active=prefs.enabled.filter(s=>!only||only===s);
  const hints=stopping||listOnly||wheelOnly||keyRequest||!active.length?[]:await sources(active,force,!selection).catch(()=>[]);
  const queue=wheelOnly||keyRequest?[]:shops.filter(s=>active.includes(s));
  const steps=queue.map(shop=>({shop}));
  if(!listOnly&&!selection){
   if(prefs.wheel&&active.includes('IndieGala'))steps.push({shop:'IndieGala',wheel:'wheel'});
   if(prefs.aksSpin&&(!only||only==='Allkeyshop'))steps.push({shop:'Allkeyshop',wheel:'aksSpin'});
  }
  if(!listOnly&&!wheelOnly&&(!selection||keyRequest)&&prefs.indieKeys&&active.includes('IndieGala'))
   steps.push({shop:'IndieGala',keys:true});
  const states=[];
  let index=0;
  for(const [position,step] of steps.entries()){
   const settings=await setting();
   if(stopping)break;
   const selected=s=>(s.shop==='Allkeyshop'||settings.enabled.includes(s.shop))&&(!s.wheel||settings[s.wheel])&&(!s.keys||settings.indieKeys);
   if(!selected(step))continue;
   const {shop,wheel}=step;
   currentShop=shop;
   currentWheel=step.keys?'indieKeys':wheel;
   stepController=new AbortController();
   const remaining=steps.slice(position).filter(selected);
   await local.set({scanStep:{shop,wheelOnly:!!wheel,...(step.keys?{keys:true}:{}),offer,index,total:index+remaining.length,time:Date.now()}});
   index++;
   try{
    if(step.keys)await checkIndieKeys(keyRequest);
    else if(wheel==='wheel')await checkWheel();
    else if(wheel==='aksSpin')await checkAllkeyshop();
    else{
     if(!listOnly&&!selection&&shop==='Prime Gaming'&&await enabled(shop)&&await chrome.permissions.contains(accessFor(shop)))await retryCodes();
     if(await enabled(shop)){
      const state=await scan(shop,hints,force,listOnly,selection);
      if(state?.result&&!interrupted())states.push(state);
     }
    }
   }catch(error){
    if(step.keys){
     if(!interrupted())await local.set({indieLibrary:{status:'unavailable',rows:[],missing:[],time:Date.now()}});
    }else if(wheel==='wheel')await wheelStatus('unknown');
    else if(wheel==='aksSpin')await saveRewardsStatus('unknown',Date.now());
    else{
     const changed=['StoreChangedError','SyntaxError'].includes(error?.name);
     const health=scanHealth('discovery',changed?'format':'unreachable',changed?'action':'network',error?.status);
     const state=await status(shop,changed?'Format de boutique à vérifier':'Accès impossible · nouvel essai prévu',null,health);
     if(state)states.push(state);
    }
   }
   if(interrupted()&&!wheel&&!step.keys){
    await local.set({[shop]:{text:stopping?'Collecte annulée':'Vérification ignorée',time:Date.now()}});
   }
   currentShop=null;currentWheel=null;
  }
  runId=0;
  if(!stopping&&!listOnly&&!wheelOnly&&states.length){
   const snapshot=await local.get({...defaults,language:'fr',activity:[]});
   await local.set({activity:[{started,manual:!!force,states},...snapshot.activity].slice(0,6)});
   if(snapshot.notify)await notifyResults(started,states,snapshot).catch(()=>{});
   if(states.some(s=>s.shop==='Epic Games'))await planEpicRetry().catch(()=>{});
   if(!selection){
    if(snapshot.autoClaim&&snapshot.hours!==0&&states.length&&states.every(x=>x.result==='network'))
     await chrome.alarms.create?.('offline',{delayInMinutes:15});
    else await chrome.alarms.clear?.('offline');
   }
  }
  const warning=await updateBadge();
  result=stopping?'cancelled':warning?'warning':'done';
 }finally{
  await releaseWorkspace();
  try{await local.set({running:0,cancelling:0,...(stopping||listOnly||only||wheelOnly?{}:{lastCheck:Date.now()}),scanResult:{started,result,...(only?{only}:{})},scanStep:null})}
  finally{busy=false;currentShop=null;currentWheel=null;runId=0;stepController=null;stopping=false}
 }
}
async function notifyResults(started,states,prefs){
 if(!chrome.notifications?.create||!await chrome.permissions.contains(accessFor('Notifications')))return;
 const failed=states.filter(s=>s.result!=='ok'&&s.stage!=='cooldown'&&!prefs.activity.some(row=>
  row.started>started-6*3600000&&row.states.some(old=>old.shop===s.shop&&old.reason===s.reason&&!!old.changed===!!s.changed)));
 const data=await local.get(historyStores.map(historyKey));
 const added=(await readHistory(data)).filter(g=>g.claimed>=started).length;
 if(!added&&!failed.length)return;
 const words=translations[prefs.language]||translations.fr;
 const message=[added?words.confirmedClaims+' · '+added:'',...failed.map(s=>s.shop+' · '+(s.changed?words.healthChanged:words.needsAttention))].filter(Boolean).join('\n');
 await chrome.notifications.create('fel-good',{type:'basic',title:'Fel Good',iconUrl:chrome.runtime.getURL('assets/icone.png'),message});
}
chrome.notifications?.onClicked?.addListener(id=>{
 if(id==='indie-unlock')void chrome.tabs.create({url:giftLibrary});
 if(id==='fel-good')void chrome.tabs.create({url:chrome.runtime.getURL('src/popup/panel.html')});
});
async function updateBadge(){
 const data=await local.get(null);
 const warning=(data.enabled?.includes('IndieGala')&&(data.wheel&&data.wheelIssue||(data.wheel||data.indieKeys)&&data.indieLocked||
  data.indieKeys&&data.indieLibrary?.rows?.some(r=>r.state==='retry')))||Object.keys(data).some(k=>k.startsWith('attente:'))||(data.enabled??defaults.enabled).some(s=>{
  const text=data[s]?.text;
  const connected=currentSession(data,s);
  if(typeof connected==='boolean'){
   if(!connected)return true;
   if(text==='Connexion requise')return false;
  }
  return data[s]?.health?data[s].health.result!=='ok'||!!data[s].issues?.length:/Connexion|vérifier|impossible|requis/.test(text);
 });
 await chrome.action.setBadgeText({text:warning?'!':''});
 return warning;
}
// The optional startup scan never moves the recurring alarm.
let scheduling=Promise.resolve();
function schedule(){
 if(resetting)return Promise.resolve({active:false});
 const work=scheduling.then(ensureAlarm);
 scheduling=work.catch(()=>{});
 return work;
}
// An independent alarm keeps an expiring promotion from waiting for a daily
// scan. It only covers a missing Get button and never changes the main plan.
async function planEpicRetry(){
 const key='attempts:Epic Games';
 const prefs=await local.get({...defaults,[key]:{}});
 const ready=prefs.autoClaim&&prefs.hours!==0&&prefs.enabled.includes('Epic Games');
 const now=Date.now();
 const next=ready?Math.min(...Object.values(prefs[key]).filter(a=>a?.retry&&a.end>now).map(a=>a.until)):Infinity;
 if(Number.isFinite(next)){
  await chrome.alarms.create('epic-retry',{when:Math.max(next,now+60000)});
 }else if((await chrome.alarms.get('epic-retry'))?.name==='epic-retry')await chrome.alarms.clear('epic-retry');
}
async function ensureAlarm(){
 await planEpicRetry();
 const {hours,enabled,aksSpin,checkOnStartup,intervalPlan,autoClaim,dailyHour}=await local.get({...defaults,intervalPlan:null});
 const current=await chrome.alarms.get('prise');
 const hasTasks=enabled.length>0||aksSpin;
 if(!hasTasks||!autoClaim||hours===0){
  if(current)await chrome.alarms.clear('prise');
  if(intervalPlan)await local.remove('intervalPlan');
  if(!hasTasks||!autoClaim){
   await chrome.alarms.clear('premiereConnexion');
   await chrome.alarms.clear('offline');
   return {active:false};
  }
  return {active:true,checkOnStartup:true,overdue:false};
 }
 if(hours===24&&Number.isInteger(dailyHour)&&dailyHour>=0&&dailyHour<24){
  const now=Date.now(),nextDate=new Date(now);
  nextDate.setHours(dailyHour,0,0,0);
  const overdue=intervalPlan?.dailyHour===dailyHour&&intervalPlan.next<=now;
  if(nextDate.getTime()<=now)nextDate.setDate(nextDate.getDate()+1);
  const next=nextDate.getTime();
  if(current?.scheduledTime!==next||current.periodInMinutes)await chrome.alarms.create('prise',{when:next});
  if(intervalPlan?.next!==next||intervalPlan?.dailyHour!==dailyHour)await local.set({intervalPlan:{dailyHour,next}});
  return {active:true,checkOnStartup,overdue};
 }
 const minutes=hours*60;
 const now=Date.now();
 const valid=current?.periodInMinutes===minutes;
 let next=valid?current.scheduledTime:
  !current&&intervalPlan?.minutes===minutes&&Number.isFinite(intervalPlan.next)?intervalPlan.next:now+minutes*60000;
 // Recover an overdue timer once, without replaying every missed interval.
 const overdue=next<=now;
 if(!valid||overdue){
  if(overdue)next=now+minutes*60000;
  await chrome.alarms.create('prise',{when:next,periodInMinutes:minutes});
 }
 if(intervalPlan?.next!==next||intervalPlan?.minutes!==minutes){
  await local.set({intervalPlan:{next,minutes}});
 }
 return {active:true,checkOnStartup,overdue};
}
let lastAutomatic=0;
async function endWelcome(){
 await chrome.alarms.clear('premiereConnexion');
 await local.remove('firstAt');
}
async function automaticCheck(){
 const now=Date.now();
 if(resetting||installing||now-lastAutomatic<60000)return;
 const {autoClaim,enabled,aksSpin,firstAt}=await local.get({...defaults,firstAt:null});
 if(!autoClaim||(!enabled.length&&!aksSpin)||firstAt>now)return;
 if(busy){
  if(firstAt)await chrome.alarms.create('premiereConnexion',{delayInMinutes:5});
  return;
 }
 if(firstAt)await endWelcome();
 lastAutomatic=now;
 return check();
}
chrome.runtime.onStartup.addListener(async()=>{
 await track(migrateHistory()).catch(()=>{});
 const plan=await schedule();
 if(!plan.active)return;
 const {firstAt}=await local.get({firstAt:null});
 if(firstAt>Date.now())await chrome.alarms.create('premiereConnexion',{when:firstAt});
 else if(firstAt||plan.checkOnStartup||plan.overdue)await automaticCheck();
});
chrome.runtime.onInstalled.addListener(async({reason})=>{
 if(reason==='update')await track(migrateHistory()).catch(()=>{});
 await local.remove('noTabs');
 if(reason==='install'){
  const firstAt=Date.now()+30*60000;
  await local.set({firstAt,welcome:true});
  await chrome.alarms.create('premiereConnexion',{when:firstAt});
 }else if(reason==='update')await local.remove('whatsNew');
 const plan=await schedule();
 if(reason==='install')await check(false,true);
 else if(plan.active&&plan.overdue)await automaticCheck();
});
chrome.alarms.onAlarm.addListener(async alarm=>{
 if(alarm.name==='itch-resume')return resumeItch();
 if(alarm.name==='epic-retry'){
  if(resetting)return;
  const key='attempts:Epic Games';
  const prefs=await local.get({...defaults,[key]:{}});
  if(!prefs.autoClaim||prefs.hours===0||!prefs.enabled.includes('Epic Games'))return;
  if(busy||installing){await planEpicRetry();return}
  const due=Object.entries(prefs[key]).filter(([,a])=>a?.retry&&a.until<=Date.now()&&a.end>Date.now());
  if(!due.length){await planEpicRetry();return}
  // One automatic scan for the due offers. No checkout or login override.
  for(const [id] of due)delete prefs[key][id];
  await local.set({[key]:prefs[key]});
  await check(false,false,'Epic Games',false,due.map(([id])=>id));
  await planEpicRetry();
  return;
 }
 if(!['prise','premiereConnexion','offline'].includes(alarm.name))return;
 const plan=await schedule();
 if(plan.active&&(alarm.name!=='prise'||(await setting()).hours!==0))await automaticCheck();
});

async function resetData(){
 if(resetting)return false;
 resetting=true;
 try{
  if(busy){
   stopping=true;
   stepController?.abort();
  }
  // Let in-flight confirmations and discovery finish before clearing their writes.
  await Promise.allSettled([...jobs,scheduling,historyQueue]);
  historyCache.clear();
  await chrome.alarms.clear('premiereConnexion');
  await chrome.alarms.clear('prise');
  await chrome.alarms.clear('epic-retry');
  await chrome.alarms.clear('itch-resume');
  await chrome.alarms.clear('offline');
  if(typeof updateFolder==='function')await updateFolder(null).catch(()=>{});
  await chrome.storage.session.clear();
  await local.clear();
  await chrome.action.setBadgeText({text:''});
  lastAutomatic=0;
  await ensureAlarm();
  return true;
 }finally{resetting=false}
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if(m?.installRelease){
  if(typeof runInstaller!=='function'||s.url?.split('#')[0]!==chrome.runtime.getURL(updatePage)||
    busy||resetting||installing||jobs.size){reply({status:'busy'});return}
  installing=true;
  void runInstaller(m.installRelease,reply);
  return true;
 }
 if(installing){reply(false);return}
 if(m==='reset-data'){
  if(s.url!==chrome.runtime.getURL('src/popup/panel.html')){reply(false);return}
  resetData().then(reply,()=>reply(false));return true;
 }
 if(resetting){reply(false);return}
 if(m?.indieKeys!==undefined){
  if(s.url?.split('#')[0]!==chrome.runtime.getURL('src/popup/panel.html')||busy||
     typeof m.indieKeys!=='string'||!/^(scan|[a-f0-9]{32})$/.test(m.indieKeys)){reply(false);return}
  void check(true,false,'IndieGala',false,null,m.indieKeys);
  reply(true);return;
 }
 if(m==='aks-observed'||m?.aksObserved===true){
  track(markObservedSpin(s,m?.label)).then(reply,()=>reply(false));return true;
 }
 if(m?.claimShop!==undefined){
  const {claimShop,offer}=m;
  if(s.url?.split('#')[0]!==chrome.runtime.getURL('src/popup/panel.html')||busy||!shops.includes(claimShop)||
     (offer!==null&&(claimShop==='Microsoft'||typeof offer!=='string'||!offer.length||offer.length>2048))){
   reply(false);return;
  }
  void check(true,false,claimShop,false,offer);
  reply(true);return;
 }
 if(m==='indie-wheel'||m==='aks-wheel'){
  if(s.url?.split('#')[0]!==chrome.runtime.getURL('src/popup/panel.html')||busy){reply(false);return}
  void check(true,false,m==='aks-wheel'?'Allkeyshop':'IndieGala',true);
  reply(true);return;
 }
 if(m?.toggle){
  if(s.url?.split('#')[0]!==chrome.runtime.getURL('src/popup/panel.html')){reply(false);return}
  queueAccess(()=>changeSwitch(m)).then(reply,()=>reply(false));return true;
 }
 if(m?.cancel){
  if(m.cancel!==runId||stopping){reply(false);return}
  stopping=true;
  void local.set({cancelling:runId});
  stepController.abort();
  reply(true);return;
 }
 if(m==='scan'||m==='catalog'||m?.retry||m?.redeem||m?.forget||m?.recover||m?.manualLegacy){
  if(s.url?.split('#')[0]!==chrome.runtime.getURL('src/popup/panel.html')||busy){reply(false);return}
  if(m.manualLegacy){
   if(!String(m.manualLegacy).startsWith('attente:')){reply(false);return}
   track(openLegacyForm(m.manualLegacy)).then(reply,()=>reply(false));return true;
  }
  if(m.forget){
   if(!String(m.forget).startsWith('attente:')){reply(false);return}
   track(clearPending(m.forget)).then(()=>reply(true),()=>reply(false));return true;
  }
  if(m.redeem||m.recover){
   if(!String(m.redeem||m.recover).startsWith('attente:')){reply(false);return}
   track(retryOne(m.redeem||m.recover,!!m.recover)).then(()=>reply(true),()=>reply(false));return true;
  }
  if(m.retry&&!shops.includes(m.retry)){reply(false);return}
  if(m!=='catalog')void endWelcome();
  void check(true,m==='catalog',m.retry);
  reply(true);return;
 }
 if(m==='feeds'){track(setting().then(s=>sources(s.enabled,true))).then(()=>reply(true),()=>reply(false));return true}
});
chrome.storage.local.onChanged.addListener(c=>{
 if(resetting)return;
 if(c.epicCountry){
  if(currentShop==='Epic Games')stepController?.abort();
  void chrome.storage.session?.remove('confirmed:Epic Games');
  void local.remove('attempts:Epic Games');
  void chrome.alarms.clear('epic-retry');
 }
 if(c.autoClaim?.newValue===false||c.enabled?.oldValue?.includes('itch.io')&&!c.enabled.newValue?.includes('itch.io')){
  void chrome.alarms.clear?.('itch-resume');
  void local.remove(c.enabled?['itchWalk','itchRadar']:['itchWalk']);
 }
 if(currentWheel&&c[currentWheel]&&!c[currentWheel].newValue)stepController.abort();
 if(currentWheel==='indieKeys'&&(c.indieAuto?.newValue===false||c.enabled?.oldValue?.includes('Steam')&&
    !(c.enabled.newValue??defaults.enabled).includes('Steam')))stepController.abort();
 if(currentShop&&currentShop!=='Allkeyshop'&&c.enabled&&!(c.enabled.newValue??defaults.enabled).includes(currentShop))stepController.abort();
 if(!busy&&(c.wheel||c.wheelIssue||c.indieLocked||c.indieKeys||c.indieLibrary||stores.some(shop=>c[sessionKey(shop)])||c.enabled||Object.keys(c).some(k=>k.startsWith('attente:'))))void updateBadge();
 if(c.notify?.newValue||c.enabled||c.wheel||c.indieKeys)void track(local.get({...defaults,indieLocked:false}).then(p=>{
  if(p.indieLocked)return setIndieLock(p.enabled.includes('IndieGala')&&(p.wheel||p.indieKeys));
 }));
 if(c.autoClaim?.newValue===false)void local.remove('firstAt');
 else if(c.enabled||c.aksSpin)void setting().then(s=>{if(!s.aksSpin&&!s.enabled.length)return local.remove('firstAt')});
 if(c.hours||c.enabled||c.aksSpin||c.dailyHour||c.autoClaim)void schedule().then(plan=>{if(plan.overdue)return automaticCheck()});
 for(const shop of stores){
  const signedOut=c[sessionKey(shop)]?.newValue?.connected===false;
  const disabled=c.enabled&&!(c.enabled.newValue??defaults.enabled).includes(shop);
  if(usesClaimHistory(shop)&&(signedOut||disabled))void local.set({['recheckAfter:'+shop]:Date.now()});
  if(signedOut||disabled){
   void local.remove('attempts:'+shop);
   void chrome.storage.session?.remove('confirmed:'+shop);
  }
 }
});

// User-initiated manual activation. Leave the form open and never submit.
async function openLegacyForm(id){
 const entry=(await local.get(id))[id];
 const url=legacyPage(entry?.promo);
 const code=(await chrome.storage.session.get(codeKey(id)))[codeKey(id)];
 if(!url||entry.target!=='Legacy'||!code||!await chrome.permissions.contains(accessFor('Legacy')))return false;
 const tab=await chrome.tabs.create({url,active:true});
 for(let n=0;n<24&&!resetting;n++){
  await new Promise(resolve=>setTimeout(resolve,500));
  const current=await chrome.tabs.get(tab.id);
  if(current.status!=='complete'||current.pendingUrl)continue;
  if(resetting||legacyPage(current.url)!==url)return false;
  const target={tabId:tab.id};
  await chrome.scripting.executeScript({target,files:['src/config.js']});
  const [answer]=await chrome.scripting.executeScript({target,func:fillLegacy,args:[url,code,'']});
  return answer?.result==='manual';
 }
 return false;
}
// On a later browser session the popup can recover a code without submitting it.
async function recoverCode(id,entry){
 if(validGift(entry.url)&&await enabled('IndieGala')&&await chrome.permissions.contains(accessFor('Wheel'))){
  const gifts=await background(giftLibrary,run=>run(giftList));
  const gift=gifts?.find(g=>g.url===entry.url);
  if(!gift)return;
  const keys=await background(gift.url,run=>run(giftKeys,[gift.url,gift.password]));
  const matching=keys.filter(k=>k.title===entry.title&&k.steam===(entry.target==='Steam'));
  if(matching.length===1&&matching[0].code)await keepPending(id,entry,matching[0].code);
  return;
 }
 const kind=entry.target==='Microsoft'?'Windows':entry.target;
 if(!['GOG','Legacy','Windows'].includes(kind)||!await enabled('Prime Gaming')||
    !await chrome.permissions.contains(accessFor('Prime Gaming'))||!lunaOrigin(new URL(entry.url))||
    detectExternalPlatform(entry.url)!==kind||!entry.url.endsWith('/details'))return;
 const result=await background(entry.url,run=>run(readPendingCode,[entry.url,kind]));
 if(result?.code)await keepPending(id,{...entry,promo:legacyPage(result.promo)||entry.promo||null},result.code);
}
async function retryOne(id,recover=false){
 busy=true;
 stepController=new AbortController();
 try{
  const entry=(await local.get(id))[id];
  if(!entry)return;
  if(recover){await recoverCode(id,entry);return}
  if(entry.target==='Steam'){
   const key=codeKey(id);
   const code=(await chrome.storage.session.get(key))[key];
   if(code)await activatePrize(id,entry,code);
  }else if(await chrome.permissions.contains(accessFor('Prime Gaming')))await retryCodes(id);
 }finally{
  await releaseWorkspace();
  busy=false;stepController=null;
  await updateBadge();
 }
}
async function activate(target,code,title){
 const ms=target==='Microsoft';
 if(ms&&!/^[A-Z0-9]{5}(?:-[A-Z0-9]{5}){4}$/.test(code))return false;
 if(!ms&&(target!=='GOG'||!/^[A-Z0-9]{12,24}$/.test(code)))return false;
 const kind=ms?'Windows':'GOG';
 return background(ms?redeemURL:'https://www.gog.com/en/redeem',async(run,{tabId})=>{
  for(let n=0;n<18;n++){
   if(!activeTargets(await setting()).includes(kind)||!await enabled('Prime Gaming'))return false;
   const frames=await chrome.scripting.executeScript({target:{tabId,allFrames:true},func:identifyForm,args:[kind]});
   const found=frames.filter(f=>f.result);
   if(found.length===1&&(found[0].documentId||Number.isInteger(found[0].frameId))){
    const frame=found[0].documentId?{tabId,documentIds:[found[0].documentId]}:{tabId,frameIds:[found[0].frameId]};
    if(found[0].frameId!==0)await chrome.scripting.executeScript({target:frame,files:['src/stores/engine.js','src/stores/extras.js']});
    if(!activeTargets(await setting()).includes(kind)||!await enabled('Prime Gaming'))return false;
    const [answer]=await chrome.scripting.executeScript({target:frame,func:submitFreeCode,args:[kind,code,title,true]});
    return answer?.result===true;
   }
   await sleep(1000);
  }
  return false;
 });
}
// Store the recovery link locally. The secret itself lives in session storage.
const codeKey=id=>'code:'+id;
async function keepPending(id,entry,code){
 await local.set({[id]:entry});
 if(typeof code==='string'&&code.length&&code.length<=128)await chrome.storage.session?.set({[codeKey(id)]:code});
}
async function clearPending(id){
 await chrome.storage.session?.remove(codeKey(id));
 await local.remove(id);
}
async function submitLegacy(entry,code){
 const url=legacyPage(entry.promo);
 const {legacyEmail}=await setting();
 if(!url||!validEmail(legacyEmail)||!await chrome.permissions.contains(accessFor('Legacy')))return false;
 return background(url,async(run,{tabId})=>{
  const prefs=await setting();
  if(!prefs.enabled.includes('Prime Gaming')||!activeTargets(prefs).includes('Legacy')||prefs.legacyEmail!==legacyEmail)return false;
  const slug=new URL(url).pathname.match(/^\/([\w-]+)-luna\/?$/)?.[1];
  // Navigation can tear down the injected script during requestSubmit.
  try{if(await run(fillLegacy,[url,code,legacyEmail])!=='submitted')return false}catch{}
  for(let n=0;n<22&&!interrupted();n++){
   await sleep(950);
   const tab=await chrome.tabs.get(tabId);
   if(tab.status!=='complete'||!tab.url)continue;
   if(storeOf(tab.url)!=='Legacy'||new URL(tab.url).searchParams.has('error'))return false;
   if(await run(legacySuccess,[slug||'']))return true;
  }
  return false;
 });
}
async function redeemPending(id,entry,code){
 if(!code||!await enabled('Prime Gaming'))return false;
 const {target,title}=entry;
 const kind=target==='Microsoft'?'Windows':target;
 if(!['GOG','Windows','Legacy'].includes(kind)||!activeTargets(await setting()).includes(kind))return false;
 if(kind==='Windows'&&(!await enabled('Microsoft')||!await chrome.permissions.contains(accessFor('Microsoft'))))return false;
 let ok=false;
 try{ok=target==='Legacy'?await submitLegacy(entry,code):await activate(target,code,title)}catch{}
 if(!ok)return false;
 if(target!=='Legacy')await recordSession(target,true);
 const shop=target==='Legacy'?'Legacy Games':target;
 await saveClaim(shop,id.slice(8),{title,claimed:Date.now()});
 await clearPending(id);
 return true;
}
async function retryCodes(only=null,target=null){
 const data=await local.get(null);
 for(const [id,p] of Object.entries(data)){
  if(!id.startsWith('attente:')||only&&id!==only||target&&p.target!==target||!['Microsoft','GOG','Legacy'].includes(p.target))continue;
  if(!only&&Date.now()-p.attempted<300000||!await enabled('Prime Gaming'))continue;
  try{
   const kind=p.target==='Microsoft'?'Windows':p.target;
   if(!activeTargets(data).includes(kind)||kind==='Windows'&&!await enabled('Microsoft'))continue;
   if(!lunaOrigin(new URL(p.url))||detectExternalPlatform(p.url)!==kind||!p.url.endsWith('/details'))continue;
   const entry={...p,attempted:Date.now()};
   await local.set({[id]:entry});
   const saved=await chrome.storage.session?.get(codeKey(id));
   let code=saved?.[codeKey(id)];
   if(!code){
    const info=await background(p.url,run=>run(readPendingCode,[p.url,kind]));
    code=typeof info==='string'?info:info?.code;
    entry.promo=legacyPage(info?.promo)||entry.promo||null;
    if(!(await local.get(id))[id])continue;
    await keepPending(id,entry,code);
   }
   if((await local.get(id))[id])await redeemPending(id,entry,code);
  }catch{}
 }
}

// Recheck hydrated headers after login redirects, including when the popup closed.
async function observeStore(tab){
 const shop=storeOf(tab.url);
 if(!shop||!await enabled(shop))return;
 if(shop==='IndieGala'&&tab.url.split(/[?#]/)[0].replace(/\/$/,'')===giftLibrary){
  const prefs=await setting();
  if((prefs.wheel||prefs.indieKeys)&&await chrome.permissions.contains(accessFor('Wheel'))){
   const [r]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:indieLockState});
   await setIndieLock(r?.result);
  }
  return;
 }
 if(optional[shop]&&!await chrome.permissions.contains(accessFor(shop)))return;
 const started=Date.now();
 if(shop==='GOG'){
  const response=await fetch('https://www.gog.com/userData.json',{credentials:'include',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
  if(response.ok)await recordSession(shop,(await response.json()).isLoggedIn,started);
  return;
 }
 for(const delay of [600,1800,4000]){
  await sleep(delay);
  if(resetting)return;
  const current=await chrome.tabs.get(tab.id);
  if(current.url!==tab.url)return;
  let answer=await probeTab(shop,current);
  if(shop==='Steam'&&answer===false){
   if(delay===600)continue;
   answer=await checkSteamSession();
   if(resetting||!await enabled(shop))return;
  }
  if(typeof answer==='boolean'){
   await recordSession(shop,answer,started);
   if(shop==='Epic Games'&&answer&&!await captureEpicCountry(current))continue;
   if(answer||shop==='Steam'||shop==='IndieGala')return;
  }
 }
}
chrome.tabs.onUpdated?.addListener((id,change,tab)=>{
 if(workTabs.has(id)||resetting||installing||change.status!=='complete'||!tab.url)return;
 if(isRewardsPage(tab.url))void track(observeRewards(tab)).catch(()=>{});
 else{
  const shop=storeOf(tab.url);
  if(shop&&(tab.active||shop==='Epic Games'||shop==='IndieGala'&&tab.url.startsWith(giftLibrary)))void track(observeStore(tab)).catch(()=>{});
 }
});

// Check client-rendered stores during an enabled scan even without a game/code.
// This is a read-only probe. Never submit a form or interact with sign-in pages.
async function verifyStoreHeader(shop){
 const started=Date.now();

 try{
  const url=storePages[shop];
  const [existing]=await chrome.tabs.query({url:new URL(url).origin+'/*',discarded:false});
  if(!existing)return;
  const tab=existing;
  for(let n=0;n<10;n++){
   if(!await enabled(shop))return;
   const current=await chrome.tabs.get(tab.id);
   if(current.status==='complete'){
    if(storeOf(current.url)!==shop)return;
    const value=await probeTab(shop,current);
    if(value===true||value===false&&n>=3){
     await recordSession(shop,value,started);
     return;
    }
   }
   await sleep(850);
  }
 }catch{/* Treat missing access and timeouts as unknown. */}
}
