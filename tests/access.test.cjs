const script=require('./source.cjs');
const vm=require('node:vm'),assert=require('node:assert/strict');
const {test}=require('node:test');

function fixture(initial={}){
 const event=()=>({addListener(f){this.fire=f}});
 const area=data=>({data,onChanged:event(),
  async get(keys){
   if(typeof keys==='string')return {[keys]:data[keys]};
   return {...keys,...data};
  },
  async set(values){Object.assign(data,values)},
  async remove(keys){for(const k of [keys].flat())delete data[k]}
 });
 const local=area(initial),session=area({}),granted=new Set(),reopened=[];
 const runtime={getURL:path=>'chrome-extension://test/'+path,onMessage:event(),onStartup:event(),onInstalled:event(),
  getContexts:async()=>[]};
 const permissions={onAdded:event(),onRemoved:event(),
  contains:async access=>Object.values(access).flat().every(o=>granted.has(o)),
  remove:async access=>{for(const origin of Object.values(access).flat())granted.delete(origin);return true}};
 const chrome={storage:{local,session},runtime,permissions,tabs:{},alarms:{onAlarm:event()},
  action:{openPopup:async()=>reopened.push(session.data.resumePanel)}};
 const restart=()=>{
  const ctx=vm.createContext({chrome,URL,AbortSignal,AbortController,console,setTimeout:fn=>setImmediate(fn),clearTimeout,
   importScripts(...files){for(const file of files)load(file)}});
  function load(file){vm.runInContext(script(require('node:path').basename(file,'.js')),ctx,{filename:file})}
  load('worker.js');
  ctx.sources=async()=>[];
  return ctx;
 };
 let ctx=restart();
 const run=code=>vm.runInContext(code,ctx);
 const flush=async()=>{await run('accessQueue');await Promise.all(run('Array.from(jobs)'))};
 const accessFor=group=>run('accessFor('+JSON.stringify(group)+')');
 const origins=group=>accessFor(group).origins;
 const send=(toggle,on,id,url=runtime.getURL('src/popup/panel.html'))=>new Promise(resolve=>runtime.onMessage.fire({toggle,on,id},{url},resolve));
 async function begin(key,id='request',options={}){
  const group=run('accessGroup['+JSON.stringify(key)+']');
  const name='access:'+group,request={id,key,popup:true,scroll:81,time:Date.now(),...options};
  await session.set({[name]:request});
  session.onChanged.fire({[name]:{newValue:request}});
  await flush();
 }
 async function grant(group,subset=Object.values(accessFor(group)).flat()){
  for(const origin of subset)granted.add(origin);
  permissions.onAdded.fire(group==='Notifications'?{permissions:subset}:{origins:subset});
  await flush();
 }
 async function revoke(group){
  const access=accessFor(group);
  await permissions.remove(access);permissions.onRemoved.fire(access);await flush();
 }
 return {db:initial,session:session.data,begin,grant,revoke,reopened,run,send,runtime,origins,
  granted,restart:()=>{ctx=restart()},eligible:kind=>ctx.eligible('Prime Gaming',{kind})};
}

test('IndieGala library access shares the wheel origin without sharing Steam consent',async()=>{
 const f=fixture({enabled:['Steam','IndieGala'],wheel:true,steamKeys:true});
 assert(!await f.send('indieAuto',true));
 await f.begin('indieKeys','ig',{popup:false});
 await f.grant('Wheel');
 assert(f.db.indieKeys&&!f.db.indieAuto);
 await f.send('wheel',false);
 assert(f.db.indieKeys&&!f.db.steamKeys&&f.granted.size);
 assert(await f.send('indieAuto',true));
 await f.send('Steam',false);
 assert(!f.db.indieAuto&&f.db.indieKeys);
 await f.send('Steam',true);
 assert(!f.db.indieAuto);
 await f.send('indieAuto',true);
 await f.revoke('Wheel');
 assert(!f.db.indieKeys&&!f.db.indieAuto&&!f.db.steamKeys);
});
test('a grant completes a closed popup request after a worker restart, exactly once',async()=>{
 const f=fixture();
 await f.begin('Prime Gaming');
 assert.equal(f.db.enabled,undefined);
 f.restart();
 await f.grant('Legacy');
 await f.grant('Prime Gaming',f.origins('Prime Gaming').slice(0,1));
 assert.equal(f.db.enabled,undefined);
 await f.grant('Prime Gaming');
 assert(f.db.enabled.includes('Prime Gaming'));
 assert.deepEqual([...f.db.primeTargets],['AmazonGames']);
 assert.equal(f.session['access:Prime Gaming'],undefined);
 assert.equal(f.reopened.length,1);assert.equal(f.reopened[0].scroll,81);
 await f.grant('Prime Gaming');
 assert(await f.send('Prime Gaming',true,'request'));
 assert.equal(f.reopened.length,1);
});
test('denial, expired requests, invalid senders and unrelated grants never enable options',async()=>{
 const f=fixture();
 await f.begin('android');
 assert(!await f.send('android',false,'request'));
 await f.grant('Mobile');
 assert(!f.db.android);
 await f.begin('IndieGala','expired',{time:Date.now()-310000});
 await f.grant('IndieGala');
 assert(!f.db.enabled);
 assert(!await f.send('Steam',false,null,'https://example.org'));
 assert(!await f.send('Steam',false,null,'chrome-extension://test/src/background/quiet.html'));
 assert(!await f.send('IndieGala',true));
 assert(!await f.send('enabled',true));
 assert(!f.db.enabled);assert(!f.reopened.length);
});
test('Android and iOS share access, keep their own opt-ins and follow revocation',async()=>{
 const f=fixture();
 await f.begin('ios','old');
 await f.begin('android','new',{popup:false});
 await f.grant('Mobile');
 assert(f.db.android&&!f.db.ios);
 assert(!await f.send('ios',true,'old'));
 assert.equal(f.reopened.length,0);
 f.runtime.getContexts=async()=>[{}];
 await f.begin('ios');
 assert(f.db.ios);assert.equal(f.reopened.length,0);
 await f.send('android',false);
 assert(f.granted.size);assert(f.db.ios&&!f.db.android);
 await f.revoke('Mobile');
 assert(!f.db.ios);
 await f.begin('android');await f.grant('Mobile');await f.send('android',false);
 assert.equal(f.granted.size,0);
});
test('shop state gates saved settings, Prime routes and the Steam agreement independently',async()=>{
 const f=fixture({enabled:['Steam','Epic Games','GOG','IndieGala','Prime Gaming'],primeTargets:['GOG','Epic'],steamMinimum:70});
 await Promise.all([f.send('Steam',false),f.send('GOG',false),f.send('Epic Games',false)]);
 assert(!await f.eligible('Epic'));assert(!await f.eligible('GOG'));
 assert(!await f.send('epicSalesOn',true));
 assert(!await f.send('steamDlc',true));
 await f.begin('wheel');await f.grant('Wheel');
 assert(f.db.wheel);assert(!await f.send('steamKeys',true));
 await f.send('Steam',true);assert.equal(f.db.steamMinimum,70);assert(!f.db.steamKeys);
 assert(await f.send('steamDlc',true));assert.equal(f.db.steamDlc,true);
 assert(await f.send('steamKeys',true));
 await f.send('wheel',false);assert(!f.db.steamKeys&&!f.db.wheel);
 await f.send('GOG',true);assert(await f.eligible('GOG'));assert(!await f.eligible('Epic'));
 await f.begin('Microsoft');await f.grant('Microsoft');
 assert(await f.eligible('Windows'));assert(!await f.send('prime-Windows',false));
 await f.revoke('Microsoft');assert(!await f.eligible('Windows'));assert(!f.db.enabled.includes('Microsoft'));
 await f.begin('prime-Legacy');await f.grant('Legacy');assert(await f.eligible('Legacy'));
 await f.send('Prime Gaming',false);assert(!await f.eligible('Legacy'));
});
test('Radar and LootScraper survive popup closure and reopen their own view',async()=>{
 const f=fixture();
 await f.begin('loot');await f.grant('Loot');assert(f.db.loot);assert.equal(f.db.discovery,null);
 await f.begin('radar');await f.grant('Radar');
 assert.deepEqual(f.reopened.map(x=>x.key),['loot','radar']);
 await f.revoke('Loot');assert(!f.db.loot);
});
test('the panel starts the request in the original click and confirms a grant without an event',async()=>{
 const f=fixture();
 const panel=script('panel');
 const change=panel.slice(panel.indexOf('async function changeControl'),panel.indexOf('function bindSwitch'));
 let complete,started=false;
 const ctx=vm.createContext({window:{scrollY:72},$:()=>({hidden:true}),crypto:{randomUUID:()=> 'id'},
  chrome:{storage:{session:{set(data){
   Object.assign(f.session,data);
   return new Promise(resolve=>{complete=resolve});
  }}},permissions:{request({origins}){
   started=true;
   for(const origin of origins)f.granted.add(origin);
   return Promise.resolve(true);
  }},runtime:{sendMessage:({toggle,on,id})=>f.send(toggle,on,id)}}});
 vm.runInContext(script('config')+'\n'+change,ctx);
 const result=ctx.changeControl('IndieGala',true);
 assert(started);assert.equal(f.session['access:IndieGala'].key,'IndieGala');
 complete();assert(await result);
 assert(f.db.enabled.includes('IndieGala'));assert.equal(f.reopened.length,0);
});

test('Allkeyshop access only enables its own checks and revocation clears the current status',async()=>{
 const f=fixture({enabled:[],allkeyshopReminder:true});
 await f.begin('aksSpin');assert(!f.db.aksSpin);
 await f.grant('Allkeyshop');
 assert(f.db.aksSpin);assert(!f.db.wheel);assert.equal(f.db.enabled.length,0);
 assert.equal(f.reopened[0].key,'aksSpin');
 f.db.aksCheck={status:'playable',time:Date.now()};
 await f.revoke('Allkeyshop');
 assert(!f.db.aksSpin);assert(!f.db.aksCheck);assert(f.db.allkeyshopReminder);
});

test('notifications require a user grant, survive a closed popup and stop on revocation',async()=>{
 const f=fixture();
 await f.begin('notify');assert(!f.db.notify);
 await f.grant('Notifications');assert.equal(f.db.notify,true);
 assert.deepEqual([...f.granted],['notifications']);assert.equal(f.reopened[0].key,'notify');
 await f.revoke('Notifications');assert.equal(f.db.notify,false);
});
