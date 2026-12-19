// All store requests and browser APIs in this suite are local fixtures.
const {test}=require('node:test');
const assert=require('node:assert/strict'),vm=require('node:vm');
const {fixture,item,free,promotionForm}=require('./steam-fixture.cjs');
const script=require('./source.cjs');

function game(){
 const f=fixture();
 f.games=[item(22,'Free game')];
 f.details[22]={steam_appid:22,name:'Free game',type:'game',
  price_overview:{initial:900,final:0,discount_percent:100},package_groups:[{subs:[free]}]};
 return f;
}

test('the scheduler adds a Steam game in the worker, checks ownership and never opens a page',async()=>{
 const f=game();
 await f.ctx.automaticCheck();
 assert.equal(f.posts().length,1);
 assert.equal((await f.ctx.readHistory(f.db)).find(g=>g.key==='22').title,'Free game');
 assert.equal(f.db.activity[0].manual,false);
 assert.equal(f.db.activity[0].states[0].stage,'confirmation');
 assert.equal(f.db.activity[0].states[0].reason,'claimed');
 assert.equal(f.db.Steam.health.result,'ok');
 f.requests.length=0;
 await f.ctx.check();
 assert.equal(f.db.Steam.health.reason,'owned');
 assert(!f.requests.includes('/api/appdetails'));
 assert.deepEqual(f.posts(),[]);assert.deepEqual(f.tabs,[]);
 assert.doesNotMatch(JSON.stringify(f.db),/sessionid|rgOwnedApps|sample|package_groups/);
});

test('a free-to-keep license alongside a paid edition uses the exact store action and hidden subid',async()=>{
 for(const dlc of [false,true]){
  const f=dlc?fixture({steamDlc:true}):game();
  const app=f.details[22];
  app.is_free=true;
  app.price_overview={initial:99,final:99,discount_percent:100,final_formatted:'Free'};
  app.package_groups=[{subs:[{...free,option_text:dlc?'Pack Free For Limited Time - Free':'Game Limited Free Promotional Package - Dec 2026'},
   {packageid:999,price_in_cents_with_discount:99,option_text:'Regular edition'}]}];
  const action='https://store.steampowered.com/freelicense/addfreelicense/';
  f.page=promotionForm(301,action);
  const read=f.ctx.fetch;
  let post;
  f.ctx.fetch=async(url,init)=>{
   if(init.method==='POST')post={url,sub:init.body.get('subid'),action:init.body.get('action'),redirect:init.redirect};
   return read(url,init);
  };
  await f.ctx.check();
  assert.deepEqual(post,{url:action,sub:'301',action:'add_to_cart',redirect:'manual'});
  assert.equal(f.posts().length,1);assert.equal(f.db.Steam.health.reason,'claimed');
  assert.deepEqual(f.tabs,[]);
 }
});

test('static Steam forms require the correct package, offer and same-origin free-license destination',()=>{
 const {ctx:c}=game();
 const form=promotionForm(301,'/freelicense/addfreelicense/');
 for(const bad of [form.replace('Free to keep','Free weekend'),form.replace('-100%','-99%'),form.replace('$0.00 USD','$1.00 USD'),
    form.replace('value="301"','value="999"'),form.replace('name="subid"','name="other"'),
    form.replace('action="/','action="https://example.org/'),form.replace('/freelicense/addfreelicense/','/cart/'),
    form.replace('</form>','<input name="subid" value="301"></form>'),
    '<script>'+form+'</script>',form.replace('Free to keep','Trial')+promotionForm(666)]){
  assert.equal(c.steamLicenseFromText(bad,301),null);
 }
 assert.equal(c.steamLicenseFromText(form,666),null);
});

test('transient library errors use 2, 5, 10 second delays, no repeat submission',async()=>{
 const f=game(),read=f.ctx.fetch,waits=[];
 f.ctx.sleep=async n=>waits.push(n);
 let count=0;
 f.ctx.fetch=async(url,init)=>{
  if(url.endsWith('/userdata/')&&count++<3)return new Response('',{status:503});
  if(url.includes('/api/appdetails'))assert(new URL(url).searchParams.get('filters').includes('package_groups'));
  return read(url,init);
 };
 await f.ctx.check();
 assert.deepEqual(waits.slice(0,3),[2000,5000,10000]);
 assert.equal(f.posts().length,1);assert(f.rows()[0].owned);
 assert.deepEqual(f.tabs,[]);
});

test('an uncertain post is confirmed by a later library read, with one write even on a thrown response',async()=>{
 for(const lost of ['throw','server']){
  const f=game(),read=f.ctx.fetch;
  f.ctx.fetch=async(url,init)=>{
   const res=await read(url,init);
   if(init.method!=='POST')return res;
   if(lost==='throw')throw Error('connection dropped');
   return new Response('',{status:503});
  };
  await f.ctx.check();
  assert.equal(f.posts().length,1);assert(f.rows()[0].owned);
  assert((await f.ctx.readHistory(f.db)).find(g=>g.key==='22'));assert.deepEqual(f.tabs,[]);
 }
});

test('an unconfirmed submission persists across worker restarts, manual retry bypasses only the cooldown',async()=>{
 const f=game();f.grant=false;
 await f.ctx.check();
 assert.equal(f.posts().length,1);assert(!(await f.ctx.readHistory(f.db)).find(g=>g.key==='22'));
 assert.equal(f.db.Steam.health.reason,'steamConfirmation');
 const next=game();
 Object.assign(next.db,JSON.parse(JSON.stringify(f.db)));
 await next.ctx.check();
 assert.equal(next.db.Steam.health.stage,'cooldown');
 assert(next.db.Steam.health.retryAt>Date.now()+23*3600000);
 assert.equal(next.db.Steam.issues[0].code,'steamConfirmation');
 assert(!next.requests.includes('/api/appdetails'));assert.deepEqual(next.posts(),[]);
 await next.ctx.check(true,false,'Steam');
 assert((await next.ctx.readHistory(next.db)).find(g=>g.key==='22'));assert.equal(next.posts().length,1);
 await next.ctx.check(true,false,'Steam');
 assert.equal(next.posts().length,1);
 assert.deepEqual(Object.keys(next.db['attempts:Steam']),[]);
});

test('a cooldown still checks ownership and expires without another manual request',async()=>{
 const f=game();f.grant=false;
 await f.scan(false);
 f.owned.add(22);
 await f.scan(false);
 assert.equal(f.db.Steam.health.reason,'owned');
 assert.deepEqual(Object.keys(f.db['attempts:Steam']),[]);
 f.owned.delete(22);
 await f.scan(false);
 Object.values(f.db['attempts:Steam'])[0].until=Date.now()-1;
 f.grant=true;
 await f.scan(false);
 assert.equal(f.posts().length,3);assert(f.rows()[0].owned);
});

test('per-offer cooldowns leave other titles, shops, variants and explicit selections available',async()=>{
 const f=fixture({enabled:['Epic Games','IndieGala','GOG','Prime Gaming'],android:true});
 const seen=[];
 f.ctx.discover=async shop=>[{key:'one',title:'One',kind:shop==='Prime Gaming'?'internal':null},
  ...(shop==='Epic Games'?[{key:'one',title:'Mobile',mobile:'android'}]:[])];
 f.ctx.claim=async(shop,g)=>{seen.push(shop+' '+g.title);return 'blocked'};
 for(const shop of f.db.enabled){
  await f.ctx.scan(shop);
  await f.ctx.scan(shop);
  assert.equal(f.db[shop].health.stage,'cooldown');
 }
 assert.equal(seen.length,5);
 await f.ctx.scan('Epic Games',[],true,false,{shop:'Epic Games',offer:f.ctx.claimKey({key:'one'})});
 assert.equal(seen.length,6);assert.equal(seen.at(-1),'Epic Games One');
 f.ctx.chrome.storage.local.onChanged.fire({'session:IndieGala':{newValue:{connected:false}}});
 await f.ctx.scan('IndieGala');assert.equal(seen.length,7);
});

test('report retains historical stages and HTTP status, excludes arbitrary text and tolerates 1.2.4 entries',async()=>{
 const f=game(),read=f.ctx.fetch,ctx=f.ctx;
 f.reject=403;
 await ctx.check();
 assert.equal(f.db.Steam.health.stage,'submission');
 assert.equal(f.db.Steam.health.http,403);
 assert.equal(f.db.steamSession.connected,true);
 ctx.fetch=async(url,init)=>url.endsWith('/userdata/')?new Response('private',{status:503}):read(url,init);
 await ctx.check(true);
 assert.equal(f.db.steamSession.connected,true);
 assert.equal(f.db.Steam.health.stage,'library');
 assert.equal(f.db.Steam.health.result,'network');
 ctx.fetch=read;f.reject=0;
 await ctx.check(true);
 const js=script('options');
 vm.runInContext(js.slice(js.indexOf('function diagnosticText'),js.indexOf('async function openReport')),ctx);
 ctx.t=key=>key;
 f.db.activity.push({started:1,states:[{shop:'Steam',result:'action'},{shop:'Steam',result:'ok',stage:'private',reason:'private',http:'private'}]});
 const report=ctx.diagnosticText(f.db,'Steam','1.2.5');
 assert.match(report,/Steam action \[submission\/steamRejected HTTP 403\]/);
 assert.match(report,/Steam network \[library\/unreachable HTTP 503\]/);
 assert.match(report,/Steam ok \[confirmation\/claimed\]/);
 assert.match(report,/Steam action, Steam ok/);
 assert.doesNotMatch(report,/private|Free game|store\.steampowered|sessionid|sample/);
});

test('failed library lookup expires a stale signed-out badge but cannot declare a valid session lost',async()=>{
 const f=game();
 f.db.steamSession={time:Date.now()-1000,connected:false};
 f.library={rgOwnedApps:['private']};
 await f.ctx.check();
 assert.equal(f.ctx.currentSession(f.db,'Steam'),null);
 assert.equal(f.db.Steam.health.reason,'invalidLibrary');
 assert.equal(f.db.Steam.health.result,'action');
 assert.deepEqual(f.posts(),[]);assert.deepEqual(f.tabs,[]);
 f.library={rgOwnedApps:[]};f.header='<div>Unknown</div>';
 await f.ctx.check();
 assert.equal(f.db.Steam.health.reason,'sessionUnknown');
 assert.equal(f.ctx.currentSession(f.db,'Steam'),null);
});

test('respect rate limits, avoid new tabs, and cancel in the middle of retry backoff',async()=>{
 const f=game(),delays=[];
 let reads=0;
 f.ctx.fetch=async()=>{reads++;return new Response('',{status:429,headers:{'Retry-After':'600'}})};
 f.ctx.sleep=async n=>delays.push(n);
 await f.ctx.check();
 assert.equal(reads,1);assert.equal(f.db.Steam.health.http,429);
 assert.equal(f.db.Steam.health.stage,'discovery');
 assert.deepEqual(delays,[]);assert.deepEqual(f.tabs,[]);
 f.ctx.fetch=async()=>{reads++;throw Error('offline')};
 f.ctx.sleep=async n=>{delays.push(n);vm.runInContext('stepController.abort()',f.ctx)};
 await f.ctx.check();
 assert.deepEqual(delays,[2000]);assert.equal(reads,2);
 assert.deepEqual(f.posts(),[]);assert.deepEqual(f.tabs,[]);
});

test('the fallback accepts only a matching free Steam form, never clicks the cart or resubmits',async()=>{
 const f=game(),ctx=f.ctx,origin='https://store.steampowered.com';
 const path='/freelicense/addfreelicense/301';
 let action=path,sub='301',method='POST',amount='Free',posts=0,owned=false;
 const form={getAttribute:name=>name==='method'?method:action};
 const link={innerText:'Add to Account',getAttribute:()=>'javascript:addToCart(301);',click:()=>assert.fail('cart click')};
 const price={querySelector:s=>s==='.discount_pct'?{textContent:'-100%'}:s==='.discount_final_price'?{textContent:amount}:link};
 ctx.location=new URL(origin+'/app/22/');
 ctx.FormData=class{*[Symbol.iterator](){yield ['sessionid','local'];yield ['subid',sub]}};
 ctx.document={baseURI:ctx.location.href,querySelector:s=>s==='#account_pulldown'?{}:s==='form[name="add_to_cart_301"]'?form:null,
  querySelectorAll:()=>[{querySelector:s=>s==='.game_purchase_discount_quantity'?{textContent:'Free to keep'}:price}]};
 ctx.fetch=async(url,init)=>{
  if(url==='/dynamicstore/userdata/')return new Response(JSON.stringify({rgOwnedApps:owned?[22]:[11]}));
  posts++;assert.equal(url,origin+path);assert.equal(init.credentials,'same-origin');
  assert.equal(init.redirect,'manual');assert.equal(init.method,'POST');assert.equal(init.body.get('subid'),'301');
  return new Response('{}');
 };
 for(const bad of [null,'/cart/add','https://example.org'+path,path+'0',path+'?key=x','javascript:void(0)']){
  action=bad;
  assert.equal(await ctx.steamStep('22',false),'steamForm');
 }
 action=path;method='get';assert.equal(await ctx.steamStep('22',false),'steamForm');
 method='POST';sub='999';assert.equal(await ctx.steamStep('22',false),'steamForm');
 sub='301';amount='USD 4.50';assert.equal(await ctx.steamStep('22',false),'steamOffer');
 amount='Free';assert.equal(posts,0);
 assert.equal(await ctx.steamStep('22',false),'submitted');
 assert.equal(await ctx.steamStep('22',true),'wait');
 owned=true;assert.equal(await ctx.steamStep('22',true),'claimed');
 assert.equal(await ctx.steamStep('22',false),'owned');assert.equal(posts,1);
});
