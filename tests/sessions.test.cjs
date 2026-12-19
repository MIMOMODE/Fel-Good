const script=require('./source.cjs');
const assert=require('node:assert/strict'),vm=require('node:vm');
const read=n=>script(n);
const shops=['Steam','Epic Games','GOG','IndieGala','Prime Gaming','Microsoft','itch.io'];
const urls=['https://store.steampowered.com/','https://store.epicgames.com/fr/','https://www.gog.com/','https://freebies.indiegala.com/','https://luna.amazon.fr/claims/home','https://account.microsoft.com/billing/redeem','https://itch.io/games/on-sale'];
const state={enabled:shops,...Object.fromEntries(shops.map(s=>[s,{text:'Connexion requise'}]))};
const signed=shops.map(()=>true);
const nodes=new Map();
class Element{
 constructor(){this.dataset={};this.classList={toggle:(name,val)=>this[name]=val}}
 append(){} replaceChildren(){} setAttribute(name,val){this[name]=val}
}
function page(i){
 const on=signed[i];
 return {querySelector:s=>{
  if(on===null)return null;
  if(i===0&&s==='#account_pulldown'&&on)return {};
  if(i===0&&s==='#global_actions')return {querySelector:q=>!on&&q.includes('/login')?{}:null};
  if(i===1&&s==='egs-navigation')return {getAttribute:()=>String(on)};
  if(i===3&&s==='.header-top-user')return {querySelector:()=>on?null:{}};
  if(i===4&&s.includes(on?'user-dropdown-first-name-text':'sign-in-button'))return {};
  if(i===6&&s.includes(on?'.user_name':'log_in'))return {};
  if(i===5&&s.includes(on?'mectrl_currentAccount_primary':'#i0116'))return {};
  return null;
 }};
}
const context={
 URL,AbortSignal,document:{createElement:()=>new Element(),querySelector:key=>{if(!nodes.has(key))nodes.set(key,new Element());return nodes.get(key)}},
 fetch:async u=>{
  if(u.startsWith(urls[0]+'search/'))return {ok:true,text:async()=>'<div id="global_actions"><a href="/login/">Login</a></div>'};
  if(u===urls[0]+'dynamicstore/userdata/')return {ok:true,json:async()=>({rgOwnedApps:signed[0]?[1]:[]})};
  assert.equal(u,'https://www.gog.com/userData.json');return {ok:true,json:async()=>({isLoggedIn:signed[2]})};
 },
 chrome:{
 storage:{local:{get:async d=>({...d,...state}),set:async d=>Object.assign(state,d),remove:async k=>delete state[k],onChanged:{addListener(){}}}},
 permissions:{contains:async()=>true},
 tabs:{query:async()=>urls.map((url,i)=>({id:i+1,url}))},
 scripting:{executeScript:async({func,target,args})=>[{result:func(...args,page(target.tabId-1))}]},
 alarms:{get:async()=>null}
 }};
vm.createContext(context);
vm.runInContext(read('config')+'\n'+read('claims')+'\n'+read('panel')+'\n;globalThis.view=rows',context);
(async()=>{
 await new Promise(setImmediate);
 const refresh=async()=>{await context.refreshSessions();await context.render()};
 await refresh();
 for(const {a,status} of context.view){
  assert.equal(a.textContent,'Connecté ✓');assert.notEqual(status.textContent,'Connexion requise');
 }
 for(let i=0;i<shops.length;i++){
  signed[i]=false;await refresh();
  assert.equal(context.view[i].a.textContent,'Connexion ↗',shops[i]);
  assert.equal(context.view[i].status.textContent,'Connexion requise');
  assert.equal(context.view[(i+1)%shops.length].a.connected,true);
  signed[i]=true;await refresh();assert.equal(context.view[i].a.connected,true);
 }
 state['Prime Gaming'].text='Abonnement Prime requis';await refresh();
 assert.equal(context.view[4].status.textContent,'Abonnement Prime requis');
 assert.equal(context.view[4].a.connected,true);
 state['session:Microsoft'].time=0;signed[5]=null;await refresh();
 assert.equal(context.view[5].a.textContent,'Ouvrir ↗');
 context.chrome.permissions.contains=async()=>false;await refresh();
 assert.equal(context.view[3].a.connected,false);
 assert.equal(context.view[4].a.connected,false);
 console.log('OK: seven stores, independent sign-out, reconnect, stale session, Prime membership, missing access.');
})();
