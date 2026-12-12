// A directory handle is a browser-granted capability. It cannot be placed in
// chrome.storage or passed in a JSON message. Keep it local to this extension.
const updateAccess={origins:['https://api.github.com/*','https://release-assets.githubusercontent.com/*']};
const updatePage='src/popup/install.html';
async function updateFolder(value){
 const write=value!==undefined;
 const db=await new Promise((resolve,reject)=>{
  const open=indexedDB.open('fel-good-update',1);
  open.onupgradeneeded=()=>open.result.createObjectStore('handles');
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>resolve(open.result);
 });
 try{
  return await new Promise((resolve,reject)=>{
   const tx=db.transaction('handles',write?'readwrite':'readonly');
   const store=tx.objectStore('handles');
   const request=!write?store.get('installation'):value===null?store.clear():store.put(value,'installation');
   tx.oncomplete=()=>resolve(request.result);
   tx.onabort=()=>reject(tx.error);
  });
 }finally{db.close()}
}
