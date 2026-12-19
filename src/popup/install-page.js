// Keep user gestures for the two browser prompts. A popup would close during
// authorization, so setup runs in a tab and the worker owns the actual writes.
const el=id=>document.getElementById(id);
let request,working=false;
function show(key,button,action){
 const message=el('message'),next=el('next-step');
 message.textContent=t(key);
 message.dataset.state=key;
 message.setAttribute('aria-busy',key==='installRunning');
 next.hidden=!button;
 next.disabled=false;
 next.textContent=button?t(button):'';
 next.onclick=action?async()=>{
  next.disabled=true;
  try{await action()}catch{show('installFailed','healthRetry',prepare)}
 }:null;
}
async function selectFolder(){
 let root;
 try{root=await showDirectoryPicker({mode:'readwrite',id:'fel-good'})}
 catch{return show('installFolder','installChoose',selectFolder)}
 await updateFolder(root);
 await prepare();
}
async function authorize(){
 const ok=await chrome.permissions.request(updateAccess);
 if(ok)return prepare();
 show('installAccess','installAllow',authorize);
}
async function askForFolder(wrong){
 const folder=await updateFolder();
 if(!folder)return show('installFolder','installChoose',selectFolder);
 const options={mode:'readwrite'};
 const permission=await folder.queryPermission(options);
 if(permission==='prompt')return show('installFolder','installAllow',async()=>{
  if(await folder.requestPermission(options)==='granted')return prepare();
  show('installFolder','installChoose',selectFolder);
 });
 show(wrong&&permission==='granted'?'installWrong':'installFolder','installChoose',selectFolder);
}
async function prepare(){
 if(working)return;
 if(!await chrome.permissions.contains(updateAccess))return show('installAccess','installAllow',authorize);
 working=true;
 show('installRunning');
 try{
  const result=await chrome.runtime.sendMessage({installRelease:request.version});
  switch(result?.status){
   case 'installed':
    show('installed');
    setTimeout(()=>window.close(),600);
    return;
   case 'select':return await askForFolder(false);
   case 'folder':return await askForFolder(true);
   case 'access':return show('installAccess','installAllow',authorize);
   case 'busy':return show('claimNowButtonBusy','healthRetry',prepare);
   case 'modified':return show('installModified','installChoose',selectFolder);
   case 'manual':return show('installManual');
   case 'changed':return show('installChanged');
   case 'repair':return show('installRepair');
   case 'invalid':return show('installInvalid','healthRetry',prepare);
   default:return show('installFailed','healthRetry',prepare);
  }
 }finally{working=false}
}
async function openInstaller(){
 const prefs=await chrome.storage.local.get({language:'fr',theme:'dark'});
 setDocumentLanguage(prefs.language);
 document.body.dataset.theme=prefs.theme;
 el('title').textContent=t('updateTitle');
 document.title='Fel Good · '+t('updateTitle');
 el('close-tab').textContent=t('dialogClose');
 el('close-tab').onclick=()=>window.close();
 const manifest=chrome.runtime.getManifest();
 el('versions').textContent='v'+manifest.version;
 request=(await chrome.storage.session.get('updateRequest')).updateRequest;
 const age=Date.now()-request?.time;
 if(!request||!numericVersion(request.version)||location.hash!=='#'+request.ticket||!(age>=0&&age<120000))return show('installChanged');
 await chrome.storage.session.remove('updateRequest');
 history.replaceState(null,'',location.pathname);
 el('release').href=releasesURL+'/tag/v'+request.version;
 el('zip').href=releasesURL+'/download/v'+request.version+'/Fel-Good-chrome.zip';
 el('zip').textContent=t('updateDownload')+' ZIP';
 el('zip').hidden=false;
 el('versions').textContent+='  →  v'+request.version;
 await prepare();
}
openInstaller().catch(()=>show('installFailed'));
