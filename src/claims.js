// One compact array per store. The store order is persisted and append-only.
// [offer id, title, exact timestamp in ms, optional DLC flag or platform].
const historyStores=['Steam','Epic Games','GOG','IndieGala','Prime Gaming','Microsoft','Legacy Games','itch.io'];
const historyKey=shop=>'h:'+historyStores.indexOf(shop);
const historyCache=new Map();

async function packHistory(rows){
 if(rows.length<3||typeof CompressionStream==='undefined'||typeof DecompressionStream==='undefined')return rows;
 const json=JSON.stringify(rows);
 const stream=new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
 const bytes=new Uint8Array(await new Response(stream).arrayBuffer());
 let str='';
 for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));
 const packed=btoa(str);
 return packed.length+2<new TextEncoder().encode(json).length?packed:rows;
}
async function unpackHistory(shop,value){
 if(value==null)return [];
 if(Array.isArray(value))return value;
 const cached=historyCache.get(shop);
 if(cached?.value===value)return cached.rows;
 const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));
 const rows=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
 if(!Array.isArray(rows))throw Error('Invalid claim history');
 historyCache.set(shop,{value,rows});
 return rows;
}
function claimTuple(key,entry){
 const row=[String(key),entry.title===key?null:entry.title,entry.claimed];
 if(entry.dlc||entry.variant)row.push(entry.dlc?1:entry.variant);
 return row;
}
function mergeClaim(rows,row){
 const index=rows.findIndex(r=>r[0]===row[0]&&r[3]===row[3]);
 if(index<0)rows.push(row);
 else if(rows[index][2]<=row[2])rows[index]=row;
}
function legacyRows(data,shop){
 const prefix='jeu:'+shop+':';
 return Object.entries(data).filter(([id,g])=>id.startsWith(prefix)&&g?.shop===shop&&
  typeof g.title==='string'&&Number.isFinite(g.claimed)).map(([id,g])=>[id,claimTuple(id.slice(prefix.length),g)]);
}
async function claimRows(data,shop){
 const rows=[...await unpackHistory(shop,data[historyKey(shop)])];
 for(const [,row] of legacyRows(data,shop))mergeClaim(rows,row);
 return rows;
}
async function readHistory(data){
 const groups=await Promise.all(historyStores.map(async shop=>(await claimRows(data,shop)).map(([key,title,claimed,flag])=>({
  shop,key,title:title??key,claimed,dlc:flag===1,variant:typeof flag==='string'?flag:''
 }))));
 return groups.flat().sort((a,b)=>b.claimed-a.claimed);
}

// Only the worker writes. Serialize concurrent code redemptions and scans.
let historyQueue=Promise.resolve();
function queueHistory(task){
 const pending=historyQueue.then(task);
 historyQueue=pending.catch(()=>{});
 return pending;
}
function saveClaim(shop,key,entry){
 return queueHistory(async()=>{
  if(!historyStores.includes(shop))throw Error('Unknown store');
  const name=historyKey(shop);
  const data=await local.get({[name]:null});
  const rows=[...await unpackHistory(shop,data[name])];
  mergeClaim(rows,claimTuple(key,entry));
  await local.set({[name]:await packHistory(rows)});
 });
}
function migrateHistory(){
 return queueHistory(async()=>{
  const data=await local.get(null);
  if(Array.isArray(data.activity)&&data.activity.length>6)await local.set({activity:data.activity.slice(0,6)});
  for(const shop of historyStores){
   const old=legacyRows(data,shop);
   if(!old.length)continue;
   const name=historyKey(shop),rows=await claimRows(data,shop);
   await local.set({[name]:await packHistory(rows)});
   // A stopped worker may leave both copies. Readers deduplicate them, so a
   // later run can complete safely. Keep invalid or unrecognized rows intact.
   historyCache.delete(shop);
   const readback=await unpackHistory(shop,(await local.get(name))[name]);
   if(JSON.stringify(readback)!==JSON.stringify(rows))throw Error('History verification failed');
   await local.remove(old.map(([id])=>id));
  }
 });
}
function historyCsv(games){
 function cell(value){
  let text=String(value);
  if(/^[\s\u0000-\u001f]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(text))text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
 }
 return '\uFEFF'+[['Date (UTC)','Store','Title','Type','Platform'],...games.map(g=>[
  new Date(g.claimed).toISOString(),g.shop,g.title,g.dlc?'DLC':'Game',g.variant||''
 ])].map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}
