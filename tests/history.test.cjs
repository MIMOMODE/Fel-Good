const {test}=require('node:test');
const assert=require('node:assert/strict'),vm=require('node:vm');
const script=require('./source.cjs');
function setup(db={}){
 const local={
  async get(keys){
   if(keys===null)return structuredClone(db);
   if(typeof keys==='string')return {[keys]:db[keys]};
   return {...keys,...db};
  },
  async set(items){Object.assign(db,structuredClone(items))},
  async remove(keys){for(const key of keys)delete db[key]}
 };
 const ctx=vm.createContext({local,TextEncoder,Blob,Response,CompressionStream,DecompressionStream,atob,btoa});
 vm.runInContext(script('claims'),ctx);
 return ctx;
}
function sample(count){
 const db={};
 let n=1234567;
 for(let i=0;i<count;i++){
  n=(Math.imul(n,1664525)+1013904223)>>>0;
  const shop=['Steam','Epic Games','GOG','IndieGala'][n>>>30];
  const title=['Journey','Aurore','الرحلة','银河','Archive'][n%5]+' '+n.toString(36)+' '+i;
  const key=shop==='Epic Games'?title.toLowerCase().replaceAll(' ','-'):String(n);
  db['jeu:'+shop+':'+key]={shop,title,claimed:1700000000000+i*4567890+n%150000,...(shop==='Steam'&&i%7===0?{dlc:true}:{})};
 }
 return db;
}
test('1,000 claims survive migration with exact dates, languages and DLC at less than half the size',async t=>{
 const db=sample(1000),ctx=setup(db);
 const bytes=()=>Buffer.byteLength(JSON.stringify(db));
 const before=bytes(),rows=await ctx.readHistory(db);
 await ctx.migrateHistory();
 assert.equal(Object.keys(db).length,4);
 assert.deepEqual(await ctx.readHistory(db),rows);
 assert.equal(rows.length,1000);
 assert(bytes()<before/2);
 t.diagnostic(before+' bytes before, '+bytes()+' after ('+Math.round(100*(1-bytes()/before))+'% saved)');
 const saved=JSON.stringify(db);await ctx.migrateHistory();assert.equal(JSON.stringify(db),saved);
});
test('verification failure keeps old data, interrupted cleanup is repeatable and unrelated data survives',async()=>{
 const db=sample(25),ctx=setup(db),local=ctx.local,read=local.get;
 db['jeu:Unknown:4']={shop:'Unknown'};db['jeu:Steam:invalid']={};
 const before=await ctx.readHistory(db);
 local.get=async key=>typeof key==='string'?{}:read(key);
 await assert.rejects(ctx.migrateHistory(),/verification/);
 assert.equal(Object.keys(db).filter(k=>k.startsWith('jeu:')).length,27);
 local.get=read;
 assert.deepEqual(await ctx.readHistory(db),before);
 await ctx.migrateHistory();assert.deepEqual(await ctx.readHistory(db),before);
 assert(db['jeu:Unknown:4']&&db['jeu:Steam:invalid']);
});
test('concurrent saves preserve variants and replace duplicate claims by timestamp',async()=>{
 const db={},ctx=setup(db);
 await Promise.all(['ios','android','','ios','bundle'].map((variant,i)=>ctx.saveClaim('Epic Games','one',{variant,title:'One',claimed:10+i})));
 const rows=await ctx.readHistory(db);
 assert.equal(rows.length,4);assert.equal(rows.find(g=>g.variant==='ios').claimed,13);
 await ctx.saveClaim('Epic Games','one',{variant:'ios',title:'Older',claimed:1});
 assert.deepEqual(await ctx.readHistory(db),rows);
});
test('CSV quotes commas, newlines and non-Latin text, and neutralizes spreadsheet formulas',()=>{
 const games=['مرحباً, "moon"\n星',' =SUM(1,2)','@abc','-2','+X','＝cmd'].map(title=>({shop:'Steam',title,claimed:100,dlc:true}));
 const csv=setup().historyCsv(games);
 assert(csv.startsWith('\uFEFF'));assert(csv.includes('"مرحباً, ""moon""\n星"'));
 assert.equal(csv.split('\r\n').length,8);
 for(const {title} of games.slice(1))assert(csv.includes("\"'"+title+'"'));
 assert(!csv.includes('session'));
});
