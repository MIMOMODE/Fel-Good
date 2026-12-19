const script=require('./source.cjs');
const vm=require('node:vm'),assert=require('node:assert/strict');
const event={addListener(){}};
const db={enabled:['Steam'],hours:24,theme:'light',checkOnStartup:false,'jeu:Steam:1':{},'attente:1':{},discovery:{}};
const cache={'confirmed:Steam':true};
const store=data=>({get:async d=>({...d,...data}),set:async d=>Object.assign(data,d),onChanged:event,
 clear:async()=>{for(const k in data)delete data[k]}});
let message,badge,release;
const alarms=new Map([['prise',{}],['premiereConnexion',{}]]);
const ctx={URL,AbortController,importScripts(){},chrome:{
 storage:{local:store(db),session:store(cache)},action:{setBadgeText:({text})=>badge=text},tabs:{},
 runtime:{getURL:p=>'chrome-extension://test/'+p,onStartup:event,onInstalled:event,onMessage:{addListener:f=>message=f}},
 alarms:{onAlarm:event,get:async k=>alarms.get(k),clear:async k=>alarms.delete(k),create:async(k,v)=>alarms.set(k,v)}
}};
vm.createContext(ctx);
for(const n of ['config','claims','worker'])vm.runInContext(script(n),ctx);
const reset=url=>new Promise(reply=>message('reset-data',{url},reply));
(async()=>{
 assert.equal(await reset('https://example.com/'),false);
 assert.equal(db.hours,24);
 ctx.sources=async()=>[];
 const started=new Promise(resolve=>{ctx.scan=async()=>{
  resolve();
  await new Promise(r=>release=r);
  db['jeu:Steam:late']={};
 }});
 const scan=ctx.check();
 await started;
 const done=reset(ctx.chrome.runtime.getURL('src/popup/panel.html'));
 assert(vm.runInContext('interrupted()',ctx));
 release();
 await scan;
 assert(await done);
 assert.deepEqual(Object.keys(db),['intervalPlan']);
 assert.equal(db.intervalPlan.minutes,360);
 assert.equal(alarms.size,1);
 assert.equal(alarms.get('prise').periodInMinutes,360);
 assert.deepEqual(cache,{});
 assert.equal(badge,'');
 assert.deepEqual(Array.from((await vm.runInContext('setting()',ctx)).enabled),['Steam','Epic Games','GOG']);
 console.log('OK: reset confirmation origin, interrupted scan, late writes, caches, defaults and 6h schedule.');
})().catch(err=>{console.error(err);process.exitCode=1});
