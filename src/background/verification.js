// Build-specific acknowledgement for the maintainer's real-account smoke test.
// This is a local release checklist, not a store signature or a remote log.
const verificationFiles=['manifest.json','src/config.js','src/claims.js','src/epic-region.js',
 'src/stores/engine.js','src/stores/stores.js','src/stores/extras.js','src/background/discovery.js',
 'src/background/silent.js','src/background/worker.js','src/background/verification.js',
 'src/background/wheel.js','src/background/indie-keys.js','src/background/itch.js','src/background/itch-scan.js','src/background/allkeyshop.js','src/background/access.js'];
async function claimFingerprint(read){
 const parts=await Promise.all(verificationFiles.map(async path=>{
  const text=await read(path);
  return path+'\0'+(path==='manifest.json'?JSON.stringify(JSON.parse(text)):text.replaceAll('\r\n','\n'));
 }));
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(parts.join('\0')));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
async function recordVerification(shop){
 const version=chrome.runtime.getManifest().version;
 const kind=({'Steam':'steam','Epic Games':'epic','IndieGala':'indiegala','GOG':'gog','Prime Gaming':'prime','itch.io':'itch'})[shop];
 if(!kind)return;
 const fingerprint=await claimFingerprint(async path=>{
  const response=await fetch(chrome.runtime.getURL(path),{cache:'no-store'});
  if(!response.ok)throw Error('Missing release file');
  return response.text();
 });
 await local.set({verifiedClaim:version+' '+kind+' '+fingerprint});
}
