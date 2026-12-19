const assert=require('node:assert/strict'),vm=require('node:vm');
const script=require('./source.cjs');
const item=(id,name='Shared name')=>({name,logo:'https://shared.fastly.steamstatic.com/steam/apps/'+id+'/capsule.jpg'});
const free={packageid:301,price_in_cents_with_discount:0,option_text:'Starter Pack Limited Free Promotional Package - Dec 2026'};
const addon=(base=11)=>({
 steam_appid:22,type:'dlc',name:'Starter Pack',is_free:true,fullgame:{appid:String(base)},
 price_overview:{initial:799,final:499,discount_percent:100,final_formatted:'Free'},
 package_groups:[{subs:[{packageid:299,price_in_cents_with_discount:499,option_text:'Regular edition'},free]}]
});
function promotionForm(sub,action='/freelicense/addfreelicense/'+sub){
 return '<div id="account_pulldown"></div><form name="add_to_cart_'+sub+'" action="'+action+'" method="POST">'+
  '<input type="hidden" name="action" value="add_to_cart"><input name="sessionid" value="sample">'+
  '<input name="subid" value="'+sub+'"></form><h2 id="game_area_purchase_section_add_to_cart_title_'+sub+'">Get game</h2>'+
  '<p class="game_purchase_discount_quantity ">Free to keep when you get it before tomorrow.</p>'+
  '<div class="discount_pct">-100%</div><div class="discount_final_price">$0.00 USD</div>';
}
function fixture(prefs={}){
 const db={enabled:['Steam'],...prefs},session={},requests=[],tabs=[],owned=new Set([11]);
 const store=values=>({
  async get(keys){
   if(keys==null)return {...values};
   if(typeof keys==='object'&&!Array.isArray(keys))return {...keys,...values};
   return Object.fromEntries([keys].flat().map(k=>[k,values[k]]));
  },
  async set(data){Object.assign(values,data)},async remove(k){delete values[k]},
  onChanged:{addListener(fn){this.fire=fn}}
 });
 const ev={addListener(){}};
 const ctx=vm.createContext({console,URL,URLSearchParams,Response,TextDecoder,AbortSignal,AbortController,setTimeout,importScripts(){},chrome:{
  storage:{local:store(db),session:store(session)},permissions:{contains:async()=>true},
  action:{setBadgeText(){}},runtime:{onMessage:ev,onInstalled:ev,onStartup:ev},alarms:{onAlarm:ev,clear:async()=>{},create:async()=>{}},
  tabs:{create:async o=>{tabs.push(o.url);throw Error('Unexpected tab')}}
 }});
 for(const n of ['config','claims','epic-region','engine','stores','extras','discovery','silent','worker'])vm.runInContext(script(n),ctx);
 ctx.sleep=async()=>{};
 ctx.sources=async()=>[];
 const state={ctx,db,session,requests,tabs,owned,games:[],dlc:[item(22,'Starter Pack')],details:{22:addon()},grant:true};
 const reply=data=>new Response(typeof data==='string'?data:JSON.stringify(data));
 ctx.fetch=async(url,init={})=>{
  const {pathname:path,searchParams:q}=new URL(url);
  requests.push(path);
  if(path==='/search/results/'){
   const category=q.get('category1');
   assert.equal(q.get('maxprice'),'free');assert.equal(q.get('specials'),'1');
   assert.equal(init.credentials,'omit');assert.equal(init.cache,'no-store');
   assert(['998','21'].includes(category));
   requests.push('category:'+category);
   if(state.failDlc&&category==='21')throw Error('DLC search offline');
   return reply({items:category==='21'?state.dlc:state.games});
  }
  assert.equal(init.credentials,'include');assert.equal(init.cache,'no-store');
  if(path==='/dynamicstore/userdata/'){
   if(state.offline)throw Error('offline');
   if(state.responses?.length){
    const next=state.responses.shift();
    if(next===null)throw Error('temporary failure');
    return reply({rgOwnedApps:next});
   }
   return reply(state.library??{rgOwnedApps:[...owned]});
  }
  if(path==='/search/')return reply(state.header||'<div id="global_actions"><a href="/login/">Login</a></div>');
  if(path==='/api/appdetails'){
   const id=q.get('appids');
   requests.push('details:'+id);
   return reply({[id]:{data:state.details[id]}});
  }
  if(path.startsWith('/app/')){
   if(state.disableAtPage)db.steamDlc=false;
   if(state.guestPages>0){
    state.guestPages--;
    return reply('<div id="global_actions"><a href="/login/">Login</a></div>');
   }
   return reply(state.page??promotionForm(path==='/app/11/'?302:301));
  }
  if(path.startsWith('/freelicense/')){
   assert.equal(init.method,'POST');
   if(state.reject)return new Response('{}',{status:state.reject});
   if(state.grant)owned.add(path.endsWith('/302')?11:22);
   return reply({});
  }
  throw Error('Unexpected request '+path);
 };
 state.posts=()=>requests.filter(p=>p.startsWith('/freelicense/'));
 state.scan=(force=true,list=false)=>ctx.scan('Steam',[],force,list);
 state.rows=()=>db['catalog:Steam'].rows;
 return state;
}
module.exports={fixture,item,free,addon,promotionForm};
