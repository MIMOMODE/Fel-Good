const script=require('./source.cjs');
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {test}=require('node:test');
const source=n=>script(n);
function mock(initial={}){
 const event=()=>({addListener(f){this.fire=f}});
 function storage(values){
  return {values,onChanged:event(),async get(keys){
   if(!keys)return {...values};
   if(typeof keys==='string')return {[keys]:values[keys]};
   if(Array.isArray(keys))return Object.fromEntries(keys.map(k=>[k,values[k]]));
   return {...keys,...values};
  },async set(data){Object.assign(values,data)},async remove(keys){for(const k of [keys].flat())delete values[k]}};
 }
 const local=storage(initial),session=storage({}),clock=new Map();
 const alarms={onAlarm:event(),get:async k=>clock.get(k),clear:async k=>clock.delete(k),
  create:async(k,v)=>clock.set(k,{name:k,scheduledTime:v.when,...v})};
 const runtime={onMessage:event(),getURL:x=>'chrome-extension://test/'+x,onStartup:event(),onInstalled:event()};
 const ctx={chrome:{storage:{local,session},tabs:{},action:{setBadgeText(){}},permissions:{contains:async()=>true},alarms,runtime},
  URL,URLSearchParams,Response,AbortSignal,AbortController,TextDecoder,console,setTimeout,clearTimeout,importScripts(){}};
 vm.createContext(ctx);
 for(const n of ['config','claims','epic-region','engine','stores','extras','discovery','silent','wheel','worker','messages'])vm.runInContext(source(n),ctx);
 ctx.sleep=async()=>{};
 return {ctx,db:local.values,secret:session.values,runtime,clock,alarms};
}
test('daily local time, missed alarm, startup-only, pause, manual and first listing',async()=>{
 const hour=(new Date().getHours()+4)%24;
 const {ctx,db,clock,runtime}=mock({enabled:['Steam'],hours:24,dailyHour:hour,checkOnStartup:false});
 const plan=await ctx.schedule();
 assert.equal(plan.overdue,false);
 const next=clock.get('prise');
 assert.equal(new Date(next.when).getHours(),hour);assert(next.when>Date.now());assert(!next.periodInMinutes);
 db.intervalPlan.next=Date.now()-1;clock.clear();
 assert((await ctx.schedule()).overdue);assert(!(await ctx.schedule()).overdue);
 db.hours=0;assert((await ctx.schedule()).checkOnStartup);assert.equal(clock.size,0);
 db.autoClaim=false;assert(!(await ctx.schedule()).active);
 let runs=0;ctx.check=async()=>runs++;await ctx.automaticCheck();assert.equal(runs,0);
 db.autoClaim=true;db.hours=6;
 ctx.check=async(force,listOnly)=>{assert.equal(listOnly,true);runs++};
 await runtime.onInstalled.fire({reason:'install'});
 assert.equal(runs,1);assert(db.firstAt>Date.now()+29*60000);
 await runtime.onStartup.fire();assert.equal(runs,1);
 assert.equal(clock.get('premiereConnexion').when,db.firstAt);
});
test('upcoming is display-only, Epic sale pagination and platform dates',async()=>{
 const {ctx:c,db}=mock({epicSalesOn:false,android:true});
 const promo={startDate:'2090-01-01',endDate:'2091-01-01',discountSetting:{discountPercentage:0}};
 const item={title:'Future',categories:[{path:'games'}],productSlug:'future',promotions:{upcomingPromotionalOffers:[{promotionalOffers:[promo]}]}};
 const payload=(elements,total)=>({data:{Catalog:{searchStore:{elements,paging:{total}}}}});
 const games=c.epicList(payload([item]));
 assert.equal(games.length,1);assert(games[0].upcoming);
 let claims=0;c.discover=async()=>games;c.claim=async()=>{claims++;return 'owned'};
 await c.scan('Epic Games');assert.equal(claims,0);
 assert(db['catalog:Epic Games'].rows[0].upcoming);
 assert(!await c.eligible('Epic Games',{sale:true}));
 const current={purchaseType:'Claim',purchaseStateEffectiveDate:'2020-01-01'},paid={purchaseType:'Purchase',purchaseStateEffectiveDate:'2090-01-01'};
 const shelf={data:[{type:'freeGame',offers:[{content:{title:'Phone',mapping:{slug:'phone'},purchase:[paid,current]}}]}]};
 const android=c.mobileGames(shelf,'android')[0];
 assert.equal(android.end,Date.parse('2090-01-01'));assert(await c.eligible('Epic Games',android));
 assert(!await c.eligible('Epic Games',{...android,mobile:'ios'}));
 assert.equal(c.mobileGames(shelf,'ios',Date.parse('2092-01-01')).length,0);
 assert.throws(()=>c.mobileGames({},'ios'));
 const sale={...item,offerType:'BUNDLE',price:{totalPrice:{discountPrice:0,originalPrice:500},lineOffers:[{appliedRules:[{endDate:'2090-02-01'}]}]}};
 const pages=[];
 c.readSmall=async(url,opt)=>{
  const {start}=JSON.parse(opt.body).variables;pages.push(start);
  return payload([{...sale,productSlug:'pack-'+start}],2);
 };
 const sales=await c.epicSales('DZ');assert.deepEqual(pages,[0,1]);assert.match(sales[0].url,/\/bundle\/pack-0/);
 assert(c.sameProduct(sales[0].url,sales[0].url));assert(!c.sameProduct(sales[0].url,sales[1].url));
 assert(!c.sameProduct(sales[0].url,'https://example.org/bundle/pack-0'));
});
test('Steam gate chooses lifetime score, falls back to API, skips reviewless and preserves outage policy',async()=>{
 const {ctx:c,db}=mock({steamMinimum:70});
 const html='<div class="user_reviews_summary_row" data-tooltip-html="47%"><span class="subtitle all"></span></div>';
 assert.equal(c.steamPageScore(html),47);
 assert.equal(c.steamPageScore(html+'<div class="outlier_totals global"><span class="game_review_summary" data-tooltip-html="84% of 240"></span></div>'),84);
 c.request=async()=>new Response('No scores');
 c.readSmall=async()=>({success:1,query_summary:{total_positive:3,total_reviews:4}});
 assert.equal(await c.steamScore('25'),75);
 c.steamLibrary=async()=>new Set();
 c.discover=async()=>[1,2,3,4].map(i=>({key:String(i),title:'Test '+i}));
 const seen=[];
 c.steamScore=async key=>{if(key==='4')throw Error('offline');return [null,69,70,null][Number(key)]};
 c.claim=async(shop,g)=>{seen.push(g.key);return 'owned'};
 await c.scan('Steam',[],true,true);assert.deepEqual(seen,[]);
 await c.scan('Steam',[],true);assert.deepEqual(seen,['2','4']);
 const saved=db['catalog:Steam'].rows;
 assert(saved[0].filtered&&saved[2].filtered&&saved[1].owned);assert.equal(saved[3].score,'unavailable');
});
test('independent Prime routes, validation, Legacy submission and recovery',async()=>{
 const {ctx:c,db,secret}=mock({enabled:['Prime Gaming'],primeTargets:['AmazonGames','Legacy']});
 assert(await c.eligible('Prime Gaming',{kind:'internal'}));
 assert(!await c.eligible('Prime Gaming',{kind:'Epic'}));assert(!await c.eligible('Prime Gaming',{kind:'GOG'}));
 assert(await c.eligible('Prime Gaming',{kind:'Legacy'}));
 db.primeTargets=[];assert(!await c.eligible('Prime Gaming',{kind:'internal'}));db.primeTargets=['Legacy'];
 const key='ABCDE-11111-22222',url='https://promo.legacygames.com/example-luna/';
 c.document={querySelectorAll:()=>[],body:{innerText:key+'Copy code'}};
 assert.equal(c.primeCode('Legacy'),key);assert.equal(c.primeCode('Windows'),null);
 c.document.body.innerText=key+'-33333-44444';assert.equal(c.primeCode('Legacy'),null);
 assert.equal(c.legacyPage('https://promo.legacygames.com.evil.test/game/'),null);
 let submitted=false;
 const form={method:'post',action:url,checkValidity:()=>true,querySelector:()=>null,requestSubmit:()=>submitted=true};
 const fields={};for(const id of ['coupon_code','email','email_validate','newsletter_sub'])fields[id]={form,value:'',checked:true,getClientRects:()=>[1]};
 c.location=new URL(url);c.document.querySelector=s=>fields[s.split('"')[1]];
 assert(c.fillLegacy(url,key,'test@example.org'));assert(submitted);assert(!fields.newsletter_sub.checked);
 assert.equal(fields.email.value,fields.email_validate.value);
 const id='attente:/claims/example-legacy/dp/1';
 const entry={url:'https://luna.amazon.com/claims/example-legacy/dp/1/details',target:'Legacy',title:'Example',promo:url,attempted:0};
 await c.keepPending(id,entry,key);
 assert(!JSON.stringify(db).includes(key));assert.equal(secret['code:'+id],key);
 c.submitLegacy=async()=>false;await c.retryCodes(id);assert(db[id]);
 c.submitLegacy=async()=>true;await c.retryCodes(id);
 assert(!db[id]);assert(!secret['code:'+id]);assert((await c.readHistory(db)).some(g=>g.shop==='Legacy Games'&&g.key==='/claims/example-legacy/dp/1'));
});
test('wheel ignores old gifts, gated daily, Steam errors stay pending, success clears only its code',async()=>{
 const {ctx:c,db,secret}=mock({enabled:['Steam','IndieGala'],wheel:true,steamKeys:true});
 const base='https://www.indiegala.com/gift-bundle/';
 assert(!c.validGift('https://fake.test/gift-bundle/x'));assert(c.validGift(base+'new'));
 let reads=0,spins=0,ok=false;
 c.background=async(url,task)=>task(async (fn,args)=>{
  switch(fn.name){
   case 'giftList':return (reads++?['old','new']:['old']).map(id=>({url:base+id,password:null}));
   case 'wheelReady':return args?.[0]?'cooldown':'ready';
   case 'spin':spins++;return {label:'Steam Key'};
   case 'giftKeys':assert.equal(url,base+'new');return [{title:'Gift',code:'ABC12-34567-89ABC',steam:true}];
   case 'readSteamLoginState':case 'registerPrize':return true;
   case 'steamReceipt':return {outcome:ok?'activated':'Region'};
   default:throw Error(fn.name);
  }
 });
 await c.checkWheel();await c.checkWheel();
 assert.equal(spins,1);assert.equal(reads,2);assert.equal(db.wheelPrize.label,'Steam Key');
 const id=Object.keys(db).find(k=>k.startsWith('attente:'));
 assert.equal(db[id].reason,'pendingReasonSteamRegion');assert(secret['code:'+id]);assert(!db.lastKey);
 ok=true;await c.retryOne(id);
 assert(!db[id]);assert(!secret['code:'+id]);assert.equal(db.lastKey.title,'Gift');
 assert((await c.readHistory(db)).some(g=>g.shop==='Steam'&&g.key.startsWith('wheel:')));
});
test('report preview is allow-listed and translations cover settings, pending states and filters',()=>{
 const {ctx:c}=mock();
 const js=source('options');
 vm.runInContext(js.slice(js.indexOf('function diagnosticText'),js.indexOf('async function openReport')),c);
 const report=c.diagnosticText({legacyEmail:'private',activity:[{started:1,states:[{shop:'Steam',result:'ok'},{shop:'Steam',result:'private'}]}],
  'Epic Games':{issues:[{title:'private',code:'price'},{code:'private'}]},'attente:1':{title:'private'}},null,'5');
 assert(!report.includes('private'));assert(report.includes('Steam ok'));assert(report.includes('price'));
 const steamReport=c.diagnosticText({Steam:{issues:[{code:'steamConfirmation',title:'private',url:'private'},{code:'private'}]}},'Steam','1.2.4');
 assert.match(steamReport,/Steam · steamConfirmation/);assert.doesNotMatch(steamReport,/private/);
 const wheelReport=c.diagnosticText({activity:[{started:1,states:[{shop:'IndieGala',result:'ok'}]}],
  wheelCheck:{status:'unconfirmed',time:2,label:'private'},aksCheck:{status:'private',time:3},
  wheelAttempt:{label:'private'},wheelHistory:[{label:'private'}]},'IndieGala','1.1');
 assert.match(wheelReport,/IndieGala ok[\s\S]*Roues[\s\S]*IndieGala unconfirmed/);
 assert.doesNotMatch(wheelReport,/private|Allkeyshop/);
 const dictionaries=vm.runInContext('translations',c);assert.equal(Object.keys(dictionaries).length,11);
 assert.deepEqual(Object.keys(dictionaries).sort(),Object.keys(vm.runInContext('languages',c)).sort());
 for(const messages of Object.values(dictionaries)){
  for(const key of Object.keys(dictionaries.en))assert(messages[key],key);
  for(const [,key] of fs.readFileSync('src/popup/panel.html','utf8').matchAll(/data-t="(\w+)"/g))assert(messages[key],key);
 }
});
test('a new browser session can recover a pending Prime code without activating it',async()=>{
 const {ctx:c,db,secret}=mock({enabled:['Prime Gaming']});
 const url='https://luna.amazon.fr/claims/example-gog/dp/X/details',id='attente:example';
 const entry={url,target:'GOG',title:'Example'};
 let opened=0,activated=0;
 c.background=async u=>{assert.equal(u,url);opened++;return {code:'ABC123ABC123ABC123'}};
 c.activate=async()=>{activated++;return true};
 db[id]=entry;
 await c.recoverCode(id,{...entry,url:'https://example.org/claims/example-gog/dp/X/details'});
 assert.equal(opened,0);
 await c.retryOne(id,true);
 assert.equal(activated,0);assert.equal(opened,1);
 assert(secret['code:'+id]);assert(!JSON.stringify(db).includes('ABC123'));
 await c.clearPending(id);assert(!db[id]);assert(!secret['code:'+id]);
});
test('only official cover hosts and only sanitized URLs are allowed',()=>{
 const {ctx:c}=mock();
 const clean='https://cdn1.epicgames.com/cover.jpg';
 assert.equal(c.coverURL(clean+'?tracking=example#hash'),clean);
 for(const url of ['https://test.invalid/','http://cdn1.epicgames.com/test','https://cdn1.epicgames.com.evil.invalid/img','javascript:alert()'])
  assert.equal(c.coverURL(url),null);
});
test('no cross-page activation and no automated Legacy marketing or enrollment',()=>{
 const {ctx:c}=mock();
 c.location=new URL('https://example.org/');
 assert.equal(c.fillLegacy('https://promo.legacygames.com/title-luna/','ABCDE-11111-22222','test@example.org'),false);
 assert.equal(c.registerPrize('00000-00000-00000'),false);
 assert.equal(c.legacySuccess('example'),false);
 assert.equal(c.identifyForm('Windows'),false);
 assert.equal(c.identifyForm('GOG'),false);
 assert(!c.sameProduct('https://store.epicgames.com/en-US/p/test','https://store.epicgames.com/en-US/bundle/test'));
});
test('permission refusal suppresses mobile, wheel and Legacy actions',async()=>{
 const {ctx:c}=mock({enabled:['Prime Gaming','IndieGala','Epic Games'],primeTargets:['Legacy'],android:true,wheel:true,epicSalesOn:false,epicCountry:'FR'});
 c.chrome.permissions.contains=async()=>false;
 assert.equal(await c.eligible('Prime Gaming',{kind:'Legacy'}),false);
 await c.checkWheel();assert.equal((await c.chrome.storage.local.get('wheelCheck')).wheelCheck.status,'permission');
 c.request=async()=>new Response(JSON.stringify({data:{Catalog:{searchStore:{elements:[]}}}}));
 const games=await c.epicDiscover();assert.equal(games.length,0);assert.equal(games.failures[0],'android');
});
function claimFixture(){
 const {ctx:c,db,secret,runtime,clock}=mock({enabled:['Steam','Epic Games','GOG','IndieGala','Prime Gaming','Microsoft'],
  wheel:true,aksSpin:true,steamDlc:true,android:true,ios:true,autoClaim:false,lastCheck:987});
 const calls=[],claimed=[];
 c.sources=async(active,force,save)=>{calls.push(['sources',...active,save]);return []};
 c.discover=async shop=>{calls.push(['listing',shop]);const kind=shop==='Prime Gaming'?'internal':null;return [{key:'a',title:'A',kind},{key:'b',title:'B',kind}]};
 c.claim=async(shop,g)=>{claimed.push([shop,g.key,g.mobile||g.kind||null]);return 'claimed'};
 c.checkWheel=c.checkAllkeyshop=async()=>calls.push(['wheel']);
 c.retryCodes=async(id,target)=>calls.push(['codes',target]);
 c.steamLibrary=async()=>new Set();
 const send=(message,url=runtime.getURL('src/popup/panel.html#more'))=>new Promise(resolve=>runtime.onMessage.fire(message,{url},resolve));
 const run=async(claimShop,offer=null)=>{
  assert(await send({claimShop,offer}));
  await Promise.all(vm.runInContext('[...jobs]',c));
  assert.equal(db.scanResult.result,'done');
 };
 return {c,db,secret,clock,claimed,calls,send,run};
}
test('a shop-only claim leaves other stores, both wheels and the scheduled collection untouched',async()=>{
 for(const shop of ['Steam','Epic Games','GOG','IndieGala','Prime Gaming']){
  const {db,calls,clock,run,claimed}=claimFixture();
  const alarm={scheduledTime:123456};
  clock.set('offline',alarm);
  await run(shop);
  assert.deepEqual(calls,[['sources',shop,false],['listing',shop]]);
  const kind=shop==='Prime Gaming'?'internal':null;
  assert.deepEqual(claimed,[[shop,'a',kind],[shop,'b',kind]]);
  assert.equal(db.lastCheck,987);assert.equal(db.autoClaim,false);assert.equal(db.enabled.length,6);
  assert.equal(clock.get('offline'),alarm);
 }
});
test('Radar rechecks availability and claims only the requested platform, preserving unrelated items',async()=>{
 const {c,db,secret,claimed,run}=claimFixture();
 const offers=[{key:'one',title:'Desktop'},{key:'one',title:'Mobile',mobile:'android'},{key:'two',title:'Other'}];
 const expires=Date.now()+100000;
 secret['confirmed:Epic Games']={two:expires};
 c.discover=async()=>offers.map(g=>({...g}));
 await run('Epic Games',c.claimKey(offers[1]));
 assert.deepEqual(claimed,[['Epic Games','one','android']]);
 assert.equal(db['catalog:Epic Games'].rows.length,3);
 assert.equal(db['catalog:Epic Games'].rows[0].owned,false);
 assert.equal(db['catalog:Epic Games'].rows[1].owned,true);
 assert.equal(secret['confirmed:Epic Games'].two,expires);
 assert.equal((await c.readHistory(db)).find(g=>g.key==='one').variant,'android');
});
test('a stale or ineligible Radar selection never falls back to a different game',async()=>{
 for(const patch of [{key:'gone'},{end:1},{start:Date.now()+60000},{owned:true},{upcoming:true},{bundle:true},{mobile:'ios'},{sale:true},{duplicate:true}]){
  const {c,db,claimed,run}=claimFixture();
  db.epicSalesOn=false;
  const offer={key:'chosen',title:'Game'},changed={...offer,...patch};
  c.discover=async()=>[changed,...(patch.duplicate?[changed]:[]),{title:'Other',key:'other'}];
  await run('Epic Games',c.claimKey(offer));
  assert.deepEqual(claimed,[],JSON.stringify(patch));
 }
});
test('Microsoft selects only Windows offers and matching pending codes. A single Prime game never retries unrelated codes',async()=>{
 const {c,db,calls,claimed,run}=claimFixture();
 const prime=[{key:'a',title:'One',kind:'Windows'},{key:'b',title:'Two',kind:'internal'}];
 c.discover=async shop=>{assert.equal(shop,'Prime Gaming');return prime.map(g=>({...g}))};
 await run('Microsoft');
 assert.deepEqual(claimed,[['Prime Gaming','a','Windows']]);
 assert.equal(db.Microsoft.text,'1 jeu ajouté');
 await run('Prime Gaming',c.claimKey(prime[1]));
 assert.deepEqual(claimed[1],['Prime Gaming','b','internal']);
 assert.deepEqual(calls.filter(row=>row[0]==='codes'),[['codes','Microsoft']]);
 db.enabled=['Microsoft'];
 await run('Microsoft');
 assert.equal(claimed.length,2);assert.equal(db.Microsoft.text,'Activez aussi Prime Gaming');
});
test('only the extension panel can select an enabled store and a malformed request cannot start a full claim',async()=>{
 const {c,send,db,calls,run}=claimFixture();
 const request={claimShop:'Steam',offer:null};
 for(const bad of [{claimShop:'Steam'},{claimShop:'Other',offer:null},{...request,offer:''},{...request,offer:{}},{claimShop:'Microsoft',offer:'abc'}])
  assert.equal(await send(bad),false);
 assert.equal(await send(request,'https://example.org/'),false);
 db.enabled=['GOG'];
 await run('Steam');assert.deepEqual(calls,[]);
 db.enabled=['Steam'];
 const first=send(request);
 assert.equal(await send(request),false);
 assert(await first);await Promise.all(vm.runInContext('[...jobs]',c));
 assert.equal(calls.filter(row=>row[0]==='listing').length,1);
});
test('Arabic covers all controls, preserves placeholders and restores LTR when switching language',()=>{
 const {ctx:c}=mock();
 c.document={documentElement:{}};
 const dict=vm.runInContext('translations',c);
 const slots=text=>text.match(/\$[A-Z_]+\$/g)?.sort()||[];
 for(const [key,en] of Object.entries(dict.en)){
  // One game is written out in the Arabic singular.
  if(key!=='headerClaimedCount_one')assert.deepEqual(slots(dict.ar[key]),slots(en),key);
  if(!['legacyEmailPlaceholder','catalogLocale'].includes(key)&&/[a-z]/i.test(en.replace(/\$[A-Z_]+\$/g,'')))assert.match(dict.ar[key],/\p{Script=Arabic}/u,key);
 }
 c.setDocumentLanguage('ar');
 assert.equal(c.document.documentElement.lang,'ar');assert.equal(c.document.documentElement.dir,'rtl');
 assert.equal(c.t('claimAll'),'جمع الكل');
 assert.match(c.t('indieGalaLastPrize',{PRIZE:'10€ HRKGame',DATE:'13:30'}),/\u206810€ HRKGame\u2069/);
 assert.deepEqual([0,1,2,3,12,100].map(n=>c.countLabel(n)),['لم تُضف أي لعبة بعد','تمت إضافة لعبة واحدة',
  'تمت إضافة لعبتين','تمت إضافة '+c.formatNumber(3)+' ألعاب','تمت إضافة '+c.formatNumber(12)+' لعبة','تمت إضافة '+c.formatNumber(100)+' لعبة']);
 c.setDocumentLanguage('en');assert.equal(c.document.documentElement.dir,'ltr');assert.equal(c.countLabel(2),'2 games claimed');
 c.setDocumentLanguage('zh_TW');assert.equal(c.locale(),'zh-TW');
 c.setDocumentLanguage('unknown');assert.equal(c.locale(),'fr');assert.equal(c.document.documentElement.dir,'ltr');
});

test('Steam content filters use only the requested app, keep skipped games in Radar and allow a single override',async()=>{
 const {ctx:c,db}=mock({enabled:['Steam'],steamSkipAI:true,steamSkipTags:[1667],steamSkipMature:true});
 c.discover=async()=>[1,2,3,4,5,6].map(n=>({key:String(n),title:'Title '+n}));
 c.steamLibrary=async()=>new Set([6]);
 c.steamDetails=async key=>({steam_appid:Number(key),type:'game',content_descriptors:{ids:key==='3'?[5]:[]}});
 const reads=[],submitted=[];
 c.request=async url=>{
  const key=new URL(url).pathname.split('/')[2];
  reads.push(key);
  const tag=key==='2'?1667:9;
  return new Response('<html lang="en"><div class="apphub_AppName"></div>'+
   (key==='1'?'<h2>AI Generated Content Disclosure</h2>':'')+
   '<script>InitAppTagModal( '+(key==='4'?77:key)+', [{"tagid":'+tag+'}], false );</script></html>');
 };
 c.claim=async(_,g)=>{submitted.push(g.key);return 'owned'};
 await c.scan('Steam',[],true,true);
 assert.deepEqual([...db['catalog:Steam'].rows].map(g=>g.filtered),['skipAI',1667,'skipMature','contentUnknown',false,false]);
 assert(!reads.includes('6'));assert(!reads.includes('3'));assert(!submitted.length);
 await c.scan('Steam',[],true,false,{shop:'Steam'});assert.deepEqual(submitted,['5']);
 await c.scan('Steam',[],true,false,{shop:'Steam',offer:c.claimKey({key:'1'})});
 assert.deepEqual(submitted,['5','1']);
 db.steamSkipAI=false;db.steamSkipMature=false;db.steamSkipTags=[];reads.length=0;
 await c.scan('Steam',[],true);assert.equal(reads.length,0);
 assert.equal(c.steamTraits('<html lang="fr">apphub_AppName','2'),null);
});
test('an Epic reload is restricted to the same product before Get, with a fresh two-minute checkout budget',async()=>{
 const {ctx:c}=mock();
 const shop='Epic Games',g={key:'game',url:'https://store.epicgames.com/en-US/p/game',end:Date.now()+86400000};
 let url=g.url,loads=0,clicks=0,checks=0,ordered=0,world=true,injects=0;
 c.directClaim=async()=>'fallback';
 c.chrome.tabs.get=async()=>({url,status:'complete'});
 c.chrome.tabs.reload=async()=>{loads++;world=false};
 c.chrome.scripting={executeScript:async()=>{injects++;world=true}};
 c.background=async(_,task)=>task(async(fn,args)=>{
  if(fn.name==='readStoreHeader')return true;
  if(fn.name!=='epicStep')return world;
  if(args[2]==='start'){if(!loads)return 'wait';clicks++;return {before:2}}
  assert.equal(args[6].before,2);
  if(args[2]==='submitted'){if(++checks<58)return 'wait';ordered++;return 'ordered'}
  return 'claimed';
 },{tabId:5},async()=>false);
 assert.equal(await c.claim(shop,g),'claimed');
 assert.deepEqual([loads,clicks,ordered,injects],[1,1,1,1]);
 url='https://store.epicgames.com/en-US/p/other';loads=0;
 assert.equal(await c.claim(shop,g),'redirect');assert.equal(loads,0);
});
test('Epic resumes after a human check on the same page and never repeats an ambiguous order',async()=>{
 const {ctx:c}=mock(),shop='Epic Games',g={key:'a',url:'https://store.epicgames.com/en-US/p/a',end:Date.now()+86400000};
 c.directClaim=async()=>'fallback';
 c.chrome.tabs.get=async()=>({url:g.url,status:'complete'});
 let phases=[],prompts=0;
 c.background=async(_,task)=>task(async(fn,args)=>{
  if(fn.name!=='epicStep')return true;
  phases.push(args[2]);
  if(phases.length===1)return 'challenge';
  if(args[2]==='start')return 'submitted';
  if(args[2]==='submitted')throw Error('lost reply');
  return 'claimed';
 },{tabId:5},async()=>{prompts++;return true});
 assert.equal(await c.claim(shop,g),'claimed');
 assert.deepEqual(phases,['start','start','submitted','ordered']);assert.equal(prompts,1);
});
test('Epic remembers regional blocks for that market and promotion, even for manual retries',async()=>{
 const shop='Epic Games',g={country:'FR',key:'one',start:10,title:'One',end:Date.now()+2*86400000};
 const {ctx:c,db}=mock({enabled:[shop]});
 let attempts=0;
 c.discover=async()=>[{...g}];c.claim=async()=>{attempts++;return 'region'};
 await c.scan(shop);await c.scan(shop,[],true);
 assert.equal(attempts,1);assert(db['catalog:'+shop].rows[0].regionBlocked);
 g.country='DZ';await c.scan(shop);assert.equal(attempts,2);
 g.start++;await c.scan(shop);assert.equal(attempts,3);
});
test('the Epic retry alarm honors pause, expiry, only due titles and independent recurring plans',async()=>{
 const shop='Epic Games',now=Date.now(),hour=3600000,g={key:'one',title:'One',end:now+10*hour};
 const {ctx:c,db,clock,alarms}=mock({enabled:[shop],hours:24,autoClaim:true});
 c.sources=async()=>[];c.discover=async()=>[{...g},{...g,key:'two'}];
 const seen=[];
 c.claim=async(_,item)=>{seen.push(item.key);return item.key==='one'?'button':'confirmation'};
 await c.schedule();const next=clock.get('prise').when;
 await c.check();assert.equal(clock.get('prise').when,next);
 assert(Math.abs(clock.get('epic-retry').when-(now+3*hour))<2000);
 db.autoClaim=false;await c.schedule();assert(!clock.has('epic-retry'));
 await alarms.onAlarm.fire({name:'epic-retry'});assert.equal(seen.length,2);
 db.autoClaim=true;await c.schedule();
 Object.values(db['attempts:'+shop]).find(a=>a.retry).until=now-1;
 await alarms.onAlarm.fire({name:'epic-retry'});
 assert.deepEqual(seen,['one','two','one']);
 g.end=Date.now()+3600000;await c.check(true);
 assert(clock.get('epic-retry').when<g.end);
});
test('repeated structural errors are distinct from outages, logins, deferred retries and recovered stores',async()=>{
 const {ctx:c,db}=mock({enabled:['Steam'],notify:true,language:'en'});
 const messages=[];c.chrome.notifications={create:async(_,options)=>messages.push(options.message)};
 c.sources=async()=>[];
 c.discover=async()=>{throw new SyntaxError('secret title')};
 await c.check();assert(!db.Steam.health.changed);
 await c.check();assert(db.Steam.health.changed);
 await c.check();assert.equal(messages.length,2);
 assert.match(messages[1],/Store changed/);assert(!messages.join('').includes('secret'));
 c.discover=async()=>[];await c.check();assert(!db.Steam.health.changed);
 c.discover=async()=>{throw Error('temporary')};
 for(let i=0;i<8;i++)await c.check();
 assert.equal(db.activity.length,6);assert(!db.Steam.health.changed);
 assert.equal(messages.length,3);
 const time=Date.now();await c.saveClaim('Steam','42',{title:'private',claimed:time});
 await c.notifyResults(time,[{shop:'Steam',result:'ok'}],db);
 assert.match(messages.at(-1),/Confirmed claims · 1/);assert(!messages.at(-1).includes('private'));
 c.chrome.permissions.contains=async()=>false;
 await c.notifyResults(time,[],db);assert.equal(messages.length,4);
});
