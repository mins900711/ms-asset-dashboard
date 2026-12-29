let prices=null,pricesLoading=false,pricesError='',priceSymbol='TQQQ',allPrices=false;
async function readDailyPrices(basisDate,sinceDate){await ensureSession();const r=await fetch(cfg.url+'/rest/v1/rpc/vr_daily_prices',{method:'POST',headers:{apikey:cfg.key,'Content-Type':'application/json'},body:JSON.stringify({p_token:session.token,p_data:{basisDate,sinceDate}}),signal:AbortSignal.timeout(18000)});const d=await r.json();if(!r.ok)throw Error(d.message||'종가 기록을 불러오지 못했습니다.');if(d?.error){if(d.error==='session_expired')lockGate();throw Error(errors[d.error]||d.error);}return d;}
// The database cutoff is yesterday (KST). The returned US session can be earlier.
function neededBasis(){return VR.addDays(VR.today(),-1);}
function priceSince(){
 return active()?['minsu','bobae'].map(id=>VR.currentAccount(state,id).asOf).sort()[0]:VR.addDays(neededBasis(),-14);
}
function started(d){return d?.steps?.some(Boolean)||d?.quantity!=null||d?.rp!=null;}
function draftToday(d){return started(d)&&(!d.actualTradeDate||d.actualTradeDate===VR.today());}
function quoteIssue(q=prices?.basis){
 if(!q||q.basisDate!==neededBasis())return '';
 if(q.hasSplit)return '주식분할이 확인되었습니다. 보유 수량과 가격 단위를 확인해 주세요.';
 if(q.hasConflict)return '종가 출처의 값이 서로 다릅니다. 가격을 확인해 주세요.';
 return '';
}
function usableBasis(q){
 return !!q&&q.basisDate===neededBasis()&&q.actualDate===VR.previousUSClose(VR.today())&&
  Number.isFinite(q.price)&&q.price>0&&VR.quoteReady(q.actualDate)&&!quoteIssue(q);
}
function applyAutomaticQuote(data){
 const q=data?.basis,day=VR.today();
 if(!active()||!q||q.basisDate!==neededBasis())return;
 if(quoteIssue(q)){
  if(state.quote?.confirmed&&state.quote.date===q.basisDate){state.quote.confirmed=false;persist();}
  return;
 }
 if(!usableBasis(q)||!['minsu','bobae'].some(id=>VR.tradeDays(VR.cycleFor(state,id)).includes(day)))return;
 if(VR.quoteValid(state,day)&&(state.quote.source==='manual'||Object.values(state.drafts).some(draftToday)||state.quote.price===q.price))return;
 state.quote={price:q.price,date:q.basisDate,actualDate:q.actualDate,source:'automatic_daily',confirmed:true};
 persist();
}
async function loadDailyPrices(){if(!session||!unlocked)return;pricesLoading=true;pricesError='';try{const date=neededBasis(),d=await readDailyPrices(date,priceSince());if(!unlocked||date!==neededBasis())return;if(!Array.isArray(d?.rows))throw Error('종가 기록 응답이 올바르지 않습니다.');prices=d;applyAutomaticQuote(d);}catch(e){pricesError=e.message;}finally{pricesLoading=false;if(unlocked)render();}}
async function refreshDailyPrices(){if(pricesLoading)return;pricesLoading=true;pricesError='';render();try{const r=await api('/functions/v1/vr-daily-prices',{method:'POST',body:{}});if(r.status==='partial')toast('일부 종목 수집을 마치지 못했습니다. 저장된 기록을 확인해 주세요.',true);else toast(r.skipped?'최근 수집 기록을 불러옵니다.':'최신 종가를 수집했습니다.');}catch(e){pricesError=e.message;toast(e.message,true);}finally{pricesLoading=false;await loadDailyPrices();}}
function collectionTime(v){return v?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(v)):'아직 없음';}
function priceSummary(){const last=prices?.latest;if(!last)return pricesError?`<div class="banner">${icon('warning')}종가 기록 조회 실패 · ${E(pricesError)}</div>`:'';const failed=prices.collection?.status==='error'||prices.collection?.status==='partial';return `<div class="price-summary"><span>${icon('chart')}최근 미국장 종가 <b>${E(last.date)}</b> · TQQQ <b>${usd(last.price,4)}</b>${failed?' · 수집 재시도 대기':''}</span><button data-nav="prices">종가 기록 ${icon('arrow')}</button></div>`;}
function priceChart(){let rows=(prices?.rows||[]).filter(r=>Number.isFinite(r[priceSymbol==='TQQQ'?'tqqq':'spy'])).slice(-120);if(!rows.length)return '<div class="no-data">아직 저장된 종가가 없습니다.</div>';const key=priceSymbol==='TQQQ'?'tqqq':'spy',values=rows.map(r=>r[key]),low=Math.min(...values),high=Math.max(...values),span=high-low||1,W=520,H=240,pad=50;const x=i=>pad+i*(W-pad*2)/Math.max(1,rows.length-1),y=v=>H-28-(v-low)/span*(H-50);const line=rows.map((r,i)=>(i?'L':'M')+x(i).toFixed(2)+','+y(r[key]).toFixed(2)).join(' ');return `<svg class="chart price-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${priceSymbol} 최근 120개 기록의 종가 그래프"><path d="M${pad},${H-28}H${W-pad}" stroke="#e1e8e5" fill="none"/><path d="${line}" stroke="#437e65" stroke-width="2.4" fill="none"/>${[0,rows.length-1].map(i=>`<text x="${x(i)}" y="${H-7}" text-anchor="${i?'end':'start'}">${rows[i].date}</text>`).join('')}<text x="8" y="24">$${money(high,2)}</text><text x="8" y="${H-30}">$${money(low,2)}</text></svg>`;}
function pricesView(){const rows=(prices?.rows||[]).slice().reverse(),stats=prices?.stats,run=prices?.collection;return `${heading('종가 기록','미국 거래일별 TQQQ · SPY 종가를 보관합니다.',`<button class="btn" data-action="prices-refresh" ${pricesLoading?'disabled':''}>${pricesLoading?'수집 중…':'지금 수집'}</button>`)}${pricesError?`<div class="banner">${E(pricesError)}</div>`:''}<article class="card"><div class="panel-head"><div><h2>매일 쌓이는 종가</h2><p>화~토 오전 7:20 수집 · 8:20 재시도 (한국시간)</p></div><div class="segmented">${['TQQQ','SPY'].map(id=>`<button data-price-symbol="${id}" class="${priceSymbol===id?'active':''}">${id}</button>`).join('')}</div></div>${priceChart()}<div class="chart-summary"><div>저장한 날짜<strong>${stats?money(stats.dates,0)+'일':'—'}</strong></div><div>최근 종가일<strong>${E(prices?.latest?.date||'—')}</strong></div><div>마지막 수집 성공<strong>${collectionTime(run?.last_success)}</strong></div></div><p class="help">기존 엑셀의 주말·휴일 이월 기록은 보존했습니다. 자동 수집은 실제 미국 거래일 종가만 추가하며, 같은 날짜는 중복 저장하지 않습니다.</p>${stats?.conflicts?`<div class="banner">${icon('info')}과거 엑셀의 종가가 서로 다른 ${stats.conflicts}건은 확인 필요로 표시했습니다. 기존 값은 보존했습니다.</div>`:''}${run&&run.status!=='ok'&&run.status!=='waiting'?`<div class="banner">수집 상태: ${E(run.status==='running'?'수집 중':'일부 또는 전체 수집 실패')} · ${E(run.last_error||'잠시 뒤 다시 확인해 주세요.')}</div>`:''}</article><div class="section-line"><h2>일별 기록</h2><button class="btn small" data-action="prices-csv">CSV 내려받기</button></div><article class="card history-card"><div class="table-scroll"><table><thead><tr><th>미국 기준일</th><th>TQQQ (USD)</th><th>SPY (USD)</th><th>출처</th></tr></thead><tbody>${rows.slice(0,allPrices?rows.length:40).map(r=>`<tr><td>${r.date}</td><td>${r.tqqq===null?'—':money(r.tqqq,4)}</td><td>${r.spy===null?'—':money(r.spy,4)}</td><td><span class="trade-badge">${r.conflict?'확인 필요':r.market_close?'자동 수집':'엑셀 기록'}</span></td></tr>`).join('')}</tbody></table></div></article>${rows.length>40&&!allPrices?'<div style="text-align:center;margin-top:18px"><button class="btn" data-action="prices-all">이전 기록 펼치기</button></div>':''}<p class="help">가격 제공: Yahoo Finance Chart. 수집이 실패하면 기존 값을 유지하고 다음 수집 때 최근 누락 구간을 다시 확인합니다.</p>`;}
function exportDailyCSV(){const rows=prices?.rows||[];if(!rows.length){toast('아직 내려받을 종가가 없습니다.');return;}download('VR_daily_closes_'+VR.today()+'.csv','\ufeff'+['US_date,TQQQ_USD,SPY_USD,source,needs_review',...rows.map(r=>[r.date,r.tqqq??'',r.spy??'',r.market_close?'automatic':'excel',r.conflict?'yes':'no'].join(','))].join('\r\n'),'text/csv;charset=utf-8');}
