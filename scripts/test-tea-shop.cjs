const {loadGame}=require('./chicken-headless.cjs');
const game=loadGame('雞排2.html');
game.api.eval(`
begin('SHOP',3);
buyTeaGear('teaTank');choosePromo('teaFlash');
assertSim(!state.tea.teaTank&&!state.promoId&&state.money===3000,'locked');
buyTeaMachine();buyTeaGear('teaTank');buyTeaGear('comboBoard');buyTeaGear('teaTank');
assertSim(state.money===2080 && teaCapacity()===28 && !state.upgrades.size,'purchase');
setTeaOption('stock',28);choosePromo('teaFlash');startRound();
assertSim(lastData.tea.extraSingles===(lastData.weather==='rain'?2:6),'flash demand');
assertSim(state.money===3000+state.stats.totalRevenue-state.stats.totalCost,'ledger');
for(const [name,sold,stock,discount,weather,change,fee] of [
 ['快閃晴天',20,20,0,'dry',{extraSingles:6},65],
 ['快閃雨天',20,20,0,'rain',{extraSingles:2},65],
 ['快閃缺茶',60,10,5,'dry',{extraSingles:6},65],
 ['立牌不折',40,20,0,'dry',{comboBoard:true},160],
 ['立牌折10庫存充足',20,20,10,'dry',{comboBoard:true},160],
 ['立牌折5',40,20,5,'dry',{comboBoard:true},160],
 ['立牌折10',40,20,10,'dry',{comboBoard:true},160],
 ['茶桶尖峰',60,20,10,'dry',{stock:28},110],
 ['茶桶離峰',20,20,5,'dry',{stock:28},110]
]){
 let sum=0, added=0;
 for(let seed=0;seed<1000;seed++){
   const rounds=change.extraSingles?1:6;
   sum-=fee;
   for(let round=1;round<=rounds;round++){
     const args={sold,stock,discount,weather,round,seed,priority:'arrival'};
     const after=calculateTea({...args,...change}),before=calculateTea(args);
     sum+=after.net-before.net;
     added+=after.comboDemand-before.comboDemand;
   }
 }
 if(change.comboBoard)assertSim(Math.abs(added/(6000*sold)-({0:.08,5:.06,10:.04})[discount])<.005,'Board lift at '+discount);
 console.log(name,sum/1000);
}
`);
