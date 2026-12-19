const script=require('./source.cjs');
const assert=require('node:assert/strict'),vm=require('node:vm');
const js=name=>script(name);
const nodes=new Map();
class Element{
 constructor(){this.dataset={};this.classList={toggle:(name,val)=>{this[name]=val}}}
 append(){} replaceChildren(){} setAttribute(name,val){this[name]=val}
}
let state={Steam:{text:'Connexion requise'}},session=true;
let header=false,apps=[],offline=false,hasTab=true;
const querySelector=key=>{if(!nodes.has(key))nodes.set(key,new Element());return nodes.get(key)};
const env={URL,AbortSignal,TextDecoder,Response,document:{querySelector,createElement:()=>new Element()},
 fetch:async(url,init)=>{
  if(offline)throw Error('offline');
  assert.equal(init.credentials,'include');assert.equal(init.cache,'no-store');assert.equal(init.redirect,'error');
  if(url.includes('/search/'))return new Response(header?'<div id="account_pulldown"></div>':'<div id="global_actions"><a href="/login/">Login</a></div>');
  assert.equal(url,'https://store.steampowered.com/dynamicstore/userdata/');
  return new Response(JSON.stringify({rgOwnedApps:apps}));
 },chrome:{
 storage:{local:{get:async defaults=>({...defaults,...state}),set:async obj=>Object.assign(state,obj),onChanged:{addListener(){}}}},
 tabs:{query:async()=>hasTab?[{id:1,url:'https://store.steampowered.com/'}]:[]},
 scripting:{executeScript:async({func})=>[{result:func({querySelector:s=>s==='#account_pulldown'&&session?{}:s==='#global_actions'?{querySelector:q=>q.includes('/login')&&!session?{}:null}:null})}]},
 alarms:{get:async()=>null}
}};
vm.createContext(env);
vm.runInContext(js('config')+'\n'+js('claims')+'\n'+js('panel')+'\n;globalThis.steamRow=rows[0]',env);
(async()=>{
 await new Promise(setImmediate);
 await env.render();
 const {a,status}=env.steamRow;
 assert.equal(a.textContent,'Connecté ✓');
 assert.equal(status.textContent,'Prêt pour la collecte');
 assert(a.href.endsWith('/account/'));
 state.Steam.text='Aucune offre détectée';
 await env.render();
 assert.equal(status.textContent,'Aucune offre détectée');
 assert.equal(a.connected,true);
 session=false;
 // An old guest tab cannot undo a fresh login, including an empty library.
 header=true;
 await env.refreshSessions(['Steam']);await env.render();
 assert.equal(a.connected,true);
 header=false;apps=[73];
 await env.refreshSessions(['Steam']);await env.render();
 assert.equal(a.connected,true);
 hasTab=false;state.steamSession.time-=65000;
 await env.refreshSessions(['Steam']);await env.render();
 assert.equal(a.connected,true);
 assert(!JSON.stringify(state).includes('rgOwnedApps'));
 hasTab=true;apps=['bad'];
 const previous=state.steamSession;
 await env.refreshSessions(['Steam']);
 assert.equal(state.steamSession,previous);
 offline=true;await env.refreshSessions(['Steam']);
 assert.equal(state.steamSession,previous);
 offline=false;apps=[];
 await env.refreshSessions(['Steam']);await env.render();
 assert.equal(a.textContent,'Connexion ↗');
 assert.equal(status.textContent,'Connexion requise');
 session=true;
 await env.refreshSessions(['Steam']);await env.render();
 assert.equal(a.connected,true);
 assert.equal(env.readSteamLoginState({querySelector:()=>null}),null);
 assert.equal(env.readSteamLoginState({readyState:'loading',querySelector:()=>({querySelector:()=>true})}),null);
 console.log('OK: Steam sign-in, no games, logout, reconnect, unknown session.');
})();
