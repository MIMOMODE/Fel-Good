// Package the runtime files only. Run from any working directory with Node 22+.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.resolve(process.argv[2]||path.join(root,'dist'));
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const runtime=['LICENSE','NOTICE.txt','docs/LISEZ-MOI.txt'];
for(const dir of ['src','assets']){
 for(const entry of fs.readdirSync(path.join(root,dir),{recursive:true})){
  if(/\.(js|html|css|svg|png)$/.test(entry))runtime.push(dir+'/'+entry.replaceAll('\\','/'));
 }
}

const chromeOnly=new Set(['src/update-folder.js','src/background/archive.js','src/background/install-release.js',
 'src/popup/install.html','src/popup/install.js','src/popup/install.css']);
function firefoxManifest(manifest){
 const worker=manifest.background.service_worker;
 const imports=read(worker).match(/^importScripts\((.+)\);/m)[1];
 const scripts=imports.split(',').map(file=>path.posix.join(path.posix.dirname(worker),file.trim().slice(1,-1)));
 for(const file of scripts)if(!runtime.includes(file))throw Error('Missing script '+file);
 delete manifest.minimum_chrome_version;
 manifest.background={scripts:[...scripts.filter(file=>!chromeOnly.has(file)&&file!=='src/popup/updates.js'),worker]};
 manifest.optional_host_permissions=manifest.optional_host_permissions.filter(host=>!['https://api.github.com/*','https://release-assets.githubusercontent.com/*'].includes(host));
 manifest.content_security_policy.extension_pages=manifest.content_security_policy.extension_pages.replace("connect-src 'self' https://api.github.com https://release-assets.githubusercontent.com","connect-src https://api.github.com");
 manifest.browser_specific_settings={gecko:{
  id:'fel-good@mimomode.github.io',strict_min_version:'142.0',data_collection_permissions:{required:['none']}
 }};
}

function firefoxScript(code){
 return code.replace(/^importScripts\(.+\);\r?\n/m,'')
  .replace(/\bchrome\.(storage|alarms|runtime|scripting|tabs|action|windows|permissions|extension)\b/g,'browser.$1')
  .replace(/autoDiscardable:(?:true|false),?/g,'')
  .replace('found[0].documentId?{tabId,documentIds:[found[0].documentId]}:','');
}

for(const browser of ['chrome','firefox']){
 const dest=path.join(output,browser);
 const manifest=JSON.parse(read('manifest.json'));
 if(browser==='firefox')firefoxManifest(manifest);
 fs.mkdirSync(dest,{recursive:true});
 fs.writeFileSync(path.join(dest,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
 for(const file of runtime){
  if(browser==='firefox'&&chromeOnly.has(file))continue;
  const target=path.join(dest,file);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  if(browser==='firefox'&&file.endsWith('.js'))fs.writeFileSync(target,firefoxScript(read(file)));
  else fs.copyFileSync(path.join(root,file),target);
 }
 console.log(browser,manifest.version,dest);
}
