const {test}=require('node:test');
const assert=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path');
const source=require('./source.cjs');
const library='https://www.indiegala.com/library',gift='https://www.indiegala.com/gift-bundle/fixture';
const choice=(letter,source='bundle',state='hidden')=>({id:letter.repeat(32),source,title:'Game '+letter,state});
const a=choice('a'),b=choice('b','store','shown'),g=choice('c','gameplay'),w=choice('d','giveaways','shown');
function setup(opts={}){
 const db={enabled:['IndieGala','Steam'],indieKeys:true,wheel:false,steamKeys:false,...opts};
 const event=()=>({addListener(fn){this.fire=fn}});
 const local={onChanged:event(),get:async keys=>{
  if(keys==null)return structuredClone(db);
  const base=typeof keys==='string'?{[keys]:undefined}:Array.isArray(keys)?Object.fromEntries(keys.map(k=>[k,undefined])):keys;
  return structuredClone(Object.fromEntries(Object.entries(base).map(([k,v])=>[k,k in db?db[k]:v])));
 },set:async values=>Object.assign(db,structuredClone(values)),remove:async keys=>{for(const key of [keys].flat())delete db[key]}};
 const notifications=[],tabs=[],visits=[],reads=[],registrations=[],claims=[];
 const runtime={getURL:s=>'chrome-extension://mock/'+s,onMessage:event(),onInstalled:event(),onStartup:event()};
 const chrome={runtime,storage:{local,session:{onChanged:event()}},permissions:{onAdded:event(),onRemoved:event(),contains:async()=>true},
  tabs:{create:async args=>tabs.push(args.url)},alarms:{onAlarm:event(),clear:async()=>{}},action:{setBadgeText:async()=>{}},
  notifications:{onClicked:event(),create:async(id,message)=>notifications.push({id,message}),clear:async()=>{}}};
 const c=vm.createContext({chrome,console,URL,AbortController,AbortSignal,setTimeout,clearTimeout,
  importScripts(...files){for(const file of files)vm.runInContext(source(path.basename(file,'.js')),c)}});
 vm.runInContext(source('worker'),c);
 const pages={[library]:{status:'ok',rows:[a,b,w],gifts:[gift,gift,'https://invalid.example/'],missing:[]},
  [gift]:{status:'ok',rows:[g],gifts:[],missing:[]}};
 c.background=async (url,task)=>{
  visits.push(url);
  assert([library,gift].includes(url));
  return task(async(fn,[expected,id])=>{
   assert.equal(fn.name,'inspectIndieKeys');assert.equal(expected,url);
   if(id){reads.push(id);return {status:'ready',code:'FAKE0-FAKE0-'+id.slice(0,5).toUpperCase()}}
   return pages[url];
  });
 };
 c.submitSteamPrize=async(code,allowed)=>{
  assert(await allowed());registrations.push(code);
  return {outcome:'activated'};
 };
 c.saveClaim=async (...entry)=>claims.push(entry);
 c.sources=async()=>[];
 c.checkSteamSession=async()=>true;
 c.scan=async()=>null;
 const send=(value,url=runtime.getURL('src/popup/panel.html'))=>new Promise(resolve=>runtime.onMessage.fire({indieKeys:value},{url},resolve));
 const drain=()=>Promise.all(vm.runInContext('Array.from(jobs)',c));
 return {db,c,chrome,pages,visits,reads,registrations,claims,notifications,tabs,send,drain};
}
test('inventory reads only known library links, deduplicates gifts and never reveals a key on demand',async()=>{
 const f=setup({indieAuto:true});
 f.pages[library].rows.push({...a,private:gift});
 assert(!await f.send('scan','https://www.indiegala.com/library'));
 assert(!await f.send(gift));assert(!await f.send({}));
 assert(await f.send('scan'));await f.drain();
 assert.deepEqual(f.visits,[library,gift]);
 assert.equal(f.db.indieLibrary.status,'ok');
 assert.equal(f.db.indieLibrary.rows.length,4);
 assert.deepEqual(f.reads,[]);assert.deepEqual(f.registrations,[]);
 assert(!JSON.stringify(f.db).includes(gift));
});
test('manual activation rechecks a single choice, refuses stale selections, and records only a confirmed receipt',async()=>{
 const f=setup();
 await f.c.checkIndieKeys('scan');
 f.pages[library].rows=[a,{...b,title:'Replacement'},w];
 await f.c.checkIndieKeys(b.id);
 assert.deepEqual(f.reads,[]);
 await f.c.checkIndieKeys(w.id);
 await f.c.checkIndieKeys(w.id);
 assert.deepEqual(f.reads,[w.id]);assert.equal(f.registrations.length,1);assert.equal(f.claims.length,1);
 assert.equal(f.claims[0][0],'Steam');
 assert.equal(f.db.lastKey.outcome,'activated');
 assert(!JSON.stringify(f.db).includes('FAKE0'));
});
test('only explicit library consent activates hidden keys in a full collection and never during Radar, wheel or shop-only checks',async()=>{
 const f=setup({steamKeys:true});
 await f.c.check(true,true);await f.c.check(true,false,'IndieGala');await f.c.check(true,false,'IndieGala',true);
 assert.equal(f.visits.length,0);
 await f.c.check();assert.equal(f.reads.length,0);
 f.db.indieAuto=true;
 await f.c.check();await f.c.check();
 assert.deepEqual(f.reads,[a.id,g.id]);assert.equal(f.claims.length,2);
 assert.equal(f.db.indieLibrary.rows.filter(r=>r.state==='activated').length,2);
});
test('disabled stores and revoked permission cannot access Steam keys',async()=>{
 const f=setup({enabled:['Steam'],indieAuto:true});
 await f.c.checkIndieKeys(null);assert.equal(f.visits.length,0);
 f.db.enabled=['IndieGala'];await f.c.checkIndieKeys(null);
 assert.equal(f.reads.length,0);
 f.chrome.permissions.contains=async()=>false;
 await f.c.checkIndieKeys('scan');
 assert.equal(f.db.indieLibrary.status,'permission');assert.equal(f.reads.length,0);
});
test('an uncertain activation cannot automatically repeat or create a claim, ownership is separate',async()=>{
 const f=setup({indieAuto:true});
 f.c.submitSteamPrize=async()=>null;
 await f.c.checkIndieKeys(null);
 assert.deepEqual(f.reads,[a.id]);assert.equal(f.db.indieLibrary.rows[0].state,'retry');
 f.c.submitSteamPrize=async()=>({outcome:'owned'});
 await f.c.checkIndieKeys(null);
 assert.deepEqual(f.reads,[a.id,g.id]);assert.equal(f.claims.length,0);
 assert.equal(f.db.lastKey.outcome,'owned');
 await f.c.checkIndieKeys(a.id);
 assert.equal(f.db.indieLibrary.rows[0].state,'owned');
 assert.equal(f.claims.length,0);
});
test('an unknown Steam session and already owned app both leave the serial hidden',async()=>{
 const f=setup({indieAuto:true});
 f.pages[library]={status:'ok',rows:[{...a,appId:'44'}],gifts:[],missing:[]};
 f.c.steamOwnedApps=async()=>new Set(['44']);
 await f.c.checkIndieKeys(null);
 assert.equal(f.db.indieLibrary.rows[0].state,'owned');
 f.pages[library].rows=[a];f.c.checkSteamSession=async()=>null;
 await f.c.checkIndieKeys(null);
 assert.equal(f.db.indieLibrary.rows[0].state,'retry');
 assert.equal(f.reads.length,0);assert.equal(f.registrations.length,0);
});
test('a broken giveaways tab cannot be reported as an empty library or trigger automatic redemption from that source',async()=>{
 const f=setup({indieAuto:true});
 f.pages[library]={status:'partial',rows:[{...w,state:'hidden'}],gifts:[],missing:['giveaways']};
 await f.c.checkIndieKeys(null);
 assert.equal(f.db.indieLibrary.status,'partial');
 assert.deepEqual(f.db.indieLibrary.missing,['giveaways']);assert.equal(f.reads.length,0);
 f.pages[library]={status:'ok',rows:[],gifts:[],missing:[]};
 await f.c.checkIndieKeys('scan');assert.equal(f.db.indieLibrary.status,'ok');
});
test('a locked library is identified before selecting any section or touching the unlock form',async()=>{
 const {c}=setup();
 c.location=new URL(library);
 c.document={querySelector:sel=>{assert(sel.includes('unlockProfile'));return {click(){assert.fail('must never unlock')}}}};
 assert.equal(c.indieLockState(),true);
 assert.equal((await c.inspectIndieKeys(library)).status,'locked');
 c.location=new URL('https://example.com/library');
 assert.equal(c.indieLockState(),null);
 assert.equal((await c.inspectIndieKeys(library)).status,'unavailable');
});
test('the library parser distinguishes empty store tabs from a failed Giveaways won panel',async()=>{
 const {c}=setup();
 c.location=new URL(library);
 const empty={querySelector:s=>s.includes('no-results')?{}:null,querySelectorAll:()=>[]};
 const list={querySelector:s=>s.includes('subitem-loading-error')?{}:null,querySelectorAll:()=>[]};
 const root={querySelector:s=>s==='#giveaways-completed-won'?list:null};
 c.document={querySelector(s){
  if(s.endsWith('-contents'))return {};
  if(s.endsWith('-tab-giveaways'))return root;
  return /-tab-(bundle|store|gameplay)$/.test(s)?empty:null;
 }};
 const result=await c.inspectIndieKeys(library);
 assert.equal(result.status,'partial');assert.deepEqual([...result.missing],['giveaways']);
 assert.equal(result.rows.length,0);assert.equal(result.gifts.length,0);
});
test('the official paged view can recover a failed won tab and distinguish an outage from zero wins',async()=>{
 const {c}=setup();
 c.location=new URL(library);
 const empty={querySelector:s=>s.includes('no-results')?{}:null,querySelectorAll:()=>[]};
 const list={querySelector:s=>s.includes('subitem-loading-error')?{}:null,querySelectorAll:()=>[]};
 const root={querySelector:s=>s==='#giveaways-completed-won'?list:null};
 const paths=[];
 let data={status:'server_error'};
 c.fetch=async(path,opts)=>{
  paths.push(path);assert.equal(opts.method,'GET');assert.equal(opts.credentials,'same-origin');assert.equal(opts.redirect,'error');
  return {ok:true,json:async()=>data};
 };
 c.document={querySelector(s){
  if(s.endsWith('-contents'))return {};
  if(s.endsWith('-tab-giveaways'))return root;
  return /-tab-(bundle|store|gameplay)$/.test(s)?empty:null;
 }};
 c.DOMParser=class {
  parseFromString(markup,type){
   assert.equal(type,'text/html');assert.match(markup,/^<!doctype html><template>/);
   const content=markup.includes('>empty<')?empty:{...empty,querySelectorAll:s=>s.includes('switchGivSectionPage')?[{textContent:'2'}]:[]};
   return {querySelector:s=>s==='template'?{content}:null};
  }
 };
 let result=await c.inspectIndieKeys(library);
 const won='/library/giveaways/giveaways-completed/won/';
 assert.deepEqual(paths,[won+'1']);assert.equal(result.wonError,true);assert.equal(result.status,'partial');
 data={status:'ok',html:'empty'};
 result=await c.inspectIndieKeys(library);
 assert.equal(result.status,'ok');assert.equal(result.wonError,false);assert.equal(result.rows.length,0);
 data={status:'ok',html:'two pages'};paths.length=0;
 result=await c.inspectIndieKeys(library);
 assert.equal(result.status,'ok');assert.deepEqual(paths,[won+'1',won+'2']);
 list.textContent='Access denied';paths.length=0;
 assert.equal((await c.inspectIndieKeys(library)).status,'partial');assert.deepEqual(paths,[]);
});
test('the won server warning is cleared only after a new readable scan',async()=>{
 const f=setup({indieAuto:true});
 f.pages[library]={status:'partial',rows:[],gifts:[],missing:['giveaways'],wonError:true};
 await f.c.checkIndieKeys('scan');
 assert.equal(f.db.indieLibrary.wonError,true);assert.deepEqual(f.db.indieLibrary.missing,['giveaways']);
 f.pages[library]={status:'ok',rows:[w],gifts:[],missing:[]};
 await f.c.checkIndieKeys('scan');
 assert(!f.db.indieLibrary.wonError);assert.equal(f.db.indieLibrary.rows.length,1);
 assert.deepEqual(f.reads,[]);assert.deepEqual(f.registrations,[]);
});
test('a library lock raises one private alert per incident, opens the official page and resets after unlock',async()=>{
 const f=setup({notify:true});
 const available=f.pages[library];
 f.pages[library]={status:'locked'};
 await f.c.checkIndieKeys('scan');await f.c.checkIndieKeys('scan');
 assert.equal(f.db.indieLibrary.status,'locked');assert.equal(f.notifications.length,1);
 assert.equal(f.notifications[0].id,'indie-unlock');assert(f.notifications[0].message.message.includes('IndieGala'));
 f.chrome.notifications.onClicked.fire('indie-unlock');assert.deepEqual(f.tabs,[library]);
 f.pages[library]=available;await f.c.checkIndieKeys('scan');assert(!f.db.indieLocked);
 f.pages[library]={status:'locked'};await f.c.checkIndieKeys('scan');assert.equal(f.notifications.length,2);
 assert.deepEqual(f.registrations,[]);
});
test('lock status remains visible without desktop permission and clears only on a verified unlock',async()=>{
 const f=setup({notify:true});f.chrome.permissions.contains=async p=>!p.permissions;
 await f.c.setIndieLock(true);await f.c.setIndieLock(null);
 assert(f.db.indieLocked);assert(!f.db.indieNotified);assert.equal(f.notifications.length,0);
 f.chrome.permissions.contains=async()=>true;
 await f.c.setIndieLock(true);assert.equal(f.notifications.length,1);
 await f.c.setIndieLock(false);assert(!f.db.indieLocked);
});
