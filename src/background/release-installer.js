// Chrome unpacked releases. Keep this path distinct from both 1.2.4 installers.
function sameContent(first,second){
 return first.length===second.length&&first.every((b,i)=>b===second[i]);
}
function matchesRelease(name,local,official){
 return sameContent(local,official)||(!name.endsWith('.png')&&
  strictText(local).replaceAll('\r\n','\n')===strictText(official).replaceAll('\r\n','\n'));
}
async function releaseFile(root,name,create=false){
 requireRelease(allowedFile(name));
 const parts=name.split('/'),file=parts.pop();
 let folder=root;
 for(const part of parts)folder=await folder.getDirectoryHandle(part,{create});
 return {folder,file,handle:await folder.getFileHandle(file,{create})};
}
async function diskBytes(root,name){
 try{
  const {handle}=await releaseFile(root,name);
  const file=await handle.getFile();
  requireRelease(file.size<=zipLimit,'modified');
  return new Uint8Array(await file.arrayBuffer());
 }catch(error){
  if(error.name==='NotFoundError')return null;
  throw error;
 }
}
// An unpacked extension can change on disk while getManifest() still reports
// the version in memory. Read the extension's own resources without a picker.
async function loadedBytes(name){
 requireRelease(allowedFile(name));
 try{
  const response=await fetch(chrome.runtime.getURL(name),{cache:'no-store',signal:AbortSignal.timeout(4000)});
  if(!response.ok)return null;
  const data=new Uint8Array(await response.arrayBuffer());
  return data.length<=zipLimit?data:null;
 }catch{return null}
}
async function matchesPackage(files,read){
 for(const [name,target] of files){
  const bytes=await read(name);
  if(!bytes||!matchesRelease(name,bytes,target))return false;
 }
 return true;
}
async function authorizedFolder(){
 const root=await updateFolder();
 requireRelease(root?.kind==='directory'&&await root.queryPermission({mode:'readwrite'})==='granted','select');
 return root;
}
async function writeFile(handle,bytes){
 const stream=await handle.createWritable();
 try{
  await stream.write(bytes);
  await stream.close();
 }catch(error){
  await stream.abort().catch(()=>{});
  throw error;
 }
}
// Verify the selected folder is the actual unpacked extension, even if the
// user has two copies with matching versions. The probe contains no code.
async function verifyLoadedFolder(root){
 const id=crypto.randomUUID();
 const name='fel-good-'+id+'.txt';
 const handle=await root.getFileHandle(name,{create:true});
 try{
  await writeFile(handle,new TextEncoder().encode(id));
  const response=await fetch(chrome.runtime.getURL(name),{cache:'no-store',signal:AbortSignal.timeout(4000)});
  requireRelease(response.ok&&await response.text()===id,'folder');
 }catch{throw Error('folder')}
 finally{await root.removeEntry(name)}
}
async function prepareFiles(root,before,after){
 const plan=[];
 for(const [name,target] of after){
  const bytes=await diskBytes(root,name);
  const original=before.get(name);
  if(name==='manifest.json')requireRelease(bytes&&matchesRelease(name,bytes,original),'folder');
  if(bytes&&sameContent(bytes,target))continue;
  // A locally changed file or a conflicting new filename always wins.
  requireRelease(original?bytes&&matchesRelease(name,bytes,original):!bytes,'modified');
  if(!original||!sameContent(original,target))plan.push({name,bytes,target});
 }
 // Keep unrelated files (including development files) untouched. The manifest
 // commits the version only after every other file has been read back.
 plan.sort((a,b)=>Number(a.name==='manifest.json')-Number(b.name==='manifest.json'));
 requireRelease(plan.at(-1)?.name==='manifest.json','folder');
 return plan;
}
async function applyFiles(root,plan){
 const changed=[];
 try{
  for(const item of plan){
   const {name,bytes,target}=item;
   const current=await diskBytes(root,name);
   requireRelease(bytes?current&&sameContent(bytes,current):!current,'modified');
   const {handle}=await releaseFile(root,name,true);
   changed.push(item);
   await writeFile(handle,target);
   requireRelease(sameContent(await diskBytes(root,name),target),'write');
  }
 }catch(error){
  let restored=true;
  for(const {name,bytes,target} of changed.reverse()){
   try{
    const current=await diskBytes(root,name);
    if(bytes&&current&&sameContent(bytes,current))continue;
    if(!bytes&&!current)continue;
    // Only undo our own writes. Never delete a file edited by another process.
    requireRelease(current&&(sameContent(current,target)||!bytes&&current.length===0));
    const {handle,folder,file}=await releaseFile(root,name);
    if(bytes)await writeFile(handle,bytes);
    else await folder.removeEntry(file);
   }catch{restored=false}
  }
  if(!restored)throw Error('repair');
  throw Error(error.message==='modified'?'modified':'write');
 }
}
async function installRelease(expected){
 const manifest=chrome.runtime.getManifest();
 requireRelease(manifest.background?.service_worker&&!manifest.update_url,'manual');
 requireRelease(await chrome.permissions.contains(updateAccess),'access');
 // A version match is only a hint. Reload without writing only after every
 // file matches the authenticated target, including the manifest and icons.
 let staged=false;
 try{
  const bytes=await loadedBytes('manifest.json');
  staged=!!bytes&&JSON.parse(strictText(bytes)).version===expected;
 }catch{/* Use the selected folder if Chrome cannot serve its manifest. */}
 let root=staged?null:await authorizedFolder();
 const latest=await findUpdate(manifest);
 requireRelease(latest.status==='available'&&latest.version===expected,'changed');
 const after=await downloadPackage(latest.version,manifest,latest.release);
 if(staged&&await matchesPackage(after,loadedBytes))return latest.version;
 root??=await authorizedFolder();
 const installed=await diskBytes(root,'manifest.json');
 requireRelease(installed,'folder');
 if(matchesRelease('manifest.json',installed,after.get('manifest.json'))){
  // The picker can also point at a second copy with the very same files.
  await verifyLoadedFolder(root);
  requireRelease(await matchesPackage(after,name=>diskBytes(root,name)),'modified');
  return latest.version;
 }
 const before=await downloadPackage(manifest.version,manifest);
 const plan=await prepareFiles(root,before,after);
 await verifyLoadedFolder(root);
 await applyFiles(root,plan);
 return latest.version;
}
async function runInstaller(version,reply){
 let installed;
 try{
  installed=await installRelease(version);
 }catch(error){
  installing=false;
  const allowed=['manual','access','select','folder','changed','modified','write','repair','invalid'];
  return reply({status:allowed.includes(error.message)?error.message:'error'});
 }
 // Closing the setup tab during a write must not cancel the reload.
 setTimeout(()=>chrome.runtime.reload(),800);
 try{reply({status:'installed',version:installed})}catch{}
}
