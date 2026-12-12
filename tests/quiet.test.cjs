const script=require('./source.cjs');
const vm=require('node:vm'),assert=require('node:assert/strict');
const event={addListener(){}},db={enabled:['Epic Games']};
const local={get:async d=>({...d,...db}),set:async d=>Object.assign(db,d),onChanged:event};
let windowsOpened=0,denied=false,state='minimized',id=10;
const tabs=new Map([[1,{id:1,windowId:1,active:true,url:'https://example.org/'}]]);
const history=[];
const env={URL,AbortController,AbortSignal,setTimeout:f=>f(),importScripts(){},chrome:{
 runtime:{getURL:s=>'chrome-extension://test/'+s,onStartup:event,onInstalled:event,onMessage:event},
 alarms:{onAlarm:event},action:{setBadgeText(){}},storage:{local},
 windows:{create:async opt=>{
  history.push(opt);
  if(denied)throw Error();
  windowsOpened++;
  const anchor={id:++id,url:opt.url,windowId:8};
  tabs.set(id,anchor);return {id:8,tabs:[anchor]};
 },get:async()=>({state,focused:state!=='minimized'})},
 tabs:{create:async opt=>{
  history.push(opt);
  const tab={...opt,id:++id,windowId:opt.windowId||1,status:'complete'};
  tabs.set(id,tab);return tab;
 },get:async n=>tabs.get(n),update:async(n,o)=>{history.push(o);Object.assign(tabs.get(n),o)},remove:async n=>tabs.delete(n)},
 scripting:{executeScript:async()=>[{result:true}]}
}};
vm.createContext(env);
for(const n of ['config','worker'])vm.runInContext(script(n),env);
env.sources=async()=>[];
const url='https://store.epicgames.com/en-US/p/test';
const open=()=>env.background(url,run=>run(()=>true));
(async()=>{
 env.scan=async()=>{await open();await open()};
 await env.check();
 assert.equal(db.scanResult.result,'done');
 assert.equal(windowsOpened,1);assert.deepEqual([...tabs.keys()],[1]);
 assert.equal(history[0].focused,false);assert.equal(history[0].state,'minimized');
 assert.equal(history.filter(o=>o.muted&&o.url===url).length,2);
 assert(history.filter(o=>o.active).every(o=>o.windowId===8));
 denied=true;await env.check();
 assert.equal(history.at(-1).active,false);
 assert.deepEqual([...tabs.keys()],[1]);
 denied=false;state='minimized';
 env.scan=async()=>env.background(url,async run=>{
  state='normal';
  await run(()=>true);
 });
 await env.check();
 assert.match(db['Epic Games'].text,/impossible/);
 assert.equal(tabs.size,2);assert(tabs.get(1).active);
 console.log('OK: minimized reuse, muted navigation, fallback, user window preserved.');
})().catch(e=>{console.error(e);process.exitCode=1});
