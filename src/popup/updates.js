// The initial check is anonymous. Chrome asks for file and download access
// in a stable extension page only when a newer release exists.
const releasesURL='https://github.com/MIMOMODE/Fel-Good/releases';
const latestRelease='https://api.github.com/repos/MIMOMODE/Fel-Good/releases/latest';

function numericVersion(text){
 if(typeof text!=='string'||!/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){1,3}$/.test(text))return null;
 const parts=text.split('.').map(Number);
 if(parts.some(n=>n>65535))return null;
 while(parts.length<4)parts.push(0);
 return parts;
}

function checkRelease(release,manifest){
 if(!release||release.draft!==false||release.prerelease!==false)throw Error('Not a stable release');
 const tag=release.tag_name;
 const version=typeof tag==='string'&&tag.startsWith('v')?tag.slice(1):null;
 const remote=numericVersion(version);
 const local=numericVersion(manifest.version);
 if(!remote||!local)throw Error('Unexpected version');
 const index=remote.findIndex((number,i)=>number!==local[i]);
 if(index===-1||remote[index]<local[index])return {status:'current'};
 const platform=manifest.background.service_worker?'chrome':'firefox';
 const file='Fel-Good-'+platform+'.zip';
 const download=releasesURL+'/download/'+tag+'/'+file;
 const asset=release.assets?.find(item=>item.name===file&&item.state==='uploaded'&&item.size>0);
 if(!asset||asset.browser_download_url!==download)throw Error('Browser package missing');
 return {status:'available',version,download,notes:releasesURL+'/tag/'+tag};
}

async function findUpdate(manifest){
 const response=await fetch(latestRelease,{
  credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',
  signal:AbortSignal.timeout(12000),headers:{Accept:'application/vnd.github+json'}
 });
 if(response.status===404)return {status:'missing'};
 if(!response.ok)throw Error('GitHub unavailable');
 const release=await response.json();
 return {...checkRelease(release,manifest),release};
}

function bindUpdates(){
 const dialog=$('#update-dialog'),action=$('#update-action'),retry=$('#update-retry');
 const status=$('#update-status'),repo=$('#repository');
 let checking=false;
 function display({status:state,version,download,notes}){
  const keys={check:'updateCheck',current:'updateCurrent',missing:'updateMissing',available:'updateAvailable',error:'updateNetwork'};
  status.dataset.result=state;
  status.textContent=t(keys[state],{VERSION:version});
  status.setAttribute('aria-busy',String(state==='check'));
  repo.href=notes||releasesURL;
  action.hidden=!download;
  if(download)action.href=download;
  else action.removeAttribute('href');
  $('#update-help').hidden=!download;
  retry.hidden=state!=='error'&&state!=='missing';
 }
 async function check(){
  if(!dialog.open)dialog.showModal();
  if(checking)return;
  checking=true;
  const manifest=chrome.runtime.getManifest();
  $('#update-version').textContent='Fel Good '+manifest.version;
  display({status:'check'});
  try{
   const info=await findUpdate(manifest);
   if(info.status==='available'&&manifest.background.service_worker&&!manifest.update_url&&
      typeof showDirectoryPicker==='function'&&typeof DecompressionStream==='function'){
    const ticket=crypto.randomUUID();
    await chrome.storage.session.set({updateRequest:{ticket,version:info.version,time:Date.now()}});
    await chrome.tabs.create({url:chrome.runtime.getURL('src/popup/install.html')+'#'+ticket});
    dialog.close();
   }else display(info);
  }catch{display({status:'error'})}
  finally{checking=false}
 }
 $('#update').onclick=retry.onclick=check;
 $('#update-close').onclick=()=>dialog.close();
}
