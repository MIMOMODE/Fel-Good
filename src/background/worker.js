// Fel Good • GPL-3.0
importScripts('../config.js','../epic-region.js','../stores/engine.js','../stores/stores.js','../stores/extras.js','discovery.js','silent.js','wheel.js','allkeyshop.js','access.js','../update-folder.js','../popup/updates.js','archive.js','install-release.js');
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
const status=(shop,text,issues)=>interrupted()?undefined:local.set({[shop]:{text,time:Date.now(),...(issues?.length?{issues}:{})}});
async function request(url){
 const r=await fetchWithRetry(url,{redirect:"error",cache:'no-store',credentials:'omit',signal:scanTimeout(18000)},undefined,sleep);
 if(!r.ok)throw Error('Catalogue indisponible');
 return r;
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
   const lookup=await fetchPrimeLookup((u,options)=>fetch(u,{...options,cache:'no-store',redirect:'error'}),origin);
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
 const [games,dlc]=await Promise.all([
  steamSearch().catch(()=>null),
  steamDlc?steamSearch(true).catch(()=>null):[]
 ]);
 let base=games;
 if(!base){
  const started=Date.now();
  const result=await background(STEAM_GAMES_URL,run=>run(steamList)).catch(()=>null);
  if(!result&&!dlc?.length)throw Error('Steam');
  if(result){
   if(result.login===true)await recordSession(shop,true,started);
   if(result.login===null&&!result.games?.length&&!dlc?.length)throw Error('Session inconnue');
  }
  base=result?.games;
 }
 const offers=await steamHints([...(base||[]),...(dlc||[])],hints);
 // Process games first so a newly verified license can unlock a DLC in the same scan.
 offers.sort((a,b)=>Number(!!a.dlc)-Number(!!b.dlc));
 offers.failures=[...(!base?['Steam']:[]),...(!dlc?['Steam DLC']:[])];
 return offers;
}
async function claim(shop,game,library){
 if(!await eligible(shop,game))return 'blocked';
 if(game.owned)return 'owned';
 const direct=await directClaim(shop,game,library);
 if(direct!=='fallback')return direct;
 if(game.dlc||!await eligible(shop,game))return 'blocked';
 return background(game.url,async(run,target,handoff)=>{
  if(!await eligible(shop,game))return 'blocked';
  if(shop==='IndieGala')return run(indieClaim,[game]);
  if(shop==='Prime Gaming')return run(primeClaim,[game]);
  if(shop==='GOG')return run(gogClaim,[game.title]);
  const epic=shop==='Epic Games';
  if(epic)await recordSession(shop,await run(readStoreHeader,[shop]));

  let phase='start',framePending=false,priceChecks=0,until=0;
  for(let i=0;i<(epic?50:12);i++){
   if(!await eligible(shop,game))return 'blocked';
   let result;
   try{
    if(until){
     if(Date.now()>until)return 'challenge';
     // A human challenge may reload the same product and reset the isolated world.
     if(!await run(()=>typeof epicStep==='function')){
      await chrome.scripting.executeScript({target,files:['src/config.js','src/stores/engine.js','src/stores/stores.js']});
     }
    }
    result=epic?await run(epicStep,[game.key,game.end,phase,game.fromFeed===true,game.title,!!game.bundle]):
      await run(steamStep,[game.key,phase!=='start']);
    if(!epic&&Number.isSafeInteger(result?.packageId)){
     phase='submitted';
     result=await run(addToCartInMainWorld,[result.packageId],'MAIN')?'submitted':'blocked';
    }
   }catch(e){
    if(until&&Date.now()<until){
     const current=await chrome.tabs.get(target.tabId);
     if(!sameProduct(game.url,current.url))return 'redirect';
     await sleep(2000);i--;continue;
    }
    if(!epic&&phase!=='start'){await sleep(2000);continue}
    throw e;
   }
   if(epic&&result==='challenge'&&await handoff()){
    until||=Date.now()+15*60000;
    if(Date.now()>until)return 'challenge';
    await sleep(2000);i--;continue;
   }
   if(epic&&result?.priceIssue){
    if(++priceChecks>=4)return result.priceIssue;
    result='wait';
   }
   framePending=result==='framePending';
   if(framePending)result='wait';
   if(['submitted','ordered'].includes(result))phase=result;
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
 const rows=(games.catalog||games).slice(0,250).map(g=>({
  key:g.key,title:g.title,shop,img:coverURL(g.img),url:g.link||g.url,end:g.end||null,start:g.start||null,
  ...(g.bundle?{bundle:true}:{}),...(g.sale?{sale:true}:{}),...(available&&!available.has(claimKey(g))?{unavailable:true}:{}),
  ...(g.dlc?{dlc:true,baseMissing:!!g.baseMissing}:{}),...(g.libraryUnknown?{libraryUnknown:true}:{}),
  upcoming:!!g.upcoming,mobile:g.mobile||null,owned:!!g.owned,kind:g.kind||null,score:g.score,filtered:g.filtered||false
 }));
 await local.set({['catalog:'+shop]:{time:Date.now(),rows,failures:games.failures||[],...(shop==='Epic Games'?{country:games.country||null}:{})}});
}
async function eligible(shop,g){
 const prefs=await setting();
 if(interrupted()||!prefs.enabled.includes(shop)||g.upcoming||g.start>Date.now()||g.end&&g.end<=Date.now())return false;
 if(shop==='Steam')return !g.dlc||prefs.steamDlc===true;
 if(shop==='Epic Games')return (!g.country||!prefs.epicCountry||g.country===prefs.epicCountry)&&(!g.sale||prefs.epicSalesOn)&&(!g.mobile||prefs[g.mobile]);
 if(shop!=='Prime Gaming')return true;
 const t=g.kind==='internal'?'AmazonGames':g.kind;
 if(!activeTargets(prefs).includes(t))return false;
 if(t==='Windows')return prefs.enabled.includes('Microsoft')&&chrome.permissions.contains(accessFor('Microsoft'));
 if(t==='Legacy')return chrome.permissions.contains(accessFor('Legacy'));
 return true;
}
// These stores do not include ownership in their public listings. Reuse only
// confirmed claims in this profile, until a sign-out or store switch is seen.
const usesClaimHistory=shop=>shop==='Epic Games'||shop==='IndieGala';
const offerVariant=g=>g.mobile||(g.bundle?'bundle':'');
const offerId=g=>offerVariant(g)?offerVariant(g)+':'+g.key:g.key;
async function markPreviousClaims(shop,games){
 const after='recheckAfter:'+shop;
 const prefix='jeu:'+shop+':';
 const saved=await local.get([after,...games.map(g=>prefix+g.key)]);
 for(const g of games){
  const entry=saved[prefix+g.key];
  if(!g.upcoming&&entry?.shop===shop&&entry.claimed>(saved[after]||0)&&(entry.variant||'')===offerVariant(g))g.owned=true;
 }
}
async function prepareSteamCatalog(games,listOnly){
 const started=Date.now();
 const library=await steamLibrary();
 if(library!==null)await recordSession('Steam',!!library,started);
 for(let i=games.length-1;i>=0;i--){
  if(interrupted())break;
  const game=games[i];
  game.owned=!!library&&library.has(Number(game.key));
  game.libraryUnknown=!library;
  if(!library||game.owned||!await eligible('Steam',game))continue;
  const app=await steamDetails(game.key).catch(()=>null);
  if(steamPaidOffer(app,game)){
   games.splice(i,1);
   continue;
  }
  // Reuse this response within the scan. saveCatalog only stores display fields.
  game.steamInfo=app;
  if(listOnly&&game.dlc){
   const base=steamBaseId(app,game.key);
   if(base)game.baseMissing=!library.has(base);
  }
 }
 return library;
}
async function scan(shop,hints=[],force=false,listOnly=false,selection=null){
 const windowsOnly=selection?.shop==='Microsoft';
 const offer=selection?.offer;
 const report=(...args)=>status(selection?.shop||shop,...args);
 if(windowsOnly){
  if(!await enabled('Prime Gaming'))return report('Activez aussi Prime Gaming');
  if(!await enabled('Microsoft')||!await chrome.permissions.contains(accessFor('Microsoft')))return report('Autorisation requise');
  // Microsoft is a redemption destination. Its games originate in Prime.
  shop='Prime Gaming';
 }
 if(optional[shop]&&!await chrome.permissions.contains(accessFor(shop)))return report('Autorisation requise');
 if(shop==='Microsoft'){await verifyStoreHeader(shop);return}
 if(!listOnly)await report('Recherche en cours…');
 if(windowsOnly)await retryCodes(null,'Microsoft');
 const games=await discover(shop,hints);
 if(games==='no-prime'){
  await saveCatalog(shop,[]);return report('Abonnement Prime requis');
 }
 if(!games){await saveCatalog(shop,[]);await recordSession(shop,false);return report('Connexion requise')}
 let library;
 if(shop==='Steam'&&games.length)library=await prepareSteamCatalog(games,listOnly);
 const cacheKey='confirmed:'+shop;
 const cache=shop==='Steam'||shop==='Prime Gaming'?null:chrome.storage.session;
 const prior=cache&&(!force||selection||usesClaimHistory(shop))?(await cache.get(cacheKey))[cacheKey]||{}:{};
 if(usesClaimHistory(shop))await markPreviousClaims(shop,games);
 for(const row of games.catalog||games){
  if(prior[offerId(row)]>Date.now())row.owned=true;
 }
 await saveCatalog(shop,games);
 if(games.countryMissing)return report('Pays de la boutique à vérifier');
 if(listOnly)return;
 if(library===false)return report('Connexion requise');
 if(library===null)return report('Vérification de la bibliothèque impossible');
 if(!games.length){
  if(shop==='Steam'&&games.failures?.length)return report('Accès impossible · nouvel essai prévu');
  if(shop==='Steam'&&library===undefined&&currentSession(await local.get('steamSession'),shop)===false){
   const started=Date.now();
   const signed=await checkSteamSession(scanTimeout(7500));
   await recordSession(shop,signed,started);
   if(signed===false)return report('Connexion requise');
  }
  if(shop==='Epic Games')await verifyStoreHeader(shop);
  return report('Aucune offre détectée');
 }
 // Filter only the claim loop. Keep other offers and confirmed ownership.
 const candidates=offer?games.filter(g=>claimKey(g)===offer):
  windowsOnly?games.filter(g=>g.kind==='Windows'):games;
 if(offer&&candidates.length!==1)return report('Aucune offre sélectionnée');
 const confirmed=selection?{...prior}:{},issues=[];
 let added=0,dlcAdded=0,missingBase=0,failed=0,unverified=0,skipped=0,attempts=0;
 for(const g of candidates){
  if(!await enabled(shop)||windowsOnly&&!await enabled('Microsoft'))return;
  if(!await eligible(shop,g))continue;
  attempts++;
  const catalogRow=games.catalog?.find(row=>claimKey(row)===claimKey(g))||g;
  const confirmation=offerId(g);
  if(g.owned||catalogRow.owned){
   catalogRow.owned=true;
   if(prior[confirmation]>Date.now())confirmed[confirmation]=prior[confirmation];
   continue;
  }
  await report('Vérification · '+g.title);
  if(shop==='Steam'&&!g.dlc){
   const {steamMinimum}=await setting();
   if(Number.isInteger(steamMinimum)&&steamMinimum>0){
    try{
     g.score=await steamScore(g.key);
     if(g.score===null||g.score<steamMinimum){skipped++;g.filtered=true;continue}
    }catch{
     // A lookup outage is not a negative review verdict.
     g.score='unavailable';
    }
   }
  }
  if(!await eligible(shop,g))continue;
  let outcome;
  try{outcome=await claim(shop,g,library)}catch{outcome='tab'}
  if(outcome==='missing-base'){catalogRow.baseMissing=true;missingBase++;continue}
  if(shop==='Steam'&&outcome==='login'){
   // A single product page or rejected request cannot sign the whole store out.
   const started=Date.now();
   const fresh=await steamLibrary();
   if(fresh===null)return report('Vérification de la bibliothèque impossible');
   await recordSession(shop,!!fresh,started);
   if(!fresh)return report('Connexion requise');
   library=fresh;
   outcome=fresh.has(Number(g.key))?'owned':'steamSessionMismatch';
  }
  if(shop==='Steam'&&!['claimed','owned'].includes(outcome)){
   const code=outcome==='tab'?'steamTab':steamIssueCodes.includes(outcome)?outcome:'steamOffer';
   issues.push({title:displayTitle(g),key:g.key,url:g.url,code});
   continue;
  }
  if(shop==='Epic Games'&&!['claimed','owned','login'].includes(outcome)){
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
  if(outcome==='challenge')return report('Vérification requise en boutique');
  if(outcome==='login'){
   await recordSession(shop,false);
   return report('Connexion requise');
  }
  if(outcome==='claimed'||outcome==='owned'){
   await recordSession(shop,true);
   catalogRow.owned=true;
   if(library)library.add(Number(g.key));
   if(cache)confirmed[confirmation]=Math.min(g.end||Infinity,Date.now()+12*hour);
  }
  if(outcome==='claimed'){
   const id='jeu:'+shop+':'+g.key;
   const variant=offerVariant(g);
   await local.set({[id]:{shop,title:displayTitle(g),claimed:Date.now(),...(g.dlc?{dlc:true}:{}),...(variant?{variant}:{})}});
   if(g.dlc)dlcAdded++;
   added++;
  }else if(!['owned','unverified'].includes(outcome))failed++;
 }
 await saveCatalog(shop,games);
 if(cache)await cache.set({[cacheKey]:confirmed});
 const count=added-dlcAdded;
 const result=[count===1?'1 jeu ajouté':count?count+' jeux ajoutés':'',dlcAdded?'DLC ajoutés · '+dlcAdded:''].filter(Boolean).join(' · ');
 if(shop==='Steam'&&issues.length)return report(issues.length+' à vérifier en boutique'+(added?' · '+result:''),issues);
 if(issues.length)return report((added?added+' ajouté(s) · ':'')+issues.length+' à vérifier · Radar ↗',issues);
 if(issues.length===0&&!failed&&!added&&!unverified){
  if(!attempts)return report('Aucune offre sélectionnée');
  if(missingBase)return report('Jeu de base manquant');
  if(skipped)return report(skipped+' exclu(s) par note');
 }
 await report(failed?failed+' à vérifier en boutique':added?result:unverified?'Offres à vérifier dans Radar':'Déjà dans la bibliothèque');
}
let busy=false,resetting=false,installing=false;
const jobs=new Set();
function track(job){
 jobs.add(job);
 const done=()=>jobs.delete(job);
 job.then(done,done);
 return job;
}
function check(force=false,listOnly=false,only=null,wheelOnly=false,offer=null){
 if(resetting||installing)return Promise.resolve();
 return track(runScan(force,listOnly,only,wheelOnly,offer));
}
async function runScan(force,listOnly,only,wheelOnly,offer){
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
  const hints=stopping||listOnly||wheelOnly||!active.length?[]:await sources(active,force,!selection).catch(()=>[]);
  const queue=wheelOnly?[]:shops.filter(s=>active.includes(s));
  const steps=queue.map(shop=>({shop}));
  if(!listOnly&&!selection){
   if(prefs.wheel&&active.includes('IndieGala'))steps.push({shop:'IndieGala',wheel:'wheel'});
   if(prefs.aksSpin&&(!only||only==='Allkeyshop'))steps.push({shop:'Allkeyshop',wheel:'aksSpin'});
  }
  let index=0;
  for(const [position,step] of steps.entries()){
   const settings=await setting();
   if(stopping)break;
   const selected=s=>(s.shop==='Allkeyshop'||settings.enabled.includes(s.shop))&&(!s.wheel||settings[s.wheel]);
   if(!selected(step))continue;
   const {shop,wheel}=step;
   currentShop=shop;
   currentWheel=wheel;
   stepController=new AbortController();
   const remaining=steps.slice(position).filter(selected);
   await local.set({scanStep:{shop,wheelOnly:!!wheel,offer,index,total:index+remaining.length,time:Date.now()}});
   index++;
   try{
    if(wheel==='wheel')await checkWheel();
    else if(wheel==='aksSpin')await checkAllkeyshop();
    else{
     if(!listOnly&&!selection&&shop==='Prime Gaming'&&await enabled(shop)&&await chrome.permissions.contains(accessFor(shop)))await retryCodes();
     if(await enabled(shop))await scan(shop,hints,force,listOnly,selection);
    }
   }catch(error){
    if(wheel==='wheel')await wheelStatus('unknown');
    else if(wheel==='aksSpin')await saveRewardsStatus('unknown',Date.now());
    else await status(shop,error?.name==='StoreChangedError'?'Format de boutique à vérifier':'Accès impossible · nouvel essai prévu');
   }
   if(interrupted()&&!wheel){
    await local.set({[shop]:{text:stopping?'Collecte annulée':'Vérification ignorée',time:Date.now()}});
   }
   currentShop=null;currentWheel=null;
  }
  runId=0;
  if(!stopping&&!listOnly&&!wheelOnly){
   const snapshot=await local.get({...defaults,...Object.fromEntries(queue.map(shop=>[shop,null])),activity:[]});
   const states=queue.filter(shop=>shop!=='Microsoft').map(shop=>{
    const message=snapshot[shop]?.text||'';
    const result=/impossible/.test(message)?'network':/Connexion/.test(message)?'login':
      /requi|vérifier/.test(message)?'action':'ok';
    return {shop,result};
   });
   await local.set({activity:[{started,manual:!!force,states},...snapshot.activity].slice(0,15)});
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
async function updateBadge(){
 const data=await local.get(null);
 const warning=(data.wheel&&data.wheelIssue&&data.enabled?.includes('IndieGala'))||Object.keys(data).some(k=>k.startsWith('attente:'))||(data.enabled??defaults.enabled).some(s=>{
  const text=data[s]?.text;
  const connected=currentSession(data,s);
  if(typeof connected==='boolean'){
   if(!connected)return true;
   if(text==='Connexion requise')return false;
  }
  return /Connexion|vérifier|impossible|requis/.test(text);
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
async function ensureAlarm(){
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
 const plan=await schedule();
 if(!plan.active)return;
 const {firstAt}=await local.get({firstAt:null});
 if(firstAt>Date.now())await chrome.alarms.create('premiereConnexion',{when:firstAt});
 else if(firstAt||plan.checkOnStartup||plan.overdue)await automaticCheck();
});
chrome.runtime.onInstalled.addListener(async({reason})=>{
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
  await Promise.allSettled([...jobs,scheduling]);
  await chrome.alarms.clear('premiereConnexion');
  await chrome.alarms.clear('prise');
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
 }
 if(currentWheel&&c[currentWheel]&&!c[currentWheel].newValue)stepController.abort();
 if(currentShop&&currentShop!=='Allkeyshop'&&c.enabled&&!(c.enabled.newValue??defaults.enabled).includes(currentShop))stepController.abort();
 if(!busy&&(c.wheel||c.wheelIssue||stores.some(shop=>c[sessionKey(shop)])||c.enabled||Object.keys(c).some(k=>k.startsWith('attente:'))))void updateBadge();
 if(c.autoClaim?.newValue===false)void local.remove('firstAt');
 else if(c.enabled||c.aksSpin)void setting().then(s=>{if(!s.aksSpin&&!s.enabled.length)return local.remove('firstAt')});
 if(c.hours||c.enabled||c.aksSpin||c.dailyHour||c.autoClaim)void schedule().then(plan=>{if(plan.overdue)return automaticCheck()});
 for(const shop of stores){
  const signedOut=c[sessionKey(shop)]?.newValue?.connected===false;
  const disabled=c.enabled&&!(c.enabled.newValue??defaults.enabled).includes(shop);
  if(usesClaimHistory(shop)&&(signedOut||disabled))void local.set({['recheckAfter:'+shop]:Date.now()});
  if(signedOut||disabled)
   void chrome.storage.session?.remove('confirmed:'+shop);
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
 await local.set({['jeu:'+shop+':'+id.slice(8)]:{title,shop,claimed:Date.now()}});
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
   if(answer||shop==='Steam'||shop==='IndieGala')return;
  }
 }
}
chrome.tabs.onUpdated?.addListener((id,change,tab)=>{
 if(workTabs.has(id)||resetting||installing||change.status!=='complete'||!tab.url)return;
 if(isRewardsPage(tab.url))void track(observeRewards(tab)).catch(()=>{});
 else if(tab.active&&storeOf(tab.url))void track(observeStore(tab)).catch(()=>{});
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
