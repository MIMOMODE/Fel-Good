const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const script=require('./source.cjs');
const chrome={version:'1.9',background:{service_worker:'worker.js'}};
const firefox={version:'1.9',background:{scripts:['worker.js']}};
const ctx=vm.createContext({AbortSignal});
vm.runInContext(script('updates'),ctx);
function release(tag='v1.10'){
 return {tag_name:tag,draft:false,prerelease:false,assets:['chrome','firefox'].map(platform=>{
  const name='Fel-Good-'+platform+'.zip';
  return {name,size:1024,state:'uploaded',browser_download_url:'https://github.com/MIMOMODE/Fel-Good/releases/download/'+tag+'/'+name};
 })};
}
test('compare version components and select the archive for the current browser',()=>{
 const r=release();
 assert.equal(ctx.checkRelease(r,chrome).download,r.assets[0].browser_download_url);
 assert.equal(ctx.checkRelease(r,firefox).download,r.assets[1].browser_download_url);
 for(const v of ['v1.9.0','v1.9','v1.0.2','v0.99'])assert.equal(ctx.checkRelease(release(v),chrome).status,'current');
 assert.equal(ctx.checkRelease(release('v1.9.0.1'),chrome).status,'available');
});
test('reject malformed tags, previews and unexpected download locations',()=>{
 for(const tag of ['v1.10-beta','v1.10/a','v1.010','v1.65536','v1.10?foo','v1.2.3.4.5'])assert.throws(()=>ctx.checkRelease(release(tag),chrome));
 for(const patch of [{prerelease:true},{draft:true},{assets:[]}])assert.throws(()=>ctx.checkRelease({...release(),...patch},chrome));
 const r=release();
 r.assets[0].browser_download_url='https://example.org/'+r.assets[0].name;
 assert.throws(()=>ctx.checkRelease(r,chrome));
});
test('release checks omit credentials and distinguish errors from an empty release list',async()=>{
 ctx.fetch=async(url,options)=>{
  assert.equal(url,'https://api.github.com/repos/MIMOMODE/Fel-Good/releases/latest');
  assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
  return {ok:true,json:async()=>release()};
 };
 assert.equal((await ctx.findUpdate(chrome)).status,'available');
 ctx.fetch=async()=>({status:404});
 assert.equal((await ctx.findUpdate(chrome)).status,'missing');
 ctx.fetch=async()=>({status:403,ok:false});
 await assert.rejects(ctx.findUpdate(chrome));
});
