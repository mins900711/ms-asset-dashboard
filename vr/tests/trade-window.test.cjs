'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
require('../src/engine.js');
const V=globalThis.VR;
const ids=['minsu','bobae'];
const draft={quantity:0,rp:2500,steps:[true,true,true]};
function fixture(scheduled='2027-01-12'){
 const s=V.blank();s.baselineConfirmed=true;s.demo=false;
 for(const id of ids){
  const baseline={cycleDate:V.addDays(scheduled,-14),asOf:V.addDays(scheduled,-14),v:10000,price:100,principal:11000,assets:12000,pool:2000,holdings:100,source:'baseline',quantity:null,account:id};
  s.accounts[id]={id,baseline,history:[],weekly:[]};
 }
 return s;
}
function price(day,amount=100){return {date:V.addDays(day,-1),actualDate:V.previousUSClose(day),price:amount,confirmed:true};}
let passed=0;
function test(label,fn){fn();passed++;console.log('PASS',label);}
test('KR year-end, US Christmas early close and New Year weekend',()=>{
 assert.deepEqual(V.tradeDays('2026-12-29'),['2026-12-23','2026-12-24','2026-12-28','2026-12-29','2026-12-30','2027-01-04','2027-01-05']);
 assert.equal(V.previousUSClose('2027-01-04'),'2026-12-31');
 assert.equal(V.previousUSClose('2026-12-28'),'2026-12-24');
});
test('KR holiday Tuesday excluded and Korean-only holiday still supplies US price',()=>{
 assert.deepEqual(V.tradeDays('2027-02-09'),['2027-02-03','2027-02-04','2027-02-05','2027-02-10','2027-02-11','2027-02-12']);
 assert.equal(V.previousUSClose('2027-02-10'),'2027-02-09');
 assert.equal(V.jointDay('2028-10-05'),false);
 assert.equal(V.jointDay('2026-06-03'),false);
 assert.equal(V.jointDay('2027-07-19'),false);
});
test('US-only closures, early closes and non-market holidays',()=>{
 assert.equal(V.previousUSClose('2027-01-19'),'2027-01-15');
 assert.equal(V.previousUSClose('2027-03-29'),'2027-03-25');
 assert.equal(V.jointDay('2027-07-05'),false);
 assert.equal(V.jointDay('2028-07-04'),false);
 assert.equal(V.jointDay('2027-11-11'),true);
 assert.equal(V.jointDay('2027-11-26'),true);
 assert.equal(V.previousUSClose('2027-11-26'),'2027-11-24');
 assert.equal(V.previousUSClose('2028-01-03'),'2027-12-31');
});
test('NY winter & DST clocks reject the unfinished session',()=>{
 for(const [day,hour] of [['2027-01-11',21],['2027-06-14',20]]){
  const close=Date.parse(day+'T'+hour+':00Z');
  assert.equal(V.quoteReady(day,new Date(close-1)),false);
  assert.equal(V.quoteReady(day,new Date(close)),true);
 }
});
test('only listed dates pass both entry and save',()=>{
 for(const scheduled of ['2027-01-12','2027-02-09','2027-09-21','2028-07-04','2028-10-03']){
  const s=fixture(scheduled),days=V.tradeDays(scheduled);
  assert.equal(days.filter(d=>d<scheduled).length,3);assert.equal(days.filter(d=>d>scheduled).length,3);
  for(let i=-12;i<=12;i++){
   const day=V.addDays(scheduled,i);s.quote=price(day);
   assert.equal(V.canTrade(s,'minsu',day).ok,days.includes(day),day);
   if(!days.includes(day))assert.throws(()=>V.complete(s,'minsu',draft,day));
   else assert.equal(V.complete(s,'minsu',draft,day).actualTradeDate,day);
  }
 }
});
test('full calendar sweep across consecutive real cycles',()=>{
 for(let d='2026-01-13';d<='2032-12-31';d=V.addDays(d,14)){
  const days=V.tradeDays(d);
  assert.equal(days.length,V.jointDay(d)?7:6,d);
  assert.ok(days.every(x=>V.jointDay(x)&&V.previousUSClose(x)<x));
  assert.equal(days.filter(x=>x<d).length,3);
  assert.equal(days.filter(x=>x>d).length,3);
  for(let day=days[0];day<=days.at(-1);day=V.addDays(day,1))assert.equal(days.includes(day),V.jointDay(day));
 }
 assert.deepEqual(V.tradeDays('2099-01-06'),[]);
});
test('no stale quote, date rollover, split or conflict can finalize a trade',()=>{
 const s=fixture(),d='2027-01-11';
 for(const extra of [{actualDate:'2027-01-07'},{date:'2027-01-11'},{hasConflict:true},{hasSplit:true},{confirmed:false},{price:0}]){
  s.quote={...price(d),...extra};assert.throws(()=>V.complete(s,'minsu',draft,d));
 }
 s.quote=price(d);assert.throws(()=>V.complete(s,'minsu',{...draft,actualTradeDate:'2027-01-08'},d));
 assert.throws(()=>V.complete(s,'minsu',{...draft,quote:99},d));
});
test('independent actual dates and price, no nominal drift, duplicate or double contribution',()=>{
 const s=fixture();
 for(const [id,d,amount] of [['minsu','2027-01-07',96],['bobae','2027-01-15',102]]){
  s.quote=price(d,amount);const r=V.complete(s,id,draft,d);s.records.push(r);
  assert.equal(r.cycleDate,'2027-01-12');assert.equal(r.asOf,d);assert.equal(r.price,amount);
  assert.equal(r.rpMaturity,V.addDays(d,14));assert.equal(r.quoteDate,V.previousUSClose(d));
  assert.equal(r.principal,11500);assert.equal(V.cycleFor(s,id),'2027-01-26');
  assert.deepEqual(V.historyDates(r),{cycleStart:'2026-12-29',cycleEnd:'2027-01-11',tradeDate:d});
  assert.throws(()=>V.complete(s,id,draft,d));
  s.quote=price('2027-01-12');assert.throws(()=>V.complete(s,id,draft,'2027-01-12'));
 }
 s.accounts.minsu.history.push({...s.records[0],source:'excel',cycleDate:'2026-12-29'});
 assert.equal(V.accountTradeHistory(s,'minsu').length,1);
 assert.equal(V.accountTradeHistory(s,'minsu')[0].price,96);
 V.validateState(JSON.parse(JSON.stringify(s)));
 const broken=structuredClone(s);broken.records[0].asOf='2027-01-12';assert.throws(()=>V.validateState(broken));
});
test('legacy scheduled app and imported rows remain readable',()=>{
 const s=fixture(),day='2027-01-12';s.quote=price(day);
 const r=V.complete(s,'bobae',draft,day);delete r.actualTradeDate;s.records.push(r);
 assert.equal(V.historyDates(r).tradeDate,day);V.validateState(s);
});
// Run the executable client with a fake clock and no network or real data.
const fields={};
const doc={querySelector(id){return fields[id]||null;},querySelectorAll(){return [];},addEventListener(){}};
for(const id of ['#app','#import-file','#gate-form'])fields[id]={addEventListener(){}};
const u=vm.createContext({console,Intl,Date,AbortController,structuredClone,clearTimeout,setTimeout,document:doc,
 sessionStorage:{getItem(){return null},setItem(){}},addEventListener(){},assert});
u.window=u;
const run=source=>vm.runInContext(source,u);
if(process.argv[2])run(fs.readFileSync(process.argv[2],'utf8').match(/<script>([\s\S]*?)<\/script>/)[1]);
else for(const file of ['engine.js','prices.js','app.js'])run(fs.readFileSync(path.join(__dirname,'../src',file),'utf8'));
u.fixture=fixture;
run(`state=fixture();unlocked=true;view='trade';let day='2027-01-11',messages=[];
 VR.today=()=>day;VR.quoteReady=()=>true;persist=()=>{};render=()=>{};toast=(m)=>messages.push(m);`);
function feed(day,actualDate,amount,flags={}){
 u.dayTest=day;u.dataTest={basis:{basisDate:V.addDays(day,-1),actualDate,price:amount,...flags}};
 run('day=dayTest;prices=dataTest;applyAutomaticQuote(prices)');
}
test('Monday rejects stale Thursday and displays Friday, matches settings and order view',()=>{
 feed('2027-01-11','2027-01-07',99);
 assert.equal(run('tradeGate().ok'),false);assert.equal(run('state.quote'),null);
 feed('2027-01-11','2027-01-08',100);
 assert.equal(run('tradeGate().ok'),true);assert.match(run('tradeView()'),/2027-01-08 · \$100/);
 assert.match(run('settingsView()'),/readonly value="2027-01-08"/);
 assert.equal(run('neededBasis()'),'2027-01-10');
});
test('actual four-step UI, saved history, CSV, completion and separate RP date',()=>{
 fields['[data-trade-day]']={dataset:{tradeDay:'2027-01-11'}};
 fields['#step-check']={checked:true};fields['#trade-qty']={value:'0'};fields['#rp-amount']={value:'2500'};fields['#final-check']={checked:true};
 run('nextStep()');assert.equal(run('step'),1);assert.match(run('tradeView()'),/2027-01-08 미국장 종가/);
 run('nextStep();nextStep()');assert.equal(run('step'),3);
 assert.match(run('tradeView()'),/2027-01-25/);assert.match(run('tradeView()'),/2027-01-26/);
 run('nextStep()');assert.equal(run('state.records.length'),1);
 assert.match(run('tradeView()'),/실제 거래일 2027-01-11/);
 run("lastResult=null");assert.match(run('tradeView()'),/기록 완료/);
 assert.match(run('historyView()'),/예정 2027-01-12/);
 assert.match(run('historyView()'),/미국 종가 2027-01-08/);
 run('let csv;download=(name,text)=>csv=text;exportCSV()');
 assert.match(run('csv'),/"2027-01-12","2027-01-08"/);
});
test('overnight draft guarded, other account independent, stale manual value rejected',()=>{
 run("account='bobae';step=0;nextStep()");assert.equal(run('step'),1);
 feed('2027-01-13','2027-01-12',104);
 assert.equal(run('state.quote.price'),104);assert.equal(run('state.records[0].price'),100);
 assert.match(run('tradeView()'),/미완료 입력 초기화/);
 run('nextStep()');assert.equal(run('state.records.length'),1);
 assert.equal(run("state.drafts['bobae-2027-01-12'].actualTradeDate"),'2027-01-11');
 fields['#quote-date']={value:'2027-01-13'};fields['#actual-date']={value:'2027-01-08'};
 fields['#quote-confirm']={checked:true};fields['#quote-price']={value:'105'};
 run('saveQuote()');assert.equal(run('state.quote.price'),104);
 fields['#actual-date'].value='2027-01-12';run('saveQuote()');assert.equal(run('state.quote.price'),105);
 assert.equal(run('Object.keys(state.drafts).length'),1);
 feed('2027-01-13','2027-01-12',103);assert.equal(run('state.quote.price'),105);
 feed('2027-01-13','2027-01-12',103,{hasSplit:true});assert.equal(run('state.quote.confirmed'),false);
 assert.match(run('tradeView()'),/주식분할/);
});
test('holiday lock, next-day US close and actual-date completion',()=>{
 run("state=fixture('2027-02-09');account='minsu';step=0");
 feed('2027-02-09','2027-02-08',100);
 assert.match(run('tradeView()'),/휴장일/);assert.doesNotMatch(run('tradeView()'),/STEP 01/);
 feed('2027-02-10','2027-02-09',100);
 fields['[data-trade-day]'].dataset.tradeDay='2027-02-10';
 assert.match(run('tradeView()'),/STEP 01/);
 run('nextStep();nextStep();nextStep();nextStep()');
 assert.equal(run('state.records[0].quoteDate'),'2027-02-09');assert.equal(run('state.records[0].asOf'),'2027-02-10');
});
console.log(passed,'trade window tests passed');
