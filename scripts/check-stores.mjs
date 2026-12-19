// Signed-out compatibility probes. Fixed GET destinations only. No page scripts,
// browser profile, form submissions, redemption routes or account secrets.
import {readFileSync,appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import vm from 'node:vm';

function parsers(){
 const scope=vm.createContext({URL,URLSearchParams,TextDecoder,AbortSignal});
 for(const file of ['config','epic-region','stores/engine','stores/stores','background/discovery','background/silent'])
  vm.runInContext(readFileSync(new URL('../src/'+file+'.js',import.meta.url),'utf8'),scope,{filename:file});
 return scope;
}
const app=parsers();
const get=name=>vm.runInContext(name,app);
const search=new URL(get('STEAM_GAMES_URL'));
search.pathname='/search/results/';
search.searchParams.set('json','1');
const epic=get('EPIC_API_URL');
const week=country=>epic+'&country='+country+'&allowCountries='+country;
const epicCheck=country=>text=>{
 const body=JSON.parse(text);
 const games=app.epicList(body,Date.now(),country);
 const elements=body.data.Catalog.searchStore.elements;
 return elements.every(g=>typeof g.title==='string')&&(!elements.some(g=>g.promotions?.promotionalOffers?.length&&
  g.price?.totalPrice?.discountPrice===0&&app.epicMarketAllowed(g,country))||games.length>0);
};
export const probes=[
 ['Steam search',search.href,async text=>{
  const scope=parsers();
  scope.readCatalog=async()=>JSON.parse(text);
  return Array.isArray(await scope.steamSearch());
 }],
 ['Steam filters','https://store.steampowered.com/app/730/?l=english',text=>!!app.steamTraits(text,'730')?.tags.length],
 ['Epic FR',week('FR'),epicCheck('FR')],
 ['Epic DZ',week('DZ'),epicCheck('DZ')],
 ['GOG',get('GOG_HOMEPAGE_URL'),text=>Array.isArray(app.gogList(text))],
 ['IndieGala',get('INDIEGALA_FREEBIES_URL'),text=>!!app.indieCards(text)?.length],
 ['Prime Gaming',get('LUNA_CLAIMS_URL'),text=>/claims\/home|luna.amazon|Prime Gaming/i.test(text)],
 ['Allkeyshop',get('rewardsPage'),text=>/rp-wheel|wheelConfig/.test(text)]
];
export async function inspect([name,url,parse],read=fetch){
 const result=(state,status)=>({name,state,status});
 let response,text;
 try{
  response=await read(url,{method:'GET',credentials:'omit',redirect:'manual',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(18000)});
  if(!response.ok)return result([404,410].includes(response.status)?'changed':'unavailable',response.status);
  text=await response.text();
 }catch{return result('unavailable',0)}
 if(/<title[^>]*>\s*(?:just a moment|access denied|sign in|robot check)|id=["']challenge-form["']|\/cdn-cgi\/challenge-platform\/[^"']*orchestrate/i.test(text))
  return result('unavailable',response.status);
 try{return result(await parse(text)?'ok':'changed',response.status)}
 catch{return result('changed',response.status)}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const results=await Promise.all(probes.map(item=>inspect(item)));
 for(const {name,state,status} of results){
  const summary=name+' · '+state+' · '+(status?'HTTP '+status:'connection failed');
  console.log((process.env.GITHUB_ACTIONS&&state!=='ok'?(state==='changed'?'::error::':'::warning::'):'')+summary);
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'- '+summary+'\n');
 }
 if(results.some(r=>r.state==='changed')||!results.some(r=>r.state==='ok'))process.exitCode=1;
}
