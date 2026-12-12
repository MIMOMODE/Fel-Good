// Fel Good 4 • GPL-3.0. Ces fonctions s’exécutent dans les onglets temporaires.
function indieList(){
 if(location.origin!=='https://freebies.indiegala.com')throw Error();
 if(readIndieGalaLoginState(document)===false)return null;
 const games=parseFreebiesList().filter(f=>indieGalaFreebieSlug(f.game.link)===f.slug&&/^[\w-]+$/.test(f.slug)&&isFullGame(f.game.title));
 return games.map(f=>({key:f.productId,img:f.game.img,title:f.game.title,url:INDIEGALA_FREEBIES_URL+f.slug,slug:f.slug}));
}
async function indieClaim(game){
 if(indieGalaFreebieSlug(location.href)!==game.slug||extractProductId(document.documentElement.outerHTML)!==game.key)return 'blocked';
 if(readIndieGalaLoginState(document)===false)return 'login';
 const token=document.querySelector('input[name="csrfmiddlewaretoken"]')?.value;
 if(!token||document.querySelector('a.adult-check-confirm')?.getClientRects().length)return 'challenge';
 const answer=await claimFreebie(game.key,game.slug,token,(url,opt)=>fetch(url,{...opt,redirect:'error',signal:AbortSignal.timeout(12000)}));
 return ({claimed:'claimed','already-claimed':'owned','signed-out':'login',unauthorized:'login'})[answer]||'blocked';
}
async function primeList(){
 if(!lunaOrigin(location))throw Error();
 const lookup=await fetchPrimeLookup((u,opt)=>fetch(u,{...opt,redirect:'error',cache:'no-store'}),location.origin);
 return primeGames(lookup,location.origin);
}
function primeGames(lookup,origin){
 if(lookup.status!=='ok')return {status:lookup.status};
 const games=[],catalog=[];
 for(const o of lookup.offers){
  if(!o.isLive||!isFullGame(o.game.title))continue;
  const end=Date.parse(o.game.endDate)||undefined;
  if(end&&end<=Date.now())continue;
  const path=new URL(o.game.link).pathname;
  if(o.externalPlatform&&!/^\/claims\/[\w-]+\/dp\/[\w-]+$/.test(path))continue;
  if(!o.externalPlatform&&path!=='/claims/home')continue;
  const game={title:o.game.title,img:o.game.img,key:o.externalPlatform?path:o.game.title,url:origin+path,kind:o.externalPlatform||'internal',owned:o.isClaimed===true};
  if(end)game.end=end;
  catalog.push(game);
  if(o.isClaimed===false&&o.canClaim===true)games.push(game);
 }
 return {status:'ok',games,catalog};
}
function primeCode(kind){
 const pattern={
  Windows:/(?<![A-Z0-9-])[A-Z0-9]{5}(?:-[A-Z0-9]{5}){4}(?![A-Z0-9-])/,
  Legacy:/(?<![A-Z0-9-])[A-Z0-9]{5}(?:-[A-Z0-9]{5}){2}(?![A-Z0-9-])/,
  GOG:/\b(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*[0-9])[A-Z0-9]{12,24}\b/
 }[kind];
 if(!pattern)return null;
 const fields=document.querySelectorAll('input[readonly]:not([type="hidden"]),input[type="text"]');
 for(const str of [...Array.from(fields,f=>f.value),document.body.innerText]){
  const match=str?.replace(/Copy code|Copier le code/g,' ').match(pattern);
  if(match)return match[0];
 }
 return null;
}
function legacyPromo(url){
 for(const a of document.querySelectorAll('a[href]')){
  const safe=legacyPage(a.href);
  if(safe)return safe;
 }
 const slug=new URL(url).pathname.match(/^\/claims\/([\w-]+)-legacy\/dp\//)?.[1];
 return slug?legacySite+'/'+slug+'-luna/':null;
}
async function primeClaim(game){
 if(!lunaOrigin(location)||location.origin!==new URL(game.url).origin||!hasPrimeMembership(document))return 'blocked';
 if(game.kind==='internal'){
  const tab=document.querySelector('button[data-type="Game"]');if(tab)realClick(tab);
  const card=await pollFor(()=>[...document.querySelectorAll('div[data-a-target="offer-list-FGWP_FULL"] .item-card__action')].find(c=>isInternalOfferCard(c)&&parseOfferCard(c,location.href)?.title===game.title),wait,8000,500);
  if(!card)return 'blocked';
  const b=card.querySelector('button[data-a-target="FGWPOffer"]');
  if(!/^(claim|claim game|get game|collect|récupérer|obtenir)( le jeu)?$/i.test(b.innerText.trim()))return 'blocked';
  const result=await claimOfferCard(card,realClick,wait);
  return result==='claimed'?'claimed':result==='already-claimed'?'owned':'blocked';
 }
 if(claimPagePath(location.href)!==new URL(game.url).pathname||detectExternalPlatform(location.href)!==game.kind)return 'blocked';
 const keyGame=['Windows','GOG','Legacy'].includes(game.kind);
 const details=()=>location.pathname.replace(/\/$/,'').endsWith('/details');
 if(!details()){
  const find=()=>findGetGameButton(document);
  const b=await pollFor(find,wait,7500,500);
  if(!b||b.disabled||!hasPrimeMembership(document)||! /^(get game|claim game|claim|obtenir le jeu|récupérer le jeu|obtenir|récupérer)$/i.test(b.innerText.trim()))return 'blocked';
  const result=await claimExternalOfferPage(find,realClick,wait,()=>location.href,7000,500);
  if(result!=='claimed')return 'blocked';
 }
 if(keyGame){
  const code=await pollFor(()=>primeCode(game.kind),wait,5000,500);
  return {redeem:true,code,promo:game.kind==='Legacy'?legacyPromo(game.url):null};
 }
 if(details())return 'claimed';
 const checked=await fetchPrimeLookup((url,init)=>fetch(url,{...init,redirect:'error'}),location.origin);
 return checked.offers?.some(o=>o.isClaimed&&new URL(o.game.link).pathname===new URL(game.url).pathname)?'claimed':'blocked';
}
// Ne transmet le code qu'au document de validation de la boutique choisie.
function identifyForm(kind){
 const allowed=kind==='Windows'?
 (location.origin==='https://www.microsoft.com'&&location.pathname.startsWith('/store/purchase/buynowui/'))||
 (location.origin==='https://account.microsoft.com'&&location.pathname.startsWith('/billing/redeem')):
 location.origin==='https://www.gog.com'&&location.pathname.startsWith('/en/redeem');
 if(!allowed)return false;
 return [...document.querySelectorAll('input')].some(e=>e.getClientRects().length&&['text','search','tel'].includes(e.type)&&/code/i.test([e.id,e.name,e.placeholder,e.getAttribute('aria-label')].join(' ')));
}
async function submitFreeCode(kind,code,title,verify=false){
 if(verify&&!identifyForm(kind))return false;
 const windows=kind==='Windows';
 const field=windows?findInputByHint(document,/code/i):document.querySelector('#codeInput');
 if(!field||field.value||!field.getClientRects().length||!['text','search','tel'].includes(field.type))return false;
 const button=re=>[...document.querySelectorAll('button')].find(b=>!b.disabled&&b.getClientRects().length&&re.test(b.innerText.trim()));
 const done=()=>windows?/you(?:'|’)re (?:all )?set|successfully redeemed|ajouté à votre (?:compte|bibliothèque)|code a été utilisé avec succès/i.test(document.body.innerText):!!document.querySelector('.success-message');
 if(done())return false;
 setControlledInputValue(field,code);
 const start=await pollFor(()=>button(/^(next|continue|suivant|continuer)$/i),wait,4000,500);
 if(globalThis.felGoodStopped||!start||field.value.replaceAll('-','')!==code.replaceAll('-',''))return false;
 realClick(start);
 const next=await pollFor(()=>done()||button(/^(redeem|confirm|confirmer|utiliser|utiliser le code)$/i),wait,6500,500);
 if(next===true)return true;
 const text=document.body.innerText;
 const norm=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 if(globalThis.felGoodStopped||!next||!norm(title)||!norm(text).includes(norm(title))||/subscription|abonnement|auto.?renew|recurring|game pass|gift card|carte cadeau|[$€£₦¥]\s*\d|\d\s*[$€£₦¥]/i.test(text))return false;
 realClick(next);
 return !!await pollFor(done,wait,7500,500);
}
async function readPendingCode(url,kind){
 if(location.origin!==new URL(url).origin||location.pathname!==new URL(url).pathname||!lunaOrigin(location))return null;
 const code=await pollFor(()=>primeCode(kind),wait,5500,500);
 return {code,promo:kind==='Legacy'?legacyPromo(url):null};
}

// Only the worker opens this exact per-game promotion. Keep the user's
// address and the code out of URLs, logs and history.
function fillLegacy(url,code,email){
 if(location.origin!==legacySite||legacyPage(location.href)!==url||location.search.includes('error=')||
    !/^[A-Z0-9]{5}(?:-[A-Z0-9]{5}){2}$/.test(code))return false;
 const field=name=>document.querySelector('input[name="'+name+'"]');
 const coupon=field('coupon_code'),a=field('email'),b=field('email_validate');
 const form=coupon?.form;
 if(!form||a?.form!==form||b?.form!==form||form.method.toLowerCase()!=='post'||
   ![legacySite,'https://legacygames.com'].includes(new URL(form.action).origin))return false;
 if([coupon,a,b].some(f=>f.disabled||f.value||!f.getClientRects().length))return false;
 const newsletter=field('newsletter_sub');
 if(newsletter)newsletter.checked=false;
 coupon.value=code;
 if(!validEmail(email))return 'manual';
 a.value=b.value=email.trim();
 if(globalThis.felGoodStopped||!form.checkValidity()||form.querySelector('input[type=checkbox]:checked'))return false;
 form.requestSubmit();
 return 'submitted';
}
function legacySuccess(slug){
 if(!['https://legacygames.com','https://promo.legacygames.com'].includes(location.origin)||
   location.search.includes('error=')||document.querySelector('input[name=coupon_code]'))return false;
 if(slug&&!location.pathname.replace(/\/$/,'').endsWith('-'+slug))return false;
 return [...document.querySelectorAll('h1,h2,h3')].some(h=>/thanks for redeeming your amazon luna code/i.test(h.textContent));
}
