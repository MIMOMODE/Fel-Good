// itch.io distinguishes a free download from a claim that grants ownership.
const itchIndex='https://itch.io/games/on-sale';
const itchLibrary='https://itch.io/my-purchases';
function itchProject(url){
 if(typeof url!=='string'||url.length>260)return false;
 const match=/^https:\/\/([a-z0-9][a-z0-9-]{0,61})\.itch\.io\/([a-z0-9][a-z0-9_-]*)$/.exec(url);
 return !!match&&!['www','static','api','img','support','itch'].includes(match[1]);
}
function itchCards(html,ids=[]){
 const grid=storeMarkup(html).split(/\bbrowse_game_grid\b/)[1];
 if(!grid)throw new StoreChangedError('itch.io listing');
 const games=new Map();
 const parts=grid.split(/(?=<div\b[^>]*\bdata-game_id=["']\d+["'][^>]*>)/i);
 for(const card of parts){
  const attrs=storeTagAttributes(card.match(/^<div\b[^>]*>/i)?.[0]||'');
  if(!attrs.class?.split(/\s+/).includes('game_cell')||!/^([1-9]\d{0,10})$/.test(attrs['data-game_id']))continue;
  ids.push(attrs['data-game_id']);
  const tags=[...card.matchAll(/<a\b[^>]{1,1800}>/gi)].map(m=>storeTagAttributes(m[0]));
  const url=tags.find(a=>a.class?.split(/\s+/).includes('game_link')&&itchProject(a.href))?.href;
  const discount=tags.find(a=>a.class?.split(/\s+/).includes('price_tag')&&a.class.split(/\s+/).includes('sale'));
  const sale=discount?.href?.match(/^(?:https:\/\/itch\.io)?(\/s\/\d+\/[\w-]+)$/)?.[1];
  if(!url||!sale||!/\bclass=["']sale_tag["']>\s*-100%\s*<\/div>/i.test(card)||
     !/\bclass=["']price_value["']>\s*[$€£¥]?\s*0(?:[.,]0+)?\s*(?:[A-Z]{3}|[$€£¥])?\s*<\/div>/i.test(card))continue;
  const key=attrs['data-game_id'];
  games.set(key,{url,key,salePath:sale});
 }
 return [...games.values()];
}
// The store can place its purchase controls above or below the description.
// Discard nested creator text and comments without discarding the lower row.
function itchStoreMarkup(html){
 const markup=storeMarkup(html);
 let depth=0,offset=0,output='';
 for(const m of markup.matchAll(/<\/?div\b[^>]*>/gi)){
  const tag=m[0],closing=tag.startsWith('</');
  if(depth){
   depth+=closing?-1:1;
   if(!depth)offset=m.index+tag.length;
  }else if(!closing){
   const classes=storeTagAttributes(tag).class||'';
   if(/\bgame_comments_widget\b/.test(classes))return output+markup.slice(offset,m.index);
   if(/\b(?:formatted_description|user_formatted)\b/.test(classes)){
    output+=markup.slice(offset,m.index);
    depth=1;
   }
  }
 }
 return depth?output:output+markup.slice(offset);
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
  const markup=itchStoreMarkup(html);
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
// Only use the store's own sale listings. Never follow arbitrary links found
// in cards, or copy query parameters into a signed-in request.
const itchMoreIndexes=['newest','genre-action','genre-adventure','tag-card-game','tag-educational',
 'tag-fighting','tag-interactive-fiction','genre-platformer','genre-puzzle','tag-racing','tag-rhythm',
 'genre-rpg','genre-shooter','genre-simulation','genre-sports','genre-strategy','tag-survival',
 'genre-visual-novel','genre-other'].map(part=>'https://itch.io/games/'+part+'/on-sale');
function itchPageURL(base,page){
 if(![itchIndex,itchLibrary,...itchMoreIndexes].includes(base)||!Number.isSafeInteger(page)||page<1)throw Error('Unexpected itch.io page');
 return page===1?base:base+'?page='+page;
}
function itchNext(html,base,page){
 const markup=storeMarkup(html),links=[];
 for(const [tag] of markup.matchAll(/<link\b[^>]{1,1800}>/gi)){
  const a=storeTagAttributes(tag);
  if(a.rel?.split(/\s+/).includes('next'))links.push(a.href);
 }
 const pager=markup.match(/class=["'][^"']*\bnext_page\b[^"']*["'][^>]*>\s*(<a\b[^>]*>)/i);
 if(pager)links.push(storeTagAttributes(pager[1]).href);
 if(!links.length)return false;
 const wanted=itchPageURL(base,page+1);
 if(links.some(href=>![wanted,wanted.slice('https://itch.io'.length),'?page='+(page+1)].includes(href)))
  throw new StoreChangedError('itch.io next page');
 return true;
}
function itchListing(html,base,page){
 const current=html.match(/init_BrowseGames\([^;]{0,300}?"current_page"\s*:\s*(\d+)/)?.[1];
 if(current&&Number(current)!==page)throw new StoreChangedError('itch.io page number');
 const count=html.match(/class=["']game_count["'][^>]*>\s*\(?([\d,\s.]+)/i)?.[1]?.replace(/\D/g,'');
 const total=count?Number(count):null;
 if(total===0&&!html.includes('browse_game_grid'))return {total,ids:[],cards:[],next:false};
 const ids=[];
 const cards=itchCards(html,ids);
 if(!ids.length&&total!==0)throw new StoreChangedError('itch.io cards');
 const next=ids.length>0&&itchNext(html,base,page);
 return {total,ids,cards,next};
}
function itchRetryAt(response){
 const now=Date.now();
 const value=response.headers?.get('retry-after');
 const until=value&&(/^\d+$/.test(value)?now+Number(value)*1000:Date.parse(value));
 return Number.isFinite(until)&&until>now?until:now+120000;
}
async function itchRead(url){
 const m=typeof url==='string'&&url.match(/^([^?#]+)(?:\?page=([1-9]\d*))?$/);
 if(!itchProject(url)&&(!m||![itchIndex,itchLibrary,...itchMoreIndexes].includes(m[1])||
    url!==itchPageURL(m[1],Number(m[2]||1))))throw Error('Unexpected itch.io route');
 const r=await fetch(url,{credentials:'include',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:scanTimeout(12000)});
 if(!r.ok){
  const e=new Error('itch.io unavailable');e.status=r.status;
  if([429,503].includes(r.status))e.retryAt=itchRetryAt(r);
  throw e;
 }
 return readLimitedBody(r,1024*1024,true);
}
// Only public game IDs survive an interrupted walk. Private library contents
// and download links stay out of the checkpoint.
function itchWalk(){
 return {base:itchIndex,page:1,started:Date.now(),pages:0,ids:'',total:null,more:[],last:'',added:0,failed:0,missed:0};
}
function itchFailure(error){
 const http=error?.status,changed=error?.name==='StoreChangedError';
 const temporary=!!error&&!changed&&(!http||http===408||http===429||http>=500);
 return {failures:['itch.io'],http,changed,temporary,retryAt:error?.retryAt};
}
async function itchOffers({walk=itchWalk(),offer=null,onePage=false,visit,progress,checkpoint,active=()=>enabled('itch.io'),requireLogin=false}={}){
 const offers=Object.assign([],{signed:null,failures:[]});
 const seen=new Set(walk.ids?walk.ids.split(','):[]),signatures=new Set(walk.last?[walk.last]:[]);
 const handled=new Set();
 const fail=error=>Object.assign(offers,itchFailure(error));
 const advance=()=>{
  if(!walk.more.length||!walk.total||seen.size>=walk.total)return false;
  walk.base=walk.more.shift();walk.page=1;walk.last='';signatures.clear();
  return true;
 };
 while(await active()){
  const {base,page}=walk;
  if(progress)await progress(walk);
  let parsed;
  try{
   const html=await itchRead(itchPageURL(base,page));
   const signed=itchSignedIn(html);
   if(signed!==null&&signed!==offers.signed){
    offers.signed=signed;await recordSession('itch.io',signed);
   }
   if(requireLogin&&signed===false)return offers;
   parsed=itchListing(html,base,page);
   if(base===itchIndex&&page===1){
    walk.total=parsed.total;
    // Some catalogues end in a 404 despite a Next link. The other sort and
    // genre views overlap, so stop once all advertised IDs have been seen.
    walk.more=itchMoreIndexes.filter(url=>html.includes('href="'+new URL(url).pathname+'"')||html.includes("href='"+new URL(url).pathname+"'"));
   }
  }catch(error){
   if(error.status===404&&onePage)return offers;
   if(error.status===404&&(page>1||base!==itchIndex)&&walk.total){
    if(seen.size>=walk.total)break;
    if(advance()){await sleep(1500);continue}
   }
   fail(error);return offers;
  }
  const signature=parsed.ids.join(',');
  if(signature&&signatures.has(signature)){fail(new StoreChangedError('itch.io repeated page'));return offers}
  if(signature)signatures.add(signature);
  for(const card of parsed.cards){
   if(handled.has(card.key)||seen.has(card.key)||offer&&claimKey(card)!==offer)continue;
   handled.add(card.key);
   if(!await active())return offers;
   await sleep(650);
   if(!await active())return offers;
   let item;
   try{
    item=itchProduct(await itchRead(card.url),card);
   }catch(error){
    if([403,429,503].includes(error.status)){fail(error);return offers}
    walk.missed++;
   }
   if(item){
    offers.push(item);
    if(visit&&await visit(item,offers.signed)===false)return offers;
   }
   if(offer){if(walk.missed)fail();return offers}
  }
  for(const id of parsed.ids)seen.add(id);
  walk.ids=[...seen].join(',');
  walk.pages++;
  walk.retries=0;
  walk.last=signature;
  if(onePage)return offers;
  if(base!==itchIndex&&walk.total&&seen.size>=walk.total)break;
  if(parsed.next)walk.page++;
  else if(!advance())break;
  if(checkpoint)await checkpoint(walk);
  await sleep(1400);
 }
 if(walk.missed||walk.total&&seen.size<walk.total)fail();
 return offers;
}
// The game page and the account page are independent proofs of ownership.
// Match the official purchase banner before the creator's free-form description.
function itchOwns(html,game){
 if(itchSignedIn(html)!==true||!itchProject(game.url))return false;
 const top=itchStoreMarkup(html);
 const owned=top.match(/<div\b[^>]*class=["'][^"']*\bpurchase_banner\b[^"']*["'][^>]*>[\s\S]{0,4096}/i)?.[0];
 return !!owned&&(/you (?:already )?own this (?:game|project)|you purchased this/i.test(owned)||
  [...owned.matchAll(/<a\b[^>]*>/gi)].some(([tag])=>storeTagAttributes(tag).href?.startsWith(game.url+'/download/')));
}
function itchPurchaseList(html){
 if(itchSignedIn(html)!==true)return null;
 const content=storeMarkup(html).split(/class=["'][^"']*\bmy_purchases_page\b[^"']*["']/)[1];
 if(!content)return null;
 const list=content.split(/\b(?:game_recommendations|recommended_games|footer_widget)\b/)[0];
 const projects=new Set();
 for(const [tag] of list.matchAll(/<a\b[^>]{1,1800}>/gi)){
  const href=storeTagAttributes(tag).href?.split('/download/',1)[0];
  if(itchProject(href))projects.add(href);
 }
 return projects;
}
function itchInLibrary(html,game){
 if(!itchProject(game.url))return null;
 return itchPurchaseList(html)?.has(game.url)??null;
}
// Keep only public project URLs in memory while the scan is running.
async function itchPurchases(active){
 const all=new Set();
 for(let page=1;await active();page++){
  const html=await itchRead(itchPageURL(itchLibrary,page));
  const projects=itchPurchaseList(html);
  if(!projects)return null;
  const before=all.size;
  for(const url of projects)all.add(url);
  if(!itchNext(html,itchLibrary,page))return all;
  if(before===all.size)return null;
  await sleep(1400);
 }
 return null;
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
async function claimItch(game,library){
 if(!await itchCanClaim(game))return 'blocked';
 const html=await itchRead(game.url);
 const signed=itchSignedIn(html);
 if(signed!==true)return signed===false?'login':'unverified';
 if(itchOwns(html,game))return 'owned';
 const item=itchProduct(html,game);
 if(!item||item.title!==game.title||item.end!==game.end)return 'unverified';
 const previous=library?library.has(game.url):itchInLibrary(await itchRead(itchLibrary),game);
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
    }catch(error){if([403,429,503].includes(error.status)){error.submitted=true;throw error}}
   }
   return 'unverified';
  }
  return 'unverified';
 });
}
