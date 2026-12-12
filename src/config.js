const optional={
  Mobile:['egs-platform-service.store.epicgames.com'],
  Wheel:['www.indiegala.com'],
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
const stores=['Steam','Epic Games','GOG','IndieGala','Prime Gaming','Microsoft'];
const defaults={
 enabled:stores.slice(0,3),hours:6,autoClaim:true,dailyHour:null,checkOnStartup:true,
 steamMinimum:null,epicSalesOn:true,android:false,ios:false,wheel:false,steamKeys:false,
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
const flagStore={epicSalesOn:'Epic Games',android:'Epic Games',ios:'Epic Games',interactiveEpic:'Epic Games',wheel:'IndieGala',steamKeys:'IndieGala'};
const accessGroup={
 IndieGala:'IndieGala','Prime Gaming':'Prime Gaming',Microsoft:'Microsoft',
 android:'Mobile',ios:'Mobile',wheel:'Wheel','prime-Legacy':'Legacy',loot:'Loot',radar:'Radar'
};
function canUseOption(key,prefs){
 const active=shop=>prefs.enabled.includes(shop);
 if(Object.hasOwn(flagStore,key))return active(flagStore[key])&&(key!=='steamKeys'||prefs.wheel&&active('Steam'));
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
const accessFor=shop=>({origins:optional[shop].map(h=>'https://'+h+'/*')});
const lunaOrigin=u=>u.protocol==='https:'&&optional['Prime Gaming'].includes(u.host);
const isFullGame=t=>!!t&&!/\b(dlc|beta|demo|free weekend|trial|starter pack|playtest|raffle|sweepstakes|in-game loot)\b/i.test(t);
const redeemURL='https://account.microsoft.com/billing/redeem';

// Also injected on its own by the popup. Only return the session state.
function readSteamLoginState(doc=document){
 const header=doc.querySelector('#global_actions');
 if(doc.querySelector('#account_pulldown')||header?.querySelector('.user_avatar, a[href*="/account/"]'))return true;
 if(header?.querySelector('a[href*="/login"]'))return false;
 return null;
}

const sessionKey=shop=>shop==='Steam'?'steamSession':'session:'+shop;
const storePages={
 'Steam':'https://store.steampowered.com/account/',
 'Epic Games':'https://store.epicgames.com/en-US/free-games',
 'GOG':'https://www.gog.com/account',
 'IndieGala':'https://freebies.indiegala.com/',
 'Prime Gaming':'https://luna.amazon.com/claims/home',
 'Microsoft':redeemURL
};
function storeOf(url){
 try{
  const u=new URL(url);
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
 if(typeof connected!=='boolean')return;
 const key=sessionKey(shop);
 const data=await chrome.storage.local.get({enabled:defaults.enabled,[key]:null});
 if(!data.enabled.includes(shop)||data[key]?.time>time)return;
 await chrome.storage.local.set({[key]:{connected,time}});
}
// Injected in isolation. Only a boolean or null leaves the page.
function readStoreHeader(shop,doc=document){
 const q=s=>doc.querySelector(s);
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
