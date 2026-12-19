const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path');
const source=require('./source.cjs');
const shop='itch.io',root='https://itch.io/games/on-sale',fresh='https://itch.io/games/newest/on-sale';
const library='https://itch.io/my-purchases',project=id=>'https://studio.itch.io/title-'+id;
const head='<html><head><script>I.current_user = {};</script>';
const priceEnd=new Date(Date.now()+86400000).toISOString();
function card(id,free=true){
 return '<div class="game_cell" data-game_id="'+id+'"><a class="game_link" href="'+project(id)+'"></a>'+
 '<a class="sale price_tag" href="/s/5/sale"><div class="sale_tag">-'+(free?100:80)+'%</div><div class="price_value">'+(free?'$0':'$5')+'</div></a></div>';
}
function page(n,cards,next=true,total=null,modes=''){
 const forward=next?'<link href="?page='+(n+1)+'" rel="next">':'';
 return head+forward+'</head><script>init_BrowseGames("#id", {"current_page":'+n+'});</script>'+
 (total===null?'':'<span class="game_count"> ('+total+' results)</span>')+modes+
 '<div class="browse_game_grid">'+cards+'</div>';
}
function product(id,owned=false,price=0){
 const url=project(id);
 const schema={'@type':'Product',name:'Title '+id,offers:{'@type':'Offer',seller:{url:new URL(url).origin},price,priceValidUntil:priceEnd}};
 return head+'<meta name="itch:path" content="games/'+id+'"><script type="application/ld+json">'+JSON.stringify(schema)+'</script></head>'+
 (owned?'<div class="purchase_banner">You own this game</div>':'')+
 '<div class="formatted_description user_formatted"><div>About this game</div></div>'+
 '<div class="buy_row"><a class="button buy_btn" href="'+url+'/purchase">Download or claim</a><a href="/s/5/sale" class="sale_link"><span class="sale_rate">100%</span></a></div>';
}
function purchases(ids,next=false){
 return head+(next?'<link rel="next" href="?page=2">':'')+'</head><div class="my_purchases_page">'+ids.map(id=>'<a href="'+project(id)+'/download/PRIVATE">Owned</a>').join('')+'</div>';
}
function setup(initial={}){
 const db={enabled:[shop],autoClaim:true,extraFeeds:false,...initial},clock=new Map();
 const event=()=>({addListener(fn){this.fire=fn}});
 function storage(data){
  return {onChanged:event(),get:async keys=>{
   if(!keys)return structuredClone(data);
   const defaults=typeof keys==='string'?{[keys]:undefined}:Array.isArray(keys)?Object.fromEntries(keys.map(k=>[k,undefined])):keys;
   return structuredClone(Object.fromEntries(Object.entries(defaults).map(([k,v])=>[k,k in data?data[k]:v])));
  },set:async changes=>Object.assign(data,structuredClone(changes)),remove:async keys=>{for(const k of [keys].flat())delete data[k]}};
 }
 const chrome={runtime:{onMessage:event(),onStartup:event(),onInstalled:event(),getURL:p=>'chrome-extension://test/'+p},
  storage:{local:storage(db),session:storage({})},action:{setBadgeText:async()=>{}},tabs:{},permissions:{contains:async()=>true,onAdded:event(),onRemoved:event()},
  alarms:{onAlarm:event(),get:async name=>clock.get(name),create:async(name,options)=>clock.set(name,options),clear:async name=>clock.delete(name)}};
 const c=vm.createContext({URL,TextDecoder,AbortSignal,AbortController,Response,chrome,setTimeout,clearTimeout,console,
  importScripts(...files){for(const file of files)vm.runInContext(source(path.basename(file,'.js')),c)}});
 vm.runInContext(source('worker'),c);
 const pages=new Map(),requests=[],tabs=[],sent=[],owned=new Set(),delays=[];
 c.sleep=async ms=>{delays.push(ms)};
 c.recordVerification=async()=>{};
 c.fetch=async (url,opts)=>{
  assert.equal(opts.credentials,'include');assert.equal(opts.redirect,'error');
  requests.push(url);
  const res=pages.get(url);
  if(typeof res==='function')return res();
  if(typeof res==='string')return new Response(res);
  if(url===library)return new Response(purchases([...owned]));
  const id=url.match(/^https:\/\/studio\.itch\.io\/title-(\d+)$/)?.[1];
  if(id)return new Response(product(id,owned.has(id)));
  return new Response('',{status:404});
 };
 c.background=async (url,job)=>{
  const id=url.match(/^https:\/\/studio\.itch\.io\/title-(\d+)\/purchase$/)?.[1];assert(id);
  tabs.push(id);
  return job(async(fn,args)=>{
   if(fn===c.itchSkipDonation)return 'skipped';
   assert.equal(fn,c.itchClaimButton);if(!args[2])return 'ready';
   sent.push(id);owned.add(id);return 'sent';
  });
 };
 return {db,c,chrome,pages,requests,tabs,sent,owned,clock,delays,
  scan:(manual=false,read=false,id=null)=>c.check(manual,read,shop,false,id?c.claimKey({key:id}):null)};
}
test('follow real Next markers only on the same catalogue, including a pager without a head link',()=>{
 const {c}=setup();
 assert(c.itchNext('<div class="next_page forward_link"><a href="?page=2">Next page</a></div>',root,1));
 assert(c.itchNext('<link rel="next" href="/games/on-sale?page=3">',root,2));
 for(const href of ['https://invalid.example/?page=2','?page=1','?page=77','?page=2&other=1','//itch.io/games/on-sale?page=2','#'])
  assert.throws(()=>c.itchNext('<link rel="next" href="'+href+'">',root,1),/next page/);
 assert.throws(()=>c.itchListing(page(1,card(8)),root,3),/page number/);
});
test('accept the store row below the description, ignore fake buttons inside creator content',()=>{
 const {c}=setup(),g=c.itchCards(page(1,card(1)))[0];
 assert.equal(c.itchProduct(product(1),g).title,'Title 1');
 assert.equal(c.itchProduct(product(1).replace('<div class="buy_row">','<div class="user_formatted"><div class="buy_row">')+'</div>',g),null);
 assert.equal(c.itchProduct(product(1,false,1),g),null);
});
test('automatic collections cross a paid-only page and deduplicate games across pages, including a pre-owned game',async()=>{
 const f=setup();
 f.pages.set(root,page(1,card(1)+card(2)));
 f.pages.set(root+'?page=2',page(2,card(3,false)));
 f.pages.set(root+'?page=3',page(3,card(2)+card(4),false));
 f.owned.add('1');
 await f.scan();
 assert.deepEqual(f.sent,['2','4']);assert.deepEqual(f.tabs,f.sent);
 assert.equal(f.db[shop].health.pages,3);assert.equal(f.db[shop].health.added,2);
 assert.equal(f.db['catalog:'+shop].rows.length,3);assert(!f.requests.includes(project(3)));
 assert.equal(f.db['h:7'].length,2);assert(!JSON.stringify(f.db).includes('PRIVATE'));
 assert(!f.db.itchWalk);assert(!f.clock.has('itch-resume'));
 await f.scan();assert.equal(f.tabs.length,2);assert.equal(f.db[shop].health.reason,'owned');
});
test('a 404 after the last accessible Next link continues through the official alternate sort and only missing IDs',async()=>{
 const f=setup();
 f.pages.set(root,page(1,card(2),true,3,'<a href="/games/newest/on-sale">Newest</a>'));
 f.pages.set(fresh,page(1,card(2)+card(3),true,3));
 f.pages.set(fresh+'?page=2',page(2,card(4),false,3));
 await f.scan();
 assert.deepEqual(f.sent,['2','3','4']);assert.equal(f.db[shop].health.reason,'claimed');
 assert.equal(f.db[shop].health.pages,3);
});
test('a server cap or repeated grid cannot turn an incomplete collection into a successful one',async()=>{
 for(const repeat of [false,true]){
  const f=setup();f.pages.set(root,page(1,card(2),true,5));
  if(repeat)f.pages.set(root+'?page=2',page(2,card(2),true,5));
  await f.scan();
  assert.deepEqual(f.sent,['2']);assert.equal(f.db['h:7'].length,1);
  assert.deepEqual(f.db['catalog:'+shop].failures,[shop]);
  assert.equal(f.db[shop].health.reason,repeat?'format':'incomplete');
  assert(!f.requests.includes(root+'?page=3'));
 }
});
test('Radar scans every page without claiming and a selected title rechecks its own page only',async()=>{
 const f=setup({autoClaim:false});
 f.pages.set(root,page(1,card(1)));f.pages.set(root+'?page=2',page(2,card(2)+card(3),false));
 await f.scan(true,true);
 assert.deepEqual(f.tabs,[]);assert.equal(f.db['catalog:'+shop].rows.length,3);
 f.requests.length=0;await f.scan(true,false,'3');
 assert.deepEqual(f.tabs,['3']);assert.deepEqual(f.sent,['3']);assert.equal(f.db['catalog:'+shop].rows.length,3);
 assert.equal(f.requests[0],root+'?page=2');assert(!f.requests.includes(root));
 assert(!f.requests.includes(project(2)));assert(!f.clock.has('itch-resume'));
});
test('a moved Radar selection is rediscovered by ID without claiming the replacement game',async()=>{
 const f=setup();
 f.pages.set(root,page(1,card(1)));f.pages.set(root+'?page=2',page(2,card(2),false));
 await f.scan(true,true);
 f.pages.set(root,page(1,card(2)));f.pages.set(root+'?page=2',page(2,card(1),false));
 await f.scan(true,false,'2');assert.deepEqual(f.sent,['2']);
});
test('the signed-in library is paginated and previously purchased titles do not open tabs',async()=>{
 const f=setup();
 f.pages.set(root,page(1,card(2),false));f.pages.set(library,purchases([1],true));
 f.pages.set(library+'?page=2',purchases([2]));await f.scan();
 assert.equal(f.db[shop].health.reason,'owned');assert.deepEqual(f.tabs,[]);
});
test('honour Retry-After, resume the interrupted page and do not re-add the earlier claim',async()=>{
 const f=setup();
 f.pages.set(root,page(1,card(1)));
 f.pages.set(root+'?page=2',()=>new Response('',{status:429,headers:{'Retry-After':'300'}}));
 const start=Date.now();await f.scan();
 assert.equal(f.db.itchWalk.page,2);assert.equal(f.db.itchWalk.added,1);
 assert(f.clock.get('itch-resume').when>=start+300000);assert.deepEqual(f.sent,['1']);
 const count=f.requests.length;
 await f.scan(true);assert.equal(f.requests.length,count);
 f.db.itchRetry=Date.now()-1;f.pages.set(root+'?page=2',page(2,card(2),false));
 await f.chrome.alarms.onAlarm.fire({name:'itch-resume'});
 assert.deepEqual(f.sent,['1','2']);assert.equal(f.requests.filter(url=>url===root).length,1);
 assert.equal(f.db[shop].health.added,2);assert(!f.clock.has('itch-resume'));assert(!f.db.itchWalk);
});
test('a rate-limited Radar never starts a claim job, paused and disabled stores ignore a delayed alarm',async()=>{
 const f=setup();
 f.pages.set(root,page(1,card(1)));f.pages.set(root+'?page=2',()=>new Response('',{status:429}));
 await f.scan(true,true);
 assert(!f.clock.has('itch-resume'));assert(!f.db.itchWalk);assert(f.db.itchRadar);assert.deepEqual(f.sent,[]);
 f.db.itchWalk=f.db.itchRadar;f.db.autoClaim=false;f.db.itchRetry=0;f.requests.length=0;
 await f.chrome.alarms.onAlarm.fire({name:'itch-resume'});
 f.db.autoClaim=true;f.db.enabled=[];await f.chrome.alarms.onAlarm.fire({name:'itch-resume'});
 assert.deepEqual(f.requests,[]);assert.deepEqual(f.sent,[]);
});
test('cancelling between pages halts the scan and removes its resume alarm',async()=>{
 const f=setup();f.pages.set(root,page(1,card(1,false)));f.pages.set(root+'?page=2',page(2,card(2),false));
 f.c.sleep=async ms=>{if(ms===1400)f.chrome.runtime.onMessage.fire({cancel:f.db.running},{},r=>assert.equal(r,true))};
 await f.scan();
 assert.deepEqual(f.requests,[root]);assert.deepEqual(f.sent,[]);assert(!f.clock.has('itch-resume'));
 assert.equal(f.db.scanResult.result,'cancelled');assert(!f.db.itchWalk);
});
test('a network outage between pages preserves progress and recovers on the next alarm',async()=>{
 const f=setup();
 f.pages.set(root,page(1,card(1,false)));
 f.pages.set(root+'?page=2',()=>{throw TypeError('offline')});
 await f.scan();
 assert.equal(f.db.itchWalk.page,2);
 assert.equal(f.db[shop].health.http,undefined);
 assert(f.clock.has('itch-resume'));
 f.db.itchRetry=0;
 f.pages.set(root+'?page=2',page(2,card(2),false));
 await f.chrome.alarms.onAlarm.fire({name:'itch-resume'});
 assert.deepEqual(f.sent,['2']);assert.equal(f.requests.filter(u=>u===root).length,1);
});
test('a throttled preflight can resume without losing the game to the daily cooldown',async()=>{
 const f=setup();let read=0;
 f.pages.set(root,page(1,card(1),false));
 f.pages.set(project(1),()=>++read===2?new Response('',{status:429}):new Response(product(1)));
 await f.scan();assert.deepEqual(f.sent,[]);assert.equal(f.db[shop].health.http,429);
 assert.equal(f.db.itchWalk.page,1);assert.equal(Object.keys(f.db['attempts:'+shop]).length,0);
 f.db.itchRetry=0;await f.chrome.alarms.onAlarm.fire({name:'itch-resume'});
 assert.deepEqual(f.sent,['1']);assert.equal(f.db[shop].health.reason,'claimed');
});
test('a throttled confirmation never repeats an uncertain submission or manufactures a receipt',async()=>{
 const f=setup();let read=0;
 f.pages.set(root,page(1,card(1),false));
 f.pages.set(library,()=>++read===2?new Response('',{status:429}):new Response(purchases([])));
 await f.scan();assert.deepEqual(f.sent,['1']);
 assert.equal(f.db[shop].health.http,429);assert(!f.db['h:7']);
 f.owned.clear();f.db.itchRetry=0;
 await f.chrome.alarms.onAlarm.fire({name:'itch-resume'});
 assert.deepEqual(f.sent,['1']);assert(!f.db['h:7']);
 assert.equal(f.db[shop].health.reason,'deferred');
});
test('reject a lost login or permission in the middle of a scan',async()=>{
 const f=setup();
 f.pages.set(root,page(1,card(1,false)));f.pages.set(root+'?page=2',page(2,card(2),false).replace('= {};','= null;'));
 await f.scan();assert.equal(f.db[shop].health.reason,'signedOut');
 assert.deepEqual(f.sent,[]);assert(!f.db.itchWalk);
 f.chrome.permissions.contains=async()=>false;f.requests.length=0;
 await f.scan(true);assert.equal(f.db[shop].health.reason,'permission');assert.deepEqual(f.requests,[]);
});
test('an ambiguous purchase page stops the scan before any claim',async()=>{
 const f=setup();
 f.pages.set(root,page(1,card(1),false));f.pages.set(library,'<html>Waiting for verification</html>');
 await f.scan();assert.equal(f.db[shop].health.reason,'invalidLibrary');assert.deepEqual(f.tabs,[]);
});
test('a large catalogue has no 200-page or 250-offer client cutoff',async()=>{
 const f=setup();
 for(let n=1;n<=253;n++)f.pages.set(root+(n===1?'':'?page='+n),page(n,card(n),n!==253,253));
 await f.scan(true,true);
 assert.equal(f.db['catalog:'+shop].rows.length,253);assert.deepEqual(f.tabs,[]);
 assert.equal(f.db['catalog:'+shop].rows.at(-1).sourcePage,253);
 assert.equal(f.delays.filter(v=>v===1400).length,252);
});
