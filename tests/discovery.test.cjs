const script=require('./source.cjs');
const vm=require('node:vm'),assert=require('node:assert/strict');
const js=n=>script(n);
const db={},session={},event={addListener(){}};
const context={URL,console,AbortSignal,TextDecoder,Response,importScripts(){},setTimeout,chrome:{
 storage:{local:{get:async d=>({...d,...db}),set:async d=>Object.assign(db,d),onChanged:event},session:{get:async()=>session,set:async v=>Object.assign(session,v)}},
 permissions:{contains:async()=>true},runtime:{onMessage:event,onStartup:event,onInstalled:event},tabs:{},alarms:{onAlarm:event}}};
vm.createContext(context);
vm.runInContext(['config','engine','stores','extras','discovery','silent','worker'].map(js).join('\n'),context);
const steam={store:'steam',title:'Test Game',claimUrl:'https://store.steampowered.com/app/42/?cc=US',category:'keep',offerType:'free-to-keep',start:'2020-01-01',end:'2099-01-01'};
const epic={...steam,store:'epic',claimUrl:'https://store.epicgames.com/en-US/p/example'};
const xml='<feed xmlns="x"><entry><title>Steam (Game, PC) - Test Game</title><link href="https://store.steampowered.com/app/42"/><category term="type:GAME"/><category term="platform:PC"/>Offer valid to:</b> 2099-01-01 00:00</entry></feed>';
(async()=>{
 const c=context;
 const bad=[{category:'trial'},{offerType:'dlc'},{start:'2099-01-01'},{end:'2020-01-01'},{claimUrl:'https://store.steampowered.com.fake.example/app/42/'},{claimUrl:'javascript:alert(1)'},{title:'Test Game DLC'}];
 const games=c.parseLive({offers:[steam,epic,...bad.map(b=>({...steam,...b}))]});
 assert.equal(games.length,2);
 const merged=c.combine([...games,...c.parseLoot(xml,'Steam')]);
 assert.equal(merged.length,2);
 assert.equal(merged[0].source,'FreeSteamGames + LootScraper');
 assert.equal(merged[0].url,'https://store.steampowered.com/app/42/?l=english');
 let calls=0;
 c.fetch=async(u,o)=>{calls++;assert.equal(o.credentials,'omit');return new Response(JSON.stringify({offers:[steam]}))};
 assert.equal((await c.sources(['Steam'])).length,1);
 await c.sources(['Steam']);assert.equal(calls,1);
 db.extraFeeds=false;assert.equal((await c.sources(['Steam'])).length,0);assert.equal(calls,1);
 db.extraFeeds=true;db.loot=true;c.fetch=async u=>{if(u.includes('freesteamgames'))throw Error();return new Response(xml)};
 assert.equal((await c.sources(['Steam'])).length,1);assert.equal(db.discovery.failed.length,1);
 let price=1,type='game';
 c.fetch=async u=>new Response(JSON.stringify(u.includes('/search/')?{items:[]}:{42:{data:{name:'Test Game',steam_appid:42,type,price_overview:{initial:799,final:price,discount_percent:100}}}}));
 assert.equal((await c.discover('Steam',games)).length,0);
 price=0;assert.equal((await c.discover('Steam',games)).length,1);
 type='dlc';assert.equal((await c.discover('Steam',games)).length,0);
 assert.equal((await c.steamHints([games[0]],games)).length,1);
 const sale={title:'Other',productSlug:'other',categories:[{path:'games'}],offerType:'BASE_GAME',price:{totalPrice:{discountPrice:0,originalPrice:100},lineOffers:[{appliedRules:[{endDate:'2099-01-01'}]}]}};
 c.fetch=async()=>new Response(JSON.stringify({data:{Catalog:{searchStore:{elements:[sale]}}}}));
 assert.equal((await c.epicSales()).length,1);
 sale.price.totalPrice.discountPrice=1;
 assert.equal((await c.epicSales()).length,0);
 c.fetch=async()=>new Response('A'.repeat(524289));
 await assert.rejects(c.readSmall('x'));
 let opens=0;c.discover=async()=>[games[0]];c.claim=async()=>{opens++;return 'owned'};
 await c.scan('Steam');await c.scan('Steam');assert.equal(opens,1);
 await c.scan('Steam',[],true);assert.equal(opens,2);

 console.log('OK: deduplication, cache, source outage, invalid URLs, trials, DLC, prices, ownership and manual refresh.');
})();
