const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const script=require('./source.cjs');
test('compatibility checker handles empty promotions, store changes, blocks and network failures separately',async()=>{
 const {probes,inspect}=await import('../scripts/check-stores.mjs');
 const get=body=>async(url,options)=>{
  assert(url.startsWith('https://'));assert(!url.includes('giveaway/claim'));
  assert.equal(options.method,'GET');assert.equal(options.credentials,'omit');
  assert.equal(options.redirect,'manual');assert(!options.body);
  return new Response(body);
 };
 const steam=probes.find(([name])=>name==='Steam search');
 assert.equal((await inspect(steam,get('{"items":[]}'))).state,'ok');
 assert.equal((await inspect(steam,get('{"games":[]}'))).state,'changed');
 assert.equal((await inspect(steam,get('not JSON'))).state,'changed');
 for(const probe of probes){
  assert.equal((await inspect(probe,get('<title>Just a moment...</title>'))).state,'unavailable');
  assert.equal((await inspect(probe,async()=>{throw Error('not connected')})).state,'unavailable');
  for(const status of [302,403,429,500])assert.equal((await inspect(probe,async()=>new Response('',{status}))).state,'unavailable');
 }
 const epic=probes.find(([name])=>name==='Epic FR');
 assert.equal((await inspect(epic,get('{"data":{"Catalog":{"searchStore":{"elements":[]}}}}'))).state,'ok');
 assert.equal((await inspect(epic,get('{}'))).state,'changed');
});
test('verification is build-specific, tolerates line endings and uses only extension resources',async()=>{
 const {checkReceipt}=await import('../scripts/verify-release.mjs');
 const {version}=require('../manifest.json');
 let saved,modified=false;
 const ctx=vm.createContext({crypto,TextEncoder,chrome:{runtime:{getManifest:()=>({version}),getURL:file=>'chrome-extension://local/'+file}},
  local:{set:async data=>{saved=data.verifiedClaim}},
  fetch:async url=>{
   assert.match(url,/^chrome-extension:\/\/local\/(?:manifest\.json|src\/[\w/-]+\.js)$/);
   const filename=new URL(url).pathname.slice(1);
   const source=fs.readFileSync(filename,'utf8').replace(/\r?\n/g,'\r\n');
   return new Response(source+(modified&&filename.endsWith('silent.js')?'\n// changed':''));
  }});
 vm.runInContext(script('verification'),ctx);
 await ctx.recordVerification('Unknown');assert.equal(saved,undefined);
 await ctx.recordVerification('Steam');
 assert.equal(saved.split(' ')[1],'steam');
 assert(await checkReceipt(saved));assert(!await checkReceipt(''));assert(!await checkReceipt(saved+' unexpected'));
 assert(!await checkReceipt(saved.replace(version,'0.0.0')));
 await ctx.recordVerification('Epic Games');assert(await checkReceipt(saved));
 modified=true;await ctx.recordVerification('Steam');assert(!await checkReceipt(saved));
});
test('all four browser packages resolve their scripts and managed builds omit the updater',t=>{
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'fel-good-build-'));
 t.after(()=>{
  const target=path.resolve(dir);
  assert.equal(path.dirname(target),path.resolve(require('node:os').tmpdir()));
  assert(path.basename(target).startsWith('fel-good-build-'));
  fs.rmSync(target,{recursive:true,force:true});
 });
 execFileSync(process.execPath,['scripts/build.mjs',dir,'--stores']);
 for(const name of ['chrome','firefox','chrome-store','firefox-store']){
  const dest=path.join(dir,name),read=file=>fs.readFileSync(path.join(dest,file),'utf8');
  const manifest=JSON.parse(read('manifest.json')),firefox=name.startsWith('firefox'),managed=name.endsWith('-store');
  assert.equal(manifest.version,require('../manifest.json').version);
  const html=read('src/popup/panel.html'),worker=read('src/background/worker.js');
  if(firefox){
   assert(manifest.browser_specific_settings.gecko.data_collection_permissions.optional.includes('personallyIdentifyingInfo'));
   for(const file of manifest.background.scripts)assert(read(file));
   assert(!worker.includes('importScripts('));assert(worker.includes('browser.notifications'));
   const event={addListener(){}};
   const browser={runtime:{getBrowserInfo(){},onMessage:event,onInstalled:event,onStartup:event},permissions:{onAdded:event,onRemoved:event},
    storage:{local:{onChanged:event},session:{onChanged:event}},alarms:{onAlarm:event},tabs:{}};
   const context=vm.createContext({browser,URL,AbortController,AbortSignal});
   for(const file of manifest.background.scripts)vm.runInContext(read(file),context,{filename:file});
   assert.deepEqual([...context.accessFor('Legacy').data_collection],['personallyIdentifyingInfo']);
   assert.equal(context.accessFor('Mobile').data_collection,undefined);
  }else{
   assert.equal(manifest.background.service_worker,'src/background/worker.js');
   for(const [,file] of worker.match(/^importScripts\((.*)\);/m)[1].matchAll(/'([^']+)'/g))assert(read(path.join('src/background',file)));
  }
  for(const [,file] of html.matchAll(/<script src="([^"]+)"/g))assert(read(path.join('src/popup',file)));
  for(const file of fs.readdirSync(dest,{recursive:true}).filter(f=>f.endsWith('.html'))){
   for(const [,asset] of read(file).matchAll(/<(?:script|link|img)\b[^>]*\b(?:src|href)="([^"]+)"/gi)){
    if(!asset.startsWith('https://'))assert(fs.existsSync(path.join(dest,path.dirname(file),asset)),name+' '+file+' '+asset);
   }
  }
  for(const file of fs.readdirSync(dest,{recursive:true}).filter(f=>f.endsWith('.js')))new vm.Script(read(file),{filename:file});
  assert.equal(html.includes('id="update"'),!managed);
  assert.equal(fs.existsSync(path.join(dest,'src/popup/updates.js')),!managed);
  if(managed){
   assert(!/^bindUpdates\(\);/m.test(read('src/popup/options.js')));
   assert(!html.includes('id="update-dialog"'));
   assert(!manifest.optional_host_permissions.some(p=>p.includes('github')));
   assert(!manifest.content_security_policy.extension_pages.includes('github'));
   assert(!/installRelease|updateFolder|runInstaller/.test(worker));
  }
 }
});
