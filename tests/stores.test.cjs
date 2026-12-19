const script=require('./source.cjs');
// Exécuter avec node tests.cjs depuis le dossier Fel Good. Aucun accès réseau.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=n=>script(n);
const epic={title:'Exemple',categories:[{path:'games'}],productSlug:'example/home',price:{totalPrice:{discountPrice:0}},promotions:{promotionalOffers:[{promotionalOffers:[{startDate:'2020-01-01',endDate:'2099-01-01',discountSetting:{discountPercentage:0}}]}]}};
const catalog=(...elements)=>({data:{Catalog:{searchStore:{elements}}}});
const gog='<script id="gogcom-store-state" type="application/json">'+JSON.stringify({'/v1/pages/home':{body:{sections:[{sectionType:'GIVEAWAY_SECTION',sectionId:'a'}]}},'/sections/a':{body:{properties:{product:{title:'Exemple',id:3}}}}})+'</script>';
const data={epicCountry:'FR'},event={addListener(){}};
let url,opened=0,closed=0,steam=false,order=false,got=false,gogOwned=false,total='Total\n$0.00',discount='-100%',final='$0.00';
const answer=body=>({ok:true,json:async()=>body,text:async()=>typeof body==='string'?body:JSON.stringify(body)});
const env={MouseEvent:class{constructor(type){this.type=type}},URL,URLSearchParams,
 FormData:class{*[Symbol.iterator](){yield ['sessionid','sample'];yield ['subid','811']}},
 console,AbortController,AbortSignal,setTimeout:f=>f(),importScripts(){},window:{},location:{},fetch:async(u,options)=>{
 if(u==='https://store.steampowered.com/freelicense/addfreelicense/811'){
  assert.equal(options.method,'POST');assert.equal(options.body.get('subid'),'811');
  steam=true;return answer({});
 }
 if(u.includes('freeGamesPromotions'))return answer(catalog(epic));
 if(u.includes('/giveaway/'))u=new URL(u).pathname;
 if(u.includes('www.gog.com'))return answer(gog);
 if(u==='/giveaway/status')return answer({isClaimed:gogOwned});
 if(u==='/giveaway/claim'){gogOwned=true;return answer('{}')}
 if(u.endsWith('/dynamicstore/userdata/'))return answer({rgOwnedApps:steam?[4]:[7]});
 throw Error(u);
}};
const button=(innerText,click)=>({innerText,textContent:innerText,dispatchEvent:e=>{if(e.type==="click")click()},click,getAttribute:()=>'',getClientRects:()=>[1]});
const price={querySelector:s=>s==='.discount_pct'?{textContent:discount}:s==='.discount_final_price'?{textContent:final}:
 {innerText:'Add to Account',getAttribute:()=>'javascript:addToCart(811);'}};
const form={getAttribute:key=>key==='method'?'POST':'/freelicense/addfreelicense/811'};
const modal={innerText:'',querySelector:()=>null,querySelectorAll:()=>[button('Place Order',()=>order=true)]};
env.document={
 title:'Exemple',body:{innerText:''},baseURI:'https://store.steampowered.com/app/4/',
 querySelector:s=>s==='form[name="add_to_cart_811"]'?form:s.includes('dialog')?(got?modal:null):s==='#global_actions'?{querySelector:()=>true}:['#account_pulldown','#search_result_container'].includes(s)?true:null,
 querySelectorAll:s=>s.includes('search_result_row')?[{href:'https://store.steampowered.com/app/4/test',querySelector:()=>({textContent:'Exemple'})}]:
 s.includes('game_area_purchase_game')?[{querySelector:s=>s==='.game_purchase_discount_quantity'?{textContent:'Free to keep'}:price}]:
 s.includes('sidebarBuyButton')?[button(order?'In Library':'Get',()=>got=true)]:[]
};
env.chrome={storage:{local:{get:async d=>({...d,...data}),set:async d=>Object.assign(data,d),onChanged:event}},
 action:{setBadgeText(){}},runtime:{onMessage:event,onStartup:event,onInstalled:event},alarms:{onAlarm:event},
 tabs:{create:o=>{url=o.url;env.location=new URL(url);opened++;return {id:1}},get:()=>({url,status:'complete'}),remove:()=>closed++},
 scripting:{executeScript:async o=>[{result:o.func?await o.func(...o.args):true}]}};
vm.createContext(env);vm.runInContext(source('config')+'\n'+source('claims')+'\n'+source('epic-region')+'\n'+source('extras')+'\n'+source('radar')+'\n'+source('silent')+'\n'+source('discovery')+'\n'+source('engine')+'\n'+source('stores')+'\n'+source('worker'),env);
(async()=>{
 for(const t of ['Total\n$0.00','Total: 0,00 €','Order total\nFree'])assert(env.zeroTotal(t));
 for(const t of ['Total $1.00','Total\n$0.01','0','Subtotal $0.00','Total $0\nTotal $9'])assert(!env.zeroTotal(t));
 assert.equal(env.epicList(catalog({...epic,price:{totalPrice:{discountPrice:1}}},{...epic,offerType:'DLC'},{...epic,promotions:null})).length,0);
 assert.equal(env.gogList(gog).length,1);
 modal.innerText=total;
 await env.check();
 const query=env.document.querySelectorAll;
 const frame={loading:'lazy',src:'https://example.org/order',contentDocument:null};
 env.document.querySelectorAll=s=>s.includes('#webPurchaseContainer')?[frame]:query(s);
 env.location=new URL('https://store.epicgames.com/en-US/p/example');
 got=false;order=false;
 assert.equal(env.epicStep('example',Date.now()+60000,'submitted'),'framePending');
 assert.equal(frame.loading,'eager');
 env.document.querySelectorAll=query;got=true;order=true;
 const count=async()=>(await env.readHistory(data)).length;
 assert.equal(await count(),3);assert.equal(opened,closed);
 assert.equal(env.readEpicLoginState({querySelector:()=>({getAttribute:()=> 'false'})}),false);
 assert.equal(env.readEpicPage({title:'Just a moment...'}).kind,'securityCheck');
 assert.equal(env.parseSteamOwnedApps({rgOwnedApps:['4']}),null);
 assert.equal(env.epicList(catalog(epic),Date.parse('2100-01-01')).length,0);
 await env.check();assert.equal(await count(),3);
 for(const s of ['Steam','GOG','Epic Games'])assert.match(data[s].text,/Déjà/);
 // A different account must recheck the same Epic offer.
 data['recheckAfter:Epic Games']=(await env.readHistory(data)).find(g=>g.shop==='Epic Games').claimed;
 order=false;got=false;steam=false;discount='-90%';modal.innerText='Total $9.99';
 await env.check();assert(!order&&!steam);assert.match(data.Steam.text,/vérifier/);
 assert.equal(data['Epic Games'].issues[0].reason,'Total gratuit non confirmé');
 assert.equal(data['Epic Games'].issues[0].key,'example');
 const french=label=>({querySelectorAll:()=>[button(label,()=>{})]});
 assert(env.findEpicGetButton(french('Obtenir')));
 assert(env.isEpicGameOwned(french('Dans la bibliothèque')));
 assert(!env.findEpicGetButton(french('Acheter')));
 modal.innerText='Total 0,00 €';got=false;
 await env.scan('Epic Games',[],true);
 assert(order);assert(!data['Epic Games'].issues);
 discount='-100%';final='$1.00';await env.check();assert(!steam);
 data.enabled=[];const n=opened;await env.check();assert.equal(opened,n);
 if(process.argv[2]){
  console.log(env.epicList(JSON.parse(fs.readFileSync(process.argv[2]))));
  console.log(env.gogList(fs.readFileSync(process.argv[3],'utf8')));
 }
 assert.equal(await env.activate('Microsoft','WRONG','Demo'),false);
 const url='https://luna.amazon.fr/claims/demo-microsoft/dp/ABCD';
 const offer={assets:{title:'Test Game',externalClaimLink:url},offers:[{offerSelfConnection:{eligibility:{offerState:'LIVE',isClaimed:false,canClaim:true}}}]};
 const payload={data:{currentUser:{isSignedIn:true,isAmazonPrime:true},games:{items:[offer]}}};
 env.location=new URL('https://luna.amazon.fr/claims/home');
 env.fetch=async u=>u.endsWith('/graphql')?answer(payload):{...answer('<input name="csrf-key" value="example">'),url:env.location.href};
 const prime=await env.primeList();
 assert.equal(prime.games[0].kind,'Windows');assert.equal(prime.games[0].url,url);
 offer.offers[0].offerSelfConnection.eligibility.canClaim=false;
 assert.equal((await env.primeList()).games.length,0);
 payload.data.currentUser={isSignedIn:true,isAmazonPrime:false,isTwitchPrime:false};
 assert.equal((await env.primeList()).status,'no-prime');
 payload.data.currentUser.isSignedIn=false;
 assert.equal((await env.primeList()).status,'signed-out');
 const fake='AAAAA-BBBBB-CCCCC-DDDDD-EEEEE';
 env.document.body.innerText='Code '+fake; assert.equal(env.primeCode('Windows'),fake);
 const product='9303ce41-bad2-40e2-8b3f-728d85fcb2dc';
 env.location=new URL('https://freebies.indiegala.com/test-game');
 env.document.documentElement={outerHTML:'/imgs/devs/freebies/products/'+product+'/'};
 env.document.querySelector=s=>s.includes('csrfmiddlewaretoken')?{value:'test'}:null;
 env.fetch=async u=>answer({status:'ok'});
 assert.equal(await env.indieClaim({slug:'test-game',key:product}),'claimed');
 assert.equal(await env.indieClaim({slug:'other',key:product}),'blocked');
 env.fetch=async u=>answer({status:'added'});
 assert.equal(await env.indieClaim({slug:'test-game',key:product}),'owned');
 const field={id:'codeInput',name:'code',value:'',type:'text',getAttribute:()=>'',getClientRects:()=>[1]};
 let step=0;
 env.document.body.innerText='Test Game';
 env.setControlledInputValue=(el,v)=>el.value=v;
 env.document.querySelectorAll=selector=>selector==='input'?[field]:selector==='button'?[button(step===0?'Next':'Confirm',()=>{step++;if(step===2)env.document.body.innerText='Successfully redeemed'})]:[];
 assert(await env.submitFreeCode('Windows',fake,'Test Game'));
 assert.equal(step,2);
 field.value='';step=0;env.document.body.innerText='Test Game • subscription $4.99';
 assert.equal(await env.submitFreeCode('Windows',fake,'Test Game'),false);assert.equal(step,1);
 const statusBefore=await count();
 data.enabled=['Prime Gaming','Microsoft'];
 env.chrome.permissions={contains:async()=>true};
 env.chrome.storage.local.remove=async id=>{delete data[id]};
 const gamePrime={url,key:'/claims/demo-microsoft/dp/ABCD',kind:'Windows',title:'Test Game'};
 env.discover=async()=>[gamePrime];
 env.claim=async()=>({redeem:true,code:fake});
 env.activate=async()=>false;
 await env.scan('Prime Gaming');
 assert.equal(await count(),statusBefore);
 assert(!JSON.stringify(data).includes(fake));
 assert(data['attente:'+gamePrime.key]);
 data['attente:'+gamePrime.key].attempted=0;
 env.background=async()=>fake;
 env.activate=async(target,key)=>target==='Microsoft'&&key===fake;
 await env.retryCodes();
 assert.equal(await count(),statusBefore+1);
 assert(!data['attente:'+gamePrime.key]);assert(!JSON.stringify(data).includes(fake));
 const game={type:'Game',status:'Active',title:'Example',platforms:'Itch.io',gamerpower_url:'https://www.gamerpower.com/example'};
 assert.equal(env.radarGames([game,{...game,title:'Example DLC'},{...game,type:'Loot'},{...game,gamerpower_url:'https://example.org/'}]).length,1);
 if(process.argv[4])console.log('Radar',env.radarGames(JSON.parse(fs.readFileSync(process.argv[4]))).map(o=>o.title));
 console.log('OK : boutiques, statuts Prime, codes, filtres, historique et prix.');
})();
