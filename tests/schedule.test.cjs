const script=require('./source.cjs');
const vm=require('node:vm'),assert=require('node:assert/strict');
const source=n=>script(n);
function event(){
 const listeners=[];
 return {addListener:f=>listeners.push(f),fire:async(...args)=>Promise.all(listeners.map(f=>f(...args)))};
}
function browser(hours){
 const db={hours,enabled:['Steam'],noTabs:true,whatsNew:true};
 const state={now:1800000000000,runs:0,alarm:null,db};
 const alarms={onAlarm:event(),get:async()=>state.alarm,clear:async()=>{state.alarm=null},create:async(name,opt)=>{
  if(name==='prise')state.alarm={name,scheduledTime:opt.when,periodInMinutes:opt.periodInMinutes};
 }};
 const runtime={onStartup:event(),onInstalled:event(),onMessage:event()};
 const local={get:async obj=>({...obj,...db}),set:async obj=>Object.assign(db,obj),remove:async k=>delete db[k],onChanged:event()};
 const ctx={chrome:{runtime,alarms,storage:{local},tabs:{}},Date:{now:()=>state.now},importScripts(){},URL,console};
 vm.createContext(ctx);vm.runInContext(source('config')+'\n'+source('claims')+'\n'+source('worker'),ctx);
 ctx.check=async()=>{state.runs++};
 return {db,state,alarms,runtime,local,ctx};
}
(async()=>{
 for(const hours of [1,6,12,24]){
  const {db,state,runtime,alarms,local,ctx}=browser(hours);
  const interval=hours*3600000;
  await runtime.onInstalled.fire({reason:'update'});
  assert(!('noTabs' in db));assert(!('whatsNew' in db));assert.equal(state.runs,0);
  assert.equal(state.alarm.periodInMinutes,hours*60);
  const next=state.now+interval;
  await runtime.onStartup.fire();
  assert.equal(state.runs,1);
  db.checkOnStartup=false;
  await local.onChanged.fire({checkOnStartup:{newValue:false}});
  state.now+=120000;
  await runtime.onStartup.fire();
  assert.equal(state.runs,1);assert.equal(state.alarm.scheduledTime,next);
  state.alarm=null;
  await runtime.onStartup.fire();
  assert.equal(state.alarm.scheduledTime,next);assert.equal(state.runs,1);
  state.now=next;
  state.alarm.scheduledTime=next+interval;
  await alarms.onAlarm.fire({name:'prise'});
  assert.equal(state.runs,2);assert.equal(db.intervalPlan.next,next+interval);
  state.alarm=null;state.now+=4*interval;
  await runtime.onStartup.fire();
  assert.equal(state.runs,3);assert.equal(state.alarm.scheduledTime,state.now+interval);
  await alarms.onAlarm.fire({name:'prise'});assert.equal(state.runs,3);
  db.hours=hours===1?24:1;
  await ctx.schedule();assert.equal(state.alarm.scheduledTime,state.now+db.hours*3600000);
  db.enabled=[];db.checkOnStartup=true;state.now+=120000;
  await runtime.onStartup.fire();assert.equal(state.alarm,null);assert.equal(state.runs,3);
 }
 console.log('OK: startup on/off, four intervals, preserved deadline, lost alarm, overdue catch-up and pause.');
})();
