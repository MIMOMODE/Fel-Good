// Offline release fixtures. No GitHub token, installed browser or local downloads.
const {test}=require('node:test');
const vm=require('node:vm'),assert=require('node:assert/strict');
const crypto=require('node:crypto').webcrypto;
const {deflateRawSync,crc32}=require('node:zlib');
const source=require('./source.cjs');
const bytes=value=>new TextEncoder().encode(value);
const name='Fel-Good-chrome.zip';
const manifest=version=>({name:'Fel Good',manifest_version:3,version,homepage_url:'https://github.com/MIMOMODE/Fel-Good',
 permissions:['storage'],host_permissions:[],background:{service_worker:'src/background/worker.js'},action:{default_popup:'src/popup/panel.html'}});
function files(version){
 return new Map([['manifest.json',bytes(JSON.stringify(manifest(version)))],['src/background/worker.js',bytes('worker '+version)],
  ['src/popup/panel.html',bytes('panel '+version)],['assets/icone.png',new Uint8Array([0,2,4])]]);
}
function zip(entries){
 const pieces=[],directory=[];let pos=0;
 for(const [path,data] of entries){
  const label=Buffer.from(path),payload=deflateRawSync(data),head=Buffer.alloc(30),record=Buffer.alloc(46);
  head.writeUInt32LE(0x04034b50);head.writeUInt16LE(8,8);head.writeUInt32LE(crc32(data),14);
  head.writeUInt32LE(payload.length,18);head.writeUInt32LE(data.length,22);head.writeUInt16LE(label.length,26);
  record.writeUInt32LE(0x02014b50);head.copy(record,6,4,28);record.writeUInt32LE(pos,42);
  directory.push(record,label);pieces.push(head,label,payload);
  pos+=head.length+label.length+payload.length;
 }
 const end=Buffer.alloc(22),table=Buffer.concat(directory);
 end.writeUInt32LE(0x06054b50);end.writeUInt16LE(directory.length/2,8);end.writeUInt16LE(directory.length/2,10);
 end.writeUInt32LE(table.length,12);end.writeUInt32LE(pos,16);
 return new Uint8Array(Buffer.concat([...pieces,table,end]));
}
function sandbox(){
 const ctx=vm.createContext({TextEncoder,TextDecoder,URL,Blob,DecompressionStream,crypto,AbortSignal,Response,Uint8Array,DataView,console,setTimeout:f=>f()});
 for(const script of ['updates','update-folder','archive','release-installer'])vm.runInContext(source(script),ctx);
 return ctx;
}
function disk(data){
 const writes=[];
 const missing=()=>{throw Object.assign(Error(),{name:'NotFoundError'})};
 function folder(prefix=''){
  return {kind:'directory',queryPermission:async()=> 'granted',
   getDirectoryHandle:async dir=>folder(prefix+dir+'/'),
   removeEntry:async file=>data.delete(prefix+file),
   async getFileHandle(file,{create=false}={}){
    const key=prefix+file;
    if(!data.has(key)){if(!create)missing();data.set(key,new Uint8Array())}
    return {getFile:async()=>new Blob([data.get(key)]),async createWritable(){
     let buf;return {async write(bytes){buf=bytes},async abort(){},async close(){
      if(d.fail===key){d.fail=null;throw Error('Read only')}
      writes.push(key);data.set(key,buf);
     }};
    }};
   }};
 }
 const d={root:folder(),data,writes};return d;
}
async function release(version,id){
 const content=files(version),archive=zip(content);
 const hash=Buffer.from(await crypto.subtle.digest('SHA-256',archive)).toString('hex');
 const metadata={tag_name:'v'+version,draft:false,prerelease:false,assets:[{name,id,state:'uploaded',size:archive.length,
   digest:'sha256:'+hash,browser_download_url:'https://github.com/MIMOMODE/Fel-Good/releases/download/v'+version+'/'+name}]};
 return {content,archive,metadata};
}
async function fixture(){
 const old=await release('1.2',120),next=await release('1.2.1',121),c=sandbox();
 const d=disk(new Map(old.content));
 const f={old,next,c,d,closed:0,requests:[]};
 c.chrome={runtime:{getManifest:()=>manifest('1.2'),getURL:p=>'chrome-extension://test/'+p,reload(){f.closed++}},
  permissions:{contains:async()=>true}};
 c.updateFolder=async()=>d.root;
 c.fetch=async (url,options)=>{
  f.requests.push(url);
  if(url.startsWith('chrome-extension://test/')){
   const path=new URL(url).pathname.slice(1);
   assert.equal(options.cache,'no-store');
   const data=f.loaded??(f.wrongFolder?old.content:d.data);
   return data.has(path)?new Response(data.get(path)):new Response(null,{status:404});
  }
  assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');
  assert(url.startsWith('https://api.github.com/repos/MIMOMODE/Fel-Good/releases/'));
  const pkg=url.endsWith('v1.2')||url.endsWith('/120')?old:next;
  if(url.includes('/assets/')){
   const reply=new Response(pkg.archive);
   Object.defineProperty(reply,'url',{value:f.redirect||url});return reply;
  }
  return new Response(JSON.stringify(pkg.metadata));
 };
 f.run=async(version='1.2.1')=>{let reply;await c.runInstaller(version,r=>reply=r);return reply.status};
 return f;
}
test('ZIP reader accepts the build layout and rejects traversal, duplicate paths, links and oversized entries',async()=>{
 const c=sandbox(),good=files('1.2');
 assert.equal((await c.unpackRelease(zip(good).buffer)).size,4);
 for(const path of ['../test.js','assets/../manifest.json','/tmp/evil','src/CON.js','src\\popup\\panel.js','src/popup/PANEL.html','src/popup/panel.html','src/a.js:stream','.git/config','assets/x.exe']){
  await assert.rejects(c.unpackRelease(zip([...good,[path,bytes('bad')]]).buffer));
 }
 const link=zip(good),p=Buffer.from(link).indexOf(Buffer.from('504b0102','hex'));
 new DataView(link.buffer).setUint16(p+40,0xa000,true);
 await assert.rejects(c.unpackRelease(link.buffer));
 await assert.rejects(c.unpackRelease(zip([...good,['src/huge.js',new Uint8Array(4194305)]]).buffer));
 await assert.rejects(c.unpackRelease(new ArrayBuffer(1)));
});
test('authenticated update writes changed files, preserves unrelated files, commits the manifest last and reloads once',async()=>{
 const f=await fixture();f.d.data.set('mine.txt',bytes('keep'));
 assert.equal(await f.run(),'installed');assert.equal(f.closed,1);
 assert.equal(f.d.writes.at(-1),'manifest.json');assert(!f.d.writes.includes('assets/icone.png'));
 assert.deepEqual(f.d.data,new Map([...f.next.content,['mine.txt',bytes('keep')]]));
});
test('a verified newer unpacked tree only reloads, without folder access or any writes',async()=>{
 const f=await fixture();
 f.loaded=new Map(f.next.content);
 f.loaded.set('docs/note.md',bytes('developer checkout'));
 f.c.updateFolder=async()=>{throw Error('must not request a directory')};
 assert.equal(await f.run(),'installed');
 assert.equal(f.closed,1);assert.deepEqual(f.d.writes,[]);
 assert.deepEqual(f.d.data,f.old.content);
 for(const path of f.next.content.keys())assert(f.requests.includes('chrome-extension://test/'+path));
 assert.equal(f.requests.filter(url=>url.includes('/assets/121')).length,1);
 assert.equal(f.requests.filter(url=>url.includes('/tags/')).length,0);
});
test('an already updated selected folder needs a matching probe when Chrome serves an older manifest',async()=>{
 for(const wrong of [false,true]){
  const f=await fixture();
  for(const [name,data] of f.next.content)f.d.data.set(name,data);
  const get=f.c.fetch;
  f.c.fetch=(url,options)=>url.endsWith('/manifest.json')?new Response(f.old.content.get('manifest.json')):get(url,options);
  f.wrongFolder=wrong;
  assert.equal(await f.run(),wrong?'folder':'installed');
  assert.equal(f.closed,wrong?0:1);
  assert.equal(f.d.writes.length,1);assert.match(f.d.writes[0],/^fel-good-.*\.txt$/);
  assert.deepEqual(f.d.data,f.next.content);
 }
});
test('a newer version label alone cannot authorize a reload, overwrite local edits or bypass the ZIP digest',async()=>{
 for(const scenario of ['partial','modified','missing','icon','digest','changed','permission']){
  const f=await fixture();
  for(const [name,data] of f.next.content)f.d.data.set(name,data);
  if(scenario==='partial')f.d.data.set('src/background/worker.js',f.old.content.get('src/background/worker.js'));
  if(scenario==='modified')f.d.data.set('src/popup/panel.html',bytes('local edits'));
  if(scenario==='missing')f.d.data.delete('src/popup/panel.html');
  if(scenario==='icon')f.d.data.set('assets/icone.png',new Uint8Array([0,2,9]));
  if(scenario==='digest')f.next.archive[4]^=1;
  if(scenario==='permission')f.c.chrome.permissions.contains=async()=>false;
  const prior=new Map(f.d.data);
  const status=await f.run(scenario==='changed'?'1.3':'1.2.1');
  assert.equal(status,({digest:'invalid',changed:'changed',permission:'access'})[scenario]||'modified',scenario);
  assert.equal(f.closed,0);assert.deepEqual(f.d.data,prior);
  assert(f.d.writes.every(path=>/^fel-good-.*\.txt$/.test(path)));
 }
});
test('a normal update requests the folder only when needed and waits for a valid grant',async()=>{
 const f=await fixture();
 f.c.updateFolder=async()=>null;
 assert.equal(await f.run(),'select');
 f.d.root.queryPermission=async()=> 'prompt';
 f.c.updateFolder=async()=>f.d.root;
 assert.equal(await f.run(),'select');
 assert.equal(f.closed,0);assert.deepEqual(f.d.writes,[]);
 assert(!f.requests.some(url=>url.startsWith('https:')));
 f.d.root.queryPermission=async()=> 'granted';
 assert.equal(await f.run(),'installed');assert.equal(f.closed,1);
});
test('setup skips the picker for a verified staged update and distinguishes a missing grant from a wrong folder',async()=>{
 const ui=source('install-page');
 for(const status of ['installed','select','folder','modified']){
  const nodes={message:{dataset:{},setAttribute(){}},'next-step':{}};
  let reads=0,closed=0,answer=status;
  const c=vm.createContext({
   document:{getElementById:id=>nodes[id]},window:{close(){closed++}},setTimeout:f=>f(),t:k=>k,
   chrome:{permissions:{contains:async()=>true},runtime:{sendMessage:async()=>({status:answer})}},
   updateFolder:async()=>{
    reads++;
    return {queryPermission:async()=>status==='select'?'prompt':'granted',
     requestPermission:async()=>{answer='installed';return 'granted'}};
   },updateAccess:{}
  });
  vm.runInContext(ui.slice(0,ui.indexOf('async function openInstaller'))+"\nrequest={version:'1.2.1'}",c);
  await c.prepare();
  assert.equal(nodes.message.dataset.state,{installed:'installed',select:'installFolder',folder:'installWrong',modified:'installModified'}[status]);
  assert.equal(reads,['select','folder'].includes(status)?1:0);
  assert.equal(closed,status==='installed'?1:0);
  if(status==='select'){
   assert.equal(nodes['next-step'].textContent,'installAllow');
   await nodes['next-step'].onclick();assert.equal(nodes.message.dataset.state,'installed');assert.equal(closed,1);
  }
 }
});
test('wrong directory, modified code, denied access, stale release and new required permissions cannot install',async()=>{
 for(const scenario of ['folder','modified','access','changed','manual']){
  const f=await fixture();
  if(scenario==='folder')f.wrongFolder=true;
  if(scenario==='modified')f.d.data.set('src/background/worker.js',bytes('local edits'));
  if(scenario==='access')f.c.chrome.permissions.contains=async()=>false;
  if(scenario==='manual')f.c.chrome.runtime.getManifest=()=>({...manifest('1.2'),permissions:[]});
  const prior=new Map(f.d.data);
  assert.equal(await f.run(scenario==='changed'?'1.3':'1.2.1'),scenario);
  assert.equal(f.closed,0);assert.deepEqual(f.d.data,prior);
 }
});
test('asset tampering, foreign redirects and missing GitHub digests are rejected before touching disk',async()=>{
 for(const scenario of ['content','digest','url']){
  const f=await fixture();
  if(scenario==='content')f.next.archive[5]^=1;
  if(scenario==='digest')delete f.next.metadata.assets[0].digest;
  if(scenario==='url')f.redirect='https://example.com/fake.zip';
  assert.equal(await f.run(),'invalid');assert.equal(f.closed,0);assert.deepEqual(f.d.writes,[]);
 }
});
test('a failed manifest write restores previous files and does not reload',async()=>{
 const f=await fixture();f.d.fail='manifest.json';
 assert.equal(await f.run(),'write');assert.deepEqual(f.d.data,f.old.content);assert.equal(f.closed,0);
});
test('rollback deletes only new files and detects intervening local edits',async()=>{
 const c=sandbox(),old=files('1.2'),next=files('1.3'),d=disk(new Map(old));
 next.set('src/added.js',bytes('extra'));
 let plan=await c.prepareFiles(d.root,old,next);
 d.fail='manifest.json';
 await assert.rejects(c.applyFiles(d.root,plan),/write/);assert.deepEqual(d.data,old);
 plan=await c.prepareFiles(d.root,old,next);
 d.data.set('src/popup/panel.html',bytes('user'));
 await assert.rejects(c.applyFiles(d.root,plan),/modified/);
 assert.deepEqual(d.data.get('src/popup/panel.html'),bytes('user'));assert(!d.data.has('src/added.js'));
});
test('a GitHub rate limit stops the install before any file is written',async()=>{
 const f=await fixture(),get=f.c.fetch;
 f.c.fetch=(url,options)=>url.includes('/assets/')?new Response('',{status:403}):get(url,options);
 assert.equal(await f.run(),'error');assert.equal(f.closed,0);assert.deepEqual(f.d.writes,[]);
});
test('a closed setup page does not prevent a reload after the manifest is committed',async()=>{
 const f=await fixture();
 await f.c.runInstaller('1.2.1',()=>{throw Error('Port closed')});
 assert.equal(f.closed,1);
 assert.deepEqual(f.d.data,f.next.content);
 assert.equal(f.requests.filter(url=>url.includes('/tags/')).length,1);
});
test('only the updater page can request an install, and an active scan or install blocks a second one',async()=>{
 const event={addListener(){}};
 let receive,runs=0;
 const c=vm.createContext({URL,AbortController,importScripts(){},chrome:{
  storage:{local:{onChanged:event},session:{onChanged:event}},tabs:{},alarms:{onAlarm:event},
  runtime:{getURL:p=>'chrome-extension://test/'+p,onStartup:event,onInstalled:event,onMessage:{addListener:f=>receive=f}}
 }});
 for(const file of ['config','update-folder','worker'])vm.runInContext(source(file),c);
 c.runInstaller=async()=>{runs++};
 const url=c.chrome.runtime.getURL('src/popup/install.html');
 const invoke=from=>receive({installRelease:'1.2.1'},{url:from},result=>assert.equal(result.status,'busy'));
 invoke('https://example.org/');invoke(c.chrome.runtime.getURL('src/popup/panel.html'));
 vm.runInContext('busy=true',c);invoke(url);
 vm.runInContext('busy=false',c);
 assert.equal(runs,0);assert.equal(invoke(url),true);invoke(url);assert.equal(runs,1);
});
