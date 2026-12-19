const assert=require('node:assert/strict'),fs=require('node:fs');
const manifest=JSON.parse(fs.readFileSync('manifest.json'));
const hosts=['store.steampowered.com','www.gog.com','store.epicgames.com','store-site-backend-static-ipv4.ak.epicgames.com'];
assert.deepEqual(manifest.host_permissions,hosts.map(h=>'https://'+h+'/*'));
assert.deepEqual(manifest.permissions,['storage','alarms','scripting']);
assert.deepEqual(manifest.optional_permissions,['notifications']);
assert(!manifest.content_scripts);
assert(!manifest.content_security_policy.extension_pages.includes('allkeyshop.com'));
assert(!manifest.update_url&&!manifest.externally_connectable&&!manifest.key);
const extra=["freebies.indiegala.com","luna.amazon.com","luna.amazon.fr","luna.amazon.de","luna.amazon.co.uk","luna.amazon.it","luna.amazon.es","luna.amazon.ca","luna.amazon.nl","luna.amazon.com.be","luna.amazon.pl","luna.amazon.se","account.microsoft.com","www.microsoft.com","www.gamerpower.com"];
extra.push('feed.eikowagenknecht.com','egs-platform-service.store.epicgames.com','www.indiegala.com','promo.legacygames.com','legacygames.com','www.allkeyshop.com');
extra.push('api.github.com','release-assets.githubusercontent.com','*.itch.io');
assert.deepEqual(manifest.optional_host_permissions,extra.map(h=>'https://'+h+'/*'));
for(const path of ['src','assets'].flatMap(dir=>fs.readdirSync(dir,{recursive:true}).map(file=>dir+'/'+file)).filter(n=>/\.(js|html|css|svg)$/.test(n))){
 const code=fs.readFileSync(path,'utf8');
 assert.doesNotMatch(code,/svitspindler|github\.com(?!\/\*|\/MIMOMODE\/Fel-Good(?:\/issues\/new|\/releases|["'])|\/repos\/MIMOMODE\/Fel-Good\/releases\/(?:latest|tags\/|assets\/))|runtime\.id|setUninstallURL|new Function\(|\beval\(|chrome\.management/i);
 const page=path.replaceAll('\\','/');
 const wheelLink='https://www.allkeyshop.com/blog/reward-program/';
 if(code.includes('allkeyshop.com')){
  if(page==='src/config.js'){
   assert(code.includes("Allkeyshop:['www.allkeyshop.com']"));
   assert(code.includes("const rewardsPage='"+wheelLink+"'"));
  }else if(page==='src/popup/help-ar.html'){
   const terms='href="https://www.allkeyshop.com/blog/terms-of-service/"';
   assert(code.includes(terms));
   assert(!code.replace(terms,'').includes('allkeyshop.com'));
  }else{
   assert.equal(page,'src/popup/panel.html');
   assert(code.includes('href="'+wheelLink+'"'));
   assert(!code.replace(wheelLink,'').includes('allkeyshop.com'));
  }
 }
 for(const [,host] of code.replace(wheelLink,'').matchAll(/https:\/\/([a-zA-Z0-9.-]+)/g))assert([...hosts,...extra,'itch.io','api.github.com','github.com','www.freesteamgames.now','eikowagenknecht.com','www.epicgames.com','gaming.amazon.com'].includes(host),path+' '+host);
}
const rewards=fs.readFileSync('src/background/allkeyshop.js','utf8');
assert.doesNotMatch(rewards,/\b(fetch|realClick|submit|requestSubmit|XMLHttpRequest|beforeWheelSpin|startSpinning)\b|\.onCoreClick\b/);
assert(!fs.readFileSync('src/popup/panel.html','utf8').match(/aks-(done|check|reminder)/));
console.log('OK : permissions et domaines statiques.');
