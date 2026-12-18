// Execute the shipping HTML's economics in Node. Only rendering/animation is suppressed.
const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
function loadGame(file){
 const html=fs.readFileSync(file,'utf8'), source=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
 const nodes=new Map();
 function node(id=''){if(nodes.has(id))return nodes.get(id); const n={id,checked:true,value:'',open:false,hidden:false,dataset:{},style:{setProperty(){}},classList:{add(){},remove(){},toggle(){},contains(){return true}},children:[],textContent:'',innerHTML:'',setAttribute(){},removeAttribute(){},toggleAttribute(){},replaceChildren(){},append(){},prepend(){},focus(){},showModal(){this.open=true},close(){this.open=false},addEventListener(){},querySelectorAll(){return []},querySelector(s){return node(id+s)},getAnimations(){return []}};nodes.set(id,n);return n;}
 const context=vm.createContext({console,Uint32Array,Math,Date,Set,Map,JSON,Number,String,Array,Object,Boolean,Infinity,structuredClone,crypto:{getRandomValues:a=>{a.fill(123456);return a}},window:{matchMedia:()=>({matches:true})},document:{getElementById:node,querySelectorAll:()=>[],createElement:()=>node('created')},localStorage:{getItem:()=>null,setItem(){},removeItem(){}},performance:{now:()=>0},setTimeout:()=>0,clearTimeout(){}});
 vm.runInContext(source,context,{filename:file});
 // Keep the exact settlement prefix, including all real costs, quests and recordRound.
 const start=source.indexOf('    function finishRoundSimulation() {');
 const end=source.indexOf('        renderCrew(',start);
 if(start<0||end<0)throw Error('Settlement boundary not found');
 const settlement=source.slice(start,end)+'\n lastData=data;\n }';
 const hooks=`
 let lastData=null;
 for(const name of ['updateStallEquipment','paintStamps','updatePeriodStrip','decorate','refreshFestival','showFloatingText','setRainEffect','updateUI','sound','saveRun']) globalThis[name]=()=>{};
 ${settlement}
 function assertSim(ok,message){if(!ok)throw Error(message);}
 const isTea=typeof TEA_CONFIG!=='undefined';
 function begin(code,theme){challengeCode=code;challengeDay=buildChallenge(code);archive={scores:[],latest:null,titles:[],pages:[],friends:[]};initState();state.festival.theme=theme;}
 function eventChoice(event,ctx){
   if(event.id==='dance_club')event=festivalShow(event);
   let best=null,score=-Infinity;
   for(const choice of event.choices){
     if(choice.condition&&!choice.condition(ctx))continue;
     const cash=state.money,trial={...ctx};choice.apply(trial);
     const sold=Math.min(trial.availableStock,getMaxCapacity(),calculateDemand(trial,1));
     const merit=sold*trial.effectivePrice-trial.extraCost+(MAX_ROUNDS-state.round)*trial.popDelta*2.5;
     state.money=cash;
     if(merit>score){score=merit;best=choice;}
   }
   ctx.choiceTitle=best.title;best.apply(ctx);runBusinessSimulation(ctx);
 }
 showEventModal=eventChoice;
 function autoChicken(profile){
   // Three transparent heuristic policies, not a claim of a proven global Meta.
   const r=state.round;
   const schedule=profile===0?{1:['supplies','stamp','spice'],2:['sign','service'],3:['prep','queue'],4:['canopy']}:
       profile===1?{1:['stamp','queue'],2:['supplies','sign'],3:['service','prep'],4:['canopy']}:
       {1:['supplies','spice','sign'],2:['stamp','print'],3:['service','fryer']};
   for(const id of schedule[r]||[])buyUpgrade(id);
   let best={score:-Infinity};
   const prices=profile===1?[55,58,60,63,65]:profile===2?[70,73,75,78,80]:r<=2?[58,63,65,70]:[65,70,73,75];
   for(const price of prices)for(const promo of [null,...Object.keys(PROMOTIONS)]){
     if(promo&&!promoAvailable(PROMOTIONS[promo]))continue;
     const ctx=makeRoundPlan(promo,price), dry=forecastPlan(ctx),wet=forecastPlan(ctx,true);
     const dryDemand=calculateDemand(dry),wetDemand=calculateDemand(wet);
     const rain=PERIODS[r-1].rainChance,unit=getUnitCost();
     const cash=state.money-getPromoCost(PROMOTIONS[promo]||NO_PROMO)-(isTea?teaCost():0);
     const factor=profile===1?0.90:profile===2?1:0.96;
     const stock=Math.max(0,Math.min(getMaxCapacity(),Math.floor(cash/unit),Math.round((dryDemand*(1-rain)+wetDemand*rain)*factor)));
     const sales=Math.min(stock,dryDemand)*(1-rain)+Math.min(stock,wetDemand)*rain;
     const net=sales*price-stock*unit-ctx.promoCost;
     const future=r<=3?(price<=58?10:price<=63?5:0)*(MAX_ROUNDS-r)*3:0;
     const score=net+future;
     if(score>best.score)best={score,price,promo,stock};
   }
   state.price=best.price;state.promoId=best.promo;state.stockToBuy=best.stock;
 }
 function planTea(mode){
   if(!isTea)return;
   const t=state.tea,r=state.round,c=TEA_CONFIG;
   if(mode==='none')return;
   const chickenEstimate=Math.min(state.stockToBuy,calculateDemand(forecastPlan(makeRoundPlan())));
   const remaining=MAX_ROUNDS-r+1;
   // Dynamic gate uses current public forecast only, never future weather or tea draws.
   const potential=Math.min(c.capacity,5+chickenEstimate*.24)*11.5*remaining;
   const target=mode==='late'?r===3:mode==='dynamic'?potential>c.machineCost*1.25:r===1;
   if(!t.owned&&target)buyTeaMachine();
   if(!t.owned)return;
   t.priority=['single','single5','front','flex'].includes(mode)?'single':mode==='combo'?'combo':'arrival';
   t.discount=mode==='combo'?10:mode==='single'?0:5;
   if(mode==='only'){state.stockToBuy=0;state.promoId=null;t.discount=0;t.priority='single';}
   if(mode==='flex'){
     let best=-Infinity;
     const singles=5*(1-PERIODS[r-1].rainChance*(1-c.rainFactor));
     for(const d of c.discounts){const combos=chickenEstimate*c.conversion[c.discounts.indexOf(d)];
       const cups=Math.min(teaStockLimit(),Math.round(singles+combos));
       const singleSales=Math.min(cups,singles),comboSales=Math.min(Math.max(0,cups-singleSales),combos);
       const expected=singleSales*c.price+comboSales*(c.price-d)-cups*c.unitCost;
       if(expected>best){best=expected;t.discount=d;}
     }
   }
   const rate=c.conversion[c.discounts.indexOf(t.discount)];
   const demand=(mode==='only'?0:chickenEstimate*rate)+5*(1-PERIODS[r-1].rainChance*(1-c.rainFactor));
   t.stock=Math.min(teaStockLimit(),Math.max(0,Math.round(demand)));
 }
 function play(code,theme,profile,mode,replayActions){
   begin(code,theme); const actions=[],rows=[];
   for(let i=1;i<=6;i++){
     state.round=i;state.isSimulating=false;state.upgradeSpend=0;state.promoId=null;
     state.stockToBuy=0;if(isTea)state.tea.stock=0;
     if(i===2)state.route=profile===1?2:1;
     if(replayActions){const a=replayActions[i-1];for(const id of a.buy)buyUpgrade(id);state.price=a.price;state.promoId=a.promo;state.stockToBuy=a.stock;}
     else {
       // Additional stress policies reserve machine capital before chicken upgrades/stock.
       if(isTea&&['front','flex'].includes(mode)&&i===1) {buyTeaMachine();state.tea.stock=0;}
       if(mode!=='only')autoChicken(profile);
     }
     const before=[...state.upgrades];
     planTea(mode);
     if(isTea)state.stockToBuy=Math.min(state.stockToBuy,getStockLimit());
     const prev=i===1?[]:actions[i-2].installed;
     actions.push({buy:before.filter(id=>!prev.includes(id)),installed:before,price:state.price,promo:state.promoId,stock:state.stockToBuy});
     lastData=null;startRound();
     assertSim(lastData,'Round did not settle');
     assertSim(Number.isSafeInteger(state.money)&&state.money>=0,'Invalid cash');
     assertSim(state.money===INITIAL_MONEY+state.stats.totalRevenue-state.stats.totalCost,'Cash/ledger drift');
     assertSim(lastData.sold+lastData.wasted+lastData.sampled===state.stockToBuy,'Chicken conservation');
     if(lastData.tea){const t=lastData.tea;assertSim(t.combos<=lastData.sold&&t.combos+t.singles+t.waste===t.stock,'Tea conservation');assertSim(t.net===t.revenue-t.cost,'Tea accounting');}
     rows.push({money:state.money,pop:state.popularity,sold:lastData.sold,waste:lastData.wasted,customers:lastData.customers,referrals:state.pendingReferrals,returning:state.returning,regulars:state.regulars,quest:lastData.questWon,promise:lastData.promiseKept,weather:lastData.weather,event:lastData.choiceTitle,tea:lastData.tea||null});
   }
   const teaRows=rows.filter(r=>r.tea);
   return {profit:state.money-INITIAL_MONEY,rank:getRank(state.money-INITIAL_MONEY),bought:isTea&&state.tea.owned,teaNet:teaRows.reduce((n,r)=>n+r.tea.net,0)-(isTea&&state.tea.owned?TEA_CONFIG.machineCost:0),teaSold:teaRows.reduce((n,r)=>n+r.tea.singles+r.tea.combos,0),teaWaste:teaRows.reduce((n,r)=>n+r.tea.waste,0),chickenSold:rows.reduce((n,r)=>n+r.sold,0),actions,rows};
 }
 globalThis.api={play,begin,getState:()=>state,getConfig:()=>isTea?TEA_CONFIG:null,eval:code=>eval(code),nodes:null};
 `;
 vm.runInContext(hooks,context,{filename:'headless-hooks'});
 return {api:context.api,context,source,html,sha256:crypto.createHash('sha256').update(html).digest('hex'),node};
}
module.exports={loadGame};
