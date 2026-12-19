// itch.io distinguishes a free download from a claim that grants ownership.
const itchIndex='https://itch.io/games/on-sale';
const itchLibrary='https://itch.io/my-purchases';
function itchProject(url){
 if(typeof url!=='string'||url.length>260)return false;
 const match=/^https:\/\/([a-z0-9][a-z0-9-]{0,61})\.itch\.io\/([a-z0-9][a-z0-9_-]*)$/.exec(url);
 return !!match&&!['www','static','api','img','support','itch'].includes(match[1]);
}
function itchCards(html){
 const grid=storeMarkup(html).split(/\bbrowse_game_grid\b/)[1];
 if(!grid)throw new StoreChangedError('itch.io listing');
 const games=new Map();
 const parts=grid.split(/(?=<div\b[^>]*\bdata-game_id=["']\d+["'][^>]*>)/i);
 for(const card of parts){
  const attrs=storeTagAttributes(card.match(/^<div\b[^>]*>/i)?.[0]||'');
  if(!attrs.class?.split(/\s+/).includes('game_cell')||!/^([1-9]\d{0,10})$/.test(attrs['data-game_id']))continue;
  const tags=[...card.matchAll(/<a\b[^>]{1,1800}>/gi)].map(m=>storeTagAttributes(m[0]));
  const url=tags.find(a=>a.class?.split(/\s+/).includes('game_link')&&itchProject(a.href))?.href;
  const discount=tags.find(a=>a.class?.split(/\s+/).includes('price_tag')&&a.class.split(/\s+/).includes('sale'));
  const sale=discount?.href?.match(/^(?:https:\/\/itch\.io)?(\/s\/\d+\/[\w-]+)$/)?.[1];
  if(!url||!sale||!/\bclass=["']sale_tag["']>\s*-100%\s*<\/div>/i.test(card)||
     !/\bclass=["']price_value["']>\s*\$0(?:\.0+)?\s*<\/div>/i.test(card))continue;
  const key=attrs['data-game_id'];
  games.set(key,{url,key,salePath:sale});
 }
 return [...games.values()];
}
function itchProduct(html,card,now=Date.now()){
 if(!itchProject(card.url))return null;
 const head=html.split(/<\/head>/i,1)[0];
 const tags=[...head.matchAll(/<meta\b[^>]{1,2000}>/gi)].map(m=>storeTagAttributes(m[0]));
 if(!tags.some(m=>m.name==='itch:path'&&m.content==='games/'+card.key))return null;
 for(const match of head.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
  let data;
  try{data=JSON.parse(match[1])}catch{continue}
  if(data?.['@type']!=='Product')continue;
  const price=data.offers,title=typeof data.name==='string'?data.name.trim():'';
  const end=Date.parse(price?.priceValidUntil);
  if(!isFullGame(title)||title.length>180||price?.['@type']!=='Offer'||!/^0(?:\.0+)?$/.test(String(price.price))||
     price.seller?.url!==new URL(card.url).origin||!Number.isFinite(end)||end<=now)return null;
  const markup=storeMarkup(html).split(/\b(?:formatted_description|user_formatted)\b/,1)[0];
  const buttons=markup.match(/<a\b[^>]*>\s*(?:Download or claim|Claim(?: game)?)\s*<\/a>/gi)||[];
  if(!/class=["']sale_rate["']>\s*100%\s*<\/span>/i.test(markup)||!/^\/s\/\d+\/[\w-]+$/.test(card.salePath)||
     ![...markup.matchAll(/<a\b[^>]{1,1800}>/gi)].some(([tag])=>{
      const a=storeTagAttributes(tag);
      return a.class?.split(/\s+/).includes('sale_link')&&[card.salePath,'https://itch.io'+card.salePath].includes(a.href);
     }))return null;
  if(itchOwns(html,card))return {...card,title,end,owned:true};
  if(!buttons.some(tag=>{
   const a=storeTagAttributes(tag);
   return a.href===card.url+'/purchase'&&a.class?.split(/\s+/).includes('buy_btn');
  }))return null;
  return {...card,title,end};
 }
 return null;
}
async function itchRead(url){
 if(url!==itchIndex&&url!==itchLibrary&&!itchProject(url))throw Error('Unexpected itch.io route');
 const r=await fetch(url,{credentials:'include',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:scanTimeout(12000)});
 if(!r.ok){
  const e=new Error('itch.io unavailable');e.status=r.status;throw e;
 }
 return readLimitedBody(r,1024*1024,true);
}
async function itchOffers(){
 const page=await itchRead(itchIndex);
 const signed=itchSignedIn(page);
 if(signed!==null)await recordSession('itch.io',signed);
 const offers=Object.assign([],{signed,failures:[]});
 for(const card of itchCards(page)){
  if(!await enabled('itch.io'))break;
  try{
   const item=itchProduct(await itchRead(card.url),card);
   if(item)offers.push(item);
  }catch(error){
   offers.failures=['itch.io'];offers.http=error.status;
   if([403,429].includes(error.status))break;
  }
  await sleep(600);
 }
 return offers;
}
// The game page and the account page are independent proofs of ownership.
// Match the official purchase banner before the creator's free-form description.
function itchOwns(html,game){
 if(itchSignedIn(html)!==true||!itchProject(game.url))return false;
 const top=storeMarkup(html).split(/\b(?:formatted_description|user_formatted|game_comments_widget)\b/,1)[0];
 const owned=top.match(/<div\b[^>]*class=["'][^"']*\bpurchase_banner\b[^"']*["'][^>]*>[\s\S]{0,4096}/i)?.[0];
 return !!owned&&(/you (?:already )?own this (?:game|project)|you purchased this/i.test(owned)||
  [...owned.matchAll(/<a\b[^>]*>/gi)].some(([tag])=>storeTagAttributes(tag).href?.startsWith(game.url+'/download/')));
}
function itchInLibrary(html,game){
 if(itchSignedIn(html)!==true||!itchProject(game.url))return null;
 const content=storeMarkup(html).split(/class=["'][^"']*\bmy_purchases_page\b[^"']*["']/)[1];
 if(!content)return null;
 const list=content.split(/\b(?:game_recommendations|recommended_games|footer_widget)\b/)[0];
 return [...list.matchAll(/<a\b[^>]{1,1800}>/gi)].some(([tag])=>{
  const href=storeTagAttributes(tag).href;
  return href===game.url||href?.startsWith(game.url+'/download/');
 });
}
// These two routines run in the extension's isolated world. The skip link
// bypasses the optional donation. Never touch the amount or submit buy_form.
function itchSkipDonation(url,end){
 if(globalThis.felGoodStopped||location.href!==url+'/purchase'||Date.now()>=end)return 'blocked';
 const form=document.querySelector('form.buy_form');
 if(!form||form.action!==location.href||document.querySelector('h1 a')?.href!==url)return 'unverified';
 let opts;
 try{opts=JSON.parse(form.dataset.opts)}catch{return 'unverified'}
 if(opts?.logged_in!==true)return opts?.logged_in===false?'login':'unverified';
 const links=form.querySelectorAll('p.download_links a.direct_download_btn');
 const a=links[0];
 if(links.length!==1||a.getAttribute('href')!==''||!a.getClientRects().length||
    !/^No thanks, just take me to the downloads$/i.test(a.textContent.trim()))return 'unverified';
 a.click();
 return 'skipped';
}
function itchClaimButton(url,end,submit){
 if(globalThis.felGoodStopped||Date.now()>=end||location.origin!==new URL(url).origin)return 'blocked';
 if(location.href===url+'/purchase'||document.readyState==='loading')return 'wait';
 if(!location.href.startsWith(url+'/download/')||!document.querySelector('.game_download_page')||
    ![...document.querySelectorAll('a[href]')].some(a=>a.href===url))return 'unverified';
 if(document.querySelector('iframe[src*="captcha"],.g-recaptcha,.h-captcha,.cf-turnstile'))return 'challenge';
 const buttons=document.querySelectorAll('.claim_to_download_box button');
 const btn=buttons[0],form=btn?.form;
 if(buttons.length!==1||!form||btn.disabled||!btn.getClientRects().length||!/^Claim game$/i.test(btn.textContent.trim())||
    btn.type!=='submit'||btn.hasAttribute('formaction')||btn.hasAttribute('formmethod')||btn.hasAttribute('formtarget')||
    form.method!=='post'||form.target||!form.contains(btn)||form.elements.length!==2||
    ![...form.elements].some(el=>el.type==='hidden'&&el.name==='csrf_token'))return 'unverified';
 const action=new URL(form.action);
 if(action.origin+action.pathname!==url+'/claim-key'||action.username||action.password||
    !/^\?sig=[\w-]+$/.test(action.search)||action.hash)return 'blocked';
 if(!submit)return 'ready';
 if(globalThis.felGoodItchSent)return 'blocked';
 globalThis.felGoodItchSent=true;
 btn.click();
 return 'sent';
}
async function itchCanClaim(game){
 return itchProject(game.url)&&Number.isFinite(game.end)&&game.end>Date.now()&&
  await eligible('itch.io',game)&&await chrome.permissions.contains(accessFor('itch.io'));
}
async function claimItch(game){
 if(!await itchCanClaim(game))return 'blocked';
 const html=await itchRead(game.url);
 const signed=itchSignedIn(html);
 if(signed!==true)return signed===false?'login':'unverified';
 if(itchOwns(html,game))return 'owned';
 const item=itchProduct(html,game);
 if(!item||item.title!==game.title||item.end!==game.end)return 'unverified';
 const previous=itchInLibrary(await itchRead(itchLibrary),game);
 if(previous===true)return 'owned';
 if(previous!==false||!await itchCanClaim(game))return 'unverified';
 return background(game.url+'/purchase',async run=>{
  if(!await itchCanClaim(game))return 'blocked';
  const args=[game.url,game.end];
  const skipped=await run(itchSkipDonation,args);
  if(skipped!=='skipped')return skipped;
  for(let i=0;i<30;i++){
   await sleep(500);
   if(!await itchCanClaim(game))return 'blocked';
   // A navigation may invalidate an injection. Only the passive probe repeats.
   const state=await run(itchClaimButton,[...args,false]).catch(()=>'wait');
   if(state==='wait')continue;
   if(state!=='ready')return state;
   if(!await itchCanClaim(game))return 'blocked';
   const sent=await run(itchClaimButton,[...args,true]).catch(()=>null);
   if(sent!==null&&sent!=='sent')return 'unverified';
   // A click, a redirect and a download link alone are never a receipt.
   for(const delay of [1300,2400,4000]){
    await sleep(delay);
    if(!await enabled('itch.io'))break;
    try{
     if(itchInLibrary(await itchRead(itchLibrary),game))return 'claimed';
     if(itchOwns(await itchRead(game.url),game))return 'claimed';
    }catch(error){if([403,429].includes(error.status))break}
   }
   return 'unverified';
  }
  return 'unverified';
 });
}
