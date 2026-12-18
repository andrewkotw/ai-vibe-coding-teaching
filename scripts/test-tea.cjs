#!/usr/bin/env node
const assert=require('node:assert/strict'),fs=require('node:fs'),cp=require('node:child_process');
const {loadGame}=require('./chicken-headless.cjs');
const old=loadGame('past-versions/雞排2-1.6.4.html'),g=loadGame('雞排2.html');
assert.equal(old.html,cp.execFileSync('git',['show','1310e00:雞排2.html'],{encoding:'utf8'}),'1.6.4 must remain byte-for-byte unchanged');
const ids=[...g.html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length,'Duplicate DOM id');
for(const id of ['tea-buy','tea-controls','tea-stock','tea-discount','tea-priority','tea-receipt','end-tea'])assert(ids.includes(id));
for(const fn of ['calculateDemand','demandFactors','priceForDemand','buildChallenge','getUnitCost','getMaxCapacity','festivalCash'])assert.equal(g.api.eval(fn+'.toString()'),old.api.eval(fn+'.toString()'),fn+' changed');
assert.notEqual(g.api.eval('LEADERBOARD_KEY'),old.api.eval('LEADERBOARD_KEY'));
assert.notEqual(g.api.eval('STYLE_KEY'),old.api.eval('STYLE_KEY'));
g.api.eval(`
 for(let seed=0;seed<10000;seed++){
   let last=-1;
   for(const discount of TEA_CONFIG.discounts){
     const args={sold:seed%106,stock:seed%21,discount,priority:'arrival',weather:seed%2?'dry':'rain',seed,round:1+seed%6};
     const t=calculateTea(args);
     assertSim(t.comboDemand>=last,'Discount willingness is not monotonic');last=t.comboDemand;
     assertSim(t.combos+t.singles+t.waste===args.stock,'Tea conservation');
     assertSim(t.combos<=args.sold&&t.singles<=t.singleDemand,'Demand exceeded');
     assertSim(t.net===t.revenue-args.stock*TEA_CONFIG.unitCost,'Waste double charged');
     const single=calculateTea({...args,priority:'single'}),combo=calculateTea({...args,priority:'combo'});
     assertSim(single.net>=combo.net,'Single priority dominance assumption failed');
   }
 }
 begin('TEST',3);state.stockToBuy=0;
 const capacity=getMaxCapacity(),maintenance=spaceMaintenance(state.upgrades.size),unit=getUnitCost();
 buyTeaMachine();assertSim(state.tea.owned,'Machine did not unlock');
 assertSim(state.upgrades.size===0&&getMaxCapacity()===capacity&&spaceMaintenance(state.upgrades.size)===maintenance&&getUnitCost()===unit,'Machine leaks into chicken upgrades');
 const paid=state.money;buyTeaMachine();assertSim(state.money===paid,'Duplicate purchase');
 state.money=120;state.stockToBuy=2;state.promoId=null;state.tea.stock=0;
 setTeaOption('stock',999);assertSim(getCurrentRoundExpense()<=state.money,'Tea over budget');
 setTeaOption('stock',-100);assertSim(state.tea.stock===0,'Negative stock');
 setTeaOption('stock',NaN);assertSim(state.tea.stock===0,'NaN stock');
 const discount=state.tea.discount;setTeaOption('discount',999);assertSim(state.tea.discount===discount,'Invalid discount');
 state.isSimulating=true;const stock=state.tea.stock;setTeaOption('stock',5);assertSim(state.tea.stock===stock,'Mid-round change');
 begin('LOW',0);state.money=100;state.stockToBuy=0;buyTeaMachine();assertSim(!state.tea.owned,'Unaffordable machine');
`);
for(let t=0;t<5;t++)for(let p=0;p<3;p++)for(const mode of ['none','early','late','only','combo','dynamic','single']){
 const r=g.api.play('TEST'+t+p,t,p,mode);
 assert.equal(g.api.eval('validRun(state.completedRun)'),true,'Saved run fails validation');
 assert.equal(r.rows.length,6);
}
// Exercise real event choices, not only the greedy policy selected in the large runs.
g.api.eval(`
 for(const theme of [0,1,2,3,4])for(const event of EVENTS)for(let choice=0;choice<event.choices.length;choice++){
   begin('EVENT',theme);state.stockToBuy=40;state.price=65;buyTeaMachine();
   const ctx=makeRoundPlan();ctx.weather=event.isRain?'rain':'dry';ctx.noise=1;
   state.money-=ctx.stockCost+ctx.promoCost+ctx.teaCost;state.stats.totalCost+=ctx.stockCost+ctx.promoCost+ctx.teaCost;
   const option=event.choices[choice];if(option.condition&&!option.condition(ctx))continue;
   option.apply(ctx);runBusinessSimulation(ctx);
   assertSim(state.money===INITIAL_MONEY+state.stats.totalRevenue-state.stats.totalCost,'Event accounting mismatch');
 }
`);
console.log('PASS: immutable 1.6.4, unchanged chicken formula/RNG, separate storage, 30,000 tea cases, all themes/policies, all event choices, budgets and ledger conservation.');
