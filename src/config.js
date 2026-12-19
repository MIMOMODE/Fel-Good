const optional={
  'itch.io':['*.itch.io'],
  Mobile:['egs-platform-service.store.epicgames.com'],
  Wheel:['www.indiegala.com'],
  Allkeyshop:['www.allkeyshop.com'],
  Legacy:['promo.legacygames.com','legacygames.com'],
  Loot:['feed.eikowagenknecht.com'],
  "IndieGala": [
    "freebies.indiegala.com"
  ],
  "Prime Gaming": [
    "luna.amazon.com",
    "luna.amazon.fr",
    "luna.amazon.de",
    "luna.amazon.co.uk",
    "luna.amazon.it",
    "luna.amazon.es",
    "luna.amazon.ca",
    "luna.amazon.nl",
    "luna.amazon.com.be",
    "luna.amazon.pl",
    "luna.amazon.se"
  ],
  "Microsoft": [
    "account.microsoft.com",
    "www.microsoft.com"
  ],
  "Radar": [
    "www.gamerpower.com"
  ]
};
const stores=['Steam','Epic Games','GOG','IndieGala','Prime Gaming','Microsoft','itch.io'];
const steamIssueCodes=['steamOffer','steamSessionMismatch','steamRejected','steamConfirmation','steamTab',
 'steamLibraryUnknown','steamForm','steamPageRead'];
// Closed sets keep issue reports independent of the interface language and
// prevent store responses, request URLs or keys from entering the report.
const scanStages=['discovery','session','library','eligibility','submission','confirmation','cooldown'];
const scanReasons=['empty','listed','owned','claimed','unreachable','format','incomplete','sessionUnknown',
 'signedOut','invalidLibrary','permission','membership','region','missingBase','rating','filtered','pending',
 'challenge','unverified','deferred','blocked','tab','frame','button','checkout','confirmation','redirect',
 'priceTotal','priceTitle','priceAmount','priceConflict','price','balance','consent',...steamIssueCodes];
// A selection identifies an offer, never a URL to navigate to. The worker
// resolves it against a fresh listing from the requested shop.
function claimKey(g){
 if(!['string','number'].includes(typeof g?.key)||!String(g.key).trim())return null;
 return JSON.stringify([String(g.key),g.mobile||'',!!g.bundle,g.kind||'',!!g.dlc]);
}
const steamTags={1667:'Horror',4085:'Anime',3799:'Visual Novel',9551:'Dating Sim',493:'Early Access',
 597:'Casual',1664:'Puzzle',599:'Simulation',9:'Strategy',701:'Sports',699:'Racing',1774:'Shooter',1662:'Survival',128:'Massively Multiplayer'};
const defaults={
 indieKeys:false,indieAuto:false,
 notify:false,steamSkipAI:false,steamSkipMature:false,steamSkipTags:[],
 enabled:stores.slice(0,3),hours:6,autoClaim:true,dailyHour:null,checkOnStartup:true,
 steamMinimum:null,steamDlc:false,epicCountry:null,lastEpicCountry:null,epicSalesOn:true,android:false,ios:false,wheel:false,aksSpin:false,steamKeys:false,
 primeTargets:null,legacyEmail:'',interactiveEpic:false
};
const targets=['AmazonGames','Epic','GOG','Windows','Legacy'];
const targetNames={AmazonGames:'Amazon Games',Epic:'Epic Games',GOG:'GOG',Windows:'Microsoft',Legacy:'Legacy Games'};
function selectedTargets(data){
 if(Array.isArray(data.primeTargets))return targets.filter(t=>data.primeTargets.includes(t));
 // Preserve legacy preferences when upgrading a configured Prime installation.
 const active=data.enabled??defaults.enabled;
 if(!active.includes('Prime Gaming'))return ['AmazonGames'];
 return ['AmazonGames','Epic',...(active.includes('GOG')?['GOG']:[]),...(active.includes('Microsoft')?['Windows']:[])];
}
// The switches in Collecte govern automatic actions. Keep opt-ins separate so
// that re-enabling a shop can restore preferences without creating new ones.
const primeOptions=targets.filter(key=>key!=='Windows');
const flagStore={steamDlc:'Steam',steamSkipAI:'Steam',steamSkipMature:'Steam',epicSalesOn:'Epic Games',android:'Epic Games',ios:'Epic Games',interactiveEpic:'Epic Games',wheel:'IndieGala',steamKeys:'IndieGala',indieKeys:'IndieGala',indieAuto:'IndieGala'};
const accessGroup={
 'itch.io':'itch.io',
 notify:'Notifications',indieKeys:'Wheel',
 IndieGala:'IndieGala','Prime Gaming':'Prime Gaming',Microsoft:'Microsoft',
 android:'Mobile',ios:'Mobile',wheel:'Wheel',aksSpin:'Allkeyshop','prime-Legacy':'Legacy',loot:'Loot',radar:'Radar'
};
function canUseOption(key,prefs){
 const active=shop=>prefs.enabled.includes(shop);
 if(Object.hasOwn(flagStore,key))return active(flagStore[key])&&
  (key!=='steamKeys'||prefs.wheel&&active('Steam'))&&(key!=='indieAuto'||prefs.indieKeys&&active('Steam'));
 if(key.startsWith('prime-')){
  const shop=targetNames[key.slice(6)];
  return active('Prime Gaming')&&(!stores.includes(shop)||active(shop));
 }
 return key!=='loot'||prefs.extraFeeds!==false;
}
function activeTargets(prefs){
 const chosen=selectedTargets(prefs);
 return targets.filter(key=>canUseOption('prime-'+key,prefs)&&(key==='Windows'||chosen.includes(key)));
}
const legacySite='https://promo.legacygames.com';
const wheelSite='https://www.indiegala.com';
const rewardsPage='https://www.allkeyshop.com/blog/reward-program/';
const steamRegister='https://store.steampowered.com/account/registerkey';
const validEmail=s=>typeof s==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
function legacyPage(url){
 try{
  const u=new URL(url);
  return u.origin===legacySite&&/^\/[\w-]+\/?$/.test(u.pathname)?u.origin+u.pathname:null;
 }catch{return null}
}
function validGift(url){
 try{
  const u=new URL(url);
  return u.origin===wheelSite&&!u.username&&!u.password&&/^\/gift-bundle\/[\w/-]+$/.test(u.pathname);
 }catch{return false}
}
const permissionGroups=[...Object.keys(optional),'Notifications'];
function accessFor(shop){
 if(shop==='Notifications')return {permissions:['notifications']};
 const access={origins:optional[shop].map(h=>'https://'+h+'/*')};
 if(shop==='Legacy'&&typeof browser!=='undefined'&&browser.runtime?.getBrowserInfo)
  access.data_collection=['personallyIdentifyingInfo'];
 return access;
}
const lunaOrigin=u=>u.protocol==='https:'&&optional['Prime Gaming'].includes(u.host);
const isFullGame=t=>!!t&&!/\b(dlc|beta|demo|free weekend|trial|starter pack|playtest|raffle|sweepstakes|in-game loot)\b/i.test(t);
const redeemURL='https://account.microsoft.com/billing/redeem';

// Also injected on its own by the popup. Only return the session state.
function readSteamLoginState(doc=document){
 if(doc.readyState==='loading')return null;
 const header=doc.querySelector('#global_actions');
 if(doc.querySelector('#account_pulldown')||header?.querySelector('.user_avatar, a[href*="/account/"]'))return true;
 if(header?.querySelector('a[href*="/login"]'))return false;
 return null;
}

// Never insert a store response into an extension document. Inspect only
// identifiers and classes in static tags, ignoring scripts and event attributes.
function storeMarkup(html){
 return html.replace(/<!--[\s\S]*?-->|<(script|style|textarea|title)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
}
function storeTagAttributes(tag){
 const attrs=Object.create(null);
 for(const [,name,double,single,bare] of tag.matchAll(/\s+([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)){
  attrs[name.toLowerCase()]=double??single??bare;
 }
 return attrs;
}
function itchSignedIn(html){
 const head=html.split(/<\/head>/i,1)[0];
 if(/\bI\.current_user\s*=\s*null\s*;/.test(head))return false;
 if(/\bI\.current_user\s*=\s*\{/.test(head))return true;
 return null;
}
function headerSessionFromText(shop,html){
 if(shop==='itch.io')return itchSignedIn(html);
 const markup=storeMarkup(html);
 let header=false,login=false,user=false;
 for(const [tag] of markup.matchAll(/<[a-z][\w:-]*(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi)){
  const attrs=storeTagAttributes(tag);
  const classes=(attrs.class||'').split(/\s+/);
  if(shop==='Steam'){
   if(attrs.id==='account_pulldown')return true;
   if(attrs.id==='global_actions')header=true;
   if(header&&classes.includes('user_avatar'))return true;
   if(header&&/^<a\b/i.test(tag)){
    if(/^(?:https:\/\/store\.steampowered\.com)?\/account\//i.test(attrs.href))return true;
    if(/^(?:https:\/\/store\.steampowered\.com)?\/login(?:[/?#]|$)/i.test(attrs.href))login=true;
   }
   if(header&&['global_header_menu','language_pulldown','responsive_page_template_content'].includes(attrs.id))break;
  }else if(shop==='IndieGala'){
   if(classes.includes('header-top-user'))user=true;
   if(classes.includes('header-top-notlogged'))return false;
  }
 }
 if(shop==='Steam')return login?false:null;
 return user?true:null;
}
async function publicHeaderSession(shop,signal=AbortSignal.timeout(5500)){
 const url={
  Steam:'https://store.steampowered.com/search/?maxprice=free&specials=1',
  GOG:'https://www.gog.com/userData.json',
  IndieGala:storePages.IndieGala,
  'itch.io':storePages['itch.io']
 }[shop];
 if(!url)return null;
 const response=await fetch(url,{credentials:'include',cache:'no-store',redirect:'error',signal});
 if(!response.ok)return null;
 if(shop==='GOG')return (await response.json()).isLoggedIn;
 if(!['Steam','itch.io'].includes(shop)||!response.body?.getReader)return headerSessionFromText(shop,await response.text());
 const reader=response.body.getReader(),decoder=new TextDecoder();
 let html='';
 try{
  while(html.length<262144){
   const {done,value}=await reader.read();
   if(done)break;
   html+=decoder.decode(value,{stream:true});
   if(shop==='itch.io'&&html.includes('</head>'))break;
   if(html.includes('id="account_pulldown"')||html.includes('id="global_actions"')&&html.includes('id="language_pulldown"'))break;
  }
 }finally{void reader.cancel().catch(()=>{})}
 return headerSessionFromText(shop,html);
}

function parseSteamOwnedApps(data){
 const owned=data?.rgOwnedApps;
 if(!Array.isArray(owned)||!owned.every(id=>Number.isSafeInteger(id)&&id>0))return null;
 return new Set(owned);
}
async function steamOwnedApps(signal,read=fetch){
 const response=await read('https://store.steampowered.com/dynamicstore/userdata/',{
  credentials:'include',cache:'no-store',redirect:'error',signal
 });
 return response.ok?parseSteamOwnedApps(await response.json()):null;
}
// A tab can still show the guest header from before sign-in. A freshly
// fetched guest header alone is also inconclusive. Never store library IDs.
async function checkSteamSession(signal=AbortSignal.timeout(7500)){
 const header=await publicHeaderSession('Steam',signal).catch(()=>null);
 if(header===true)return true;
 const apps=await steamOwnedApps(signal).catch(()=>null);
 if(apps?.size)return true;
 return apps&&header===false?false:null;
}

const sessionKey=shop=>shop==='Steam'?'steamSession':'session:'+shop;
const storePages={
 'Steam':'https://store.steampowered.com/account/',
 'Epic Games':'https://store.epicgames.com/en-US/free-games',
 'GOG':'https://www.gog.com/account',
 'IndieGala':'https://freebies.indiegala.com/',
 'Prime Gaming':'https://luna.amazon.com/claims/home',
 'Microsoft':redeemURL,
 'itch.io':'https://itch.io/games/on-sale'
};
function storeOf(url){
 try{
  const u=new URL(url);
  if(u.protocol==='https:'&&/^[a-z0-9][a-z0-9-]*\.itch\.io$/.test(u.host)&&!u.username&&!u.password)return 'itch.io';
  if(u.origin===wheelSite)return 'IndieGala';
  if([legacySite,'https://legacygames.com'].includes(u.origin))return 'Legacy';
  if(lunaOrigin(u))return 'Prime Gaming';
  return stores.find(s=>new URL(storePages[s]).origin===u.origin);
 }catch{return undefined}
}
function currentSession(data,shop){
 const entry=data[sessionKey(shop)];
 return entry&&Date.now()-entry.time<30*60*1000?entry.connected:null;
}
async function recordSession(shop,connected,time=Date.now()){
 if(typeof connected!=='boolean'&&connected!==null)return;
 const key=sessionKey(shop);
 const data=await chrome.storage.local.get({enabled:defaults.enabled,[key]:null});
 if(!data.enabled.includes(shop)||data[key]?.time>time)return;
 // Losing contact with a store cannot invalidate a verified session. Equally,
 // a stale sign-out is not a reason to ask the user to log in again.
 if(connected===null&&data[key]?.connected!==false)return;
 await chrome.storage.local.set({[key]:{connected,time}});
}
// Injected in isolation. Only a boolean or null leaves the page.
function readStoreHeader(shop,doc=document){
 const q=s=>doc.querySelector(s);
 if(shop==='itch.io'){
  if(q('.user_panel_widget a[href="/my-collections"],.user_panel_widget .user_name,.user_panel_widget .user_avatar'))return true;
  if(q('.user_panel_widget [data-label="log_in"],.user_panel_widget a[href="/login"]'))return false;
  return null;
 }
 if(shop==='Epic Games'){
  const value=q('egs-navigation')?.getAttribute('isloggedin');
  return value==='true'?true:value==='false'?false:null;
 }
 if(shop==='IndieGala'){
  const user=q('.header-top-user');
  if(user)return !user.querySelector('.header-top-notlogged');
  return q('#main-menu-user > .logged')?true:null;
 }
 if(shop==='Prime Gaming'){
  if(q('[data-a-target="user-dropdown-first-name-text"]'))return true;
  if(q('[data-a-target="sign-in-button"]'))return false;
 }
 if(shop==='Microsoft'){
  if(q('#mectrl_currentAccount_primary, #mectrl_currentAccount_secondary, #mectrl_headerPicture, [data-bi-id="signout"], a[href*="logout.srf"]'))return true;
  if(q('#mectrl_headerPictureUnauthenticated, #mectrl_main_trigger[aria-label="Sign in"], #i0116'))return false;
 }
 return null;
}
async function probeTab(shop,tab){
 if(!tab?.id||tab.discarded||storeOf(tab.url)!==shop)return null;
 const func=shop==='Steam'?readSteamLoginState:readStoreHeader;
 const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},func,args:shop==='Steam'?[]:[shop]});
 return typeof result?.result==='boolean'?result.result:null;
}
const coverHosts=["cdn1.epicgames.com","cdn2.unrealengine.com","shared.fastly.steamstatic.com","shared.akamai.steamstatic.com","shared.cloudflare.steamstatic.com","images.gog-statics.com","cdn.cloudflare.steamstatic.com","cdn2.indiegala.com","m.media-amazon.com","images-na.ssl-images-amazon.com"];
function coverURL(value){
 if(!value||typeof value!=='string'||value.length>1024)return null;
 try{
  const u=new URL(value.startsWith('//')?'https:'+value:value);
  if(u.protocol!=='https:'||u.username||u.password||!coverHosts.includes(u.host))return null;
  return u.origin+u.pathname;
 }catch{return null}
}
