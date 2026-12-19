const {test}=require('node:test');
const assert=require('node:assert/strict'),vm=require('node:vm');
const source=require('./source.cjs');
const url='https://studio.itch.io/example',key='1531',title='Example Game';
const salePath='/s/42/winter',end=Date.now()+3600000,game={url,key,title,end,salePath};
const header='<head><script>I.current_user = {};</script>';
const listing=header+'</head><div class="browse_game_grid">'+
 '<div class="game_cell" data-game_id="'+key+'"><a class="game_link" href="'+url+'"></a>'+
 '<a class="price_tag sale" href="https://itch.io'+salePath+'"><div class="sale_tag">-100%</div><div class="price_value">$0</div></a></div></div>';
const offer={'@type':'Offer',price:'0.00',priceValidUntil:new Date(end).toISOString(),seller:{url:'https://studio.itch.io'}};
const product=header+'<meta name="itch:path" content="games/'+key+'"><script type="application/ld+json">'+
 JSON.stringify({'@type':'Product',name:title,offers:offer})+'</script></head><div class="buy_row">'+
 '<a class="button buy_btn" href="'+url+'/purchase">Download or claim</a>'+
 '<a class="sale_link" href="https://itch.io'+salePath+'"><span class="sale_rate">100%</span></a></div>';
const library=header+'</head><div class="my_purchases_page page_widget">';
const link='<a href="'+url+'">Game</a>';
const owned=product+'<div class="purchase_banner">You own this game</div>';
function setup(){
 const c=vm.createContext({URL,AbortSignal,TextDecoder,Response,StoreChangedError:class extends Error{},
  enabled:async()=>true,eligible:async()=>true,chrome:{permissions:{contains:async()=>true}},sleep:async()=>{}});
 for(const name of ['config','claims','discovery','itch'])vm.runInContext(source(name),c);
 return c;
}
test('itch.io is opt-in, uses the creator subdomains and appends a history bucket without moving Legacy Games',()=>{
 const c=setup();
 assert.equal(vm.runInContext("defaults.enabled.includes('itch.io')",c),false);
 assert.equal(c.accessFor('itch.io').origins[0],'https://*.itch.io/*');
 assert.equal(c.storeOf(url),'itch.io');assert.equal(c.storeOf('https://itch.io/login'),'itch.io');
 assert.equal(c.storeOf(url.replace('itch.io','itch.io.invalid')),undefined);
 assert(vm.runInContext("historyKey('itch.io')==='h:7'&&historyKey('Legacy Games')==='h:6'",c));
 for(const s of ['http://studio.itch.io/abc','https://www.itch.io/abc',url+'/purchase',url+'?paid',url+'#x',url.replace('studio','x@studio')])assert(!c.itchProject(s));
});
test('itch.io limits discovery to distinct project cards with a zero price and a full sale discount',()=>{
 const c=setup();
 const cards=c.itchCards(listing+listing.slice(listing.indexOf('<div class="game_cell')));
 assert.deepEqual(structuredClone(cards),[{url,key,salePath}]);
 for(const bad of [listing.replace('-100%','-80%'),listing.replace('$0','$5'),listing.replace('game_link','other'),listing.replace(salePath,'/bundle'),listing.replace(url,'https://example.com/game')])
  assert.equal(c.itchCards(bad).length,0);
 assert.throws(()=>c.itchCards('<html>error</html>'),/listing/);
});
test('itch.io requires a matching live, free, claimable sale from the same creator',()=>{
 const c=setup();
 assert.deepEqual(structuredClone(c.itchProduct(product,{url,key,salePath})),game);
 for(const bad of [product.replace('0.00','5.00'),product.replace('games/'+key,'games/9'),
   product.replace('studio.itch.io','other.itch.io'),product.replace('/purchase','/buy'),
   product.replace('Download or claim','Download Now'),product.replace(title,'Demo'),
   product.replace(salePath,'/s/87/other'),product.replace('100%','95%'),product.replace('priceValidUntil','until')])
  assert.equal(c.itchProduct(bad,game),null);
 assert.equal(c.itchProduct(product,game,end),null);
});
test('itch.io respects a missing login, a body limit, denied redirects and throttling during discovery',async()=>{
 const c=setup(),requests=[];
 c.recordSession=async(s,on)=>{assert.equal(s,'itch.io');assert.equal(on,false)};
 c.scanTimeout=()=>undefined;
 c.fetch=async (path,opts)=>{
  requests.push(path);assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'include');assert.equal(opts.referrerPolicy,'no-referrer');
  if(path===url)return new Response('slow down',{status:429});
  return new Response(listing.replace('= {};','= null;')+listing.slice(listing.indexOf('<div class="game_cell')).replace(key,'32').replace(url,url+'-two'));
 };
 const games=await c.itchOffers();
 assert.equal(games.signed,false);assert.equal(games.http,429);assert.equal(requests.length,2);
 await assert.rejects(c.itchRead(url+'/download/private'),/Unexpected/);
 c.fetch=async()=>new Response('x'.repeat(1024*1024+1));
 await assert.rejects(c.itchRead(url),/Oversize/);
});
test('ownership needs a signed-in purchase listing or a banner outside the game description',()=>{
 const c=setup();
 assert.equal(c.itchInLibrary(library+link,game),true);
 assert.equal(c.itchInLibrary(library+link.replace(url,url+'-other'),game),false);
 assert.equal(c.itchInLibrary(library+'<div class="game_recommendations">'+link,game),false);
 assert.equal(c.itchInLibrary((library+link).replace('= {};','= null;'),game),null);
 assert.equal(c.itchInLibrary(product,game),null);
 assert.equal(c.itchOwns(owned,game),true);
 assert.equal(c.itchOwns(product+'<div class="formatted_description">'+owned,game),false);
 assert(c.itchProduct(owned,game).owned);
});
test('only the signed-in donation skip link can be clicked, never the purchase form',()=>{
 const c=setup();c.location=new URL(url+'/purchase');let clicks=0;
 const skip={textContent:'No thanks, just take me to the downloads',getClientRects:()=>[{}],getAttribute:()=>'',click:()=>clicks++};
 const form={action:c.location.href,dataset:{opts:'{"logged_in":true}'},querySelectorAll:()=>[skip],submit:()=>assert.fail('payment')};
 c.document={querySelector:s=>s==='form.buy_form'?form:{href:url}};
 const step=()=>c.itchSkipDonation(url,end);
 assert.equal(step(),'skipped');
 skip.textContent='Pay now';assert.equal(step(),'unverified');
 form.dataset.opts='{"logged_in":false}';assert.equal(step(),'login');
 form.action='https://example.com/';assert.equal(step(),'unverified');assert.equal(clicks,1);
});
test('only a signed claim-key POST with one hidden CSRF input may submit, exactly once',()=>{
 const c=setup();c.location=new URL(url+'/download/fixture');
 let clicks=0;
 const btn={type:'submit',textContent:'Claim game',getClientRects:()=>[{}],hasAttribute:()=>false,click:()=>clicks++};
 const form=btn.form={action:url+'/claim-key?sig=fixture',method:'post',contains:e=>e===btn,elements:[btn,{type:'hidden',name:'csrf_token'}]};
 c.document={readyState:'complete',querySelector:s=>s==='.game_download_page'?{}:null,querySelectorAll:s=>s==='a[href]'?[{href:url}]:[btn]};
 const check=(go=true)=>c.itchClaimButton(url,end,go);
 assert.equal(check(false),'ready');assert.equal(clicks,0);
 const valid=form.action;
 for(const bad of [valid+'&amount=99',url+'/purchase?sig=x',valid.replace('studio.','other.'),valid+'#pay',url+'/claim-key']){
  form.action=bad;assert.equal(check(),'blocked');
 }
 form.action=valid;form.elements.push({type:'hidden',name:'price'});assert.equal(check(),'unverified');form.elements.pop();
 btn.hasAttribute=()=>true;assert.equal(check(),'unverified');btn.hasAttribute=()=>false;
 assert.equal(clicks,0);assert.equal(check(),'sent');assert.equal(check(),'blocked');assert.equal(clicks,1);
});
function flow({page=product,before=library,after=library,interrupt=false,stop=false}={}){
 const c=setup(),counts={opened:0,skipped:0,submitted:0};let ready=false;
 c.itchRead=async path=>path===url?page:counts.submitted?after:before;
 c.eligible=async()=>!stop||!ready;
 c.background=async(path,job)=>{
  assert.equal(path,url+'/purchase');counts.opened++;
  return job(async(fn,args)=>{
   if(fn===c.itchSkipDonation){counts.skipped++;return 'skipped'}
   assert.equal(fn,c.itchClaimButton);
   if(!args[2]){ready=true;return 'ready'}
   counts.submitted++;
   if(interrupt)throw Error('frame navigated');
   return 'sent';
  });
 };
 return {c,counts};
}
test('a signed-in library confirmation survives a lost response without resubmitting',async()=>{
 const {c,counts}=flow({after:library+link,interrupt:true});
 assert.equal(await c.claimItch(game),'claimed');
 assert.deepEqual(counts,{opened:1,skipped:1,submitted:1});
});
test('a click alone never creates a receipt, even if the reply is lost',async()=>{
 for(const interrupt of [false,true]){
  const {c,counts}=flow({interrupt});
  assert.equal(await c.claimItch(game),'unverified');assert.equal(counts.submitted,1);
 }
});
test('no tab for known ownership, signed-out sessions, a changed price or a missing library',async()=>{
 for(const [options,expected] of [[{page:owned},'owned'],[{before:library+link},'owned'],[{page:product.replace('= {};','= null;')},'login'],
  [{page:product.replace('0.00','4.00')},'unverified'],[{before:'<html>challenge</html>'},'unverified']]){
  const {c,counts}=flow(options);
  assert.equal(await c.claimItch(game),expected);assert.equal(counts.opened,0);
 }
});
test('revoking access, disabling collection or expiring the sale stops the claim',async()=>{
 const {c,counts}=flow({stop:true});
 assert.equal(await c.claimItch(game),'blocked');assert.equal(counts.submitted,0);
 const f=flow();assert.equal(await f.c.claimItch({...game,end:1}),'blocked');
 f.c.chrome.permissions.contains=async()=>false;
 assert.equal(await f.c.claimItch(game),'blocked');assert.equal(f.counts.opened,0);
});
