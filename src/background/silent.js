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
function steamPackage(app,key){
 if(!app||String(app.steam_appid)!==key||app.type!=='game'||!isFullGame(app.name))return null;
 const price=app.price_overview;
 if(price&&(price.final!==0||price.initial<=0||price.discount_percent!==100))return null;
 for(const group of app.package_groups||[]){
  for(const sub of group.subs||[]){
   if(Number.isSafeInteger(sub.packageid)&&sub.packageid>0&&sub.price_in_cents_with_discount===0&&
      /\blimited free promotional package\b/i.test(sub.option_text||''))return sub.packageid;
  }
 }
 return null;
}
async function silentSteam(game){
 const key=game.key;
 if(!/^[1-9]\d{0,9}$/.test(key))return 'blocked';
 const origin='https://store.steampowered.com';
 const owned=async()=>parseSteamOwnedApps(await (await storeFetch(origin+'/dynamicstore/userdata/')).json());
 const library=await owned();
 if(!library)return 'fallback';
 if(library.has(Number(key)))return 'owned';
 const details=await (await storeFetch(origin+'/api/appdetails?appids='+key+'&filters=basic,packages,price_overview&l=english')).json();
 const app=details[key]?.data;
 if(!app)return 'fallback';
 if(app.type!=='game'||app.price_overview?.final>0)return 'blocked';
 const pkg=steamPackage(app,key);
 if(!pkg)return 'fallback';
 const html=await (await storeFetch(origin+'/app/'+key+'/?l=english')).text();
 if(!/id=["']account_pulldown["']/i.test(html))return 'fallback';
 const field=html.match(/<input\b[^>]*\bname=["']sessionid["'][^>]*>/i)?.[0];
 const sessionid=field?.match(/\bvalue=["']([a-z0-9]+)["']/i)?.[1]||html.match(/\bg_sessionID\s*=\s*["']([a-z0-9]+)["']/i)?.[1];
 if(!sessionid)return 'fallback';
 if(!await enabled('Steam')||game.end&&Date.now()>=game.end)return 'blocked';
 // Never retry an ambiguous submission or send anything to the shopping cart.
 try{
  const result=await fetch(origin+'/freelicense/addfreelicense/'+pkg,{
   method:'POST',credentials:'include',redirect:'error',cache:'no-store',
   body:new URLSearchParams({sessionid,ajax:'true'}),signal:AbortSignal.timeout(10000)
  });
  if(result.status===401||result.status===403)return 'fallback';
  if(!result.ok)return 'blocked';
  for(const delay of [500,1800,3500]){
   await sleep(delay);
   if((await owned())?.has(Number(key)))return 'claimed';
  }
 }catch{}
 return 'blocked';
}
async function directClaim(shop,game){
 try{
  if(shop==='Steam')return await silentSteam(game);
  if(shop==='GOG')return await silentGog();
  if(shop==='IndieGala')return await silentIndie(game);
 }catch{/* No write was attempted before a failed preflight. */}
 return 'fallback';
}
