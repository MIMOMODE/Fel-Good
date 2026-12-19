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
const epicMobileHome='https://egs-platform-service.store.epicgames.com/api/v2/public/discover/home';
async function readSmall(url,init={},xml=false,read=fetch){
 // This first-party response contains the whole mobile storefront, including
 // artwork metadata. Enforce the limit on decoded bytes even with compression.
 const limit=String(url).startsWith(epicMobileHome+'?')?2*1024*1024:512*1024;
 // Epic's own catalog can use its store session. Third-party feeds stay anonymous.
 const credentials=url==='https://store.epicgames.com/graphql'?'include':'omit';
 const options={...init,credentials,redirect:'error',referrerPolicy:'no-referrer'};
 const r=await read(url,{...options,signal:scanTimeout(6500)});
 return readLimitedBody(r,limit,xml);
}
async function readLimitedBody(r,limit,xml){
 if(!r.ok||Number(r.headers?.get('content-length'))>limit)throw Error('Feed unavailable');
 if(!r.body?.getReader)return xml?r.text():r.json();
 const reader=r.body.getReader(),decoder=new TextDecoder();
 let size=0,text='';
 while(true){
  const {done,value}=await reader.read();
  if(done)break;
  if((size+=value.byteLength)>limit){await reader.cancel();throw Error('Oversize')}
  text+=decoder.decode(value,{stream:true});
 }
 text+=decoder.decode();
 return xml?text:JSON.parse(text);
}
// Retry first-party catalog queries, keeping optional feed requests short.
function readCatalog(url,init){
 return readSmall(url,init,false,(address,options)=>storeRead(address,options,6500));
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
 const payload=await readCatalog(url.href,{cache:'no-store'});
 if(!Array.isArray(payload?.items))throw new StoreChangedError('Steam search');
 const games=[];
 for(const item of payload.items){
  const key=item.logo?.match(/\/apps\/(\d+)\//)?.[1];
  const route=offerLink('Steam','https://store.steampowered.com/app/'+key+'/');
  if(!route||typeof item.name!=='string'||!item.name.trim())throw new StoreChangedError('Steam format');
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
   const app=data[h.key]?.data;
   if(app?.type==='game'&&String(app.steam_appid)===h.key&&steamFreePrice(app)&&isFullGame(app.name))
    unique.set(h.key,{...offerLink('Steam','https://store.steampowered.com/app/'+h.key+'/'),title:app.name,end:h.end});
  }catch{/* Keep unconfirmed leads in Radar only. */}
 }
 return [...unique.values()];
}
async function resolveEpicCountry(prefs){
 const selected=epicCountryCode(prefs.epicCountry);
 if(selected)return selected;
 const tabs=await chrome.tabs.query({url:'https://store.epicgames.com/*',discarded:false,status:'complete'}).catch(()=>[]);
 tabs.sort((a,b)=>Number(!!b.active)-Number(!!a.active)||(b.lastAccessed||0)-(a.lastAccessed||0));
 for(const tab of tabs){
  const country=await captureEpicCountry(tab);
  if(country)return country;
 }
 return automaticEpicCountry(prefs);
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
  const data=await readCatalog('https://store.epicgames.com/graphql',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:saleQuery,variables:{country,count:40,start}})});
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
 const shelves=data.data.filter(s=>s?.type==='freeGame');
 if(shelves.some(s=>!Array.isArray(s.offers)))throw new StoreChangedError('Epic mobile');
 const games=[];
 for(const {content:c} of shelves.flatMap(s=>s.offers)){
  if(country&&!epicMarketAllowed(c,country))continue;
  if(c?.systemSpecs?.platform&&String(c.systemSpecs.platform).toLowerCase()!==platform)continue;
  const key=c?.mapping?.slug?.trim(),title=c?.title?.trim();
  if(!isFullGame(title)||!/^[\w-]+$/.test(key||'')||!Array.isArray(c.purchase))continue;
  const at=x=>x.purchaseStateEffectiveDate?Date.parse(x.purchaseStateEffectiveDate):0;
  if(c.purchase.some(x=>!x||!Number.isFinite(at(x))))continue;
  const states=[...c.purchase].sort((a,b)=>at(a)-at(b));
  const current=states.filter(x=>at(x)<=now).at(-1);
  if(current?.purchaseType!=='Claim')continue;
  const price=current.price?.decimalPrice;
  const zero=price===0||typeof price==='string'&&/^0+(?:\.0+)?$/.test(price);
  if(price!=null&&!zero)continue;
  const next=states[states.indexOf(current)+1];
  const bounds=[current.discount?.discountEndDate,next?.purchaseStateEffectiveDate].filter(v=>v!=null).map(v=>Date.parse(v));
  if(bounds.some(t=>!Number.isFinite(t)||t<=now))continue;
  // Some live releases have a single zero-price Claim and no end date.
  // Keep this evidence valid for this scan only. Never display an invented deadline.
  if(!bounds.length&&(!zero||current.offerLifecycleState!=='Release'||!at(current)))continue;
  const timing=bounds.length?{end:Math.min(...bounds)}:{verifyUntil:now+20*60000};
  games.push({key,title,...timing,mobile:platform,img:c.media?.card16x9?.imageSrc||c.media?.appIcon?.imageSrc,url:withEpicEnglishLocale(EPIC_PRODUCT_BASE+'/p/'+key)});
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
  const url=epicMobileHome+'?count=10&country='+country+'&locale=en&platform='+platform+'&start=0&store=EGS';
  jobs.push([platform,chrome.permissions.contains(accessFor('Mobile')).then(ok=>{
   if(!ok)throw Error('Permission');
   return readCatalog(url,{cache:'no-store'}).then(data=>mobileGames(data,platform,Date.now(),country));
  })]);
 }
 const results=await Promise.allSettled(jobs.map(j=>j[1]));
 const seen=new Map();
 for(const r of results)if(r.status==='fulfilled')for(const g of r.value){
  const id=g.mobile?g.mobile+':'+g.key:g.key;
  if(!seen.has(id)||seen.get(id).upcoming)seen.set(id,g);
 }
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
// Read only the game-specific JSON array. Never execute Steam's page scripts.
function steamTraits(html,key){
 const clean=storeMarkup(html);
 if(!/<html\b[^>]*\blang=["']en["']/i.test(clean)||!/\bapphub_AppName\b/.test(clean))return null;
 const modal=html.match(/\bInitAppTagModal\(\s*(\d+),\s*(\[[^\r\n]*?\])\s*,/);
 if(modal?.[1]!==String(key))return null;
 try{
  const tags=JSON.parse(modal[2]).map(item=>item.tagid);
  if(!tags.every(Number.isInteger))return null;
  return {tags,ai:/<h[1-4]\b[^>]*>\s*AI[- ]Generated Content Disclosure\s*<\/h[1-4]>/i.test(clean)};
 }catch{return null}
}
async function steamFilter(game,prefs){
 if(game.dlc||game.owned)return false;
 const {steamSkipAI,steamSkipMature,steamMinimum}=prefs;
 const tags=prefs.steamSkipTags.filter(id=>Number.isInteger(id)&&Object.hasOwn(steamTags,id));
 if(steamSkipMature){
  const ids=game.steamInfo?.content_descriptors?.ids;
  if(!Array.isArray(ids)||String(game.steamInfo.steam_appid)!==game.key)return 'contentUnknown';
  if(ids.length)return 'skipMature';
 }
 let page;
 if(steamSkipAI||tags.length){
  if(!/^[1-9]\d{0,9}$/.test(game.key))return 'contentUnknown';
  try{
   page=await (await request('https://store.steampowered.com/app/'+game.key+'/?l=english')).text();
   const traits=steamTraits(page,game.key);
   if(!traits)return 'contentUnknown';
   if(steamSkipAI&&traits.ai)return 'skipAI';
   const match=tags.find(id=>traits.tags.includes(id));
   if(match)return match;
  }catch{return 'contentUnknown'}
 }
 if(Number.isInteger(steamMinimum)&&steamMinimum>0){
  try{
   game.score=await steamScore(game.key,page);
   if(game.score===null||game.score<steamMinimum)return 'rating';
  }catch{game.score='unavailable'}
 }
 return false;
}
async function steamScore(key,html){
 if(!/^[1-9]\d{0,9}$/.test(key))throw Error('Steam');
 const root='https://store.steampowered.com';
 try{
  const score=steamPageScore(html??await (await request(root+'/app/'+key+'/')).text());
  if(score!==null)return score;
 }catch{}
 const data=await readSmall(root+'/appreviews/'+key+'?json=1&language=all&purchase_type=all&num_per_page=0');
 const {total_reviews:n,total_positive:p}=data?.query_summary||{};
 if(data?.success!==1||!Number.isSafeInteger(n)||n<0)throw Error('Steam reviews');
 if(!n)return null;
 if(!Number.isSafeInteger(p)||p<0||p>n)throw Error('Steam score');
 return 100*p/n;
}
