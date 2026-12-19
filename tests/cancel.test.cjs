const script=require('./source.cjs');
const vm=require('node:vm'),assert=require('node:assert/strict');
const db={enabled:['Steam','Epic Games','GOG'],lastCheck:77,intervalPlan:{minutes:60,next:Date.now()+3600000},hours:1};
const event={addListener(){}};
let changed,message,closed=0;
const local={get:async d=>({...d,...db}),set:async d=>Object.assign(db,d),remove:async key=>{delete db[key]},onChanged:{addListener:f=>changed=f}};
const ctx={URL,AbortController,AbortSignal,setTimeout,clearTimeout,importScripts(){},chrome:{
 storage:{local},action:{setBadgeText(){}},runtime:{onStartup:event,onInstalled:event,onMessage:{addListener:f=>message=f}},
 alarms:{onAlarm:event,get:async()=>({scheduledTime:db.intervalPlan.next,periodInMinutes:60})},
 tabs:{create:async()=>({id:5}),get:async()=>({active:false,url:'https://store.steampowered.com/'}),remove:async()=>closed++}
}};
vm.createContext(ctx);
for(const n of ['config','worker'])vm.runInContext(script(n),ctx);
ctx.sources=async()=>[];
const seen=[];
const cancel=id=>message({cancel:id},{},ok=>assert.equal(ok,id===db.running));
(async()=>{
 const next=db.intervalPlan.next;
 ctx.scan=async shop=>{
  seen.push(shop);
  if(shop==='Steam'){
   db['jeu:Steam:1']={title:'A'};
   setImmediate(()=>{
    db.enabled=['Epic Games','GOG'];
    changed({enabled:{newValue:db.enabled}});
   });
   await ctx.background('https://store.steampowered.com/',()=>assert.fail());
  }else if(shop==='Epic Games'){
   cancel(db.running-1);
   assert(!vm.runInContext('interrupted()',ctx));
   cancel(db.running);
   assert(vm.runInContext('interrupted()',ctx));
  }
 };
 await ctx.check(true);
 assert.deepEqual(seen,['Steam','Epic Games']);
 assert.equal(closed,1);
 assert.equal(db.scanResult.result,'cancelled');
 assert.equal(db.running,0);assert.equal(db.scanStep,null);
 assert.equal(db.lastCheck,77);assert.equal(db.intervalPlan.next,next);
 assert.equal(db['jeu:Steam:1'].title,'A');
 ctx.scan=async shop=>seen.push(shop);
 await ctx.check();
 assert.deepEqual(seen.slice(2),['Epic Games','GOG']);
 assert.equal(db.scanResult.result,'done');
 ctx.sources=async()=>{cancel(db.running);return []};
 await ctx.check();
 assert.equal(seen.length,4);assert.equal(db.scanResult.result,'cancelled');
 console.log('OK: skip, tab cleanup, cancel, history, alarm, restart, cancellation during discovery.');
})().catch(err=>{console.error(err);process.exitCode=1});
