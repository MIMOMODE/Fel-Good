const vm=require('node:vm'),assert=require('node:assert/strict');
const {test}=require('node:test');
const script=require('./source.cjs');
const weekly=(slug,extra={})=>({title:'Game '+slug,categories:[{path:'games'}],productSlug:slug,
 price:{totalPrice:{discountPrice:0,originalPrice:1200}},
 promotions:{promotionalOffers:[{promotionalOffers:[{startDate:'2020-01-01',endDate:'2099-01-01',discountSetting:{discountPercentage:0}}]}]},...extra});
const feed=(key,region)=>({store:'epic',category:'keep',offerType:'free-to-keep',title:'Game '+key,region,
 start:'2020-01-01',end:'2099-01-01',claimUrl:'https://store.epicgames.com/en-US/p/'+key});
const catalog=elements=>({data:{Catalog:{searchStore:{elements,paging:{total:elements.length}}}}});
function sample(overrides={}){
 const prefs={enabled:['Epic Games'],epicSalesOn:true,android:true,ios:true,...overrides};
 const calls=[],tabs=[],session={},event={addListener(){}};
 const ctx=vm.createContext({URL,URLSearchParams,Response,AbortSignal,TextDecoder,console,setTimeout,importScripts(){},
  chrome:{runtime:{onStartup:event,onInstalled:event,onMessage:event},alarms:{onAlarm:event},permissions:{contains:async()=>true},
   storage:{local:{get:async keys=>({...keys,...prefs}),set:async data=>Object.assign(prefs,data),onChanged:event},
    session:{get:async()=>session,set:async data=>Object.assign(session,data)}},
   tabs:{query:async q=>{assert.equal(q.url,'https://store.epicgames.com/*');return []},create:async t=>{tabs.push(t);throw Error('Unexpected tab')}}
  }});
 for(const file of ['config','claims','epic-region','engine','stores','extras','discovery','silent','worker'])vm.runInContext(script(file),ctx);
 const f={ctx,calls,tabs,prefs,readSmall:ctx.readSmall,weekly:[weekly('weekly')],sales:[weekly('sale',{offerType:'BASE_GAME'})]};
 ctx.request=async url=>{
  const p=new URL(url).searchParams;
  calls.push(['weekly',p.get('country'),p.get('allowCountries')]);
  return new Response(JSON.stringify(catalog(f.weekly)));
 };
 ctx.readSmall=async(url,opts)=>{
  if(url.endsWith('/graphql')){
   const {country}=JSON.parse(opts.body).variables;
   calls.push(['sale',country]);
   if(f.salesDown)throw Error('Epic unavailable');
   return catalog(f.sales);
  }
  const p=new URL(url).searchParams;
  calls.push([p.get('platform'),p.get('country')]);
  return {data:[]};
 };
 return f;
}
test('offline detection uses the local IANA zone ahead of language and never guesses a country from a language alone',()=>{
 const {ctx:c}=sample();
 for(const [zone,cc] of Object.entries({'Africa/Algiers':'DZ','Europe/Paris':'FR','Africa/Lagos':'NG','America/Sao_Paulo':'BR',
   'Asia/Calcutta':'IN','Asia/Kathmandu':'NP','Pacific/Auckland':'NZ','Asia/Tokyo':'JP','America/Toronto':'CA','US/Pacific':'US',
   'Europe/Kiev':'UA','Europe/Kyiv':'UA','America/Mexico_City':'MX','Australia/Eucla':'AU'})){
  assert.equal(c.deviceCountry(zone,['en-US']),cc,zone);
 }
 assert.equal(c.deviceCountry('UTC',['fr','ar-DZ']),'DZ');
 assert.equal(c.deviceCountry('Unknown/Zone',['fr','und','es-419']),null);
 assert.equal(c.epicCountryCode('fr'),'FR');
 for(const invalid of ['__proto__','XX','usa','FR&country=US','en-US',null])assert.equal(c.epicCountryCode(invalid),null);
});
test('each of the 249 ISO entries drives weekly, discount, Android and iOS lookups consistently',async()=>{
 const {ctx:c,calls,prefs}=sample();
 const codes=vm.runInContext('epicCountries',c);
 assert.equal(codes.length,249);
 for(const country of codes){
  prefs.epicCountry=country;calls.length=0;
  const games=await c.epicDiscover();
  assert.deepEqual(calls,[['weekly',country,country],['sale',country],['android',country],['ios',country]]);
  assert.equal(games.country,country);assert.equal(games.length,2);
  assert(games.every(g=>g.country===country&&!g.url.includes('country=')&&new URL(g.url).pathname.startsWith('/p/')));
 }
});
test('signed-in Epic storefront signals win over device settings and are checked again on the next scan',async()=>{
 const {ctx:c,prefs,tabs}=sample();
 c.deviceCountry=()=> 'DZ';
 c.chrome.tabs.query=async()=>[{id:7,active:true,url:'https://store.epicgames.com/p/game'}];
 c.location=new URL('https://store.epicgames.com/p/game');
 const attributes={isloggedin:'true','country-code':'fr'};
 c.document={querySelector:()=>({getAttribute:key=>attributes[key]})};
 c.performance={getEntriesByType:()=>[]};
 c.chrome.scripting={executeScript:async ({target,func})=>{assert.equal(target.tabId,7);return [{result:func()}]}};
 assert.equal((await c.epicDiscover()).country,'FR');
 delete attributes['country-code'];
 const resource={initiatorType:'fetch',name:'https://store.epicgames.com/graphql?variables='+encodeURIComponent(JSON.stringify({country:'CA'}))};
 const other={...resource,name:'https://other.example/graphql?variables='+encodeURIComponent(JSON.stringify({country:'US'}))};
 c.performance.getEntriesByType=()=>[resource,other];
 assert.equal((await c.epicDiscover()).country,'CA');
 assert.equal(prefs.lastEpicCountry,'CA');
 attributes.isloggedin='false';
 attributes['country-code']='DE';
 assert.equal((await c.epicDiscover()).country,'CA');
 delete attributes['country-code'];
 attributes.isloggedin='true';
 c.performance.getEntriesByType=()=>[resource,{...resource,name:'https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?country=BE'}];
 assert.equal((await c.epicDiscover()).country,'CA');
 prefs.epicCountry='ES';
 assert.equal((await c.epicDiscover()).country,'ES');
 assert.equal(prefs.lastEpicCountry,'CA');
 assert.deepEqual(tabs,[]);
});
test('mismatched and regionless hints never create product tabs on a sale outage, even after a region change',async()=>{
 const f=sample({android:false,ios:false});
 const {ctx:c,prefs,tabs}=f;f.salesDown=true;f.weekly=[];
 const hints=c.parseLive({offers:[feed('usa','US'),feed('france','FR'),feed('missing'),feed('invalid','XX')]});
 assert.equal(hints[0].region,'US');
 c.deviceCountry=()=> 'DZ';
 await c.scan('Epic Games',hints,true);
 assert.deepEqual(tabs,[]);assert.equal(prefs['catalog:Epic Games'].country,'DZ');
 assert.equal(prefs['catalog:Epic Games'].rows.length,0);
 c.deviceCountry=()=> 'FR';
 const offers=await c.epicDiscover(hints);
 assert.equal(offers.length,1);assert.equal(offers[0].key,'france');assert(offers[0].fromFeed);
 prefs.epicCountry='DZ';
 assert.equal(await c.eligible('Epic Games',offers[0]),false);
});
test('the local Epic catalog wins over feed metadata and explicit regional exclusions are respected',async()=>{
 const f=sample({epicCountry:'FR',android:false,ios:false});const c=f.ctx;
 f.weekly=[weekly('local'),weekly('excluded',{countriesBlacklist:['FR']}),weekly('restricted',{countriesWhitelist:['CA']})];
 f.sales=[weekly('sale',{offerType:'BASE_GAME',countriesWhitelist:['FR'],countriesBlacklist:['FR']})];
 const list=await c.epicDiscover(c.parseLive({offers:[feed('local','US')]}));
 assert.equal(list.length,1);assert.equal(list[0].key,'local');assert(!list[0].fromFeed);
});
test('a regional denial from Epic cannot reappear from a matching feed when sale search is offline',async()=>{
 const f=sample({epicCountry:'FR',android:false,ios:false});
 f.salesDown=true;
 f.weekly=[weekly('blocked',{countriesBlacklist:['FR']})];
 const hints=f.ctx.combine(f.ctx.parseLive({offers:[feed('blocked','FR'),feed('same','US'),feed('same','FR')]}));
 const list=await f.ctx.epicDiscover(hints);
 assert.equal(list.length,1);assert.equal(list[0].key,'same');
});
test('missing country gives a useful status, without default US requests or new tabs',async()=>{
 const {ctx:c,calls,tabs,prefs}=sample();
 c.deviceCountry=()=>null;
 await c.scan('Epic Games',[],true);
 assert.deepEqual(calls,[]);assert.deepEqual(tabs,[]);
 assert.match(prefs['Epic Games'].text,/Pays/);
});
test('an explicit country warning stops the Epic check and appears in Radar without waiting for checkout',async()=>{
 const {ctx:c}=sample();
 for(const text of ['This product is currently unavailable in your region.',"Ce produit n’est pas disponible dans votre pays.",'Not available in your country'])assert(c.epicRegionNotice(text));
 assert(!c.epicRegionNotice('Currently unavailable'));
 assert(!c.epicRegionNotice('Available in your region'));
 c.location=new URL('https://store.epicgames.com/p/example?lang=en-US');
 c.document={body:{innerText:'Not available in your country'},querySelector:()=>null};
 c.sameOriginFrameDocuments=()=>[];
 c.readEpicPage=()=>({kind:'otherButton'});
 assert.equal(c.epicStep('example',Date.now()+60000,'start'),'region');
 c.readEpicPage=()=>({kind:'owned'});
 assert.equal(c.epicStep('example',Date.now()+60000,'start'),'owned');
});
test('only the Epic catalog query can use an existing store session in readSmall',async()=>{
 const {ctx:c,readSmall}=sample();
 const actual=[];
 c.fetch=async (url,opts)=>{actual.push(opts.credentials);return new Response('{}')};
 for(const url of ['https://store.epicgames.com/graphql','https://store.epicgames.com.example.org/graphql','https://www.freesteamgames.now/api/offers'])
  await readSmall(url);
 assert.deepEqual(actual,['include','omit','omit']);
});

test('authenticated Epic country survives tab closure and a worker restart, then follows the next signed-in country',async()=>{
 const {ctx:c,prefs}=sample();
 c.deviceCountry=()=> 'NG';
 let open=true,region='dz';
 const tab={id:10,url:'https://store.epicgames.com/en-US/free-games',active:false};
 c.chrome.tabs.get=async()=>tab;
 c.chrome.tabs.query=async()=>open?[tab]:[];
 c.chrome.scripting={executeScript:async({func})=>[{result:func.name==='readStoreHeader'?true:region}]};
 c.sleep=async()=>{};
 await c.observeStore(tab);
 assert.equal(prefs.lastEpicCountry,'DZ');
 assert.equal(prefs.epicCountry,undefined);
 open=false;
 assert.equal((await c.epicDiscover()).country,'DZ');
 const fresh=sample(JSON.parse(JSON.stringify(prefs)));
 fresh.ctx.deviceCountry=()=> 'NG';
 assert.equal((await fresh.ctx.epicDiscover()).country,'DZ');
 assert.deepEqual(fresh.calls,[['weekly','DZ','DZ'],['sale','DZ'],['android','DZ'],['ios','DZ']]);
 assert.equal(fresh.ctx.effectiveEpicCountry(fresh.prefs),'DZ');
 open=true;region='FR';assert.equal((await c.epicDiscover()).country,'FR');
 open=false;assert.equal(prefs.lastEpicCountry,'FR');
 assert.equal(await c.eligible('Epic Games',{country:'DZ'}),false);
 prefs.epicCountry='JP';assert.equal((await c.epicDiscover()).country,'JP');
 prefs.epicCountry=null;assert.equal((await c.epicDiscover()).country,'FR');
 assert.equal((await c.rememberEpicCountry('ZZ')),null);assert.equal(prefs.lastEpicCountry,'FR');
});
test('no other profile, device fallback, expired catalog or manual country can seed the signed-in market',async()=>{
 const {ctx:c,prefs}=sample({'catalog:Epic Games':{time:Date.now(),country:'FR'}});
 c.deviceCountry=()=> 'BR';
 assert.equal((await c.epicDiscover()).country,'BR');assert.equal(prefs.lastEpicCountry,undefined);
 prefs.epicCountry='DE';assert.equal((await c.epicDiscover()).country,'DE');
 assert.equal(prefs.lastEpicCountry,undefined);
 prefs.epicCountry=null;const tab={url:'https://store.epicgames.com/p/test',id:5};
 c.chrome.tabs.query=async()=>[tab,{...tab,id:6,active:true}];
 c.chrome.scripting={executeScript:async({target})=>{
  if(target.tabId===6)throw Error('closed');
  return [{result:'JP'}];
 }};
 assert.equal((await c.epicDiscover()).country,'JP');
 c.chrome.tabs.query=async()=>{throw Error('unavailable')};
 assert.equal((await c.epicDiscover()).country,'JP');
 prefs.enabled=[];await c.rememberEpicCountry('CA');assert.equal(prefs.lastEpicCountry,'JP');
 const other=sample();other.ctx.deviceCountry=()=> 'AU';assert.equal((await other.ctx.epicDiscover()).country,'AU');
});
test('the Epic mobile reader accepts a 562,365-byte catalog, with separate limits on other feeds and on streamed data',async()=>{
 const {readSmall}=sample();
 const home='https://egs-platform-service.store.epicgames.com/api/v2/public/discover/home';
 const json='{"data":[]}'.padEnd(562365);
 const read=async(_,opts)=>{assert.equal(opts.credentials,'omit');return new Response(json)};
 for(const platform of ['android','ios']){
  const value=await readSmall(home+'?platform='+platform,{},false,read);assert.equal(value.data.length,0);
 }
 for(const url of [home+'-other?platform=android','https://www.freesteamgames.now/api/offers','https://example.org/?url='+home+'?']){
  await assert.rejects(readSmall(url,{},false,read),/Oversize/);
 }
 const url=home+'?platform=android';
 await assert.rejects(readSmall(url,{},false,async()=>new Response('{}',{headers:{'content-length':'2097153'}})),/unavailable/);
 await assert.rejects(readSmall(url,{},false,async()=>new Response(' '.repeat(2097153),{headers:{'content-length':'100000'}})),/Oversize/);
});
test('Android Release with no expiry needs explicit live zero-price evidence and keeps the checkout guard',async()=>{
 const {ctx:c,prefs}=sample({epicCountry:'DZ'});
 const current={offerLifecycleState:'Release',purchaseType:'Claim',price:{currencyCode:'USD',decimalPrice:0},purchaseStateEffectiveDate:'2026-12-19T10:14:00Z'};
 const now=Date.parse('2026-12-19T10:23:00Z');
 function offers(patch={},content={},time=now){
  const data={data:[{type:'freeGame',offers:[{content:{mapping:{slug:'android-example'},title:'Sample',systemSpecs:{platform:'android'},purchase:[{...current,...patch}],...content}}]}]};
  return c.mobileGames(data,'android',time,'DZ');
 }
 const [game]=offers();
 assert.equal(game.mobile,'android');assert.equal(game.end,undefined);assert(game.verifyUntil>now);
 assert.equal(offers({price:{decimalPrice:'0.00'}}).length,1);
 for(const price of [null,{},...['',false,'  ',1,'-1','free'].map(decimalPrice=>({decimalPrice}))])assert.equal(offers({price}).length,0);
 for(const change of [{purchaseStateEffectiveDate:'2099-01-01'},{purchaseStateEffectiveDate:null},{offerLifecycleState:'PrePurchase'},{purchaseType:'Purchase'},{discount:{discountEndDate:'bad'}},{discount:{discountEndDate:'2020-01-01'}}])assert.equal(offers(change).length,0);
 assert.equal(offers({},{countriesBlacklist:['DZ']}).length,0);
 assert.equal(offers({},{systemSpecs:{platform:'ios'}}).length,0);
 const live=offers({purchaseStateEffectiveDate:new Date(Date.now()-1000).toISOString()},{},Date.now())[0];
 await c.saveCatalog('Epic Games',[live]);
 assert.equal(prefs['catalog:Epic Games'].rows[0].end,null);
 assert(!await c.eligible('Epic Games',{...live,verifyUntil:Date.now()-1}));
 c.directClaim=async()=>'fallback';
 c.background=async(_,task)=>task(async(fn,args)=>{
  if(fn.name==='readStoreHeader')return true;
  if(fn.name==='readEpicStoreCountry')return 'DZ';
  assert.equal(fn.name,'epicStep');assert.equal(args[1],live.verifyUntil);
  return 'price';
 },{},async()=>false);
 assert.equal(await c.claim('Epic Games',live),'price');
});
