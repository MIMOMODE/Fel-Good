const script=require('./source.cjs');
// No accounts, network, browser or live store writes.
const assert=require('node:assert/strict'),vm=require('node:vm');
const ev={addListener(){}};
let created=0,writes=0;
const db={noTabs:true,enabled:['Steam','IndieGala','GOG','Epic Games','Prime Gaming','Microsoft']};
const local={get:async d=>({...d,...db}),set:async d=>Object.assign(db,d),onChanged:ev};
const ctx={console,URL,URLSearchParams,AbortSignal,importScripts(){},setTimeout:f=>f(),chrome:{
 storage:{local},runtime:{onMessage:ev,onStartup:ev,onInstalled:ev},alarms:{onAlarm:ev},
 tabs:{create:async()=>{created++;throw Error('test tab')},query:async()=>[]},
 permissions:{contains:async()=>true},action:{setBadgeText(){}}}};
vm.createContext(ctx);
for(const file of ['config','claims','epic-region','engine','stores','extras','discovery','silent','worker'])
 vm.runInContext(script(file),ctx);
const reply=x=>({ok:true,text:async()=>x,json:async()=>x});
(async()=>{
 const title='Test game';
 const key='01234567-abcd-4321-abcd-0123456789ab';
 const pic='/imgs/devs/freebies/products/'+key+'/prodmain/image.png';
 const card='<div class="products-col-inner"><a class="fit-click" href="https://freebies.indiegala.com/test-game"></a><img src="'+pic+'"><div class="product-title">Test Game</div></div>';
 let indie=false,steam=false,gog=false;
 const sub={packageid:42,price_in_cents_with_discount:0,option_text:'Limited Free Promotional Package'};
 const app={steam_appid:12,type:'game',name:title,price_overview:{discount_percent:100,initial:999,final:0},package_groups:[{subs:[sub]}]};
 const game={title,key:'12',url:'https://store.steampowered.com/app/12/?l=english'};
 ctx.fetch=async (url,init)=>{
  assert.equal(init.credentials,'include');assert.equal(init.redirect,url.includes('/freelicense/')?'manual':'error');
  if(url.includes('/search/?'))return reply('<div id="account_pulldown"></div>');
  if(url.endsWith('/dynamicstore/userdata/'))return reply({rgOwnedApps:steam?[12]:[]});
  if(url.includes('/api/appdetails'))return reply({12:{data:app}});
  if(url.includes('/app/12/'))return reply(require('./steam-fixture.cjs').promotionForm(42));
  if(url.endsWith('/freelicense/addfreelicense/42')){assert.equal(init.method,'POST');writes++;steam=true;return reply({})}
  if(url.endsWith('/giveaway/status'))return reply({isClaimed:gog});
  if(url.endsWith('/giveaway/claim')){writes++;gog=true;return reply('{}')}
  if(url==='https://freebies.indiegala.com/')return reply(card);
  if(url.endsWith('/test-game'))return reply('<input name="csrfmiddlewaretoken" value="test">'+pic);
  if(url.endsWith('/'+key+'/test-game/freebies')){assert.equal(init.method,'POST');writes++;indie=true;return reply({status:'ok'})}
  throw Error('unexpected request');
 };
 assert.equal(await ctx.claim('Steam',game),'claimed');
 assert.equal(await ctx.claim('Steam',game),'owned');
 assert.equal(await ctx.claim('GOG',{title}),'claimed');
 assert.equal(await ctx.claim('GOG',{title}),'owned');
 await ctx.scan('IndieGala');
 assert(indie&&steam&&gog);assert.equal(created,0);assert.equal(writes,3);
 assert.equal((await ctx.readHistory(db)).find(g=>g.shop==='IndieGala'&&g.key===key).title,'Test Game');
 steam=false;app.price_overview.final=99;
 assert.equal(await ctx.claim('Steam',game),'blocked');
 app.price_overview.final=0;sub.option_text='Trial';
 assert.equal(ctx.steamPackage(app,'12'),null);
 const unavailable=/test tab/;
 await assert.rejects(ctx.claim('Steam',game),unavailable);
 await assert.rejects(ctx.claim('Epic Games',game),unavailable);
 await assert.rejects(ctx.discover('Prime Gaming'),unavailable);
 await assert.rejects(ctx.activate('Microsoft','AAAAA-BBBBB-CCCCC-DDDDD-EEEEE',title),unavailable);
 ctx.fetch=async()=>{throw Error('offline')};
 await assert.rejects(ctx.claim('GOG',game),unavailable);
 await assert.rejects(ctx.discover('IndieGala'),unavailable);
 await ctx.scan('Microsoft');
 assert.equal(created,6);assert.equal(writes,3);
 db.noTabs=false;
 await assert.rejects(ctx.claim('Epic Games',game),/test tab/);
 assert.equal(created,7);
 let attempted=0;
 ctx.fetch=async url=>{
  if(url.endsWith('/giveaway/status'))return reply({isClaimed:false});
  attempted++;return reply('{}');
 };
 assert.equal(await ctx.claim('GOG',game),'blocked');
 assert.equal(attempted,1);assert.equal(created,7);
 console.log('OK: silent claims, paid game blocked, legacy noTabs ignored, fallback and uncertain confirmation.');
})();
