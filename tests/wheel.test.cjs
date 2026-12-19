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
 for(const name of ['config','claims','engine','wheel','allkeyshop','worker','wheels','messages'])vm.runInContext(source(name),ctx);
 const store={ready:'ready',verify:'cooldown',prize:{label:'Gala credits'},clicks:0,scans:0,sources:0};
 ctx.background=async(url,task)=>task(async(fn,args)=>{
  if(fn.name==='readRewardsPage'){store.aksChecks=(store.aksChecks||0)+1;return 'locked'}
  if(fn.name==='giftList')return [];
  if(fn.name==='wheelReady')return args?.[0]?store.verify:store.ready;
  if(fn.name==='spin'){store.clicks++;return store.prize}
  throw Error(fn.name);
 });
 ctx.scan=async shop=>{store.scans++;return {shop,result:'ok',stage:'discovery',reason:'empty'}};
 ctx.sources=async()=>{store.sources++;return []};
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
 assert.equal(ctx.wheelView(db,false).status,'spent');
 assert.equal(ctx.wheelView(db,false).action,'verify');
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

test('recover a 1.1 attempt after a frozen animation without inventing a prize',async()=>{
 const {db,store,ctx}=fixture();
 db.wheelAttempt={day:new Date().toDateString(),time:Date.now()-240000};
 db.wheelCheck={status:'unconfirmed',time:Date.now()-220000};
 assert.equal(ctx.wheelView(db,false).action,'verify');
 await ctx.checkWheel();
 assert.equal(db.wheelCheck.status,'spent');assert.equal(store.clicks,0);assert(!db.wheelPrize);
 assert.equal(ctx.wheelEntries(db).length,0);
 store.verify='ready';await ctx.checkWheel();assert.equal(store.clicks,0);
});
test('a missing label can retry once only after a delay and two fresh ready states',async()=>{
 const {db,store,ctx}=fixture();
 db.wheelAttempt={day:new Date().toDateString(),time:Date.now()};
 store.verify='ready';store.prize=null;
 await ctx.checkWheel();assert.equal(store.clicks,0);
 db.wheelAttempt.time-=180000;
 store.ready='unknown';await ctx.checkWheel();assert.equal(store.clicks,0);
 store.ready='ready';await ctx.checkWheel();assert.equal(store.clicks,1);
 db.wheelAttempt.time-=180000;
 await ctx.checkWheel();assert.equal(store.clicks,1);assert(!db.wheelPrize);
});
test('a new label in a suspended animation requires a submitted button and a fresh cooldown',async()=>{
 const {ctx,store,db}=fixture();
 ctx.location=new URL('https://www.indiegala.com/');
 const receipt={startTime:10,responseEnd:15,responseStatus:200,name:'https://www.indiegala.com/ajax/fortune-wheel-redeem'};
 ctx.performance={now:()=>9,getEntriesByType:()=>[receipt]};
 let submitted=false;
 const results={isConnected:true,getClientRects:()=>[],querySelector:()=>({textContent:submitted?'25 credits':''})};
 const button={innerText:'Spin',classList:{contains:key=>submitted&&['selected','disabled'].includes(key)},getClientRects:()=>[1]};
 ctx.document={querySelector:()=>({querySelector:key=>key==='.fortune-wheel-results'?results:button})};
 ctx.realClick=()=>{submitted=true};ctx.wait=async()=>{};
 store.prize=await ctx.spin();assert.equal(store.prize.label,'25 credits');
 store.verify='unknown';await ctx.checkWheel();assert(!db.wheelPrize);
 store.verify='cooldown';await ctx.checkWheel();assert.equal(db.wheelPrize.label,'25 credits');
 submitted=false;receipt.responseStatus=403;assert((await ctx.spin()).rejected);
});
test('only collections check both wheels and preserve game status separately',async()=>{
 const {db,store,ctx}=fixture();
 db.aksSpin=true;
 await ctx.check(false,true);assert(!store.aksChecks&&!store.clicks);
 db.IndieGala={text:'Déjà dans votre bibliothèque'};
 await ctx.automaticCheck();
 assert.equal(store.aksChecks,1);assert.equal(store.clicks,1);
 assert.equal(db.aksCheck.status,'locked');assert.equal(db.wheelCheck.status,'won');
 assert.equal(db.activity[0].states.length,2);assert(!db.aksHistory);
 assert.equal(ctx.wheelEntries(db).length,1);
 db.enabled=[];await ctx.check(true);assert.equal(store.aksChecks,2);
 db.aksSpin=false;await ctx.check(true);assert.equal(store.aksChecks,2);
});
test('Allkeyshop requires a login, a matching origin and a grant even when no price appears',async()=>{
 const {ctx,store,db}=fixture();
 const url='https://www.allkeyshop.com/blog/reward-program/';
 ctx.location=new URL(url);ctx.window={isLoggedIn:false};
 let locked=false;
 const canvas={closest:()=>locked,getClientRects:()=>[{}]};
 ctx.getComputedStyle=()=>({visibility:'visible'});
 ctx.document={querySelector:s=>s==='.rp-wheel'?{classList:{contains:()=>false},querySelector:()=>canvas,querySelectorAll:()=>[]}:null,querySelectorAll:()=>[]};
 assert.equal(ctx.readRewardsPage(url),'login');
 ctx.window.isLoggedIn=true;ctx.window.wheelConfig={enableControls:true};
 locked=true;assert.equal(ctx.readRewardsPage(url),'locked');
 locked=false;assert.equal(ctx.readRewardsPage(url),'ready');
 ctx.location=new URL(url+'details');assert.equal(ctx.readRewardsPage(url),'unknown');
 db.aksSpin=true;
 const sender={url,frameId:0,tab:{id:9,url}};
 assert(!await ctx.markObservedSpin({...sender,frameId:1}));
 assert(!await ctx.markObservedSpin({...sender,url:url+'other'}));
 assert(await ctx.markObservedSpin(sender));assert.equal(db.aksHistory.length,1);
 assert(!await ctx.markObservedSpin(sender));assert(!db.wheelPrize);
 ctx.chrome.permissions.contains=async()=>false;
 await ctx.checkAllkeyshop();assert(!store.aksChecks);
 assert(!await ctx.markObservedSpin(sender));
});

function aksFixture(){
 const f=fixture(),{ctx,db}=f;
 const data={price:'',state:'idle',events:[],overlay:false,observe:true};
 const classes={contains:()=>false};
 const attrs=new Map();
 const canvas={closest:()=>null,getClientRects:()=>[1],getBoundingClientRect:()=>({left:0,top:0,width:400,height:400}),
  hasAttribute:k=>attrs.has(k),getAttribute:k=>attrs.get(k),setAttribute:(k,v)=>attrs.set(k,v),
  dispatchEvent:e=>{
   data.events.push(e.type);
   assert.equal(e.clientX,200);assert.equal(e.clientY,200);
   if(e.type==='click'){
    if(data.state==='idle'){data.state='lockedForSpinning';data.between?.()}
    else if(data.state==='lockedForSpinning'){
     data.state='spinning';if(data.observe){data.ended();data.after?.()}
    }
   }
  }};
 const quote={get innerText(){return data.price},getClientRects:()=>[1],hasAttribute:()=>false};
 const root={classList:classes,querySelector:()=>canvas,querySelectorAll:()=>data.price?[quote]:[]};
 ctx.location=new URL('https://www.allkeyshop.com/blog/reward-program/');
 ctx.MouseEvent=class {constructor(type,opts){this.type=type;Object.assign(this,opts)}};
 ctx.document={querySelector:s=>s==='.rp-wheel'?root:null,querySelectorAll:()=>data.overlay?[quote]:[],elementFromPoint:()=>canvas};
 ctx.getComputedStyle=()=>({visibility:'visible'});
 ctx.window={isLoggedIn:true,wheelConfig:{enableControls:true},wheel:{canDraw:true,
  afterWheelSpin:{add:fn=>data.ended=fn},state:{get state(){return data.state}},
  context:{canvas,renderer:{input:{event:{isCoreHovered:true}}}}}};
 db.aksSpin=true;db.enabled=[];ctx.sleep=async()=>{};
 ctx.background=async(url,task)=>{assert.equal(url,ctx.location.href);return task(async(fn,args)=>fn(...args))};
 return {...f,data};
}

test('Allkeyshop daily collection uses the page controls once, records an observed spin and never invents a prize',async()=>{
 const {db,ctx,data}=aksFixture();
 await ctx.automaticCheck();
 assert.deepEqual(data.events,['mousemove','click','click']);
 assert.equal(db.aksCheck.status,'observed');assert.equal(db.aksHistory.length,1);assert(!db.wheelPrize);
 await ctx.check(true);assert.equal(data.events.length,3);
});
test('a bare Spin button works once per local day and the attempt survives restarts and toggles',async()=>{
 for(const price of ['Spin','','Free spin','0 points']){
  const {ctx,db,data}=aksFixture();data.price=price;
  await ctx.checkAllkeyshop();
  assert.deepEqual(data.events,['mousemove','click','click'],price);
  assert(Number.isFinite(db.aksAttempt));
  const fresh=aksFixture();
  fresh.db.aksAttempt=db.aksAttempt;
  fresh.db.aksSpin=false;await fresh.ctx.checkAllkeyshop();
  fresh.db.aksSpin=true;await fresh.ctx.checkAllkeyshop();
  assert.deepEqual(fresh.data.events,[]);
  const previousDay=new Date();
  previousDay.setDate(previousDay.getDate()-1);
  fresh.db.aksAttempt=previousDay.getTime();
  fresh.db.aksHistory=[fresh.db.aksAttempt];
  await fresh.ctx.checkAllkeyshop();
  assert.deepEqual(fresh.data.events,['mousemove','click','click']);
  assert.equal(fresh.db.aksHistory.length,2);
 }
});
test('no Allkeyshop actions when logged out, explicitly paid, locked, covered or on the old read-only switch',async()=>{
 for(const [value,status] of [['50,000 points','paid'],['1% of your balance','paid'],['No free spins remaining','locked']]){
  const {ctx,db,data}=aksFixture();data.price=value;
  await ctx.checkAllkeyshop();assert.equal(db.aksCheck.status,status,value);assert.deepEqual(data.events,[]);assert(!db.aksAttempt);
 }
 const {ctx,db,data}=aksFixture();
 db.allkeyshop=true;db.aksSpin=false;await ctx.checkAllkeyshop();assert(!db.aksCheck);
 db.aksSpin=true;ctx.window.isLoggedIn=false;await ctx.checkAllkeyshop();assert.equal(db.aksCheck.status,'login');assert(!db.aksAttempt);
 ctx.window.isLoggedIn=true;data.overlay=true;await ctx.checkAllkeyshop();assert.equal(db.aksCheck.status,'blocked');
 assert.deepEqual(data.events,[]);
});
test('price, session and permission are checked again before confirmation',async()=>{
 for(const change of ['price','login','permission','disabled']){
  const {db,ctx,data}=aksFixture();
  data.between=()=>{
   if(change==='price')data.price='50 000 points';
   if(change==='login')ctx.window.isLoggedIn=false;
   if(change==='disabled')db.aksSpin=false;
   if(change==='permission')ctx.chrome.permissions.contains=async()=>false;
  };
  await ctx.checkAllkeyshop();
  assert.deepEqual(data.events,['mousemove','click'],change);assert(!db.aksHistory);
 }
});
test('a missing Allkeyshop completion prevents a repeat after restart or another collection',async()=>{
 const {db,ctx,data}=aksFixture();data.observe=false;
 await ctx.checkAllkeyshop();assert.equal(db.aksCheck.status,'unconfirmed');assert(!db.aksHistory);
 data.state='idle';await ctx.checkAllkeyshop();assert.equal(data.events.length,3);
 const fresh=aksFixture();fresh.db.aksAttempt=db.aksAttempt;
 await fresh.ctx.checkAllkeyshop();assert.equal(fresh.data.events.length,0);
});
test('the daily reservation precedes the click and survives loss of the store tab',async()=>{
 const {db,ctx,data}=aksFixture();
 data.between=()=>{assert(Number.isFinite(db.aksAttempt));throw Error('Tab closed')};
 await ctx.checkAllkeyshop();
 assert.equal(db.aksCheck.status,'unconfirmed');
 assert.deepEqual(data.events,['mousemove','click']);
 data.state='idle';await ctx.checkAllkeyshop();
 assert.deepEqual(data.events,['mousemove','click']);
});
test('reconnecting later on the same day can use the first available spin',async()=>{
 const {db,ctx,data}=aksFixture();
 ctx.window.isLoggedIn=false;await ctx.checkAllkeyshop();
 assert.equal(db.aksCheck.status,'login');assert(!db.aksAttempt);
 ctx.window.isLoggedIn=true;await ctx.checkAllkeyshop();
 assert.equal(db.aksCheck.status,'observed');assert.equal(db.aksHistory.length,1);
 assert.deepEqual(data.events,['mousemove','click','click']);
});
function prizeFixture(index){
 const f=aksFixture(),{ctx,data}=f;
 const step=Math.PI/4;
 const renderer=ctx.window.wheel.context.renderer;
 renderer.slices=['Console','5 000 Allkeyshop Points','10€ Gamesplanet Gift cards','10 000 Allkeyshop Points',
  '10€ HRKGame','15 000 Allkeyshop Points','10€ Kinguin','5 000 Allkeyshop Points'].map((name,i)=>({
   angle:step,centerAngle:(i>=4?i-8:i)*step,game:{name}
  }));
 renderer.angle=-(index+0.28)*step;
 renderer.spinner={isSpinning:false,targetAngle:-renderer.angle};
 data.after=()=>{ctx.window.wheelConfig.enableControls=false};
 return {...f,renderer};
}

test('Allkeyshop identifies every sector including wraparound and a lock immediately after the draw',async()=>{
 for(let i=0;i<8;i++){
  const {ctx,db,data,renderer}=prizeFixture(i);
  await ctx.automaticCheck();
  const name=renderer.slices[i].game.name;
  assert.equal(db.aksCheck.status,'observed');
  assert.equal(db.aksPrizes[0].label,name);
  assert.equal(db.aksPrizes[0].time,db.aksHistory[0]);
  assert.equal(ctx.wheelEntries(db)[0].label,name);
  await ctx.checkAllkeyshop();assert.equal(data.events.length,3);
 }
});

test('a stale angle, moving wheel, ambiguous stop or unsafe name never becomes a prize',async()=>{
 for(const invalid of ['angle','ongoing','boundary','duplicate','missing','url','code','email','html']){
  const {ctx,db,renderer:r}=prizeFixture(1);
  if(invalid==='angle')r.angle=0;
  if(invalid==='ongoing')r.spinner.isSpinning=true;
  if(invalid==='boundary'){r.angle=-Math.PI/8;r.spinner.targetAngle=-r.angle}
  if(invalid==='duplicate')r.slices[3]=r.slices[1];
  if(invalid==='missing')r.slices[1].game=null;
  const label=({url:'https://example.org/prize',code:'ABCDE-FGHIJ-12345',email:'user@example.org',html:'<b>bad</b>'})[invalid];
  if(label)r.slices[1].game.name=label;
  await ctx.checkAllkeyshop();
  assert.equal(db.aksHistory.length,1);assert.equal(db.aksPrizes.length,0,invalid);
  assert.equal(ctx.wheelEntries(db)[0].label,ctx.t('aksObserved'));
 }
});

test('a minimized wheel can load late and process its own input and animation without a second draw',async()=>{
 const {ctx,db,data,renderer}=prizeFixture(5);
 const canvas=ctx.window.wheel.context.canvas;
 let time=1500,centered=false;
 canvas.scrollIntoView=()=>{centered=true};
 ctx.document.elementFromPoint=()=>centered?canvas:null;
 ctx.document.hidden=true;
 ctx.performance={now:()=>time};
 ctx.window.RenderUtility={time:0,setTime(t){this.time=t}};
 renderer.input.event.isCoreHovered=false;
 data.observe=false;data.state='loading';
 ctx.sleep=async ms=>{time+=ms;if(data.state==='loading')data.state='idle'};
 ctx.window.wheel.context.render=()=>{
  if(data.events.includes('mousemove'))renderer.input.event.isCoreHovered=true;
  if(data.state==='spinning'&&time>15000)data.ended();
 };
 await ctx.checkAllkeyshop();
 assert.equal(db.aksPrizes[0].label,'15 000 Allkeyshop Points');
 assert.deepEqual(data.events,['mousemove','click','click']);
});

test('the Allkeyshop button is panel-only and never triggers game or IndieGala claims',async()=>{
 const {db,ctx,store,flush}=fixture();
 db.aksSpin=true;
 const send=url=>new Promise(reply=>ctx.chrome.runtime.onMessage.fire('aks-wheel',{url},reply));
 assert.equal(await send('https://example.org/'),false);
 assert(await send(ctx.chrome.runtime.getURL('src/popup/panel.html#home')));
 await flush();
 assert.equal(store.aksChecks,1);
 assert.equal(store.scans+store.clicks+store.sources,0);
 assert.equal(db.lastCheck,1000);
});
test('manually observed names stay bound to their own timestamp and fall out with the oldest spin',async()=>{
 const {db,ctx}=fixture();db.aksSpin=true;
 const url='https://www.allkeyshop.com/blog/reward-program/';
 db.aksHistory=Array.from({length:7},(_,i)=>Date.now()-(i+1)*86400000);
 db.aksPrizes=[{time:db.aksHistory[6],label:'Expired prize'}];
 assert(await ctx.markObservedSpin({url,frameId:0,tab:{id:1,url}},'10€ Kinguin'));
 assert.equal(db.aksHistory.length,7);
 assert.equal(db.aksPrizes.length,1);
 assert.equal(ctx.wheelEntries(db)[0].label,'10€ Kinguin');
 assert.equal(ctx.wheelEntries(db)[1].label,ctx.t('aksObserved'));
});
