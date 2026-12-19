// Fel Good, 12 décembre 2026. Adaptation GPL-3.0 de spin311, voir NOTICE.txt.
function epicArt(game){
 return game.keyImages?.find(item=>item?.type==='OfferImageWide')?.url||game.keyImages?.[0]?.url;
}
function epicList(payload,now=Date.now(),country=null,excluded=null){
 const games=[];
 const elements=payload?.data?.Catalog?.searchStore?.elements;
 if(!Array.isArray(elements))throw new StoreChangedError('Epic');
 const {current,future}=partitionEpicPromotions(elements);
 for(const g of [...current,...future]){
  if(country&&!epicMarketAllowed(g,country)){
   excluded?.add(resolveEpicSlug(g));
   continue;
  }
  const upcoming=future.includes(g);
  if(!isFullGame(g.title)||!g.categories?.some(c=>['games','bundles'].includes(c.path))||
    g.categories.some(c=>/addons|dlc|demo|mobile|consumable/i.test(c.path))||
    /DLC|ADD_ON|DEMO/i.test(g.offerType))continue;
  const group=upcoming?'upcomingPromotionalOffers':'promotionalOffers';
  const promo=g.promotions[group].flatMap(p=>p.promotionalOffers).find(p=>
    p?.discountSetting?.discountPercentage===0&&now<Date.parse(p.endDate)&&
    (upcoming?Date.parse(p.startDate)>now:Date.parse(p.startDate)<=now));
  if(!promo)continue;
  const slug=resolveEpicSlug(g);
  if(!/^[\w-]+$/.test(slug)&&!upcoming)continue;
  const bundle=g.categories.some(c=>c.path==='bundles');
  const url=/^[\w-]+$/.test(slug)?withEpicEnglishLocale(EPIC_PRODUCT_BASE+(bundle?'/bundle/':'/p/')+slug):EPIC_FREE_GAMES_URL;
  games.push({title:g.title,key:slug||'upcoming-'+promo.startDate,url,bundle,upcoming,img:epicArt(g),
   start:Date.parse(promo.startDate),end:Date.parse(promo.endDate)});
 }
 return games;
}
function gogList(html){
 const g=parseGiveawayFromHomepage(html);
 if(!g||/\b(dlc|demo)\b/i.test(g.title))return [];
 return [{title:g.title,key:g.link===GOG_HOME_URL?g.title:g.link,url:GOG_HOMEPAGE_URL,link:g.link,img:g.img,end:Date.parse(g.endDate)||undefined}];
}
async function gogClaim(title){
 if(location.origin!=='https://www.gog.com')return 'blocked';
 const call=(u,init)=>fetch(u,{...init,signal:AbortSignal.timeout(12000),cache:'no-store',redirect:'error'});
 const before=await fetchGiveaway(call);
 if(before.unauthorized)return 'login';
 if(!before.game||before.game.title!==title)return 'blocked';
 if(before.isClaimed)return 'owned';
 if(globalThis.felGoodStopped)return 'blocked';
 const state=await claimGiveaway(call);
 if(state==='unauthorized')return 'login';
 if(state==='already-claimed')return 'owned';
 if(state!=='claimed')return 'blocked';
 const after=await call(GOG_STATUS_URL,JSON_REQUEST);
 return after.ok&&(await after.json()).isClaimed===true?'claimed':'blocked';
}
function steamList(){
 if(location.origin!=='https://store.steampowered.com'||!document.querySelector('#search_result_container'))return null;
 const games=[];
 for(const a of document.querySelectorAll('#search_result_container a.search_result_row:not(.ds_owned)')){
  const discount=a.querySelector('.discount_pct')?.textContent.trim();
  if(/^[-−]?\d{1,2}\s*%$/.test(discount))continue;
  const key=a.href.match(/^https:\/\/store\.steampowered\.com\/app\/(\d+)\//)?.[1];
  const title=a.querySelector('.title')?.textContent.trim();
  if(key&&title)
   games.push({key,title,url:'https://store.steampowered.com/app/'+key+'/?l=english'});
 }
 return {games,login:readSteamLoginState(document)};
}
function steamZeroPrice(value){
 const text=value?.trim();
 return !!text&&/^(free|free to keep|[^0-9]*0([.,]0{1,3})?[^0-9]*)$/i.test(text);
}
// Steam may put the package ID in the form body instead of the action URL.
// Both paths must name the same promotion. Never send fields to the cart.
function steamLicenseForm(sub,action,method,fields,base){
 if(!action||method?.toLowerCase()!=='post'||!/^[1-9]\d{0,9}$/.test(sub))return null;
 let url;
 try{url=new URL(action,base)}catch{return null}
 const route=url.pathname.replace(/\/$/,'');
 if(url.origin!=='https://store.steampowered.com'||url.username||url.password||url.search||url.hash||
    !['/freelicense/addfreelicense','/freelicense/addfreelicense/'+sub].includes(route))return null;
 const body=new URLSearchParams();
 for(const [name,value] of fields){
  if(!['action','sessionid','subid','snr','originating_snr','navdata_appid'].includes(name))continue;
  if(typeof value!=='string'||body.has(name))return null;
  body.set(name,value);
 }
 if(!body.get('sessionid')||body.get('subid')!==String(sub)||
    body.has('action')&&body.get('action')!=='add_to_cart')return null;
 return {url:url.href,body};
}
// The fallback runs only in the isolated world on the selected Steam product.
// Keep the tab alive until Steam answers and the library confirms ownership.
async function steamStep(key,submitted){
 if(location.origin!=='https://store.steampowered.com'||!location.pathname.startsWith('/app/'+key+'/'))return 'steamOffer';
 const response=await fetch('/dynamicstore/userdata/',{credentials:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
 const owned=response.ok&&parseSteamOwnedApps(await response.json());
 if(!owned)return submitted?'wait':'steamLibraryUnknown';
 if(owned.has(Number(key)))return submitted?'claimed':'owned';
 if(submitted)return 'wait';
 const session=readSteamLoginState(document);
 if(session!==true)return session===false?'login':'steamSessionMismatch';
 for(const box of document.querySelectorAll('div.game_area_purchase_game')){
  if(!/\bfree to keep\b/i.test(box.querySelector('.game_purchase_discount_quantity')?.textContent||''))continue;
  const price=box.querySelector('.game_purchase_action_bg');
  if(!/^[-−]100%$/.test(price?.querySelector('.discount_pct')?.textContent.trim()))continue;
  const a=price.querySelector('.btn_addtocart a');
  if(!a||!/^add to account$/i.test(a.innerText.trim()))continue;
  const final=price.querySelector('.discount_final_price')?.textContent.trim();
  if(!steamZeroPrice(final))continue;
  const match=a.getAttribute('href')?.match(/^javascript:\s*addToCart\(\s*([1-9]\d{0,9})\s*\)\s*;?\s*$/i);
  if(!match)return 'steamForm';
  const sub=match[1];
  const form=document.querySelector('form[name="add_to_cart_'+sub+'"]');
  const license=form&&steamLicenseForm(sub,form.getAttribute('action'),form.getAttribute('method'),new FormData(form),document.baseURI);
  if(!license||globalThis.felGoodStopped)return 'steamForm';
  try{
   const result=await fetch(license.url,{method:'POST',body:license.body,credentials:'same-origin',redirect:'manual',
    cache:'no-store',signal:AbortSignal.timeout(12000)});
   if(result.status===401)return 'login';
   if(result.status>=400&&result.status<500)return {rejected:result.status};
  }catch{/* A timeout can still mean Steam granted the license. Only poll ownership. */}
  return 'submitted';
 }
 return 'steamOffer';
}
function epicLines(text){
 return text.normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'')
  .split(/\r?\n/).map(s=>s.trim().replace(/\s+/g,' ')).filter(Boolean);
}
function epicZero(value){
 return /^(?:free|gratuit(?:e)?|(?:[A-Z]{2,3}\s*)?\p{Sc}?\s*0(?:[.,]0{1,3})?\s*(?:[A-Z]{3}|\p{Sc}(?:[A-Z]{2})?)?)\*?$/iu.test(value);
}
function epicTotal(text){
 const lines=epicLines(text);
 let found=false;
 for(let i=0;i<lines.length;i++){
  const m=lines[i].match(/^(?:order total|grand total|amount (?:due|to pay)|you pay|à payer|montant (?:total|à payer)|total(?: de la commande| à payer| due| ttc)?)\b\s*:?\s*(.*)$/i);
  if(!m)continue;
  found=true;
  const value=m[1]||lines[i+1]||'';
  if(!epicZero(value))return 'unsafe';
  const next=lines[i+(m[1]?1:2)]||'';
  if(/^(?:\p{Sc}\s*|[A-Z]{3}\s*)?\d[\d., ]*(?:\p{Sc}(?:[A-Z]{2})?|[A-Z]{3})?$/u.test(next)&&!epicZero(next))return 'unsafe';
 }
 return found?'zero':'missing';
}
function zeroTotal(text){return epicTotal(text)==='zero'}
// The compact form has no "Total". An active promotion is already verified
// during discovery or on the product page. Require the matching game's own
// zero price and the library action, independently of Epic's marketing copy.
function epicLibraryCheck(text,button,title){
 if(!['add to library','ajouter à la bibliothèque'].includes(button))return 'priceTotal';
 const flatten=s=>epicLines(s).join(' ').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
 const raw=flatten(text);
 const name=flatten(title||'');
 const index=name?raw.toLowerCase().indexOf(name.toLowerCase()):-1;
 if(index<0||index>0&&/[\p{L}\p{N}]/u.test(raw[index-1]))return 'priceTitle';
 const tail=raw.slice(index+name.length).trimStart();

 // Never take a zero from inside a nonzero price or a later discount.
 // Match US$0.00, 0,00 $US, EUR 0 and 0.00 USD, including split spans.
 const match=tail.match(/^(?:(?:(?:US|CA|AU|NZ|HK|SG|BR|R)?\p{Sc}|([A-Z]{3})\s+)\s*0(?:\s*[.,]\s*0{1,3})?|0(?:\s*[.,]\s*0{1,3})?\s*(?:\p{Sc}(?:\s*(?:US|CA|AU|NZ|HK|SG))?|([A-Z]{3})(?![A-Za-z])))\*?(?![\d.,])/u);
 if(!match)return 'priceAmount';
 const code=match[1]||match[2];
 if(code&&!Intl.supportedValuesOf('currency').includes(code))return 'priceAmount';
 const rest=tail.slice(match[0].length).trimStart();
 if(/^(?:\d|[.,]\s*\d|[+\/]|[-−]\s*\d)/u.test(rest))return 'priceConflict';
 const other=raw.slice(0,index)+' '+rest;
 if(/\p{Sc}|\d[.,]\d+|\b[A-Z]{3}\s*\d|\d\s*[A-Z]{3}\b/u.test(other))return 'priceConflict';
 if(/\b(?:trial|subscription|renewal|recurring|monthly|annually|essai|abonnement|renouvellement|mensuel|annuel|per month|par mois|not free|pas gratuit|payant)\b/i.test(other))return 'priceConflict';
 // An explicit second total, including a bare number, is not a compact form.
 if(/\b(?:total|amount due|you pay|à payer|montant dû|then|ensuite)\s*:?\s*\d/i.test(rest))return 'priceConflict';
 return 'zero';
}
function epicRegionNotice(text){
 const message=(text||'').replace(/\s+/g,' ');
 return /\b(?:unavailable|not (?:currently )?available|cannot be purchased|not offered) (?:for (?:purchase|sale) )?(?:in|for) (?:your|this) (?:country|region)\b/i.test(message)||
  /\b(?:indisponible|pas (?:actuellement )?disponible|non disponible) (?:à l['’]achat )?(?:dans|pour) (?:votre|ce|cette) (?:pays|région)\b/i.test(message);
}
function epicStep(key,end,phase,fromFeed=false,title='',bundle=false,ownership=null){
 if(location.origin!=='https://store.epicgames.com'||location.pathname.split(bundle?'/bundle/':'/p/')[1]?.replace(/\/$/,'')!==key)return 'redirect';
 const visible=b=>b.getClientRects().length&&!b.disabled&&b.getAttribute('aria-disabled')!=='true';
 const label=b=>b.innerText.trim().toLowerCase();
 // A minimized window may never scroll a lazy checkout into view.
 const frames=phase==='start'?[]:Array.from(document.querySelectorAll('#webPurchaseContainer iframe, [role="dialog"] iframe[loading="lazy"]'));
 for(const frame of frames){
  if(frame.loading==='lazy')frame.loading='eager';
 }
 const docs=[document,...sameOriginFrameDocuments(document)];
 if(Date.now()>=end)return 'blocked';
 if(phase==='start'){
  const page=readEpicPage(document);
  if(page.kind==='signedOut')return 'login';
  if(page.kind==='owned')return 'owned';
  if(isEpicUserCheck(page))return 'challenge';
  if(epicRegionNotice(document.querySelector('aside,[data-testid="purchase-sidebar"]')?.innerText))return 'region';
  if(page.kind!=='get'||!visible(page.button))return epicRegionNotice(document.body?.innerText)?'region':'wait';
  if(fromFeed){
   const sidebar=page.button.closest('aside,[data-testid="purchase-sidebar"],[class*="_sidebar_"]');
   const text=sidebar?.innerText||'';
   if(!/^(?:base game|jeu de base)$/im.test(text)||!/(?:^|\s)(?:free|gratuit)(?:$|\s)/im.test(text)||!/[−-]\s*100\s*%/.test(text))return 'unverified';
   const heading=document.querySelector('h1')?.innerText?.trim();
   if(!heading||!isFullGame(heading))return 'unverified';
  }
  globalThis.felGoodBefore=countEpicOwnedButtons(document);
  if(document.hidden)page.button.scrollIntoView?.({block:'center',behavior:'instant'});
  realClick(page.button);
  return ownership?{before:globalThis.felGoodBefore}:'submitted';
 }
 // Persist the baseline in the worker across a human challenge or reload.
 if(readEpicPurchaseDone(document,docs,ownership?.before??globalThis.felGoodBefore??Infinity))return 'claimed';
 if(docs.some(isCaptchaShown))return 'challenge';
 const proceed=findDeviceNotSupportedContinue(document);
 if(proceed&&visible(proceed)&&!globalThis.felGoodContinued){
  globalThis.felGoodContinued=true;realClick(proceed);return 'wait';
 }
 for(const doc of docs){
  const root=doc===document?doc.querySelector('[role="dialog"],dialog[open],#webPurchaseContainer'):doc.body;
  if(!root)continue;
  if(/thanks for your order|it['’]s all yours|has been added to your library/i.test(root.innerText))return 'claimed';
  if(epicRegionNotice(root.innerText))return 'region';
  if(phase==='ordered')continue;
  for(const b of root.querySelectorAll('button,[role="button"]')){
   if(!visible(b)||!['add to library','place order','ajouter à la bibliothèque','passer la commande','passer commande'].includes(label(b)))continue;
   const total=epicTotal(root.innerText);
   if(/solde|paiement récurrent|carte cadeau|récompenses appliquées|wallet balance|account balance|recurring payment|gift card applied|reward[s]? applied/i.test(root.innerText))return 'balance';
   if(total==='unsafe')return 'price';
   if(total==='missing'){
    const check=epicLibraryCheck(root.innerText,label(b),title);
    if(check!=='zero')return {priceIssue:check};
   }
   if(root.querySelector('input[type="checkbox"]:not(:checked):required'))return 'consent';
   b.click();return 'ordered';
  }
 }
 if(phase==='submitted'&&frames.some(f=>!f.contentDocument&&f.src))return 'framePending';
 return 'wait';
}
