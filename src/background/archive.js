// Strict reader for the small, single-disk ZIP files produced by release.yml.
// The entire archive is authenticated against GitHub's asset digest first.
const zipLimit=8*1024*1024;
function requireRelease(ok,reason='invalid'){
 if(!ok)throw new Error(reason);
}
function allowedFile(name){
 return /^(?:manifest\.json|LICENSE|NOTICE\.txt|docs\/LISEZ-MOI\.txt|assets\/[a-zA-Z0-9_-]+\.(?:svg|png)|src\/(?:(?:background|stores|popup)\/)?[a-zA-Z0-9_-]+\.(?:js|css|html))$/.test(name)&&
  !/(?:^|\/)(?:con|aux|nul|prn|com[1-9]|lpt[1-9])\./i.test(name);
}
function strictText(bytes){
 return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}
async function inflateFile(data,length){
 const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
 const result=new Uint8Array(length);
 let offset=0;
 try{
  for(;;){
   const {value,done}=await reader.read();
   if(done)break;
   requireRelease(value.length<=length-offset);
   result.set(value,offset);offset+=value.length;
  }
 }finally{await reader.cancel().catch(()=>{})}
 requireRelease(offset===length);
 return result;
}
async function unpackRelease(buffer){
 const view=new DataView(buffer),size=view.byteLength;
 const u16=p=>view.getUint16(p,true),u32=p=>view.getUint32(p,true);
 const end=size-22;
 requireRelease(size>=22&&size<=zipLimit&&u32(end)===0x06054b50&&u16(end+20)===0&&u32(end+4)===0);
 const count=u16(end+10),start=u32(end+16);
 requireRelease(count>0&&count<=256&&count===u16(end+8)&&start+u32(end+12)===end);
 const files=new Map(),seen=new Set();
 let p=start,total=0;
 for(let i=0;i<count;i++){
  requireRelease(p+46<=end&&u32(p)===0x02014b50);
  const flags=u16(p+8),method=u16(p+10),packed=u32(p+20),length=u32(p+24);
  const n=u16(p+28),pos=u32(p+42),kind=(u32(p+38)>>>16)&0xf000;
  requireRelease(!(flags&~0x806)&&[0,8].includes(method)&&n>0&&n<180&&u16(p+34)===0);
  requireRelease(pos+30+n<=start&&u32(pos)===0x04034b50&&u16(pos+6)===flags&&u16(pos+8)===method);
  requireRelease(u32(pos+14)===u32(p+16)&&u32(pos+18)===packed&&u32(pos+22)===length&&u16(pos+26)===n);
  const name=strictText(new Uint8Array(buffer,p+46,n));
  requireRelease(name===strictText(new Uint8Array(buffer,pos+30,n))&&!seen.has(name.toLowerCase()));
  seen.add(name.toLowerCase());
  const offset=pos+30+n+u16(pos+28);
  requireRelease(offset+packed<=start);
  p+=46+n+u16(p+30)+u16(p+32);
  if(name.endsWith('/')){
   requireRelease(/^(?:assets|docs|src(?:\/(?:background|stores|popup))?)\/$/.test(name)&&!length&&!packed&&(!kind||kind===0x4000));
   continue;
  }
  requireRelease(allowedFile(name)&&(!kind||kind===0x8000)&&length>0&&length<=4*1024*1024);
  total+=length;
  requireRelease(total<=16*1024*1024);
  const data=new Uint8Array(buffer,offset,packed);
  const bytes=method===8?await inflateFile(data,length):data;
  requireRelease(bytes.length===length);
  files.set(name,bytes);
 }
 requireRelease(p===end&&files.has('manifest.json')&&files.has('src/background/worker.js')&&files.has('src/popup/panel.html'));
 return files;
}
function validatePackage(files,version,current){
 const m=JSON.parse(strictText(files.get('manifest.json')));
 requireRelease(m.version===version&&m.name==='Fel Good'&&m.manifest_version===3&&
  m.background?.service_worker==='src/background/worker.js'&&m.action?.default_popup==='src/popup/panel.html'&&
  m.homepage_url==='https://github.com/MIMOMODE/Fel-Good'&&!m.update_url&&!m.key&&!m.externally_connectable&&!m.content_scripts);
 for(const key of ['permissions','host_permissions']){
  requireRelease(Array.isArray(m[key])&&m[key].every(p=>current[key]?.includes(p)),'manual');
 }
 return files;
}
async function fetchAsset(asset){
 const url='https://api.github.com/repos/MIMOMODE/Fel-Good/releases/assets/'+asset.id;
 const response=await fetch(url,{headers:{Accept:'application/octet-stream'},credentials:'omit',referrerPolicy:'no-referrer',
  cache:'no-store',signal:AbortSignal.timeout(18000)});
 requireRelease(response.ok,'error');
 requireRelease(response.status===200&&(response.url===url||
  response.url.startsWith('https://release-assets.githubusercontent.com/github-production-release-asset/1493770259/')));
 const data=new Uint8Array(asset.size),reader=response.body.getReader();
 let offset=0;
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   requireRelease(offset+value.length<=asset.size);
   data.set(value,offset);offset+=value.length;
  }
 }finally{await reader.cancel().catch(()=>{})}
 requireRelease(offset===asset.size);
 const hash=await crypto.subtle.digest('SHA-256',data);
 const hex=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
 requireRelease('sha256:'+hex===asset.digest);
 return unpackRelease(data.buffer);
}
async function downloadPackage(version,manifest,release){
 requireRelease(numericVersion(version));
 const tag='v'+version;
 if(!release){
  const response=await fetch('https://api.github.com/repos/MIMOMODE/Fel-Good/releases/tags/'+tag,{
   credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)
  });
  requireRelease(response.ok,'error');
  release=await response.json();
 }
 requireRelease(release.tag_name===tag&&release.draft===false&&release.prerelease===false);
 const name='Fel-Good-chrome.zip';
 const assets=release.assets?.filter(a=>a.name===name);
 requireRelease(assets?.length===1);
 const asset=assets[0];
 requireRelease(asset.state==='uploaded'&&asset.browser_download_url===releasesURL+'/download/'+tag+'/'+name&&
  Number.isSafeInteger(asset.id)&&asset.id>0&&Number.isSafeInteger(asset.size)&&asset.size>0&&asset.size<=zipLimit&&
  /^sha256:[a-f0-9]{64}$/.test(asset.digest));
 return validatePackage(await fetchAsset(asset),version,manifest);
}
