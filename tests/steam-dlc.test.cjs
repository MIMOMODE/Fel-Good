// No network, browser profile or real licenses.
const {test}=require('node:test');
const assert=require('node:assert/strict'),vm=require('node:vm');
const script=require('./source.cjs');
const item=(id,name='Shared name')=>({name,logo:'https://shared.fastly.steamstatic.com/steam/apps/'+id+'/capsule.jpg'});
const free={packageid:301,price_in_cents_with_discount:0,option_text:'Starter Pack Limited Free Promotional Package - Dec 2026'};
const addon=(base=11)=>({
 steam_appid:22,type:'dlc',name:'Starter Pack',is_free:true,fullgame:{appid:String(base)},
 price_overview:{initial:799,final:499,discount_percent:100,final_formatted:'Free'},
 package_groups:[{subs:[{packageid:299,price_in_cents_with_discount:499,option_text:'Regular edition'},free]}]
});
function fixture(prefs={}){
 const db={enabled:['Steam'],...prefs},session={},requests=[],tabs=[],owned=new Set([11]);
 const store=values=>({
  async get(keys){
   if(keys==null)return {...values};
   if(typeof keys==='object'&&!Array.isArray(keys))return {...keys,...values};
   return Object.fromEntries([keys].flat().map(k=>[k,values[k]]));
  },
  async set(data){Object.assign(values,data)},async remove(k){delete values[k]},
  onChanged:{addListener(fn){this.fire=fn}}
 });
 const ev={addListener(){}};
 const ctx=vm.createContext({console,URL,URLSearchParams,Response,TextDecoder,AbortSignal,setTimeout,importScripts(){},chrome:{
  storage:{local:store(db),session:store(session)},permissions:{contains:async()=>true},
  action:{setBadgeText(){}},runtime:{onMessage:ev,onInstalled:ev,onStartup:ev},alarms:{onAlarm:ev},
  tabs:{create:async o=>{tabs.push(o.url);throw Error('Unexpected tab')}}
 }});
 for(const n of ['config','engine','stores','extras','discovery','silent','worker'])vm.runInContext(script(n),ctx);
 ctx.sleep=async()=>{};
 const state={ctx,db,session,requests,tabs,owned,games:[],dlc:[item(22,'Starter Pack')],details:{22:addon()},grant:true};
 const reply=data=>new Response(typeof data==='string'?data:JSON.stringify(data));
 ctx.fetch=async(url,init={})=>{
  const {pathname:path,searchParams:q}=new URL(url);
  requests.push(path);
  if(path==='/search/results/'){
   const category=q.get('category1');
   assert.equal(q.get('maxprice'),'free');assert.equal(q.get('specials'),'1');
   assert.equal(init.credentials,'omit');assert.equal(init.cache,'no-store');
   assert(['998','21'].includes(category));
   requests.push('category:'+category);
   if(state.failDlc&&category==='21')throw Error('DLC search offline');
   return reply({items:category==='21'?state.dlc:state.games});
  }
  assert.equal(init.credentials,'include');assert.equal(init.cache,'no-store');
  if(path==='/dynamicstore/userdata/'){
   if(state.offline)throw Error('offline');
   if(state.responses?.length){
    const next=state.responses.shift();
    if(next===null)throw Error('temporary failure');
    return reply({rgOwnedApps:next});
   }
   return reply(state.library??{rgOwnedApps:[...owned]});
  }
  if(path==='/search/')return reply(state.header||'<div id="global_actions"><a href="/login/">Login</a></div>');
  if(path==='/api/appdetails'){
   const id=q.get('appids');
   requests.push('details:'+id);
   return reply({[id]:{data:state.details[id]}});
  }
  if(path.startsWith('/app/')){
   if(state.disableAtPage)db.steamDlc=false;
   if(state.guestPages>0){
    state.guestPages--;
    return reply('<div id="global_actions"><a href="/login/">Login</a></div>');
   }
   return reply('<div id="account_pulldown"><input name="sessionid" value="sample"></div>');
  }
  if(path.startsWith('/freelicense/')){
   assert.equal(init.method,'POST');
   if(state.reject)return new Response('{}',{status:state.reject});
   if(state.grant)owned.add(path.endsWith('/302')?11:22);
   return reply({});
  }
  throw Error('Unexpected request '+path);
 };
 state.posts=()=>requests.filter(p=>p.startsWith('/freelicense/'));
 state.scan=(force=true,list=false)=>ctx.scan('Steam',[],force,list);
 state.rows=()=>db['catalog:Steam'].rows;
 return state;
}
test('DLC is opt-in, uses a separate search, and a failed DLC search keeps the game list',async()=>{
 const f=fixture();f.games=[item(11)];
 await f.scan();
 assert(!f.requests.includes('category:21'));assert.equal(f.rows().length,1);
 f.db.steamDlc=true;f.failDlc=true;
 await f.scan();
 assert(f.requests.includes('category:21'));assert(f.rows()[0].owned);
 assert.equal(f.db['catalog:Steam'].failures[0],'Steam DLC');
 assert.deepEqual(f.tabs,[]);
});
test('owned games and DLC use one fresh library read per scan, before ratings, details or product tabs',async()=>{
 const f=fixture({steamDlc:true,steamMinimum:80});
 f.games=[item(11),item(11)];f.dlc=[item(22),item(22)];f.owned.add(22);
 let ratings=0;f.ctx.steamScore=async()=>{ratings++;return 99};
 for(const force of [true,false,true]){
  f.requests.length=0;await f.scan(force);
  assert.equal(f.requests.filter(p=>p==='/dynamicstore/userdata/').length,1);
  assert(!f.requests.includes('/api/appdetails'));assert.equal(f.rows().length,2);
  assert(f.rows().every(g=>g.owned));assert.equal(ratings,0);
 }
 assert.deepEqual(f.tabs,[]);assert.deepEqual(f.posts(),[]);
 assert(!Object.keys(f.db).some(k=>k.startsWith('jeu:')));
});
test('one zero-price license for an owned base, separate paid edition ignored, history only after verification',async()=>{
 const f=fixture({steamDlc:true,steamMinimum:90});f.dlc.push(item(22));
 await f.scan(false);
 assert.deepEqual(f.posts(),['/freelicense/addfreelicense/301']);
 assert.equal(f.requests.filter(p=>p==='/dynamicstore/userdata/').length,2);
 assert(f.rows()[0].dlc&&f.rows()[0].owned);
 assert(f.db['jeu:Steam:22'].dlc);assert.match(f.db.Steam.text,/DLC/);
 await f.scan();assert.equal(f.posts().length,1);
 f.owned.delete(22);f.owned.delete(11);f.owned.add(900);
 await f.scan(false);assert(!f.rows()[0].owned);assert(f.rows()[0].baseMissing);
 assert.equal(f.posts().length,1);assert.deepEqual(f.tabs,[]);
 assert(!JSON.stringify(f.db).includes('rgOwnedApps'));
});
test('same title, different IDs and missing base game in both Radar and collection',async()=>{
 const f=fixture({steamDlc:true});f.games=[item(11)];f.dlc=[item(22)];f.details[22]=addon(90);
 for(const list of [true,false]){
  await f.scan(true,list);
  assert(f.rows()[0].owned);assert(!f.rows()[1].owned&&f.rows()[1].baseMissing);
  assert(!f.requests.includes('/app/22/'));
 }
 assert.match(f.db.Steam.text,/base manquant/);
 assert.deepEqual(f.tabs,[]);assert.deepEqual(f.posts(),[]);
});
test('Radar reads ownership without submitting, and a verified base game unlocks its add-on in the same collection',async()=>{
 const f=fixture({steamDlc:true});f.owned.clear();f.owned.add(99);f.games=[item(11)];
 f.details[11]={steam_appid:11,type:'game',name:'Base',price_overview:{initial:999,final:0,discount_percent:100},
  package_groups:[{subs:[{...free,packageid:302}]}]};
 await f.scan(true,true);assert.deepEqual(f.posts(),[]);assert(f.rows()[1].baseMissing);
 await f.scan();
 assert.deepEqual(f.posts(),['/freelicense/addfreelicense/302','/freelicense/addfreelicense/301']);
 assert(f.rows().every(g=>g.owned));assert.deepEqual(f.tabs,[]);
});
test('signed-out, offline and malformed libraries never open a product or look up its rating',async()=>{
 for(const bad of [{library:{rgOwnedApps:[]}},{offline:true},{library:{rgOwnedApps:['11']}},{library:{}}]){
  const f=fixture({steamDlc:true,steamMinimum:70});f.games=[item(11)];Object.assign(f,bad);
  let ratings=0;f.ctx.steamScore=async()=>{ratings++;return 90};
  await f.scan();assert.equal(ratings,0);assert(f.rows().every(g=>g.libraryUnknown&&!g.owned));
  assert.match(f.db.Steam.text,/Connexion requise|impossible/);
  assert(!f.requests.includes('/api/appdetails'));assert.deepEqual(f.posts(),[]);assert.deepEqual(f.tabs,[]);
 }
});
test('missing or mismatched metadata, invalid prices, trials and a mid-scan opt-out never submit DLC',async()=>{
 for(const change of [null,{fullgame:null},{fullgame:{appid:'22'}},{type:'game'},{name:'Trial'},{steam_appid:44},
  {is_free:false},{price_overview:null},{price_overview:{initial:99,discount_percent:100,final:99}},
  {price_overview:{initial:99,discount_percent:90,final:0}},{package_groups:[]},
  ...[{price_in_cents_with_discount:1},{option_text:'Free weekend'},{packageid:'301'}].map(x=>({package_groups:[{subs:[{...free,...x}]}]}))]){
  const f=fixture({steamDlc:true});f.details[22]=change&&{...addon(),...change};
  await f.scan();assert.deepEqual(f.posts(),[]);assert.deepEqual(f.tabs,[]);assert(!f.rows()[0].owned);
 }
 const f=fixture({steamDlc:true});f.disableAtPage=true;await f.scan();
 assert.deepEqual(f.posts(),[]);assert.deepEqual(f.tabs,[]);
});
test('a response without a verified license does not count as a claim or trigger a tab retry',async()=>{
 const f=fixture({steamDlc:true});f.grant=false;await f.scan();
 assert.equal(f.posts().length,1);assert.deepEqual(f.tabs,[]);
 assert(!f.db['jeu:Steam:22']);assert(!f.rows()[0].owned);assert.match(f.db.Steam.text,/vérifier/);
 assert.equal(f.db.Steam.issues[0].code,'steamConfirmation');
});
test('free search includes a paid base next to a real free DLC: skip the base before ratings, tabs and claims',async()=>{
 const f=fixture({steamMinimum:80});
 f.games=[item(24010,'Train Simulator Classic')];
 f.details[24010]={steam_appid:24010,type:'game',name:'Train Simulator Classic',is_free:false,
  price_overview:{initial:1499,final:299,discount_percent:80},package_groups:[{subs:[{packageid:1300437,price_in_cents_with_discount:299}]}]};
 let ratings=0;f.ctx.steamScore=async()=>{ratings++;return 100};
 for(const [manual,list] of [[true,true],[true,false],[false,false]]){
  await f.scan(manual,list);
  assert.equal(f.rows().length,0);assert.equal(ratings,0);assert.equal(f.db.steamSession.connected,true);
  if(!list)assert.equal(f.db.Steam.text,'Aucune offre détectée');
 }
 assert.equal(f.db.Steam.issues,undefined);assert.equal(await f.ctx.updateBadge(),false);
 assert.deepEqual(f.tabs,[]);assert.deepEqual(f.posts(),[]);
 f.db.steamDlc=true;f.requests.length=0;
 await f.scan();
 assert.equal(f.rows().length,1);assert.equal(f.rows()[0].key,'22');
 assert.equal(f.requests.filter(p=>p==='details:22').length,1);
 assert.equal(f.posts().length,1);assert.equal(f.db.Steam.text,'DLC ajoutés · 1');
 assert(!JSON.stringify(f.db).includes('package_groups'));
});
test('an empty first read is refreshed before announcing logout or acting on a supposedly missing game',async()=>{
 const f=fixture();f.games=[item(11)];f.responses=[[],[11]];
 await f.scan();
 assert.equal(f.db.steamSession.connected,true);assert(f.rows()[0].owned);
 assert(!f.requests.includes('/api/appdetails'));assert.deepEqual(f.tabs,[]);assert.deepEqual(f.posts(),[]);
 f.responses=[[],[]];await f.scan();
 assert.equal(f.db.steamSession.connected,false);assert.equal(f.db.Steam.text,'Connexion requise');
 f.games=[];await f.scan();
 assert.equal(f.db.steamSession.connected,true);assert.equal(f.db.Steam.text,'Aucune offre détectée');
});
test('the fallback search discards partial discounts and keeps a genuine giveaway despite an old guest header',async()=>{
 const f=fixture();
 const origin='https://store.steampowered.com';
 const card=(key,discount)=>({href:origin+'/app/'+key+'/',querySelector:s=>({textContent:s==='.discount_pct'?discount:'Item '+key})});
 f.ctx.location={origin};
 f.ctx.document={
  querySelector:s=>s==='#search_result_container'?{}:s==='#global_actions'?{querySelector:q=>q.includes('/login')?{}:null}:null,
  querySelectorAll:()=>[card(24010,'-80%'),card(11,'-100%')]
 };
 f.ctx.steamSearch=async()=>{throw Error('use fallback')};
 f.ctx.background=async(url,task)=>task(fn=>fn());
 await f.scan();
 assert.equal(f.rows().length,1);assert.equal(f.rows()[0].key,'11');assert(f.rows()[0].owned);
 assert.equal(f.db.steamSession.connected,true);assert.equal(f.db.Steam.text,'Déjà dans la bibliothèque');
 assert.deepEqual(f.posts(),[]);
});
test('a first guest product page can recover, and a temporary failure polling the license never repeats the POST',async()=>{
 const f=fixture({steamDlc:true});f.guestPages=1;f.responses=[[11],null,[11,22]];
 await f.scan();
 assert.equal(f.requests.filter(p=>p==='/app/22/').length,2);assert.equal(f.posts().length,1);
 assert.equal(f.db.steamSession.connected,true);assert(f.db['jeu:Steam:22']);assert.equal(f.db.Steam.issues,undefined);
});
test('product login errors and license rejections are scoped to one offer when the library is signed in',async()=>{
 for(const [guestPages,reject,code] of [[2,0,'steamSessionMismatch'],[0,401,'steamSessionMismatch'],[0,403,'steamRejected']]){
  const f=fixture({steamDlc:true});Object.assign(f,{guestPages,reject});
  await f.scan();
  assert.equal(f.db.steamSession.connected,true);assert.equal(f.db.Steam.issues[0].code,code);
  assert.equal(f.db.Steam.issues[0].title,'Starter Pack');assert.equal(f.posts().length,guestPages?0:1);
  assert(!f.db['jeu:Steam:22']);assert.deepEqual(f.tabs,[]);
 }
 const f=fixture({steamDlc:true});f.reject=401;f.responses=[[11],[],[]];await f.scan();
 assert.equal(f.db.steamSession.connected,false);assert.equal(f.db.Steam.text,'Connexion requise');
 assert.equal(f.posts().length,1);
});
test('a stale guest tab or a late observation never overwrites a more recent login',async()=>{
 const f=fixture(),tab={id:1,url:'https://store.steampowered.com/'};
 f.ctx.chrome.tabs.get=async()=>tab;
 let probes=0;
 f.ctx.probeTab=async()=>{probes++;return false};
 await f.ctx.observeStore(tab);
 assert.equal(probes,2);assert.equal(f.db.steamSession.connected,true);
 f.owned.clear();await f.ctx.observeStore(tab);
 assert.equal(f.db.steamSession.connected,false);
 f.ctx.probeTab=async()=>{await f.ctx.recordSession('Steam',true,Date.now()+100);return false};
 await f.ctx.observeStore(tab);
 assert.equal(f.db.steamSession.connected,true);
});
test('Epic and IndieGala skip matching profile confirmations until sign-out, including manual scans',async()=>{
 for(const shop of ['Epic Games','IndieGala']){
  const f=fixture({enabled:[shop]});const {ctx,db}=f;
  const id='jeu:'+shop+':old';
  db[id]={shop,title:'Old title',claimed:Date.now()-1000};
  ctx.discover=async()=>[{key:'old',title:'New title'},{key:'different',title:'Old title'}];
  const seen=[];ctx.claim=async(_,game)=>{seen.push(game.key);return 'owned'};
  await ctx.scan(shop,[],true);await ctx.scan(shop,[],true);
  assert.deepEqual(seen,['different']);
  ctx.chrome.storage.local.onChanged.fire({['session:'+shop]:{newValue:{connected:false}}});
  await ctx.scan(shop,[],true);
  assert.deepEqual(seen,['different','old','different']);
 }
});
