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
 for(const file of ['config','epic-region','engine','stores','extras','discovery','silent','worker'])vm.runInContext(script(file),ctx);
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
 attributes.isloggedin='false';
 assert.equal((await c.epicDiscover()).country,'DZ');
 attributes.isloggedin='true';
 c.performance.getEntriesByType=()=>[resource,{...resource,name:'https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?country=BE'}];
 assert.equal((await c.epicDiscover()).country,'DZ');
 prefs.epicCountry='ES';
 assert.equal((await c.epicDiscover()).country,'ES');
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
