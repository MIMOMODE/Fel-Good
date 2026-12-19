// Package the runtime files only. Run from any working directory with Node 22+.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.resolve(process.argv.slice(2).find(arg=>!arg.startsWith('--'))||path.join(root,'dist'));
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const runtime=['LICENSE','NOTICE.txt','docs/LISEZ-MOI.txt'];
for(const dir of ['src','assets']){
 for(const entry of fs.readdirSync(path.join(root,dir),{recursive:true})){
  if(/\.(js|html|css|svg|png)$/.test(entry))runtime.push(dir+'/'+entry.replaceAll('\\','/'));
 }
}

const chromeOnly=new Set(['src/update-folder.js','src/background/archive.js','src/background/release-installer.js',
 'src/popup/install.html','src/popup/install-page.js','src/background/verification.js']);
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
  id:'fel-good@mimomode.github.io',strict_min_version:'142.0',
  data_collection_permissions:{required:['locationInfo','websiteContent','websiteActivity'],optional:['personallyIdentifyingInfo']}
 }};
}

function firefoxScript(code){
 return code.replace(/^importScripts\(.+\);\r?\n/m,'')
  .replace(/\bchrome\.(storage|alarms|runtime|scripting|tabs|action|windows|permissions|extension|notifications)\b/g,'browser.$1')
  .replace(/autoDiscardable:(?:true|false),?/g,'')
  .replace('found[0].documentId?{tabId,documentIds:[found[0].documentId]}:','');
}

function managedManifest(manifest){
 manifest.optional_host_permissions=manifest.optional_host_permissions.filter(host=>!host.includes('github'));
 manifest.content_security_policy.extension_pages=manifest.content_security_policy.extension_pages
  .replace(/ https:\/\/(?:api\.github\.com|release-assets\.githubusercontent\.com)/g,'');
}
function packagedText(file,firefox,managed){
 let code=read(file);
 if(file==='src/background/worker.js'&&(firefox||managed)){
  code=code.replace(/ if\(m\?\.installRelease\)\{[\s\S]*?\r?\n \}\r?\n/,'')
   .replace(/^ *if\(typeof (?:updateFolder|recordVerification)===.*$/gm,'')
   .replace(/,'verification\.js'/,'').replace(/,'\.\.\/update-folder\.js'.*\);/,');');
 }
 if(managed){
  if(file==='src/popup/panel.html')code=code.replace(/<button id="update">.*?<\/button>/,'')
   .replace(/<dialog id="update-dialog"[\s\S]*?<\/dialog>/,'').replace('<script src="updates.js"></script>','');
  if(file==='docs/LISEZ-MOI.txt')code=code.replace(/Installation et mise à jour[\s\S]*?Premiers pas/,
   'Le navigateur installe les mises à jour depuis sa boutique.\n\nPremiers pas');
  if(file==='src/popup/help-ar.html')code=code.replace(/<p>اضغط على «تحديث الإضافة».*?<\/p>/,'<p>يتولى المتصفح تحديث الإضافة من متجره.</p>');
 }
 if(firefox&&file.endsWith('.js'))code=firefoxScript(code);
 return code;
}
const builds=['chrome','firefox'];
if(process.argv.includes('--stores'))builds.push('chrome-store','firefox-store');
for(const browser of builds){
 const firefox=browser.startsWith('firefox'),managed=browser.endsWith('-store');
 const dest=path.join(output,browser);
 const manifest=JSON.parse(read('manifest.json'));
 if(firefox)firefoxManifest(manifest);
 if(managed)managedManifest(manifest);
 fs.mkdirSync(dest,{recursive:true});
 fs.writeFileSync(path.join(dest,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
 for(const file of runtime){
  if((firefox||managed)&&chromeOnly.has(file)||managed&&file==='src/popup/updates.js')continue;
  const target=path.join(dest,file);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  if((firefox||managed)&&/\.(js|html|txt)$/.test(file))fs.writeFileSync(target,packagedText(file,firefox,managed));
  else fs.copyFileSync(path.join(root,file),target);
 }
 console.log(browser,manifest.version,dest);
}
