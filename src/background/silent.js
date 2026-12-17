// Only the service worker loads this file. No form values are persisted.
async function storeFetch(url,options={}){
 const response=await fetch(url,{...options,credentials:'include',cache:'no-store',redirect:'error',signal:scanTimeout(10000)});
 if(!response.ok)throw Error('Store unavailable');
 return response;
}
function indieCards(html){
 const cards=html.split(/<div\b[^>]*class=["'][^"']*\bproducts-col-inner\b[^"']*["'][^>]*>/i).slice(1);
 if(!cards.length)return null;
 const games=new Map();
 for(const card of cards){
  const anchor=card.match(/<a\b[^>]*\bfit-click\b[^>]*>/i)?.[0];
  const href=anchor?.match(/\bhref=["']([^"']+)["']/i)?.[1];
  const slug=indieGalaFreebieSlug(href);
  const key=extractProductId(card);
  const title=card.match(/<div\b[^>]*class=["'][^"']*\bproduct-title\b[^"']*["'][^>]*>([^<]+)<\/div>/i)?.[1]?.trim().replaceAll('&amp;','&').replaceAll('&#39;',"'");
  if(!slug||!/^[\w-]+$/.test(slug)||!key||!isFullGame(title))continue;
  games.set(key,{title,key,slug,url:INDIEGALA_FREEBIES_URL+slug});
 }
 return games.size?[...games.values()]:null;
}
async function silentIndie(game){
 if(!/^[\w-]+$/.test(game.slug)||game.url!==INDIEGALA_FREEBIES_URL+game.slug)return 'blocked';
 const html=await (await storeFetch(game.url)).text();
 if(!game.key||extractProductId(html)!==game.key)return 'blocked';
 if(/header-top-notlogged|adult-check-confirm|challenge-form/i.test(html))return 'fallback';
 const field=html.match(/<input\b[^>]*\bname=["']csrfmiddlewaretoken["'][^>]*>/i)?.[0];
 const token=field?.match(/\bvalue=["']([^"']+)["']/i)?.[1];
 if(!token)return 'fallback';
 if(!await enabled('IndieGala'))return 'blocked';
 const result=await claimFreebie(game.key,game.slug,token,async(url,init)=>{
  const r=await fetch(url,{...init,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  return r;
 });
 // Explicit rejection is safe to retry in the site's first-party context.
 if(result==='unauthorized'||result==='signed-out')return 'fallback';
 return result==='claimed'?'claimed':result==='already-claimed'?'owned':'blocked';
}
async function silentGog(){
 const status=async()=> (await (await storeFetch(GOG_STATUS_URL,JSON_REQUEST)).json()).isClaimed;
 const before=await status();
 if(before===true)return 'owned';
 if(before!==false)return 'fallback';
 if(!await enabled('GOG'))return 'blocked';
 const result=await claimGiveaway((url,init)=>fetch(url,{...init,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)}));
 if(result==='unauthorized')return 'fallback';
 if(result==='already-claimed')return 'owned';
 if(result!=='claimed')return 'blocked';
 try{return await status()===true?'claimed':'blocked'}catch{return 'blocked'}
}
const steamOrigin='https://store.steampowered.com';
// Steam returns [] for guests and empty accounts. The store header can
// also refresh a session, so repeat an empty read before trusting it.
async function steamLibrary(){
 try{
  const apps=await steamOwnedApps(scanTimeout(10000));
  if(!apps||apps.size)return apps;
  const signedIn=await publicHeaderSession('Steam',scanTimeout(5500)).catch(()=>null);
  const fresh=await steamOwnedApps(scanTimeout(10000));
  if(!fresh||fresh.size||signedIn===true)return fresh;
  return signedIn;
 }catch{return null}
}
async function steamDetails(key){
 if(!/^[1-9]\d{0,9}$/.test(key))return null;
 const data=await (await storeFetch(steamOrigin+'/api/appdetails?appids='+key+'&filters=basic,packages,price_overview&l=english')).json();
 return data[key]?.success===false?null:data[key]?.data;
}
// The free search can include a discounted base game alongside a free DLC.
// A free promotional license may also coexist with a paid edition.
function steamPaidOffer(app,game){
 if(!app||String(app.steam_appid)!==game.key||app.type!==(game.dlc?'dlc':'game'))return false;
 const price=app.price_overview;
 const groups=app.package_groups??[];
 return Number.isSafeInteger(price?.final)&&price.final>0&&Number.isInteger(price.discount_percent)&&
  price.discount_percent>=0&&price.discount_percent<100&&app.is_free!==true&&
  Array.isArray(groups)&&groups.every(group=>Array.isArray(group?.subs)&&
   group.subs.every(sub=>sub?.price_in_cents_with_discount>0));
}
function steamBaseId(app,key){
 const id=String(app?.fullgame?.appid);
 if(app?.type!=='dlc'||String(app.steam_appid)!==key||id===key||!/^[1-9]\d{0,9}$/.test(id))return null;
 return Number(id);
}
function steamPackage(app,key,dlc=false){
 if(!app||String(app.steam_appid)!==key)return null;
 const price=app.price_overview;
 if(dlc){
  if(!steamBaseId(app,key)||!isSteamDlc(app.name)||app.is_free!==true)return null;
  // Steam can quote a separate paid edition in "final" alongside the free license.
  if(!(price?.initial>0)||price.discount_percent!==100||!(price.final===0||price.final_formatted==='Free'))return null;
 }else{
  if(app.type!=='game'||!isFullGame(app.name))return null;
  if(price&&(price.final!==0||price.initial<=0||price.discount_percent!==100))return null;
 }
 for(const group of app.package_groups||[]){
  for(const sub of group.subs||[]){
   if(Number.isSafeInteger(sub.packageid)&&sub.packageid>0&&sub.price_in_cents_with_discount===0&&
      /\blimited free promotional package\b/i.test(sub.option_text||''))return sub.packageid;
  }
 }
 return null;
}
async function silentSteam(game,library){
 const {key,dlc}=game;
 if(!/^[1-9]\d{0,9}$/.test(key))return 'blocked';
 if(library===undefined)library=await steamLibrary();
 if(!library)return library===false?'login':'blocked';
 if(library.has(Number(key)))return 'owned';
 const origin=steamOrigin;
 const app=Object.hasOwn(game,'steamInfo')?game.steamInfo:await steamDetails(key).catch(()=>null);
 if(dlc){
  const base=steamBaseId(app,key);
  if(!base)return 'blocked';
  if(!library.has(base))return 'missing-base';
 }else{
  if(!app)return 'fallback';
  if(app.type!=='game'||String(app.steam_appid)!==key||!isFullGame(app.name)||app.price_overview?.final>0)return 'blocked';
 }
 const pkg=steamPackage(app,key,dlc);
 if(!pkg)return dlc?'blocked':'fallback';
 let html,signedIn;
 for(let attempt=0;attempt<2;attempt++){
  html=await (await storeFetch(origin+'/app/'+key+'/?l=english')).text();
  signedIn=headerSessionFromText('Steam',html);
  if(signedIn!==false||attempt===1||!await eligible('Steam',game))break;
 }
 if(!signedIn)return signedIn===false?'login':'blocked';
 const field=html.match(/<input\b[^>]*\bname=["']sessionid["'][^>]*>/i)?.[0];
 const sessionid=field?.match(/\bvalue=["']([a-z0-9]+)["']/i)?.[1]||html.match(/\bg_sessionID\s*=\s*["']([a-z0-9]+)["']/i)?.[1];
 if(!sessionid)return 'fallback';
 if(!await eligible('Steam',game))return 'blocked';
 // Never retry an ambiguous submission or send anything to the shopping cart.
 try{
  const result=await fetch(origin+'/freelicense/addfreelicense/'+pkg,{
   method:'POST',credentials:'include',redirect:'error',cache:'no-store',
   body:new URLSearchParams({sessionid,ajax:'true'}),signal:AbortSignal.timeout(10000)
  });
  if(result.status===401)return 'login';
  if(!result.ok)return 'steamRejected';
  for(const delay of [500,1800,3500]){
   await sleep(delay);
   if(interrupted())break;
   const owned=await steamOwnedApps(scanTimeout(10000)).catch(()=>null);
   if(owned?.has(Number(key)))return 'claimed';
  }
 }catch{}
 return 'steamConfirmation';
}
async function directClaim(shop,game,library){
 try{
  if(shop==='Steam')return await silentSteam(game,library);
  if(shop==='GOG')return await silentGog();
  if(shop==='IndieGala')return await silentIndie(game);
 }catch{
  if(shop==='Steam')return 'blocked';
 }
 return 'fallback';
}
