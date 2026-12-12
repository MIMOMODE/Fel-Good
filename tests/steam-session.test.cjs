const script=require('./source.cjs');
const assert=require('node:assert/strict'),vm=require('node:vm');
const js=name=>script(name);
const nodes=new Map();
class Element{
 constructor(){this.dataset={};this.classList={toggle:(name,val)=>{this[name]=val}}}
 append(){} replaceChildren(){} setAttribute(name,val){this[name]=val}
}
let state={Steam:{text:'Connexion requise'}},session=true;
const querySelector=key=>{if(!nodes.has(key))nodes.set(key,new Element());return nodes.get(key)};
const env={URL,document:{querySelector,createElement:()=>new Element()},chrome:{
 storage:{local:{get:async defaults=>({...defaults,...state}),set:async obj=>Object.assign(state,obj),onChanged:{addListener(){}}}},
 tabs:{query:async()=>[{id:1,url:'https://store.steampowered.com/'}]},
 scripting:{executeScript:async({func})=>[{result:func({querySelector:s=>s==='#account_pulldown'&&session?{}:s==='#global_actions'?{querySelector:q=>q.includes('/login')&&!session?{}:null}:null})}]},
 alarms:{get:async()=>null}
}};
vm.createContext(env);
vm.runInContext(js('config')+'\n'+js('panel')+'\n;globalThis.steamRow=rows[0]',env);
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
 await env.refreshSessions(['Steam']);await env.render();
 assert.equal(a.textContent,'Connexion ↗');
 assert.equal(status.textContent,'Connexion requise');
 session=true;
 await env.refreshSessions(['Steam']);await env.render();
 assert.equal(a.connected,true);
 assert.equal(env.readSteamLoginState({querySelector:()=>null}),null);
 console.log('OK: Steam sign-in, no games, logout, reconnect, unknown session.');
})();
