const {test}=require('node:test'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=require('./source.cjs');
const event=()=>({addListener(listener){this.fire=listener}});
function fixture(){
 const db={enabled:['Steam','IndieGala'],wheel:true,lastCheck:1000};
 const local={async get(keys){return typeof keys==='string'?{[keys]:db[keys]}:{...keys,...db}},
  async set(values){Object.assign(db,values)},async remove(key){delete db[key]},onChanged:event()};
 const runtime={onMessage:event(),onInstalled:event(),onStartup:event(),getURL:path=>'chrome-extension://local/'+path};
 const chrome={runtime,storage:{local},permissions:{contains:async()=>true},action:{setBadgeText(){}},alarms:{onAlarm:event()},tabs:{}};
 const ctx=vm.createContext({chrome,importScripts(){},AbortController,AbortSignal,URL,console});
 for(const name of ['config','engine','wheel','worker','wheels'])vm.runInContext(source(name),ctx);
 const store={ready:'ready',verify:'cooldown',prize:{label:'Gala credits'},clicks:0,scans:0,sources:0};
 ctx.background=async(url,task)=>task(async(fn,args)=>{
  if(fn.name==='giftList')return [];
  if(fn.name==='wheelReady')return args?.[0]?store.verify:store.ready;
  if(fn.name==='spin'){store.clicks++;return store.prize}
  throw Error(fn.name);
 });
 ctx.scan=async()=>{store.scans++};ctx.sources=async()=>{store.sources++;return []};
 const send=(path='src/popup/panel.html')=>new Promise(resolve=>runtime.onMessage.fire('indie-wheel',{url:runtime.getURL(path)},resolve));
 const flush=async()=>Promise.all(vm.runInContext('[...jobs]',ctx));
 return {db,store,ctx,send,flush};
}

test('an unavailable wheel or missing selector does not consume the day',async()=>{
 const {db,store,ctx}=fixture();
 for(const status of ['cooldown','login','unknown']){
  store.ready=status;
  await ctx.checkWheel();assert.equal(db.wheelCheck.status,status);
  assert(!db.wheelDay&&!db.wheelPrize&&!db.wheelAttempt);assert.equal(store.clicks,0);
 }
 store.ready='ready';store.prize={skipped:true};await ctx.checkWheel();
 assert(!db.wheelDay&&!db.wheelAttempt);
});
test('a lost result does not count as a win or allow a second click',async()=>{
 const {db,store,ctx}=fixture();
 store.prize=null;
 await ctx.checkWheel();await ctx.checkWheel();
 assert.equal(store.clicks,1);assert(!db.wheelDay&&!db.wheelPrize);
 assert.equal(ctx.wheelView(db,false).status,'unconfirmed');
});
test('post-spin verification can finish later without clicking again',async()=>{
 const {db,store,ctx}=fixture();
 store.verify='ready';
 await ctx.checkWheel();assert.equal(db.wheelCheck.status,'unconfirmed');
 assert(!db.wheelDay&&!db.wheelPrize);
 assert.equal(ctx.wheelView(db,false).action,'verify');
 store.verify='cooldown';await ctx.checkWheel();await ctx.checkWheel();
 assert.equal(store.clicks,1);assert(db.wheelPrize.confirmed);
 assert.equal(db.wheelHistory.length,1);assert(!db.wheelAttempt);
 assert.equal(ctx.wheelView(db,false).status,'won');
});
test('the wheel-only action checks the panel sender, skips other stores and never changes last collection',async()=>{
 const {db,store,send,flush}=fixture();
 assert.equal(await send('src/background/quiet.html'),false);
 assert.equal(await send(),true);assert.equal(await send(),false);await flush();
 assert.equal(store.clicks,1);assert.equal(store.scans,0);assert.equal(store.sources,0);
 assert.equal(db.lastCheck,1000);assert(!db.activity);assert.equal(db.running,0);
});
test('switching off the wheel and store prevents a spin, manual ticks expire at local midnight',async()=>{
 const {db,store,ctx}=fixture();
 db.wheel=false;await ctx.checkWheel();db.wheel=true;db.enabled=['Steam'];await ctx.checkWheel();
 assert.equal(store.clicks,0);assert.equal(ctx.wheelView(db,false).action,'home');
 const end=new Date(2026,5,4,23,59,59,990);
 assert(ctx.sameWheelDay(end.getTime(),end));
 assert(!ctx.sameWheelDay(end.getTime(),new Date(end.getTime()+20)));
 assert(!ctx.sameWheelDay(null,end));
});
test('only the scoped wheel button is clicked and a hidden or stale result is rejected',async()=>{
 const {ctx}=fixture();
 ctx.location=new URL('https://www.indiegala.com/');
 let clicks=0,stale=false,visible=false;
 const results={isConnected:true,classList:{contains:()=>!visible},getClientRects:()=>[1],
  querySelector:()=>({textContent:clicks||stale?'Prize':''})};
 const button={innerText:'Spin',classList:{contains:()=>false},getClientRects:()=>[1]};
 const container={querySelector:key=>key==='.fortune-wheel-results'?results:key==='.fortune-wheel-outer > button'?button:null};
 ctx.document={querySelector:key=>key==='.fortune-wheel-cont'?container:null};
 ctx.realClick=element=>{assert.equal(element,button);clicks++};ctx.wait=async()=>{};
 stale=true;assert((await ctx.spin()).skipped);assert.equal(clicks,0);
 stale=false;assert.equal(await ctx.spin(),null);assert.equal(clicks,1);
 clicks=0;visible=true;assert.equal((await ctx.spin()).label,'Prize');
});
