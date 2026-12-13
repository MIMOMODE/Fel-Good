// External feeds supply hints only. Rebuild URLs using known store routes.
const liveFeed='https://www.freesteamgames.now/api/offers';
const lootOrigin='https://feed.eikowagenknecht.com';
const hour=3600000;
function offerLink(store,link){
 try{
  const u=new URL(link);
  if(u.username||u.password)return;
  if(store==='Steam'&&u.origin==='https://store.steampowered.com'){
   const id=u.pathname.match(/^\/app\/([1-9]\d{0,9})(?:\/[\w-]*)?\/?$/)?.[1];
   if(id)return {key:id,url:'https://store.steampowered.com/app/'+id+'/?l=english'};
  }
  if(store==='Epic Games'&&u.origin==='https://store.epicgames.com'){
   const slug=u.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?p\/([a-z0-9_-]{1,160})\/?$/i)?.[1];
   if(slug)return {key:slug,url:'https://store.epicgames.com/p/'+slug+'?lang=en-US'};
  }
  if(store==='GOG'&&u.origin==='https://www.gog.com'&&/^\/(?:en\/)?(?:game\/[\w-]+)?$/.test(u.pathname))
   return {key:u.pathname,url:u.origin+u.pathname};
 }catch{}
}
function hint(shop,title,link,end,source,region){
 const route=offerLink(shop,link);
 if(!route||typeof title!=='string'||title.length>180||!isFullGame(title)||!Number.isFinite(end)||end<=Date.now())return;
 return {...route,shop,title,end,source,...(shop==='Epic Games'?{region:epicCountryCode(region)}:{})};
}
function parseLive(feed){
 if(!Array.isArray(feed?.offers))throw Error('Format');
 const shops={steam:'Steam',epic:'Epic Games',gog:'GOG'};
 return feed.offers.filter(x=>x?.category==='keep'&&x.offerType==='free-to-keep'&&Date.parse(x.start)<=Date.now())
  .map(x=>hint(shops[x.store],x.title,x.claimUrl,Date.parse(x.end),'FreeSteamGames',x.region)).filter(Boolean);
}
function parseLoot(xml,shop){
 if(!xml.includes('<feed '))throw Error('Format');
 const games=[];
 for(const [entry] of xml.matchAll(/<entry>[\s\S]*?<\/entry>/g)){
  if(!entry.includes('term="type:GAME"')||!entry.includes('term="platform:PC"'))continue;
  const link=entry.match(/<link href="([^"]+)"\s*\/>/)?.[1];
  const title=entry.match(/<title>[^<]+? - ([^<]+)<\/title>/)?.[1]?.replaceAll('&amp;','&');
  const until=entry.match(/Offer valid to:<\/b>\s*(\d{4}-\d\d-\d\d \d\d:\d\d)/)?.[1];
  if(!until)continue;
  const g=hint(shop,title,link,Date.parse(until.replace(' ','T')+'Z'),'LootScraper');
  if(g)games.push(g);
 }
 return games;
}
function combine(games){
 const seen=new Map();
 for(const game of games){
  const id=game.shop+'|'+game.key+(game.shop==='Epic Games'?'|'+(game.region||''):'');
  if(!seen.has(id))seen.set(id,{...game});
  else{
   const old=seen.get(id);
   if(!old.source.split(' + ').includes(game.source))old.source+=' + '+game.source;
   old.end=Math.min(old.end,game.end);
  }
 }
 return [...seen.values()];
}
async function readSmall(url,init={},xml=false){
 // Epic's own catalog can use its store session. Third-party feeds stay anonymous.
 const credentials=url==='https://store.epicgames.com/graphql'?'include':'omit';
 const r=await fetch(url,{...init,credentials,redirect:'error',referrerPolicy:'no-referrer',signal:scanTimeout(6500)});
 if(!r.ok||Number(r.headers?.get('content-length'))>524288)throw Error('Feed unavailable');
 if(!r.body?.getReader)return xml?r.text():r.json();
 const reader=r.body.getReader(),decoder=new TextDecoder();
 let size=0,text='';
 while(true){
  const {done,value}=await reader.read();
  if(done)break;
  if((size+=value.byteLength)>524288){await reader.cancel();throw Error('Oversize')}
  text+=decoder.decode(value,{stream:true});
 }
 text+=decoder.decode();
 return xml?text:JSON.parse(text);
}
async function sources(enabled,force=false,save=true){
 const {discovery,extraFeeds=true,loot=false}=await local.get({discovery:null,extraFeeds:true,loot:false});
 if(!extraFeeds||!enabled.some(s=>['Steam','Epic Games','GOG'].includes(s)))return [];
 const key='regions-v1|'+enabled.join('|')+loot;
 if(discovery?.key===key&&Date.now()-discovery.time<(force?60000:hour))
  return discovery.games.filter(g=>g.end>Date.now());
 const jobs=[['FreeSteamGames',readSmall(liveFeed).then(parseLive)]];
 if(loot&&await chrome.permissions.contains(accessFor('Loot')).catch(()=>false)){
  for(const [shop,name] of [['Steam','steam'],['Epic Games','epic']]){
   if(enabled.includes(shop))jobs.push(['LootScraper '+name,readSmall(lootOrigin+'/lootscraper_'+name+'_game.xml',{},true).then(xml=>parseLoot(xml,shop))]);
  }
 }
 const answers=await Promise.allSettled(jobs.map(j=>j[1]));
 const games=combine(answers.flatMap(r=>r.status==='fulfilled'?r.value:[]).filter(g=>enabled.includes(g.shop))).slice(0,40);
 const failed=jobs.filter((_,i)=>answers[i].status==='rejected').map(j=>j[0]);
 if(interrupted())return [];
 if(save)await local.set({discovery:{time:Date.now(),key,games,failed}});
 return games;
}
function isSteamDlc(title){
 return typeof title==='string'&&!!title.trim()&&!/\b(beta|demo|free weekend|trial|playtest|raffle|sweepstakes)\b/i.test(title);
}
async function steamSearch(dlc=false){
 const url=new URL(STEAM_GAMES_URL);
 url.pathname='/search/results/';
 if(dlc)url.searchParams.set('category1','21');
 url.searchParams.set('json','1');
 const payload=await readSmall(url.href,{cache:'no-store'});
 if(!Array.isArray(payload?.items))throw Error('Steam search');
 const games=[];
 for(const item of payload.items){
  const key=item.logo?.match(/\/apps\/(\d+)\//)?.[1];
  const route=offerLink('Steam','https://store.steampowered.com/app/'+key+'/');
  if(!route||typeof item.name!=='string'||!item.name.trim())throw Error('Steam format');
  if(dlc?isSteamDlc(item.name):isFullGame(item.name))games.push({...route,title:item.name,img:item.logo,dlc});
 }
 return games;
}
async function steamHints(games,hints){
 const unique=new Map(games.map(g=>[g.key,g]));
 let budget=5;
 for(const h of hints){
  if(h.shop!=='Steam'||unique.has(h.key)||h.end<=Date.now())continue;
  if(--budget<0)break;
  try{
   const data=await readSmall('https://store.steampowered.com/api/appdetails?appids='+h.key+'&filters=basic,price_overview');
   const app=data[h.key]?.data,p=app?.price_overview;
   if(app?.type==='game'&&String(app.steam_appid)===h.key&&p?.initial>0&&p.final===0&&p.discount_percent===100&&isFullGame(app.name))
    unique.set(h.key,{...offerLink('Steam','https://store.steampowered.com/app/'+h.key+'/'),title:app.name,end:h.end});
  }catch{/* Keep unconfirmed leads in Radar only. */}
 }
 return [...unique.values()];
}
// Runs only in an already open Epic storefront tab. Only a country code leaves the page.
function readEpicStoreCountry(){
 if(location.origin!=='https://store.epicgames.com')return null;
 const header=document.querySelector('egs-navigation');
 if(header?.getAttribute('isloggedin')!=='true')return null;
 const valid=value=>typeof value==='string'&&/^[a-z]{2}$/i.test(value);
 for(const key of ['country-code','country','data-country-code']){
  const value=header.getAttribute(key);
  if(valid(value))return value.toUpperCase();
 }
 // Browser performance entries can include the storefront's public catalog requests.
 // Ignore unrelated requests and ambiguous results.
 const countries=new Set();
 for(const entry of performance.getEntriesByType('resource')){
  if(!['fetch','xmlhttprequest'].includes(entry.initiatorType))continue;
  try{
   const url=new URL(entry.name);
   let code;
   if(url.origin==='https://store-site-backend-static-ipv4.ak.epicgames.com'&&url.pathname==='/freeGamesPromotions'){
    code=url.searchParams.get('country');
   }else if(url.origin===location.origin&&url.pathname==='/graphql'){
    code=JSON.parse(url.searchParams.get('variables'))?.country;
   }
   if(valid(code))countries.add(code.toUpperCase());
  }catch{}
 }
 return countries.size===1?[...countries][0]:null;
}
async function resolveEpicCountry(prefs){
 const selected=epicCountryCode(prefs.epicCountry);
 if(selected)return selected;
 try{
  const tabs=await chrome.tabs.query({url:'https://store.epicgames.com/*',discarded:false,status:'complete'});
  const tab=tabs.filter(t=>t.id&&storeOf(t.url)==='Epic Games')
   .sort((a,b)=>Number(!!b.active)-Number(!!a.active)||(b.lastAccessed||0)-(a.lastAccessed||0))[0];
  if(tab){
   const [answer]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:readEpicStoreCountry});
   const country=epicCountryCode(answer?.result);
   if(country)return country;
  }
 }catch{/* The tab may have closed or navigated. */}
 return deviceCountry();
}
function epicMarketAllowed(offer,country){
 const allow=offer?.countriesWhitelist,deny=offer?.countriesBlacklist;
 if(deny!=null&&(!Array.isArray(deny)||deny.some(code=>epicCountryCode(code)===country)))return false;
 return allow==null||Array.isArray(allow)&&(!allow.length||allow.some(code=>epicCountryCode(code)===country));
}
// Adapted from spin311 epicStoreSearch.ts. Only the store may supply the effective price.
const saleQuery=`query searchStoreQuery($count: Int, $start: Int, $country: String!) {
  Catalog {
    searchStore(onSale: true, priceRange: "[0, 0]", count: $count, start: $start, sortBy: "currentPrice", sortDir: "ASC", country: $country) {
      elements {
        title description offerType productSlug
        categories { path }
        offerMappings { pageSlug pageType }
        catalogNs { mappings(pageType: "productHome") { pageSlug } }
        keyImages { type url }
        price(country: $country) { totalPrice { discountPrice originalPrice } lineOffers { appliedRules { endDate } } }
        promotions { promotionalOffers { promotionalOffers { startDate endDate discountSetting { discountPercentage } } } }
      }
      paging { count total }
    }
  }
}`;
async function epicSales(country){
 if(!epicCountryCode(country))throw Error('Epic country');
 const games=[];
 let start=0;
 for(let page=0;page<5&&!interrupted();page++){
  const data=await readSmall('https://store.epicgames.com/graphql',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:saleQuery,variables:{country,count:40,start}})});
  const result=data?.data?.Catalog?.searchStore;
  if(!Array.isArray(result?.elements))throw new StoreChangedError('Epic search');
  for(const g of result.elements){
   if(!epicMarketAllowed(g,country))continue;
   const p=g.price?.totalPrice;
   if(!['BASE_GAME','BUNDLE'].includes(g.offerType)||!isFullGame(g.title)||p?.discountPrice!==0||!(p.originalPrice>0))continue;
   if(g.categories?.some(c=>/addons|dlc|mobile|demo|consumable/i.test(c.path)))continue;
   const promo=g.promotions?.promotionalOffers?.flatMap(x=>x.promotionalOffers).find(x=>Date.parse(x.startDate)<=Date.now()&&Date.parse(x.endDate)>Date.now());
   const end=Date.parse(promo?.endDate||g.price.lineOffers?.[0]?.appliedRules?.[0]?.endDate);
   const key=resolveEpicSlug(g);
   if(!/^[\w-]+$/.test(key)||!Number.isFinite(end)||end<=Date.now())continue;
   const bundle=g.offerType==='BUNDLE';
   games.push({key,title:g.title,end,bundle,sale:true,img:epicArt(g),url:withEpicEnglishLocale(EPIC_PRODUCT_BASE+(bundle?'/bundle/':'/p/')+key)});
  }
  start+=result.elements.length;
  if(!result.elements.length||!(start<result.paging?.total))break;
 }
 return games;
}
function mobileGames(data,platform,now=Date.now(),country=null){
 if(!Array.isArray(data?.data))throw new StoreChangedError('Epic mobile');
 const shelf=data.data.find(s=>s?.type==='freeGame');
 if(!shelf)return [];
 if(!Array.isArray(shelf.offers))throw new StoreChangedError('Epic mobile');
 const games=[];
 for(const {content:c} of shelf.offers){
  if(country&&!epicMarketAllowed(c,country))continue;
  const key=c?.mapping?.slug?.trim(),title=c?.title?.trim();
  if(!isFullGame(title)||!/^[\w-]+$/.test(key||'')||!Array.isArray(c.purchase))continue;
  const at=x=>x.purchaseStateEffectiveDate?Date.parse(x.purchaseStateEffectiveDate):0;
  const states=c.purchase.filter(x=>Number.isFinite(at(x))).sort((a,b)=>at(a)-at(b));
  const current=states.filter(x=>at(x)<=now+30000).at(-1);
  if(current?.purchaseType!=='Claim'||current.price?.decimalPrice!=null&&Number(current.price.decimalPrice)!==0||at(current)>now&&states.indexOf(current)>0)continue;
  const next=states[states.indexOf(current)+1];
  const end=Date.parse(current.discount?.discountEndDate||next?.purchaseStateEffectiveDate);
  if(!Number.isFinite(end)||end<=now)continue;
  games.push({key,title,end,mobile:platform,img:c.media?.card16x9?.imageSrc||c.media?.appIcon?.imageSrc,url:withEpicEnglishLocale(EPIC_PRODUCT_BASE+'/p/'+key)});
 }
 return games;
}
async function epicDiscover(hints=[]){
 const prefs=await setting();
 const country=await resolveEpicCountry(prefs);
 if(!country)return Object.assign([],{countryMissing:true});
 const weekly=new URL(EPIC_API_URL);
 weekly.searchParams.set('country',country);
 weekly.searchParams.set('allowCountries',country);
 const excluded=new Set();
 const jobs=[['Epic',request(weekly.href).then(r=>r.json()).then(payload=>epicList(payload,Date.now(),country,excluded))]];
 if(prefs.epicSalesOn)jobs.push(['Epic −100%',epicSales(country)]);
 for(const platform of ['android','ios']){
  if(!prefs[platform])continue;
  const url='https://egs-platform-service.store.epicgames.com/api/v2/public/discover/home?count=10&country='+country+'&locale=en&platform='+platform+'&start=0&store=EGS';
  jobs.push([platform,chrome.permissions.contains(accessFor('Mobile')).then(ok=>{
   if(!ok)throw Error('Permission');
   return readSmall(url).then(data=>mobileGames(data,platform,Date.now(),country));
  })]);
 }
 const results=await Promise.allSettled(jobs.map(j=>j[1]));
 const seen=new Map();
 for(const r of results)if(r.status==='fulfilled')for(const g of r.value)if(!seen.has(g.key)||seen.get(g.key).upcoming)seen.set(g.key,g);
 if(prefs.epicSalesOn&&results[1]?.status==='rejected'){
  let budget=4;
  for(const h of hints){
   if(h.shop!=='Epic Games'||h.region!==country||excluded.has(h.key)||seen.has(h.key)||h.end<=Date.now())continue;
   const route=offerLink('Epic Games',h.url);
   if(!route||route.key!==h.key||--budget<0)continue;
   seen.set(h.key,{...route,title:h.title,end:h.end,fromFeed:true,sale:true});
  }
 }
 if(results.every(r=>r.status==='rejected')&&!seen.size)throw results[0].reason;
 const leads=new Set(hints.filter(g=>g.shop==='Epic Games'&&g.region===country).map(g=>g.key));
 const games=[...seen.values()].sort((a,b)=>Number(leads.has(b.key))-Number(leads.has(a.key)));
 games.country=country;
 for(const game of games)game.country=country;
 games.failures=jobs.filter((_,i)=>results[i].status==='rejected').map(j=>j[0]);
 return games;
}
// Steam's global lifetime tooltip takes priority over local and recent reviews.
// Read static markup only. Never create a document from the fetched page.
function steamPageScore(html){
 const tags=html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'').match(/<\/?[\w-]+(?:[^"'<>]|"[^"]*"|'[^']*')*>/g)||[];
 const stack=[];
 let fallback=null;
 for(const tag of tags){
  const name=tag.match(/^<\/?([\w-]+)/)[1].toLowerCase();
  if(tag[1]==='/'){
   const index=stack.findLastIndex(node=>node.name===name);
   if(index>=0)stack.length=index;
   continue;
  }
  const classes=tag.match(/\sclass=(["'])(.*?)\1/i)?.[2]?.split(/\s+/)||[];
  const has=c=>classes.includes(c);
  const tip=tag.match(/\sdata-tooltip-html=(["'])(.*?)\1/i)?.[2];
  const score=Number(tip?.match(/(?:^|\D)(\d{1,3})\s*%/)?.[1]);
  const parent=stack.at(-1);
  if(has('game_review_summary')&&parent?.global&&score<=100)return score;
  if(has('subtitle')&&has('all')&&parent?.row<=100)fallback=parent.row;
  if(!/^(img|br|hr|link|input|meta|source|area|wbr|base|embed|track|col)$/.test(name)&&!tag.endsWith('/>'))
   stack.push({name,global:parent?.global||has('outlier_totals')&&has('global'),row:has('user_reviews_summary_row')?score:parent?.row});
 }
 return fallback;
}
async function steamScore(key){
 if(!/^[1-9]\d{0,9}$/.test(key))throw Error('Steam');
 const root='https://store.steampowered.com';
 try{
  const page=await request(root+'/app/'+key+'/');
  const score=steamPageScore(await page.text());
  if(score!==null)return score;
 }catch{}
 const data=await readSmall(root+'/appreviews/'+key+'?json=1&language=all&purchase_type=all&num_per_page=0');
 const {total_reviews:n,total_positive:p}=data?.query_summary||{};
 if(data?.success!==1||!Number.isSafeInteger(n)||n<0)throw Error('Steam reviews');
 if(!n)return null;
 if(!Number.isSafeInteger(p)||p<0||p>n)throw Error('Steam score');
 return 100*p/n;
}
