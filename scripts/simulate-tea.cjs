#!/usr/bin/env node
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {loadGame}=require('./chicken-headless.cjs');
const phase=Number(process.argv[2]||1),count=Number(process.argv[3]||10000);
const folder=process.argv[5]||`simulations/tea-v1.7/round-${phase}`;fs.mkdirSync(folder,{recursive:true});
const old=loadGame('past-versions/雞排2-1.6.4.html'), tea=loadGame(process.argv[4]||'雞排2.html');
fs.writeFileSync(path.join(folder,'candidate.html'),tea.html);
for(const f of ['chicken-headless.cjs','simulate-tea.cjs'])fs.copyFileSync(path.join('scripts',f),path.join(folder,f));
const groups={A:'none',B:'none',C:'early',D:'late',E:'only',F:'combo',G:'dynamic',H:'single'};
if(phase>=2)Object.assign(groups,{I:'single5',J:'front',K:'flex'});
const labels={I:'開局嘗試買機／單點優先／折5',J:'機器先買／單點優先／折5',K:'機器先買／動態折扣與備貨',A:'1.6.4 雞排基準',B:'1.7 不買紅茶機',C:'第一輪嘗試買紅茶機',D:'第三輪嘗試買紅茶機',E:'只賣紅茶',F:'第一輪買機／套餐優先／折10',G:'依公開預估決定投資',H:'第一輪買機／單點優先／不折扣'};
const all=[],samples=[];let regression=0;
const t0=Date.now();
for(let i=0;i<count;i++){
 const theme=i%5,profile=Math.floor(i/5)%3,seed=String(phase*100000+i);
 const a=old.api.play(seed,theme,profile,'none');
 const b=tea.api.play(seed,theme,profile,'none',a.actions);
 assert.deepEqual(JSON.parse(JSON.stringify(b.rows)),JSON.parse(JSON.stringify(a.rows)),`A/B seed ${seed}`);
 assert.equal(a.profit,b.profit);assert.equal(a.rank,b.rank);regression++;
 for(const [group,mode]of Object.entries(groups)){
  const r=group==='A'?a:group==='B'?b:tea.api.play(seed,theme,profile,mode);
  all.push({seed,theme,profile,group,profit:r.profit,delta:r.profit-a.profit,rank:r.rank,bought:+r.bought,teaNet:r.teaNet,teaSold:r.teaSold,teaWaste:r.teaWaste,chickenSold:r.chickenSold,discount0:r.rows.filter(x=>x.tea?.discount===0).length,discount5:r.rows.filter(x=>x.tea?.discount===5).length,discount10:r.rows.filter(x=>x.tea?.discount===10).length});
  if(i<15)samples.push({seed,theme,profile,group,...r});
 }
 if((i+1)%1000===0)console.log(`round ${phase}: ${i+1}/${count} scenarios (${Object.keys(groups).length*(i+1)} games), ${((Date.now()-t0)/1000).toFixed(1)}s`);
}
const fields=Object.keys(all[0]);fs.writeFileSync(path.join(folder,'runs.csv'),fields.join(',')+'\n'+all.map(r=>fields.map(f=>r[f]).join(',')).join('\n')+'\n');
fs.writeFileSync(path.join(folder,'sample-traces.json'),JSON.stringify(samples,null,2));
function stats(rows){const vals=rows.map(r=>r.profit).sort((a,b)=>a-b),avg=k=>rows.reduce((n,r)=>n+r[k],0)/rows.length;return {n:rows.length,mean:avg('profit'),median:vals[Math.floor(vals.length*.5)],p10:vals[Math.floor(vals.length*.1)],p90:vals[Math.floor(vals.length*.9)],max:vals.at(-1),meanDelta:avg('delta'),winRate:rows.filter(r=>r.delta>0).length/rows.length,lossRate:rows.filter(r=>r.profit<0).length/rows.length,goalRate:rows.filter(r=>r.profit>=3000).length/rows.length,sssRate:rows.filter(r=>r.rank==='SSS').length/rows.length,buyRate:avg('bought'),teaNet:avg('teaNet'),teaWaste:avg('teaWaste'),teaSold:avg('teaSold'),discount0:avg('discount0'),discount5:avg('discount5'),discount10:avg('discount10')};}
const summary={phase,scenarios:count,games:all.length,regressionPassed:regression,elapsedSeconds:(Date.now()-t0)/1000,baselineSHA256:old.sha256,candidateSHA256:tea.sha256,config:tea.api.getConfig(),groups:{},byTheme:{},byProfile:{}};
for(const g of Object.keys(groups))summary.groups[g]={label:labels[g],...stats(all.filter(r=>r.group===g))};
for(let t=0;t<5;t++){summary.byTheme[t]={};for(const g of Object.keys(groups))summary.byTheme[t][g]=stats(all.filter(r=>r.group===g&&r.theme===t));}
for(let p=0;p<3;p++){summary.byProfile[p]={};for(const g of Object.keys(groups))summary.byProfile[p][g]=stats(all.filter(r=>r.group===g&&r.profile===p));}
fs.writeFileSync(path.join(folder,'summary.json'),JSON.stringify(summary,null,2));
const pct=v=>(v*100).toFixed(1)+'%',num=v=>v.toFixed(1);
let md=`# 第 ${phase} 輪紅茶平衡模擬\n\n${count.toLocaleString()} 組情境，${all.length.toLocaleString()} 局完整六回合；A/B ${regression} 組逐回合相同。\n\n| 組別 | 平均淨利 | 比 A 增減 | 勝過 A | 虧損率 | SSS率 | 買機率 | 紅茶直接淨貢獻 | 平均報廢杯數 |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|\n`;
for(const [g,s]of Object.entries(summary.groups))md+=`| ${g} ${s.label} | ${num(s.mean)} | ${num(s.meanDelta)} | ${pct(s.winRate)} | ${pct(s.lossRate)} | ${pct(s.sssRate)} | ${pct(s.buyRate)} | ${num(s.teaNet)} | ${num(s.teaWaste)} |\n`;
md+='\n參數、分祭典／策略統計、程式雜湊見 summary.json；完整逐局資料見 runs.csv，前 15 組逐回合紀錄見 sample-traces.json。這是固定啟發式策略比較，並非人類趣味測試或全域最優策略證明。\n';
fs.writeFileSync(path.join(folder,'summary.md'),md);console.log(md);
