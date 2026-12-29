(function(root){
'use strict';
const DAY=86400000;
const finite=(v)=>typeof v==='number'&&Number.isFinite(v);
const round=(v,n=2)=>Math.sign(v)*Math.round((Math.abs(v)+Number.EPSILON*Math.max(1,Math.abs(v)))*10**n)/10**n;
const floor=(v,n=0)=>Math.floor((v+1e-10)*10**n)/10**n;
const dateMs=(s)=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))throw Error('날짜를 확인해 주세요.');const d=Date.parse(s+'T00:00:00Z');if(!finite(d)||new Date(d).toISOString().slice(0,10)!==s)throw Error('올바른 날짜가 아닙니다.');return d;};
const addDays=(s,n)=>new Date(dateMs(s)+n*DAY).toISOString().slice(0,10);
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
// Weekday closures in each exchange's local calendar (MMDD). Short days count.
// KR: https://astro.kasi.re.kr/kor/life/post/calendarData?year=2027
// Include KRX year-end close, Labor Day and national elections.
// US: https://www.nyse.com/trade/hours-calendars (US equities, not bank holidays).
// 2029+ are projections. Review each published calendar and exceptional closures.
const closures={
 KR:{
  2025:'0101 0127 0128 0129 0130 0303 0501 0505 0506 0603 0606 0815 1003 1006 1007 1008 1009 1225 1231',
  2026:'0101 0216 0217 0218 0302 0501 0505 0525 0603 0717 0817 0924 0925 1005 1009 1225 1231',
  2027:'0101 0208 0209 0301 0503 0505 0513 0719 0816 0914 0915 0916 1004 1011 1227 1231',
  2028:'0126 0127 0128 0301 0412 0501 0502 0505 0606 0717 0815 1002 1003 1004 1005 1009 1225 1229',
  2029:'0101 0212 0213 0214 0301 0501 0507 0521 0606 0717 0815 0921 0924 1003 1009 1225 1231',
  2030:'0101 0204 0205 0301 0327 0501 0506 0509 0606 0612 0717 0815 0911 0912 0913 1003 1009 1225 1231',
  2031:'0101 0122 0123 0124 0303 0501 0505 0528 0606 0717 0815 0930 1001 1002 1003 1009 1225 1231',
  2032:'0101 0210 0211 0212 0301 0414 0503 0505 0517 0719 0816 0920 0921 1004 1011 1227 1231'
 },
 US:{
  2025:'0101 0109 0120 0217 0418 0526 0619 0704 0901 1127 1225',
  2026:'0101 0119 0216 0403 0525 0619 0703 0907 1126 1225',
  2027:'0101 0118 0215 0326 0531 0618 0705 0906 1125 1224',
  2028:'0117 0221 0414 0529 0619 0704 0904 1123 1225',
  2029:'0101 0115 0219 0330 0528 0619 0704 0903 1122 1225',
  2030:'0101 0121 0218 0419 0527 0619 0704 0902 1128 1225',
  2031:'0101 0120 0217 0411 0526 0619 0704 0901 1127 1225',
  2032:'0101 0119 0216 0326 0531 0618 0705 0906 1125 1224'
 }
};
function marketOpen(day,market){
 const weekday=new Date(dateMs(day)).getUTCDay(),list=closures[market][day.slice(0,4)];
 // Padding for the last December cycle in the supported range.
 if(day>='2033-01-01'&&day<='2033-01-10')return weekday!==0&&weekday!==6;
 if(!list)return null;
 return weekday!==0&&weekday!==6&&!list.split(' ').includes(day.slice(5,7)+day.slice(8));
}
function jointDay(day){return marketOpen(day,'KR')&&marketOpen(day,'US');}
function tradeDays(scheduled){
 if(!closures.KR[scheduled.slice(0,4)])return [];
 const open=jointDay(scheduled);
 if(open===null)return [];
 const days=open?[scheduled]:[];
 for(const delta of [-1,1]){
  let day=scheduled,remaining=3;
  while(remaining){
   day=addDays(day,delta);
   const eligible=jointDay(day);
   if(eligible===null)return [];
   if(eligible){days.push(day);remaining--;}
  }
 }
 return days.sort();
}
// For a KST daytime order, only the US session before that calendar date qualifies.
// Korean holidays can affect eligibility but never cause a US close to be skipped.
function previousUSClose(day){
 do{day=addDays(day,-1);}while(marketOpen(day,'US')===false);
 return marketOpen(day,'US')?day:null;
}
function quoteReady(day,now=new Date()){
 if(!day)return false;
 const ny=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(now);
 const part=k=>ny.find(p=>p.type===k).value;
 const date=[part('year'),part('month'),part('day')].join('-');
 // Use the regular closing hour as a conservative cutoff for manual entry.
 return day<date||(day===date&&Number(part('hour'))>=16);
}
function nextV(v,pool,contribution=500,g=10){if(!finite(v)||v<=0||!finite(pool)||pool<0||!finite(contribution)||contribution<0||!finite(g)||g<=0)throw Error('V와 Pool 설정을 확인해 주세요.');return v*round(1+pool/v/g,3)+contribution;}
function plan({v,holdings,pool,price,contribution=500,band=.2,usage=.75}){
 if(![v,holdings,pool,price,contribution,band,usage].every(finite)||v<=0||price<=0||holdings<0||!Number.isInteger(holdings)||pool<0||contribution<0||band<=0||band>=1||usage<0||usage>1)throw Error('계산 입력값을 확인해 주세요.');
 const low=v*(1-band),high=v*(1+band),stock=holdings*price;
 // Pool already contains the preceding funded period's deposit. Today's deposit follows the order.
 const excelBudget=floor(pool*usage,2),budget=excelBudget;
 let quantity=0;
 if(stock>high+1e-8)quantity=-Math.min(holdings,Math.floor((stock-high)/price+1e-10)+1);
 else if(stock<low-1e-8){const needed=Math.ceil((low-stock)/price-1e-10),excelAmount=floor(Math.min(excelBudget,needed*price),2);if(excelAmount>price+1e-9)quantity=Math.min(Math.floor((excelAmount+1e-9)/price),Math.floor((pool+1e-9)/price));}
 return {v,low,high,stock,budget,quantity,amount:round(Math.abs(quantity)*price),limited:quantity>=0&&stock<low&&budget<Math.ceil((low-stock)/price-1e-10)*price,action:quantity>0?'매수':quantity<0?'매도':'유지',reserve:round(pool*(1-usage)+contribution)};
}
// Exact cached workbook M-column expression, including transactions already entered.
function excelRemaining({v,holdings,pool,price,contribution,amount,prevPool,first=false}){
 const low=v*.8,high=v*1.2,stock=holdings*price;
 if(stock>high)return -(Math.floor((stock-high)/price)+1)*price;
 const base=first?pool+contribution:prevPool+contribution;
 const max=floor(Math.min(base*.75-amount,Math.ceil((low-stock)/price)*price),2);
 if(pool<base*.25||price>=max)return 0;
 if(stock<low)return max;
 return 0;
}
function currentAccount(state,id){const a=state.accounts[id];if(!a)throw Error('계좌를 찾을 수 없습니다.');const records=state.records.filter(r=>r.account===id).sort((a,b)=>a.cycleDate.localeCompare(b.cycleDate));return records.length?records[records.length-1]:a.baseline;}
function cycleFor(state,id){return addDays(currentAccount(state,id).cycleDate,14);}
function tradePeriod(tradeDate){
 return {cycleStart:addDays(tradeDate,-14),cycleEnd:addDays(tradeDate,-1),tradeDate};
}
function historyDates(record){
 // Excel history keys the closing period by its start. App trades and funded
 // checkpoints key the next period by the scheduled Tuesday, even if moved.
 const keyedByTrade=record.source==='web'||record.source==='excel_checkpoint';
 const dates=tradePeriod(keyedByTrade?record.cycleDate:addDays(record.cycleDate,14));
 if(record.quantity===null||record.source==='baseline')dates.tradeDate=null;
 else if(record.source==='web'&&record.actualTradeDate)dates.tradeDate=record.actualTradeDate;
 return dates;
}
function accountTradeHistory(state,id){
 const records=[...state.accounts[id].history,...state.records.filter(row=>row.account===id)];
 const dated=records.map(row=>({...row,...historyDates(row)}));
 // A completed app trade takes precedence over the imported row for its scheduled period.
 const appByDate=new Map(dated.filter(row=>row.source==='web'&&row.tradeDate).map(row=>[row.cycleStart,row]));
 return dated.filter(row=>!row.tradeDate||(appByDate.get(row.cycleStart)??row)===row);
}
function orderPlan(state,id){const a=currentAccount(state,id);return plan({v:a.v,holdings:a.holdings,pool:a.pool,price:state.quote.price,contribution:state.settings.contribution});}
function quoteValid(state,date){
 const q=state.quote,expected=previousUSClose(date);
 return !!(q&&expected&&finite(q.price)&&q.price>0&&q.confirmed&&!q.hasSplit&&!q.hasConflict&&
  q.date===addDays(date,-1)&&(q.actualDate||q.date)===expected);
}
function canTrade(state,id,clock=today()){
 const date=cycleFor(state,id),days=tradeDays(date);
 if(!state.baselineConfirmed)return {ok:false,reason:'최신 계좌 잔고를 확인해 주세요.'};
 if(!days.length)return {ok:false,reason:'이 회차의 한·미 휴장일 달력을 업데이트해야 합니다.'};
 if(!days.includes(clock)){
  const reason=clock>days.at(-1)?'거래 가능 기간이 지났습니다. 미기록 회차와 기준 잔고를 확인해 주세요.':
   clock<days[0]?'아직 거래 기간이 아닙니다.':'오늘은 주말이거나 한국 또는 미국의 휴장일입니다.';
  return {ok:false,reason};
 }
 if([...state.records,...state.accounts[id].history].some(r=>r.account===id&&r.source==='web'&&
   (r.cycleDate===date||(r.actualTradeDate||r.cycleDate)===clock)))return {ok:false,reason:'이미 저장한 거래입니다.'};
 if(!quoteValid(state,clock))return {ok:false,reason:previousUSClose(clock)+' 미국장 종가를 확인해 주세요.'};
 return {ok:true,reason:''};
}
function validateBaseline(b){if(!b||![b.v,b.pool,b.holdings,b.principal].every(finite)||b.v<=0||b.pool<0||b.principal<=0||b.holdings<0||!Number.isInteger(b.holdings))throw Error('기준 잔고의 숫자를 확인해 주세요.');dateMs(b.cycleDate);dateMs(b.asOf);if(new Date(dateMs(addDays(b.cycleDate,14))).getUTCDay()!==2)throw Error('다음 거래일은 화요일이어야 합니다.');}
function validateState(s){
 if(!s||s.schemaVersion!==1||!s.accounts||!Array.isArray(s.records)||!s.drafts||typeof s.drafts!=='object')throw Error('지원하는 VR 백업 파일이 아닙니다.');
 for(const id of ['minsu','bobae']){const a=s.accounts[id];if(!a||a.id!==id||!Array.isArray(a.history)||!Array.isArray(a.weekly))throw Error('계좌 기록이 누락되어 있습니다.');validateBaseline(a.baseline);for(const r of [...a.history,...a.weekly]){if(!r||!finite(r.assets)||!finite(r.principal)||r.principal<=0||!finite(r.price)||r.price<=0)throw Error('과거 자산 기록의 숫자를 확인해 주세요.');dateMs(r.date||r.asOf);}}
 const keys=new Set();
 for(const r of s.records){if(!['minsu','bobae'].includes(r.account)||!Number.isInteger(r.quantity)||!finite(r.pool)||r.pool<0||!finite(r.v)||r.v<=0||!finite(r.principal)||r.principal<=0||!Number.isInteger(r.holdings)||r.holdings<0||!finite(r.price)||r.price<=0||!finite(r.assets)||!finite(r.contribution)||r.contribution<0)throw Error('거래 기록이 올바르지 않습니다.');dateMs(r.cycleDate);dateMs(r.asOf);
  if(r.actualTradeDate!=null){
   dateMs(r.actualTradeDate);dateMs(r.quoteDate);
   if(r.actualTradeDate!==r.asOf||r.quoteDate>=r.actualTradeDate||new Date(dateMs(r.cycleDate)).getUTCDay()!==2)throw Error('실거래일과 종가일을 확인해 주세요.');
  }
  const k=r.account+'-'+r.cycleDate;if(keys.has(k))throw Error('중복 거래 회차가 있습니다.');keys.add(k);}
 if(!s.settings||s.settings.contribution!==500||s.settings.band!==.2||s.settings.g!==10||s.settings.poolUsage!==.75||s.settings.rpDays!==14)throw Error('현재 버전은 회당 $500, G=10, ±20%, Pool 75%, RP 14일 설정을 지원합니다.');
 if(s.quote&&(!finite(s.quote.price)||s.quote.price<=0))throw Error('종가가 올바르지 않습니다.');if(s.quote)dateMs(s.quote.date);
 return s;
}
function complete(state,id,draft,clock=today()){
 const gate=canTrade(state,id,clock);if(!gate.ok)throw Error(gate.reason);
 const date=cycleFor(state,id),prev=currentAccount(state,id);
 if(state.records.some(r=>r.account===id&&r.cycleDate===date))throw Error('이미 저장한 회차입니다.');
 if(!draft||!Array.isArray(draft.steps)||!draft.steps.slice(0,3).every(Boolean)||draft.steps.length<3)throw Error('RP 매도, 주식 거래, $500 환전을 순서대로 완료해 주세요.');
 if((draft.actualTradeDate&&draft.actualTradeDate!==clock)||(draft.quoteDate&&draft.quoteDate!==previousUSClose(clock))||
  (draft.quote!=null&&draft.quote!==state.quote.price))throw Error('진행 중 거래의 날짜 또는 종가가 다릅니다. 거래 내역을 확인해 주세요.');
 if(!Number.isInteger(draft.quantity)||!finite(draft.rp)||draft.rp<0||Math.abs(draft.rp*100-Math.round(draft.rp*100))>1e-7)throw Error('거래수량과 RP 금액(소수 둘째 자리)을 입력해 주세요.');
 if(prev.holdings+draft.quantity<0)throw Error('보유 수량보다 많이 매도할 수 없습니다.');
 const p=orderPlan(state,id);
 if(Math.abs(draft.quantity)>Math.abs(p.quantity))throw Error('실제 수량이 계산 수량을 초과합니다. 기준 잔고를 확인해 주세요.');
 if(Math.sign(draft.quantity)!==Math.sign(p.quantity)&&draft.quantity!==0)throw Error('계산된 매수·매도 방향과 실제 거래 방향이 다릅니다.');
 // The observed final RP is the next Pool, including this cycle's completed deposit.
 const vBasisPool=draft.rp;
 const record={id:id+'-'+date,account:id,cycleDate:date,actualTradeDate:clock,asOf:clock,v:nextV(prev.v,vBasisPool,500),orderV:p.v,vBasisPool,holdings:prev.holdings+draft.quantity,pool:draft.rp,price:state.quote.price,principal:prev.principal+500,quantity:draft.quantity,contribution:500,source:'web',rpMaturity:addDays(clock,14),quoteDate:previousUSClose(clock),createdAt:new Date().toISOString()};
 record.assets=record.holdings*record.price+record.pool;
 // RP is the observed ending balance. Execution price, fees and interest cannot be separated from two inputs.
 record.cashReconciliation=round(record.pool-(prev.pool+500-draft.quantity*record.price));
 return record;
}
function blank(){return {schemaVersion:1,updatedAt:new Date().toISOString(),accounts:{},records:[],drafts:{},settings:{contribution:500,band:.2,g:10,poolUsage:.75,rpDays:14},quote:null,baselineConfirmed:false};}
root.VR={round,floor,dateMs,addDays,today,marketOpen,jointDay,tradeDays,previousUSClose,quoteReady,nextV,plan,excelRemaining,currentAccount,cycleFor,tradePeriod,historyDates,accountTradeHistory,orderPlan,quoteValid,canTrade,validateBaseline,validateState,complete,blank};
})(typeof window!=='undefined'?window:globalThis);
