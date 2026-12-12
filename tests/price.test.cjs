const script=require('./source.cjs');
const assert=require('node:assert/strict'),vm=require('node:vm');
const ctx={URL,location:new URL('https://store.epicgames.com/fr/p/test')};
vm.createContext(ctx);
for(const n of ['config','engine','stores'])vm.runInContext(script(n),ctx);
const title='Pinlody Midnight Gold',fr='Ajouter à la bibliothèque',en='Add to library';
const notice='C’est gratuit. Ajoutez cela à votre bibliothèque pour commencer.';
let clicks=0;
const button={innerText:fr,getClientRects:()=>[1],getAttribute:()=>null,click:()=>clicks++};
const root={querySelector:()=>null,querySelectorAll:()=>[button]};
ctx.document={body:{innerText:''},querySelector:s=>s.includes('dialog')?root:null,querySelectorAll:()=>[]};
function run(price,label=fr,prompt=notice,extra='',name=title){
 button.innerText=label;
 root.innerText=['Paiement',name,price,prompt,label,extra,'En cliquant, vous affirmez avoir plus de 18 ans.'].join('\n');
 return ctx.epicStep('test',Date.now()+60000,'submitted',false,title);
}
assert.equal(run('0,00 $US'),'ordered');
assert.equal(run('0,00\u00a0$US*'),'ordered');
assert.equal(run('US$0.00',en,"It's free. Add it to your library to get started."),'ordered');
assert.equal(run('$0.00',en,"It’s free! Add to your library to get started."),'ordered');
for(const p of ['0,01 $US','2,19 $US','US$1.99','', '0,00 $US / mois','-0,01 $US','100,00 $US','0,00 $US\n2,19 $US'])assert.notEqual(run(p),'ordered');
for(const extra of ['Total : 0,01 $US','Discount 5 USD','Wallet balance applied','Solde','Total: 1,00 €'])assert.notEqual(run('0,00 $US',fr,notice,extra),'ordered');
assert.notEqual(run('0,00 $US',fr,notice,'','Autre titre'),'ordered');
assert.notEqual(run('0,00 $US',fr,'Essai gratuit'),'ordered');
assert.notEqual(run('0,00 $US','Place Order'),'ordered');
assert.equal(clicks,4);
root.innerText='Paiement '+title+'0,00 $US'+notice+' '+fr;
button.innerText=fr;
assert.equal(ctx.epicStep('test',Date.now()+60000,'submitted',false,title),'ordered');
assert.equal(run('0,\n00 $\nUS'),'ordered');
assert.equal(run('$0.00',en,"It's free! Add to Library"),'ordered');
assert.equal(run('$10.00').priceIssue,'priceAmount');
assert.equal(run('0,00 $US',fr,notice,'','Autre jeu').priceIssue,'priceTitle');
assert.equal(run('0,00 $US',fr,notice,'1,50 €').priceIssue,'priceConflict');
assert.equal(run('0,00 $US','Place Order').priceIssue,'priceTotal');
assert.equal(clicks,7);
// The CTA and the amount belong to the checkout, the subtitle can change.
assert.equal(run('0,00 $US',fr,'Autre message'),'ordered');
assert.equal(run('0,00 $US',fr,''),'ordered');
assert.equal(run('US$0.00',en,'This game is yours for free.'),'ordered');
assert.equal(run('EUR 0.00',en,'Enjoy this free game!'),'ordered');
assert.equal(run('0,00 USD',fr,'Ajoutez gratuitement ce jeu à votre bibliothèque.'),'ordered');
assert.equal(clicks,12);
for(const p of ['0','0,00','0 XYZ','ABC 0','0,00 EUR1','0,00 $US / mois','$0.009','$0.001','0,01 $US','10.00 USD','0,00 $US 2,19 $US','0,00 $US + tax','0,00 $US 9']){
 assert.notEqual(run(p,fr,'', ''),'ordered',p);
}
for(const prompt of ['Free trial','Essai gratuit','Automatic renewal','Abonnement','Tarif mensuel','Not free','Total : 5','Then 8','You pay 5','1,99 € après 7 jours']){
 assert.notEqual(run('0,00 $US',fr,prompt),'ordered',prompt);
}
const oldQuery=root.querySelector;
root.querySelector=s=>s.includes('checkbox')?{}:null;
assert.equal(run('0,00 $US',fr,''),'consent');
root.querySelector=oldQuery;
assert.equal(ctx.epicStep('test',Date.now()-1,'submitted',false,title),'blocked');
assert.equal(ctx.epicStep('test',Date.now()+60000,'ordered',false,title),'wait');
assert.equal(clicks,12);
console.log('OK: Epic FR/EN, free-only dialog, title, conflicting amounts, trial, balance and paid cases.');
